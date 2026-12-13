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

