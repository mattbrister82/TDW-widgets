// TDW NOTAM (Stage 6): the aviationweather.gov User-Agent on its airport-position lookup, and
// withTimeout clearing its timer when the step finishes first.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore, DateFormatter, fixedDate } from "./load-core.mjs";

const W = "widgets/notam";   // NOTAM's section files (widgets/notam.js includes them)
let seen = [], timers = [];
class Request {
  constructor(url) { this.url = url; this.headers = {}; }
  async loadJSON() { seen.push(this); return [{ icaoId: "KQQQ", lat: 35.1, lon: -101.2 }]; }
}
const Timer = { schedule(ms, rep, fn) { const t = { ms, fired: false, cleared: false, h: setTimeout(() => { t.fired = true; fn(); }, ms),
  invalidate() { t.cleared = true; clearTimeout(t.h); } }; timers.push(t); return t; } };
const FileManager = { local: () => ({ documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: () => false }),
  iCloud: () => { throw new Error("off"); } };
const C = loadCore(["core/airport-lookup.js", `${W}/settings.js`, `${W}/nearest.js`, `${W}/position.js`],
  ["loadPosition", "withTimeout"], { Request, Timer, FileManager, args: { widgetParameter: "" }, config: {} });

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
  const N = loadCore(["core/airport-lookup.js", `${W}/settings.js`, `${W}/notams.js`, `${W}/text.js`, `${W}/status.js`],
    ["fetchNotams", "notamItems", "timeText"],
    { FileManager: { local: () => fm, iCloud: () => { throw new Error("off"); } }, DateFormatter, Date: fixedDate(NOW),
      args: { widgetParameter: "" }, config: {} },
    { searchNotams: async () => ({ list: [rec("12/12/2026 1200", "garbled")], complete: false, total: 2, why: "page counts" }) });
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

// iPad check (13 Dec 2026, KCOS): a Peterson SFB taxiway NOTAM was headed "RUNWAY CLOSED". A
// runway named only as the end of a closed taxiway segment is a taxiway closure; a runway closed in
// its own sentence still counts as a runway closure.
const K = loadCore([`${W}/settings.js`, `${W}/notams.js`], ["classify"], { config: {} });
test("runway named as the end of a taxiway segment: taxiway closed, not runway closed", () => {
  const c = (t, kw = "TWY") => K.classify({ keyword: kw, traditionalMessageFrom4thWord: t });
  assert.equal(c("PETERSON SPACE FORCE BASE: MIL TAXIWAY BETWEEN TAXIWAY C AND RWY 17L/35R CLSD").head, "TAXIWAY CLOSED");
  assert.equal(c("TWY C BTN TWY D AND RWY 17L/35R CLSD").head, "TAXIWAY CLOSED");
  assert.equal(c("TWY C BTN TWY D AND RWY 17L/35R CLSD").sev, "orange");
  assert.equal(c("RWY 17L/35R CLSD", "RWY").head, "RUNWAY CLOSED");
  assert.match(c("TWY C BTN TWY D AND TWY E CLSD. RWY 17L/35R CLSD", "RWY").head, /^RUNWAY CLOSED/);
  assert.equal(c("PETERSON SPACE FORCE BASE: RWY 13/31 CLSD", "RWY").head, "RUNWAY CLOSED");
});

// Review of #138: sorting the TFR queue checked the same saved files again and again. Each entry's
// file is checked once; saved ones still go first, each group in the list's own order
test("TFR queue: each saved-file check done once; saved first, list order kept", async () => {
  const exists = [], order = [];
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`,
    fileExists: (p) => { exists.push(p); return /(B|D)\.xml\.json$/.test(p); } };
  const T = loadCore(["core/airport-lookup.js", `${W}/settings.js`, `${W}/tfr.js`], ["fetchTfrs"],
    { config: {}, args: {}, FileManager: { local: () => fm } },
    { tfrList: async () => ({ list: ["A", "B", "C", "D", "E"].map((id) => ({ notam_id: id, mod_date: "" })), t: Date.now() }),
      loadTfrDetail: async (_fm, id) => { order.push(id); throw new Error("not needed"); } });
  await T.fetchTfrs(Date.now(), { lat: 35, lon: -101 });
  assert.equal(exists.filter((p) => /\.xml\.json$/.test(p)).length, 5, "one check per entry");
  assert.deepEqual(order.slice(0, 5), ["B", "D", "A", "C", "E"]);
});
