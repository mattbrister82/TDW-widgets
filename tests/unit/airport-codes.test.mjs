// Airport codes (S204-F04, Dec 2026): which airport a code names, its short form, and records saved or listed
// under a code that isn't theirs. KOME doesn't exist (Nome is OME, PAOM) and MYK (May Creek) has no ICAO code.
// Everything is made up except the list of codes, which is the FAA's of 24 Dec 2026.
// TDW_TEST_SCRIPTS: another scripts folder (an older release) for the whole-widget runs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { loadCore, fixedDate, Color } from "./load-core.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "..", ".."), SCRIPTS = process.env.TDW_TEST_SCRIPTS || path.join(ROOT, "scripts");
const NOW = Date.UTC(2026, 11, 4, 2), plain = (v) => JSON.parse(JSON.stringify(v));
const FAA = JSON.parse(fs.readFileSync(path.join(HERE, "fixtures", "faa-codes-2026-12-24.json"), "utf8"));
const PAIRS = [...FAA.k.split(" ").map((c) => [c, `K${c}`]), ...FAA.other.split(" ").map((x) => { const [c, i] = x.split("="); return [c, i || c]; })];

// A device: saved files, and the online airport feed (code asked -> record). online: false = no connection
let files = {}, feed = {}, online = true, asked = [];
const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || Object.keys(files).some((f) => f.startsWith(`${p}/`)), readString: (p) => files[p],
  writeString: (p, s) => { files[p] = s; }, createDirectory() {}, remove: (p) => { delete files[p]; }, listContents: () => [], modificationDate: () => new Date(NOW), isFileStoredIniCloud: () => false, isFileDownloaded: () => true };
class Request {
  constructor(u) { this.url = u; }
  async loadString() { asked.push(this.url); if (!online) throw new Error("offline");
    const id = (this.url.match(/airport\?ids=(\w+)/) || [])[1], r = id && feed[id]; this.response = { statusCode: r ? 200 : 204 }; return r ? JSON.stringify([r]) : ""; }
  async loadJSON() { return JSON.parse(await this.loadString()); }
}
const G = (param = "") => ({ Request, FileManager: { local: () => fm, iCloud: () => { throw new Error("off"); } }, Date: fixedDate(NOW), Color, args: { widgetParameter: param }, config: { runsInWidget: true },
  Timer: { schedule: (ms, r, f) => { const h = setTimeout(f, ms); return { invalidate: () => clearTimeout(h) }; } } });
const reset = (f = {}, w = {}, on = true) => { files = Object.fromEntries(Object.entries(f).map(([k, v]) => [`/d/${k}`, typeof v === "string" ? v : JSON.stringify(v)])); feed = w; online = on; asked = []; };
const core = (names, param) => loadCore(["core/airport.js"], names, G(param));
const RS = ["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"];
const route = (names, tokens = []) => loadCore(RS, names, { ...G(), ROUTE_TOKENS: tokens }, {});
const NOTAM = ["core/airport-lookup.js", "widgets/notam/settings.js", "widgets/notam/position.js"];
// One runway; the feed's records of Nome and May Creek
const RW = [{ id: "03/21", dimension: "6175x150", surface: "A" }];
const NOME = { icaoId: "PAOM", faaId: "OME", lat: 64.512, lon: -165.445, elev: 11, magdec: "9E", runways: RW };
const MAY = { icaoId: "", faaId: "MYK", lat: 61.336, lon: -142.686, elev: 512, magdec: "17E", runways: RW };
const LBB = { icaoId: "KLBB", faaId: "LBB", lat: 33.66, lon: -101.82, elev: 1000, magdec: "6E", runways: RW };
const T82 = { icaoId: "KT82", faaId: "T82", lat: 30.24, lon: -98.91, elev: 516, magdec: "4E", runways: RW };
// One shard set of installed Airport Directory data
const rwy = ["17", "35", 172, 352, 5000, 5000, 5000, null, null, null, 0, 0, 0, "faa", [5000, 5000, 5000, 5000], [5000, 5000, 5000, 5000], "len", "len", "ASPH"];
const rec = (id, lat, lon, src = "faa") => (src === "faa" ? [lat, lon, 1000, [rwy], id, 8, "faa", "2026-11-26"] : [lat, lon, 1000, [rwy], id, null, "oa"]);
const GEN = "20261203T000000Z", dir = `Airport Data/gen-${GEN}`;
function installed(all) {
  const by = {}; for (const [k, v] of Object.entries(all)) (by[k.slice(-1)] ??= {})[k] = v;
  return { "Airport Data/current.json": { schema: 3, gen: GEN, previous: null }, [`${dir}/manifest.json`]: { schema: 3, gen: GEN, downloaded: "2026-12-03T00:00:00Z", airports: Object.keys(all).length, files: Object.fromEntries(Object.keys(by).map((c) => [c, 1])) },
    ...Object.fromEntries(Object.entries(by).map(([c, s]) => [`${dir}/${c}.json`, s])) };
}

test("F04: MYK stays MYK; KOME and KMYK aren't shortened to another airport's code", () => {
  const C = core(["stationCode", "shortId"]);
  assert.equal(C.stationCode("MYK"), "MYK");
  assert.equal(C.shortId("KOME"), "KOME"); assert.equal(C.shortId("KMYK"), "KMYK"); assert.equal(C.shortId("KHNL"), "KHNL");
});
test("F04: every 3-letter airport of the FAA's 24 Dec 2026 set gets its own code (2,548)", () => {
  const C = core(["stationCode"]);
  assert.equal(PAIRS.length, 2548);
  assert.deepEqual(PAIRS.filter(([c, i]) => C.stationCode(c) !== i), []);
});
test("F04: the short form of every one of them means that airport again; codes shown as before", () => {
  const C = core(["stationCode", "shortId"]);
  for (const [, i] of PAIRS) assert.equal(C.stationCode(C.shortId(i)), i, i);
  const as = { KLBB: "LBB", KAMA: "AMA", KTDW: "TDW", F21: "F21", H81: "H81", T82: "T82", KT82: "KT82", CKU: "CKU", PAOM: "PAOM", PHNL: "PHNL", EGLL: "EGLL", CYYZ: "CYYZ", "": "" };
  for (const [i, s] of Object.entries(as)) assert.equal(C.shortId(i), s, i);
  assert.equal(C.shortId(null), "");
});
test("F04 protection: Route's names, digits too: KT82 is T82, F21 stays", () => {
  const D = route(["disp"]).disp;
  for (const [i, s] of Object.entries({ KSJT: "SJT", KT82: "T82", F21: "F21", KF21: "F21", PAOM: "PAOM", "": "" })) assert.equal(D(i), s, i);
});
test("F04: Route's names: KOME stays KOME", () => assert.equal(route(["disp"]).disp("KOME"), "KOME"));

// ---- No rule about a leading K anywhere else ----
test("F04: only core/airport-codes.js has a rule about a leading K", () => {
  const bad = [], walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.m?js$/.test(e.name) ? [path.join(d, e.name)] : []));
  // Written as code: /^K.../, /^[KP].../, "K" + x, `K${x}`, x[0] === "K", charAt(0), startsWith("K"), 'K'
  const RULE = [/\^\(?\[?K(?![A-Za-z]{2})/, /(["'])K\1/, /`K\$\{/, /\bK\?\[A-Z/];
  for (const f of [...walk(path.join(ROOT, "src")), ...walk(path.join(ROOT, "tools"))]) {
    if (f.endsWith(path.join("core", "airport-codes.js"))) continue;
    fs.readFileSync(f, "utf8").split("\n").forEach((l, i) => { const c = l.replace(/(^|\s)\/\/.*$/, ""); if (RULE.some((r) => r.test(c))) bad.push(`${path.relative(ROOT, f)}:${i + 1} ${c.trim().slice(0, 90)}`); });
  }
  // One of another kind, left as it is: which weather stations are the US weather service's (S204-D26)
  assert.deepEqual(bad.filter((x) => !/^src.core.taf-choice\.js:\d+ const us = /.test(x)), []);
  // The search does find such rules
  for (const s of ['id.replace(/^K(?=[A-Z]{3}$)/, "")', 'k[0] === "K"', "`K${id}`", '"K" + c', "/^[KP][A-Z]{3}$/", "s.startsWith('K')", "/^(K|P)/"]) assert.ok(RULE.some((r) => r.test(s)), s);
});

// ---- Online records ----
test("F04: Route: the feed's Nome record isn't taken for KOME; OME, MYK, LBB and T82 are found", async () => {
  reset({}, { KOME: NOME, PAOM: NOME, MYK: MAY, KLBB: LBB, T82, KT82: T82 });
  const R = route(["airportInfo"]);
  assert.equal(await R.airportInfo("KOME"), null);
  for (const [id, r] of [["PAOM", NOME], ["MYK", MAY], ["KLBB", LBB], ["T82", T82], ["KT82", T82]]) assert.equal((await R.airportInfo(id)).lat, r.lat, id);
});
test("F04: the airport site (Runway, TAF, Large, Perf): the feed's Nome record isn't taken for KOME", async () => {
  for (const [p, want] of [["KOME", null], ["OME", NOME.lat], ["MYK", MAY.lat], ["LBB", LBB.lat], ["T82", T82.lat]]) {
    reset({}, { KOME: NOME, PAOM: NOME, MYK: MAY, KLBB: LBB, T82 });
    const C = core(["loadSite", "getSite: () => SITE"], p); await C.loadSite();
    assert.equal(C.getSite().lat, want, p);
  }
});
test("F04: NOTAM's position: the feed's Nome record isn't taken for KOME", async () => {
  reset({}, { KOME: NOME, PAOM: NOME, MYK: MAY, KLBB: LBB, T82 });
  const N = loadCore(NOTAM, ["loadPosition"], G(), { remainingS: () => 20, timeoutS: () => 5 });
  assert.equal(await N.loadPosition("KOME"), null);
  for (const [id, r] of [["PAOM", NOME], ["MYK", MAY], ["KLBB", LBB], ["T82", T82]]) assert.equal((await N.loadPosition(id)).lat, r.lat, id);
});
test("F04: a record that gives another ICAO code isn't the airport asked for, whatever its other codes say", async () => {
  reset({}, { KQQQ: { ...LBB, icaoId: "PAQQ", faaId: "QQQ" } });
  assert.equal(await route(["airportInfo"]).airportInfo("KQQQ"), null);
});

// ---- B-R01: what #171 may have saved ----
const T = NOW - 3600e3, apt = (id, r) => ({ [`route-cache/apt-${id}.json`]: { key: id, t: T, d: { id, lat: r.lat, lon: r.lon, elevFt: 36, magVarEast: 9, src: "AWC" } } });
test("B-R01: Route's saved KOME (Nome's position) and KMYK aren't used, online or offline; a saved KLBB still is", async () => {
  assert.equal(route(["cachePath"]).cachePath("apt-KOME"), "/d/route-cache/apt-KOME.json");
  for (const on of [true, false]) for (const [id, r] of [["KOME", NOME], ["KMYK", MAY]]) {
    reset(apt(id, r), { [id]: r }, on);
    assert.equal(await route(["airportInfo"]).airportInfo(id), null, `${id} ${on ? "online" : "offline"}`);
  }
  reset(apt("KLBB", LBB), {}, false);
  assert.equal((await route(["airportInfo"]).airportInfo("KLBB")).lat, LBB.lat);
});
test("B-R01 protection: an airport saved now is used offline later, MYK too; its codes are checked again", async () => {
  reset({}, { MYK: MAY });
  assert.ok(await route(["airportInfo"]).airportInfo("MYK"));
  online = false;
  assert.equal((await route(["airportInfo"]).airportInfo("MYK")).lat, MAY.lat);
});
test("B-R01: the shared airport record saved for KOME and KMYK isn't used, online or offline; KLBB's still is", async () => {
  for (const [id, r, ok] of [["KOME", NOME, false], ["KMYK", MAY, false], ["KLBB", LBB, true]]) for (const on of [true, false]) for (const age of [1, 40]) {
    reset({ [`airport-${id}.json`]: { ...r, _fetchedAt: NOW - age * 86400e3 }, [`wx-near-${id}-metar.json`]: { id: "PAGN", nm: 40, for: id, selectedAt: T } }, on ? { [id]: r } : {}, on);
    const C = core(["loadSite", "fillBackup", "getSite: () => SITE", "getBk: () => BACKUP_STATION"], id); await C.loadSite(); await C.fillBackup(false);
    assert.equal(C.getSite().lat, ok ? r.lat : null, `${id} ${on} ${age}`);
    if (!ok) assert.equal(C.getBk(), null, "no weather station near the wrong airport either");
  }
});
test("B-R01: installed airport data that lists KMYK as MYK (made before Dec 2026), and this device's copy of it: not used; MYK is", async () => {
  const all = installed({ MYK: rec("MYK", 61.3, -142.6), KMYK: rec("MYK", 61.3, -142.6), LBB: rec("LBB", 33.6, -101.8), KLBB: rec("LBB", 33.6, -101.8), OME: rec("OME", 64.5, -165.4), PAOM: rec("OME", 64.5, -165.4) });
  const sum = (r) => loadCore(["core/sha256.js"], ["sha256Hex"]).sha256Hex(JSON.stringify(r));
  const copy = { key: "KMYK", gen: GEN, schema: 3, meta: { downloaded: "2026-12-03T00:00:00Z" }, rec: rec("MYK", 61.3, -142.6), t: T }; copy.sum = sum(copy.rec);
  for (const f of [all, { ...all, "airport-copies/KMYK.json": copy }, { "airport-copies/KMYK.json": copy }]) {
    reset(f, {}, false);
    const C = core(["loadOffline"]), N = loadCore(NOTAM, ["loadPosition"], G(), { remainingS: () => 20, timeoutS: () => 5 });
    assert.equal(await C.loadOffline("KMYK"), null); assert.equal(await route(["airportInfo"]).airportInfo("KMYK"), null); assert.equal(await N.loadPosition("KMYK"), null);
  }
  reset(all, {}, false);
  const C = core(["loadOffline"]);
  for (const k of ["MYK", "LBB", "KLBB", "OME", "PAOM"]) assert.ok(await C.loadOffline(k), k);
  assert.equal(await C.loadOffline("KOME"), null);
});
test("B-R02 protection: a wrong-looking K code the FAA really gives to an airport one day is that airport", async () => {
  reset(installed({ OME: rec("OME", 64.5, -165.4), XYZ: rec("XYZ", 30, -90), KOME: rec("XYZ", 30, -90) }), {}, false);
  assert.equal((await core(["loadOffline"]).loadOffline("KOME")).lat, 30);
});

// ---- OurAirports codes and the merge ----
const DIR = ["core/airport-codes.js", "core/airport-data.js", "core/airport-import.js", "core/airport-faa.js"];
test("B-R02: the merge drops OurAirports' KMYK and KOME; its other K codes still get the FAA record", () => {
  const F = loadCore(fs.existsSync(path.join(ROOT, "src/core/airport-codes.js")) ? DIR : DIR.slice(1), ["mergeAirportData"], { NET_OK: () => true });
  const oa = (id, la, lo) => [la, lo, 1000, [rwy.slice(0, 14)], id];
  const set = { cycle: "2026-11-26", records: { MYK: [61.3, -142.6, 1, [rwy], "MYK", 8, "MAY CREEK", "AK"], LBB: [33.6, -101.8, 1, [rwy], "LBB", 8, "LUBBOCK", "TX"], 100: [34, -100, 1, [rwy], "100", 8, "X", "TX"] }, aliases: {} };
  const m = F.mergeAirportData({ K: { KMYK: oa("KMYK", 61.3, -142.6) }, E: { KOME: oa("KOME", 64.5, -165.4) }, B: { KLBB: oa("KLBB", 33.6, -101.8) }, 0: { K100: oa("K100", 34, -100) }, 9: { AK99: oa("KMYK", 61.3, -142.6) } }, set).shards;
  const at = (k) => (m[k.slice(-1)] || {})[k];
  assert.equal(at("KMYK"), undefined); assert.equal(at("KOME"), undefined);
  assert.equal(at("KLBB")[4], "LBB"); assert.equal(at("K100")[4], "100"); assert.equal(at("MYK")[6], "faa");
  assert.equal(at("AK99")[4], "MYK", "the same airport under another code of its own");
});

// ---- NEAREST ----
test("B-R02: NEAREST at May Creek or Nome gives MYK and PAOM, also from a list saved with KMYK", async () => {
  for (const [codes, la, lo, want] of [[["MYK", "KMYK"], 61.336, -142.686, "MYK"], [["OME", "PAOM"], 64.512, -165.445, "PAOM"], [["LBB", "KLBB"], 33.66, -101.82, "KLBB"], [["F21"], 34.74, -100.53, "F21"]]) {
    const C0 = core(["bestCode"]); assert.equal(C0.bestCode(codes), want);
    const C = loadCore(["core/airport.js"], ["resolveNearest", "getSt: () => STATION"], { ...G("NEAREST"), Location: { setAccuracyToThreeKilometers() {}, current: async () => ({ latitude: la, longitude: lo }) } },
      { airportIndex: async () => [[codes.length > 1 ? codes[1] : codes[0], la, lo]], stationsNear: async () => [{ id: "KZZZ", lat: la + 0.3, lon: lo, d: 18 }] });
    await C.resolveNearest(false); assert.equal(C.getSt(), want);
  }
});

// ---- Route's own weather ----
test("B-R02: Route: a station is the airport's own only when it is: KT82 for T82, never KOME for PAOM or KMYK for MYK", async () => {
  const m = (id) => ({ icaoId: id, lat: 40, lon: -100, altim: 1013, obsTime: NOW / 1000 - 600 });   // far from every airport below: only "own" can pick it
  const A = loadCore([RS[0], "core/atmosphere.js", ...RS.slice(1)], ["altimFor"], { ...G(), ROUTE_TOKENS: [] });
  for (const [ap, st, ok] of [["KLBB", "KLBB", 1], ["T82", "KT82", 1], ["F21", "KF21", 1], ["PAOM", "PAOM", 1], ["CKU", "CKU", 1], ["MYK", "KMYK", 0], ["CKU", "KCKU", 0], ["PAOM", "KOME", 0]])
    assert.equal(!!A.altimFor([m(st)], { id: ap, lat: 20, lon: -60 }), !!ok, `${st} for ${ap}`);
});

// ---- Route's Parameter ----
test("F04: Route: KOME and OME are two entries, KLBB and LBB one airport twice; the message names it", () => {
  const P = (...t) => route(["ROUTE_PARAM"], t).ROUTE_PARAM;
  assert.deepEqual(plain(P("KOME", "OME", "ANC").codes), ["KOME", "PAOM", "PANC"]);
  assert.equal(P("KLBB", "LBB", "AMA").err, "LBB is listed twice in a row"); assert.equal(P("F21", "F21", "AMA").err, "F21 is listed twice in a row");
  assert.equal(P("KT82", "KT82", "AMA").err, "T82 is listed twice in a row");
  assert.equal(P("KOME", "KOME", "ANC").err, "KOME is listed twice in a row");
});

// ---- Whole widgets ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-codes-")), CASES = path.join(tmp, "cases.mjs");
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const DATA = Object.fromEntries(Object.entries(installed({ OME: rec("OME", 64.512, -165.445), PAOM: rec("OME", 64.512, -165.445), MYK: rec("MYK", 61.336, -142.686), CKU: rec("CKU", 60.49, -145.48) })).map(([k, v]) => [k, JSON.stringify(v)]));
const show = (widget, family, param, o = {}) => {
  fs.writeFileSync(CASES, `export const CASES = ${JSON.stringify([{ name: "x", widget, family, param, now: "2026-12-04T02:00:30Z", files: DATA, ...o }])};`);
  const r = spawnSync(process.execPath, [path.join(HERE, "..", "harness", "run-one.mjs"), path.join(SCRIPTS, `${widget}.js`), "x"], { encoding: "utf8", env: { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: CASES } });
  assert.equal(r.status, 0, r.stderr); assert.ok(!/^CRASH /m.test(r.stdout), r.stdout.slice(0, 300));
  return r.stdout.split("\nrequests:")[0].split("\n").slice(1).join("\n");
};
const WIDGETS = [["TDW TAF", "small"], ["TDW TAF", "medium"], ["TDW Large", "large"], ["TDW Runway", "small"], ["TDW Perf", "large"], ["TDW NOTAM", "large"]];
for (const [w, f] of WIDGETS) test(`F04: ${w} (${f}) names KOME as KOME`, () => { const t = show(w, f, "KOME"); assert.match(t, /\bKOME\b/); assert.doesNotMatch(t, /(?<!K)OME\b/); });
test("F04: Route from KOME: not found, never flown from Nome, with Nome in the airport data and in the saved files", () => {
  for (const files of [DATA, { ...DATA, ...Object.fromEntries(Object.entries(apt("KOME", NOME)).map(([k, v]) => [k, JSON.stringify({ ...v, t: Date.parse("2026-12-03T00:00:00Z") })])) }]) {
    const t = show("TDW Route", "large", "KOME CKU 10500", { files });
    assert.match(t, /Couldn't find KOME \(/); assert.doesNotMatch(t, /→ CKU/);
  }
  assert.match(show("TDW Route", "large", "OME CKU 10500"), /PAOM → CKU/);
});
test("F04: MYK opens May Creek's record in Perf and Route", () => {
  assert.doesNotMatch(show("TDW Perf", "large", "MYK"), /isn't in the/);
  assert.match(show("TDW Route", "large", "MYK CKU 10500"), /MYK → CKU/);
});

// ---- The hint (S204-D8) ----
const HINT = /3 letters = US code \(KLHR\)\. Elsewhere use 4 letters/;
for (const [w, f] of WIDGETS.filter(([w]) => w !== "TDW NOTAM")) test(`D8: ${w} (${f}): the hint for LHR; not for KLHR, KOME, a found airport, or without a connection`, () => {
  assert.match(show(w, f, "LHR"), HINT);
  for (const p of ["KLHR", "KOME", "MYK", "CKU", "AMA", "F21"]) assert.doesNotMatch(show(w, f, p), /3 letters/, p);
  assert.doesNotMatch(show(w, f, "LHR", { world: { offline: true } }), /3 letters/);
});
test("D8: Route: the hint for LHR; not for KLHR or KOME, or without a connection", () => {
  assert.match(show("TDW Route", "large", "LHR TDW 10500"), HINT);
  for (const p of ["KLHR TDW 10500", "KOME TDW 10500", "MYK CKU 10500"]) assert.doesNotMatch(show("TDW Route", "large", p), /3 letters/, p);
  assert.doesNotMatch(show("TDW Route", "large", "LHR TDW 10500", { world: { offline: true } }), /3 letters/);
});
