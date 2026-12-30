// FAA airport data on the phone (src/core/airport-faa.js and the schema 3 reader in airport-data.js /
// airport.js): SHA-256 against Node's, the release pick, the set check, the merge with OurAirports,
// and the owner's rules as the widgets see them (declared distances and their source, the stricter
// conflict rule, number headings made true with the variation, compass runways). Synthetic data only.
import test from "node:test";
import { spawnSync } from "child_process";
import assert from "node:assert/strict";
import crypto from "crypto";
import { loadCore, fixedDate } from "./load-core.mjs";
const plain = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b, m) => assert.deepEqual(plain(a), plain(b), m);

const F = loadCore(["core/airport-codes.js", "core/airport-data.js", "core/airport-import.js", "core/sha256.js", "core/airport-faa.js"],
  ["sha256Hex", "utf8Bytes", "pickFaaRelease", "checkFaaSet", "mergeAirportData", "faaEffectiveMs"], { NET_OK: () => true });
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

test("SHA-256 of a text the size of the whole airport list needs little memory (iOS stops a widget that uses too much: black NEAREST widgets, owner, 27 Dec 2026)", () => {
  // A separate run with a small heap: with one array entry per byte this ran out
  const code = `import { loadCore } from ${JSON.stringify(new URL("./load-core.mjs", import.meta.url).href)};
    const F = loadCore(["core/sha256.js"], ["sha256Hex"]); console.log(F.sha256Hex('["KLBB",33.66,-101.82],'.repeat(70000)));`;
  const r = spawnSync(process.execPath, ["--max-old-space-size=10", "--input-type=module", "-e", code], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr.slice(0, 200));
  assert.equal(r.stdout.trim(), crypto.createHash("sha256").update('["KLBB",33.66,-101.82],'.repeat(70000)).digest("hex"));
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

// ---------- Step 5 of the audit corrections (27 Dec 2026): DIR-002, DIR-003, DIR-004, PERF-012 ----------
// "protection": right before the corrections too. The rest fail there.
const R19 = (o) => F.offlineRecord(faaRec(rw19(o)), SRC).runways[0];
test("DIR-002 (D7): a distance longer than the runway, not marked in the data: the shorter one, marked as a conflict", () => {
  for (const s0 of ["pub", "part", "len"]) { const r = R19({ d0: [6000, 6000, 5000, 5000], s0 }); same(r.tora, [5000, 5000], s0); same(r.toda, [5000, 5000]); assert.equal(r.declSrc[0], "fix"); assert.equal(r.distErr, undefined); }
  let r = R19({ d0: [5000, 5000, 5000, 5000], dthr: [400, null], s0: "pub" }); same(r.lda, [4600, 5000]); assert.equal(r.declSrc[0], "fix");      // less the displaced threshold
  r = R19({ d0: [5000, 4200, 5000, 5000], s0: "pub" }); same(r.tora, [4200, 5000]); assert.equal(r.declSrc[0], "fix");                            // TODA under TORA
});
test("DIR-002 (D7): a contradicting end with a published shorter stop end: the landing distance keeps that too, never the length alone", () => {
  // M54 19 as published for 24 Dec 2026: 5,000 ft, threshold 500, ASDA 4,847: 4,500 would run past the ASDA
  same([...F.faaDeclared([5000, 5000, 4847, 4500], "fix", 5000, 500)], [5000, 5000, 4847, 4347]);
  const r = R19({ d0: [5000, 5000, 4847, 4527], dthr: [500, null], s0: "pub" }); assert.equal(r.lda[0], 4347); assert.equal(r.declSrc[0], "fix");
});
test("DIR-002 (D7): no value that can be defended: no numbers, and said", () => {
  for (const [dthr, d0] of [["abc", [5000, 5000, 5000, 5000]], [-100, [5000, 5000, 5000, 5000]], [5000, [5000, 5000, 5000, 5000]], [900, [5000, 5000, 800, 5000]]]) {
    const r = R19({ dthr: [dthr, null], d0, s0: "pub" }); assert.match(r.distErr || "", /FAA declared distances/, String(dthr)); assert.equal(r.tora, undefined); }
});
test("DIR-002, protection: consistent figures are never touched: clearway, stopway, shortened stop end, displaced threshold", () => {
  for (const [d0, dthr] of [[[5000, 6500, 5200, 4700], 300], [[4408, 4408, 4258, 4308], 0], [[4000, 5000, 4100, 4000], 0]]) { const r = R19({ d0, dthr: [dthr, null], s0: "pub" }); assert.equal(r.declSrc[0], "pub", String(d0)); assert.equal(r.tora[0], d0[0]); assert.equal(r.toda[0], d0[1]); assert.equal(r.lda[0], d0[3]); }
});
// The set of setOf(), one record changed, with its manifest right again (damage made before publishing)
const changed = (f, extra = {}) => { const { text, man } = setOf(), set = JSON.parse(text); f(set); const t = JSON.stringify(set); return F.checkFaaSet(t, { ...man, ...extra, bytes: Buffer.byteLength(t), sha256: crypto.createHash("sha256").update(t).digest("hex") }); };
test("DIR-003 (D8): one damaged record: the whole set refused, with how many and which", () => {
  const rwy = (k, v) => (s) => { s.records.F7[3][0][k] = v; };
  for (const [what, f] of [["latitude 999", (s) => { s.records.F7[0] = 999; }], ["longitude text", (s) => { s.records.F7[1] = "x"; }], ["position 0,0", (s) => { s.records.F7[0] = 0; s.records.F7[1] = 0; }], ["elevation", (s) => { s.records.F7[2] = 99999; }],
    ["another airport's id", (s) => { s.records.F7[4] = "F8"; }], ["variation", (s) => { s.records.F7[5] = 999; }], ["length -5000", rwy(4, -5000)], ["length text", rwy(4, "5000")], ["runway name", rwy(0, "99")], ["not opposite", rwy(1, "36")], ["heading 720", rwy(2, 720)],
    ["threshold -1", rwy(11, -1)], ["end elevation", rwy(7, 99999)], ["surface", rwy(9, "lava")], ["declared: text", rwy(14, "5000")], ["declared: three", rwy(14, [5000, 5000, 5000])], ["declared: negative", rwy(15, [5000, 5000, -5, 5000])], ["source", rwy(16, "?")],
    ["alias to nothing", (s) => { s.aliases.KF1 = "NOPE"; }]]) {
    const r = changed(f); assert.equal(r.ok, false, what); assert.match(r.problems.join("; "), /1 damaged record \((F7|KF1)/, what);
  }
  const many = changed((s) => { for (let i = 0; i < 9; i++) s.records[`F${i}`][0] = 999; }); assert.match(many.problems.join("; "), /9 damaged records \(F0[^)]*, …\)/);
});
test("DIR-003, protection: what the real FAA data holds is no damage: unknown elevation and variation, no runways, a conflict, headings that don't match", () => {
  const r = changed((s) => { s.records.F1[2] = null; s.records.F1[5] = null; s.records.F2[3][0][14] = [5000, 6500, 5200, 5000]; s.records.F3[3][0].splice(0, 4, "N", "S", null, null); s.records.F3[3][0][13] = "none"; s.records.F3[3][0][10] = 0; s.records.F4[3][0][2] = 57; s.records.F4[3][0][3] = 257; s.records.F5[3][0][4] = 300; });
  assert.equal(r.ok, true, r.problems.join("; "));
});
test("DIR-004: a date that doesn't exist is refused, never moved to another day", () => {
  for (const d of ["2026-02-31", "2026-13-01", "2026-00-10", "2026-04-31", "2027-02-29", "2026-11-00", "2026-1-1", "", null]) assert.ok(Number.isNaN(F.faaEffectiveMs(d)), String(d));
  assert.equal(F.faaEffectiveMs("2028-02-29"), Date.UTC(2028, 1, 29, 9, 1)); assert.equal(F.faaEffectiveMs("2026-12-24"), Date.UTC(2026, 11, 24, 9, 1));
  const s = setOf(13400, "2026-02-31"); assert.equal(F.checkFaaSet(s.text, s.man).ok, false); assert.match(F.checkFaaSet(s.text, s.man).problems.join(), /2026-02-31 isn't a real date/);
  const rel = (tag) => ({ tag_name: tag, draft: false, prerelease: false, assets: [{ name: "airport-data.json", browser_download_url: "u/s" }, { name: "airport-data-manifest.json", browser_download_url: "u/m" }] });
  const p = F.pickFaaRelease([rel("airport-data-2026-11-26"), rel("airport-data-2027-02-31")], Date.UTC(2026, 11, 1)); assert.equal(p.release.cycle, "2026-11-26"); assert.equal(p.pending, null);
});
test("PERF-012 (D9): old by the FAA cycle: over 28 days past its end, or not known; the download date proves nothing", () => {
  const D = 86400000, eff = Date.UTC(2026, 10, 26, 9, 1), old = (cycle, now, downloaded = now) => {
    const X = loadCore(["core/airport.js"], ["applyRecord", "offlineRecord", "getSite: () => SITE"], { FileManager: { local: () => ({}) }, args: { widgetParameter: "" }, Request: class {}, Date: fixedDate(now) });
    const rec = [35, -101, 3600, [rw19()], "TST", 8, "faa", cycle]; X.applyRecord(X.offlineRecord(rec, { gen: "g", schema: 3, meta: { downloaded: new Date(downloaded).toISOString() } })); return X.getSite().dataOld; };
  // In effect 28 days, then 28 more: day 56 at 0901Z exactly is not yet old
  for (const [days, want] of [[1, false], [28, false], [55, false], [56, false], [56 + 1 / 86400, true], [400, true]]) assert.equal(old("2026-11-26", eff + days * D), want, `${days} days`);
  assert.equal(old("2020-01-02", eff + 3 * D, eff), true, "January 2020, downloaded three days ago");
  for (const c of [undefined, "", "2026-02-31", "x", "2027-06-10"]) assert.equal(old(c, eff + D), true, String(c));     // unknown, impossible, or not in effect yet
  assert.equal(old("2026-11-26", eff + 5 * D, eff - 900 * D), false, "a current cycle isn't old");
});
test("PERF-012, protection: OurAirports records have no FAA cycle: judged by their download, as before", () => {
  const now = Date.UTC(2026, 11, 20), site = (downloaded) => { const X = loadCore(["core/airport.js"], ["applyRecord", "offlineRecord", "getSite: () => SITE"], { FileManager: { local: () => ({}) }, args: { widgetParameter: "" }, Request: class {}, Date: fixedDate(now) });
    X.applyRecord(X.offlineRecord([35, -101, 3600, [rw19().slice(0, 14)], "KTST", null, "oa"], { gen: "g", schema: 3, meta: { downloaded } })); return X.getSite().dataOld; };
  assert.equal(site("2026-10-01T00:00:00Z"), false); assert.equal(site("2025-10-01T00:00:00Z"), true); assert.equal(site("junk"), true);
});

// ---------- Step 5 review follow-up (27 Dec 2026): S5-F04 ----------
test("S5-F04: ambiguous codes and aliases: every name in them must be a different airport of the set, every key a code", () => {
  const al = (k, v) => changed((s) => { const o = Object.keys(s.aliases)[0]; delete s.aliases[o]; s.aliases[k] = v; });
  assert.equal(al("KQQ", { amb: ["F1", "F2"] }).ok, true); assert.equal(al("KQQ", { amb: ["F1", "F2", "F3"] }).ok, true); assert.equal(al("KQQ", "F1").ok, true);
  for (const v of [{ amb: ["F1", "NOPE"] }, { amb: ["NOPE", "NADA"] }, { amb: ["F1", 5] }, { amb: ["F1", null] }, { amb: ["F1", {}] }, { amb: ["F1", ["F2"]] }, { amb: ["F1", "F1"] }, { amb: ["F1", "F2", "F1"] }, { amb: ["F1"] }, { amb: [] }, { amb: "F1" }, { amb: { 0: "F1", 1: "F2", length: 2 } }, { amb: ["F1", "toString"] }, { amb: ["F1", "f2"] }, {}, null, 5, ["F1", "F2"], "toString", ""]) {
    const r = al("KQQ", v); assert.equal(r.ok, false, JSON.stringify(v)); assert.match(r.problems.join("; "), /1 damaged record \(KQQ/); }
  for (const k of ["K Q", "kqq", "", "Q", "K-Q", "KQQQQQQQ", "constructor", " KQQ"]) assert.equal(al(k, "F1").ok, false, JSON.stringify(k));
  assert.equal(al("F2", "F1").ok, false, "a code that is another airport's own FAA id"); assert.equal(al("F2", { amb: ["F1", "F3"] }).ok, false);
});
test("S5-F04: the other fields the reader uses: heading source and mark, landing distance as declared, pattern side, surface code", () => {
  const w = (k, v) => changed((s) => { s.records.F7[3][0][13] = "faa"; s.records.F7[3][0][10] = 0; s.records.F7[3][0][k] = v; });
  assert.equal(w(4, 5000).ok, true, "the record before each change");
  for (const [k, vs] of [[13, ["junk", null, 5, "data"]], [10, ["no", 2, null, true]], [5, [4999, 9000]], [6, [4999]], [18, [5, null, {}]], [19, [7, "R", true]], [20, [-1]]]) for (const v of vs) { const r = w(k, v); assert.equal(r.ok, false, `[${k}] ${JSON.stringify(v)}`); assert.match(r.problems.join("; "), /1 damaged record \(F7/); }
  const h = (f) => changed((s) => f(s.records.F7[3][0])).ok;
  assert.equal(h((x) => { x[13] = "faa"; x[10] = 0; x[2] = null; }), false, "a published heading that's missing"); assert.equal(h((x) => { x[13] = "none"; x[10] = 0; }), false, "headings with source none");
  for (const [s, a] of [["number", 1], ["faa", 0], ["recip", 0], ["coords", 0]]) { assert.equal(h((x) => { x[13] = s; x[10] = a; }), true, s); assert.equal(h((x) => { x[13] = s; x[10] = 1 - a; }), false, `${s}: the approximate mark must fit`); }
  for (const p of [[0, 1], [1, null], [null, null]]) assert.equal(h((x) => { x[19] = p[0]; x[20] = p[1]; }), true);
});
