// TDW Ranch: reading selection from a WeatherLink /current answer (review of #124, Dec 2026): each
// value keeps its own record's time; undated and future-dated records are never used; a value much
// older than the reading is left out and named, never shown under the fresh time.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore } from "./load-core.mjs";

const NOW = 1765760000;                     // seconds
const R = loadCore([{ file: "widgets/ranch.js", from: "const num =", to: "const fm =" },
  { file: "widgets/ranch.js", from: "// ---------- Reading ----------", to: "// Feels like" }],
  ["readingFrom", "usable"], { FileManager: {} });
const ans = (...recs) => ({ sensors: [{ data: recs }] });

test("a 24-hour-old wind is left out next to a current temperature, and named", () => {
  const r = R.readingFrom(ans({ ts: NOW - 60, temp: 46 }, { ts: NOW - 86400, wind_speed_last: 15, wind_dir_last: 0 }), NOW);
  assert.equal(r.temp, 46);
  assert.equal(r.ts, NOW - 60);
  assert.equal(r.wspd, null);
  assert.equal(r.wdir, null);
  assert.deepEqual([...r.old], ["wind"]);
});
test("undated wind never takes the time of a current pressure record", () => {
  const r = R.readingFrom(ans({ wind_speed_last: 15 }, { ts: NOW - 60, bar_sea_level: 30.03 }), NOW);
  assert.equal(r.wspd, null);
  assert.equal(r.bar, 30.03);
  assert.equal(r.ts, NOW - 60);
  assert.equal(R.usable(r), false);           // no temperature or wind: nothing to show
});
test("a temperature dated a day in the future is not accepted", () => {
  const r = R.readingFrom(ans({ ts: NOW + 86400, temp: 46 }), NOW);
  assert.equal(r.temp, null);
  assert.equal(r.ts, null);
  assert.equal(R.usable(r), false);
  // A few minutes ahead (clock differences) is still accepted
  assert.equal(R.readingFrom(ans({ ts: NOW + 120, temp: 46 }), NOW).temp, 46);
});
test("values from records within 30 min of the reading are all kept", () => {
  const r = R.readingFrom(ans({ ts: NOW - 60, temp: 46 }, { ts: NOW - 900, bar_sea_level: 30.03, bar_trend: -0.03 }), NOW);
  assert.equal(r.bar, 30.03);
  assert.equal(r.old.length, 0);
});
