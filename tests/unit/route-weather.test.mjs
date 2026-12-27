// TDW Route weather and hazards: model values (src/widgets/route.js "Model at a point"), advisory
// areas (src/core/areas.js) and advisory reading (route.js "Hazards"). Feed shapes follow
// recorded aviationweather.gov answers (Nov 2026) and Navigraph's published SDK types:
// G-AIRMET altitudes are text in hundreds of feet; SIGMET and CWA altitudes are feet.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore, Color, fixedDate } from "./load-core.mjs";

const R = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/evaluate.js"],
  ["areaOf", "inArea", "segCrossesArea", "GAIR_HUNDREDS", "FEET", "hazardsAlong", "advisoriesCover", "hzBase", "modelAt", "modelHours", "wxAt", "LEVELS", "tms"],
  { Color, args: { widgetParameter: "" }, config: { runsInWidget: false } });
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const sq = (la0, lo0, la1, lo1) => [[lo0, la0], [lo1, la0], [lo1, la1], [lo0, la1], [lo0, la0]];

// ---- Areas ----
test("areas: AWC coords (text lat/lon), GeoJSON polygon with a hole, MultiPolygon, WKT", () => {
  const a = R.areaOf({ coords: [{ lat: "30", lon: "-100" }, { lat: "30", lon: "-90" }, { lat: "40", lon: "-90" }, { lat: "40", lon: "-100" }] });
  assert.ok(R.inArea({ lat: 35, lon: -95 }, a)); assert.ok(!R.inArea({ lat: 45, lon: -95 }, a));
  const h = R.areaOf({ geometry: { type: "Polygon", coordinates: [sq(30, -100, 40, -90), sq(34, -96, 36, -94)] } });
  assert.ok(R.inArea({ lat: 32, lon: -98 }, h)); assert.ok(!R.inArea({ lat: 35, lon: -95 }, h));   // in the hole
  const m = R.areaOf({ geometry: { type: "MultiPolygon", coordinates: [[sq(30, -100, 32, -98)], [sq(38, -92, 40, -90)]] } });
  assert.ok(R.inArea({ lat: 31, lon: -99 }, m)); assert.ok(R.inArea({ lat: 39, lon: -91 }, m)); assert.ok(!R.inArea({ lat: 35, lon: -95 }, m));
  const w = R.areaOf({ geometry: "POLYGON ((-100 30, -90 30, -90 40, -100 40, -100 30), (-96 34, -94 34, -94 36, -96 36, -96 34))" });
  assert.ok(R.inArea({ lat: 32, lon: -98 }, w)); assert.ok(!R.inArea({ lat: 35, lon: -95 }, w));
  const wm = R.areaOf({ geometry: "MULTIPOLYGON (((-100 30, -98 30, -98 32, -100 32, -100 30)), ((-92 38, -90 38, -90 40, -92 40, -92 38)))" });
  assert.ok(R.inArea({ lat: 39, lon: -91 }, wm)); assert.ok(!R.inArea({ lat: 35, lon: -95 }, wm));
});
test("areas: across the 180° line stay one shape", () => {
  const a = R.areaOf({ coords: [{ lat: 50, lon: 175 }, { lat: 50, lon: -175 }, { lat: 55, lon: -175 }, { lat: 55, lon: 175 }] });
  assert.ok(R.inArea({ lat: 52, lon: 179 }, a)); assert.ok(R.inArea({ lat: 52, lon: -179 }, a)); assert.ok(!R.inArea({ lat: 52, lon: 170 }, a));
});
test("areas: unreadable shapes return null (counted by the caller), never an empty area", () => {
  assert.equal(R.areaOf({ coords: [{ lat: 30, lon: -100 }, { lat: 31, lon: -100 }] }), null);
  assert.equal(R.areaOf({ coords: [{ lat: "x", lon: -100 }, { lat: 31, lon: -100 }, { lat: 31, lon: -99 }] }), null);
  assert.equal(R.areaOf({ geometry: "LINESTRING (-100 30, -90 30)" }), null);
  assert.equal(R.areaOf({ geometry: { type: "Point", coordinates: [-100, 30] } }), null);
  assert.equal(R.areaOf({}), null);
});
test("areas: a narrow area between two sample points is found by the segment test", () => {
  const sliver = R.areaOf({ coords: [{ lat: 34, lon: -95.01 }, { lat: 34, lon: -94.99 }, { lat: 36, lon: -94.99 }, { lat: 36, lon: -95.01 }] });
  const a = { lat: 35, lon: -95.2 }, b = { lat: 35, lon: -94.8 };
  assert.ok(!R.inArea(a, sliver) && !R.inArea(b, sliver));
  assert.ok(R.segCrossesArea(a, b, sliver));
  assert.ok(!R.segCrossesArea({ lat: 37, lon: -95.2 }, { lat: 37, lon: -94.8 }, sliver));
});

// ---- Altitude units ----
test("altitudes: G-AIRMET in hundreds of feet (text), SIGMET/CWA in feet; no guessing by size", () => {
  assert.equal(R.GAIR_HUNDREDS("180"), 18000); assert.equal(R.GAIR_HUNDREDS("040"), 4000); assert.equal(R.GAIR_HUNDREDS("SFC"), 0);
  assert.equal(R.GAIR_HUNDREDS("FZL"), "FZL"); assert.equal(R.GAIR_HUNDREDS(null), null);
  assert.equal(R.GAIR_HUNDREDS(18000), undefined);             // feet where hundreds are due: unreadable
  assert.equal(R.FEET(24000), 24000); assert.equal(R.FEET("37000"), 37000); assert.equal(R.FEET(0), 0); assert.equal(R.FEET(null), null);
  assert.equal(R.FEET(240), undefined);                        // hundreds where feet are due: unreadable
});

// ---- Advisories along a route ----
const T0 = Date.parse("2026-12-10T00:00:00Z");
const line = (n = 21) => Array.from({ length: n }, (_, i) => ({ lat: 35, lon: -100 + i * 0.5, s: i * 25, ms: T0 + i * 10 * 60000, alt: 10000 }));
const box = (la0, lo0, la1, lo1) => [{ lat: la0, lon: lo0 }, { lat: la0, lon: lo1 }, { lat: la1, lon: lo1 }, { lat: la1, lon: lo0 }];
test("SIGMET: top from altitudeHi2 when Hi1 is null (BTN FL240 AND FL370); ISO or Unix times", () => {
  const sig = { hazard: "TURB", validTimeFrom: "2026-12-09T23:00:00Z", validTimeTo: Math.floor((T0 + 4 * 3600000) / 1000),
    altitudeLow1: 24000, altitudeLow2: null, altitudeHi1: null, altitudeHi2: 37000, coords: box(34, -98, 36, -96) };
  const out = R.hazardsAlong(line(), { list: [], snaps: [] }, [sig], []);
  assert.equal(out.length, 1); assert.equal(out[0].base, 24000); assert.equal(out[0].top, 37000);
  assert.deepEqual({ ...out.unread }, { gair: 0, sig: 0, cwa: 0 });
});
test("malformed SIGMETs and CWAs are counted, not skipped; unreadable altitudes taken from the surface up", () => {
  const bad = [{ hazard: "TURB", validTimeFrom: "x", validTimeTo: "y", coords: box(34, -98, 36, -96) },
    { hazard: "TURB", validTimeFrom: T0 / 1000, validTimeTo: T0 / 1000 - 60, coords: box(34, -98, 36, -96) },   // ends before it starts
    { hazard: "TURB", validTimeFrom: T0 / 1000, validTimeTo: T0 / 1000 + 7200, coords: [] }];
  const cw = [{ hazard: "TS", validTimeFrom: T0 / 1000, validTimeTo: T0 / 1000 + 7200, base: 240, top: 450, coords: box(34, -98, 36, -96) }];
  const out = R.hazardsAlong(line(), { list: [], snaps: [] }, bad, cw);
  assert.equal(out.unread.sig, 3); assert.equal(out.altBad, 1);
  const c = out.find((h) => h.src === "CWA");
  assert.equal(c.base, 0); assert.equal(c.top, null);          // never narrowed by a guess
});
test("G-AIRMET: each point uses the snapshot nearest its time; an empty later snapshot isn't filled from an earlier one", () => {
  const vt = (k) => new Date(T0 + k * 3 * 3600000).toISOString();
  const ice0 = { hazard: "ICE", validTime: vt(0), base: "FZL", top: "180", fzlbase: "040", coords: box(34, -100.2, 36, -89) };
  // Snapshots at 0 h and 3 h answered; only the 0 h one has the area
  const fine = line(21).map((p, i) => ({ ...p, ms: T0 + i * 15 * 60000 }));     // 0 to 5 h
  const out = R.hazardsAlong(fine, { list: [ice0], snaps: [T0, T0 + 3 * 3600000] }, [], []);
  const h = out.find((x) => x.kind === "ICE");
  assert.ok(h.idx.length > 0);
  assert.ok(h.idx.every((i) => fine[i].ms - T0 <= 90 * 60000), "only points nearest the 0 h snapshot");
  assert.equal(h.base, "FZL"); assert.equal(h.top, 18000); assert.equal(h.fzlFt, 4000);
  assert.equal(R.hzBase(h, 6000), 4000); assert.equal(R.hzBase(h, 3000), 3000); assert.equal(R.hzBase({ base: "FZL", fzlFt: null }, null), 0);
  // Points more than 90 min from any answered snapshot are counted as not covered
  const late = R.hazardsAlong(fine.map((p) => ({ ...p, ms: p.ms + 6 * 3600000 })), { list: [ice0], snaps: [T0, T0 + 3 * 3600000] }, [], []);
  assert.ok(late.gairUncovered > 0);
});
test("advisories: a narrow area between route samples is reported", () => {
  const sliver = { hazard: "CONVECTIVE", validTimeFrom: T0 / 1000 - 600, validTimeTo: T0 / 1000 + 14400, altitudeLow1: null, altitudeHi1: 45000,
    coords: [{ lat: 34, lon: -97.76 }, { lat: 34, lon: -97.74 }, { lat: 36, lon: -97.74 }, { lat: 36, lon: -97.76 }] };
  const out = R.hazardsAlong(line(), { list: [], snaps: [] }, [sliver], []);
  assert.equal(out.length, 1); assert.deepEqual([...out[0].idx], [4, 5]);
});

// ---- Model values ----
// One model point: hourly times and per-level values; each level a function of the hour index
const H0 = Math.floor(T0 / 1000);
function point({ hours = 4, z = (L) => ({ 1000: 100, 975: 300, 950: 550, 925: 760, 900: 1000, 850: 1500, 800: 2000, 700: 3000, 600: 4200, 500: 5600, 400: 7200, 300: 9200 })[L],
  t = (L, k) => 15 - (1000 - L) / 30 + k, c = () => 10, ws = (L, k) => 20 + k * 10, wd = () => 270, frz = () => 2500 } = {}) {
  const h = { time: Array.from({ length: hours }, (_, k) => H0 + k * 3600) };
  for (const L of R.LEVELS) {
    h[`geopotential_height_${L}hPa`] = h.time.map((_, k) => z(L, k)); h[`temperature_${L}hPa`] = h.time.map((_, k) => t(L, k));
    h[`cloud_cover_${L}hPa`] = h.time.map((_, k) => c(L, k)); h[`wind_speed_${L}hPa`] = h.time.map((_, k) => ws(L, k)); h[`wind_direction_${L}hPa`] = h.time.map((_, k) => wd(L, k));
  }
  h.freezing_level_height = h.time.map((_, k) => frz(k));
  return { hourly: h };
}
test("model: between two forecast hours, values are interpolated in time (never the nearest hour)", () => {
  const M = [point()];
  const ft = 1500 * 3.28084;                                     // exactly the 850 hPa level
  near(R.modelAt(M, 0, T0, ft).wind.spd, 20, 1e-6);
  near(R.modelAt(M, 0, T0 + 30 * 60000, ft).wind.spd, 25, 1e-6);
  near(R.modelAt(M, 0, T0 + 30 * 60000, ft).t, (15 - 150 / 30) + 0.5, 1e-6);
  assert.equal(R.modelAt(M, 0, T0, ft, 0).q.est, false);
  assert.equal(R.modelAt(M, 0, T0, ft).q.est, true);             // terrain unknown: estimated
  // Past the last hour: up to 30 min marked estimated; beyond that, nothing
  assert.equal(R.modelAt(M, 0, T0 + 3 * 3600000 + 20 * 60000, ft, 0).q.est, true);
  assert.equal(R.modelAt(M, 0, T0 + 3 * 3600000 + 2 * 3600000, ft), null);
  assert.equal(R.modelAt(M, 0, T0 - 2 * 3600000, ft), null);
});
test("model: a gap of more than 3 h between hours isn't bridged", () => {
  const p = point({ hours: 2 }); p.hourly.time[1] = H0 + 5 * 3600;
  assert.equal(R.modelAt([p], 0, T0 + 2 * 3600000, 5000), null);
});
// Review finding (Dec 2026): hours T, T+4h, T+5h: exactly T+4h was refused because of the gap before it
test("model: a forecast hour right after a gap is used at that hour; times inside the gap aren't", () => {
  const p = point({ hours: 3 }); p.hourly.time[1] = H0 + 4 * 3600; p.hourly.time[2] = H0 + 5 * 3600;
  assert.notEqual(R.modelAt([p], 0, T0 + 4 * 3600000, 5000), null);
  assert.notEqual(R.modelAt([p], 0, T0 + 4.5 * 3600000, 5000), null);
  assert.equal(R.modelAt([p], 0, T0 + 2 * 3600000, 5000), null);
  assert.equal(R.modelAt([p], 0, T0 + 4 * 3600000 - 60000, 5000), null);
});
test("model: levels under the terrain aren't air; out-of-range values are unknown, never 0", () => {
  const M = [point({ t: (L) => (L >= 925 ? -999 : 5) })];        // filler at 1000-925 hPa
  const m = R.modelAt(M, 0, T0, 2000, 3600);                     // ground 3,600 ft: 1000-925 hPa (< 2,500 ft) aren't air
  assert.ok(m.levels.every((x) => x.z > 3600));
  assert.equal(m.t, 5);                                          // lowest air level's value (surface layer)
  const bad = [point({ c: () => 140, ws: () => -5 })];
  const b = R.modelAt(bad, 0, T0, 5000);
  assert.equal(b.c, null); assert.equal(b.wind, null);
});
test("model: geopotential heights out of order drop that level", () => {
  const M = [point({ z: (L) => ({ 1000: 100, 975: 300, 950: 550, 925: 760, 900: 1000, 850: 800, 800: 2000, 700: 3000, 600: 4200, 500: 5600, 400: 7200, 300: 9200 })[L] })];
  assert.ok(!R.modelAt(M, 0, T0, 5000).levels.some((x) => x.L === 850));
});
test("model: a value missing at one level is used from the other only within the nearer quarter (partial)", () => {
  const M = [point({ t: (L) => (L === 850 ? null : 0) })];
  const z9 = 1000 * 3.28084, z8 = 1500 * 3.28084;
  const nearLow = R.modelAt(M, 0, T0, z9 + (z8 - z9) * 0.1);
  assert.equal(nearLow.t, 0); assert.equal(nearLow.q.partial, true);
  assert.equal(R.modelAt(M, 0, T0, z9 + (z8 - z9) * 0.5).t, null);
});
test("model along the route: between two model points by distance; one missing only if the other is nearer", () => {
  const A = point({ ws: () => 10 }), B = point({ ws: () => 30 });
  const mpts = [{ s: 0 }, { s: 100 }];
  near(R.wxAt([A, B], mpts, 50, T0, 1500 * 3.28084).wind.spd, 20, 1e-6);
  const gone = { hourly: { time: [] } };
  assert.equal(R.wxAt([A, gone], mpts, 30, T0, 5000).q.partial, true);
  assert.equal(R.wxAt([A, gone], mpts, 70, T0, 5000), null);
  assert.equal(R.wxAt([point({ t: () => null }), point({ t: () => null })], mpts, 50, T0, 5000).t, null);  // unknown, not 0
});

// ---- Oxygen, magnetic course, saved copies (PR 3) ----
const P3 = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/profile.js"],
  ["o2Exposure"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
test("oxygen (91.211): cabin pressure altitude minutes from exact crossing times, never rounded before the 30-min test", () => {
  const m = 60000;
  // Climb 12,000 -> 13,000 over 10 min (crosses 12,500 at 5 min), level 13,000 for 25.2 min, down to 12,000 over 10 min
  const pts = [{ ms: 0, pa: 12000 }, { ms: 10 * m, pa: 13000 }, { ms: 35.2 * m, pa: 13000 }, { ms: 45.2 * m, pa: 12000 }];
  const o = P3.o2Exposure(pts);
  near(o.a125.min, 5 + 25.2 + 5, 1e-9); near(o.a125.first, 5 * m, 1e-6);
  assert.ok(o.a125.min > 30); assert.equal(o.a14.min, 0); assert.equal(o.a15.min, 0);
  // 29.9 min: under the 30, even though it would round to 30
  const q = P3.o2Exposure([{ ms: 0, pa: 13000 }, { ms: 29.9 * m, pa: 13000 }]);
  near(q.a125.min, 29.9, 1e-9); assert.ok(!(q.a125.min > 30));
  // Above 14,000 and 15,000, with their first crossing times
  const h = P3.o2Exposure([{ ms: 0, pa: 10000 }, { ms: 20 * m, pa: 16000 }, { ms: 60 * m, pa: 16000 }]);
  near(h.a14.first, ((14000 - 10000) / 6000) * 20 * m, 1e-6); near(h.a15.first, ((15000 - 10000) / 6000) * 20 * m, 1e-6);
  assert.equal(h.top, 16000);
});

const V3 = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/draw.js"], ["altRuleCheck"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
test("magnetic course along the leg: a course that crosses 180 on the way isn't judged as one direction", () => {
  // A long leg heading about due south, curving across 180 true (variation known both ends: 0)
  const a = { id: "A", lat: 47, lon: -100.3, magVarEast: 0 }, b = { id: "B", lat: 30, lon: -99.7, magVarEast: 0 };
  const r = V3.altRuleCheck(9500, [{ a, b, d: 1000 }], 8000);
  assert.ok(r && /near 000°\/180°/.test(r.text));
  // Variation known at one end only: judged with a wider margin, not as if the other end were 0
  const c = { id: "C", lat: 35, lon: -101, magVarEast: 8 }, d = { id: "D", lat: 35.1, lon: -96, magVarEast: null };
  assert.equal(V3.altRuleCheck(9500, [{ a: c, b: d, d: 250 }], 8000).need, "odd");
});

// sourceNote: "reused" isn't a warning; saved copies say how old
const F3 = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/draw.js"], ["sourceNote"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
test("sources: a reused recent guidance run isn't a warning; a saved copy after a failed download says its age", () => {
  assert.equal(F3.sourceNote({ "lamp-KAMA": "reused", model: "live" }), "");
  assert.equal(F3.sourceNote({ model: "cached" }, { model: 2 * 3600000 }), "⚠️ saved copy (up to 2 h old): model. ");
  // Why a source didn't load, when known (owner, 16 Dec 2026)
  assert.equal(F3.sourceNote({ model: "failed" }, {}, { model: "timed out" }), "⚠️ didn't load: model (timed out). ");
  assert.equal(F3.sourceNote({ model: "failed", cwa: "failed" }, {}, { cwa: "HTTP 503" }), "⚠️ didn't load: model, CWA (HTTP 503). ");
});

// withCache: never overwrites a newer saved copy written by another run meanwhile
test("cache: a download that finishes after another run saved a newer copy doesn't overwrite it", async () => {
  const files = {};
  const fmStub = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/route-cache",
    createDirectory() {}, readString: (p) => files[p], writeString: (p, v) => { files[p] = v; } };
  const C = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"],
    ["withCache"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => fmStub } });
  const path = "/d/route-cache/x.json";
  const r = await C.withCache("x", "k", 3, async () => { files[path] = JSON.stringify({ key: "k", t: Date.now() + 1000, d: [2] }); return [1]; }, Array.isArray);
  assert.deepEqual([...r], [1]);
  assert.deepEqual(JSON.parse(files[path]).d, [2]);     // the newer copy kept
});

// G-AIRMET coverage for each hazard (review, Dec 2026): one hazard answered for a later time with
// four answers for the wrong time must not advance coverage for all five
const loadGair = (answer) => loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js", "widgets/route/evaluate.js"], ["loadGairmets", "loadPireps"],
  { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } },
  { withCache: async (n, k, h, load, ok) => { const d = await load(); return ok(d) ? d : null; }, getJSON: async (u) => answer(u) });
test("G-AIRMET coverage is per hazard: one timed answer and four stale ones don't cover the later time", async () => {
  const T3 = T0 + 3 * 3600000, at = (h, t) => ({ hazard: h, validTime: new Date(t).toISOString(), forecast: (t - T0) / 3600000, base: "SFC", top: "100", coords: box(34, -100.2, 36, -89) });
  const H = { ice: "ICE", "turb-hi": "TURB-HI", "turb-lo": "TURB-LO", ifr: "IFR", mtn_obs: "MT_OBSC" };
  // One request per snapshot time with every hazard in it (no hazard filter, Dec 2026): the feed's
  // answer is built from each hazard's part; a part that is null makes the whole request fail
  let asked = [];
  const all = (fn) => (u) => { asked.push(u); assert.ok(!/hazard=/.test(u), "no hazard filter"); const parts = Object.keys(H).map((h) => fn(h, u)); return parts.some((x) => x === null) ? null : parts.flat(); };
  const fine = line(21).map((p, i) => ({ ...p, ms: T0 + i * 15 * 60000 }));     // 0 to 5 h
  // Later snapshot: icing answered for 3 h; the other four answered with the current (0 h) areas
  const L = loadGair(all((h, u) => (u.includes("fore=3") ? [at(H[h], h === "ice" ? T3 : T0)] : [at(H[h], T0)])));
  const g = await L.loadGairmets("k", fine, T0 + 5 * 3600000);
  assert.equal(asked.length, 2, "2 requests (now and +3 h), not 10");
  assert.equal(g.end, T0, "coverage stays at the 0 h snapshot");
  assert.deepEqual([...g.snaps.ICE], [T0, T3]);
  assert.deepEqual([...g.snaps.IFR], [T0]);
  assert.equal(g.states[3].ICE, "time"); assert.equal(g.states[3].IFR, "wrong");
  assert.ok(!g.list.some((x) => x.hazard === "IFR" && Date.parse(x.validTime) === T3));
  const out = R.hazardsAlong(fine, g, [], []);
  assert.ok(out.gairUncovered > 0, "points after 1.5 h not covered for IFR, turbulence, mountain obscuration");
  // Every hazard answered for 3 h (icing with areas, the rest empty): covered; empty trusted
  const L2 = loadGair(all((h, u) => (u.includes("fore=3") ? (h === "ice" ? [at("ICE", T3)] : []) : [at(H[h], T0)])));
  const g2 = await L2.loadGairmets("k", fine, T0 + 5 * 3600000);
  assert.equal(g2.end, T3); assert.equal(g2.states[3].IFR, "empty");
  // All five empty for 3 h: nothing shows the feed answered for that time, so not covered
  const L3 = loadGair(all((h, u) => (u.includes("fore=3") ? [] : [at(H[h], T0)])));
  assert.equal((await L3.loadGairmets("k", fine, T0 + 5 * 3600000)).end, T0);
  // The 3 h request failed: not covered for any hazard
  const L4 = loadGair(all((h, u) => (u.includes("fore=3") ? null : [at(H[h], T0)])));
  const g4 = await L4.loadGairmets("k", fine, T0 + 5 * 3600000);
  assert.equal(g4.end, T0); assert.equal(g4.states[3]["TURB-LO"], "failed"); assert.equal(g4.states[3].ICE, "failed");
  // Review (13 Dec 2026): an icing record that can't be read (bad validTime) while the others are timed
  // for 3 h is "unreadable", never "empty": coverage stays at 0 h
  const L6 = loadGair(all((h, u) => (u.includes("fore=3") ? (h === "ice" ? [{ ...at("ICE", T3), validTime: "not a time" }] : [at(H[h], T3)]) : [at(H[h], T0)])));
  const g6 = await L6.loadGairmets("k", fine, T0 + 5 * 3600000);
  assert.equal(g6.states[3].ICE, "unreadable"); assert.equal(g6.states[3].IFR, "time");
  assert.equal(g6.end, T0, "not extended by 3 h");
  // ...and an outline that can't be read, or a record with no hazard name (could be any hazard): the same
  const L7 = loadGair(all((h, u) => (u.includes("fore=3") ? (h === "ice" ? [{ ...at("ICE", T3), coords: [] }] : [at(H[h], T3)]) : [at(H[h], T0)])));
  assert.equal((await L7.loadGairmets("k", fine, T0 + 5 * 3600000)).end, T0);
  const L8 = loadGair(all((h, u) => (u.includes("fore=3") ? [at(H[h], T3), ...(h === "ice" ? [{ ...at("ICE", T3), hazard: undefined }] : [])] : [at(H[h], T0)])));
  const g8 = await L8.loadGairmets("k", fine, T0 + 5 * 3600000);
  assert.equal(g8.end, T0); assert.equal(g8.states[3].IFR, "unreadable");
  // Now (0 h): an unreadable record makes that hazard not answered: partial, named
  const L9 = loadGair(all((h, u) => (u.includes("fore=3") ? [at(H[h], T3)] : h === "ifr" ? [{ ...at("IFR", T0), validTime: "" }] : [at(H[h], T0)])));
  const g9 = await L9.loadGairmets("k", fine, T0 + 5 * 3600000);
  assert.equal(g9.partial, true); assert.deepEqual([...g9.unreadable], ["IFR"]); assert.equal(g9.end, T0);
  // Hazards the route doesn't use (freezing level, surface wind ...) in the same answer: ignored
  const L5 = loadGair(all((h, u) => (u.includes("fore=3") ? [] : [at(H[h], T0), ...(h === "ice" ? [at("FZLVL", T0), at("SFC_WND", T0)] : [])])));
  const g5 = await L5.loadGairmets("k", fine, T0 + 2 * 3600000);
  assert.ok(!g5.list.some((x) => ["FZLVL", "SFC_WND"].includes(x.hazard)));
});

// Review finding (Dec 2026): the faster-altitude summary said "no advisories or icing est. found there"
// with the CWAs unavailable; it checks every advisory feed, at that altitude's own arrival time
test("advisory coverage: CWA failure, or an arrival past any feed's reach, is never 'nothing found'", () => {
  const now = T0, cv = { gair: true, sig: true, cwa: true, gairEnd: now + 6 * 3600000 };
  assert.equal(R.advisoriesCover(cv, now + 3600000, now), true);
  assert.equal(R.advisoriesCover({ ...cv, cwa: false }, now + 3600000, now), false);       // CWA request failed
  assert.equal(R.advisoriesCover({ ...cv, sig: false }, now + 3600000, now), false);
  assert.equal(R.advisoriesCover({ ...cv, gair: false }, now + 3600000, now), false);
  assert.equal(R.advisoriesCover(cv, now + 2.5 * 3600000, now), false);                    // past the CWAs' 2 h
  assert.equal(R.advisoriesCover({ ...cv, gairEnd: now + 3600000 }, now + 1.5 * 3600000, now), false);   // past the G-AIRMETs
  assert.equal(R.advisoriesCover(cv, NaN, now), false);
});

// Review (13 Dec 2026): a terrain reply with fewer elevations than asked for was padded with unknowns
// and saved for a year. Now: used for this run only, not saved, asked for again on the next refresh;
// a complete reply is saved and then reused without asking.
test("terrain: a short or unreadable reply is never saved; a complete one is, and is reused", async () => {
  const files = {};
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/route-cache",
    createDirectory: () => {}, readString: (p) => files[p], writeString: (p, t) => { files[p] = t; }, remove: (p) => { delete files[p]; } };
  let reply = null, asked = 0;
  const T = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["loadTerrain"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => fm } },
    { getJSON: async (u) => { asked++; const n = new URL(u).searchParams.get("latitude").split(",").length; return reply(n); } });
  const pts = [{ lat: 35.1, lon: -101.8 }, { lat: 35.2, lon: -101.7 }];
  const saved = () => Object.keys(files).filter((k) => /terrain-/.test(k)).length;
  // Two asked for, one returned: the one is used now (feet), the other unknown; nothing saved
  reply = () => ({ elevation: [1100] });
  const a = await T.loadTerrain(pts, "k1");
  assert.equal(a.length, 2); assert.equal(a[0], Math.round(1100 * 3.28084)); assert.equal(a[1], null);
  assert.equal(saved(), 0, "not saved");
  // A value that can't be read: the same
  reply = () => ({ elevation: [1100, "x"] });
  await T.loadTerrain(pts, "k1");
  assert.equal(saved(), 0);
  // Next refresh: asked again; complete this time: saved, then reused without asking
  reply = (n) => ({ elevation: Array(n).fill(1105) });
  const before = asked;
  const c = await T.loadTerrain(pts, "k1");
  assert.ok(asked > before); assert.ok(c.every((v) => v === Math.round(1105 * 3.28084)));
  assert.equal(saved(), 1);
  const n0 = asked;
  await T.loadTerrain(pts, "k1");
  assert.equal(asked, n0, "complete saved copy reused");
  // An old saved copy with an unknown point (saved by an earlier version) is not trusted: asked again
  const f = Object.keys(files).find((k) => /terrain-/.test(k));
  const o = JSON.parse(files[f]); o.d[1] = null; files[f] = JSON.stringify(o);
  await T.loadTerrain(pts, "k1");
  assert.ok(asked > n0);
});

// Review of #138: a 250-point line with its 3rd batch of 100 held (per-minute budget) used the first
// two once, saved nothing and asked for all three again. Now each complete batch is saved; the next
// refresh asks only for the missing one, and the line is complete (and saved whole) only then
test("terrain: complete batches kept across refreshes; only the missing batch asked for again", async () => {
  const files = {}, urls = [];
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/route-cache",
    createDirectory: () => {}, readString: (p) => files[p], writeString: (p, t) => { files[p] = t; }, remove: (p) => { delete files[p]; } };
  let hold = () => false;
  const T = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["loadTerrain"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => fm } },
    { getJSON: async (u) => {
      const lat = new URL(u).searchParams.get("latitude").split(",");
      if (hold(lat)) throw new Error("held: Open-Meteo per-minute budget");
      urls.push(u); return { elevation: lat.map((a) => 1000 + Number(a)) };
    } });
  const pts = Array.from({ length: 250 }, (_, i) => ({ lat: 30 + i / 1000, lon: -100 }));
  const third = (lat) => lat.length === 50;                         // the last batch: 50 points
  const ft = (i) => Math.round((1000 + Number((30 + i / 1000).toFixed(4))) * 3.28084);
  // Refresh 1: batches 1 and 2 answered, 3 held; used now, the line incomplete
  hold = third;
  const a = await T.loadTerrain(pts, "k");
  assert.equal(urls.length, 2);
  assert.equal(a.filter((v) => v === null).length, 50, "the held batch unknown");
  assert.equal(a[0], ft(0)); assert.equal(a[199], ft(199));
  assert.equal(Object.keys(files).filter((k) => /-parts\.json$/.test(k)).length, 1, "the two batches saved");
  assert.ok(!Object.keys(files).some((k) => /terrain-[a-z0-9]+\.json$/.test(k)), "the line not saved as complete");
  // Refresh 2: only the missing batch asked for; now complete, saved whole, batches file removed
  hold = () => false;
  const b = await T.loadTerrain(pts, "k");
  assert.equal(urls.length, 3, "one request");
  assert.equal(new URL(urls[2]).searchParams.get("latitude").split(",").length, 50);
  assert.ok(b.every((v, i) => v === ft(i)));
  assert.ok(Object.keys(files).some((k) => /terrain-[a-z0-9]+\.json$/.test(k)), "saved whole");
  assert.ok(!Object.keys(files).some((k) => /-parts\.json$/.test(k)), "batches file gone");
  // Refresh 3: nothing asked
  await T.loadTerrain(pts, "k");
  assert.equal(urls.length, 3);
  // Saved batches for other points (another route key) are never used
  hold = third;
  await T.loadTerrain(pts.map((p) => ({ ...p, lon: -101 })), "k2");
  assert.equal(urls.length, 5);
});

// Review (13 Dec 2026): out-of-order forecast times made an exact hour be skipped
test("model hours: out-of-order times are sorted with their samples; duplicates aren't used; gaps aren't bridged", () => {
  const H = 3600;
  const t0 = 1797000000;
  const at = (times) => [{ hourly: { time: times } }];
  // Hours 0, 2, 1 (index 2 is hour 1): asking for hour 1 uses index 2 exactly
  const r = R.modelHours(at([t0, t0 + 2 * H, t0 + H]), 0, (t0 + H) * 1000);
  assert.deepEqual(JSON.parse(JSON.stringify(r.ks)), [[2, 1]]);
  // Half past hour 1: between index 2 (hour 1) and index 1 (hour 2)
  const m = R.modelHours(at([t0, t0 + 2 * H, t0 + H]), 0, (t0 + 1.5 * H) * 1000);
  assert.deepEqual(JSON.parse(JSON.stringify(m.ks)), [[2, 0.5], [1, 0.5]]);
  // Hour 1 given twice (ambiguous): neither used; hour 0 and hour 2 bracket it (2 h: bridged)
  const d = R.modelHours(at([t0, t0 + H, t0 + H, t0 + 2 * H]), 0, (t0 + H) * 1000);
  assert.deepEqual(JSON.parse(JSON.stringify(d.ks)), [[0, 0.5], [3, 0.5]]);
  // A gap over 3 h, even out of order: not bridged
  assert.equal(R.modelHours(at([t0 + 5 * H, t0]), 0, (t0 + 2 * H) * 1000), null);
});

// Review (13 Dec 2026): one model.json for every route, so alternating Route widgets evicted each other
// The hourly times Open-Meteo gives for a request: the hour before now (past_hours=1), then forecast_hours from this hour
const hoursOf = (u) => { const n = Number(u.match(/forecast_hours=(\d+)/)[1]), h0 = Math.floor(Date.now() / 3600000) * 3600;
  return Array.from({ length: n + 1 }, (_, i) => h0 + (i - 1) * 3600); };
test("model forecast: a copy per route, reused while fresh; old ones removed, at most 6 kept", async () => {
  const files = {}, mtime = {};
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/route-cache",
    createDirectory: () => {}, readString: (p) => files[p], writeString: (p, t) => { files[p] = t; }, remove: (p) => { delete files[p]; },
    listContents: (d) => Object.keys(files).filter((k) => k.startsWith(`${d}/`)).map((k) => k.slice(d.length + 1)) };
  let asked = 0;
  const M = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["loadModel"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => fm } },
    { getJSON: async (u) => { asked++; return [{ hourly: { time: hoursOf(u) } }]; } });
  const pts = [{ lat: 35, lon: -101 }];
  files["/d/route-cache/model.json"] = JSON.stringify({ key: "old", t: Date.now(), d: [] });   // the old single file
  await M.loadModel(pts, 6, "routeA"); await M.loadModel(pts, 6, "routeB");
  assert.equal(asked, 2);
  await M.loadModel(pts, 6, "routeA"); await M.loadModel(pts, 6, "routeB");
  assert.equal(asked, 2, "each route's copy reused: no request");
  assert.ok(!("/d/route-cache/model.json" in files), "old single file removed");
  // A copy past ROUTE_CACHE_HOURS is removed; at most 6 kept
  const one = Object.keys(files).find((k) => /model-/.test(k));
  const o = JSON.parse(files[one]); o.t = Date.now() - 5 * 3600000; files[one] = JSON.stringify(o);
  for (let i = 0; i < 8; i++) await M.loadModel(pts, 6, `r${i}`);
  await M.loadModel(pts, 6, "r9");
  const copies = Object.keys(files).filter((k) => /\/model-/.test(k));
  assert.ok(!copies.includes(one), "expired copy removed");
  assert.ok(copies.length <= 7, `${copies.length} copies`);   // 6 kept + the one just saved
});

// Review of #124 (Dec 2026): one malformed icing record hid a valid icing area on the route. The
// valid area is kept and drawn along the route; coverage still says icing isn't fully read.
test("G-AIRMET: a malformed icing record doesn't hide a valid icing area; coverage stays partial", async () => {
  const H = { ice: "ICE", "turb-hi": "TURB-HI", "turb-lo": "TURB-LO", ifr: "IFR", mtn_obs: "MT_OBSC" };
  const at = (h, t) => ({ hazard: h, validTime: new Date(t).toISOString(), forecast: 0, base: "SFC", top: "100", coords: box(34, -100.2, 36, -89) });
  const answer = (u) => (u.includes("fore=") ? [] : Object.values(H).flatMap((h) => h === "ICE"
    ? [at("ICE", T0), { hazard: "ICE", validTime: "not a time", coords: [] }] : []).concat([at("IFR", T0)]));
  const fine = line(21).map((p, i) => ({ ...p, ms: T0 + i * 5 * 60000 }));
  const g = await loadGair(answer).loadGairmets("k", fine, T0 + 60 * 60000);
  assert.equal(g.partial, true);
  assert.deepEqual([...g.unreadable], ["ICE"]);
  assert.equal(g.list.filter((x) => x.hazard === "ICE").length, 1, "the valid icing area is kept");
  const out = R.hazardsAlong(fine, g, [], []);
  const ice = out.find((h) => h.kind === "ICE");
  assert.ok(ice && ice.idx.length > 0, "and drawn along the route");
  assert.ok(out.gairUncovered > 0, "icing still not counted as covered");
});

// Review of #124 (Dec 2026): the model-copy cleanup reads file times (no forecast parsed) and runs
// after the write, so a seventh copy never stays; this route's own copy is never removed
test("model copies: at most 6 after a write, by file time, this route's copy kept", () => {
  const NOW = Date.parse("2026-12-14T20:00:00Z"), files = {}, parsed = [];
  for (let i = 0; i < 7; i++) files[`/d/route-cache/model-a${i}.json`] = { t: NOW - (i + 1) * 60000 };
  files["/d/route-cache/model-cur.json"] = { t: NOW };
  files["/d/route-cache/model-old.json"] = { t: NOW - 5 * 3600000 };
  files["/d/route-cache/terrain-x.json"] = { t: NOW - 9e9 };
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p === "/d/route-cache" || p in files,
    listContents: () => Object.keys(files).map((p) => p.split("/").pop()), modificationDate: (p) => new Date(files[p].t),
    readString: (p) => { parsed.push(p); return "{}"; }, remove: (p) => { delete files[p]; } };
  const L = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["pruneModelCopies"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => fm }, Date: fixedDate(NOW) });
  L.pruneModelCopies("model-cur");
  const left = Object.keys(files).filter((p) => /model-/.test(p));
  assert.equal(left.length, 6);
  assert.ok(left.includes("/d/route-cache/model-cur.json"), "this route's copy kept");
  assert.ok(!left.includes("/d/route-cache/model-old.json"), "past ROUTE_CACHE_HOURS: removed");
  assert.ok(!left.includes("/d/route-cache/model-a6.json") && !left.includes("/d/route-cache/model-a5.json"), "the oldest beyond 6 removed");
  assert.ok(files["/d/route-cache/terrain-x.json"], "other copies untouched");
  assert.equal(parsed.length, 0, "no forecast parsed");
});

// Review of #125 (Dec 2026): a blank HTTP 200 was read as an empty list (e.g. "no CWAs"). HTTP 204 is
// the feed's "no data"; a 200 must hold JSON
test("getJSON: 204 is an empty list, a blank 200 is an error, a 200 with [] is an empty list", async () => {
  const reply = (status, text) => class { constructor(u) { this.url = u; } async loadString() { this.response = { statusCode: status }; return text; } };
  const mk = (status, text) => loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["getJSON"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, Request: reply(status, text) },
    { NET_OK: () => true, NET_TIMEOUT: () => 5 });
  assert.deepEqual([...(await mk(204, "").getJSON("https://aviationweather.gov/api/data/cwa?format=json"))], []);
  await assert.rejects(mk(200, "  \n").getJSON("https://aviationweather.gov/api/data/cwa?format=json"), /empty reply/);
  await assert.rejects(mk(200, "").getJSON("https://aviationweather.gov/api/data/cwa?format=json"), /empty reply/);
  assert.deepEqual([...(await mk(200, "[]").getJSON("https://aviationweather.gov/api/data/cwa?format=json"))], []);
  await assert.rejects(mk(200, "<html>").getJSON("https://aviationweather.gov/api/data/cwa?format=json"));
});

// Review of #126 (Dec 2026): one valid turbulence report and one severe icing report with no altitude.
// The usable report is kept, and the unreadable icing report is counted, not dropped unsaid
test("PIREPs: an unreadable icing report next to a usable one is counted", async () => {
  const ans = [{ lat: 35, lon: -99, fltLvl: 80, obsTime: T0 / 1000, rawOb: "UA /OV X /FL080 /TB MOD", tbInt1: "MOD" },
    { lat: 35, lon: -98, obsTime: T0 / 1000, rawOb: "UUA /OV Y /IC SEV", icgInt1: "SEV" },
    { lat: 35, lon: -97, obsTime: T0 / 1000, rawOb: "UA /OV Z /SK CLR" }];
  const L = loadGair(() => ans);
  const p = await L.loadPireps([{ id: "KAMA", r: 100 }], "k", line(21));
  assert.equal(p.list.length, 1);
  assert.equal(p.list[0].turb, 2);
  assert.equal(p.unread, false);
  assert.equal(p.unreadHz, 1, "the icing report without an altitude is counted");
});
// Review of #126: two reports for the same airport, the older first, gave the older altimeter setting
test("altimeter setting: the newest report for the airport, in either order", () => {
  const NOW = Date.parse("2026-12-14T20:00:00Z");
  const A = loadCore(["core/airport.js", "core/atmosphere.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["altimFor"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, Date: fixedDate(NOW) });
  const old = { icaoId: "KAMA", lat: 35.2, lon: -101.7, obsTime: NOW / 1000 - 3600, altim: 1010 };
  const nu = { icaoId: "KAMA", lat: 35.2, lon: -101.7, obsTime: NOW / 1000 - 600, altim: 1020 };
  const ap = { id: "KAMA", lat: 35.2, lon: -101.7 };
  assert.equal(A.altimFor([old, nu], ap).hpa, 1020);
  assert.equal(A.altimFor([nu, old], ap).hpa, 1020);
  // A nearby station (no report for the airport itself): its newest report too
  const other = { id: "KTDW", lat: 35.17, lon: -101.83 };
  assert.equal(A.altimFor([old, nu], other).hpa, 1020);
});

// Review of #126 (Dec 2026): METAR search boxes are one per ~150 nm of route (they had come from the
// number of terrain points: 27 for a 400-point route), and together still cover every point of the
// route with the corridor around it, on a straight long route, a short one and a multi-leg one
test("METAR boxes: by route distance, every route point covered with the corridor", async () => {
  const mk = (legs, n) => {      // points every equal distance along straight legs (flat lat/lon steps)
    const out = []; let s = 0;
    const seg = legs.slice(1).map((b, i) => ({ a: legs[i], b, d: Math.hypot(b[0] - legs[i][0], (b[1] - legs[i][1]) * Math.cos(35 * Math.PI / 180)) * 60 }));
    const D = seg.reduce((t, x) => t + x.d, 0);
    for (let k = 0; k < n; k++) {
      let want = (k / (n - 1)) * D, j = 0;
      while (j < seg.length - 1 && want > seg[j].d) { want -= seg[j].d; j++; }
      const f = seg[j].d ? Math.min(1, want / seg[j].d) : 0;
      out.push({ lat: seg[j].a[0] + (seg[j].b[0] - seg[j].a[0]) * f, lon: seg[j].a[1] + (seg[j].b[1] - seg[j].a[1]) * f, s: (k / (n - 1)) * D });
    }
    return out;
  };
  const run = async (pts) => {
    const urls = [];
    const L = loadCore(["core/airport.js", "core/atmosphere.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["loadStations"],
      { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } },
      { withCache: async (n, k, h, load) => load(), getJSON: async (u) => { urls.push(u); return []; }, remainingS: () => 20 });
    await L.loadStations(pts, "k");
    return urls.filter((u) => u.includes("/metar?bbox=")).map((u) => u.match(/bbox=([^&]+)/)[1].split(",").map(Number));
  };
  const cases = [
    ["straight ~1,190 nm", mk([[35, -101], [35, -101 + 1190 / 60 / Math.cos(35 * Math.PI / 180)]], 400), 8],
    ["short 60 nm", mk([[35, -101], [35, -99.8]], 80), 1],
    ["multi-leg zigzag ~620 nm", mk([[35, -101], [37, -99], [35, -97], [37, -95], [35, -93]], 250), 5],
  ];
  for (const [name, pts, want] of cases) {
    const boxes = await run(pts);
    assert.equal(boxes.length, want, `${name}: boxes`);
    const pad = 25 / 60;          // the corridor (CORRIDOR_NM), in degrees of latitude
    for (const p of pts) {
      const inBox = boxes.some(([la0, lo0, la1, lo1]) => p.lat - pad >= la0 - 0.011 && p.lat + pad <= la1 + 0.011 &&
        p.lon - pad / Math.cos(p.lat * Math.PI / 180) >= lo0 - 0.05 && p.lon + pad / Math.cos(p.lat * Math.PI / 180) <= lo1 + 0.05);
      assert.ok(inBox, `${name}: point at ${p.s.toFixed(0)} nm and its corridor inside a box`);
    }
  }
});

// LAMP/MOS from the Mesonet API (api/1/mos.json; field names as the API gave them on the owner's iPad,
// 14 Dec 2026). The time formats here are made up.
const MJ = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js", "widgets/route/evaluate.js", "core/weather.js"],
  ["mosJson"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
const mrow = (station, run, f, cig, vis, extra = {}) => ({ index: 0, model: "LAV", station, runtime: run, ftime: f, cig, vis, ...extra });
test("mosJson: several stations, newest run each, categories, lightning, a station with no rows", () => {
  const d = { schema: {}, data: [
    mrow("KAMA", "2026-12-15 02:00", "2026-12-15 03:00", 8, 7, { lp1: 5 }),        // older run: ignored
    mrow("KAMA", "2026-12-15 03:00", "2026-12-15 05:00", 3, 7, { lp1: 40 }),
    mrow("KAMA", "2026-12-15 03:00", "2026-12-15 04:00", 8, 7, { lp1: "10" }),
    mrow("KLBB", "2026-12-15 03:00", "2026-12-15 04:00", 5, 4),
  ] };
  const r = MJ.mosJson(d, ["KAMA", "KLBB", "KSNL"]);
  assert.deepEqual(r.KAMA.map((x) => [x.ms, x.cat, x.lp]), [[Date.parse("2026-12-15T04:00Z"), "VFR", 10], [Date.parse("2026-12-15T05:00Z"), "IFR", 40]]);
  assert.equal(r.KLBB[0].cat, "IFR");                     // the worse of MVFR ceiling and IFR visibility
  assert.equal(r.KLBB[0].nolp, true);                     // no lightning field: said, never 0 %
  assert.deepEqual([...r.KSNL], []);
});
test("mosJson: runtime_utc / ftime_utc preferred; missing codes never VFR; not the table = null", () => {
  const d = [mrow("KAMA", "junk", "junk", 8, null, { runtime_utc: "2026-12-15T03:00:00Z", ftime_utc: "2026-12-15T06:00:00Z" })];
  const r = MJ.mosJson(d, ["KAMA"]);
  assert.equal(r.KAMA[0].ms, Date.parse("2026-12-15T06:00Z"));
  assert.equal(r.KAMA[0].cat, "UNK");                     // visibility missing: unknown, never VFR
  assert.equal(MJ.mosJson({ detail: "error" }, ["KAMA"]), null);
  assert.equal(MJ.mosJson([{ station: "KAMA", foo: 1 }], ["KAMA"]), null);
  assert.deepEqual([...MJ.mosJson({ data: [] }, ["KAMA"]).KAMA], []);
});
// Review of #138: two overlapping PIREP searches returned the same unreadable icing report, which
// was counted twice. Each unique report is counted once; distinct ones still count
test("PIREPs: the same unreadable report from two searches counts once", async () => {
  const bad = { lat: 35, lon: -98, obsTime: T0 / 1000, rawOb: "UUA /OV Y /IC SEV", icgInt1: "SEV" };
  const bad2 = { lat: 35.5, lon: -98, obsTime: T0 / 1000, rawOb: "UA /OV W /TB MOD", tbInt1: "MOD" };
  const good = { lat: 35, lon: -99, fltLvl: 80, obsTime: T0 / 1000, rawOb: "UA /OV X /FL080 /TB MOD", tbInt1: "MOD" };
  const L = loadGair(() => [{ ...bad }, { ...good }, { ...bad2 }]);   // each search answers the same reports
  const p = await L.loadPireps([{ id: "KAMA", r: 100 }, { id: "KLBB", r: 100 }], "k", line(21));
  assert.equal(p.unreadHz, 2, "two distinct unreadable reports, each counted once");
  assert.equal(p.list.length, 1, "the usable report drawn once");
});
// Review of #138: a row with cig 99, vis 99 and lp1 999 had read as VFR with a 999 % chance.
// Unsupported codes give UNK; an impossible chance is no number and flagged; the valid ends still work
test("mosJson: unsupported codes are UNK, an impossible lightning chance is flagged; boundary codes kept", () => {
  const h = (n) => `2026-12-15 0${n}:00`;
  const d = [mrow("KAMA", h(3), h(4), 99, 99, { lp1: 999 }), mrow("KAMA", h(3), h(5), 8, 7, { lp1: 100 }),
    mrow("KAMA", h(3), h(6), 1, 1, { lp1: 0 }), mrow("KAMA", h(3), h(7), 0, 7), mrow("KAMA", h(3), h(8), 8, 8, { lp1: -1 })];
  const r = MJ.mosJson(d, ["KAMA"]).KAMA;
  assert.deepEqual(r.map((x) => [x.cat, x.lp, !!x.lpBad]), [["UNK", null, true], ["VFR", 100, false], ["LIFR", 0, false], ["UNK", null, false], ["UNK", null, true]]);
});
test("loadMos: stations asked for together go in one request per model", async () => {
  const urls = [], files = {};
  const fmStub = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/route-cache",
    createDirectory() {}, readString: (p) => files[p], writeString: (p, v) => { files[p] = v; }, modificationDate: () => new Date() };
  class Request {
    constructor(u) { this.url = u; urls.push(u); }
    async loadString() {
      this.response = { statusCode: 200 };
      const q = new URL(this.url).searchParams;
      return JSON.stringify({ data: q.getAll("station").map((s) => mrow(s, "2026-12-15 03:00", "2026-12-15 04:00", 8, 7)) });
    }
  }
  const Timer = { schedule: (ms, rep, fn) => { const h = setTimeout(fn, ms); return { invalidate: () => clearTimeout(h) }; } };
  const L = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js", "widgets/route/evaluate.js", "core/weather.js"], ["loadMos"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => fmStub }, Request, Timer,
      RUN_DONE: false, NET_OK: () => true, NET_TIMEOUT: () => 6, remainingS: () => 20 });
  const all = await Promise.all(["KAMA", "KSNL", "KAMA"].flatMap((id) => ["LAV", "GFS"].map((m) => L.loadMos(m, id))));
  assert.equal(urls.length, 2);
  assert.ok(urls.every((u) => u.startsWith("https://mesonet.agron.iastate.edu/api/1/mos.json?station=KAMA&station=KSNL&model=")));
  assert.ok(all.every((x) => Array.isArray(x) && x.length === 1 && x[0].cat === "VFR"));
});

// Owner's iPad, 16 Dec 2026: the Mesonet answers HTTP 422 to more than 6 stations in one request, and a
// full strip has up to 10. Each request carries at most 6, and every station gets its rows
test("loadMos: a 10-station strip goes in requests of at most 6 stations", async () => {
  const urls = [], files = {};
  const fmStub = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/route-cache",
    createDirectory() {}, readString: (p) => files[p], writeString: (p, v) => { files[p] = v; }, modificationDate: () => new Date() };
  class Request {
    constructor(u) { this.url = u; urls.push(u); }
    async loadString() {
      const st = new URL(this.url).searchParams.getAll("station");
      if (st.length > 6) { this.response = { statusCode: 422 }; return JSON.stringify({ detail: [{ type: "too_long", msg: "List should have at most 6 items" }] }); }
      this.response = { statusCode: 200 };
      return JSON.stringify({ data: st.map((s) => mrow(s, "2026-12-15 03:00", "2026-12-15 04:00", 8, 7)) });
    }
  }
  const Timer = { schedule: (ms, rep, fn) => { const h = setTimeout(fn, ms); return { invalidate: () => clearTimeout(h) }; } };
  const L = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js", "widgets/route/evaluate.js", "core/weather.js"], ["loadMos"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => fmStub }, Request, Timer,
      RUN_DONE: false, NET_OK: () => true, NET_TIMEOUT: () => 6, remainingS: () => 20 });
  const ids = ["KMLI", "KDBQ", "KOLZ", "KDEH", "KRST", "KSYN", "KMSP", "KAMA", "KLBB", "KSNL"];
  const all = await Promise.all(ids.map((id) => L.loadMos("LAV", id)));
  assert.equal(urls.length, 2, "two requests");
  assert.ok(urls.every((u) => new URL(u).searchParams.getAll("station").length <= 6));
  assert.ok(all.every((x) => Array.isArray(x) && x.length === 1 && x[0].cat === "VFR"), "every station has its rows");
});

// Owner, 16 Dec 2026: a new route (ELP to SNL) asked Open-Meteo ~520 calls at once and the limit was
// hit. Requests are weighed as Open-Meteo counts them, and one that would take this device past
// OM_MINUTE_BUDGET in a minute isn't asked (held for the next refresh); older use is forgotten
test("Open-Meteo: requests weighed and held past the per-minute budget", async () => {
  let now = Date.parse("2026-12-16T18:42:00Z");
  const files = {}, asked = [];
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/route-cache",
    createDirectory: () => {}, readString: (p) => files[p], writeString: (p, t) => { files[p] = t; } };
  const Req = class { constructor(u) { this.url = u; } async loadString() { asked.push(this.url); this.response = { statusCode: 200 }; return "{\"elevation\":[1]}"; } };
  const L = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["getJSON", "omWeight", "failWhy"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => fm },
      Request: Req, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } } },
    { NET_OK: () => true, NET_TIMEOUT: () => 5 });
  const pts = (n) => Array.from({ length: n }, (_, i) => 30 + i / 100);
  const elev = (n) => `https://api.open-meteo.com/v1/elevation?latitude=${pts(n).join(",")}&longitude=${pts(n).join(",")}`;
  const vars = Array.from({ length: 61 }, (_, i) => `v${i}`).join(",");
  const model = `https://api.open-meteo.com/v1/forecast?latitude=${pts(16).join(",")}&longitude=${pts(16).join(",")}&hourly=${vars}&forecast_hours=48`;
  assert.equal(L.omWeight(elev(100)), 100);
  assert.ok(Math.abs(L.omWeight(model) - 97.6) < 0.01, "16 points × 6.1 for 61 variables");
  await L.getJSON(model);                                                         // ~98
  for (let i = 0; i < 3; i++) await L.getJSON(elev(100));                         // ~398
  await assert.rejects(L.getJSON(elev(10)), (e) => L.failWhy(e) === "next refresh");  // ~408: held
  assert.equal(asked.length, 4, "the held request was never sent");
  await L.getJSON(elev(2));                                                       // ~400: still fits
  now += 61000;                                                                   // a minute later
  await L.getJSON(elev(100));
  assert.equal(asked.length, 6, "asked again once the minute has passed");
});

// Review of #138: every candidate altitude parsed each advisory polygon and tested every point again.
// With the geometry shared (hazardGeo), each candidate's answer is exactly the same as without it,
// at its own times (snapshots, validity windows, a narrow area between two points), with fewer tests
test("hazards: geometry shared across profiles gives the same answers with fewer point tests", () => {
  let tests = 0;
  const H = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/evaluate.js"], ["hazardsAlong", "hazardGeo", "inArea", "segCrossesArea"],
    { Color, args: { widgetParameter: "" }, config: { runsInWidget: false } });
  const realIn = H.inArea, realSeg = H.segCrossesArea;
  const C = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/evaluate.js"], ["hazardsAlong", "hazardGeo"],
    { Color, args: { widgetParameter: "" }, config: { runsInWidget: false } },
    { inArea: (p, a) => { tests++; return realIn(p, a); }, segCrossesArea: (a, b, ar) => { tests++; return realSeg(a, b, ar); } });
  const T0 = Date.parse("2026-12-16T18:00Z");
  const fine = Array.from({ length: 400 }, (_, i) => ({ lat: 32 + i * 0.02, lon: -106 + i * 0.02, s: i * 2.5 }));
  const box = (la0, lo0, la1, lo1) => [{ lat: la0, lon: lo0 }, { lat: la0, lon: lo1 }, { lat: la1, lon: lo1 }, { lat: la1, lon: lo0 }];
  const iso = (ms) => new Date(ms).toISOString();
  const gair = { list: [
      { hazard: "TURB-LO", validTime: iso(T0), base: "SFC", top: "120", coords: box(33, -105, 35, -103) },
      { hazard: "TURB-LO", validTime: iso(T0 + 3 * 3600000), base: "SFC", top: "120", coords: box(36, -102, 38, -100) },
      { hazard: "ICE", validTime: iso(T0), base: "FZL", top: "180", fzlbase: "080", coords: box(32.705, -105.5, 32.715, -105) },   // narrow: between two points
    ], snaps: { "TURB-LO": [T0, T0 + 3 * 3600000], ICE: [T0, T0 + 3 * 3600000] } };
  const sigs = [{ hazard: "CONVECTIVE", validTimeFrom: (T0 + 3600000) / 1000, validTimeTo: (T0 + 3 * 3600000) / 1000, altitudeHi2: 40000, coords: box(35, -103, 37, -101) }];
  const cwas = [{ hazard: "IFR", validTimeFrom: (T0 - 3600000) / 1000, validTimeTo: (T0 + 2 * 3600000) / 1000, base: 0, top: 3000, coords: box(32.5, -105.8, 33.5, -104.8) }];
  // Your profile and 8 candidates: same points, each at its own speed (its own passing times)
  const profiles = [140, 150, 155, 160, 165, 170, 175, 180, 185].map((kt) => fine.map((p) => ({ ...p, ms: T0 + (p.s / kt) * 3600000 })));
  const plain = (o) => JSON.stringify({ l: [...o], u: o.unread, a: o.altBad, g: o.gairUncovered });
  tests = 0;
  const without = profiles.map((pts) => plain(C.hazardsAlong(pts, gair, sigs, cwas)));
  const nWithout = tests;
  tests = 0;
  const geo = C.hazardGeo(fine);
  const withGeo = profiles.map((pts) => plain(C.hazardsAlong(pts, gair, sigs, cwas, geo)));
  const nWith = tests;
  assert.deepEqual(withGeo, without, "every profile's answer unchanged");
  assert.ok(without.some((x) => /ICE/.test(x)) && without.some((x) => /SIGMET/.test(x)) && without.some((x) => /CWA/.test(x)), "each kind found somewhere");
  assert.ok(new Set(without).size > 1, "profiles differ by their own times");
  assert.ok(nWith < nWithout / 3, `point tests ${nWith} with sharing vs ${nWithout} without`);
  // Other points (positions differ): nothing shared, same answer as without
  const moved = profiles[0].map((p) => ({ ...p, lon: p.lon + 0.001 }));
  assert.equal(plain(C.hazardsAlong(moved, gair, sigs, cwas, geo)), plain(C.hazardsAlong(moved, gair, sigs, cwas)));
});

// Owner, 19 Dec 2026: OKC to ELP at 10,500 ft showed "PIREP LGT-MOD TURB FL380 near HBR · 3 reports":
// the worst report anywhere took the line, 27,500 ft above the flight. A report near your altitude
// now comes first, and the ones elsewhere are still counted and named, never dropped unsaid.
// Same day, on the phone: the first wording (over 80 characters) was shrunk and still cut off; about
// 58 fit a row at full size. Every line here is kept short (checked below at its longest).
test("PIREP lines: a report near your altitude comes first; lines short enough for a phone row", () => {
  const { pirepLines } = loadCore(["core/airport.js", "core/age-text.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js", "widgets/route/draw.js"], ["pirepLines"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
  const now = Date.UTC(2026, 11, 20, 4, 40), fine = [{ alt: 10500 }, { alt: 10500 }, { alt: 4000 }];
  const st = [{ id: "KHBR", s: 80 }, { id: "KCDS", s: 200 }];
  const rep = (o) => ({ ice: 0, turb: 0, i: 0, s: 80, ms: now - 114 * 60000, ...o });
  const hi = rep({ turb: 1.5, ft: 38000 }), lo = rep({ turb: 1, ft: 9000, s: 200, i: 1, ms: now - 40 * 60000 });
  const lines = (pl) => pirepLines(pl, fine, st, now);
  const one = (pl) => { const l = lines(pl); assert.equal(l.length, 1); return l[0]; };
  // The owner's case: nothing within 3,000 ft, so it says so and names the worst; white
  let l = one([hi, rep({ turb: 1, ft: 36000 })]);
  assert.equal(l.text, "🛩️ 2 TURB PIREPs, none near your alt · worst LGT-MOD FL380");
  assert.equal(l.sev, "info");
  assert.equal(one([hi]).text, "🛩️ 1 TURB PIREP, not near your alt · LGT-MOD FL380");
  // A report near the altitude takes the line; the others are counted
  assert.equal(one([rep({ turb: 1, ft: 38000 }), rep({ turb: 1, ft: 30000 }), lo]).text, "🛩️ PIREP LGT TURB 9,000 ft near CDS · 40m ago · +2 other alts");
  assert.equal(one([rep({ turb: 1, ft: 30000 }), lo]).text, "🛩️ PIREP LGT TURB 9,000 ft near CDS · 40m ago · +1 other alt");
  assert.equal(one([lo, rep({ turb: 1, ft: 12500 }), rep({ turb: 1, ft: 30000 })]).text, "🛩️ PIREP LGT TURB 9,000 ft near CDS · 40m ago · +2 more");
  // A worse report far above is named on its own line, never hidden behind the near one
  const two = lines([hi, lo]);
  assert.deepEqual(Array.from(two, (x) => x.text), ["🛩️ PIREP LGT TURB 9,000 ft near CDS · 40m ago · +1 other alt", "🛩️ Also LGT-MOD TURB FL380 near HBR · 1h 54m ago"]);
  assert.ok(two[0].rank > two[1].rank); assert.equal(two[1].sev, "info");
  // Near is measured from the planned altitude where the report was made (the climb here), and a
  // moderate report near it is amber and outranks the same report far away
  const climb = one([rep({ turb: 2, ft: 5000, i: 2 })]), away = one([rep({ turb: 2, ft: 5000, i: 0 })]);
  assert.equal(climb.sev, "warn"); assert.equal(away.sev, "info"); assert.ok(climb.rank > away.rank);
  assert.equal(away.text, "🛩️ 1 TURB PIREP, not near your alt · MOD 5,000 ft");
  // Icing and turbulence each get their own line
  assert.equal(lines([hi, rep({ ice: 2, ft: 9000 })]).length, 2);
  // Length: the wording the phone cut off was 84 characters. The longest of each kind here (longest
  // severity, a 5-digit altitude, a 4-character station, the oldest age, two-digit counts)
  const st4 = [{ id: "CYXZ", s: 80 }], old = now - 119 * 60000, many = (o) => Array.from({ length: 12 }, () => rep({ ...o, ms: old }));
  const longest = [
    ...pirepLines(many({ turb: 2.5, ft: 14500 }), fine, st4, now),
    ...pirepLines([rep({ turb: 1.5, ft: 12500, ms: old }), ...many({ turb: 1.5, ft: 16500 })], fine, st4, now),
    ...pirepLines([rep({ turb: 1.5, ft: 12500, ms: old }), rep({ turb: 2.5, ft: 14500, ms: old })], fine, st4, now),
  ].map((x) => [...x.text].length);
  assert.ok(Math.max(...longest) <= 72, `longest ${Math.max(...longest)}`);
});

// Review of #153: with one batch saved and one newly downloaded, a failed write of the assembled line
// returned all 101 elevations for that run, but the saved batches had already been removed and no
// complete line was saved: the next refresh started over. Now the batches go only after the whole
// line is confirmed saved.
test("terrain: a failed save of the whole line keeps the saved batches; the next refresh asks for nothing", async () => {
  const files = {}, urls = [];
  let failWhole = false, hold = () => false;
  const isWhole = (p) => /terrain-[a-z0-9]+\.json$/.test(p);
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/route-cache",
    createDirectory: () => {}, readString: (p) => files[p], remove: (p) => { delete files[p]; },
    writeString: (p, t) => { if (failWhole && isWhole(p)) throw new Error("disk error"); files[p] = t; } };
  const T = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["loadTerrain"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => fm } },
    { getJSON: async (u) => {
      const lat = new URL(u).searchParams.get("latitude").split(",");
      if (hold(lat)) throw new Error("held: Open-Meteo per-minute budget");
      urls.push(u); return { elevation: lat.map((a) => 1000 + Number(a)) };
    } });
  const pts = Array.from({ length: 101 }, (_, i) => ({ lat: 30 + i / 1000, lon: -100 }));
  const ft = (i) => Math.round((1000 + Number((30 + i / 1000).toFixed(4))) * 3.28084);
  const parts = () => { const k = Object.keys(files).find((x) => /-parts\.json$/.test(x)); return k ? Object.keys(JSON.parse(files[k]).parts).length : 0; };
  const wholeSaved = () => Object.keys(files).some(isWhole);
  // Refresh 1: the first batch (100 points) answered, the second (1 point) held: one batch saved
  hold = (lat) => lat.length === 1;
  await T.loadTerrain(pts, "k");
  assert.equal(urls.length, 1); assert.equal(parts(), 1); assert.equal(wholeSaved(), false);
  // Refresh 2: the missing batch comes in, but the whole line can't be written
  hold = () => false; failWhole = true;
  const b = await T.loadTerrain(pts, "k");
  assert.equal(urls.length, 2, "only the missing batch asked for");
  assert.ok(b.length === 101 && b.every((v, i) => v === ft(i)), "all 101 elevations used for this run");
  assert.equal(wholeSaved(), false);
  assert.equal(parts(), 2, "both batches still saved");
  // Refresh 3, the write still failing: nothing asked for (both batches saved), elevations complete
  const c = await T.loadTerrain(pts, "k");
  assert.equal(urls.length, 2, "no request"); assert.ok(c.every((v, i) => v === ft(i))); assert.equal(parts(), 2);
  // Refresh 4, the write working again: still nothing asked for; saved whole, and only then the batches go
  failWhole = false;
  const d = await T.loadTerrain(pts, "k");
  assert.equal(urls.length, 2, "no request"); assert.ok(d.every((v, i) => v === ft(i)));
  assert.equal(wholeSaved(), true); assert.equal(parts(), 0, "batches removed once the whole line is saved");
});

// Owner, 19 Dec 2026: a long PIREP line was shrunk into one row and cut off while three rows under it
// were empty. A long hazard line now takes a second row, but only out of rows that are free.
test("Route text rows: a long hazard line wraps only while rows are free", () => {
  const { rowsFor2 } = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/draw.js"], ["rowsFor2"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
  const items = [{ hz: false, len: 90 }, { hz: true, len: 84 }, { hz: true, len: 40 }, { hz: true, len: 70 }];
  assert.deepEqual([...rowsFor2(items, 3)], [1, 2, 1, 2]);      // room for both long hazard lines
  assert.deepEqual([...rowsFor2(items, 1)], [1, 2, 1, 1]);      // room for one: the first on screen
  assert.deepEqual([...rowsFor2(items, 0)], [1, 1, 1, 1]);      // full, or a line hidden: one row each
  assert.deepEqual([...rowsFor2(items, -2)], [1, 1, 1, 1]);
});

// Review of #155: the source-problems line is drawn with up to two lines but only one row was set
// aside for it, so a crowded route (hazards, a "Not checked" line and a long provider warning) was
// given more text than the rows hold. The budget now gives a long warning two rows.
test("Route text rows: a long provider warning takes two rows of the budget; the rest still fits", () => {
  const { rowBudget, fitRows, rowsFor2 } = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/draw.js"], ["rowBudget", "fitRows", "rowsFor2"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
  const ROWS = 8;
  const long = "⚠️ Mesonet busy (too many requests): LAMP/MOS asked again after 8:15 PM. ⚠️ didn't load: model (timed out).";
  const short = "⚠️ didn't load: PIREP.";
  assert.equal(rowBudget(false, ""), ROWS);
  assert.equal(rowBudget(false, short), ROWS - 1);
  assert.equal(rowBudget(false, long), ROWS - 2, "a long warning: two rows (was one)");
  assert.equal(rowBudget(true, long), ROWS - 4, "with the Not checked line too");
  // 23 Dec 2026, iPhone: 61 characters fit one row, but two were set aside and a line was hidden
  assert.equal(rowBudget(false, "⚠️ didn't load: METAR (timed out), PIREP (part of the strip)."), ROWS - 1);
  // A crowded route: winds, fuel, an AFM limit, four hazards (two at your altitude), a wind-only note
  const items = [{ pri: 90 }, { pri: 95 }, { pri: 100 }, { pri: 80, hz: true, len: 50 }, { pri: 80, hz: true, len: 88 }, { pri: 45, hz: true, len: 60 }, { pri: 45, hz: true, len: 40 }, { pri: 35 }]
    .map((x) => ({ ...x }));
  const shown = fitRows(items, rowBudget(true, long));
  assert.deepEqual(items.filter((x) => shown.has(x)).map((x) => x.pri), [90, 95, 100, 80], "the four highest, in screen order");
  // Everything drawn: the lines shown, Not checked (2) and the warning (2) are within the rows
  assert.ok(shown.size + 2 + 2 <= ROWS);
  // And no second row is handed out when a line had to be hidden
  const vis = items.filter((x) => shown.has(x));
  assert.deepEqual([...rowsFor2(vis, 0)], [1, 1, 1, 1]);
  // Ties keep the order added; one row each
  const mix = [{ pri: 50 }, { pri: 50 }, { pri: 40 }, { pri: 30 }];
  const got = fitRows(mix, 3);
  assert.deepEqual(mix.map((x) => got.has(x)), [true, true, true, false]);
  assert.equal(fitRows(mix, -1).size, 0);
});

// Review of #155 (owner, 20 Dec 2026): an empty LAMP/MOS/NWS cell says why, when that's known
test("guidance cells: why one is empty", () => {
  const { guideCellWhy } = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/draw.js"], ["guideCellWhy"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
  const S = { "lamp-KCSM": "live", "mos-KCSM": "time", "nws-KCSM": "failed", "lamp-KAMA": "time" };
  assert.equal(guideCellWhy("lamp", { id: "KCSM" }, S), "none");        // answered: nothing for this station
  assert.equal(guideCellWhy("mos", { id: "KCSM" }, S), "late");         // no answer in time
  assert.equal(guideCellWhy("nws", { id: "KCSM" }, S), "failed");
  assert.equal(guideCellWhy("lamp", { id: "KTDW", via: "KAMA" }, S), "late");   // a stand-in airport's guidance
  assert.equal(guideCellWhy("nws", { id: "KTDW", via: "KAMA" }, S), "none");    // the NWS grid is the station's own
  assert.equal(guideCellWhy("lamp", { id: "KXYZ", none: true }, S), "");        // no weather at all: the strip says so
});

// Review of #156: the model copy's key has the departure hour, not the forecast length, and its check
// only wanted some times: a 5-hour copy was reused for an 8-hour request, with no new request. A copy
// is now reused only when it reaches as far as the request; a longer copy still covers a shorter one;
// and when the request fails, a copy too short is still used (its gaps are said where they fall).
test("model forecast: a saved copy is reused only when it reaches far enough", async () => {
  const files = {};
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/route-cache",
    createDirectory: () => {}, readString: (p) => files[p], writeString: (p, t) => { files[p] = t; }, remove: (p) => { delete files[p]; },
    listContents: (d) => Object.keys(files).filter((k) => k.startsWith(`${d}/`)).map((k) => k.slice(d.length + 1)) };
  let asked = [], fail = false;
  const SOURCES = {};
  const M = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["loadModel", "SOURCES"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => fm } },
    { getJSON: async (u) => { const n = Number(u.match(/forecast_hours=(\d+)/)[1]); asked.push(n); if (fail) throw new Error("timed out"); return [{ hourly: { time: hoursOf(u) } }]; } });
  const pts = [{ lat: 35, lon: -101 }];
  const last = (d) => Math.max(...d[0].hourly.time);
  const h0 = Math.floor(Date.now() / 3600000) * 3600;
  // Shorter, then longer, same key: the 5-hour copy doesn't reach 8 hours, so it is asked again
  await M.loadModel(pts, 5, "same");
  let d = await M.loadModel(pts, 8, "same");
  assert.deepEqual(asked, [5, 8]);
  assert.equal(last(d), h0 + 7 * 3600);
  // Longer, then shorter: the 8-hour copy covers 5 hours, nothing asked
  d = await M.loadModel(pts, 5, "same");
  assert.deepEqual(asked, [5, 8]);
  assert.equal(last(d), h0 + 7 * 3600);
  // A copy saved in the previous clock hour (one hour shorter from now) is still reused
  const k = Object.keys(files).find((x) => /\/model-/.test(x)), c = JSON.parse(files[k]);
  c.d[0].hourly.time = c.d[0].hourly.time.map((t) => t - 3600); files[k] = JSON.stringify(c);
  await M.loadModel(pts, 8, "same");
  assert.deepEqual(asked, [5, 8]);
  // Two hours short: asked again; and if that fails, the short copy is used (marked a saved copy)
  c.d[0].hourly.time = c.d[0].hourly.time.map((t) => t - 3600); files[k] = JSON.stringify(c);
  fail = true;
  d = await M.loadModel(pts, 8, "same");
  assert.deepEqual(asked, [5, 8, 8]);
  assert.ok(d && last(d) === h0 + 5 * 3600, "the partial copy kept");
  assert.equal(M.SOURCES[k.replace(/^.*\/|\.json$/g, "")], "cached");
});

// Owner, 20 Dec 2026 (OKC to ELP showed "1 advisory altitude unreadable"): an unreadable altitude was
// counted for every SIGMET and CWA in the country and every G-AIRMET near the route, on the route or
// not. Now only an advisory that reaches the route counts, and what it said is kept for the log.
test("unreadable advisory altitudes: counted only for advisories on the route; what they said kept", () => {
  const now = T0 / 1000;
  const sig = (o) => ({ hazard: "TURB", validTimeFrom: now - 600, validTimeTo: now + 14400, altitudeLow1: "FL180", altitudeHi1: 37000, ...o });
  const cwa = (o) => ({ hazard: "TS", validTimeFrom: now - 600, validTimeTo: now + 7200, base: 240, top: 450, ...o });
  const gair = (o) => ({ hazard: "TURB-HI", validTime: new Date(T0).toISOString(), forecast: 0, base: "FL250", top: "390", ...o });
  const far = box(44, -80, 46, -78), on = box(34, -98, 36, -96);
  // Far away: nothing counted
  let out = R.hazardsAlong(line(), { list: [gair({ coords: far })], snaps: { "TURB-HI": [T0] } }, [sig({ coords: far })], [cwa({ coords: far })]);
  assert.equal(out.altBad, 0); assert.deepEqual([...out.altBadWhat], []);
  // On the route: each counted once, with its fields as given
  out = R.hazardsAlong(line(), { list: [gair({ coords: on })], snaps: { "TURB-HI": [T0] } }, [sig({ coords: on })], [cwa({ coords: on })]);
  assert.equal(out.altBad, 3);
  assert.deepEqual([...out.altBadWhat].sort(), ['CWA TS base=240 top=450 altitudeLow1=null altitudeHi1=null',
    'G-AIRMET TURB-HI base="FL250" top="390"', 'SIGMET TURB altitudeLow1="FL180" altitudeLow2=null altitudeHi1=37000 altitudeHi2=null']);
  // On the route but not at the times you'd pass (a SIGMET that ended before): not counted
  out = R.hazardsAlong(line(), { list: [], snaps: [] }, [sig({ coords: on, validTimeTo: now - 3600, validTimeFrom: now - 7200 })], []);
  assert.equal(out.altBad, 0);
});

// Owner, 21 Dec 2026 (MLI to MSP at 12,500 ft): "1 ICE PIREP, not near your alt · MOD 13,500 ft",
// because where it was reported the descent was down to about 6,000 ft. Near now also counts the
// cruise altitude: moderate icing 1,000 ft above cruise is amber.
test("PIREP lines: near your cruise altitude counts as near, even over the climb or descent", () => {
  const { pirepLines } = loadCore(["core/airport.js", "core/age-text.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js", "widgets/route/draw.js"], ["pirepLines"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
  const now = Date.UTC(2026, 11, 21, 6, 0), fine = [{ alt: 3000 }, { alt: 12500 }, { alt: 12500 }, { alt: 6000 }];
  const st = [{ id: "KSYN", s: 220 }];
  const one = (r) => { const l = pirepLines([{ ice: 0, turb: 0, s: 220, ms: now - 65 * 60000, ...r }], fine, st, now); assert.equal(l.length, 1); return l[0]; };
  // Over the descent (6,000 ft there), 1,000 ft above the 12,500 cruise: near, amber
  let l = one({ ice: 2, ft: 13500, i: 3 });
  assert.equal(l.text, "🛩️ PIREP MOD ICE 13,500 ft near SYN · 1h 5m ago"); assert.equal(l.sev, "warn");
  // Near the altitude where it was made still counts (5,000 ft over the 6,000 ft descent)
  assert.equal(one({ ice: 2, ft: 5000, i: 3 }).sev, "warn");
  // Far from both: not near
  l = one({ ice: 2, ft: 24000, i: 3 });
  assert.equal(l.text, "🛩️ 1 ICE PIREP, not near your alt · MOD FL240"); assert.equal(l.sev, "info");
});

// Review of #160 (14 CFR 91.211(a)): every part of the oxygen rule that applies is said. Time above
// 14,000 had hidden the 12,500–14,000 part, and that part's 30 minutes had counted time above 14,000.
test("oxygen line: each part of 91.211 that applies, from the profile's own times", () => {
  const { o2Line, o2Exposure } = loadCore(["core/airport.js", "core/age-text.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js", "widgets/route/profile.js", "widgets/route/draw.js"],
    ["o2Line", "o2Exposure"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
  const t0 = Date.UTC(2026, 11, 22, 4, 0), clock = (ms) => `+${Math.round((ms - t0) / 60000)}`;
  // Minutes from departure and cabin pressure altitude: a straight-line profile through these points
  const prof = (pts) => o2Exposure(pts.map(([m, pa]) => ({ ms: t0 + m * 60000, pa })));
  const line = (pts) => o2Line(prof(pts), clock);
  // 45 min between 12,500 and 14,000, and a short time above 14,000: both parts said
  let l = line([[0, 5000], [10, 13000], [30, 13500], [32, 14400], [38, 14400], [40, 13500], [62, 13500], [70, 5000]]);
  assert.equal(l.warn, true);
  assert.match(l.text, /^🫁 Cabin >14,000 \+31, 8 min: crew O2 throughout · 12,500–14,000 \d+ min: crew O2 after 30 min \(91\.211\)$/);
  assert.ok(Number(l.text.match(/12,500–14,000 (\d+) min/)[1]) > 30);
  // The same short time above 14,000 with under 30 min in the band: only the 14,000 part (was the same)
  l = line([[0, 5000], [10, 13000], [12, 14400], [18, 14400], [20, 13000], [30, 5000]]);
  assert.equal(l.text, "🫁 Cabin >14,000 +11, 8 min: crew O2 throughout (91.211)");
  // 25 min in the band plus 20 min above 14,000: 45 min above 12,500, but the band is under 30 (it
  // had counted 45 against the 30)
  l = line([[0, 12600], [12.5, 12600], [13, 14200], [33, 14200], [33.5, 12600], [46, 12600], [47, 5000]]);
  assert.doesNotMatch(l.text, /after 30 min/);
  // Band only, over 30 min: as before
  assert.equal(line([[0, 5000], [10, 13000], [50, 13000], [60, 5000]]).text, "🫁 Cabin >12,500 +9, 42 min: crew O2 after 30 min (91.211)");
  // Above 15,000: the occupants' part too
  assert.match(line([[0, 5000], [10, 15500], [20, 15500], [30, 5000]]).text, /crew O2 throughout · >15,000: O2 for each occupant \(91\.211\)$/);
  // Band only, under 30 min: a plain note, lower priority
  l = line([[0, 5000], [10, 13000], [20, 13000], [30, 5000]]);
  assert.equal(l.warn, false); assert.equal(l.pri, 30);
  assert.equal(line([[0, 5000], [30, 12000], [60, 5000]]), null);
});

// ---------- Step 3 of the audit corrections (Dec 2026): ROUTE-002 to ROUTE-005, Route's saved TAFs ----------
// "protection" in a name: right before the corrections too (release #167). All data is made up.
const okBox = () => box(34, -98, 36, -96);
const BAD_POINT = { "a null point": null, "a missing longitude": { lat: 34 }, "a null longitude": { lat: 34, lon: null }, "a null latitude": { lat: null, lon: -98 }, "a blank longitude": { lat: 34, lon: "" }, "true for a longitude": { lat: 34, lon: true },
  "text": "x", "a longitude past 180": { lat: 34, lon: -198 }, "a latitude past 90": { lat: 95, lon: -98 }, "an infinite longitude": { lat: 34, lon: Infinity } };
test("ROUTE-002: one point that can't be read makes the whole outline unreadable, never a smaller or moved one", () => {
  for (const [what, pt] of Object.entries(BAD_POINT)) for (const at of [0, 2, 4]) {
    const coords = okBox(); coords.splice(at, 0, pt);
    assert.equal(R.areaOf({ coords }), null, `coords, ${what} at ${at}`);
  }
  for (const c of [null, [], [-98], [null, 34], [-98, null], ["", 34], [-198, 34], "x"]) {
    const ring = sq(34, -98, 36, -96); ring.splice(2, 0, c);
    assert.equal(R.areaOf({ geometry: { type: "Polygon", coordinates: [ring] } }), null, `GeoJSON, ${JSON.stringify(c)}`);
    assert.equal(R.areaOf({ geometry: { type: "Polygon", coordinates: [sq(30, -100, 40, -90), ring] } }), null, `GeoJSON hole, ${JSON.stringify(c)}`);
    assert.equal(R.areaOf({ geometry: { type: "MultiPolygon", coordinates: [[sq(30, -100, 32, -98)], [ring]] } }), null, `MultiPolygon, ${JSON.stringify(c)}`);
  }
  for (const g of [{ type: "Polygon", coordinates: "x" }, { type: "Polygon", coordinates: [null] }, { type: "Polygon", coordinates: null }, { type: "MultiPolygon", coordinates: ["x"] }, { type: "MultiPolygon", coordinates: [null] }, { type: "MultiPolygon", coordinates: [{}] }])
    assert.equal(R.areaOf({ geometry: g }), null, JSON.stringify(g));
  assert.equal(R.areaOf({ geometry: "POLYGON ((-98 34, -96, -96 36, -98 36, -98 34))" }), null);
  assert.equal(R.areaOf({ coords: Array(4).fill({ lat: 34, lon: -98 }) }), null, "the same point four times is no area");
});
const sigR = (coords, o = {}) => ({ hazard: "CONVECTIVE", altitudeLow1: null, altitudeHi1: 45000, validTimeFrom: T0 / 1000 - 3600, validTimeTo: T0 / 1000 + 6 * 3600, coords, ...o });
test("ROUTE-002: a damaged SIGMET or CWA is counted, the valid ones next to it are kept, nothing stops", () => {
  for (const [what, pt] of Object.entries(BAD_POINT)) {
    const bad = sigR([...okBox(), pt]), good = sigR(okBox());
    const h = R.hazardsAlong(line(), null, [bad, good], [{ ...bad, hazard: "TS", base: 0, top: 40000 }, { ...good, hazard: "TS", base: 0, top: 40000 }]);
    assert.deepEqual([h.unread.sig, h.unread.cwa], [1, 1], what);
    assert.deepEqual([...h.map((x) => x.src)], ["SIGMET", "CWA"], what);
  }
  const h = R.hazardsAlong(line(), null, [null, sigR(okBox())], [null]);      // a record that is null
  assert.deepEqual([h.unread.sig, h.unread.cwa, h.length], [1, 1, 1]);
});
test("ROUTE-002: a damaged G-AIRMET is counted as unreadable and left out; the valid areas are kept", async () => {
  const at = (h, o = {}) => ({ hazard: h, validTime: new Date(T0).toISOString(), forecast: 0, base: "SFC", top: "100", coords: okBox(), ...o });
  const fine = line(21).map((p, i) => ({ ...p, ms: T0 + i * 3 * 60000 }));
  for (const [what, pt] of Object.entries(BAD_POINT)) {
    const g = await loadGair(() => [at("ICE", { coords: [...okBox(), pt] }), at("ICE", { top: "120" }), at("IFR")]).loadGairmets("k", fine, T0 + 3600000);
    assert.ok(g, what);
    assert.deepEqual([[...g.unreadable], g.list.filter((x) => x.hazard === "ICE").length, g.list.filter((x) => x.hazard === "IFR").length], [["ICE"], 1, 1], what);
    const out = R.hazardsAlong(fine, g, [], []);
    assert.deepEqual([...out.map((x) => x.kind)].sort(), ["ICE", "IFR"], what);
  }
});
test("ROUTE-002 protection: valid outlines are read as before: text numbers, closed rings, across 180°", () => {
  assert.ok(R.areaOf({ coords: okBox().map((p) => ({ lat: String(p.lat), lon: String(p.lon) })) }));
  assert.ok(R.areaOf({ coords: [...okBox(), okBox()[0]] }));
  assert.ok(R.inArea({ lat: 52, lon: -179 }, R.areaOf({ coords: [{ lat: 50, lon: 175 }, { lat: 50, lon: -175 }, { lat: 55, lon: -175 }, { lat: 55, lon: 175 }] })));
  assert.ok(R.areaOf({ coords: [{ lat: 0, lon: 0 }, { lat: 0, lon: 5 }, { lat: 5, lon: 5 }] }), "a real 0 is a number");
});

// ROUTE-003: the parameter code as Route runs it, with its words given
const altOf = (words) => loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/profile.js", "widgets/route/setup.js"], ["ROUTE_PARAM"],
  { Color, ROUTE_TOKENS: words.split(" "), args: { widgetParameter: "" }, config: { runsInWidget: false } }).ROUTE_PARAM;
test("ROUTE-003: an altitude in feet and a flight level together are refused, also when the number is the same", () => {
  for (const w of ["15000 FL150", "FL150 15000", "FL150 9500", "9500 FL095"]) assert.match(altOf(`TDW SNL ${w}`).err || "", /altitude given twice with different values/, w);
});
test("ROUTE-003 protection: one altitude, or the same one twice, is accepted with its kind", () => {
  for (const [w, alt, fl] of [["FL150", 15000, true], ["FL150 FL150", 15000, true], ["15000", 15000, false], ["15000 15000", 15000, false], ["9500", 9500, false]]) {
    const p = altOf(`TDW SNL ${w}`); assert.deepEqual([p.err, p.alt, p.fl], [undefined, alt, fl], w);
  }
  assert.match(altOf("TDW SNL 9500 10500").err, /altitude given twice/); assert.equal(altOf("TDW SNL").altAssumed, true);
  assert.match(altOf("TDW SNL FL260").err, /1,000 ft to FL250/);
});

// ROUTE-004: a saved terrain copy with an impossible elevation
const memFm = (files) => ({ documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/route-cache", createDirectory() {}, readString: (p) => files[p], writeString: (p, t) => { files[p] = t; }, remove: (p) => { delete files[p]; } });
test("ROUTE-004: saved terrain outside -1,510 to 29,530 ft is refused and asked for again; with no answer it is unknown", async () => {
  for (const bad of [-99999, 99999, -1511, 29531]) for (const base of ["terrain", "terrain-side"]) {
    const files = {}; let answer = true, asked = 0;
    const T = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["loadTerrain", "SOURCES"],
      { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => memFm(files) } },
      { getJSON: async () => { asked++; if (!answer) throw new Error("offline"); return { elevation: [1100, 1200] }; } });
    const pts = [{ lat: 35.1, lon: -101.8 }, { lat: 35.2, lon: -101.7 }], good = [3609, 3937];
    assert.deepEqual([...await T.loadTerrain(pts, "k", base)], good);
    const f = Object.keys(files).find((k) => /terrain/.test(k)), damage = () => { const o = JSON.parse(files[f]); o.d[1] = bad; files[f] = JSON.stringify(o); };
    damage(); answer = false;
    assert.equal(await T.loadTerrain(pts, "k", base), null, `${base} ${bad}: no answer: unknown`);
    answer = true; asked = 0;
    assert.deepEqual([...await T.loadTerrain(pts, "k", base)], good, `${base} ${bad}: asked again`);
    assert.equal(asked, 1); assert.deepEqual(JSON.parse(files[f]).d, good, "and the good answer saved");
  }
});
test("ROUTE-004 protection: saved terrain at the limits is used without asking", async () => {
  const files = {}; let asked = 0;
  const T = loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["loadTerrain"],
    { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => memFm(files) } }, { getJSON: async () => { asked++; return { elevation: [-460, 9000] }; } });
  const pts = [{ lat: 35.1, lon: -101.8 }, { lat: 35.2, lon: -101.7 }];
  const a = await T.loadTerrain(pts, "k"); assert.deepEqual([...await T.loadTerrain(pts, "k")], [...a]); assert.equal(asked, 1);
});

// Route's saved TAFs (owner, 26 Dec 2026): the same protection as TDW TAF and Large (TAF-003)
const TNOW = Date.UTC(2026, 11, 4, 18, 0, 30);
const rTaf = (id, hhmm, o = {}) => { const vf = o.validTimeFrom ?? TNOW / 1000 - 3600, vt = o.validTimeTo ?? TNOW / 1000 + 86400;
  return { icaoId: id, lat: 35.2, lon: -101.7, rawTAF: "", issueTime: `2026-12-04T${hhmm}:00.000Z`, validTimeFrom: vf, validTimeTo: vt, fcsts: [{ timeFrom: vf, timeTo: vt, fcstChange: null, wdir: 180, wspd: 8, visib: "6+", clouds: [{ cover: "SCT", base: 8000 }] }], ...o }; };
const tafRun = (files, answer, at = TNOW) => { const L = loadCore(["core/airport.js", "core/atmosphere.js", "core/weather-data.js", "core/weather.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/load.js"], ["loadStations"],
  { Color, Date: fixedDate(at), ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => memFm(files) } },
  { getJSON: async (u) => { if (!/\/taf\?/.test(u)) return []; if (answer === null) throw new Error("offline"); return JSON.parse(JSON.stringify(answer)); }, remainingS: () => 5 });
  return async (key = "k") => { const s = await L.loadStations([{ lat: 35.2, lon: -101.7, s: 0 }, { lat: 35.3, lon: -101.5, s: 12 }], key, ["KAMA", "KLBB"]);
    return (id) => [...s.tafs.filter((t) => t.icaoId === id).map((t) => t.issueTime.slice(11, 16))].sort().reverse(); }; };
const OLD = TNOW + 40 * 60000;       // the next run, 40 minutes later (past the 30 minutes a copy is reused)
test("Route TAFs: an older download never replaces a newer saved one that is still valid", async () => {
  const files = {};
  await tafRun(files, [rTaf("KAMA", "17:45"), rTaf("KLBB", "17:45")])();
  for (const at of [OLD, OLD + 40 * 60000]) {      // and it stays saved: the same again a run later
    const got = await tafRun(files, [rTaf("KAMA", "17:00"), rTaf("KLBB", "17:50")], at)();
    assert.deepEqual([got("KAMA")[0], got("KLBB")[0]], ["17:45", "17:50"]);
  }
});
test("Route TAFs: the same when another route was drawn in between, or the station list changed", async () => {
  const files = {};
  await tafRun(files, [rTaf("KAMA", "17:45")])("route A"); await tafRun(files, [rTaf("KLBB", "17:45")])("route B");
  assert.equal((await tafRun(files, [rTaf("KAMA", "17:00")], OLD)("route A"))("KAMA")[0], "17:45");
});
test("Route TAFs protection: a later amendment, the same issue, an expired, impossible or missing one: the download", async () => {
  for (const [why, first, then, want] of [
    ["amendment", rTaf("KAMA", "17:45"), rTaf("KAMA", "17:50"), ["17:50"]], ["same issue", rTaf("KAMA", "17:45"), rTaf("KAMA", "17:45"), ["17:45"]],
    ["expired", rTaf("KAMA", "17:45", { validTimeTo: TNOW / 1000 + 600 }), rTaf("KAMA", "17:00"), ["17:00"]],
    ["dated a year ahead", rTaf("KAMA", "17:45", { issueTime: "2027-12-04T17:45:00.000Z" }), rTaf("KAMA", "17:00"), ["17:00"]],
    ["another station", rTaf("KLBB", "17:45"), rTaf("KAMA", "17:00"), ["17:00"]],
  ]) { const files = {}; await tafRun(files, [first])(); assert.deepEqual((await tafRun(files, [then], OLD)())("KAMA"), want, why); }
  // The feed no longer has a TAF for the station: none, as before
  const files = {}; await tafRun(files, [rTaf("KAMA", "17:45"), rTaf("KLBB", "17:45")])();
  assert.deepEqual((await tafRun(files, [rTaf("KLBB", "17:45")], OLD)())("KAMA"), []);
});
test("Route TAFs: a newer saved TAF still to start: the older one in effect is used until then", () => {
  const S = loadCore(["core/airport.js", "core/atmosphere.js", "core/weather-data.js", "core/weather.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/evaluate.js"], ["stationCat"],
    { Color, Date: fixedDate(TNOW), ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } }).stationCat;
  const start = TNOW / 1000 + 7200, now = rTaf("KAMA", "11:30"), next = rTaf("KAMA", "17:45", { validTimeFrom: start, _savedAt: 5 });
  next.fcsts[0].clouds = [{ cover: "OVC", base: 800 }];
  const st = { taf: next, tafs: [next, now] };
  assert.deepEqual([S(st, start * 1000 - 60000).cat, S(st, start * 1000).cat], ["VFR", "IFR"]);
  assert.deepEqual([S(st, start * 1000 - 60000).savedAt, S(st, start * 1000).savedAt], [undefined, 5]);
});
test("Route TAFs protection: once the newest TAF has started, an older one is never used, even after the newest ends", () => {
  const S = loadCore(["core/airport.js", "core/atmosphere.js", "core/weather-data.js", "core/weather.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/evaluate.js"], ["stationCat"],
    { Color, Date: fixedDate(TNOW), ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } }).stationCat;
  const old = rTaf("KAMA", "11:30"), end = old.validTimeTo - 3600, short = rTaf("KAMA", "17:45", { validTimeTo: end });
  assert.equal(S({ taf: short, tafs: [short, old] }, end * 1000 - 60000).src, "taf");
  assert.equal(S({ taf: short, tafs: [short, old] }, end * 1000 + 60000).cat, "UNK");
});

// ---------- Review of #197 (26 Dec 2026): Route's saved TAFs, from the download to the strip's category ----------
// The real path: loadStations (download and saved file), pickStations1 (route.js), stationCat. "protection":
// right on 11c47ad too. IFR: OVC008; VFR: SCT080. Times are hours from TNOW (18:00:30Z).
const tafPath = (files, answer, at = TNOW, o = {}) => {
  const L = loadCore(["core/airport.js", "core/atmosphere.js", "core/weather-data.js", "core/weather.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/evaluate.js", "widgets/route/load.js",
    { file: "widgets/route.js", raw: true, from: "const pickStations1 = (sta)", to: "  // PIREPs: searched" }], ["loadStations", "pickStations1", "stationCat", "SOURCES"],
    { Color, Date: fixedDate(at), ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false }, FileManager: { local: () => o.fm || memFm(files) },
      fine: [{ lat: 35.2, lon: -101.7, s: 0 }, { lat: 35.3, lon: -101.5, s: 12 }], aps: [{ id: "KAMA", lat: 35.2, lon: -101.7 }], apS: [0], D: 12 },
    { getJSON: async (u) => { if (!/\/taf\?/.test(u)) return []; if (o.wait) await o.wait; if (answer === null) throw new Error("offline"); return JSON.parse(JSON.stringify(answer)); }, remainingS: () => 5 });
  return async (key = "k") => {
    const sta = await L.loadStations([{ lat: 35.2, lon: -101.7, s: 0 }, { lat: 35.3, lon: -101.5, s: 12 }], key, ["KAMA", "KLBB"]);
    const st = L.pickStations1(sta).find((x) => x.id === "KAMA");
    return { at: (h) => (st.none ? { cat: "none" } : L.stationCat(st, TNOW + h * 3600000)), st, sources: L.SOURCES };
  };
};
const hh = (h) => TNOW / 1000 + h * 3600;
const T = (issue, sky, from = -1, to = 24, o = {}) => rTaf(o.icaoId || "KAMA", "00:00", { issueTime: typeof issue === "number" ? new Date(TNOW + issue * 3600000).toISOString() : issue, validTimeFrom: hh(from), validTimeTo: hh(to),
  fcsts: [{ timeFrom: hh(from), timeTo: hh(to), fcstChange: null, wdir: 180, wspd: 8, visib: "6+", clouds: [sky === "IFR" ? { cover: "OVC", base: 800 } : { cover: "SCT", base: 8000 }] }], ...o });
const orders = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => orders([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])));
const LATER = TNOW + 40 * 60000;
const savedThen = async (saved, dl, at = LATER) => { const files = {}; for (const s of saved) await tafPath(files, s.dl || [s], s.at)("k"); return tafPath(files, dl, at)("k"); };
const UNREADABLE = { "a malformed issue time": "yesterday", "no issue time": undefined, "a null issue time": null, "an issue time a year ahead": "2027-12-04T17:45:00.000Z", "an issue time 3 h ahead": 3.7 };

test("Route TAFs: a TAF whose issue time can't be trusted never beats the newer saved one, in any order", async () => {
  for (const [why, issue] of Object.entries(UNREADABLE)) {
    for (const dl of orders([T(-1, "VFR"), T(issue, "VFR")])) assert.equal((await savedThen([T(-0.25, "IFR")], dl)).at(1).cat, "IFR", `${why}, with an older valid one`);
    assert.equal((await savedThen([T(-0.25, "IFR")], [T(issue, "VFR")])).at(1).cat, "IFR", `${why}, alone`);
  }
});
test("Route TAFs: a TAF that can't be used never beats the newer saved one, even with a later issue time", async () => {
  for (const [why, o] of Object.entries({ "no forecast groups": { fcsts: [] }, "groups not a list": { fcsts: "x" }, "no validity": { validTimeFrom: null, validTimeTo: null }, "expired": { validTimeTo: hh(0.1) }, "ends before it starts": { validTimeTo: hh(-3) } }))
    for (const dl of [...orders([T(-1, "VFR"), T(0.5, "VFR", -1, 24, o)]), [T(0.5, "VFR", -1, 24, o)]]) assert.equal((await savedThen([T(-0.25, "IFR")], dl)).at(1).cat, "IFR", `${why} (${dl.length})`);
});
test("Route TAFs: valid and damaged ones together, all 120 orders: always the newest valid one", async () => {
  const set = [T(-2, "VFR"), T(-0.25, "IFR"), T("x", "VFR"), T("2027-12-04T17:45:00.000Z", "VFR"), T(0, "VFR", -1, 24, { fcsts: [] })];
  for (const dl of orders(set)) assert.equal((await tafPath({}, dl)()).at(1).cat, "IFR");
});
test("Route TAFs: only an untrusted issue time and nothing saved: unknown (N/A), never its category", async () => {
  for (const [why, issue] of Object.entries(UNREADABLE)) { const r = await tafPath({}, [T(issue, "VFR")])(); assert.deepEqual([r.at(1).cat, r.at(1).src], ["UNK", "none"], why); assert.ok(r.st.tafBad, `${why}: said as N/A, not "no TAF"`); }
});
test("Route TAFs protection: a cancelled TAF (CNL, later issue) ends the saved one", async () => {
  const cnl = T(0.5, "VFR", -1, 24, { fcsts: [], rawTAF: "TAF AMD KAMA 041830Z 0418/0518 CNL" });
  assert.equal((await savedThen([T(-0.25, "IFR")], [cnl])).at(1).cat, "none");
});

const NOW_IFR = T(-0.5, "IFR", -1, 23), NEXT_VFR = T(-0.25, "VFR", 4, 30), OLD_VFR = T(-1, "VFR", -1, 23);
test("Route TAFs: the current IFR one is kept behind a newer one still to start, when an older VFR one comes in", async () => {
  for (const [how, saved] of [["one after the other", [NOW_IFR, NEXT_VFR]], ["together", [{ dl: [NEXT_VFR, NOW_IFR] }]]]) {
    const r = await savedThen(saved.map((s, i) => (s.dl ? s : { dl: [s], at: TNOW + i * 60000 * 31 })), [OLD_VFR], TNOW + 80 * 60000);
    assert.deepEqual([2, 4 - 1 / 60, 4, 10, 29].map((h) => r.at(h).cat), ["IFR", "IFR", "VFR", "VFR", "VFR"], how);
    assert.ok(Number.isFinite(r.at(2).savedAt) && Number.isFinite(r.at(4).savedAt), `${how}: both said as saved copies`);
  }
});
test("Route TAFs: an amendment to the current one, or to the next one, replaces that one only", async () => {
  const both = [{ dl: [NOW_IFR, NEXT_VFR] }], c = (r) => [2, 5].map((h) => r.at(h).cat);
  assert.deepEqual(c(await savedThen(both, [T(-0.4, "VFR", -1, 23)])), ["VFR", "VFR"], "current amended before the next was issued");
  assert.deepEqual(c(await savedThen(both, [T(0.5, "IFR", 4, 30), OLD_VFR])), ["IFR", "IFR"], "next amended");
  assert.deepEqual(c(await savedThen([{ dl: [NOW_IFR, T(-0.25, "VFR", 4, 30)] }], [T(0.5, "IFR", 0.5, 4)])), ["IFR", "VFR"], "a newer one that ends where the next starts leaves the next");
  assert.deepEqual(c(await savedThen(both, [T(0.5, "IFR", 0.5, 28)])), ["IFR", "IFR"], "a newer one over both replaces both");
});
test("Route TAFs protection: expired saved ones aren't used; a gap between two is unknown, never bridged", async () => {
  assert.equal((await savedThen([T(-0.25, "IFR", -1, 0.5)], [OLD_VFR])).at(1).cat, "VFR");
  const gap = await tafPath({}, [T(-0.5, "VFR", -1, 2), T(-0.25, "VFR", 4, 30)])();
  assert.deepEqual([1, 2, 3, 4 - 1 / 60, 4].map((h) => gap.at(h).cat), ["VFR", "UNK", "UNK", "UNK", "VFR"]);
});
test("Route TAFs: current and next kept across routes; stations never mixed", async () => {
  const files = {}, lbb = (t) => ({ ...t, icaoId: "KLBB" });
  await tafPath(files, [NOW_IFR, NEXT_VFR, lbb(OLD_VFR)])("route A"); await tafPath(files, [lbb(T(-0.1, "VFR"))])("route B");
  const r = await tafPath(files, [OLD_VFR], LATER)("route C");
  assert.deepEqual([r.at(2).cat, r.at(5).cat], ["IFR", "VFR"]);
});

const NEWEST = "/d/route-cache/taf-newest.json", inFile = (files) => JSON.parse(files[NEWEST]).list;
test("Route TAFs protection: a run that started first and ends last never puts an older issue over a newer one", async () => {
  const files = {}; let go; const slow = tafPath(files, [OLD_VFR], TNOW, { wait: new Promise((r) => { go = r; }) })("route A");
  await tafPath(files, [NOW_IFR])("route B"); go(); const r = await slow;
  assert.equal(r.at(1).cat, "IFR"); assert.deepEqual(inFile(files).map((x) => x.d.issueTime), [NOW_IFR.issueTime]);
});
test("Route TAFs: another run saving between this one's read and write: its newer issue stays", async () => {
  const files = {}; await tafPath(files, [T(-2, "VFR")])("k");
  const other = {}; await tafPath(other, [NOW_IFR])("other");
  const fm = memFm(files), read = fm.readString; let n = 0;
  fm.readString = (p) => { const t = read(p); if (p === NEWEST && ++n === 1) files[NEWEST] = other[NEWEST]; return t; };
  const r = await tafPath(files, [OLD_VFR], LATER, { fm })("k");
  assert.deepEqual(inFile(files).map((x) => x.d.issueTime), [NOW_IFR.issueTime]); assert.equal(r.at(1).cat, "IFR");
});
test("Route TAFs protection: a damaged file never stops the widget, and is replaced", async () => {
  const good = { t: TNOW, d: NOW_IFR };
  for (const text of ["", "{", "null", "5", "[]", "{\"list\":5}", "{\"list\":[null,5,\"x\",{},{\"t\":1},{\"t\":1,\"d\":5}]}", ...[{ fcsts: "x" }, { fcsts: [null, 5] }, { icaoId: 7 }, { lat: "x" }, { issueTime: {} }, { rawTAF: 5, fcsts: [] }].map((o) => JSON.stringify({ list: [{ t: 1, d: { ...NOW_IFR, ...o } }] }))]) {
    const files = { [NEWEST]: text }, r = await tafPath(files, [OLD_VFR], LATER)();
    assert.equal(r.at(1).cat, "VFR", text.slice(0, 80)); assert.equal(inFile(files).length, 1);
  }
  const files = { [NEWEST]: JSON.stringify({ list: [null, { t: 1, d: 5 }, good] }) };
  assert.equal((await tafPath(files, [OLD_VFR], LATER)()).at(1).cat, "IFR", "the good record beside damaged ones is used");
});
test("Route TAFs: a saved time that can't be right: the TAF is still used, its age counted from its issue", async () => {
  const iss = Date.parse(NOW_IFR.issueTime);
  for (const t of [null, undefined, "x", 0, -5, 1, LATER + 60000, LATER * 10, iss - 2 * 3600000]) {
    const r = await tafPath({ [NEWEST]: JSON.stringify({ list: [{ t, d: NOW_IFR }] }) }, [OLD_VFR], LATER)();
    assert.deepEqual([r.at(1).cat, r.at(1).savedAt], ["IFR", iss], String(t));
  }
  const ok = await tafPath({ [NEWEST]: JSON.stringify({ list: [{ t: TNOW, d: NOW_IFR }] }) }, [OLD_VFR], LATER)();
  assert.equal(ok.at(1).savedAt, TNOW, "a possible one is used as it is");
});
test("Route TAFs: a saved copy used offline isn't recorded as saved now", async () => {
  const files = {}; await tafPath(files, [NOW_IFR])(); delete files[NEWEST];
  await tafPath(files, null, LATER)();
  assert.equal(inFile(files)[0].t, TNOW);
});
test("Route TAFs: at most 200 kept; a station is kept or dropped whole, this route's first", async () => {
  const id = (i) => `Q${String(i).padStart(3, "0")}`, files = { [NEWEST]: JSON.stringify({ list: Array.from({ length: 150 }, (_, i) => [NOW_IFR, NEXT_VFR].map((t) => ({ t: TNOW, d: { ...t, icaoId: id(i) } }))).flat() }) };
  await tafPath(files, [T(-0.9, "IFR", -1, 23), T(-0.8, "VFR", 4, 30)], LATER)();
  const by = {}; for (const x of inFile(files)) by[x.d.icaoId] = (by[x.d.icaoId] || 0) + 1;
  assert.ok(inFile(files).length <= 200 && inFile(files).length >= 198); assert.ok(Object.values(by).every((n) => n === 2)); assert.equal(by.KAMA, 2);
});
test("Route TAFs protection: offline: the route's own saved answer as before; a station the feed leaves out: none", async () => {
  const files = {}; await tafPath(files, [NOW_IFR, NEXT_VFR])();
  const r = await tafPath(files, null, LATER)(); assert.deepEqual([r.at(2).cat, r.at(5).cat, r.sources["taf-0"]], ["IFR", "VFR", "cached"]);
  assert.equal((await tafPath(files, [{ ...OLD_VFR, icaoId: "KLBB", lat: 33.66, lon: -101.82 }], LATER)()).at(2).cat, "none");
});
test("Route TAFs: 300 made-up histories: the same category as when every TAF ever seen had been kept", async () => {
  // Reference: every issue seen that is still valid; the one in effect that no newer one, started by then,
  // overlaps. A fixed random series (the same every run)
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let c = 0; c < 300; c++) {
    const files = {}, seen = [], used = new Set();
    for (let run = 0; run < 4; run++) {
      const h = run * 1.1, now = TNOW + h * 3600000, dl = [];
      for (let k = rnd(2) + 1; k; k--) {
        let iss; do { iss = h - rnd(60) / 10 - 0.01 * c / 300; } while (used.has(iss)); used.add(iss);
        const from = h - 1 + rnd(4) * 2, x = T(iss, rnd(2) ? "IFR" : "VFR", from, from + 3 + rnd(4) * 4); dl.push(x); seen.push({ x, iss });
      }
      const r = await tafPath(files, dl, now)(`route ${run}`), live = seen.filter((s) => s.x.validTimeTo > now / 1000).sort((a, b) => b.iss - a.iss);
      for (const dt of [0.1, 1.5, 3, 5, 9, 14]) {
        const t = hh(h + dt), on = live.filter(({ x }) => t >= x.validTimeFrom);
        const w = on.find(({ x, iss }) => t < x.validTimeTo && !on.some((n) => n.iss > iss && x.validTimeFrom < n.x.validTimeTo)), want = !w ? "UNK" : w.x.fcsts[0].clouds[0].cover === "OVC" ? "IFR" : "VFR";
        assert.equal(r.at(h + dt).cat, r.st.none ? "none" : want, `history ${c}, run ${run}, +${dt} h`);
      }
    }
  }
});

// ---------- Review of #197: malformed outlines are never read as a different outline ----------
test("ROUTE-002: WKT with a stray bracket, a missing comma or extra text is unreadable, never an outline with fewer corners", () => {
  for (const g of ["POLYGON ((-98 34, -96 34, -96 36), -98 36, -98 34)", "POLYGON ((-98 34, (-96 34), -96 36, -98 36, -97 35, -98 34))", "POLYGON ((-98 34 -96 34, -96 36, -98 36, -98 34))",
    "POLYGON ((-98 34, -96 34, -96 36, -98 36, -98 34)) -90 30", "POLYGON ((-98 34, -96 34, -96 36, -98 36 x, -98 34))", "MULTIPOLYGON (((-98 34, -96 34, -96 36, -98 34)), (-90 30, -88 30, -88 32, -90 30))",
    "POLYGON (-98 34, -96 34, -96 36, -98 34)", "POLYGON ((-98 34, -96 34, -96 36, -98 34)", "POLYGON EMPTY", "POLYGON"]) assert.equal(R.areaOf({ geometry: g }), null, g);
});
test("ROUTE-002: a GeoJSON point of 4 or more numbers (two points run together) is unreadable", () => {
  assert.equal(R.areaOf({ geometry: { type: "Polygon", coordinates: [[[-98, 34, -96, 34], [-96, 36], [-98, 36], [-98, 34]]] } }), null);
});
test("ROUTE-002 protection: WKT and GeoJSON with a height, and usual spacing, are read as before", () => {
  for (const g of ["POLYGON((-98 34,-96 34,-96 36,-98 36,-98 34))", "polygon z (( -98 34 0 , -96 34 0, -96 36 0, -98 36 0, -98 34 0 ))", { type: "Polygon", coordinates: [sq(34, -98, 36, -96).map((p) => [...p, 0])] }])
    { const a = R.areaOf({ geometry: g }); assert.ok(a && R.inArea({ lat: 35, lon: -97 }, a) && a.polys[0].outer.length === 4, JSON.stringify(g)); }
});
test("ROUTE-002 protection: one damaged value anywhere in an outline or hole, any form: unreadable, never another outline", () => {
  const V = [null, undefined, "", " ", "x", "0x22", "1e1", true, [], {}, NaN, Infinity, 91, -540, 181], s = sq(34, -98, 36, -96), hole = sq(34.5, -97.5, 35.5, -96.5), far = sq(38, -92, 40, -90);
  for (const v of V) for (let i = 0; i < 4; i++) for (const k of [0, 1]) {
    if (v === 91 && k === 0) continue;                              // 91 is a possible longitude
    const bad = (r) => r.map((p, m) => (m === i ? p.map((x, n) => (n === k ? v : x)) : p)), why = `${String(v)} at ${i}/${k}`;
    assert.equal(R.areaOf({ coords: bad(s).map(([lon, lat]) => ({ lat, lon })) }), null, `coords ${why}`);
    for (const c of [[bad(s)], [s, bad(hole)]]) { assert.equal(R.areaOf({ geometry: { type: "Polygon", coordinates: c } }), null, `Polygon ${why}`);
      assert.equal(R.areaOf({ geometry: { type: "MultiPolygon", coordinates: [[far], c] } }), null, `MultiPolygon ${why}`); }
    if (typeof v !== "object" || v === null) { const w = (r) => `(${r.map((p) => p.join(" ")).join(", ")})`; assert.equal(R.areaOf({ geometry: `POLYGON (${w(s)}, ${w(bad(hole))})` }), null, `WKT ${why}`); }
  }
});
test("ROUTE-002 protection: records that are null or not a record are counted, the valid ones kept (SIGMET, CWA, G-AIRMET)", async () => {
  for (const junk of [null, 5, "x", [], {}]) {
    const h = R.hazardsAlong(line(), null, [junk, sigR(okBox())], [junk, { ...sigR(okBox()), hazard: "TS", base: 0, top: 40000 }]);
    assert.deepEqual([h.unread.sig, h.unread.cwa, h.length], [1, 1, 2], JSON.stringify(junk));
    const fine = line(21).map((p, i) => ({ ...p, ms: T0 + i * 3 * 60000 })), at = (h1) => ({ hazard: h1, validTime: new Date(T0).toISOString(), forecast: 0, base: "SFC", top: "100", coords: okBox() });
    const g = await loadGair(() => [junk, at("ICE"), at("IFR")]).loadGairmets("k", fine, T0 + 3600000);
    assert.ok(g && g.list.length >= 2 && g.unreadable.length > 0, `G-AIRMET ${JSON.stringify(junk)}`);
  }
});

// ---------- Second review of #197 (27 Dec 2026). "protection": right on 086481a too ----------
test("Route TAFs protection: blank issue times, and ones that aren't text, never beat the saved one or stand alone", async () => {
  for (const issue of ["", " ", "2026-13-40T99:99:00Z", true, {}, []]) {
    const bad = T("x", "VFR", -1, 24, { issueTime: issue });
    for (const dl of [...orders([T(-1, "VFR"), bad]), [bad]]) assert.equal((await savedThen([T(-0.25, "IFR")], dl)).at(1).cat, "IFR", JSON.stringify(issue));
    assert.equal((await tafPath({}, [bad])()).at(1).cat, "UNK", JSON.stringify(issue));
  }
});
test("Route TAFs protection: an issue time up to exactly 1 h ahead of the clock counts; 1 ms more doesn't", async () => {
  const at = (ms) => T(new Date(LATER + ms).toISOString(), "VFR");
  for (const [ms, cat] of [[0, "VFR"], [3599999, "VFR"], [3600000, "VFR"], [3600001, "IFR"], [3601000, "IFR"]]) {
    assert.equal((await savedThen([T(-0.25, "IFR")], [at(ms)])).at(1).cat, cat, `${ms} ms ahead, a saved IFR one`);
    assert.equal((await tafPath({}, [at(ms)], LATER)()).at(1).cat, cat === "VFR" ? "VFR" : "UNK", `${ms} ms ahead, alone`);
  }
});
test("Route TAFs protection: current and next, both download orders, run after run, to the exact change and end", async () => {
  for (const first of [[NOW_IFR, NEXT_VFR], [NEXT_VFR, NOW_IFR]]) {
    const files = {}; await tafPath(files, first)();
    for (const h of [0.7, 1.4, 2.1, 2.8, 3.5]) {                       // five more runs, each with only the older VFR one
      const r = await tafPath(files, [OLD_VFR], TNOW + h * 3600000)("k"), s = 1 / 3600;
      assert.deepEqual([4 - s, 4, 23, 30 - s, 30].map((x) => r.at(x).cat), ["IFR", "VFR", "VFR", "VFR", "UNK"], `run at +${h} h`);
    }
    // From the change on: the next one is in effect, the IFR one is never used again
    const r = await tafPath(files, [OLD_VFR], TNOW + 4 * 3600000)("k"); assert.equal(r.at(5).cat, "VFR"); assert.equal(r.at(5).savedAt, TNOW);
    assert.deepEqual(inFile(files).filter((x) => x.d.icaoId === "KAMA").map((x) => x.d.issueTime), [NEXT_VFR.issueTime]);
  }
});
test("Route TAFs protection: a save that fails: the strip is right, and the saved file is as it was", async () => {
  const files = {}; await tafPath(files, [NOW_IFR])(); const was = files[NEWEST], fm = memFm(files), write = fm.writeString;
  fm.writeString = (p, t) => { if (p === NEWEST) throw new Error("disk full"); write(p, t); };
  assert.equal((await tafPath(files, [OLD_VFR], LATER, { fm })("k")).at(1).cat, "IFR");
  assert.equal((await tafPath(files, [T(0.5, "VFR")], LATER, { fm })("k2")).at(1).cat, "VFR", "a valid amendment is used though it couldn't be saved");
  assert.equal(files[NEWEST], was);
});
test("Route TAFs: a file that exists but can't be read is never saved over", async () => {
  const files = {}; await tafPath(files, [NOW_IFR])(); const was = files[NEWEST], fm = memFm(files), read = fm.readString;
  fm.readString = (p) => { if (p === NEWEST) throw new Error("busy"); return read(p); };
  await tafPath(files, [OLD_VFR], LATER, { fm })("k");
  assert.equal(files[NEWEST], was);
  assert.equal((await tafPath(files, [OLD_VFR], LATER)("j")).at(1).cat, "IFR", "used again once it can be read");
});
test("Route TAFs: a file cut off while it was being saved: the whole records before the cut are kept, wherever it was cut", async () => {
  const src = {}; await tafPath(src, [NOW_IFR, NEXT_VFR, { ...OLD_VFR, icaoId: "KLBB" }])();
  const text = src[NEWEST], recs = JSON.parse(text).list, ends = []; let n = '{"list":['.length;
  for (const r of recs) { n += JSON.stringify(r).length; ends.push(n); n++; }
  assert.deepEqual(recs.slice(0, 2).map((x) => x.d.icaoId), ["KAMA", "KAMA"]);
  for (let cut = 0; cut < text.length; cut += 7) {
    // A record counts once the next one has begun (or the list has ended): the last one could be cut inside
    const whole = ends.filter((e, i) => cut > e + (i < ends.length - 1 ? 5 : 1)).length, some = ends.filter((e) => cut >= e).length;
    const r = await tafPath({ [NEWEST]: text.slice(0, cut) }, [OLD_VFR], LATER)();
    const have = (k) => recs.slice(0, k).filter((x) => x.d.icaoId === "KAMA").map((x) => x.d.issueTime);
    const cats = (l) => [2, 5].map((h) => (h >= 4 && l.includes(NEXT_VFR.issueTime) ? "VFR" : l.includes(NOW_IFR.issueTime) && !(h >= 4 && l.includes(NEXT_VFR.issueTime)) ? "IFR" : "VFR"));
    const got = [2, 5].map((h) => r.at(h).cat).join();
    assert.ok([cats(have(whole)).join(), cats(have(some)).join()].includes(got), `cut at ${cut}: ${got}`);
  }
});

// ---------- Third review of #197 (27 Dec 2026): a cancellation is remembered. "protection": right on 9bb3f6f too ----------
const CNL = (issue, o = {}) => T(issue, "VFR", -1, 24, { fcsts: [], rawTAF: "TAF AMD KAMA CNL", ...o });
const H = (h) => TNOW + h * 3600000, steps = async (list, files = {}) => { let r; for (const [h, dl, key] of list) r = await tafPath(files, dl, H(h))(key || `run ${h}`); return { r, files }; };
test("Route TAFs: a cancelled TAF sent again by a lagging server stays cancelled, run after run, to the end of its validity", async () => {
  for (const [why, c] of Object.entries({ "a CNL record": CNL(0.5), "without a position": CNL(0.5, { lat: null, lon: null }), "without validity times": CNL(0.5, { validTimeFrom: null, validTimeTo: null }) }))
    for (const saved of [[[0, [T(-0.5, "VFR")]]], []]) {
      const { files } = await steps([...saved, [0.6, [c]]]);
      for (const h of [1.2, 2, 6, 12, 20, 23.9]) {                    // each run starts afresh, with only the files: as after a restart
        const { r } = await steps([[h, [T(-0.5, "VFR")]]], files);
        assert.equal(r.at(h + 0.05).cat, "none", `${why}, ${saved.length ? "saved before" : "never seen before"}, +${h} h`);
      }
    }
});
test("Route TAFs: a cancellation seen on one route holds on another, and for a route's own offline copy", async () => {
  const { files } = await steps([[0, [T(-0.5, "VFR")], "A"], [0.6, [CNL(0.5)], "B"]]);
  assert.equal((await steps([[1, [T(-0.5, "VFR")], "C"]], files)).r.at(1.1).cat, "none");
  assert.equal((await tafPath(files, null, H(1.2))("A")).at(1.3).cat, "none", "offline: the copy saved before the cancellation");
});
test("Route TAFs: after a cancellation a newer TAF is used; the cancelled one still isn't", async () => {
  const { files } = await steps([[0, [T(-0.5, "VFR")]], [0.6, [CNL(0.5)]], [1.2, [T(1.1, "IFR", 3, 24)]]]);
  const { r } = await steps([[1.9, [T(-0.5, "VFR")]]], files);
  assert.deepEqual([2, 3 - 1 / 3600, 3, 10].map((h) => r.at(h).cat), ["UNK", "UNK", "IFR", "IFR"]);
  assert.equal((await steps([[2.6, [T(-0.5, "VFR"), T(2.5, "VFR")]]], files)).r.at(3).cat, "VFR", "and a still newer one");
});
test("Route TAFs: a cancellation is kept 36 h from its issue, only the newest for a station, then dropped", async () => {
  const cnls = (f) => inFile(f).filter((x) => /CNL/.test(x.d.rawTAF)).map((x) => x.d.issueTime), late = (h) => T(h - 0.2, "IFR", h - 1, h + 20);
  const { files } = await steps([[0, [CNL(-1)]], [0.6, [CNL(0.5)]]]); assert.deepEqual(cnls(files), [CNL(0.5).issueTime]);
  await steps([[36.4, [late(36.4)]]], files); assert.deepEqual(cnls(files), [CNL(0.5).issueTime]);
  const { r } = await steps([[36.6, [late(36.6)]]], files); assert.deepEqual(cnls(files), []); assert.equal(r.at(37).cat, "IFR");
});
test("Route TAFs: a cancellation is for its own station only", async () => {
  const far = (t) => ({ ...t, icaoId: "KLBB", lat: 33.66, lon: -101.82 });
  const { r } = await steps([[0, [NOW_IFR, far(OLD_VFR)]], [0.6, [far(CNL(0.5))]], [1.2, [OLD_VFR, far(OLD_VFR)]]]);
  assert.equal(r.at(2).cat, "IFR");
});
test("Route TAFs: the size limit never drops a cancellation and keeps what it cancelled", async () => {
  const id = (i) => `Q${String(i).padStart(3, "0")}`, files = { [NEWEST]: JSON.stringify({ list: Array.from({ length: 120 }, (_, i) => [T(-0.25, "VFR", 4, 30), CNL(-0.5)].map((d) => ({ t: TNOW, d: { ...d, icaoId: id(i) } }))).flat() }) };
  await steps([[0.6, [CNL(0.5)]]], files);
  const l = inFile(files), n = {}; for (const x of l) n[x.d.icaoId] = (n[x.d.icaoId] || 0) + 1;
  assert.ok(l.length <= 200); assert.equal(n.KAMA, 1); delete n.KAMA; assert.ok(Object.keys(n).length > 90 && Object.values(n).every((k) => k === 2));
  assert.equal((await steps([[1.2, [T(-0.5, "VFR")]]], files)).r.at(1.3).cat, "none");
});
test("Route TAFs protection: a cancellation with no readable issue time, or a future one, cancels nothing", async () => {
  for (const issue of ["yesterday", undefined, 9]) assert.equal((await steps([[0, [NOW_IFR]], [0.6, [CNL(issue), OLD_VFR]]])).r.at(1).cat, "IFR");
});
test("Route TAFs: another run writing over this one's save: read back, and merged again", async () => {
  for (const [why, mine, theirs, want] of [["a newer TAF", NOW_IFR, OLD_VFR, "IFR"], ["a cancellation", CNL(-0.4), T(-0.5, "VFR"), "none"]]) {
    const files = {}, other = {}; await tafPath(other, [theirs])("other");
    const fm = memFm(files), write = fm.writeString; let n = 0;
    fm.writeString = (p, t) => { write(p, t); if (p === NEWEST && ++n === 1) files[NEWEST] = other[NEWEST]; };
    await tafPath(files, [mine], TNOW, { fm })("k");
    assert.equal((await tafPath(files, [T(-0.6, "VFR")], LATER)("later")).at(1).cat, want, why);
  }
});
test("Route TAFs protection: a file another run keeps changing: this run ends, and its strip is right", async () => {
  const files = {}, fm = memFm(files), read = fm.readString; let n = 0;
  await tafPath(files, [NOW_IFR])("x");
  fm.readString = (p) => { const t = read(p); if (p === NEWEST) { n++; const l = JSON.parse(t); l.n = n; files[NEWEST] = JSON.stringify(l); } return t; };
  assert.equal((await tafPath(files, [OLD_VFR], LATER, { fm })("k")).at(1).cat, "IFR"); assert.ok(n < 12, String(n));
});
