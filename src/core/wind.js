function normalize(deg) {
  // -> range -180..180
  let d = ((deg % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
}

// Rounded the cautious way: headwind down, tailwind and crosswind up, so rounding never
// hides a tailwind (-0.3 kt shows as TW 1) or shrinks a crosswind.
const EPS = 1e-6;
function components(windMag, speed, rwyHdg) {
  const angle = normalize(windMag - rwyHdg);
  const rad = (angle * Math.PI) / 180;
  const hw = speed * Math.cos(rad);
  const xw = speed * Math.sin(rad);
  return {
    hwRaw: hw,                               // unrounded, for ranking
    hw: hw >= -EPS ? Math.floor(hw + EPS) : -Math.ceil(-hw - EPS),
    xw: Math.ceil(Math.abs(xw) - EPS),
    side: xw >= 0 ? "R" : "L",
  };
}

// Wind as reported, checked: { spd, gst, dir } where dir is degrees TRUE (1-360), "VRB"
// (reported variable) or null (missing). bad = a reason the wind can't be used.
function windCheck(m) {
  const spd = num(m && m.wspd);
  const gRaw = m ? m.wgst : null;
  const gst = gRaw === null || gRaw === undefined || gRaw === "" ? 0 : num(gRaw);
  if (spd === null) return { none: true };
  if (spd < 0 || spd > 150) return { bad: "Wind speed invalid" };
  if (gst === null || gst < 0 || gst > 200) return { bad: "Gust value invalid" };
  if (gst > 0 && gst <= spd) return { bad: "Gust not above the wind speed" };
  if (spd === 0 && gst > 0) return { bad: "Calm wind with gusts" };
  const raw = m.wdir;
  if (String(raw ?? "").trim().toUpperCase() === "VRB") return { spd, gst, dir: "VRB" };
  const d = num(raw);
  if (spd === 0) return { spd, gst, dir: d };               // calm: direction doesn't matter
  if (raw === null || raw === undefined || String(raw).trim() === "") return { spd, gst, dir: null };   // missing, not VRB, not north
  if (d === null || !Number.isInteger(d) || d < 1 || d > 360) return { bad: "Wind direction invalid" };
  return { spd, gst, dir: d };
}
// Variable range from the raw METAR, checked: tens of degrees, 10-360, two different ends
// METAR rules (FMH-1 / aviationweather.gov): the dndndnVdxdxdx group follows the wind when the
// direction varies by 60° or more and the speed is over 6 kt, in tens of degrees TRUE, listed
// clockwise (so it can cross north, e.g. 320V040). Checked here:
//   bad:  unreadable (not tens of degrees, over 360, both ends equal, or a V group that isn't
//         three digits each, e.g. "12V240"): the range is ignored, and flagged
//   odd:  readable but not as the rules describe (span under 50°, i.e. 60° allowing for each
//         end rounded to 10°; speed 6 kt or less; prevailing direction outside the range): used,
//         widened to include the prevailing direction, and flagged
function rangeChecked(m) {
  const r = windRange(m);
  if (!r) {
    // A V group next to the wind that isn't the 3+3 digit form: malformed
    const raw = String((m && m.rawOb) || "");
    return /\b(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS)\s+\d{1,3}V\d{1,3}\b/.test(raw) ? { bad: true } : null;
  }
  const ok = (v) => v >= 0 && v <= 360 && v % 10 === 0;
  if (!ok(r.from) || !ok(r.to)) return { bad: true };
  const from = r.from || 360, to = r.to || 360;           // 000 = north = 360
  if (from === to) return { bad: true };
  const span = (((to - from) % 360) + 360) % 360;
  const odd = [];
  if (span < 50) odd.push("span");
  const spd = num(m.wspd);
  if (spd !== null && spd <= 6) odd.push("speed");
  const d = num(m.wdir);
  let f = from, t = to;
  if (d !== null && d > 0) {
    const inside = ((((d - from) % 360) + 360) % 360) <= span;
    if (!inside) {                                          // widen the nearer end to include it
      odd.push("prevailing");
      const back = (((from - d) % 360) + 360) % 360, fwd = (((d - to) % 360) + 360) % 360;
      if (back <= fwd) f = d; else t = d;
    }
  }
  return { from: f, to: t, raw: r, odd: odd.length ? odd : null };
}

// Ranked by sustained-wind headwind (paved runways first: see AVOID_UNPAVED). With gusts, each end also gets the gust
// crosswind and tailwind (gxw, gtw), since those are what to check against limits.
// Modes other than "wind" carry msg (what to show) and, where a wind could come from any
// direction, max (crosswind/tailwind could be up to this).
function rankRunways(metar) {
  const w = windCheck(metar);
  if (w.none) return { mode: "nowind", list: [], msg: "Wind not reported" }; // never shown as calm
  if (w.bad) return { mode: "badwind", list: [], msg: `${w.bad}: see METAR` };
  const { spd, gst, dir } = w;
  if (spd === 0) return { mode: "calm", list: [], msg: "Calm" };
  const max = Math.max(spd, gst);
  if (dir === "VRB") return { mode: "variable", list: [], max, msg: `Variable ${spd} kt` };
  if (dir === null) return { mode: "nodir", list: [], max, msg: "Wind direction not reported" };
  if (!SITE.runways.length && SITE.magVarUnknown && SITE.exact) return { mode: "novar", list: [], max, msg: "Runway winds unknown: no magnetic variation" };
  if (!SITE.runways.length) return { mode: "norwy", list: [], msg: typeof SITE_TIMED_OUT !== "undefined" && SITE_TIMED_OUT ? `Airport data for ${LABEL} not loaded in time`
    : typeof OFFLINE_SLOW !== "undefined" && OFFLINE_SLOW ? `Airport data for ${LABEL} not loaded in time (iCloud)` : `No runway data for ${LABEL}` };
  // Runway headings from the runway number are MAGNETIC; METAR wind is TRUE. Without the local
  // variation the components could be 20° off, so no runway is ranked.
  if (SITE.magVarUnknown) return { mode: "novar", list: [], max, msg: "Runway winds unknown: no magnetic variation" };
  const windMag = dir - SITE.magVarEast;
  // Variable direction (e.g. 120V240): the worst crosswind and tailwind anywhere in that
  // range, at the gust speed (vxw, vtw), shown when worse than at the prevailing direction
  // (which is always counted). A malformed range is ignored and flagged (rangeBad).
  const range = rangeChecked(metar);
  const rangeOk = range && !range.bad ? range : null;
  // Headings worked out from the runway number: ±5° is ASSUMED (a runway number is its magnetic
  // heading rounded to 10°), and the wind is treated as anywhere in that band. The real heading can
  // be further off (variation drift since the runway was numbered, an out-of-date record), so the
  // "≤" bounds are the worst case only within that assumption, not guaranteed limits; the best
  // runway stays amber and the bottom line says "hdg est. (±5° assumed)".
  const pad = SITE.hdgApprox ? 5 : 0;                // an estimate from the runway numbering, not a guarantee
  // An unreadable range: the wind could have been anywhere, so the "≤" bounds use the full
  // circle (the whole wind or gust); the prevailing-wind numbers stay shown for reference
  const base = range && range.bad ? { from: dir, to: dir } : rangeOk || (pad ? { from: dir, to: dir } : null);
  const baseSpan = range && range.bad ? 360 : base ? (((base.to - base.from) % 360) + 360) % 360 : 0;
  // span: the real width (360°+ = full circle, never wrapped back to a narrow range)
  const rangeMag = base && { from: base.from - SITE.magVarEast - pad, to: base.to - SITE.magVarEast + pad, span: baseSpan + 2 * pad };
  const list = SITE.runways.map((r, i) => {
    const c = components(windMag, spd, r.hdg);
    c._i = i;                                    // own slot: same-named runways never overwrite each other
    if (gst > spd) {                             // always worked out (cautions use it); SHOW_GUSTS: display only
      const g = components(windMag, gst, r.hdg);
      if (g.xw > c.xw) c.gxw = g.xw;
      if (g.hwRaw < -EPS && -g.hw > Math.max(0, -c.hw)) c.gtw = -g.hw;
    }
    if (rangeMag) {
      const w = rangeWorst(rangeMag, Math.max(spd, gst), r.hdg);
      // Upper bounds ("≤"): rounded up, so 20.4 shows as ≤21, never ≤20
      const vx = Math.ceil(w.xw - 1e-9), vt = Math.ceil(w.tw - 1e-9);
      if (vx > Math.max(c.xw, c.gxw || 0)) c.vxw = vx;
      if (vt > 0 && vt > Math.max(c.hw < 0 ? -c.hw : 0, c.gtw || 0)) c.vtw = vt;
    }
    return { ...r, ...c };
  }).sort((a, b) => pavedFirst(a, b) || b.hwRaw - a.hwRaw || a.xw - b.xw); // unrounded headwind
  // Paved preferred, but say so when an unpaved end has at least 5 kt more headwind
  const ub = !list[0].surf ? list.find((r) => r.surf && r.hwRaw >= list[0].hwRaw + 5) : null;
  // Ranking stays by headwind; but say so when another end (same surface preference) has at
  // least 5 kt less worst-case tailwind (sustained, gust or in the range)
  const worstTW = (r) => Math.max(r.hw < 0 ? -r.hw : 0, r.gtw || 0, r.vtw || 0);
  const lessTW = list.find((r) => r !== list[0] && pavedFirst(r, list[0]) <= 0 && worstTW(r) <= worstTW(list[0]) - 5) || null;
  return { mode: "wind", list, rangeBad: !!(range && range.bad), rangeOdd: !!(range && range.odd), unpavedBetter: ub || null, lessTW }; // every runway end, best first
}
