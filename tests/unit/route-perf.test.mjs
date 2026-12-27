// TDW Route's SR22T climb, cruise and fuel numbers (src/widgets/route.js) and the time-stepped flight
// model (src/core/flight-profile.js) against the AFM (P/N 44767-001 Rev 1, 5-38 to 5-42).
// Expected table values come from tests/unit/fixtures/afm-sr22t-climb-cruise.json (transcribed from
// the AFM PDF, not from the widget); the worked baselines are hand-calculated from the AFM rows.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import { loadCore, DateFormatter, Color } from "./load-core.mjs";

const AFM = JSON.parse(fs.readFileSync(new URL("./fixtures/afm-sr22t-climb-cruise.json", import.meta.url), "utf8"));
const R = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/profile.js"],
  ["CLIMB_TABLE", "CLIMB_HOT_PCT_PER_10C", "CRUISE", "DEFAULT_POWER", "AC_CRUISE_LOSS_KT", "EVS_CRUISE_LOSS_KT", "TAXI_GAL", "USABLE_GAL",
    "MAX_PA_FT", "MAX_AIRPORT_ELEV_FT", "DEFAULT_RESERVE_MIN", "DESCENT_FPM", "DESCENT_KTAS", "cruiseAt", "sr22tPerf", "fuelPlan",
    "flyProfile", "groundSpeed", "isaTempC", "paOffsetFt", "coldTrueAltFt", "FP_SLOW_KT"],
  { DateFormatter, Color, args: { widgetParameter: "" }, config: { runsInWidget: false } });
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

// ---- AFM tables ----
test("cruise-climb table matches the AFM (5-38/39): 26 rows, 78 values, SL to 25,000 ft pressure altitude", () => {
  assert.equal(R.CLIMB_TABLE.length, 26);
  AFM.climb.rows.forEach(([ft, min, gal, nm], i) => {
    assert.equal(ft, i * 1000);
    assert.deepEqual([...R.CLIMB_TABLE[i]], [min, gal, nm], `${ft} ft`);
  });
  // Every row pair climbs: time, fuel and distance all increase (rates come from these differences)
  for (let i = 1; i < 26; i++) for (let k = 0; k < 3; k++) assert.ok(R.CLIMB_TABLE[i][k] > R.CLIMB_TABLE[i - 1][k]);
});

test("cruise tables match the AFM (5-40 to 5-42): 55, 65, 75, 85% · TAS, fuel flow and gray cells", () => {
  for (const pw of [55, 65, 75, 85]) {
    const rows = AFM.cruise.rows.filter((r) => r[1] === pw);
    assert.equal(rows.length, 13);
    assert.equal(R.CRUISE[pw].rows.length, 13);
    rows.forEach(([alt, , gph, a, b, c, , , , ga, gb, gc], i) => {
      assert.equal(R.CRUISE[pw].gph, gph);
      assert.deepEqual([...R.CRUISE[pw].rows[i]], [alt, a, b, c, ga, gb, gc], `${pw}% ${alt} ft`);
    });
  }
  // 75% rows also match the earlier, separately transcribed 75% table
  AFM.cruise75.rows.forEach(([ft, gph, a, b, c], i) => assert.deepEqual([...R.CRUISE[75].rows[i]].slice(0, 4), [ft, a, b, c]));
  // 80% exists only from 20,000 ft in the AFM: not offered
  assert.equal(R.CRUISE[80], undefined);
  assert.deepEqual([...new Set(AFM.cruise.rows.filter((r) => r[1] === 80).map((r) => r[0]))], [20000, 22000, 24000, 25000]);
});

test("aircraft constants match the AFM notes and the owner's configuration", () => {
  const N = AFM.notes;
  // The climb table is the AFM's 120 KIAS cruise climb (N.climb.kias): the speed is part of the table
  assert.equal(N.climb.kias, 120); assert.equal(R.TAXI_GAL, N.climb.taxi_gal); assert.equal(R.CLIMB_HOT_PCT_PER_10C, N.climb.hot_pct_per_10C);
  assert.equal(R.AC_CRUISE_LOSS_KT, N.cruise.ac_loss_kt); assert.equal(R.EVS_CRUISE_LOSS_KT, N.cruise.evs_loss_kt_up_to);
  assert.equal(R.MAX_PA_FT, N.limits.max_operating_altitude_pa_ft); assert.equal(R.MAX_AIRPORT_ELEV_FT, N.limits.max_airport_elevation_ft);
  assert.equal(R.USABLE_GAL, 92); assert.equal(R.DEFAULT_POWER, 75); assert.equal(R.CRUISE[75].gph, 16.4); assert.equal(R.DEFAULT_RESERVE_MIN, 45);
  assert.equal(R.DESCENT_FPM, 500); assert.equal(R.DESCENT_KTAS, 170);
});

// ---- Cruise lookups ----
test("cruise TAS: 12,000 ft ISA 75% = 178 (AFM) - 2 A/C - 1 EVS = 175; 16.4 gph", () => {
  const isa = R.isaTempC(12000);
  const c = R.cruiseAt(75, 12000, 12000, isa);
  near(c.tas, 178 - 2 - 1); assert.equal(c.gph, 16.4);
  near(c.tas + R.EVS_CRUISE_LOSS_KT, 176);              // A/C on, no EVS: 176
  near(c.tas + R.EVS_CRUISE_LOSS_KT + R.AC_CRUISE_LOSS_KT, 178);   // A/C off, no EVS: 178
  assert.deepEqual({ ...c.flags }, {});
  near(R.cruiseAt(65, 10000, 10000, R.isaTempC(10000)).tas, 164 - 3);
  near(R.cruiseAt(85, 11000, 11000, R.isaTempC(11000)).tas, (184 + 187) / 2 - 3);
  near(R.cruiseAt(55, 10000, 10000, R.isaTempC(10000) - 15).tas, (148 + 152) / 2 - 3);
});

test("cruise flags: gray cells, temperatures and altitudes outside the table, no temperature", () => {
  assert.equal(R.cruiseAt(75, 10000, 10000, R.isaTempC(10000) + 30).flags.gray, true);     // ISA+30 75%: gray
  // Only where the gray value itself applies (owner, 10 Dec 2026): not between a gray and a clear column
  assert.equal(R.cruiseAt(75, 10000, 10000, R.isaTempC(10000) + 10).flags.gray, undefined); // ISA+10: not yet
  assert.equal(R.cruiseAt(75, 10500, 10500, R.isaTempC(10500) + 2).flags.gray, undefined);  // the iPad case (ISA+2)
  assert.equal(R.cruiseAt(75, 10000, 10000, R.isaTempC(10000) + 29.9).flags.gray, undefined);
  assert.equal(R.cruiseAt(75, 10000, 10000, R.isaTempC(10000) + 40).flags.gray, true);     // beyond ISA+30: still gray
  assert.equal(R.cruiseAt(65, 19000, 19000, R.isaTempC(19000) + 30).flags.gray, true);     // between a gray and a clear row
  assert.equal(R.cruiseAt(55, 10000, 10000, R.isaTempC(10000) + 30).flags.gray, undefined); // 55%: never gray
  assert.equal(R.cruiseAt(85, 2000, 2000, R.isaTempC(2000)).flags.gray, true);             // 2,000 ft 85% ISA: gray
  assert.equal(R.cruiseAt(65, 21000, 21000, R.isaTempC(21000) + 30).flags.gray, undefined); // 65% gray only to 18,000
  assert.equal(R.cruiseAt(75, 10000, 10000, R.isaTempC(10000) - 10).flags.gray, undefined);
  const hot = R.cruiseAt(75, 10000, 10000, R.isaTempC(10000) + 40);
  assert.equal(hot.flags.tempOut, true); near(hot.tas, 180 - 3);                          // edge column, said
  assert.equal(R.cruiseAt(75, 1500, 1500, 15).flags.altOut, true);
  const nt = R.cruiseAt(75, 10000, 10000, null);
  assert.equal(nt.flags.noTemp, true); near(nt.tas, 175 - 3);                             // standard used, said
});

// ---- Atmosphere ----
test("pressure altitude offset from the altimeter setting; cold-temperature true altitude", () => {
  near(R.paOffsetFt(1013.25), 0, 1e-9);
  near(R.paOffsetFt(30.42 * 33.8639), -460, 15);                  // 0.5 inHg high ≈ 460-500 ft lower PA
  near(R.paOffsetFt(29.42 * 33.8639), 475, 15);
  assert.equal(R.paOffsetFt(null), null); assert.equal(R.paOffsetFt(30.42), null);   // inHg, not hPa: refused
  assert.equal(R.coldTrueAltFt(10000, 3600, R.isaTempC(10000) + 10, 10000), 10000);  // warm: no credit
  assert.ok(R.coldTrueAltFt(10000, 3600, R.isaTempC(10000) - 20, 10000) < 9600);     // cold: lower
  assert.equal(R.coldTrueAltFt(10000, 3600, null, 10000), 10000);
});

// ---- Flight model ----
const P75 = () => R.sr22tPerf(75);
const isaEnv = (wind = { dir: 0, spd: 0 }, devC = 0) => (s, ms, a) => ({ wind, oat: R.isaTempC(a) + devC });
const fly = (o, env = isaEnv(), perf = P75()) => R.flyProfile({ D: 400, e0: 0, e1: 0, top: 12000, paOff: 0, depMs: 0, crsAt: () => 90, guessKt: 160, ...o }, perf, env);

test("baseline: SL to 12,000 ft, standard, cruise climb = 13.8 min, 4.2 gal, 30.6 nm (AFM row 12,000)", () => {
  const r = fly({});
  assert.equal(r.ok, true);
  near(r.climbMin, 13.8, 1e-6); near(r.fuel.climb, 4.2, 1e-6); near(r.toc, 30.6, 1e-6);
});
test("baseline: same climb at ISA +10 °C = 15.18 min, 4.62 gal, 33.66 nm (+10%)", () => {
  const r = fly({}, isaEnv(undefined, 10));
  near(r.climbMin, 15.18, 1e-6); near(r.fuel.climb, 4.62, 1e-6); near(r.toc, 33.66, 1e-6);
});
test("baseline: colder than standard gets no credit", () => {
  const r = fly({}, isaEnv(undefined, -20));
  near(r.climbMin, 13.8, 1e-6); near(r.fuel.climb, 4.2, 1e-6); near(r.toc, 30.6, 1e-6);
});
test("baseline: 40 kt headwind / tailwind: same 13.8 min climb; 21.4 / 39.8 nm over the ground", () => {
  const hw = fly({}, isaEnv({ dir: 90, spd: 40 })), tw = fly({}, isaEnv({ dir: 270, spd: 40 }));
  near(hw.climbMin, 13.8, 1e-6); near(tw.climbMin, 13.8, 1e-6);
  near(hw.fuel.climb, 4.2, 1e-6); near(tw.fuel.climb, 4.2, 1e-6);
  near(hw.toc, 21.4, 1e-6); near(tw.toc, 39.8, 1e-6);
});
test("baseline: pressure altitude 4,000 to 12,000 ft = 9.4 min, 2.9 gal, 21.5 nm", () => {
  const r = fly({ e0: 4000, e1: 4000 });
  near(r.climbMin, 9.4, 1e-6); near(r.fuel.climb, 2.9, 1e-6); near(r.toc, 21.5, 1e-6);
  // The same climb from a 4,500 ft field with a 500 ft lower pressure altitude (high altimeter)
  const q = fly({ e0: 4500, e1: 4500, top: 12500, paOff: -500 });
  near(q.climbMin, 9.4, 1e-6); near(q.fuel.climb, 2.9, 1e-6);
});
test("hot-day climb: deviation applied step by step, from the temperature at each altitude", () => {
  // ISA+20 below 6,000, standard above: only the lower half is stretched
  const r = fly({}, (s, ms, a) => ({ wind: { dir: 0, spd: 0 }, oat: R.isaTempC(a) + (a < 6000 ? 20 : 0) }));
  near(r.climbMin, 6.7 * 1.2 + (13.8 - 6.7), 1e-6); near(r.fuel.climb, 2.0 * 1.2 + (4.2 - 2.0), 1e-6);
});
test("cruise and descent: winds and temperatures along the way; fuel by phase; the profile joins both fields", () => {
  const r = fly({ D: 300, e1: 3000 });
  assert.equal(r.ok, true);
  const tas = 178 - 3, dmin = (12000 - 3000) / 500;
  near(r.tod, 300 - (170 * dmin) / 60, 1e-6);                     // still air: 170 kt for 18 min
  near(r.arrMin, 13.8 + (r.tod - 30.6) / tas * 60 + dmin, 1e-3);
  near(r.fuel.descent, (16.4 * dmin) / 60, 1e-9);
  near(r.fuel.cruise, ((r.tod - 30.6) / tas) * 16.4, 1e-3);
  near(r.altAt(0), 0); near(r.altAt(300), 3000); near(r.altAt(150), 12000);
  assert.equal(r.phaseAt(10), "climb"); assert.equal(r.phaseAt(150), "cruise"); assert.equal(r.phaseAt(290), "desc");
  // A headwind on the descent moves the top of descent closer to the destination
  const hw = fly({ D: 300, e1: 3000 }, (s, ms, a) => ({ wind: s > 200 ? { dir: 90, spd: 40 } : { dir: 0, spd: 0 }, oat: R.isaTempC(a) }));
  near(hw.tod, 300 - ((170 - 40) * dmin) / 60, 1e-6);
});
test("short route: the climb and descent meet below the altitude; never overlap; join both fields", () => {
  const r = fly({ D: 30, top: 15000 });
  assert.equal(r.ok, true); assert.equal(r.capped, true);
  assert.ok(r.top > 1000 && r.top < 15000);
  near(r.toc, r.tod, 1e-9);
  for (let i = 1; i < r.pts.length; i++) { assert.ok(r.pts[i].s >= r.pts[i - 1].s); assert.ok(r.pts[i].min >= r.pts[i - 1].min); }
  near(r.altAt(0), 0); near(r.altAt(30), 0, 1e-6);
  // Very short: 8 nm
  const v = fly({ D: 8, top: 9500 });
  assert.equal(v.ok, true); assert.ok(v.top < 3000);
});
test("high-elevation airports: too short to descend, or to climb to the destination: no profile", () => {
  assert.equal(fly({ D: 6, e0: 9000, e1: 0, top: 10000 }).why, "descent");
  assert.equal(fly({ D: 6, e0: 0, e1: 9000, top: 10000 }).why, "climb");
  const ok = fly({ D: 80, e0: 7000, e1: 6500, top: 12500 });
  assert.equal(ok.ok, true); near(ok.climbMin, 13.8 + (15.1 - 13.8) / 2 - 7.8, 1e-6);
});
test("wind: crosswind correction; impossible track or progress counted (no ETE); very low ground speed counted", () => {
  near(R.groundSpeed(175, { dir: 0, spd: 50 }, 90), Math.sqrt(175 * 175 - 2500), 1e-9);   // 50 kt direct crosswind
  assert.equal(R.groundSpeed(175, { dir: 0, spd: 180 }, 90), 0);                            // can't hold the track
  assert.equal(R.groundSpeed(175, null, 90), null);                                         // missing, not calm
  const imp = fly({}, isaEnv({ dir: 90, spd: 200 }));
  assert.ok(imp.ok && imp.stats.impossible > 0);
  // 160 kt headwind at cruise only (175 KTAS): 15 kt over the ground, flown and counted
  const slow = fly({ D: 120 }, (s, ms, a) => ({ wind: a >= 11999 ? { dir: 90, spd: 160 } : { dir: 0, spd: 0 }, oat: R.isaTempC(a) }));
  assert.equal(slow.stats.impossible, 0); assert.ok(slow.stats.slow > 0);
  const miss = fly({}, () => null);
  assert.ok(miss.stats.noWind === miss.stats.steps && miss.stats.climbNoTemp > 0);
  near(miss.climbMin, 13.8, 1e-6);                                                          // standard (said), not hotter
});
test("multi-leg: the course changes along the route and the wind is applied per leg", () => {
  const legs = (s) => (s < 200 ? 90 : 270);
  const r = R.flyProfile({ D: 400, e0: 0, e1: 0, top: 12000, paOff: 0, depMs: 0, crsAt: legs }, P75(), isaEnv({ dir: 270, spd: 30 }));
  const still = fly({});
  assert.ok(r.ok);
  // Tailwind out, headwind back: longer than still air overall
  assert.ok(r.arrMin > still.arrMin);
});
test("passing times: winds that change with time are read at each point's own passing time", () => {
  // Headwind starts 60 min after departure: the second pass uses the new times and settles
  const env = (s, ms, a) => ({ wind: ms > 3600000 ? { dir: 90, spd: 50 } : { dir: 0, spd: 0 }, oat: R.isaTempC(a) });
  const r = fly({ D: 400 }, env);
  assert.equal(r.ok, true); assert.equal(r.converged, true); assert.ok(r.passes >= 2 && r.passes <= 5);
  near(r.msAt(400), r.arrMs, 1e-6);
  assert.ok(r.arrMin > fly({ D: 400 }).arrMin + 10);
});

// ---- Fuel ----
test("fuel plan: phases, landing fuel, reserve at the chosen power; full tanks only as a said assumption", () => {
  const r = fly({ D: 300 });
  const f = R.fuelPlan(r, 75, null, 45);
  near(f.total, 1.5 + r.fuel.climb + r.fuel.cruise + r.fuel.descent);
  assert.equal(f.assumedFull, true); assert.equal(f.start, 92);
  near(f.resGal, (16.4 * 45) / 60); assert.equal(f.short, false); assert.equal(f.underRes, false);
  const g = R.fuelPlan(r, 75, 40, 45);
  assert.equal(g.assumedFull, false); near(g.land, 40 - g.total);
  assert.equal(g.underRes, g.land >= 0 && g.land < g.resGal);
  const h = R.fuelPlan(r, 75, 30, 45);
  assert.equal(h.short, true);
  const j = R.fuelPlan(r, 55, 60, 60);
  near(j.resGal, 12.7);
});

test("chart width fills the large widget: phones unchanged, iPads by their shorter side", () => {
  const C = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/draw.js"], ["chartWidth"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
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
  const C = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/draw.js"], ["sourceNote"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
  assert.equal(C.sourceNote({ model: "live", taf: "live" }), "");
  // MOS split by area: one box saved, one missing -> said once, not under both headings
  assert.equal(C.sourceNote({ "mos-1": "cached", "mos-2": "failed", model: "live" }), "⚠️ GFS MOS: part saved copy, part didn't load. ");
  assert.equal(C.sourceNote({ "mos-1": "cached", lamp: "failed", "taf-2": "failed" }), "⚠️ saved copy: GFS MOS · didn't load: LAMP, TAF (part of the strip). ");
  // "part of the strip" beside METAR/TAF, not after whichever source came last (iPhone, 23 Dec 2026)
  assert.equal(C.sourceNote({ metar: "failed", pirep: "failed" }, {}, { metar: "timed out" }), "⚠️ didn't load: METAR (timed out, part of the strip), PIREP. ");
  assert.equal(C.sourceNote({ metar: "failed", taf: "failed", pirep: "failed" }, {}, { metar: "timed out", taf: "timed out" }), "⚠️ didn't load: METAR, TAF (timed out, part of the strip), PIREP. ");
  assert.equal(C.sourceNote({ metar: "failed", taf: "failed" }, {}, { metar: "timed out" }), "⚠️ didn't load: METAR (timed out, part of the strip), TAF (part of the strip). ");
  assert.equal(C.sourceNote({ pirep: "failed", mos: "time" }), "⚠️ didn't load: PIREP · out of time: GFS MOS (part of the strip). ");
});

// ---- VFR cruising altitude (14 CFR 91.159) ----
const V = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/draw.js"], ["altRuleCheck"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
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

// Descent floor (owner, 10 Dec 2026): held above the terrain floor until past it, then down at up to
// maxFpm (still-air gradient); steeper still needed: counted by angle (a tailwind alone never counts)
test("descent floor: held high over terrain, steeper after it, never below the floor", () => {
  const base = fly({ e1: 0 });
  assert.equal(base.stats.descHeld, 0);
  assert.equal(base.stats.descSteepFpm, 0);
  // A ridge 8,000 ft from 365 to 370 nm (30 nm before the field): the plain descent is below it there
  assert.ok(base.altAt(370) < 8000);
  const floor = [{ s: 365, ft: 8000 }, { s: 370, ft: 8000 }];
  const r = fly({ e1: 0, floor });
  assert.equal(r.ok, true);
  assert.ok(r.altAt(370) >= 8000 - 1, `alt ${r.altAt(370)} at the ridge`);
  assert.ok(r.altAt(365) >= 8000 - 1);
  assert.ok(r.stats.descHeld > 0);
  assert.equal(r.stats.descSteepFpm, 0);                  // 8,000 ft in 30 nm: 267 ft/nm, within 1,000 fpm (353 ft/nm)
  assert.ok(r.tod > base.tod);                             // top of descent later
  assert.ok(Math.abs(r.arrMin - base.arrMin) < 1);        // ETE within a minute (cruise speed held longer)
  // Same ridge 5 nm before the field: more than 1,000 fpm needed after it, counted
  const near = fly({ e1: 0, floor: [{ s: 395, ft: 8000 }] });
  assert.equal(near.ok, true);
  assert.ok(near.altAt(395) >= 8000 - 1);
  assert.ok(Math.abs(near.stats.descSteepFpm - (8000 / 5) * 170 / 60) < 1, `steep ${near.stats.descSteepFpm}`);   // ~4,530 fpm
  // A tailwind alone (faster over the ground, same angle) doesn't make it steep
  const tail = fly({ e1: 0, floor }, isaEnv({ dir: 270, spd: 40 }));
  assert.equal(tail.stats.descSteepFpm, 0);
  // Tailwind, ridge near the field: still counted by angle, at the still-air rate
  assert.ok(Math.abs(fly({ e1: 0, floor: [{ s: 395, ft: 8000 }] }, isaEnv({ dir: 270, spd: 40 })).stats.descSteepFpm - (8000 / 5) * 170 / 60) < 1);
  // A floor above the requested altitude: never above it (the profile stays at the altitude)
  const high = fly({ e1: 0, floor: [{ s: 380, ft: 15000 }] });
  assert.ok(high.altAt(380) <= 12000 + 1);
});

// Review finding (Dec 2026): a floor point near the field made the last 15 s step drop 1,750 ft
// (7,000 fpm) while the warning said 1,600 fpm. Now the floor line is steepened to reach the field,
// every drawn step agrees with the warning, and the descent is flagged as beyond the model's maximum.
test("descent floor near the field: drawn rate matches the warning, flagged beyond the maximum", () => {
  const perf = { ...P75(), descent: { fpm: 500, maxFpm: 1000, tas: 120, gph: 15 } };
  const r = fly({ D: 40, top: 5000, e1: 0, floor: [{ s: 35, ft: 4000 }] }, isaEnv(), perf);
  assert.equal(r.ok, true);
  assert.ok(r.altAt(35) >= 4000 - 1, `alt ${r.altAt(35)} at the floor point`);
  const warn = r.stats.descSteepFpm;
  assert.ok(Math.abs(warn - 1600) < 1, `warning ${warn}`);           // 4,000 ft in 5 nm at 120 kt
  assert.equal(r.stats.descBeyond, true);
  let maxFpm = 0;
  const d = r.pts.filter((p) => p.phase === "desc" || p.s >= 35 - 1e-6);
  for (let i = 1; i < d.length; i++) {
    const dm = d[i].min - d[i - 1].min, dh = d[i - 1].alt - d[i].alt;
    if (dm > 1e-6) maxFpm = Math.max(maxFpm, dh / dm);
  }
  assert.ok(maxFpm <= warn + 1, `drawn ${Math.round(maxFpm)} fpm, warning ${Math.round(warn)} fpm`);
  // Within the maximum: not flagged
  const ok = fly({ D: 40, top: 5000, e1: 0, floor: [{ s: 30, ft: 4000 }] }, isaEnv(), perf);
  assert.equal(ok.stats.descBeyond, false);
  assert.equal(ok.stats.descSteepFpm, 0);
});

// ---------- Step 3 of the audit corrections (Dec 2026): ROUTE-001, how the cold correction works today ----------
// Characterization only, all "protection": no method was changed, and none of these figures has been
// checked against a published cold-temperature method (that reference is still to be chosen).
test("ROUTE-001 protection: the correction grows with the height above the station and the cold; none without a temperature", () => {
  const at = (st, t, ind = 10000) => R.coldTrueAltFt(ind, st, t, ind);
  assert.deepEqual([3000, 5000, 0].map((st) => Math.round(at(st, -30))), [9343, 9530, 9061]);
  assert.ok(at(3000, -40) < at(3000, -30) && at(3000, -30) < at(3000, -10));
  for (const t of [null, undefined, NaN]) assert.equal(at(3000, t), 10000, String(t));          // indicated kept: said on the widget
  assert.equal(at(3000, 40), 10000); assert.equal(at(10000, -30), 10000); assert.equal(at(12000, -30), 10000);   // no credit; at or below the station: none
});
test("ROUTE-001 protection: the station measured from: each airport's own within 3 nm of it, the lower of the two between", () => {
  const S = (e0, e1, D) => loadCore(["core/airport.js", "widgets/route/settings.js", { file: "widgets/route.js", raw: true, from: "const stationAt = (sv)", to: "  floor = fine.map" }], ["stationAt"],
    { DateFormatter, Color, args: { widgetParameter: "" }, config: { runsInWidget: false }, e0, e1, D }).stationAt;
  const s = S(3600, 700, 200);
  assert.deepEqual([0, 2.99, 3, 100, 197, 197.01, 200].map(s), [3600, 3600, 700, 700, 700, 700, 700]);
  assert.deepEqual([0, 2.99, 3, 197, 197.01, 200].map(S(700, 3600, 200)), [700, 700, 700, 700, 3600, 3600]);
  assert.deepEqual([0, 2.5, 5].map(S(3600, 700, 5)), [3600, 700, 700]);                           // within 3 nm of both: the lower
  // The step at 3 nm: at 6,600 ft and -20 °C the correction changes by about 230 ft from one point to the next
  const c = (sv) => R.coldTrueAltFt(6600, s(sv), -20, 6600);
  assert.ok(c(2.99) - c(3) > 225 && c(2.99) - c(3) < 240, `${c(2.99) - c(3)}`);
});
