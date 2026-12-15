// Time-stepped flight profile: aircraft-neutral. The aircraft's performance comes in `perf`, the
// weather in `env`; nothing here is specific to one aircraft.
// - Climb: a cumulative climb table (time min, fuel gal, still-air distance nm from sea level, one
//   row per 1,000 ft of pressure altitude). Climb rate, fuel flow and still-air speed come from the
//   differences between its rows. Above standard temperature, time (and so fuel and distance)
//   grows by perf.hotFactor(deviation) at each step, from the temperature there; colder than
//   standard gets no credit. Wind changes the ground covered, never the time to climb.
// - Cruise: perf.cruise(indicatedFt, pressureAltFt, oatC) gives { tas, gph, flags }.
// - Descent: a fixed rate, true airspeed and fuel flow (perf.descent), worked backwards from the
//   destination with the winds, so top of descent comes from the wind-corrected descent.
//   route.floor (optional, [{ s, ft }] ascending): the descent stays at or above each floor point
//   until past it, then comes down at up to perf.descent.maxFpm (still-air gradient), so it's held
//   high over terrain and steeper after it. Steeper than maxFpm still needed (the field too close
//   after the terrain): the floor line from that point is steepened just enough to reach the field,
//   so the drawn descent is one steady slope (no drop in the last step). The steepest slope actually
//   drawn is counted (stats.descSteepFpm, at the still-air speed, so a tailwind alone never counts)
//   and stats.descBeyond is set: the model's maximum rate can't accommodate it. Never above the
//   requested altitude.
// - Short routes: the climb and the descent meet below the requested altitude (the peak).
// - Times: climb and cruise use the weather at the time reached; the descent, worked backwards,
//   uses the times of the previous pass; passes repeat until the arrival time settles (bounded).
// - Ground speed: the wind triangle. Missing wind (counted) uses still air; a crosswind at or
//   above the airspeed, or no forward progress, is "impossible" (counted: no ETE or fuel should be
//   shown; the timeline continues in still air only so the drawing has times); a very low but
//   positive ground speed is flown and counted.
// Altitudes are indicated (≈ MSL); pressure altitude = indicated + route.paOff.
const FP_DT_MIN = 0.25;            // climb and descent step, minutes
const FP_CRUISE_DT_MIN = 0.5;      // cruise step, minutes
const FP_MAX_PASSES = 5;           // weather-time passes
const FP_MAX_HOURS = 20;           // longer than this: no result (flight time unavailable)
const FP_SLOW_KT = 25;             // ground speed below this is flagged (but flown)
const FP_RAD = Math.PI / 180;

// Ground speed along the course (true) with the wind (from, true; kt), with the crosswind correction:
// sqrt(TAS² - crosswind²) - headwind. null = no wind data; 0 or less = the track can't be held or
// no progress (crosswind at or above TAS, or headwind at or above what's left)
function groundSpeed(tas, wind, crs) {
  if (!wind || !Number.isFinite(wind.spd) || !Number.isFinite(wind.dir) || !(tas > 0)) return null;
  const a = (wind.dir - crs) * FP_RAD, xw = wind.spd * Math.sin(a), hw = wind.spd * Math.cos(a);
  if (Math.abs(xw) >= tas) return 0;
  return Math.sqrt(tas * tas - xw * xw) - hw;
}

// Rates in the climb-table row pair holding pressure altitude pa: ft/min, gal/min, still-air kt
function climbRates(tbl, pa) {
  const i = Math.max(0, Math.min(tbl.length - 2, Math.floor((pa + 1e-6) / 1000)));
  const a = tbl[i], b = tbl[i + 1], dt = b[0] - a[0];
  return { fpm: 1000 / dt, gpm: (b[1] - a[1]) / dt, kt: ((b[2] - a[2]) / dt) * 60 };
}

// One pass. tGuess(s) = time (ms) at s from the previous pass (used only by the descent).
function fpPass(route, perf, env, tGuess) {
  const { D, e0, e1, top, paOff, depMs, crsAt } = route;
  const st = { steps: 0, noWind: 0, impossible: 0, slow: 0, noTemp: 0, climbNoTemp: 0, belowTable: 0, descHeld: 0, descSteepFpm: 0, descBeyond: false, cruise: { gray: 0, tempOut: 0, altOut: 0, steps: 0 } };
  const fail = (why) => ({ ok: false, why, stats: st });
  const step = (air, e, s) => {               // ground speed for one step, with the counts
    st.steps++;
    const gs = groundSpeed(air, e && e.wind, crsAt(s));
    if (gs === null) { st.noWind++; return air; }
    if (!(gs > 0)) { st.impossible++; return air; }
    if (gs < FP_SLOW_KT) st.slow++;
    return gs;
  };
  const oatOf = (e) => (e && Number.isFinite(e.oat) ? e.oat : null);
  // Descent, backwards from the destination to the requested altitude (or to the departure)
  const dc = perf.descent;
  const desc = [{ s: D, alt: e1, tau: 0 }];
  // Lowest altitude allowed at s from the floor: each floor point's height, then down at the steepest
  // gradient past it (ft/nm, still air); -Infinity before the first point (no floor yet)
  const fl = Array.isArray(route.floor) ? route.floor.filter((f) => f && Number.isFinite(f.s) && Number.isFinite(f.ft)).sort((x, y) => x.s - y.s) : [];
  const g = dc.maxFpm > 0 && dc.tas > 0 ? (dc.maxFpm * 60) / dc.tas : Infinity;
  // Each floor point's line comes down at g, or steeper when g can't reach the field from it (so the
  // floor never ends above the field, and no step has to make up the difference at the end)
  const env0 = [], gi = [], pmax = [];
  const lineAt = (i, s) => env0[i] - gi[i] * (s - fl[i].s);
  // Scans stop early (review of #126, Dec 2026; same results): every line comes down at least at g,
  // so no line from a point at or before j can be above pmax[j] (the highest start up to j) less g
  // times the distance from point j; once that is no higher than the best so far, the rest can't change
  // it. Only with a finite, positive g (otherwise every line is scanned, as before).
  const prune = Number.isFinite(g) && g > 0;
  const bestBefore = (k, s, h) => {             // max(h, lineAt(j, s)) over j = k down to 0
    for (let j = k; j >= 0; j--) {
      if (prune && fl[j].s <= s && pmax[j] - g * (s - fl[j].s) <= h) break;
      h = Math.max(h, lineAt(j, s));
    }
    return h;
  };
  // Binary searches on the sorted points: the last index with s <= x (atOrBefore) or s < x (before); -1 when none
  const search = (x, strict) => { let lo = 0, hi = fl.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (strict ? fl[m].s < x : fl[m].s <= x) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
  fl.forEach((f, i) => {
    const h = bestBefore(i - 1, f.s, f.ft);
    env0.push(h);
    pmax.push(i ? Math.max(pmax[i - 1], h) : h);
    const d = D - f.s, need = d > 1e-9 ? (Math.min(top, h) - e1) / d : 0;
    gi.push(Math.max(g, need));
  });
  const floorAt = (s) => bestBefore(search(s + 1e-9, false), s, -Infinity);
  {
    let s = D, a = e1, tau = 0;
    while (a < top - 1e-6 && s > 0) {
      const gs = step(dc.tas, env(s, tGuess(s), a), s);
      // A step ends exactly on the next floor point (none skipped, none cut between two points)
      const ni = search(s - 1e-6, true);
      const nxt = ni >= 0 ? fl[ni].s : -Infinity;
      let dt = Math.min(FP_DT_MIN, (top - a) / dc.fpm);
      if (nxt > -Infinity && gs > 0) dt = Math.min(dt, ((s - nxt) * 60) / gs);
      const ds = (gs * dt) / 60;
      s -= ds; tau += dt;
      let an = a + dc.fpm * dt;
      // Every floor point this step passed over counts too (descending, the aircraft is at least that
      // high before it), so a step never skips a ridge
      let need = floorAt(s);
      for (let i = search(s - 1e-9, true) + 1; i < fl.length && fl[i].s <= s + ds + 1e-9; i++) need = Math.max(need, env0[i]);
      need = Math.min(top, need);
      const held = need > an;
      if (held) { an = need; st.descHeld++; }
      a = an;
      desc.push({ s, alt: a, tau, held });
      if (tau > FP_MAX_HOURS * 60) return fail("too long");
    }
    desc.reverse();                             // by distance, ascending
  }
  // Steeper than planned after the terrain: the steepest slope actually drawn (ft per nm), against
  // the still-air gradient, so a tailwind alone never counts; given as the rate at the descent's
  // still-air speed (in still air, exactly the drawn rate)
  if (fl.length) for (let i = 1; i < desc.length; i++) {
    const ds = desc[i].s - desc[i - 1].s, dh = desc[i - 1].alt - desc[i].alt;
    if (desc[i - 1].held && ds > 1e-6 && dh / ds > g * 1.05) { st.descSteepFpm = Math.max(st.descSteepFpm, ((dh / ds) * dc.tas) / 60); st.descBeyond = true; }
  }
  const reachedTop = desc[0].alt >= top - 1e-6;
  const dAt = (s, k) => {                       // descent path value (alt or tau) at s
    if (s <= desc[0].s) return k === "alt" && reachedTop ? top : desc[0][k];
    for (let i = 1; i < desc.length; i++) if (s <= desc[i].s) {
      const a = desc[i - 1], b = desc[i], f = (s - a.s) / (b.s - a.s || 1);
      return a[k] + (b[k] - a[k]) * f;
    }
    return desc[desc.length - 1][k];
  };
  if (!reachedTop && dAt(0, "alt") < e0 - 1) return fail("descent");   // can't get down in the distance
  // Climb, forward from the departure
  const pts = [{ s: 0, alt: e0, min: 0, phase: "climb" }];
  const fuel = { climb: 0, cruise: 0, descent: 0 };
  let s = 0, a = e0, min = 0, met = false, climbMin = 0;
  while (a < top - 1e-6) {
    const pa = a + paOff;
    if (pa < 0) st.belowTable++;
    const r = climbRates(perf.climbTable, pa);
    const e = env(s, depMs + min * 60000, a), oat = oatOf(e);
    if (oat === null) st.climbNoTemp++;
    const k = perf.hotFactor(oat === null ? 0 : oat - isaTempC(pa));
    const fpm = r.fpm / k;
    // A step ends at the next table row, so each row pair's rates are used only between its rows
    const nextRow = pa < 0 ? Infinity : (Math.floor((pa + 1e-6) / 1000) + 1) * 1000;
    let dt = Math.min(FP_DT_MIN, (top - a) / fpm, (nextRow - pa) / fpm);
    const gs = step(r.kt, e, s);
    const end = (f) => ({ s: s + (gs * dt * f) / 60, a: a + fpm * dt * f });
    // Meets the descent path (only past where the descent starts): the peak of a short route
    const meets = (y) => y.s > desc[0].s && y.a >= dAt(y.s, "alt") - 1e-6;
    if (meets(end(1))) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (meets(end(m))) hi = m; else lo = m; }
      dt *= hi; met = true;
    }
    s += (gs * dt) / 60; a += fpm * dt; min += dt; fuel.climb += r.gpm * dt;
    pts.push({ s, alt: a, min, phase: "climb" });
    if (s >= D && !met) return fail("climb");    // can't climb to the destination's elevation
    if (met) break;
    if (min > FP_MAX_HOURS * 60) return fail("too long");
  }
  climbMin = min;
  const toc = s, peak = a;
  // Cruise to the top of descent
  const tod = met ? s : Math.max(s, desc[0].s);
  while (s < tod - 1e-9) {
    const e = env(s, depMs + min * 60000, a), oat = oatOf(e);
    if (oat === null) st.noTemp++;
    const c = perf.cruise(a, a + paOff, oat);
    st.cruise.steps++;
    if (c.flags.gray) st.cruise.gray++;
    if (c.flags.tempOut) st.cruise.tempOut++;
    if (c.flags.altOut) st.cruise.altOut++;
    let dt = FP_CRUISE_DT_MIN;
    const gs = step(c.tas, e, s);
    let ds = (gs * dt) / 60;
    if (s + ds > tod) { dt *= (tod - s) / ds; ds = tod - s; }
    s += ds; min += dt; fuel.cruise += (c.gph * dt) / 60;
    pts.push({ s, alt: a, min, phase: "cruise" });
    if (min > FP_MAX_HOURS * 60) return fail("too long");
  }
  // Descent, forward along the backward-worked path
  const tau0 = dAt(tod, "tau"), m0 = min;
  for (const d of desc) if (d.s > tod + 1e-9) pts.push({ s: d.s, alt: d.alt, min: m0 + (tau0 - d.tau), phase: "desc" });
  fuel.descent = (dc.gph * tau0) / 60;
  const arrMin = m0 + tau0;
  // Checks: one path from departure to destination, phases in order, no negative distances
  for (let i = 1; i < pts.length; i++) if (pts[i].s < pts[i - 1].s - 1e-6 || pts[i].min < pts[i - 1].min - 1e-9) return fail("order");
  if (Math.abs(pts[pts.length - 1].s - D) > 0.01 || Math.abs(pts[pts.length - 1].alt - e1) > 1) return fail("ends");
  return { ok: true, pts, toc, tod, peak, capped: peak < top - 1, met, arrMin, climbMin, fuel, stats: st };
}

// Value at distance s along the pass's points (k: "alt" or "min"); phase by toc/tod
function fpAt(r, s, k) {
  const p = r.pts;
  if (s <= p[0].s) return p[0][k];
  let lo = 0, hi = p.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m].s < s) lo = m; else hi = m; }
  const a = p[lo], b = p[hi], f = (s - a.s) / (b.s - a.s || 1);
  return a[k] + (b[k] - a[k]) * Math.max(0, Math.min(1, f));
}

// The profile: passes until the times settle (arrival within 30 s and every point within 1 min
// of the previous pass), at most FP_MAX_PASSES. converged false = the times are approximate.
// route: { D, e0, e1, top (indicated ft), paOff (ft), depMs, crsAt(s), guessKt }
function flyProfile(route, perf, env) {
  let guess = (s) => route.depMs + (s / (route.guessKt || 150)) * 3600000, prev = null, r = null, passes = 0;
  for (passes = 1; passes <= FP_MAX_PASSES; passes++) {
    r = fpPass(route, perf, env, guess);
    if (!r.ok) return { ...r, passes };
    if (prev) {
      let worst = Math.abs(r.arrMin - prev.arrMin) * 2;   // arrival: 30 s
      for (let k = 0; k <= 20; k++) { const s = (route.D * k) / 20; worst = Math.max(worst, Math.abs(fpAt(r, s, "min") - fpAt(prev, s, "min"))); }
      if (worst < 1) { r.converged = true; break; }
    }
    prev = r;
    const rr = r;
    guess = (s) => route.depMs + fpAt(rr, s, "min") * 60000;
  }
  r.passes = Math.min(passes, FP_MAX_PASSES);
  r.converged = !!r.converged;
  r.altAt = (s) => fpAt(r, s, "alt");
  r.msAt = (s) => route.depMs + fpAt(r, s, "min") * 60000;
  r.phaseAt = (s) => (s < r.toc ? "climb" : s > r.tod ? "desc" : "cruise");
  r.arrMs = route.depMs + r.arrMin * 60000;
  r.top = r.peak;
  return r;
}
