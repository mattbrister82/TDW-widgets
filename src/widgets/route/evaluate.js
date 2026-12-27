// ---------- Model at a point ----------
// Open-Meteo pressure-level forecast (per route point: hourly time in Unix seconds; per level
// temperature °C, cloud cover %, geopotential height m, wind speed kt, wind direction ° true;
// freezing_level_height m). Every value is checked before use; one that is missing or out of range
// is unknown, never 0. Geopotential heights must rise level by level (a level out of order is
// dropped). Levels under the terrain hold the model's filler values and are never used as air.
const MODEL_OK = { t: [-90, 60], c: [0, 100], ws: [0, 300], wd: [0, 360], z: [-500, 16000], frz: [0, 8000] };
const inRange = (v, k) => (v !== null && v >= MODEL_OK[k][0] && v <= MODEL_OK[k][1] ? v : null);
// Valid levels for model point j, hour k (feet, sorted by height): cached on the model point
function modelLevels(model, j, k) {
  const pt = model[j], h = pt && pt.hourly;
  if (!h) return null;
  pt._lv = pt._lv || {};
  if (pt._lv[k] !== undefined) return pt._lv[k];
  const val = (name) => { const a = h[name]; return Array.isArray(a) ? num(a[k]) : null; };
  const out = [];
  for (const L of LEVELS) {                                      // 1000 hPa first: heights must rise
    const z = inRange(val(`geopotential_height_${L}hPa`), "z");
    if (z === null || (out.length && z * 3.28084 <= out[out.length - 1].z)) continue;
    const ws = inRange(val(`wind_speed_${L}hPa`), "ws"), wd = inRange(val(`wind_direction_${L}hPa`), "wd");
    out.push({ L, z: z * 3.28084, t: inRange(val(`temperature_${L}hPa`), "t"), c: inRange(val(`cloud_cover_${L}hPa`), "c"),
      ws: ws !== null && wd !== null ? ws : null, wd: ws !== null && wd !== null ? wd : null });
  }
  const fz = inRange(val("freezing_level_height"), "frz");
  return (pt._lv[k] = out.length >= 2 ? { lv: out, frzFt: fz !== null ? fz * 3.28084 : null } : null);
}
// The model hours around time ms for point j: [[k, weight], ...]; estimated = outside the hours
// given (up to 30 min past the first or last: that hour, marked); null = no forecast for that time
function modelHours(model, j, ms) {
  const h = model[j] && model[j].hourly;
  if (!h || !Array.isArray(h.time)) return null;
  // Each valid time kept with its own index, then sorted (review, 13 Dec 2026: out-of-order times had
  // been dropped, so an exact hour could be skipped). A time given more than once is ambiguous (which
  // sample is it?): none of its samples is used, and the gap rule below then decides what is bridged.
  if (!h._t) {
    const pairs = h.time.map((t, i) => [num(t), i]).filter(([t]) => t !== null && t > 1e9);
    const n = new Map();
    for (const [t] of pairs) n.set(t, (n.get(t) || 0) + 1);
    h._t = pairs.filter(([t]) => n.get(t) === 1).sort((x, y) => x[0] - y[0]).map(([t, i]) => [t * 1000, i]);
  }
  const T = h._t;
  if (!T.length) return null;
  if (ms <= T[0][0]) return ms >= T[0][0] - 1800000 ? { ks: [[T[0][1], 1]], est: ms < T[0][0] - 60000 } : null;
  if (ms >= T[T.length - 1][0]) return ms <= T[T.length - 1][0] + 1800000 ? { ks: [[T[T.length - 1][1], 1]], est: ms > T[T.length - 1][0] + 60000 } : null;
  let i = 1;
  while (T[i][0] < ms) i++;
  const [t0, k0] = T[i - 1], [t1, k1] = T[i];
  if (t1 === ms) return { ks: [[k1, 1]], est: false };          // exactly a forecast hour: used, gap before or not
  if (t1 - t0 > 3 * 3600000) return null;                      // a gap in the hours: not bridged
  const f = (ms - t0) / (t1 - t0);
  return { ks: [[k0, 1 - f], [k1, f]], est: false };
}
const RAD_M = Math.PI / 180;
const toUV = (spd, dir) => [-spd * Math.sin(dir * RAD_M), -spd * Math.cos(dir * RAD_M)];
const fromUV = (u, v) => ({ spd: Math.hypot(u, v), dir: (Math.atan2(-u, -v) / RAD_M + 360) % 360 });
// Values at altitude ft in one hour's levels. groundFt: the terrain there (levels at or below it
// aren't air); unknown ground: all levels used, marked estimated. Between two levels a value
// missing at one of them is used from the other only within the nearer quarter (marked partial).
// Below the lowest air level (the layer next to the ground): that level's values, the nearest the
// model has (surface = true; routine near airports, so not counted as estimated).
function levelValues(L, ft, groundFt) {
  const air = groundFt === null || groundFt === undefined ? L.lv : L.lv.filter((x) => x.z > groundFt);
  if (!air.length || ft > air[air.length - 1].z + 500) return null;   // above the model's top: none
  const q = { est: groundFt === null || groundFt === undefined, partial: false };
  let a, b, f;
  if (ft <= air[0].z) { a = b = air[0]; f = 0; if (ft < air[0].z - 100) q.surface = true; }
  else if (ft >= air[air.length - 1].z) { a = b = air[air.length - 1]; f = 0; }
  else { const i = air.findIndex((x) => x.z >= ft); a = air[i - 1]; b = air[i]; f = (ft - a.z) / (b.z - a.z); }
  const lerp = (x, y) => {
    if (x !== null && y !== null) return x + (y - x) * f;
    q.partial = true;
    return x !== null && f <= 0.25 ? x : y !== null && f >= 0.75 ? y : null;
  };
  const ua = a.ws !== null ? toUV(a.ws, a.wd) : null, ub = b.ws !== null ? toUV(b.ws, b.wd) : null;
  let uv = null;
  if (ua && ub) uv = [ua[0] + (ub[0] - ua[0]) * f, ua[1] + (ub[1] - ua[1]) * f];
  else { q.partial = true; uv = ua && f <= 0.25 ? ua : ub && f >= 0.75 ? ub : null; }
  return { t: lerp(a.t, b.t), c: lerp(a.c, b.c), uv, q, air };
}
// Freezing levels from one hour's air levels: each change of sign above the ground. More than one =
// a warm layer aloft, flagged only with cloud (60%+) in or above it (moisture that could fall
// through it as freezing rain or drizzle); a clear-night surface inversion alone isn't flagged.
function warmLayer(air) {
  const a = air.filter((x) => x.t !== null);
  let n = 0, warm = false;
  for (let q = 1; q < a.length; q++) if ((a[q - 1].t > 0) !== (a[q].t > 0)) n++;
  if (n > 1) { const wi = a.findIndex((x, q) => q > 0 && x.t > 0 && a[q - 1].t <= 0); warm = wi > 0 && a.slice(wi).some((x) => x.c !== null && x.c >= ICE_CLOUD_PCT); }
  return { n, warm };
}
// Model values at point j, time ms (between the two hours around it), altitude ft:
// { t, c, wind, levels, frzFt, frzN, warmAloft, q: { est, partial } } or null (unavailable).
// A value known in only one of the two hours is used only when that hour is the nearer (partial).
function modelAt(model, j, ms, ft, groundFt = null) {
  const hrs = modelHours(model, j, ms);
  if (!hrs) return null;
  const got = hrs.ks.map(([k, w]) => { const L = modelLevels(model, j, k); const v = L && levelValues(L, ft, groundFt); return v ? { w, L, v } : { w, miss: true }; });
  const ok = got.filter((x) => !x.miss);
  if (!ok.length || ok.reduce((a, x) => a + x.w, 0) < 0.5) return null;
  const q = { est: hrs.est || ok.some((x) => x.v.q.est), partial: ok.length < got.length || ok.some((x) => x.v.q.partial) };
  const mix = (get) => {
    const xs = ok.map((x) => [get(x), x.w]).filter(([v]) => v !== null && v !== undefined);
    const w = xs.reduce((a, [, ww]) => a + ww, 0);
    if (xs.length < ok.length) q.partial = true;
    return w >= 0.5 ? xs.reduce((a, [v, ww]) => a + v * ww, 0) / w : null;
  };
  const u = mix((x) => (x.v.uv ? x.v.uv[0] : null)), v = mix((x) => (x.v.uv ? x.v.uv[1] : null));
  const near = ok.reduce((a, x) => (x.w > a.w ? x : a));
  const wl = warmLayer(near.v.air);
  return { t: mix((x) => x.v.t), c: mix((x) => x.v.c), wind: u !== null && v !== null ? fromUV(u, v) : null,
    levels: near.v.air, frzFt: mix((x) => x.L.frzFt), frzN: wl.n, warmAloft: wl.warm, q };
}
// Model values at distance s along the route: between the two model points around it (by
// distance). A point with no values is left out only when the other is the nearer (partial).
function wxAt(model, mpts, s, ms, ft, groundFt = null) {
  if (!model || !mpts.length) return null;
  let j = mpts.findIndex((p) => p.s >= s);
  if (j <= 0) return modelAt(model, j === 0 ? 0 : mpts.length - 1, ms, ft, groundFt);
  const f = (s - mpts[j - 1].s) / (mpts[j].s - mpts[j - 1].s || 1);
  const a = modelAt(model, j - 1, ms, ft, groundFt), b = modelAt(model, j, ms, ft, groundFt);
  if (!a || !b) { const x = f < 0.5 ? a : b; if (x) x.q = { ...x.q, partial: true }; return x; }
  const lin = (x, y) => (x === null || y === null ? (f < 0.5 ? x : y) : x + (y - x) * f);
  let wind = null;
  if (a.wind && b.wind) { const ua = toUV(a.wind.spd, a.wind.dir), ub = toUV(b.wind.spd, b.wind.dir); wind = fromUV(ua[0] + (ub[0] - ua[0]) * f, ua[1] + (ub[1] - ua[1]) * f); }
  else wind = f < 0.5 ? a.wind : b.wind;
  const partial = a.q.partial || b.q.partial || (a.t === null) !== (b.t === null) || (a.c === null) !== (b.c === null) || !a.wind !== !b.wind;
  return { t: lin(a.t, b.t), c: lin(a.c, b.c), wind, levels: (f < 0.5 ? a : b).levels, frzFt: lin(a.frzFt, b.frzFt),
    frzN: Math.max(a.frzN, b.frzN), warmAloft: a.warmAloft || b.warmAloft, q: { est: a.q.est || b.q.est, partial } };
}
const headwind = (wind, crs) => (wind ? wind.spd * Math.cos((wind.dir - crs) * RAD) : 0);   // + = headwind
// Ground speed (the wind triangle): groundSpeed() in core/flight-profile.js

// ---------- Hazards ----------
//@include {"file": "core/areas.js"}
// Altitudes, by feed (from AWC answers, checked against recorded answers, Nov 2026; no guessing
// by size): G-AIRMET base/top/fzlbase/fzltop are text in hundreds of feet ("120" = 12,000;
// "SFC"; base "FZL" = the freezing level); SIGMET altitudeLow1/Low2/Hi1/Hi2 and CWA base/top are
// feet ("BTN FL240 AND FL370" comes as altitudeLow1 24000, altitudeHi2 37000). A value that can't
// be read, or a feet value from 1 to 999, is unknown: the area is then taken from the surface up
// (never narrowed) and counted.
const GAIR_HUNDREDS = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const t = String(v).trim().toUpperCase();
  if (t === "SFC") return 0;
  if (t === "FZL") return "FZL";
  return /^\d{1,3}$/.test(t) ? Number(t) * 100 : undefined;           // undefined = unreadable
};
const FEET = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = num(v);
  return n === null || n < 0 || n > 70000 || (n > 0 && n < 1000) ? undefined : n;
};
// A time from the feeds: Unix seconds, milliseconds or ISO text
const tms = (v) => { const n = num(v); return n !== null ? (n < 1e12 ? n * 1000 : n) : typeof v === "string" ? Date.parse(v) : NaN; };
// Fine-point indexes inside an area at the time each point is passed (when: ms -> bool). A segment
// between two points that crosses the area's edge adds both (a narrow area between samples).
// g (optional): this area's saved answers for these positions ({ in: [], cross: [] }, filled as
// they're needed), so profiles over the same points at other times and altitudes don't test the
// same points again. Same tests, in the same order of need: never more work than without it.
function areaIdx(fine, area, when, g) {
  const inPt = g ? (i) => (g.in[i] !== undefined ? g.in[i] : (g.in[i] = inArea(fine[i], area))) : (i) => inArea(fine[i], area);
  const crossSeg = g ? (i) => (g.cross[i] !== undefined ? g.cross[i] : (g.cross[i] = segCrossesArea(fine[i - 1], fine[i], area)))
    : (i) => segCrossesArea(fine[i - 1], fine[i], area);
  const inside = fine.map((p, i) => when(p.ms, i) && inPt(i));
  const idx = new Set();
  fine.forEach((p, i) => {
    if (inside[i]) idx.add(i);
    else if (i && !inside[i - 1] && when(p.ms, i) && when(fine[i - 1].ms, i - 1) && crossSeg(i)) { idx.add(i - 1); idx.add(i); }
  });
  return [...idx].sort((x, y) => x - y);
}
// Advisory geometry worked out once for a route's points and reused by every profile over them
// (review of #138: each candidate altitude parsed every polygon and tested every point again).
// Only positions are shared: each profile still applies its own passing times, snapshots, validity
// windows and altitudes. Used only for the same points (count and every position must match).
const geoPos = (fine) => fine.map((p) => `${p.lat},${p.lon}`).join(";");
function hazardGeo(fine) { return { n: fine.length, pos: geoPos(fine), recs: new Map() }; }
const geoFits = (geo, fine) => !!geo && geo.n === fine.length && geo.pos === geoPos(fine);
// A record's area (parsed once) and its saved point answers; g.in null when not shared
function geoRecOf(geo, rec) {
  if (!geo) return { area: areaOf(rec), in: null };
  let g = geo.recs.get(rec);
  if (!g) geo.recs.set(rec, (g = { area: areaOf(rec), in: [], cross: [] }));
  return g;
}
// The advisories a "nothing found" summary speaks for (G-AIRMET, SIGMET, CWA) all loaded and reaching
// time ms: SIGMETs and CWAs are only those in effect now (about 4 h and 2 h), G-AIRMETs reach their
// last snapshot covered for every hazard (+90 min). cv: the run's coverage ({ gair, sig, cwa, gairEnd })
function advisoriesCover(cv, ms, now) {
  return !!(cv && cv.gair && cv.sig && cv.cwa) && Number.isFinite(ms) && ms <= cv.gairEnd && ms <= now + 4 * 3600000 && ms <= now + 2 * 3600000;
}
// Every advisory area along the route at the time you'd be there:
// [{ kind, label, base, top, fzlFt, idx: [fine point indexes], src }] plus counts of what
// couldn't be read (unread: { gair, sig, cwa }, alt: altitudes unreadable) and of points no
// G-AIRMET snapshot covers (gairUncovered).
// gair: { list, snaps: { hazard: [snapshot times] } }. G-AIRMET snapshots are every 3 h; a point uses
// that hazard's snapshot nearest its time, within 90 min; a snapshot with no area for a hazard means none then
// (an earlier snapshot's area is never carried forward).
// geo (optional): hazardGeo(fine) from an earlier call over the same points (see above)
function hazardsAlong(fine, gair, sigs, cwas, geo) {
  const out = [], unread = { gair: 0, sig: 0, cwa: 0 };
  if (!geoFits(geo, fine)) geo = null;               // other points: nothing shared
  const geoRec = (rec) => geoRecOf(geo, rec);
  // Advisories on the route whose altitudes can't be read (drawn from the surface up). Counted only
  // when the advisory reaches the route at the times you'd pass (owner, 20 Dec 2026: every SIGMET and
  // CWA in the country, and every G-AIRMET near the route, had been counted, so the line could be
  // about one hundreds of miles away). altBadWhat: what each said, for the log.
  let altBad = 0;
  const altBadWhat = [];
  const said = (src, rec, fields) => `${src} ${String(rec.hazard || "").toUpperCase()} ${fields.map((k) => `${k}=${JSON.stringify(rec[k] ?? null)}`).join(" ")}`;
  const hz = { ICE: "ICE", "TURB-HI": "TURB", "TURB-LO": "TURB", IFR: "IFR", MT_OBSC: "MTN OBSC" };
  // Snapshot times answered, for each hazard ({ ICE: [...], ... }); a point is covered only when every
  // hazard has a snapshot near its time (no times anywhere: no G-AIRMETs at all, nothing to cover)
  const sn = gair && gair.snaps && !Array.isArray(gair.snaps) ? gair.snaps : { ALL: gair && Array.isArray(gair.snaps) ? gair.snaps : [] };
  const snapOf = (h, ms) => { const t0 = sn[h] || sn.ALL || []; let best = null, d = Infinity; for (const t of t0) { const dd = Math.abs(t - ms); if (dd < d) { d = dd; best = t; } } return d <= 90 * 60000 ? best : null; };
  // The nearest snapshot depends only on the hazard and the point's time: worked out once per hazard
  // and point in this call (review of #138: searched again for every record at every point)
  const perPoint = (f) => { const memo = new Map(); return (h, list, i) => { let a = memo.get(h); if (!a) memo.set(h, (a = new Array(fine.length)));
    return a[i] !== undefined ? a[i] : (a[i] = f(h, list, fine[i].ms)); }; };
  const snapAt = perPoint((h, _l, ms) => snapOf(h, ms));
  const anyTimes = Object.values(sn).some((t) => t.length);
  out.gairUncovered = anyTimes ? fine.filter((p) => Object.keys(sn).some((h) => snapOf(h, p.ms) === null)).length : 0;
  // The same for the times a hazard's areas are listed for (gair.shown), when given
  const shownAt = perPoint((_h, list, ms) => { let t = null, d = Infinity; for (const x of list) { const dd = Math.abs(x - ms); if (dd < d) { d = dd; t = x; } } return d > 90 * 60000 ? null : t; });
  const bands = {};
  for (const g of (gair && gair.list) || []) {
    if (!g || !hz[g.hazard]) continue;
    const gg = geoRec(g), vt = Date.parse(g.validTime), area = gg.area;
    if (!Number.isFinite(vt) || !area) { unread.gair++; continue; }
    let base = GAIR_HUNDREDS(g.base), top = GAIR_HUNDREDS(g.top);
    const fzl = GAIR_HUNDREDS(g.fzlbase);
    const bad = base === undefined || top === undefined || top === "FZL";
    if (bad) { base = 0; top = null; }
    // Drawn at the snapshot nearest each point's time among the times its hazard's areas are listed for
    // (gair.shown: includes a hazard that isn't covered because one of its records was unreadable)
    const shownT = gair && gair.shown && Array.isArray(gair.shown[g.hazard]) ? gair.shown[g.hazard] : null;
    const at = (ms, i) => { const t = shownT ? shownAt(g.hazard, shownT, i) : snapAt(g.hazard, null, i);
      return t !== null && Math.abs(t - vt) < 5 * 60000; };
    const idx = areaIdx(fine, area, at, gg.in ? gg : null);
    if (!idx.length) continue;
    if (bad) { altBad++; altBadWhat.push(said("G-AIRMET", g, ["base", "top"])); }
    const k = `${g.hazard}|${base}|${top}`;
    const b = bands[k] = bands[k] || { kind: g.hazard, label: hz[g.hazard], base, top, fzlFt: null, idx: new Set(), src: "G-AIRMET" };
    idx.forEach((i) => b.idx.add(i));
    if (base === "FZL" && typeof fzl === "number") b.fzlFt = b.fzlFt === null ? fzl : Math.min(b.fzlFt, fzl);
  }
  for (const b of Object.values(bands)) out.push({ ...b, idx: [...b.idx].sort((x, y) => x - y) });
  // SIGMETs and CWAs: those in effect now (or starting within 30 min) at the times you'd pass
  const advisory = (rec, src) => {
    const gg = geoRec(rec), area = gg.area;
    const vf = tms(src === "SIGMET" ? rec.validTimeFrom : rec.validTimeFrom ?? rec.validFrom);
    const vt = tms(src === "SIGMET" ? rec.validTimeTo : rec.validTimeTo ?? rec.validTo);
    if (!area || !Number.isFinite(vf) || !Number.isFinite(vt) || vt <= vf) return false;
    let base, top, bad = false;
    if (src === "SIGMET") {
      const lows = [FEET(rec.altitudeLow1), FEET(rec.altitudeLow2)], highs = [FEET(rec.altitudeHi1), FEET(rec.altitudeHi2)];
      if ([...lows, ...highs].includes(undefined)) { bad = true; base = 0; top = null; }
      else { const l = lows.filter((v) => v !== null), h = highs.filter((v) => v !== null); base = l.length ? Math.min(...l) : 0; top = h.length ? Math.max(...h) : null; }
    } else {
      base = FEET(rec.base ?? rec.altitudeLow1); top = FEET(rec.top ?? rec.altitudeHi1);
      if (base === undefined || top === undefined) { bad = true; base = 0; top = null; }
      base = base ?? 0;
    }
    const idx = areaIdx(fine, area, (ms) => ms >= vf - 1800000 && ms <= vt, gg.in ? gg : null);
    if (!idx.length) return true;
    if (bad) { altBad++; altBadWhat.push(said(src, rec, src === "SIGMET" ? ["altitudeLow1", "altitudeLow2", "altitudeHi1", "altitudeHi2"] : ["base", "top", "altitudeLow1", "altitudeHi1"])); }
    const kind = String(rec.hazard || "").toUpperCase();
    if (src === "SIGMET") out.push({ kind: `SIG-${kind}`, label: `${kind === "CONVECTIVE" || kind === "CONV" ? "CONVECTIVE" : kind} SIGMET`, base, top, idx, src, sev: rec.severity });
    else out.push({ kind: `CWA-${kind}`, label: `CWA${kind ? ` ${kind}` : ""}`, base, top, idx, src });
    return true;
  };
  for (const r of sigs || []) if (!r || !advisory(r, "SIGMET")) unread.sig++;
  for (const r of cwas || []) if (!r || !advisory(r, "CWA")) unread.cwa++;
  out.unread = unread; out.altBad = altBad; out.altBadWhat = altBadWhat;
  return out;
}
// The lower edge of an advisory at a point: the freezing level for "FZL" bases (the lower of the
// G-AIRMET's own lowest freezing level and the model's there; neither known: the surface)
function hzBase(h, frzFt) {
  if (h.base !== "FZL") return h.base ?? 0;
  const v = [h.fzlFt, frzFt].filter((x) => x !== null && x !== undefined && Number.isFinite(x));
  return v.length ? Math.min(...v) : 0;
}

// ---------- Surface strip ----------
// Flight category at a station at time ms: the METAR near now, else the TAF; worst TEMPO/PROB too
function stationCat(st, ms) {
  const nowMs = Date.now();
  if (st.obs && Math.abs(ms - nowMs) <= 75 * 60000 && st.obs.cat !== "UNK") return { cat: st.obs.cat, src: "obs" };
  if (st.taf) {
    // The newest TAF in effect then (st.tafs: newest first). An older one counts only until a newer one
    // starts, or when it starts after that one ends (the next period): never one a newer one had replaced
    const t = ms / 1000, tafs = st.tafs || [st.taf];
    const taf = tafs.find((x, k) => t >= x.validTimeFrom && t < x.validTimeTo && !tafs.slice(0, k).some((n) => t >= n.validTimeFrom && x.validTimeFrom < n.validTimeTo));
    const p = taf ? prevailingAt(taf, t) : null;
    if (p) {
      let tempo = null;
      for (const g of taf.fcsts.filter(isTemp)) {
        if (!(g.timeFrom <= t && (g.timeTo || 0) > t)) continue;
        const hasSky = cloudsOf(g).length || (g.vertVis !== null && g.vertVis !== undefined);
        const given = g.visib !== null && g.visib !== undefined && g.visib !== "";
        const c = category(hasSky ? ceilingOf(g) : p.ceil, given ? parseVis(g.visib) : p.vis, hasSky ? skyKnown(g) : p.sky);
        if (c !== "UNK" && RANK[c] > RANK[p.cat] && (!tempo || RANK[c] > RANK[tempo])) tempo = c;
      }
      return { cat: p.cat, tempo, src: "taf", savedAt: taf._savedAt };
    }
  }
  return { cat: "UNK", src: "none" };
}

