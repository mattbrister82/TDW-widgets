// TDW Large — large Home Screen widget for Scriptable (iPad or iPhone)
// One view of an airport: current conditions, runway headwind / crosswind,
// density altitude, and the TAF timeline with warnings.
// Built from the same code as TDW Runway and TDW TAF, so it behaves the same.
// Tradewind (KTDW, backup KAMA) by default; any airport via the Parameter field.

//@include {"file": "core/airport.js"}

// ---------- Settings ----------
const LARGE_REFRESH_MINUTES = 10;
const LARGE_ROWS = 5;            // TAF timeline rows
const OBS_MAX_AGE_MINUTES = 90;  // older METARs count as "not reporting"
const MAX_CACHE_HOURS = 3;       // when offline, don't use a saved METAR older than this
const FOG_SPREAD_C = 3;          // temp/dewpoint spread at or below this shows in orange
const SHOW_GUSTS = true;
const DA_ALERT_FT = 6000;
const TEMPO_LOOKAHEAD_HRS = 12;
const WIND_CHANGE_KT = 10;
const WIND_DIR_CHANGE_DEG = 60;   // timeline row when the wind swings this much...
const WIND_DIR_MIN_KT = 8;         // ...and both winds are at least this strong
const METAR_OLD_MINUTES = 60;      // METAR age shows in orange past this
const GUST_ALERT_KT = 20;
const GUST_LOOKAHEAD_HRS = 24;

// ---------- Colors ----------
//@include {"file": "core/taf-colors.js"}

// Runway colors
//@include {"file": "core/runway-colors.js"}
// One amber on this dark widget, the runway amber (owner, 17 Dec 2026): the TAF warnings, gust winds and METAR
// line used the paler amber made for TDW TAF's colored backgrounds. The green category box keeps it.
WARN = C.warn;

// ---------- Data ----------
//@include {"file": "core/weather-data.js"}

// ---------- Parsing ----------
//@include {"file": "core/weather.js"}

// ---------- Text ----------
//@include {"file": "core/weather-text.js"}

// ---------- Widget ----------
//@include {"file": "core/taf-display.js"}

// ---------- Runways ----------
//@include {"file": "core/wind.js", "from": "function normalize(deg) {"}

//@include {"file": "core/density-altitude.js", "from": "function densityAltitude(m) {"}

//@include {"file": "core/obs-date.js"}

//@include {"file": "core/runway-display.js"}

//@drop {"function": "widgetSize"}
// ---------- Large widget ----------
// How usable a report's wind is (as TDW Runway): 3 = complete (direction, VRB or calm), 2 = speed
// but no direction, 1 = wind missing or invalid, 0 = no report
function windQuality(m) {
  if (!m) return 0;
  const w = windCheck(m);
  if (w.bad || w.none) return 1;
  return w.spd > 0 && w.dir === null ? 2 : 3;
}
const largeMetarPath = (fm) => fm.joinPath(fm.documentsDirectory(), CUSTOM ? `large-${STATION}-metar-cache.json` : "tdw-large-metar-cache.json");
// Saved report: only from this airport or its current backup (its own station id), recent
// (MAX_CACHE_HOURS), and with complete wind and a readable wind range: only such reports are saved
function cachedLargeMetar() {
  try {
    const fm = FileManager.local();
    const c = readJson(fm, largeMetarPath(fm));
    const rc = c && rangeChecked(c);
    if (c && [STATION, BACKUP_STATION].includes(c._source) && String(c.icaoId || "").toUpperCase() === c._source &&
        usableAge(c, MAX_CACHE_HOURS * 60) && windQuality(c) === 3 && !(rc && (rc.bad || rc.odd))) return { m: c, stale: true };
  } catch (e) { /* none */ }
  return null;
}

// This airport's METAR (already asked for: ownP) and, when needed, its backup's. Each section of the
// widget uses whole reports, never a mix, and names where they come from:
//   now:   this airport's observation (obsOf: a missing sky or visibility never shows as VFR, and
//          its weather and wind still warn); its backup's only when this airport's gives no
//          category, with this airport's own weather kept beside it (as TDW TAF)
//   windM: the report the runway grid uses (as TDW Runway): complete wind from this airport, else
//          from the backup, else a saved complete report (windStale, with any newer incomplete
//          live report named: newer), else a report with incomplete wind (shown as such)
//   perfM: density altitude, altimeter and temperature, all from one report (LARGE-001, Dec 2026): the first
//          with believable values, at most OBS_MAX_AGE_MINUTES old: this airport's newest, its older one from
//          the same answer, the backup's; else the saved one when the winds use it too (perfStale); else null
// A backup already known is asked at the same time when this airport hasn't answered within 3 s;
// each request waits on its own, so a backup that times out never loses this airport's report.
// got: the station's newest report (loadMetar), first in the list; then its older ones from the same answer
async function reportsOf(id, got) {
  if (!got) return [];
  const p = AWC_RUN[`metar:${id}`], r = p ? await withTimeout(p, 1).catch(() => null) : null;
  const rest = (r && Array.isArray(r.list) ? r.list : []).filter((m) => m && typeof m === "object" && m !== got && String(m.icaoId || "").toUpperCase() === id && usableAge(m, OBS_MAX_AGE_MINUTES))
    .sort((a, b) => reportAgeMin(a) - reportAgeMin(b)).map((m) => ({ ...m, _source: id }));
  return [got, ...rest];
}
async function fetchLargeMetar(ownP) {
  const fm = FileManager.local();
  let qt = null;
  const quick = await Promise.race([ownP, new Promise((res) => { qt = Timer.schedule(3000, false, () => res(undefined)); })]);
  try { if (qt && qt.invalidate) qt.invalidate(); } catch (e) { /* already fired */ }
  const early = quick === undefined && BACKUP_STATION ? loadMetar(BACKUP_STATION, true) : null;   // a separate request; used only if needed
  const own = await ownP;
  const o1 = own ? obsOf(own) : null;
  if (o1) o1._m = own;
  let bk = null, bkAsked = false;
  if ((!own || windQuality(own) < 3 || !o1 || o1.cat === "UNK") && BACKUP_STATION) {
    bkAsked = true;
    bk = await withTimeout(early || loadMetar(BACKUP_STATION), Math.max(1, remainingS() - 1)).catch(() => null);
    if (bk && bk._source !== BACKUP_STATION) bk = null;
    // An automatic backup that answered with no current report: forgotten at once; one whose wind is
    // unusable: after 3 runs in a row (as TDW Runway). A failed request never counts against it.
    if (ANSWERED[`metar:${BACKUP_STATION}`] && BACKUP_AUTO && AUTO_BACKUP.metar && !RUN_DONE) {
      try {
        const f = AUTO_BACKUP.metar, saved = readJson(fm, f);
        const strikes = !bk ? 3 : windQuality(bk) < 3 ? (num(saved && saved.strikes) ?? 0) + 1 : 0;
        if (strikes >= 3) { if (fm.fileExists(f)) fm.remove(f); }
        else if (saved && (num(saved.strikes) ?? 0) !== strikes) { writeJson(fm, f, { ...saved, strikes }); }
      } catch (e) { /* next time */ }
    }
  }
  const o2 = bk ? obsOf(bk) : null;
  if (o2) o2._m = bk;
  let now = o1;
  if ((!o1 || o1.cat === "UNK") && o2 && o2.cat !== "UNK") {
    if (o1) { o2.ownWx = o1.wx || ""; o2.ownWind = o1; o2.ownIncomplete = true; }   // kept apart, never merged
    now = o2;
  } else if (!o1 && o2) now = o2;
  let windM = [own, bk].find((m) => windQuality(m) === 3) || null, windStale = false, newer = null;
  if (windM) {
    const rc = rangeChecked(windM);
    if (!(rc && (rc.bad || rc.odd)) && !RUN_DONE) writeJson(fm, largeMetarPath(fm), windM);   // complete reports only
  } else {
    const partial = [own, bk].find((m) => windQuality(m) === 2) || [own, bk].find((m) => windQuality(m) === 1) || null;
    const c = cachedLargeMetar();
    if (c) { windM = c.m; windStale = true; newer = partial && reportAgeMin(partial) < reportAgeMin(c.m) ? partial : null; }
    else windM = partial;
  }
  let perfM = (await reportsOf(STATION, own)).find(daInputsOk) || null, perfStale = false;
  if (!perfM && BACKUP_STATION) {
    // Normally already here, in this airport's own answer; asked for only when it isn't (a backup found this
    // run). For this line only: the winds and the weather now don't change
    let b = bk;
    if (!bkAsked) b = await withTimeout(loadMetar(BACKUP_STATION), Math.max(1, remainingS() - 1)).catch(() => null);
    perfM = (await reportsOf(BACKUP_STATION, b && b._source === BACKUP_STATION ? b : null)).find(daInputsOk) || null;
  }
  if (!perfM && windStale && daInputsOk(windM)) { perfM = windM; perfStale = true; }
  return { own, bk, now, windM, windStale, newer, perfM, perfStale };
}
// No answer in time at all: the saved report only (runway winds and performance, marked cached)
function offlineLargeMetar() {
  const c = cachedLargeMetar();
  return { own: null, bk: null, now: null, windM: c ? c.m : null, windStale: !!c, newer: null, perfM: c && daInputsOk(c.m) ? c.m : null, perfStale: !!c && daInputsOk(c.m) };
}

// Distance from this airport to another report's station, or null when either position is unknown
function stationNm(m) {
  return posValid(m && m.lat, m && m.lon) && posValid(SITE.lat, SITE.lon)
    ? Math.round(distNm({ lat: num(SITE.lat), lon: num(SITE.lon) }, { lat: num(m.lat), lon: num(m.lon) })) : null;
}
// Why the best runway is amber (as TDW Runway's caution reasons), most important first: where the
// winds come from and how old, whether runways could be compared, tailwinds, then data quality
let METAR_IN_TOP = false;   // the runway-winds line gives the report's time (the bottom line doesn't repeat it)
function largeCautions(metar, stale, ranked, newer) {
  const out = [];
  const r = { push: (t, p = 5) => out.push({ t, p }) };
  // Another airport's report, or one over an hour old: named with its time, age and distance here
  // (owner, 15 Dec 2026: the METAR timing said once; the bottom line then leaves it out)
  const other = !!(metar._source && metar._source !== STATION), oldR = reportAgeMin(metar) > 60;
  if ((other || oldR) && !stale) {
    const nm = other ? stationNm(metar) : null;
    const ageM = Math.max(0, Math.round(reportAgeMin(metar)));
    const age = !Number.isFinite(ageM) ? "?" : ageShort(ageM);
    const df0 = new DateFormatter();
    df0.useShortTimeStyle();
    r.push({ metar: true, toString: () => `${other ? `${shortId(metar._source)} ` : ""}METAR ${df0.string(obsDate(metar))} (${age}${other ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})` }, 0);
  } else if (other) {
    const nm = stationNm(metar);
    r.push(`${shortId(metar._source)} METAR${nm !== null ? ` (${nm} nm)` : " (dist?)"}`, 0);
  }
  if (stale) {
    const df = new DateFormatter();
    df.useShortTimeStyle();
    r.push(`cached ${df.string(obsDate(metar))}${newer ? `; ${newerText(newer, metar)}` : ""}`, 0);
  }
  if (oldR && stale) r.push("report >1 h", 1.5);
  const rw = SITE.runways && SITE.runways.length > 0;
  if (rw && SITE.magVarUnknown) r.push("var?", 1);
  if (rw && SITE.hdgApprox) r.push("hdg est. (±5° assumed)");
  if (ranked.rangeBad) r.push("wind range unreadable: ≤ = full wind", 3);
  if (ranked.rangeOdd) r.push("wind range irregular");
  if (SITE.recordOld) r.push("old rwy data");
  if (SITE.dataOld) r.push("airport data old/undated");
  if (SITE.rwyPartial) r.push("some rwy records unusable");
  if (LOCATION_OLD) r.push("saved location", 1.5);
  if (NEAREST && /^TDW \(/.test(LABEL)) r.push("airport fallback", 0);
  if (NEAREST && LOCATION_ROUGH) r.push(`location ±${(LOCATION_ROUGH / 1000).toFixed(1)} km`, 1.5);
  if (SITE.knownUnchecked) r.push("rwy data unverified", 5);
  const b = ranked.list[0];
  if (b && b.surf === "unknown") r.push("surface?");
  const tw = b ? Math.max(b.hw < 0 ? -b.hw : 0, b.gtw || 0, b.vtw || 0) : 0;
  if (tw > 0) r.push(b.hw < 0 && tw === -b.hw ? `TW ${tw} kt` : `TW up to ${tw} kt`, 1);
  if (ranked.lessTW) r.push(`${rwyLabel(ranked.lessTW)} less TW`, 2);
  if (ranked.unpavedBetter) r.push(`${rwyLabel(ranked.unpavedBetter)} aligns better`, 2.5);
  if (SITE.notCompared && SITE.notCompared.length) r.push(`${SITE.notCompared.join(",")} not compared`, 1);
  return out.sort((a, c) => a.p - c.p).map((x) => x.t);
}

// What the hazard check couldn't cover, in a few words each (empty = the METAR and the TAF covered
// the whole look-ahead): no or incomplete METAR, no TAF, forecast gaps or shorter than
// TEMPO_LOOKAHEAD_HRS, unreadable groups, an unclear BECMG, a saved TAF
function coverageNotes(tafR, obs, wx, cur, now) {
  const { taf, stale: tafStale } = tafR, out = [...tafR.notes];
  if (!obs) out.push(wx && wx.windStale ? "no live METAR" : "no recent METAR");
  else if (obs.vis === null || !obs.sky) out.push("METAR incomplete");
  if (!taf) { if (!tafR.why) out.push("TAF unavailable"); return out; }
  const end = now + TEMPO_LOOKAHEAD_HRS * 3600;
  const nf = taf._next && taf._newFrom > now ? taf._newFrom : Infinity;
  const fc = (t) => (t >= nf ? prevailingAt(taf._next, tafStart(taf._next, t)) : prevailingAt(taf, t));
  let gap = false;
  for (let t = Math.max(now, num(taf.validTimeFrom) ?? now); t < end && !gap; t += 1800) if (!fc(t)) gap = true;
  if (!gap) for (const t of [...changeTimes(taf, now, Math.min(end, nf)), ...(taf._next && nf < end ? changeTimes(taf._next, nf, end) : [])]) if (!fc(t)) gap = true;
  if (gap) out.push("partial forecast coverage");
  // Nothing forecast before the TAF starts: said with the time (owner, 21 Dec 2026: "partial forecast
  // coverage" alone didn't say that AUS's TAF for EDC only started at midnight)
  if (num(taf.validTimeFrom) > now) out.push(taf._issued ? startText(taf) : `no forecast until ${dayTimeText(num(taf.validTimeFrom))}`);
  if (taf._badGroups || (taf._next && taf._next._badGroups)) out.push("TAF groups unreadable");
  if (cur && cur.becUncertain) out.push("BECMG end unclear");
  if (tafStale) out.push("saved TAF");
  return out;
}

function txt(stack, str, size, weight, color) {
  const f = weight === "heavy" ? Font.heavySystemFont(size)
          : weight === "bold" ? Font.boldSystemFont(size)
          : weight === "semi" ? Font.semiboldSystemFont(size)
          : Font.systemFont(size);
  return addLine(stack, str, f, color);
}

const altText = (m) => {
  let a = num(m.altim);
  if (!a || a <= 0) return null;
  if (a > 100) a = a / 33.8639;                    // hPa -> inHg
  return a.toFixed(2);
};
const degText = (v) => (num(v) === null ? null : `${Math.round(num(v))}°`.replace("-", "−"));

function divider(w) {
  const d = w.addStack();
  d.size = new Size(0, 1);
  d.backgroundColor = new Color("#FFFFFF", 0.18);
}
// Always on the widget, last line: what this is and isn't
const LARGE_ADVISORY = "Wind alignment only · Check NOTAMs · Not a briefing";
function addLargeAdvisory(w) {
  const a = txt(w, LARGE_ADVISORY, 9, "", C.label);
  a.minimumScaleFactor = 0.7;
}

// tafR: the choice (taf-choice.js), made for the time "now": everything drawn uses that one time
function buildLarge(tafR, wx, now) {
  const { taf, stale: tafStale } = tafR;
  const obs = wx ? wx.now : null;                  // live observation for "now" (a saved one never is)
  const windM = wx ? wx.windM : null, windStale = !!(wx && wx.windStale);
  const curFc = taf ? prevailingAt(taf, tafStart(taf, now)) : null;
  // In a gap the forecast doesn't cover: "now" is N/A, but later groups and warnings still show
  const cur = curFc || (taf ? { cat: "UNK", clouds: [], wspd: null, gap: true } : null);
  const tafStarted = taf ? tafStart(taf, now) <= now : true;
  // Never a TAF that doesn't count yet as "now". An NWS one counts from its issue (_issued): its first period
  const shown = obs || (tafStarted || (taf && taf._issued) ? curFc : null);
  const catKey = shown ? shown.cat : "UNK";
  const df = new DateFormatter();
  df.useShortTimeStyle();

  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [C.bgTop, new Color("#0F172A")];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(16, 16, 14, 16);   // bottom 14: the bottom line as far from the edge as in Perf, NOTAM, Route
  w.url = `https://aviationweather.gov/data/taf/?ids=${(taf && taf._source) || STATION}`;
  w.refreshAfterDate = new Date(Date.now() + LARGE_REFRESH_MINUTES * 60 * 1000);

  // ── Now: category badge + current conditions
  // The badge and the conditions share the width equally, 8 pt apart like the runway boxes below, so
  // the badge is as wide as a runway box (owner, 17 Dec 2026, option B: the badge had filled most of
  // the width; the conditions beside it are larger now that they have half). Height kept to what it
  // was before (owner, 17 Dec 2026, option A: #146 made the widget too tall, cutting off its top and the
  // bottom line): the source back beside the airport, the badge's padding and small lines trimmed
  const top = w.addStack();
  top.centerAlignContent();
  top.spacing = 8;
  const badge = top.addStack();
  badge.layoutVertically();
  badge.centerAlignContent();
  badge.setPadding(4, 4, 4, 4);
  badge.cornerRadius = 10;
  badge.backgroundColor = new Color(CAT[catKey].top);
  const b1 = badge.addStack(); b1.addSpacer(); txt(b1, CAT[catKey].label, 26, "heavy", WHITE); b1.addSpacer();
  // "rptd VFR": the METAR says VFR but its sky or visibility is missing, so it isn't confirmed (N/A).
  // "rptd IFR" (MVFR, LIFR): the METAR's own category, worse than its sky and visibility show
  const b2 = badge.addStack(); b2.addSpacer();
  txt(b2, obs ? (obs.rptdCat ? `rptd ${obs.rptdCat}` : "Observed") : shown ? "Forecast" : "no obs", 11, "semi", obs && obs.rptdCat ? WARN_ON_COLOR : SOFT); b2.addSpacer();
  // The observation's age right under "Observed" (review, 14 Dec 2026), amber past METAR_OLD_MINUTES;
  // the METAR line at the bottom still gives its time
  if (obs && obs.time) {
    const exactM = (Date.now() - obs.time.getTime()) / 60000, ageM = Math.max(0, Math.round(exactM));   // old by the actual age (S6-F01)
    const b3 = badge.addStack(); b3.addSpacer();
    txt(b3, `${ageShort(ageM)} old`, 11, "semi", exactM > METAR_OLD_MINUTES ? WARN_ON_COLOR : SOFT); b3.addSpacer();
  }
  const info = top.addStack();
  info.layoutVertically();
  // Where the conditions shown come from: the METAR (named if a backup airport), or the TAF
  const srcNote = obs ? (obs.source && obs.source !== STATION ? ` · ${shortId(obs.source)} METAR` : "")
    : shown && taf ? ` · ${shortId(taf._source || STATION)} TAF` : "";
  const l1 = info.addStack();
  const lt = txt(l1, `${headerIcon(catKey)} ${LABEL}`, 15, "bold", WHITE);
  lt.minimumScaleFactor = 0.6;
  if (srcNote) { const st = txt(l1, srcNote, 12, "", C.label); st.minimumScaleFactor = 0.6; }
  l1.addSpacer();                       // flexible: the conditions take their half of the width
  info.addSpacer(2);
  if (shown) {
    // Wind from the same report as the ceiling and visibility (never a saved METAR's wind with the
    // TAF's sky); the runway grid below names its own source
    txt(info, `🧭 ${windText(shown)}${obs && obs._m ? rangeText(obs._m) : ""}${windNote()}`, 17, "semi", windColor(shown, C.text));
    info.addSpacer(1);
    txt(info, `☁️ ${ceilText(shown)}   👁️ ${visText(shown.vis, shown.visQ)} SM`, 17, "semi", C.text);
  }
  // An incomplete observation is said plainly (and this airport's own, when the backup's is used)
  const missing = obs && (obs.vis === null || !obs.sky) ? (obs.vis === null && !obs.sky ? "sky, vis" : obs.vis === null ? "vis" : "sky") : "";
  if (obs && (missing || obs.ownIncomplete)) {
    info.addSpacer(1);
    txt(info, obs.ownIncomplete ? `⚠️ ${LABEL} METAR incomplete: ${shortId(obs.source)}'s used` : `⚠️ METAR ${missing} missing`, 10, "semi", C.warn);
  }
  if (obs && cur && !cur.gap && tafStarted && obs.cat !== cur.cat) {
    info.addSpacer(1);
    txt(info, `TAF forecast for now: ${CAT[cur.cat].label}`, 10, "", RANK[obs.cat] > RANK[cur.cat] ? WARN : C.label);
  }
  if (taf && !tafStarted) {
    info.addSpacer(1);
    txt(info, startText(taf), 10, "semi", C.warn);
  }

  w.addSpacer(6);

  // ── Runways: one report (windM), its source and limits named on the amber line above the grid
  const ranked = windM ? rankRunways(windM) : null;
  const srcTag = windM && (windStale || windM._source !== STATION)
    ? ` (${windStale ? "cached " : ""}${shortId(windM._source)} METAR)` : "";
  if (!ranked) {
    txt(w, "No current wind report", 13, "semi", C.warn);
  } else if (ranked.mode === "nowind") {
    txt(w, `Wind not reported in the ${shortId(windM._source)} METAR`, 13, "semi", C.warn);
  } else if (ranked.mode === "norwy" || ranked.mode === "badwind") {
    txt(w, `${ranked.msg}${srcTag}`, 13, "semi", C.warn);
  } else if (ranked.mode !== "wind") {
    // Calm, variable, direction missing or variation unknown: no runway ranked
    const plain = ranked.mode === "calm" || (ranked.mode === "variable" && ranked.max < 10);
    txt(w, `${ranked.msg}${srcTag} · no wind preference${ranked.max ? ` · XW/TW up to ${ranked.max}` : ""}`, 13, "semi", plain && !srcTag ? C.text : C.warn);
    // Calm (owner, 14 Dec 2026): the runways listed under it, none suggested
    if (ranked.mode === "calm" && SITE.runways.length >= 2) { w.addSpacer(4); addGrid(w, calmList(), 2, true); }
  } else {
    const reasons = largeCautions(windM, windStale, ranked, wx.newer);
    BEST_CAUTION = reasons.length > 0;     // green only with no reason to check (as TDW Runway)
    if (reasons.length) {
      // Up to 3, the count of the rest first so a cut line never loses it
      const shownR = reasons.slice(0, 3), more = reasons.length - shownR.length;
      // The report's time is on this line: the bottom METAR line leaves it out when it's the same report
      METAR_IN_TOP = shownR.some((x) => x && x.metar) && !!obs && obs._m === windM;
      const t = txt(w, `⚠️${more ? `+${more} more ·` : ""} Rwy winds: ${shownR.join(" · ")}`, 10, "semi", C.warn);
      t.minimumScaleFactor = 0.6;
      w.addSpacer(4);
    }
    addGrid(w, ranked.list, 2);
  }

  // ── Performance: density altitude (always an estimate: "≈"), altimeter, temperature / dewpoint,
  // and where they come from, with its age, when it isn't this airport's newest report or that's over
  // METAR_OLD_MINUTES old (then all amber). None that can be used: "DA unavailable", with this airport's own
  // altimeter and temperature when they're readable
  const pm = wx ? wx.perfM : null;
  {
    w.addSpacer(6);
    const perf = w.addStack();
    perf.centerAlignContent();
    const m = pm || (wx && wx.own) || {}, da = pm ? densityAltitude(pm) : null, stale = !!(pm && wx.perfStale);
    const other = !!(pm && pm._source && pm._source !== STATION), exactM = pm ? reportAgeMin(pm) : 0, ageM = Math.max(0, Math.round(exactM));
    const doubt = other || stale || !!(pm && pm !== wx.own) || exactM > METAR_OLD_MINUTES, nm = other ? stationNm(pm) : null;
    const from = !doubt ? "" : stale ? `${other ? `${shortId(pm._source)} ` : ""}cached ${df.string(obsDate(pm))} (${ageShort(ageM)})`
      : `${shortId(pm._source)} ${ageShort(ageM)} old${other ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""}`;
    const tags = [from,
      SITE.elevApprox ? "elev≈" : "", da !== null && num(m.dewp) === null ? "no dewpt" : "", SITE.elevSet ? "set elev" : ""].filter(Boolean);
    const parts = [];
    parts.push(da !== null ? { s: `DA≈${da.toLocaleString("en-US")}′`, c: da >= DA_ALERT_FT || doubt ? C.warn : C.text } : pm ? { s: "DA —", c: C.label } : { s: "DA unavailable", c: C.warn });
    const alt = altimOk(m) ? altText(m) : null;
    if (alt) parts.push({ s: `Alt ${alt}`, c: doubt ? C.warn : C.text });
    const t = tempOk(m) && dewpOk(m) ? degText(m.temp) : null, d = degText(m.dewp);
    if (t && d) {
      const spread = Number(m.temp) - Number(m.dewp);
      parts.push({ s: `${t} / ${d}C`, c: spread <= FOG_SPREAD_C || doubt ? C.warn : C.text });
    }
    parts.forEach((p, i) => {
      if (i > 0) perf.addSpacer();
      txt(perf, p.s, 12, "semi", p.c);
    });
    if (tags.length) { perf.addSpacer(); const tg = txt(perf, tags.join(", "), 9, "", doubt ? C.warn : C.label); tg.minimumScaleFactor = 0.6; }
  }

  w.addSpacer(7);
  divider(w);
  w.addSpacer(6);

  // ── TAF timeline
  const th = w.addStack();
  th.centerAlignContent();
  txt(th, "TAF", 12, "bold", WHITE);
  th.addSpacer();
  if (taf) {
    // Issue time, then when it starts (not yet in effect), the new TAF taking over (and whose), or
    // its end; "saved" = a saved TAF still in effect; times in the phone's time zone
    const valid = taf.validTimeTo ? ` · valid until ${dayTimeText(taf.validTimeTo)}` : "";
    const nx = taf._next && taf._next._source && taf._next._source !== taf._source ? `${shortId(taf._next._source)} ` : "";
    const next = !tafStale && taf._newFrom && taf._follows ? ` · then older TAF from ${dayTimeText(taf._newFrom)}` : !tafStale && taf._newFrom ? ` · new ${nx}TAF ${timeText(taf._newFrom)}` : "";
    const starts = !tafStarted ? ` · ${taf._issued ? "coded from" : "starts"} ${dayTimeText(taf.validTimeFrom)}` : "";
    // What's wrong with the TAFs, in short, when the warnings below leave no line for it (it's then in "+N more")
    const lead = tafR.short && warningsFor(taf, now, obs).length > 2 ? `⚠️ ${shortId(tafR.id)} ${tafR.short} · ` : "";
    const ht = txt(th, `${lead}${tafStale ? "⚠️ cached " : taf._held ? "saved " : tafR.amber && !lead ? "⚠️ " : ""}${shortId(taf._source)} · issued ${issuedText(taf)}${starts || next || valid} ${zoneText()}`, 10, "",
      tafStale || tafR.amber || !tafStarted || taf._source !== STATION ? WARN : C.label);
    ht.minimumScaleFactor = 0.6;
  }
  w.addSpacer(5);

  let warnings = observedWarnings(obs); // no TAF: observed weather and gusts still warn
  if (taf && cur) {
    rowsFor(taf, now, cur, obs, LARGE_ROWS, true).forEach((row, i) => {
      if (i > 0) w.addSpacer(3);
      addTimelineRow(w, row, true);
    });
    warnings = warningsFor(taf, now, obs);   // a held TAF: its warnings only until the new one starts
    // A forecast gust warning gets the runway that forecast wind would favor ("fcst rwy"): from the
    // wind group that gave the warning (main forecast or the TEMPO/PROB group's own), only when that
    // wind is complete and valid; "~" when it's a BECMG-change estimate, "est." for another airport's TAF
    for (const wn of warnings) {
      if (!["GUST", "GUSTF", "GUSTN"].includes(wn.key)) continue;
      const p = wn.wind;
      if (!p || p === obs || p.windBad || windQuality(p) < 3) continue;
      const r = rankRunways(p);
      if (r && r.mode === "wind") {
        const b = r.list[0];
        wn.text += ` · fcst rwy ${rwyLabel(b)}${SITE.hdgApprox ? "≈" : ""} XW ${b.xw}${b.xw ? b.side : ""}${b.gxw ? " G" + b.gxw : ""}` +
          `${p.windEst || p.wdirEst ? "~" : ""}${taf._source !== STATION ? " est." : ""}`;
      }
    }
  } else {
    const why = missingWhy("taf");
    txt(w, tafR.why || (why ? `TAF not received · ${why}` : `No TAF available${BACKUP_TAF_STATION ? ` for ${LABEL} or ${shortId(BACKUP_TAF_STATION)}` : ""}`), 12, "semi", C.warn);
  }

  w.addSpacer();

  // ── Warnings + report time. What the check couldn't cover is never hidden: with no warnings it
  // qualifies "no hazards flagged"; with warnings it's one more line (or counted in "+N more")
  const cover = coverageNotes(tafR, obs, wx, cur, now);
  const list = cover.length && warnings.length ? [...warnings, { text: `⚠️ ${cover.join(" · ")}` }] : warnings;
  // With warnings, they get the full width and the METAR time goes on its own line below
  // (side by side, both were cut off: "fcst rwy 35 XW…", "(17m, 6 n…")
  const wl = w.addStack();
  wl.layoutVertically();
  if (!addWarningLines(wl, list, 3)) {
    // Names what this line speaks for (review of #155; owner, 20 Dec 2026): it had read "No hazards
    // flagged" beside IFR rows. The flight categories are in the rows above; this line is about the
    // alerts only: significant weather (storms, freezing precipitation, hail, snow), low-level wind
    // shear, gusts, and a TEMPO/PROB drop in category.
    const t = cover.length ? `No alerts flagged · ${cover.join(" · ")}` : `No storm, ice/snow, wind-shear, gust or TEMPO alerts · next ${TEMPO_LOOKAHEAD_HRS} h`;
    const nt = txt(wl, t, 10, "", cover.length ? C.warn : C.label);
    nt.minimumScaleFactor = 0.6;
  }
  w.addSpacer(4);   // the same distance from the bottom edge in the four large widgets (14 pt) and 4 pt clear of the line above (owner, 21 Dec 2026)
  // Bottom line: the report's time first, then the advisory (owner, 16 Dec 2026: "in front of wind");
  // the time is left out when the runway-winds line already gives it
  // Centered, 9 pt grey, like the other large widgets' bottom lines (owner, 16 Dec 2026)
  const bot = w.addStack();
  bot.centerAlignContent();
  bot.addSpacer();
  let mtShown = true;
  if (obs && METAR_IN_TOP) mtShown = false;
  else if (obs) addMetarAge(bot, obs, 9, 0.6, false, false, C.metar);   // 82% white, as every METAR line             // the observation's own time and age (not the refresh)
  else if (windM && windStale) txt(bot, `⚠️ Cached obs ${df.string(obsDate(windM))}`, 9, "", C.warn);
  else addMetarAge(bot, null, 9, 0.6);                     // "⚠️ No recent METAR" or why it wasn't received
  const adv = txt(bot, `${mtShown ? " · " : ""}${LARGE_ADVISORY}`, 9, "", C.label);
  adv.minimumScaleFactor = 0.6;
  bot.addSpacer();
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = C.bgTop;
  txt(w, `🛬 ${LABEL}`, 12, "bold", C.label);
  w.addSpacer(8);
  const e = txt(w, `⚠️ ${msg}`, 12, "", C.warn);
  e.lineLimit = 3;
  w.addSpacer();
  addLargeAdvisory(w);
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
  return w;
}

// ---------- Run ----------
//@include {"file": "core/timing.js"}
// Whole run on a time budget (as TDW TAF and Perf): Scriptable stops a widget script at about
// 30 s, so every request checks the time left, each step stops waiting when its share is used up,
// and the locks keep a late answer from changing the airport, backup or saved data afterwards.
// (Giving up on a slow request doesn't cancel it in Scriptable; it may still finish, changing nothing.)
const RUN_BUDGET_S = 24;
const T_START = Date.now();
//@include {"file": "core/run-budget.js"}
//@include {"file": "core/with-timeout.js"}
let RUN_DONE = false;   // data final: a late answer saves nothing
let ICON_POS = null;    // the TAF station's position, for the day/night icon only
// Parameter problems are shown before anything is downloaded, never guessed around (same rules as
// TDW Runway and TAF, so one Parameter can be shared): two elevations, an elevation over 15,000 ft,
// NEAREST with a code, more than two codes, or a word these widgets don't use
const PARAM_ISSUE = (() => {
  const ft = PARAM_TOKENS.filter((t) => /FT$/.test(t));
  if (ft.some((t) => !/^\d{2,5}FT$/.test(t))) return `elevation not understood: ${ft.find((t) => !/^\d{2,5}FT$/.test(t))}`;
  if (new Set(ft.map((t) => parseInt(t, 10))).size > 1) return "two different elevations";
  if (elevOverrideFt() !== null && elevOverrideFt() > 15000) return "elevation over 15,000 ft";
  const codes = PARAM_TOKENS.filter((c) => !RESERVED_WORDS.includes(c) && !/FT$/.test(c) && /^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(c));
  if (NEAREST && codes.length) return "NEAREST and an airport code";
  if (codes.length > 2) return "more than two airport codes";
  const odd = PARAM_TOKENS.find((t) => !RESERVED_WORDS.includes(t) && t !== "NIGHT" && !/FT$/.test(t) &&
    !/^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(t) && !/^\d+(\.\d+)?$/.test(t));
  return odd ? `not understood: ${odd}` : null;
})();
let widget;
let wx = null;
if (PARAM_ISSUE) widget = errorWidget(`Parameter: ${PARAM_ISSUE}`);
else {
  NET_OK = () => remainingS() > 4;
  NET_TIMEOUT = () => Math.max(2, Math.min(8, remainingS() - 2));
  let pTafP = Promise.resolve(null), pMetP = Promise.resolve(null);
  try {
    await withTimeout(resolveNearest(true), Math.max(1, Math.min(10, remainingS() - 14))).catch((e) => {
      console.log(`Nearest: ${e}`);
      if (NEAREST && !STATION_LOCKED) LABEL = "TDW (location timed out)";
    });
    STATION_LOCKED = true;
    timeStep("nearest");
    // This airport's TAF and METAR are asked for now, while its record and any backups load
    pTafP = loadTaf(STATION).catch(() => null);
    pMetP = loadMetar(STATION).catch(() => null);
    await withTimeout(loadSite(), Math.max(1, remainingS() - 12)).catch((e) => { console.log(`Airport: ${e}`); SITE_TIMED_OUT = true; });
    SITE_LOCKED = true;
    if (remainingS() > 12) await withTimeout(fillBackup(true), Math.max(1, remainingS() - 10)).catch((e) => console.log(`Backup: ${e}`));
    BACKUP_LOCKED = true;
    timeStep("airport");
  } catch (e) { console.log(`Airport setup: ${e && e.stack || e}`); } // carry on with what we have
  SITE_LOCKED = true; BACKUP_LOCKED = true;
  // TAF and METAR (with backups) at the same time; each falls back to its saved copy on its own
  const [, wxR] = await Promise.all([
    withTimeout(pTafP.then((t) => fetchTaf({ taf: t })), Math.max(1, remainingS() - 2)).catch((e) => console.log(`TAF: ${e}`)),
    withTimeout(fetchLargeMetar(pMetP), Math.max(1, remainingS() - 2)).catch((e) => { console.log(`METAR: ${e}`); return offlineLargeMetar(); }),
  ]);
  // Everything is in, the METAR too: one time and one choice for the whole widget (S204-F02), with what is
  // saved now (F03)
  const now = Date.now() / 1000, tafR = settleTaf(now), taf = tafR.taf;
  RUN_DONE = true;
  timeStep("TAF+METAR");
  wx = wxR;
  useMetarElevation(wx && (wx.own || wx.perfM || wx.windM));   // field elevation: never a backup station's
  // No position for this airport: the TAF station's is used for the day/night icon only
  if (taf && !posValid(SITE.lat, SITE.lon) && posValid(taf.lat, taf.lon)) ICON_POS = { lat: num(taf.lat), lon: num(taf.lon) };
  const any = wx && (wx.now || wx.windM || wx.perfM);
  try {
    if (taf || any) widget = buildLarge(tafR, wx, now);
    else {
      // This airport's TAF and METAR both answered "none": no data. Otherwise why they failed
      const asked = ANSWERED[`taf:${STATION}`] && ANSWERED[`metar:${STATION}`];
      const fails = [WX_FAIL[`taf:${STATION}`], WX_FAIL[`metar:${STATION}`]];
      widget = errorWidget(tafR.why ? `${tafR.why.replace(/: (no forecast issued|no newer TAF)$/, "")}. No current METAR for ${LABEL}` : asked ? `No TAF or current METAR for ${LABEL}${BACKUP_STATION ? " or " + shortId(BACKUP_STATION) : ""}${notFoundHint()}`
        : fails.includes("rate") ? "Weather service is limiting requests (too many). Try again in a few minutes"
        : fails.includes("http") ? "Weather service error. Try again later"
        : fails.includes("bad") ? "Weather service sent an unreadable reply"
        : remainingS() <= 4 || fails.includes("timeout") ? "Ran out of time before the weather service answered (slow connection)"
        : "Weather service not reachable (no connection)");
    }
  } catch (e) {
    console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
    widget = errorWidget("Couldn't build the widget");
  }
}

timeStep("draw");
logTiming("TDW Large");
if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentLarge();
}
Script.complete();
