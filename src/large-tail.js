// ---------- Large widget ----------
async function fetchMetarCached() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(),
    CUSTOM ? `large-${STATION}-metar-cache.json` : "tdw-large-metar-cache.json");
  const m = (await loadMetar(STATION)) || (await loadMetar(BACKUP_STATION));
  if (m) {
    writeJson(fm, cache, m);
    return { m, stale: false };
  }
  // Saved report: only from this airport or its current backup, with wind, and recent
  const c = readJson(fm, cache);
  if (c && [STATION, BACKUP_STATION].includes(c._source) &&   // wind may be missing: shown as not reported
      usableAge(c, MAX_CACHE_HOURS * 60)) return { m: c, stale: true };
  return null;
}

// METAR -> the "now" conditions object the TAF code uses.
function obsFrom(m) {
  const o = { clouds: m.clouds || [], visib: m.visib, vertVis: m.vertVis,
    wdir: m.wdir, wspd: m.wspd, wgst: m.wgst, wx: m.wxString, source: m._source };
  o.skyClear = metarClear(m);
  o.sky = skyKnown(o);
  o.ceil = ceilingOf(o);
  o.vis = parseVis(o.visib);
  o.time = obsDate(m);
  o.cat = obsCategory(o, m.fltCat);
  return o.cat ? o : null;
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

function buildLarge(taf, tafStale, met) {
  const now = Date.now() / 1000;
  const metar = met ? met.m : null;
  const obs = metar && !met.stale ? obsFrom(metar) : null;
  const cur = taf ? prevailingAt(taf, tafStart(taf, now)) : null;
  const tafStarted = taf ? tafStart(taf, now) <= now : true;
  const shown = obs || (tafStarted ? cur : null); // never a not-yet-started TAF as "now"
  const catKey = shown ? shown.cat : "UNK";

  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [C.bgTop, new Color("#0F172A")];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(16, 16, 16, 16);
  w.url = `https://aviationweather.gov/data/taf/?ids=${(taf && taf._source) || STATION}`;
  w.refreshAfterDate = new Date(Date.now() + LARGE_REFRESH_MINUTES * 60 * 1000);

  // ── Now: category badge + current conditions
  const top = w.addStack();
  top.centerAlignContent();
  const badge = top.addStack();
  badge.layoutVertically();
  badge.centerAlignContent();
  badge.setPadding(6, 5, 6, 5); // narrow sides
  badge.cornerRadius = 10;
  badge.backgroundColor = new Color(CAT[catKey].top);
  const b1 = badge.addStack(); b1.addSpacer(); txt(b1, CAT[catKey].label, 22, "heavy", WHITE); b1.addSpacer();
  const b2 = badge.addStack(); b2.addSpacer(); txt(b2, obs ? "Observed" : shown ? "Forecast" : "no obs", 10, "semi", SOFT); b2.addSpacer();
  top.addSpacer(10);
  const info = top.addStack();
  info.layoutVertically();
  // Where the conditions shown come from: the METAR (named if a backup airport), or the TAF
  const srcNote = obs ? (obs.source && obs.source !== STATION ? ` · ${shortId(obs.source)} METAR` : "")
    : shown && taf ? ` · ${shortId(taf._source || STATION)} TAF` : "";
  const l1 = info.addStack();
  txt(l1, `${headerIcon(catKey)} ${LABEL}`, 13, "bold", WHITE);
  txt(l1, srcNote, 12, "", C.label);
  info.addSpacer(2);
  if (shown) {
    // Wind from the same report as the ceiling and visibility (never a cached METAR's
    // wind with the TAF's sky); the runway grid below says when it uses a cached METAR.
    const windSrc = obs ? metar : shown;
    // Two lines: wind, then sky and visibility
    txt(info, `🧭 ${windText(windSrc)}${obs ? rangeText(metar) : ""}${windNote()}`, 12, "semi", windColor(windSrc, C.text));
    info.addSpacer(1);
    txt(info, `☁️ ${ceilText(shown)}   👁️ ${visText(shown.vis)} SM`, 12, "semi", C.text);
  }
  if (obs && cur && tafStarted && obs.cat !== cur.cat) {
    info.addSpacer(1);
    txt(info, `TAF forecast for now: ${CAT[cur.cat].label}`, 10, "", RANK[obs.cat] > RANK[cur.cat] ? WARN : C.label);
  }
  if (taf && !tafStarted) {
    info.addSpacer(1);
    txt(info, `TAF starts ${dayTimeText(taf.validTimeFrom)}`, 10, "semi", C.warn);
  }
  top.addSpacer();

  w.addSpacer(10);

  // ── Runways
  const ranked = metar ? rankRunways(metar) : null;
  // Runway winds from another airport, or with approximate headings/variation: say so here
  const fromBackup = metar && !met.stale && metar._source && metar._source !== STATION;
  const estNote = SITE.magVarUnknown ? "mag var unknown" : SITE.hdgApprox ? "headings ≈" : "";
  if (ranked && ranked.mode === "wind" && (fromBackup || estNote)) {
    const ml = num(metar.lat), mo = num(metar.lon);
    const nm = fromBackup && ml !== null && SITE.lat !== null && SITE.lat !== undefined ? Math.round(distNm({ lat: SITE.lat, lon: SITE.lon }, { lat: ml, lon: mo })) : null;
    const parts = [fromBackup ? `${shortId(metar._source)} METAR${nm !== null ? ` (${nm} nm)` : ""}` : "", estNote].filter(Boolean);
    txt(w, `⚠️ Estimated runway winds · ${parts.join(" · ")}`, 10, "semi", C.warn);
    w.addSpacer(4);
  }
  if (metar && met.stale && ranked && ranked.mode !== "norwy") {
    const df = new DateFormatter();
    df.useShortTimeStyle();
    txt(w, `⚠️ Runway winds from cached ${shortId(metar._source)} METAR ${df.string(obsDate(metar))}`, 10, "semi", C.warn);
    w.addSpacer(4);
  }
  if (!ranked) {
    txt(w, "No current wind report", 13, "semi", C.warn);
  } else if (ranked.mode === "nowind") {
    txt(w, `Wind not reported in the ${shortId(metar._source)} METAR`, 13, "semi", C.warn);
  } else if (ranked.mode === "norwy" || ranked.mode === "badwind") {
    txt(w, ranked.msg, 13, "semi", C.warn);
  } else if (ranked.mode !== "wind") {
    // Calm, variable, direction missing or variation unknown: no runway ranked
    const plain = ranked.mode === "calm" || (ranked.mode === "variable" && ranked.max < 10);
    txt(w, `${ranked.msg} · no wind preference${ranked.max ? ` · XW/TW up to ${ranked.max}` : ""}`, 13, "semi", plain ? C.text : C.warn, 2);
  } else {
    BEST_CAUTION = !!(fromBackup || met.stale);     // best runway amber, not green, with backup or cached weather
    addGrid(w, ranked.list, 2);
  }

  // ── Performance: density altitude, altimeter, temperature / dewpoint
  if (metar) {
    w.addSpacer(8);
    const perf = w.addStack();
    const da = densityAltitude(metar);
    const parts = [];
    const approx = SITE.elevApprox || (metar._source && metar._source !== STATION); // "~" = estimated
    if (da !== null) parts.push({ s: `DA ${approx ? "~" : ""}${da.toLocaleString("en-US")}′`, c: da >= DA_ALERT_FT ? C.warn : C.text });
    const alt = altText(metar);
    if (alt) parts.push({ s: `Alt ${alt}`, c: C.text });
    const t = degText(metar.temp), d = degText(metar.dewp);
    if (t && d) {
      const spread = Number(metar.temp) - Number(metar.dewp);
      parts.push({ s: `${t} / ${d}C`, c: spread <= FOG_SPREAD_C ? C.warn : C.text });
    }
    parts.forEach((p, i) => {
      if (i > 0) perf.addSpacer();
      txt(perf, p.s, 12, "semi", p.c);
    });
  }

  w.addSpacer(9);
  divider(w);
  w.addSpacer(8);

  // ── TAF timeline
  const th = w.addStack();
  th.centerAlignContent();
  txt(th, "TAF", 12, "bold", WHITE);
  th.addSpacer();
  if (taf) {
    const valid = taf.validTimeTo ? ` · valid until ${dayTimeText(taf.validTimeTo)}` : "";
    const next = !tafStale && taf._newFrom ? ` · new TAF ${timeText(taf._newFrom)}` : "";
    txt(th, `${tafStale ? "⚠️ cached " : ""}${taf._source} · issued ${issuedText(taf)}${next || valid}`, 10, "",
      tafStale ? WARN : C.label);
  }
  w.addSpacer(5);

  let warnings = observedWarnings(obs); // no TAF: observed weather and gusts still warn
  if (taf && cur) {
    rowsFor(taf, now, cur, obs, LARGE_ROWS, true).forEach((row, i) => {
      if (i > 0) w.addSpacer(3);
      addTimelineRow(w, row, true);
    });
    warnings = collectWarnings(taf, now, obs);
    // Pair a gust warning with the runway that wind would favor.
    for (const wn of warnings) {
      if (wn.key !== "GUST") continue;
      // The wind that produced this warning (main forecast or the TEMPO/PROB group's own);
      // an observed gust is already in the runway grid above.
      const p = wn.wind;
      const r = p && p !== obs && num(p.wdir) !== null && num(p.wspd) !== null ? rankRunways(p) : null;
      if (r && r.mode === "wind") {
        const b = r.list[0];
        wn.text += ` · rwy ${rwyLabel(b)} XW ${b.xw}${b.xw ? b.side : ""}${b.gxw ? " G" + b.gxw : ""}`;
      }
    }
  } else {
    txt(w, "No TAF available", 12, "semi", C.warn);
  }

  w.addSpacer();

  // ── Warnings + report time
  const foot = w.addStack();
  foot.bottomAlignContent();
  const wl = foot.addStack();
  wl.layoutVertically();
  if (!addWarningLines(wl, warnings, 3)) {
    txt(wl, taf ? `No selected hazards flagged (${TEMPO_LOOKAHEAD_HRS} h · gusts ${GUST_LOOKAHEAD_HRS} h)` : obs ? "No observed hazards flagged" : "", 10, "", C.label);
  }
  foot.addSpacer();
  if (metar && met.stale) {
    const df = new DateFormatter();
    df.useShortTimeStyle();
    txt(foot, `⚠️ Cached obs ${df.string(obsDate(metar))}`, 10, "", C.warn);
  } else {
    // Live METAR age ("METAR 18 min, 5 sec"), or "⚠️ No recent METAR"
    addMetarAge(foot, metar ? { time: obsDate(metar), source: metar._source } : null, 10);
  }
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = C.bgTop;
  txt(w, `🛬 ${LABEL}`, 12, "bold", C.label);
  w.addSpacer(8);
  txt(w, `⚠️ ${msg}`, 12, "", C.warn);
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
  return w;
}

// ---------- Run ----------
let widget;
let taf = null, tafStale = false, met = null;
try {
  await resolveNearest(true);
  await loadSite();
  await fillBackup(true);
} catch (e) { console.log(`Airport setup: ${e && e.stack || e}`); } // carry on with what we have
// TAF and METAR at the same time
const [tafR, metR] = await Promise.all([
  fetchTaf().catch((e) => { console.log(`TAF: ${e}`); return null; }), // the runway half can still show
  fetchMetarCached().catch((e) => { console.log(`METAR: ${e}`); return null; }),
]);
if (tafR) { taf = tafR.taf; tafStale = tafR.stale; }
met = metR;
if (met) useMetarElevation(met.m);
if (taf && SITE.lat === null && num(taf.lat) !== null) { SITE.lat = num(taf.lat); SITE.lon = num(taf.lon); }
try {
  widget = taf || met ? buildLarge(taf, tafStale, met) : errorWidget("No weather data");
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget("Couldn't build the widget");
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentLarge();
}
Script.complete();
