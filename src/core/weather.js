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
// A layer's cover code in capitals, as every check compares it (review of #160: "ovc" passed the sky
// check, which capitalised it, but not the ceiling check, which didn't, so a 300 ft overcast read VFR)
const upCover = (c) => (c && typeof c === "object" ? { ...c, cover: String(c.cover ?? "").trim().toUpperCase() } : c);
const cloudsOf = (p) => Array.isArray(p.clouds) ? p.clouds.map(upCover) : p.clouds === null || p.clouds === undefined ? [] : [{ cover: "?", base: null }];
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
function prevailingIn(taf, t) {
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
  // An unreadable main group since the last full (FM/opening) forecast, or starting at the same time as
  // it (TAF-002: which of the two applies can't be told, whatever their order): unknown until the next
  // one (a BECMG after it would only change part of conditions nobody can read)
  if ((taf._badStarts || []).some((b) => b <= t && b >= lastReset)) return null;
  cur.becUncertain = becUncertain;
  const ceil = ceilingOf(cur);
  const vis = parseVis(cur.visib);
  const sky = skyKnown(cur);
  return { ...cur, ceil, vis, sky, visQ: visQual(cur.visib), cat: category(ceil, vis, sky) };
}

// TAFs whose order can't be told (S204-D15): the worse of them at one time, the whole forecast of that one (ties:
// the stronger gust, then the lower ceiling). One that can't be read then leaves it unknown, unless another is
// worse than VFR: missing data never makes it look better. at: what each one that covers it gives (prevailingIn)
function worstOf(at) {
  const known = at.filter((p) => p && p.cat !== "UNK").sort((a, b) => RANK[b.cat] - RANK[a.cat] || Math.max(gustOf(b), speed(b)) - Math.max(gustOf(a), speed(a)) || (a.ceil ?? Infinity) - (b.ceil ?? Infinity));
  const p = known[0] || null;
  if (known.length < at.length && !(p && RANK[p.cat] > 0)) return at.find((x) => x && x.cat === "UNK") || null;
  return p;
}

// The same for the TAF shown, which can be several whose order can't be told (_worst: see taf-choice.js)
function prevailingAt(taf, t) {
  return taf._worst ? worstOf(taf._worst.filter((x) => t >= x.validTimeFrom && t < x.validTimeTo).map((x) => prevailingIn(x, t))) : prevailingIn(taf, t);
}

// Worst TEMPO/PROB group that is in effect now or starts within
// TEMPO_LOOKAHEAD_HRS, if it is worse than the prevailing conditions
// at the time it starts. Ties go to the one that starts first. Only the part of a group inside the
// TAF's validity counts (tafStart to its end; TAF-001), as in gustAhead and collectWarnings.
// until (optional): look no further than this (a held TAF stops where the new one takes over)
function temporaryAhead(taf, now, until = Infinity) {
  const end = Math.min(now + TEMPO_LOOKAHEAD_HRS * 3600, num(taf.validTimeTo) ?? Infinity, until); // never past the TAF's end
  let worst = null;
  for (const p of taf.fcsts.filter(isTemp)) {
    const from = Math.max(p.timeFrom, tafStart(taf, now));
    if (p.timeTo <= from) continue;                                // already over, or over before the TAF starts
    if (from >= end) continue;                                     // too far ahead, or the TAF has ended
    // Checked at its start and at every main-forecast change while it lasts: the main
    // forecast can improve partway through, which makes the TEMPO the worse one then.
    let t = null, cat = null;
    for (const at of [from, ...changeTimes(taf, from, Math.min(p.timeTo, end))]) {
      if (at >= end) break;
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
  const all = taf._worst ? taf._worst.flatMap((x) => [...changesIn(x), x.validTimeFrom, x.validTimeTo]) : changesIn(taf);
  return [...new Set(all)].filter((t) => t > from && t < to).sort((a, b) => a - b);
}
function changesIn(taf) {
  const times = [];
  for (const p of taf.fcsts.filter(isBase)) {
    times.push(p.timeFrom);
    if (num(p.timeTo) !== null) times.push(num(p.timeTo));            // a group ending with no next one: a gap starts
  }
  for (const b of taf._badStarts || []) times.push(b);                // an unreadable group starts: N/A
  for (const p of taf.fcsts.filter(isBase)) {
    if (p.fcstChange === "BECMG" && becEnd(p, taf) !== null) times.push(becEnd(p, taf));
  }
  return times;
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

// When the TAF's forecast starts: now, or later if it isn't in effect yet.
const tafStart = (taf, now) => Math.max(now, taf.validTimeFrom || 0);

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
    const t = Math.max(p.timeFrom, t0);                    // never before the TAF starts
    if (p.timeTo <= t || t >= end) continue;
    // The TEMPO/PROB group's own wind (its direction may differ from the main forecast's)
    const gw = { ...p, ...groupWind(p) };                  // checked like every other wind
    if (gustOf(gw) >= GUST_ALERT_KT) hits.push({ t, g: gustOf(gw), wind: gw, tag: groupTag(p, taf) });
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
// When a forecast condition applies: "Thu 3 AM" when not today. In effect now: "fcst now", since it's the
// TAF's, not observed (owner, 23 Dec 2026: "G25 now" beside a METAR with no gusts); after a TEMPO or PROB
// tag, which already says it's a forecast, just "now". Observed weather is worded in obsHazards.
const whenText = (t, now, tag = "") => (t <= now ? (tag ? "now" : "fcst now") : dayTimeText(t));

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
function warningsIn(taf, now, obs, until = Infinity) {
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
    const t = Math.max(p.timeFrom, t0);   // never "now" before the TAF starts
    if (p.timeTo <= t || t >= end) continue;
    for (const h of wxHazards(p.wxString)) add(h.code, h.rank, t, `${h.icon} ${groupTag(p, taf)}${h.code} ${whenText(t, now, groupTag(p, taf))}`);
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
    if (t !== null) add("LLWS", 7, t, `🌀 ${groupTag(p, taf)}LLWS ${whenText(t, now, groupTag(p, taf))}`);
  }
  for (const g of rawShearTimes(taf)) {
    const t = shearAt(g.s, g.e);
    if (t !== null) add("LLWS", 7, t, `🌀 ${g.tag}LLWS ${whenText(t, now, g.tag)}`);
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
  if (gust) add(obsG && Math.max(gust.g, gust.max ? gust.max.g : 0) >= obsG + 10 ? "GUSTF" : "GUST", 2, gust.t, `💨 ${gust.tag}G${gust.g} ${gust.active ? whenText(now, now, gust.tag) : "at " + dayTimeText(gust.t)}` +
    // The strongest one too (small: without "max", so it fits)
    (gust.max ? ` · ${typeof widgetSize === "function" && widgetSize() === "small" ? "" : "max "}G${gust.max.g} ${dayTimeText(gust.max.t)}` : ""), gust.wind,
    Math.max(gust.g, gust.max ? gust.max.g : 0));

  // Soonest of each kind, then most serious first
  const best = {};
  for (const w of list.sort((a, b) => a.t - b.t || b.rank - a.rank)) if (!best[w.key]) best[w.key] = w;
  return Object.values(best).sort((a, b) => b.rank - a.rank || a.t - b.t);
}

// The warnings of TAFs whose order can't be told: every kind either one has, the more serious (then sooner) of
// two of a kind; a gust at least 10 kt stronger than the one kept is a warning of its own
function bothWarnings(lists) {
  const best = {};
  for (const w of lists.flat().sort((a, b) => b.rank - a.rank || a.t - b.t)) {
    if (!best[w.key]) best[w.key] = w;
    else if (w.key.startsWith("GUST") && (w.g || 0) >= (best[w.key].g || 0) + 10 && !(best.GUSTN && best.GUSTN.g >= w.g)) best.GUSTN = { ...w, key: "GUSTN" };
  }
  return Object.values(best).sort((a, b) => b.rank - a.rank || a.t - b.t);
}

// The same for the TAF shown, which can be several whose order can't be told (_worst)
function collectWarnings(taf, now, obs, until = Infinity) {
  return taf._worst ? bothWarnings(taf._worst.map((x) => (x.validTimeTo > now ? warningsIn(x, now, obs, until) : []))) : warningsIn(taf, now, obs, until);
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
