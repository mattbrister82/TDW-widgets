// FAA airport data on the phone (src/core/airport-faa.js and the schema 3 reader in airport-data.js /
// airport.js): SHA-256 against Node's, the release pick, the set check, the merge with OurAirports,
// and the owner's rules as the widgets see them (declared distances and their source, the stricter
// conflict rule, number headings made true with the variation, compass runways). Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import { loadCore } from "./load-core.mjs";
const plain = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b, m) => assert.deepEqual(plain(a), plain(b), m);

const F = loadCore(["core/airport-data.js", "core/airport-import.js", "core/sha256.js", "core/airport-faa.js"],
  ["sha256Hex", "utf8Bytes", "pickFaaRelease", "checkFaaSet", "mergeAirportData"], { NET_OK: () => true });
// The shared airport code, with a way to read the SITE that applyRecord sets
const A = loadCore(["core/airport.js"], ["applyRecord", "rwyRecordOk", "offlineRecord", "faaDeclared", "compassPairOk", "getSite: () => SITE"],
  { FileManager: { local: () => ({}) }, args: { widgetParameter: "" }, Request: class {}, Date });
for (const k of ["offlineRecord", "faaDeclared", "compassPairOk"]) F[k] = A[k];

test("SHA-256 and UTF-8 byte count match Node's for ASCII, accents, emoji and block edges", () => {
  for (const s of ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(64), "x".repeat(1000), "Pista 17 · Ñandú ✈︎ 🛫", '{"K":[1,2]}\n', "\ud800x"]) {
    assert.equal(F.sha256Hex(s), crypto.createHash("sha256").update(s).digest("hex"), JSON.stringify(s).slice(0, 30));
    assert.equal(F.utf8Bytes(s), Buffer.byteLength(s));
  }
});

test("release pick: newest airport-data-<cycle> with both files; drafts, pre-releases and others never", () => {
  const rel = (tag, extra = {}) => ({ tag_name: tag, draft: false, prerelease: false, assets: [
    { name: "airport-data.json", browser_download_url: `u/${tag}/s` }, { name: "airport-data-manifest.json", browser_download_url: `u/${tag}/m` }], ...extra });
  const NOW = Date.UTC(2027, 1, 1);
  const r = F.pickFaaRelease([rel("v2026-12-09"), rel("airport-data-2026-10-29"), rel("airport-data-2026-11-26"),
    rel("airport-data-2026-12-24", { draft: true }), rel("airport-data-2027-01-21", { prerelease: true }), rel("airport-data-2026-12-24x")], NOW).release;
  assert.equal(r.cycle, "2026-11-26"); assert.equal(r.setUrl, "u/airport-data-2026-11-26/s");
  assert.equal(F.pickFaaRelease([{ ...rel("airport-data-2026-11-26"), assets: [] }], NOW).release, null);
  assert.equal(F.pickFaaRelease("nope", NOW).release, null);
});

test("release pick: a cycle published early is not used before 0901Z on its date", () => {
  const rel = (tag) => ({ tag_name: tag, draft: false, prerelease: false, assets: [
    { name: "airport-data.json", browser_download_url: `u/${tag}/s` }, { name: "airport-data-manifest.json", browser_download_url: `u/${tag}/m` }] });
  const list = [rel("airport-data-2026-11-26"), rel("airport-data-2026-12-24")];
  let p = F.pickFaaRelease(list, Date.UTC(2026, 11, 20));
  assert.equal(p.release.cycle, "2026-11-26"); assert.equal(p.pending, "2026-12-24");
  p = F.pickFaaRelease(list, Date.UTC(2026, 11, 24, 9, 0, 59));               // 0900:59Z: not yet
  assert.equal(p.release.cycle, "2026-11-26"); assert.equal(p.pending, "2026-12-24");
  p = F.pickFaaRelease(list, Date.UTC(2026, 11, 24, 9, 1));                   // 0901Z: in effect
  assert.equal(p.release.cycle, "2026-12-24"); assert.equal(p.pending, null);
  p = F.pickFaaRelease([rel("airport-data-2026-12-24")], Date.UTC(2026, 11, 20));   // only a future one: none
  assert.equal(p.release, null); assert.equal(p.pending, "2026-12-24");
});

// A set of n airports with one runway each, and its manifest
const frw = (len = 5000) => ["17", "35", 172, 352, len, len, len, null, null, null, 1, null, null, "number", [len, len, len, len], [len, len, len, len], "len", "len", "ASPH"];
function setOf(n = 13400, cycle = "2026-11-26") {
  const records = Object.fromEntries(Array.from({ length: n }, (_, i) => [`F${i}`, [40, -100, 1000, [frw()], `F${i}`, 8, "N", "TX"]]));
  const set = { schema: 3, source: "faa-nasr", cycle, effective: cycle, built: "x", counts: { airports: n, runways: n, aliases: 1 }, records, aliases: { KF1: "F1" } };
  const text = JSON.stringify(set);
  return { text, man: { schema: 3, cycle, file: "airport-data.json", bytes: Buffer.byteLength(text), sha256: crypto.createHash("sha256").update(text).digest("hex"), counts: set.counts } };
}

test("set check: size, SHA-256, schema, cycle, counts, minimums, never an older cycle", () => {
  const { text, man } = setOf();
  const ok = F.checkFaaSet(text, man, null);
  assert.equal(ok.ok, true, ok.problems.join("; ")); assert.equal(ok.set.cycle, "2026-11-26");
  assert.equal(F.checkFaaSet(text, man, "2026-11-26").ok, true);                       // the same cycle again: fine
  assert.match(F.checkFaaSet(text, man, "2026-12-24").problems.join(), /older than the one in use/);
  assert.match(F.checkFaaSet(text.slice(0, -10), man).problems.join(), /incomplete download/);
  assert.match(F.checkFaaSet(text.replace('"N"', '"M"'), man).problems.join(), /SHA-256/);
  assert.match(F.checkFaaSet(text, { ...man, counts: { ...man.counts, runways: 1 } }).problems.join(), /runways, manifest says 1/);
  assert.match(F.checkFaaSet(text, { ...man, schema: 2 }).problems.join(), /not schema 3/);
  // Release tag, manifest cycle and the FAA effective date agree; not before it's in effect
  assert.equal(F.checkFaaSet(text, man, null, "airport-data-2026-11-26", Date.UTC(2026, 11, 9)).ok, true);
  assert.equal(F.checkFaaSet(text, { ...man, effective: "2026/11/26" }, null, "airport-data-2026-11-26").ok, true);   // FAA's EFF_DATE form
  assert.match(F.checkFaaSet(text, man, null, "airport-data-2026-12-24").problems.join(), /release airport-data-2026-12-24 holds cycle 2026-11-26/);
  assert.match(F.checkFaaSet(text, { ...man, cycle: "2026-12-24" }).problems.join(), /not the manifest's cycle/);
  assert.match(F.checkFaaSet(text, { ...man, effective: "2026/12/24" }).problems.join(), /effective date/);
  const eff = setOf(13400, "2026-11-26"), effText = eff.text.replace('"effective":"2026-11-26"', '"effective":"2026/10/29"');
  const effMan = { ...eff.man, bytes: Buffer.byteLength(effText), sha256: crypto.createHash("sha256").update(effText).digest("hex") };
  assert.match(F.checkFaaSet(effText, effMan).problems.join(), /effective date 2026\/10\/29 isn't cycle 2026-11-26/);
  assert.match(F.checkFaaSet(text, man, null, "airport-data-2026-11-26", Date.UTC(2026, 10, 26, 9)).problems.join(), /isn't in effect yet/);
  const small = setOf(500);
  assert.match(F.checkFaaSet(small.text, small.man).problems.join(), /only 500 airports/);
});

test("merge: FAA ids and ICAO aliases; OurAirports only where the FAA data hasn't the airport; K-codes matched within 2 nm", () => {
  const faa = { cycle: "2026-11-26", records: { TDW: [35.17, -101.83, 3649, [frw()], "TDW", 8, "Tradewind", "TX"], X: [30, -95, 0, [], "X", null, "X", "TX"] },
    aliases: { KTDW: "TDW", KAMB: { amb: ["AA", "BB"] } } };
  const oa = { W: { KTDW: [35.2, -101.8, 3650, [], "KTDW"] }, A: { KAAA: [36, -100, 1, [], "KAAA"], AAA: [36, -100, 1, [], "KAAA"] },
    X: { KX: [30.01, -95, 0, [], "KX"], KXXX: [44, -70, 1, [], "KXXX"] }, B: { KAMB: [1, 1, 1, [], "KAMB"], TX9: { amb: ["Q", "R"] } } };
  const faa2 = { ...faa, records: { ...faa.records, XXX: [30, -95, 0, [], "XXX", null, "Y", "TX"] } };
  const { shards, stats } = F.mergeAirportData(oa, faa2);
  same(shards.W.KTDW, [35.17, -101.83, 3649, [frw()], "TDW", 8, "faa", "2026-11-26"]);   // alias: the FAA record, not OurAirports'
  same(shards.W.TDW, shards.W.KTDW);
  same(shards.B.KAMB, { amb: ["AA", "BB"] });                                             // FAA ambiguity kept, never OurAirports' pick
  same(shards.A.KAAA, [36, -100, 1, [], "KAAA", null, "oa"]); same(shards.A.AAA, shards.A.KAAA);
  assert.equal(shards.X.KXXX[6], "oa");                       // FAA XXX is 900+ nm away: a different airport
  assert.equal(shards.X.KX[6], "oa");                         // 2-letter K-code: no FAA id derived
  same(shards[9].TX9, { amb: ["Q", "R"] });
  assert.equal(stats.oaAirports, 3); assert.equal(stats.faaAirports, 3);
  // Within 2 nm: matched
  const near = F.mergeAirportData({ X: { KXXX: [30.01, -95, 0, [], "KXXX"] } }, faa2).shards;
  assert.equal(near.X.KXXX[6], "faa"); assert.equal(near.X.KXXX[4], "XXX");
  // OurAirports alone, FAA alone
  assert.equal(F.mergeAirportData(oa, null).shards.W.KTDW[6], "oa");
  assert.equal(F.mergeAirportData(null, faa).shards.W.KTDW[4], "TDW");
});

const SRC = { gen: "g", schema: 3, meta: { downloaded: "2026-12-09T00:00:00Z" } };
const faaRec = (rw, magVar = 8) => [35, -101, 3600, [rw], "TST", magVar, "faa", "2026-11-26"];
const rw19 = (o = {}) => { const len = o.len ?? 5000;
  return [o.ids?.[0] ?? "17", o.ids?.[1] ?? "35", o.h?.[0] ?? 180, o.h?.[1] ?? 360, len, o.lda?.[0] ?? len, o.lda?.[1] ?? len, null, null, null,
    o.approx ?? 0, o.dthr?.[0] ?? null, o.dthr?.[1] ?? null, o.hsrc ?? "faa", o.d0 ?? [len, len, len, len], o.d1 ?? [len, len, len, len], o.s0 ?? "len", o.s1 ?? "len", "ASPH"]; };

test("reader, declared distances: published used; none published left to the runway length (AIM 4-3-6); source kept", () => {
  let r = F.offlineRecord(faaRec(rw19({ len: 8000, d0: [8000, 9000, 8300, 7600], s0: "pub", lda: [7600, 8000] })), SRC).runways[0];
  same(r.tora, [8000, 8000]); same(r.toda, [9000, 8000]); same(r.lda, [7600, 8000]); same(r.declSrc, ["pub", "len"]);
  same(r.ldaUnknown, [false, false]);                           // FAA: a blank threshold is none (rule 3)
  r = F.offlineRecord(faaRec(rw19()), SRC).runways[0];
  assert.equal(r.tora, undefined); assert.equal(r.toda, undefined); same(r.declSrc, ["len", "len"]);
  const o = F.offlineRecord(faaRec(rw19()), SRC);
  assert.equal(o.source, "faa"); assert.equal(o.faaCycle, "2026-11-26");
});

test("reader, stricter conflict rule: a 'fix' end never gets a distance longer than the runway (X10 as published)", () => {
  // The set published on 2026-11-26 has X10 with TODA 3750 on a 3449 ft runway, marked "fix"
  const r = F.offlineRecord(faaRec(rw19({ len: 3449, d0: [3449, 3750, 3449, 3449], s0: "fix", d1: [3449, 3449, 3449, 3449], s1: "pub" })), SRC).runways[0];
  same(r.tora, [3449, 3449]); same(r.toda, [3449, 3449]);
  same([...F.faaDeclared([4000, 4200, 4400, 4100], "fix", 3500, 200)], [3500, 3500, 3500, 3300]);
  same([...F.faaDeclared([8000, 9000, 8300, 8000], "pub", 8000, 0)], [8000, 9000, 8300, 8000]);   // consistent: a clearway kept
  assert.equal(F.faaDeclared([8000, 0, 8300, 8000], "pub", 8000, 0), null);                       // impossible: not used
  // ... and never replaced by the runway length: the runway gets no numbers (a declared-distance error)
  const bad = F.offlineRecord(faaRec(rw19({ d0: [5000, 0, 5000, 5000], s0: "pub" })), SRC).runways[0];
  assert.equal(bad.distErr, "FAA declared distances unreadable"); assert.equal(bad.tora, undefined);
  assert.equal(F.offlineRecord(faaRec(rw19()), SRC).runways[0].distErr, undefined);
});

test("reader, headings: runway number made true with the airport's variation (approx); no variation: magnetic only", () => {
  let r = F.offlineRecord(faaRec(rw19({ h: [170, 350], approx: 1, hsrc: "number" }), 8), SRC).runways[0];
  same(r.hdg, [178, 358]); assert.equal(r.hdgMag, false); assert.equal(r.hdgApprox, true); assert.equal(r.hdgSource, "number+var");
  r = F.offlineRecord(faaRec(rw19({ h: [10, 190], approx: 1, hsrc: "number" }), -12), SRC).runways[0];
  same(r.hdg, [358, 178]);
  r = F.offlineRecord(faaRec(rw19({ h: [170, 350], approx: 1, hsrc: "number" }), null), SRC).runways[0];
  same(r.hdg, [170, 350]); assert.equal(r.hdgMag, true);       // no variation: not compared (as schema 2)
});

test("compass-named runways: with a true heading compared; without one listed as not compared, never unusable", () => {
  assert.equal(F.compassPairOk("N", "S"), true); assert.equal(F.compassPairOk("NE", "SW"), true); assert.equal(F.compassPairOk("WNW", "ESE"), true);
  assert.equal(F.compassPairOk("N", "E"), false); assert.equal(F.compassPairOk("17", "35"), false);
  const withHdg = F.offlineRecord(faaRec(rw19({ ids: ["N", "S"], h: [3, 183], hsrc: "faa" })), SRC);
  assert.equal(withHdg.runways.length, 1); same(withHdg.runways[0].hdg, [3, 183]);
  const noHdg = F.offlineRecord(faaRec(rw19({ ids: ["NE", "SW"], h: [null, null], hsrc: "none" })), SRC);
  assert.equal(noHdg.runways.length, 1); assert.equal(noHdg.runways[0].noHdg, true); assert.equal(noHdg.dropped, 0);
  // As the widgets see it: one compared, one listed
  const both = F.offlineRecord([35, -101, 3600, [rw19({ ids: ["N", "S"], h: [3, 183] }), rw19({ ids: ["NE", "SW"], h: [null, null], hsrc: "none" })], "TST", 8, "faa", "c"], SRC);
  A.applyRecord(both);
  const S = A.getSite();
  same(S.runways.map((x) => x.id), ["N", "S"]); same([...S.notCompared], ["NE/SW"]); same([...S.noHdg], ["NE/SW"]);
  assert.equal(S.rwyPartial, false); assert.equal(S.magVarUnknown, false);
  // Only a compass runway with no heading: nothing compared, listed, not "variation unknown"
  A.applyRecord(noHdg);
  same(A.getSite().runways, []); same([...A.getSite().notCompared], ["NE/SW"]); assert.equal(A.getSite().magVarUnknown, false);
  // Numbered runways are still checked as before
  assert.equal(A.rwyRecordOk({ ids: ["17", "36"], hdg: [170, 350] }), false);
  assert.equal(A.rwyRecordOk({ ids: ["N", "S"], hdg: [null, null] }), false);           // no heading and not marked: refused
});

// Right traffic (owner, 17 Dec 2026): indices 19, 20; older records (19 fields) have none
test("reader, traffic pattern: 1 right, 0 left, null or missing not known; never right unless the data says so", () => {
  same(F.offlineRecord(faaRec([...rw19(), 1, 0]), SRC).runways[0].rp, [true, false]);
  same(F.offlineRecord(faaRec([...rw19(), null, "Y"]), SRC).runways[0].rp, [null, null]);
  assert.equal(F.offlineRecord(faaRec(rw19()), SRC).runways[0].rp, undefined);
  A.applyRecord(F.offlineRecord(faaRec([...rw19(), 1, 0]), SRC));
  same(A.getSite().runways.map((x) => [x.id, x.rp]), [["17", true], ["35", false]]);
  A.applyRecord(F.offlineRecord(faaRec(rw19()), SRC));
  same(A.getSite().runways.map((x) => [x.id, x.rp]), [["17", false], ["35", false]]);
});

test("parallels: merged when their patterns agree, kept apart when they differ (an RP mark never shared wrongly)", () => {
  const rec = (a, b) => [35, -101, 3600, [[...rw19({ ids: ["17L", "35R"] }), ...a], [...rw19({ ids: ["17R", "35L"] }), ...b]], "TST", 8, "faa", "c"];
  A.applyRecord(F.offlineRecord(rec([0, 0], [0, 0]), SRC));
  same(A.getSite().runways.map((x) => x.id), ["17L/R", "35L/R"]);
  A.applyRecord(F.offlineRecord(rec([1, 0], [1, 0]), SRC));
  same(A.getSite().runways.map((x) => [x.id, x.rp]), [["17L/R", true], ["35L/R", false]]);
  A.applyRecord(F.offlineRecord(rec([0, 1], [1, 0]), SRC));
  same(A.getSite().runways.map((x) => [x.id, x.rp]), [["17L", false], ["35R", true], ["17R", true], ["35L", false]]);
});
