// Airport lookups in src/core/airport.js (Stage 5): the aviationweather.gov User-Agent, the TAF
// station search keeping only TAFs still valid, and a saved airport record used only when usable.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore, fixedDate } from "./load-core.mjs";

const NOW = Date.UTC(2026, 11, 4, 18);
let answer = () => ({ status: 200, body: "[]" }), seen = [];
class Request {
  constructor(url) { this.url = url; this.headers = {}; this.response = null; }
  async _get() { seen.push(this); const a = answer(this.url); this.response = { statusCode: a.status }; return a.body; }
  async loadJSON() { return JSON.parse(await this._get()); }
  async loadString() { return this._get(); }
}
// FileManager stand-in: an in-memory folder (no iCloud, no Airport Directory data)
const files = {};
const fmLocal = {
  documentsDirectory: () => "/docs", joinPath: (a, b) => `${a}/${b}`,
  fileExists: (p) => p in files, readString: (p) => files[p], writeString: (p, s) => { files[p] = s; },
  modificationDate: () => new Date(NOW), isFileStoredIniCloud: () => false, isFileDownloaded: () => true,
};
const FileManager = { local: () => fmLocal, iCloud: () => { throw new Error("iCloud off"); } };
// Scriptable's Timer (the iCloud wait in loadSite)
const Timer = { schedule(ms, repeats, fn) { const h = setTimeout(fn, ms); return { invalidate() { clearTimeout(h); } }; } };
const load = (param) => loadCore(["core/airport.js"], ["stationsNear", "loadSite"],
  { Request, FileManager, Date: fixedDate(NOW), args: { widgetParameter: param }, config: {}, Timer });

test("airport and station searches send the aviationweather.gov User-Agent", async () => {
  const C = load("KXYZ");
  seen = []; answer = () => ({ status: 200, body: "[]" });
  await C.stationsNear({ lat: 35, lon: -101 }, "metar");
  await C.loadSite();
  const awc = seen.filter((r) => r.url.startsWith("https://aviationweather.gov/"));
  assert.ok(awc.length >= 2);
  for (const r of awc) assert.match(r.headers["User-Agent"], /^TDW-Widgets\//);
});

test("TAF search: a TAF that has already ended is not a backup", async () => {
  const C = load("KXYZ");
  const s = NOW / 1000;
  answer = () => ({ status: 200, body: JSON.stringify([
    { icaoId: "KOLD", lat: 35.01, lon: -101, validTimeTo: s - 600 },
    { icaoId: "KNEW", lat: 35.2, lon: -101, validTimeTo: s + 6 * 3600 },
  ]) });
  const list = await C.stationsNear({ lat: 35, lon: -101 }, "taf");
  assert.deepEqual(list.map((x) => x.id), ["KNEW"]);
});

test("a saved airport record with no runway list is not used; the online record replaces it", async () => {
  files["/docs/airport-KQQQ.json"] = JSON.stringify({ icaoId: "KQQQ", lat: 35, lon: -101, _fetchedAt: NOW - 3600e3 });
  const C = load("KQQQ");
  seen = [];
  answer = () => ({ status: 200, body: JSON.stringify([{ icaoId: "KQQQ", lat: 35, lon: -101, elev: 1000, magdec: "7E",
    runways: [{ id: "17/35", dimension: "5000x75", surface: "A" }] }]) });
  await C.loadSite();
  assert.ok(seen.some((r) => r.url.includes("/airport?ids=KQQQ")), "asked online");
  assert.ok(Array.isArray(JSON.parse(files["/docs/airport-KQQQ.json"]).runways), "good record saved");
});

// Automatic backup re-check (owner, 16 Dec 2026): END (59 nm) had stuck for 30 days as OKC's backup
// while Tinker (11 nm) was reporting again. A backup over 15 nm away is looked for again every hour.
const OKC = { icaoId: "KOKC", lat: 35.393, lon: -97.601, elev: 395, magdec: "4E", runways: [{ id: "17L/35R", dimension: "9800x150", surface: "C" }] };
const rpt = (id, lat, lon) => ({ icaoId: id, lat, lon, obsTime: NOW / 1000 - 1800, wspd: 14 });
const TIK = rpt("KTIK", 35.415, -97.386), END = rpt("KEND", 36.339, -97.917);
const backupWorld = (near) => (url) => url.includes("/airport?") ? { status: 200, body: JSON.stringify([OKC]) }
  : url.includes("/metar?bbox") ? { status: 200, body: JSON.stringify(near) } : { status: 200, body: "[]" };
const loadB = () => loadCore(["core/airport.js"], ["nearestWith", "loadSite"],
  { Request, FileManager, Date: fixedDate(NOW), args: { widgetParameter: "OKC" }, config: {}, Timer });
const P = "/docs/wx-near-KOKC-metar.json";

test("a far automatic backup is replaced by a closer reporting airport after an hour", async () => {
  files[P] = JSON.stringify({ id: "KEND", nm: 59, for: "KOKC", selectedAt: NOW - 2 * 3600e3 });
  answer = backupWorld([END, TIK]);
  const C = loadB(); await C.loadSite();
  assert.equal(await C.nearestWith("metar"), "KTIK");
  assert.equal(JSON.parse(files[P]).id, "KTIK");
});

test("a far backup checked within the hour is kept without asking again", async () => {
  files[P] = JSON.stringify({ id: "KEND", nm: 59, for: "KOKC", selectedAt: NOW - 30 * 60e3 });
  answer = backupWorld([END, TIK]);
  const C = loadB(); await C.loadSite();
  seen = [];
  assert.equal(await C.nearestWith("metar"), "KEND");
  assert.ok(!seen.some((r) => r.url.includes("bbox")), "not looked for again");
});

test("a far backup with nothing closer stays, and isn't looked for again for an hour", async () => {
  files[P] = JSON.stringify({ id: "KEND", nm: 59, for: "KOKC", selectedAt: NOW - 2 * 3600e3 });
  answer = backupWorld([END]);
  const C = loadB(); await C.loadSite();
  assert.equal(await C.nearestWith("metar"), "KEND");
  const f = JSON.parse(files[P]);
  assert.equal(f.checkedAt, NOW);
  assert.equal(f.selectedAt, NOW - 2 * 3600e3, "30-day age still counts from when it was picked");
  seen = [];
  assert.equal(await C.nearestWith("metar"), "KEND");
  assert.ok(!seen.some((r) => r.url.includes("bbox")));
});

test("a close automatic backup keeps its 30 days", async () => {
  files[P] = JSON.stringify({ id: "KTIK", nm: 11, for: "KOKC", selectedAt: NOW - 2 * 86400e3 });
  answer = backupWorld([TIK]);
  const C = loadB(); await C.loadSite();
  seen = [];
  assert.equal(await C.nearestWith("metar"), "KTIK");
  assert.ok(!seen.some((r) => r.url.includes("bbox")));
});

// ---------- Device checks of #169 (owner, 27 Dec 2026) ----------
test("3-letter US codes: a K added, or the airport's own ICAO code (OME is PAOM), or none when it has none", () => {
  const C = loadCore(["core/airport.js"], ["stationCode", "NOT_K", "PARAM_CODES"], { Request, FileManager, Date: fixedDate(NOW), args: { widgetParameter: "ome lbb 3200" }, config: {}, Timer });
  assert.deepEqual([...C.PARAM_CODES], ["PAOM", "KLBB"]);
  const want = { LBB: "KLBB", TDW: "KTDW", OME: "PAOM", ANC: "PANC", FAI: "PAFA", HNL: "PHNL", LIH: "PHLI", PAK: "PHPA", SJU: "TJSJ", STT: "TIST", GSN: "PGSN", CKU: "CKU", KLBB: "KLBB", PAOM: "PAOM", F21: "F21", T82: "T82" };
  for (const [c, id] of Object.entries(want)) assert.equal(C.stationCode(c), id, c);
  // The list's form: 5 letters each (3 with no ICAO code), each FAA code once, and never a K code
  const seen = new Set();
  for (const [p, list] of Object.entries(C.NOT_K)) for (const e of list.split(" ")) {
    assert.match(e, p ? /^[A-Z]{5}$/ : /^[A-Z]{3}$/, e); assert.ok(p === "" || /^[A-JL-Z][A-Z]$/.test(p), p);
    assert.ok(!seen.has(e.slice(0, 3)), e); seen.add(e.slice(0, 3));
  }
  assert.equal(seen.size, 273);   // 272, and MYK (S204-F04)
});
