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
    const r = show(f, "KAPA ROLL", { world: wind(170, 8), knownPatch: runway("[4200, 9000]") });
    assert.match(r.all, /Rwy 35/); assert.doesNotMatch(r.all, /ground roll only/);
  });
  test(`${f}, PERF-003: no complete fit: "ground roll only", the 50 ft percentage in red, never "best for wind"`, () => {
    const r = show(f, "KAPA ROLL", { world: wind(170, 8), knownPatch: runway("[4200, 4200]") });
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
