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
const METAR_BOX_NM = 150;        // METAR search boxes: one per this much route (review of #126)
const METAR_PARALLEL = 4;        // METAR box requests at a time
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
const ROUTE_ROW_CHARS = 56;      // about what fits one row at full size on a phone (10 pt semibold): a longer hazard line may wrap when rows are free
const ROUTE_FOOT_CHARS = 66;     // the same for the 9 pt lines above the advisory (source problems): longer takes two rows (60 until 23 Dec 2026: a 61-character line fit one on the iPhone)
const ROUTE_ROWS = 8;            // text rows under the chart on a phone (the "Not checked" line takes 2)
const ROUTE_CACHE_HOURS = 3;     // saved data used when a download fails (marked cached)
// Model icing estimate: cloud cover at least this much, temperature in this range (°C). This is a
// rough rule of thumb from model clouds and temperatures, not the FAA's icing forecast (CIP/FIP).
const ICE_CLOUD_PCT = 60;
const ICE_T_MIN_C = -16;
const ICE_T_MAX_C = 0;
// Pressure levels read from the model (hPa), low to high altitude
const LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300];
// The shared TAF code Route uses needs these (same values as TDW TAF)
const OBS_MAX_AGE_MINUTES = 90;
const WIND_CHANGE_KT = 10;
const WIND_DIR_CHANGE_DEG = 60;
const WIND_DIR_MIN_KT = 8;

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

