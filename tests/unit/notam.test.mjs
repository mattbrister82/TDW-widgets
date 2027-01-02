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

// Review of #149 (Dec 2026): a COMPLETE download whose record for a saved NOTAM had an unreadable end
// date overwrote the saved end date and showed no cached timing. Now: the live record is shown with
// its dates unclear and the last usable timing labelled cached with its age; that timing is carried
// through further unreadable refreshes while no older than MAX_CACHE_HOURS (12 h); a valid live
// update replaces it. The download stays "current" (all pages read).
test("complete NOTAM download with unreadable dates: last usable timing kept across refreshes, then replaced", async () => {
  const H = 3600000, T0 = Date.parse("2026-12-12T18:00:00Z"), files = {};
  let now = T0, answer = null;
  const Clock = class extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files,
    readString: (p) => files[p], writeString: (p, v) => { files[p] = v; } };
  const rec = (start, end, tx = 1) => ({ icaoId: "KTDW", facilityDesignator: "TDW", notamNumber: "12/001", transactionID: tx, status: "Active",
    startDate: start, endDate: end, traditionalMessageFrom4thWord: "RWY 17/35 CLSD" });
  const N = loadCore(["core/airport-lookup.js", `${W}/settings.js`, `${W}/notams.js`, `${W}/text.js`, `${W}/status.js`],
    ["fetchNotams", "notamItems", "timeText"],
    { FileManager: { local: () => fm, iCloud: () => { throw new Error("off"); } }, DateFormatter, Date: Clock,
      args: { widgetParameter: "" }, config: {} },
    { searchNotams: async () => answer });
  const run = async () => { const r = await N.fetchNotams({ id: "KTDW" }); return { r, items: N.notamItems(r.list, now) }; };
  files["/d/notam-KTDW.json"] = JSON.stringify({ v: 2, station: "KTDW", t: T0 - 2 * H, complete: true, total: 1,
    list: [rec("12/12/2026 1200", "12/13/2026 2300")] });
  // 1. Complete answer, garbled end date: current, the live text, the saved timing labelled cached (2 h old)
  answer = { list: [rec("12/12/2026 1200", "garbled", 2)], complete: true, total: 1, why: "" };
  let { r, items } = await run();
  assert.equal(r.state, "current");
  assert.equal(items.length, 1);
  assert.equal(items[0].badDates, true);
  assert.equal(items[0].text, "RWY 17/35 closed");
  assert.match(N.timeText(items[0]), /^dates unclear now · cached 2 h old: until /);
  assert.equal(items[0].cachedTiming.end, Date.parse("2026-12-13T23:00:00Z"));
  // 2. One hour later, garbled again: the same timing, still dated from when it was last readable (3 h)
  now = T0 + H;
  ({ r, items } = await run());
  assert.equal(r.state, "current");
  assert.match(N.timeText(items[0]), /^dates unclear now · cached 3 h old: until /);
  assert.equal(items[0].cachedTiming.end, Date.parse("2026-12-13T23:00:00Z"));
  // ... and offline right after, the saved copy still carries it
  const saved = JSON.parse(files["/d/notam-KTDW.json"]);
  assert.equal(saved.list[0].endDate, "garbled");
  assert.equal(saved.list[0]._cachedTiming.endDate, "12/13/2026 2300");
  const live = answer;
  answer = null;                                            // no answer: the saved copy (state "cached")
  ({ r, items } = await run());
  assert.equal(r.state, "cached");
  assert.match(N.timeText(items[0]), /^dates unclear now · cached 3 h old: until /);
  answer = live;
  // 3. Past MAX_CACHE_HOURS since the timing was readable: no longer shown as cached timing
  now = T0 + 11 * H;
  ({ items } = await run());
  assert.equal(items[0].badDates, true);
  assert.equal(items[0].cachedTiming, null);
  assert.match(N.timeText(items[0]), /^dates unclear: see NOTAM/);
  // 4. A valid update replaces any cached timing (new end date, nothing cached kept with it)
  files["/d/notam-KTDW.json"] = JSON.stringify({ v: 2, station: "KTDW", t: T0, complete: true, total: 1,
    list: [rec("12/12/2026 1200", "garbled", 2)].map((n) => ({ ...n, _cachedTiming: { startDate: "12/12/2026 1200", endDate: "12/13/2026 2300", t: T0 - 2 * H } })) });
  now = T0 + H;
  answer = { list: [rec("12/12/2026 1200", "12/14/2026 0600", 3)], complete: true, total: 1, why: "" };
  ({ r, items } = await run());
  assert.equal(items[0].badDates, false);
  assert.equal(items[0].cachedTiming, null);
  assert.equal(items[0].end, Date.parse("2026-12-14T06:00:00Z"));
  assert.equal(JSON.parse(files["/d/notam-KTDW.json"]).list[0]._cachedTiming, undefined);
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

// Review of #151 (Dec 2026): saved TFR detail files were never deleted, and every one was downloaded
// again every 6 h even when the FAA list showed it unchanged.
const tfrXml = (seq) => `<XNOTAM-Update><noSeqNo>${seq}</noSeqNo><dateIndexYear>2026</dateIndexYear></XNOTAM-Update>`;
function tfrFiles(now) {
  const files = {}, removed = [], asked = [];
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files || p === "/d/notam-tfr",
    createDirectory() {}, readString: (p) => files[p], writeString: (p, v) => { files[p] = v; },
    listContents: (d) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).map((p) => p.slice(d.length + 1)),
    remove: (p) => { removed.push(p); delete files[p]; } };
  class Request { constructor(url) { this.url = url; } async loadString() { asked.push(this.url); return tfrXml(this.url.match(/_(\d+)\.xml/)[1]); } }
  const T = loadCore(["core/airport-lookup.js", "core/with-timeout.js", `${W}/settings.js`, `${W}/tfr.js`], ["fetchTfrs", "loadTfrDetail", "pruneTfrFiles"],
    { config: {}, args: {}, Request, Timer, Date: fixedDate(now), FileManager: { local: () => fm } });
  return { files, removed, asked, fm, T };
}
test("TFR files: those of TFRs no longer listed are deleted; listed ones and other files are kept", async () => {
  const NOW = Date.parse("2026-12-19T18:00:00Z"), { files, removed, fm, T } = tfrFiles(NOW);
  for (const id of ["6_1001", "6_1002", "6_1003"]) { files[`/d/notam-tfr/${id}.xml`] = tfrXml(id.slice(2)); files[`/d/notam-tfr/${id}.xml.json`] = JSON.stringify({ mod: "x", t: NOW }); }
  files["/d/notam-tfr/notes.txt"] = "not ours";
  assert.equal(T.pruneTfrFiles(fm, [{ notam_id: "6/1002" }]), 4);
  assert.deepEqual(removed.sort(), ["/d/notam-tfr/6_1001.xml", "/d/notam-tfr/6_1001.xml.json", "/d/notam-tfr/6_1003.xml", "/d/notam-tfr/6_1003.xml.json"]);
  assert.ok("/d/notam-tfr/6_1002.xml" in files && "/d/notam-tfr/6_1002.xml.json" in files && "/d/notam-tfr/notes.txt" in files);
});
test("TFR files: nothing is deleted when the list is a saved copy (offline)", async () => {
  const NOW = Date.parse("2026-12-19T18:00:00Z"), { files, removed, T } = tfrFiles(NOW);
  files["/d/notam-tfr/6_1001.xml"] = tfrXml(1001); files["/d/notam-tfr/6_1001.xml.json"] = JSON.stringify({ mod: "x", t: NOW });
  // No answer for the list (the Request stand-in has no loadJSON): the saved list is used
  files["/d/notam-tfr-list.json"] = JSON.stringify({ v: 2, t: NOW - 3600000, list: [{ notam_id: "6/2000", mod_date: "12/19/2026 10:00:00" }] });
  const r = await T.fetchTfrs(NOW, { lat: 35, lon: -101 });
  assert.equal(r.cached, true);
  assert.deepEqual(removed, []);
});
test("TFR detail: an unchanged TFR's saved copy is reused for 24 h, and downloaded again when the FAA's change date differs", async () => {
  const NOW = Date.parse("2026-12-19T18:00:00Z"), { files, asked, fm, T } = tfrFiles(NOW);
  const mod = "12/18/2026 10:00:00", modMs = Date.parse("2026-12-18T10:00:00Z");
  const save = (ageH) => { files["/d/notam-tfr/6_1001.xml"] = tfrXml(1001); files["/d/notam-tfr/6_1001.xml.json"] = JSON.stringify({ mod, t: NOW - ageH * 3600000 }); };
  save(7);                                   // older than the old 6 h limit, unchanged: reused
  assert.equal((await T.loadTfrDetail(fm, "6/1001", modMs, mod)).saved, true);
  assert.equal(asked.length, 0);
  save(25);                                  // over a day: downloaded again
  assert.equal((await T.loadTfrDetail(fm, "6/1001", modMs, mod)).saved, false);
  assert.equal(asked.length, 1);
  save(1);                                   // the FAA's change date differs: downloaded again
  assert.equal((await T.loadTfrDetail(fm, "6/1001", modMs + 60000, "12/18/2026 10:01:00")).saved, false);
  assert.equal(asked.length, 2);
});

// Owner, 19 Dec 2026: cached ages in hours and minutes (they had been rounded to the nearest hour)
test("NOTAM ages: hours and minutes, never rounded to the nearest hour", () => {
  const NOW = Date.parse("2026-12-19T18:00:00Z");
  const { ageText } = loadCore(["core/airport-lookup.js", `${W}/settings.js`, `${W}/status.js`], ["ageText"],
    { config: {}, args: {}, Date: fixedDate(NOW), DateFormatter, FileManager });
  const ago = (min) => ageText(NOW - min * 60000);
  assert.deepEqual([5, 59, 60, 149, 151, 720].map(ago), ["5 min old", "59 min old", "1 h old", "2 h 29 min old", "2 h 31 min old", "12 h old"]);
});

// Review of #153: a complete refresh read and validated the saved NOTAM file every time, though it is
// only needed when a live record's dates can't be read. Now it is read only then.
test("complete NOTAM download: the saved copy is read only when a live record needs its timing", async () => {
  const T0 = Date.parse("2026-12-12T18:00:00Z"), files = {};
  let reads = 0, answer = null;
  const Clock = class extends Date { constructor(...a) { if (a.length) super(...a); else super(T0); } static now() { return T0; } };
  const fm = { documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => p in files,
    readString: (p) => { reads++; return files[p]; }, writeString: (p, v) => { files[p] = v; } };
  const rec = (num, end, tx = 1) => ({ icaoId: "KTDW", facilityDesignator: "TDW", notamNumber: num, transactionID: tx, status: "Active",
    startDate: "12/12/2026 1200", endDate: end, traditionalMessageFrom4thWord: "RWY 17/35 CLSD" });
  const N = loadCore(["core/airport-lookup.js", `${W}/settings.js`, `${W}/notams.js`, `${W}/text.js`, `${W}/status.js`], ["fetchNotams"],
    { FileManager: { local: () => fm, iCloud: () => { throw new Error("off"); } }, DateFormatter, Date: Clock, args: { widgetParameter: "" }, config: {} },
    { searchNotams: async () => answer });
  files["/d/notam-KTDW.json"] = JSON.stringify({ v: 2, station: "KTDW", t: T0 - 3600000, complete: true, total: 2,
    list: [rec("12/001", "12/13/2026 2300"), rec("12/002", "12/14/2026 2300")] });
  // Every date readable: nothing read, the new list saved
  answer = { list: [rec("12/001", "12/13/2026 2300", 2), rec("12/002", "12/14/2026 2300", 2)], complete: true, total: 2, why: "" };
  let r = await N.fetchNotams({ id: "KTDW" });
  assert.equal(r.state, "current"); assert.equal(reads, 0, "saved copy not read");
  assert.equal(JSON.parse(files["/d/notam-KTDW.json"]).list[0].transactionID, 2);
  // One unreadable end date: read once, and that NOTAM's own timing kept (not its neighbour's)
  answer = { list: [rec("12/001", "12/13/2026 2300", 3), rec("12/002", "garbled", 3)], complete: true, total: 2, why: "" };
  r = await N.fetchNotams({ id: "KTDW" });
  assert.equal(reads, 1, "read once");
  assert.equal(r.list[0]._cachedTiming, undefined);
  assert.equal(r.list[1]._cachedTiming.endDate, "12/14/2026 2300");
});

// Owner, 19 Dec 2026: the limited-procedure line carried the airport, city and state the widget's
// title already names. Only exact shapes are changed; anything else is shown as the FAA wrote it.
test("limited procedure text: the airport filler dropped, only for the exact shapes", () => {
  const T = loadCore(["core/airport-lookup.js", `${W}/settings.js`, `${W}/notams.js`, `${W}/text.js`], ["procText"],
    { FileManager, DateFormatter, args: { widgetParameter: "" }, config: {} });
  const p = (text, head = "PROCEDURE LIMITED") => T.procText({ head, text });
  assert.equal(p("IAP TULSA INTL, TULSA, OK. VOR/DME RWY 8, AMDT 4B... PROCEDURE NA."), "VOR/DME RWY 8 (AMDT 4B): procedure NA");
  assert.equal(p("IAP RICK HUSBAND AMARILLO INTL, AMARILLO, TX. ILS OR LOC RWY 4, ORIG-A... PROCEDURE NA."), "ILS OR LOC RWY 4 (ORIG-A): procedure NA");
  // Another ending: the filler goes, the rest stays as written
  assert.equal(p("IAP TULSA INTL, TULSA, OK. RNAV (GPS) RWY 18L, AMDT 2... LNAV/VNAV DA 1010/HAT 356 ALL CATS."), "RNAV (GPS) RWY 18L, AMDT 2... LNAV/VNAV DA 1010/HAT 356 ALL CATS.");
  assert.equal(p("ODP TULSA INTL, TULSA, OK. TAKEOFF MINIMUMS AND (OBSTACLE) DEPARTURE PROCEDURES AMDT 5... PROCEDURE NA."), "TAKEOFF MINIMUMS AND (OBSTACLE) DEPARTURE PROCEDURES AMDT 5... PROCEDURE NA.");
  // Not these shapes, or not a procedure item: unchanged
  for (const t of ["STAR TULSA INTL, TULSA, OK. TUL ONE ARRIVAL... PROCEDURE NA.", "IAP VOR/DME RWY 8 PROCEDURE NA.", "VOR/DME RWY 8, AMDT 4B... PROCEDURE NA."]) assert.equal(p(t), t);
  assert.equal(p("IAP TULSA INTL, TULSA, OK. VOR/DME RWY 8, AMDT 4B... PROCEDURE NA.", "OBSTACLE"), "IAP TULSA INTL, TULSA, OK. VOR/DME RWY 8, AMDT 4B... PROCEDURE NA.");
});

// Review of #155 (owner, 20 Dec 2026): an airspace notice's fields are pulled out only when the text
// has exactly the usual shape; anything else gives null and is shown in the FAA's own words.
test("airspace notice fields: only the exact shape; otherwise null", () => {
  const T = loadCore(["core/airport-lookup.js", `${W}/settings.js`, `${W}/notams.js`, `${W}/text.js`], ["airspaceFields"],
    { FileManager, DateFormatter, args: { widgetParameter: "" }, config: {} });
  const f = (t) => { const r = T.airspaceFields(t); return r ? { ...r } : null; };
  // As the widget shows it (WI -> within, DLY -> daily, FT -> ft) and as the FAA writes it
  const want = { what: "UAS", where: "3.2 NM SE of ALB · 1 NM radius", alt: "SFC–400 ft AGL", sched: "daily 1300–2100Z" };
  assert.deepEqual(f("UAS within AN AREA DEFINED AS 1NM RADIUS OF 424353N0734811W (3.2NM SE ALB) SFC-400ft AGL daily 1300-2100"), want);
  assert.deepEqual(f("UAS WI AN AREA DEFINED AS 1NM RADIUS OF 424353N0734811W (3.2NM SE ALB) SFC-400FT AGL DLY 1300-2100"), want);
  // A half-mile radius, MSL altitudes with commas, no schedule
  assert.deepEqual(f("UAS within AN AREA DEFINED AS .5NM RADIUS OF ALB245004 (4NM SW ALB) 500ft AGL-12500ft MSL"),
    { what: "UAS", where: "4 NM SW of ALB · 0.5 NM radius", alt: "500 ft AGL–12,500 ft MSL", sched: "" });
  // Another schedule: kept as written, no "Z" added
  assert.equal(f("PJE within AN AREA DEFINED AS 5NM RADIUS OF ALB (2NM N ALB) SFC-FL180 SR-SS").sched, "SR-SS");
  // Not this shape: no fields (a corridor, no distance from the airport, an altitude that can't be read)
  for (const t of ["AEROBATIC aircraft within AN AREA DEFINED AS TDW090005 to TDW120008 SFC-5000ft",
    "UAS within AN AREA DEFINED AS 1NM RADIUS OF 424353N0734811W SFC-400ft AGL", "UAS within AN AREA DEFINED AS 1NM RADIUS OF X (3NM SE ALB) BLW 400ft", "", null]) assert.equal(f(t), null);
});

// Owner, 20 Dec 2026 (ALB): "MON-FRI 1200-2359" had no "Z" while a daily schedule had one. NOTAM
// times are UTC: day ranges and lists now read the same way.
test("airspace notice schedule: days in plain case, UTC times marked Z", () => {
  const T = loadCore(["core/airport-lookup.js", `${W}/settings.js`, `${W}/notams.js`, `${W}/text.js`], ["airspaceFields"],
    { FileManager, DateFormatter, args: { widgetParameter: "" }, config: {} });
  const s = (sch) => T.airspaceFields(`UAS within AN AREA DEFINED AS 4NM RADIUS OF X (2.3NM SSW SCH) SFC-400ft AGL ${sch}`).sched;
  assert.equal(s("MON-FRI 1200-2359"), "Mon–Fri 1200–2359Z");
  assert.equal(s("SAT SUN 1400-2000"), "Sat, Sun 1400–2000Z");
  assert.equal(s("SAT,SUN 1400-2000"), "Sat, Sun 1400–2000Z");
  assert.equal(s("TUE 0600-0900"), "Tue 0600–0900Z");
  assert.equal(s("daily 1300-2100"), "daily 1300–2100Z");
  for (const t of ["MON-FRI SR-SS", "MON-FRI 1200-2359 EXC HOL", "WKDAYS 1200-2359"]) assert.equal(s(t), t);
});
