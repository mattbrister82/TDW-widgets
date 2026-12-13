// TDW NOTAM (Stage 6): the aviationweather.gov User-Agent on its airport-position lookup, and
// withTimeout clearing its timer when the step finishes first.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore, DateFormatter, fixedDate } from "./load-core.mjs";

const W = "widgets/notam.js";
let seen = [], timers = [];
class Request {
  constructor(url) { this.url = url; this.headers = {}; }
  async loadJSON() { seen.push(this); return [{ icaoId: "KQQQ", lat: 35.1, lon: -101.2 }]; }
}
const Timer = { schedule(ms, rep, fn) { const t = { ms, fired: false, cleared: false, h: setTimeout(() => { t.fired = true; fn(); }, ms),
  invalidate() { t.cleared = true; clearTimeout(t.h); } }; timers.push(t); return t; } };
const FileManager = { local: () => ({ documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: () => false }),
  iCloud: () => { throw new Error("off"); } };
const C = loadCore([
  { file: W, from: "// ---------- Airport (the widget's Parameter field) ----------", to: "// ---------- Colors ----------" },
  { file: W, from: "const withTimeout = (p, s) => {", to: "let LOCATION_WHY" },
  { file: W, from: "// ---------- Airport position (NOTAM widget) ----------", to: "// ---------- Source status ----------" },
], ["loadPosition", "withTimeout"], { Request, Timer, FileManager, args: { widgetParameter: "" }, config: {} });

test("airport position lookup sends the aviationweather.gov User-Agent", async () => {
  const p = await C.loadPosition("KQQQ");
  assert.equal(p.src, "FAA airport feed");
  assert.match(seen[0].headers["User-Agent"], /^TDW-Widgets\//);
});
test("withTimeout: a step that finishes first clears its timer; a slow one times out", async () => {
  timers = [];
  assert.equal(await C.withTimeout(Promise.resolve(7), 5), 7);
  assert.equal(timers[0].cleared, true);
  await assert.rejects(C.withTimeout(new Promise(() => {}), 0.01), /timeout/);
  assert.equal(timers[1].fired, true);
});

// Review finding (Dec 2026): during a partial download, a live NOTAM with the same identity but an
// unreadable (nonempty) date hid the saved copy's usable timing. The live record is still shown, and
// the last usable timing is kept with it, labelled as cached.
test("partial NOTAM download: unreadable live dates keep the saved copy's timing, labelled cached", async () => {
  const NOW = Date.parse("2026-12-12T18:00:00Z"), files = {};
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files,
    readString: (p) => files[p], writeString: (p, v) => { files[p] = v; } };
  const rec = (start, end) => ({ icaoId: "KTDW", facilityDesignator: "TDW", notamNumber: "12/001", transactionID: 1, status: "Active",
    startDate: start, endDate: end, traditionalMessageFrom4thWord: "RWY 17/35 CLSD" });
  const N = loadCore(["core/airport.js",
    { file: W, from: "// ---------- Settings ----------", to: "// ---------- Colors ----------" },
    { file: W, from: "// Identity of one record in a download", to: "// ---------- TFRs (tfr.faa.gov) ----------" },
    { file: W, from: "// ---------- Ordering and text ----------", to: "// ---------- Widget ----------" },
    { file: W, from: "const ageText", to: "// \"NOTAMs 8:05 PM\"" }],
    ["fetchNotams", "notamItems", "timeText"],
    { FileManager: { local: () => fm, iCloud: () => { throw new Error("off"); } }, DateFormatter, Date: fixedDate(NOW),
      searchNotams: async () => ({ list: [rec("12/12/2026 1200", "garbled")], complete: false, total: 2, why: "page counts" }),
      args: { widgetParameter: "" }, config: {} });
  files["/d/notam-KTDW.json"] = JSON.stringify({ v: 2, station: "KTDW", t: NOW - 2 * 3600000, complete: true, total: 1,
    list: [rec("12/12/2026 1200", "12/13/2026 2300")] });
  const r = await N.fetchNotams({ id: "KTDW" });
  assert.equal(r.state, "incomplete");
  const items = N.notamItems(r.list, NOW);
  assert.equal(items.length, 1);                           // the live record, not a second copy
  assert.equal(items[0].badDates, true);
  assert.ok(items[0].cachedTiming, "cached timing kept");
  assert.match(N.timeText(items[0]), /^dates unclear now · cached 2 h old: until /);
});
