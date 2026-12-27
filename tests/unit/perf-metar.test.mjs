// TDW Perf's METAR request (src/widgets/perf.js loadMetar): User-Agent, HTTP 204 and 429 (Stage 4).
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore, fixedDate, DateFormatter, Color } from "./load-core.mjs";

const NOW = Date.UTC(2026, 11, 4, 18) / 1000;
let reply = null, seen = [];
class Request {
  constructor(url) { this.url = url; this.headers = {}; this.response = null; }
  async load() {
    seen.push(this);
    if (reply.throws) throw new Error(reply.throws);
    this.response = { statusCode: reply.status };
    return { toRawString: () => reply.body ?? "" };
  }
}
const W = "widgets/perf";   // Perf's section files (widgets/perf.js includes them)
const C = loadCore(["core/airport.js", `${W}/settings.js`, `${W}/weather.js`],
  ["loadMetar", "ANSWERED", "WX_FAIL", "RECENT"], { Request, Date: fixedDate(NOW * 1000), DateFormatter, Color,
    args: { widgetParameter: "" }, config: { runsInWidget: false } });
const ok = { icaoId: "KAMA", obsTime: NOW - 600, temp: 5, dewp: -3, altim: 1019, wdir: 200, wspd: 14 };

test("sends the aviationweather.gov User-Agent", async () => {
  reply = { status: 200, body: JSON.stringify([ok]) }; seen = [];
  const m = await C.loadMetar("KAMA");
  assert.equal(m.icaoId, "KAMA"); assert.equal(m._source, "KAMA");
  assert.match(seen[0].headers["User-Agent"], /TDW-Widgets/);
});
test("204: answered, no recent report (not \"no connection\")", async () => {
  reply = { status: 204 };
  assert.equal(await C.loadMetar("KTDW"), null);
  assert.equal(C.ANSWERED.KTDW, true); assert.equal(C.RECENT.KTDW, undefined);
});
test("429 and 500 are recorded as their own failures, not answers", async () => {
  reply = { status: 429 }; assert.equal(await C.loadMetar("KLBB"), null);
  assert.equal(C.ANSWERED.KLBB, undefined); assert.equal(C.WX_FAIL.KLBB, "rate");
  reply = { status: 500 }; assert.equal(await C.loadMetar("KCDS"), null); assert.equal(C.WX_FAIL.KCDS, "http");
});
test("a recent report with no wind is seen but not used (missing wind is never calm)", async () => {
  reply = { status: 200, body: JSON.stringify([{ ...ok, icaoId: "KDHT", wspd: null }]) };
  assert.equal(await C.loadMetar("KDHT"), null);
  assert.equal(C.ANSWERED.KDHT, true); assert.equal(C.RECENT.KDHT, true);
});

// ---------- Step 2 of the audit corrections (Dec 2026) ----------
// A run asks for each station once, so each report here gets a run of its own: is it used?
const used = async (o) => { reply = { status: 200, body: JSON.stringify([{ ...ok, ...o }]) };
  return !!(await loadCore(["core/airport.js", `${W}/settings.js`, `${W}/weather.js`], ["loadMetar"],
    { Request, Date: fixedDate(NOW * 1000), DateFormatter, Color, args: { widgetParameter: "" }, config: { runsInWidget: false } }).loadMetar("KAMA")); };
// PERF-008, protection (right on release #167 too): a wind with no usable direction is refused, never guessed at
test("PERF-008 protection: wind direction missing, blank, unreadable or 000 with wind: refused; VRB and calm: used", async () => {
  for (const wdir of [undefined, null, "", " ", "abc", "20O", NaN, -10, 361, 12.5, 0, "0", "000"]) assert.equal(await used({ wdir }), false, `direction ${JSON.stringify(wdir)}`);
  for (const wdir of ["VRB", "vrb", 10, "200", 360]) assert.equal(await used({ wdir }), true, `direction ${wdir}`);
  for (const wdir of [0, "000", null, undefined, ""]) assert.equal(await used({ wdir, wspd: 0 }), true, `calm, ${JSON.stringify(wdir)}`);
});
// D1: rain or snow, or a report more than 3,600 s old, never leaves the numbers green
const caution = (met) => loadCore(["core/airport.js", `${W}/settings.js`, `${W}/weather.js`], ["wxCaution"],
  { Date: fixedDate(NOW * 1000), DateFormatter, Color, args: { widgetParameter: "" }, config: { runsInWidget: false } }).wxCaution(met);
const age = (s, o = {}) => ({ m: { ...ok, _source: "KTDW", obsTime: NOW - s, ...o }, stale: false, newer: null });
test("PERF-011: a report over 3,600 s old is a caution; its last use is at 5,400 s", async () => {
  assert.deepEqual([3599, 3600, 3601, 5399, 5400].map((s) => caution(age(s))), [false, false, true, true, true]);
  for (const [s, want] of [[3599, true], [3600, true], [3601, true], [5399, true], [5400, true], [5401, false]]) assert.equal(await used({ obsTime: NOW - s }), want, `${s} s`);
});
test("PERF-007: rain or snow reported is a caution; vicinity weather, fog and mist aren't", () => {
  for (const wxString of ["-RA", "SN", "+TSRA BR", "FZRA", "-DZ", "PL", "GR", "UP"]) assert.equal(caution(age(600, { wxString })), true, wxString);
  for (const wxString of [null, "", "BR", "FG", "HZ", "VCSH", "VCTS", "TS"]) assert.equal(caution(age(600, { wxString })), false, String(wxString));
});
test("PERF-007 and PERF-011: another airport's, a saved or a superseded report stays a caution at any age", () => {
  for (const s of [60, 3601, 9000]) {
    assert.equal(caution({ ...age(s), m: { ...age(s).m, _source: "KAMA" } }), true);
    assert.equal(caution({ ...age(s), stale: true }), true);
    assert.equal(caution({ ...age(s), newer: { obsTime: NOW } }), true);
  }
});
