// ---------- Downloads ----------
const SOURCES = {};          // name -> "live" | "reused" (recent saved copy, not downloaded) | "cached" (download failed) | "failed"
const SOURCE_AGE = {};       // name -> age (ms) of the saved copy used
// name -> why a download didn't give data, in a few words (owner, 16 Dec 2026: "didn't load" alone
// didn't say whether it timed out or was refused): "timed out", "HTTP 503", "no connection" ...
const SOURCE_WHY = {};
function failWhy(e) {
  const s = String((e && e.message) || e || "");
  return /timed? ?out/i.test(s) ? "timed out" : /^HTTP \d+/.test(s) ? s.match(/^HTTP \d+/)[0]
    : /no time/i.test(s) ? "out of time" : /offline|not connected|network connection/i.test(s) ? "no connection"
    : /empty reply/i.test(s) ? "empty reply" : /JSON|Unexpected|parse/i.test(s) ? "unreadable reply"
    : /budget/i.test(s) ? "next refresh" : "";
}
function cachePath(name) {
  const fm = FileManager.local();
  const dir = fm.joinPath(fm.documentsDirectory(), "route-cache");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* optional */ }
  return fm.joinPath(dir, `${name}.json`);
}
// A download with a saved copy: live if it answers and passes the check, else the saved copy
// (up to maxH hours old, marked cached), else null
// freshH: a saved copy this new is used without downloading again (data that only changes every
// few hours: guidance, airport positions), so refreshes don't spend the run's time on it
// freshOk (optional): a stricter check for reusing a recent copy without asking (the model forecast:
// it must still reach as far as this run needs). A copy that passes ok but not freshOk is still the
// fallback when the download fails, and its gaps are then said where they fall.
async function withCache(name, key, maxH, load, ok, freshH = 0, freshOk = ok) {
  const fm = FileManager.local();
  const path = cachePath(name);
  if (freshH > 0) {
    const c0 = readJson(fm, path), a0 = c0 ? Date.now() - num(c0.t) : NaN;
    // A recent saved copy reused (guidance runs, airport positions): "reused", never "live"
    if (c0 && c0.key === key && a0 >= 0 && a0 < freshH * 3600000 && ok(c0.d) && freshOk(c0.d)) { if (!RUN_DONE) { SOURCES[name] = "reused"; SOURCE_AGE[name] = a0; } return c0.d; }
  }
  const started = Date.now();
  try {
    const d = await load();
    if (!ok(d)) { if (!RUN_DONE) SOURCE_WHY[name] = "incomplete answer"; }
    else {
      // Saved unless the run has finished, or another run (widget and app at once) saved a newer copy
      // since this download started
      if (!RUN_DONE) { const cur = readJson(fm, path); if (!(cur && num(cur.t) > started)) writeJson(fm, path, { key, t: Date.now(), d }); }
      if (!RUN_DONE) SOURCES[name] = "live";
      return d;
    }
  } catch (e) { console.log(`${name}: ${e}`); if (!RUN_DONE) SOURCE_WHY[name] = failWhy(e); }
  const c = readJson(fm, path);
  const age = c ? Date.now() - num(c.t) : NaN;
  if (c && c.key === key && age >= 0 && age < maxH * 3600000 && ok(c.d)) { if (!RUN_DONE) { SOURCES[name] = "cached"; SOURCE_AGE[name] = age; } return c.d; }
  if (!RUN_DONE) SOURCES[name] = "failed";
  return null;
}
// Open-Meteo's free service allows 10,000 calls a day, 5,000 an hour and 600 a minute, shared by every
// device on the same connection, and weighs each request (each location, and each 10 variables,
// counts). After it answers HTTP 429 (limit reached), nothing more is asked of it for a while (by the
// limit hit: see getJSON; owner, 10 Dec 2026): saved copies are used, and the widget says the limit was reached and when it
// asks again. OM_LIMIT: { until, reason } while backing off.
const OM_BLOCK_MIN = 60;
let OM_LIMIT = null;
const omFile = () => cachePath("openmeteo-limit");
function omBlocked() {
  const b = readJson(FileManager.local(), omFile()), u = b ? num(b.until) : null;
  // A time further ahead than the back-off itself (clock changed) is not trusted
  return u !== null && u > Date.now() && u <= Date.now() + 25 * 3600000 ? { until: u, reason: String(b.reason || "") } : null;
}
// "daily", "hourly", "per-minute" from Open-Meteo's own reason, else ""
const omKind = (r) => (/daily/i.test(r) ? "daily" : /hourly/i.test(r) ? "hourly" : /minut/i.test(r) ? "per-minute" : "");
// Open-Meteo's weight for a request, as it counts calls: each location is a call, and more than 10
// variables or more than 2 weeks count as more (61 variables at 16 points: ~98 calls)
function omWeight(url) {
  // Read from the text (Scriptable has no URL object)
  const q = (k) => { const m = String(url).match(new RegExp(`[?&]${k}=([^&]*)`)); return m ? decodeURIComponent(m[1]) : ""; };
  const locs = q("latitude").split(",").filter(Boolean).length || 1;
  const vars = q("hourly").split(",").filter(Boolean).length;
  const days = (num(q("forecast_hours")) || 0) / 24;
  return locs * Math.max(1, vars / 10) * Math.max(1, days / 14);
}
// Per-minute budget (owner, 16 Dec 2026: a new route, ELP to SNL, asked ~520 calls at once, close to
// the 600-a-minute limit shared by every device on the connection, and the limit was hit). What this
// device asked in the last minute is kept in a file (all widgets on it); a request that would take it
// past OM_MINUTE_BUDGET isn't asked this run: its saved copy is used, or it's asked next refresh.
// Requests reserve in the order they start (Route: model, then route-line terrain, then the side
// samples), so the side samples wait first. Terrain is saved for a year once complete, so a new
// route settles within a refresh or two and later runs ask only for the model (~100 an hour).
const OM_MINUTE_BUDGET = 400;
const omUsedFile = () => cachePath("openmeteo-used");
function omReserve(w) {
  const fm = FileManager.local(), now = Date.now();
  const log = (readJson(fm, omUsedFile()) || []).filter((x) => x && num(x.t) !== null && now - x.t >= 0 && now - x.t < 60000);
  const used = log.reduce((s, x) => s + (num(x.w) || 0), 0);
  if (used + w > OM_MINUTE_BUDGET) return false;
  log.push({ t: now, w: Math.round(w * 10) / 10 });
  if (!RUN_DONE) writeJson(fm, omUsedFile(), log);
  return true;
}

// tmo: a shorter limit for this request (seconds), for downloads done one after another
async function getJSON(url, tmo) {
  if (!NET_OK()) throw new Error("no time");
  const om = /^https:\/\/api\.open-meteo\.com\//.test(url);
  if (om) { const b = omBlocked(); if (b) { OM_LIMIT = b; throw new Error("Open-Meteo limit reached: not asked"); } }
  if (om && !omReserve(omWeight(url))) throw new Error("held: Open-Meteo per-minute budget");
  const req = new Request(url);
  req.timeoutInterval = tmo ? Math.min(tmo, NET_TIMEOUT()) : NET_TIMEOUT();
  // aviationweather.gov asks for a custom user agent (requests without one can be filtered out): the
  // shared one (AWC_AGENT, core/airport-lookup.js), as every TDW widget sends (review, 16 Dec 2026)
  req.headers = { "User-Agent": AWC_AGENT };
  const text = await req.loadString();
  const code = req.response && num(req.response.statusCode);
  if (om && code === 429) {
    let reason = "";
    try { const j = JSON.parse(text); reason = String((j && j.reason) || "").slice(0, 120); } catch (e) { /* no reason given */ }
    // How long, by the limit hit (owner, 10 Dec 2026): per-minute 2 min, hourly 60 min, daily until the
    // daily count resets (0:00 UTC), unknown 60 min
    const kind = omKind(reason), now = Date.now(), d = new Date(now);
    const until = kind === "per-minute" ? now + 2 * 60000 : kind === "daily"
      ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) : now + OM_BLOCK_MIN * 60000;
    OM_LIMIT = { until, reason };
    if (!RUN_DONE) writeJson(FileManager.local(), omFile(), { ...OM_LIMIT, t: Date.now() });
    throw new Error(`HTTP 429${reason ? ` (${reason})` : ""}`);
  }
  if (code !== null && code >= 400) throw new Error(`HTTP ${code}`);
  // "Nothing to report" is HTTP 204 (aviationweather.gov: a valid request with no data): an answer, an
  // empty list. Any other reply must be JSON (review of #125, Dec 2026): a blank HTTP 200 had been
  // read as an empty list, i.e. as "no CWAs", when nothing was actually said
  if (code === 204) return [];
  if (!String(text || "").trim()) throw new Error(`empty reply (HTTP ${code ?? "?"})`);
  return JSON.parse(text);
}

// Terrain along the route (Open-Meteo elevation, 90 m model, meters): feet MSL
// Asked for 100 points at a time (Open-Meteo's elevation API takes a list per request), all requests
// at once. A point it doesn't return stays null (unknown), never 0. A request that fails leaves only
// its own points unknown: the others are kept (used for this run, not saved), and a complete saved
// copy is preferred when there is one. name: the cache ("terrain" = the route line, as in #104, so
// its saved copies are still used; "terrain-side" = the corridor samples).
// Terrain doesn't change: a complete saved copy for the same route and points is always used without
// asking again (one file per route, so several Route widgets don't replace each other's). Complete
// means every point has a valid elevation (review, 13 Dec 2026: a reply with fewer elevations than
// asked for had been padded with unknowns and saved for a year). A reply that is short, or has a
// value that can't be read, is used for this run only, not saved, and asked for again next refresh.
const keyHash = (k) => { let h = 5381; for (let i = 0; i < k.length; i++) h = ((h * 33) ^ k.charCodeAt(i)) >>> 0; return h.toString(36); };
async function loadTerrain(pts, key, base = "terrain") {
  let partial = null, held = 0;
  const name = `${base}-${keyHash(key)}`;
  // Each complete, valid batch of 100 is also saved on its own (review of #138: with the 4th of 4
  // batches held, the first 3 were used once and then asked for again). Kept by the batch's own
  // coordinates, so a saved batch is only ever used for exactly those points; the next refresh asks
  // only for the missing batches. The whole line counts as complete (and is saved as before) only
  // when every batch is in; until then it stays incomplete, and is said so.
  const partsPath = cachePath(`${name}-parts`);
  const elev = (v) => { const m = num(v); return m === null || m < -460 || m > 9000 ? null : Math.round(m * 3.28084); };
  // Elevations in feet within the same limits as elev's, for a saved copy too (ROUTE-004, Dec 2026: a
  // damaged one with -99,999 ft had been used as it was): refused, asked for again, else unknown
  const ftOk = (v) => Number.isFinite(v) && v >= -1510 && v <= 29530;
  const whole = (a) => Array.isArray(a) && a.length === pts.length && a.every(ftOk);
  const d = await withCache(name, key, 24 * 365, async () => {
    const fm = FileManager.local();
    const chunks = [];
    for (let i = 0; i < pts.length; i += 100) chunks.push(pts.slice(i, i + 100));
    const qs = chunks.map((c) => `latitude=${c.map((p) => p.lat.toFixed(4)).join(",")}&longitude=${c.map((p) => p.lon.toFixed(4)).join(",")}`);
    const saved0 = readJson(fm, partsPath);
    const saved = saved0 && saved0.key === key && saved0.parts && typeof saved0.parts === "object" ? saved0.parts : {};
    // A saved batch: same coordinates, one valid elevation (feet) per point
    const fromSaved = (ci) => { const b = saved[qs[ci]]; return Array.isArray(b) && b.length === chunks[ci].length && b.every(ftOk) ? b : null; };
    const have = chunks.map((_, ci) => fromSaved(ci));
    const res = await Promise.all(chunks.map((c, ci) => (have[ci] ? Promise.resolve(null) : getJSON(`https://api.open-meteo.com/v1/elevation?${qs[ci]}`)
      .then((j) => (j && Array.isArray(j.elevation) ? j.elevation : null), (e) => { console.log(`${name}: ${e}`); if (/budget/.test(String(e))) held++; return null; }))));
    // Newly complete batches saved (unless the run has finished)
    const fresh = {};
    res.forEach((e, ci) => { if (!have[ci] && e && e.length === chunks[ci].length && e.every((v) => elev(v) !== null)) fresh[qs[ci]] = e.map(elev); });
    const keep = {};
    qs.forEach((q, ci) => { if (have[ci]) keep[q] = have[ci]; else if (fresh[q]) keep[q] = fresh[q]; });
    // Saved whenever a batch came in, also when that completes the line (review of #153): the whole
    // line is saved after this returns, and if that save fails these batches are what the next refresh
    // has. Removed below, once the whole line is confirmed saved.
    if (Object.keys(fresh).length && !RUN_DONE) writeJson(fm, partsPath, { key, parts: keep });
    const out = [];
    res.forEach((e, ci) => chunks[ci].forEach((_, k) => out.push(have[ci] ? have[ci][k] : e ? elev(e[k]) : null)));
    if (have.some(Boolean)) res.forEach((e, ci) => { if (have[ci]) res[ci] = have[ci]; });   // counted as answered below
    const failed = res.filter((e) => e === null).length;
    // A reply with the wrong number of elevations, or any it can't read: incomplete
    const short = res.filter((e, ci) => e !== null && !have[ci] && (e.length !== chunks[ci].length || e.some((v) => elev(v) === null))).length;
    if (failed || short) {
      partial = out;
      throw new Error(`${failed ? `${failed} of ${res.length} requests failed${held === failed ? " (held: per-minute budget)" : ""}` : ""}${failed && short ? "; " : ""}${short ? `${short} incomplete` : ""}`);
    }
    return out;
  }, whole, 24 * 365);
  // The saved batches go only once the whole line is confirmed saved (review of #153: they were
  // removed before the whole line was written, so a failed write left neither; the elevations are
  // still used for this run either way)
  if (d && !RUN_DONE) {
    try {
      const fm = FileManager.local();
      if (fm.fileExists(partsPath)) { const c = readJson(fm, cachePath(name)); if (c && c.key === key && whole(c.d)) fm.remove(partsPath); }
    } catch (e) { /* stays: used again next refresh */ }
  }
  if (base !== "terrain" && !RUN_DONE) delete SOURCES[name];   // side samples: unknown ones are counted, not listed
  if (d) return d;
  // Nothing saved for this route: the points that did come in (the unknown ones are counted and said)
  if (partial && partial.some((v) => v !== null)) { if (!RUN_DONE) delete SOURCES[name]; return partial; }
  return null;
}

const MODEL_COPIES = 6;
// Review of #124 (Dec 2026): each copy's age comes from the file's modification time (no forecast
// is read and parsed just to find it; a copy whose time can't be read is parsed as before), and the
// cleanup runs after this route's copy is written, so at most MODEL_COPIES are left. current: this
// route's file name, never removed by its own run.
function pruneModelCopies(current) {
  try {
    const fm = FileManager.local(), dir = fm.joinPath(fm.documentsDirectory(), "route-cache");
    if (!fm.fileExists(dir)) return;
    const old = fm.joinPath(dir, "model.json");                       // before December 2026: one file for all routes
    if (fm.fileExists(old)) fm.remove(old);
    const timeOf = (p) => {
      try { const d = fm.modificationDate(p), t = d ? d.getTime() : NaN; if (Number.isFinite(t)) return t; } catch (e) { /* below */ }
      const c = readJson(fm, p); return c ? num(c.t) : null;
    };
    const list = fm.listContents(dir).filter((n) => /^model-[0-9a-z]+\.json$/.test(n))
      .map((n) => { const p = fm.joinPath(dir, n); return { n, p, t: timeOf(p) }; });
    const now = Date.now();
    const fresh = (x) => x.t !== null && now - x.t >= -60000 && now - x.t < ROUTE_CACHE_HOURS * 3600000;
    const keep = list.filter((x) => x.n === `${current}.json` || fresh(x))
      .sort((a, b) => (b.n === `${current}.json`) - (a.n === `${current}.json`) || b.t - a.t);
    const drop = [...list.filter((x) => !keep.includes(x)), ...keep.slice(MODEL_COPIES)];
    for (const x of drop) { try { fm.remove(x.p); } catch (e) { /* next time */ } }
  } catch (e) { /* the copies are optional */ }
}
// Model forecast at points along the route: pressure-level temperature, cloud, height and wind
async function loadModel(pts, hours, key) {
  const vars = [];
  for (const L of LEVELS) for (const v of ["temperature", "cloud_cover", "geopotential_height", "wind_speed", "wind_direction"]) vars.push(`${v}_${L}hPa`);
  vars.push("freezing_level_height");
  const lat = pts.map((p) => p.lat.toFixed(3)).join(","), lon = pts.map((p) => p.lon.toFixed(3)).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${vars.join(",")}` +
    `&wind_speed_unit=kn&timeformat=unixtime&past_hours=1&forecast_hours=${hours}`;
  // A saved copy under an hour old for the same route, points and departure hour is used without
  // asking again (owner, 10 Dec 2026): the model updates hourly, and this halves the calls.
  // One file per route, points and departure hour (review, 13 Dec 2026: a single model.json was
  // replaced each time another Route widget ran, so alternating widgets asked again every time);
  // kept bounded: copies past their ROUTE_CACHE_HOURS go, and at most MODEL_COPIES are kept.
  const name = `model-${keyHash(key)}`;
  const ok = (a) => Array.isArray(a) && a.length === pts.length && a.every((x) => x && x.hourly && Array.isArray(x.hourly.time) && x.hourly.time.length > 0);
  // Reused without asking only when it reaches as far as this run asks for (review of #156: the key
  // has the departure hour, not the length, so a 5-hour copy had been reused for an 8-hour request).
  // A longer copy covers a shorter request. One hour short is allowed: a copy saved in the previous
  // clock hour ends an hour earlier, and the request already has 3 hours to spare.
  const need = (Math.floor(Date.now() / 3600000) + hours - 2) * 3600;
  const reaches = (a) => a.every((x) => Math.max(...x.hourly.time.map(num).filter((t) => t !== null)) >= need);
  const d = await withCache(name, key, ROUTE_CACHE_HOURS, async () => {
    const d = await getJSON(url);
    return Array.isArray(d) ? d : d && d.hourly ? [d] : null;
  }, ok, 1, reaches);
  pruneModelCopies(name);
  return d;
}

// G-AIRMETs (icing, turbulence, IFR, mountain obscuration). The feed gives the current snapshot by
// default; later snapshots (every 3 h, up to 12 h after issuance) are asked for with fore=3, 6 ...
// only as far as the flight needs. A later snapshot counts only when the answer really is for that
// time (an answer for another time, e.g. the setting ignored, is never used as if it were).
// Kept: areas near the route (saves memory and storage). end = the last snapshot time covered.
async function loadGairmets(key, pts, arrMs) {
  const kinds = ["ice", "turb-hi", "turb-lo", "ifr", "mtn_obs"];
  const la = pts.map((p) => p.lat), lo = pts.map((p) => p.lon);
  const B = [Math.min(...la) - 1.5, Math.max(...la) + 1.5, Math.min(...lo) - 2, Math.max(...lo) + 2];
  const near = (g) => {                                             // readable records only
    const c = g.coords.map((x) => ({ la: num(x.lat), lo: num(x.lon) }));
    if (!c.length) return false;
    const a = Math.min(...c.map((x) => x.la)), b = Math.max(...c.map((x) => x.la)), d = Math.min(...c.map((x) => x.lo)), e = Math.max(...c.map((x) => x.lo));
    return a <= B[1] && b >= B[0] && d <= B[3] && e >= B[2];       // its box overlaps the route's
  };
  // Every hazard comes in one answer per snapshot time (no hazard filter: checked on the owner's device,
  // 13 Dec 2026, each hazard's areas identical to its own filtered request), then is split by hazard
  // here: 2 requests for now and +3 h instead of 10. Each hazard is still judged on its own below.
  const HZ = { ice: "ICE", "turb-hi": "TURB-HI", "turb-lo": "TURB-LO", ifr: "IFR", mtn_obs: "MT_OBSC" };
  // A record that can't be read (no valid time, or an outline with any point that can't be) is counted
  // (bad), never dropped as if it weren't there: a hazard with one is not covered for that time
  // (review, 13 Dec 2026: an unreadable icing record had made icing count as "empty").
  const readable = (x) => !!x && Number.isFinite(Date.parse(x.validTime)) && Array.isArray(x.coords) && !!areaOf({ coords: x.coords });
  const summary = (d, unknown = 0) => {
    const bad = d.filter((x) => !readable(x)).length + unknown;
    d = d.filter(readable);
    const vts = d.map((x) => Date.parse(x && x.validTime)).filter(Number.isFinite);
    // Snapshot 0's time: validTime minus the forecast hour when given, else the earliest time
    const f0 = d.map((x) => { const v = Date.parse(x && x.validTime), f = num(x && (x.forecast ?? x.forecastHour)); return Number.isFinite(v) && f !== null ? v - f * 3600000 : null; }).filter((v) => v !== null);
    return { list: d.filter(near), times: [...new Set(vts)], base: f0.length ? Math.min(...f0) : vts.length ? Math.min(...vts) : null, bad };
  };
  const answers = {};
  const allAt = (fore, T) => (answers[fore] = answers[fore] || withCache(`gairmet-all${fore ? `-f${fore}` : ""}`, `${key}${fore ? `-${T}` : ""}`, ROUTE_CACHE_HOURS, async () => {
    const d = await getJSON(`https://aviationweather.gov/api/data/gairmet?format=json${fore ? `&fore=${fore}` : ""}`);
    if (!Array.isArray(d)) return null;
    // A record with no hazard name could be any hazard: counted as unreadable for every one
    const unknown = d.filter((x) => !x || typeof x !== "object" || typeof x.hazard !== "string" || !x.hazard.trim()).length;
    return { byHz: Object.fromEntries(kinds.map((h) => [h, summary(d.filter((x) => x && typeof x.hazard === "string" && x.hazard.toUpperCase() === HZ[h]), unknown)])) };
  }, (x) => !!x && !!x.byHz && kinds.every((h) => x.byHz[h] && Array.isArray(x.byHz[h].list) && Array.isArray(x.byHz[h].times)), FRESH_H.gairmet));
  const one = async (h, fore, T) => { const x = await allAt(fore, T); return x ? x.byHz[h] : null; };
  // Coverage is tracked for each hazard (review, Dec 2026): one hazard's answer for a time never
  // counts for another's. An answer is, for a snapshot time T: "time" (areas valid at T), "empty"
  // (an empty list), "wrong" (areas, none valid at T: e.g. the fore setting ignored), "unreadable"
  // (a record for it that can't be read: never "empty") or "failed".
  const stateAt = (x, T) => (x === null ? "failed" : (x.bad || 0) > 0 ? "unreadable" : !x.times.length ? "empty" : x.times.some((t) => Math.abs(t - T) < 5 * 60000) ? "time" : "wrong");
  const cur0 = await Promise.all(kinds.map((h) => one(h, 0)));
  // Now: a hazard with an unreadable record counts as not answered (not covered, partial)
  const curBad = Object.fromEntries(kinds.map((h, i) => [HZ[h], !!cur0[i] && (cur0[i].bad || 0) > 0]));
  const cur = cur0.map((x) => (x && (x.bad || 0) > 0 ? null : x));
  // The readable records of every hazard are shown, those of a hazard with an unreadable record too
  // (review of #124, Dec 2026: one malformed icing record had hidden a valid icing area on the route);
  // coverage (snaps, partial, end) is tracked apart and still counts that hazard as not covered.
  // shown: for each hazard, the snapshot times its listed areas are drawn for
  const list = cur0.filter(Boolean).flatMap((x) => x.list);
  const shown = {};
  kinds.forEach((h, i) => { shown[HZ[h]] = cur0[i] ? [...cur0[i].times] : []; });
  const all = cur.filter(Boolean).flatMap((x) => x.times);
  const bases = cur.filter((x) => x && x.base !== null).map((x) => x.base);
  const partial = cur.some((x) => x === null);
  const unreadable = Object.keys(curBad).filter((k) => curBad[k]);
  // snaps: for each hazard, the snapshot times answered for it (an empty answer counts: none then)
  const snaps = {};
  if (!all.length) { kinds.forEach((h) => { snaps[HZ[h]] = []; }); return { list, partial, end: null, snaps, shown, states: {}, unreadable }; }
  const base = bases.length ? Math.min(...bases) : Math.min(...all);
  kinds.forEach((h, i) => { const x = cur[i]; snaps[HZ[h]] = x === null ? [] : [...new Set([base, ...x.times])].sort((p, q) => p - q); });
  // end: the last time every hazard is covered to (the least covered hazard decides)
  const lastOf = (h) => { const t = snaps[HZ[h]]; return t.length ? t[t.length - 1] : null; };
  const endNow = () => { const e = kinds.map(lastOf); return e.some((t) => t === null) ? base : Math.min(...e); };
  let end = endNow();
  const states = {};
  for (const f of [3, 6, 9, 12]) {
    if (end + 90 * 60000 >= arrMs || remainingS() < 8) break;      // covered, or no time left
    const T = base + f * 3600000;
    if (T <= end) continue;
    const got = await Promise.all(kinds.map((h) => one(h, f, T)));
    const st = got.map((x) => stateAt(x, T));
    states[f] = Object.fromEntries(kinds.map((h, i) => [HZ[h], st[i]]));
    // An empty answer is trusted only when another hazard's answer in the same round shows the feed
    // answered for T (an empty list carries no time of its own)
    const timed = st.includes("time");
    let allCovered = true;
    kinds.forEach((h, i) => {
      const ok = st[i] === "time" || (st[i] === "empty" && timed);
      // Unreadable for T: not covered, but its readable areas valid at T are still shown
      if (st[i] === "unreadable" && got[i] && got[i].times.some((t) => Math.abs(t - T) < 5 * 60000)) {
        list.push(...got[i].list.filter((g) => Math.abs(Date.parse(g.validTime) - T) < 5 * 60000));
        shown[HZ[h]].push(T);
      }
      if (!ok) { allCovered = false; return; }
      // A gap before (or not covered now at all: failed or unreadable): not continuous, never covered from T
      if (lastOf(h) === null || lastOf(h) < T - 3.5 * 3600000) { allCovered = false; return; }
      snaps[HZ[h]].push(T);
      shown[HZ[h]].push(T);
      list.push(...got[i].list.filter((g) => Math.abs(Date.parse(g.validTime) - T) < 5 * 60000));
    });
    end = endNow();
    if (!allCovered) break;                                       // incomplete for some hazard: stop here
  }
  return { list, partial, end, snaps, shown, states, unreadable };
}
// Domestic SIGMETs (convective, severe icing and turbulence ...)
async function loadSigmets() {
  return withCache("sigmet", "all", ROUTE_CACHE_HOURS, () => getJSON("https://aviationweather.gov/api/data/airsigmet?format=json&type=sigmet"), Array.isArray, FRESH_H.sigmet);
}
// Center Weather Advisories (short-notice warnings from the ARTCCs)
async function loadCwas() {
  return withCache("cwa", "all", ROUTE_CACHE_HOURS, () => getJSON("https://aviationweather.gov/api/data/cwa?format=json"), Array.isArray, FRESH_H.cwa);
}
// PIREPs (last 2 h) around a few stations along the route: the feed searches by station and distance.
// Reports kept: icing or turbulence, with a position and altitude, within the corridor.
const SEV_TEXT = { 0.5: "TRC", 1: "LGT", 1.5: "LGT-MOD", 2: "MOD", 2.5: "MOD-SEV", 3: "SEV", 4: "EXTM" };
function sevOf(v) {
  const u = String(v || "").toUpperCase();
  return /EXTM/.test(u) ? 4 : /MOD-SEV/.test(u) ? 2.5 : /SEV|HVY/.test(u) ? 3 : /LGT-MOD/.test(u) ? 1.5 : /MOD/.test(u) ? 2 : /LGT/.test(u) ? 1 : /TRC/.test(u) ? 0.5 : 0;
}
function pirepOf(p) {
  if (!p || typeof p !== "object") return null;
  const g = p.geometry && Array.isArray(p.geometry.coordinates) ? p.geometry.coordinates : null;
  const lat = num(p.lat) ?? (g ? num(g[1]) : null), lon = num(p.lon) ?? (g ? num(g[0]) : null);
  // Altitude in hundreds of feet: the field, else the report's own /FL080 (a 0 or blank field is
  // treated as not given); none at all: not used (never drawn at the surface by mistake)
  const raw = String(p.rawOb || "");
  let fl = num(p.fltLvl ?? p.fltlvl);
  if (fl === null || fl <= 0) { const m = raw.match(/\/FL(\d{3})\b/); fl = m ? Number(m[1]) : null; }
  if (!posOk(lat, lon) || fl === null || fl <= 0 || fl > 600) return null;
  const ms = tms(p.obsTime);
  return { lat, lon, ft: fl * 100, ms: Number.isFinite(ms) ? ms : null, raw: String(p.rawOb || ""),
    ice: Math.max(sevOf(p.icgInt1), sevOf(p.icgInt2)), turb: Math.max(sevOf(p.tbInt1), sevOf(p.tbInt2)) };
}
async function loadPireps(centers, key, fine) {
  const parts = await Promise.all(centers.map((c, i) => withCache(`pirep-${i}`, `${key}-${c.id}-${c.r}`, 1,
    () => getJSON(`https://aviationweather.gov/api/data/pirep?id=${c.id}&distance=${c.r}&age=2&format=json`), Array.isArray, FRESH_H.pirep)));
  // One record per report before anything is counted (review of #138: search areas overlap, so the
  // same unreadable report from two searches had been counted twice). Identity: the feed's id when it
  // gives one, else the report's text, time and position as given
  const pid = (p) => (p.pirepId !== undefined && p.pirepId !== null && String(p.pirepId) !== "" ? `id:${p.pirepId}`
    : `${String(p.rawOb || "").replace(/\s+/g, " ").trim()}|${p.obsTime ?? ""}|${p.lat ?? ""}|${p.lon ?? ""}`);
  const uniq = new Map();
  for (const p of parts.filter(Boolean).flat()) if (p && typeof p === "object" && !uniq.has(pid(p))) uniq.set(pid(p), p);
  const all = [...uniq.values()];
  const parsed = all.map((p) => ({ p, r: pirepOf(p) }));
  const read = parsed.map((x) => x.r).filter(Boolean);
  // Reports of icing or turbulence that can't be used (no position or altitude: review of #126, Dec
  // 2026: a severe icing report with no altitude had been dropped with nothing said, because the flag
  // only came on when every report failed): counted and said, the usable ones still shown. A report
  // says icing or turbulence by its decoded intensity, or by /IC or /TB in its text.
  const saysHz = (p) => Math.max(sevOf(p.icgInt1), sevOf(p.icgInt2), sevOf(p.tbInt1), sevOf(p.tbInt2)) > 0 || /\/(IC|TB)\b/.test(String(p.rawOb || ""));
  const unreadHz = parsed.filter((x) => !x.r && saysHz(x.p)).length;
  const seen = new Set(), list = [];
  for (const r of read) {
    if (!(r.ice > 0 || r.turb > 0) || seen.has(r.raw + r.lat + r.lon)) continue;
    seen.add(r.raw + r.lat + r.lon);
    let best = Infinity, s = 0, i0 = 0;
    fine.forEach((p, i) => { const d = distNm(r, p); if (d < best) { best = d; s = p.s; i0 = i; } });
    if (best <= CORRIDOR_NM + 10) list.push({ ...r, s, i: i0 });
  }
  return { list, unread: all.length > 0 && read.length === 0, unreadHz, partial: parts.some((x) => x === null) };
}
// METARs and TAFs in boxes along the route
// Altimeter setting (hPa) for an airport: its own current METAR, else the nearest current one
// within 25 nm; { id, hpa } or null. The feed gives the altimeter in hPa (checked: 850-1100).
function altimFor(metars, ap) {
  if (!Array.isArray(metars) || !ap) return null;
  const ok0 = metars.filter((m) => m && posOk(m.lat, m.lon) && usableAge(m, OBS_MAX_AGE_MINUTES) && paOffsetFt(num(m.altim)) !== null);
  // The newest usable report for each station first (review of #126, Dec 2026: the first in the answer
  // had been used, which could be an older one), then the airport's own, else the nearest within 25 nm
  const byId = new Map();
  for (const m of ok0) { const o = byId.get(m.icaoId); if (!o || reportAgeMin(m) < reportAgeMin(o)) byId.set(m.icaoId, m); }
  const ok = [...byId.values()];
  const own = ok.find((m) => [ap.id, shortId(ap.id), `K${shortId(ap.id)}`].includes(m.icaoId));
  const m = own || ok.map((x) => ({ x, d: distNm({ lat: num(x.lat), lon: num(x.lon) }, ap) })).filter((o) => o.d <= 25).sort((a, b) => a.d - b.d).map((o) => o.x)[0];
  return m ? { id: m.icaoId, hpa: num(m.altim) } : null;
}
// The newest TAF seen for each station, and the one in effect until it starts, kept in one file for every
// route (owner, 26 Dec 2026: the same protection as TDW TAF and Large, TAF-003). When a download has an
// older issue than a saved one that is still valid (a lagging server), the saved one is added to the list,
// marked with when it was saved (_savedAt). Only for a station the download has a record for.
// - Only a TAF that can be used, with an issue time that can be compared (issuedAt), counts: a damaged one
//   never beats a saved one (review of #197). A later cancellation (CNL) does end the older ones, and is
//   kept too: a lagging server that sends the cancelled TAF again must not bring it back.
// - A saved TAF is dropped once a newer issue covers all that is left of it: normally the one in effect and
//   the next one stay. Which of them counts at a time is stationCat's to say.
// got: [{ t: when it was downloaded (ms), d: TAF }]
const TAF_NEWEST_MAX = 200;
const CNL_KEEP_MS = 36 * 3600000;    // longer than any TAF issued before it is valid (30 h at most, starting soon after its issue)
function newestTafs(got) {
  if (!got.length) return [];
  const fm = FileManager.local(), path = cachePath("taf-newest"), now = Date.now(), nowS = now / 1000;
  const entry = (s, dl) => {
    try {
      const d = s.d, c = cleanGroups({ ...d }), iss = issuedAt(c), use = tafUsable(c), cnl = !use && /\bCNL\b/.test(String(c.rawTAF || ""));
      if (!/^[A-Z0-9]{3,4}$/.test(String(d.icaoId || "")) || (!cnl && !posOk(d.lat, d.lon)) || !Number.isFinite(iss) || !(use || cnl)) return null;
      // A saved time that can't be right (after now, or before the issue): counted from the issue, never as newer
      const t = num(s.t), okT = t !== null && t <= now && t >= iss - 3600000;
      return { id: d.icaoId, d, dl, cnl, iss, from: c.validTimeFrom, to: c.validTimeTo, t: okT ? t : Math.min(iss, now) };
    } catch (e) { return null; }                                  // a damaged record in the file
  };
  const covers = (n, s) => n.cnl || (n.from <= Math.max(nowS, s.from) && s.to <= n.to);
  // null: no file yet; undefined: it's there but can't be read now (then it isn't saved over)
  const read = () => { try { return fm.fileExists(path) ? fm.readString(path) : null; } catch (e) { return undefined; } };
  // A file cut off while it was being saved: the whole records before the cut
  const parse = (text) => { try { return JSON.parse(text); } catch (e) { /* below */ } try { return JSON.parse(`${text.slice(0, text.lastIndexOf(',{"t":'))}]}`); } catch (e) { return null; } };
  const dls = got.map((g) => entry(g, true)).filter(Boolean), here = new Set(got.map((g) => g.d.icaoId));
  let kept = [];
  // Read again just before saving, and once more after it: if another run saved meanwhile, merged with that.
  // Scriptable has no file lock: this makes a lost save unlikely, not impossible
  for (let i = 0; i < 4; i++) {
    const text = read(), file = text ? parse(text) : null;
    const all = [...dls, ...(file && Array.isArray(file.list) ? file.list : []).map((s) => entry(s, false)).filter(Boolean)];
    // The same issue twice: the copy downloaded last. Of the cancellations, a station's newest
    kept = all.filter((s, k) => (!s.cnl || now < s.iss + CNL_KEEP_MS) && !all.some((n, m) => m !== k && n.id === s.id && (s.cnl ? n.cnl : covers(n, s)) && (n.iss > s.iss || (n.iss === s.iss && ((n.cnl && !s.cnl) || n.t > s.t || (n.t === s.t && m < k))))));
    const by = new Map(), out = [];
    for (const s of [...kept].sort((a, b) => here.has(b.id) - here.has(a.id) || b.iss - a.iss)) by.set(s.id, [...(by.get(s.id) || []), s]);
    for (const l of by.values()) if (out.length + l.length <= TAF_NEWEST_MAX) out.push(...l.map((s) => ({ t: s.t, d: s.d })));   // a station whole, or not at all
    const next = JSON.stringify({ list: out });
    if (RUN_DONE || text === undefined || next === text) break;
    if (read() !== text) continue;
    writeJson(fm, path, { list: out });
  }
  const gone = (id, iss) => kept.some((n) => n.cnl && n.id === id && n.iss >= iss);
  return [...got.map((g) => g.d).filter((d) => !gone(d.icaoId, issuedAt(d))),
    ...kept.filter((s) => !s.dl && !s.cnl && here.has(s.id) && !dls.some((n) => n.id === s.id && n.iss === s.iss && covers(n, s))).map((s) => ({ ...s.d, _savedAt: s.t }))];
}
async function loadStations(pts, key, extraIds = []) {
  // Boxes about METAR_BOX_NM of route long, by distance along the route (review of #126, Dec 2026:
  // the count had come from the number of terrain points, 27 boxes on a 400-point route), each the
  // bounding box of its stretch (a bend in a multi-leg route stays inside it), padded by the corridor
  // width; neighbouring stretches share their end point, so no part of the line is between boxes
  const D = pts.length ? pts[pts.length - 1].s : 0;
  const n = Math.max(1, Math.ceil(D / METAR_BOX_NM)), boxes = [];
  for (let i = 0; i < n; i++) {
    const s0 = (D * i) / n, s1 = (D * (i + 1)) / n;
    let a = pts.findIndex((p) => p.s >= s0), b = pts.findIndex((p) => p.s >= s1);
    if (a < 0) a = pts.length - 1; if (b < 0) b = pts.length - 1;
    const seg = pts.slice(Math.max(0, a - 1), b + 1);
    const pad = CORRIDOR_NM / 60 + 0.1;
    const la = seg.map((p) => p.lat), lo = seg.map((p) => p.lon);
    const lp = pad / Math.max(0.3, Math.cos((la[0] * Math.PI) / 180));
    boxes.push([Math.min(...la) - pad, Math.min(...lo) - lp, Math.max(...la) + pad, Math.max(...lo) + lp].map((v) => v.toFixed(2)).join(","));
  }
  // One retry for a failed box when there's time (a single failure left part of the strip empty)
  // METARs, then TAFs: each request at most 6 s, retried once (5 s) only with 12 s or more left, so a
  // slow server costs some cells (or uses saved copies), never the whole strip
  const once = (kind, b, ids) => {
    const url = `https://aviationweather.gov/api/data/${kind}?${ids ? `ids=${ids}` : `bbox=${b}`}&format=json`;
    return getJSON(url, 6).catch((e) => (remainingS() > 12 ? new Promise((r) => Timer.schedule(800, false, r)).then(() => getJSON(url, 5)) : Promise.reject(e)));
  };
  // At most METAR_PARALLEL at a time (aviationweather.gov allows about 100 requests a minute)
  const m = new Array(boxes.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(METAR_PARALLEL, boxes.length) }, async () => {
    while (next < boxes.length) { const i = next++, b = boxes[i]; m[i] = await withCache(`metar-${i}`, `${key}-${b}`, ROUTE_CACHE_HOURS, () => once("metar", b), Array.isArray, FRESH_H.metar); }
  }));
  // TAFs by station (one request for the whole corridor, instead of one per box): the reporting
  // stations near the route, plus both airports. A box whose METARs didn't load: its TAFs by box.
  const ids = new Set(extraIds);
  for (const x of m.flat()) {
    if (!x || !/^[A-Z0-9]{3,4}$/.test(String(x.icaoId || "")) || !posOk(x.lat, x.lon)) continue;
    const o = { lat: num(x.lat), lon: num(x.lon) };
    if (pts.some((p) => distNm(o, p) <= CORRIDOR_NM + 5)) ids.add(x.icaoId);
  }
  const list = [...ids].sort(), chunks = [];
  for (let i = 0; i < list.length; i += 30) chunks.push(list.slice(i, i + 30).join(","));
  const t = await Promise.all([
    ...chunks.map((c, i) => withCache(`taf-${i}`, `${key}-${c}`, ROUTE_CACHE_HOURS, () => once("taf", null, c), Array.isArray, FRESH_H.taf)),
    ...boxes.map((b, i) => (m[i] === null ? withCache(`taf-b${i}`, `${key}-${b}`, ROUTE_CACHE_HOURS, () => once("taf", b), Array.isArray, FRESH_H.taf) : [])),
  ]);
  // Each TAF with when it was downloaded: a saved answer used again keeps its own time
  const names = [...chunks.map((c, i) => `taf-${i}`), ...boxes.map((b, i) => `taf-b${i}`)], now = Date.now();
  const got = t.flatMap((l, i) => (l || []).filter(Boolean).map((d) => ({ t: SOURCES[names[i]] === "live" ? now : now - (num(SOURCE_AGE[names[i]]) || 0), d })));
  return { metars: m.flat().filter(Boolean), tafs: newestTafs(got), partial: [...m, ...t].some((x) => x === null) };
}


// ---------- Guidance rows: LAMP, GFS MOS, NWS ----------
// LAMP (hourly, out to 25 h) and GFS MOS (every 3 h, out to 3 days) from the Iowa Environmental
// Mesonet's copy of the NWS bulletins, through its newer API (api/1/mos.json): several stations in
// one request, a few KB (the NWS's own files hold every station, ~3 MB, too big for a widget). NWS: the weather.gov forecast grid at each station
// (ceiling and visibility when it has them; otherwise sky cover only).
// weather.gov asks for a User-Agent that names the app and a contact: the shared one, with the repo link
const GUIDE_UA = { "User-Agent": AWC_AGENT, Accept: "application/geo+json" };
// Ceiling and visibility categories (LAMP and MOS use the same ones) -> flight category
// CIG: 1 <200 ft, 2 200-400, 3 500-900, 4 1000-1900, 5 2000-3000, 6-8 above 3000
// VIS: 1 <1/2 mi, 2 1/2-<1, 3 1-<2, 4 2-<3, 5 3-5, 6 6, 7 >6
// Codes outside these ranges (review of #138: cig 99 and vis 99 had read as VFR) are unsupported:
// the hour's category is UNK, never a category guessed from an unknown code.
const CIG_CODES = [1, 8], VIS_CODES = [1, 7];
const inCodes = (v, [a, b]) => v !== null && Number.isInteger(v) && v >= a && v <= b;
function catFromCodes(cig, vis) {
  if (!inCodes(cig, CIG_CODES)) cig = null;
  if (!inCodes(vis, VIS_CODES)) vis = null;
  const c = cig === null ? null : cig <= 2 ? "LIFR" : cig === 3 ? "IFR" : cig <= 5 ? "MVFR" : "VFR";
  const v = vis === null ? null : vis <= 2 ? "LIFR" : vis <= 4 ? "IFR" : vis === 5 ? "MVFR" : "VFR";
  if (!c || !v) return "UNK";                                      // both needed: never VFR from half the data
  return RANK[c] >= RANK[v] ? c : v;
}
// "2026-12-07 03:00:00+00", "2026-12-07T03:00Z", "2026-12-07 03:00" (UTC) -> ms
const utcMs = (s) => {
  let t = String(s || "").trim().replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(t)) t += "Z";
  return Date.parse(t);
};
// A time from the Mesonet API: text (as utcMs) or a number (ms, or seconds when small); NaN if neither
const apiMs = (v) => (typeof v === "number" ? (Number.isFinite(v) ? (v < 1e11 ? v * 1000 : v) : NaN) : utcMs(v));
// The Mesonet API's answer (api/1/mos.json) -> { STATION: [{ ms, cat, lp }] }, the newest run of each
// station asked for (a station with no rows: []); null when the answer isn't the forecast table.
// Times: runtime_utc / ftime_utc when readable, else runtime / ftime (also UTC).
function mosJson(d, ids) {
  const rows = Array.isArray(d) ? d : d && Array.isArray(d.data) ? d.data : null;
  if (!rows) return null;
  const has = (r, k) => !!r && typeof r === "object" && k in r;
  if (rows.length && !rows.some((r) => has(r, "station") && (has(r, "ftime") || has(r, "ftime_utc")) && has(r, "cig") && has(r, "vis"))) return null;
  const code = (v) => (typeof v === "number" ? (Number.isInteger(v) ? v : null) : /^\s*\d+\s*$/.test(String(v ?? "")) ? Number(v) : null);
  const t = (r, k) => { const a = apiMs(r[`${k}_utc`]); return Number.isFinite(a) ? a : apiMs(r[k]); };
  const out = {};
  for (const id of ids) {
    const mine = rows.filter((r) => r && typeof r === "object" && String(r.station || "").trim().toUpperCase() === id)
      .map((r) => {
        // LAMP: chance of lightning (thunderstorm) in the hour, %: LP1 (newer LAMP), else TP2/TP1 (older)
        // A chance outside 0-100% (review of #138: 999 had been kept and drawn) is unreadable: no
        // number, and flagged (lpBad) so the gap is said, never read as "no thunderstorms"
        const lk = ["lp1", "tp2", "tp1"].find((k) => code(r[k]) !== null);
        const lp = lk ? code(r[lk]) : null, lpOk = lp !== null && lp >= 0 && lp <= 100;
        return { run: t(r, "runtime"), ms: t(r, "ftime"), cig: code(r.cig), vis: code(r.vis), lp: lpOk ? lp : null, nolp: !lk, lpBad: !!lk && !lpOk };
      })
      .filter((r) => Number.isFinite(r.run) && Number.isFinite(r.ms));
    if (!mine.length) { out[id] = []; continue; }
    const run = Math.max(...mine.map((r) => r.run));
    const latest = mine.filter((r) => r.run === run);
    const nolp = latest.every((r) => r.nolp);
    out[id] = latest.map((r) => ({ ms: r.ms, cat: catFromCodes(r.cig, r.vis), lp: r.lp, ...(nolp ? { nolp: true } : {}), ...(r.lpBad ? { lpBad: true } : {}) })).sort((a, b) => a.ms - b.ms);
  }
  return out;
}
// model: "LAV" (LAMP) or "GFS" (MOS). The API gives each station's latest run.
// The Mesonet limits requests by address (HTTP 429): its older service (cgi-bin/request/mos.py, one
// station per request) refused Route's requests on the owner's devices (13 and 14 Dec 2026). Its newer
// API names several stations in one request (checked on the owner's iPad, 14 Dec 2026: LAMP for KAMA
// and KLBB in one request, 0.4 s, 38 rows each; GFS MOS, 21 rows each). So: the stations asked for
// within IEM_BATCH_MS go in one request per model (at most IEM_BATCH_MAX stations), one request at a
// time, each started at least IEM_GAP_MS after the last, each limited to 6 s; after a 429, nothing more
// is asked of it for IEM_BLOCK_MIN minutes (saved copies are used, and the widget says so), and a 429
// is never retried. Saved runs are reused while current, so only missing stations are asked for.
// Each station and model is asked once per run (shared).
const IEM_GAP_MS = 1000;
const IEM_BATCH_MS = 60;
// The Mesonet API takes at most 6 stations per request (checked on the owner's iPad, 16 Dec 2026: 7
// answered HTTP 422 "List should have at most 6 items"; 5, 3, 2 and 1 answered 200), so a full strip
// (MAX_STATIONS = 10) goes in two requests per model
const IEM_BATCH_MAX = 6;
const IEM_BLOCK_MIN = 15;
let IEM_LIMIT = null;                     // { until } while backing off
const iemFile = () => cachePath("mesonet-limit");
function iemBlocked() {
  const b = readJson(FileManager.local(), iemFile()), u = b ? num(b.until) : null;
  // A time further ahead than the back-off itself (clock changed) is not trusted
  return u !== null && u > Date.now() && u <= Date.now() + (IEM_BLOCK_MIN + 5) * 60000 ? { until: u } : null;
}
const IEM = { busy: 0, wait: [], memo: new Map(), last: 0, open: {} };
async function iemSlot(fn) {
  while (IEM.busy >= 1) await new Promise((r) => IEM.wait.push(r));
  IEM.busy++;
  try {
    const gap = IEM.last + IEM_GAP_MS - Date.now();
    if (gap > 0) await new Promise((r) => Timer.schedule(gap, false, r));
    IEM.last = Date.now();
    return await fn();
  } finally { IEM.busy--; const n = IEM.wait.shift(); if (n) n(); }
}
// One request for the stations asked for (per model) within IEM_BATCH_MS of the first; each caller
// gets the whole answer ({ STATION: rows }), or the request's error
function iemBatch(model, id, blocked) {
  let b = IEM.open[model];
  if (!b || b.ids.length >= IEM_BATCH_MAX) {
    const nb = { ids: [] };
    IEM.open[model] = nb;
    nb.p = new Promise((r) => Timer.schedule(IEM_BATCH_MS, false, r)).then(() => {
      if (IEM.open[model] === nb) delete IEM.open[model];         // stations asked for later: a new request
      blocked();
      return iemSlot(async () => {
        if (!NET_OK()) throw new Error("no time");
        blocked();                            // a 429 while this one waited for its turn
        const req = new Request(`https://mesonet.agron.iastate.edu/api/1/mos.json?${nb.ids.map((x) => `station=${encodeURIComponent(x)}`).join("&")}&model=${model}`);
        req.timeoutInterval = Math.min(6, NET_TIMEOUT());
        req.headers = { "User-Agent": AWC_AGENT };   // names the app and its repo, as for the other services
        const text = await req.loadString();
        const code = req.response && num(req.response.statusCode);
        if (code === 429) {
          IEM_LIMIT = { until: Date.now() + IEM_BLOCK_MIN * 60000 };
          if (!RUN_DONE) writeJson(FileManager.local(), iemFile(), { ...IEM_LIMIT, t: Date.now() });
          throw Object.assign(new Error("HTTP 429"), { limit: true });
        }
        if (code >= 400) throw new Error(`HTTP ${code}`);
        let d;
        try { d = JSON.parse(text); } catch (e) { throw new Error("not JSON"); }
        const all = mosJson(d, nb.ids);
        if (!all) throw new Error("not the table");
        return all;
      });
    });
    nb.p.catch(() => null);
    b = nb;
  }
  if (!b.ids.includes(id)) b.ids.push(id);
  return b.p;
}
function loadMos(model, id) {
  const k = `${model}-${id}`;
  if (!IEM.memo.has(k)) IEM.memo.set(k, loadMos1(model, id));
  return IEM.memo.get(k);
}
async function loadMos1(model, id) {
  const name = `${model === "LAV" ? "lamp" : "mos"}-${id}`;
  // While backing off, nothing is asked, and nothing waits for a turn or the 1 s spacing (the owner's
  // log, 13 Dec 2026: 13 skipped requests took 11 s when this was checked inside the queue)
  const blocked = () => { const b = iemBlocked(); if (b) { IEM_LIMIT = b; throw Object.assign(new Error("Mesonet limit reached: not asked"), { limit: true }); } };
  const get = async () => { blocked(); const all = await iemBatch(model, id, blocked); return all[id] || []; };
  return withCache(name, id, model === "LAV" ? 3 : 9, async () => {
    try { return await get(); }
    catch (e) {   // one retry, if there's time for it (never after the Mesonet's limit)
      if (e && e.limit) throw e;
      if (remainingS() <= 6) throw e;
      await new Promise((r) => Timer.schedule(700, false, r));
      return get();
    }
  }, Array.isArray, model === "LAV" ? FRESH_H.lamp : FRESH_H.mos);   // saved runs reused while current
}
// The forecast nearest a time, if close enough (LAMP hourly: 40 min; MOS 3-hourly: 100 min)
function seriesAt(series, ms, tolMin) { const p = seriesItem(series, ms, tolMin); return p ? p.cat : null; }
function seriesItem(series, ms, tolMin) {
  if (!series) return null;
  let best = null;
  for (const p of series) if (!best || Math.abs(p.ms - ms) < Math.abs(best.ms - ms)) best = p;
  return best && Math.abs(best.ms - ms) <= tolMin * 60000 ? best : null;
}
// NWS forecast grid at a station: ceiling, visibility and sky cover by hour
const isoDur = (s) => { const m = String(s || "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/); return m ? ((+m[1] || 0) * 24 + (+m[2] || 0) + (+m[3] || 0) / 60) * 3600000 : 0; };
// Only the hours that matter (the next two days) are kept
function nwsLayer(props, name) {
  const L = props && props[name];
  if (!L || !Array.isArray(L.values)) return [];
  const lo = Date.now() - 3 * 3600000, hi = Date.now() + 50 * 3600000;
  return L.values.map((v) => { const [a, d] = String(v.validTime || "").split("/"); const s = Date.parse(a); return { s, e: s + isoDur(d), v: num(v.value) }; })
    .filter((x) => Number.isFinite(x.s) && x.v !== null && x.e > lo && x.s < hi);
}
const nwsAt = (layer, ms) => { const x = layer.find((p) => ms >= p.s && ms < p.e); return x ? x.v : null; };
// Each station's grid asked for once per run (started early, used later)
const NWS_MEMO = new Map();
function loadNws(st) {
  if (!NWS_MEMO.has(st.id)) NWS_MEMO.set(st.id, loadNws1(st));
  return NWS_MEMO.get(st.id);
}
async function loadNws1(st) {
  // Grid location for this spot: saved for good (the grid doesn't move)
  const grid = await withCache(`nwspt-${st.id}`, `${st.lat.toFixed(3)},${st.lon.toFixed(3)}`, 24 * 365, async () => {
    const req = new Request(`https://api.weather.gov/points/${st.lat.toFixed(4)},${st.lon.toFixed(4)}`);
    req.headers = GUIDE_UA; req.timeoutInterval = NET_TIMEOUT();
    const d = await req.loadJSON();
    return d && d.properties && typeof d.properties.forecastGridData === "string" ? d.properties.forecastGridData : null;
  }, (u) => typeof u === "string" && /^https:\/\/api\.weather\.gov\/gridpoints\//.test(u), 24 * 365);
  delete SOURCES[`nwspt-${st.id}`];
  // No grid location: the grid itself was never asked, so its cell says why (failed, or out of time)
  // rather than "none" (review of #156)
  if (!grid) { if (!RUN_DONE) SOURCES[`nws-${st.id}`] = /out of time|next refresh/.test(SOURCE_WHY[`nwspt-${st.id}`] || "") ? "time" : "failed"; return null; }
  return withCache(`nws-${st.id}`, grid, 2, async () => {
    const req = new Request(grid);
    req.headers = GUIDE_UA; req.timeoutInterval = NET_TIMEOUT();
    const d = await req.loadJSON();
    const p = d && d.properties;
    return p ? { sky: nwsLayer(p, "skyCover") } : null;
  }, (x) => !!x && Array.isArray(x.sky) && x.sky.length > 0, FRESH_H.nws);
}
// NWS at a time: a flight category when the grid has ceiling and visibility; else sky cover only
function nwsCat(n, ms) {
  if (!n) return null;
  // Sky cover only: the grid's ceiling and visibility layers gave LIFR where every other source said
  // MVFR (#63), and their meaning isn't documented well enough to turn into a flight category
  const sk = nwsAt(n.sky, ms);
  if (sk === null) return null;
  return { sky: sk < 6 ? "CLR" : sk < 25 ? "FEW" : sk < 50 ? "SCT" : sk < 88 ? "BKN" : "OVC", pct: sk };
}

