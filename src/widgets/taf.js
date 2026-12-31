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

//@include {"file": "widgets/taf/settings.js"}
// ---------- Colors ----------
//@include {"file": "core/taf-colors.js"}

// ---------- Data ----------
//@include {"file": "core/weather-data.js"}

// ---------- Parsing ----------
//@include {"file": "core/weather.js"}

// ---------- Text ----------
//@include {"file": "core/weather-text.js"}

// ---------- Widget ----------
//@include {"file": "core/taf-display.js"}

// Works with a TAF and a METAR, a TAF only (no current METAR), or a METAR only (no TAF).
// tafR: the choice (taf-choice.js), made for the time "now": everything drawn uses that one time.
function buildWidget(tafR, obs, now) {
  const { taf, stale } = tafR, amber = stale || tafR.amber;
  const started = !taf || tafStart(taf, now) <= now;   // false: the TAF hasn't started yet
  const curFc = taf ? prevailingAt(taf, tafStart(taf, now)) : null;
  // In a gap the forecast doesn't cover: "now" is N/A, but later groups and warnings still show
  const cur = curFc || (taf ? { cat: "UNK", clouds: [], wspd: null, gap: true } : null);
  // What "now" shows: the METAR, else the TAF if it's in effect, else nothing (N/A).
  // An NWS TAF counts from its issue, before the first hour it's coded for: that first period, with its start said
  const shown = obs || (started || taf._issued ? curFc : null);
  const fromFcst = !obs && !!shown;           // labeled "fcst" so it's never mistaken for an observation
  const catKey = shown ? shown.cat : "UNK";
  const style = CAT[catKey];
  const warnings = taf && cur ? warningsFor(taf, now, obs) : observedWarnings(obs);
  // Data notes (never hidden by a weather warning): shown on the bottom line
  // With no TAF, why is said where the TAF would be; small has no room there once a warning is shown
  const notes = taf || (widgetSize() === "small" && warnings.length) ? [...tafR.notes] : [];
  if (cur && cur.gap) notes.push("no fcst for now");
  if (cur && cur.becUncertain) notes.push("BECMG end unclear");
  if (taf && taf._badGroups) notes.push(`${taf._badGroups} TAF group${taf._badGroups > 1 ? "s" : ""} unreadable`);
  if (taf && taf._badIssue) notes.push("issue time unreadable");
  // A saved TAF shown because no live one came in this run: why (the first TAF request that failed)
  if (taf && stale) {
    const f = Object.keys(WX_FAIL).filter((k) => k.startsWith("taf:")).map((k) => WX_FAIL[k])[0];
    // A live one did come in, but an older issue than the saved one (TAF-003): said so
    notes.push(`saved TAF: ${taf._olderDl ? "download is older" : f ? FAIL_TEXT[f] : remainingS() <= 4 ? "out of time" : "no live TAF"}`);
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

  const ctx = { tafR, taf, stale, amber, now, cur, obs, shown, catKey, style, warnings, started, fromFcst, notes };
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
const ADVISORY = "Forecast summary only · Get a full briefing";   // each point capitalized (owner, 17 Dec 2026)
// Bottom line: data notes first (amber), then (small) the TAF's end and time zone, then the advisory.
// Small: the TAF's end only when a warning took the line that otherwise shows "Valid until" (never twice),
// and at most two notes plus a count, so the advisory at the end always fits in the two lines.
function addBottomLine(w, ctx, small) {
  const { taf, notes } = ctx;
  // Not after a note about a cancelled or ended TAF: "cancelled 7:10 PM · to 6 PM" would read as one time span
  const until = small && ctx.warnShown && taf && !ctx.tafR.notes.length && num(taf.validTimeTo) && tafStart(taf, ctx.now) <= ctx.now
    ? `to ${dayTimeText(taf.validTimeTo)} ${zoneText()}` : "";
  const list = small && notes.length > 2 ? [...notes.slice(0, 2), `+${notes.length - 2} more`] : notes;
  // Small is narrow: a short advisory, and up to 2 lines when there are data notes
  const adv = small ? "Not a briefing" : notes.length ? "Summary only" : ADVISORY;
  const text = [list.length ? `⚠️ ${list.join(" · ")}` : "", until, adv].filter(Boolean).join(" · ");
  const t = addLine(w, text, Font.systemFont(8), notes.length ? WARN : FAINT);
  t.lineLimit = small && notes.length ? 2 : 1;
  t.minimumScaleFactor = 0.6;
}

function buildSmall(w, ctx) {
  const { tafR, taf, amber, stale, obs, shown, catKey, style, warnings, started, fromFcst } = ctx;
  // Header: icon + name, then the TAF's source and issue time (orange ⚠️ when cached or saved)
  const head = w.addStack();
  head.centerAlignContent();
  addLine(head, `${headerIcon(catKey)} ${LABEL} TAF`, Font.boldSystemFont(10), WHITE);   // bright white (owner, 17 Dec 2026: every widget's title bright white, every METAR time line the same 82% white)
  head.addSpacer();
  // Backup TAF: its airport, and its distance unless the METAR line below already gives it (same
  // airport), so the issue time fits
  const src = taf && obs && obs.source === taf._source && taf._source !== STATION ? shortId(taf._source) : tafSourceText(taf);
  const when = !taf ? tafR.short || "no TAF" : tafR.short === "TAFs disagree" ? tafR.short : !started ? `${taf._issued ? "coded" : "starts"} ${timeText(taf.validTimeFrom)}`
    : taf._newFrom && !stale ? `${taf._follows ? "then" : "new"} ${taf._next && taf._next._source !== taf._source ? shortId(taf._next._source) + " " : ""}${timeText(taf._newFrom)}` : issuedText(taf);
  const tag = `${amber && taf ? "⚠️ " : taf && taf._held ? "saved " : ""}${src ? src + " " : ""}${when}`;
  const tg = addLine(head, tag, Font.semiboldSystemFont(9), amber || !started || !taf || src ? WARN : SOFT);
  tg.minimumScaleFactor = 0.6;   // shrinks rather than cut off the time

  w.addSpacer(2);

  // Category + current ceiling and visibility
  const top = w.addStack();
  top.layoutHorizontally();
  top.centerAlignContent();
  addLine(top, style.label, Font.heavySystemFont(28), WHITE);
  if (fromFcst) addLine(top, " fcst", Font.semiboldSystemFont(9), SOFT);
  else if (obs && obs.catGiven) addLine(top, " ⚠️rptd", Font.semiboldSystemFont(9), WARN);   // the report's own category (sky or vis incomplete, or worse than they show)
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
    const until = !taf ? noTafText(tafR) : !started ? startText(taf)
      : taf.validTimeTo ? `Valid until ${dayTimeText(taf.validTimeTo)} ${zoneText()}` : `Issued ${issuedText(taf)}`;
    addLine(w, until, Font.systemFont(9), taf ? SOFT : WARN);   // 82% white (owner, 16 Dec 2026)
  }
  w.addSpacer(1);
  addMetarAge(w, obs, 9, 0.75, false, true, SOFT);   // short wording, the same line as TDW Runway small
  addBottomLine(w, ctx, true);
}

// Medium: current conditions on the left, a longer timeline with wind on the right.
function buildMedium(w, ctx) {
  const { tafR, taf, amber, stale, obs, shown, catKey, style, warnings, started, fromFcst } = ctx;
  const body = w.addStack();
  body.layoutHorizontally();
  body.spacing = 12;

  // Left column
  const left = body.addStack();
  left.layoutVertically();
  left.size = new Size(118, 0);
  const head = left.addStack();
  head.centerAlignContent();
  addLine(head, `${headerIcon(catKey)} ${LABEL} TAF`, Font.boldSystemFont(10), WHITE);   // bright white (owner, 17 Dec 2026: every widget's title bright white, every METAR time line the same 82% white)
  head.addSpacer(4);
  const src = tafSourceText(taf);
  // No "saved" here (owner, 21 Dec 2026: on the iPad the header was cut off at "WX MCO · sav…"); the
  // footer's TAF line already starts "Saved MCO TAF 9:01 PM"
  const tag = [src ? `WX ${shortId(taf._source)}` : "", stale ? "cached" : "", !taf ? "no TAF" : ""].filter(Boolean).join(" · ");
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
  if (taf && !started) addLine(left, startText(taf), Font.semiboldSystemFont(9), WARN);
  // A backup report's line on two lines, split after "METAR", exactly as in TDW Runway medium
  addMetarAge(left, obs, 9, 0.75, true, false, SOFT);

  // Right column: timeline with wind (4 rows, leaving room for the advisory)
  const right = body.addStack();
  right.layoutVertically();
  const rows = rowsOf(ctx, MEDIUM_ROWS - 1, true);
  rows.forEach((row, i) => {
    if (i > 0) right.addSpacer(3);
    addTimelineRow(right, row, true);
  });
  if (!taf) { right.addSpacer(4); addLine(right, noTafText(tafR), Font.semiboldSystemFont(10), WARN); }
  right.addSpacer();
  if (taf) {
    const issued = right.addStack(); // right-aligned in the bottom-right corner, like TDW Runway's "Updated"
    issued.addSpacer();
    addIssuedLine(issued, taf, stale, amber);
  }
  const adv = right.addStack();
  adv.addSpacer();
  addBottomLine(adv, ctx, false);
}

// Cancelled, NIL or ended; else "No TAF available" (the service has none), or why it couldn't be fetched
const noTafText = (tafR) => { if (tafR.why) return tafR.why; const why = missingWhy("taf"); return why ? `TAF not received · ${why}` : "No TAF available"; };

function errorWidget(msg) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [new Color(CAT.UNK.top), new Color(CAT.UNK.bottom)];
  g.locations = [0, 1];
  w.backgroundGradient = g;
  addLine(w, `${ICON.UNK} ${LABEL} TAF`, Font.boldSystemFont(10), WHITE);
  w.addSpacer(8);
  addLine(w, "N/A", Font.heavySystemFont(36), WHITE);
  const m = addLine(w, `⚠️ ${msg}`, Font.systemFont(11), WHITE);
  m.lineLimit = /3 letters = /.test(msg) ? 5 : 3;   // the hint is longer: whole on small too (S204-D8)
  w.addSpacer();
  addLine(w, ADVISORY, Font.systemFont(8), FAINT);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
  return w;
}

// ---------- Run ----------
//@include {"file": "core/timing.js"}
// Whole run on a time budget: every request (airport, backup, TAF, METAR) checks the time left and
// never starts without enough to finish; the widget is always built. (Giving up on a slow request
// doesn't cancel it in Scriptable; the locks below keep a late answer from changing anything.)
const RUN_BUDGET_S = 24;
const T_START = Date.now();
//@include {"file": "core/run-budget.js"}
// Stops waiting after s seconds; the timer is stopped once the work finishes first
//@include {"file": "core/with-timeout.js"}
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
  timeStep("nearest");
  await withTimeout(loadSite(false), Math.max(1, remainingS() - 12)).catch((e) => console.log(`Airport: ${e}`));   // position only
  SITE_LOCKED = true;
  timeStep("airport");
  // This airport's own TAF and METAR first, at the same time
  const [pTaf, pMet] = await Promise.all([
    withTimeout(loadTaf(STATION), Math.max(1, remainingS() - 4)).catch(() => null),
    withTimeout(loadMetar(STATION), Math.max(1, remainingS() - 4)).catch(() => null),
  ]);
  // Automatic backups looked up only when one of them is missing (typed-in backups are kept)
  const early = pTaf ? pickTaf(Date.now() / 1000) : null;
  const tafOk = early && early.taf._source === STATION && !(early.waiting && early.waiting.none);
  const metOk = pMet && (obsOf(pMet) || {}).cat !== "UNK" && !!obsOf(pMet);
  if ((!tafOk || !metOk) && remainingS() > 10) await withTimeout(fillBackup(true), Math.max(1, remainingS() - 8)).catch((e) => console.log(`Backup: ${e}`));
  BACKUP_LOCKED = true;
  timeStep("TAF+METAR");
  // Then each completed (backup, saved copy) on its own; either can fail without stopping the other
  const [, obs] = await Promise.all([
    withTimeout(fetchTaf({ taf: pTaf }), Math.max(1, remainingS() - 2)).catch((e) => console.log(`TAF: ${e}`)),
    // A backup that doesn't answer in time never loses this airport's report already downloaded
    withTimeout(fetchObs({ m: pMet }), Math.max(1, remainingS() - 2)).catch((e) => { console.log(`METAR: ${e}`); return pMet ? obsOf(pMet) : null; }),
  ]);
  // Everything is in: one time and one choice for the whole widget (S204-F02), with what is saved now (F03)
  const now = Date.now() / 1000, tafR = settleTaf(now), taf = tafR.taf;
  RUN_DONE = true;
  timeStep("backups");
  // No position for this airport: the TAF station's is used for the day/night icon only, never
  // for distances (backup distances then aren't shown)
  if (taf && !posValid(SITE.lat, SITE.lon) && posValid(taf.lat, taf.lon)) ICON_POS = { lat: num(taf.lat), lon: num(taf.lon) };
  if (!taf && !obs) {
    // This airport's TAF and METAR both answered "none": no data. Otherwise why they failed: rate limit,
    // server error, unreadable reply, out of time / timeout, or no connection
    const asked = ANSWERED[`taf:${STATION}`] && ANSWERED[`metar:${STATION}`];
    const fails = [WX_FAIL[`taf:${STATION}`], WX_FAIL[`metar:${STATION}`]];
    widget = errorWidget(tafR.why ? `${tafR.why.replace(/: (no forecast issued|no newer TAF)$/, "")}. No current METAR for ${LABEL}` : asked ? `No TAF or current METAR for ${LABEL}${BACKUP_TAF_STATION ? " or " + shortId(BACKUP_TAF_STATION) : ""}${notFoundHint()}`
      : fails.includes("rate") ? "Weather service is limiting requests (too many). Try again in a few minutes"
      : fails.includes("http") ? "Weather service error. Try again later"
      : fails.includes("bad") ? "Weather service sent an unreadable reply"
      : remainingS() <= 4 || fails.includes("timeout") ? "Ran out of time before the weather service answered (slow connection)"
      : "Weather service not reachable (no connection)");
  } else widget = buildWidget(tafR, obs, now);
  timeStep("draw");
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget(e && e.user ? e.message : `Script error: ${String(e && e.message || e).slice(0, 80)}`);
}

logTiming("TDW TAF");
if (config.runsInWidget) {
  Script.setWidget(widget);
} else if (widgetSize() === "medium") {
  await widget.presentMedium();
} else {
  await widget.presentSmall();
}
Script.complete();