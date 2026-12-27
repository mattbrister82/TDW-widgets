// ---------- Performance ----------
function windOn(m, hdg, magVar, hdgApprox = false) {
  const spd = num(m.wspd) ?? 0, gst = Math.max(num(m.wgst) ?? 0, spd); // checked first (perfWindOk): a gust is above the wind
  const dirNum = num(m.wdir);
  if (spd === 0 && gst === 0) return { hw: 0, tw: 0, xw: 0, gxw: 0, gx1: 0, side: "", vrb: false };
  if (m.wdir === "VRB" || dirNum === null) {
    // Variable: no headwind credit; the full wind/gust could be a tailwind or a crosswind
    const peak = Math.max(spd, gst);
    return { hw: 0, tw: peak, xw: peak, gxw: peak, gx1: peak, side: "", vrb: true };
  }
  const a = ((((dirNum - magVar - hdg) % 360) + 540) % 360 - 180) * Math.PI / 180;
  const hwS = spd * Math.cos(a), xS = spd * Math.sin(a);
  const hwG = (gst || spd) * Math.cos(a), xG = (gst || spd) * Math.sin(a);
  const w = {
    hw: Math.max(0, hwS),                    // headwind credit: sustained wind only
    tw: Math.max(0, -Math.min(hwS, hwG)),     // tailwind penalty: worst of wind and gust
    xw: Math.abs(xS), gxw: Math.abs(xG), gx1: Math.abs(xG), side: xS >= 0 ? "R" : "L", vrb: false, rxw: 0,
  };
  // Variable direction (e.g. 120V240): use the worst case anywhere in the range: least
  // headwind credit, most tailwind, most crosswind (gxw is what the crosswind limit checks).
  // Heading taken from the runway number: a runway number is usually the magnetic heading rounded
  // to the nearest 10°, so the wind is treated as anywhere in a ±5° band. That band is an
  // assumption, not a guaranteed bound (numbers can lag variation changes), so these ends are never green.
  const pad = hdgApprox ? 5 : 0; // unknown variation is blocked before this (see Run)
  // A variable range must be tens of degrees, 0-360, two different ends; a V group that can't be
  // read that way (e.g. "12V240") means the wind could be anywhere: full circle, never a fixed wind
  let reported = windRange(m);
  const okEnd = (v) => v >= 0 && v <= 360 && v % 10 === 0;
  const malformed = (!reported && /\b(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS)\s+\d{1,3}V\d{1,3}\b/.test(String(m.rawOb || ""))) ||
    (reported && (!okEnd(reported.from) || !okEnd(reported.to) || (reported.from % 360) === (reported.to % 360)));
  if (malformed) reported = null;
  w.rangeBad = !!malformed;
  const range = malformed ? { from: dirNum, to: dirNum } : reported || (pad ? { from: dirNum, to: dirNum } : null);
  if (range) {
    const width = malformed ? 360 : reported ? (((reported.to - reported.from) % 360) + 360) % 360 : 0;
    const rg = { from: range.from - magVar - pad, to: range.to - magVar + pad, span: width + 2 * pad };   // 360°+ = full circle
    const s = rangeWorst(rg, spd, hdg), g = rangeWorst(rg, gst || spd, hdg);
    w.hw = Math.max(0, Math.min(w.hw, s.hw));
    w.tw = Math.max(w.tw, s.tw, g.tw);
    w.rxw = g.xw;
    w.gxw = Math.max(w.gxw, g.xw);
  }
  return w;
}

// Takeoff weight factor between the 2,900 and 3,600 lb tables (straight line). The AFM gives
// the two tables only and no method between them, so this is an ESTIMATE (shown as one on every
// size, never green, with the 3,600 lb figure as a reference). Below 2,900 lb the 2,900 lb table is
// used as it is (the lightest data available).
const WT_INTERP = (w) => w > 2900 && w < 3600;
function weightBlend(w) {
  return Math.min(Math.max((w - 2900) / 700, 0), 1);
}

function slopePct(pa, up) {
  // % of ground roll per 1% gradient, interpolated SL / 5,000 / 10,000 ft (POH 5-20)
  const pts = up ? [[0, 22], [5000, 30], [10000, 43]] : [[0, 7], [5000, 10], [10000, 14]];
  const p = Math.min(Math.max(pa, 0), 10000);
  const [a, b] = p <= 5000 ? [pts[0], pts[1]] : [pts[1], pts[2]];
  return a[1] + ((b[1] - a[1]) * (p - a[0])) / (b[0] - a[0]);
}

// Corrections (AFM 5-20/5-22 takeoff, 5-60/5-62 landing). The AFM lists each factor but not how
// to combine them, so this widget uses a conservative order, documented here (not an AFM method):
// 1. table distance (and weight estimate); 2. wind factor on roll and total (headwind credit from
// the sustained wind only, tailwind penalty from the worst of wind, gust and variable range);
// 3. slope and grass as a share of ground roll, added to both roll and total. Penalties (grass,
// uphill takeoff, downhill landing) use the larger of the table and wind-corrected roll; credits
// (downhill takeoff, uphill landing) use the table roll; 4. headwind and slope credits together cut
// at most MAX_CREDIT; 5. takeoff A/C on: +100 ft roll, +150 ft total (scaled up with a tailwind).
// creditCapped: the cap was applied.
// Basis and limits (see also docs/DEVELOPMENT.md, "SR22T performance data"):
// - Each factor is the AFM's own (5-20, 5-22, 5-60, 5-62); what isn't from the AFM is how they are
//   combined. The AFM applies the slope and grass factors to "ground roll" and the wind factors to
//   the distances; it gives no rule for several at once, so penalties are applied to the larger
//   roll (never smaller than the AFM's own single factor would give) and credits to the table roll.
// - MAX_CREDIT (20%) is a planning guard, not from the AFM: a headwind and downhill slope together
//   could otherwise shorten a distance by more than any single AFM factor allows (e.g. 30 kt headwind
//   + 2% downhill: 39%). Values above it are not validated by any data; the cap is applied, flagged
//   ("credit capped") and never makes a distance shorter.
// - Not covered by any AFM data, so not modelled: gust factors beyond the tailwind check, runway
//   contamination, wet pavement (dry data only, flagged), pilot technique, aircraft condition.
//   The ×1.25 margin is the owner's planning margin, not an AFM factor.
// - Needs Cirrus confirmation if exact figures matter: the order of combination, the A/C increment
//   with tailwind, and whether the A/C takeoff increments apply before or after the wind factor.
function corrected(roll0, total0, windF, penaltyShare, creditShare) {
  const rollW = roll0 * windF;
  const pen = Math.max(roll0, rollW) * penaltyShare, cred = roll0 * creditShare;
  let roll = rollW + pen - cred, total = total0 * windF + pen - cred;
  const tw = Math.max(1, windF);                         // the distance with every penalty, no credit
  const minRoll = (roll0 * tw + pen) * (1 - MAX_CREDIT), minTotal = (total0 * tw + pen) * (1 - MAX_CREDIT);
  const capped = roll < minRoll - 1e-9 || total < minTotal - 1e-9;
  return { roll: Math.max(roll, minRoll), total: Math.max(total, minTotal), capped };
}

function takeoff(pa, t, weight, end, w) {
  const f = weightBlend(weight);
  const mix = (k) => lookup(POH.to2900[k], pa, t) + f * (lookup(POH.to3600[k], pa, t) - lookup(POH.to2900[k], pa, t));
  const roll0 = mix("roll"), total0 = mix("total");
  const wind = w.tw > 0 ? 1 + (0.10 * w.tw) / 2 : 1 - (0.10 * w.hw) / 12;   // 10% per 2 kt tailwind / 12 kt headwind
  let pen = 0, cred = 0;
  if (end.slope > 0) pen += (slopePct(pa, true) / 100) * end.slope;
  if (end.slope < 0) cred += (slopePct(pa, false) / 100) * -end.slope;
  if (!end.paved) pen += WET ? 0.30 : 0.15; // grass only (unknown surfaces get no numbers): dry +15%, wet +30%
  const c = corrected(roll0, total0, wind, pen, cred);
  let roll = c.roll, total = c.total;
  if (AC_ON) { roll += 100 * Math.max(1, wind); total += 150 * Math.max(1, wind); }
  const obs = OBS_ALL || end.obsTO;            // judge on the 50 ft figure?
  // Every input and result must be a finite positive number (distances, runway lengths, percentages);
  // anything else is a calculation problem, never a short runway or a fit
  const okN = (x) => Number.isFinite(x) && x > 0;
  // TORA and TODA are used as given: never filled in from each other, and TODA under TORA is invalid
  const bad = { roll: NaN, total: NaN, basis: obs ? "obs" : "roll", limit: obs ? "obs" : "roll", need: NaN, pct: Infinity,
    obsNeed: NaN, obsPct: Infinity, rollNeed: NaN, rollPct: Infinity, invalid: true };
  if (!okN(roll) || !okN(total) || !okN(end.tora) || !okN(end.toda) || end.toda < end.tora) return bad;
  const rollNeed = roll * SAFETY_FACTOR, obsNeed = total * SAFETY_FACTOR;
  // Both against TORA, the runway itself (review of #164, PERF-002): TODA adds a clearway, which an
  // SR22T under Part 91 has no rule or AFM data for counting (AIM 4-3-6 leaves its use to the
  // operating rules and the aircraft's performance data). TODA is still read, checked and shown.
  const rollPct = (rollNeed / end.tora) * 100, obsPct = (obsNeed / end.tora) * 100;
  if (![rollNeed, obsNeed, rollPct, obsPct].every(okN)) return bad;
  // 50 ft basis: the factored ground roll and the factored 50 ft distance must each fit TORA. pct is the worse of the two and
  // limit says which; it drives fits, ranking, margins and colors. ROLL basis: the ground roll vs
  // TORA (the 50 ft distance is still checked, see obsWarn/obsTight).
  const limit = obs && obsPct >= rollPct ? "obs" : "roll";
  return {
    roll, total, basis: obs ? "obs" : "roll", limit, capped: c.capped,
    need: limit === "obs" ? obsNeed : rollNeed, pct: obs ? Math.max(rollPct, obsPct) : rollPct, obsNeed, obsPct, rollNeed, rollPct,
  };
}

// ROLL mode (takeoff judged on ground roll) never hides the 50 ft distance: obsWarn = the factored
// 50 ft distance exceeds TORA (red, named on every size); obsTight = it's at or above CAUTION_PCT
// (never green, named on every size). Neither can be removed by choosing ROLL.
const obsWarn = (to) => to.basis === "roll" && !(to.obsPct <= 100);
const obsTight = (to) => to.basis === "roll" && !(to.obsPct < CAUTION_PCT);

// Landing tables are for 3,600 lb only (no weight correction is applied for lighter weights)
function landing(pa, t, end, w, table) {
  const roll0 = lookup(table.roll, pa, t), total0 = lookup(table.total, pa, t);
  const wind = w.tw > 0 ? 1 + (0.10 * w.tw) / 2 : 1 - (0.10 * w.hw) / 13;   // 10% per 2 kt tailwind / 13 kt headwind
  let pen = 0, cred = 0;
  if (end.slope > 0) cred += 0.09 * end.slope;           // uphill: -9% of ground roll per 1%
  if (end.slope < 0) pen += 0.27 * -end.slope;           // downhill: +27% per 1%
  if (!end.paved) pen += WET ? 0.60 : 0.20; // grass: dry +20%, wet +60%
  const { roll, total, capped } = corrected(roll0, total0, wind, pen, cred);
  const okN = (x) => Number.isFinite(x) && x > 0;
  const need = total * SAFETY_FACTOR, pct = (need / end.lda) * 100;
  if (![roll, total, end.lda, need, pct].every(okN)) return { roll: NaN, total: NaN, need: NaN, pct: Infinity, invalid: true };
  return { roll, total, capped, need, pct };
}

// Ranking. usable = fits, within the tailwind limit and crosswind threshold, not wet-pavement
// reference. With none usable, the fallback shown (red, "no runway") is the best-aligned end that
// has valid numbers: an end with no AFM data or an invalid calculation is never ranked or shown as best.
// Ranked by the selected landing flap setting (ldg), through fits and worst.
// ROLL mode (PERF-003; owner, 26 Dec 2026, D3): among the usable ends, those where the 50 ft takeoff
// distance fits too come first; an end that fits on the ground roll only is used when there is no other,
// and is then labelled "ground roll only". (Outside ROLL mode a fit always includes the 50 ft distance.)
// comp(e): the sustained wind on an end, { hw, xw }; null when calm or variable (no end is into the wind)
function rankEnds(ends, outside, comp = null) {
  const anyPaved = ends.some((e) => e.paved);
  const withData = ends.filter((e) => !e.noData);  // dirt/gravel: never picked, never shown with numbers
  const pickable = AVOID_UNPAVED && anyPaved ? ends.filter((e) => e.paved) : withData;
  const eligible = outside ? [] : pickable.filter((e) => e.fits && e.xwOk && e.twOk && !e.wetRef);
  const full = eligible.filter((e) => e.obsFits !== false), usable = full.length ? full : eligible;
  const pool = usable.length ? usable : pickable.filter((e) => !e.noData && !e.invalid && Number.isFinite(e.worst));
  const score = (e) => (e.w.tw > 0 ? -e.w.tw * 3 : e.w.hw);
  const top = pool.length ? Math.max(...pool.map(score)) : 0;
  const near = pool.filter((e) => score(e) >= top - 3);
  // Of the ends within 3 kt of the best wind score: the one most into the wind (as TDW Runway and TDW
  // Large pick it; as good within half a knot: the one with more margin), unless it is tight. Then,
  // or with no wind to choose by, the one with the most margin (owner, 23 Dec 2026: it had always
  // been margin, so Perf took 04 at AMA with 31 more into the wind and plenty of room on both).
  // A fixed rule, the same whatever order the runways come in.
  const byMargin = (a, b) => a.worst - b.worst || score(b) - score(a);
  let best = [...near].sort(byMargin)[0] || null;
  if (comp && usable.length) {
    const c = near.map((e) => ({ e, ...comp(e) })), hw = Math.max(...c.map((x) => x.hw));
    const lead = c.filter((x) => hw - x.hw < 0.5), xw = Math.min(...lead.map((x) => x.xw));
    const into = lead.filter((x) => x.xw - xw < 0.5).map((x) => x.e).sort(byMargin)[0];
    if (into && into.worst < CAUTION_PCT && !into.obsTight) best = into;
  }
  return { anyPaved, pickable, usable, best, score };
}

function evaluate(m, elevFt, magVar, weight) {
  const pa = pressureAltitude(m, elevFt);
  const t = num(m.temp);
  const flags = [];
  // Below 0 °C the 0 °C column is used, as the AFM says (5-3), and the distances are the longer ones:
  // not said on the widget (owner, 22 Dec 2026)
  if (pa < 0) flags.push("press alt below SL: SL row used");
  if (weight < 2900) flags.push("below 2,900 lb: 2,900 lb takeoff table used");
  // Above the tables (PA over 10,000 ft or over 50°C): no numbers at all, never clamped
  const outside = !Number.isFinite(pa) || !Number.isFinite(t) || t > 50 || pa > 10000;
  const ends = runwayEnds().map((e) => {
    const w = windOn(m, e.hdg, magVar, e.hdgApprox || !SITE.known);
    const to = takeoff(pa, t, weight, e, w);
    const ldg = landing(pa, t, e, w, LDG_FLAPS === 50 ? POH.ldg50 : POH.ldg100);      // the chosen flap setting
    const ldgAlt = landing(pa, t, e, w, LDG_FLAPS === 50 ? POH.ldg100 : POH.ldg50);   // the other, for reference
    const toRef = WT_INTERP(weight) ? takeoff(pa, t, 3600, e, w) : null;               // 3,600 lb reference
    const xwOk = w.gxw <= XW_LIMIT_KT;
    const twOk = w.tw <= TW_LIMIT_KT;                 // AFM limitation (checked with gusts and variable winds included)
    const noData = e.surf === "dirt" || e.surf === "gravel" || e.surf === "unknown"; // POH: grass corrections only; unknown could be anything
    // Any distance that isn't a real positive number: a calculation problem, not a short runway
    const okN = (v) => Number.isFinite(v) && v > 0;
    const invalid = !noData && (!!(e.distErr || to.invalid || ldg.invalid) || ![e.tora, e.toda, e.lda, to.roll, to.total, to.need, to.pct, to.obsPct,
      ldg.roll, ldg.total, ldg.need, ldg.pct].every(okN));
    const fits = !noData && !invalid && to.pct <= 100 && ldg.pct <= 100;
    // The two takeoff distances, each on its own (fits uses the one or both the takeoff is judged on)
    const rollFits = !noData && !invalid && to.rollPct <= 100, obsFits = !noData && !invalid && to.obsPct <= 100;
    // WET on pavement: the POH has no wet-pavement data, so these dry numbers are reference only
    const wetRef = WET && e.paved;
    return { ...e, w, to, ldg, ldgAlt, toRef, xwOk, twOk, noData, invalid, wetRef, fits, rollFits, obsFits, worst: Math.max(to.pct, ldg.pct),
      obsTight: !invalid && obsTight(to),
      creditCapped: !!(to.capped || ldg.capped) };
  });
  // Best for wind: usable ends (fit + within crosswind limit), most headwind,
  // least tailwind; when that one is tight, another within 3 kt with more margin (rankEnds).
  // Grass/dirt/gravel ends are never picked while a paved runway exists (AVOID_UNPAVED);
  // they still appear under "Other ends" with their numbers.
  // The sustained wind on each end, unrounded, as TDW Runway ranks them; null when calm or variable
  const spd = Number(m.wspd) || 0, dirNum = Number(m.wdir);
  const comp = spd > 0 && m.wdir !== "VRB" && !isNaN(dirNum) ? (e) => {
    const a = (((((dirNum - magVar - e.hdg) % 360) + 540) % 360) - 180) * Math.PI / 180;
    return { hw: spd * Math.cos(a), xw: Math.abs(spd * Math.sin(a)) };
  } : null;
  const { anyPaved, pickable, usable, best } = rankEnds(ends, outside, comp);
  // More margin: a usable end clearly better than the best one, when that one is tight
  let margin = null;
  if (best && best.worst >= CAUTION_PCT) {
    const alt = usable.filter((e) => e !== best).sort((a, b) => a.worst - b.worst)[0];
    if (alt && alt.worst < best.worst - 15) margin = alt;
  }
  // What TDW Runway picks (most sustained headwind, then least crosswind, by
  // whole knots), and if it's a different runway, why this widget didn't.
  let differs = null;
  if (best && comp) {
    const pick = pickable.filter((e) => !e.invalid && !e.noData).map((e) => ({ e, c: comp(e) }))
      .sort((a, b) => b.c.hw - a.c.hw || a.c.xw - b.c.xw)[0];
    const w = pick ? pick.e : best;
    const cw = comp(w), cb = comp(best);
    const tie = Math.abs(cw.hw - cb.hw) < 0.5 && Math.abs(cw.xw - cb.xw) < 0.5; // within half a knot: nothing to explain
    if (w.hdg !== best.hdg && !tie) {
      if (!w.fits) {
        differs = { text: `Most into wind: ${rwyName(w)} — doesn't fit (${Math.round(w.worst)}%)`, warn: true };
      } else if (!w.twOk) {
        differs = { text: `Most into wind: ${rwyName(w)} — tailwind over ${TW_LIMIT_KT} kt`, warn: true };
      } else if (!w.xwOk) {
        differs = { text: `Most into wind: ${rwyName(w)} — gust crosswind over ${XW_LIMIT_KT} kt`, warn: true };
      } else if (!w.obsFits && best.obsFits) {   // ROLL mode: passed over for an end that fits completely
        differs = { text: `Most into wind: ${rwyName(w)} — 50′ takeoff doesn't fit (${Math.ceil(w.to.obsPct - 1e-9)}%)`, warn: true,
          short: `${w.id}: 50′ doesn't fit` };   // small and medium
      } else {
        // Rounded as TDW Runway shows them (headwind down, crosswind up), so the difference named here
        // matches the two numbers on that widget (HW 3 vs HW 2: "1 kt more", never "2 kt")
        const hwR = (v) => (v >= 0 ? Math.floor(v + 1e-6) : -Math.ceil(-v - 1e-6)), xwR = (v) => Math.ceil(v - 1e-6);
        const d = hwR(cw.hw) - hwR(cb.hw), dx = xwR(cb.xw) - xwR(cw.xw);
        differs = { text: d > 0 ? `${w.id} has ${d} kt more headwind; ${best.id} has more runway margin`
          : dx > 0 ? `${w.id} has less crosswind; ${best.id} has more runway margin`
          : `${w.id} is slightly more into the wind; ${best.id} has more runway margin`, warn: false, margin: true };
      }
    }
  }
  const grassFits = AVOID_UNPAVED && anyPaved && !usable.length && ends.some((e) => !e.paved && e.fits && e.xwOk && e.twOk);
  // WET with only paved runways: the dry numbers are shown as reference, never as qualifying
  const wetOnly = WET && !usable.length && pickable.some((e) => e.wetRef && e.fits && e.xwOk && e.twOk);
  // Landing distance not known (Airport Directory data gives no displaced threshold): length used, named
  const lu = ends.filter((e) => e.ldaUnknown && !e.noData);
  if (lu.length) flags.push(`rwy ${lu.map((e) => e.id).join(",")}: LDA = length (no displaced threshold in the airport data)`);
  const de = ends.filter((e) => e.distErr);
  if (de.length) flags.push(`rwy ${de.map((e) => e.id).join(",")}: ${[...new Set(de.map((e) => e.distErr))].join("; ")} (no numbers)`);
  if (ends.some((e) => e.creditCapped)) flags.push(`wind/slope credit capped at ${Math.round(MAX_CREDIT * 100)}%`);
  // No end with valid numbers (every calculation invalid): said so, never "no runway data"
  const allInvalid = !best && ends.length > 0 && ends.some((e) => e.invalid);
  return { pa, t, da: densityAltitude(m), ends, best, margin, differs, anyUsable: usable.length > 0, grassFits, wetOnly, flags, outside, allInvalid };
}

