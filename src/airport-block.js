// ---------- Airport (the widget's Parameter field) ----------
// Leave Parameter blank for Tradewind (TDW). Or type an airport code, e.g.
// "KLBB" or "LBB" (3-letter US codes get a K added). A second code is a backup
// station for weather when the first has no report, e.g. "KHHF KAMA".
// Numbers (like a weight, "3200") are ignored here; scripts that use them read them separately.
// "NEAREST" (or "NEAR" / "HERE") uses the airport nearest your current location instead.
// An airport with no weather of its own (e.g. "F21") automatically uses the
// nearest airport that has it, unless you give a backup code yourself.
// A field elevation can be given too, e.g. "F21 2102FT" (otherwise it comes from
// the airport record, or from the ground elevation at the airport if that's missing).
const TDW = {
  station: "KTDW", backup: "KAMA", lat: 35.17, lon: -101.83,
  elevFt: 3649,      // Tradewind field elevation
  magVarEast: 6,     // METAR wind is TRUE, runway numbers are MAGNETIC
  runways: [         // exact magnetic headings
    { id: "17", hdg: 172 },
    { id: "35", hdg: 352 },
    { id: "05", hdg: 50 },
    { id: "23", hdg: 230 },
  ],
};
const PARAM_TOKENS = String((typeof args !== "undefined" && args.widgetParameter) || "")
  .toUpperCase().split(/[\s,]+/).filter(Boolean);
const NEAREST = PARAM_TOKENS.some((t) => ["NEAREST", "NEAR", "HERE"].includes(t));
const RESERVED_WORDS = ["NEAREST", "NEAR", "HERE", "OBS", "WET", "NOAC", "ROLL"]; // never airport codes (OBS, WET, NOAC, ROLL: TDW Perf options; NIGHT is 5 letters)
const PARAM_CODES = NEAREST ? [] : PARAM_TOKENS.filter((c) => !RESERVED_WORDS.includes(c) && !/^\d+FT$/.test(c) && /^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(c))
  .map((c) => (/^[A-Z]{3}$/.test(c) ? "K" + c : c));
// These can change at run time when NEAREST is used (see resolveNearest).
let CUSTOM = PARAM_CODES.length > 0 && PARAM_CODES[0] !== TDW.station;
let STATION = CUSTOM ? PARAM_CODES[0] : TDW.station;
// Backups are kept separately for the METAR and the TAF: the nearest airport with
// a current METAR isn't always the nearest one with a TAF. A second code in
// Parameter is used for both.
// A second code is always used, Tradewind included ("TDW LBB" = LBB as backup).
let BACKUP_STATION = PARAM_CODES[1] || (CUSTOM ? null : TDW.backup);   // METAR backup
let BACKUP_TAF_STATION = BACKUP_STATION;                               // TAF backup
// Minutes since a weather report was issued, from its own time; NaN if it has none
// or it can't be read. usableAge: a real time, at most 5 min in the future (clock
// differences), and no older than maxMin. Used for live and saved reports alike.
function reportAgeMin(m) {
  // obsTime: whole seconds as a plain number; reportTime: an ISO date. Anything else: no time.
  const o = m ? num(m.obsTime) : null;
  const t = o !== null && o > 0 ? o * 1000 : (m && typeof m.reportTime === "string" ? Date.parse(m.reportTime) : NaN);
  return (Date.now() - t) / 60000;
}
const usableAge = (m, maxMin) => { const a = reportAgeMin(m); return isFinite(a) && a >= -5 && a <= maxMin; };

// Variable wind direction from the raw METAR, e.g. "18015G25KT 120V240" -> { from: 120,
// to: 240 } (true degrees, clockwise from -> to), else null. The decoded feed gives only
// the prevailing direction, so this is read from the report text.
function windRange(m) {
  const g = String((m && m.rawOb) || "").match(/\b(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS)\s+(\d{3})V(\d{3})\b/);
  return g ? { from: Number(g[1]), to: Number(g[2]) } : null;
}
const rangeText = (m) => {
  const r = windRange(m);
  return r ? ` ${String(r.from).padStart(3, "0")}V${String(r.to).padStart(3, "0")}` : "";
};
// Worst wind anywhere in a direction range (range and hdg in the same reference) for a
// speed: most crosswind, most tailwind, least headwind. Exact: the extremes can only be
// at the range's ends or at directions square to / along the runway inside the range.
// range.span (optional): the true width when known. A width of 360° or more (e.g. a wide
// reported range plus a heading allowance) is the full circle: the whole wind or gust can be
// crosswind or tailwind. (Worked out from from/to alone, 360° would wrap to 0°.)
function rangeWorst(range, speed, hdg) {
  if (range.span !== undefined && range.span >= 360) return { xw: speed, tw: speed, hw: -speed };
  const span = range.span !== undefined ? range.span : (((range.to - range.from) % 360) + 360) % 360;
  const inRange = (dir) => ((((dir - range.from) % 360) + 360) % 360) <= span;
  const dirs = [range.from, range.from + span, ...[0, 90, 180, 270].map((k) => hdg + k).filter(inRange)];
  let xw = 0, tw = 0, hw = Infinity;
  for (const dir of dirs) {
    const a = ((dir - hdg) * Math.PI) / 180;
    xw = Math.max(xw, Math.abs(speed * Math.sin(a)));
    const h = speed * Math.cos(a);
    tw = Math.max(tw, -h);
    hw = Math.min(hw, h);
  }
  return { xw, tw, hw };
}

// Network limits for the code below. Each widget can set these to its own run budget:
// NET_OK() false = start no new request (or iCloud download); NET_TIMEOUT() = seconds for one.
let NET_OK = () => true;
let NET_TIMEOUT = () => 8;
// SITE_LOCKED: set when a widget stops waiting for the airport lookup; a lookup that
// finishes later then changes nothing (SITE, the backups)
let SITE_LOCKED = false;
// BACKUP_LOCKED: the same for the automatic backup lookup (its own lock, so letting a backup
// lookup run never reopens the airport lookup)
let BACKUP_LOCKED = false;

// A saved JSON file, or null if it's missing or damaged (never throws, so one bad
// file can't take the whole widget down).
function readJson(fm, path) {
  try { return fm.fileExists(path) ? JSON.parse(fm.readString(path)) : null; } catch (e) { return null; }
}
const shortId = (id) => (id ? String(id).replace(/^K(?=[A-Z]{3}$)/, "") : "");
let LABEL = shortId(STATION);

// ---------- Nearest airport (Parameter "NEAREST") ----------
// Home bases: within 3 nm of one of these, use it (with its backup weather)
// rather than whichever nearby airport happens to publish its own METAR.
const HOME_BASES = [{ station: "KTDW", backup: "KAMA", lat: 35.17, lon: -101.83 }];
let NEAREST_NM = null;
let LOCATION_OLD = false;
let LOCATION_ROUGH = null;   // the fix's accuracy in meters, when worse than 1,500 m (or null) // NEAREST used the last saved location (no fix right now)
const ELEV_OVERRIDE_FT = (() => {
  const t = PARAM_TOKENS.find((x) => /^\d{2,5}FT$/.test(x));
  return t ? parseInt(t, 10) : null;
})();

function distNm(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 3440.065 * 2 * Math.asin(Math.sqrt(h));
}

// Airports publishing a METAR or TAF near a point, nearest first.
async function stationsNear(loc, kind) {
  for (const span of [1.0, 2.5]) {
    try {
      // Longitude span widened by latitude, so the box always holds the whole circle of
      // that radius (a degree of longitude is shorter the further north you are).
      const lonSpan = (span * 1.05) / Math.max(0.3, Math.cos((loc.lat * Math.PI) / 180));
      const box = [loc.lat - span, loc.lon - lonSpan, loc.lat + span, loc.lon + lonSpan].map((v) => v.toFixed(3)).join(",");
      if (!NET_OK()) return [];
      const req = new Request(`https://aviationweather.gov/api/data/${kind}?bbox=${box}&format=json`);
      req.timeoutInterval = NET_TIMEOUT();
      const data = await req.loadJSON();
      const list = (Array.isArray(data) ? data : [])
        .filter((x) => x && /^[A-Z][A-Z0-9]{3}$/.test(x.icaoId || "") && num(x.lat) !== null && num(x.lon) !== null &&
          Math.abs(num(x.lat)) <= 90 && Math.abs(num(x.lon)) <= 180 &&
          // METAR search: only stations with a current report (90 min) that includes a wind speed
          (kind !== "metar" || (usableAge(x, 90) && num(x.wspd) !== null && num(x.wspd) >= 0)) &&
          // TAF search: only TAFs still valid (validTimeTo, as in the TAF data, when given)
          (kind !== "taf" || x.validTimeTo === undefined || (num(x.validTimeTo) ?? 0) > Date.now() / 1000))
        .map((x) => ({ id: x.icaoId, lat: num(x.lat), lon: num(x.lon), d: distNm(loc, { lat: num(x.lat), lon: num(x.lon) }) }))
        .sort((a, b) => a.d - b.d);
      const seen = new Set();
      const unique = list.filter((x) => (seen.has(x.id) ? false : seen.add(x.id)));
      // Nearest one more than 60 nm away: look in the wider box too, since a closer
      // airport can sit just outside the small box (its corners reach further than its sides).
      if (unique.length && (unique[0].d <= 60 || span === 2.5)) return unique;
    } catch (e) { /* try a wider box, then give up */ }
  }
  return [];
}

// STATION_LOCKED: set when a widget stops waiting for the NEAREST search; a search that
// finishes later can't change the airport mid-run
let STATION_LOCKED = false;
function setStation(id, backup, tafBackup = backup) {
  if (STATION_LOCKED) return;
  STATION = id;
  BACKUP_STATION = backup && backup !== id ? backup : null;
  BACKUP_TAF_STATION = tafBackup && tafBackup !== id ? tafBackup : null;
  CUSTOM = id !== TDW.station;
  LABEL = "📍" + shortId(id) + (LOCATION_OLD ? " (last fix)" : ""); // last fix = saved location, up to 12 h old
}

// For "NEAREST": find where you are and pick the nearest airport with a current
// METAR (the search only returns airports reporting now). Its METAR backup is the
// next nearest one; with needTaf, the TAF backup is the nearest TAF airport.
// No location: the last known one is used; failing that, TDW.
async function resolveNearest(needTaf) {
  if (!NEAREST) return;
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), "nearest-location.json");
  let loc = null;
  try {
    Location.setAccuracyToThreeKilometers();
    const l = await Location.current();
    const acc = l ? num(l.horizontalAccuracy) : null;        // meters, when Scriptable gives it
    if (!STATION_LOCKED) LOCATION_ROUGH = acc === null || acc > 1500 ? acc : null;
    const la = num(l && l.latitude), lo = num(l && l.longitude);
    if (la === null || lo === null || Math.abs(la) > 90 || Math.abs(lo) > 180 || (la === 0 && lo === 0)) throw new Error("bad fix");
    loc = { lat: la, lon: lo };
    writeJson(fm, cache, { ...loc, t: Date.now() });
  } catch (e) {
    // No location right now: use the last one, if it's from the last 12 hours.
    const saved = readJson(fm, cache);
    const age = saved ? Date.now() - num(saved.t) : NaN;      // not from the future, at most 12 h old
    const la = saved ? num(saved.lat) : null, lo = saved ? num(saved.lon) : null;
    if (age >= -300000 && age < 12 * 3600000 && la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0)) {
      loc = { lat: la, lon: lo };
      if (!STATION_LOCKED) LOCATION_OLD = true;
    }
  }
  if (STATION_LOCKED) return;
  if (!loc) { LABEL = "TDW (no GPS)"; return; } // no location: Tradewind, and says so
  for (const h of HOME_BASES) {
    if (distNm(loc, h) <= 3) {
      setStation(h.station, h.backup);
      NEAREST_NM = distNm(loc, h);
      return;
    }
  }
  const mets = await stationsNear(loc, "metar");
  if (STATION_LOCKED) return;
  if (!mets.length) { LABEL = "TDW (none near)"; return; } // no reporting airport nearby
  // Backup: the reporting airport nearest the CHOSEN airport (not you), within 60 nm of it
  // (same limit as for airports typed in)
  const near0 = (x) => distNm({ lat: mets[0].lat, lon: mets[0].lon }, { lat: x.lat, lon: x.lon });
  const bk = mets.slice(1).map((x) => ({ id: x.id, d: near0(x) })).filter((x) => x.d <= 60).sort((a, b) => a.d - b.d)[0];
  const backup = bk ? bk.id : null;
  let tafBackup = null;
  if (needTaf) {
    const tafs = await stationsNear(loc, "taf");
    const other = tafs.filter((t) => t.id !== mets[0].id).map((t) => ({ id: t.id, d: near0(t) })).filter((t) => t.d <= 60).sort((a, b) => a.d - b.d)[0];
    tafBackup = other ? other.id : null;
  }
  setStation(mets[0].id, backup, tafBackup);
  NEAREST_NM = mets[0].d;
  // Far from the nearest reporting airport: show how far, e.g. "📍GUY 74nm"
  if (NEAREST_NM > 25) LABEL += ` ${Math.round(NEAREST_NM)}nm`;
}

// Where the airport is, its elevation, variation and runways. TDW's are set
// above; any other airport's come from aviationweather.gov airport info
// (saved for 30 days). There, runway headings are runway number x 10.
// Exact data for airports we've looked up, shared by all four widgets so they
// always agree on wind components. Each runway: both end IDs, FAA magnetic
// headings, takeoff length, landing length (less if a threshold is displaced),
// threshold elevations (for slope) and surface (paved: false = grass, unless
// surf: "dirt" or "gravel"). magVarEast goes with the
// headings: METAR wind (true) minus magVarEast = magnetic wind.
// obsTO: [from ids[0], from ids[1]] — true if there's an obstacle off the departure
// end when taking off from that end (TDW Perf then uses the 50 ft numbers there).
// Other airports come from the aviationweather.gov airport feed (headings =
// runway number x 10, no slope, no displaced thresholds).
const KNOWN_AIRPORTS = {
  // checked: date this record was compared with an independent source, and what was found.
  // Records with no check (or one over KNOWN_CHECK_MAX_DAYS old) are marked "rwy data unverified".
  KTDW: { lat: 35.17, lon: -101.83, elevFt: 3649, magVarEast: 6,
    checked: "2026-12-03", checkNote: "aviationweather.gov airport feed: elevation 1112 m (3,648 ft) and 05/23 true 56° match; 17/35 listed 180° true vs 178° here",
    runways: [
    // FAA: displaced thresholds 290 ft (17) and 289 ft (35): landing 4,808 / 4,809 ft
    { ids: ["17", "35"], hdg: [172, 352], len: 5098, lda: [4808, 4809], elev: [3648.5, 3639.2], paved: true },
    { ids: ["05", "23"], hdg: [50, 230], len: 3000, lda: [3000, 3000], elev: [3642.6, 3626.9], paved: true,
      // FAA: "Housing and school surrounds Rwy 23 end" (the NE end) = off the departure end taking off on 05
      obsTO: [true, false], obsNote: ["houses & school off departure end", null] },
  ] },
  // Memphis Muni. Checked against the FAA record (AirNav, FAA information effective 25 Dec 2025):
  // 17/35 4,670 x 75 asphalt, 173/353 magnetic = 181/001 true (var 8E), ends 2,102 / 2,070 ft;
  // 08/26 2,750 x 70 turf, 082/262 magnetic, end elevations not published. Obstructions (FAA): rwy 35
  // end 25 ft trees 800 ft out (24:1); rwy 26 end 22 ft trees 70 ft out, 60 ft right (3:1); rwy 08
  // end 8 ft road 100 ft out (12:1). FAA remark: landing rwy 08, plan touchdown beyond the paved runway.
  F21: { lat: 34.7396, lon: -100.5297, elevFt: 2102, magVarEast: 8,
    checked: "2026-12-07", checkNote: "FAA record via AirNav (eff. 25 Dec 2025): position, elevation, var 8E, both runways' length, width, surface, headings and 17/35 end elevations match",
    note: "08: touch down beyond the paved runway (FAA)",
    runways: [
    { ids: ["17", "35"], hdg: [173, 353], len: 4670, lda: [4670, 4670], elev: [2102.0, 2070.0], paved: true,
      obsTO: [true, false], obsNote: ["25 ft trees off departure end", null] },
    { ids: ["08", "26"], hdg: [82, 262], len: 2750, lda: [2750, 2750], elev: [null, null], paved: false, surf: "grass",
      obsTO: [true, true], obsNote: ["22 ft trees close off departure end", "8 ft road off departure end"] },
  ] },
  // River Falls, Amarillo. Checked against the FAA record (AirNav, FAA information effective 21 Mar
  // 2024): 17/35 6,015 x 60 asphalt, ends at the same longitude = true N-S (180/360); FAA var 08E, so
  // 172/352 magnetic; ends 3,585 / 3,570 ft. 04/22 3,200 x 70 turf, ends 3,575 / 3,580 ft, 044/224
  // true from the end coordinates = 036/216 magnetic. Rwy 17's displaced threshold: FAA runway data
  // 151 ft, FAA remark "marked at 415 ft, not lighted"; 415 is used (landing 17: 5,600 ft). FAA remark:
  // day length 6,015 ft, night length 5,000 ft. Obstructions at the rwy 17 end (FAA): 15 ft road
  // 210 ft out and 8 ft fence 180 ft out, 135 ft either side. Private ownership.
  H81: { lat: 35.0814, lon: -101.7558, elevFt: 3585, magVarEast: 8, note: "17/35: 5,000 ft at night (use NIGHT)",
    checked: "2026-12-07", checkNote: "FAA record via AirNav (eff. 21 Mar 2024) and FAA remarks: position, elevation, both runways' length, width, surface and end elevations, night length 5,000 ft match; var 8E (was 5E here: same true headings)",
    runways: [
    { ids: ["17", "35"], hdg: [172, 352], len: 6015, lda: [5600, 6015], elev: [3585.0, 3570.0], paved: true, nightLen: 5000,
      obsTO: [false, true], obsNote: [null, "road & fence off departure end"] },
    { ids: ["04", "22"], hdg: [36, 216], len: 3200, lda: [3200, 3200], elev: [3575.0, 3580.0], paved: false, surf: "grass" },
  ] },
  KAPA: { lat: 39.57, lon: -104.85, elevFt: 5885, magVarEast: 8,
    checked: "2026-12-03", checkNote: "aviationweather.gov airport feed: elevation 1794 m (5,886 ft), 17L/R true 178°, 10 true 111° match",
    runways: [
    { ids: ["17L", "35R"], hdg: [170, 350], len: 10001, lda: [10001, 10001], elev: [5793.0, 5884.9], paved: true },
    { ids: ["17R", "35L"], hdg: [170, 350], len: 7001, lda: [7001, 7001], elev: [5803.7, 5868.7], paved: true },
    { ids: ["10", "28"], hdg: [103, 283], len: 4800, lda: [4400, 4800], elev: [5824.1, 5793.8], paved: true },
  ] },
};

// Grass, dirt, gravel and unknown-surface runways are marked (🌱 = grass, ? = unknown)
// and never picked as the best runway while a paved one exists. false = treat them
// like any other runway.
const AVOID_UNPAVED = true;

// Surface: null = paved, else "grass", "dirt", "gravel", "water" or "unknown".
function surfaceKind(s) {
  const u = String(s || "").toUpperCase().trim();
  if (/WATER/.test(u) || u === "W") return "water";
  if (/DIRT|SOIL|SAND|CLAY|CALICHE|EARTH/.test(u) || u === "D") return "dirt";
  if (/GVL|GRVL|GRAVEL|(^|[^A-Z])GRE([^A-Z]|$)/.test(u) || u === "G") return "gravel"; // GRE = OurAirports gravel
  if (/TURF|TORF|GRS|GRAS|SOD/.test(u) || u === "T") return "grass";
  // Paved only when one of its parts is a known asphalt or concrete code (whole parts,
  // e.g. "ASPH-G", "CONC-TRTD", "ASPH/ CONC"). Anything else, including blank, PER
  // (permanent, type unknown), BIT, MAC, and TRTD/COP/COM on their own, is "unknown":
  // never assumed paved.
  const PAVED = ["A", "C", "ASP", "ASPH", "ASPHALT", "ASHPHALT", "CON", "CONC", "CONCRETE", "PEM", "PAVED", "TARMAC"];
  if (u.split(/[^A-Z]+/).some((part) => PAVED.includes(part))) return null;
  return "unknown";
}
// Runway name with its surface mark: "26 🌱", "26 dirt", "26 ?" (surface unknown);
// paved = just "26".
function rwyLabel(r) {
  if (!r || !r.surf) return r ? r.id : "";
  return r.surf === "grass" ? `${r.id} 🌱` : r.surf === "unknown" ? `${r.id} ?` : `${r.id} ${r.surf}`;
}
// Paved first (when AVOID_UNPAVED), then the given order.
const pavedFirst = (a, b) => (AVOID_UNPAVED ? (a.surf ? 1 : 0) - (b.surf ? 1 : 0) : 0);

let SITE = { lat: TDW.lat, lon: TDW.lon, elevFt: TDW.elevFt, magVarEast: TDW.magVarEast,
  runways: TDW.runways, exact: true };

// Parallel runways have the same wind: 17L + 17R -> "17L/R" (for the wind widgets).
function mergeParallels(pairs) {
  const groups = {};
  for (const [a, b] of pairs) {
    const n = (x) => String(x.id).replace(/[LRC]$/, "").padStart(2, "0");
    const key = `${n(a)}/${n(b)}/${a.hdg}/${b.hdg}/${a.surf || ""}`; // same numbers and headings only; grass next to paved stays separate
    (groups[key] = groups[key] || { a: [], b: [], ha: a.hdg, hb: b.hdg, surf: a.surf || null }).a.push(a.id);
    groups[key].b.push(b.id);
  }
  const order = { L: 0, C: 1, R: 2 };
  const name = (ids) => {
    const n = ids[0].replace(/[LRC]$/, "");
    const sides = ids.map((i) => (i.match(/[LRC]$/) || [""])[0]).filter(Boolean)
      .sort((x, y) => order[x] - order[y]);
    return n + [...new Set(sides)].join("/");
  };
  const out = [];
  for (const g of Object.values(groups)) out.push({ id: name(g.a), hdg: g.ha, surf: g.surf }, { id: name(g.b), hdg: g.hb, surf: g.surf });
  return out;
}

// Use the exact data when we have it. Returns true if the airport is known.
function applyKnown() {
  const k = KNOWN_AIRPORTS[STATION];
  if (!k) return false;
  applyRecord(k);
  return true;
}

// A runway record is usable: two end names numbered 01-36 (L/R/C), headings 0-360 that are
// reciprocal (180° apart, ±10°), and not a water lane.
function rwyRecordOk(r) {
  if (!r || !Array.isArray(r.ids) || r.ids.length !== 2 || !Array.isArray(r.hdg) || r.hdg.length !== 2) return false;
  const m = r.ids.map((i) => typeof i === "string" ? i.trim().match(/^(0?[1-9]|[12]\d|3[0-6])([LRC]?)$/) : null);
  if (!m[0] || !m[1]) return false;
  // Reciprocal ends: numbers 18 apart (17/35), sides matching (L-R, R-L, C-C, none-none)
  const opp = { L: "R", R: "L", C: "C", "": "" };
  if (Math.abs(+m[0][1] - +m[1][1]) !== 18 || opp[m[0][2]] !== m[1][2]) return false;
  const h = r.hdg.map(num);
  if (h.some((v) => v === null || v < 0 || v > 360)) return false;
  const diff = Math.abs((((h[1] - h[0]) % 360) + 360) % 360 - 180);
  const s = String(r.surf || "").trim().toUpperCase();
  return diff <= 10 && !/WATER/.test(s) && s !== "W";
}
// SITE from a full airport record (KNOWN_AIRPORTS, or the offline airport data).
// Offline Airport Directory data older than this (or of unknown age) is marked old
const AIRPORT_DATA_MAX_DAYS = 365;
// Built-in airport records (KNOWN_AIRPORTS) checked longer ago than this, or never: marked
const KNOWN_CHECK_MAX_DAYS = 730;
// Runways checked first: two end names, headings 0-360, no water lanes. A non-paved runway
// with no surface given is "unknown" (never assumed grass).
function applyRecord(k) {
  const hOk = (h) => num(h) !== null && h >= 0 && h <= 360;
  // Runways with only a magnetic heading (offline data, no variation): not compared, listed
  const usable = (Array.isArray(k.runways) ? k.runways : []).filter((r) => rwyRecordOk(r) && r.hdg.every(hOk));
  const magOnly = usable.filter((r) => r.hdgMag);
  const pairs = usable.filter((r) => !r.hdgMag).map((r) => {
    const surf = r.paved ? null : r.surf || "unknown";
    return [{ id: r.ids[0], hdg: r.hdg[0], surf }, { id: r.ids[1], hdg: r.hdg[1], surf }];
  });
  SITE = { lat: k.lat, lon: k.lon, elevFt: k.elevFt, elevRaw: null, magVarEast: k.magVarEast,
    runways: mergeParallels(pairs), exact: true, known: k,
    hdgApprox: k.runways.some((r) => r.hdgApprox),  // a heading from the runway number
    // Offline runways with only a runway-number (magnetic) heading: true headings elsewhere, no
    // variation in the data, so the wind can't be related to them (treated as variation unknown)
    // Every usable runway magnetic-only: nothing can be compared (treated as variation unknown)
    magVarUnknown: magOnly.length > 0 && magOnly.length === usable.length,
    notCompared: magOnly.length < usable.length ? magOnly.map((r) => `${r.ids[0]}/${r.ids[1]}`) : [],
    rwyPartial: (k.dropped || 0) > 0 || usable.length < (k.runways || []).length,   // some runway records unusable
    knownUnchecked: !k.offline && !(Date.now() - Date.parse(k.checked || "") < KNOWN_CHECK_MAX_DAYS * 86400000),
    dataOld: k.offline ? !(Date.now() - k.updated >= 0 && Date.now() - k.updated < AIRPORT_DATA_MAX_DAYS * 86400000) : false };
}
// Note after the wind when components are estimates: unknown variation, or runway
// headings worked out from the runway number (within about 5°).
const windNote = () => (SITE.magVarUnknown ? " · var?" : SITE.hdgApprox ? " · hdg≈" : "") + (SITE.recordOld ? " · old rwy data" : "");

// Offline airport data, saved by the "Airport Directory" script (OurAirports database)
// in the "Airport Data" folder
// in Scriptable's iCloud folder. Headings there are TRUE, so magVarEast is 0.
// Returns a KNOWN_AIRPORTS-style record, or null. OFFLINE_DATA: false = no data saved yet.
let OFFLINE_DATA = false;
async function loadOffline(id) {
  const key = String(id || "").toUpperCase();
  if (!key) return null;
  const managers = [];
  try { managers.push(FileManager.iCloud()); } catch (e) { /* iCloud off */ }
  managers.push(FileManager.local());
  // Folder "Airport Data"; older versions used "Airport Directory" (same name as the
  // script, which showed up as a second "Airport Directory" in Scriptable).
  const spots = [];
  for (const fm of managers) for (const folder of ["Airport Data", "Airport Directory"]) spots.push([fm, folder]);
  for (const [fm, folder] of spots) {
    try {
      const path = fm.joinPath(fm.joinPath(fm.documentsDirectory(), folder), `${key.slice(-1)}.json`);
      if (!fm.fileExists(path)) continue;
      OFFLINE_DATA = true;
      if (fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(path) && !fm.isFileDownloaded(path)) {
        if (!NET_OK()) continue;                        // no time to download it now
        await fm.downloadFileFromiCloud(path);
      }
      const rec = JSON.parse(fm.readString(path))[key];
      if (!rec) continue; // not in this copy: try the next one
      // Data age from the directory's own info.json ("updated", written when it downloaded the data)
      let updated = NaN;
      try { const info = JSON.parse(fm.readString(fm.joinPath(fm.joinPath(fm.documentsDirectory(), folder), "info.json"))); updated = Date.parse(info.updated); } catch (e) { /* age unknown */ }
      const [lat, lon, elevFt, rwys] = rec;
      if (num(lat) === null || num(lon) === null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !Array.isArray(rwys)) continue; // damaged record
      // Schema, as the Airport Directory script writes it (OurAirports runways.csv):
      // [end id, end id, heading, heading, length, landing dist, landing dist, elev, elev, surface, approx]
      // Headings are TRUE (le/he_heading_degT, or worked out from the end coordinates). When neither
      // exists it uses runway number x 10, which is MAGNETIC, and sets approx = 1: those runways
      // need the local variation, which this data doesn't have (hdgMag). Surface: null = a known
      // paved code (asphalt/concrete); otherwise "grass", "dirt", "gravel" or "unknown" (blank or
      // unrecognized codes are "unknown", never paved). Water lanes and closed runways aren't saved.
      // Runways kept only when well formed (see rwyRecordOk); water lanes never.
      const pad = (i) => typeof i === "string" ? i.trim().toUpperCase().replace(/^(\d)(?![\d])/, "0$1") : i;   // "7" -> "07"
      const all = rwys.filter((r) => Array.isArray(r)).map((r) => ({
        ids: [pad(r[0]), pad(r[1])], hdg: [r[2], r[3]], len: r[4], lda: [r[5], r[6]], elev: [r[7], r[8]],
        // Paved only for the directory's explicit null (a recognized paved code); a missing or
        // damaged field (undefined, "", anything else) is "unknown"
        paved: r.length >= 10 && r[9] === null,
        surf: r.length >= 10 && r[9] === null ? null : ["grass", "dirt", "gravel", "unknown", "water"].includes(r[9]) ? r[9] : (typeof r[9] === "string" && surfaceKind(r[9])) || "unknown",
        hdgApprox: !!r[10], hdgMag: !!r[10] }));
      const list = all.filter(rwyRecordOk);
      if (rwys.length && !list.length) continue;        // every runway malformed: try another source
      const ef = num(elevFt);
      return { lat: num(lat), lon: num(lon), elevFt: ef !== null && ef >= -1500 && ef <= 15000 ? ef : null, magVarEast: 0, offline: true,
        runways: list, dropped: rwys.length - list.length, updated };
    } catch (e) { /* try the next place */ }
  }
  return null;
}

// Ground elevation (ft) at a point from Open-Meteo, or null.
async function groundElevFt(lat, lon) {
  try {
    if (!NET_OK()) return null;
    const req = new Request(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`);
    req.timeoutInterval = NET_TIMEOUT();
    const d = await req.loadJSON();
    const g = num(d && d.elevation && d.elevation[0]);
    return g === null ? null : Math.round(g * 3.28084);
  } catch (e) {
    SITE.elevWhy = "ground elevation lookup failed";
    return null;
  }
}
// A finite number, or null. Only real numbers and plain decimal text ("12", "-3.5", " 7 ")
// count; arrays ([5]), objects, booleans, blanks, hex, exponents and other text don't.
const num = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !/^\s*[+-]?(\d+(\.\d*)?|\.\d+)\s*$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
// Save JSON; a failed save (storage full, iCloud busy) never loses weather already downloaded.
function writeJson(fm, path, obj) {
  try { fm.writeString(path, JSON.stringify(obj)); } catch (e) { console.log(`Couldn't save ${path}: ${e}`); }
}

// needElev = false (TDW TAF): the field elevation isn't needed, so the ground
// elevation lookup is skipped.
async function loadSite(needElev = true) {
  if (applyKnown()) return; // TDW, Centennial, F21 ...: exact data, no lookup needed
  if (!CUSTOM) return;
  // Another airport: start from "unknown", so nothing below can leave Tradewind's
  // runways or elevation in place if a lookup fails partway
  SITE = { lat: null, lon: null, elevFt: null, elevRaw: null, magVarEast: 0, magVarUnknown: true, runways: [], exact: false, hdgApprox: true };
  const off = await loadOffline(STATION); // the Airport Directory data
  if (SITE_LOCKED) return;                // the widget moved on: change nothing
  if (off && off.runways.length) {        // a record with no usable runway: try the online feed
    applyRecord(off);
    if (off.elevFt === null && needElev) {   // rare: no elevation in the data
      const g = await groundElevFt(off.lat, off.lon);
      if (SITE_LOCKED) return;
      SITE.elevFt = g;
      SITE.elevApprox = SITE.elevFt !== null;
      if (SITE.elevFt === null && !SITE.elevWhy) SITE.elevWhy = "no elevation in the airport data";
    }
    return;
  }
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `airport-${STATION}.json`);
  // The record must name this airport (ICAO, FAA or plain code); anything else is ignored
  const ids = [STATION, shortId(STATION), STATION.replace(/^K/, "")];
  const isThis = (r) => !!r && typeof r === "object" && [r.icaoId, r.faaId, r.id].some((x) => ids.includes(String(x || "").toUpperCase()));
  // Saved record's age comes from when it was downloaded (_fetchedAt), not the file date: adding a
  // ground elevation later rewrites the file but mustn't make an old record look current
  let a = null, old = false;
  const saved = readJson(fm, cache);
  const age = saved ? Date.now() - (num(saved._fetchedAt) ?? NaN) : NaN;   // no date / a future date: not current
  const current = age >= 0 && age < 30 * 86400000;
  // A record is usable: the right airport, a real position, a runway list (saved copies too)
  const usableRec = (r) => isThis(r) && num(r.lat) !== null && num(r.lon) !== null && Math.abs(num(r.lat)) <= 90 &&
    Math.abs(num(r.lon)) <= 180 && !(num(r.lat) === 0 && num(r.lon) === 0) && Array.isArray(r.runways);
  if (current && usableRec(saved)) a = saved;
  if (!a) {
    try {
      if (!NET_OK()) throw new Error("no time");
      const req = new Request(`https://aviationweather.gov/api/data/airport?ids=${STATION}&format=json`);
      req.timeoutInterval = NET_TIMEOUT();
      const data = await req.loadJSON();
      if (Array.isArray(data)) {
        // Saved only when usable; a damaged answer never replaces a good saved copy
        a = data.find(usableRec) || null;
        if (a) { a._fetchedAt = Date.now(); writeJson(fm, cache, a); }
      }
    } catch (e) { /* use the saved copy below, if any */ }
    if (!a && usableRec(saved)) { a = saved; old = !current; }
  }
  if (SITE_LOCKED) return;
  SITE = { lat: null, lon: null, elevFt: null, elevRaw: null, magVarEast: 0, runways: [], exact: false,
    hdgApprox: true }; // online feed: headings = runway number x 10
  if (!a) {
    SITE.elevWhy = OFFLINE_DATA ? "not in the airport data"
      : "not in the online airport data. Run the Airport Directory script once to add offline data";
    return;
  }
  SITE.raw = a; // full airport record (runway lengths, surfaces) for scripts that need it
  SITE.recordOld = old; // saved copy past 30 days, used because the download failed
  // Position, elevation and variation checked: anything out of range counts as missing
  const la = num(a.lat), lo = num(a.lon);
  const posOk = la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0);
  SITE.lat = posOk ? la : null;
  SITE.lon = posOk ? lo : null;
  const e0 = num(a.elev) ?? num(a.elevation);
  const e = e0 !== null && e0 >= -460 && e0 <= 4600 ? e0 : null;        // meters (-1,500 to 15,000 ft)
  if (e !== null) {
    SITE.elevRaw = e;                       // field elevation, meters
    // The feed gives meters (checked Dec 2026: KAMA 1099, TDW 1112, APA 1794 = 3,606 / 3,648 / 5,886 ft)
    SITE.elevFt = Math.round(e * 3.28084);
  } else if (needElev && SITE.lat !== null && SITE.lon !== null) {
    // No elevation in the airport record: use the ground elevation at the
    // airport's coordinates (Open-Meteo, meters), saved with the record.
    let g = num(a._groundElevM);
    if (g === null) {
      try {
        if (!NET_OK()) throw new Error("no time");
        const req = new Request(`https://api.open-meteo.com/v1/elevation?latitude=${SITE.lat}&longitude=${SITE.lon}`);
        req.timeoutInterval = NET_TIMEOUT();
        const d = await req.loadJSON();
        g = num(d && d.elevation && d.elevation[0]);
        if (g !== null) {
          a._groundElevM = g;
          writeJson(fm, cache, a);     // _fetchedAt kept as it was: the record isn't any newer
        }
      } catch (err) { SITE.elevWhy = "ground elevation lookup failed"; }
      if (SITE_LOCKED) return;
    }
    if (g !== null) {
      SITE.elevFt = Math.round(g * 3.28084); // Open-Meteo gives meters: no unit guessing (elevRaw stays null)
      SITE.elevApprox = true;               // ground elevation, not the surveyed field elevation
      SITE.elevGround = true;
    }
  }
  if (SITE.elevFt === null && !SITE.elevWhy) {
    SITE.elevWhy = SITE.lat === null ? "no position in the airport data" : "no elevation in the airport data or ground lookup";
  }
  // "6E", "10W", "-4", "+3", 0. A letter sets the side; otherwise the sign (east +). Anything else: unknown.
  const md = String(a.magdec ?? "").trim().match(/^([+-]?\d+(?:\.\d+)?)\s*([EW])?$/i);
  if (md && Math.abs(Number(md[1])) <= 30) {                            // larger values: not believable here
    const v = Number(md[1]), side = (md[2] || "").toUpperCase();
    SITE.magVarEast = side === "W" ? -Math.abs(v) : side === "E" ? Math.abs(v) : v;
  }
  else SITE.magVarUnknown = true; // headings can be off by the local variation: shown as "var?"
  SITE.runways = runwaysFrom(a.runways);
  SITE.rwyPartial = RWY_DROPPED > 0 || !Array.isArray(a.runways);
}

// "17R/35L" -> two ends, heading = runway number x 10. Helipads and
// water lanes without numbers are skipped. Parallel runways have the same
// wind, so they're merged: 17L/35R + 17R/35L -> "17L/R" and "35L/R".
let RWY_DROPPED = 0;   // runway records in the online feed that couldn't be read
function runwaysFrom(list) {
  const pairs = {};
  RWY_DROPPED = 0;
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || typeof r !== "object") { RWY_DROPPED++; continue; }
    if (r.closed === true || r.closed === 1 || /^(1|Y|YES|TRUE)$/i.test(String(r.closed || "")) ||
        /CLOSED/i.test(String(r.id || ""))) continue;        // closed runways never count
    if (/^H\d*$|^H[A-Z0-9]*$/i.test(String(r.id || "").trim())) continue;   // helipad ("H1")
    const parts = String(r.id || "").split("/");
    if (parts.length !== 2) { RWY_DROPPED++; continue; }
    const ends = parts.map((p) => p.trim().match(/^(\d{1,2})([LRC]?)$/));
    if (!ends[0] || !ends[1] || ends.some((e) => +e[1] < 1 || +e[1] > 36)) { RWY_DROPPED++; continue; } // runway numbers 01-36 only
    if (Math.abs(+ends[0][1] - +ends[1][1]) !== 18) { RWY_DROPPED++; continue; }   // ends must be reciprocal (17/35)
    if (({ L: "R", R: "L", C: "C", "": "" })[ends[0][2]] !== ends[1][2]) { RWY_DROPPED++; continue; }   // 17L/35R, not 17L/35L
    ends.forEach((e) => { e[1] = e[1].padStart(2, "0"); });                  // "7/25" = "07/25"
    if (/WATER/i.test(String(r.surface || "")) || String(r.surface || "").trim().toUpperCase() === "W") continue;
    const surf = surfaceKind(r.surface);
    const [a, b] = Number(ends[0][1]) <= Number(ends[1][1]) ? ends : [ends[1], ends[0]];
    const key = `${a[1]}/${b[1]}/${surf || ""}`; // grass next to paved stays separate
    pairs[key] = pairs[key] || { a: { num: a[1], sides: [] }, b: { num: b[1], sides: [] }, surf };
    if (a[2]) pairs[key].a.sides.push(a[2]);
    if (b[2]) pairs[key].b.sides.push(b[2]);
  }
  const order = { L: 0, C: 1, R: 2 };
  const name = (e) => e.num + [...new Set(e.sides)].sort((x, y) => order[x] - order[y]).join("/");
  const out = [];
  for (const k of Object.keys(pairs)) {
    const { a, b, surf } = pairs[k];
    out.push({ id: name(a), hdg: Number(a.num) * 10, surf }, { id: name(b), hdg: Number(b.num) * 10, surf });
  }
  return out;
}

// Backups for airports with no backup given: the nearest airport within 60 nm with
// a current METAR, and (needTaf, for the TAF widgets) separately the nearest with a
// TAF. Remembered for 30 days per airport so it doesn't cost a lookup every refresh.
async function fillBackup(needTaf) {
  if (!CUSTOM || NEAREST) return;
  if (SITE.lat === null || SITE.lat === undefined || SITE.lon === null || SITE.lon === undefined) return;
  if (!BACKUP_STATION) { const b = await nearestWith("metar"); if (!BACKUP_LOCKED) { BACKUP_STATION = b; BACKUP_AUTO = !!b; } }
  if (needTaf && !BACKUP_TAF_STATION) { const b = await nearestWith("taf"); if (!BACKUP_LOCKED) { BACKUP_TAF_STATION = b; BACKUP_TAF_AUTO = !!b; } }
}

// AUTO_BACKUP: the saved file behind each automatic backup, so a widget can drop it when that
// backup stops reporting (the next run looks again instead of waiting 30 days)
const AUTO_BACKUP = {};
let BACKUP_AUTO = false;   // the METAR backup was picked automatically (not typed in)
let BACKUP_TAF_AUTO = false;   // ...and the TAF backup
async function nearestWith(kind) {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `wx-near-${STATION}-${kind}.json`);
  if (!BACKUP_LOCKED) AUTO_BACKUP[kind] = cache;
  const saved = readJson(fm, cache);
  let age = NaN;
  // Age from when it was picked (selectedAt), so later updates to the file don't extend it;
  // older files without it: the file date
  try { if (saved) age = Date.now() - (num(saved.selectedAt) ?? fm.modificationDate(cache).getTime()); } catch (e) { /* look again */ }
  const nm = saved ? num(saved.nm) : null;
  if (saved && age >= 0 && age < 30 * 86400000 && /^[A-Z][A-Z0-9]{3}$/.test(String(saved.id || "")) &&
      saved.id !== STATION && saved.for === STATION && nm !== null && nm >= 0 && nm <= 60) return saved.id;
  const list = await stationsNear({ lat: SITE.lat, lon: SITE.lon }, kind);
  const pick = list.find((x) => x.id !== STATION && x.d <= 60);
  if (!pick) return null;
  if (!BACKUP_LOCKED) writeJson(fm, cache, { id: pick.id, nm: Math.round(pick.d), for: STATION, selectedAt: Date.now() });
  return pick.id;
}

// Density altitude needs the airport's FIELD elevation. The METAR's elevation (meters)
// is the weather sensor's, which can be ~100 ft different (KBIL: 3,572 vs 3,662),
// so it's only a fallback when the airport record has none. No unit guessing: the airport
// feed and METAR both give meters. Your "FT" value always wins (SITE.elevSet).
function useMetarElevation(m) {
  // Offline record with no usable field elevation (and no ground lookup): the primary
  // station's sensor elevation, marked approximate
  const sensor0 = m && m._source === STATION && num(m.elev) !== null ? num(m.elev) * 3.28084 : null;
  if (CUSTOM && SITE.exact && (SITE.elevFt === null || SITE.elevFt === undefined) && sensor0 !== null && ELEV_OVERRIDE_FT === null) {
    SITE.elevFt = Math.round(sensor0);
    SITE.elevApprox = true;
  }
  if (!CUSTOM || SITE.exact) {
    if (ELEV_OVERRIDE_FT !== null) { SITE.elevFt = ELEV_OVERRIDE_FT; SITE.elevApprox = false; SITE.elevGround = false; SITE.elevSet = true; }
    return;
  }
  const sensorFt = m && m._source === STATION && num(m.elev) !== null ? num(m.elev) * 3.28084 : null;
  if (SITE.elevRaw !== null && SITE.elevRaw !== undefined) {
    // already set from the record (meters)
  } else if (sensorFt !== null && !SITE.elevGround) {
    SITE.elevFt = Math.round(sensorFt);
    SITE.elevApprox = true;               // the weather sensor's elevation, not the field's
  }
  if (ELEV_OVERRIDE_FT !== null) {
    SITE.elevFt = ELEV_OVERRIDE_FT;
    SITE.elevApprox = false;
    SITE.elevSet = true;
  }
}
