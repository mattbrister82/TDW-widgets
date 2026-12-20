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

// Review of #149 (Dec 2026): any usable live answer replaced the station's saved reading, so a slower
// request carrying an older observation could replace a newer one used offline. Now the saved reading
// is replaced only by one at least as new (same time: replaced, the same observation).
test("saved reading: an older answer arriving late never replaces a newer saved one", async () => {
  const files = {}, MS = NOW * 1000;
  const fmS = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files,
    readString: (p) => files[p], writeString: (p, v) => { files[p] = v; } };
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(MS); } static now() { return MS; } }
  let answer = null;
  const G = loadCore([{ file: "widgets/ranch.js", from: "// ---------- Settings ----------", to: "// ---------- Widget ----------" }],
    ["getReading"],
    { Color: class { constructor(h, a) { this.hex = h; this.a = a; } static white() { return new this("#FFFFFF"); } },
      config: { runsInWidget: true }, FileManager: { local: () => fmS }, Date: Clock,
      Keychain: { contains: () => true, get: () => "k" }, args: { widgetParameter: "" } },
    { wl: async () => answer });
  files["/d/tdw-ranch-station.json"] = JSON.stringify({ id: 7, name: "Brister Creek Ranch", place: "" });
  const obs = (ts, temp) => ({ data: { sensors: [{ data: [{ ts, temp, wind_speed_last: 3, wind_dir_last: 180 }] }] } });
  const savedTs = () => JSON.parse(files["/d/tdw-ranch-7.json"]).reading.ts;
  answer = obs(NOW - 60, 46);                               // the newer observation, saved
  assert.equal((await G.getReading()).reading.ts, NOW - 60);
  assert.equal(savedTs(), NOW - 60);
  answer = obs(NOW - 900, 44);                              // an older one arriving late: shown live, not saved
  const late = await G.getReading();
  assert.equal(late.saved, false);
  assert.equal(late.reading.ts, NOW - 900);
  assert.equal(savedTs(), NOW - 60);
  answer = { fail: "net" };                                 // offline: the newer saved reading
  const off = await G.getReading();
  assert.equal(off.saved, true);
  assert.equal(off.reading.ts, NOW - 60);
  assert.equal(off.reading.temp, 46);
  answer = obs(NOW - 60, 47);                               // the same time again: replaces it
  await G.getReading();
  assert.equal(JSON.parse(files["/d/tdw-ranch-7.json"]).reading.temp, 47);
});

// Owner's review of #149 (Dec 2026): the medium widget's "0 mph G 2" now reads "0 mph · Gust 2"; the
// small widget keeps the short "G" form; the large widget shows the gust in its own tile
test("wind wording: medium spells out the gust, small keeps G, missing data stays a dash", () => {
  const W = loadCore([{ file: "widgets/ranch.js", from: "const num =", to: "const fm =" },
    { file: "widgets/ranch.js", from: "const COMPASS", to: "const deg =" }], ["windText"], {});
  const w = (wspd, gust, wdir = null) => ({ wspd, gust, wdir });
  assert.equal(W.windText(w(0, 2), "long"), "0 mph · Gust 2");
  assert.equal(W.windText(w(0, 2)), "0 mph G 2");
  assert.equal(W.windText(w(12, 25, 200), "long"), "SSW 12 mph · Gust 25");
  assert.equal(W.windText(w(99, 105, 290), "long"), "WNW 99 mph · Gust 105");
  assert.equal(W.windText(w(3, null, 0), "long"), "N 3 mph");
  assert.equal(W.windText(w(3, 3, 0), "long"), "N 3 mph");               // gust not above the wind: not shown
  assert.equal(W.windText(w(0, 0), "long"), "Calm");
  assert.equal(W.windText(w(null, 9), "long"), "—");
  assert.equal(W.windText(w(12, 25, 200), false), "SSW 12 mph");
});

// Owner, 19 Dec 2026: an age over an hour reads "1h 5m" (was "1h5"), on every widget that shows one
test("short ages: minutes, whole hours, hours and minutes", () => {
  const { ageShort } = loadCore(["core/age-text.js"], ["ageShort"]);
  assert.deepEqual([0, 37, 59, 60, 65, 125, 600].map(ageShort), ["0m", "37m", "59m", "1h", "1h 5m", "2h 5m", "10h"]);
});
