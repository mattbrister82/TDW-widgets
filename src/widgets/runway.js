// TDW Runway — Home Screen widget for Scriptable (small or medium)
// Wind alignment only: which runway end lines up best with the reported wind. It does not
// show runway availability (NOTAMs), aircraft performance or approval for flight.
// Small: the best-aligned runway end and the next one. Medium: the two best runways, both ends.
// Paved runways are preferred: an unpaved one is never highlighted while a paved one exists
// (AVOID_UNPAVED), but the widget says when an unpaved one lines up clearly better.
// Green ⭐ = best alignment with reliable inputs. Amber ⚠️ = best alignment, but with a reason to
// check: backup, cached or old weather, approximate runway headings (±5°, worked as a range),
// an unreadable wind range, old runway data, a saved or fallback location, unknown surface,
// or a possible tailwind. The reasons are listed on the bottom line.
// Weather: the latest METAR from aviationweather.gov (wind is TRUE; runway headings are
// magnetic, so the local variation is needed: without it no runway is ranked). Backup weather
// comes from the nearest reporting airport within 60 nm when the airport has none.
// Saved copies: weather up to 3 h (marked cached), airport records 30 days (older ones marked).
// NEAREST: the nearest airport that REPORTS WEATHER (a current METAR with wind), not necessarily
// the nearest airport; TDW when within 3 nm. (TDW NOTAM's NEAREST is the nearest airport.)
// Airport Directory data over a year old, or undated, is marked; so are partly unreadable records.
// Wind components are in knots.
// Refresh: asks iOS for every 10 minutes; iOS decides when it actually refreshes.
// Tradewind (KTDW) by default; any airport via the widget's Parameter field.

//@include {"file": "core/airport.js"}

// ---------- Settings ----------
const MAX_AGE_MINUTES = 90;    // older reports count as "not reporting"
const MAX_CACHE_HOURS = 3;     // when offline, don't show a saved report older than this
// With gusts, also show the gust crosswind (e.g. "XW 4R G7"). false hides it only when it's under
// 5 kt above the sustained crosswind; a gust tailwind always shows, and the warnings and amber
// highlighting never depend on this setting.
const SHOW_GUSTS = true;
// Density altitude, from the METAR temperature and altimeter setting.
const DA_ALERT_FT = 6000;     // DA shows in orange at or above this
const REFRESH_MINUTES = 10;
// Size shown when you run the script inside the Scriptable app: "small" or "medium".
// On the Home Screen the widget picks its layout from the size you chose.
const PREVIEW_SIZE = "small";
// Whole run (location, airport, backup, METAR): new requests stop after this, so there's
// always time to show what was found or a clear error (Scriptable ends widget runs at ~30 s)
const RUN_BUDGET_S = 24;
const T_START = Date.now();
const remainingS = () => RUN_BUDGET_S - (Date.now() - T_START) / 1000;
const reqTimeout = () => Math.max(2, Math.min(8, remainingS() - 2));
// Stops waiting after s seconds (the request itself can't be cancelled in Scriptable: it may still
// finish later, which RUN_DONE and the locks keep from changing anything). The timer is stopped as
// soon as the work finishes, either way.
const withTimeout = (p, s) => {
  let tm = null;
  return Promise.race([p, new Promise((_, rej) => { tm = Timer.schedule(Math.max(500, s * 1000), false, () => rej(new Error("timeout"))); })])
    .finally(() => { try { if (tm && tm.invalidate) tm.invalidate(); } catch (e) { /* already fired */ } });
};
let RUN_DONE = false;   // set once the widget's weather is final: a late answer saves nothing
// Errors meant for the widget face (not a script fault)
let SITE_TIMED_OUT = false;          // the airport lookup ran out of time (said so on the widget)
const userErr = (msg) => Object.assign(new Error(msg), { user: true });

// Parameter problems are shown, never quietly guessed around: two different elevations,
// an elevation out of range, NEAREST together with an airport code, more than two codes,
// or a word this widget doesn't know. Plain numbers (a weight for TDW Perf) and the
// TDW Perf options are allowed, so one Parameter can be shared.
const PARAM_ISSUE = (() => {
  const ft = PARAM_TOKENS.filter((t) => /FT$/.test(t));
  if (ft.some((t) => !/^\d{2,5}FT$/.test(t))) return `elevation not understood: ${ft.find((t) => !/^\d{2,5}FT$/.test(t))}`;
  if (new Set(ft.map((t) => parseInt(t, 10))).size > 1) return "two different elevations";
  if (ELEV_OVERRIDE_FT !== null && ELEV_OVERRIDE_FT > 15000) return "elevation over 15,000 ft";
  const codes = PARAM_TOKENS.filter((c) => !RESERVED_WORDS.includes(c) && !/FT$/.test(c) && /^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(c));
  if (NEAREST && codes.length) return "NEAREST and an airport code";
  if (codes.length > 2) return "more than two airport codes";
  const odd = PARAM_TOKENS.find((t) => !RESERVED_WORDS.includes(t) && t !== "NIGHT" && !/FT$/.test(t) &&
    !/^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(t) && !/^\d+(\.\d+)?$/.test(t));
  return odd ? `not understood: ${odd}` : null;
})();

// ---------- Colors ----------
//@include {"file": "core/runway-colors.js"}

// ---------- Data ----------
// Returns a usable METAR for one station, or null if it isn't reporting.
// Only reports that name this station count; of those, the newest with a real report time
// (none, unreadable or in the future = not usable). Wind is checked separately (windCheck).
// Returns { m, answered, fail }: answered = the weather service replied (so "no report" is real,
// not a timeout, no connection or no time left to ask). fail = why it didn't: "rate" (too many
// requests, HTTP 429), "http" (another server error), "bad" (unreadable reply), "timeout", "net",
// or "time" (no time left to ask).
// Sends the User-Agent aviationweather.gov asks for (AWC_AGENT, in core/airport.js). It answers
// a valid request with no data with HTTP 204 and no body (no recent METAR), and allows about 100
// requests a minute (more: HTTP 429).
async function loadStation(id) {
  if (!id) return { m: null, answered: false, fail: null };
  if (remainingS() < 3) return { m: null, answered: false, fail: "time" };
  try {
    const req = new Request(`https://aviationweather.gov/api/data/metar?ids=${id}&format=json`);
    req.timeoutInterval = reqTimeout();
    req.headers = { "User-Agent": AWC_AGENT, Accept: "application/json" };
    let body;
    try { body = await req.load(); } catch (e) { return { m: null, answered: false, fail: /timed? ?out/i.test(String(e && e.message || e)) ? "timeout" : "net" }; }
    const st = num(req.response && req.response.statusCode);
    if (st === 204) return { m: null, answered: true, fail: null };        // answered: no recent report
    if (st === 429) return { m: null, answered: false, fail: "rate" };
    if (st === null || st < 200 || st > 299) return { m: null, answered: false, fail: "http" };
    let data;
    try { data = JSON.parse(body && typeof body.toRawString === "function" ? body.toRawString() : ""); } catch (e) { data = null; }
    if (!Array.isArray(data)) return { m: null, answered: false, fail: "bad" };   // empty or broken 200 reply
    const mine = data.filter((m) => m && typeof m === "object" && String(m.icaoId || "").toUpperCase() === id && usableAge(m, MAX_AGE_MINUTES))
      .sort((a, b) => reportAgeMin(a) - reportAgeMin(b));
    if (!mine.length) return { m: null, answered: true, fail: null };
    mine[0]._source = id;
    return { m: mine[0], answered: true, fail: null };
  } catch (e) {
    return { m: null, answered: false, fail: "bad" };
  }
}
const FAIL_TEXT = { rate: "weather service busy (too many requests)", http: "weather service error",
  bad: "unreadable reply from the weather service", timeout: "weather service timed out", net: "no connection", time: "ran out of time" };
// How usable a report's wind is: 3 = complete (direction, VRB or calm), 2 = speed but no
// direction, 1 = wind missing or invalid, 0 = no report
function windQuality(m) {
  if (!m) return 0;
  const w = windCheck(m);
  if (w.bad || w.none) return 1;
  return w.spd > 0 && w.dir === null ? 2 : 3;
}

async function fetchMetar() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(),
    CUSTOM ? `runway-${STATION}-cache.json` : "tdw-runway-cache.json");

  // Order: a complete live report (airport, then backup); a saved complete report; a live
  // report with speed but no direction; a live report with missing or invalid wind (shown as
  // such). Only complete reports are saved, so a bad one never replaces a good saved copy.
  // A backup already known (typed in, or picked earlier) is asked at the same time when this
  // airport hasn't answered within 3 s, so a slow connection doesn't spend the budget twice in a
  // row; a complete report from this airport is always preferred. Each request waits on its own,
  // so a backup that times out never loses this airport's report.
  const ownP = loadStation(STATION);
  let qt = null;
  const quick = await Promise.race([ownP, new Promise((res) => { qt = Timer.schedule(3000, false, () => res(null)); })]);
  try { if (qt && qt.invalidate) qt.invalidate(); } catch (e) { /* already fired */ }
  const early = quick === null && BACKUP_STATION ? loadStation(BACKUP_STATION) : null;   // started now, used only if needed
  const ownR = await ownP;
  const own = ownR.m;
  let answered = ownR.answered;
  const fails = [ownR.fail];
  let bk = null;
  // No backup typed in: only now (the airport's own report isn't enough) is one looked up
  if (windQuality(own) < 3 && !BACKUP_STATION && CUSTOM && !NEAREST && !SITE_TIMED_OUT && remainingS() > 8) {   // (airport lookup stays locked)
    await withTimeout(fillBackup(false), Math.max(1, remainingS() - 6)).catch((e) => console.log(`Backup: ${e}`));
    BACKUP_LOCKED = true;                // a backup lookup finishing later changes nothing
  }
  if (windQuality(own) < 3 && BACKUP_STATION) {
    const r = await withTimeout(early || loadStation(BACKUP_STATION), Math.max(1, remainingS() - 1))
      .catch(() => ({ m: null, answered: false, fail: "timeout" }));
    bk = r.m && r.m._source === BACKUP_STATION ? r.m : null;
    answered = answered || r.answered;
    fails.push(r.fail);
    // An automatic backup that answered with no current report at all: forgotten at once.
    // One whose report has unusable wind: forgotten after 3 runs in a row. Either way the next run
    // looks for another. A timeout, no connection, a busy or broken weather service, or no time
    // left never counts against it.
    if (r.answered && BACKUP_AUTO && AUTO_BACKUP.metar && !RUN_DONE) {
      try {
        const f = AUTO_BACKUP.metar, saved = readJson(fm, f);
        const strikes = !bk ? 3 : windQuality(bk) < 3 ? (num(saved && saved.strikes) ?? 0) + 1 : 0;
        if (strikes >= 3) { if (fm.fileExists(f)) fm.remove(f); }
        else if (saved && (num(saved.strikes) ?? 0) !== strikes) { writeJson(fm, f, { ...saved, strikes }); }
      } catch (e) { /* next time */ }
    }
  }
  const full = [own, bk].find((m) => windQuality(m) === 3);
  if (full) {
    const rc = rangeChecked(full);
    if (!(rc && (rc.bad || rc.odd)) && !RUN_DONE) writeJson(fm, cache, full);   // reduced-quality range: shown, not saved
    return { metar: full, stale: false };
  }
  const partial = [own, bk].find((m) => windQuality(m) === 2) || [own, bk].find((m) => windQuality(m) === 1);
  // Saved report: only from this airport or its current backup, complete wind, recent
  const cached = readJson(fm, cache);
  if (cached && [STATION, BACKUP_STATION].includes(cached._source) && String(cached.icaoId || "").toUpperCase() === cached._source &&
      windQuality(cached) === 3 && !(rangeChecked(cached) && (rangeChecked(cached).bad || rangeChecked(cached).odd)) &&
      usableAge(cached, MAX_CACHE_HOURS * 60)) {
    // A newer live report with incomplete wind is never hidden: it's named on the widget (its time and
    // what's missing, and its wind or gust when stronger than the saved report's), and the saved
    // report is used whole, never mixed with it
    const newer = partial && reportAgeMin(partial) < reportAgeMin(cached) ? partial : null;
    return { metar: cached, stale: true, newer };
  }
  if (partial) return { metar: partial, stale: false };       // shown as "direction not reported" / invalid
  // The weather service answered with nothing usable, or couldn't be reached (and why)
  const why = fails.find((f) => f && f !== "time") || fails.find(Boolean);
  throw userErr(answered ? `No current METAR from ${shortId(STATION)}${BACKUP_STATION ? ` or ${shortId(BACKUP_STATION)}` : ""}`
    : why === "rate" ? "Weather service is limiting requests (too many). Try again in a few minutes"
    : why === "http" ? "Weather service error. Try again later"
    : why === "bad" ? "Weather service sent an unreadable reply"
    : why === "timeout" || why === "time" ? "Weather service didn't answer in time (slow connection)"
    : "Weather service not reachable (no connection)");
}

// The newer incomplete report beside a saved one, in a few words: "newer 9:53 PM: dir missing,
// 25G35 kt" (its wind shown when it's stronger than the saved report's: a known worse wind isn't hidden)
function newerText(newer, used) {
  if (!newer) return "";
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const w = windCheck(newer), u = windCheck(used);
  const what = w.none ? "wind missing" : w.bad ? "wind invalid" : "dir missing";
  const peak = (x) => (x.none || x.bad ? 0 : Math.max(x.spd, x.gst || 0));
  const stronger = !w.none && !w.bad && peak(w) > peak(u) ? `, ${w.spd}${w.gst ? `G${w.gst}` : ""} kt` : "";
  return `newer ${df.string(obsDate(newer))}: ${what}${stronger}`;
}

//@include {"file": "core/wind.js"}

// "180T@15G25": METAR wind direction is TRUE. Missing direction: "dir?"; invalid wind: "Wind ?"
function windText(m) {
  const w = windCheck(m);
  if (w.none) return "Wind —";
  if (w.bad) return "Wind ?";
  if (w.spd === 0) return "Calm";
  const dir = w.dir === "VRB" ? "VRB" : w.dir === null ? "dir?" : `${String(w.dir).padStart(3, "0")}T`;
  return `${dir}@${w.spd}${w.gst ? `G${w.gst}` : ""}kt`;
}

//@include {"file": "core/density-altitude.js"}

//@include {"file": "core/obs-date.js"}

// ---------- Widget ----------
function widgetSize() {
  const fam = config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE;
  return ["medium", "large", "extraLarge"].includes(fam) ? "medium" : "small";
}

//@include {"file": "core/runway-display.js"}

function buildWidget(metar, stale, newer = null) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [C.bgTop, C.bgBottom];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.url = `https://aviationweather.gov/data/metar/?ids=${metar._source || STATION}`;
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);

  // Header
  const head = w.addStack();
  head.centerAlignContent();
  const usingBackup = metar._source && metar._source !== STATION;
  const title = head.addText(usingBackup ? `🛬 ${LABEL}·${shortId(metar._source)}` : `🛬 ${LABEL}`);
  title.font = Font.boldSystemFont(10);
  title.textColor = usingBackup ? C.warn : C.label;
  title.lineLimit = 1;
  title.minimumScaleFactor = 0.6;   // long codes and backup names shrink rather than get cut
  head.addSpacer();
  const rq = rangeChecked(metar);
  // Wind in kt. Small: without the "kt" (like the HW/XW figures), and allowed to shrink further, so the
  // gust at the end is never cut off ("350T@16G2…")
  const small = widgetSize() !== "medium";
  const wTxt = small ? windText(metar).replace(/kt$/, "") : windText(metar);
  const wind = head.addText(`🧭 ${wTxt}${rq && !rq.bad ? rangeText(metar) : rq ? " V?" : ""}`);
  wind.font = Font.semiboldSystemFont(10);
  wind.textColor = C.text;
  wind.lineLimit = 1;
  wind.minimumScaleFactor = small ? 0.5 : 0.7;

  w.addSpacer(7);

  const ranked = rankRunways(metar);
  const list = ranked.list;
  const usingBk = !!(metar._source && metar._source !== STATION);
  const reasons = cautionReasons(metar, stale, ranked, newer);
  BEST_CAUTION = reasons.length > 0;
  if (ranked.mode === "nowind" || ranked.mode === "norwy" || ranked.mode === "badwind") {
    const t = w.addText(ranked.msg);
    t.font = Font.semiboldSystemFont(12);
    t.textColor = C.warn;
    t.lineLimit = 2;
  } else if (ranked.mode !== "wind") {
    // Calm, variable, direction missing or variation unknown: no runway is ranked. Where the
    // wind could come from any direction, crosswind/tailwind could be up to the full wind/gust.
    const t = w.addText(ranked.msg);
    t.font = Font.heavySystemFont(ranked.mode === "novar" || ranked.mode === "nodir" ? 13 : 16);
    t.textColor = ranked.mode === "calm" || ranked.mode === "variable" ? C.white : C.warn;
    t.lineLimit = 2;
    t.minimumScaleFactor = 0.8;
    w.addSpacer(4);
    const s = w.addText(ranked.max ? `No wind preference · XW/TW up to ${ranked.max} kt` : "No wind preference");
    s.font = Font.semiboldSystemFont(11);
    s.textColor = ranked.max && (ranked.max >= 10 || ranked.mode !== "variable") ? C.warn : C.rowText;
    s.lineLimit = 1;
    s.minimumScaleFactor = 0.7;
  } else if (widgetSize() === "medium") {
    addGrid(w, list);
  } else {
    addRow(w, list[0], true);
    w.addSpacer(reasons.length ? 4 : 6);
    addRow(w, list[1], false);
  }

  w.addSpacer();

  // Medium: laid out like TDW TAF medium (bottom left: DA, then the METAR line, then caution notes;
  // bottom right: "Wind alignment only · check NOTAMs")
  if (widgetSize() === "medium") { mediumFooter(w, metar, stale, newer, reasons, ranked, usingBk); return w; }

  // Small: DA (other cautions to its right), then the METAR line as TDW TAF small shows it
  // ("⚠️ AMA 10:53 PM (7m, 6 nm)", "METAR 10:53 PM (7m)"), then the reminder
  smallFooter(w, metar, stale, reasons, ranked, usingBk);
  return w;
}

// Small footer, matching TDW TAF small (owner's choice, Option B): line 1 DA≈… with any other
// caution notes on its right (amber); line 2 the METAR line in TDW TAF small's short wording;
// line 3 "Wind alignment only · check NOTAMs". The weather-source, cached and age notes are in the
// METAR line, so they aren't repeated. Same three lines as before: never taller.
function smallFooter(w, metar, stale, reasons, ranked, usingBk) {
  const row = w.addStack();
  row.centerAlignContent();
  const da = densityAltitude(metar);
  const tags = [SITE.elevApprox ? "elev≈" : "", num(metar.dewp) === null ? "no dewpt" : "", SITE.elevSet ? "set elev" : ""].filter(Boolean);
  const daT = row.addText(da !== null ? `DA≈${da.toLocaleString("en-US")}′` : num(metar.temp) !== null ? "DA —" : "");
  daT.font = Font.semiboldSystemFont(10);
  daT.textColor = da === null ? C.label : da >= DA_ALERT_FT || usingBk ? C.warn : C.text;
  daT.lineLimit = 1;
  daT.minimumScaleFactor = 0.7;
  const rest = [...reasons.filter((t) => !/^\S+ wx est\./.test(t) && t !== "report >1 h" && t !== "cached wx").map((t) => t.replace(/^cached wx; /, "")),
    ...tags.map((t) => `DA ${t}`), ...(ranked.unpavedBetter ? [`${rwyLabel(ranked.unpavedBetter)} aligns better`] : [])];
  row.addSpacer(4);
  if (rest.length) {
    row.addSpacer();
    const c = row.addText(`⚠️${rest.length > 1 ? `+${rest.length - 1} ` : " "}${rest[0]}`);   // the most important, and how many more
    c.font = Font.systemFont(8);
    c.textColor = C.warn;
    c.lineLimit = 1;
    c.minimumScaleFactor = 0.6;
  }
  // METAR line: TDW TAF small's wording
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const ageM = Math.max(0, Math.round(reportAgeMin(metar)));
  const old = !isFinite(ageM) || ageM > 60;
  const ml = num(metar.lat), mo = num(metar.lon), sl = num(SITE.lat), so = num(SITE.lon);
  const pos = (a, b) => a !== null && b !== null && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0);
  const nm = usingBk && pos(ml, mo) && pos(sl, so) ? Math.round(distNm({ lat: sl, lon: so }, { lat: ml, lon: mo })) : null;
  const age = isFinite(ageM) ? (ageM < 60 ? `${ageM}m` : `${Math.floor(ageM / 60)}h${ageM % 60 ? ageM % 60 : ""}`) : "?";
  const warn = stale || usingBk || old;
  const mt = w.addText(`${warn ? "⚠️ " : ""}${stale ? "Cached " : ""}${usingBk ? `${shortId(metar._source)} ` : "METAR "}${df.string(obsDate(metar))} (${age}${usingBk ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})`);
  mt.font = Font.systemFont(9);
  mt.textColor = warn ? C.warn : C.label;
  mt.lineLimit = 1;
  mt.minimumScaleFactor = 0.75;
  w.addSpacer(1);
  const a = w.addText("Wind alignment only · check NOTAMs");
  a.font = Font.systemFont(8);
  a.textColor = C.label;
  a.lineLimit = 1;
  a.minimumScaleFactor = 0.7;
}

// Medium footer, matching TDW TAF medium so the same things are in the same place:
//   left: DA≈… (amber with backup weather or high DA), then the METAR line in TDW TAF's wording
//         ("⚠️ AMA est. METAR 9:53 PM (48m, 6 nm)", "METAR 9:53 PM (12m)", "⚠️ Cached METAR …"),
//         then any other caution notes (amber, up to 2 lines);
//   right, at the bottom: "Wind alignment only · check NOTAMs · CST" (the times' zone).
// The weather-source, cached and age notes are in the METAR line, so they aren't repeated.
function mediumFooter(w, metar, stale, newer, reasons, ranked, usingBk) {
  const foot = w.addStack();
  foot.bottomAlignContent();
  const L = foot.addStack();
  L.layoutVertically();
  const da = densityAltitude(metar);
  const tags = [usingBk ? `${shortId(metar._source)} wx` : "", SITE.elevApprox ? "elev≈" : "", num(metar.dewp) === null ? "no dewpt" : "", SITE.elevSet ? "set elev" : ""].filter(Boolean);
  const daT = L.addText(da !== null ? `DA≈${da.toLocaleString("en-US")}′${tags.length ? ` ${tags.join(",")}` : ""}` : num(metar.temp) !== null ? "DA —" : "");
  daT.font = Font.semiboldSystemFont(10);
  daT.textColor = da === null ? C.label : da >= DA_ALERT_FT || usingBk ? C.warn : C.text;
  daT.lineLimit = 1;
  daT.minimumScaleFactor = 0.7;
  L.addSpacer(1);
  // METAR line: TDW TAF's wording (backup airport, its distance, the report's own time and age)
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const ageM = Math.max(0, Math.round(reportAgeMin(metar)));
  const old = !isFinite(ageM) || ageM > 60;
  const ml = num(metar.lat), mo = num(metar.lon), sl = num(SITE.lat), so = num(SITE.lon);
  const pos = (a, b) => a !== null && b !== null && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0);
  const nm = usingBk && pos(ml, mo) && pos(sl, so) ? Math.round(distNm({ lat: sl, lon: so }, { lat: ml, lon: mo })) : null;
  const age = isFinite(ageM) ? (ageM < 60 ? `${ageM}m` : `${Math.floor(ageM / 60)}h${ageM % 60 ? ageM % 60 : ""}`) : "?";
  const warn = stale || usingBk || old;
  // Backup weather: two lines split after "METAR", exactly as TDW TAF medium shows it
  const mt = L.addText(`${warn ? "⚠️ " : ""}${stale ? "Cached " : ""}${usingBk ? `${shortId(metar._source)} est. ` : ""}METAR${usingBk ? "\n" : " "}${df.string(obsDate(metar))} (${age}${usingBk ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})`);
  mt.font = Font.systemFont(9);
  mt.textColor = warn ? C.warn : C.label;
  mt.lineLimit = usingBk ? 2 : 1;
  mt.minimumScaleFactor = 0.75;
  // Other caution notes (the weather-source, cached and age notes are in the METAR line above)
  const rest = reasons.filter((t) => !/^\S+ wx est\./.test(t) && t !== "report >1 h" && t !== "cached wx")
    .map((t) => t.replace(/^cached wx; /, ""));
  if (ranked.unpavedBetter) rest.push(`${rwyLabel(ranked.unpavedBetter)} aligns better`);
  if (rest.length) {
    L.addSpacer(1);
    const parts = rest.slice(0, 4), more = rest.length - parts.length;
    const c = L.addText(`⚠️${more ? `+${more} more ·` : ""} ${parts.join(" · ")}`);
    c.font = Font.systemFont(8);
    c.textColor = C.warn;
    c.lineLimit = 2;
    c.minimumScaleFactor = 0.6;
  }
  foot.addSpacer();
  const zf = new DateFormatter(); zf.dateFormat = "zzz";      // times are the phone's time zone, e.g. "CST"
  const a = foot.addText(`Wind alignment only · check NOTAMs · ${zf.string(new Date())}`);
  a.font = Font.systemFont(8);
  a.textColor = C.label;
  a.lineLimit = 1;
  a.minimumScaleFactor = 0.7;
}

// Why the best runway is amber, in a few words each (shown on the bottom line, both sizes).
// Backup weather is an estimate of conditions here: its distance from this airport is shown.
function cautionReasons(metar, stale, ranked, newer = null) {
  // Collected with a priority (lower = shown first): where the weather comes from and how old
  // it is, then whether runways could be compared at all, then tailwind, then data quality
  const out = [];
  const r = { push: (t, p = 5) => out.push({ t, p }) };
  if (metar._source && metar._source !== STATION) {
    const ml = num(metar.lat), mo = num(metar.lon), sl = num(SITE.lat), so = num(SITE.lon);
    const pos = (a, b) => a !== null && b !== null && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0);
    const nm = pos(ml, mo) && pos(sl, so) ? Math.round(distNm({ lat: sl, lon: so }, { lat: ml, lon: mo })) : null;
    r.push(`${shortId(metar._source)} wx est.${nm !== null ? ` (${nm} nm)` : " (dist?)"}`, 0);
  }
  // Cached weather; a newer live report with incomplete wind is named with it, never hidden
  if (stale) r.push(newer ? `cached wx; ${newerText(newer, metar)}` : "cached wx", 0);
  if (reportAgeMin(metar) > 60) r.push("report >1 h", 1.5);
  const rw = SITE.runways && SITE.runways.length > 0;     // no runways: those notes add nothing
  if (rw && SITE.magVarUnknown) r.push("var?", 1);
  if (rw && SITE.hdgApprox) r.push("hdg est. (±5° assumed)");
  if (ranked && ranked.rangeBad) r.push("wind range unreadable: ≤ = full wind", 3);
  if (ranked && ranked.rangeOdd) r.push("wind range irregular");
  if (SITE.recordOld) r.push("old rwy data");
  if (SITE.dataOld) r.push("airport data old/undated");
  if (SITE.rwyPartial) r.push("some rwy records unusable");
  if (LOCATION_OLD) r.push("saved location", 1.5);
  if (NEAREST && /^TDW \(/.test(LABEL)) r.push("airport fallback", 0);
  if (NEAREST && LOCATION_ROUGH) r.push(`location ±${(LOCATION_ROUGH / 1000).toFixed(1)} km`, 1.5);
  if (SITE.knownUnchecked) r.push("rwy data unverified", 5);
  const b = ranked && ranked.list && ranked.list[0];
  if (b && b.surf === "unknown") r.push("surface?");
  // Possible tailwind on the best runway: reported, in gusts, or within the variable range
  const tw = b ? Math.max(b.hw < 0 ? -b.hw : 0, b.gtw || 0, b.vtw || 0) : 0;   // worst case shown
  if (tw > 0) r.push(b.hw < 0 && tw === -b.hw ? `TW ${tw} kt` : `TW up to ${tw} kt`, 1);   // right after the weather source
  if (ranked && ranked.lessTW) r.push(`${rwyLabel(ranked.lessTW)} less TW`, 2);
  if (SITE.notCompared && SITE.notCompared.length) r.push(`${SITE.notCompared.join(",")} not compared`, 1);
  return out.sort((a, b) => a.p - b.p).map((x) => x.t);          // stable: same priority keeps its order
}

// Bottom line on both sizes: the caution reasons (amber, up to 2 lines), an unpaved runway that
// lines up better, and always the reminder that this is wind alignment only
// Most important first: weather source and age, then data limits, then tailwinds. Small widget:
// one line (iOS shrinks it to fit, then ends it with "…"); medium: up to two.
function addAdvisory(w, reasons = [], unpaved = null) {
  const all = [...reasons];
  if (unpaved) all.push(`${rwyLabel(unpaved)} aligns better`);
  // Only as many as fit: 2 on small, 4 on medium. The count of the rest goes first ("⚠️+3 ·"), so
  // a line that iOS cuts at the end ("…") never loses it
  const max = widgetSize() === "medium" ? 4 : 2;
  const parts = all.slice(0, max);
  const more = all.length - parts.length;
  if (parts.length) {
    w.addSpacer(2);
    const c = w.addText(`⚠️${more ? `+${more} more ·` : ""} ${parts.join(" · ")}`);
    c.font = Font.systemFont(8);
    c.textColor = C.warn;
    c.lineLimit = widgetSize() === "medium" ? 2 : 1;
    c.minimumScaleFactor = 0.6;
  }
  w.addSpacer(1);
  const a = w.addText("Wind alignment only · check NOTAMs");   // always its own line
  a.font = Font.systemFont(8);
  a.textColor = C.label;
  a.lineLimit = 1;
  a.minimumScaleFactor = 0.7;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = C.bgTop;
  const t = w.addText(`🛬 ${LABEL} RUNWAY`);
  t.font = Font.boldSystemFont(11);
  t.textColor = C.label;
  w.addSpacer(8);
  const e = w.addText(`⚠️ ${msg}`);
  e.font = Font.systemFont(11);
  e.textColor = C.warn;
  e.lineLimit = 4;
  w.addSpacer();
  addAdvisory(w);
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
  return w;
}

// ---------- Run ----------
// Each step is limited to the time left; what's missing is said plainly:
// no weather, invalid weather (shown on the widget), no runway data, no variation
// (shown on the widget), Parameter problems, or an unexpected script error.
let widget;
try {
  if (PARAM_ISSUE) throw userErr(`Parameter: ${PARAM_ISSUE}`);
  // Every request in the shared airport code follows this run's budget too
  NET_OK = () => remainingS() > 4;
  NET_TIMEOUT = reqTimeout;
  await withTimeout(resolveNearest(false), Math.max(1, Math.min(10, remainingS() - 12))).catch((e) => {
    console.log(`Nearest: ${e}`);
    if (NEAREST && !STATION_LOCKED) LABEL = "TDW (location timed out)";
  });
  STATION_LOCKED = true;               // a NEAREST search finishing later changes nothing
  // Airport record, then backup: a lookup still running when the widget moves on can't change
  // the airport or backup afterwards (SITE_LOCKED)
  await withTimeout(loadSite(), Math.max(1, remainingS() - 8)).catch((e) => { console.log(`Airport: ${e}`); SITE_LOCKED = true; SITE_TIMED_OUT = true; });
  SITE_LOCKED = true;                  // backup (if needed) is looked up in fetchMetar
  const { metar, stale, newer } = await fetchMetar();
  RUN_DONE = true;                     // weather final: a backup request still running saves nothing
  useMetarElevation(metar);
  widget = buildWidget(metar, stale, newer);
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