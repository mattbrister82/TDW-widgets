// TDW Route's warning wording (Option A, owner, 27 Dec 2026): the facts that matter most first, so that a
// line cut off on a phone loses the least. The text only: what a phone shows is for a phone to say.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import { loadCore, Color } from "./load-core.mjs";

const L = loadCore(["core/airport.js", "core/atmosphere.js", "core/weather-data.js", "core/weather.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/evaluate.js", "widgets/route/draw.js"],
  ["hazardLines", "withHidden", "bottomLine"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } });
const ALL_OK = { gair: true, sig: true, cwa: true, model: true, pirep: true };
const run = (coverage, o = {}) => { const ctx = { hazards: Object.assign([], o.hz || {}), fine: Array.from({ length: 122 }, (_, i) => ({ s: i * 2.5, alt: 9500 })), D: 302.5, coverage: { ...ALL_OK, ...coverage }, stations: [{ id: "KAPA", s: 300 }], ...o.ctx };
  const lines = L.hazardLines(ctx); return { gaps: [...ctx.gaps], lines: [...lines].map((l) => l.text) }; };

test("terrain conflict: est., ±2 nm and the obstacle exclusion stay; short enough for one row at 11 pt", () => {
  const t = (c) => run({}, { ctx: { terrWarn: { c, p: { s: 300 } } } }).lines[0];
  assert.equal(t(-2700), "⛰️ 2,700 ft BELOW terrain near APA (est. ±2 nm, excl. obstacles)");
  assert.equal(t(800), "⛰️ Only 800 ft above terrain near APA (est. ±2 nm, excl. obstacles)");
  assert.ok([...t(-12700)].length <= 73);
});
test("unknown terrain is said as unknown: route points, corridor samples, or both", () => {
  const g = (c) => run(c).gaps.join();
  assert.equal(g({ terrMissing: 22, corridorMissing: 244 }), "terrain unknown: 22/122 points, 244 corridor samples");
  assert.equal(g({ terrMissing: 22 }), "terrain unknown: 22/122 points");
  assert.equal(g({ corridorMissing: 1 }), "terrain unknown: 1 corridor sample");
  assert.equal(g({}), "");
});
test("cold correction: all of the known terrain, or the share of the route", () => {
  assert.deepEqual(run({ terrNoTemp: 122 }).gaps, ["terrain: no cold correction"]);
  assert.deepEqual(run({ terrNoTemp: 100, terrMissing: 22 }).gaps.slice(1), ["terrain: no cold correction"]);
  assert.deepEqual(run({ terrNoTemp: 61 }).gaps, ["terrain: no cold correction at 50%"]);
});
test("order: advisories that are missing or unreadable, terrain, cold correction, icing unknown, the rest, model gaps last", () => {
  const { gaps } = run({ pirep: false, cwaShort: true, terrMissing: 22, corridorMissing: 244, terrNoTemp: 100, modelPartial: 122, modelEst: 22, iceUnknownNm: 303, elevEst: ["ABC"] }, { hz: { unread: { sig: 1, cwa: 2, gair: 0 } } });
  assert.deepEqual(gaps, ["2 CWAs unreadable", "1 SIGMET unreadable", "terrain unknown: 22/122 points, 244 corridor samples", "terrain: no cold correction", "icing unknown 303 nm", "PIREPs unavailable", "CWAs: now only", "ABC elevation est. (terrain model)", "model partial 100%, est. 18%"]);
});
test("nothing that was said before is dropped: every gap has its words", () => {
  const c = { gair: false, sig: false, cwa: false, model: false, pirep: false, lampNoTs: true, terrMissing: 1, terrNoTemp: 1, terrSpacing: 9, corridorMissing: 3, elevEst: ["ABC"], apOld: ["XYZ"] };
  const a = run(c).gaps.join(" · ");
  for (const re of [/G-AIRMETs unavailable/, /SIGMETs unavailable/, /CWAs unavailable/, /no model data \(clouds, icing est\., winds\)/, /PIREPs unavailable/, /no LAMP thunderstorm chance/, /1\/122 points, 3 corridor samples/, /no cold correction at 1%/, /terrain every 9\.0 nm/, /ABC elevation est/, /airport data over a year old: XYZ/]) assert.match(a, re);
  const b = run({ gair: false, gairUnread: ["ICE"], sigShort: true, cwaShort: true, pirepUnreadHz: 2, lampTsBad: true, modelGap: 12 }, { hz: { altBad: 1, unread: { gair: 2 } } }).gaps.join(" · ");
  for (const re of [/G-AIRMET ICE partly unreadable \(readable areas shown\)/, /1 advisory altitude unreadable \(shown from SFC\)/, /SIGMETs: now only/, /CWAs: now only/, /2 icing\/turb PIREPs unreadable/, /LAMP thunderstorm chance unreadable at some hours/, /model missing 10%/]) assert.match(b, re);
  assert.match(run({ pirepUnread: true }).gaps.join(), /PIREPs couldn't be read/);
  assert.match(run({}, { hz: { gairUncovered: 61 } }).gaps.join(), /G-AIRMETs miss 50% of the route times/);
});
test("hidden hazards are counted at the start of a hazard line, apart from other hidden lines", () => {
  assert.equal(L.withHidden("🧊 ICE AIRMET FZL–FL180 · 112 nm", 2), "🧊 (+2 hazards) ICE AIRMET FZL–FL180 · 112 nm");
  assert.equal(L.withHidden("⛰️ x", 1), "⛰️ (+1 hazard) x"); assert.equal(L.withHidden("🧊 x", 0), "🧊 x");
});
test("the bottom line: hidden counts first, hazards apart from other lines, then what wasn't checked", () => {
  assert.equal(L.bottomLine(0, 1, ["a", "b"]), "⚠️ 1 other line hidden · Not checked: a · b");
  assert.equal(L.bottomLine(4, 2, ["a"]), "⚠️ 4 hazards, 2 other lines hidden · Not checked: a");
  assert.equal(L.bottomLine(1, 0, []), "⚠️ 1 hazard hidden"); assert.equal(L.bottomLine(0, 0, ["a"]), "⚠️ Not checked: a"); assert.equal(L.bottomLine(0, 0, []), "");
});

// ---------- Follow-up review of #198 (27 Dec 2026): where the hidden-hazard count goes on a crowded widget ----------
// The real buildRoute, with a made-up flight; only the chart isn't drawn. Lines as drawn, top to bottom.
// Short climb-only flight (no altitude comparison line), so every line kept outranks an advisory at your altitude.
const mk = () => {
  const out = [], stack = () => ({ addText: (t) => { const o = { text: t, centerAlignText() {} }; out.push(o); return o; }, addSpacer() {}, addStack: stack, centerAlignContent() {}, addImage: () => ({}), setPadding() {} });
  const font = new Proxy(class {}, { get: () => () => ({}) });
  const X = loadCore(["core/airport.js", "core/atmosphere.js", "core/weather-data.js", "core/weather.js", "core/flight-profile.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/evaluate.js", "widgets/route/draw.js"],
    ["buildRoute", ...(HAS_PLACE ? ["placeLines"] : [])], { Color, ROUTE_TOKENS: ["TDW", "SNL", "10500"], args: { widgetParameter: "TDW SNL 10500" }, config: { runsInWidget: false }, Font: font, DateFormatter: class { string() { return "8:11 PM"; } }, LinearGradient: class {}, Size: class {}, SOURCES: {}, SOURCE_AGE: {}, SOURCE_WHY: {}, IEM_LIMIT: null, OM_LIMIT: null,
      ListWidget: function () { return Object.assign(stack(), {}); } }, { drawRoute: () => ({}), chartWidth: () => 336, sourceNote: () => NOTE, clockText: () => "8:11 PM", zone: () => "CST" });
  return { X, out };
};
let NOTE = "";
const HAS_PLACE = fs.readFileSync(new URL("../../src/widgets/route/draw.js", import.meta.url), "utf8").includes("function placeLines(");   // not in fc5a6d0
const LONG = "⚠️ saved copy (up to 40 min old): TAF, METAR, G-AIRMETs. Didn't load: PIREPs, LAMP.";   // two rows
const ADV = (n, alt) => Array.from({ length: n }, () => ({ kind: "ICE", label: "ICE", src: "G-AIRMET", base: alt ? 0 : 30000, top: 40000, idx: [1, 2, 3] }));
const flight = (o = {}) => {
  NOTE = o.note === undefined ? LONG : o.note; const { X, out } = mk();
  const fine = Array.from({ length: 11 }, (_, i) => ({ s: i, alt: 13000, hw: 45, oat: -5, phase: "climb", ground: 9000, frzFt: 8000 }));
  X.buildRoute({ D: 10, prof: { capped: true, top: 13000, stats: {} }, eteMin: 12, fine, frz: [], wstat: { segs: 10, slow: 5 }, model: true, fuel: { assumedFull: true, total: 9, gph: 16.4 }, cruiseFlags: {}, limits: ["LXV above 10,000 ft elevation: AFM airport limit"],
    o2: { a125: { min: 40, first: 0 }, a14: { min: 0 }, a15: { min: 0 } }, vfr: null, best: null, hazards: ADV(4, true), coverage: { ...ALL_OK, ...o.coverage }, terrWarn: { c: -700, p: { s: 9 } }, descSteep: null, destId: "KLXV", stations: [{ id: "KLXV", s: 10 }], paSrc: "x", ...o.ctx });
  const t = out.map((x) => x.text), has = (re) => t.find((l) => re.test(l)); return { t, has };
};
const KEPT = [/AFM airport limit/, /^⛽/, /Ground speed under/, /HW 45 kt/, /crew O2/];
test("a terrain warning is the last hazard shown, others hidden, nothing \"not checked\": the count is on the bottom line, nothing above it lost", () => {
  const { t, has } = flight();
  assert.equal(has(/BELOW terrain/), "⛰️ 700 ft BELOW terrain near LXV (est. ±2 nm, excl. obstacles)", t.join("\n"));
  assert.equal(has(/hidden/), "⚠️ 4 hazards hidden"); assert.ok(!has(/AIRMET ICE|ICE AIRMET/)); for (const re of KEPT) assert.ok(has(re), String(re));
});
test("the same with a descent line under it", () => {
  const { t, has } = flight({ ctx: { terrWarn: null, descSteep: 1500 } });
  assert.match(has(/Descent into/), /^⛰️ Descent into LXV/, t.join("\n")); assert.equal(has(/hidden/), "⚠️ 4 hazards hidden"); for (const re of KEPT) assert.ok(has(re), String(re));
});
test("every hazard line hidden, nothing \"not checked\": the count is said, nothing ranked above it lost, no \"none found\"", () => {
  // Advisories away from your altitude (they rank below the altitude rule), and no terrain warning
  const { t, has } = flight({ ctx: { terrWarn: null, hazards: ADV(3, false), vfr: { text: "VFR alt (91.159): check" } } });
  assert.equal(has(/hidden/), "⚠️ 3 hazards, 1 other line hidden", t.join("\n")); assert.ok(!has(/None found|Nothing found|ICE AIRMET/)); for (const re of KEPT) assert.ok(has(re), String(re));
});
test("protection: every hazard line hidden, with \"not checked\" too: the counts come first, on the space already set aside", () => {
  const { t, has } = flight({ coverage: { cwa: false }, ctx: { terrWarn: null, vfr: { text: "VFR alt (91.159): check" } } });
  assert.equal(has(/hidden/), "⚠️ 4 hazards, 2 other lines hidden · Not checked: CWAs unavailable", t.join("\n")); assert.ok(!has(/None found|Nothing found|ICE AIRMET/));
});
test("protection: with room, no count and no bottom line; a hidden hazard under an ordinary hazard line is counted there", () => {
  const a = flight({ note: "", ctx: { hazards: ADV(1, true) } }); assert.ok(!a.has(/hidden|hazards?\)/) && a.has(/ICE AIRMET/), a.t.join("\n"));
  const b = flight({ note: "", ctx: { hazards: ADV(4, true) } }); assert.match(b.has(/hazards?\)/), /^🧊 \(\+2 hazards\) ICE AIRMET/); assert.ok(!b.has(/hidden/));
});
test("protection: \"None found\" only when there is no hazard at all", () => {
  assert.match(flight({ note: "", ctx: { terrWarn: null, hazards: [] } }).has(/found/), /^None found: .*Not an all-clear/);
});
test("the row for the count is taken from a line ranked below an advisory at your altitude, never from one ranked above it", () => {
  const { X } = mk(), L = (pri, hz = false, terr = false) => ({ pri, hz, terr }), place = (items, gaps, rows) => { const r = X.placeLines(items, gaps, (g) => rows - (g ? 2 : 0)); return [items.filter((x) => r.shown.has(x)).map((x) => x.pri), r.hz, r.other, r.onHz]; };
  assert.deepEqual(place([L(95), L(90), L(60), L(92, true, true), L(45, true)], false, 4), [[95, 90, 92], 1, 1, 0]);   // the altitude rule gives way, and is counted
  assert.deepEqual(place([L(95), L(90), L(84), L(92, true, true), L(80, true)], false, 4), [[95, 90, 84, 92], 1, 0, 0]);   // oxygen doesn't
  assert.deepEqual(place([L(95), L(92, true, true), L(80, true), L(80, true)], false, 3), [[95, 92, 80], 1, 0, 1]);        // an ordinary hazard line carries it
  assert.deepEqual(place([L(95), L(92, true, true), L(80, true)], true, 4), [[95, 92], 1, 0, 0]);                          // the bottom line is there already
  assert.deepEqual(place([L(95), L(80, true)], false, 4), [[95, 80], 0, 0, 0]);
});
