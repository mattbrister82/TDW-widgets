// TDW Large run whole (the built script, in the simulated Scriptable of tests/harness): where its density
// altitude, altimeter and temperature come from (Step 6 of the audit corrections, LARGE-001, Dec 2026).
// Weather is made up. "protection": right on the code before the correction too.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), SCRIPTS = process.env.TDW_TEST_SCRIPTS || path.join(HERE, "..", "..", "scripts");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-largerun-")), CASES = path.join(tmp, "cases.mjs");
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const AMBER = "#FBBF77";
const show = (param, world = {}, o = {}) => {
  fs.writeFileSync(CASES, `export const CASES = ${JSON.stringify([{ name: "x", widget: "TDW Large", family: "large", param, now: "2026-12-04T02:00:30Z", fixedClock: true, world, ...o }])};`);
  const r = spawnSync(process.execPath, [path.join(HERE, "..", "harness", "run-one.mjs"), path.join(SCRIPTS, "TDW Large.js"), "x"], { encoding: "utf8", env: { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: CASES } });
  assert.equal(r.status, 0, r.stderr); assert.ok(!/^CRASH /m.test(r.stdout), r.stdout.slice(0, 300));
  const t = [...r.stdout.matchAll(/^ *"(.*)"  \{\w+ [\d.]+; (#[0-9A-F]{6})/gm)].map((m) => ({ s: m[1].replace(/\u2060/g, ""), c: m[2] }));
  // The performance line: from the density altitude to the divider
  const i = t.findIndex((x) => /^DA/.test(x.s)), line = i < 0 ? [] : t.slice(i, t.findIndex((x) => x.s === "TAF" || /^TAF not|^No TAF/.test(x.s)));
  return { t, all: t.map((x) => x.s).join("\n"), line: line.map((x) => x.s).join(" | "), c: line.map((x) => x.c), metar: [...r.stdout.matchAll(/GET .*\/metar\?ids=(\S+?)&/g)].map((m) => m[1]) };
};
// Values that tell the reports apart: this airport's newest, its older one, the backup's
const OLD = { temp: 11, dewp: 2, altim: 1010 }, BK = { temp: 21, dewp: 5, altim: 1000 };
const P = "KLBB KAMA", bkOnly = (own) => ({ report: { KLBB: own, KAMA: BK } });

test("LARGE-001 protection: this airport's own complete report: its values, no station named, one request", () => {
  const r = show(P, { report: { KAMA: BK } }); assert.match(r.line, /^DA≈[\d,]+′ \| Alt 30\.11 \| 4° \/ −3°C$/); assert.ok(r.c.every((c) => c !== AMBER)); assert.deepEqual(r.metar, ["KLBB,KAMA"]);
});
test("LARGE-001: no usable temperature or altimeter at the airport: the backup's report from the same answer, all of it, with station and age, amber, no more requests", () => {
  for (const own of [{ temp: null }, { altim: null }, { temp: "x" }, { temp: 99 }, { altim: 100 }, { altim: 3011 }, { dewp: "x" }, { dewp: 30 }, { temp: null, altim: null }]) {
    const r = show(P, bkOnly(own)), why = JSON.stringify(own); assert.match(r.line, /^DA≈[\d,]+′ \| Alt 29\.53 \| 21° \/ 5°C \| AMA 17m old, \d+ nm$/, why); assert.ok(r.c.every((c) => c === AMBER), why); assert.deepEqual(r.metar, ["KLBB,KAMA"]);
  }
});
test("LARGE-001: the airport's own older complete report comes before the backup's: never a mix, its age said", () => {
  const w = (own, more) => ({ ...bkOnly(own), metarMore: [{ id: "KLBB", ageMin: 45, ...OLD, ...more }] });
  let r = show(P, w({ temp: null })); assert.match(r.line, /^DA≈[\d,]+′ \| Alt 29\.83 \| 11° \/ 2°C \| LBB 45m old$/); assert.ok(r.c.every((c) => c === AMBER));
  r = show(P, w({ altim: null })); assert.match(r.line, /Alt 29\.83 \| 11° \/ 2°C \| LBB 45m old/, "the newest one's temperature isn't used with the older one's altimeter");
  r = show(P, w({ temp: null }, { ageMin: 89 })); assert.match(r.line, /LBB 1h 29m old/);
  r = show(P, w({ temp: null }, { ageMin: 91 })); assert.match(r.line, /AMA 17m old/, "over 90 min: not used");
  r = show(P, w({ temp: null }, { temp: null })); assert.match(r.line, /AMA 17m old/, "incomplete too");
  r = show(P, w({})); assert.match(r.line, /Alt 30\.11 \| 4° \/ −3°C$/, "the newest one is complete: used");
});
test("LARGE-001: none suitable: \"DA unavailable\", and only this airport's own readable values beside it", () => {
  let r = show(P, { report: { KLBB: { temp: null }, KAMA: { temp: null } } }); assert.match(r.line, /^DA unavailable \| Alt 30\.11$/);
  r = show(P, { report: { KLBB: { altim: null }, KAMA: { altim: null } } }); assert.match(r.line, /^DA unavailable \| 4° \/ −3°C$/);
  r = show(P, { report: { KLBB: { temp: null, altim: null }, KAMA: { temp: 99 } } }); assert.equal(r.line, "DA unavailable");
  r = show(P, { report: { KLBB: { temp: null, altim: 100 }, KAMA: { temp: null } } }); assert.equal(r.line, "DA unavailable", "an impossible altimeter isn't shown");
  r = show("KLBB", { report: { KLBB: { temp: null } } }); assert.match(r.line, /^DA/);
  r = show(P, { metarStatus: 204 }); assert.equal(r.line, "DA unavailable", "no report at all");
});
test("LARGE-001: this airport's report over an hour old, or the backup's: amber with its age; at 60 min or less, as usual", () => {
  let r = show(P, { metarAge: { KLBB: 61 } }); assert.match(r.line, /4° \/ −3°C \| LBB 1h 1m old$/); assert.ok(r.c.every((c) => c === AMBER));
  r = show(P, { metarAge: { KLBB: 60 } }); assert.match(r.line, /4° \/ −3°C$/); assert.ok(r.c.every((c) => c !== AMBER));
  r = show(P, { ...bkOnly({ temp: null }), metarAge: { KAMA: 75 } }); assert.match(r.line, /AMA 1h 15m old, \d+ nm$/);
  r = show(P, { ...bkOnly({ temp: null }), metarAge: { KAMA: 91 } }); assert.match(r.line, /^DA unavailable \| Alt 30\.11$/);
});
test("LARGE-001: the airport's current weather stays its own: only the performance line names the backup", () => {
  const r = show(P, bkOnly({ temp: null })), ok = show(P, { report: { KAMA: BK } }), cut = (x) => x.all.replace(x.line.split(" | ").join("\n"), "");
  assert.equal(cut(r).trim(), cut(ok).trim());
});
test("LARGE-001: no dewpoint: still used, and said; no connection: the saved report with its age, amber, only when it's complete", () => {
  let r = show(P, bkOnly({ dewp: null })); assert.match(r.line, /^DA≈[\d,]+′ \| Alt 30\.11 \| no dewpt$/);
  const off = { runs: 2, gapMin: 30, worldSecondRun: { offline: true } };
  r = show(P, { report: { KAMA: BK } }, off); assert.match(r.line, /Alt 30\.11 \| 4° \/ −3°C \| cached 7:43 PM \(47m\)$/); assert.ok(r.c.every((c) => c === AMBER));
  r = show(P, { report: { KLBB: { temp: 99 }, KAMA: BK } }, off); assert.equal(r.line, "DA unavailable", "a saved impossible temperature isn't used");
});
test("LARGE-001: an automatic backup found only this run: asked once, only when the airport's report can't be used", () => {
  const need = show("KAPA", { report: { KAPA: { temp: null }, KBKF: BK } }), fine = show("KAPA"); assert.match(need.line, /^DA≈[\d,]+′ \| Alt 29\.53 \| 21° \/ 5°C \| BKF 17m old, \d+ nm$/); assert.deepEqual([need.metar.sort(), fine.metar], [["KAPA", "KBKF"], ["KAPA"]]);
  const alone = show("KCDS", { report: { KCDS: { temp: null } } }); assert.match(alone.line, /^DA unavailable \| Alt 30\.11$/, "no backup within 60 nm"); assert.deepEqual(alone.metar, ["KCDS"]);
});

// ---------- Step 6 review (27 Dec 2026): S6-F01, D6 disclosure ----------
// Seconds, not rounded minutes, with the simulated clock standing still
const BADGE_AMBER = "#FFD9A8", ageS = (id, s) => ({ metarAge: { [id]: s / 60 } });
test("S6-F01: over 60 min by its actual age, a second is enough: the density altitude line, the badge and the METAR line all amber; the age shown is still rounded", () => {
  for (const [s, old] of [[3570, false], [3599, false], [3600, false], [3601, true], [3615, true], [3629, true], [3630, true], [3660, true]]) {
    const r = show(P, ageS("KLBB", s)), badge = r.t.find((x) => / old$/.test(x.s) && !/LBB|AMA/.test(x.s)), bottom = r.t.find((x) => /METAR \d/.test(x.s));
    assert.equal(r.c.every((c) => c === AMBER), old, `${s} s`); assert.equal(/LBB 1h( 1m)? old$/.test(r.line), old, `${s} s: ${r.line}`); assert.equal(badge.c === BADGE_AMBER, old, `${s} s, badge`); if (bottom) assert.equal(/⚠️/.test(bottom.s), old, `${s} s, ${bottom.s}`);
  }
  // 60 min and 0.4 s
  assert.match(show(P, ageS("KLBB", 3600), { now: "2026-12-04T02:00:30.400Z" }).line, /LBB 1h old$/);
});
test("S6-F01: 90 min, by the actual age: not used a second later; the same for an older report and the backup's", () => {
  assert.match(show(P, { report: { KAMA: BK }, ...ageS("KLBB", 5400) }).line, /LBB 1h 30m old$/); assert.match(show(P, { report: { KAMA: BK }, ...ageS("KLBB", 5401) }).line, /AMA 17m old/); assert.match(show(P, { report: { KAMA: BK }, ...ageS("KLBB", 5400) }, { now: "2026-12-04T02:00:30.400Z" }).line, /AMA 17m old/);
  const older = (s) => show(P, { ...bkOnly({ temp: null }), metarMore: [{ id: "KLBB", ageMin: s / 60, ...OLD }] }).line; assert.match(older(5400), /LBB 1h 30m old$/); assert.match(older(5401), /AMA 17m old/);
  assert.match(show(P, { ...bkOnly({ temp: null }), ...ageS("KAMA", 5400) }).line, /AMA 1h 30m old/); assert.match(show(P, { ...bkOnly({ temp: null }), ...ageS("KAMA", 5401) }).line, /^DA unavailable/);
});
test("D6: a backup's density altitude always names its station, age and distance, first among the notes, all amber, near or far", () => {
  for (const [p, own, id, nm] of [["KLBB KAMA", "KLBB", "AMA", 94], ["KLBB KAPA", "KLBB", "APA", null], ["KAMA KBGD", "KAMA", "BGD", 33]]) {
    const r = show(p, { report: { [own]: { temp: null }, [`K${id}`]: { ...BK, dewp: null } } }); assert.match(r.line, new RegExp(`\\| ${id} 17m old, ${nm || "\\d{3}"} nm, no dewpt$`)); assert.ok(r.c.length === 3 && r.c.every((c) => c === AMBER), r.line); assert.doesNotMatch(r.line, new RegExp(own.slice(1)));
  }
});
