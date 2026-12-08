// TDW TAF — Home Screen widget for Scriptable, small or medium (Forecast option 3 · Timeline)
// Medium adds wind and a longer timeline.
// Colors the widget by the flight category right now — from the latest METAR
// when there is one, else from the TAF:
//   green = VFR, blue = MVFR, red = IFR, magenta = LIFR
// Uses the KTDW TAF, or the KAMA TAF if KTDW has none (same for the METAR).
// Any other airport: put its code in the widget's Parameter field.
// Warns about thunderstorms, freezing precip, snow, low-level wind shear,
// worse TEMPO/PROB conditions and strong gusts.
// Weather from another airport (a backup) is named, with its distance: it's an estimate for this
// airport. NEAREST = the nearest airport that reports weather (TDW within 3 nm), not
// necessarily the nearest airport. Times are the phone's (zone shown); wind is TRUE, in knots.
// The refresh setting is a request; iOS decides when the widget actually updates.
// A forecast summary only: VFR doesn't mean conditions are safe. Get a full briefing.

//@include {"file": "core/airport.js"}

// ---------- Settings ----------
const REFRESH_MINUTES = 30;
const OBS_MAX_AGE_MINUTES = 90; // older METARs aren't used for "now"
const METAR_OLD_MINUTES = 60;   // METAR age shows in orange past this
// Warn about TEMPO/PROB groups starting within this many hours.
// 0 = only warn while one is in effect right now.
const TEMPO_LOOKAHEAD_HRS = 12;
// Size shown when you run the script inside the Scriptable app: "small" or "medium".
// On the Home Screen the widget picks its layout from the size you chose.
const PREVIEW_SIZE = "small";
const MEDIUM_ROWS = 5; // timeline rows in the medium widget (one goes to the advisory line)
// Wind: the medium timeline also starts a new row when the wind or gust changes
// by this many knots, or gusts begin. Gusts at or above GUST_ALERT_KT show in
// orange, and the bottom line warns about them (when there's no TEMPO warning).
const WIND_CHANGE_KT = 10;
// ...or when the wind direction swings this many degrees (both winds at least WIND_DIR_MIN_KT).
const WIND_DIR_CHANGE_DEG = 60;
const WIND_DIR_MIN_KT = 8;
const GUST_ALERT_KT = 20;
const GUST_LOOKAHEAD_HRS = 24;

// ---------- Colors ----------
const CAT = {
  VFR:  { label: "VFR",  top: "#22A447", bottom: "#146C2E" },
  MVFR: { label: "MVFR", top: "#2F6FEB", bottom: "#1B3FA0" },
  IFR:  { label: "IFR",  top: "#E0352B", bottom: "#8E1712" },
  LIFR: { label: "LIFR", top: "#C2339A", bottom: "#6A1053" }, // magenta, the usual LIFR color
  UNK:  { label: "N/A",  top: "#475569", bottom: "#1E293B" },
};
const ICON = { VFR: "☀️", MVFR: "🌥️", IFR: "☁️", LIFR: "🌫️", UNK: "❔" }; // header icon
// Header icon between sunset and sunrise. There's no cloud-and-moon emoji,
// so MVFR uses the moon with a cloud beside it.
const NIGHT_ICON = { VFR: "🌙", MVFR: "🌙☁️" };
const DOT = { VFR: "🟢", MVFR: "🔵", IFR: "🔴", LIFR: "🟣", UNK: "⚪️" };
const ROW_NOW = new Color("#FFFFFF", 0.22);
const ROW_LATER = new Color("#000000", 0.14);
const WARN = new Color("#FFD9A8");
const WHITE = Color.white();
const SOFT = new Color("#FFFFFF", 0.82);
const FAINT = new Color("#FFFFFF", 0.65);

// ---------- Data ----------
// ANSWERED["taf:KAMA"] / ["metar:KAMA"]: the weather service replied for that station this run, so
// "nothing usable" is real (not a timeout, no connection or no time left to ask)
const ANSWERED = {};
// WX_FAIL["taf:KAMA"] / ["metar:KAMA"]: why a request got no answer this run: "rate" (too many
// requests, HTTP 429), "http" (another server error), "bad" (unreadable reply), "timeout", "net"
const WX_FAIL = {};
// AviationWeather.gov asks for a custom User-Agent (so it isn't filtered as unknown traffic). It answers a
// valid request with no data with HTTP 204 and no body (no TAF or recent METAR right now), and allows
// about 100 requests a minute (more: HTTP 429). Returns { list } (204: an empty list) or { fail: kind }.
const AWC_AGENT = "TDW-Widgets/1.0 (Scriptable iOS widget; github.com/mattbrister82/TDW-widgets)";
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
// Only TAFs that name the station asked for count; of those, the newest usable one. Requests
// follow the run's time budget (NET_OK / NET_TIMEOUT, set by the widget).
async function loadTaf(id) {
  if (!id || !NET_OK()) return null;
  try {
    const r = await awcList(`https://aviationweather.gov/api/data/taf?ids=${id}&format=json`);
    if (r.fail) { WX_FAIL[`taf:${id}`] = r.fail; return null; }
    const data = r.list;
    ANSWERED[`taf:${id}`] = true;
    const mine = data.filter((t) => t && typeof t === "object" && String(t.icaoId || "").toUpperCase() === id)
      .map(cleanGroups).filter(tafUsable)
      .sort((a, b) => (Date.parse(b.issueTime) || 0) - (Date.parse(a.issueTime) || 0));
    if (!mine.length) return null;
    mine[0]._source = id;
    return mine[0];
  } catch (e) {
    return null;
  }
}

// Forecast groups checked: a start time; an end after the start (when given); both within the
// TAF's validity (1 h leeway). Malformed groups are dropped and counted (taf._badGroups), never
// guessed at.
function cleanGroups(taf) {
  if (!taf || !Array.isArray(taf.fcsts)) return taf;
  const vf = num(taf.validTimeFrom), vt = num(taf.validTimeTo);
  const ok = (p) => {
    if (!p || typeof p !== "object") return false;
    const f = num(p.timeFrom), to = p.timeTo === null || p.timeTo === undefined ? null : num(p.timeTo);
    if (f === null || (p.timeTo !== null && p.timeTo !== undefined && to === null)) return false;
    if (to !== null && to <= f) return false;
    // Change types as the feed writes them (FM, BECMG, TEMPO, PROB; PROB30/PROB40 accepted too)
    if (chg(p) && !/^(FM|BECMG|TEMPO|PROB(30|40)?)$/.test(chg(p))) return false;
    if (p.probability !== null && p.probability !== undefined && p.probability !== 0 && ![30, 40].includes(num(p.probability))) return false;
    if (isTemp(p) && to === null) return false;                       // TEMPO/PROB without an end time
    if (vf !== null && vt !== null && (f < vf - 3600 || f > vt + 3600 || (to !== null && to > vt + 3600))) return false;
    return true;
  };
  // Times as plain numbers from here on (the checks above accept numeric text)
  const good = taf.fcsts.filter(ok).map((p) => ({ ...p, fcstChange: chg(p) || null, timeFrom: num(p.timeFrom),
    timeTo: p.timeTo === null || p.timeTo === undefined ? null : num(p.timeTo),
    timeBec: p.timeBec === null || p.timeBec === undefined ? null : num(p.timeBec) }));
  if (vf !== null) taf.validTimeFrom = vf;
  if (vt !== null) taf.validTimeTo = vt;
  // A dropped main-forecast group with a readable start: from then on the forecast is unknown until
  // the next good main group (never the earlier group carried on through it)
  const badStarts = taf.fcsts.filter((p) => !ok(p) && p && typeof p === "object" && !isTemp(p) && num(p.timeFrom) !== null).map((p) => num(p.timeFrom));
  taf._badStarts = [...(Array.isArray(taf._badStarts) ? taf._badStarts : []), ...badStarts];
  taf._badGroups = taf.fcsts.length - good.length + (num(taf._badGroups) || 0);
  taf.fcsts = good;
  delete taf._groups;                    // raw-text groups are always worked out again from rawTAF
  if (taf.issueTime !== undefined && !Number.isFinite(Date.parse(taf.issueTime))) taf._badIssue = true;
  return taf;
}

// A TAF the widget can use: start and end times (epoch seconds), not expired, and at
// least one main forecast group with a start time. Used for live and saved TAFs alike.
function tafUsable(taf) {
  const ok = (v) => Number.isFinite(num(v));
  return !!taf && ok(taf.validTimeFrom) && ok(taf.validTimeTo) && num(taf.validTimeFrom) < num(taf.validTimeTo) &&
    num(taf.validTimeTo) > Date.now() / 1000 &&
    Array.isArray(taf.fcsts) && taf.fcsts.some((p) => isBase(p) && ok(p.timeFrom));
}
// A saved TAF must come from this airport, its TAF backup, or (_fallback) one of the
// nearby TAF airports tried automatically, still within 60 nm of this airport.
function tafSourceOk(t) {
  if (!t || String(t.icaoId || "").toUpperCase() !== t._source) return false;   // the saved TAF must be that station's
  if ([STATION, BACKUP_TAF_STATION].includes(t._source)) return true;
  if (!t._fallback || SITE.lat === null || SITE.lat === undefined || num(t.lat) === null || num(t.lon) === null) return false;
  return distNm({ lat: SITE.lat, lon: SITE.lon }, { lat: num(t.lat), lon: num(t.lon) }) <= 60;
}

// pre (optional): { taf } already downloaded for this airport this run (so it isn't asked twice)
async function fetchTaf(pre) {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(),
    CUSTOM ? `taf-${STATION}-cache.json` : "tdw-forecast-cache.json");
  let taf = pre && "taf" in pre ? pre.taf : await loadTaf(STATION);
  // No answer at all from the weather service for this airport (not "no TAF"): its own saved TAF,
  // if in effect and issued within 6 h, before another airport's
  if (!taf && !ANSWERED[`taf:${STATION}`]) {
    const c = cachedTaf();
    if (c && c.taf._source === STATION && Date.now() - Date.parse(c.taf.issueTime) < 6 * 3600000 && c.taf.validTimeFrom <= Date.now() / 1000) return c;
  }
  if (!taf && BACKUP_TAF_STATION) {
    taf = await loadTaf(BACKUP_TAF_STATION);
    // An automatic TAF backup that answered with no usable TAF: forgotten, so the next run looks again
    if (!taf && ANSWERED[`taf:${BACKUP_TAF_STATION}`] && BACKUP_TAF_AUTO && AUTO_BACKUP.taf) {
      try { if (fm.fileExists(AUTO_BACKUP.taf)) fm.remove(AUTO_BACKUP.taf); } catch (e) { /* next time */ }
    }
  }
  // Neither has a usable TAF: try the next two nearest TAF airports within 60 nm.
  if (!taf && SITE.lat !== null && SITE.lat !== undefined) {
    const tried = [STATION, BACKUP_TAF_STATION];
    const more = (await stationsNear({ lat: SITE.lat, lon: SITE.lon }, "taf"))
      .filter((x) => !tried.includes(x.id) && x.d <= 60).slice(0, 2);
    for (const x of more) if (!taf) taf = await loadTaf(x.id);
    if (taf) taf._fallback = true;
  }
  if (taf) {
    // A newly issued TAF can start up to an hour from now. Until it does, keep
    // the one in effect (saved last time, from this airport or its TAF backup;
    // the widget shows which) rather than show the new one's first period as now.
    const nowS = Date.now() / 1000;
    const prev = taf.validTimeFrom && taf.validTimeFrom > nowS ? readJson(fm, cache) : null;
    if (prev) {
      cleanGroups(prev);
      if (tafUsable(prev) && tafSourceOk(prev) && prev.validTimeFrom <= nowS) {
        // The saved TAF still in effect is shown until the new one starts, marked as saved
        // (_held); the new one (_next) takes over the timeline and warnings from its start
        prev._newFrom = taf.validTimeFrom;
        prev._next = taf;
        prev._held = true;
        saveTafs(fm, cache, prev, taf);
        return { taf: prev, stale: false };
      }
    }
    // No saved TAF in effect: the TAF backup's, if it's in effect now, until this one starts
    if (taf.validTimeFrom > nowS && taf._source === STATION && BACKUP_TAF_STATION) {
      const bk = await loadTaf(BACKUP_TAF_STATION);
      if (bk && num(bk.validTimeFrom) <= nowS) {
        bk._newFrom = taf.validTimeFrom;
        bk._next = taf;
        saveTafs(fm, cache, bk, taf);        // the in-effect one and the new one, kept for next time
        return { taf: bk, stale: false };
      }
    }
    saveTafs(fm, cache, taf, null);
    return { taf, stale: false };
  }
  const c = cachedTaf();
  if (c) return c;
  throw new Error("No TAF");
}
// The saved TAF (this airport's, its TAF backup's or a nearby one tried automatically), if still usable
function cachedTaf() {
  try {
    const fm = FileManager.local();
    const raw = readJson(fm, fm.joinPath(fm.documentsDirectory(), CUSTOM ? `taf-${STATION}-cache.json` : "tdw-forecast-cache.json"));
    const okTaf = (t) => { const c = t && cleanGroups(t); return c && tafUsable(c) && tafSourceOk(c) ? c : null; };
    const nxt = raw && okTaf(raw._nextSaved);
    const cur = okTaf(raw);
    const nowS = Date.now() / 1000;
    // The newer saved TAF once it has started (even with no connection), else the one in effect
    // with the newer one taking over at its start
    if (nxt && nxt.validTimeFrom <= nowS) return { taf: nxt, stale: true };
    if (cur && nxt) { cur._newFrom = nxt.validTimeFrom; cur._next = nxt; }
    return cur ? { taf: cur, stale: true } : null;
  } catch (e) { return null; }
}
// Saved: the TAF in effect, and (next) a newer one that hasn't started yet, each checked first. Not
// after the run has finished (a late answer never overwrites what a newer run saved).
function saveTafs(fm, path, cur, next) {
  if (typeof RUN_DONE !== "undefined" && RUN_DONE) return;
  const plain = (t) => { const { _next, _newFrom, _held, _nextSaved, _groups, ...rest } = t; return rest; };
  const ok = (t) => t && String(t.icaoId || "").toUpperCase() === t._source && tafUsable(t) && Number.isFinite(Date.parse(t.issueTime));
  if (!ok(cur)) return;
  writeJson(fm, path, { ...plain(cur), _nextSaved: next && ok(next) && next.validTimeFrom > cur.validTimeFrom ? plain(next) : undefined });
}

// Latest METAR (the airport, else its backup), or null if neither has a recent report.
async function loadMetar(id) {
  if (!id || !NET_OK()) return null;
  try {
    const r = await awcList(`https://aviationweather.gov/api/data/metar?ids=${id}&format=json`);
    if (r.fail) { WX_FAIL[`metar:${id}`] = r.fail; return null; }
    const data = r.list;
    ANSWERED[`metar:${id}`] = true;
    // This station's reports only (no time, bad time or too old: not used); the newest
    const mine = data.filter((m) => m && typeof m === "object" && String(m.icaoId || "").toUpperCase() === id && usableAge(m, OBS_MAX_AGE_MINUTES))
      .sort((a, b) => reportAgeMin(a) - reportAgeMin(b));
    if (!mine.length) return null;
    mine[0]._source = id;
    return mine[0];
  } catch (e) {
    return null;
  }
}

// Why this airport's TAF or METAR is missing: null when the weather service answered (none
// available), else a short reason the request failed
const FAIL_TEXT = { rate: "service busy (rate limit)", http: "service error", bad: "unreadable reply", timeout: "timed out", net: "no connection" };
function missingWhy(kind) {
  if (ANSWERED[`${kind}:${STATION}`]) return null;
  const f = WX_FAIL[`${kind}:${STATION}`];
  return f ? FAIL_TEXT[f] : remainingS() <= 4 ? "out of time" : "not received";
}

// pre (optional): { m } this airport's METAR, already downloaded this run
async function fetchObs(pre) {
  const own = pre && "m" in pre ? pre.m : await loadMetar(STATION);
  const o1 = own ? obsOf(own) : null;
  // This airport's report gives no category (sky and visibility missing): the backup's is used,
  // and this airport's own weather (e.g. TS) still warns
  if (o1 && o1.cat !== "UNK") return o1;
  const bk = BACKUP_STATION ? await loadMetar(BACKUP_STATION) : null;
  const o2 = bk ? obsOf(bk) : null;
  if (o2 && o2.cat !== "UNK") {
    if (o1) { o2.ownWx = o1.wx || ""; o2.ownWind = o1; o2.ownIncomplete = true; }   // kept apart, never merged
    return o2;
  }
  return o1 || o2;
}
// METAR -> the observation the widget shows (clouds and wind checked like forecast groups)
function obsOf(m) {
  const o = { clouds: cloudsOf(m), visib: m.visib, vertVis: m.vertVis,
    ...groupWind(m), wx: m.wxString, source: m._source };
  o.skyClear = metarClear(m);
  o.sky = skyKnown(o);
  o.ceil = ceilingOf(o);
  o.vis = parseVis(o.visib);
  o.time = m.obsTime ? new Date(m.obsTime * 1000) : (m.reportTime ? new Date(m.reportTime) : null);
  o.visQ = visQual(o.visib);
  o.lat = num(m.lat); o.lon = num(m.lon);
  o.cat = obsCategory(o, m.fltCat) || "UNK";
  const incomplete = !(o.vis !== null && o.sky);
  // Category from the report's own flight category (ceiling or visibility missing), not worked out
  o.catGiven = incomplete && o.cat !== "UNK" && o.cat === String(m.fltCat || "").toUpperCase();
  // The report says VFR but its ceiling or visibility is missing: not confirmed, so the widget shows N/A
  // (never green) with "rptd VFR" beside it
  o.rptdCat = incomplete && o.cat === "UNK" && String(m.fltCat || "").toUpperCase() === "VFR" ? "VFR" : null;
  // Kept even when the category can't be worked out, if it has wind or weather (e.g. TS) or a reported
  // category: the warnings still come from it
  const useful = o.cat !== "UNK" || !!o.rptdCat || num(o.wspd) !== null || !!o.wx;
  return useful ? o : null;
}

// Flight category of an observation. With a visibility, from ceiling and visibility
// (no cloud layers = no ceiling). Without one, the worse of the category the report
// itself gives and what the ceiling alone allows, so a missing value never looks better.
// Missing sky or visibility: the worse of the report's own category and what the known
// part shows, but only as a restriction (MVFR or worse). VFR needs both ceiling and visibility
// known: a report's own "VFR" with either missing is unconfirmed (null, shown as N/A).
// null = nothing usable.
function obsCategory(o, fltCat) {
  const own = category(o.ceil, o.vis, o.sky);
  if (o.vis !== null && o.sky) return own;
  const f = String(fltCat || "").toUpperCase();
  const given = ["MVFR", "IFR", "LIFR"].includes(f) ? f : null;   // a reported restriction stands
  const cat = given && RANK[given] > RANK[own] ? given : own;
  return cat === "UNK" || cat === "VFR" ? null : cat;
}

// METAR reported a clear sky. The feed gives no cloud layers then, with the clear code
// in "cover" (CLR, SKC ...); the raw report is checked too.
const CLEAR_SKY = /\b(SKC|CLR|NSC|NCD|CAVOK)\b/;
const metarClear = (m) => CLEAR_SKY.test(String((m && m.cover) || "").toUpperCase()) || CLEAR_SKY.test(String((m && m.rawOb) || ""));

// The sky is known: cloud layers (an SKC/CLR entry counts), vertical visibility, or a
// reported clear sky. An empty layer list alone means "not stated", never "clear".
// Cloud cover codes the widget recognizes; anything else makes the sky unknown
const COVERS = ["SKC", "CLR", "NSC", "NCD", "CAVOK", "FEW", "SCT", "BKN", "OVC", "OVX", "VV"];
// Cloud layers as a list (anything else: none; skyKnown treats it as unknown)
const layers = (p) => (p && Array.isArray(p.clouds) ? p.clouds : []);
function skyKnown(p) {
  if (!p) return false;
  if (p.clouds !== null && p.clouds !== undefined && !Array.isArray(p.clouds)) return false;   // malformed: unknown
  // An unrecognized cover code, or a layer height that isn't a number of 0 ft or more: unknown
  if (layers(p).some((c) => !c || !COVERS.includes(String(c.cover || "").toUpperCase()) ||
      (c.base !== null && c.base !== undefined && (num(c.base) === null || num(c.base) < 0)))) return false;
  if (p.vertVis !== null && p.vertVis !== undefined && (num(p.vertVis) === null || num(p.vertVis) < 0)) return false;
  // A ceiling layer with no height (e.g. OVC/// from an automated station): the
  // ceiling could be anywhere, so the sky isn't fully known (a lower known layer
  // still counts as a restriction).
  if (layers(p).some((c) => c && ["BKN", "OVC", "OVX", "VV"].includes(c.cover) && num(c.base) === null)) return false;
  if (layers(p).some((c) => c && c.cover)) return true;
  if (num(p.vertVis) !== null) return true;
  return p.skyClear === true;
}

// ---------- Parsing ----------
// Visibility in statute miles from the feed: a number, or text like "P6SM", "6+",
// "1 1/2SM", "1/2", or "M1/4SM" (less than 1/4). Anything unreadable, conflicting ("M6+"),
// not finite, negative, over 100 SM or with an impossible fraction ("3/2", "1 5/4") is null
// (unknown), never a guess.
// More / less than: the value sits VIS_EPS above / below the stated one, so it lands on the right
// side of a category boundary and nothing else changes (shown with ">" / "<", see visText):
//   "P6SM" = over 6: VFR. "P3" = over 3: at least MVFR (could be better; never shown better).
//   "M1/4", "M1" = under 1: LIFR (certain). "M3" = under 3: at least IFR. "M5" = under 5: at least MVFR.
//   "M6" and up: anything from VFR down, so unknown.
const VIS_EPS = 1e-6;
function parseVis(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
  if (typeof v !== "string") return null;
  let s = v.toUpperCase().replace(/\s+/g, " ").trim().replace(/\s*SM$/, "").trim();
  const plus = s.startsWith("P") || s.endsWith("+");
  const minus = s.startsWith("M");
  if (plus && minus) return null;   // "M6+": conflicting
  s = s.replace(/^[PM]\s*/, "").replace(/\+$/, "").trim();
  if (!/^\d+( \d+\/\d+)?$|^\d+\/\d+$|^\d*\.\d+$/.test(s)) return null;
  let val = 0;
  for (const part of s.split(" ")) {
    if (part.includes("/")) {
      const [a, b] = part.split("/").map(Number);
      if (!(a > 0 && b > 0 && a < b)) return null;   // a proper fraction only (1/2, 3/4, 5/16)
      val += a / b;
    } else val += Number(part);
  }
  if (!Number.isFinite(val) || val > 100) return null;
  if (minus) return val > 0 && val <= 5 ? val - VIS_EPS : null;
  return plus ? val + VIS_EPS : val;
}

// ">" (more than: P6SM, 6+) or "<" (less than: M1/4) from the visibility as reported, else ""
const visQual = (v) => { const s = String(v ?? "").trim().toUpperCase(); return /^P|\+$/.test(s) ? ">" : /^M/.test(s) ? "<" : ""; };

// Lowest BKN/OVC/OVX layer (or vertical visibility), in feet AGL. null = no ceiling.
function ceilingOf(p) {
  let ceil = null;
  for (const c of layers(p)) {
    const h = c ? num(c.base) : null;              // blank or malformed height: not a known ceiling
    if (c && ["BKN", "OVC", "OVX", "VV"].includes(c.cover) && h !== null && h >= 0) {
      if (ceil === null || h < ceil) ceil = h;
    }
  }
  const vv = num(p.vertVis);
  if (vv !== null && vv >= 0 && (ceil === null || vv < ceil)) ceil = vv;
  return ceil;
}

// Flight category from the ceiling (null = none) and visibility (null = unknown); sky =
// whether the sky is known at all (see skyKnown). With both known, the worse of the two.
// With only one known, a restriction it shows stands, but VFR is never claimed: "UNK"
// (shows as N/A). Unknown conditions are never shown as VFR.
function category(ceil, vis, sky = true) {
  let byCeil = ceil === null ? (sky ? "VFR" : null) : ceil < 500 ? "LIFR" : ceil < 1000 ? "IFR" : ceil <= 3000 ? "MVFR" : "VFR";
  if (!sky && byCeil === "VFR") byCeil = null; // sky partly unknown: a high ceiling can't rule out a lower one
  const byVis = vis === null ? null : vis < 1 ? "LIFR" : vis < 3 ? "IFR" : vis <= 5 ? "MVFR" : "VFR";
  if (byCeil && byVis) return RANK[byCeil] >= RANK[byVis] ? byCeil : byVis;
  const one = byCeil || byVis;
  return one && one !== "VFR" ? one : "UNK";
}

// A group with a probability (PROB30 / PROB40) is always temporary, even if the
// feed leaves its change type blank, so it can never replace the main forecast.
const hasProb = (p) => !!p && p.probability !== null && p.probability !== undefined && p.probability !== 0 && p.probability !== "";
const chg = (p) => (p && p.fcstChange !== null && p.fcstChange !== undefined ? String(p.fcstChange).toUpperCase() : "");
const isTemp = (p) => chg(p) === "TEMPO" || chg(p).startsWith("PROB") || hasProb(p);
// A real position: both numbers, in range, not 0,0
const posValid = (la, lo) => num(la) !== null && num(lo) !== null && Math.abs(num(la)) <= 90 && Math.abs(num(lo)) <= 180 && !(num(la) === 0 && num(lo) === 0);
const RANK = { UNK: -1, VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 }; // UNK never counts as worse
const isBase = (p) => !isTemp(p) && (!chg(p) || chg(p) === "FM" || chg(p) === "BECMG");

// A forecast group's wind, checked: speed and gust whole knots of 0 or more, gust above the
// speed, no gust with a calm wind, direction 0-360 or VRB. Anything else: wind unknown (null),
// never calm. Clouds: an array, or (anything else) a layer of unknown cover, so the sky is unknown.
function groupWind(p) {
  const s = num(p.wspd), g = p.wgst === null || p.wgst === undefined || p.wgst === "" ? null : num(p.wgst), d = num(p.wdir);
  const whole = (v) => Number.isInteger(v);
  const bad = (p.wspd !== null && p.wspd !== undefined && (s === null || !whole(s) || s < 0 || s > 150)) ||
    (g !== null && (!whole(g) || g < 0 || g > 200 || (s !== null && g > 0 && g <= s))) ||
    (p.wgst !== null && p.wgst !== undefined && p.wgst !== "" && g === null) ||
    (s === 0 && g > 0) ||
    (p.wdir !== null && p.wdir !== undefined && p.wdir !== "" && String(p.wdir).toUpperCase() !== "VRB" && (d === null || !whole(d) || d < 0 || d > 360));
  if (bad) return { wdir: null, wspd: null, wgst: null, windBad: true };
  const vrb = String(p.wdir ?? "").trim().toUpperCase() === "VRB";
  return { wdir: vrb ? "VRB" : p.wdir === "" ? null : p.wdir, wspd: s, wgst: g, windBad: false };
}
const cloudsOf = (p) => Array.isArray(p.clouds) ? p.clouds : p.clouds === null || p.clouds === undefined ? [] : [{ cover: "?", base: null }];
const fresh = (p) => ({
  clouds: cloudsOf(p), visib: p.visib, vertVis: p.vertVis,
  ...groupWind(p), wx: p.wxString,
});

// Conditions after a BECMG has finished: it changes only what it lists.
// True when a BECMG/TEMPO/PROB group's raw text forecasts clear sky (SKC, NSC,
// CLR or NCD). Used when the decoded group lists no cloud layers, which could mean
// either "clear" or "clouds not mentioned": the raw text says which.
function rawClearSky(taf, p) {
  if (!taf) return false;
  const want = isTemp(p) ? null : p.fcstChange === "BECMG" || p.fcstChange === "FM" ? p.fcstChange : "BASE";
  const g = rawGroups(taf).find((x) => Math.abs(x.s - p.timeFrom) < 60 &&
    (want ? x.kind === want : x.kind === "TEMPO" || x.kind === "PROB"));
  return !!g && /\b(SKC|NSC|CLR|NCD|CAVOK)\b/.test(g.g);
}

function becmgResult(cur, p, taf) {
  const next = { ...cur };
  // New sky conditions replace the old ones completely (clouds, vertical visibility, clear flag)
  const pc = cloudsOf(p);
  if (pc.length) { next.clouds = pc; next.vertVis = p.vertVis; next.skyClear = false; }
  else if (p.vertVis !== null && p.vertVis !== undefined) { next.clouds = []; next.vertVis = p.vertVis; next.skyClear = false; }
  else if (rawClearSky(taf, p)) { next.clouds = [{ cover: "SKC", base: null }]; next.vertVis = null; } // BECMG ... SKC
  if (p.visib !== null && p.visib !== undefined) next.visib = p.visib;
  if (p.wspd !== null && p.wspd !== undefined) {
    const gw = groupWind(p);                      // invalid: wind unknown from here (null), never calm
    next.wdir = gw.wdir; next.wspd = gw.wspd; next.wgst = gw.wgst;
    next.windEst = false; next.wdirEst = false;   // the BECMG's own wind, as forecast
  }
  if (p.wxString) next.wx = p.wxString === "NSW" ? "" : p.wxString; // NSW = weather ends
  return next;
}

// While a BECMG is in transition, assume the worse of before and after for
// each item: lower ceiling, lower visibility, stronger wind. So a worsening
// shows from the start of the transition, an improvement only at its end.
// Unknown on one side: the known side only if it is restrictive (a ceiling, or
// visibility of 5 SM or less), else unknown, so missing data never reads as good.
// Wind: the stronger one; if the direction swings WIND_DIR_CHANGE_DEG or more (or
// either is VRB), it shows as VRB at the stronger speed, since it can be anywhere between.
function worseOf(a, b) {
  const ka = skyKnown(a), kb = skyKnown(b);
  let sky;
  if (ka && kb) sky = (ceilingOf(b) ?? Infinity) < (ceilingOf(a) ?? Infinity) ? b : a;
  else {
    // Either side partly unknown: keep the lowest known ceiling as a restriction, plus a
    // layer of unknown height so the result is never read as fully known (or clear)
    const lows = [ceilingOf(a), ceilingOf(b)].filter((h) => h !== null);
    const low = lows.length ? Math.min(...lows) : null;
    sky = { clouds: [...(low !== null ? [{ cover: "BKN", base: low }] : []), { cover: "OVC", base: null }], vertVis: null };
  }
  const va = parseVis(a.visib), vb = parseVis(b.visib);
  let visib;
  if (va !== null && vb !== null) visib = vb < va ? b.visib : a.visib;
  else { const v = va !== null ? va : vb; visib = v !== null && v <= 5 ? (va !== null ? a.visib : b.visib) : null; }
  const gust = (x) => Math.max(Number(x.wspd) || 0, Number(x.wgst) || 0);
  const wind = gust(b) > gust(a) ? b : a;
  let wdir = wind.wdir;
  const da = num(a.wdir), db = num(b.wdir);
  const vrb = (x) => x.wdir === "VRB";
  const swing = da !== null && db !== null && Math.abs((((db - da) % 360) + 540) % 360 - 180) >= WIND_DIR_CHANGE_DEG;
  let wdirEst = false;
  if ((swing || vrb(a) || vrb(b)) && speed(wind) > 0 && speed(a) > 0 && speed(b) > 0) { wdir = "VRB"; wdirEst = !(vrb(a) && vrb(b)); }
  // Wind unknown on either side: speed unknown during the change (never read as calm); a gust either
  // side forecasts still counts (as a gust only)
  const sa = num(a.wspd), sb = num(b.wspd);
  const wspd = sa === null || sb === null ? null : Math.max(sa, sb);
  // Gust: the higher peak (sustained or gust) of the two, and only when it's above the sustained
  // speed shown, so it's never "35G30" (35 kt before the change, 20G30 after: 35, no gust)
  const peak = Math.max(sa ?? 0, gustOf(a), sb ?? 0, gustOf(b));
  const wgst = wspd === null ? Math.max(gustOf(a), gustOf(b)) || null : peak > wspd ? peak : null;
  // windEst: a wind worked out for the change (the two winds differ), not one the TAF gives as such;
  // shown with "~" after the direction
  const same = sa === sb && gustOf(a) === gustOf(b) && String(a.wdir ?? "") === String(b.wdir ?? "");
  return {
    clouds: sky.clouds, vertVis: sky.vertVis, skyClear: sky.skyClear,
    visib, wdirEst,                  // wdirEst: "VRB" worked out for the change, not reported
    windEst: wspd !== null && !same,
    wdir, wspd, wgst,
    wx: [a.wx, b.wx].filter(Boolean).join(" "), // either one's weather may occur
  };
}

// End of a BECMG transition: timeBec in the feed (its timeTo is when the group's
// conditions end, at the next change). Older data without timeBec: timeTo.
// Checked: after the group's start, no later than its end (timeTo) and the TAF's validity; anything
// else counts as unknown (null), which keeps the transition open and flags it
const becEnd = (p, taf) => {
  const okEnd = (e) => e !== null && e > p.timeFrom && (num(p.timeTo) === null || e <= num(p.timeTo) + 60) &&
    (num(taf && taf.validTimeTo) === null || e <= num(taf.validTimeTo));
  const bec = num(p.timeBec);
  if (bec !== null) return okEnd(bec) ? bec : null;
  const g = taf && rawGroups(taf).find((x) => x.kind === "BECMG" && Math.abs(x.s - p.timeFrom) < 60 && x.be);
  const e = g ? g.be : num(p.timeTo);    // raw "BECMG 0222/0224" end, else timeTo
  return okEnd(e) ? e : null;
};

// Prevailing conditions at time t (epoch seconds): FM resets, BECMG changes
// what it lists (conservatively while it is in transition).
// Before the first group, or in a gap no group covers: null (no forecast), never the next
// group's conditions. A BECMG with no known end stays in transition (worse of before and
// after) and is flagged (becUncertain).
function prevailingAt(taf, t) {
  // Outside the TAF's validity: no forecast
  if (num(taf.validTimeFrom) !== null && t < num(taf.validTimeFrom)) return null;
  if (num(taf.validTimeTo) !== null && t >= num(taf.validTimeTo)) return null;
  let cur = null, coveredTo = -Infinity, becUncertain = false, lastReset = -Infinity;
  const bases = taf.fcsts.filter(isBase).sort((a, b) => a.timeFrom - b.timeFrom);
  for (const p of bases) {
    if (p.timeFrom > t) break;
    const to = num(p.timeTo);
    if (!cur || p.fcstChange !== "BECMG") {
      cur = fresh(p);
      if (!skyKnown(cur) && rawClearSky(taf, p)) cur.skyClear = true; // SKC/CAVOK only in the raw text
      coveredTo = to ?? Infinity;
      becUncertain = false;                 // a new full forecast replaces an unclear transition
      lastReset = p.timeFrom;
    } else {
      // A BECMG after a gap changes only what it lists: everything else is unknown, not carried over
      // (strictly after: the feed ends the group before exactly where the BECMG starts, which is no gap)
      if (p.timeFrom > coveredTo) cur = { clouds: [{ cover: "?", base: null }], visib: null, vertVis: null, wdir: null, wspd: null, wgst: null, wx: "" };
      const after = becmgResult(cur, p, taf);
      const end = becEnd(p, taf);
      if (end === null) { cur = worseOf(cur, after); becUncertain = true; }
      else cur = t >= end ? after : worseOf(cur, after);
      coveredTo = Math.max(coveredTo, to ?? Infinity);
    }
  }
  if (!cur) return null;
  if (t >= coveredTo) return null;        // a gap the forecast doesn't explain
  // An unreadable main group since the last full (FM/opening) forecast: unknown until the next one
  // (a BECMG after it would only change part of conditions nobody can read)
  if ((taf._badStarts || []).some((b) => b <= t && b > lastReset)) return null;
  cur.becUncertain = becUncertain;
  const ceil = ceilingOf(cur);
  const vis = parseVis(cur.visib);
  const sky = skyKnown(cur);
  return { ...cur, ceil, vis, sky, visQ: visQual(cur.visib), cat: category(ceil, vis, sky) };
}

// Worst TEMPO/PROB group that is in effect now or starts within
// TEMPO_LOOKAHEAD_HRS, if it is worse than the prevailing conditions
// at the time it starts. Ties go to the one that starts first.
// until (optional): look no further than this (a held TAF stops where the new one takes over)
function temporaryAhead(taf, now, until = Infinity) {
  const end = Math.min(now + TEMPO_LOOKAHEAD_HRS * 3600, num(taf.validTimeTo) ?? Infinity, until); // never past the TAF's end
  let worst = null;
  for (const p of taf.fcsts.filter(isTemp)) {
    if (p.timeTo <= now) continue;                                 // already over
    if (p.timeFrom > now && p.timeFrom >= end) continue;           // too far ahead
    // Checked at its start and at every main-forecast change while it lasts: the main
    // forecast can improve partway through, which makes the TEMPO the worse one then.
    const from = Math.max(p.timeFrom, now);
    let t = null, cat = null;
    for (const at of [from, ...changeTimes(taf, from, Math.min(p.timeTo, end))]) {
      if (at >= end && at > now) break;
      // Main forecast unknown (gap, unreadable group): the TEMPO judged on what it gives itself
      const prevailing = prevailingAt(taf, at) || { cat: "UNK", ceil: null, vis: null, sky: false };
      // A TEMPO that lists clouds replaces the clouds; only borrow the main
      // forecast's ceiling when the TEMPO says nothing about clouds.
      const hasSky = cloudsOf(p).length || (p.vertVis !== null && p.vertVis !== undefined) ||
        rawClearSky(taf, p);
      const ceil = hasSky ? ceilingOf(p) : prevailing.ceil;
      // Visibility left out: the main forecast's; given but unreadable: unknown
      const given = p.visib !== null && p.visib !== undefined && p.visib !== "";
      const vis = given ? parseVis(p.visib) : prevailing.vis;
      // Sky the TEMPO gives must itself be known (an OVC with no height isn't "no ceiling")
      const c = category(ceil, vis, hasSky ? skyKnown(p) || rawClearSky(taf, p) : prevailing.sky);
      // Warn from the first time it's worse; report the worst category in the period
      // The time shown is when the worst category (the one shown) first applies
      // Only restrictions (MVFR or worse) warn; against an unknown main forecast any restriction does
      if (c !== "UNK" && c !== "VFR" && RANK[c] > RANK[prevailing.cat] && (cat === null || RANK[c] > RANK[cat])) { t = at; cat = c; }
    }
    if (t === null) continue;
    if (!worst || RANK[cat] > RANK[worst.cat] || (RANK[cat] === RANK[worst.cat] && t < worst.t)) {
      worst = {
        cat,
        t,
        active: t <= now,
        type: groupTag(p, taf).trim(), // e.g. "TEMPO", "PROB30", "PROB30 TEMPO"
      };
    }
  }
  return worst;
}

// Times where the main forecast can change: each FM/BECMG start, and each
// BECMG transition end (an FM1530 shows as 3:30 PM, not the next hour).
function changeTimes(taf, from, to) {
  const times = [];
  for (const p of taf.fcsts.filter(isBase)) {
    times.push(p.timeFrom);
    if (num(p.timeTo) !== null) times.push(num(p.timeTo));            // a group ending with no next one: a gap starts
  }
  for (const b of taf._badStarts || []) times.push(b);                // an unreadable group starts: N/A
  for (const p of taf.fcsts.filter(isBase)) {
    if (p.fcstChange === "BECMG" && becEnd(p, taf) !== null) times.push(becEnd(p, taf));
  }
  return [...new Set(times)].filter((t) => t > from && t < to).sort((a, b) => a - b);
}

const speed = (p) => num(p && p.wspd) ?? 0;
const gustOf = (p) => num(p && p.wgst) ?? 0;

// A wind change worth its own timeline row: speed or peak wind changes by
// WIND_CHANGE_KT or more, or gusts begin.
function windShift(a, b) {
  const sa = num(a && a.wspd), sb = num(b && b.wspd);
  if ((sa === null) !== (sb === null)) return true;   // wind known on one side only: its own row
  if (sa === null) return false;                       // both unknown: no change can be read
  // Direction becoming known or unknown (VRB counts as known), when the wind matters
  const known = (x) => num(x && x.wdir) !== null || (x && x.wdir === "VRB");
  if (known(a) !== known(b) && speed(a) >= WIND_DIR_MIN_KT && speed(b) >= WIND_DIR_MIN_KT) return true;
  if (Math.abs(speed(b) - speed(a)) >= WIND_CHANGE_KT) return true;
  const peakA = Math.max(speed(a), gustOf(a)), peakB = Math.max(speed(b), gustOf(b));
  if (Math.abs(peakB - peakA) >= WIND_CHANGE_KT) return true;
  if (gustOf(b) > 0 && gustOf(a) === 0) return true;
  // To or from a variable wind (e.g. a BECMG wind shift in progress), when it matters
  if ((a && a.wdir === "VRB") !== (b && b.wdir === "VRB") &&
      speed(a) >= WIND_DIR_MIN_KT && speed(b) >= WIND_DIR_MIN_KT) return true;
  // Direction swing (e.g. a front: 180 -> 360), when both winds are strong enough to matter
  const da = num(a && a.wdir), db = num(b && b.wdir); // missing direction is never 000
  if (da !== null && db !== null &&
      speed(a) >= WIND_DIR_MIN_KT && speed(b) >= WIND_DIR_MIN_KT) {
    const diff = Math.abs((((db - da) % 360) + 540) % 360 - 180);
    if (diff >= WIND_DIR_CHANGE_DEG) return true;
  }
  return false;
}

// Next time after `from` that the category changes (or, with withWind, the wind).
function nextChange(taf, from, lastP, withWind) {
  const end = taf.validTimeTo || from + 30 * 3600;
  for (const t of changeTimes(taf, from, end)) {
    const p = prevailingAt(taf, t);
    if (!p && lastP.cat !== "UNK" && t < (taf.validTimeTo || Infinity)) return { t, cat: "UNK", p: { wspd: null, gap: true } };   // gap: N/A
    if (p && (p.cat !== lastP.cat || (withWind && windShift(lastP, p)))) return { t, cat: p.cat, p };
  }
  return null;
}

// Timeline rows: now, then the next changes (3 rows small, MEDIUM_ROWS medium).
// Small marks category changes only; medium also marks big wind changes.
// If the forecast changes less often, later rows step ahead 3 hours.
function timeline(taf, now, cur, count = 3, withWind = false) {
  const rows = [{ t: now, cat: cur.cat, now: true, p: cur }];
  const end = taf.validTimeTo || now + 30 * 3600;
  let last = rows[0];
  while (rows.length < count) {
    const ch = nextChange(taf, last.t, last.p, withWind);
    if (ch) {
      last = { t: ch.t, cat: ch.cat, now: false, p: ch.p };
    } else {
      const t = Math.floor(last.t / 3600) * 3600 + 3 * 3600;
      if (t >= end) break;
      const p = prevailingAt(taf, t);
      // No forecast for that time (gap): shown as N/A, not the previous conditions carried on
      last = { t, cat: p ? p.cat : "UNK", now: false, p: p || { wspd: null } };
    }
    rows.push(last);
  }
  return rows;
}

// First gust at or above GUST_ALERT_KT, now or within GUST_LOOKAHEAD_HRS,
// in the main forecast or in a TEMPO/PROB group.
function gustAhead(taf, now, until = Infinity) {
  const end = Math.min(now + GUST_LOOKAHEAD_HRS * 3600, num(taf.validTimeTo) ?? Infinity, until);
  const hits = [];
  const t0 = tafStart(taf, now);
  for (const t of t0 < end ? [t0, ...changeTimes(taf, t0, end)] : []) {
    const pw = prevailingAt(taf, t);
    const g = gustOf(pw);
    if (g >= GUST_ALERT_KT) hits.push({ t, g, wind: pw, tag: "" });
  }
  for (const p of taf.fcsts.filter(isTemp)) {
    if (p.timeTo <= now || p.timeFrom >= end) continue;
    // The TEMPO/PROB group's own wind (its direction may differ from the main forecast's)
    const gw = { ...p, ...groupWind(p) };                  // checked like every other wind
    if (gustOf(gw) >= GUST_ALERT_KT) hits.push({ t: Math.max(p.timeFrom, now, num(taf.validTimeFrom) || 0), g: gustOf(gw), wind: gw, tag: groupTag(p, taf) });
  }
  if (!hits.length) return null;
  hits.sort((a, b) => a.t - b.t || b.g - a.g);
  // The strongest one too, when it's at least 10 kt more than the first (e.g. G22 now, G45 tonight)
  const max = hits.reduce((m, h) => (h.g > m.g ? h : m), hits[0]);
  return { ...hits[0], active: hits[0].t <= now, max: max.g >= hits[0].g + 10 ? max : null };
}

// Significant weather in a weather string like "-TSRA BR", most serious first.
const HAZARDS = [
  { re: /FC/,            rank: 9, icon: "🌪️", code: "FC" },   // funnel cloud
  { re: /TS/,            rank: 8, icon: "⛈️", code: "TS" },   // thunderstorm (incl. VCTS)
  { re: /FZRA/,          rank: 7, icon: "🧊", code: "FZRA" }, // freezing rain
  { re: /FZDZ/,          rank: 7, icon: "🧊", code: "FZDZ" }, // freezing drizzle
  { re: /GR/,            rank: 7, icon: "🧊", code: "GR" },   // hail
  { re: /PL/,            rank: 6, icon: "🧊", code: "PL" },   // ice pellets
  { re: /\+[A-Z]*SN/,    rank: 6, icon: "❄️", code: "+SN" },  // heavy snow
  { re: /SN/,            rank: 5, icon: "❄️", code: "SN" },   // snow
  { re: /SQ/,            rank: 5, icon: "💨", code: "SQ" },   // squall
  { re: /FZFG/,          rank: 4, icon: "🧊", code: "FZFG" }, // freezing fog
];
// Every significant weather in the string, most serious first ("+SN" covers "SN").
function wxHazards(wx) {
  if (!wx) return [];
  const list = HAZARDS.filter((h) => h.re.test(wx));
  return list.some((h) => h.code === "+SN") ? list.filter((h) => h.code !== "SN") : list;
}

function groupTag(p, taf) {
  const pr = hasProb(p) ? num(p.probability) : num((String(p.fcstChange || "").match(/^PROB(\d{2})$/) || [])[1]);
  if (pr === null) return p.fcstChange === "TEMPO" ? "TEMPO " : isTemp(p) ? "PROB " : "";
  const g = taf && rawGroups(taf).find((x) => x.kind === "PROB" && Math.abs(x.s - p.timeFrom) < 60);
  return `PROB${pr}${g && /^PROB\d{2} TEMPO\b/.test(g.g) ? " TEMPO" : ""} `;
}
const whenText = (t, now) => (t <= now ? "now" : dayTimeText(t)); // "Thu 3 AM" when not today

// The raw TAF text split into its parts, with times in epoch seconds:
// [{ g: text, kind: "BASE" | "FM" | "BECMG" | "TEMPO" | "PROB", s: start, e: end }].
// The opening part and FM last until the next FM; BECMG lasts until the next FM
// (its change stays); TEMPO/PROB end at their stated time. Worked out once per TAF.
function rawGroups(taf) {
  if (taf._groups) return taf._groups;
  const raw = String(taf.rawTAF || "").replace(/\s+/g, " ");
  const from = taf.validTimeFrom, to = taf.validTimeTo || (from ? from + 30 * 3600 : null);
  if (!from || !raw) return (taf._groups = []);
  const base = new Date(from * 1000);
  const at = (dd, hh, mm = 0) => {   // day/hour in the TAF's month (or the next, at month end)
    if (dd < 1 || dd > 31 || hh > 24 || mm > 59) return NaN;       // impossible: the group is ignored
    // This month, or the next one (Date.UTC carries December into January of the next year)
    for (const mo of [base.getUTCMonth(), base.getUTCMonth() + 1]) {
      const days = new Date(Date.UTC(base.getUTCFullYear(), mo + 1, 0)).getUTCDate();
      if (dd > days) continue;                                     // no such day that month
      const t = Date.UTC(base.getUTCFullYear(), mo, dd, hh, mm) / 1000;
      if (t >= from - 2 * 86400) return t;
    }
    return NaN;
  };
  // "PROB30 TEMPO ..." is one group: rejoin a bare "PROB30" with the TEMPO after it
  const parts = raw.split(/ (?=FM\d{6}|BECMG |TEMPO |PROB\d{2} )/)
    .reduce((acc, g) => (acc.length && /^PROB\d{2}$/.test(acc[acc.length - 1]) ? (acc[acc.length - 1] += " " + g) : acc.push(g), acc), []);
  const groups = parts.map((g, i) => {
    let m, s = from, e = null, be = null;
    const kind = i === 0 ? "BASE" : (g.match(/^(FM|BECMG|TEMPO|PROB)/) || [, "BASE"])[1];
    if ((m = g.match(/^FM(\d{2})(\d{2})(\d{2})/))) s = at(+m[1], +m[2], +m[3]);
    else if (i > 0 && !(m = g.match(/\b(\d{2})(\d{2})\/(\d{2})(\d{2})\b/))) s = NaN;   // no readable time: ignored
    else if (i > 0) {
      s = at(+m[1], +m[2]);
      if (kind !== "BECMG") e = at(+m[3], +m[4]);
      else be = at(+m[3], +m[4]);       // BECMG: when the transition ends
    }
    return { g, kind, s, e, be };
  });
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].e !== null) continue;
    // The opening part, FM and BECMG groups (and wind shear in them) last until the next FM: a BECMG
    // that doesn't mention wind shear isn't taken to end it (the cautious reading)
    const next = groups.slice(i + 1).find((x) => x.kind === "FM" && x.s > groups[i].s);
    groups[i].e = next ? next.s : to;
  }
  return (taf._groups = groups.filter((x) => Number.isFinite(x.s) && Number.isFinite(x.e) && x.e > x.s));
}

// Times of the raw-TAF parts that contain wind shear (WSxxx/xxxxxKT): [{ s, e }].
function rawShearTimes(taf) {
  return rawGroups(taf).filter((x) => /\bWS\d{3}\/\d{5,6}KT/.test(x.g)).map(({ g, s, e }) => ({ s, e,
    tag: (g.match(/^PROB\d{2}/) || [""])[0] ? `${g.match(/^PROB\d{2}/)[0]} ` : /^TEMPO/.test(g) ? "TEMPO " : "" }));
}

// Every warning for now and the next TEMPO_LOOKAHEAD_HRS (gusts: GUST_LOOKAHEAD_HRS),
// most serious first; ties go to the soonest. One per kind.
// until (optional): only this TAF's warnings before then (a held TAF, up to where the new one takes
// over): every look-ahead below stops there, so nothing later can replace or add to them.
function collectWarnings(taf, now, obs, until = Infinity) {
  const end = Math.min(now + TEMPO_LOOKAHEAD_HRS * 3600, num(taf.validTimeTo) ?? Infinity, until);
  const list = [];
  const add = (key, rank, t, text, wind = null, g = null) => list.push({ key, rank, t, text, wind, g });

  // Weather observed right now
  for (const w of obsHazards(obs)) add(w.key, w.rank, now, w.text, w.wind);

  // Weather in the main forecast, and in TEMPO/PROB groups
  const t0 = tafStart(taf, now);
  for (const t of t0 < end ? [t0, ...changeTimes(taf, t0, end)] : []) {
    for (const h of wxHazards((prevailingAt(taf, t) || {}).wx)) add(h.code, h.rank, t, `${h.icon} ${h.code} ${whenText(t, now)}`);
  }
  for (const p of taf.fcsts.filter(isTemp)) {
    if (p.timeTo <= now || p.timeFrom >= end) continue;
    const t = Math.max(p.timeFrom, now, num(taf.validTimeFrom) || 0);   // never "now" before the TAF starts
    for (const h of wxHazards(p.wxString)) add(h.code, h.rank, t, `${h.icon} ${groupTag(p, taf)}${h.code} ${whenText(t, now)}`);
  }

  // Low-level wind shear (WS group), only while it's in effect within the window. From the decoded
  // groups (any wind shear height or speed present; the widget uses only whether one is there, not its
  // values) and from the raw TAF text (the feed may decode only some). Each warning's time is its
  // group's own start, clipped to the TAF's validity and the window: "now" only when it's already in
  // effect, never for one that starts later. Ended or out-of-window groups don't warn; one LLWS kept below.
  const vf = num(taf.validTimeFrom) ?? -Infinity, vt = num(taf.validTimeTo) ?? Infinity;
  const shearAt = (s, e) => {
    const from = Math.max(s, now, vf), to = Math.min(e ?? Infinity, vt, end);
    return Number.isFinite(from) && from < to ? from : null;
  };
  for (const p of taf.fcsts) {
    const has = (num(p.wshearHgt) !== null && num(p.wshearHgt) >= 0) || (num(p.wshearSpd) !== null && num(p.wshearSpd) >= 0);
    if (!has) continue;
    const t = shearAt(p.timeFrom, num(p.timeTo));
    if (t !== null) add("LLWS", 7, t, `🌀 ${groupTag(p, taf)}LLWS ${whenText(t, now)}`);
  }
  for (const g of rawShearTimes(taf)) {
    const t = shearAt(g.s, g.e);
    if (t !== null) add("LLWS", 7, t, `🌀 ${g.tag}LLWS ${whenText(t, now)}`);
  }

  // TEMPO/PROB worse category
  const temp = temporaryAhead(taf, now, until);
  if (temp) {
    const when = temp.active ? "" : ` ${dayTimeText(temp.t)}`;
    add("CAT", { LIFR: 6, IFR: 5, MVFR: 3 }[temp.cat] || 3, temp.t, `⚠️ ${temp.type} ${CAT[temp.cat].label}${when}`);
  }

  // Gusts: observed now (outranks a forecast gust at the same time), then forecast
  // 9: a forecast gust at least 10 kt above the observed one is its own warning (not hidden by it)
  const gust = gustAhead(taf, now, until);
  const obsG = Math.max(0, ...obsHazards(obs).filter((w) => w.key === "GUST").map((w) => w.g));
  if (gust) add(obsG && Math.max(gust.g, gust.max ? gust.max.g : 0) >= obsG + 10 ? "GUSTF" : "GUST", 2, gust.t, `💨 ${gust.tag}G${gust.g} ${gust.active ? "now" : "at " + dayTimeText(gust.t)}` +
    // The strongest one too (small: without "max", so it fits)
    (gust.max ? ` · ${typeof widgetSize === "function" && widgetSize() === "small" ? "" : "max "}G${gust.max.g} ${dayTimeText(gust.max.t)}` : ""), gust.wind,
    Math.max(gust.g, gust.max ? gust.max.g : 0));

  // Soonest of each kind, then most serious first
  const best = {};
  for (const w of list.sort((a, b) => a.t - b.t || b.rank - a.rank)) if (!best[w.key]) best[w.key] = w;
  return Object.values(best).sort((a, b) => b.rank - a.rank || a.t - b.t);
}

// Warnings with a held TAF: the saved TAF's worked out only up to when the new one starts (so a
// later, worse TEMPO or a stronger gust in the old TAF can't replace an earlier valid one, and none of
// the old TAF's gusts carry on past it), then the new TAF's; observed weather from the METAR either
// way. One per kind (the soonest), most serious first. A gust in the new TAF at least 10 kt stronger than
// the old TAF's is kept as its own warning, never hidden by the earlier one.
function warningsFor(taf, now, obs) {
  if (!taf._next || !(taf._newFrom > now)) return collectWarnings(taf, now, obs);
  const nf = taf._newFrom;
  const before = collectWarnings(taf, now, obs, nf).filter((w) => w.t < nf);
  const oldG = Math.max(0, ...before.filter((w) => w.key === "GUST" || w.key === "GUSTF").map((w) => w.g || 0));
  const after = collectWarnings(taf._next, now, obs).map((w) =>
    (w.key === "GUST" || w.key === "GUSTF") && w.t >= nf && oldG && (w.g || 0) >= oldG + 10 ? { ...w, key: "GUSTN" } : w);
  const all = [...before, ...after];
  const best = {};
  for (const w of all.sort((a, b) => a.t - b.t || b.rank - a.rank)) if (!best[w.key]) best[w.key] = w;
  return Object.values(best).sort((a, b) => b.rank - a.rank || a.t - b.t);
}

// Warnings from the METAR alone (used when there's no TAF): observed weather and gusts.
function observedWarnings(obs) {
  return obsHazards(obs).map((w) => ({ ...w, t: 0 })).sort((a, b) => b.rank - a.rank);
}
// Observed weather and gusts, each naming where it was seen: this airport (no name), the backup
// ("(AMA)"), or this airport's own incomplete report when the backup gave the category ("at TDW")
function obsHazards(obs) {
  if (!obs) return [];
  const out = [];
  const from = (src) => (src && src !== STATION ? ` (${shortId(src)})` : "");
  const one = (wx, wind, tag) => {
    for (const h of wxHazards(wx)) out.push({ key: h.code, rank: h.rank + 0.5, text: `${h.icon} ${h.code} now${tag}`, wind: null });
    const g = gustOf(wind);
    if (g >= GUST_ALERT_KT) out.push({ key: "GUST", rank: 2.5, g, text: `💨 G${g} observed${tag}`, wind });
  };
  one(obs.wx, obs, from(obs.source));
  if (obs.ownWind) one(obs.ownWx, obs.ownWind, ` at ${LABEL}`);
  // One per kind: the airport's own report first
  const seen = new Set();
  return out.reverse().filter((w) => (seen.has(w.key) ? false : seen.add(w.key)));
}

// ---------- Text ----------
function ceilText(p) {
  // Sky not reported: don't claim SKC
  if (p.ceil === null && !skyKnown(p)) return "—";
  if (p.ceil === null) {
    const few = layers(p).find((c) => c && num(c.base) !== null);
    if (few) return `${few.cover}${String(Math.round(num(few.base) / 100)).padStart(3, "0")}`;
    return "SKC";
  }
  // The ceiling layer itself (heights compared as numbers); VV only when the ceiling is the vertical visibility
  const layer = layers(p).find((c) => c && ["BKN", "OVC", "OVX", "VV"].includes(c.cover) && num(c.base) === p.ceil);
  const cover = layer ? layer.cover : num(p.vertVis) === p.ceil ? "VV" : "BKN";
  return `${cover}${String(Math.round(p.ceil / 100)).padStart(3, "0")}`;
}

// q: ">" or "<" as reported (see visQual): kept, e.g. "<1/2", ">6"
function visText(v, q = "") {
  if (v === null) return "—";
  // The stated value back (without VIS_EPS), with its ">" / "<"
  const stated = (x) => Math.round(x * 10000) / 10000;
  if (q === "<") return `<${visText(stated(v + VIS_EPS))}`;
  if (q === ">" && stated(v - VIS_EPS) < 6) return `>${visText(stated(v - VIS_EPS))}`;
  if (v > 6) return "6+";
  if (v > 0 && v < 0.25) return "<1/4";
  if (Number.isInteger(v)) return String(v);
  // Show fractions the way a TAF writes them: 1/4, 1/2, 3/4, 1 1/2 ...
  const whole = Math.floor(v);
  const q4 = Math.round((v - whole) * 4) / 4;
  const frac = Math.abs(v - whole - q4) < 0.02 ? { 0.25: "1/4", 0.5: "1/2", 0.75: "3/4" }[q4] : null;   // exact quarters only
  if (frac) return whole ? `${whole} ${frac}` : frac;
  return String(Math.round(v * 100) / 100);
}

function windText(p) {
  const spd = num(p && p.wspd);
  if (p && p.windBad) return "?";                     // reported but invalid
  if (spd === null || spd < 0) return "—";          // not reported: never "Calm"
  const gst = num(p.wgst) ?? 0;
  if (spd === 0 && gst === 0) return "Calm";
  const d = num(p.wdir);
  // VRB only when reported; "~" after the direction = worked out for a BECMG change in progress
  // (VRB~: the direction swings; 180~: the speed or gust is the worse of before and after)
  const est = p.wdirEst || p.windEst ? "~" : "";
  const dir = (p.wdir === "VRB" ? "VRB" : d === null || d < 0 || d > 360 ? "---" : String(d).padStart(3, "0")) + est;
  return `${dir}@${spd}${gst > 0 ? "G" + gst : ""}`;
}

// "6 PM" if today, else "Mon 6 PM"
function dayTimeText(epoch) {
  const d = new Date(epoch * 1000);
  if (d.toDateString() === new Date().toDateString()) return timeText(epoch);
  const df = new DateFormatter();
  df.dateFormat = "EEE";
  return `${df.string(d)} ${timeText(epoch)}`;
}

function timeText(epoch) {
  const d = new Date(epoch * 1000);
  const df = new DateFormatter();
  df.dateFormat = d.getMinutes() ? "h:mm a" : "h a";
  return df.string(d);
}

// True between sunrise and sunset (sun's center above -0.833°, the standard
// sunrise/sunset definition). Accurate to a minute or two, plenty for an icon.
function sunIsUp(date, lat, lon) {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5; // days since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) * 15 * rad;
  const ha = gmst + lon * rad - ra;
  const alt = Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha));
  return alt / rad > -0.833;
}

function headerIcon(cat) {
  // Sun position: this airport's, else (icon only) the TAF station's, else TDW's
  // Each position used only whole (both numbers valid, in range, not 0,0): never one airport's latitude
  // with another's longitude
  const alt = typeof ICON_POS !== "undefined" && ICON_POS && posValid(ICON_POS.lat, ICON_POS.lon) ? ICON_POS : TDW;
  const pos = posValid(SITE.lat, SITE.lon) ? SITE : alt;
  const lat = num(pos.lat), lon = num(pos.lon);
  if (!sunIsUp(new Date(), lat, lon) && NIGHT_ICON[cat]) return NIGHT_ICON[cat];
  return ICON[cat];
}

// ---------- Widget ----------
function addLine(w, str, font, color) {
  const t = w.addText(str);
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.75;
  return t;
}

// One timeline row. On the "Now" row, if the latest METAR's category differs
// from what the TAF forecast for now, a small "fcst MVFR" shows before it.
function addTimelineRow(stack, row, withWind) {
  const r = stack.addStack();
  r.layoutHorizontally();
  r.centerAlignContent();
  r.setPadding(withWind ? 3 : 2, 7, withWind ? 3 : 2, 7);
  r.cornerRadius = 7;
  r.backgroundColor = row.now ? ROW_NOW : ROW_LATER;
  addLine(r, `${DOT[row.cat]} ${row.now ? "Now" : dayTimeText(row.t)}${row.fromNext ? " new" : ""}`, Font.semiboldSystemFont(10), WHITE);
  r.addSpacer();
  if (row.fcst) {
    addLine(r, `fcst ${CAT[row.fcst].label}`, Font.systemFont(9), RANK[row.cat] > RANK[row.fcst] ? WARN : FAINT);
    r.addSpacer(4);
  }
  if (withWind) {
    addLine(r, windText(row.p), Font.semiboldSystemFont(10), windColor(row.p, SOFT));
    const catBox = r.addStack();
    catBox.size = new Size(40, 0);
    catBox.addSpacer();
    addLine(catBox, CAT[row.cat].label, Font.heavySystemFont(11), WHITE);
  } else {
    addLine(r, CAT[row.cat].label, Font.heavySystemFont(11), WHITE);
  }
}

// When the TAF's forecast starts: now, or later if it isn't in effect yet.
const tafStart = (taf, now) => Math.max(now, taf.validTimeFrom || 0);

// Timeline rows from the TAF, with the "Now" row taken from the METAR if there is one.
// cur = the forecast at tafStart. If the TAF hasn't started yet, its rows begin at
// its start time (not labeled "Now"), after a "Now" row from the METAR if there is one.
function rowsFor(taf, now, cur, obs, count, withWind) {
  // A saved TAF held until a newer one starts: its rows up to then, the new TAF's after
  if (taf._next && taf._newFrom > now) {
    const nf = taf._newFrom, next = taf._next;
    const { _next, ...held } = taf;
    const before = rowsFor(held, now, cur, obs, count, withWind).filter((r) => r.t < nf);
    const nc = prevailingAt(next, nf);
    if (!nc || before.length >= count) return before.slice(0, count);
    const after = timeline(next, nf, nc, count - before.length, withWind).map((r) => ({ ...r, now: false, fromNext: true }));
    return [...before, ...after];
  }
  const start = tafStart(taf, now);
  if (start > now) {
    const later = timeline(taf, start, cur, obs ? count - 1 : count, withWind);
    later[0] = { ...later[0], now: false };
    return obs ? [{ t: now, cat: obs.cat, now: true, p: obs, fcst: null }, ...later] : later;
  }
  const rows = timeline(taf, now, cur, count, withWind);
  if (obs) rows[0] = { ...rows[0], cat: obs.cat, p: obs, fcst: obs.cat !== cur.cat ? cur.cat : null };
  return rows;
}

function widgetSize() {
  const fam = config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE;
  return ["medium", "large", "extraLarge"].includes(fam) ? "medium" : "small";
}

const windColor = (p, normal) => (gustOf(p) >= GUST_ALERT_KT ? WARN : normal);

function issuedText(taf) {
  const issued = taf.issueTime ? new Date(taf.issueTime) : null;
  if (!issued || isNaN(issued)) return "--";
  const df = new DateFormatter();
  df.useShortTimeStyle();
  return df.string(issued);
}

// Up to `max` warning lines, most serious first. If there are more, the last line
// says how many more (e.g. "⛈️ TS 3 PM · +2 more"). Returns how many were shown.
// minScale: how far a long line may shrink before it's cut (small widget: further, so the
// "+N more" count at the end stays visible)
function addWarningLines(stack, warnings, max, minScale = 0.75) {
  const shown = warnings.slice(0, max);
  const more = warnings.length - shown.length;
  shown.forEach((w, i) => {
    if (i > 0) stack.addSpacer(1);
    const last = i === shown.length - 1 && more > 0;
    const t = addLine(stack, last ? `${w.text} · +${more} more` : w.text, Font.semiboldSystemFont(10), WARN);
    t.minimumScaleFactor = minScale;
  });
  return shown.length;
}

// METAR report time, e.g. "METAR 11:31 PM", with the reporting airport when it's
// a backup ("AMA METAR 11:31 PM"). Orange when over METAR_OLD_MINUTES old at the
// last refresh, or "⚠️ No recent METAR" when there isn't one.
function addMetarAge(stack, obs, size = 9, minScale = 0.75) {
  if (!obs || !obs.time) {
    const why = missingWhy("metar");   // the service had no recent report, or couldn't be reached
    addLine(stack, why ? `⚠️ METAR not received · ${why}` : "⚠️ No recent METAR", Font.semiboldSystemFont(size), WARN);
    return;
  }
  const ageM = Math.max(0, Math.round((Date.now() - obs.time.getTime()) / 60000));
  const old = ageM > METAR_OLD_MINUTES;
  const other = obs.source && obs.source !== STATION;
  const src = other ? `${shortId(obs.source)} ` : "";
  // Another airport's report: its distance from this one, when both positions are known
  const nm = other && posValid(obs.lat, obs.lon) && posValid(SITE.lat, SITE.lon)
    ? Math.round(distNm({ lat: num(SITE.lat), lon: num(SITE.lon) }, { lat: num(obs.lat), lon: num(obs.lon) })) : null;
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const age = ageM < 60 ? `${ageM}m` : `${Math.floor(ageM / 60)}h${ageM % 60 ? ageM % 60 : ""}`;
  const t = addLine(stack, `${old || other ? "⚠️ " : ""}${other ? `${shortId(obs.source)} est. ` : ""}METAR ${df.string(obs.time)} (${age}${nm !== null ? `, ${nm} nm` : ""})`,
    Font.systemFont(size), old || other ? WARN : FAINT);
  t.minimumScaleFactor = minScale;   // small: shrinks further rather than cut off the age at the end
}

// "Issued 5:20 PM · KAMA", or "⚠️ Cached 5:20 PM · KAMA" when offline.
function addIssuedLine(stack, taf, stale) {
  // "AMA TAF 5:38 PM" (airport named when it's not this one), "⚠️ Cached AMA TAF 5:38 PM" when offline
  const src = taf._source && taf._source !== STATION ? `${shortId(taf._source)} ` : "";
  const nx = taf._next && taf._next._source && taf._next._source !== taf._source ? `${shortId(taf._next._source)} ` : "";
  const next = !stale && taf._newFrom ? ` · new ${nx}${timeText(taf._newFrom)}` : "";
  const until = !next && num(taf.validTimeTo) ? ` · to ${dayTimeText(taf.validTimeTo)}` : "";
  addLine(stack, `${stale ? "⚠️ Cached " : taf._held ? "Saved " : ""}${src}TAF ${issuedText(taf)}${next}${until} ${zoneText()}`,
    Font.systemFont(9), stale ? WARN : FAINT);
}

// Time zone the widget's times are in (the phone's), e.g. "CST"
function zoneText() { const df = new DateFormatter(); df.dateFormat = "zzz"; return df.string(new Date()); }
// "180T@15kt": the TAF/METAR wind is TRUE, in knots (the compact timeline rows leave these off)
const windLabel = (p) => { const t = windText(p); return /^\d{3}@/.test(t) ? t.replace(/^(\d{3})@/, "$1T@") + "kt" : /@/.test(t) ? `${t}kt` : t; };

// Works with a TAF and a METAR, a TAF only (no current METAR), or a METAR only (no TAF).
function buildWidget(taf, stale, obs) {
  const now = Date.now() / 1000;
  const started = !taf || tafStart(taf, now) <= now;   // false: the TAF hasn't started yet
  const curFc = taf ? prevailingAt(taf, tafStart(taf, now)) : null;
  // In a gap the forecast doesn't cover: "now" is N/A, but later groups and warnings still show
  const cur = curFc || (taf ? { cat: "UNK", clouds: [], wspd: null, gap: true } : null);
  // What "now" shows: the METAR, else the TAF if it's in effect, else nothing (N/A).
  const shown = obs || (started ? curFc : null);
  const fromFcst = !obs && !!shown;           // labeled "fcst" so it's never mistaken for an observation
  const catKey = shown ? shown.cat : "UNK";
  const style = CAT[catKey];
  const warnings = taf && cur ? warningsFor(taf, now, obs) : observedWarnings(obs);
  // Data notes (never hidden by a weather warning): shown on the bottom line
  const notes = [];
  if (cur && cur.gap) notes.push("no fcst for now");
  if (cur && cur.becUncertain) notes.push("BECMG end unclear");
  if (taf && taf._badGroups) notes.push(`${taf._badGroups} TAF group${taf._badGroups > 1 ? "s" : ""} unreadable`);
  if (taf && taf._badIssue) notes.push("issue time unreadable");
  // A saved TAF shown because no live one came in this run: why (the first TAF request that failed)
  if (taf && stale) {
    const f = Object.keys(WX_FAIL).filter((k) => k.startsWith("taf:")).map((k) => WX_FAIL[k])[0];
    notes.push(`saved TAF: ${f ? FAIL_TEXT[f] : remainingS() <= 4 ? "out of time" : "no live TAF"}`);
  }
  if (NEAREST && LOCATION_ROUGH) notes.push(`location ±${(LOCATION_ROUGH / 1000).toFixed(1)} km`);
  if (obs && obs.ownIncomplete) notes.push(`${LABEL} METAR incomplete`);
  if (obs && (obs.vis === null || !obs.sky)) notes.push(`METAR ${obs.vis === null && !obs.sky ? "sky, vis" : obs.vis === null ? "vis" : "sky"} missing`);

  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [new Color(style.top), new Color(style.bottom)];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(12, 13, 12, 13);
  w.url = taf ? `https://aviationweather.gov/data/taf/?ids=${taf._source || STATION}` : `https://aviationweather.gov/data/metar/?ids=${(obs && obs.source) || STATION}`;
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);   // a request: iOS decides when

  const ctx = { taf, stale, now, cur, obs, shown, catKey, style, warnings, started, fromFcst, notes };
  if (widgetSize() === "medium") buildMedium(w, ctx);
  else buildSmall(w, ctx);
  return w;
}

// Rows: from the TAF (with the METAR as "Now"), or just the METAR's "Now" row without a TAF
function rowsOf(ctx, count, withWind) {
  const { taf, now, cur, obs } = ctx;
  if (taf && cur) return rowsFor(taf, now, cur, obs, count, withWind);
  return obs ? [{ t: now, cat: obs.cat, now: true, p: obs, fcst: null }] : [];
}
// "AMA" (+ distance) when the TAF is another airport's: an estimate for this airport
function tafSourceText(taf) {
  if (!taf || !taf._source || taf._source === STATION) return "";
  const nm = posValid(taf.lat, taf.lon) && posValid(SITE.lat, SITE.lon)
    ? Math.round(distNm({ lat: num(SITE.lat), lon: num(SITE.lon) }, { lat: num(taf.lat), lon: num(taf.lon) })) : null;
  return `${shortId(taf._source)}${nm !== null ? ` ${nm}nm` : ""}`;
}
const ADVISORY = "Forecast summary only · get a full briefing";
// Bottom line: data notes first (amber), then (small) the TAF's end and time zone, then the advisory.
// Small: the TAF's end only when a warning took the line that otherwise shows "Valid until" (never twice),
// and at most two notes plus a count, so the advisory at the end always fits in the two lines.
function addBottomLine(w, ctx, small) {
  const { taf, notes } = ctx;
  const until = small && ctx.warnShown && taf && num(taf.validTimeTo) && tafStart(taf, ctx.now) <= ctx.now
    ? `to ${dayTimeText(taf.validTimeTo)} ${zoneText()}` : "";
  const list = small && notes.length > 2 ? [...notes.slice(0, 2), `+${notes.length - 2} more`] : notes;
  // Small is narrow: a short advisory, and up to 2 lines when there are data notes
  const adv = small ? "not a briefing" : notes.length ? "summary only" : ADVISORY;
  const text = [list.length ? `⚠️ ${list.join(" · ")}` : "", until, adv].filter(Boolean).join(" · ");
  const t = addLine(w, text, Font.systemFont(8), notes.length ? WARN : FAINT);
  t.lineLimit = small && notes.length ? 2 : 1;
  t.minimumScaleFactor = 0.6;
}

function buildSmall(w, ctx) {
  const { taf, stale, now, cur, obs, shown, catKey, style, warnings, started, fromFcst } = ctx;
  // Header: icon + name, then the TAF's source and issue time (orange ⚠️ when cached or saved)
  const head = w.addStack();
  head.centerAlignContent();
  addLine(head, `${headerIcon(catKey)} ${LABEL} TAF`, Font.boldSystemFont(10), SOFT);
  head.addSpacer();
  // Backup TAF: its airport, and its distance unless the METAR line below already gives it (same
  // airport), so the issue time fits
  const src = taf && obs && obs.source === taf._source && taf._source !== STATION ? shortId(taf._source) : tafSourceText(taf);
  const when = !taf ? "no TAF" : !started ? `starts ${timeText(taf.validTimeFrom)}`
    : taf._newFrom && !stale ? `new ${taf._next && taf._next._source !== taf._source ? shortId(taf._next._source) + " " : ""}${timeText(taf._newFrom)}` : issuedText(taf);
  const tag = `${stale ? "⚠️ " : taf && taf._held ? "saved " : ""}${src ? src + " " : ""}${when}`;
  const tg = addLine(head, tag, Font.semiboldSystemFont(9), stale || !started || !taf || src ? WARN : SOFT);
  tg.minimumScaleFactor = 0.6;   // shrinks rather than cut off the time

  w.addSpacer(2);

  // Category + current ceiling and visibility
  const top = w.addStack();
  top.layoutHorizontally();
  top.centerAlignContent();
  addLine(top, style.label, Font.heavySystemFont(28), WHITE);
  if (fromFcst) addLine(top, " fcst", Font.semiboldSystemFont(9), SOFT);
  else if (obs && obs.catGiven) addLine(top, " ⚠️rptd", Font.semiboldSystemFont(9), WARN);   // the report's own category (sky or vis incomplete)
  else if (obs && obs.rptdCat) addLine(top, " ⚠️rptd VFR", Font.semiboldSystemFont(9), WARN);   // reported VFR, not confirmed
  top.addSpacer();
  if (shown) {
    const cond = top.addStack();
    cond.layoutVertically();
    const c1 = cond.addStack(); c1.addSpacer();
    addLine(c1, `☁️ ${ceilText(shown)}`, Font.semiboldSystemFont(10), WHITE);
    const c2 = cond.addStack(); c2.addSpacer();
    addLine(c2, `👁️ ${visText(shown.vis, shown.visQ)} SM`, Font.semiboldSystemFont(10), WHITE);
  }

  // Two rows (three before the advisory line was added), so warnings and sources never get cut
  const rows = rowsOf(ctx, 2, false);
  if (rows.length) {
    w.addSpacer(5);
    rows.forEach((row, i) => {
      if (i > 0) w.addSpacer(3);
      addTimelineRow(w, row, false);
    });
  }

  w.addSpacer();
  // Warning (or valid-until) first, then the METAR time, then the advisory
  ctx.warnShown = addWarningLines(w, warnings, 1, 0.6) > 0;
  if (!ctx.warnShown) {
    const until = !taf ? noTafText() : !started ? `TAF starts ${dayTimeText(taf.validTimeFrom)}`
      : taf.validTimeTo ? `Valid until ${dayTimeText(taf.validTimeTo)} ${zoneText()}` : `Issued ${issuedText(taf)}`;
    addLine(w, until, Font.systemFont(9), taf ? FAINT : WARN);
  }
  w.addSpacer(1);
  addMetarAge(w, obs, 9, 0.6);
  addBottomLine(w, ctx, true);
}

// Medium: current conditions on the left, a longer timeline with wind on the right.
function buildMedium(w, ctx) {
  const { taf, stale, now, cur, obs, shown, catKey, style, warnings, started, fromFcst } = ctx;
  const body = w.addStack();
  body.layoutHorizontally();
  body.spacing = 12;

  // Left column
  const left = body.addStack();
  left.layoutVertically();
  left.size = new Size(118, 0);
  const head = left.addStack();
  head.centerAlignContent();
  addLine(head, `${headerIcon(catKey)} ${LABEL} TAF`, Font.boldSystemFont(10), SOFT);
  head.addSpacer(4);
  const src = tafSourceText(taf);
  const tag = [src ? `${src} est.` : "", stale ? "cached" : taf && taf._held ? "saved" : "", !taf ? "no TAF" : ""].filter(Boolean).join(" · ");
  if (tag) addLine(head, tag, Font.semiboldSystemFont(9), stale || !taf || src ? WARN : SOFT);
  left.addSpacer(2);
  const big = left.addStack();
  big.centerAlignContent();
  addLine(big, style.label, Font.heavySystemFont(30), WHITE);
  if (fromFcst) addLine(big, " fcst", Font.semiboldSystemFont(9), SOFT);
  else if (obs && obs.catGiven) addLine(big, " ⚠️rptd", Font.semiboldSystemFont(9), WARN);
  else if (obs && obs.rptdCat) addLine(big, " ⚠️rptd VFR", Font.semiboldSystemFont(9), WARN);
  left.addSpacer(3);
  if (shown) {
    addLine(left, `☁️ ${ceilText(shown)}`, Font.semiboldSystemFont(10), WHITE);
    left.addSpacer(1);
    addLine(left, `👁️ ${visText(shown.vis, shown.visQ)} SM`, Font.semiboldSystemFont(10), WHITE);
    left.addSpacer(1);
    addLine(left, `🧭 ${windLabel(shown)}`, Font.semiboldSystemFont(10), windColor(shown, WHITE));
  }
  left.addSpacer();
  if (addWarningLines(left, warnings, 2)) left.addSpacer(1);
  if (taf && !started) addLine(left, `TAF starts ${dayTimeText(taf.validTimeFrom)}`, Font.semiboldSystemFont(9), WARN);
  addMetarAge(left, obs);

  // Right column: timeline with wind (4 rows, leaving room for the advisory)
  const right = body.addStack();
  right.layoutVertically();
  const rows = rowsOf(ctx, MEDIUM_ROWS - 1, true);
  rows.forEach((row, i) => {
    if (i > 0) right.addSpacer(3);
    addTimelineRow(right, row, true);
  });
  if (!taf) { right.addSpacer(4); addLine(right, noTafText(), Font.semiboldSystemFont(10), WARN); }
  right.addSpacer();
  if (taf) {
    const issued = right.addStack(); // right-aligned in the bottom-right corner, like TDW Runway's "Updated"
    issued.addSpacer();
    addIssuedLine(issued, taf, stale);
  }
  const adv = right.addStack();
  adv.addSpacer();
  addBottomLine(adv, ctx, false);
}

// "No TAF available" (the service has none), or why it couldn't be fetched
const noTafText = () => { const why = missingWhy("taf"); return why ? `TAF not received · ${why}` : "No TAF available"; };

function errorWidget(msg) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [new Color(CAT.UNK.top), new Color(CAT.UNK.bottom)];
  g.locations = [0, 1];
  w.backgroundGradient = g;
  addLine(w, `${ICON.UNK} ${LABEL} TAF`, Font.boldSystemFont(10), SOFT);
  w.addSpacer(8);
  addLine(w, "N/A", Font.heavySystemFont(36), WHITE);
  const m = addLine(w, `⚠️ ${msg}`, Font.systemFont(11), WHITE);
  m.lineLimit = 3;
  w.addSpacer();
  addLine(w, "Forecast summary only · get a full briefing", Font.systemFont(8), FAINT);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
  return w;
}

// ---------- Run ----------
// Whole run on a time budget: every request (airport, backup, TAF, METAR) checks the time left and
// never starts without enough to finish; the widget is always built. (Giving up on a slow request
// doesn't cancel it in Scriptable; the locks below keep a late answer from changing anything.)
const RUN_BUDGET_S = 24;
const T_START = Date.now();
const remainingS = () => RUN_BUDGET_S - (Date.now() - T_START) / 1000;
// Stops waiting after s seconds; the timer is stopped once the work finishes first
const withTimeout = (p, s) => {
  let tm = null;
  return Promise.race([p, new Promise((_, rej) => { tm = Timer.schedule(Math.max(500, s * 1000), false, () => rej(new Error("timeout"))); })])
    .finally(() => { try { if (tm && tm.invalidate) tm.invalidate(); } catch (e) { /* already fired */ } });
};
let ICON_POS = null;
let RUN_DONE = false;   // set once the widget's data is final: later answers save nothing   // the TAF station's position, for the day/night icon only
// Parameter problems are shown, never guessed around (same rules as TDW Runway, so one Parameter
// can be shared): two elevations, NEAREST with a code, more than two codes, or an unknown word
const PARAM_ISSUE = (() => {
  const ft = PARAM_TOKENS.filter((t) => /FT$/.test(t));
  if (ft.some((t) => !/^\d{2,5}FT$/.test(t))) return `elevation not understood: ${ft.find((t) => !/^\d{2,5}FT$/.test(t))}`;
  if (new Set(ft.map((t) => parseInt(t, 10))).size > 1) return "two different elevations";
  const codes = PARAM_TOKENS.filter((c) => !RESERVED_WORDS.includes(c) && !/FT$/.test(c) && /^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(c));
  if (NEAREST && codes.length) return "NEAREST and an airport code";
  if (codes.length > 2) return "more than two airport codes";
  const odd = PARAM_TOKENS.find((t) => !RESERVED_WORDS.includes(t) && t !== "NIGHT" && !/FT$/.test(t) &&
    !/^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(t) && !/^\d+(\.\d+)?$/.test(t));
  return odd ? `not understood: ${odd}` : null;
})();
let widget;
try {
  if (PARAM_ISSUE) throw Object.assign(new Error(`Parameter: ${PARAM_ISSUE}`), { user: true });
  NET_OK = () => remainingS() > 4;
  NET_TIMEOUT = () => Math.max(2, Math.min(8, remainingS() - 2));
  await withTimeout(resolveNearest(true), Math.max(1, Math.min(10, remainingS() - 14))).catch((e) => {
    console.log(`Nearest: ${e}`);
    if (NEAREST && !STATION_LOCKED) LABEL = "TDW (location timed out)";
  });
  STATION_LOCKED = true;
  await withTimeout(loadSite(false), Math.max(1, remainingS() - 12)).catch((e) => console.log(`Airport: ${e}`));   // position only
  SITE_LOCKED = true;
  // This airport's own TAF and METAR first, at the same time
  const [pTaf, pMet] = await Promise.all([
    withTimeout(loadTaf(STATION), Math.max(1, remainingS() - 4)).catch(() => null),
    withTimeout(loadMetar(STATION), Math.max(1, remainingS() - 4)).catch(() => null),
  ]);
  // Automatic backups looked up only when one of them is missing (typed-in backups are kept)
  const nowS = Date.now() / 1000;
  const tafOk = pTaf && num(pTaf.validTimeFrom) <= nowS;
  const metOk = pMet && (obsOf(pMet) || {}).cat !== "UNK" && !!obsOf(pMet);
  if ((!tafOk || !metOk) && remainingS() > 10) await withTimeout(fillBackup(true), Math.max(1, remainingS() - 8)).catch((e) => console.log(`Backup: ${e}`));
  BACKUP_LOCKED = true;
  // Then each completed (backup, saved copy) on its own; either can fail without stopping the other
  const [tafR, obs] = await Promise.all([
    withTimeout(fetchTaf({ taf: pTaf }), Math.max(1, remainingS() - 2)).catch((e) => { console.log(`TAF: ${e}`); return cachedTaf(); }),
    // A backup that doesn't answer in time never loses this airport's report already downloaded
    withTimeout(fetchObs({ m: pMet }), Math.max(1, remainingS() - 2)).catch((e) => { console.log(`METAR: ${e}`); return pMet ? obsOf(pMet) : null; }),
  ]);
  RUN_DONE = true;
  const taf = tafR ? tafR.taf : null;
  // No position for this airport: the TAF station's is used for the day/night icon only, never
  // for distances (backup distances then aren't shown)
  if (taf && !posValid(SITE.lat, SITE.lon) && posValid(taf.lat, taf.lon)) ICON_POS = { lat: num(taf.lat), lon: num(taf.lon) };
  if (!taf && !obs) {
    // This airport's TAF and METAR both answered "none": no data. Otherwise why they failed: rate limit,
    // server error, unreadable reply, out of time / timeout, or no connection
    const asked = ANSWERED[`taf:${STATION}`] && ANSWERED[`metar:${STATION}`];
    const fails = [WX_FAIL[`taf:${STATION}`], WX_FAIL[`metar:${STATION}`]];
    widget = errorWidget(asked ? `No TAF or current METAR for ${LABEL}${BACKUP_TAF_STATION ? " or " + shortId(BACKUP_TAF_STATION) : ""}`
      : fails.includes("rate") ? "Weather service is limiting requests (too many). Try again in a few minutes"
      : fails.includes("http") ? "Weather service error. Try again later"
      : fails.includes("bad") ? "Weather service sent an unreadable reply"
      : remainingS() <= 4 || fails.includes("timeout") ? "Ran out of time before the weather service answered (slow connection)"
      : "Weather service not reachable (no connection)");
  } else widget = buildWidget(taf, tafR ? tafR.stale : false, obs);
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget(e && e.user ? e.message : `Script error: ${String(e && e.message || e).slice(0, 80)}`);
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else if (widgetSize() === "medium") {
  await widget.presentMedium();
} else {
  await widget.presentSmall();
}
Script.complete();