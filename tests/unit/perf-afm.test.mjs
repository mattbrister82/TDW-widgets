// TDW Perf's SR22T performance math (src/widgets/perf.js) against the AFM (P/N 44767-001 Rev 1).
// The expected numbers come from tests/unit/fixtures/afm-sr22t-tables.json (taken from the AFM,
// not from the widget) and from the AFM's correction notes (5-20, 5-22, 5-60, 5-62), worked by hand.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import { loadCore, DateFormatter, Color } from "./load-core.mjs";

const AFM = JSON.parse(fs.readFileSync(new URL("./fixtures/afm-sr22t-tables.json", import.meta.url), "utf8"));
const W = "widgets/perf";   // Perf's section files (widgets/perf.js includes them)
const load = (param) => loadCore(["core/airport.js", `${W}/settings.js`, `${W}/afm-tables.js`, `${W}/performance.js`],
  ["POH", "lookup", "takeoff", "landing", "weightBlend", "windOn", "slopePct", "WT_INTERP", "AC_ON", "LDG_FLAPS",
    "SAFETY_FACTOR", "MAX_CREDIT", "MAX_TAKEOFF_WEIGHT_LB", "MAX_AIRPORT_ELEV_FT", "MIN_TAKEOFF_TEMP_C", "TW_LIMIT_KT", "XW_LIMIT_KT"],
  { DateFormatter, Color, args: { widgetParameter: param }, config: { runsInWidget: false } });
const P = load("");            // A/C on (the default), landing flaps 100%
const NOAC = load("NOAC");
const F50 = load("FLAP50");

const CALM = { hw: 0, tw: 0, xw: 0, gxw: 0 };
const end = (o = {}) => ({ slope: 0, paved: true, tora: 20000, toda: 20000, lda: 20000, obsTO: false, ...o });
const up = (v) => Math.ceil(v - 1e-9);
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("all 528 table entries match the AFM fixture (5-21, 5-23, 5-61, 5-63)", () => {
  let n = 0;
  for (const k of ["to3600", "to2900", "ldg100", "ldg50"]) {
    for (const kind of ["roll", "total"]) {
      assert.equal(P.POH[k][kind].length, 11);
      for (let i = 0; i < 11; i++) {
        assert.equal(P.POH[k][kind][i].length, 6);
        for (let j = 0; j < 6; j++) { assert.equal(P.POH[k][kind][i][j], AFM[k][kind][i][j], `${k} ${kind} row ${i} col ${j}`); n++; }
      }
    }
  }
  assert.equal(n, 528);
});

test("table grid points come back exactly; no extrapolation past 10,000 ft or 50 °C", () => {
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 5; j++) assert.equal(P.lookup(AFM.to3600.total, i * 1000, j * 10), AFM.to3600.total[i][j]);
  assert.equal(P.lookup(AFM.to3600.roll, 10000, 50), 3789);
  // Above the tables: no number at all, never the edge value (review of #164, PERF-004)
  assert.ok(Number.isNaN(P.lookup(AFM.to3600.roll, 12000, 60)));
  assert.ok(Number.isNaN(P.lookup(AFM.to3600.roll, 10001, 20)));
  assert.ok(Number.isNaN(P.lookup(AFM.ldg100.total, 5000, 50.1)));
});

test("bilinear interpolation between rows and columns", () => {
  // 4,500 ft, 25 °C: the mean of the four corners
  const t = AFM.to3600.roll, exp = (t[4][2] + t[4][3] + t[5][2] + t[5][3]) / 4;
  near(P.lookup(t, 4500, 25), exp);
});

test("below 0 °C uses the 0 °C column (AFM 5-3); below sea level uses the SL row", () => {
  assert.equal(P.lookup(AFM.ldg100.total, 3000, -40), AFM.ldg100.total[3][0]);
  assert.equal(P.lookup(AFM.ldg100.total, 3000, -10), P.lookup(AFM.ldg100.total, 3000, 0));
  assert.equal(P.lookup(AFM.to3600.total, -500, 20), AFM.to3600.total[0][2]);
});

test("required case: 3,600 lb, 4,000 ft PA, 20 °C, calm, dry, level, paved", () => {
  const off = NOAC.takeoff(4000, 20, 3600, end(), CALM);
  assert.equal(up(off.roll), 2045); assert.equal(up(off.total), 2748);
  const on = P.takeoff(4000, 20, 3600, end(), CALM);
  assert.equal(up(on.roll), 2145); assert.equal(up(on.total), 2898);
  const l100 = P.landing(4000, 20, end(), CALM, P.POH.ldg100), l50 = P.landing(4000, 20, end(), CALM, P.POH.ldg50);
  assert.equal(up(l100.roll), 1388); assert.equal(up(l100.total), 2848); assert.equal(up(l50.total), 3121);
  // × 1.25, rounded up (A/C on)
  assert.equal(P.SAFETY_FACTOR, 1.25);
  assert.equal(up(on.rollNeed), 2682); assert.equal(up(on.obsNeed), 3623);
  assert.equal(up(l100.need), 3560); assert.equal(up(l50.need), 3902);
});

test("weights: 3,600 and 2,900 lb are the AFM tables; between is a straight line (estimate); below 2,900 uses 2,900", () => {
  const at = (wt) => NOAC.takeoff(4000, 20, wt, end(), CALM);
  assert.equal(at(3600).total, AFM.to3600.total[4][2]);
  assert.equal(at(2900).total, AFM.to2900.total[4][2]);
  near(at(3250).total, (AFM.to3600.total[4][2] + AFM.to2900.total[4][2]) / 2);
  assert.equal(at(2500).total, AFM.to2900.total[4][2]);
  assert.equal(P.WT_INTERP(3250), true); assert.equal(P.WT_INTERP(3600), false); assert.equal(P.WT_INTERP(2900), false);
  assert.equal(P.WT_INTERP(2500), false);
});

test("landing has no weight correction: the 3,600 lb tables at any weight", () => {
  // landing() takes no weight at all; the footer says "LDG 3,600 lb"
  assert.equal(P.landing.length, 5);
});

test("AFM limitations and planning thresholds", () => {
  assert.equal(P.MAX_TAKEOFF_WEIGHT_LB, 3600); assert.equal(P.MAX_AIRPORT_ELEV_FT, 10000);
  assert.equal(P.MIN_TAKEOFF_TEMP_C, -40); assert.equal(P.TW_LIMIT_KT, 10);
  assert.equal(P.XW_LIMIT_KT, 21);   // planning threshold (demonstrated crosswind), not a limitation
});

test("wind: takeoff -10% per 12 kt headwind, +10% per 2 kt tailwind; landing -10% per 13 kt", () => {
  const to0 = NOAC.takeoff(4000, 20, 3600, end(), CALM);
  near(NOAC.takeoff(4000, 20, 3600, end(), { hw: 12, tw: 0 }).total, to0.total * 0.9);
  near(NOAC.takeoff(4000, 20, 3600, end(), { hw: 0, tw: 2 }).total, to0.total * 1.1);
  const l0 = P.landing(4000, 20, end(), CALM, P.POH.ldg100);
  near(P.landing(4000, 20, end(), { hw: 13, tw: 0 }, P.POH.ldg100).total, l0.total * 0.9);
  near(P.landing(4000, 20, end(), { hw: 0, tw: 4 }, P.POH.ldg100).total, l0.total * 1.2);
});

test("tailwind 9, 10, 11 kt from directly behind; gusts and variable winds count against the limit", () => {
  const behind = (spd, gst = null) => P.windOn({ wdir: 360, wspd: spd, wgst: gst, rawOb: "" }, 180, 0);
  for (const [s, ok] of [[9, true], [10, true], [11, false]]) {
    const w = behind(s); near(w.tw, s); assert.equal(w.tw <= P.TW_LIMIT_KT, ok, `${s} kt`);
  }
  near(behind(8, 12).tw, 12);                                     // the gust, not the steady wind
  const v = P.windOn({ wdir: "VRB", wspd: 6, wgst: null, rawOb: "" }, 180, 0);
  assert.equal(v.hw, 0); assert.equal(v.tw, 6);                   // variable: no headwind credit
  // Headwind credit from the steady wind only, never the gust
  near(P.windOn({ wdir: 180, wspd: 10, wgst: 20, rawOb: "" }, 180, 0).hw, 10);
});

test("grass: takeoff +15% (wet +30%), landing +20% of ground roll, on roll and total", () => {
  const to0 = NOAC.takeoff(4000, 20, 3600, end(), CALM), tg = NOAC.takeoff(4000, 20, 3600, end({ paved: false, surf: "grass" }), CALM);
  near(tg.roll - to0.roll, 0.15 * 2045); near(tg.total - to0.total, 0.15 * 2045);
  const l0 = P.landing(4000, 20, end(), CALM, P.POH.ldg100), lg = P.landing(4000, 20, end({ paved: false, surf: "grass" }), CALM, P.POH.ldg100);
  near(lg.total - l0.total, 0.20 * AFM.ldg100.roll[4][2]);
});

test("slope: takeoff uphill +22% / downhill -7% per 1% at SL; landing uphill -9% / downhill +27%", () => {
  const r0 = AFM.to3600.roll[0][2];
  const t0 = NOAC.takeoff(0, 20, 3600, end(), CALM);
  near(NOAC.takeoff(0, 20, 3600, end({ slope: 1 }), CALM).roll - t0.roll, 0.22 * r0);
  near(NOAC.takeoff(0, 20, 3600, end({ slope: -1 }), CALM).roll - t0.roll, -0.07 * r0);
  near(P.slopePct(5000, true), 30); near(P.slopePct(10000, false), 14);
  const lr = AFM.ldg100.roll[0][2], l0 = P.landing(0, 20, end(), CALM, P.POH.ldg100);
  near(P.landing(0, 20, end({ slope: 1 }), CALM, P.POH.ldg100).roll - l0.roll, -0.09 * lr);
  near(P.landing(0, 20, end({ slope: -1 }), CALM, P.POH.ldg100).roll - l0.roll, 0.27 * lr);
});

test("combined corrections: tailwind penalty also grows the grass and uphill additions (conservative order)", () => {
  const r0 = AFM.to3600.roll[4][2], tot0 = AFM.to3600.total[4][2];
  const t = NOAC.takeoff(4000, 20, 3600, end({ paved: false, surf: "grass" }), { hw: 0, tw: 4 });
  near(t.total, tot0 * 1.2 + 0.15 * r0 * 1.2);
  // A/C increment scaled with a tailwind (never less than +100 / +150)
  const a = P.takeoff(4000, 20, 3600, end(), { hw: 0, tw: 4 });
  near(a.total, tot0 * 1.2 + 150 * 1.2);
});

test("headwind and downhill credits together never cut a distance by more than 20%", () => {
  const t0 = NOAC.takeoff(0, 20, 3600, end(), CALM);
  const t = NOAC.takeoff(0, 20, 3600, end({ slope: -2 }), { hw: 30, tw: 0 });   // 25% + 14% asked
  assert.equal(t.capped, true);
  near(t.total, t0.total * (1 - P.MAX_CREDIT)); near(t.roll, t0.roll * (1 - P.MAX_CREDIT));
  const small = NOAC.takeoff(0, 20, 3600, end(), { hw: 12, tw: 0 });           // 10%: not capped
  assert.equal(small.capped, false);
  const l0 = P.landing(0, 20, end(), CALM, P.POH.ldg100);
  const l = P.landing(0, 20, end({ slope: 2 }), { hw: 26, tw: 0 }, P.POH.ldg100);
  assert.equal(l.capped, true); near(l.total, l0.total * 0.8);
});

test("landing flaps: default 100%; FLAP50 selects 50%", () => {
  assert.equal(P.LDG_FLAPS, 100); assert.equal(F50.LDG_FLAPS, 50);
  assert.equal(P.AC_ON, true); assert.equal(NOAC.AC_ON, false);
});

test("invalid inputs never give a number", () => {
  const t = P.takeoff(NaN, 20, 3600, end(), CALM);
  assert.ok(!Number.isFinite(t.total) && t.pct === Infinity);
  const l = P.landing(4000, NaN, end(), CALM, P.POH.ldg100);
  assert.ok(!Number.isFinite(l.total) && l.pct === Infinity);
  assert.equal(P.takeoff(4000, 20, 3600, end({ tora: 0 }), CALM).pct, Infinity);
});
