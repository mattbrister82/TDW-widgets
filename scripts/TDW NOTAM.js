// TDW NOTAM — airport NOTAM widget for Scriptable (small, medium or large)
// Shows the NOTAMs that matter most: airport and runway closures, taxiway closures, lighting,
// fuel, navaid, weather-station and radio outages, procedure limits, and TFRs within 50 nm of the
// airport. NOTAMs and TFR areas active now or starting within 24 hours are shown.
// Small: the most important one. Medium: the top two or three. Large: one box per category.
//
// Sources: NOTAMs from the FAA NOTAM Search site (notams.aim.faa.gov; no official app interface,
// so if the FAA changes it this widget says NOTAMs are unavailable, or shows the last complete
// saved copy marked CACHED). TFRs from tfr.faa.gov: the list is downloaded every run; each TFR's
// area details are saved and re-downloaded whenever the list shows the TFR changed (max 6 h). TFRs with no mapped area (nationwide notices, unmapped
// ones) can't be placed and are listed on every size; nationwide notices, and unmapped ones listed in a
// state more than 600 nm away (e.g. Washington DC rules seen from Texas), are listed only and
// don't block green; other unmapped ones do.
// Green only when NOTAMs were read completely just now AND every TFR was read and placed (or listed). Green
// means no matching restrictions were found, not that the airport or airspace is clear.
// Airport: Parameter code, or "NEAREST" = the nearest airport in your Airport Directory data
// (TDW within 3 nm; labeled fallbacks: last saved location, nearest weather-reporting airport, TDW).
// Times are the phone's local time. Checks the airport area only; not a route briefing.
// ADVISORY ONLY. Always get a full briefing before flight.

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
const REFRESH_MINUTES = 30;
const UPCOMING_HRS = 24;        // NOTAMs and TFRs starting within this many hours are shown (marked with their start)
const TFR_RADIUS_NM = 50;       // TFRs whose edge is within this distance
const TFR_NEAR_NM = 5;          // ...within this (or over the airport): red
const MAX_CACHE_HOURS = 12;     // offline: use saved NOTAMs up to this old (marked "Cached")
const TFR_CACHE_HOURS = 6;      // offline: use the saved TFR list up to this old (marked "Cached")
const MAX_NOTAM_PAGES = 30;     // NOTAM Search returns 30 per page: 900 NOTAMs; more = marked incomplete
const TFR_PARALLEL = 6;         // TFR detail downloads at a time
const RUN_BUDGET_S = 24;         // whole run: airport, NOTAM pages and TFR details stop starting new requests after this
                                // (Scriptable ends widget runs at about 30 s); what's missing is marked partial
const T_START = Date.now();
const remainingS = () => RUN_BUDGET_S - (Date.now() - T_START) / 1000;
// Request timeout: at most 10 s, never past the run budget
const timeoutS = () => Math.max(2, Math.min(10, remainingS() - 1));
const CACHE_SCHEMA = 2;         // saved NOTAM files from another version are ignored
const PREVIEW_SIZE = "large";   // size shown when run inside the Scriptable app
const NOTAM_URL = "https://notams.aim.faa.gov/notamSearch/search";
// getTfrList: same TFRs as exportTfrList, plus mod_date ("12/04/2026 02:41:00", UTC: matches the
// file's own dateIssued in real data), used to tell when a saved TFR file is out of date
const TFR_LIST_URL = "https://tfr.faa.gov/tfrapi/getTfrList";
const TFR_DETAIL_URL = (id) => `https://tfr.faa.gov/download/detail_${id.replace("/", "_")}.xml`;

// Categories, in priority order. Within the same severity, earlier categories come first.
const CATS = {
  rwy:   { label: "Runway",     big: "RUNWAY",     order: 0 },
  twy:   { label: "Taxiway",    big: "TAXIWAY",    order: 1 },
  lgt:   { label: "Lighting",   big: "LIGHTING",   order: 2 },
  fuel:  { label: "Fuel",       big: "FUEL",       order: 3 },
  nav:   { label: "Nav, weather and radio", big: "NAV/WX/COM", order: 4 },
  tfr:   { label: "TFR",        big: "TFR",        order: 5 },
  other: { label: "Other",      big: "NOTAM",      order: 6 },
};
const SEV = { red: 2, orange: 1, info: 0 };

// ---------- Colors ----------
const COL = {
  bg1: new Color("#1E293B"), bg2: new Color("#0F172A"), card: new Color("#FFFFFF", 0.08),
  label: new Color("#94A3B8"), text: new Color("#E2E8F0"), white: Color.white(),
  red: new Color("#F87171"), orange: new Color("#FBBF77"), green: new Color("#86EFAC"),
  redBg: new Color("#F87171", 0.2), orangeBg: new Color("#FBBF77", 0.16),
};
const sevColor = (s) => (s === "red" ? COL.red : s === "orange" ? COL.orange : COL.text);

// ---------- NOTAMs (FAA NOTAM Search) ----------
// The public NOTAM Search site's own search request (no key). Unofficial: the FAA can
// change it. Checked against real answers (Dec 2026): 30 NOTAMs per page; startRecordCount,
// endRecordCount and totalNotamCount give the paging; a wrong code answers with "error"
// ("Invalid location(s)"), never an empty list.
// Returns { list, complete }. Throws when the very first page fails or looks wrong.
async function searchNotams(id) {
  const list = [];
  const ids = new Set();
  let offset = 0, total = null, complete = false, why = "";
  for (let page = 0; page < MAX_NOTAM_PAGES; page++) {
    if (remainingS() < 4) { if (!page) throw new Error("no time"); why = "time limit"; break; }
    const req = new Request(NOTAM_URL);
    req.method = "POST";
    req.timeoutInterval = timeoutS();
    req.headers = { "Content-Type": "application/x-www-form-urlencoded" };
    req.body = `searchType=0&designatorsForLocation=${encodeURIComponent(id)}&sortColumns=5%20false&sortDirection=true&offset=${offset}&notamsOnly=false`;
    let j;
    try { j = await req.loadJSON(); } catch (e) { if (!page) throw e; why = "page failed"; break; }
    if (!j || typeof j !== "object" || !Array.isArray(j.notamList) || (j.error && String(j.error).trim())) {
      if (!page) throw new Error(j && j.error ? String(j.error) : "unexpected NOTAM answer");
      why = "bad page"; break;
    }
    const tot = num(j.totalNotamCount), st = num(j.startRecordCount), end = num(j.endRecordCount);
    if (!isInt(tot) || !isInt(end) || (st !== null && !isInt(st))) { if (!page) throw new Error("NOTAM answer without counts"); why = "bad page"; break; }
    // Checked against real answers: start = offset + 1, end = start + records - 1 (0/0 when none)
    const n = j.notamList.length;
    const shapeOk = n === 0 ? end === 0 || end === offset : st === offset + 1 && end === offset + n;
    if (!shapeOk) { if (!page) throw new Error("NOTAM page counts don't match"); why = "page counts"; break; }
    if (total !== null && tot !== total) { why = "total changed"; break; }   // list changed while reading
    total = tot;
    let dup = false;
    for (const r of j.notamList) {
      // Required: an object with a NOTAM number, dates and text; anything else makes the download partial
      const str = (v) => typeof v === "string" && v.trim().length > 0;
      if (!r || typeof r !== "object" || !str(r.notamNumber) || !str(r.startDate) || !str(r.endDate) ||
          !(str(r.traditionalMessageFrom4thWord) || str(r.traditionalMessage))) { why = "malformed record"; }
      const k = notamKey(r);
      if (ids.has(k)) dup = true;
      ids.add(k);
      list.push(r);
    }
    if (dup) { why = "duplicate records"; break; }
    if (end >= total) { complete = !why && ids.size === total && list.length === total; break; }
    if (!n) { why = "empty page"; break; }
    offset = end;
  }
  if (!complete && !why) why = "page limit";
  return { list, complete, total, why };
}

// One identity for a NOTAM, used for paging checks, duplicates and merging saved copies
const notamKey = (r) => `${r && r.icaoId || ""}|${r && r.facilityDesignator || ""}|${r && r.notamNumber || ""}|${r && r.transactionID || ""}`;
const isInt = (v) => Number.isInteger(v) && v >= 0;

// NOTAM state: "current" (complete download), "incomplete" (some pages missing),
// "cached" (saved complete copy, offline) or "unavailable".
async function fetchNotams(ap) {
  const ID = ap.id;                 // fixed for this run, whatever the airport lookup does later
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `notam-${ID}.json`);
  const saved = () => {
    const c = readJson(fm, cache);
    const age = c ? Date.now() - num(c.t) : NaN;
    return c && c.v === CACHE_SCHEMA && c.station === ID && Array.isArray(c.list) && c.complete &&
      age >= 0 && age <= MAX_CACHE_HOURS * 3600000 ? c : null;
  };
  try {
    const r = await searchNotams(ID);
    const t = Date.now();
    if (r.complete) { writeJson(fm, cache, { v: CACHE_SCHEMA, station: ID, t, list: r.list, complete: true }); return { state: "current", list: r.list, t }; }
    // Partial: never replaces a complete saved copy. Restrictions from that copy (up to
    // MAX_CACHE_HOURS old) that the partial download didn't reach are added, marked "cached".
    const c = saved();
    const have = new Set(r.list.map(notamKey));
    const extra = c ? c.list.filter((n) => n && !have.has(notamKey(n))).map((n) => ({ ...n, _cached: true })) : [];
    return { state: "incomplete", list: [...r.list, ...extra], t, got: r.list.length, total: r.total, why: r.why, cachedT: c ? c.t : null };
  } catch (e) {
    console.log(`NOTAMs: ${e}`);
    const c = saved();
    if (c) return { state: "cached", list: c.list, t: c.t };
    return { state: "unavailable", list: [], t: null, why: String(e && e.message || e) };
  }
}

// "12/08/2026 1400" (UTC) -> epoch ms. "PERM" -> Infinity. Anything else -> NaN.
function notamTime(s) {
  const t = String(s || "").trim().toUpperCase();
  if (/^PERM\b/.test(t)) return Infinity;
  const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2})(\d{2})(EST)?$/);
  if (!m) return NaN;
  const [mo, d, y, h, mi] = [+m[1], +m[2], +m[3], +m[4], +m[5]];
  const ms = Date.UTC(y, mo - 1, d, h, mi);
  const back = new Date(ms);       // impossible dates (02/31, 13/01, 25:00) don't survive the round trip
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d &&
    back.getUTCHours() === h && back.getUTCMinutes() === mi && y >= 2000 && y <= 2100 ? ms : NaN;
}

const OUT = /\b(U\/S|OTS|OUT OF SERVICE|UNSVC|UNSERVICEABLE|UNREL|UNRELIABLE|UNUSBL|UNUSABLE|UNMNT|UNMONITORED|INOP|INOPERATIVE|NOT AVBL|UNAVBL|NOT AVAILABLE|DECOMMISSIONED|DCMSND|CMSND? NOT|NOT CMSND|NOT IN SERVICE)\b/;
const LIGHTS = /\b(LGT|LGTS|LIGHT|LIGHTS|LIRL|MIRL|HIRL|REIL|PAPI|VASI|VGSI|ALS|ALSF|MALS|MALSR|MALSF|ODALS|SSALR|RAIL|RCLS|TDZL|CL|PCL|BCN|BEACON|ABN|WIND CONE|WDI)\b/;
const NAVAIDS = /\b(ILS|LOC|GS|GP|VOR|VORTAC|DME|NDB|TACAN|OM|MM|IM|LDA|SDF|GPS|WAAS|RNAV|LPV)\b/;
// Weather stations and radio frequencies (AWOS/ASOS/ATIS, CTAF, tower, approach, RCO ...)
const WXCOM = /\b(AWOS|ASOS|AWSS|ATIS|AUTOMATED WX|WX BCST|WEATHER|FREQ|FREQUENCY|CTAF|UNICOM|TWR|GND|APCH|DEP|CLNC|RCO|GCO|FSS|COM|ARTCC)\b/;
const FUEL = /\b(FUEL|FU|100LL|JET ?A|JETA|AVGAS|MOGAS|SELF[- ]SERVE)\b/;
const OTHERKW = ["OBST", "IAP", "ODP", "SID", "STAR", "CHART", "DATA", "ROUTE", "SPECIAL", "SECURITY", "VFP", "DVA"];
const CLOSED = /\b(CLSD|CLOSED)\b/;
// Runway limits seen in NOTAMs: displaced/relocated thresholds, shortened or declared distances,
// runway condition (FICON), braking action, contaminants, width or weight limits, work in progress.
// Only used on runway NOTAMs, except threshold and declared-distance wording ("LDA" alone is an approach type).
const RWY_LIMIT = /\b(THR|THRESHOLD)\b.*\b(DSPLCD|DISPLACED|RELOCATED)\b|\b(DSPLCD|DISPLACED|RELOCATED) THR|\bAVBL (LEN|LENGTH)\b|\bFT AVBL\b|\bDECLARED DIST|\b(TORA|TODA|ASDA)\b|\bFICON\b|\bBA (POOR|NIL|MEDIUM|FAIR|GOOD)|\bBRAKING\b|\b(SN|SNOW|ICE|SLUSH|FROST|COMPACTED|STANDING WATER|CONTAMINAT|RUBBER)\b|\bWIP\b|\bCONST\b|\bWIDTH\b|\bWEIGHT\b|\bSHORTENED\b/;
const RWY_LIMIT_ANY = /\b(THR|THRESHOLD)\b.*\b(DSPLCD|DISPLACED|RELOCATED)\b|\bDECLARED DIST|\b(TORA|TODA|ASDA)\b/;
const GPS_INT = /\bGPS\b.*\b(UNRELIABLE|UNREL|MAY NOT BE AVBL|INTERFERENCE|JAMMING|TESTING|TEST)\b|\bGNSS\b.*\bUNREL/;
const PARACHUTE = /\b(PJE|PARACHUTE|SKYDIV)/;
const AIRSPACE_KW = ["AIRSPACE", "SUA", "SAA"];
const PROC_OUT = /\b(NA|NOT AUTHORIZED|NOT AVBL|UNAVBL|UNUSBL|UNUSABLE|SUSPENDED|NOT AUTH)\b/;

// Category and severity for one NOTAM, from its keyword and text.
function classify(n) {
  const kw = String(n.keyword || "").toUpperCase();
  const t = String(n.traditionalMessageFrom4thWord || n.traditionalMessage || "").toUpperCase();
  const isRwy = kw === "RWY" || /^RWY\b/.test(t), isTwy = kw === "TWY" || /^TWY\b/.test(t);
  const cond = /\b(EXC|EXCEPT|TO [A-Z]|FOR [A-Z]|PPR|BTN|WHEN|IF)\b/.test(t);
  // 1. Closures first: they win over lighting, fuel, navaid or any other words in the same NOTAM
  if (/\b(AD|AP) (AP )?(CLSD|CLOSED)\b/.test(t) || /\bAIRPORT CLOSED\b/.test(t)) return { cat: "rwy", sev: "red", head: cond ? "AIRPORT CLOSED (COND.)" : "AIRPORT CLOSED" };
  if (isRwy && CLOSED.test(t) && !(LIGHTS.test(t) && /\bLGT\w*\b.*\b(CLSD|CLOSED)\b/.test(t) && !/^RWY [0-9LRC/ ]+ (CLSD|CLOSED)/.test(t)))
    return { cat: "rwy", sev: "red", head: cond ? "RUNWAY CLOSED (COND.)" : "RUNWAY CLOSED" };
  if (isTwy && CLOSED.test(t)) return { cat: "twy", sev: "orange", head: "TAXIWAY CLOSED" };
  // 2. Things that affect the whole area
  if (GPS_INT.test(t)) return { cat: "nav", sev: "orange", head: "GPS UNRELIABLE" };
  if (PARACHUTE.test(t)) return { cat: "other", sev: "orange", head: "PARACHUTE JUMPS" };
  if (AIRSPACE_KW.includes(kw) || /^AIRSPACE\b/.test(t)) return { cat: "other", sev: "orange", head: "AIRSPACE" };
  // 3. Procedures and obstacles
  if (OTHERKW.includes(kw) || /^(OBST|IAP|ODP|SID|STAR|CHART)\b/.test(t)) {
    if (["IAP", "ODP", "SID", "STAR", "VFP", "DVA"].includes(kw) && (PROC_OUT.test(t) || OUT.test(t) || CLOSED.test(t))) return { cat: "other", sev: "orange", head: "PROCEDURE LIMITED" };
    // Obstacle light out: worth seeing within 5 nm ("(1.8NM W F21)"); farther ones are reference
    const od = num((t.match(/\((\d+(?:\.\d+)?)\s*NM\b/) || [])[1]);
    if (kw === "OBST" && LIGHTS.test(t) && OUT.test(t) && (od === null || od <= 5)) return { cat: "other", sev: "orange", head: "OBSTACLE UNLIT" };
    return { cat: "other", sev: "info" };
  }
  // 4. Outages and limits
  if (LIGHTS.test(t) && OUT.test(t)) return { cat: "lgt", sev: "orange" };
  if ((kw === "NAV" || NAVAIDS.test(t)) && OUT.test(t)) return { cat: "nav", sev: "orange" };
  if ((kw === "COM" || WXCOM.test(t)) && OUT.test(t)) return { cat: "nav", sev: "orange" };
  if (FUEL.test(t)) return { cat: "fuel", sev: OUT.test(t) || /\b(LTD|LIMITED|NO|OUT|EMPTY|CONTAMINATED|DELAYS?)\b/.test(t) ? "orange" : "info" };
  if (isRwy) return { cat: "rwy", sev: "orange", head: RWY_LIMIT.test(t) || /\bLDA\b|\bOUT\b/.test(t) || OUT.test(t) ? "RUNWAY LIMITED" : "RUNWAY" };
  if (RWY_LIMIT_ANY.test(t)) return { cat: "rwy", sev: "orange", head: "RUNWAY LIMITED" };
  if (isTwy) return /\b(WIP|CONST|LTD|LIMITED|RSTD|RESTRICTED|WINGSPAN|WEIGHT|NOT AVBL|UNAVBL)\b/.test(t) || OUT.test(t) ? { cat: "twy", sev: "orange", head: "TAXIWAY LIMITED" } : { cat: "twy", sev: "info" };
  if (kw === "NAV") return { cat: "nav", sev: "info" };
  // Anything else closed, out, unavailable or prohibited is never just reference
  return { cat: "other", sev: OUT.test(t) || CLOSED.test(t) || /\b(PROHIBITED|RESTRICTED|NOT AUTH|PPR|UNAVBL|NOT AVBL)\b/.test(t) ? "orange" : "info" };
}

// Short plain-English text: "RWY 13/31 closed", "AWOS out of service"
const WORDS = [
  [/\bAUTOMATED WX BCST SYSTEM\b/g, "AWOS/ASOS"], [/\bCLSD\b/g, "closed"], [/\b(U\/S|OTS|OUT OF SERVICE|UNSVC)\b/g, "out of service"],
  [/\bUNAVBL\b|\bNOT AVBL\b/g, "not available"], [/\bUNSVC\b|\bUNSERVICEABLE\b/g, "unserviceable"], [/\bAVBL\b/g, "available"], [/\bBTN\b/g, "between"], [/\bAND\b/g, "and"], [/\bEXC\b/g, "except"],
  [/\bUNUSBL\b/g, "unusable"], [/\bLGT\b/g, "lights"], [/\bTFC\b/g, "traffic"], [/\bACFT\b/g, "aircraft"], [/\bTO\b/g, "to"],
  [/\bLDG\b/g, "landing"], [/\bTKOF\b/g, "takeoff"], [/\bWI\b/g, "within"], [/\bDLY\b/g, "daily"], [/\bFT\b/g, "ft"],
];
function plain(n) {
  let t = String(n.traditionalMessageFrom4thWord || n.traditionalMessage || "").replace(/\s+/g, " ").trim();
  t = t.replace(/\s*\d{10}-(\d{10}(EST)?|PERM)\s*$/i, "");     // trailing validity group
  t = t.replace(/^(SVC|NAV|AD|OBST|COM|AIRSPACE)\s+/, "");       // leading keyword (RWY/TWY kept)
  for (const [re, w] of WORDS) t = t.replace(re, w);
  return t;
}

// NOTAMs that matter now: active, or starting within UPCOMING_HRS. Status other than
// "Active" or cancelled/expired flags drop a NOTAM. Kept, and flagged, rather than dropped:
// unreadable dates (shown as "dates unclear"), and an estimated end time (EST) that has
// passed: the NOTAM is still listed as active, so it may well still apply.
function notamItems(list, now) {
  const items = [];
  const seen = new Set();
  for (const n of list || []) {
    if (!n || typeof n !== "object") continue;
    const st = String(n.status ?? "Active").trim();
    if (n.cancelledOrExpired === true || /^(cancel+ed|expired|inactive|deleted)$/i.test(st)) continue;
    const statusOdd = !/^active$/i.test(st);                       // unknown status: kept, flagged
    const key = notamKey(n) + (n.notamNumber ? "" : JSON.stringify(n).slice(0, 80));
    if (seen.has(key)) continue;
    seen.add(key);
    const start = notamTime(n.startDate), end = notamTime(n.endDate);
    const endEst = /EST/i.test(String(n.endDate || ""));
    const badDates = statusOdd || !Number.isFinite(start) || Number.isNaN(end) || end <= start;   // unreadable, impossible, reversed or odd status
    if (!badDates) {
      if (end <= now && !endEst) continue;                        // over
      if (start > now + UPCOMING_HRS * 3600000) continue;         // too far ahead
    }
    const c = classify(n);
    // Active only at certain times inside its validity window (daily hours, weekdays, sunrise-sunset,
    // intermittent): not evaluated, so shown as "scheduled: verify active times"
    const body = `${n.traditionalMessageFrom4thWord || ""} ${n.traditionalMessage || ""}`.toUpperCase().replace(/\s*\d{10}-(\d{10}(EST)?|PERM)\s*/g, " ");
    const MONTHS = "JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC";
    const dated = new RegExp(`\\b(${MONTHS})\\s?\\d{1,2}\\b.*\\d{4}-\\d{4}|\\b\\d{4}-\\d{4}\\b.*\\b(${MONTHS})\\s?\\d{1,2}\\b`).test(body);
    const weekdays = /\b(MON|TUE|WED|THU|FRI|SAT|SUN)(\s*-\s*|,\s*|\s+)(MON|TUE|WED|THU|FRI|SAT|SUN)\b|\bEXC (SAT|SUN|WKEND|WEEKENDS|HOL)/.test(body);
    const daily = dated || weekdays || (/\b(DLY|DAILY|MON|TUE|WED|THU|FRI|SAT|SUN|WKDAYS|WEEKDAYS|WKEND|WEEKENDS|NIGHTS?|SR|SS|SR-SS|SS-SR|SR-SS|INTMT|INTERMITTENT|HOURS|HRS|HR)\b/.test(body) &&
      /\d{4}\s*-\s*\d{4}|\bSR\b|\bSS\b|INTMT|INTERMITTENT|WKDAYS|WEEKDAYS|WKEND|WEEKENDS|NIGHTS?/.test(body)) || /\bINTMT\b|\bINTERMITTENT\b/.test(body);
    items.push({ ...c, sev: badDates && c.sev === "info" ? "orange" : c.sev, text: plain(n) || `Unreadable NOTAM ${n.notamNumber || ""}: see briefing`.trim(), start: badDates ? now : start,
      end: badDates ? NaN : end, endEst, estPassed: !badDates && endEst && end <= now, badDates, daily,
      active: badDates || start <= now, id: n.notamNumber, cached: !!n._cached });
  }
  return items;
}

// ---------- TFRs (tfr.faa.gov) ----------
// The TFR list (tfr.faa.gov/tfrapi/exportTfrList) has no positions, so every TFR's detail
// (download/detail_N_NNNN.xml) is read; details are saved, so after the first run only new
// TFRs are downloaded. Checked against real files (Dec 2026): each area is a <TFRAreaGroup>
// with the FAA's own merged outline (<abdMergedArea>, circles and arcs already as points),
// UTC times (dateEffective/dateExpire), and altitudes with FT/FL units and HEI (AGL) or
// ALT (MSL) references. A few national notices (e.g. Washington DC security rules, nationwide
// drone rules) have no outline at all: they're counted and shown as not mapped.
// <name>value</name>, also with a namespace prefix or attributes (none seen in real files)
const tag = (x, name) => [...x.matchAll(new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([^<]*)</(?:\\w+:)?${name}>`, "g"))].map((m) => m[1].trim());
// "35.123N" / "101.83W" -> signed degrees; NaN when malformed or out of range
const coord = (s, axis) => {
  const m = String(s || "").trim().match(/^(\d{1,3}(?:\.\d+)?)([NSEW])$/);
  if (!m || (axis === "lat" && !/[NS]/.test(m[2])) || (axis === "lon" && !/[EW]/.test(m[2]))) return NaN;
  const v = +m[1] * (/[SW]/.test(m[2]) ? -1 : 1);
  return Math.abs(v) <= (axis === "lat" ? 90 : 180) ? v : NaN;
};

// Distance (nm) from p to the edge of a polygon, 0 when p is inside, and the bearing to
// the nearest point. Flat projection around p: plenty accurate within 50 nm.
function polyDist(p, poly) {
  const k = Math.cos((p.lat * Math.PI) / 180);
  const xy = poly.map((v) => [((((v.lon - p.lon) % 360) + 540) % 360 - 180) * 60 * k, (v.lat - p.lat) * 60]);   // date line safe
  let inside = false, best = Infinity, bx = 0, by = 0;
  for (let i = 0, j = xy.length - 1; i < xy.length; j = i++) {
    const [x1, y1] = xy[j], [x2, y2] = xy[i];
    if ((y2 > 0) !== (y1 > 0) && 0 < ((x1 - x2) * (0 - y2)) / (y1 - y2) + x2) inside = !inside;
    const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
    const u = L ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / L)) : 0;
    const cx = x1 + u * dx, cy = y1 + u * dy, d = Math.hypot(cx, cy);
    if (d < best) { best = d; bx = cx; by = cy; }
  }
  const brg = ((Math.atan2(bx, by) * 180) / Math.PI + 360) % 360;
  return { d: inside ? 0 : best, brg };
}
// Outline area in square nm (flat, around its first point): ~0 = a line or a point, not an area
function polyArea(poly) {
  const k = Math.cos((poly[0].lat * Math.PI) / 180);
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = ((((poly[i].lon - poly[0].lon) % 360) + 540) % 360 - 180) * 60 * k, yi = (poly[i].lat - poly[0].lat) * 60;
    const xj = ((((poly[j].lon - poly[0].lon) % 360) + 540) % 360 - 180) * 60 * k, yj = (poly[j].lat - poly[0].lat) * 60;
    a += xj * yi - xi * yj;
  }
  return Math.abs(a / 2);
}
const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const dirOf = (b) => DIRS[Math.round(b / 45) % 8];

// "SFC", "3,500′ MSL", "400′ AGL", "FL180", "UNL"
// Units seen in real files: FT, FL; references: ALT (MSL), HEI (AGL). Anything else is shown as
// unknown ("?"), never assumed MSL or unlimited.
function altText(v, uom, ref, low) {
  const n = num(v), u = String(uom || "").toUpperCase(), r = String(ref || "").toUpperCase();
  if (n === null || n < 0) return "alt ?";
  if (low && n === 0) return "SFC";
  if (u === "FL") return n > 0 && n < 1000 ? `FL${String(n).padStart(3, "0")}` : "alt ?";
  if (u !== "FT") return `${n} ${u || "?"}`;
  // No "unlimited" shown: no real file used one, and no documented threshold was found
  return `${n.toLocaleString("en-US")}′ ${r === "HEI" ? "AGL" : r === "ALT" ? "MSL" : "(ref ?)"}`;
}
const titleCase = (s) => String(s || "").toLowerCase().replace(/\b\w+/g, (w) => (["vip", "uas", "dc"].includes(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));

// TFR details are saved for TFR_DETAIL_HOURS (the list itself is always fresh); a saved file
// is checked like a download and replaced if it doesn't look right.
const TFR_DETAIL_HOURS = 6;       // and never older than the TFR's mod_date in the list
// The file must be the TFR asked for: "6/1013" = <noSeqNo>1013</noSeqNo>, year ending in 6 (real files)
const tfrIdOk = (x, id) => {
  const m = String(id).match(/^(\d)\/(\d+)$/), seq = tag(x, "noSeqNo")[0], yr = tag(x, "dateIndexYear")[0];
  return !!m && seq !== undefined && Number(seq) === Number(m[2]) && (!yr || String(yr).slice(-1) === m[1]);
};
const tfrXmlOk = (x) => typeof x === "string" && /<XNOTAM-Update[\s>]/.test(x) && /<\/XNOTAM-Update>\s*$/.test(x.trim());
const modTime = (s) => { const m = String(s || "").match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return NaN; const v = Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +(m[6] || 0));
  return new Date(v).getUTCDate() === +m[2] && +m[4] < 24 && +m[5] < 60 ? v : NaN; };
async function loadTfrDetail(fm, id, mod) {
  const dir = fm.joinPath(fm.documentsDirectory(), "notam-tfr");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* cache optional */ }
  const path = fm.joinPath(dir, `${id.replace("/", "_")}.xml`);
  try {
    const ft = fm.fileExists(path) ? fm.modificationDate(path).getTime() : 0;
    // Saved file used only when the list says the TFR hasn't changed since it was saved
    if (ft && Date.now() - ft < TFR_DETAIL_HOURS * 3600000 && Number.isFinite(mod) && mod <= ft) {
      const s = fm.readString(path);
      if (tfrXmlOk(s) && tfrIdOk(s, id)) return { x: s, saved: true, t: fm.modificationDate(path).getTime() };
    }
  } catch (e) { /* re-download */ }
  if (remainingS() < 3) throw new Error("time");      // no new request without time to finish it
  const req = new Request(TFR_DETAIL_URL(id));
  req.timeoutInterval = timeoutS();
  const x = await req.loadString();
  if (!tfrXmlOk(x) || !tfrIdOk(x, id)) throw new Error("bad TFR detail");
  try { fm.writeString(path, x); } catch (e) { /* cache optional */ }
  return { x, saved: false };
}

// TFR state: "current", "incomplete" (some details couldn't be read), "cached" (saved list,
// offline) or "unavailable" (no list, or no airport position to measure from).
async function tfrList(fm) {
  const cache = fm.joinPath(fm.documentsDirectory(), "notam-tfr-list.json");
  try {
    if (remainingS() < 4) throw new Error("no time");
    const req = new Request(TFR_LIST_URL);
    req.timeoutInterval = timeoutS();
    const list = await req.loadJSON();
    if (!Array.isArray(list) || list.some((x) => !x || typeof x.notam_id !== "string" || !/^\d\/\d+$/.test(x.notam_id))) throw new Error("unexpected TFR list");
    // Duplicate numbers: kept once (the latest mod_date)
    const by = new Map();
    for (const x of list) { const o = by.get(x.notam_id); if (!o || (modTime(x.mod_date) || 0) > (modTime(o.mod_date) || 0)) by.set(x.notam_id, x); }
    list.length = 0; list.push(...by.values());
    writeJson(fm, cache, { t: Date.now(), list });
    return { list, t: Date.now(), cached: false };
  } catch (e) {
    console.log(`TFR list: ${e}`);
    const c = readJson(fm, cache);
    const age = c ? Date.now() - num(c.t) : NaN;
    if (c && Array.isArray(c.list) && age >= 0 && age <= TFR_CACHE_HOURS * 3600000) return { list: c.list, t: c.t, cached: true };
    return null;
  }
}

// TFRs with no map area that are listed in a far-away state: shown, but listed only (your choice).
// State centers are approximate; FAR_STATE_NM is generous so a state next door never counts as far.
const FAR_STATE_NM = 600;
const STATE_CENTERS = { AL:[32.8,-86.8],AK:[64,-150],AZ:[34.3,-111.7],AR:[34.9,-92.4],CA:[37.2,-119.5],CO:[39,-105.5],CT:[41.6,-72.7],DE:[39,-75.5],
  DC:[38.9,-77],FL:[28.6,-82.4],GA:[32.7,-83.4],HI:[20.8,-156.3],ID:[44.4,-114.6],IL:[40,-89.2],IN:[39.9,-86.3],IA:[42.1,-93.5],KS:[38.5,-98.4],
  KY:[37.5,-85.3],LA:[31.1,-92],ME:[45.4,-69.2],MD:[39,-76.8],MA:[42.3,-71.8],MI:[44.3,-85.4],MN:[46.3,-94.3],MS:[32.7,-89.7],MO:[38.4,-92.5],
  MT:[47,-109.6],NE:[41.5,-99.8],NV:[39.3,-116.6],NH:[43.7,-71.6],NJ:[40.2,-74.7],NM:[34.4,-106.1],NY:[42.9,-75.5],NC:[35.6,-79.4],ND:[47.5,-100.5],
  OH:[40.3,-82.8],OK:[35.6,-97.5],OR:[43.9,-120.6],PA:[40.9,-77.8],RI:[41.7,-71.5],SC:[33.9,-80.9],SD:[44.4,-100.2],TN:[35.9,-86.4],
  TX:[31.5,-99.3],UT:[39.3,-111.7],VT:[44.1,-72.7],VA:[37.5,-78.9],WA:[47.4,-120.5],WV:[38.6,-80.6],WI:[44.6,-89.9],WY:[43,-107.6],PR:[18.2,-66.5] };

function tfrCached(fm, id) {
  try {
    const path = fm.joinPath(fm.joinPath(fm.documentsDirectory(), "notam-tfr"), `${id.replace("/", "_")}.xml`);
    return fm.fileExists(path) && Date.now() - fm.modificationDate(path).getTime() < TFR_DETAIL_HOURS * 3600000;   // queue order only
  } catch (e) { return false; }
}

async function fetchTfrs(now, ap) {
  if (num(ap.lat) === null || num(ap.lon) === null || Math.abs(ap.lat) > 90 || Math.abs(ap.lon) > 180) {
    return { state: "unavailable", items: [], t: null, why: "no airport position" };
  }
  const here = { lat: ap.lat, lon: ap.lon };
  const fm = FileManager.local();
  const L = await tfrList(fm);
  if (!L) return { state: "unavailable", items: [], t: null, why: "TFR list unavailable" };
  const items = [];
  let failed = 0, skipped = 0, national = 0, unmapped = 0, badArea = 0, savedUsed = 0, oldest = Infinity;
  // Saved details first (no download), then the rest
  const unmappedIds = [], farIds = [];
  const queue = [...L.list].sort((a, b) => tfrCached(fm, b.notam_id) - tfrCached(fm, a.notam_id));
  const one = async (t) => {
    let x;
    try { const d = await loadTfrDetail(fm, t.notam_id, modTime(t.mod_date)); x = d.x; if (d.saved) { savedUsed++; oldest = Math.min(oldest, d.t); } } catch (e) { failed++; return; }
    const uas = /^UAS/i.test(String(t.type || ""));
    // Every area is accounted for: mapped (checked), no outline (unmapped) or unreadable (partial)
    let bestA = null, bestU = null, areas = 0, mapped = 0, broken = 0, noOutline = 0;
    const alts = new Set();
    const groups = x.split("<TFRAreaGroup>").slice(1);
    for (const g of groups) {
      const hasArea = g.includes("<abdMergedArea>");
      const area = (g.split("<abdMergedArea>")[1] || "").split("</abdMergedArea>")[0];
      const lats = tag(area, "geoLat"), lons = tag(area, "geoLong");
      const avx = (area.match(/<(?:\w+:)?Avx[\s>]/g) || []).length;
      if (!hasArea && !lats.length) { noOutline++; continue; }
      if (avx && avx !== lats.length) { broken++; continue; }          // a point without readable coordinates
      const poly = lats.map((la, i) => ({ lat: coord(la, "lat"), lon: coord(lons[i], "lon") }));
      // Checked: matching point counts, valid coordinates, at least 3 distinct points enclosing an area
      const distinct = new Set(poly.map((v) => `${v.lat},${v.lon}`)).size;
      if (lats.length !== lons.length || poly.length < 3 || distinct < 3 || poly.some((v) => !Number.isFinite(v.lat) || !Number.isFinite(v.lon)) ||
          polyArea(poly) < 0.01) { broken++; continue; }
      mapped++;
      const effS = tag(g, "dateEffective")[0], expS = tag(g, "dateExpire")[0];
      // Real files: "2026-11-01T07:00:00" (UTC, no zone letter). A time that already ends in Z or
      // an offset is read as written. Missing, unreadable or reversed times: "dates unclear", kept.
      const utc = (s) => { const v = String(s || "").trim(); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(v)) return NaN;
        const [y, mo, d, h, mi] = v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/).slice(1).map(Number);
        if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate() || h > 23 || mi > 59) return NaN;   // impossible dates
        return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(v) ? v : `${v}Z`); };
      const eff = utc(effS), exp = utc(expS);
      const timesBad = !Number.isFinite(eff) || !Number.isFinite(exp) || exp <= eff;
      if (!timesBad && exp <= now) continue;
      if (!timesBad && eff > now + UPCOMING_HRS * 3600000) continue;
      const r = polyDist(here, poly);
      if (r.d > TFR_RADIUS_NM) continue;
      areas++;
      const altHere = `${altText(tag(g, "valDistVerLower")[0], tag(g, "uomDistVerLower")[0], tag(g, "codeDistVerLower")[0], true)}–` +
        `${altText(tag(g, "valDistVerUpper")[0], tag(g, "uomDistVerUpper")[0], tag(g, "codeDistVerUpper")[0], false)}`;
      alts.add(altHere);
      const a = { ...r, eff, exp, active: timesBad || eff <= now, timesBad, sched: /TRUE/i.test(tag(g, "isScheduledTfrArea")[0] || ""), alt: altHere };
      // Nearest active area and nearest upcoming area, each kept
      if (a.active) { if (!bestA || a.d < bestA.d) bestA = a; } else if (!bestU || a.d < bestU.d) bestU = a;
    }
    if (!groups.length) { badArea++; return; }                         // no area structure: unreadable
    if (broken) badArea++;                                             // an outline that couldn't be read
    if (noOutline) {
      // Areas without an outline: "USA" = nationwide notice; otherwise it can't be placed (unmapped),
      // even when the same TFR has other, mapped areas
      if (String(t.state || "").toUpperCase() === "USA" && !mapped) national++;
      else {
        // Listed in a state whose center is more than FAR_STATE_NM away (e.g. Washington DC rules
        // seen from Texas): listed only, doesn't hold back green. Otherwise: unmapped, no green.
        const st = String(t.state || "").toUpperCase(), c = STATE_CENTERS[st];
        const label = `${t.notam_id}${st ? " " + st : ""}${mapped ? " (part)" : ""}`;
        if (c && !mapped && distNm(here, { lat: c[0], lon: c[1] }) > FAR_STATE_NM) farIds.push(label);
        else unmappedIds.push(label);
      }
    }
    // An upcoming area is shown on its own when it's nearer than the active one (or there's no active one)
    const show = [bestA, bestU && (!bestA || bestU.d < bestA.d) ? bestU : null].filter(Boolean);
    for (const a of show) {
      const where = a.d < 0.5 ? "over the airport" : `${Math.round(a.d)} nm ${dirOf(a.brg)}`;
      items.push({ cat: "tfr", sev: a.d <= TFR_NEAR_NM ? "red" : "orange", head: uas ? "UAS TFR" : "TFR",
        text: `${uas ? "UAS TFR (verify if it applies to you)" : `${titleCase(t.type)} TFR`} ${where}`,
        sub: `${areas > 1 ? `${a.active ? "nearest active" : "upcoming"} area ` : ""}${a.alt}${areas > 1 ? ` · ${areas} areas${alts.size > 1 ? ", others differ" : ""}` : ""}${a.sched ? " · scheduled: verify times" : ""}`,
        d: a.d, start: a.timesBad ? now : a.eff, end: a.timesBad ? NaN : a.exp, badDates: a.timesBad,
        active: a.active, id: t.notam_id });
    }
  };
  const worker = async () => {
    while (queue.length) {
      const next = queue[0];
      if (remainingS() < 3 && !tfrCached(fm, next.notam_id)) { skipped += queue.length; queue.length = 0; return; }
      await one(queue.shift());
    }
  };
  await Promise.all(Array.from({ length: TFR_PARALLEL }, worker));
  const missing = failed + skipped;
  // Unmapped TFRs don't make the check partial (they can never be placed); they're shown on every size
  return { state: missing || badArea ? "incomplete" : "current", cached: L.cached, items, t: L.t,
    missing, badArea, unmapped: unmappedIds.length, unmappedIds, far: farIds.length, farIds, national, savedUsed, oldest: Number.isFinite(oldest) ? oldest : null };
}

// ---------- Ordering and text ----------
function sortItems(items) {
  // Red before orange before reference; within each, active before upcoming, then category order
  const ap = (i) => (String(i.head || "").startsWith("AIRPORT CLOSED") ? 1 : 0);   // conditional ones too
  return items.sort((a, b) => SEV[b.sev] - SEV[a.sev] || (b.active - a.active) || ap(b) - ap(a) || CATS[a.cat].order - CATS[b.cat].order ||
    (a.d ?? 0) - (b.d ?? 0) || a.start - b.start);
}

// "6 PM", "Fri 6 PM", "Dec 18"
function whenText(ms) {
  const d = new Date(ms), now = new Date();
  const df = new DateFormatter();
  df.dateFormat = d.getMinutes() ? "h:mm a" : "h a";
  const time = df.string(d);
  if (d.toDateString() === now.toDateString()) return time;
  if (Math.abs(ms - now.getTime()) < 6 * 86400000) { df.dateFormat = "EEE"; return `${df.string(d)} ${time}`; }
  df.dateFormat = d.getFullYear() === now.getFullYear() ? "MMM d" : "MMM d, yyyy";
  return df.string(d);
}
// "until Fri 6 PM", "until ~Fri 6 PM" (estimated end), "permanent", "starts Mon 8 AM"
function timeText(it) {
  if (it.badDates) return "dates unclear: see NOTAM";
  if (it.estPassed) return "est. end passed, still listed";
  if (!it.active) return `starts ${whenText(it.start)}`;
  if (it.daily) return "scheduled: verify active times";
  if (it.end === Infinity) return it.cat === "tfr" ? "end time unknown" : "permanent (PERM)";
  if (!Number.isFinite(it.end)) return "end time unknown";
  return `until ${it.endEst ? "~" : ""}${whenText(it.end)}`;
}
// Very short tag for the small widget's "+" line: "TWY K", "AWOS", "TFR 24 nm"
function shortTag(it) {
  if (it.cat === "tfr") return `${it.head === "UAS TFR" ? "UAS TFR" : "TFR"} ${it.d < 0.5 ? "here" : `${Math.round(it.d)} nm`}`;
  const m = it.text.match(/^(RWY|TWY) ([A-Z0-9/]+)/);
  if (m) return `${m[1]} ${m[2]}`;
  const k = it.text.match(/\b(AWOS\/ASOS|AWOS|ASOS|ATIS|CTAF|UNICOM|TWR|APCH|RCO|VOR|ILS|LOC|GS|DME|NDB|GPS)\b/);
  if (k) return k[1];
  return it.text.split(/[ ,.]/).slice(0, 2).join(" ");
}

// ---------- Widget ----------
// Text cut to a length that fits; anything cut ends "… READ FULL NOTAM"
const fit = (s, n) => (s.length <= n ? s : `${s.slice(0, Math.max(10, n - 19)).replace(/\s+\S*$/, "")} … READ FULL NOTAM`);
function txt(stack, str, size, weight, color, lines = 1) {
  const t = stack.addText(str);
  t.font = weight === "heavy" ? Font.heavySystemFont(size) : weight === "bold" ? Font.boldSystemFont(size)
    : weight === "semi" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = lines;
  t.minimumScaleFactor = 0.7;
  return t;
}

function widgetSize() {
  const fam = config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE;
  return ["large", "extraLarge"].includes(fam) ? "large" : fam === "medium" ? "medium" : "small";
}

// ---------- Nearest airport (NOTAM widget) ----------
// "NEAREST" here means the nearest actual airport in the Airport Directory data (every US
// airport with a runway), not the nearest one that reports weather. A small index of airport
// positions is built from that data once and rebuilt when the data is updated. Home bases
// (TDW) still win within 3 nm. No Airport Directory data: the nearest weather-reporting
// airport is used, and the widget says so.
let NEAREST_NOTE = "";
let SEARCH_DONE = false;             // set when the run moves on; a late lookup can't change the airport then
const pick = (id, backup) => { if (!SEARCH_DONE) setStation(id, backup); return !SEARCH_DONE; };
const withTimeout = (p, s) => Promise.race([p, new Promise((_, rej) => Timer.schedule(Math.max(500, s * 1000), false, () => rej(new Error("timeout"))))]);
// Preferred code for an airport: its ICAO code (Kxxx/Pxxx), else the FAA code (F21, H81)
function bestCode(keys) {
  return keys.find((k) => /^[KP][A-Z]{3}$/.test(k)) || keys.find((k) => /^[A-Z0-9]{3}$/.test(k) && /\d/.test(k)) ||
    keys.find((k) => /^[A-Z0-9]{3,4}$/.test(k)) || keys[0];
}
async function airportIndex() {
  const spots = [];
  try { spots.push(FileManager.iCloud()); } catch (e) { /* iCloud off */ }
  spots.push(FileManager.local());
  for (const fm of spots) {
    try {
      const dir = fm.joinPath(fm.documentsDirectory(), "Airport Data");
      const infoP = fm.joinPath(dir, "info.json");
      if (!fm.fileExists(infoP)) continue;
      if (fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(infoP) && !fm.isFileDownloaded(infoP)) await fm.downloadFileFromiCloud(infoP);
      const info = JSON.parse(fm.readString(infoP));
      const lf = FileManager.local(), idxP = lf.joinPath(lf.documentsDirectory(), "notam-airport-index.json");
      const idx = readJson(lf, idxP);
      if (idx && idx.updated === info.updated && Array.isArray(idx.a) && idx.a.length &&
          idx.a.every((e) => Array.isArray(e) && typeof e[0] === "string" && Math.abs(num(e[1]) ?? 999) <= 90 && Math.abs(num(e[2]) ?? 999) <= 180)) return idx.a;
      // Build: one entry per airport (the same airport appears under several codes)
      const seen = new Map();
      for (const f of fm.listContents(dir)) {
        if (!/^[A-Z0-9]\.json$/.test(f)) continue;
        if (remainingS() < 8) return null;                       // not enough time: try next run
        const pth = fm.joinPath(dir, f);
        if (fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(pth) && !fm.isFileDownloaded(pth)) await fm.downloadFileFromiCloud(pth);
        const shard = JSON.parse(fm.readString(pth));
        for (const [k, rec] of Object.entries(shard)) {
          const la = num(rec && rec[0]), lo = num(rec && rec[1]);
          if (!Array.isArray(rec) || la === null || lo === null || Math.abs(la) > 90 || Math.abs(lo) > 180 || !/^[A-Z0-9]{2,7}$/.test(k)) continue;
          const id = `${la},${lo}`;
          (seen.get(id) || seen.set(id, { la, lo, keys: [] }).get(id)).keys.push(k);
        }
      }
      const a = [...seen.values()].map((v) => [bestCode(v.keys), v.la, v.lo]);
      writeJson(lf, idxP, { updated: info.updated, a });
      return a;
    } catch (e) { console.log(`Airport index: ${e}`); }
  }
  return null;
}
async function resolveNearestAirport() {
  if (!NEAREST) return;
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), "nearest-location.json");
  let loc = null;
  try {
    Location.setAccuracyToThreeKilometers();
    const l = await withTimeout(Location.current(), Math.max(1, Math.min(8, remainingS() - 12)));
    const la = num(l && l.latitude), lo = num(l && l.longitude);
    if (la === null || lo === null || Math.abs(la) > 90 || Math.abs(lo) > 180 || (la === 0 && lo === 0)) throw new Error("bad fix");
    loc = { lat: l.latitude, lon: l.longitude };
    writeJson(fm, cache, { lat: loc.lat, lon: loc.lon, t: Date.now() });
  } catch (e) {
    const s = readJson(fm, cache);
    const age = s ? Date.now() - num(s.t) : NaN, la = s ? num(s.lat) : null, lo = s ? num(s.lon) : null;
    if (age >= -300000 && age < 12 * 3600000 && la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
      loc = { lat: la, lon: lo };
      LOCATION_OLD = true;
    }
  }
  if (SEARCH_DONE) return;
  if (!loc) { LABEL = "TDW (no GPS)"; NEAREST_NOTE = "No location: showing TDW"; return; }
  for (const h of HOME_BASES) {
    if (distNm(loc, h) <= 3) { if (pick(h.station, null)) NEAREST_NM = distNm(loc, h); return; }
  }
  const idx = await airportIndex();
  if (idx && idx.length) {
    let best = null, bd = Infinity;
    for (const [code, la, lo] of idx) { const d = distNm(loc, { lat: la, lon: lo }); if (d < bd) { bd = d; best = code; } }
    if (best) {
      if (!pick(best, null)) return;
      NEAREST_NM = bd;
      if (bd > 3) LABEL += ` ${Math.round(bd)}nm`;
      if (LOCATION_OLD) NEAREST_NOTE = "Using last saved location (no GPS fix)";
      return;
    }
  }
  // No airport data: nearest weather-reporting airport, from the same location (no second GPS request)
  const mets = remainingS() > 14 ? await stationsNear(loc, "metar") : [];
  if (mets.length && pick(mets[0].id, null)) {
    NEAREST_NM = mets[0].d;
    if (mets[0].d > 3) LABEL += ` ${Math.round(mets[0].d)}nm`;
    NEAREST_NOTE = `Nearest weather-reporting airport (run Airport Directory for all airports)${LOCATION_OLD ? " · last saved location" : ""}`;
  } else if (!SEARCH_DONE) { LABEL = "TDW"; NEAREST_NOTE = "No airport found nearby: showing TDW"; }
}

// ---------- Source status ----------
// Times on the widget are the phone's local time; the zone is shown with the update time.
function clock(ms, zone = false) {
  const df = new DateFormatter();
  df.dateFormat = zone ? "h:mm a zzz" : "h:mm a";
  return df.string(new Date(ms));
}
const ageText = (ms) => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 60 ? `${m} min old` : `${Math.round(m / 60)} h old`; };
// "NOTAMs 8:05 PM", "NOTAMs cached 2 h old", "NOTAMs partial (60 of 135)", "TFRs partial (3 unread,
// 1 unmapped)", "TFRs cached 2 h old, partial (...)", "NOTAMs unavailable"
function srcText(name, s) {
  if (s.state === "unavailable") return `${name} UNAVAILABLE`;
  let when = s.state === "cached" || s.cached ? `CACHED ${ageText(s.t)}` : `CURRENT ${clock(s.t)}`;
  // TFR list downloaded now, but some area details from saved files: say how old the oldest is
  if (name === "TFRs" && s.savedUsed && s.oldest) when += ` (list; ${s.savedUsed} details saved, up to ${ageText(s.oldest)})`;
  if (s.state !== "incomplete") return `${name} ${when}`;
  if (name === "NOTAMs") return `${name} PARTIAL (${s.got} of ${s.total ?? "?"}) ${clock(s.t)}`;
  const bits = [s.missing ? `${s.missing} unread` : "", s.badArea ? `${s.badArea} unreadable area` : ""].filter(Boolean);
  return `${name} ${s.cached ? `CACHED ${ageText(s.t)}, ` : ""}PARTIAL (${bits.join(", ")})${s.cached ? "" : ` ${clock(s.t)}`}`;
}
// TFRs that can't be placed on a map: "12 nationwide · 2 unmapped TFRs: check briefing"
function tfrNotes(ctx) {
  const s = ctx.tfr, b = [];
  if (s.national) b.push(`${s.national} nationwide`);
  if (s.unmapped) b.push(`${s.unmapped} unmapped`);
  if (s.far) b.push(`${s.far} far away`);
  const total = (s.national || 0) + (s.unmapped || 0) + (s.far || 0);
  return b.length ? `${b.join(" · ")} TFR notice${total > 1 ? "s" : ""} without a map area: check briefing` : "";
}
const srcOk = (s) => s.state === "current" && !s.cached;
function sourcesLine(ctx) {
  return `${srcText("NOTAMs", ctx.notam)} · times ${clock(Date.now(), true).split(" ").pop()}`;
}
// Green needs both sources complete AND every TFR placed: nationwide or unmapped notices left over
// mean the area check isn't complete, so no green
// (nationwide and far-away notices are listed in the footer but don't hold back green: your choice)
const tfrCovered = (ctx) => srcOk(ctx.tfr) && !ctx.tfr.unmapped;
// ...and no airport fallback (saved location, weather-airport substitute, timed-out search, TDW)
const allOk = (ctx) => srcOk(ctx.notam) && tfrCovered(ctx) && !ctx.ap.fallback;
const ADVISORY = "Advisory only · airport area, not a route · full briefing required";

function header(w, ctx, right) {
  const h = w.addStack();
  h.centerAlignContent();
  txt(h, `📋 ${ctx.ap.label} NOTAMs`, 13, "bold", COL.white);
  h.addSpacer();
  txt(h, right, 10, "", COL.label);
}

// Source status first (never cut: up to 3 lines), then the advisory line
// Source status first (never cut: up to 3 lines), then TFR notices that can't be mapped, then the advisory
// Status lines first: NOTAMs, TFRs (each on its own line), unplaced TFR notices, airport fallback,
// then the advisory. These are never dropped; the item lists above make room for them.
function footer(w, ctx, size = 10) {
  txt(w, `${srcOk(ctx.notam) ? "" : "⚠️ "}${sourcesLine(ctx)}`, size, "", srcOk(ctx.notam) ? COL.label : COL.orange, 2);
  txt(w, `${srcOk(ctx.tfr) ? "" : "⚠️ "}${srcText("TFRs", ctx.tfr)}`, size, "", srcOk(ctx.tfr) ? COL.label : COL.orange, 2);
  const n = tfrNotes(ctx);
  const warnN = ctx.tfr.unmapped;                                  // nationwide / far-away only: plain, listed
  if (n) txt(w, `${warnN ? "⚠️ " : ""}${n}`, size, "", warnN ? COL.orange : COL.label, 2);
  if (ctx.note) txt(w, `📍 ${ctx.note}`, size, "", COL.orange, 2);
  txt(w, ADVISORY, size, "", COL.label, 2);
}
const footerLines = (ctx) => 3 + (tfrNotes(ctx) ? 1 : 0) + (ctx.note ? 1 : 0);

// "No priority NOTAMs" is said only when both sources are current and complete
function allClear(ctx) {
  if (!srcOk(ctx.notam)) return { text: ctx.notam.state === "unavailable" ? "NOTAMs unavailable" : "Check NOTAMs", color: COL.orange };
  if (!srcOk(ctx.tfr)) return { text: "TFR check incomplete", color: COL.orange };
  if (!tfrCovered(ctx)) return { text: "No priority NOTAMs or mapped TFRs found; some TFRs unplaced", color: COL.orange };
  if (ctx.ap.fallback) return { text: "No priority NOTAMs found: check airport", color: COL.orange };
  return { text: `No priority NOTAMs or mapped TFRs found`, color: COL.green };
}

// Small: the single most important item, big; the next ones as short tags
function buildSmall(w, ctx) {
  const top = ctx.items.filter((i) => i.sev !== "info");
  const act = ctx.items.filter((i) => i.active).length;
  header(w, ctx, `${act}`);
  w.addSpacer(8);
  if (!top.length) {
    const c = allClear(ctx);
    txt(w, c.text, 15, "heavy", c.color, 2);
    w.addSpacer(2);
    txt(w, !allOk(ctx) ? "Get a full briefing" : ctx.items.length ? `${ctx.items.length} other` : `None now or within ${UPCOMING_HRS} h`, 11, "", COL.label);
  } else {
    const it = top[0];
    txt(w, it.head || CATS[it.cat].big, 11, "bold", sevColor(it.sev));
    txt(w, fit(it.text, 70), 14, "heavy", COL.white, 3);        // up to 3 lines: closure conditions kept
    if (it.sub) txt(w, it.sub, 11, "semi", COL.text, 2);         // TFR altitudes
    txt(w, `${it.cached ? "cached · " : ""}${timeText(it)}`, 11, "", COL.label);
    if (top.length > 1) {
      w.addSpacer(3);
      const n = footerLines(ctx) > 3 ? 1 : 3;                 // fewer tags when warnings need the room
      txt(w, `+${top.length - 1} more: ${top.slice(1, 1 + n).map(shortTag).join(" · ")}${top.length - 1 > n ? " …" : ""}`, 11, "semi", COL.orange);
    }
  }
  w.addSpacer();
  footer(w, ctx, 9);
}

// Medium: the three most important items, each with when it ends
function buildMedium(w, ctx) {
  const room = footerLines(ctx) > 3 ? 2 : 3;                    // fewer rows when warnings need the room
  const shown = ctx.items.slice(0, room);
  const more = ctx.items.length - shown.length;
  const morePri = ctx.items.slice(room).filter((i) => i.sev !== "info").length;
  header(w, ctx, more > 0 ? `+${more} more${morePri ? ` (${morePri} priority)` : ""}` : "");
  w.addSpacer(7);
  if (!shown.length) {
    const c = allClear(ctx);
    txt(w, c.text, 14, "heavy", c.color, 2);
    w.addSpacer(2);
    txt(w, allOk(ctx) ? `None now or within ${UPCOMING_HRS} h` : "Can't confirm: get a full briefing", 11, "", COL.label);
  }
  shown.forEach((it, i) => {
    if (i > 0) w.addSpacer(4);
    const row = w.addStack();
    row.centerAlignContent();
    const bar = row.addStack();
    bar.size = new Size(3, 26);
    bar.backgroundColor = it.sev === "info" ? COL.card : sevColor(it.sev);
    row.addSpacer(7);
    const body = row.addStack();
    body.layoutVertically();
    txt(body, fit(it.text, 90), 12, "semi", it.sev === "info" ? COL.text : COL.white, 2);
    txt(body, `${it.cached ? "Cached · " : ""}${it.active ? "" : "Upcoming · "}${it.id ? `${it.id} · ` : ""}${CATS[it.cat].label}${it.sub ? ` · ${it.sub}` : ""} · ${timeText(it)}`, 10, "", COL.label);
    row.addSpacer();
  });
  w.addSpacer();
  footer(w, ctx, 9);
}

// Large: one box per category, worst first inside each
function buildLarge(w, ctx) {
  const act = ctx.items.filter((i) => i.active).length, up = ctx.items.length - act;
  header(w, ctx, `${act} active${up ? ` · ${up} upcoming` : ""}`);
  w.addSpacer(7);
  for (const cat of ["rwy", "twy", "lgt", "fuel", "nav", "tfr"]) {
    const list = ctx.items.filter((i) => i.cat === cat);
    const worst = list.length ? list[0].sev : null;          // items are already in priority order
    const src = cat === "tfr" ? ctx.tfr : ctx.notam;
    const outer = w.addStack();                              // full-width box: content + flexible spacer
    outer.setPadding(5, 9, 5, 9);
    outer.cornerRadius = 9;
    outer.backgroundColor = worst === "red" ? COL.redBg : worst === "orange" ? COL.orangeBg : COL.card;
    const box = outer.addStack();
    box.layoutVertically();
    outer.addSpacer();
    const top = box.addStack();
    txt(top, cat === "tfr" ? `TFRs within ${TFR_RADIUS_NM} nm` : CATS[cat].label, 10, "", COL.label);
    top.addSpacer();
    if (list.length > 1) txt(top, `+${list.length - 1} more`, 10, "", COL.label);
    if (!list.length) {
      // Green only when that source is current and complete
      const what = cat === "tfr" ? `No mapped TFRs found within ${TFR_RADIUS_NM} nm` : cat === "nav" ? "No navaid, weather or radio NOTAMs found" : `No ${CATS[cat].label.toLowerCase()} NOTAMs found`;
      // Green only when the whole check is complete; otherwise neutral gray (own source fine) or amber
      const ok = cat === "tfr" ? tfrCovered(ctx) : srcOk(src);
      const allGood = allOk(ctx);
      // TFR box: the plain result only; the unplaced-notice count is in the footer (no repeat, no cut-off)
      const qual = cat === "tfr" && srcOk(src) ? what
        : src.state === "unavailable" ? (cat === "tfr" ? "TFR check unavailable" : "NOTAMs unavailable")
        : src.state === "cached" || (src.cached && src.state === "current") ? `${what} (cached)` : `${what} (partial data)`;
      txt(box, ok ? what : qual, 12, "semi", ok ? (allGood ? COL.green : COL.text) : COL.orange);
    } else {
      const it = list[0];
      txt(box, `${[it.cached ? "Cached" : "", it.active ? "" : "upcoming"].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase())}${it.cached || !it.active ? ": " : ""}${fit(it.text, 100)}${it.id ? ` (${it.id})` : ""}${it.sub ? ` · ${it.sub}` : ""} · ${timeText(it)}`, 12, "semi", sevColor(it.sev), 2);
    }
    if (cat === "tfr" && ctx.tfr.unmappedIds && ctx.tfr.unmappedIds.length) txt(box, `Unmapped: ${ctx.tfr.unmappedIds.slice(0, 4).join(", ")}${ctx.tfr.unmappedIds.length > 4 ? " …" : ""}`, 9, "", COL.orange);
    if (cat === "tfr" && ctx.tfr.farIds && ctx.tfr.farIds.length) txt(box, `Far away, listed only: ${ctx.tfr.farIds.slice(0, 4).join(", ")}${ctx.tfr.farIds.length > 4 ? " …" : ""}`, 9, "", COL.label);
    w.addSpacer(4);
  }
  // Other NOTAMs: significant ones (procedures, airspace, parachute jumps ...) are listed by name
  const other = ctx.items.filter((i) => i.cat === "other");
  const sig = other.filter((o) => o.sev !== "info");
  w.addSpacer();
  if (sig.length) txt(w, `${sig[0].id ? `${sig[0].id} ` : ""}${sig[0].head ? sig[0].head.toLowerCase().replace(/^./, (c) => c.toUpperCase()) + ": " : ""}${sig[0].text}${sig.length > 1 ? ` (+${sig.length - 1} more)` : ""}`, 10, "semi", COL.orange, 2);
  const ref = other.length - sig.length;
  if (ref > 0) txt(w, `+${ref} other NOTAM${ref > 1 ? "s" : ""} (reference)`, 10, "", COL.label);
  else if (!sig.length && srcOk(ctx.notam)) txt(w, "No other NOTAMs found", 10, "", COL.label);
  footer(w, ctx, 9);
}

function build(ctx) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [COL.bg1, COL.bg2];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60000);
  w.url = "https://notams.aim.faa.gov/notamSearch/";
  const size = widgetSize();
  if (size === "large") buildLarge(w, ctx);
  else if (size === "medium") buildMedium(w, ctx);
  else buildSmall(w, ctx);
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = COL.bg1;
  txt(w, `📋 ${LABEL} NOTAMs`, 12, "bold", COL.label);
  w.addSpacer(8);
  txt(w, `⚠️ ${msg}`, 12, "", COL.orange, 4);
  w.addSpacer();
  txt(w, ADVISORY, 9, "", COL.label, 2);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60000);
  return w;
}

// ---------- Run ----------
let widget;
try {
  // Airport choice and position, inside the run budget (each step gives up rather than hold up the widget)
  await withTimeout(resolveNearestAirport(), Math.max(1, remainingS() - 14)).catch((e) => {
    console.log(`Nearest: ${e}`);
    if (NEAREST) { NEAREST_NOTE = "Airport search timed out: showing TDW"; STATION = TDW.station; LABEL = "TDW"; }
  });
  SEARCH_DONE = true;                 // a lookup that finishes after this changes nothing
  const ap0 = STATION;
  await withTimeout(loadSite(false), Math.max(1, remainingS() - 12)).catch((e) => console.log(`Airport: ${e}`));
  // One fixed airport for the rest of the run: code, label and position (null if unknown)
  const pos = STATION === ap0 ? { lat: num(SITE.lat), lon: num(SITE.lon) } : { lat: null, lon: null };
  const AP = Object.freeze({ id: ap0, label: LABEL, ...pos, fallback: !!NEAREST_NOTE });
  const now = Date.now();
  // NOTAMs and TFRs at the same time; each keeps its own state, so one failing never hides the other
  const [notam, tfr] = await Promise.all([
    fetchNotams(AP).catch((e) => ({ state: "unavailable", list: [], t: null, why: String(e) })),
    fetchTfrs(now, AP).catch((e) => { console.log(`TFRs: ${e}`); return { state: "unavailable", items: [], t: null }; }),
  ]);
  const items = sortItems([...notamItems(notam.list, now), ...tfr.items]);
  widget = build({ items, notam, tfr, ap: AP, note: NEAREST_NOTE });   // note fixed now too
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget(e.message || "No data");
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else if (widgetSize() === "large") {
  await widget.presentLarge();
} else if (widgetSize() === "medium") {
  await widget.presentMedium();
} else {
  await widget.presentSmall();
}
Script.complete();
