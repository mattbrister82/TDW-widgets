// TDW Route run whole (the built script, in the simulated Scriptable of tests/harness): what the owner sees
// for the Step 3 audit corrections (Dec 2026). Weather, terrain and advisories are made up.
// "protection": right on release #167 too. TDW_TEST_SCRIPTS: another scripts folder (an older release).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), SCRIPTS = process.env.TDW_TEST_SCRIPTS || path.join(HERE, "..", "..", "scripts");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-routerun-")), CASES = path.join(tmp, "cases.mjs");
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const show = (param, o = {}) => {
  fs.writeFileSync(CASES, `export const CASES = ${JSON.stringify([{ name: "x", widget: "TDW Route", family: "large", param, now: "2026-12-04T02:00:30Z", ...o }])};`);
  const r = spawnSync(process.execPath, [path.join(HERE, "..", "harness", "run-one.mjs"), path.join(SCRIPTS, "TDW Route.js"), "x"], { encoding: "utf8", env: { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: CASES } });
  assert.equal(r.status, 0, r.stderr); assert.ok(!/^CRASH /m.test(r.stdout), r.stdout.slice(0, 300));
  return { all: [...r.stdout.matchAll(/^ *"(.*)"  \{\w+ [\d.]+; #/gm)].map((m) => m[1]).join("\n"), strip: [...r.stdout.matchAll(/^  text "(.*)"$/gm)].map((m) => m[1]).filter((x) => /^(VFR|MVFR|IFR|LIFR|N\/A|no TAF)( [A-Z0-9]{3})?$/.test(x)) };
};
const SNL = "TDW SNL 10500";
const box = (la0, lo0, la1, lo1) => [{ lat: la0, lon: lo0 }, { lat: la0, lon: lo1 }, { lat: la1, lon: lo1 }, { lat: la1, lon: lo0 }];
const onRoute = box(34, -100, 36.5, -98), newYork = box(40, -75, 42, -73);
const sig = (coords) => ({ hazard: "CONVECTIVE", altitudeLow1: null, altitudeHi1: 45000, coords });
const cwa = (coords) => ({ hazard: "TS", base: 0, top: 45000, coords });
const gair = (coords) => ({ hazard: "ICE", base: "040", top: "160", coords });

for (const [what, pt] of [["null", null], ["one with no longitude", { lat: 41 }], ["one with a null longitude", { lat: 41, lon: null }]]) {
  test(`ROUTE-002${what === "one with no longitude" ? " protection" : ""}: a SIGMET and a CWA near New York with a damaged point (${what}): counted; the valid ones on the route stay`, () => {
    const r = show(SNL, { world: { sigmets: [sig([...newYork, pt]), sig(onRoute)], cwas: [cwa([...newYork, pt]), cwa(onRoute)] } });
    assert.doesNotMatch(r.all, /Script error/);
    assert.match(r.all, /CONVECTIVE SIGMET SFC–FL450/); assert.match(r.all, /CWA TS SFC–FL450/);
    assert.match(r.all, /Not checked:.*1 CWA unreadable · 1 SIGMET unreadable/);
  });
  test(`ROUTE-002: a G-AIRMET with a damaged point (${what}): named as partly unreadable; the valid areas stay`, () => {
    const plain = show(SNL), r = show(SNL, { world: { gairAdd: [gair([...onRoute, pt])] } });
    assert.match(r.all, /Not checked:.*G-AIRMET ICE partly unreadable \(readable areas shown\)/);
    const areas = (x) => x.all.split("\n").filter((l) => / AIRMET /.test(l) && /nm/.test(l)).map((l) => l.replace(/ · \+\d+ more$/, ""));
    assert.ok(areas(plain).length > 0, plain.all); assert.deepEqual(areas(r), areas(plain));
  });
}
test("ROUTE-003: \"15000 FL150\" is refused, whichever comes first", () => {
  for (const p of ["TDW SNL 15000 FL150", "TDW SNL FL150 15000"]) assert.match(show(p).all, /Parameter: altitude given twice with different values/);
});
test("ROUTE-004: a damaged saved terrain copy and no answer: terrain unknown, never clear; with an answer: as before", () => {
  const damage = { runs: 2, gapMin: 5, editSaved: { file: "terrain-", find: '"d":\\[-?\\d+', put: '"d":[-99999' } };
  const lost = show(SNL, { ...damage, worldSecondRun: { elevFailFrom: 1 } }), back = show(SNL, damage), plain = show(SNL, { runs: 2, gapMin: 5 });
  assert.match(lost.all, /terrain unknown: 97\/97 points/);
  assert.equal(back.all, plain.all);
});
test("ROUTE-005: an advisory named for the faster altitude keeps \"coverage incomplete there\" beside it", () => {
  // Incomplete because one SIGMET far away can't be read
  const p = "TDW CDS SNL 9500", bad = { world: { sigmets: [sig([{ lat: "x", lon: -75 }, ...newYork])] } };
  const line = (o) => show(p, o).all.split("\n").find((l) => /min faster/.test(l)) || "no such line";
  assert.match(line(bad), /ICE AIRMET/); assert.match(line(bad), /coverage incomplete there/);
  assert.match(line({}), /ICE AIRMET/); assert.doesNotMatch(line({}), /incomplete/);
});
test("ROUTE-001: no temperatures: the terrain check says it has no cold correction", () => {
  assert.match(show(SNL, { world: { modelNoTemp: true } }).all, /Not checked:.*terrain: no cold correction/);
  assert.doesNotMatch(show(SNL).all, /cold correction/);
});
const ids = ["KOKC", "KRQO", "KOJA"], ifr = Object.fromEntries(ids.map((id) => [id, { issueMin: 30, opening: { visib: 2, clouds: [{ cover: "OVC", base: 800 }] } }]));
test("Route TAFs: an older download 40 min later: the strip keeps the newer saved TAFs, and says a saved copy is used", () => {
  const p = "TDW SNL 10500 11PM", o = { world: { tafEdit: ifr }, runs: 2, gapMin: 40 };
  const same = show(p, o), older = show(p, { ...o, worldSecondRun: { tafEdit: {} } });
  assert.ok(same.strip.filter((x) => /^IFR/.test(x)).length >= 3, same.strip.join());
  assert.deepEqual(older.strip, same.strip);
  assert.match(older.all, /saved copy.*TAF/); assert.doesNotMatch(same.all, /saved copy/);
});
// Second review of #197 (27 Dec 2026): several warnings at once. What the text holds and in which order; not
// whether a phone shows all of it
const badSig = sig([...newYork, { lat: "x", lon: -74 }]), found = (r, re) => r.all.split("\n").find((l) => re.test(l)) || "";
test("ROUTE-001, 004, 005 protection: combined warnings: each is in the text, the gravest first, and what is left out is counted", () => {
  const a = show("TDW CDS SNL 9500", { world: { sigmets: [badSig], modelNoTemp: true } });
  assert.match(found(a, /min faster/), /coverage incomplete there · ICE AIRMET, O2 required$/);
  assert.match(found(a, /Not checked/), /1 SIGMET unreadable · terrain unknown: \d+ corridor samples · terrain: no cold correction · icing unknown \d+ nm · model partial/);
  const b = show("TDW CDS SNL 13500", { world: { sigmets: [badSig, sig(onRoute)], modelNoTemp: true, elevFailFrom: 2 } }), at = (re) => b.all.split("\n").findIndex((l) => re.test(l));
  assert.ok(at(/crew O2/) > 0 && at(/crew O2/) < at(/CONVECTIVE SIGMET/) && at(/CONVECTIVE SIGMET/) < at(/ICE AIRMET/) && at(/ICE AIRMET/) < at(/Not checked/), b.all);
  assert.match(found(b, /Not checked/), /^⚠️ \d other lines? hidden · Not checked: 1 SIGMET unreadable · terrain unknown: \d+\/\d+ points, \d+ corridor samples · terrain: no cold correction · /);
  const d = show("TDW APA 13500", { world: { sigmets: [badSig], modelNoTemp: true } });
  assert.match(d.all, / BELOW terrain [^\n]*excl\. obstacles\)\n🧊 \(\+2 hazards\) ICE AIRMET/);
});

// ---------- Step 5 of the audit corrections (27 Dec 2026): PERF-012 (D9) in Route ----------
test("PERF-012: an FAA airport record from an old or unknown cycle, downloaded lately: said; a current one isn't", () => {
  const g = "20261203T000000Z", dir = `Airport Data/gen-${g}`, files = (cycle) => ({ "Airport Data/current.json": JSON.stringify({ schema: 3, gen: g, previous: null }),
    [`${dir}/manifest.json`]: JSON.stringify({ schema: 3, gen: g, downloaded: "2026-12-03T00:00:00Z", airports: 1, files: { B: 1 } }),
    [`${dir}/B.json`]: JSON.stringify({ KLBB: [33.66, -101.82, 3282, [["17", "35", 180, 360, 8000, 8000, 8000, 3270, 3260, null, 0, 0, 0, "faa", [8000, 8000, 8000, 8000], [8000, 8000, 8000, 8000], "len", "len", "ASPH"]], "LBB", 8, "faa", cycle] }) });
  assert.match(show("TDW LBB 10500", { files: files("2020-01-02") }).all, /FAA airport data old: LBB \(2020-01-02\)/);
  assert.match(show("TDW LBB 10500", { files: files("junk") }).all, /FAA airport data old: LBB \(undated\)/);
  assert.doesNotMatch(show("TDW LBB 10500", { files: files("2026-11-26") }).all, /airport data old/);
});

// ---------- Device checks of #169 (owner, 27 Dec 2026) ----------
test("a turbulence area too short for \"TURB HI\" on the chart is named \"TURB\" with \"HI\" under it (S204-D10); a longer one in full", () => {
  const go = (coords) => { fs.writeFileSync(CASES, `export const CASES = ${JSON.stringify([{ name: "x", widget: "TDW Route", family: "large", param: SNL, now: "2026-12-04T02:00:30Z",
    world: { gairAdd: [{ hazard: "TURB-HI", base: "100", top: "300", coords }] } }])};`);
    const r = spawnSync(process.execPath, [path.join(HERE, "..", "harness", "run-one.mjs"), path.join(SCRIPTS, "TDW Route.js"), "x"], { encoding: "utf8", env: { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: CASES } });
    return [...r.stdout.matchAll(/^  text "(TURB.*|HI)"$/gm)].map((m) => m[1]); };
  assert.deepEqual(go(box(34, -102.5, 36.5, -101.4)), ["TURB", "HI"]);
  assert.deepEqual(go(onRoute), ["TURB HI"]);
});
