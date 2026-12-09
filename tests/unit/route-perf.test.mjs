// TDW Route's SR22T climb, cruise and fuel numbers (src/widgets/route.js) against the AFM
// (P/N 44767-001 Rev 1, 5-38 to 5-42). Expected values come from
// tests/unit/fixtures/afm-sr22t-climb-cruise.json (taken from the AFM, not from the widget).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import { loadCore, DateFormatter, Color } from "./load-core.mjs";

const AFM = JSON.parse(fs.readFileSync(new URL("./fixtures/afm-sr22t-climb-cruise.json", import.meta.url), "utf8"));
const W = "widgets/route.js";
const R = loadCore(["core/airport.js",
  { file: W, from: "// ---------- Route settings ----------", to: "// ---------- Route colors ----------", raw: true },
  { file: W, from: "// ---------- Profile ----------", to: "// ---------- Downloads ----------", raw: true }],
  ["CLIMB_TABLE", "CRUISE_TABLE", "CRUISE_GPH", "AC_CRUISE_LOSS_KT", "TAXI_GAL", "USABLE_GAL", "climbAt", "climbAltAtNm",
    "cruiseTas", "climbTas", "isaT", "profile", "tasFor"],
  { DateFormatter, Color, args: { widgetParameter: "" }, config: { runsInWidget: false } });
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("cruise-climb table matches the AFM (5-38/39), SL to 25,000 ft", () => {
  assert.equal(R.CLIMB_TABLE.length, 26);
  AFM.climb.rows.forEach(([ft, min, gal, nm], i) => {
    assert.equal(ft, i * 1000);
    assert.deepEqual([...R.CLIMB_TABLE[i]], [min, gal, nm], `${ft} ft`);
  });
});

test("75% cruise table matches the AFM (5-40 to 5-42)", () => {
  assert.equal(R.CRUISE_TABLE.length, AFM.cruise75.rows.length);
  AFM.cruise75.rows.forEach(([ft, gph, a, b, c], i) => {
    assert.deepEqual([...R.CRUISE_TABLE[i]], [ft, a, b, c], `${ft} ft`);
    assert.equal(gph, R.CRUISE_GPH);
  });
  assert.equal(R.TAXI_GAL, 1.5); assert.equal(R.USABLE_GAL, 92); assert.equal(R.AC_CRUISE_LOSS_KT, 2);
});

test("climb lookups and interpolation", () => {
  const c = R.climbAt(10000);
  near(c.min, 11.4); near(c.gal, 3.5); near(c.nm, 24.7);
  near(R.climbAt(3500).nm, (6.7 + 9.1) / 2);
  near(R.climbAltAtNm(24.7), 10000, 1e-6);
  near(R.climbAltAtNm(R.climbAt(7300).nm), 7300, 1e-6);
});

test("cruise TAS: AFM table minus 2 kt for the A/C, by altitude and temperature", () => {
  near(R.cruiseTas(10000, 0), 175 - 2);
  near(R.cruiseTas(16000, 0), 185 - 2);
  near(R.cruiseTas(10000, 30), 180 - 2);
  near(R.cruiseTas(10000, -30), 169 - 2);
  near(R.cruiseTas(11000, 0), (175 + 178) / 2 - 2);
  near(R.cruiseTas(10000, 60), 180 - 2);        // limited to the table's +30 °C
  near(R.cruiseTas(500, 0), 162 - 2);           // below 2,000 ft: the 2,000 ft row
  near(R.isaT(10000), 15 - 19.8);
});

test("profile: climb distance, time and fuel from the table; temperature factor; short-route peak", () => {
  const p = R.profile(300, 10000, 0, 0);
  near(p.toc, 24.7); near(p.climb.min, 11.4); near(p.climb.gal, 3.5);
  near(p.altAt(p.toc), 10000, 1e-6); near(p.altAt(12.35), R.climbAltAtNm(12.35), 1e-6);
  // From a 3,649 ft field: the table difference
  const q = R.profile(300, 10500, 3649, 3600);
  near(q.climb.gal, R.climbAt(10500).gal - R.climbAt(3649).gal);
  // 10 °C above standard: +10%
  const w = R.profile(300, 10000, 0, 0, 1.1);
  near(w.toc, 24.7 * 1.1); near(w.climb.gal, 3.5 * 1.1);
  // Too short to reach the altitude: peaks lower, and the climb plus descent fit the route
  const s = R.profile(30, 15000, 0, 0);
  assert.equal(s.capped, true);
  assert.ok(s.toc <= s.tod + 1e-6 && s.top < 15000 && s.top > 500);
});

test("phase speeds: 120 KIAS climb as TAS, AFM cruise with the model temperature", () => {
  const p = R.profile(300, 10000, 0, 0);
  near(R.tasFor(p, 100, R.isaT(10000)), 173);
  near(R.tasFor(p, 100, null), 173);                       // no model temperature: standard
  near(R.climbTas(0), 120, 1e-9);
  assert.ok(R.climbTas(10000) > 137 && R.climbTas(10000) < 140);
});

test("chart width fills the large widget: phones unchanged, iPads by their shorter side", () => {
  const C = loadCore([{ file: W, from: "// ---------- Drawing ----------", to: "const CW = ", raw: true }], ["chartWidth"], {});
  assert.equal(C.chartWidth(430, 932, false), 336);
  assert.equal(C.chartWidth(393, 852, false), 312);
  assert.equal(C.chartWidth(375, 667, false), 300);
  assert.equal(C.chartWidth(1024, 1366, true), 355);   // 12.9/13-inch, portrait
  assert.equal(C.chartWidth(1366, 1024, true), 355);   // and landscape
  assert.equal(C.chartWidth(834, 1194, true), 318);
  assert.equal(C.chartWidth(820, 1180, true), 318);
  assert.equal(C.chartWidth(810, 1080, true), 296);
  assert.equal(C.chartWidth(744, 1133, true), 281);
});

test("footer source warning: saved, partly saved and missing named once; data credit is separate", () => {
  const C = loadCore([{ file: W, from: "// Footer warning for sources", to: "// ---------- Run ----------", raw: true }], ["sourceNote"], {});
  assert.equal(C.sourceNote({ model: "live", taf: "live" }), "");
  // MOS split by area: one box saved, one missing -> said once, not under both headings
  assert.equal(C.sourceNote({ "mos-1": "cached", "mos-2": "failed", model: "live" }), "⚠️ GFS MOS: part saved copy, part didn't load. ");
  assert.equal(C.sourceNote({ "mos-1": "cached", lamp: "failed", "taf-2": "failed" }), "⚠️ saved copy: GFS MOS · didn't load: LAMP, TAF (part of the strip). ");
});

// ---- VFR cruising altitude (14 CFR 91.159) ----
const V = loadCore(["core/airport.js",
  { file: W, from: "// ---------- Geometry ----------", to: "// ---------- Airports ----------", raw: true },
  { file: W, from: "const ftText = ", to: "\n", raw: true }], ["altRuleCheck"], {});
const ap = (id, lat, lon, magVarEast = null) => ({ id, lat, lon, magVarEast });
const leg = (a, b) => ({ a, b, d: 100 });
const TDW = ap("KTDW", 35.17, -101.83, 8), SNL = ap("KSNL", 35.36, -96.94, 4), APA = ap("KAPA", 39.57, -104.85, 8);

test("VFR altitude: eastbound needs odd + 500, westbound even + 500 (magnetic course)", () => {
  const e = V.altRuleCheck(10500, [leg(TDW, SNL)], 8000);
  assert.match(e.text, /eastbound \(0[78]\d° mag\) → odd thousands \+ 500: 9,500 or 11,500/);
  assert.equal(e.need, "odd");
  assert.equal(V.altRuleCheck(9500, [leg(TDW, SNL)], 8000).text, null);       // compliant: nothing shown
  assert.equal(V.altRuleCheck(10500, [leg(TDW, APA)], 6000).text, null);      // westbound, even + 500
  assert.match(V.altRuleCheck(11500, [leg(TDW, APA)], 6000).text, /westbound .* even thousands \+ 500: 10,500 or 12,500/);
  assert.match(V.altRuleCheck(10000, [leg(TDW, SNL)], 8000).text, /odd thousands \+ 500: 9,500 or 11,500/);   // not a +500 altitude
});

test("VFR altitude: not applied at or below 3,000 AGL; terrain unknown counts as applying", () => {
  const low = V.altRuleCheck(6000, [leg(TDW, SNL)], 2500);
  assert.ok(low === null || low.text === null);
  assert.ok(V.altRuleCheck(6000, [leg(TDW, SNL)], null).text);
});

test("VFR altitude: near 000/180 with unknown variation is not judged, multi-leg names the leg", () => {
  // Due south-ish (true ~185) with no variation known: within 20 deg of 180 -> check, not a verdict
  const n = V.altRuleCheck(9500, [leg(ap("A", 36, -100), ap("B", 34, -100.2))], 8000);
  assert.match(n.text, /near 000°\/180°: check/); assert.equal(n.need, null);
  // East then west: one altitude can't fit both legs
  const m = V.altRuleCheck(9500, [leg(TDW, SNL), leg(SNL, TDW)], 8000);
  assert.match(m.text, /SNL→TDW westbound .* even thousands \+ 500: 8,500 or 10,500 · legs differ/);
  assert.match(V.altRuleCheck(19000, [leg(TDW, SNL)], 15000).text, /18,000 and above/);
});

test("IFR altitude (91.179): odd thousands eastbound, even westbound, flight levels from 18,000; no AGL condition", () => {
  assert.equal(V.altRuleCheck(9000, [leg(TDW, SNL)], 8000, true).text, null);
  assert.match(V.altRuleCheck(10000, [leg(TDW, SNL)], 8000, true).text, /IFR alt \(91\.179, uncontrolled airspace\): eastbound .* → odd thousands: 9,000 or 11,000$/);
  assert.match(V.altRuleCheck(9500, [leg(TDW, APA)], 6000, true).text, /westbound .* even thousands: 8,000 or 10,000/);
  assert.ok(V.altRuleCheck(10000, [leg(TDW, SNL)], 1500, true).text);                   // low over terrain: still checked
  assert.match(V.altRuleCheck(20000, [leg(TDW, SNL)], 15000, true).text, /odd thousands \/ flight levels: FL190 or FL210/);
  assert.equal(V.altRuleCheck(19000, [leg(TDW, SNL)], 15000, true).text, null);          // FL190 eastbound
  assert.match(V.altRuleCheck(19000, [leg(TDW, SNL)], 15000).text, /VFR not allowed .* add IFR/);
});
