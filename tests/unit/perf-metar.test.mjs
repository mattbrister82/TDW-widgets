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
const W = "widgets/perf.js";
const C = loadCore(["core/airport.js",
  { file: W, from: "// ---------- Settings ----------", to: "// ---------- SR22T AFM performance tables" },
  { file: W, from: "// ---------- Weather ----------", to: "async function fetchMetar() {" }],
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
