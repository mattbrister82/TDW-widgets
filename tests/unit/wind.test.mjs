// Runway wind components and ranking (src/core/wind.js, src/core/wind-range.js).
// Expected values are worked out by hand from the definitions in the code's comments:
// headwind = speed × cos(angle), crosswind = speed × sin(angle), headwind rounded down,
// tailwind and crosswind rounded up.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore } from "./load-core.mjs";
// Objects from the sandbox have its own prototypes: compared as plain data
const plain = (o) => JSON.parse(JSON.stringify(o));
// -0 and 0 show the same on the widget ("XW 0")
const zero = (v) => assert.ok(v === 0, `expected 0, got ${v}`);

const C = loadCore(["core/airport.js", "core/wind.js"],
  ["components", "windCheck", "rangeChecked", "rankRunways", "rangeWorst", "windRange", "normalize"]);
const TDW_SITE = { lat: 35.17, lon: -101.83, elevFt: 3649, magVarEast: 6, exact: true, runways: [
  { id: "17", hdg: 172 }, { id: "35", hdg: 352 }, { id: "05", hdg: 50 }, { id: "23", hdg: 230 }] };

test("straight down the runway: all headwind", () => {
  const c = C.components(270, 10, 270);
  assert.equal(c.hw, 10); zero(c.xw);
});
test("30° off: headwind rounded down, crosswind rounded up, side from the right", () => {
  const c = C.components(300, 20, 270);          // 20 cos 30 = 17.32, 20 sin 30 = 10.00
  assert.equal(c.hw, 17); assert.equal(c.xw, 10); assert.equal(c.side, "R");
});
test("wind from the left", () => {
  const c = C.components(240, 20, 270);
  assert.equal(c.side, "L"); assert.equal(c.xw, 10);
});
test("straight tailwind", () => {
  const c = C.components(90, 10, 270);
  assert.equal(c.hw, -10); zero(c.xw);
});
test("a 0.3 kt tailwind shows as TW 1, never 0", () => {
  const c = C.components(270 + 91.72, 10, 270);  // 10 cos 91.72° = -0.30
  assert.equal(c.hw, -1);
});
test("crosswind of 5.02 kt rounds up to 6", () => {
  const c = C.components(270 + 30.1, 10, 270);   // 10 sin 30.1° = 5.015
  assert.equal(c.xw, 6);
});
test("angles wrap correctly across north", () => {
  assert.equal(C.normalize(350 - 10), -20);
  const c = C.components(10, 10, 350);           // 20° off, from the right
  assert.equal(c.side, "R"); assert.equal(c.hw, 9); assert.equal(c.xw, 4);
});

test("wind checks: calm, VRB, missing direction, invalid values", () => {
  assert.deepEqual(plain(C.windCheck({ wspd: 0, wdir: 0 })), { spd: 0, gst: 0, dir: 0 });
  assert.equal(C.windCheck({ wspd: 8, wdir: "VRB" }).dir, "VRB");
  assert.equal(C.windCheck({ wspd: 8, wdir: null }).dir, null);      // missing, not north
  assert.ok(C.windCheck({ wspd: 10, wgst: 10, wdir: 180 }).bad);     // gust not above the wind
  assert.ok(C.windCheck({ wspd: 0, wgst: 15, wdir: 180 }).bad);      // calm with gusts
  assert.ok(C.windCheck({ wspd: 10, wdir: 0 }).bad);                 // 000 only with calm
  assert.ok(C.windCheck({ wspd: 10, wdir: 365 }).bad);
  assert.ok(C.windCheck({}).none);                                    // never treated as calm
});

test("variable range: worst case between 120 and 240 on runway 18", () => {
  const w = C.rangeWorst({ from: 120, to: 240 }, 20, 180);   // ends 60° off: xw 17.32, hw 10
  assert.ok(Math.abs(w.xw - 17.3205) < 1e-3); assert.equal(w.tw, 0); assert.ok(Math.abs(w.hw - 10) < 1e-9);
});
test("variable range across the tail: tailwind found", () => {
  const w = C.rangeWorst({ from: 330, to: 30 }, 10, 180);    // includes 360 = straight tailwind
  assert.ok(Math.abs(w.tw - 10) < 1e-9);
});
test("full-circle range: the whole wind can be crosswind and tailwind", () => {
  assert.deepEqual(plain(C.rangeWorst({ from: 100, to: 100, span: 360 }, 15, 170)), { xw: 15, tw: 15, hw: -15 });
});
test("METAR variable group is read from the raw report; malformed groups flagged", () => {
  assert.deepEqual(plain(C.windRange({ rawOb: "KAMA 070253Z 18015G25KT 120V240 10SM" })), { from: 120, to: 240 });
  assert.equal(C.rangeChecked({ rawOb: "KAMA 070253Z 18015KT 12V240 10SM" }).bad, true);
  assert.equal(C.rangeChecked({ rawOb: "KAMA 070253Z 18015KT 120V120 10SM" }).bad, true);
});

test("TDW, wind 200° true 14G24: runway 17 best, HW 12, XW 6R gust 9 (variation 6E)", () => {
  C.setSite(TDW_SITE);
  // 200 - 6 = 194 magnetic; runway 17 = 172: 22° off. 14 cos 22 = 12.98, 14 sin 22 = 5.24,
  // 24 sin 22 = 8.99
  const r = C.rankRunways({ wspd: 14, wgst: 24, wdir: 200, rawOb: "" });
  assert.equal(r.mode, "wind");
  const b = r.list[0];
  assert.equal(b.id, "17"); assert.equal(b.hw, 12); assert.equal(b.xw, 6); assert.equal(b.side, "R"); assert.equal(b.gxw, 9);
});
test("paved runway preferred over a better-aligned grass one, and the grass one is named", () => {
  C.setSite({ ...TDW_SITE, runways: [{ id: "17", hdg: 170 }, { id: "35", hdg: 350 },
    { id: "08", hdg: 80, surf: "grass" }, { id: "26", hdg: 260, surf: "grass" }] });
  const r = C.rankRunways({ wspd: 20, wdir: 86, rawOb: "" });       // 80° magnetic: straight down grass 08
  assert.equal(r.list[0].surf ?? null, null);
  assert.equal(r.unpavedBetter.id, "08");
});
test("no magnetic variation known: no runway ranked", () => {
  C.setSite({ ...TDW_SITE, exact: false, magVarUnknown: true });
  assert.equal(C.rankRunways({ wspd: 10, wdir: 200, rawOb: "" }).mode, "novar");
});
test("calm, variable and missing wind are never ranked", () => {
  C.setSite(TDW_SITE);
  assert.equal(C.rankRunways({ wspd: 0, wdir: 0, rawOb: "" }).mode, "calm");
  assert.equal(C.rankRunways({ wspd: 6, wdir: "VRB", rawOb: "" }).mode, "variable");
  assert.equal(C.rankRunways({ wdir: 180, rawOb: "" }).mode, "nowind");
});
