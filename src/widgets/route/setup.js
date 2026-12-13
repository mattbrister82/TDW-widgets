// ---------- Route settings ----------
// SR22T performance from the AFM, P/N 44767-001 Rev 1, Section 5 (those pages: Original Issue
// 01 Aug 2023, marked NOT FAA APPROVED: Cirrus's data, not an FAA-approved limitation; the
// interpolation and the flight model are the widget's own, not Cirrus's). Checked against the AFM
// PDF on 9 Dec 2026; tests/unit/route-perf.test.mjs compares every number with
// tests/unit/fixtures/afm-sr22t-climb-cruise.json (transcribed from the AFM, not from here).
// Owner's aircraft: 2025 SR22T G7, TSIO-550-K, 3,600 lb max gross, 92 gal usable, factory air
// conditioning (always counted ON: owner's choice), Enhanced Vision System and wheel pants fitted.
// Cruise climb (5-38/39): 120 KIAS, 30.5" MAP, 3,600 lb, zero wind. From sea level, by PRESSURE
// altitude (1,000 ft steps): [time min, fuel gal, still-air distance nm]. AFM note: add 10% to time,
// fuel and distance per 10 °C above standard (no credit below standard). 1.5 gal for start, taxi
// and takeoff (separate). The AFM's ~50 fpm A/C note is on the full-throttle rate-of-climb pages,
// not this cruise-climb table, so it isn't applied (no Cirrus guidance for this table).
const CLIMB_KIAS = 120;
const CLIMB_HOT_PCT_PER_10C = 10;
const CLIMB_TABLE = [[0, 0, 0], [1.1, 0.3, 2.2], [2.2, 0.7, 4.4], [3.3, 1.0, 6.7], [4.4, 1.3, 9.1], [5.5, 1.7, 11.5],
  [6.7, 2.0, 14.0], [7.8, 2.4, 16.6], [9.0, 2.7, 19.2], [10.2, 3.1, 21.9], [11.4, 3.5, 24.7], [12.6, 3.8, 27.6],
  [13.8, 4.2, 30.6], [15.1, 4.6, 33.6], [16.3, 5.0, 36.8], [17.6, 5.4, 40.0], [18.9, 5.8, 43.3], [20.2, 6.2, 46.8],
  [21.6, 6.6, 50.3], [22.9, 7.0, 53.8], [24.1, 7.4, 57.3], [25.4, 7.7, 60.7], [26.7, 8.1, 64.5], [28.2, 8.6, 68.7],
  [29.7, 9.1, 73.3], [31.5, 9.6, 78.6]];
// Cruise (5-40 to 5-42): 3,400 lb (no weight correction exists or is made), zero wind, wheel
// pants on. By altitude (the table's column is "ft MSL"): [alt, KTAS at ISA -30 °C, ISA, ISA +30 °C,
// then 1 where that cell is gray: "may not be achievable for engine temperature management reasons"].
// 80% is published only from 20,000 ft, so it isn't offered. Default 75%; Parameter 55%, 65%, 85%.
const CRUISE = {
  85: { gph: 18.3, rows: [[2000, 164, 170, 176, 0, 1, 1], [4000, 168, 174, 179, 0, 0, 1], [6000, 171, 177, 183, 0, 0, 1], [8000, 174, 180, 186, 0, 0, 1],
    [10000, 177, 184, 190, 0, 0, 1], [12000, 181, 187, 193, 0, 0, 1], [14000, 184, 191, 197, 0, 0, 1], [16000, 187, 194, 201, 0, 0, 1],
    [18000, 191, 198, 205, 0, 0, 1], [20000, 195, 202, 209, 0, 0, 1], [22000, 199, 206, 213, 0, 0, 1], [24000, 202, 210, 218, 0, 0, 1],
    [25000, 204, 213, 220, 0, 0, 1]] },
  75: { gph: 16.4, rows: [[2000, 157, 162, 167, 0, 0, 1], [4000, 160, 165, 170, 0, 0, 1], [6000, 163, 168, 174, 0, 0, 1], [8000, 166, 171, 177, 0, 0, 1],
    [10000, 169, 175, 180, 0, 0, 1], [12000, 172, 178, 183, 0, 0, 1], [14000, 175, 181, 187, 0, 0, 1], [16000, 178, 185, 191, 0, 0, 1],
    [18000, 181, 188, 194, 0, 0, 1], [20000, 185, 192, 198, 0, 0, 1], [22000, 188, 195, 202, 0, 0, 1], [24000, 192, 199, 206, 0, 0, 1],
    [25000, 194, 201, 208, 0, 0, 1]] },
  65: { gph: 14.6, rows: [[2000, 148, 154, 158, 0, 0, 1], [4000, 151, 156, 161, 0, 0, 1], [6000, 153, 159, 163, 0, 0, 1], [8000, 156, 161, 166, 0, 0, 1],
    [10000, 159, 164, 169, 0, 0, 1], [12000, 162, 167, 172, 0, 0, 1], [14000, 165, 170, 175, 0, 0, 1], [16000, 167, 173, 179, 0, 0, 1],
    [18000, 171, 176, 182, 0, 0, 1], [20000, 174, 180, 185, 0, 0, 0], [22000, 177, 183, 188, 0, 0, 0], [24000, 180, 186, 191, 0, 0, 0],
    [25000, 181, 188, 193, 0, 0, 0]] },
  55: { gph: 12.7, rows: [[2000, 138, 143, 147, 0, 0, 0], [4000, 140, 145, 149, 0, 0, 0], [6000, 143, 147, 152, 0, 0, 0], [8000, 145, 150, 154, 0, 0, 0],
    [10000, 148, 152, 157, 0, 0, 0], [12000, 150, 155, 159, 0, 0, 0], [14000, 153, 157, 162, 0, 0, 0], [16000, 155, 160, 164, 0, 0, 0],
    [18000, 158, 162, 167, 0, 0, 0], [20000, 160, 165, 169, 0, 0, 0], [22000, 163, 168, 172, 0, 0, 0], [24000, 165, 170, 174, 0, 0, 0],
    [25000, 166, 171, 176, 0, 0, 0]] },
};
const DEFAULT_POWER = 75;
const AC_CRUISE_LOSS_KT = 2;     // AFM 5-40: optional air conditioning, 2 kt
const EVS_CRUISE_LOSS_KT = 1;    // AFM 5-40: optional Enhanced Vision System, "up to 1 knot" (the full 1 kt used)
const TAXI_GAL = 1.5;            // AFM 5-38: start, taxi and takeoff
const USABLE_GAL = 92;           // AFM 2: total usable fuel
const MAX_PA_FT = 25000;         // AFM 2 (FAA APPROVED): maximum operating altitude FL250
const MAX_AIRPORT_ELEV_FT = 10000; // AFM 2 (FAA APPROVED): maximum airport elevation
const DEFAULT_RESERVE_MIN = 45;  // owner's personal reserve (not a regulatory finding); Parameter RES30 etc.
// Descent: no AFM table, planning estimates (fuel: the cruise flow of the chosen power, the cautious choice)
const DESCENT_FPM = 500;         // average descent rate (estimate)
const DESCENT_KTAS = 170;        // average true airspeed in the descent (estimate)
const DESCENT_MAX_FPM = 1000;     // steepest descent planned after high terrain (owner, 10 Dec 2026)
const DESCENT_CLEAR_FT = 1000;    // descent kept this far above the sampled terrain until past it
const END_ZONE_NM = 3;            // within this of the destination: the approach (no descent floor)
const DEFAULT_ALT_FT = 12000;    // when Parameter gives no altitude (shown as assumed)
const CORRIDOR_NM = 25;          // weather stations this close to the route line are used
const MAX_STATIONS = 10;         // stations in the surface strip (departure and destination included)
// Saved copies used without asking again while younger than this (hours), by how often each source is
// updated (owner, 12 Dec 2026): a refresh that runs out of time keeps what it got, and the next one
// fills in the rest instead of starting over. Ages show in the footer when a copy is older.
const FRESH_H = { sigmet: 10 / 60, cwa: 10 / 60, metar: 10 / 60, pirep: 0.25, taf: 0.5, gairmet: 0.5, lamp: 1, nws: 1, mos: 3, model: 1 };
const MODEL_POINTS = 16;         // fewest points along the route for model clouds, temperatures and winds
const MODEL_MAX_POINTS = 32;     // most (one request; ~1 MB answer at 32 points and 48 hours)
const MODEL_SPACING_NM = 40;     // wanted spacing: long routes get more points, up to the most
const FINE_POINTS = 80;          // fewest points along the route (more on long routes: every ~2.5 nm, up to 400)
const FINE_SPACING_NM = 2.5;     // terrain and AIRMET/SIGMET/CWA sample spacing along the route
const TERRAIN_CORRIDOR_NM = 2;   // terrain also sampled this far each side of the route line (the highest used)
const TERRAIN_SIDE_MAX = 300;    // most side samples (both sides); fewer points sampled on long routes, said
const MAX_ROUTE_NM = 1200;       // longer routes aren't drawn
const MAX_AHEAD_H = 36;          // a departure further ahead than this isn't forecast here
const ROUTE_REFRESH_MINUTES = 30;
const ROUTE_ROWS = 8;            // text rows under the chart on a phone (the "Not checked" line takes 2)
const ROUTE_CACHE_HOURS = 3;     // saved data used when a download fails (marked cached)
// Model icing estimate: cloud cover at least this much, temperature in this range (°C). This is a
// rough rule of thumb from model clouds and temperatures, not the FAA's icing forecast (CIP/FIP).
const ICE_CLOUD_PCT = 60;
const ICE_T_MIN_C = -16;
const ICE_T_MAX_C = 0;
// Pressure levels read from the model (hPa), low to high altitude
const LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300];
// TAF code below needs these (same values as TDW TAF)
const OBS_MAX_AGE_MINUTES = 90;
const TEMPO_LOOKAHEAD_HRS = 12;
const WIND_CHANGE_KT = 10;
const WIND_DIR_CHANGE_DEG = 60;
const WIND_DIR_MIN_KT = 8;
const METAR_OLD_MINUTES = 60;
const GUST_ALERT_KT = 20;
const GUST_LOOKAHEAD_HRS = 24;

// ---------- Route colors ----------
const R = {
  bg1: new Color("#111827"), bg2: new Color("#0B1220"),
  text: new Color("#E2E8F0"), label: new Color("#94A3B8"), faint: new Color("#64748B"),
  warn: new Color("#FBBF77"), red: new Color("#F87171"), white: Color.white(),
  grid: new Color("#FFFFFF", 0.08), terrain: new Color("#8B5E34"), terrainEdge: new Color("#C08A55"),
  route: Color.white(), cloud: "#CBD5E1", ice: "#60A5FA", turb: "#FBBF24", sigmet: "#F87171",
  frz: new Color("#67E8F9"), obsc: "#A8A29E", cwa: "#E879F9",
};
const CATCOL = { VFR: "#22A447", MVFR: "#2F6FEB", IFR: "#E0352B", LIFR: "#C2339A", UNK: "#334155" };

// ---------- Run from the Scriptable app ----------
// No Parameter there: the script asks for the route (your last one filled in), so you can check
// it without the widget
const ROUTE_TOKENS = await (async () => {
  if (PARAM_TOKENS.length || (typeof config !== "undefined" && config.runsInWidget) || typeof Alert === "undefined") return PARAM_TOKENS;
  const fm = FileManager.local(), path = fm.joinPath(fm.documentsDirectory(), "route-last-param.txt");
  let last = "";
  try { if (fm.fileExists(path)) last = fm.readString(path).trim(); } catch (e) { /* none yet */ }
  const a = new Alert();
  a.title = "TDW Route";
  a.message = "From, [waypoints,] to, altitude, optionally a departure time and IFR\n(e.g. TDW SNL 9500, TDW CDS SNL 9500, TDW SAF 11500 +2H or TDW SNL 9000 IFR)\nOptions: 55%, 65%, 85% power (75% default); FUEL80 = usable gal at start; RES60 = reserve minutes (45 default)";
  a.addTextField("TDW SNL 10500", last);
  a.addAction("Show");
  a.addCancelAction("Cancel");
  if ((await a.presentAlert()) === -1) return null;                    // cancelled: nothing shown
  const v = a.textFieldValue(0).trim();
  try { if (v) fm.writeString(path, v); } catch (e) { /* not saved */ }
  return v.toUpperCase().split(/[\s,]+/).filter(Boolean);
})();

// ---------- Parameter ----------
// "T82 MTJ 14000", "KTDW KAPA FL150 +2H", "TDW SAF 11500 22:30", "TDW LBB 9500 7:30PM"
// Two airport codes (from, to), an altitude (feet MSL, or FL), and optionally a departure time:
// "+2H" / "+90M" from now, or a clock time (the phone's time zone; tomorrow if already past).
const ROUTE_PARAM = (() => {
  const toks = ROUTE_TOKENS || [];
  let alt = null, fl = false, dep = null, bad = null, ifr = null, power = null, fuel = null, res = null;
  const codes = [], dup = [];
  // The same option twice with different values is refused (never a silent pick); IFR with VFR,
  // two altitudes and two departure times too
  const pick = (name, cur, v) => { if (cur !== null && JSON.stringify(cur) !== JSON.stringify(v)) dup.push(name); return v; };
  for (const t of toks) {
    let m;
    if ((m = t.match(/^(\d{1,3})%$/))) {
      if (!CRUISE[Number(m[1])]) bad = `power "${t}" (55%, 65%, 75% or 85%)`; else power = pick("power", power, Number(m[1]));
    }
    else if ((m = t.match(/^FUEL(\d{1,3}(?:\.\d)?)$/))) fuel = pick("FUEL", fuel, Number(m[1]));
    else if ((m = t.match(/^RES(\d{1,3})$/))) res = pick("RES", res, Number(m[1]));
    else if (t === "IFR") ifr = pick("IFR/VFR", ifr, true);    // cruising altitudes by the IFR rule (91.179); default VFR
    else if (t === "VFR") ifr = pick("IFR/VFR", ifr, false);
    else if ((m = t.match(/^\+(\d{1,2}(?:\.\d)?)H$/))) dep = pick("departure time", dep, { rel: Number(m[1]) * 60 });
    else if ((m = t.match(/^\+(\d{1,4})M$/))) dep = pick("departure time", dep, { rel: Number(m[1]) });
    else if ((m = t.match(/^(\d{1,2}):(\d{2})(AM|PM)?$/)) || (m = t.match(/^(\d{1,2})()(AM|PM)$/))) {
      let h = Number(m[1]), mi = Number(m[2] || 0);
      // 12-hour clock: 1 to 12 with AM/PM (13PM, 0AM refused); 24-hour: 0 to 23
      if (m[3] && (h < 1 || h > 12)) bad = `time "${t}" (1 to 12 with AM/PM)`;
      else {
        if (m[3] === "PM" && h < 12) h += 12;
        if (m[3] === "AM" && h === 12) h = 0;
        if (h > 23 || mi > 59) bad = `time "${t}"`; else dep = pick("departure time", dep, { h, mi });
      }
    }
    // Flight levels: FL010 to FL250 in 500 ft steps (FL095, FL150 ...); a pressure altitude
    else if ((m = t.match(/^FL(\d{2,3})$/))) {
      const v = Number(m[1]);
      if (v < 10 || v % 5) bad = `flight level "${t}"`; else { alt = pick("altitude", alt, v * 100); fl = true; }
    }
    // Plain altitudes are feet MSL (altimeter setting) and stop at 17,999: from 18,000 up, a flight level
    else if (/^\d{3,5}$/.test(t)) {
      const v = Number(t);
      if (v >= 18000) bad = `altitude ${t}: at 18,000 and above use a flight level (e.g. FL${Math.round(v / 100)})`;
      else alt = pick("altitude", alt, v);
    }
    else if (/^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(t)) codes.push(/^[A-Z]{3}$/.test(t) ? "K" + t : t);
    else bad = `"${t}"`;
  }
  if (bad) return { err: `not understood: ${bad}` };
  if (dup.includes("IFR/VFR")) return { err: "IFR and VFR both given: choose one" };
  if (dup.length) return { err: `${[...new Set(dup)].join(", ")} given twice with different values` };
  if (fuel !== null && !(fuel > 0 && fuel <= USABLE_GAL)) return { err: `FUEL must be 1 to ${USABLE_GAL} usable gal` };
  if (res !== null && res > 240) return { err: "RES must be 0 to 240 minutes" };
  // Two airports, or up to 4 waypoints between them (airport codes), e.g. "TDW CDS SNL 9500"
  if (codes.length < 2) return { err: "needs two airports, e.g. \"T82 MTJ 14000\"" };
  if (codes.length > 6) return { err: "at most 4 waypoints between the airports" };
  if (codes.some((c, i) => i && c === codes[i - 1])) return { err: `${codes.find((c, i) => i && c === codes[i - 1]).replace(/^K(?=[A-Z0-9]{3}$)/, "")} is listed twice in a row` };
  if (alt !== null && (alt < 1000 || alt > MAX_PA_FT)) return { err: "altitude must be 1,000 ft to FL250 (AFM limit)" };
  const now = Date.now();
  let depMs = now;
  if (dep && dep.rel !== undefined) depMs = now + dep.rel * 60000;
  else if (dep) {
    const d = new Date(); d.setHours(dep.h, dep.mi, 0, 0);
    if (d.getTime() < now - 15 * 60000) d.setDate(d.getDate() + 1);   // already past: tomorrow
    depMs = d.getTime();
  }
  // A clock time is the phone's time zone; a time the clock change skips (e.g. 2:30 AM when clocks
  // go forward) is refused. A time that happens twice (clocks go back) is the first one.
  if (dep && dep.rel === undefined) {
    const d = new Date(depMs);
    if (d.getHours() !== dep.h || d.getMinutes() !== dep.mi) return { err: "that clock time doesn't exist that day (clock change)" };
  }
  if (depMs > now + MAX_AHEAD_H * 3600000) return { err: `departure more than ${MAX_AHEAD_H} h ahead` };
  return { from: codes[0], to: codes[codes.length - 1], codes, alt: alt ?? DEFAULT_ALT_FT, altAssumed: alt === null, fl, depMs, depGiven: !!dep, ifr: ifr === true,
    power: power ?? DEFAULT_POWER, fuel, res: res ?? DEFAULT_RESERVE_MIN, resGiven: res !== null };
})();

// ---------- Time budget ----------
const RUN_BUDGET_S = 24;
const T_START = Date.now();
const remainingS = () => RUN_BUDGET_S - (Date.now() - T_START) / 1000;
const withTimeout = (p, s) => {
  let tm = null;
  return Promise.race([p, new Promise((_, rej) => { tm = Timer.schedule(Math.max(500, s * 1000), false, () => rej(new Error("timeout"))); })])
    .finally(() => { try { if (tm && tm.invalidate) tm.invalidate(); } catch (e) { /* already fired */ } });
};
let RUN_DONE = false;
let ICON_POS = null;

// ---------- Geometry ----------
const RAD = Math.PI / 180;
// Point a fraction f of the way along the great circle from a to b
function gcPoint(a, b, f) {
  const φ1 = a.lat * RAD, λ1 = a.lon * RAD, φ2 = b.lat * RAD, λ2 = b.lon * RAD;
  const d = 2 * Math.asin(Math.sqrt(Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2));
  if (d < 1e-9) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
  const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
  const z = A * Math.sin(φ1) + B * Math.sin(φ2);
  return { lat: Math.atan2(z, Math.sqrt(x * x + y * y)) / RAD, lon: Math.atan2(y, x) / RAD };
}
// True course from a to b (degrees)
function course(a, b) {
  const φ1 = a.lat * RAD, φ2 = b.lat * RAD, Δλ = (b.lon - a.lon) * RAD;
  const y = Math.sin(Δλ) * Math.cos(φ2), x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
// Cruising altitude for the direction of flight, by magnetic course (000-179 "eastbound", 180-359
// "westbound"), judged per leg:
// - VFR, 14 CFR 91.159(a): in level cruise more than 3,000 ft AGL: eastbound odd thousands + 500
//   (3,500, 5,500 ...), westbound even thousands + 500 (4,500, 6,500 ...). Not at 18,000 and above
//   (Class A is IFR only, 91.135).
// - IFR ("IFR" in the parameter), 14 CFR 91.179(b): in uncontrolled airspace (in controlled airspace
//   ATC assigns the altitude): below 18,000 eastbound odd thousands, westbound even thousands; from
//   18,000 to below FL290 eastbound odd flight levels (FL190, FL210 ...), westbound even (FL180 ...).
// Variation: the airport records at the leg's ends (built-in or FAA feed), allowed ±ALT_VAR_MARGIN
// for the change along the leg; none known: ±ALT_VAR_UNKNOWN (any lower-48 value), so a course that
// close to 000° or 180° isn't judged ("check"). Not checked: minimum IFR altitudes (91.177), ATC
// assignments, the course actually flown. aglMax: highest cruise height above the terrain (null =
// unknown: the VFR rule is taken to apply). Returns null when there's nothing to say; need: the
// direction every leg clearly has ("odd"/"even"), else null.
const ALT_VAR_MARGIN = 5, ALT_VAR_UNKNOWN = 20;
function altRuleCheck(alt, legs, aglMax, ifr = false) {
  const r = { text: null, need: null };
  // Magnetic course along each leg, not just at its start: the great-circle course at the start,
  // 1/4, 1/2, 3/4 and the end, each with the variation there (straight-line between the two
  // airports' variations; one known: that one, with a wider margin; none known: never taken as 0,
  // only a direction more than 20° from 000/180 is judged). A leg whose course crosses 000/180 on
  // the way can't be judged as one direction.
  const res = legs.filter((l) => l.d >= 1 && posOk(l.a.lat, l.a.lon) && posOk(l.b.lat, l.b.lon)).map((l) => {
    const va = Number.isFinite(l.a.magVarEast) ? l.a.magVarEast : null, vb = Number.isFinite(l.b.magVarEast) ? l.b.magVarEast : null;
    const both = va !== null && vb !== null, one = va !== null || vb !== null;
    const margin = both ? ALT_VAR_MARGIN : one ? ALT_VAR_MARGIN + Math.abs((va ?? vb)) / 2 + 3 : ALT_VAR_UNKNOWN;
    const samples = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const p = gcPoint(l.a, l.b, Math.min(f, 0.999)), q = gcPoint(l.a, l.b, Math.min(f, 0.999) + 0.001);
      const v = both ? va + (vb - va) * f : one ? (va ?? vb) : 0;
      return (((course(p, q) - v) % 360) + 360) % 360;
    });
    const edgeOf = (mc) => Math.min(mc, Math.abs(mc - 180), 360 - mc);         // degrees from 000/180
    const needs = new Set(samples.map((mc) => (mc < 180 ? "odd" : "even")));
    const mc = samples[2];
    return { l, mc, need: mc < 180 ? "odd" : "even", sure: needs.size === 1 && Math.min(...samples.map(edgeOf)) > margin, varKnown: both };
  });
  if (!res.length) return null;
  const needs = [...new Set(res.filter((x) => x.sure).map((x) => x.need))];
  if (needs.length === 1 && res.every((x) => x.sure)) r.need = needs[0];
  const tag = ifr ? "IFR alt (91.179, uncontrolled airspace)" : "VFR alt (91.159)";   // IFR: ATC assigns in controlled
  if (!ifr && alt >= 18000) { r.text = "VFR not allowed at 18,000 and above (Class A, 91.135): add IFR"; return r; }
  if (!ifr && aglMax !== null && aglMax <= 3000) return r.need ? r : null;   // VFR rule doesn't apply this low
  // Offset in a 2,000 ft cycle: VFR odd 1,500 / even 500; IFR odd 1,000 / even 0
  const off = (need) => (ifr ? (need === "odd" ? 1000 : 0) : need === "odd" ? 1500 : 500);
  const has = ["odd", "even"].find((n) => alt % 2000 === off(n)) || null;
  const opts = (need) => { const lo = Math.floor((alt - off(need)) / 2000) * 2000 + off(need);
    return [lo, lo + 2000].filter((a) => a >= 3000 && a <= (ifr ? 25000 : 17500) && a !== alt).map(ftText).join(" or "); };
  const rule = (need) => (ifr ? `${need} ${alt >= 17000 ? "thousands / flight levels" : "thousands"}` : `${need} thousands + 500`);
  const mag = (x) => `${x.varKnown ? "" : "~"}${String(Math.round(x.mc) % 360).padStart(3, "0")}° mag${x.varKnown ? "" : " est."}`;
  const dirTxt = (x) => `${x.need === "odd" ? "eastbound" : "westbound"} (${mag(x)})`;
  const legName = (x) => (res.length > 1 ? `${disp(x.l.a.id)}→${disp(x.l.b.id)} ` : "");
  const wrong = res.filter((x) => x.sure && has !== x.need);
  if (wrong.length) {
    const x = wrong[0];
    r.text = `${tag}: ${legName(x)}${dirTxt(x)} → ${rule(x.need)}${opts(x.need) ? `: ${opts(x.need)}` : ""}` +
      (wrong.length > 1 ? ` · +${wrong.length - 1} more leg` : "") + (needs.length > 1 ? " · legs differ: one altitude can't fit all" : "");
  } else if (res.some((x) => !x.sure)) {
    const x = res.find((y) => !y.sure);
    r.text = `${tag}: ${legName(x)}course ${mag(x)} is near 000°/180°: check your magnetic course`;
  }
  return r.text ? r : r.need ? r : null;
}
// Areas (polygons, holes, MultiPolygons, the 180° line): core/areas.js
// Station name as shown: KSJT -> SJT, KT82 -> T82 (US K-prefixed codes)
const disp = (id) => String(id || "").replace(/^K(?=[A-Z0-9]{3}$)/, "");
const posOk = (la, lo) => num(la) !== null && num(lo) !== null && Math.abs(num(la)) <= 90 && Math.abs(num(lo)) <= 180 && !(num(la) === 0 && num(lo) === 0);

// ---------- Airports ----------
// Position and elevation: built-in records, your Airport Directory data, else the FAA airport feed
async function airportInfo(id) {
  const k = KNOWN_AIRPORTS[id];
  // src: where position and elevation came from (built-in, FAA directory with its cycle,
  // OurAirports, AWC feed); updated: when the directory data was saved (old data is said)
  if (k && posOk(k.lat, k.lon)) return { id, lat: k.lat, lon: k.lon, elevFt: num(k.elevFt), magVarEast: num(k.magVarEast), src: "built-in" };
  for (const key of [id, id.replace(/^K(?=[A-Z]{3}$)/, "")]) {
    const off = await loadOffline(key);
    // Magnetic variation: the FAA directory's (OurAirports has none: unknown, never 0)
    if (off && posOk(off.lat, off.lon)) return { id, lat: off.lat, lon: off.lon, elevFt: off.elevFt, magVarEast: off.faaMagVarEast ?? null,
      src: off.source === "faa" ? `FAA${off.faaCycle ? ` ${off.faaCycle}` : ""}` : "OurAirports", updated: Number.isFinite(off.updated) ? off.updated : null };
  }
  // FAA airport feed, saved for a year (an airport doesn't move), so it works offline too
  return withCache(`apt-${id}`, id, 24 * 365, async () => {
    const data = await getJSON(`https://aviationweather.gov/api/data/airport?ids=${encodeURIComponent(id)}&format=json`);
    const ids = [id, shortId(id), id.replace(/^K/, "")];
    const a = Array.isArray(data) ? data.find((r) => r && [r.icaoId, r.faaId, r.id].some((x) => ids.includes(String(x || "").toUpperCase()))) : null;
    if (!a || !posOk(a.lat, a.lon)) return null;
    const e = num(a.elev);
    // Variation ("6E", "10W", "-4"): kept only when it reads cleanly, else unknown (never 0)
    const md = String(a.magdec ?? "").trim().match(/^([+-]?\d+(?:\.\d+)?)\s*([EW])?$/i);
    const mv = md && Math.abs(Number(md[1])) <= 30 ? ((md[2] || "").toUpperCase() === "W" ? -Math.abs(Number(md[1])) : (md[2] || "").toUpperCase() === "E" ? Math.abs(Number(md[1])) : Number(md[1])) : null;
    return { id, lat: num(a.lat), lon: num(a.lon), elevFt: e !== null && e > -460 && e < 4600 ? Math.round(e * 3.28084) : null, magVarEast: mv, src: "AWC" };
  }, (r) => !!r && posOk(r.lat, r.lon)).finally(() => { delete SOURCES[`apt-${id}`]; });
}

