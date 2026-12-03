// TDW Runway — Home Screen widget for Scriptable (small or medium)
// Small: the two runway ends with the best headwind.
// Medium: the two best runways, both ends, best one highlighted.
// Uses the latest METAR from aviationweather.gov.
// Tradewind (KTDW) by default; any airport via the widget's Parameter field.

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
  const t = m && m.obsTime ? Number(m.obsTime) * 1000 : (m && m.reportTime ? new Date(m.reportTime).getTime() : NaN);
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
function rangeWorst(range, speed, hdg) {
  const span = (((range.to - range.from) % 360) + 360) % 360;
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
let LOCATION_OLD = false; // NEAREST used the last saved location (no fix right now)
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
      const req = new Request(`https://aviationweather.gov/api/data/${kind}?bbox=${box}&format=json`);
      req.timeoutInterval = 8;
      const data = await req.loadJSON();
      const list = (Array.isArray(data) ? data : [])
        .filter((x) => /^[A-Z][A-Z0-9]{3}$/.test(x.icaoId || "") && num(x.lat) !== null && num(x.lon) !== null)
        .map((x) => ({ id: x.icaoId, d: distNm(loc, { lat: num(x.lat), lon: num(x.lon) }) }))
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

function setStation(id, backup, tafBackup = backup) {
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
    loc = { lat: l.latitude, lon: l.longitude };
    writeJson(fm, cache, { ...loc, t: Date.now() });
  } catch (e) {
    // No location right now: use the last one, if it's from the last 12 hours.
    const saved = readJson(fm, cache);
    const age = saved ? Date.now() - num(saved.t) : NaN;      // not from the future, at most 12 h old
    const la = saved ? num(saved.lat) : null, lo = saved ? num(saved.lon) : null;
    if (age >= -300000 && age < 12 * 3600000 && la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
      loc = { lat: la, lon: lo };
      LOCATION_OLD = true;
    }
  }
  if (!loc) { LABEL = "TDW (no GPS)"; return; } // no location: Tradewind, and says so
  for (const h of HOME_BASES) {
    if (distNm(loc, h) <= 3) {
      setStation(h.station, h.backup);
      NEAREST_NM = distNm(loc, h);
      return;
    }
  }
  const mets = await stationsNear(loc, "metar");
  if (!mets.length) { LABEL = "TDW (none near)"; return; } // no reporting airport nearby
  // Backups only within 60 nm of you (same limit as for airports typed in), so a
  // distant airport's weather is never used without you asking for it.
  const backup = mets[1] && mets[1].d <= 60 ? mets[1].id : null;
  let tafBackup = null;
  if (needTaf) {
    const tafs = await stationsNear(loc, "taf");
    const other = tafs.find((t) => t.id !== mets[0].id && t.d <= 60);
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
  KTDW: { lat: 35.17, lon: -101.83, elevFt: 3649, magVarEast: 6, runways: [
    // FAA: displaced thresholds 290 ft (17) and 289 ft (35): landing 4,808 / 4,809 ft
    { ids: ["17", "35"], hdg: [172, 352], len: 5098, lda: [4808, 4809], elev: [3648.5, 3639.2], paved: true },
    { ids: ["05", "23"], hdg: [50, 230], len: 3000, lda: [3000, 3000], elev: [3642.6, 3626.9], paved: true,
      // FAA: "Housing and school surrounds Rwy 23 end" (the NE end) = off the departure end taking off on 05
      obsTO: [true, false], obsNote: ["houses & school off departure end", null] },
  ] },
  F21: { lat: 34.7396, lon: -100.5297, elevFt: 2102, magVarEast: 8, runways: [
    { ids: ["17", "35"], hdg: [173, 353], len: 4670, lda: [4670, 4670], elev: [2102.0, 2070.0], paved: true },
    { ids: ["08", "26"], hdg: [82, 262], len: 2750, lda: [2750, 2750], elev: [null, null], paved: false },
  ] },
  // River Falls, Amarillo. FAA: 17/35 runs true N-S (180/360), var 5°E. Rwy 17's
  // displaced threshold is listed as 151 ft and as 415 ft; 415 is used (landing 17: 5,600 ft).
  // At night 17/35 is limited to 5,000 ft (not modeled).
  H81: { lat: 35.0814, lon: -101.7558, elevFt: 3585, magVarEast: 5, note: "17/35: 5,000 ft at night (use NIGHT)", runways: [
    { ids: ["17", "35"], hdg: [175, 355], len: 6015, lda: [5600, 6015], elev: [3585.0, 3570.0], paved: true, nightLen: 5000 },
    { ids: ["04", "22"], hdg: [39, 219], len: 3200, lda: [3200, 3200], elev: [3575.0, 3580.0], paved: false },
  ] },
  KAPA: { lat: 39.57, lon: -104.85, elevFt: 5885, magVarEast: 8, runways: [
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
    const key = `${a.hdg}/${b.hdg}/${a.surf || ""}`; // grass next to paved stays separate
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

// SITE from a full airport record (KNOWN_AIRPORTS, or the offline airport data).
function applyRecord(k) {
  const pairs = k.runways.map((r) => {
    const surf = r.paved ? null : r.surf || "grass";
    return [{ id: r.ids[0], hdg: r.hdg[0], surf }, { id: r.ids[1], hdg: r.hdg[1], surf }];
  });
  SITE = { lat: k.lat, lon: k.lon, elevFt: k.elevFt, elevRaw: null, magVarEast: k.magVarEast,
    runways: mergeParallels(pairs), exact: true, known: k,
    hdgApprox: k.runways.some((r) => r.hdgApprox) }; // a heading from the runway number
}
// Note after the wind when components are estimates: unknown variation, or runway
// headings worked out from the runway number (within about 5°).
const windNote = () => (SITE.magVarUnknown ? " · var?" : SITE.hdgApprox ? " · hdg≈" : "");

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
        await fm.downloadFileFromiCloud(path);
      }
      const rec = JSON.parse(fm.readString(path))[key];
      if (!rec) continue; // not in this copy: try the next one
      const [lat, lon, elevFt, rwys] = rec;
      return { lat, lon, elevFt, magVarEast: 0, offline: true, runways: rwys.map((r) => ({
        ids: [r[0], r[1]], hdg: [r[2], r[3]], len: r[4], lda: [r[5], r[6]], elev: [r[7], r[8]],
        paved: !r[9], surf: r[9] || null, hdgApprox: !!r[10] })) };
    } catch (e) { /* try the next place */ }
  }
  return null;
}

// Ground elevation (ft) at a point from Open-Meteo, or null.
async function groundElevFt(lat, lon) {
  try {
    const req = new Request(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`);
    req.timeoutInterval = 8;
    const d = await req.loadJSON();
    const g = num(d && d.elevation && d.elevation[0]);
    return g === null ? null : Math.round(g * 3.28084);
  } catch (e) {
    SITE.elevWhy = "ground elevation lookup failed";
    return null;
  }
}
// A finite number, or null (null, blank or whitespace text, booleans, NaN and Infinity are not numbers)
const num = (v) => {
  if (v === null || v === undefined || typeof v === "boolean") return null;
  if (typeof v === "string" && !v.trim()) return null;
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
  if (off) {
    applyRecord(off);
    if (off.elevFt === null && needElev) {   // rare: no elevation in the data
      SITE.elevFt = await groundElevFt(off.lat, off.lon);
      SITE.elevApprox = SITE.elevFt !== null;
      if (SITE.elevFt === null && !SITE.elevWhy) SITE.elevWhy = "no elevation in the airport data";
    }
    return;
  }
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `airport-${STATION}.json`);
  let a = null;
  const recent = fm.fileExists(cache) &&
    Date.now() - fm.modificationDate(cache).getTime() < 30 * 86400000;
  if (recent) a = readJson(fm, cache);
  if (!a) {
    try {
      const req = new Request(`https://aviationweather.gov/api/data/airport?ids=${STATION}&format=json`);
      req.timeoutInterval = 8;
      const data = await req.loadJSON();
      if (Array.isArray(data) && data.length) {
        a = data[0];
        writeJson(fm, cache, a);
      }
    } catch (e) { /* use the saved copy below, if any */ }
    if (!a) a = readJson(fm, cache);
  }
  SITE = { lat: null, lon: null, elevFt: null, elevRaw: null, magVarEast: 0, runways: [], exact: false,
    hdgApprox: true }; // online feed: headings = runway number x 10
  if (!a) {
    SITE.elevWhy = OFFLINE_DATA ? "not in the airport data"
      : "not in the online airport data. Run the Airport Directory script once to add offline data";
    return;
  }
  SITE.raw = a; // full airport record (runway lengths, surfaces) for scripts that need it
  SITE.lat = num(a.lat);
  SITE.lon = num(a.lon);
  const e = num(a.elev) ?? num(a.elevation);
  if (e !== null) {
    SITE.elevRaw = e;                       // field elevation; see useMetarElevation
    SITE.elevFt = Math.round(e * 3.28084); // the feed gives meters
  } else if (needElev && SITE.lat !== null && SITE.lon !== null) {
    // No elevation in the airport record: use the ground elevation at the
    // airport's coordinates (Open-Meteo, meters), saved with the record.
    let g = num(a._groundElevM);
    if (g === null) {
      try {
        const req = new Request(`https://api.open-meteo.com/v1/elevation?latitude=${SITE.lat}&longitude=${SITE.lon}`);
        req.timeoutInterval = 8;
        const d = await req.loadJSON();
        g = num(d && d.elevation && d.elevation[0]);
        if (g !== null) {
          a._groundElevM = g;
          writeJson(fm, cache, a);
        }
      } catch (err) { SITE.elevWhy = "ground elevation lookup failed"; }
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
  if (md) {
    const v = Number(md[1]), side = (md[2] || "").toUpperCase();
    SITE.magVarEast = side === "W" ? -Math.abs(v) : side === "E" ? Math.abs(v) : v;
  }
  else SITE.magVarUnknown = true; // headings can be off by the local variation: shown as "var?"
  SITE.runways = runwaysFrom(a.runways);
}

// "17R/35L" -> two ends, heading = runway number x 10. Helipads and
// water lanes without numbers are skipped. Parallel runways have the same
// wind, so they're merged: 17L/35R + 17R/35L -> "17L/R" and "35L/R".
function runwaysFrom(list) {
  const pairs = {};
  for (const r of list || []) {
    if (r.closed === true || r.closed === 1 || /^(1|Y|YES|TRUE)$/i.test(String(r.closed || "")) ||
        /CLOSED/i.test(String(r.id || ""))) continue;        // closed runways never count
    const parts = String(r.id || "").split("/");
    if (parts.length !== 2) continue;
    const ends = parts.map((p) => p.trim().match(/^(\d{1,2})([LRC]?)$/));
    if (!ends[0] || !ends[1] || ends.some((e) => +e[1] < 1 || +e[1] > 36)) continue; // runway numbers 01-36 only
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
  if (!BACKUP_STATION) BACKUP_STATION = await nearestWith("metar");
  if (needTaf && !BACKUP_TAF_STATION) BACKUP_TAF_STATION = await nearestWith("taf");
}

async function nearestWith(kind) {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `wx-near-${STATION}-${kind}.json`);
  const saved = readJson(fm, cache);
  if (saved && Date.now() - fm.modificationDate(cache).getTime() < 30 * 86400000) return saved.id || null;
  const list = await stationsNear({ lat: SITE.lat, lon: SITE.lon }, kind);
  const pick = list.find((x) => x.id !== STATION && x.d <= 60);
  if (!pick) return null;
  writeJson(fm, cache, { id: pick.id, nm: Math.round(pick.d) });
  return pick.id;
}

// Density altitude needs the airport's FIELD elevation. The METAR's elevation
// is the weather sensor's, which can be ~100 ft different (KBIL: 3,572 vs 3,662),
// so it's only a fallback. It's also used to confirm the airport feed's units:
// whichever reading (meters or feet) is closer to the sensor's wins.
function useMetarElevation(m) {
  if (!CUSTOM || SITE.exact) {
    if (ELEV_OVERRIDE_FT !== null) { SITE.elevFt = ELEV_OVERRIDE_FT; SITE.elevApprox = false; SITE.elevGround = false; }
    return;
  }
  const sensorFt = m && m._source === STATION && num(m.elev) !== null ? num(m.elev) * 3.28084 : null;
  const raw = SITE.elevRaw;
  if (raw !== null && raw !== undefined) {
    const asM = raw * 3.28084, asFt = raw;
    const pick = sensorFt !== null && Math.abs(asFt - sensorFt) < Math.abs(asM - sensorFt) ? asFt : asM;
    SITE.elevFt = Math.round(pick);
  } else if (sensorFt !== null && !SITE.elevGround) {
    SITE.elevFt = Math.round(sensorFt);
    SITE.elevApprox = true;               // the weather sensor's elevation, not the field's
  }
  if (ELEV_OVERRIDE_FT !== null) {
    SITE.elevFt = ELEV_OVERRIDE_FT;
    SITE.elevApprox = false;
  }
}

// ---------- Settings ----------
const MAX_AGE_MINUTES = 90;    // older reports count as "not reporting"
const MAX_CACHE_HOURS = 3;     // when offline, don't show a saved report older than this
// With gusts, also show the gust crosswind/tailwind (e.g. "XW 4R G7").
const SHOW_GUSTS = true;
// Density altitude, from the METAR temperature and altimeter setting.
const DA_ALERT_FT = 6000;     // DA shows in orange at or above this
const REFRESH_MINUTES = 10;
// Size shown when you run the script inside the Scriptable app: "small" or "medium".
// On the Home Screen the widget picks its layout from the size you chose.
const PREVIEW_SIZE = "small";

// ---------- Colors ----------
const C = {
  bgTop: new Color("#1E293B"),
  bgBottom: new Color("#334155"),
  label: new Color("#94A3B8"),
  text: new Color("#E2E8F0"),
  white: Color.white(),
  bestBg: new Color("#34C759", 0.24),
  bestText: new Color("#B9F5C9"),
  rowBg: new Color("#FFFFFF", 0.08),
  rowText: new Color("#CBD5E1"),
  warn: new Color("#FBBF77"),
};

// ---------- Data ----------
// Returns a usable METAR for one station, or null if it isn't reporting.
async function loadStation(id) {
  if (!id) return null;
  try {
    const req = new Request(`https://aviationweather.gov/api/data/metar?ids=${id}&format=json`);
    req.timeoutInterval = 8;
    const data = await req.loadJSON();
    if (!Array.isArray(data) || data.length === 0) return null;
    const m = data[0];
    // Needs wind and a real report time (none, unreadable or in the future = not usable)
    if (num(m.wspd) === null || !usableAge(m, MAX_AGE_MINUTES)) return null;
    m._source = id;
    return m;
  } catch (e) {
    return null;
  }
}

async function fetchMetar() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(),
    CUSTOM ? `runway-${STATION}-cache.json` : "tdw-runway-cache.json");

  // Try the airport first, then its backup station.
  let metar = await loadStation(STATION);
  if (!metar) metar = await loadStation(BACKUP_STATION);

  if (metar) {
    writeJson(fm, cache, metar);
    return { metar, stale: false };
  }
  // Saved report: only from this airport or its current backup, with wind, and recent
  const cached = readJson(fm, cache);
  if (cached && [STATION, BACKUP_STATION].includes(cached._source) && num(cached.wspd) !== null &&
      usableAge(cached, MAX_CACHE_HOURS * 60)) return { metar: cached, stale: true };
  throw new Error("No METAR");
}

function normalize(deg) {
  // -> range -180..180
  let d = ((deg % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
}

function components(windMag, speed, rwyHdg) {
  const angle = normalize(windMag - rwyHdg);
  const rad = (angle * Math.PI) / 180;
  const hw = speed * Math.cos(rad);
  const xw = speed * Math.sin(rad);
  return {                                   // rounded the same way left and right
    hwRaw: hw,                               // unrounded, for ranking
    hw: Math.sign(hw) * Math.round(Math.abs(hw)),
    xw: Math.round(Math.abs(xw)),
    side: xw >= 0 ? "R" : "L",
  };
}

// Ranked by sustained-wind headwind (paved runways first: see AVOID_UNPAVED). With gusts, each end also gets the gust
// crosswind and tailwind (gxw, gtw), since those are what to check against limits.
function rankRunways(metar) {
  const dir = metar.wdir;
  const spd = num(metar.wspd);
  const gst = num(metar.wgst) ?? 0;
  if (spd === null || spd < 0) return { mode: "nowind", list: [] }; // not reported: never shown as calm
  if (spd === 0 && gst === 0) return { mode: "calm", list: [] };
  if (dir === "VRB" || dir === null || dir === undefined || isNaN(Number(dir))) {
    return { mode: "variable", list: [], max: Math.max(spd, gst) };
  }
  if (!SITE.runways.length) return { mode: "norwy", list: [] };
  const windMag = Number(dir) - SITE.magVarEast;
  // Variable direction (e.g. 120V240): the worst crosswind and tailwind anywhere in that
  // range, at the gust speed (vxw, vtw), shown when worse than at the prevailing direction.
  const range = windRange(metar);
  const rangeMag = range && { from: range.from - SITE.magVarEast, to: range.to - SITE.magVarEast };
  const list = SITE.runways.map((r) => {
    const c = components(windMag, spd, r.hdg);
    if (SHOW_GUSTS && gst > spd) {
      const g = components(windMag, gst, r.hdg);
      if (g.xw > c.xw) c.gxw = g.xw;
      if (g.hw < 0 && g.hw < c.hw) c.gtw = -g.hw;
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
  return { mode: "wind", list }; // every runway end, best first (paved before grass)
}

function windText(m) {
  const spd = num(m.wspd);
  if (spd === null) return "Wind —";            // not reported
  if (spd === 0) return "Calm";
  const d = Number(m.wdir);
  const dir = m.wdir === "VRB" || m.wdir === null || m.wdir === undefined || isNaN(d)
    ? "VRB" : String(d).padStart(3, "0");
  const gust = m.wgst ? `G${m.wgst}` : "";
  return `${dir}@${spd}${gust}`;
}

// Density altitude in feet (nearest 10), or null if the METAR lacks temperature
// or altimeter. Exact NWS method: station pressure from the altimeter setting and
// field elevation, air density from that pressure and the temperature (corrected
// for humidity with the dewpoint), then the altitude with that density in the
// standard atmosphere. The feed gives the altimeter in hPa; values under 100 are
// taken as inches of mercury.
function densityAltitude(m) {
  const t = num(m.temp);
  let alt = num(m.altim);
  if (t === null || !alt || SITE.elevFt === null) return null;
  if (alt < 100) alt *= 33.8639;                      // inHg -> hPa
  const elevM = SITE.elevFt * 0.3048;
  const p = alt * Math.pow((288 - 0.0065 * elevM) / 288, 5.2561); // station pressure, hPa
  let T = t + 273.15;                                  // kelvin
  const d = num(m.dewp);
  if (d !== null) {                                    // humid air is lighter: virtual temperature
    const e = 6.1078 * Math.pow(10, (7.5 * d) / (237.3 + d)); // vapor pressure, hPa
    T = T / (1 - (e / p) * (1 - 0.622));
  }
  const da = 145442.16 * (1 - Math.pow(p / 1013.25 / (T / 288.15), 0.234969));
  return isFinite(da) ? Math.round(da / 10) * 10 : null;
}

function obsDate(m) {
  if (m.obsTime) return new Date(m.obsTime * 1000);
  if (m.reportTime) return new Date(m.reportTime);
  return new Date(NaN); // no time: never shown as "now"
}

// ---------- Widget ----------
function widgetSize() {
  const fam = config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE;
  return ["medium", "large", "extraLarge"].includes(fam) ? "medium" : "small";
}

// Medium: one line per runway, both ends side by side (17 | 35, 05 | 23).
// Airports with more than two runways show the two best-aligned ones.
function addGrid(w, list, maxLines = 2) {
  const byId = {};
  list.forEach((r) => (byId[r.id] = r));
  const bestId = list[0].id;
  const pairs = [];
  for (let i = 0; i + 1 < SITE.runways.length; i += 2) pairs.push(SITE.runways.slice(i, i + 2));
  // More runways than lines: the best runway's pair always shows, then paved before
  // unpaved, then most headwind.
  const rank = (pair) => Math.max(...pair.map((r) => byId[r.id].hw));
  const hasBest = (pair) => pair.some((r) => r.id === bestId);
  const shown = pairs.length > maxLines
    ? [...pairs].sort((a, b) => hasBest(b) - hasBest(a) || pavedFirst(a[0], b[0]) || rank(b) - rank(a)).slice(0, maxLines)
    : pairs;
  shown.forEach((pair, i) => {
    if (i > 0) w.addSpacer(6);
    const line = w.addStack();
    line.layoutHorizontally();
    line.spacing = 8;
    for (const r of pair) addRow(line, byId[r.id], r.id === bestId);
  });
}

function addRow(w, rwy, best) {
  const row = w.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  row.setPadding(5, 8, 5, 8);
  row.cornerRadius = 10;
  row.backgroundColor = best ? C.bestBg : C.rowBg;

  // Best runway: ⭐, or ⚠️ if it could see a tailwind (reported, in gusts, or in a variable range)
  const tailRisk = rwy.hw < 0 || rwy.gtw > 0 || rwy.vtw > 0;
  const name = row.addText(best ? `${rwyLabel(rwy)} ${tailRisk ? "⚠️" : "⭐"}` : rwyLabel(rwy));
  name.font = Font.heavySystemFont(20);
  name.textColor = C.white;
  name.lineLimit = 1;
  name.minimumScaleFactor = 0.7;

  row.addSpacer();

  const col = row.addStack();
  col.layoutVertically();
  const sub = best ? C.bestText : C.rowText;

  const tail = rwy.hw < 0 || rwy.gtw || rwy.vtw;
  let hwLabel = rwy.hw >= 0 ? `HW ${rwy.hw}` : `TW ${Math.abs(rwy.hw)}`;
  if (rwy.gtw) hwLabel = `${rwy.hw < 0 ? hwLabel : "TW 0"} G${rwy.gtw}`;
  if (rwy.vtw) hwLabel += ` TW≤${rwy.vtw}`; // tailwind possible within the variable range
  const hwRow = col.addStack();
  hwRow.addSpacer();
  const hwT = hwRow.addText(hwLabel);
  hwT.font = Font.semiboldSystemFont(10);
  hwT.textColor = tail ? C.warn : sub;
  hwT.lineLimit = 1;
  hwT.minimumScaleFactor = 0.7;

  let xwLabel = rwy.xw === 0 ? "XW 0" : `XW ${rwy.xw}${rwy.side}`;
  if (rwy.gxw) xwLabel = `XW ${rwy.xw}${rwy.side} G${rwy.gxw}`;
  if (rwy.vxw) xwLabel += ` ≤${rwy.vxw}`;    // up to this within the variable range
  const xwRow = col.addStack();
  xwRow.addSpacer();
  const xwT = xwRow.addText(xwLabel);
  xwT.font = Font.semiboldSystemFont(10);
  xwT.textColor = sub;
  xwT.lineLimit = 1;
  xwT.minimumScaleFactor = 0.7;
}

function buildWidget(metar, stale) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [C.bgTop, C.bgBottom];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.url = `https://aviationweather.gov/data/metar/?ids=${metar._source || STATION}`;
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);

  // Header
  const head = w.addStack();
  head.centerAlignContent();
  const usingBackup = metar._source && metar._source !== STATION;
  const title = head.addText(usingBackup ? `🛬 ${LABEL}·${shortId(metar._source)}` : `🛬 ${LABEL}`);
  title.font = Font.boldSystemFont(10);
  title.textColor = usingBackup ? C.warn : C.label;
  title.lineLimit = 1;
  title.minimumScaleFactor = 0.8;
  head.addSpacer();
  const wind = head.addText(`🧭 ${windText(metar)}${rangeText(metar)}${windNote()}`);
  wind.font = Font.semiboldSystemFont(10);
  wind.textColor = C.text;
  wind.lineLimit = 1;
  wind.minimumScaleFactor = 0.8;

  w.addSpacer(9);

  const ranked = rankRunways(metar);
  const list = ranked.list;
  if (ranked.mode === "nowind") {
    const t = w.addText("Wind not reported");
    t.font = Font.semiboldSystemFont(12);
    t.textColor = C.warn;
  } else if (ranked.mode === "norwy") {
    const t = w.addText(`No runway data for ${LABEL}`);
    t.font = Font.semiboldSystemFont(12);
    t.textColor = C.warn;
    t.lineLimit = 2;
  } else if (ranked.mode !== "wind") {
    // Calm, or variable wind: no runway is favored. A variable wind can come
    // from any direction, so the crosswind could be up to the full wind/gust.
    const variable = ranked.mode === "variable";
    const t = w.addText(variable ? `Variable ${Number(metar.wspd)} kt` : "Calm");
    t.font = Font.heavySystemFont(16);
    t.textColor = C.white;
    w.addSpacer(4);
    const s = w.addText(variable ? `No wind preference · XW/TW up to ${ranked.max}` : "No wind preference");
    s.font = Font.semiboldSystemFont(11);
    s.textColor = variable && ranked.max >= 10 ? C.warn : C.rowText;
    s.lineLimit = 1;
    s.minimumScaleFactor = 0.7;
  } else if (widgetSize() === "medium") {
    addGrid(w, list);
  } else {
    addRow(w, list[0], true);
    w.addSpacer(6);
    addRow(w, list[1], false);
  }

  w.addSpacer();

  // Footer: density altitude on the left, report time on the right
  const foot = w.addStack();
  foot.centerAlignContent();
  const da = densityAltitude(metar);
  if (da !== null) {
    // "~": estimated (weather from another airport, or approximate field elevation)
    const approx = SITE.elevApprox || (metar._source && metar._source !== STATION);
    const daT = foot.addText(`DA ${approx ? "~" : ""}${da.toLocaleString("en-US")}′`);
    daT.font = Font.semiboldSystemFont(10);
    daT.textColor = da >= DA_ALERT_FT ? C.warn : C.text;
    daT.lineLimit = 1;
    foot.addSpacer();
  }
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const medium = widgetSize() === "medium";
  const src = metar._source && metar._source !== STATION ? ` · ${metar._source.replace(/^K/, "")}` : "";
  const label = stale ? "⚠️ Cached " : (medium || da === null ? "Updated " : "");
  // Medium: "AMA METAR 8:53 PM" (airport named when it's a backup); small keeps "8:53 PM · AMA"
  const srcName = metar._source && metar._source !== STATION ? `${shortId(metar._source)} ` : "";
  const ft = foot.addText(medium ? `${stale ? "⚠️ Cached " : ""}${srcName}METAR ${df.string(obsDate(metar))}`
    : `${label}${df.string(obsDate(metar))}${src}`);
  ft.lineLimit = 1;
  ft.minimumScaleFactor = 0.8;
  ft.font = Font.systemFont(9);
  ft.textColor = stale ? C.warn : C.label;

  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = C.bgTop;
  const t = w.addText(`🛬 ${LABEL} RUNWAY`);
  t.font = Font.boldSystemFont(11);
  t.textColor = C.label;
  w.addSpacer(8);
  const e = w.addText(`⚠️ ${msg}`);
  e.font = Font.systemFont(11);
  e.textColor = C.warn;
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
  return w;
}

// ---------- Run ----------
let widget;
try {
  await resolveNearest(false);
  await loadSite();
  await fillBackup(false);
  const { metar, stale } = await fetchMetar();
  useMetarElevation(metar);
  widget = buildWidget(metar, stale);
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget("No weather data");
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else if (widgetSize() === "medium") {
  await widget.presentMedium();
} else {
  await widget.presentSmall();
}
Script.complete();