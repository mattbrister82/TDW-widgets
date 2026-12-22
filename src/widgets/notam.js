// TDW NOTAM — airport NOTAM widget for Scriptable (small, medium or large)
// Shows the NOTAMs that matter most: airport and runway closures, taxiway closures, lighting,
// fuel, navaid, weather-station and radio outages, procedure limits, and TFRs within 50 nm of the
// airport. NOTAMs and TFR areas active now or starting within 24 hours are shown.
// Small: the most important one. Medium: the top two or three. Large: one box per category.
//
// Sources: NOTAMs from the FAA NOTAM Search site (notams.aim.faa.gov; no official app interface,
// so if the FAA changes it this widget says NOTAMs are unavailable, or shows the last complete
// saved copy marked CACHED). TFRs from tfr.faa.gov: the list is downloaded every run; each TFR's
// area details are saved and re-downloaded whenever the list shows the TFR changed (max 24 h; files of ended TFRs are deleted). TFRs with no mapped area (nationwide notices, unmapped
// ones) can't be placed and are listed on every size; nationwide notices, and unmapped ones listed in a
// state more than 600 nm away (e.g. Washington DC rules seen from Texas), are listed only and
// don't block green; other unmapped ones do.
// Green only when NOTAMs were read completely just now AND every TFR was read and placed (or listed). Green
// means no matching restrictions were found, not that the airport or airspace is clear.
// Airport: Parameter code, or "NEAREST" = the nearest airport in your Airport Directory data
// (TDW within 3 nm; labeled fallbacks: last saved location, nearest weather-reporting airport, TDW).
// Times are the phone's local time. Checks the airport area only; not a route briefing.
// ADVISORY ONLY. Always get a full briefing before flight.

//@include {"file": "core/airport-lookup.js", "replace": [["// ---------- Airport (the widget's Parameter field) ----------", "// ---------- Airport (the widget's Parameter field) ----------\n// Shared with the other TDW widgets: the airport lookup only (core/airport-lookup.js)."]]}
//@include {"file": "widgets/notam/settings.js"}
// ---------- Colors ----------
const COL = {
  bg1: new Color("#1E293B"), bg2: new Color("#0F172A"), card: new Color("#FFFFFF", 0.08),
  label: new Color("#94A3B8"), text: new Color("#E2E8F0"), white: Color.white(),
  red: new Color("#F87171"), orange: new Color("#FBBF77"), green: new Color("#86EFAC"),
  redBg: new Color("#F87171", 0.2), orangeBg: new Color("#FBBF77", 0.16),
};
const sevColor = (s) => (s === "red" ? COL.red : s === "orange" ? COL.orange : COL.text);

//@include {"file": "widgets/notam/notams.js"}
//@include {"file": "widgets/notam/tfr.js"}
//@include {"file": "widgets/notam/text.js"}
// ---------- Widget ----------
// Text cut to a length that fits; anything cut ends "… READ FULL NOTAM"
const fit = (s, n) => (s.length <= n ? s : `${s.slice(0, Math.max(10, n - 19)).replace(/\s+\S*$/, "")} … READ FULL NOTAM`);
function txt(stack, str, size, weight, color, lines = 1) {
  const t = stack.addText(str);
  t.font = weight === "heavy" ? Font.heavySystemFont(size) : weight === "bold" ? Font.boldSystemFont(size)
    : weight === "semi" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = lines;
  t.minimumScaleFactor = 0.7;
  return t;
}

function widgetSize() {
  const fam = config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE;
  return ["large", "extraLarge"].includes(fam) ? "large" : fam === "medium" ? "medium" : "small";
}

//@include {"file": "widgets/notam/nearest.js"}
//@include {"file": "widgets/notam/position.js"}
//@include {"file": "widgets/notam/status.js"}
function header(w, ctx, right) {
  const h = w.addStack();
  h.centerAlignContent();
  txt(h, `📋 ${ctx.ap.label} NOTAMs`, 13, "bold", COL.white);
  h.addSpacer();
  txt(h, right, 10, "", COL.label);
}

// Small widget footer: the same information as footer() below, compacted to fit: one status line
// for both sources, any warnings, then a short advisory
function footerSmall(w, ctx) {
  const st = (n, s) => `${n} ${s.state === "current" && !s.cached ? "✓" : s.state === "unavailable" ? "✗" :
    s.state === "incomplete" ? (s.cached || s.cachedN ? "partial+cached" : "partial") : "cached"}`;
  txt(w, `${allOk(ctx) ? "" : "⚠️ "}${st("NOTAMs", ctx.notam)} · ${st("TFRs", ctx.tfr)} · ${clock(Date.now(), true)}`, 9, "", allOk(ctx) ? COL.label : COL.orange, 2);
  if (ctx.tfr.unmapped) txt(w, `⚠️ ${ctx.tfr.unmapped} unmapped TFR${ctx.tfr.unmapped > 1 ? "s" : ""}`, 9, "", COL.orange);
  // Nationwide and far-away notices: listed, plain (they don't hold back green: your choice)
  const nf = [ctx.tfr.national ? `${ctx.tfr.national} national` : "", ctx.tfr.far ? `${ctx.tfr.far} distant` : ""].filter(Boolean);
  if (nf.length) txt(w, `TFRs not mapped: ${nf.join(" · ")}`, 9, "", COL.label);
  if (ctx.note) txt(w, `📍 ${ctx.note}`, 9, "", COL.orange, 2);
  txt(w, "Advisory only · full briefing required", 9, "", COL.label);
}
// Footer (medium and large): NOTAMs, TFRs (each on its own line), unplaced TFR notices, airport
// fallback, then the advisory. These are never dropped; the item lists above make room for them.
// compact (large widget; review, 14 Dec 2026: the footer took five lines and squeezed the restriction
// boxes above it): NOTAMs and TFRs status on one line (amber with ⚠️ when either isn't current and
// complete; each still says CURRENT, CACHED, PARTIAL or UNAVAILABLE), the TFR note shorter
function footer(w, ctx, size = 10, compact = false) {
  if (compact) {
    const ok = srcOk(ctx.notam) && srcOk(ctx.tfr), tf = ctx.tfr;
    const z = clock(Date.now(), true).split(" ").pop();
    // Both NOTAMs and TFRs current and complete (owner, 16 Dec 2026, option C): one line, 10 pt, with the
    // TFRs that can't be mapped after the time; amber with ⚠️ when any is unmapped (they hold back green),
    // grey when there are only nationwide or far-away notices. The saved-details note is dropped (saved
    // TFR details are reused only while the FAA list shows them unchanged)
    if (ok) {
      const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
      // The unmapped count isn't repeated here (owner, 19 Dec 2026: the TFR box just above says "3
      // unmapped", and with it the line wrapped for two words); the ⚠️ and amber still mark it
      const rest = [tf.national ? `${tf.national} nationwide` : "", tf.far ? `${tf.far} far` : ""].filter(Boolean);
      const bits = rest.length ? [`TFRs: ${rest.join(", ")}`] : tf.unmapped ? [`${pl(tf.unmapped, "TFR")} unmapped`] : [];
      // "as of": the time the NOTAMs and TFRs were fetched (owner, 21 Dec 2026, option A: "Current" left
      // the reader to work out that it meant how fresh the data is)
      const when = ctx.notam.t && tf.t && clock(ctx.notam.t) !== clock(tf.t)
        ? `NOTAMs as of ${clock(ctx.notam.t)}, TFRs ${clock(tf.t)} ${z}` : `${bits.length ? "NOTAMs" : "NOTAMs & TFRs"} as of ${clock(tf.t || ctx.notam.t)} ${z}`;
      txt(w, `${tf.unmapped ? "⚠️ " : ""}${when}${bits.length ? ` · ${bits.join(", ")}` : ""}`,
        10, "", tf.unmapped ? COL.orange : COL.label, 2);
    } else {
      // Cached, partial or unavailable: each source says which, as before, and the TFR notes on their own line
      txt(w, `⚠️ ${srcText("NOTAMs", ctx.notam)} · ${srcText("TFRs", tf, true)} · ${z}`, 10, "", COL.orange, 2);
      const n = tfrNotes(ctx, true), warnN = tf.unmapped;
      if (n) txt(w, `${warnN ? "⚠️ " : ""}${n}`, 10, "", warnN ? COL.orange : COL.label, 1);
    }
    if (ctx.note) txt(w, `📍 ${ctx.note}`, 10, "", COL.orange, 2);
    // Centered, 9 pt grey, each point starting with a capital, like the other large widgets' bottom
    // lines (owner, 16 Dec 2026); the medium and small widgets keep theirs
    // Bottom line: the same distance from the bottom edge in the four large widgets (14 pt) and 4 pt clear of the line above (owner, 21 Dec 2026)
    w.addSpacer(4);
    const adv = w.addStack();
    adv.addSpacer();
    txt(adv, "Advisory only · Airport area, not a route · Full briefing required", 9, "", COL.label, 1);
    adv.addSpacer();
    return;
  }
  txt(w, `${srcOk(ctx.notam) ? "" : "⚠️ "}${sourcesLine(ctx)}`, size, "", srcOk(ctx.notam) ? COL.label : COL.orange, 2);
  txt(w, `${srcOk(ctx.tfr) ? "" : "⚠️ "}${srcText("TFRs", ctx.tfr)}`, size, "", srcOk(ctx.tfr) ? COL.label : COL.orange, 2);
  const n = tfrNotes(ctx);
  const warnN = ctx.tfr.unmapped;                                  // nationwide / far-away only: plain, listed
  if (n) txt(w, `${warnN ? "⚠️ " : ""}${n}`, size, "", warnN ? COL.orange : COL.label, 2);
  if (ctx.note) txt(w, `📍 ${ctx.note}`, size, "", COL.orange, 2);
  txt(w, ADVISORY, size, "", COL.label, 2);
}
const footerLines = (ctx) => 3 + (tfrNotes(ctx) ? 1 : 0) + (ctx.note ? 1 : 0);
// Small widget footer lines (status, unmapped, national/distant, note, advisory)
const smallFooterLines = (ctx) => 2 + (ctx.tfr.unmapped ? 1 : 0) + (ctx.tfr.national || ctx.tfr.far ? 1 : 0) + (ctx.note ? 2 : 0);

// "No priority NOTAMs" is said only when both sources are current and complete
function allClear(ctx) {
  if (!srcOk(ctx.notam)) return { text: ctx.notam.state === "unavailable" ? "NOTAMs unavailable" : "Check NOTAMs", color: COL.orange };
  if (!srcOk(ctx.tfr)) return { text: "TFR check incomplete", color: COL.orange };
  if (!tfrCovered(ctx)) return { text: "No priority NOTAMs or mapped TFRs found; some TFRs unplaced", color: COL.orange };
  if (ctx.ap.fallback) return { text: "No priority NOTAMs found: check airport", color: COL.orange };
  return { text: `No priority NOTAMs or mapped TFRs found`, color: COL.green };
}

// Header counts: "active" = in effect now with no schedule or record doubts; scheduled or
// unverified ones are counted apart ("sched / check"), upcoming = starts within UPCOMING_HRS
function counts(items, long) {
  const now = items.filter((i) => i.active), firm = now.filter((i) => !i.daily && !i.badDates).length;
  const soft = now.length - firm, up = items.length - now.length;
  return `${firm} active${soft ? ` · ${soft} ${long ? "sched/check" : "sched"}` : ""}${up ? ` · ${up} ${long ? "upcoming" : "up"}` : ""}`;
}
// Small: the single most important item, big; the next ones as short tags
function buildSmall(w, ctx) {
  const top = ctx.items.filter((i) => i.sev !== "info");
  header(w, ctx, counts(ctx.items, false));
  w.addSpacer(8);
  if (!top.length) {
    const c = allClear(ctx);
    txt(w, c.text, 15, "heavy", c.color, 2);
    w.addSpacer(2);
    txt(w, !allOk(ctx) ? "Get a full briefing" : ctx.items.length ? `${ctx.items.length} other` : `None now or within ${UPCOMING_HRS} h`, 11, "", COL.label);
  } else {
    const it = top[0];
    txt(w, it.head || CATS[it.cat].big, 11, "bold", sevColor(it.sev));
    // Footer lines are reserved first: a bigger footer means fewer lines for the item
    const room = smallFooterLines(ctx) > 3;
    txt(w, fit(it.text, room ? 48 : 70), 14, "heavy", COL.white, room ? 2 : 3);   // closure conditions kept when possible
    if (it.sub) txt(w, fit(it.sub, 40), 11, "semi", COL.text, 1); // TFR altitudes
    txt(w, `${it.id ? `${it.id} · ` : ""}${it.cached ? `cached ${typeof it.cached === "number" ? ageText(it.cached) : ""} · ` : ""}${timeText(it)}`, 11, "", COL.label);
    if (top.length > 1) {
      w.addSpacer(3);
      const n = smallFooterLines(ctx) > 3 || it.sub ? 1 : 3;  // fewer tags when warnings need the room
      txt(w, `+${top.length - 1} more: ${top.slice(1, 1 + n).map(shortTag).join(" · ")}${top.length - 1 > n ? " …" : ""}`, 11, "semi", COL.orange);
    }
  }
  w.addSpacer();
  footerSmall(w, ctx);
}

// Medium: the three most important items, each with when it ends
function buildMedium(w, ctx) {
  const room = footerLines(ctx) > 3 ? 2 : 3;                    // fewer rows when warnings need the room
  const shown = ctx.items.slice(0, room);
  const more = ctx.items.length - shown.length;
  const morePri = ctx.items.slice(room).filter((i) => i.sev !== "info").length;
  header(w, ctx, `${counts(ctx.items, true)}${more > 0 ? ` · +${more} not shown${morePri ? ` (${morePri} priority)` : ""}` : ""}`);
  w.addSpacer(7);
  if (!shown.length) {
    const c = allClear(ctx);
    txt(w, c.text, 14, "heavy", c.color, 2);
    w.addSpacer(2);
    txt(w, allOk(ctx) ? `None now or within ${UPCOMING_HRS} h` : "Can't confirm: get a full briefing", 11, "", COL.label);
  }
  shown.forEach((it, i) => {
    if (i > 0) w.addSpacer(4);
    const row = w.addStack();
    row.centerAlignContent();
    const bar = row.addStack();
    bar.size = new Size(3, 26);
    bar.backgroundColor = it.sev === "info" ? COL.card : sevColor(it.sev);
    row.addSpacer(7);
    const body = row.addStack();
    body.layoutVertically();
    txt(body, fit(it.text, 90), 12, "semi", it.sev === "info" ? COL.text : COL.white, 2);
    txt(body, `${it.cached ? `Cached ${typeof it.cached === "number" ? ageText(it.cached) : ""} · ` : ""}${it.active ? "" : "Upcoming · "}${it.id ? `${it.id} · ` : ""}${CATS[it.cat].label}${it.sub ? ` · ${it.sub}` : ""} · ${timeText(it)}`, 10, "", COL.label);
    row.addSpacer();
  });
  w.addSpacer();
  footer(w, ctx, 9);
}

// Large: one box per category, worst first inside each
function buildLarge(w, ctx) {
  header(w, ctx, counts(ctx.items, true));
  w.addSpacer(7);
  for (const cat of ["rwy", "twy", "lgt", "fuel", "nav", "tfr"]) {
    const list = ctx.items.filter((i) => i.cat === cat);
    const worst = list.length ? list[0].sev : null;          // items are already in priority order
    const src = cat === "tfr" ? ctx.tfr : ctx.notam;
    const outer = w.addStack();                              // full-width box: content + flexible spacer
    outer.setPadding(5, 9, 5, 9);
    outer.cornerRadius = 9;
    outer.backgroundColor = worst === "red" ? COL.redBg : worst === "orange" ? COL.orangeBg : COL.card;
    const box = outer.addStack();
    box.layoutVertically();
    outer.addSpacer();
    const top = box.addStack();
    // A restriction with a heading (closed, limited ...): the affected runway or taxiway and the
    // action first, in its color, in place of the category name; the details below it (owner,
    // 13 Dec 2026, option B: the operative text had been cut off)
    const lead = cat !== "tfr" && list.length && list[0].head && list[0].sev !== "info" ? list[0] : null;
    const where = lead ? (lead.text.match(/^(RWY|TWY) [A-Z0-9/]+/) || [""])[0] : "";
    // Not at the start of the text (e.g. "PETERSON SPACE FORCE BASE: ... RWY 17L/35R CLSD"): the
    // runway or taxiway named in the heading anyway, and the detail line keeps the full text
    const named = !lead || where ? "" : ((/^RUNWAY/.test(lead.head) ? lead.text.match(/\bRWY [0-9]{1,2}[LRC]?(\/[0-9]{1,2}[LRC]?)?(?= (closed|CLSD|CLOSED)\b)/)
      : /^TAXIWAY/.test(lead.head) ? lead.text.match(/\bTWY [A-Z][A-Z0-9]*(?= (closed|CLSD|CLOSED)\b)/) : null) || [""])[0];
    const place = where || named;
    if (lead) txt(top, place ? `${place} ${lead.head.replace(/^(RUNWAY|TAXIWAY) /, "")}` : lead.head, 11, "bold", sevColor(lead.sev));
    else txt(top, cat === "tfr" ? `TFRs within ${TFR_RADIUS_NM} nm` : CATS[cat].label, 10, "", COL.label);
    // A category with nothing found: its result on the same line as its name (review, 14 Dec 2026), so
    // the boxes that do have NOTAMs keep room for their details (a closure's conditions)
    if (list.length) top.addSpacer();
    if (list.length > 1) txt(top, `+${list.length - 1} more`, 10, "", COL.label);
    if (!list.length) {
      top.centerAlignContent();
      top.addSpacer(6);
      // Green only when that source is current and complete
      // TFRs with no map area: their count leads the result (owner, 13 Dec 2026, option B), so "none
      // mapped" never reads as "none"
      const un = cat === "tfr" ? ctx.tfr.unmapped || 0 : 0;
      const what = cat === "tfr" ? (un ? `${un} unmapped · none mapped within ${TFR_RADIUS_NM} nm` : `No mapped TFRs found within ${TFR_RADIUS_NM} nm`) : "No NOTAMs found";   // the category's name is beside it
      // Green only when the whole check is complete; otherwise neutral gray (own source fine) or amber
      const ok = cat === "tfr" ? tfrCovered(ctx) : srcOk(src);
      const allGood = allOk(ctx);
      // TFR box: the plain result only; the unplaced-notice count is in the footer (no repeat, no cut-off)
      const qual = cat === "tfr" && srcOk(src) ? what
        : src.state === "unavailable" ? (cat === "tfr" ? "TFR check unavailable" : "NOTAMs unavailable")
        : src.state === "cached" || (src.cached && src.state === "current") ? `${what} (cached)` : `${what} (partial data)`;
      txt(top, ok ? what : qual, 12, "semi", ok ? (allGood ? COL.green : COL.text) : COL.orange);
      top.addSpacer();
    } else {
      const it = list[0];
      // The details without what the heading already says ("RWY 05/23", "closed")
      let detail = lead && where ? it.text.slice(where.length).replace(/^[\s,:-]+/, "") : it.text;
      if (lead && /CLOSED/.test(lead.head)) detail = detail.replace(/^closed\b[\s,:-]*/i, "");
      const bare = lead && !detail;           // nothing beyond the heading: "NOTAM 12/001 · until ..."
      if (bare) detail = it.id ? `NOTAM ${it.id}` : "see NOTAM";
      txt(box, `${[it.cached ? `Cached${typeof it.cached === "number" ? ` ${ageText(it.cached)}` : ""}` : "", it.active ? "" : "upcoming"].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase())}${it.cached || !it.active ? ": " : ""}${fit(detail, 100)}${it.id && !bare ? ` (${it.id})` : ""}${it.sub ? ` · ${it.sub}` : ""} · ${timeText(it)}`, 12, "semi", sevColor(it.sev), 2);
    }
    if (cat === "tfr" && ctx.tfr.unmappedIds && ctx.tfr.unmappedIds.length) txt(box, `Unmapped: ${ctx.tfr.unmappedIds.slice(0, 4).join(", ")}${ctx.tfr.unmappedIds.length > 4 ? " …" : ""}`, 9, "", COL.orange);
    if (cat === "tfr" && ctx.tfr.farIds && ctx.tfr.farIds.length) txt(box, `Far by state center (not mapped, not verified): ${ctx.tfr.farIds.slice(0, 4).join(", ")}${ctx.tfr.farIds.length > 4 ? " …" : ""}`, 9, "", COL.label);
    w.addSpacer(4);
  }
  // Other NOTAMs: significant ones (procedures, airspace, parachute jumps ...) are listed by name
  const other = ctx.items.filter((i) => i.cat === "other");
  const sig = other.filter((o) => o.sev !== "info");
  // The most important of them in a box of its own under the TFR result (review of #155; owner, 20
  // Dec 2026: it had been two small lines that ran into raw coordinates and cut off the schedule).
  // An airspace notice of the usual shape leads with what, where, altitude and schedule; anything
  // else keeps its own words, with when it ends and its number. Three text lines when few boxes
  // above have details, two when the widget is full.
  if (sig.length) {
    const it = sig[0], more = sig.length > 1 ? `+${sig.length - 1} more` : "";
    const busy = ["rwy", "twy", "lgt", "fuel", "nav"].filter((c) => ctx.items.some((i) => i.cat === c)).length >= 3;
    const outer = w.addStack();
    outer.setPadding(5, 9, 5, 9);
    outer.cornerRadius = 9;
    outer.backgroundColor = it.sev === "red" ? COL.redBg : COL.orangeBg;
    const box = outer.addStack();
    box.layoutVertically();
    outer.addSpacer();
    const top = box.addStack();
    const f = it.head === "AIRSPACE" && !it.badDates && !it.unverified && !it.cached ? airspaceFields(it.text) : null;
    const head = it.head ? it.head.toLowerCase().replace(/^./, (c) => c.toUpperCase()) : "Other";
    txt(top, f ? `${f.what} · ${f.where}` : head, 11, "bold", sevColor(it.sev));
    top.addSpacer();
    if (more) txt(top, more, 10, "", COL.label);
    // When it ends (or starts), without "scheduled: verify active times" where the schedule itself is shown
    const when = timeText(f && f.sched ? { ...it, daily: false } : it);
    const tail = `${when}${it.id ? ` (${it.id})` : ""}`;
    txt(box, f ? `${[f.alt, f.sched, tail].filter(Boolean).join(" · ")}` : `${it.cached ? "Cached: " : ""}${procText(it)} · ${tail}`, 10, "semi", sevColor(it.sev), f ? 2 : busy ? 2 : 3);
    w.addSpacer(4);
  }
  w.addSpacer();
  const ref = other.length - sig.length;
  if (ref > 0) txt(w, `+${ref} other NOTAM${ref > 1 ? "s" : ""} (reference)`, 10, "", COL.label);
  else if (!sig.length && srcOk(ctx.notam)) txt(w, "No other NOTAMs found", 10, "", COL.label);
  footer(w, ctx, 9, true);
}

function build(ctx) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [COL.bg1, COL.bg2];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60000);
  w.url = "https://notams.aim.faa.gov/notamSearch/";
  const size = widgetSize();
  if (size === "large") buildLarge(w, ctx);
  else if (size === "medium") buildMedium(w, ctx);
  else buildSmall(w, ctx);
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = COL.bg1;
  txt(w, `📋 ${LABEL} NOTAMs`, 12, "bold", COL.label);
  w.addSpacer(8);
  txt(w, `⚠️ ${msg}`, 12, "", COL.orange, 4);
  w.addSpacer();
  txt(w, ADVISORY, 9, "", COL.label, 2);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60000);
  return w;
}

// ---------- Run ----------
//@include {"file": "core/timing.js"}
let widget;
try {
  // Airport choice and position, inside the run budget (each step gives up rather than hold up the widget)
  await withTimeout(resolveNearestAirport(), Math.max(1, remainingS() - 14)).catch((e) => {
    console.log(`Nearest: ${e}`);
    if (NEAREST) { NEAREST_NOTE = "Airport search timed out: showing TDW"; STATION = TDW.station; LABEL = "TDW"; }
  });
  SEARCH_DONE = true;                 // a lookup that finishes after this changes nothing
  timeStep("nearest");
  const ap0 = STATION;
  // One fixed airport for the rest of the run: code, label and position (null if unproven)
  const found = await withTimeout(loadPosition(ap0), Math.max(1, remainingS() - 12)).catch((e) => { console.log(`Airport: ${e}`); return null; });
  const pos = found ? { lat: found.lat, lon: found.lon } : { lat: null, lon: null };
  timeStep("airport");
  const AP = Object.freeze({ id: ap0, label: LABEL, ...pos, fallback: !!NEAREST_NOTE });
  const now = Date.now();
  // NOTAMs and TFRs at the same time; each keeps its own state, so one failing never hides the other
  const [notam, tfr] = await Promise.all([
    fetchNotams(AP).catch((e) => ({ state: "unavailable", list: [], t: null, why: String(e) })),
    fetchTfrs(now, AP).catch((e) => { console.log(`TFRs: ${e}`); return { state: "unavailable", items: [], t: null }; }),
  ]);
  timeStep("NOTAMs+TFRs");
  const items = sortItems([...notamItems(notam.list, now), ...tfr.items]);
  widget = build({ items, notam, tfr, ap: AP, note: NEAREST_NOTE });   // note fixed now too
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget(e.message || "No data");
}

timeStep("draw");
logTiming("TDW NOTAM");
if (config.runsInWidget) {
  Script.setWidget(widget);
} else if (widgetSize() === "large") {
  await widget.presentLarge();
} else if (widgetSize() === "medium") {
  await widget.presentMedium();
} else {
  await widget.presentSmall();
}
Script.complete();
