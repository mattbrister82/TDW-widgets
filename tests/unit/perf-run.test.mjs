// TDW Perf run whole at all three sizes (the built script, in the simulated Scriptable of tests/harness):
// what the owner sees for the Step 2 audit corrections (Dec 2026). Weather and runways are made up.
// "protection": right on release #167 too. TDW_TEST_SCRIPTS: another scripts folder (an older release).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), SCRIPTS = process.env.TDW_TEST_SCRIPTS || path.join(HERE, "..", "..", "scripts");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-perfrun-")), CASES = path.join(tmp, "cases.mjs");
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const SIZES = ["small", "medium", "large"];
// Each text with its color, in order
const show = (family, param, o = {}) => {
  fs.writeFileSync(CASES, `export const CASES = ${JSON.stringify([{ name: "x", widget: "TDW Perf", family, param, now: "2026-12-04T02:00:30Z", ...o }])};`);
  const r = spawnSync(process.execPath, [path.join(HERE, "..", "harness", "run-one.mjs"), path.join(SCRIPTS, "TDW Perf.js"), "x"], { encoding: "utf8", env: { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: CASES } });
  assert.equal(r.status, 0, r.stderr); assert.ok(!/^CRASH /m.test(r.stdout), r.stdout.slice(0, 300));
  const t = [...r.stdout.matchAll(/^ *"(.*)"  \{\w+ [\d.]+; (#[0-9A-F]{6})/gm)].map((m) => ({ s: m[1].replace(/\u2060/g, ""), c: m[2] }));
  return { t, all: t.map((x) => x.s).join("\n"), pct: t.filter((x) => /^\d+%$/.test(x.s)) };
};
const GREEN = "#B9F5C9", AMBER = "#FBBF77", RED = "#F87171";
const runway = (tora, len = 9000) => `KNOWN_AIRPORTS.KAPA = { ...KNOWN_AIRPORTS.KAPA, runways: [{ ids: ["17", "35"], hdg: [170, 350], len: ${len}, lda: [${len}, ${len}], elev: [5850, 5850], paved: true, tora: ${tora}, toda: ${tora} }] };`;
const wind = (dir, spd) => ({ wind: { dir, spd, gst: 0 } });

for (const f of SIZES) {
  test(`${f}, protection: a fresh report with no rain or snow keeps green numbers and no age warning`, () => {
    const r = show(f, "KAPA", { world: { metarAge: { KAPA: 59 } } });
    assert.ok(r.pct.some((x) => x.c === GREEN), r.all); assert.doesNotMatch(r.all, /⚠️ (METAR )?7:01 PM/);
  });
  for (const min of [61, 89]) test(`${f}, PERF-011: a report ${min} min old: no green number, and ⚠️ beside its time`, () => {
    const r = show(f, "KAPA", { world: { metarAge: { KAPA: min } } });
    assert.ok(r.pct.length >= 2 && r.pct.every((x) => x.c !== GREEN), r.all);
    const line = r.t.find((x) => /\(1h/.test(x.s)); assert.match(line.s, /⚠️/); assert.equal(line.c, AMBER);
  });
  test(`${f}, PERF-011 protection: at 91 min the report isn't used`, () => {
    assert.doesNotMatch(show(f, "KAPA", { world: { metarAge: { KAPA: 91 } } }).all, /\(1h 31m/);
  });
  test(`${f}, PERF-011 protection: a saved report, over an hour old with no connection, isn't green`, () => {
    const r = show(f, "KAPA", { runs: 2, gapMin: 70, worldSecondRun: { offline: true } });
    assert.ok(r.pct.length >= 2 && r.pct.every((x) => x.c !== GREEN), r.all); assert.match(r.all, /⚠️ [Cc]ached/);
  });
  for (const wx of ["-RA", "-SN BR"]) test(`${f}, PERF-007: ${wx}: no green number, the dry-runway note, the same distances`, () => {
    const r = show(f, "KAPA", { world: { wx: { KAPA: wx } } }), dry = show(f, "KAPA");
    assert.ok(r.pct.length >= 2 && r.pct.every((x) => x.c !== GREEN), r.all); assert.match(r.all, /dry-rwy data|dry runway/);
    assert.deepEqual(r.pct.map((x) => x.s), dry.pct.map((x) => x.s));
    assert.doesNotMatch(r.all, /contaminated/i);
  });
  test(`${f}, PERF-007 protection: showers in the vicinity, or mist, change nothing`, () => {
    for (const wx of ["VCSH", "BR"]) assert.ok(show(f, "KAPA", { world: { wx: { KAPA: wx } } }).pct.some((x) => x.c === GREEN), wx);
  });
  test(`${f}, PERF-006: "LDG 3,600 lb" when a lower weight is entered, not at 3,600 lb`, () => {
    for (const w of [2800, 2900, 3300, 3599]) assert.match(show(f, `KAPA ${w}`).all, /LDG 3,600 lb/, String(w));
    for (const p of ["KAPA 3600", "KAPA"]) assert.doesNotMatch(show(f, p).all, /LDG 3,600 lb/, p);
  });
  test(`${f}, PERF-015: another airport's weather: its name and distance, never green`, () => {
    const r = show(f, "KLBB KAMA", { world: { noAltim: ["KLBB"] } });
    assert.match(r.all, /AMA [^\n]*, 94 nm\)/); assert.ok(r.pct.every((x) => x.c !== GREEN));
    assert.match(show(f, "KLBB KAMA", { world: { noAltim: ["KLBB"], report: { KAMA: { lat: null } } } }).all, /AMA [^\n]*, dist\?\)/);
    assert.doesNotMatch(show(f, "KAPA").all, / nm\)|dist\?/);
  });
  test(`${f}, PERF-003: ROLL mode shows the runway that fits completely`, () => {
    const r = show(f, "KAPA ROLL", { world: wind(170, 8), knownPatch: runway("[2800, 9000]") });
    assert.match(r.all, /Rwy 35/); assert.doesNotMatch(r.all, /ground roll only/);
  });
  test(`${f}, PERF-003: no complete fit: "ground roll only", the 50 ft percentage in red, never "best for wind"`, () => {
    const r = show(f, "KAPA ROLL", { world: wind(170, 8), knownPatch: runway("[2800, 2800]") });
    assert.match(r.all, /Rwy 17/); assert.match(r.all, /ground roll only/i); assert.doesNotMatch(r.all, /best for wind|best usable|most margin/);
    assert.equal(r.t.find((x) => /ground roll only/i.test(x.s)).c, RED);
  });
  test(`${f}, PERF-014: each reason stands with its own runway end`, () => {
    // 17: headwind 12, too short. 35: tailwind 12 and too short
    const why = show(f, "KAPA", { world: wind(170, 12), knownPatch: runway("[2200, 2200]") }).t.find((x) => /NO RUNWAY/.test(x.s)).s;
    const [own, others] = why.split(" · other ends: ");
    assert.match(own, /NO RUNWAY · too short/); assert.doesNotMatch(own, /TW >/);
    assert.equal(others, "TW > 10 kt (AFM limit) · too short");
  });
}

// ---------- ChatGPT's review of #196 (Dec 2026) ----------
const rawRa = (rawWx, o = {}) => ({ world: { report: { KAPA: { wxString: null, rawOb: `METAR KAPA 040143Z 20014G24KT 2SM ${rawWx}OVC006 04/M03 A3011 RMK AO2`, ...o } } } });
for (const f of SIZES) {
  test(`${f}, PERF-003: passed over for its 50 ft distance, the headwind runway is named; the tailwind is shown`, () => {
    const r = show(f, "KAPA ROLL", { world: wind(170, 8), knownPatch: runway("[2800, 9000]") });
    assert.match(r.all, /Rwy 35/); assert.match(r.all, /TW 8/); assert.match(r.all, /17(: 50′| — 50′ takeoff) doesn't fit/);
  });
  test(`${f}, PERF-007: rain only in the raw observation: no green number, the dry-runway note, the same distances`, () => {
    const r = show(f, "KAPA", rawRa("-RA ")), dry = show(f, "KAPA", rawRa(""));
    assert.ok(dry.pct.some((x) => x.c === GREEN), dry.all);
    assert.ok(r.pct.length >= 2 && r.pct.every((x) => x.c !== GREEN), r.all); assert.match(r.all, /RA: dry-rwy data|RA reported: distances are for a dry runway/);
    assert.deepEqual(r.pct.map((x) => x.s), dry.pct.map((x) => x.s));
  });
  test(`${f}, PERF-007: WET keeps its own notes with rain, and its numbers stay amber`, () => {
    const r = show(f, "KAPA WET", rawRa("RA "));
    assert.ok(r.pct.every((x) => x.c !== GREEN)); assert.match(r.all, /WET|wet/); assert.doesNotMatch(r.all, /RA: dry-rwy data|RA reported/);
  });
  test(`${f}, PERF-011: a clock that passes 3,600 s during the run never leaves the colors and the warning apart`, () => {
    // The clock stands at 3,600 s, then at 3,601 s from its k-th reading on: every k
    const at = (k) => show(f, "KAPA", { world: { metarAge: { KAPA: 60 } }, knownPatch: `{ let n = 0; const t = Date.parse("2026-12-04T02:00:30Z"); Date.now = () => { n++; return t + (n > ${k} ? 1000 : 0); }; }` });
    const seen = new Set();
    for (let k = 0; k <= 40; k++) {
      const r = at(k), warned = r.t.some((x) => /⚠️ (METAR )?7:00 PM/.test(x.s)), amber = r.pct.every((x) => x.c !== GREEN);
      assert.equal(amber, warned, `reading ${k}: numbers ${amber ? "amber" : "green"}, warning ${warned ? "shown" : "not shown"}`);
      seen.add(warned);
    }
    assert.equal(seen.size, 2);   // both sides of the threshold were reached
  });
  test(`${f}, PERF-011 protection: another airport's report 61 min old: amber, ⚠️, its name and distance`, () => {
    const r = show(f, "KLBB KAMA", { world: { noAltim: ["KLBB"], metarAge: { KAMA: 61 } } });
    assert.ok(r.pct.every((x) => x.c !== GREEN)); assert.match(r.all, /⚠️ AMA (METAR )?6:59 PM \(1h 1m, 94 nm\)/);
  });
  test(`${f}, PERF-003: ROLL mode with no runway usable still names a 50 ft distance that doesn't fit`, () => {
    // Crosswind over 21 kt on both ends; the ground roll fits, the 50 ft distance doesn't
    const r = show(f, "KAPA ROLL", { world: wind(260, 26), knownPatch: runway("[2900, 2900]") });
    assert.match(r.all, /NO RUNWAY/); assert.match(r.all, /50′ TO \d{3}%|50′ takeoff distance exceeds the runway/);
  });
}
test("large, PERF-003: a ground-roll-only \"More margin\" says so, names its 50 ft percentage, and is red", () => {
  const r = show("large", "KAPA ROLL", { world: wind(170, 4), knownPatch: runway("[2700, 4150]") });
  const i = r.t.findIndex((x) => /^More margin/.test(x.s));
  assert.ok(i > 0, r.all);
  assert.match(r.t[i].s, /ground roll only/); assert.match(r.t[i + 1].s, /50′ TO 1\d\d%/);
  assert.equal(r.t[i + 2].c, RED, JSON.stringify(r.t.slice(i, i + 3)));
});

// ---------- Step 5 of the audit corrections (27 Dec 2026): airport data on all three sizes ----------
// KLBB from Airport Directory data (made up): FAA records with this cycle, downloaded the day before
const RWY = (a, b, h, len = 8000, d = [len, len, len, len], src = "len") => [a, b, h, h + 180, len, d[3], len, 3270, 3260, null, 0, 0, 0, "faa", d, [len, len, len, len], src, "len", "ASPH"];
const lbb = (cycle, rwys = [RWY("17", "35", 180), RWY("08", "26", 90)]) => { const g = "20261203T000000Z", B = JSON.stringify({ KLBB: [33.66, -101.82, 3282, rwys, "LBB", 8, "faa", cycle] }); return { files: { "Airport Data/current.json": JSON.stringify({ schema: 3, gen: g, previous: null }), [`Airport Data/gen-${g}/manifest.json`]: JSON.stringify({ schema: 3, gen: g, downloaded: "2026-12-03T00:00:00Z", airports: 1, files: { B: 1 } }), [`Airport Data/gen-${g}/B.json`]: B } }; };
for (const f of SIZES) {
  test(`${f}, PERF-012 (D9): an old or unknown FAA cycle is said, never green; a current one isn't`, () => {
    let r = show(f, "KLBB", lbb("2020-01-02")); assert.match(r.all, /FAA data old \(2020-01-02\)/); assert.ok(r.pct.length >= 2 && r.pct.every((x) => x.c !== GREEN)); assert.equal(r.t.find((x) => /FAA data old/.test(x.s)).c, AMBER);
    r = show(f, "KLBB", lbb("junk")); assert.match(r.all, /FAA data undated/); r = show(f, "KLBB", lbb("2026-11-26")); assert.doesNotMatch(r.all, /FAA data (old|undated)/); assert.doesNotMatch(r.all, /unusable/);
  });
  test(`${f}, PERF-013: one unusable saved runway: said, the others kept; also when no runway fits, and in ROLL mode`, () => {
    const bad = [RWY("17", "35", 180), RWY("08", "99", 90)];
    let r = show(f, "KLBB", lbb("2026-11-26", bad)); assert.match(r.all, /some rwy records unusable/); assert.match(r.all, /Rwy 17/); assert.ok(r.pct.length >= 2);
    r = show(f, "KLBB", lbb("2020-01-02", [RWY("17", "35", 180, 2000), bad[1]])); assert.match(r.all, /NO RUNWAY/); assert.match(r.all, /unusable/); assert.match(r.all, /FAA data old/);
    r = show(f, "KLBB ROLL", { ...lbb("2020-01-02", [RWY("17", "35", 180, 2900), bad[1]]), world: { wind: { dir: 180, spd: 5, gst: 0 } } }); assert.match(r.all, /unusable/); assert.match(r.all, /FAA data old/);
    // Nothing usable at all, or nothing with performance data
    r = show(f, "KLBB", lbb("2020-01-02", [RWY("17", "35", 180, 100), RWY("08", "26", 90, 100)])); assert.match(r.all, /unusable/); assert.match(r.all, /FAA data old/); assert.equal(r.pct.length, 0);
  });
  test(`${f}, DIR-002: a takeoff run longer than the runway: the runway's length used, and the conflict said`, () => {
    const r = show(f, "KLBB", lbb("2026-11-26", [RWY("17", "35", 180, 5000, [6000, 6000, 5000, 5000], "pub")])); assert.match(r.all, /FAA (data|decl\. dist) conflict/); assert.doesNotMatch(r.all, /6,000/); assert.match(r.all, /Rwy 17/);
  });
}

// ---------- Step 5 review follow-up (27 Dec 2026): S5-F03 (owner's added landing limit, never shown as the FAA's) ----------
test("S5-F03: where the FAA figures conflict, the distances are named planning figures; elsewhere they aren't", () => {
  const go = (f, d, src, thr) => { const a = RWY("17", "35", 180, 6176, d, src); a[11] = thr; return show(f, "KLBB", { ...lbb("2026-11-26", [a]), world: { wind: { dir: 180, spd: 10, gst: 0 } } }).all; };
  let t = go("medium", [5576, 5576, 5576, 5575], "fix", 601); assert.match(t, /of plan LDA 4,975/); assert.match(t, /of plan TORA 5,576/); assert.match(t, /FAA data conflict/); assert.doesNotMatch(t, /of LDA/);
  t = go("large", [5576, 5576, 5576, 5575], "fix", 601); assert.match(t, /Planning TORA 5,576\S* · LDA 4,975/); assert.match(t, /FAA decl\. dist conflict: shorter planning distances used/);
  t = go("medium", [6176, 6176, 6176, 5575], "pub", 601); assert.match(t, /of LDA 5,575/); assert.doesNotMatch(t, /plan |conflict/i);
  t = go("large", [6176, 6176, 6176, 5575], "pub", 601); assert.match(t, /TORA 6,176\S* · LDA 5,575/); assert.doesNotMatch(t, /Planning|conflict/);
});

// ---------- Step 5 closing verification (27 Dec 2026): S5-F06, the whole script ----------
test("S5-F06: NEAREST with a changed saved position list: still the airport that's really nearest", () => {
  const near = { location: [33.7, -101.8], world: { wind: { dir: 180, spd: 10, gst: 0 } } }, b = lbb("2026-11-26"), list = (a, extra) => ({ ...b, files: { ...b.files, "notam-airport-index.json": JSON.stringify({ v: 2, updated: "20261203T000000Z", a, ...extra }) } });
  const good = show("medium", "NEAREST", { ...b, ...near }); assert.match(good.all, /LBB/);
  for (const extra of [{}, { sum: null }, { sum: "0".repeat(64) }]) { const r = show("medium", "NEAREST", { ...list([["KAPA", 33.7, -101.8], ["KLBB", 50, -50]], extra), ...near }); assert.match(r.all, /LBB/); assert.doesNotMatch(r.all, /APA/); }
});
