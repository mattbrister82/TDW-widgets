// TDW Perf — SR22T takeoff and landing distance widget for Scriptable
// Uses the latest METAR and the SR22T AFM performance tables (Section 5) to work out the
// takeoff and landing distance on every runway end, picks the best runway for
// the wind, and shows how much of each runway you'd need with a safety factor.
// Source: Cirrus SR22T AFM P/N 44767-001, Revision 1 (15 Jan 2025). The aircraft: 2025 SR22T
// G7, 3,600 lb max gross, TSIO-550-K, air conditioning installed. Temporary revisions and
// Section 9 supplements were not available when this was checked: check yours.
//
// Parameter field: airport code and/or weight, e.g. "KAPA 3200", "3200", "LBB".
// Blank = Tradewind (TDW) at 3,600 lb. Large widget shows everything; medium
// and small show the best runway.
//
// Scope: normal, ice-free takeoff (flaps 50%) and landing (flaps 100%, or 50% with FLAP50).
// The AFM's flaps-up and ice-accumulation landing data aren't used, and nothing here can tell
// whether the airplane is free of ice. Green means only that the factored distance fits the
// runway distance under the stated assumptions: never that a runway is safe or approved.
// ADVISORY ONLY. Always confirm with the AFM before flight.

//@include {"file": "core/airport.js"}


//@include {"file": "widgets/perf/settings.js"}
//@include {"file": "widgets/perf/afm-tables.js"}
//@include {"file": "widgets/perf/runway.js"}
//@include {"file": "widgets/perf/weather.js"}
//@include {"file": "widgets/perf/performance.js"}
// ---------- Widget ----------
const COL = {
  bg1: new Color("#1E293B"), bg2: new Color("#0F172A"), card: new Color("#FFFFFF", 0.08),
  label: new Color("#94A3B8"), text: new Color("#E2E8F0"), white: Color.white(),
  metar: new Color("#FFFFFF", 0.82),   // the METAR time in the header (owner, 17 Dec 2026: every widget's title bright white, every METAR time line the same 82% white)
  green: new Color("#34C759"), greenT: new Color("#B9F5C9"), orange: new Color("#F59E0B"),
  orangeT: new Color("#FBBF77"), red: new Color("#EF4444"), redT: new Color("#F87171"),
};
// capped = the numbers carry a reservation: never shown green, at best orange. Reasons: backup
// weather (any distance, KAMA for KTDW too), cached weather, a newer report skipped as incomplete,
// a report over an hour old, rain or snow reported (wxCaution, perf/weather.js),
// wet pavement with dry data, takeoff weight between the tables (estimate), runway data that isn't a
// checked built-in record (feed or Airport Directory data: no verified declared distances), an
// approximate field elevation, runways not compared, approximate heading or unknown slope.
// Built-in records (KNOWN_AIRPORTS) were checked against FAA data; with no declared distances
// published, runway length is used (AIM 4-3-6) and LDA is runway length less a displaced threshold.
let CAP_ALL = false;
let WX_NM = null; // distance to the weather station when it's another airport
const wxNm = () => (WX_NM !== null ? `${Math.round(WX_NM)} nm` : "dist?");
let WEIGHT_USED = DEFAULT_WEIGHT_LB;
const rwyVerified = () => !!SITE.known && !SITE.known.offline && !SITE.knownUnchecked;
const capOf = (e) => CAP_ALL || (WET && e && e.paved) || !rwyVerified() || !!SITE.dataOld || !!SITE.elevApprox ||
  WT_INTERP(WEIGHT_USED) || !!(SITE.notCompared && SITE.notCompared.length) ||
  (e && (e.hdgApprox || !e.slopeKnown)) ||   // runway geometry incomplete
  !!(e && e.obsTight);                       // ROLL: the 50 ft takeoff distance is tight or doesn't fit
const pctColor = (p, capped) => (p > 100 ? COL.redT : p >= CAUTION_PCT || capped ? COL.orangeT : COL.greenT);
const barColor = (p, capped) => (p > 100 ? COL.red : p >= CAUTION_PCT || capped ? COL.orange : COL.green);
// Distances and percentages rounded UP (never shown shorter than calculated)
const ft = (v) => (Number.isFinite(v) ? `${Math.ceil(v - 1e-9).toLocaleString("en-US")}′` : "—");
const pctText = (p) => (Number.isFinite(p) ? `${Math.ceil(p - 1e-9)}%` : "N/A");
// Runway left over after the needed distance, or how much is missing
const ftDown = (v) => `${Math.floor(v + 1e-9).toLocaleString("en-US")}′`;
// Runway left (rounded down) or short (rounded up): never shown better than calculated
const leftText = (len, need) => (!Number.isFinite(need) ? "" : len - need >= 0 ? `${ftDown(len - need)} left` : `${ft(need - len)} short`);

function txt(stack, str, size, weight, color) {
  const t = stack.addText(str);
  t.font = weight === "heavy" ? Font.heavySystemFont(size)
         : weight === "bold" ? Font.boldSystemFont(size)
         : weight === "semi" ? Font.semiboldSystemFont(size)
         : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

function widgetSize() {
  const fam = config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE;
  return ["large", "extraLarge"].includes(fam) ? "large" : fam === "medium" ? "medium" : "small";
}

// A bar: solid = ground roll, mid = rest of total over 50 ft, faint = safety margin.
// h: bar height (large 10, medium 8)
function bar(stack, r, len, width, h = 10) {
  const b = stack.addStack();
  b.size = new Size(width, h);
  b.cornerRadius = 4;
  b.backgroundColor = COL.card;
  const c = barColor(r.pct, r.capped);
  const seg = (frac, alpha) => {
    const w = Math.max(0, Math.min(width, frac * width));
    if (w < 1) return 0;
    const s = b.addStack();
    s.size = new Size(w, h);
    s.backgroundColor = new Color(c.hex, alpha);
    return w;
  };
  let used = 0;
  used += seg(r.roll / len, 1);
  if (r.basis !== "roll") used += seg(Math.min(r.total / len, 1) - used / width, 0.55);
  seg(Math.min(r.need / len, 1) - used / width, 0.25);
  b.addSpacer();
}

function windText(e) {
  if (e.w.vrb) return `VRB TW/XW≤${Math.ceil(e.w.gxw - 1e-9)}`; // full wind possible from any side
  // Never shown better than the value checked: tailwind and crosswind rounded up, headwind down
  const up = (v) => Math.ceil((v || 0) - 1e-9);
  const hw = e.w.tw > 0 ? `TW ${up(e.w.tw)}` : `HW ${Math.floor(e.w.hw + 1e-9)}`;
  const xw = up(e.w.xw), gx = up(e.w.gx1), rx = up(e.w.rxw);
  // "≤22": crosswind up to 22 kt somewhere in a variable wind range
  return `${hw} · XW ${xw}${xw ? e.w.side : ""}${gx > xw ? " G" + gx : ""}${rx > Math.max(xw, gx) ? " ≤" + rx : ""}`;
}

function header(w, ctx, size) {
  const h = w.addStack();
  h.centerAlignContent();
  const wt = size === "medium" ? ` · ${ctx.weight.toLocaleString("en-US")} lb${ctx.defaultWeight ? " (assumed)" : ""}` : "";
  // Medium (layout C): the best runway in the header, so the card has room for the two bars
  const rw = size === "medium" && ctx.ev && ctx.ev.best && !ctx.block ? ` · Rwy ${rwyTagged(ctx.ev.best)}` : "";
  const title = txt(h, `✈️ SR22T · ${LABEL}${rw}${wt}`, size === "small" ? 12 : 14, "bold", ctx.weight > 3600 && wt ? COL.redT : COL.white);
  title.minimumScaleFactor = 0.8;
  h.addSpacer();
  // Small and medium: the report's flight category as a pill (owner, 21 Dec 2026); large has its box
  if (size !== "large" && ctx.m) {
    const fx = perfWx(ctx.m), p = h.addStack();
    p.setPadding(1, 5, 1, 5);
    p.cornerRadius = 5;
    p.backgroundColor = new Color(CAT_BG[fx.cat]);
    txt(p, fx.cat === "UNK" ? "N/A" : fx.cat, size === "small" ? 9 : 10, "heavy", COL.white);
    h.addSpacer(size === "small" ? 0 : 5);
  }
  // "AMA METAR 10:12 PM" (airport named when it's not this one), "⚠️ Cached AMA METAR …" offline
  // Another airport's weather (owner, 15 Dec 2026: one wording everywhere, no "est."): "AMA METAR …"
  const src = ctx.m._source !== STATION ? `${shortId(ctx.m._source)} ` : "";
  // Large: the times' zone after it (owner, 15 Dec 2026: moved up from the footer's grey line)
  const zh = new DateFormatter(); zh.dateFormat = "zzz";
  // Large, another airport's weather: its distance with the age, as TDW Large shows it ("(29m, 6 nm)";
  // owner, 19 Dec 2026: it had been a line of its own at the bottom, "WX from AMA, 6 nm")
  // Medium too (owner, 26 Dec 2026, D6), without the word "METAR" so the line is no longer than before
  const nm = src ? `, ${wxNm()}` : "", what = size === "medium" && src ? "" : "METAR ";
  // Over an hour old: ⚠️ and amber, as TDW Runway and TAF show it (owner, 21 Dec 2026)
  const old = ctx.old;
  if (size !== "small") txt(h, `${ctx.stale ? "⚠️ Cached " : old ? "⚠️ " : ""}${src}${what}${clock(ctx.m)} (${ageText(ctx.m)}${nm})${size === "large" ? ` · ${zh.string(new Date())}` : ""}`, 10, "", ctx.stale || src || old ? COL.orangeT : COL.metar);
}

// Flight-category colours, as TDW Large and TAF draw them
const CAT_BG = { VFR: "#22A447", MVFR: "#2F6FEB", IFR: "#E0352B", LIFR: "#C2339A", UNK: "#475569" };
function chips(w, ctx) {
  const row = w.addStack();
  // Five chips: flight category, weight, temp, wind, DA (pressure altitude is in the footer). Each fits
  // its text and all are CHIP_H tall, with flexible spaces between them, so the row reaches both edges
  // (owner, 22 Dec 2026, option A). Equal widths (#162 to #164) were too narrow for "Weight (asm)" and
  // a gusty wind: iOS shrank or cut the text, and the boxes then differed in height too.
  const CHIP_H = 38;
  const fx = perfWx(ctx.m);
  const catLabel = `${fx.sky} ${fx.vis.replace(" SM", "SM")}`;
  let n = 0;
  const chip = (label, value, color, bg = null, labelColor = null) => {
    if (n++ > 0) row.addSpacer();
    // On a narrow phone, or with a long wind (200@14G24 120V240), text may shrink before anything is
    // cut off: 75%, the wind's value 60%; the box keeps its height
    const c = row.addStack();
    c.size = new Size(0, CHIP_H);   // 0: as wide as its text
    c.centerAlignContent();
    c.setPadding(4, 6, 4, 6);
    c.cornerRadius = 9;
    c.backgroundColor = bg || COL.card;
    const inner = c.addStack();
    inner.layoutVertically();
    const l = txt(inner, label, 10, "", labelColor || COL.label);
    l.minimumScaleFactor = 0.75;
    const v = txt(inner, value, 12, bg ? "heavy" : "semi", color || COL.white);
    v.minimumScaleFactor = label === "Wind" ? 0.6 : 0.75;
  };
  // The report's flight category first, in its colour (owner, 21 Dec 2026, option A): the ceiling and
  // visibility above it. N/A (grey) when the report lacks one of them; never green then.
  chip(catLabel, fx.cat === "UNK" ? "N/A" : fx.cat, COL.white, new Color(CAT_BG[fx.cat]), new Color("#FFFFFF", 0.85));
  const wt = ctx.weight;
  chip(ctx.defaultWeight ? "Wt (asm)" : "Wt", `${wt.toLocaleString("en-US")} lb`, wt > 3600 ? COL.redT : COL.white);
  chip("Temp", `${Math.round(ctx.ev.t)}°C`);
  const spd = Number(ctx.m.wspd) || 0;
  const wdir = ctx.m.wdir === "VRB" || isNaN(Number(ctx.m.wdir)) ? "VRB" : String(Number(ctx.m.wdir)).padStart(3, "0");
  chip("Wind", spd === 0 ? "Calm" : `${wdir}@${spd}${ctx.m.wgst ? "G" + ctx.m.wgst : ""}${rangeText(ctx.m)}`);
  // Density altitude: supplemental only (the tables use pressure altitude and OAT). "~" = estimated:
  // backup or cached weather, approximate field elevation, or no dewpoint (no humidity correction)
  const daApprox = SITE.elevApprox || ctx.m._source !== STATION || ctx.stale || num(ctx.m.dewp) === null;
  // Rounded to 10 ft for display, as TDW Runway and Large show it (an estimate, never to the foot)
  const da = Number.isFinite(ctx.ev.da) ? Math.round(ctx.ev.da / 10) * 10 : ctx.ev.da;
  chip("DA", Number.isFinite(da) ? `${daApprox ? "≈" : ""}${ft(da)}` : "—", Number.isFinite(da) && da >= 6000 ? COL.orangeT : COL.white);
}

// Why no runway qualifies (shown on every size): tailwind limit, crosswind, grass only, or distance.
// more: more about the runway shown, said right after its own reasons
function whyNone(ev, more = "") {
  // Every reason that rules out the candidate ends (paved ones while any exist): the runway shown first,
  // then the others' (PERF-014: together, "TW > 10 kt" had stood beside a runway with a headwind), e.g.
  // "NO RUNWAY · too short · other ends: TW > 10 kt (AFM limit) · too short"
  const cands = ev.ends.filter((x) => x.paved).length ? ev.ends.filter((x) => x.paved) : ev.ends;
  const own = reasons(cands.filter((x) => x === ev.best)), rest = reasons(cands.filter((x) => x !== ev.best));
  if (ev.grassFits) return `NO PAVED RUNWAY FITS${more}`;
  if (ev.wetOnly) return `WET: DRY DATA, REFERENCE ONLY${more}`;
  return `${own.length || rest.length ? `NO RUNWAY${own.length ? ` · ${own.join(" · ")}` : ""}` : "NO RUNWAY QUALIFIES"}${more}${rest.length ? ` · other ends: ${rest.join(" · ")}` : ""}`;
}
function reasons(cands) {
  const why = [];
  if (cands.some((x) => !x.twOk)) why.push(`TW > ${TW_LIMIT_KT} kt (AFM limit)`);
  if (cands.some((x) => !x.xwOk)) why.push(`XW > ${XW_LIMIT_KT} kt (demo, planning)`);
  if (cands.some((x) => x.distErr)) why.push("declared distance error");
  if (cands.some((x) => x.invalid && !x.distErr)) why.push("calculation error");
  if (cands.some((x) => !x.noData && !x.invalid && !x.fits)) why.push("too short");
  if (cands.some((x) => x.wetRef)) why.push("wet pavement: no AFM data");
  if (cands.some((x) => x.noData)) why.push("no AFM data");
  return why;
}

// What makes the best runway's distances uncertain (null when nothing does)
// (owner, 16 Dec 2026: the runway data's source and check are said on the footer's grey line, rwyNote;
// only an FAA declared-distance conflict stays here)
function rwyDoubt(e) {
  return e && e.declSrc === "fix" ? "FAA decl. dist conflict: shorter planning distances used" : null;
}
// Such an end's distances are worked out here from figures that contradict each other: named as planning
// distances, never as the FAA's (S5-F03, 27 Dec 2026)
const planned = (e) => (e && e.declSrc === "fix" ? "plan " : "");
// Where the runway data comes from when it isn't a checked built-in record, for the grey line
function rwyNote() {
  if (!SITE.known) return "rwy data approx (no slope or displaced thresholds)";
  if (rwyVerified()) return "";
  return !SITE.known.offline ? "rwy record not checked recently"
    : SITE.known.source === "faa" ? `rwy data FAA${SITE.known.faaCycle ? ` ${SITE.known.faaCycle}` : ""}` : "rwy data Airport Directory";   // (owner, 16 Dec 2026: no "not checked")
}

function bestCard(w, ctx, compact) {
  const e = ctx.ev.best;
  const card = w.addStack();
  card.layoutVertically();
  card.setPadding(8, 10, 8, 10);
  card.cornerRadius = 12;
  // Red too when ROLL mode's 50 ft takeoff distance doesn't fit (review of #164, PERF-003)
  const tone = ctx.ev.wetOnly ? COL.orange : !ctx.ev.anyUsable || e.worst > 100 || !e.xwOk || obsWarn(e.to) ? COL.red : e.worst >= CAUTION_PCT || capOf(e) ? COL.orange : COL.green;
  card.backgroundColor = new Color(tone.hex, 0.14);

  // Medium (layout C): no top row (runway in the header, wind on the note line), so both bars fit
  const top = compact ? null : card.addStack();
  if (top) {
  top.centerAlignContent();
  txt(top, `Rwy ${rwyTagged(e)}`, 17, "heavy", COL.white);
  // No usable runway: say why (distance, or gust crosswind over XW_LIMIT_KT)
  const note = !ctx.ev.anyUsable ? `  ${whyNone(ctx.ev)}`
    // "best for wind" only when it is the end most into the wind; else what it was picked for
    // Calm or variable wind (owner, 14 Dec 2026): no end is better for the wind, so that's what it says
    // ROLL mode with no runway that fits the 50 ft distance too: only that (D3)
    : `  ${obsWarn(e.to) ? "ground roll only" : num(ctx.m.wspd) === 0 ? "calm wind" : String(ctx.m.wdir).toUpperCase() === "VRB" ? "variable wind"
      : ctx.ev.differs ? (ctx.ev.differs.margin ? "most margin" : "best usable") : "best for wind"}${e.worst >= CAUTION_PCT ? " · tight" : ""}`;
  const nt = txt(top, note, 10, "", pctColor(ctx.ev.anyUsable && !obsWarn(e.to) ? e.worst : 101));
  if (!ctx.ev.anyUsable) nt.lineLimit = 2;   // every end's reasons: wraps rather than cut off
  top.addSpacer();
  const slope = e.slopeKnown && Math.abs(e.slope) >= 0.2 ? (e.slope > 0 ? " · uphill" : " · downhill") : "";
  // TORA / TODA / LDA named (TODA only when it differs from TORA); one figure only when all equal
  const dist = (planned(e) ? "Planning " : "") + (e.lda !== e.tora || e.toda !== e.tora
    ? `TORA ${ft(e.tora)}${e.toda !== e.tora ? ` · TODA ${ft(e.toda)}` : ""} · LDA ${ft(e.lda)}` : `TORA/LDA ${ft(e.tora)}`);
  // On their own line under the runway name (review, 14 Dec 2026: beside it they were cut off), with
  // the doubts about them right below
  card.addSpacer(2);
  txt(card, `${dist}${surfNote(e)} · ${windText(e)}${slope}`, 11, "", e.xwOk ? COL.text : COL.redT);
  // Doubts about the runway distances just shown, said right under them in orange (owner, 13 Dec
  // 2026, option A); the footer notes still say them too
  const doubt = rwyDoubt(e);
  if (doubt) { card.addSpacer(2); const d = txt(card, `⚠️ ${doubt}`, 10, "semi", COL.orange); d.lineLimit = 1; d.minimumScaleFactor = 0.7; }
  card.addSpacer(6);
  }

  // Bar width: what fits this device's widget (barWidth, perf/settings.js)
  const sw = (typeof Device !== "undefined" && Device.screenSize) ? Device.screenSize().width : 430;
  const pad = typeof Device !== "undefined" && Device.isPad && Device.isPad();
  const width = barWidth(sw, pad, compact);
  const cap = capOf(e) || !ctx.ev.anyUsable; // a non-qualifying runway's numbers are never green
  // alt: the other landing flap setting's result, beside this one's
  const line = (icon, name, r, len, detail, left = "", alt = null) => {
    const l = card.addStack();
    l.centerAlignContent();
    txt(l, `${icon} ${name}`, 11, "semi", COL.white);
    l.addSpacer();
    if (alt) txt(l, `${alt.name} ${pctText(alt.pct)}   `, 11, "", alt.pct <= 100 ? COL.label : COL.redT);   // grey; red when it doesn't fit or isn't known
    txt(l, pctText(r.pct), 12, "bold", pctColor(r.pct, cap));
    card.addSpacer(2);
    {
      bar(card, { ...r, capped: cap }, len, width, compact ? 8 : 10);
      card.addSpacer(compact ? 1 : 2);
      // Detail under the bar, with the runway left (or short) at the bar's right end
      const d = card.addStack();
      d.size = new Size(width, 0);
      txt(d, detail, 10, "", r.pct > 100 ? COL.redT : COL.text);
      if (left) { d.addSpacer(); txt(d, left, 10, "semi", r.pct > 100 ? COL.redT : COL.text); }
      card.addSpacer(compact ? 3 : 4);
    }
  };
  const to = e.to, sf = `× ${SAFETY_FACTOR}`;
  const rollFitsObsNot = to.rollPct <= 100 && to.obsPct > 100;
  if (!compact) {
    // Large: takeoff ground roll, takeoff over 50 ft, landing, each with its own bar
    line("🛫", `Takeoff · ground roll${to.basis === "roll" ? "" : ""}`, { roll: to.roll, total: to.roll, need: to.rollNeed, pct: to.rollPct, basis: "roll" }, e.tora,
      `Roll ${ft(to.roll)} ${sf} = ${ft(to.rollNeed)}`, leftText(e.tora, to.rollNeed));
    line("🛫", "Takeoff · over 50′", { roll: to.roll, total: to.total, need: to.obsNeed, pct: to.obsPct, basis: "obs" }, e.tora,
      `Over 50′ ${ft(to.total)} ${sf} = ${ft(to.obsNeed)}`, leftText(e.tora, to.obsNeed));
    // The other flap setting's result on the landing line, and no bar legend (owner, 23 Dec 2026: with two
    // alerts the widget was too tall for the iPhone, and iOS shrank this card's text)
    line("🛬", `Landing · 50′ · flaps ${LDG_FLAPS}%`, e.ldg, e.lda, `Roll ${ft(e.ldg.roll)} · 50′ ${ft(e.ldg.total)} ${sf} = ${ft(e.ldg.need)}`, leftText(e.lda, e.ldg.need),
      { name: `F${LDG_FLAPS === 50 ? 100 : 50}`, pct: e.ldgAlt.pct });
    if (rollFitsObsNot) {
      txt(card, "Ground roll fits, but the factored 50′ takeoff distance exceeds the runway.", 10, "semi", COL.redT);
    } else if (e.obsNote) {
      txt(card, `⚠️ ${e.obsNote}`, 10, "", COL.orangeT);
    }
    return;
  }
  // Medium: takeoff (on the planning basis) and landing, then the most important note
  // The limiting takeoff distance: over 50 ft or the ground roll, whichever takes more of TORA
  // Medium (layout C): each check with its bar, the distance it needs out of the runway distance it's
  // judged against (TORA or LDA, named), and what's left or short
  const lim = to.limit === "obs";
  const toLen = e.tora;   // both takeoff distances against TORA (PERF-002)
  line("🛫", `${lim ? "Takeoff · over 50′" : "Takeoff · ground roll"} · A/C ${AC_ON ? "on" : "off"}`, { ...to, basis: lim ? "obs" : "roll" }, toLen,
    `${lim ? `Over 50′ ${ft(to.total)}` : `Roll ${ft(to.roll)}`} ×${SAFETY_FACTOR} = ${ft(to.need)} of ${planned(e)}TORA ${ft(toLen)}`, leftText(toLen, to.need));
  // The landing tables are for 3,600 lb only: said when a lower weight is entered (owner, 26 Dec 2026, D5)
  line("🛬", `${ctx.weight < 3600 ? "LDG 3,600 lb" : "Landing"} · flaps ${LDG_FLAPS}% · ice-free · advisory`, e.ldg, e.lda,
    `From 50′ ${ft(e.ldg.total)} ×${SAFETY_FACTOR} = ${ft(e.ldg.need)} of ${planned(e)}LDA ${ft(e.lda)}`, leftText(e.lda, e.ldg.need));
  // Note line: wind first (as the large card's top row gives it), then the most important note
  const slopeM = e.slopeKnown && Math.abs(e.slope) >= 0.2 ? (e.slope > 0 ? " · uphill" : " · downhill") : "";
  const dn = dataNote();
  const wind = `${windText(e)}${surfNote(e)}${slopeM}`;
  const notes = keyNotes(ctx);
  if (!ctx.ev.anyUsable) txt(card, `⚠️ ${whyNone(ctx.ev, `${obsWarn(to) ? ` · 50′ TO ${pctText(to.obsPct)}` : ""} · ${wind}`)}`, 10, "semi", COL.redT).lineLimit = 2;   // never cut: room left by the top row
  else if (!e.xwOk) txt(card, `⚠️ ${wind} · XW > ${XW_LIMIT_KT} kt`, 10, "semi", COL.redT);
  else if (to.basis === "roll" && to.obsPct > 100) txt(card, `⚠️ Ground roll only · 50′ takeoff ${pctText(to.obsPct)}, doesn't fit · ${wind}`, 10, "semi", COL.redT);
  else if (notes.length) txt(card, `${wind} · ⚠️ ${notes.slice(0, 3).join(" · ")}${notes.length > 3 ? ` · +${notes.length - 3} more` : ""}`, 10, "semi", COL.orangeT);
  else if (ctx.ev.differs) txt(card, `${wind} · ${ctx.ev.differs.text}`, 10, "", ctx.ev.differs.warn ? COL.orangeT : COL.label);
  else txt(card, `${wind} · landing flaps ${LDG_FLAPS === 50 ? 100 : 50}%: ${pctText(e.ldgAlt.pct)}`, 10, "", COL.label);
  // On its own line, so no other note can push it out
  if (dn) txt(card, `⚠️ ${dn}`, 10, "semi", COL.orangeT);
}

// Short warnings for the small and medium widgets, most important first
// The small widget's caution line: the key notes, less what its grey line under it already says
// (owner, 21 Dec 2026: "⚠️ WX from AMA · TO 3,200 lb est." was cut off, with AMA and the weight both
// in the grey line too). Another airport's weather is named there in amber, so only the reason this
// airport's own report wasn't used stays here; "cached wx" and "wt assumed" are said there too.
// First, when the best runway is tight (a calculation at or above CAUTION_PCT): what's left on the
// tighter of takeoff and landing, and a runway with clearly more margin (owner, 21 Dec 2026, option B:
// 23 showed landing 100% with no sign that 10 ft were left, or that 17 was at 69%), e.g.
// "LDG 10′ left · 17: 69%". The large widget shows both in full.
function tightNotes(ctx) {
  const e = ctx.ev && ctx.ev.best;
  if (!e || !ctx.ev.anyUsable || !(e.worst >= CAUTION_PCT)) return [];
  const ldg = e.ldg.pct >= e.to.pct;
  const left = ldg ? leftText(e.lda, e.ldg.need) : leftText(e.tora, e.to.need);
  const a = ctx.ev.margin;
  return [left ? `${ldg ? "LDG" : "TO"} ${left}` : "", a ? `${a.id}: ${pctText(a.worst)}` : ""].filter(Boolean);
}
function smallNotes(ctx) {
  const why = ctx.ownWhy && ctx.m._source !== STATION ? `${shortId(STATION)} ${ctx.ownWhy.replace(/^\d{1,2}:\d{2}\s?[AP]M: /, "")}` : null;
  // Rain or snow with dry-runway numbers comes first, so a tight runway's notes never push it into "+N more"
  const dry = dryNote(ctx);
  // Then why the runway most into the wind was passed over, so both always show (review of #196, PERF-003)
  const first = [dry, passedOver(ctx)].filter(Boolean);
  return [...first, ...tightNotes(ctx), ...keyNotes(ctx).filter((t) => !first.includes(t))].flatMap((t) => (/^WX from /.test(t) ? (why ? [why] : []) : t === "cached wx" || t === "wt assumed" || t === "rwy data approx" ? [] : [t]));
}
// Rain, snow or other precipitation in the report used: the AFM distances are for a dry runway (owner,
// 22 Dec 2026: snow at AMA with nothing said). The numbers don't change; with WET its own note says it.
function dryNote(ctx) {
  const p = WET ? [] : precipIn(ctx.m);
  return p.length ? `${p.join("/")}: dry-rwy data` : "";
}
// The airport data itself: an old or unknown FAA cycle (D9), and runways left out because their record can't
// be used (PERF-013). Said on every size, whatever else the widget has to say (owner, 26 Dec 2026)
function dataNote() {
  const k = SITE.known;
  const old = !SITE.dataOld ? "" : k && k.source === "faa" ? (Number.isFinite(faaEffectiveMs(k.faaCycle)) ? `FAA data old (${k.faaCycle})` : "FAA data undated") : "airport data old/undated";
  return [old, SITE.rwyPartial ? "some rwy records unusable" : ""].filter(Boolean).join(" · ");
}
// ROLL mode: the runway most into the wind fits on the ground roll only, so one that fits completely was
// picked, perhaps with a tailwind: "17: 50′ doesn't fit" (large says it in full)
const passedOver = (ctx) => (ctx.ev.differs && ctx.ev.differs.short) || "";
function keyNotes(ctx) {
  const b = ctx.ev.best, n = [];
  const dry = dryNote(ctx);
  if (dry) n.push(dry);
  if (passedOver(ctx)) n.push(passedOver(ctx));
  if (b && b.obsTight && !obsWarn(b.to)) n.push(`50′ TO ${pctText(b.to.obsPct)}`);   // ROLL: the 50 ft distance is tight
  if (b && b.to.basis === "obs" && b.to.limit === "roll") n.push(`roll ${pctText(b.to.rollPct)} of TORA`);   // TORA limits, not TODA
  const de = ctx.ev.ends.filter((e) => e.distErr);
  if (de.length) n.push(`rwy ${de.map((e) => e.id).join(",")} decl. dist error`);       // rejected, never repaired
  if (b && b.declSrc === "fix") n.push("FAA data conflict");                            // shorter distance used
  if (ctx.m._source !== STATION) n.push(`WX from ${shortId(ctx.m._source)}${ctx.ownWhy ? ` (${shortId(STATION)} ${ctx.ownWhy.replace(/^\d{1,2}:\d{2}\s?[AP]M: /, "")})` : ""}`);
  if (ctx.stale) n.push("cached wx");
  if (ctx.newer) n.push("newer METAR incomplete");
  if (WT_INTERP(ctx.weight)) n.push(`TO ${ctx.weight.toLocaleString("en-US")} lb est.`);
  if (ctx.weight < 2900) n.push("2,900 lb TO table");
  if (ctx.ev.pa < 0) n.push("PA<SL: SL row");
  if (WET && b && b.paved) n.push("WET: dry data only");
  if (!rwyVerified()) n.push("rwy data approx");
  if (SITE.notCompared && SITE.notCompared.length) n.push(`${SITE.notCompared.join(",")} not evaluated`);
  else if (b && !b.slopeKnown) n.push("slope unknown");
  if (SITE.known && SITE.known.note) n.push(NIGHT && /night/.test(SITE.known.note) ? "NIGHT limits" : SITE.known.note.replace(" (use NIGHT)", ""));
  if (b && b.creditCapped) n.push("credit capped");
  if (ctx.defaultWeight) n.push("wt assumed");
  if (!AC_ON) n.push("A/C off");
  return n;
}

function marginLine(w, ctx) {
  const a = ctx.ev.margin;
  if (!a) return;
  const s = w.addStack();
  s.setPadding(6, 10, 6, 10);
  s.cornerRadius = 10;
  // ROLL mode, when no runway fits completely: this one doesn't either. Red, with its 50 ft percentage
  const only = obsWarn(a.to);
  s.backgroundColor = new Color((only ? COL.red : capOf(a) ? COL.orange : COL.green).hex, 0.12);
  s.centerAlignContent();
  txt(s, `More margin${only ? " (ground roll only)" : ""}: ${rwyName(a)}`, 12, "semi", COL.white);
  txt(s, `  ${only ? `50′ TO ${pctText(a.to.obsPct)} · ` : ""}${ft(a.tora)}${surfNote(a)} · ${windText(a)}`, 10, "", only ? COL.redT : COL.label);
  s.addSpacer();
  txt(s, `${pctText(a.to.pct)} · ${pctText(a.ldg.pct)}`, 12, "bold", only ? COL.redT : pctColor(a.worst, capOf(a)));
}

function otherEnds(w, ctx, max) {
  const all = ctx.ev.ends.filter((e) => e !== ctx.ev.best && e !== ctx.ev.margin).sort((a, b) => a.worst - b.worst);
  const others = all.slice(0, max);
  if (!others.length) return;
  const hd = w.addStack();
  txt(hd, `Other ends${all.length > others.length ? ` (+${all.length - others.length} more)` : ""}`, 10, "", COL.label);
  hd.addSpacer();
  const marks = [];
  if (others.some((e) => e.surf === "grass")) marks.push("🌱 grass");
  if (others.some((e) => e.surf === "unknown")) marks.push("? surface unknown");
  if (ROLL_ONLY && others.some((e) => e.to.basis === "obs")) marks.push("ᵒ over 50′");
  const legend = marks.length ? `  (${marks.join(", ")})` : "";
  txt(hd, `TO · LDG${legend}`, 10, "", COL.label);
  for (const e of others) {
    w.addSpacer(2);
    const r = w.addStack();
    const lenNote = e.lda !== e.tora ? ` (${planned(e)}LDA ${ft(e.lda)})` : "";
    txt(r, `${rwyTagged(e)} · ${ft(e.tora)}${lenNote}`, 11, "", COL.text);
    r.addSpacer();
    const lim = !e.twOk ? ` TW>${TW_LIMIT_KT}` : !e.xwOk ? ` XW>${XW_LIMIT_KT}` : "";
    txt(r, windText(e) + lim + "   ", 10, "", !e.xwOk || !e.twOk ? COL.redT : e.w.tw > 0 ? COL.orangeT : COL.label);
    if (e.noData) { txt(r, "N/A · no POH data", 11, "semi", COL.label); continue; }
    if (e.invalid) { txt(r, e.distErr ? "decl. dist error" : "calc error", 11, "semi", COL.redT); continue; }
    const capE = capOf(e) || !e.xwOk || !e.twOk || e.wetRef;   // outside a limit: never green
    txt(r, pctText(e.to.pct) + (obsWarn(e.to) ? "⚠️" : e.to.basis === "obs" && ROLL_ONLY ? "ᵒ" : ""), 11, "semi",
      obsWarn(e.to) ? COL.redT : pctColor(e.to.pct, capE));
    txt(r, " · ", 11, "", COL.label);
    txt(r, pctText(e.ldg.pct), 11, "semi", pctColor(e.ldg.pct, capE));
  }
}

function footer(w, ctx) {
  const notes = [];
  if (ctx.weightNote) notes.push(ctx.weightNote);
  notes.push(...ctx.ev.flags);
  const b = ctx.ev.best;
  // An assumed weight is said once, in the weight box ("Wt (asm)"; owner, 21 Dec 2026)
  if (ctx.newer) notes.unshift(`newer ${shortId(ctx.newer._source || ctx.m._source)} METAR ${clock(ctx.newer)} incomplete: ${clock(ctx.m)} used`);
  // Another airport's weather (named in the header): why this airport's own wasn't used
  if (ctx.ownWhy && ctx.m._source !== STATION) notes.unshift(`${shortId(STATION)} ${/^no /.test(ctx.ownWhy) ? `METAR: ${ctx.ownWhy}` : `METAR ${ctx.ownWhy}`}`);
  if (WT_INTERP(ctx.weight)) {
    const r = b && b.toRef;
    // Owner, 15 Dec 2026: short ("TO 3,200 lb est. · TO 3,600 lb @ 56%"); interpolated, not AFM
    notes.unshift(`TO ${ctx.weight.toLocaleString("en-US")} lb est.` +
      (r && Number.isFinite(r.pct) ? ` · TO 3,600 lb @ ${pctText(r.pct)}` : ""));
  }
  if (dryNote(ctx)) notes.unshift(`${precipIn(ctx.m).join("/")} reported: distances are for a dry runway`);
  if (WET) notes.push(b && b.paved ? "DRY DATA ONLY — WET PERFORMANCE UNKNOWN" : "WET grass");
  if (ctx.stale) notes.push("cached wx");
  if (SITE.known && SITE.known.note) notes.push(NIGHT && /night/.test(SITE.known.note) ? "NIGHT limits applied" : SITE.known.note);
  // Whether the runway data is approximate or unchecked (and an FAA declared-distance conflict) is said
  // once, on the grey line below (rwyNote; owner, 16 Dec 2026), not as an alert
  if (dataNote()) notes.unshift(dataNote());
  if (rwyVerified() && b && !b.slopeKnown) notes.push("slope unknown (level used)");
  if (SITE.notCompared && SITE.notCompared.length) {
    const nh = SITE.noHdg || [], mag = SITE.notCompared.filter((x) => !nh.includes(x));
    if (mag.length) notes.push(`rwy ${mag.join(", ")} not evaluated (magnetic heading only)`);
    if (nh.length) notes.push(`rwy ${nh.join(", ")} not evaluated (no heading in FAA data)`);
  }
  // FAA data: where the best end's declared distances come from (owner's rules, 9 Dec 2026)
  // Published: nothing to caution about, so not listed (owner, 15 Dec 2026)
  // Declared distances not (fully) published: not listed (owner, 16 Dec 2026); a conflict is said under the distances
  if (ctx.ev.best && ctx.ev.best.hdgApprox) notes.push("rwy heading approx (from runway number, ±5° assumed)");
  if (ctx.ev.ends.some((e) => e.w.rangeBad)) notes.push("wind range unreadable: any direction assumed");
  if (SITE.elevApprox) notes.push(`field elev ≈${ft(ctx.elevFt)} (ground)`);
  // Owner, 15 Dec 2026 (layout as TDW NOTAM's bottom): full-width lines, each warning on its own
  // amber line (most important first, at most MAX_LINES; the last one starts with the count of the
  // rest, so none is lost), then one grey line of assumptions
  const f = w.addStack();
  f.layoutVertically();
  f.spacing = 1;
  const MAX_LINES = 3;
  const lines = notes.length > MAX_LINES
    ? [...notes.slice(0, MAX_LINES - 1), `+${notes.length - MAX_LINES + 1} more · ${notes[MAX_LINES - 1]}`] : notes;
  for (const t of lines) {
    // Set in a little from the left edge (owner, 15 Dec 2026)
    const row = f.addStack();
    row.addSpacer(6);
    const nt = txt(row, `⚠️ ${t}`, 10, "", COL.orangeT);
    nt.lineLimit = 2;   // wraps rather than cut off
  }
  // Assumptions; the landing tables' weight beside them (owner: "after TO 50′"), lined up under the
  // alerts' ⚠️ (owner, 15 Dec 2026); the time zone is in the header
  // Centered, 9 pt grey, each point starting with a capital, like the other large widgets' bottom
  // lines (owner, 16 Dec 2026)
  // Bottom line: the same distance from the bottom edge in the four large widgets (14 pt) and 4 pt clear of the line above (owner, 21 Dec 2026)
  f.addSpacer(4);
  const ar = f.addStack();
  ar.addSpacer();
  // Both takeoff distances have their own bar above, so the default basis isn't named; ROLL (takeoff
  // judged on the ground roll only) changes the colors and ranking, so it stays said (owner, 15 Dec 2026)
  const cap = (t) => t.replace(/^./, (c) => c.toUpperCase());
  // Pressure altitude: what the AFM tables are entered with (with the temperature), for checking the
  // numbers against the book; here, not in a box (owner, 21 Dec 2026: the box row had no room for
  // the flight category's ceiling and visibility)
  const pa = Number.isFinite(ctx.ev.pa) ? `PA ${ft(ctx.ev.pa)} · ` : "";
  const line = `${pa}${rwyNote() ? `${cap(rwyNote())} · ` : ""}${ROLL_ONLY ? "TO judged on roll · " : ""}${ctx.weight < 3600 ? "LDG 3,600 lb · " : ""}A/C ${AC_ON ? "on" : "off"} · Advisory only`;   // ×1.25 is on every bar's line (owner, 16 Dec 2026)
  const as = txt(ar, line, 9, "", COL.label);
  // One line, shrinking a little if needed (owner, 23 Dec 2026: with a weight entered "Advisory only"
  // dropped to a second line, squeezing the card above); only a much longer one may wrap
  as.lineLimit = [...line].length > 85 ? 2 : 1;
  as.centerAlignText();
  ar.addSpacer();
}

function build(ctx) {
  const size = widgetSize();
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [COL.bg1, COL.bg2];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);
  w.url = `https://aviationweather.gov/data/metar/?ids=${ctx.m._source}`;

  if (ctx.block) { // over max gross or outside the POH tables: no numbers
    header(w, ctx, size);
    w.addSpacer(8);
    txt(w, ctx.block, size === "small" ? 13 : 15, "heavy", COL.redT);
    w.addSpacer(4);
    txt(w, ctx.blockWhy, 10, "", COL.text);
    w.addSpacer();
    txt(w, "Advisory only · normal, ice-free AFM data · use the AFM and official airport data", 9, "", COL.label);
    return w;
  }
  if (!ctx.ev.best) {
    header(w, ctx, size);
    w.addSpacer(8);
    const nd = ctx.ev.ends.length && ctx.ev.ends.every((e) => e.noData);
    txt(w, ctx.ev.allInvalid ? (ctx.ev.ends.some((e) => e.distErr) ? `DECLARED DISTANCE ERROR · no valid runway distances for ${LABEL}` : `CALCULATION ERROR · no valid performance numbers for ${LABEL}`)
      : nd ? `NO AFM DATA · ${LABEL} runways are dirt, gravel or unknown surface` : SITE_TIMED_OUT || OFFLINE_SLOW ? `Airport data for ${LABEL} not loaded in time${SITE_TIMED_OUT ? "" : " (iCloud)"}: try again` : `No runway data for ${LABEL}`, 13, "semi", ctx.ev.allInvalid ? COL.redT : COL.orangeT);
    if (dataNote()) { w.addSpacer(4); txt(w, `⚠️ ${dataNote()}`, 10, "semi", COL.orangeT); }
    w.addSpacer();
    txt(w, "Advisory only · normal, ice-free AFM data · use the AFM and official airport data", 9, "", COL.label);
    return w;
  }

  if (size === "small") {
    const e = ctx.ev.best, sn = smallNotes(ctx);   // worked out once
    header(w, ctx, size);
    w.addSpacer(4);
    txt(w, `Rwy ${rwyTagged(e)}`, 20, "heavy", COL.white);
    txt(w, windText(e) + surfNote(e), 10, "", e.xwOk ? COL.label : COL.redT);
    w.addSpacer(6);
    const row = (name, r) => {
      const s = w.addStack();
      txt(s, name, 12, "semi", COL.text);
      s.addSpacer();
      txt(s, pctText(r.pct), 14, "bold", pctColor(r.pct, capOf(e) || !ctx.ev.anyUsable));
    };
    row("🛫 Takeoff", e.to);
    w.addSpacer(2);
    row(`🛬 Landing F${LDG_FLAPS}`, e.ldg);
    if (!ctx.ev.anyUsable) {
      w.addSpacer(3);
      const t = txt(w, `⚠️ ${whyNone(ctx.ev, obsWarn(e.to) ? ` · 50′ TO ${pctText(e.to.obsPct)}` : "")}`, 10, "semi", COL.redT);
      t.lineLimit = 2;
    } else if (obsWarn(e.to)) {
      w.addSpacer(3);
      txt(w, `⚠️ Ground roll only · 50′ TO ${pctText(e.to.obsPct)}`, 10, "semi", COL.redT);
    } else if (sn.length) {
      w.addSpacer(3);
      const kn = sn;
      txt(w, `⚠️ ${kn.slice(0, 2).join(" · ")}${kn.length > 2 ? ` · +${kn.length - 2} more` : ""}`, 10, "semi", COL.orangeT);
    }
    w.addSpacer();
    // Over an hour old: ⚠️ and amber here too; another airport's: its distance (owner, 26 Dec 2026, D1 and D6)
    const other = ctx.m._source !== STATION;
    const wx = `${ctx.old && !ctx.stale ? "⚠️ " : ""}${other ? shortId(ctx.m._source) + " " : ""}${clock(ctx.m)} (${ageText(ctx.m)}${other ? `, ${wxNm()}` : ""}) · `;
    // The weight is left out of the grey line when the caution line above already gives it
    const shownNotes = ctx.ev.anyUsable && !obsWarn(e.to) ? sn.slice(0, 2) : [];
    const wtSaid = shownNotes.some((t) => /\d lb est\.$/.test(t));
    // Weather source and age, then the assumptions: weight (assumed or entered), A/C, takeoff
    // basis, margin. Two lines allowed so the end is never cut off
    // "A⁠/⁠C" with word joiners, so the line never breaks inside it (it had wrapped as "A/" and "C on")
    // The landing numbers are for 3,600 lb whatever lower weight is entered (D5)
    // Old or partly unusable airport data first: this line is there whatever the caution line says
    const dn = dataNote();
    const line = `${dn ? `⚠️ ${dn} · ` : ""}${ctx.stale ? "⚠️ cached · " : ""}${wx}${wtSaid ? "" : `${ctx.weight.toLocaleString("en-US")} lb${ctx.defaultWeight ? " asm" : ""} · `}${ctx.weight < 3600 ? "LDG 3,600 lb · " : ""}A\u2060/\u2060C ${AC_ON ? "on" : "off"} · ${ROLL_ONLY ? "ROLL" : "TO 50′"} · × ${SAFETY_FACTOR} · ice-free`;
    const bl = txt(w, line, 9, "", ctx.weight > 3600 || ctx.stale || ctx.old || other || dn ? COL.orangeT : COL.label);
    bl.lineLimit = [...line].length > 80 ? 3 : 2;   // the longest (backup and a lower weight) may take a third
    return w;
  }

  header(w, ctx, size);
  w.addSpacer(8);
  if (size === "large") {
    chips(w, ctx);
    w.addSpacer(8);
  }
  bestCard(w, ctx, size === "medium");
  if (size === "large") {
    if (ctx.ev.differs) {
      w.addSpacer(5);
      txt(w, `ⓘ ${ctx.ev.differs.text}`, 10, "", ctx.ev.differs.warn ? COL.orangeT : COL.label);
    }
    w.addSpacer(7);
    marginLine(w, ctx);
    if (ctx.ev.margin) w.addSpacer(7);
    otherEnds(w, ctx, Math.max(1, (ctx.ev.margin ? 1 : 2) - (ctx.ev.differs ? 1 : 0)));   // one row less: room for the bar legend
    w.addSpacer();
    footer(w, ctx);
  } else {
    w.addSpacer();
  }
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = COL.bg1;
  txt(w, `✈️ SR22T · ${LABEL}`, 12, "bold", COL.label);
  w.addSpacer(8);
  const t = txt(w, `⚠️ ${msg}`, 12, "", COL.orangeT);
  t.lineLimit = /3 letters = /.test(msg) ? 6 : 4;   // the hint is longer (S204-D8)
  w.addSpacer();
  txt(w, "Advisory only · normal, ice-free AFM data · use the AFM and official airport data", 9, "", COL.label);
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
  return w;
}

// ---------- Run ----------
//@include {"file": "core/timing.js"}
// Whole run on a time budget (as TDW TAF): every request checks the time left, each step stops
// waiting when its share is used up, and the locks keep a late answer from changing the airport,
// backup or saved weather once the widget has moved on. (Scriptable can't cancel a request.)
const RUN_BUDGET_S = 24;
const T_START = Date.now();
//@include {"file": "core/run-budget.js"}
//@include {"file": "core/with-timeout.js"}
let RUN_DONE = false;   // weather final: a late answer saves nothing
// Parameter problems are checked before anything is downloaded
const PARAM_ISSUE = (() => {
  if (PARAM_BAD) return `"${PARAM_BAD}" isn't understood. Use e.g. "KAPA 3200 WET".`;
  if (WEIGHT_BAD) return `weight "${WEIGHT_BAD}" isn't valid. Enter one weight in pounds, e.g. "3200".`;
  const ft = PARAM_TOKENS.filter((t) => /^\d{2,5}FT$/.test(t));
  if (new Set(ft.map((t) => parseInt(t, 10))).size > 1) return "two different field elevations.";
  if (elevOverrideFt() !== null && elevOverrideFt() > 15000) return "field elevation over 15,000 ft.";
  const codes = PARAM_TOKENS.filter((c) => !RESERVED_WORDS.includes(c) && c !== "NIGHT" && !/FT$/.test(c) && !/^\d+(LB|LBS)?$/.test(c) && /^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(c));
  if (NEAREST && codes.length) return "NEAREST and an airport code.";
  if (codes.length > 2) return "more than two airport codes.";
  return null;
})();
let widget;
try {
  if (PARAM_ISSUE) throw new Error(`Parameter: ${PARAM_ISSUE}`);
  NET_OK = () => remainingS() > 4;
  NET_TIMEOUT = () => Math.max(2, Math.min(8, remainingS() - 2));
  await withTimeout(resolveNearest(false), Math.max(1, Math.min(10, remainingS() - 14))).catch((e) => {
    console.log(`Nearest: ${e}`);
    if (NEAREST && !STATION_LOCKED) LABEL = "TDW (location timed out)";
  });
  STATION_LOCKED = true;
  timeStep("nearest");
  await withTimeout(loadSite(), Math.max(1, remainingS() - 10)).catch((e) => { console.log(`Airport: ${e}`); SITE_TIMED_OUT = true; });
  SITE_LOCKED = true;
  if (remainingS() > 8) await withTimeout(fillBackup(false), Math.max(1, remainingS() - 7)).catch((e) => console.log(`Backup: ${e}`));
  BACKUP_LOCKED = true;
  timeStep("airport");
  // Weather: live if it answers in time, else the saved report (time is kept for drawing)
  const met = await withTimeout(fetchMetar(), Math.max(1, remainingS() - 2)).catch((e) => { console.log(`METAR: ${e}`); return cachedMetar(); });
  RUN_DONE = true;
  timeStep("METAR");
  const asked = Object.keys(ANSWERED).length > 0;
  if (!met && CUSTOM && SITE.lat === null) {
    // Not found anywhere, so there's no position to find nearby weather from.
    throw new Error(OFFLINE_DATA
      ? `${LABEL} isn't in the airport data${notFoundHint()}. Check the code (or try its 4-letter code), or add weather and elevation, e.g. "${shortId(STATION)} KAMA 3585FT".`
      : `${LABEL} isn't in the online airport data${notFoundHint()}. Run the Airport Directory script once to add offline airport data.`);
  }
  // Why no request was answered: the first failure that wasn't a lost connection or timeout says more
  const fails = Object.values(WX_FAIL), why = ["rate", "http", "bad"].find((f) => fails.includes(f));
  if (!met) throw new Error(!asked ? (why === "rate" ? "Weather service busy (too many requests). Try again in a minute."
      : why === "http" ? `Weather service error${WX_HTTP ? ` (HTTP ${WX_HTTP})` : ""}. Try again later.`
      : why === "bad" ? "Weather service sent an unreadable reply."
      : remainingS() <= 4 ? "Ran out of time before the weather service answered (slow connection)."
      : "Weather service not reachable (no connection).")
    : !Object.keys(RECENT).length ? `No recent METAR for ${LABEL}${BACKUP_STATION ? ` or ${shortId(BACKUP_STATION)}` : ""}. Add a backup airport, e.g. "${shortId(STATION)} KCDS".`
    : `No usable weather for ${LABEL}${BACKUP_STATION ? ` or ${shortId(BACKUP_STATION)}` : ""} (missing or invalid temperature, altimeter or wind). Add a backup airport, e.g. "${shortId(STATION)} KCDS".`);
  useMetarElevation(met.m); // known airports keep their exact elevation (or your FT override)
  const elevFt = SITE.elevFt;
  if (elevFt === null || elevFt === undefined || !(elevFt >= -1500 && elevFt <= 15000)) {
    throw new Error(`No usable field elevation for ${LABEL}${SITE.elevWhy ? ": " + SITE.elevWhy : ""}. Add it to Parameter, e.g. "${shortId(STATION)} 2100FT".`);
  }
  const magVar = SITE.magVarEast ?? 0;
  // Distance to the weather station when it's another airport (shown in the footer only; it never
  // makes backup weather acceptable). Unknown when either position is missing or invalid.
  const src = met.m._source !== STATION;
  const okPos = (la, lo) => num(la) !== null && num(lo) !== null && Math.abs(num(la)) <= 90 && Math.abs(num(lo)) <= 180 && !(num(la) === 0 && num(lo) === 0);
  WX_NM = src && okPos(met.m.lat, met.m.lon) && okPos(SITE.lat, SITE.lon)
    ? distNm({ lat: num(SITE.lat), lon: num(SITE.lon) }, { lat: num(met.m.lat), lon: num(met.m.lon) }) : null;
  // Never green with backup weather (any distance: it's an estimate for this airport), cached
  // weather, a newer report from the station used skipped as incomplete, a report over an hour old, or
  // rain or snow. The age is judged once, so the colors and the warning always agree
  const old = reportOld(met.m);
  CAP_ALL = wxCaution(met, old);
  const raw = WEIGHT_PARAM || DEFAULT_WEIGHT_LB;
  WEIGHT_USED = raw;
  const weightNote = "";   // weight notes are in the flags and footer
  const ev = evaluate(met.m, elevFt, magVar, raw);
  // Aircraft limitations first (AFM Section 2), each checked on its own; then the table range
  // (a data boundary, not a limitation)
  let block = null, blockWhy = "";
  const t0 = num(met.m.temp);
  if (raw > MAX_TAKEOFF_WEIGHT_LB) { block = "OVER MAX TAKEOFF WEIGHT"; blockWhy = `${raw.toLocaleString("en-US")} lb · AFM limit 3,600 lb (2-10) · no performance numbers`; }
  else if (elevFt > MAX_AIRPORT_ELEV_FT) { block = "ABOVE MAX AIRPORT ELEVATION"; blockWhy = `${LABEL} ${ft(elevFt)} MSL · AFM limit 10,000 ft (2-16) · no performance numbers`; }
  else if (t0 !== null && t0 < MIN_TAKEOFF_TEMP_C) { block = "BELOW MIN TAKEOFF TEMP"; blockWhy = `${t0}°C · AFM limit −40°C (2-16) · no performance numbers`; }
  else if (SITE.magVarUnknown && !((num(met.m.wspd) ?? 1) === 0 && !(num(met.m.wgst) > 0))) {
    // Runway headings are magnetic, the wind true, and the difference here is unknown:
    // no headwind, tailwind or crosswind can be trusted (calm wind is the exception)
    block = "RUNWAY WIND UNKNOWN"; blockWhy = `Magnetic variation unknown for ${LABEL}: its runway headings can't be compared with the wind`;
  } else if (ev.outside) { block = "OUTSIDE AFM TABLES"; blockWhy = `Press alt ${ft(ev.pa)} · ${Math.round(ev.t)}°C · tables cover SL–10,000 ft press alt, up to 50°C (table range, not a limitation) · no numbers`; }
  widget = build({ m: met.m, old, stale: met.stale, newer: met.newer || null, ownWhy: met.ownWhy || null, ev, weight: raw, weightNote, elevFt, block, blockWhy, defaultWeight: !WEIGHT_PARAM });
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget(e.message || "No data");
}

timeStep("calc+draw");
logTiming("TDW Perf");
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
