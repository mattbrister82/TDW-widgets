// TDW Ranch: reading selection from a WeatherLink /current answer (review of #124, Dec 2026): each
// value keeps its own record's time; undated and future-dated records are never used; a value much
// older than the reading is left out and named, never shown under the fresh time.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore } from "./load-core.mjs";

const NOW = 1765760000;                     // seconds
const R = loadCore([{ file: "widgets/ranch.js", from: "const SAVED_MAX_HOURS", to: "const PREVIEW_SIZE" },
  { file: "widgets/ranch.js", from: "const num =", to: "const fm =" },
  { file: "widgets/ranch.js", from: "// ---------- Reading ----------", to: "// Feels like" },
  { file: "widgets/ranch.js", from: "// Saved readings (offline", to: "// ---------- Getting the reading" }],
  ["readingFrom", "usable", "savedOk"], { FileManager: {} });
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

// Review of #125 (Dec 2026): a fresh wind with a 2-hour-old temperature had shown under the
// temperature's old time. The time shown is the newest value's; the old temperature is left out, named
test("fresh wind and a 2-hour-old temperature: the fresh time, the temperature left out and named", () => {
  const r = R.readingFrom(ans({ ts: NOW - 7200, temp: 46, thw_index: 40 }, { ts: NOW - 60, wind_speed_last: 8, wind_dir_last: 0 }), NOW);
  assert.equal(r.ts, NOW - 60);
  assert.equal(r.wspd, 8);
  assert.equal(r.temp, null);
  assert.equal(r.thw, null);
  assert.ok(r.old.includes("temperature") && r.old.includes("feels-like"));
  assert.equal(R.usable(r), true);
});
// Review of #125: the offline fallback used a saved reading without per-value times (saved before
// #125) as it was. Upgrade, then offline: that copy is never shown; a current copy is checked again
test("saved readings: a copy from before per-value times is refused; a current one is checked", () => {
  const legacy = { station: { id: 1 }, reading: { ts: NOW - 600, temp: 46, wspd: 15, bar: 30.03 }, t: (NOW - 600) * 1000 };
  assert.equal(R.savedOk(legacy, NOW), false);
  const good = { v: 2, reading: R.readingFrom(ans({ ts: NOW - 600, temp: 46, wind_speed_last: 15 }), NOW) };
  assert.equal(R.savedOk(good, NOW), true);
  // Edited or damaged: a value whose own time is far older than the reading's
  const mixed = { v: 2, reading: { ...good.reading, at: { ...good.reading.at, wspd: NOW - 86400 } } };
  assert.equal(R.savedOk(mixed, NOW), false);
  assert.equal(R.savedOk({ v: 2, reading: { ...good.reading, ts: NOW + 86400 } }, NOW), false);   // dated ahead
  assert.equal(R.savedOk(good, NOW + 25 * 3600), false);                                           // over 24 h old
});
