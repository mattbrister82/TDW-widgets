//@include {"file": "core/age-text.js"}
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
  addLine(r, `${DOT[row.cat]} ${row.now ? "Now" : dayTimeText(row.t)}${row.fromNext || ""}`, Font.semiboldSystemFont(10), WHITE);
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

// Timeline rows from the TAF, with the "Now" row taken from the METAR if there is one.
// cur = the forecast at tafStart. If the TAF hasn't started yet, its rows begin at
// its start time (not labeled "Now"), after a "Now" row from the METAR if there is one.
function rowsFor(taf, now, cur, obs, count, withWind) {
  // A saved TAF held until a newer one starts: its rows up to then, the new TAF's after
  if (taf._next && taf._newFrom > now) {
    const nf = taf._newFrom, next = taf._next;
    const { _next, ...held } = taf;
    const before = rowsFor(held, now, cur, obs, count, withWind).filter((r) => r.t < nf);
    // Hours between the two that neither covers: their own row, N/A, never the first one carried on
    if (num(held.validTimeTo) !== null && held.validTimeTo < nf && before.length < count) before.push({ t: held.validTimeTo, cat: "UNK", now: false, p: { wspd: null, gap: true } });
    // From the first hour it's coded for, when that's after it takes over (an NWS TAF counts from its issue)
    const ns = tafStart(next, nf), nc = prevailingAt(next, ns);
    if (!nc || before.length >= count) return before.slice(0, count);
    const after = timeline(next, ns, nc, count - before.length, withWind).map((r) => ({ ...r, now: false, fromNext: taf._follows ? " older" : " new" }));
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
// split: another airport's report on two lines, broken after "METAR" ("⚠️ AMA est. METAR" /
// "9:53 PM (59m, 6 nm)"), the same in TDW TAF and TDW Runway medium. Unknown distance: "dist?".
// short (small widgets): "⚠️ AMA 10:53 PM (7m, 6 nm)" / "METAR 10:53 PM (7m)", as TDW Runway small.
// normal: the color when nothing needs a warning (TDW TAF passes SOFT, 82% white, for contrast on
// the category colors: owner, 16 Dec 2026; TDW Large keeps FAINT)
function addMetarAge(stack, obs, size = 9, minScale = 0.75, split = false, short = false, normal = FAINT) {
  if (!obs || !obs.time) {
    const why = missingWhy("metar");   // the service had no recent report, or couldn't be reached
    return addLine(stack, why ? `⚠️ METAR not received · ${why}` : "⚠️ No recent METAR", Font.semiboldSystemFont(size), WARN);
  }
  // Old by its actual age; rounded only to show it (S6-F01, Dec 2026: 60 min 20 s hadn't been old)
  const exactM = (Date.now() - obs.time.getTime()) / 60000, ageM = Math.max(0, Math.round(exactM)), old = exactM > METAR_OLD_MINUTES;
  const other = obs.source && obs.source !== STATION;
  // Another airport's report: its distance from this one, when both positions are known
  const nm = other && posValid(obs.lat, obs.lon) && posValid(SITE.lat, SITE.lon)
    ? Math.round(distNm({ lat: num(SITE.lat), lon: num(SITE.lon) }, { lat: num(obs.lat), lon: num(obs.lon) })) : null;
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const age = ageShort(ageM);
  const t = addLine(stack, short ? `${old || other ? "⚠️ " : ""}${other ? `${shortId(obs.source)} ` : "METAR "}${df.string(obs.time)} (${age}${other ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})`
    : `${old || other ? "⚠️ " : ""}${other ? `${shortId(obs.source)} ` : ""}METAR${split && other ? "\n" : " "}${df.string(obs.time)} (${age}${other ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})`,
    Font.systemFont(size), old || other ? WARN : normal);
  if (split && other) t.lineLimit = 2;
  t.minimumScaleFactor = minScale;   // small: shrinks further rather than cut off the age at the end
  return t;                          // the caller may allow a second line
}

// Before the first hour a TAF is coded for: an NWS one is in effect from its issue (_issued: S204-D22), another
// isn't yet (owner's wording, 29 Dec 2026)
const startText = (taf) => `${taf._issued ? "TAF in effect, coded from" : "TAF starts"} ${dayTimeText(taf.validTimeFrom)}`;
// "Issued 5:20 PM · KAMA", or "⚠️ Cached 5:20 PM · KAMA" when offline.
// amber: something about it must be noticed, though it isn't a cached one (e.g. a newer one can't be read)
function addIssuedLine(stack, taf, stale, amber = stale) {
  // "AMA TAF 5:38 PM" (airport named when it's not this one), "⚠️ Cached AMA TAF 5:38 PM" when offline
  const src = taf._source && taf._source !== STATION ? `${shortId(taf._source)} ` : "";
  const nx = taf._next && taf._next._source && taf._next._source !== taf._source ? `${shortId(taf._next._source)} ` : "";
  const next = !stale && taf._newFrom ? (taf._follows ? ` · then older TAF from ${dayTimeText(taf._newFrom)}` : ` · new ${nx}${timeText(taf._newFrom)}`) : "";
  const until = !next && num(taf.validTimeTo) ? ` · to ${dayTimeText(taf.validTimeTo)}` : "";
  addLine(stack, `${stale ? "⚠️ Cached " : taf._held ? "Saved " : ""}${src}TAF ${issuedText(taf)}${next}${until} ${zoneText()}`,
    Font.systemFont(9), amber ? WARN : SOFT);   // 82% white (owner, 16 Dec 2026; was 65%)
}

// Time zone the widget's times are in (the phone's), e.g. "CST"
function zoneText() { const df = new DateFormatter(); df.dateFormat = "zzz"; return df.string(new Date()); }
// "180T@15kt": the TAF/METAR wind is TRUE, in knots (the compact timeline rows leave these off)
const windLabel = (p) => { const t = windText(p); return /^\d{3}@/.test(t) ? t.replace(/^(\d{3})@/, "$1T@") + "kt" : /@/.test(t) ? `${t}kt` : t; };
