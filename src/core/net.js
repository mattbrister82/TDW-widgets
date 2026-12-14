// Sends the User-Agent aviationweather.gov asks for (AWC_AGENT, in core/airport.js). It answers a
// valid request with no data with HTTP 204 and no body (no TAF or recent METAR right now), and allows
// about 100 requests a minute (more: HTTP 429). Returns { list } (204: an empty list) or { fail: kind }.
async function awcList(url) {
  const req = new Request(url);
  req.timeoutInterval = NET_TIMEOUT();
  req.headers = { "User-Agent": AWC_AGENT, Accept: "application/json" };
  let body;
  try { body = await req.load(); } catch (e) { return { fail: /timed? ?out/i.test(String(e && e.message || e)) ? "timeout" : "net" }; }
  const st = num(req.response && req.response.statusCode);
  if (st === 204) return { list: [] };
  if (st === 429) return { fail: "rate" };
  if (st === null || st < 200 || st > 299) return { fail: "http", status: st };
  try {
    const data = JSON.parse(body && typeof body.toRawString === "function" ? body.toRawString() : "");
    return Array.isArray(data) ? { list: data } : { fail: "bad" };
  } catch (e) { return { fail: "bad" }; }   // empty or broken 200 reply: unreadable, never "no data"
}
// Fresh reports shared between the widgets on this device (owner, 13 Dec 2026): after a METAR or
// TAF download, each station's reports are saved in "TDW Shared Weather" (this device only), and
// another widget asking for the same station within SHARED_WX_MIN minutes uses that copy instead of
// downloading again. Optional: with no copy (a widget installed alone, or the first to refresh) the
// widget downloads as before. A copy is used only when it is this kind and station, saved less than
// SHARED_WX_MIN minutes ago (never in the future), readable, and holds only that station's reports;
// each widget then checks the reports exactly as if it had just downloaded them.
// A copy's age counts from when its request started (t). A newer report is never replaced by an older
// one (review, 13 Dec 2026: a slow request finishing late had overwritten a newer copy): the copy is
// replaced only when the new answer's newest report is newer, or as new and from a later request.
const SHARED_WX_MIN = 5;
const SHARED_WX_V = 2;
// The newest report time in a list (ms): METAR obsTime (s) or reportTime, TAF issueTime; -Infinity if none
function newestReportMs(list) {
  let best = -Infinity;
  for (const x of list || []) {
    if (!x || typeof x !== "object") continue;
    const o = num(x.obsTime), t = o !== null && o > 0 ? o * 1000 : Date.parse(x.issueTime || x.reportTime || "");
    if (Number.isFinite(t) && t > best) best = t;
  }
  return best;
}
function sharedWxPath(kind, id) {
  const fm = FileManager.local(), dir = fm.joinPath(fm.documentsDirectory(), "TDW Shared Weather");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* sharing is optional */ }
  return fm.joinPath(dir, `${kind}-${String(id).replace(/[^A-Z0-9]/g, "_")}.json`);
}
function sharedWxGet(kind, id) {
  try {
    const c = readJson(FileManager.local(), sharedWxPath(kind, id));
    const age = c ? Date.now() - num(c.t) : NaN;
    if (!c || c.v !== SHARED_WX_V || c.kind !== kind || c.id !== id || !(age >= 0 && age < SHARED_WX_MIN * 60000) || !Array.isArray(c.list) ||
        !c.list.every((x) => x && typeof x === "object" && String(x.icaoId || "").toUpperCase() === id)) return null;
    console.log(`${kind} ${id}: shared copy from another widget, ${Math.round(age / 1000)} s old`);
    return { list: c.list, shared: true };
  } catch (e) { return null; }
}
// started: when this answer's request was sent (ms)
function sharedWxPut(kind, ids, list, started) {
  if (typeof RUN_DONE !== "undefined" && RUN_DONE) return;            // a late answer never overwrites a newer copy
  for (const id of ids) {
    try {
      const mine = list.filter((x) => x && typeof x === "object" && String(x.icaoId || "").toUpperCase() === id);
      const path = sharedWxPath(kind, id), newest = newestReportMs(mine);
      const old = readJson(FileManager.local(), path);
      if (old && old.v === SHARED_WX_V && old.kind === kind && old.id === id && Array.isArray(old.list)) {
        const oldNewest = newestReportMs(old.list), oldT = num(old.t);
        // An older report, or the same one from an earlier request: the copy already there is kept
        if (newest < oldNewest || (newest === oldNewest && oldT !== null && oldT >= started)) continue;
      }
      writeJson(FileManager.local(), path, { v: SHARED_WX_V, kind, id, t: started, list: mine });
    } catch (e) { /* sharing is optional */ }
  }
}

// One request for an airport and its backup (owner, 13 Dec 2026): the first ask for this airport's
// METAR or TAF also asks for the backup ("ids=KTDW,KAMA"), and the answer is kept for this run, so
// asking for the backup later costs nothing. Each widget still picks out each station's own reports.
// A failed combined request isn't reused for the backup: it gets its own request when asked.
// fresh: a separate request now, never the kept one or a shared copy (a second try at the same time
// on a slow connection).
const AWC_RUN = {};
function awcStations(kind, id, backup, fresh = false) {
  const url = (ids) => `https://aviationweather.gov/api/data/${kind}?ids=${ids.join(",")}&format=json`;
  if (fresh) return awcList(url([id]));
  const k = (x) => `${kind}:${x}`;
  if (AWC_RUN[k(id)]) return AWC_RUN[k(id)];
  // Another widget's fresh copy (see above), station by station
  const own = sharedWxGet(kind, id);
  if (own) { AWC_RUN[k(id)] = Promise.resolve(own); return AWC_RUN[k(id)]; }
  const ids = backup && backup !== id && !AWC_RUN[k(backup)] && !sharedWxGet(kind, backup) ? [id, backup] : [id];
  const started = Date.now();
  const p = awcList(url(ids));
  for (const x of ids) if (!AWC_RUN[k(x)]) AWC_RUN[k(x)] = p;
  p.then((r) => {
    if (r.fail) { for (const x of ids) if (x !== id && AWC_RUN[k(x)] === p) delete AWC_RUN[k(x)]; return; }
    sharedWxPut(kind, ids, r.list, started);
  });
  return p;
}
