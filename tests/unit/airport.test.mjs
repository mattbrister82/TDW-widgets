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
