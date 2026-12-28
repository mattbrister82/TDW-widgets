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
  ["readingFrom", "usable",
    // savedOk (before Step 6) is now savedReading, which gives the checked reading or null
    "savedOk: typeof savedReading === 'function' ? (sv, n) => savedReading(sv, n) !== null : savedOk",
    "savedReading: typeof savedReading === 'function' ? savedReading : (sv, n) => (savedOk(sv, n) ? sv.reading : null)"], { FileManager: {} });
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

// ---------- Step 6 of the audit corrections (27 Dec 2026): RANCH-001 ----------
// A saved reading, or the day's saved high and low, is checked like a live one: the same limits, value by value
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
const DIR = path.dirname(fileURLToPath(import.meta.url)), SCRIPT_DIR = process.env.TDW_TEST_SCRIPTS || path.join(DIR, "..", "..", "scripts");
const T0 = Date.parse("2026-12-04T02:00:30Z") / 1000, FULL = { temp: 46, hum: 60, dew: 33, thw_index: 41, heat_index: 46, wind_chill: 41, wind_speed_last: 8, wind_dir_last: 180, wind_speed_avg_last_10_min: 7, wind_speed_hi_last_10_min: 12,
  rainfall_daily_in: 0.1, rainfall_last_24_hr_in: 0.2, rain_rate_last_in: 0, rainfall_monthly_in: 1, rainfall_year_in: 20, bar_sea_level: 30.03, bar_trend: -0.03, solar_rad: 100, uv_index: 1 };
const saved = (f = () => {}, at = T0 - 600) => { const r = JSON.parse(JSON.stringify(R.readingFrom(ans({ ts: at, ...FULL }), at + 60))); f(r); return { v: 2, station: { id: 101, name: "Made-up Ranch", place: "" }, reading: r, t: at * 1000 }; };
const offline = (family, sv, extra = {}) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-ranchrun-")), cases = path.join(tmp, "cases.mjs");
  const files = { "tdw-ranch-station.json": JSON.stringify({ id: 101, name: "Made-up Ranch", place: "Testville, TX" }), "tdw-ranch-101.json": JSON.stringify(sv), ...extra };
  fs.writeFileSync(cases, `export const CASES = ${JSON.stringify([{ name: "x", widget: "TDW Ranch", family, param: "", now: "2026-12-04T02:00:30Z", world: { offline: true }, keychain: KEYS, files }])};`);
  const r = spawnSync(process.execPath, [path.join(DIR, "..", "harness", "run-one.mjs"), path.join(SCRIPT_DIR, "TDW Ranch.js"), "x"], { encoding: "utf8", env: { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: cases } });
  fs.rmSync(tmp, { recursive: true }); assert.equal(r.status, 0, r.stderr); return [...r.stdout.matchAll(/^ *"(.*)"  \{/gm)].map((m) => m[1]).join("\n") + (/^CRASH /m.test(r.stdout) ? "\nCRASH" : "");
};
const KEYS = JSON.parse(/const RANCH_KEY = (\{.*?\});/.exec(fs.readFileSync(path.join(DIR, "..", "cases.mjs"), "utf8"))[1].replace(/([{,]\s*)([\w]+):/g, '$1"$2":').replace(/'/g, '"'));
const SIZES = ["small", "medium", "large"], BROKEN = /NaN|undefined|null|\[object|Script error|CRASH|toFixed/;
test("RANCH-001 protection: a good saved reading: shown as it was, on every size", () => {
  for (const f of SIZES) { const t = offline(f, saved()); assert.match(t, /46°F/); assert.match(t, /Saved/); assert.doesNotMatch(t, BROKEN); }
  assert.match(offline("large", saved()), /30\.03 inHg/);
});
test("RANCH-001: one bad saved value, of any kind: a dash, the others kept, no exception", () => {
  for (const f of SIZES) for (const bad of [999, -999, "abc", "", true, {}, [46], "NaN"]) {
    const t = offline(f, saved((r) => { r.temp = bad; })), why = `${f} temp ${JSON.stringify(bad)}`; assert.doesNotMatch(t, BROKEN, why); assert.doesNotMatch(t, /999|46°F/, why); assert.match(t, /—/, why); assert.match(t, /8 mph/, why); assert.match(t, /no current temperature/, why);
  }
  for (const f of ["medium", "large"]) for (const bad of ["high", 99, 0, {}, true]) { const t = offline(f, saved((r) => { r.bar = bad; })); assert.doesNotMatch(t, BROKEN, `${f} ${JSON.stringify(bad)}`); assert.match(t, /46°F/); assert.match(t, /Pressure\n—/); }
});
test("RANCH-001: every saved value has the live value's limits", () => {
  for (const [k, bads] of Object.entries({ temp: [151, -81], hum: [101, -1], dew: [121], thw: [171], heat: [171], chill: [151], wspd: [201, -1], wdir: [361, -1], wavg10: [201], gust: [251], rainDay: [51, -1], rain24: [51], rainRate: [51], rainMonth: [201], rainYear: [501], bar: [24.9, 32.6], barTrend: [101], solar: [2001], uv: [26] }))
    for (const b of [...bads, "x", {}]) { const r = R.savedReading(saved((x) => { x[k] = b; }), T0); assert.ok(r, k); assert.equal(r[k], null, `${k} ${JSON.stringify(b)}`); for (const o of ["temp", "wspd", "bar"].filter((x) => x !== k)) assert.notEqual(r[o], null, `${o} kept`); assert.ok(r.old.length >= 1); }
  const r = R.savedReading(saved((x) => { x.bar = "30.03"; }), T0); assert.equal(r.bar, 30.03, "a number written as text, as a live one");
  const m = R.savedReading(saved((x) => { delete x.bar; delete x.uv; delete x.hum; }), T0); assert.deepEqual([m.bar, m.uv, m.hum, m.temp], [null, null, null, 46]);
});
test("RANCH-001: nothing usable left, or times that can't be trusted: no reading, and said", () => {
  for (const f of SIZES) { const t = offline(f, saved((r) => { r.temp = 999; r.wspd = "x"; })); assert.match(t, /⚠️/); assert.doesNotMatch(t, BROKEN); assert.doesNotMatch(t, /30\.03|Saved/); }
  for (const f of [(r) => { r.at.temp = "x"; }, (r) => { delete r.at.wspd; }, (r) => { r.at.temp = r.ts + 60; }, (r) => { r.at = []; }, (r) => { r.ts = "x"; }, (r) => { r.old = "x"; }]) assert.equal(R.savedReading(saved(f), T0), null, String(f));
  for (const sv of [null, 5, "x", [], {}, { v: 2 }, { v: 2, reading: 5 }, { v: 2, reading: [] }]) assert.equal(R.savedReading(sv, T0), null);
});
test("RANCH-001: the newest value dropped: the time shown is the newest one left; odd names in the saved list aren't shown", () => {
  const sv = saved((r) => { r.at.wspd = r.ts - 1200; for (const k of Object.keys(r.at)) if (k !== "temp") r.at[k] = r.ts - 1200; r.temp = 999; r.old = ["pressure", 5, "<junk>"]; }), r = R.savedReading(sv, T0);
  assert.equal(r.ts, T0 - 1800); assert.equal(r.wspd, 8); assert.deepEqual([...r.old].sort(), ["pressure", "temperature"]);
});
test("RANCH-001: the day's saved high and low: impossible or unreadable ones are never shown; good ones are", () => {
  const h = (o) => ({ "tdw-ranch-hilo-101.json": JSON.stringify({ day: "2026-12-3", hi: 52, lo: 40, seen: [T0 - 600], first: T0 - 600, ...o }) });
  assert.match(offline("medium", saved(), h({})), /52° \/ 40°/);
  for (const o of [{ hi: 999 }, { lo: -999 }, { hi: 30, lo: 40 }, { hi: "x" }, { hi: null }, { first: "x" }, { first: undefined }, { seen: ["x"] }, { seen: [] }, { hi: {} }]) { const t = offline("medium", saved(), h(o)); assert.doesNotMatch(t, BROKEN, JSON.stringify(o)); assert.match(t, /Today hi \/ lo\n—/, JSON.stringify(o)); assert.match(t, /46°F/); }
});

// ---------- Step 6 review (27 Dec 2026): S6-F02, S6-F03 ----------
test("S6-F02: the 24-hour limit holds for the reading that's left, not only for the time it was saved with", () => {
  const DAY = 86400, sv = (age, lag, bad = true) => saved((r) => { for (const k of Object.keys(r.at)) if (k !== "temp") r.at[k] = r.ts - lag; if (bad) r.temp = 999; }, T0 - age);
  assert.equal(R.savedReading(sv(DAY - 300, 1200), T0), null, "23 h 55 min; the values left are 24 h 15 min old");
  assert.equal(R.savedReading(sv(DAY - 1200, 1201), T0), null, "a second over"); assert.equal(R.savedReading(sv(DAY - 1200, 1200), T0).ts, T0 - DAY, "exactly 24 h: as before");
  assert.equal(R.savedReading(sv(DAY - 300, 1200, false), T0).ts, T0 - DAY + 300, "nothing dropped: its own time"); assert.equal(R.savedReading(sv(DAY + 1, 0), T0), null);
  for (const f of SIZES) { const t = offline(f, sv(DAY - 300, 1200)); assert.match(t, /⚠️/); assert.doesNotMatch(t, /Saved|8 mph|30\.03/); }
});
const DAY3 = (o) => ({ "tdw-ranch-hilo-101.json": JSON.stringify({ day: "2026-12-3", hi: 52, lo: 40, seen: [T0 - 7200, T0 - 600], first: T0 - 7200, ...o }) });
test("S6-F03 protection: the day's saved high and low as the widget writes them are kept: out of order, a few minutes ahead, 200 readings", () => {
  for (const o of [{}, { seen: [T0 - 600, T0 - 7200] }, { seen: [T0 - 7200, T0 + 240] }, { seen: Array.from({ length: 200 }, (_, i) => T0 - 200 * 60 + i * 60), first: T0 - 15 * 3600 }]) assert.match(offline("medium", saved(), DAY3(o)), /52° \/ 40°/, JSON.stringify(o).slice(0, 80));
});
test("S6-F03: times from another day, in the future, or that don't fit each other: the summary starts over, never shown", () => {
  for (const [why, o] of [["a reading from yesterday", { seen: [T0 - 90000, T0 - 600], first: T0 - 90000 }], ["only yesterday's", { seen: [T0 - 90000], first: T0 - 90000 }], ["first from yesterday", { first: T0 - 90000 }], ["first in the future", { first: T0 + 3600 }], ["a reading in the future", { seen: [T0 - 7200, T0 + 3000] }],
    ["one from tomorrow", { seen: [T0 - 7200, T0 + 86400] }], ["first later than a reading", { first: T0 - 600 }], ["first earlier than all of a short list", { first: T0 - 10000 }], ["the same reading twice", { seen: [T0 - 7200, T0 - 7200, T0 - 600] }], ["zero", { seen: [0], first: 0 }], ["negative", { seen: [-5, T0 - 600], first: -5 }], ["more than 200", { seen: Array.from({ length: 201 }, (_, i) => T0 - 201 * 60 + i * 60), first: T0 - 201 * 60 }]]) {
    const t = offline("medium", saved(), DAY3(o)); assert.match(t, /Today hi \/ lo\n—/, why); assert.match(t, /no reading today/, why); assert.match(t, /46°F/, why); assert.doesNotMatch(t, BROKEN, why);
  }
});
test("S6-F03: with a live reading, a bad summary is replaced by one that starts with it; a good one goes on", () => {
  const files = {}, MS = T0 * 1000, fmS = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files, readString: (p) => files[p], writeString: (p, v) => { files[p] = v; } };
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(MS); } static now() { return MS; } }
  const G = loadCore([{ file: "widgets/ranch.js", from: "// ---------- Settings ----------", to: "// ---------- Widget ----------" }], ["hiLo", "dayKey"], { Color: class { static white() { return new this(); } }, config: { runsInWidget: true }, FileManager: { local: () => fmS }, Date: Clock, Keychain: {}, args: { widgetParameter: "" } });
  const F = "/d/tdw-ranch-hilo-101.json", put = (o) => { files[F] = JSON.stringify({ day: G.dayKey(T0), hi: 52, lo: 40, seen: [T0 - 600], first: T0 - 600, ...o }); }, live = { ts: T0 - 60, temp: 46, at: { temp: T0 - 60 } };
  put({ seen: [T0 - 90000], first: T0 - 90000 }); const r = G.hiLo(101, live); assert.deepEqual([r.hi, r.lo, r.n, r.first], [46, 46, 1, T0 - 60]); assert.deepEqual(JSON.parse(files[F]).seen, [T0 - 60]);
  put({}); const g = G.hiLo(101, live); assert.deepEqual([g.hi, g.lo, g.n, g.first], [52, 40, 2, T0 - 600]);
});
