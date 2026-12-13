// ---------- Nearest airport (NOTAM widget) ----------
// "NEAREST" here means the nearest actual airport in the Airport Directory data (every US
// airport with a runway), not the nearest one that reports weather. A small index of airport
// positions is built from that data once and rebuilt when the data is updated. Home bases
// (TDW) still win within 3 nm. No Airport Directory data: the nearest weather-reporting
// airport is used, and the widget says so.
let NEAREST_NOTE = "";
let SEARCH_DONE = false;             // set when the run moves on; a late lookup can't change the airport then
const pick = (id, backup) => { if (!SEARCH_DONE) setStation(id, backup); return !SEARCH_DONE; };
// Stops waiting after s seconds. It does not cancel the request itself (Scriptable can't), so the
// run budget is a best-effort limit: each request also gets a timeout from the time left.
// The timer is cleared when the step finishes first, so it never fires later in the run
const withTimeout = (p, s) => {
  let tm = null;
  return Promise.race([p, new Promise((_, rej) => { tm = Timer.schedule(Math.max(500, s * 1000), false, () => rej(new Error("timeout"))); })])
    .finally(() => { try { if (tm && tm.invalidate) tm.invalidate(); } catch (e) { /* already fired */ } });
};
let LOCATION_WHY = "";   // why the location fix failed, when it did
let LOCATION_FIX = "";   // what to change in Settings, when the cause is a setting
// iOS's reason for no fix, in words, with the Settings change when that's the cause. Location
// Services off for the whole phone, or not allowed for Scriptable (iOS's "denied" error, Core
// Location error 1), or no position yet (error 0); anything else is shown as iOS gave it.
function locationWhy(msg) {
  if (/^timeout$/.test(msg)) return "no fix in 9 s";
  if (/bad fix/.test(msg)) return "invalid position";
  if (/location services (are |is )?(off|disabled)/i.test(msg)) {
    LOCATION_FIX = "Settings › Privacy & Security › Location Services";
    return "Location Services off";
  }
  if (/denied|not (been )?(authori[sz]ed|allowed)|kCLErrorDomain error 1\b/i.test(msg)) {
    LOCATION_FIX = "Settings › Apps › Scriptable › Location";
    return "Location not allowed for Scriptable";
  }
  if (/kCLErrorDomain error 0\b/.test(msg)) return "no GPS fix yet";
  return `iOS: ${msg.replace(/\s+/g, " ").slice(0, 60) || "no reason given"}`;
}
async function resolveNearestAirport() {
  if (!NEAREST) return;
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), "nearest-location.json");
  let loc = null;
  try {
    Location.setAccuracyToThreeKilometers();
    const l = await withTimeout(Location.current(), Math.max(1, Math.min(9, remainingS() - 12)));
    const la = num(l && l.latitude), lo = num(l && l.longitude);
    if (la === null || lo === null || Math.abs(la) > 90 || Math.abs(lo) > 180 || (la === 0 && lo === 0)) throw new Error("bad fix");
    loc = { lat: l.latitude, lon: l.longitude };
    writeJson(fm, cache, { lat: loc.lat, lon: loc.lon, t: Date.now() });
  } catch (e) {
    // Why there's no fix, shown on the widget: iOS's own message (e.g. permission denied), a bad
    // position, or no answer in time
    const msg = String(e && e.message || e || "");
    LOCATION_WHY = locationWhy(msg);
    console.log(`Location: ${msg}`);
    const s = readJson(fm, cache);
    const age = s ? Date.now() - num(s.t) : NaN, la = s ? num(s.lat) : null, lo = s ? num(s.lon) : null;
    if (age >= -300000 && age < 12 * 3600000 && la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
      loc = { lat: la, lon: lo };
      LOCATION_OLD = true;
    }
  }
  if (SEARCH_DONE) return;
  if (!loc) {
    LABEL = "TDW (no GPS)";
    // The Settings path only fits beside the reason on the medium and large widgets
    const small = (config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE) === "small";
    const fix = LOCATION_FIX && !small ? ` · fix: ${LOCATION_FIX}` : "";
    NEAREST_NOTE = LOCATION_FIX ? `${LOCATION_WHY}: showing TDW${fix}` : `No location (${LOCATION_WHY || "unknown"}): showing TDW`;
    return;
  }
  for (const h of HOME_BASES) {
    if (distNm(loc, h) <= 3) {
      if (pick(h.station, null)) { NEAREST_NM = distNm(loc, h); if (LOCATION_OLD) NEAREST_NOTE = `Using last saved location (${LOCATION_WHY || "no GPS fix"})`; }
      return;
    }
  }
  const idx = await airportIndex();
  if (idx && idx.length) {
    let best = null, bd = Infinity;
    for (const [code, la, lo] of idx) { const d = distNm(loc, { lat: la, lon: lo }); if (d < bd) { bd = d; best = code; } }
    if (best) {
      if (!pick(best, null)) return;
      NEAREST_NM = bd;
      if (bd > 3) LABEL += ` ${Math.round(bd)}nm`;
      if (LOCATION_OLD) NEAREST_NOTE = `Using last saved location (${LOCATION_WHY || "no GPS fix"})`;
      return;
    }
  }
  // No airport data: nearest weather-reporting airport, from the same location (no second GPS request)
  // stationsNear (shared code) uses its own 8 s timeout per try, up to 2 tries: only started with room for both
  const mets = remainingS() > 18 ? await stationsNear(loc, "metar") : [];
  if (mets.length && pick(mets[0].id, null)) {
    NEAREST_NM = mets[0].d;
    if (mets[0].d > 3) LABEL += ` ${Math.round(mets[0].d)}nm`;
    NEAREST_NOTE = `Nearest weather-reporting airport (run Airport Directory for all airports)${LOCATION_OLD ? " · last saved location" : ""}`;
  } else if (!SEARCH_DONE) { LABEL = "TDW"; NEAREST_NOTE = "No airport found nearby: showing TDW"; }
}

