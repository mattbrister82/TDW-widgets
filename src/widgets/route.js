// TDW Route — large Home Screen widget for Scriptable: weather along your route
// Parameter: FROM [WAYPOINTS] TO ALTITUDE [departure] [IFR] [power] [FUEL] [RES], e.g. "T82 MTJ 14000", "TDW CDS SNL 9500",
// "TDW SAF FL150 +2H", "TDW LBB 9500 7:30PM" (up to 4 waypoint airports; straight legs between).
// Run in the Scriptable app, it asks for the route instead.
// Shows a cross-section of the route (terrain, your estimated climb/cruise/descent, model clouds,
// estimated icing, the freezing level, G-AIRMET icing/turbulence boxes, SIGMETs, CWAs, mountain
// obscuration, PIREPs of icing and turbulence), a surface strip from TAFs at your passing time,
// rows for current METARs and LAMP / GFS MOS / NWS forecasts (LAMP thunderstorm chance as ⚡),
// winds aloft with time en route, the fastest altitude by the model's winds, and the hazards.
// Data: Open-Meteo weather model (clouds, temperatures, winds by pressure level; 90 m terrain),
// aviationweather.gov G-AIRMETs, SIGMETs, CWAs, PIREPs, METARs and TAFs; LAMP and GFS MOS from the
// Iowa Environmental Mesonet; sky cover from the weather.gov forecast grid. Times are the phone's.
// The icing shown from the model is a rough estimate (cloud at 0 to -16 °C), NOT the FAA icing
// forecast (CIP/FIP); turbulence comes only from G-AIRMETs, SIGMETs, CWAs and PIREPs (no GTG).
// Climb and cruise follow the SR22T AFM (P/N 44767-001 Rev 1) Section 5 tables: cruise climb at
// 120 KIAS (5-38/39) and cruise at 75% power (55/65/85% by Parameter; 5-40 to 5-42), flown as one
// time-stepped profile (core/flight-profile.js) with the model's winds and temperatures, so ETE,
// fuel and weather passing times all come from the same profile. Those pages are marked NOT FAA
// APPROVED (manufacturer data). The descent (no AFM table) is a planning estimate.
// Options: 55% / 65% / 85% power, FUEL80 (usable gal at start), RES60 (reserve minutes, 45 default).
// Terrain is the 90 m elevation model sampled every ~2.5 nm on the route line: no obstacles and
// nothing off the line, so it never establishes terrain or obstacle clearance.
// The altitude comparison is by the model's winds only: not a recommendation, and not a check of
// weather, terrain or the cruising-altitude rules for each leg.
// ADVISORY ONLY: not a briefing. Get a full weather briefing before flight.

//@include {"file": "core/airport.js"}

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
//@drop {"function": "widgetSize"}

//@include {"file": "widgets/route/setup.js"}
// ---------- Profile ----------
//@include {"file": "core/atmosphere.js"}
//@include {"file": "core/flight-profile.js"}
// Cruise-climb table from sea level at a pressure altitude (ft): { min, gal, nm }
function climbAt(pa) {
  const h = Math.min(25000, Math.max(0, pa)), i = Math.min(24, Math.floor(h / 1000)), f = (h - i * 1000) / 1000;
  const r = (k) => CLIMB_TABLE[i][k] + (CLIMB_TABLE[i + 1][k] - CLIMB_TABLE[i][k]) * f;
  return { min: r(0), gal: r(1), nm: r(2) };
}
// Cruise at a power setting: AFM table by altitude (ft MSL; indicated altitude used) and the
// temperature's deviation from standard at the pressure altitude, minus the A/C and EVS losses.
// Flags (never silent): gray = a gray (may not be achievable) cell takes part; tempOut = colder
// or hotter than the table's ±30 °C (the edge column used); altOut = below 2,000 or above 25,000
// (the edge row used); noTemp = no temperature (standard used).
function cruiseAt(power, ind, pa, oat) {
  const T = CRUISE[power].rows, flags = {};
  if (ind < T[0][0] || ind > T[T.length - 1][0]) flags.altOut = true;
  const h = Math.min(T[T.length - 1][0], Math.max(T[0][0], ind));
  let i = T.findIndex((r) => r[0] >= h);
  if (i <= 0) i = 1;
  const A = T[i - 1], B = T[i], f = (h - A[0]) / (B[0] - A[0]);
  if (oat === null || oat === undefined || !Number.isFinite(oat)) flags.noTemp = true;
  const dev0 = flags.noTemp ? 0 : oat - isaTempC(pa);
  if (dev0 < -30 || dev0 > 30) flags.tempOut = true;
  const d = Math.max(-30, Math.min(30, dev0));
  // Columns used: ISA-30/ISA when colder, ISA/ISA+30 when warmer; and their weights
  const [c0, c1, g] = d >= 0 ? [2, 3, d / 30] : [2, 1, -d / 30];
  const col = (k) => A[k] + (B[k] - A[k]) * f;
  // Gray ("may not be achievable") only where the gray value itself applies (owner, 10 Dec 2026): at
  // a row in use, every temperature column used is gray, e.g. ISA+30 or warmer when only the ISA+30
  // column is gray. Between a gray and a clear column (ISA+2 at 75%) it isn't flagged.
  const tw = [[c0, 1 - g], [c1, g]].filter(([, w]) => w > 1e-9);
  if ([[A, 1 - f], [B, f]].some(([r, w]) => w > 1e-9 && tw.every(([k]) => r[k + 3]))) flags.gray = true;
  const tas = col(c0) + (col(c1) - col(c0)) * g - AC_CRUISE_LOSS_KT - EVS_CRUISE_LOSS_KT;
  return { tas, gph: CRUISE[power].gph, flags };
}
// Minutes above a cabin pressure altitude, and when first crossed: pts [{ ms, pa }]
function o2Exposure(pts) {
  const above = (k) => {
    let ms = 0, first = null;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dt = b.ms - a.ms;
      if (a.pa > k && b.pa > k) { ms += dt; first = first ?? a.ms; }
      else if (a.pa > k || b.pa > k) {
        const tc = a.ms + (dt * (k - a.pa)) / (b.pa - a.pa);               // crossing time
        if (a.pa > k) { ms += tc - a.ms; first = first ?? a.ms; } else { ms += b.ms - tc; first = first ?? tc; }
      }
    }
    return { min: ms / 60000, first };
  };
  return { top: Math.max(...pts.map((q) => q.pa)), a125: above(12500), a14: above(14000), a15: above(15000) };
}
// The SR22T's performance for the flight model
function sr22tPerf(power) {
  return {
    climbTable: CLIMB_TABLE,
    hotFactor: (dev) => 1 + (CLIMB_HOT_PCT_PER_10C / 100) * (Math.max(0, dev) / 10),
    cruise: (ind, pa, oat) => cruiseAt(power, ind, pa, oat),
    descent: { fpm: DESCENT_FPM, maxFpm: DESCENT_MAX_FPM, tas: DESCENT_KTAS, gph: CRUISE[power].gph },
  };
}
// Fuel (gal) from the profile: start/taxi/takeoff, climb, cruise, descent; then what's left and
// the reserve. start = usable fuel at engine start (null: not given, full tanks assumed and said).
function fuelPlan(pr, power, start, resMin) {
  const f = { taxi: TAXI_GAL, climb: pr.fuel.climb, cruise: pr.fuel.cruise, descent: pr.fuel.descent };
  f.total = f.taxi + f.climb + f.cruise + f.descent;
  f.start = start ?? USABLE_GAL; f.assumedFull = start === null || start === undefined;
  f.land = f.start - f.total;
  f.gph = CRUISE[power].gph;
  f.resMin = resMin; f.resGal = (CRUISE[power].gph * resMin) / 60;
  f.enduranceMin = (Math.max(0, f.land) / CRUISE[power].gph) * 60;   // at the chosen power
  f.short = f.land < 0; f.underRes = !f.short && f.land < f.resGal;
  return f;
}

//@include {"file": "widgets/route/load.js"}
//@include {"file": "widgets/route/evaluate.js"}
//@include {"file": "widgets/route/draw.js"}
// ---------- Run ----------
let widget;
try {
  if (ROUTE_PARAM.err) throw Object.assign(new Error(`Parameter: ${ROUTE_PARAM.err}`), { user: true });
  NET_OK = () => remainingS() > 4;
  NET_TIMEOUT = () => Math.max(2, Math.min(10, remainingS() - 2));
  const P = ROUTE_PARAM;
  // #62 saved the complete LAMP/MOS files (~3 MB each): removed
  try { const fm0 = FileManager.local(); for (const n of ["lamp", "mos"]) { const p0 = cachePath(n); if (fm0.fileExists(p0)) fm0.remove(p0); } } catch (e) { /* next time */ }
  const aps = await withTimeout(Promise.all(P.codes.map((c) => airportInfo(c).catch(() => null))), Math.max(1, remainingS() - 16)).catch(() => P.codes.map(() => null));
  const missing = P.codes.filter((c, i) => !aps[i]).map(disp);
  const amb = P.codes.filter((c, i) => !aps[i]).map((c) => [c, OFFLINE_AMBIGUOUS[c] || OFFLINE_AMBIGUOUS[c.replace(/^K(?=[A-Z]{3}$)/, "")]]).find((x) => x[1]);
  if (missing.length) throw Object.assign(new Error(amb ? `${disp(amb[0])}: code used by several airports in the airport data (${amb[1].slice(0, 3).join(", ")}): use the ICAO or FAA code`
    : `Couldn't find ${missing.join(", ")} (check the code; offline data from the Airport Directory script helps)`), { user: true });
  const A = aps[0], B = aps[aps.length - 1];
  // Legs between the airports (a straight line when there are no waypoints); s = nm from the start
  const legs = [];
  let D = 0;
  for (let i = 0; i + 1 < aps.length; i++) { const d = distNm(aps[i], aps[i + 1]); legs.push({ a: aps[i], b: aps[i + 1], d, s0: D }); D += d; }
  const pointAt = (s) => { const L = legs.find((l) => s <= l.s0 + l.d) || legs[legs.length - 1]; return gcPoint(L.a, L.b, L.d ? Math.min(1, Math.max(0, (s - L.s0) / L.d)) : 0); };
  const apS = aps.map((ap, k) => (k === 0 ? 0 : k === aps.length - 1 ? D : legs[k].s0));
  if (D < 5) throw Object.assign(new Error("The airports are less than 5 nm apart"), { user: true });
  if (D > MAX_ROUTE_NM) throw Object.assign(new Error(`Route is ${Math.round(D)} nm: over ${MAX_ROUTE_NM} nm isn't drawn`), { user: true });
  // Field elevations: from the airport data, else the ground elevation there; never assumed sea level
  // No published elevation: the terrain model's at that spot, marked as an estimate (said)
  for (const ap of [A, B]) if (num(ap.elevFt) === null) { ap.elevFt = await groundElevFt(ap.lat, ap.lon); ap.elevEst = num(ap.elevFt) !== null; }
  const noElev = [A, B].filter((ap) => num(ap.elevFt) === null).map((ap) => disp(ap.id));
  if (noElev.length) throw Object.assign(new Error(`No field elevation for ${noElev.join(" or ")} (try again with a connection, or run the Airport Directory script)`), { user: true });
  const e0 = num(A.elevFt), e1 = num(B.elevFt);
  if (!P.fl && P.alt < Math.max(e0, e1) + 500) throw Object.assign(new Error(`Altitude ${ftText(P.alt)} ft is less than 500 ft above ${e0 >= e1 ? disp(A.id) : disp(B.id)} (${ftText(Math.max(e0, e1))} ft)`), { user: true });
  // Points along the route (passing times and altitudes come from the flight profile)
  const mk = (n) => Array.from({ length: n }, (_, i) => { const s = (i / (n - 1)) * D; return { ...pointAt(s), s }; });
  const fineN = Math.min(400, Math.max(FINE_POINTS, Math.ceil(D / FINE_SPACING_NM) + 1));
  const modelN = Math.min(MODEL_MAX_POINTS, Math.max(MODEL_POINTS, Math.ceil(D / MODEL_SPACING_NM) + 1));
  const fine = mk(fineN), mpts = mk(modelN);
  const crs = fine.map((p, i) => course(i < fine.length - 1 ? p : fine[i - 1], i < fine.length - 1 ? fine[i + 1] : p));
  const crsAt = (s) => crs[Math.min(fine.length - 1, Math.max(0, Math.round((s / D) * (fine.length - 1))))];
  // Pressure altitude = indicated + paOff, from an altimeter setting once the METARs are in (until
  // then, and when none is found: 0, i.e. PA taken as the altitude, and said)
  let paOff = 0, paSrc = null;
  const perf = sr22tPerf(P.power);
  const topInd = () => (P.fl ? P.alt - paOff : P.alt);    // a flight level is a pressure altitude
  let floor = null;                                       // descent floor along the route (set once the terrain is in)
  const fly = (top, env) => flyProfile({ D, e0, e1, top, paOff, depMs: P.depMs, crsAt, guessKt: 160, floor }, perf, env);
  const profileError = (pr) => Object.assign(new Error(pr.why === "descent" ? `Route too short to descend to ${disp(B.id)} at ${DESCENT_FPM} fpm (planning estimate): no profile`
    : pr.why === "climb" ? `Can't climb to ${disp(B.id)}'s elevation within the route (AFM cruise climb): no profile`
    : pr.why === "too long" ? `Flight time over ${FP_MAX_HOURS} h: no profile` : "Flight profile check failed: not drawn"), { user: true });
  const wstat = { segs: 0, noWind: 0, noProgress: 0, slow: 0 };
  const syncTimes = () => mpts.forEach((p) => { const f = fine.reduce((a, b) => (Math.abs(b.s - p.s) < Math.abs(a.s - p.s) ? b : a)); p.ms = f.ms; });
  const applyProfile = (pr) => {
    fine.forEach((p) => { p.alt = pr.altAt(p.s); p.ms = pr.msAt(p.s); p.phase = pr.phaseAt(p.s); p.pa = p.alt + paOff; });
    syncTimes();
    Object.assign(wstat, { segs: pr.stats.steps, noWind: pr.stats.noWind, noProgress: pr.stats.impossible, slow: pr.stats.slow });
  };
  // First: still air, standard temperature (for which forecast hours to fetch)
  let prof = fly(topInd(), () => null);
  if (!prof.ok) throw profileError(prof);
  applyProfile(prof);
  // Cache key: the codes and their positions, so a moved or corrected airport never reuses saved
  // terrain, model or advisory data for the old position
  const key = `${P.codes.join("-")}@${aps.map((a) => `${a.lat.toFixed(4)},${a.lon.toFixed(4)}`).join(";")}`;
  // Terrain corridor: at every sideEvery-th point, a sample TERRAIN_CORRIDOR_NM each side of the line
  // (local flat-earth offset, fine at 2 nm)
  const sideEvery = Math.max(1, Math.ceil((2 * fineN) / TERRAIN_SIDE_MAX));
  const sideIdx = fine.map((_, i) => i).filter((i) => i % sideEvery === 0 || i === fineN - 1);
  const side = sideIdx.flatMap((i) => [-90, 90].map((turn) => {
    const b = (crs[i] + turn) * (Math.PI / 180), d = TERRAIN_CORRIDOR_NM / 60;
    return { lat: fine[i].lat + d * Math.cos(b), lon: fine[i].lon + (d * Math.sin(b)) / Math.cos(fine[i].lat * (Math.PI / 180)) };
  }));
  // Forecast hours: the still-air time plus 60% (a strong headwind) and 3 h
  const hours = Math.max(2, Math.ceil(((prof.arrMs - Date.now()) / 3600000) * 1.6) + 3);
  // Everything at once, each part on its own (one failing never stops the others)
  const part = (p, name) => withTimeout(p, Math.max(1, remainingS() - 3)).catch((e) => { console.log(`${name}: ${e}`); SOURCES[name] = SOURCES[name] || "failed"; return null; });
  // LAMP and GFS MOS for the airports you named that report weather start as soon as the reports
  // are in (the stations along the way are chosen later)
  // Weather stations in the corridor, spread along the route; departure and destination always.
  // Picked as soon as the station list is in (only the route's shape is needed), so their LAMP, MOS
  // and NWS requests start then, alongside the model and terrain (owner, 12 Dec 2026)
  const pickStations = (sta) => {
    const byId = {};
    for (const m of sta.metars) if (m && /^[A-Z0-9]{3,4}$/.test(String(m.icaoId || "")) && posOk(m.lat, m.lon) && usableAge(m, OBS_MAX_AGE_MINUTES)) {
      const o = byId[m.icaoId] = byId[m.icaoId] || { id: m.icaoId, lat: num(m.lat), lon: num(m.lon) };
      if (!o.m || reportAgeMin(m) < reportAgeMin(o.m)) o.m = m;
    }
    for (const t of sta.tafs) if (t && /^[A-Z0-9]{3,4}$/.test(String(t.icaoId || "")) && posOk(t.lat, t.lon)) {
      const c = cleanGroups(t);
      if (!tafUsable(c)) continue;
      const o = byId[t.icaoId] = byId[t.icaoId] || { id: t.icaoId, lat: num(t.lat), lon: num(t.lon) };
      if (!o.taf || (Date.parse(c.issueTime) || 0) > (Date.parse(o.taf.issueTime) || 0)) o.taf = c;
    }
    const cand = Object.values(byId).map((o) => {
      let best = Infinity, s = 0;
      for (const p of fine) { const d = distNm(o, p); if (d < best) { best = d; s = p.s; } }
      return { ...o, d: best, s };
    }).filter((o) => o.d <= CORRIDOR_NM);
    // The airport's own weather only when the ID matches; another station nearby is a named stand-in
    const isEnd = (o, ap) => [ap.id, shortId(ap.id)].includes(o.id) || o.id === `K${shortId(ap.id)}`;
    // An airport with no weather of its own (e.g. TDW): the nearest one with a TAF or METAR within
    // 15 nm stands in for it (as the other TDW widgets use AMA for TDW), and is named in the strip
    const stand = (ap) => cand.filter((o) => (o.taf || o.m) && distNm(o, ap) <= 15).sort((x, y) => distNm(x, ap) - distNm(y, ap))[0];
    // The airports you name (both ends and any waypoints) are always in the strip
    const ends = aps.map((ap) => { const own = cand.find((o) => isEnd(o, ap)); if (own) return own; const sb = stand(ap); return sb ? { ...sb, via: sb.id } : null; });
    const bins = Math.max(3, MAX_STATIONS - aps.length), picked = [];
    const nearFixed = (o) => apS.some((s0, k) => k && k < aps.length - 1 && Math.abs(o.s - s0) < D / (bins + 1) / 2);
    for (let b = 0; b < bins; b++) {
      const lo = (D * (b + 0.5)) / (bins + 1), hi = (D * (b + 1.5)) / (bins + 1);
      const inBin = cand.filter((o) => o.s >= lo && o.s < hi && !ends.includes(o) && !nearFixed(o) && (o.taf || o.m));
      inBin.sort((x, y) => (y.taf ? 1 : 0) - (x.taf ? 1 : 0) || x.d - y.d);
      if (inBin[0]) picked.push(inBin[0]);
    }
    const pk = picked.filter((o) => !ends.some((e) => e && e.id === o.id));     // a stand-in isn't listed twice
    const fixed = aps.map((ap, k) => {
      const e = ends[k], flag = { s: apS[k], end: k === 0 || k === aps.length - 1, wp: k > 0 && k < aps.length - 1 };
      return e ? { ...e, id: e.via ? ap.id : e.id, ...flag } : { id: ap.id, none: true, ...flag };
    });
    return [...fixed, ...pk].sort((x, y) => x.s - y.s);
  };
  // PIREPs: searched around up to 6 reporting stations spread along the route
  const pirCenters = (sta) => {
    const nPir = Math.min(6, Math.max(1, Math.ceil(D / 200)));
    const pool = sta ? sta.metars.filter((m) => m && /^[A-Z0-9]{3,4}$/.test(String(m.icaoId || "")) && posOk(m.lat, m.lon)).map((m) => ({ id: m.icaoId, lat: num(m.lat), lon: num(m.lon) })) : [];
    if (!pool.length) aps.forEach((a) => pool.push({ id: a.id, lat: a.lat, lon: a.lon }));
    return Array.from({ length: nPir }, (_, k) => {
      const c = pointAt(((k + 0.5) * D) / nPir);
      const near = pool.reduce((a, b) => (distNm(b, c) < distNm(a, c) ? b : a));
      return { id: near.id, r: Math.ceil((D / nPir / 2 + CORRIDOR_NM + distNm(near, c)) * 1.2 + 10) };
    });
  };
  let PIR_EARLY = null;   // PIREPs asked for as soon as the stations are in (before LAMP/MOS/NWS)
  const staP = loadStations(fine, key, aps.map((a) => a.id));
  // Guidance for the picked stations started now: LAMP for all, then GFS MOS (3 Mesonet requests at
  // a time), and the NWS grids; the same requests are used later (asked once per run)
  staP.then((sta) => {
    if (!sta || RUN_DONE) return;
    try { PIR_EARLY = loadPireps(pirCenters(sta), key, fine); PIR_EARLY.catch(() => null); } catch (e) { console.log(`pirep: ${e}`); }
    let early = [];
    try { early = pickStations(sta).filter((st) => !st.none); } catch (e) { console.log(`stations: ${e}`); return; }
    for (const model of ["LAV", "GFS"]) early.forEach((st) => loadMos(model, st.via || st.id).catch(() => null));
    early.filter((st) => posOk(st.lat, st.lon)).slice(0, 2).forEach((st) => loadNws(st).catch(() => null));
  }).catch(() => null);
  staP.then((sta) => {
    const has = (id) => sta && Array.isArray(sta.metars) && sta.metars.some((m) => m && m.icaoId === id);
    for (const model of ["LAV", "GFS"]) aps.forEach((a) => { if (has(a.id)) loadMos(model, a.id).catch(() => null); });
  }).catch(() => null);
  const [terrain0, sideAll, model, gair, sigs, sta, cwas] = await Promise.all([
    part(loadTerrain(fine, `${key}-${fineN}`), "terrain"),
    // Corridor samples on their own: failing, they're only counted as unknown (said), never the route line
    withTimeout(loadTerrain(side, `${key}-${fineN}-c${TERRAIN_CORRIDOR_NM}x${sideEvery}`, "terrain-side"), Math.max(1, remainingS() - 3))
      .catch((e) => { console.log(`terrain-side: ${e}`); return null; }),
    part(loadModel(mpts, Math.min(48, hours), `${key}-${modelN}-${Math.floor(P.depMs / 3600000)}`), "model"),
    part(loadGairmets(key, fine, fine[fine.length - 1].ms + 20 * 60000), "gairmet"),
    part(loadSigmets(), "sigmet"),
    part(staP, "stations"),
    part(loadCwas(), "cwa"),
  ]);
  const terrain = terrain0;                                         // the centerline
  // The profile again with the model's winds and temperatures (every phase), from the altimeter
  // setting of the departure's METAR (or the nearest within 25 nm), else the destination's
  // Terrain at a distance along the route (null = unknown): model levels under it aren't air
  const fineIdx = (s) => Math.min(fine.length - 1, Math.max(0, Math.round((s / D) * (fine.length - 1))));
  const groundAt = (s) => (terrain && terrain[fineIdx(s)] !== null && terrain[fineIdx(s)] !== undefined ? terrain[fineIdx(s)] : null);
  mpts.forEach((p) => { p.ground = groundAt(p.s); });
  const am = sta ? altimFor(sta.metars, A) || altimFor(sta.metars, B) : null;
  if (am) { paOff = paOffsetFt(am.hpa); paSrc = am.id; }
  // Terrain: unknown points stay unknown (counted); for drawing only, the nearest known value
  // The corridor's highest sample near each point (centerline, and the side samples within one
  // sampling step); centerline unknown: unknown (never 0). terrain = the centerline (drawn).
  const sideVals = terrain ? sideAll || side.map(() => null) : null;   // unknown sides counted
  const corridorMax = (i) => {
    if (!terrain || terrain[i] === null) return null;
    let m = terrain[i];
    sideIdx.forEach((j, k) => { if (Math.abs(j - i) <= sideEvery && sideVals) for (const v of [sideVals[2 * k], sideVals[2 * k + 1]]) if (v !== null && v !== undefined) m = Math.max(m, v); });
    return m;
  };
  const env = model ? (s, ms, ind) => { const m = wxAt(model, mpts, s, ms, ind, groundAt(s)); return m ? { wind: m.wind, oat: m.t } : null; } : () => null;
  // Descent floor (owner, 10 Dec 2026): the descent stays at least DESCENT_CLEAR_FT above the corridor's
  // highest sample (as true altitude: colder than standard counted, from the model temperature
  // there) until past it, then descends up to DESCENT_MAX_FPM; not within END_ZONE_NM of the
  // destination (the approach), and none where the terrain is unknown
  const stationFt0 = Math.min(e0, e1);
  floor = fine.map((p, i) => {
    const gm = corridorMax(i);
    if (gm === null || D - p.s < END_ZONE_NM) return null;
    const want = gm + DESCENT_CLEAR_FT, e = env(p.s, P.depMs, want), oat = e ? e.oat : null;
    let ind = want;
    for (let k = 0; k < 3; k++) ind += want - coldTrueAltFt(ind, stationFt0, oat, ind + paOff);
    return { s: p.s, ft: Math.ceil(ind) };
  }).filter(Boolean);
  prof = fly(topInd(), env);
  if (!prof.ok) throw profileError(prof);
  applyProfile(prof);
  const cruiseFlags = prof.stats.cruise;
  const corridorMissing = sideVals ? sideVals.filter((v) => v === null).length : 0;
  const terrMissing = terrain ? terrain.filter((v) => v === null).length : fine.length;
  fine.forEach((p, i) => {
    p.ground = terrain && terrain[i] !== null ? terrain[i] : null;
    p.groundMax = corridorMax(i);
    if (p.ground === null && terrain) { for (let k = 1; k < fine.length; k++) { const v = terrain[i - k] ?? terrain[i + k]; if (v !== undefined && v !== null) { p.groundNear = v; break; } } }
    const m = model ? wxAt(model, mpts, p.s, p.ms, p.alt, p.ground) : null;
    p.hw = m && m.wind ? headwind(m.wind, crs[i]) : null;
    p.oat = m ? m.t : null;
    p.frzFt = m ? m.frzFt : null;
    // Model icing estimate in every phase, close to the terrain too. Cloud or temperature unknown:
    // icing unknown there (counted and said), never "no icing".
    p.iceEst = !!(m && m.c !== null && m.t !== null && m.c >= ICE_CLOUD_PCT && m.t >= ICE_T_MIN_C && m.t <= ICE_T_MAX_C);
    p.iceUnknown = !m || m.c === null || m.t === null;
    p.noModel = !m;                                      // no model values here: not "no icing"
    p.modelPartial = !!(m && m.q.partial); p.modelEst = !!(m && m.q.est);
    p.multiFrz = !!(m && m.warmAloft);
  });
  const frz = mpts.map((p, j) => { const m = model ? modelAt(model, j, p.ms, 0, p.ground) : null; return { s: p.s, ft: m ? m.frzFt : null }; });
  const hazards = hazardsAlong(fine, gair, sigs, cwas);
  // How far ahead the hazard products reach: G-AIRMET snapshots (every 3 h, about 12 h ahead; none
  // anywhere = assume 12 h), SIGMETs (only those in effect now are published: about 4 h)
  // (no G-AIRMETs anywhere for any hazard: nothing in effect, taken as covering their usual 12 h)
  // (no G-AIRMET snapshot times at all: coverage counted only to now, not assumed for 12 h)
  const gEnd = (gair && gair.end !== null ? gair.end : Date.now()) + 90 * 60000;
  const arrMs0 = fine[fine.length - 1].ms;
  const coverage = { gair: !!gair && !gair.partial, gairEnd: gEnd, gairShort: arrMs0 > gEnd, sig: !!sigs, sigShort: arrMs0 > Date.now() + 4 * 3600000, model: !!model,
    cwaShort: arrMs0 > Date.now() + 2 * 3600000,                // CWAs last up to 2 h: only those in effect now
    terrMissing, wind: { ...wstat }, modelGap: model ? fine.filter((p) => p.noModel).length : 0,
    modelPartial: model ? fine.filter((p) => !p.noModel && p.modelPartial).length : 0, modelEst: model ? fine.filter((p) => !p.noModel && p.modelEst).length : 0,
    iceUnknownNm: model ? Math.round((fine.filter((p) => p.iceUnknown).length * D) / (fine.length - 1)) : null,
    // Terrain sampling actually done (the 400-point limit spreads long routes), side samples unknown,
    // and airport data that is estimated or old
    terrSpacing: D / (fineN - 1), corridorMissing,
    elevEst: [A, B].filter((a) => a.elevEst).map((a) => disp(a.id)),
    apOld: aps.filter((a) => Number.isFinite(a.updated) && Date.now() - a.updated > 365 * 86400000).map((a) => disp(a.id)) };
  // Weather stations in the corridor (picked above as soon as the stations were in)
  const stations = [];
  if (sta) {
    const list = pickStations(sta);
    for (const st of list) {
      if (st.m) st.obs = obsOf({ ...st.m, _source: st.id });
      const f = fine.reduce((a, b) => (Math.abs(b.s - st.s) < Math.abs(a.s - st.s) ? b : a));
      st.cat = st.none ? { cat: "UNK" } : stationCat(st, f.ms);
      stations.push(st);
    }
  }
  const pirP = part(PIR_EARLY || loadPireps(pirCenters(sta), key, fine), "pirep");
  // Guidance at each station's passing time; NWS grids fetched now that the stations are known
  // Two stations at a time (each NWS grid download is large; fewer at once keeps memory down)
  const guide = stations.map(() => ({ lamp: null, mos: null, nws: null }));
  // LAMP and MOS (a few KB each): all stations at once; NWS grids (large): two at a time
  // LAMP and MOS: three requests at a time (the Mesonet turns away many at once), one retry each;
  // NWS grids (large): two at a time. Saved results are reused (see loadMos), so later refreshes
  // only ask for what's missing.
  const mosQ = [], nwsQ = [];
  stations.forEach((st, i) => {
    if (st.none) return;
    for (const [model, k] of [["LAV", "lamp"], ["GFS", "mos"]]) mosQ.push({ model, name: `${k}-${st.via || st.id}`, run: async () => {
      const x = await loadMos(model, st.via || st.id).catch(() => null);   // a stand-in airport's own guidance
      if (!RUN_DONE) guide[i][k] = x;
    } });
    if (posOk(st.lat, st.lon)) nwsQ.push(async () => { const x = await loadNws(st).catch(() => null); if (!RUN_DONE) guide[i].nws = x; });   // a late answer never changes a finished widget
  });
  const worker = (q) => async () => { while (q.length && remainingS() > 3) await q.shift()(); };
  // LAMP for every station before any GFS MOS (LAMP is the nearer-term guidance); started all at
  // once, the shared limit above keeps it to 3 Mesonet requests at a time
  const mosAll = [...mosQ.filter((q) => q.model === "LAV"), ...mosQ.filter((q) => q.model === "GFS")].map((q) => q.run());
  await withTimeout(Promise.all([...mosAll, worker(nwsQ)(), worker(nwsQ)()]), Math.max(1, remainingS() - 2)).catch(() => null);
  // Out of time before an answer came: said as not loaded (an empty cell isn't "nothing forecast")
  mosQ.forEach((q) => { if (!SOURCES[q.name]) SOURCES[q.name] = "time"; });   // no answer before the widget's time ran out
  const nwsData = guide.map((g) => g.nws);
  const pireps = await pirP;
  coverage.cwa = !!cwas;
  const advisoryCovered = (ms) => advisoriesCover(coverage, ms, Date.now());
  // LAMP loaded but without a thunderstorm column: said, so no ⚡ isn't read as "no storms"
  const lampAll = guide.filter((g) => Array.isArray(g.lamp) && g.lamp.length);
  coverage.lampNoTs = lampAll.length > 0 && lampAll.every((g) => g.lamp.every((x) => x.nolp));
  coverage.pirep = !!pireps && !pireps.partial;
  coverage.pirepUnread = !!pireps && pireps.unread;
  RUN_DONE = true;
  for (const k of ["lamp", "mos", "nws"]) if (stations.some((st) => !st.none) && guide.every((g) => g[k] === null) && !Object.keys(SOURCES).some((n) => n.startsWith(k + "-"))) SOURCES[k] = "failed";
  stations.forEach((st, i) => {
    const f = fine.reduce((a, b) => (Math.abs(b.s - st.s) < Math.abs(a.s - st.s) ? b : a));
    const li = seriesItem(guide[i].lamp, f.ms, 40), mc = seriesAt(guide[i].mos, f.ms, 100);
    const lc = li ? li.cat : null;
    st.guide = { metar: st.obs && st.obs.cat !== "UNK" ? { cat: st.obs.cat } : null, lamp: lc ? { cat: lc, lp: li.lp } : null, mos: mc ? { cat: mc } : null, nws: nwsCat(nwsData[i], f.ms) };
  });
  // Altitude comparison by the model's winds only (time en route; not a recommendation, and not a
  // terrain, altitude-rule or weather clearance). Candidates 2,000 ft apart (VFR altitudes for the
  // direction when it's clear, see altRuleCheck), from 2,000 ft
  // above the highest sampled terrain to 17,500. For each: time (wind triangle, every phase), model
  // icing estimate and the official advisories its profile passes through, and oxygen. Skipped when
  // the terrain or winds are incomplete.
  // Cruising altitude for the direction (VFR 91.159, or IFR 91.179 with "IFR"); VFR judged on the
  // cruise part's height above the terrain
  const crz = fine.some((p) => p.phase === "cruise") ? fine.filter((p) => p.phase === "cruise") : fine.filter((p) => p.alt >= prof.top - 500);
  const aglMax = terrMissing || crz.some((p) => p.ground === null) ? null : Math.max(...crz.map((p) => p.alt - p.ground));
  const vfr = altRuleCheck(P.alt, legs, aglMax, P.ifr);
  let best = null;
  // Terrain comparisons, against the corridor's highest sample, as true altitude (colder than
  // standard: lower than indicated; estimate, no credit when warmer). Within 3 nm of the departure
  // or destination (never a waypoint), terrain no more than 300 ft above that field is left out
  // (the field itself and its surroundings, where the climb starts and the descent ends); a profile
  // more than 100 ft below the terrain (the elevation model's noise) is never left out.
  const stationFt = Math.min(e0, e1);
  const endExempt = (sv, ground, c) => {
    const f = sv < 3 ? e0 : D - sv < 3 ? e1 : null;
    return f !== null && ground <= f + 300 && c >= -100;
  };
  // Within END_ZONE_NM of the destination (the final approach; owner, 10 Dec 2026) or of the departure
  // (the initial climb; 12 Dec 2026, same reason): the ground under the route only, not the samples
  // 2 nm to the side, which are often higher than a normal climb-out or final
  const terrClose = (q, alt, oat, pa, phase) => {
    const gnd = D - q.s < END_ZONE_NM || q.s < END_ZONE_NM ? q.ground : q.groundMax;
    if (gnd === null || gnd === undefined) return null;
    const c = coldTrueAltFt(alt, stationFt, oat, pa) - gnd;
    return c < (phase === "cruise" ? 1000 : 500) && !endExempt(q.s, gnd, c) ? c : null;
  };
  // Oxygen (14 CFR 91.211) by CABIN pressure altitude: unpressurized, so the outside pressure
  // altitude. Time above each threshold worked from the exact crossing times (straight-line between
  // points), never rounded before it is compared with the 30 minutes.
  const o2 = (pts) => o2Exposure(pts.map((q) => ({ ms: q.ms, pa: q.pa ?? q.alt + paOff })));
  if (model && !prof.capped && !terrMissing && wstat.noWind === 0 && wstat.noProgress === 0) {
    // Each candidate gets its own complete profile: climb and descent, passing times, ground speed,
    // ETE and fuel; then along that profile, at its own times: the advisories (worked again for its
    // times, never the first profile's), the model icing estimate and freezing level, oxygen, and
    // the sampled terrain in every phase. A candidate that can't be flown, or comes close to the
    // sampled terrain, is left out. Coverage that isn't complete is said, never "nothing found".
    const eteAt = (alt) => {
      const pr = fly(alt, env);
      if (!pr.ok) return { alt, ok: false, capped: true };
      const pts = fine.map((p) => ({ lat: p.lat, lon: p.lon, s: p.s, alt: pr.altAt(p.s), ms: pr.msAt(p.s), pa: pr.altAt(p.s) + paOff, ground: p.ground, groundMax: p.groundMax }));
      let ice = 0, iceUnknown = 0, terr = false;
      pts.forEach((q, i) => {
        const m = wxAt(model, mpts, q.s, q.ms, q.alt, q.ground);
        q.frzFt = m ? m.frzFt : null;
        const ds = i ? q.s - pts[i - 1].s : 0;
        if (!m || m.c === null || m.t === null) iceUnknown += ds;
        else if (m.c >= ICE_CLOUD_PCT && m.t >= ICE_T_MIN_C && m.t <= ICE_T_MAX_C) ice += ds;
        // Climb and cruise only (owner, 10 Dec 2026): every altitude ends with the same descent into the
        // destination, which is checked (and said) once, for yours
        const ph = pr.phaseAt(q.s);
        if (ph !== "desc" && terrClose(q, q.alt, m ? m.t : null, q.pa, ph) !== null) terr = true;
      });
      // Official advisories at this profile's own passing times and altitudes
      const hzList = hazardsAlong(pts, gair, sigs, cwas);
      const hz = new Set();
      for (const h of hzList) {
        if (h.kind === "IFR" || h.kind === "MT_OBSC") continue;
        if (h.idx.some((i) => { const a2 = pts[i].alt, lo = hzBase(h, pts[i].frzFt), hi = h.top ?? 99999; return a2 >= lo - 500 && a2 <= hi + 500; }))
          hz.add(h.src === "G-AIRMET" ? `${h.label} AIRMET` : h.label);
      }
      const unreadHz = Object.values(hzList.unread || {}).some((n) => n > 0) || hzList.altBad > 0 || hzList.gairUncovered > 0;
      // Every advisory feed the summary speaks for (G-AIRMET, SIGMET, CWA) loaded and reaching this
      // profile's own arrival time (review, Dec 2026: CWAs were left out)
      const advOk = advisoryCovered(pr.msAt(D));
      return { advOk, alt, min: pr.arrMin, ice: Math.round(ice), iceUnknown: Math.round(iceUnknown), terr, capped: pr.capped,
        ok: pr.stats.noWind === 0 && pr.stats.impossible === 0, hz: [...hz], o2: o2(pts), incomplete: unreadHz || iceUnknown > 0 };
    };
    const hiTerr = Math.max(e0, e1, ...terrain);
    const alts = [];
    // Candidates 2,000 ft apart: on the altitudes for the direction (VFR 91.159 / IFR 91.179) when
    // every leg's direction is clear, else 2,000 ft steps from yours
    const start = vfr && vfr.need ? (P.ifr ? (vfr.need === "odd" ? 1000 : 0) : vfr.need === "odd" ? 1500 : 500) : P.alt % 2000;
    for (let a = start; a <= 17500; a += 2000) if (a >= Math.max(3000, hiTerr + 2000) && a !== P.alt) alts.push(a);
    const all = alts.map(eteAt), mine = eteAt(topInd());
    const tried = all.filter((x) => !x.capped && x.ok && !x.terr);
    if (tried.length && mine.ok) {
      const fast = tried.reduce((a, b) => (b.min < a.min ? b : a));
      best = { mine, fast, lo: Math.min(...alts), hi: Math.max(...alts), hzComplete: fast.advOk,
        terrOut: all.filter((x) => x.terr).length };
    } else if (alts.length && mine.ok && all.every((x) => !x.ok || x.capped || x.terr)) {
      // None could be compared: said (never just left out)
      best = { none: all.some((x) => x.terr) ? "each too close to sampled terrain" : "winds incomplete for each",
        lo: Math.min(...alts), hi: Math.max(...alts) };
    }
  } else if (model && !prof.capped) best = { skipped: terrMissing ? "terrain incomplete" : wstat.noProgress ? "no progress possible in part" : "winds missing in part" };
  // Estimated profile against the sampled terrain (90 m elevation model, centerline only, no
  // obstacles), away from the airports (3 nm): below it, or within 1,000 ft (500 in climb/descent)
  const tc = fine.map((p) => ({ p, c: terrClose(p, p.alt, p.oat, p.pa, p.phase) })).filter((x) => x.c !== null);
  const terrWarn = tc.length ? tc.reduce((a, b) => (b.c < a.c ? b : a)) : null;
  const allTop = Math.max(prof.top + 5000, ...(terrain || [0]).map((v) => (v || 0) + 5000));
  const topFt = Math.min(30000, Math.max(12000, Math.ceil(allTop / 5000) * 5000));
  const arrMs = prof.arrMs;
  // Fuel from the same profile (AFM climb, cruise at the chosen power, descent estimate); none
  // when part of the route can't be flown against the wind
  const fuel = wstat.noProgress ? null : fuelPlan(prof, P.power, P.fuel, P.res);
  if (fuel) fuel.est = wstat.noWind > 0;
  // AFM limitations (Section 2): maximum operating altitude FL250, maximum airport elevation 10,000 ft
  const limits = [];
  const paTop = prof.top + paOff;
  if (paTop > MAX_PA_FT + 1) limits.push(`above FL250 (pressure alt ${ftText(paTop)}): AFM limit`);
  const hiAp = [A, B].filter((ap) => num(ap.elevFt) > MAX_AIRPORT_ELEV_FT).map((ap) => disp(ap.id));
  if (hiAp.length) limits.push(`${hiAp.join(", ")} above 10,000 ft elevation: AFM airport limit`);
  // Run in the app: the details in the log
  if (!config.runsInWidget) console.log(`Profile: top ${Math.round(prof.top)} ft (PA offset ${Math.round(paOff)} ft${paSrc ? ` from ${paSrc}` : ", no altimeter"}), TOC ${prof.toc.toFixed(1)} nm, TOD ${prof.tod.toFixed(1)} nm, ` +
    `climb ${prof.climbMin.toFixed(1)} min, ETE ${prof.arrMin.toFixed(1)} min, passes ${prof.passes}${prof.converged ? "" : " (not settled)"}` +
    (fuel ? ` · fuel: taxi ${fuel.taxi} + climb ${fuel.climb.toFixed(1)} + cruise ${fuel.cruise.toFixed(1)} + descent ${fuel.descent.toFixed(1)} = ${fuel.total.toFixed(1)} gal; ` +
      `start ${fuel.start}${fuel.assumedFull ? " (full tanks assumed)" : ""}, lands ${fuel.land.toFixed(1)}, reserve ${fuel.resMin} min = ${fuel.resGal.toFixed(1)} gal` : " · fuel: can't compute"));
  const hzComplete = advisoryCovered(arrMs0) && coverage.model;
  widget = buildRoute({ D, prof, fine, mpts, model, terrain, hazards, topFt, stations: stations.length ? stations : [{ id: A.id, s: 0, end: true, cat: { cat: "UNK" } }, { id: B.id, s: D, end: true, cat: { cat: "UNK" } }],
    frz, eteMin: (arrMs - P.depMs) / 60000, hzComplete, coverage, pireps: pireps ? pireps.list : [], best, terrWarn, descSteep: prof.stats.descSteepFpm > 0 ? prof.stats.descSteepFpm : null, destId: B.id, o2: o2(fine), wstat, fuel, vfr, limits, cruiseFlags, paSrc, approx: !prof.converged,
    depText: `${P.depGiven ? "Dep" : "Dep now"} ${clockText(P.depMs)}`, arrText: wstat.noProgress ? "Arr: can't compute (wind ≥ airspeed)" : `Arr ~${clockText(arrMs)} ${zone(arrMs)}` });
} catch (e) {
  console.log(String(e && e.stack || e));
  widget = routeError(e && e.user ? e.message : `Script error: ${String(e && e.message || e).slice(0, 80)}`);
}

if (config.runsInWidget) Script.setWidget(widget);
else if (ROUTE_TOKENS !== null) await widget.presentLarge();
Script.complete();
