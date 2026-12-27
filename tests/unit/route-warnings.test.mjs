// TDW Route's warning wording (Option A, owner, 27 Dec 2026): the facts that matter most first, so that a
// line cut off on a phone loses the least. The text only: what a phone shows is for a phone to say.
import test from "node:test";
import assert from "node:assert/strict";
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
