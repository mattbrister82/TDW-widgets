// Generated from src/widgets/route.js by src/build.mjs. Edit the files in src/, then run: node src/build.mjs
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

// Shared airport code for the weather widgets (TDW Runway, TAF, Large, Perf, Route): the lookup
// (Parameter, airport data, NEAREST, built-in records, offline data) and then the site (runways,
// elevation, backups). TDW NOTAM includes core/airport-lookup.js alone.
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
  magVarEast: 8,     // METAR wind is TRUE, runway numbers are MAGNETIC (FAA: 08E)
  runways: [         // exact magnetic headings (FAA)
    { id: "17", hdg: 172 },
    { id: "35", hdg: 352 },
    { id: "05", hdg: 48 },
    { id: "23", hdg: 228 },
  ],
};
const PARAM_TOKENS = String((typeof args !== "undefined" && args.widgetParameter) || "")
  .toUpperCase().split(/[\s,]+/).filter(Boolean);
const NEAREST = PARAM_TOKENS.some((t) => ["NEAREST", "NEAR", "HERE"].includes(t));
const RESERVED_WORDS = ["NEAREST", "NEAR", "HERE", "OBS", "WET", "NOAC", "ROLL", "FLAP50"]; // never airport codes (OBS, WET, NOAC, ROLL, FLAP50: TDW Perf options; NIGHT is 5 letters)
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

// ---------- Airport data (Airport Directory) ----------
// Shared by the Airport Directory script (which builds the data) and every widget (which reads it),
// so both use the same rules. Advisory only: built from the FAA's NASR data (prepared by this repo's
// GitHub job, tools/nasr/) and OurAirports, not a certified navigation database; it never replaces
// official airport information or NOTAMs.
//
// Layout (schema 2 and 3: the same folders), in Scriptable's documents folder (iCloud when on, else
// this device):
//   Airport Data/current.json         {schema, gen, previous}: the generation to read, written last
//   Airport Data/gen-<gen>/manifest.json   what was built: dates, source, counts, validation
//   Airport Data/gen-<gen>/<c>.json   records by the last character of the code (A-Z, 0-9)
// Schema 1 (before December 2026): the shards and info.json directly in "Airport Data" (or the
// older "Airport Directory" folder). They are never deleted by schema 2, so a device that hasn't
// updated its scripts keeps reading them, and readers fall back to them.
//
// Record (schema 2): [lat, lon, elevation ft or null, runways, ident]
// Runway: [end id, end id, true heading, true heading, length ft, landing dist, landing dist,
//          end elev, end elev, surface, approx, displaced threshold, displaced threshold, heading source]
//   surface: null = a recognized paved code; else "grass" | "dirt" | "gravel" | "unknown"
//   landing distance: length less the displaced threshold; a threshold not given in the data is
//     null (unknown, never assumed 0) and the landing distance is then the full length, flagged
//   heading source: "data" (published true headings), "recip" (one published, the other its
//     reciprocal), "coords" (bearing between the end coordinates), "number" (runway number x 10:
//     MAGNETIC and approximate; approx = 1)
// A code that several airports claim at the same rank is stored as {amb: [idents]}: never an
// arbitrary pick. Rank: OurAirports ident, then ICAO, then GPS, then local code.
//
// Schema 3 (December 2026): the same folders and shards; FAA records added (core/airport-faa.js).
// Record from the FAA: [lat, lon, elevation, runways, FAA id, magVarEast or null, "faa", cycle]
// (OurAirports records stay as in schema 2). FAA runway: indices 0-13 as schema 2, then
//   14,15 declared distances per end [TORA, TODA, ASDA, LDA] after the owner's rules (9 Dec 2026)
//   16,17 their source per end: "pub" published, "part" partly published, "len" none published
//         (AIM 4-3-6: runway length, LDA less the displaced threshold), "fix" the FAA data
//         contradicts itself (the shorter distance used; never longer than the runway)
//   18    the FAA surface code
// End ids may be compass names (N/S, NE/SW ...). Heading source "number" (runway number x 10,
// magnetic) is turned into a true heading with the airport's variation when the FAA gives one
// (still approximate); "none" (a compass-named runway with no heading) is listed, never compared.

const AIRPORT_DATA_DIR = "Airport Data";
const AIRPORT_DATA_SCHEMA = 3;            // what Airport Directory writes; readers take 2 and 3
const AIRPORT_DATA_SCHEMAS = [2, 3];

// A finite number, or null. Only real numbers and plain decimal text ("12", "-3.5", " 7 ")
// count; arrays ([5]), objects, booleans, blanks, hex, exponents and other text don't.
const num = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !/^\s*[+-]?(\d+(\.\d*)?|\.\d+)\s*$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// Surface -> null (paved) or "grass" / "dirt" / "gravel" / "water" / "unknown".
// Codes seen in OurAirports and FAA data: ASPH, CONC, TURF, GRVL, DIRT, WATER, PEM, BIT, TRTD,
// combinations ("ASPH-TURF", "CONC-GRVL") and condition suffixes ("ASPH-G" good, "-F", "-P").
// Any unpaved part makes the whole runway unpaved (water, dirt and gravel before grass). Paved only
// when every part is known: asphalt or concrete codes, plus (after one of them) TRTD (treated: the
// owner's decision, 9 Dec 2026) or a condition letter E, G, F, P. Any other part (ROOF, MET, STEEL,
// OLD, BLOCKS, L = failed, ...) makes it "unknown", as do blank, PER (permanent, type unknown), BIT,
// MAC, TRTD/COP/COM on their own and anything unrecognized: uncertain is never assumed paved.
function surfaceKind(s) {
  const u = String(s || "").toUpperCase().trim();
  if (/WATER/.test(u) || u === "W") return "water";
  if (/DIRT|SOIL|SAND|CLAY|CALICHE|EARTH/.test(u) || u === "D") return "dirt";
  if (/GVL|GRVL|GRAVEL|(^|[^A-Z])GRE([^A-Z]|$)/.test(u) || u === "G") return "gravel"; // GRE = OurAirports gravel
  if (/TURF|TORF|GRS|GRAS|SOD/.test(u) || u === "T") return "grass";
  const PAVED = ["A", "C", "ASP", "ASPH", "ASPHALT", "ASHPHALT", "CON", "CONC", "CONCRETE", "PEM", "PAVED", "TARMAC"];
  const AFTER = ["TRTD", "E", "G", "F", "P"];
  const parts = u.split(/[^A-Z]+/).filter(Boolean);
  if (parts.length && PAVED.includes(parts[0]) && parts.every((x, i) => PAVED.includes(x) || (i > 0 && AFTER.includes(x)))) return null;
  return "unknown";
}

// Coordinates and elevations a record may have
const latLonOk = (la, lo) => la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0);
const elevOk = (e) => e !== null && e >= -1500 && e <= 15000;

// ---------- Reader (every widget) ----------

// iCloud: a file that hasn't arrived yet is downloaded when there's time, else counts as missing
async function dataFileReady(fm, path) {
  if (!fm.fileExists(path)) return false;
  if (fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(path) && !fm.isFileDownloaded(path)) {
    if (!NET_OK()) return false;
    try { await fm.downloadFileFromiCloud(path); } catch (e) { return false; }
  }
  return true;
}
async function dataJson(fm, path) {
  try { return (await dataFileReady(fm, path)) ? JSON.parse(fm.readString(path)) : null; } catch (e) { return null; }
}
const genOk = (g) => typeof g === "string" && /^[0-9TZ]{8,20}$/.test(g);

// The places to read airport data from, for one FileManager, best first: the current generation,
// the previous one, then the schema 1 files. Each: {dir, gen, schema, meta} (meta = its manifest or
// info.json: dates and counts; null when it couldn't be read).
async function airportDataSources(fm) {
  const docs = fm.documentsDirectory(), base = fm.joinPath(docs, AIRPORT_DATA_DIR), out = [];
  const ptr = await dataJson(fm, fm.joinPath(base, "current.json"));
  let gens = ptr && genOk(ptr.gen) ? [ptr.gen, ...(genOk(ptr.previous) ? [ptr.previous] : [])] : [];
  if (!gens.length) {                                   // no pointer (or unreadable): the newest generations
    try { gens = fm.listContents(base).filter((n) => /^gen-[0-9TZ]{8,20}$/.test(n)).map((n) => n.slice(4)).sort().reverse().slice(0, 2); } catch (e) { /* none */ }
  }
  for (const g of gens) {
    const dir = fm.joinPath(base, `gen-${g}`);
    const meta = await dataJson(fm, fm.joinPath(dir, "manifest.json"));
    if (meta && AIRPORT_DATA_SCHEMAS.includes(meta.schema) && meta.gen === g && meta.files && typeof meta.files === "object") out.push({ dir, gen: g, schema: meta.schema, meta });
  }
  for (const folder of [AIRPORT_DATA_DIR, "Airport Directory"]) {
    const dir = fm.joinPath(docs, folder);
    out.push({ dir, gen: null, schema: 1, meta: await dataJson(fm, fm.joinPath(dir, "info.json")) });
  }
  return out;
}
// When the data was downloaded (ms), or NaN
const dataUpdated = (src) => Date.parse(src.meta ? (src.schema >= 2 ? src.meta.downloaded : src.meta.updated) : "");

// Compass-named runway ends (N/S, NE/SW, WNW/ESE): a reciprocal pair, else not a compass runway
const COMPASS16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
function compassPairOk(a, b) {
  const i = COMPASS16.indexOf(String(a || "").trim().toUpperCase()), j = COMPASS16.indexOf(String(b || "").trim().toUpperCase());
  return i >= 0 && j >= 0 && (i + 8) % 16 === j;
}
// An FAA end's declared distances, as the widgets may use them: [TORA, TODA, ASDA, LDA] or null.
// The stricter rule (owner, 9 Dec 2026) is applied here too, whatever the data says: an end whose
// FAA figures contradict each other ("fix") never gets a distance longer than the runway (TODA and
// ASDA included), nor an LDA longer than the runway less its displaced threshold.
function faaDeclared(d, src, len, dthr) {
  if (!Array.isArray(d) || d.length !== 4 || !["pub", "part", "len", "fix"].includes(src)) return null;
  const v = d.map(num), L = num(len), t = num(dthr) ?? 0;
  if (L === null || L <= 0 || v.some((x) => x === null || x <= 0 || x > 30000)) return null;
  let [tora, toda, asda, lda] = v;
  if (src === "fix") { tora = Math.min(tora, L); toda = Math.min(toda, L); asda = Math.min(asda, L); lda = Math.min(lda, Math.max(0, L - t)); }
  tora = Math.min(tora, toda);                 // never a takeoff run longer than the takeoff distance
  return [tora, toda, asda, lda];
}

// A record as the widgets use it (KNOWN_AIRPORTS-style), or null if damaged
function offlineRecord(rec, src) {
  if (!Array.isArray(rec)) return null;
  const [lat, lon, elevFt, rwys] = rec;
  if (!latLonOk(num(lat), num(lon)) || !Array.isArray(rwys)) return null;
  const pad = (i) => typeof i === "string" ? i.trim().toUpperCase().replace(/^(\d)(?![\d])/, "0$1") : i;   // "7" -> "07"
  const faa = rec[6] === "faa", magVar = faa ? num(rec[5]) : null;
  const all = rwys.filter((r) => Array.isArray(r)).map((r) => {
    const v2 = r.length >= 14, v3 = faa && r.length >= 19;
    // FAA: runway number x 10 (magnetic) made true with the airport's variation (still approximate)
    let hdg = [r[2], r[3]], hdgMag = !!r[10], hsrc = v2 ? r[13] : r[10] ? "number" : "data or coords";
    if (v3 && r[13] === "number" && magVar !== null && Math.abs(magVar) <= 30 && num(r[2]) !== null && num(r[3]) !== null) {
      hdg = [r[2], r[3]].map((h) => Math.round(((num(h) + magVar) % 360 + 360) % 360));
      hdgMag = false; hsrc = "number+var";
    }
    // Declared distances (FAA): only when published in some form; "len" (none published) leaves them
    // out, so a widget uses the runway length as AIM 4-3-6 says, and knows they weren't published
    const dd = v3 ? [faaDeclared(r[14], r[16], r[4], r[11]), faaDeclared(r[15], r[17], r[4], r[12])] : null;
    const pub = !!(dd && dd[0] && dd[1] && (r[16] !== "len" || r[17] !== "len"));
    // Published figures that can't be read: never replaced by the runway length (no numbers)
    const bad = v3 && dd && [0, 1].some((k) => !dd[k] && r[16 + k] !== "len");
    const noHdg = v3 && r[13] === "none";
    return {
      ids: [pad(r[0]), pad(r[1])], hdg: noHdg ? [null, null] : hdg, len: r[4],
      lda: dd && dd[0] && dd[1] ? [dd[0][3], dd[1][3]] : [r[5], r[6]], elev: [r[7], r[8]],
      // Paved only for the directory's explicit null (a recognized paved code); a missing or
      // damaged field (undefined, "", anything else) is "unknown"
      paved: r.length >= 10 && r[9] === null,
      surf: r.length >= 10 && r[9] === null ? null : ["grass", "dirt", "gravel", "unknown", "water"].includes(r[9]) ? r[9] : (typeof r[9] === "string" && surfaceKind(r[9])) || "unknown",
      hdgApprox: !!r[10], hdgMag,
      // Landing distance known only when the displaced threshold was given (schema 2: a number,
      // 0 included); schema 1 can't tell a blank from 0, so a full-length landing distance is unknown.
      // FAA: a blank threshold is none (owner's rule 3), so the landing distance is known.
      ldaUnknown: v3 ? [false, false] : v2 ? [num(r[11]) === null, num(r[12]) === null] : [num(r[5]) === num(r[4]), num(r[6]) === num(r[4])],
      hdgSource: hsrc,
      ...(pub ? { tora: [dd[0][0], dd[1][0]], toda: [dd[0][1], dd[1][1]] } : {}),
      ...(v3 ? { declSrc: [r[16], r[17]], faa: true } : {}),
      ...(noHdg ? { noHdg: true } : {}),
      ...(bad ? { distErr: "FAA declared distances unreadable" } : {}),
    };
  });
  const list = all.filter(rwyRecordOk);
  if (rwys.length && !list.length) return null;           // every runway malformed
  const ef = num(elevFt);
  return { lat: num(lat), lon: num(lon), elevFt: elevOk(ef) ? ef : null, magVarEast: 0, offline: true,
    runways: list, dropped: rwys.length - list.length, updated: dataUpdated(src),
    ident: typeof rec[4] === "string" ? rec[4] : null, gen: src.gen, schema: src.schema,
    source: faa ? "faa" : "oa", faaCycle: faa && typeof rec[7] === "string" ? rec[7] : null,
    // The FAA's magnetic variation for the airport (east +), for widgets that need it (TDW Route's
    // magnetic courses); null when not FAA data or not readable. magVarEast above stays 0 (headings
    // here are already true).
    faaMagVarEast: faa && magVar !== null && Math.abs(magVar) <= 30 ? magVar : null };
}

// Network limits for the code below. Each widget can set these to its own run budget:
// NET_OK() false = start no new request (or iCloud download); NET_TIMEOUT() = seconds for one.
let NET_OK = () => true;
let NET_TIMEOUT = () => 8;
// aviationweather.gov asks every app for its own User-Agent (requests without one can be filtered
// out as unknown traffic). Sent with every aviationweather.gov request (here and core/net.js).
const AWC_AGENT = "TDW-Widgets/1.0 (Scriptable iOS widget; github.com/mattbrister82/TDW-widgets)";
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
      req.headers = { "User-Agent": AWC_AGENT, Accept: "application/json" };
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

// Preferred code for an airport: its ICAO code (Kxxx/Pxxx), else the FAA code (F21, H81)
function bestCode(keys) {
  return keys.find((k) => /^[KP][A-Z]{3}$/.test(k)) || keys.find((k) => /^[A-Z0-9]{3}$/.test(k) && /\d/.test(k)) ||
    keys.find((k) => /^[A-Z0-9]{3,4}$/.test(k)) || keys[0];
}
// Every airport in the Airport Directory data, as [code, lat, lon]: for NEAREST (the nearest airport,
// any kind), in TDW NOTAM and (owner, 12 Dec 2026) the weather widgets. Saved on the device and built
// again only when the data changes (the same file TDW NOTAM has used since December 2026).
const AIRPORT_INDEX_V = 2;
// Built from one generation of the airport data only (never a mix): the current one, else the
// previous one, else the schema 1 files (see core/airport-data.js); a generation with a file
// missing or not yet synced is skipped as a whole. Codes shared by several airports aren't indexed.
async function airportIndex() {
  const spots = [];
  try { spots.push(FileManager.iCloud()); } catch (e) { /* iCloud off */ }
  spots.push(FileManager.local());
  for (const fm of spots) {
    let sources = [];
    try { sources = await airportDataSources(fm); } catch (e) { continue; }
    for (const src of sources) {
      try {
        if (!src.meta) continue;
        const stamp = src.gen || src.meta.updated;
        const lf = FileManager.local(), idxP = lf.joinPath(lf.documentsDirectory(), "notam-airport-index.json");
        const idx = readJson(lf, idxP);
        if (idx && idx.v === AIRPORT_INDEX_V && idx.updated === stamp && Array.isArray(idx.a) && idx.a.length &&
            idx.a.every((e) => Array.isArray(e) && typeof e[0] === "string" && Math.abs(num(e[1]) ?? 999) <= 90 && Math.abs(num(e[2]) ?? 999) <= 180)) return idx.a;
        const files = src.schema >= 2 ? Object.keys(src.meta.files).map((c) => `${c}.json`)
          : fm.listContents(src.dir).filter((f) => /^[A-Z0-9]\.json$/.test(f));
        // Build: one entry per airport (the same airport appears under several codes)
        const seen = new Map();
        let complete = true;
        for (const f of files) {
          if (typeof remainingS === "function" ? remainingS() < 8 : !NET_OK()) return null;   // not enough time: next run
          const pth = fm.joinPath(src.dir, f);
          if (!(await dataFileReady(fm, pth))) { complete = false; break; }
          const shard = JSON.parse(fm.readString(pth));
          for (const [k, rec] of Object.entries(shard)) {
            const la = num(rec && rec[0]), lo = num(rec && rec[1]);
            if (!Array.isArray(rec) || la === null || lo === null || Math.abs(la) > 90 || Math.abs(lo) > 180 || !/^[A-Z0-9]{2,7}$/.test(k)) continue;
            const id = typeof rec[4] === "string" ? rec[4] : `${la},${lo}`;
            (seen.get(id) || seen.set(id, { la, lo, keys: [] }).get(id)).keys.push(k);
          }
        }
        if (!complete) continue;                                    // part not synced: an older generation
        const a = [...seen.values()].map((v) => [bestCode(v.keys), v.la, v.lo]);
        // Complete only if it covers about all the airports the directory says it saved
        const want = num(src.meta.airports);
        if (want && a.length < want * 0.95) { console.log(`Airport index: ${a.length} of ${want}`); continue; }
        writeJson(lf, idxP, { v: AIRPORT_INDEX_V, updated: stamp, a });
        return a;
      } catch (e) { console.log(`Airport index: ${e}`); }
    }
  }
  return null;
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
  // Tradewind. Checked against the FAA Chart Supplement (South Central, 29 Oct 2026) and the FAA record
  // via AirNav (FAA information effective 26 Nov 2026): variation 08E; 17/35 5,098 x 60 asphalt,
  // 172/352 magnetic = 180/360 true, displaced thresholds 290 ft (17) and 289 ft (35), ends 3,648.5 /
  // 3,639.2 ft; 05/23 3,000 x 60 asphalt, 048/228 magnetic = 056/236 true, ends 3,642.6 / 3,626.9 ft
  // (0.5% up to the SW). No declared distances published. Obstacles (Chart Supplement, by runway end):
  // tree at rwy 17, trees at rwy 35, fence at rwy 05, pole at rwy 23; FAA remark: housing and school
  // surround the rwy 23 end. Was 6E with 050/230 here: 17/35 came out 178 true (2° off).
  KTDW: { lat: 35.17, lon: -101.83, elevFt: 3649, magVarEast: 8,
    checked: "2026-12-08", checkNote: "FAA Chart Supplement (29 Oct 2026) and FAA record via AirNav (eff. 26 Nov 2026): var 8E, headings, lengths, displaced thresholds, end elevations match; no declared distances",
    runways: [
    // FAA: displaced thresholds 290 ft (17) and 289 ft (35): landing 4,808 / 4,809 ft
    // Obstacles off the departure end both ways (trees at the 35 end, a tree at the 17 end)
    { ids: ["17", "35"], hdg: [172, 352], len: 5098, lda: [4808, 4809], elev: [3648.5, 3639.2], paved: true,
      obsTO: [true, true] },
    { ids: ["05", "23"], hdg: [48, 228], len: 3000, lda: [3000, 3000], elev: [3642.6, 3626.9], paved: true,
      // Off the departure end from 05: pole, housing and school (rwy 23 end); from 23: fence (rwy 05 end)
      obsTO: [true, true], obsNote: ["houses & school off departure end", null] },
  ] },
  // Memphis Muni. Checked against the FAA record (AirNav, FAA information effective 25 Dec 2025):
  // 17/35 4,670 x 75 asphalt, 173/353 magnetic = 181/001 true (var 8E), ends 2,102 / 2,070 ft;
  // 08/26 2,750 x 70 turf, 082/262 magnetic, end elevations not published. Obstructions (FAA): rwy 35
  // end 25 ft trees 800 ft out (24:1); rwy 26 end 22 ft trees 70 ft out, 60 ft right (3:1); rwy 08
  // end 8 ft road 100 ft out (12:1). FAA remark: landing rwy 08, plan touchdown beyond the paved runway.
  F21: { lat: 34.7396, lon: -100.5297, elevFt: 2102, magVarEast: 8,
    checked: "2026-12-08", checkNote: "FAA record via AirNav (eff. 26 Nov 2026): position, elevation, var 8E, both runways' length, width, surface, headings, 17/35 end elevations and obstacles match; no displaced thresholds or declared distances",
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
    // FAA conflict, recorded (8 Dec 2026, FAA data eff. 26 Nov 2026 via AirNav): the RWY 17 displaced
    // threshold field says 151 ft, the FAA remark says "RWY 17 DSPLCD THR MKD AT 415 FT". The larger
    // (415 ft: landing 5,600 ft) is used, the cautious one, until the Chart Supplement settles it.
    checked: "2026-12-08", checkNote: "FAA record via AirNav (eff. 26 Nov 2026): position, elevation, var 8E, both runways' length, width, surface and end elevations, night length 5,000 ft, obstacles match; RWY 17 displaced threshold conflict in FAA data (151 ft field vs 415 ft remark): 415 ft used; no declared distances",
    runways: [
    { ids: ["17", "35"], hdg: [172, 352], len: 6015, lda: [5600, 6015], elev: [3585.0, 3570.0], paved: true, nightLen: 5000,
      obsTO: [false, true], obsNote: [null, "road & fence off departure end"] },
    { ids: ["04", "22"], hdg: [36, 216], len: 3200, lda: [3200, 3200], elev: [3575.0, 3580.0], paved: false, surf: "grass" },
  ] },
  KAPA: { lat: 39.57, lon: -104.85, elevFt: 5885, magVarEast: 8,
    // FAA (via AirNav/SkyVector, FAA data effective 29 Oct 2026; FAA Flight Deck page): rwy 10
    // threshold displaced 400 ft (landing 10: 4,400 ft); no declared distances published
    checked: "2026-12-08", checkNote: "FAA record via AirNav/SkyVector (eff. 29 Oct 2026): lengths, 10/28 111/291 true, 400 ft displaced threshold on rwy 10 match; no declared distances",
    runways: [
    { ids: ["17L", "35R"], hdg: [170, 350], len: 10001, lda: [10001, 10001], elev: [5793.0, 5884.9], paved: true },
    { ids: ["17R", "35L"], hdg: [170, 350], len: 7001, lda: [7001, 7001], elev: [5803.7, 5868.7], paved: true },
    { ids: ["10", "28"], hdg: [103, 283], len: 4800, lda: [4400, 4800], elev: [5824.1, 5793.8], paved: true },
  ] },
};

let SITE = { lat: TDW.lat, lon: TDW.lon, elevFt: TDW.elevFt, magVarEast: TDW.magVarEast,
  runways: TDW.runways, exact: true };

// A runway record is usable: two end names numbered 01-36 (L/R/C), or a compass-named pair from
// the FAA data (N/S, NE/SW ...), headings 0-360 that are reciprocal (180° apart, ±10°), and not a
// water lane. A compass-named runway with no heading in the FAA data (noHdg) is a usable record
// too: it is listed, never compared with the wind (owner's rule 4, 9 Dec 2026).
function rwyRecordOk(r) {
  if (!r || !Array.isArray(r.ids) || r.ids.length !== 2 || !Array.isArray(r.hdg) || r.hdg.length !== 2) return false;
  const s0 = String(r.surf || "").trim().toUpperCase();
  const compass = typeof compassPairOk === "function" && compassPairOk(r.ids[0], r.ids[1]);
  if (compass && r.noHdg) return r.hdg.every((v) => v === null) && !/WATER/.test(s0) && s0 !== "W";
  if (!compass) {
    const m = r.ids.map((i) => typeof i === "string" ? i.trim().match(/^(0?[1-9]|[12]\d|3[0-6])([LRC]?)$/) : null);
    if (!m[0] || !m[1]) return false;
    // Reciprocal ends: numbers 18 apart (17/35), sides matching (L-R, R-L, C-C, none-none)
    const opp = { L: "R", R: "L", C: "C", "": "" };
    if (Math.abs(+m[0][1] - +m[1][1]) !== 18 || opp[m[0][2]] !== m[1][2]) return false;
  }
  const h = r.hdg.map(num);
  if (h.some((v) => v === null || v < 0 || v > 360)) return false;
  const diff = Math.abs((((h[1] - h[0]) % 360) + 360) % 360 - 180);
  const s = String(r.surf || "").trim().toUpperCase();
  return diff <= 10 && !/WATER/.test(s) && s !== "W";
}
// Offline Airport Directory data older than this (or of unknown age) is marked old
const AIRPORT_DATA_MAX_DAYS = 365;
// Built-in airport records (KNOWN_AIRPORTS) checked longer ago than this, or never: marked
const KNOWN_CHECK_MAX_DAYS = 730;

// Offline airport data, saved by the "Airport Directory" script (OurAirports database; layout and
// record format in core/airport-data.js). Headings there are TRUE, so magVarEast is 0.
// Returns a KNOWN_AIRPORTS-style record, or null. OFFLINE_DATA: false = no data saved yet.
// OFFLINE_AMBIGUOUS[code]: the idents when that code belongs to more than one airport (never a guess).
// Per FileManager (iCloud first, then this device), it reads the current generation; when that
// one's file for this code is missing, not yet synced or damaged, the previous generation; then
// the schema 1 files. A generation whose complete file doesn't list the code ends the search in
// that place: older data is never used to bring back an airport the newer data no longer has.
let OFFLINE_DATA = false;
const OFFLINE_AMBIGUOUS = {};
// SITE_TIMED_OUT: the airport lookup ran out of the widget's time (said so on the widget).
// OFFLINE_SLOW: the iCloud airport data didn't answer within OFFLINE_WAIT_S (iOS still downloading
// the file): the online airport feed is used instead (owner, 10 Dec 2026).
let SITE_TIMED_OUT = false;
let OFFLINE_SLOW = false;
const OFFLINE_WAIT_S = 6;
// Local copies (owner, 10 Dec 2026): each airport read from the airport data is also saved on this
// device, so later runs don't wait for iCloud to download its file. A copy is used unless the data's
// current generation, when it can be read without a download, is a different one (then the data is
// read again and the copy replaced).
function offlineCopyPath(key) {
  const fm = FileManager.local(), dir = fm.joinPath(fm.documentsDirectory(), "airport-copies");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* optional */ }
  return fm.joinPath(dir, `${key.replace(/[^A-Z0-9]/g, "_")}.json`);
}
// The data's current generation if current.json is already on this device (no download), else undefined
function currentGenNow() {
  const managers = [];
  try { managers.push(FileManager.iCloud()); } catch (e) { /* iCloud off */ }
  managers.push(FileManager.local());
  for (const fm of managers) {
    try {
      const p = fm.joinPath(fm.joinPath(fm.documentsDirectory(), AIRPORT_DATA_DIR), "current.json");
      if (!fm.fileExists(p)) continue;
      if (fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(p) && !fm.isFileDownloaded(p)) return undefined;
      const c = JSON.parse(fm.readString(p));
      return c && genOk(c.gen) ? c.gen : undefined;
    } catch (e) { return undefined; }
  }
  return undefined;
}
function saveOfflineCopy(key, src, rec) {
  try {
    const meta = src.meta ? { downloaded: src.meta.downloaded, updated: src.meta.updated } : null;
    writeJson(FileManager.local(), offlineCopyPath(key), { key, gen: src.gen, schema: src.schema, meta, rec, t: Date.now() });
  } catch (e) { /* a copy is optional */ }
}
async function loadOffline(id) {
  const key = String(id || "").toUpperCase();
  if (!key) return null;
  // The local copy first, when it belongs to the data's current generation (or that can't be told
  // without a download)
  const copy = readJson(FileManager.local(), offlineCopyPath(key));
  if (copy && copy.key === key && copy.rec && (copy.gen === null || genOk(copy.gen))) {
    const cur = currentGenNow();
    if (cur === undefined || cur === copy.gen) {
      const src = { dir: null, gen: copy.gen, schema: copy.schema, meta: copy.meta };
      if (!Array.isArray(copy.rec) && Array.isArray(copy.rec.amb)) { OFFLINE_DATA = true; OFFLINE_AMBIGUOUS[key] = copy.rec.amb.map(String); return null; }
      const out = offlineRecord(copy.rec, src);
      if (out) { OFFLINE_DATA = true; return out; }
    }
  }
  const managers = [];
  try { managers.push(FileManager.iCloud()); } catch (e) { /* iCloud off */ }
  managers.push(FileManager.local());
  const shard = `${key.slice(-1)}.json`;
  for (const fm of managers) {
    let sources = [];
    try { sources = await airportDataSources(fm); } catch (e) { continue; }
    for (const src of sources) {
      try {
        const path = fm.joinPath(src.dir, shard);
        if (src.schema >= 2 && !num(src.meta.files[key.slice(-1)])) break;   // complete, no such code: not here
        if (!fm.fileExists(path)) continue;               // schema 2: listed but not here yet (sync): previous
        OFFLINE_DATA = true;
        if (!(await dataFileReady(fm, path))) continue;   // not downloaded and no time to: the next source
        const data = JSON.parse(fm.readString(path));
        if (!data || typeof data !== "object") continue;  // damaged: the next source
        const rec = data[key];
        if (!rec) { if (src.schema >= 2) break; continue; }   // schema 1: try the older folder too
        if (!Array.isArray(rec) && rec && Array.isArray(rec.amb)) { OFFLINE_AMBIGUOUS[key] = rec.amb.map(String); saveOfflineCopy(key, src, rec); return null; }
        const out = offlineRecord(rec, src);
        if (out) { saveOfflineCopy(key, src, rec); return out; }   // damaged record: the next source
      } catch (e) { /* the next source */ }
    }
  }
  return null;
}

// Save JSON; a failed save (storage full, iCloud busy) never loses weather already downloaded.
function writeJson(fm, path, obj) {
  try { fm.writeString(path, JSON.stringify(obj)); } catch (e) { console.log(`Couldn't save ${path}: ${e}`); }
}

// ---------- Airport site (runways, elevation, backups: the weather widgets) ----------
// Builds on core/airport-lookup.js (included before it by core/airport.js). TDW NOTAM, which only
// needs the airport lookup, includes core/airport-lookup.js alone.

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
const ELEV_OVERRIDE_FT = (() => {
  const t = PARAM_TOKENS.find((x) => /^\d{2,5}FT$/.test(x));
  return t ? parseInt(t, 10) : null;
})();

// For "NEAREST": find where you are and pick the nearest airport (Airport Directory data; else the
// nearest with a current METAR: the search only returns airports reporting now). Its METAR backup is the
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
  // The nearest airport of any kind in the Airport Directory data (owner, 12 Dec 2026), with weather
  // from its own report or the nearest reporting airport within 60 nm of it (said as an estimate,
  // with its distance, as when the airport is typed in). No data, or no weather within 60 nm: the
  // nearest airport that reports weather, as before.
  const idx = await airportIndex().catch(() => null);
  if (STATION_LOCKED) return;
  if (idx && idx.length) {
    let best = null, bd = Infinity;
    for (const [code, la, lo] of idx) { const d = distNm(loc, { lat: la, lon: lo }); if (d < bd) { bd = d; best = { code, lat: la, lon: lo }; } }
    if (best) {
      const ap = { lat: best.lat, lon: best.lon };
      const near = await stationsNear(ap, "metar");
      if (STATION_LOCKED) return;
      const self = (x) => x.id === best.code || shortId(x.id) === shortId(best.code);
      const own = near.find(self), others = near.filter((x) => !self(x) && x.d <= 60);
      if (own || others.length) {
        let tafBackup = null;
        if (needTaf) {
          const tafs = await stationsNear(ap, "taf");
          const t = tafs.find((x) => !self(x) && x.d <= 60);
          tafBackup = t ? t.id : null;
        }
        if (STATION_LOCKED) return;
        setStation(best.code, others.length ? others[0].id : null, tafBackup);
        NEAREST_NM = bd;
        if (bd > 3) LABEL += ` ${Math.round(bd)}nm`;
        return;
      }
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

// Grass, dirt, gravel and unknown-surface runways are marked (🌱 = grass, ? = unknown)
// and never picked as the best runway while a paved one exists. false = treat them
// like any other runway.
const AVOID_UNPAVED = true;

// Runway name with its surface mark: "26 🌱", "26 dirt", "26 ?" (surface unknown);
// paved = just "26".
function rwyLabel(r) {
  if (!r || !r.surf) return r ? r.id : "";
  return r.surf === "grass" ? `${r.id} 🌱` : r.surf === "unknown" ? `${r.id} ?` : `${r.id} ${r.surf}`;
}
// Paved first (when AVOID_UNPAVED), then the given order.
const pavedFirst = (a, b) => (AVOID_UNPAVED ? (a.surf ? 1 : 0) - (b.surf ? 1 : 0) : 0);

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

// SITE from a full airport record (KNOWN_AIRPORTS, or the offline airport data).
// Runways checked first: two end names, headings 0-360, no water lanes. A non-paved runway
// with no surface given is "unknown" (never assumed grass).
function applyRecord(k) {
  const hOk = (h) => num(h) !== null && h >= 0 && h <= 360;
  // Runways with only a magnetic heading (offline data, no variation): not compared, listed
  // Compass-named runways with no heading (FAA data): listed as not compared, never unusable
  const all = Array.isArray(k.runways) ? k.runways : [];
  const usable = all.filter((r) => rwyRecordOk(r) && (r.noHdg || r.hdg.every(hOk)));
  const magOnly = usable.filter((r) => r.hdgMag || r.noHdg);
  const pairs = usable.filter((r) => !r.hdgMag && !r.noHdg).map((r) => {
    const surf = r.paved ? null : r.surf || "unknown";
    return [{ id: r.ids[0], hdg: r.hdg[0], surf }, { id: r.ids[1], hdg: r.hdg[1], surf }];
  });
  SITE = { lat: k.lat, lon: k.lon, elevFt: k.elevFt, elevRaw: null, magVarEast: k.magVarEast,
    runways: mergeParallels(pairs), exact: true, known: k,
    hdgApprox: usable.some((r) => r.hdgApprox && !r.hdgMag && !r.noHdg),  // a heading from the runway number
    // Offline runways with only a runway-number (magnetic) heading: true headings elsewhere, no
    // variation in the data, so the wind can't be related to them (treated as variation unknown)
    // Every usable runway magnetic-only: nothing can be compared (treated as variation unknown)
    magVarUnknown: magOnly.length > 0 && magOnly.length === usable.length && magOnly.some((r) => r.hdgMag),
    // (compass-named runways with no heading are always listed: there is nothing else to say about them)
    notCompared: (magOnly.length < usable.length ? magOnly : magOnly.filter((r) => r.noHdg)).map((r) => `${r.ids[0]}/${r.ids[1]}`),
    noHdg: magOnly.filter((r) => r.noHdg).map((r) => `${r.ids[0]}/${r.ids[1]}`),   // compass-named, no heading
    rwyPartial: (k.dropped || 0) > 0 || usable.length < all.length,   // some runway records unusable
    knownUnchecked: !k.offline && !(Date.now() - Date.parse(k.checked || "") < KNOWN_CHECK_MAX_DAYS * 86400000),
    dataOld: k.offline ? !(Date.now() - k.updated >= 0 && Date.now() - k.updated < AIRPORT_DATA_MAX_DAYS * 86400000) : false };
}
// Note after the wind when components are estimates: unknown variation, or runway
// headings worked out from the runway number (within about 5°).
const windNote = () => (SITE.magVarUnknown ? " · var?" : SITE.hdgApprox ? " · hdg≈" : "") + (SITE.recordOld ? " · old rwy data" : "");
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
// needElev = false (TDW TAF): the field elevation isn't needed, so the ground
// elevation lookup is skipped.
async function loadSite(needElev = true) {
  if (applyKnown()) return; // TDW, Centennial, F21 ...: exact data, no lookup needed
  if (!CUSTOM) return;
  // Another airport: start from "unknown", so nothing below can leave Tradewind's
  // runways or elevation in place if a lookup fails partway
  SITE = { lat: null, lon: null, elevFt: null, elevRaw: null, magVarEast: 0, magVarUnknown: true, runways: [], exact: false, hdgApprox: true };
  // The Airport Directory data, given OFFLINE_WAIT_S: iOS may still be downloading its file from
  // iCloud; then the online airport feed is used (a late answer is still saved as a local copy)
  const off = await new Promise((res) => {
    let done = false, tm = null;
    const fin = (v) => { if (done) return; done = true; try { if (tm && tm.invalidate) tm.invalidate(); } catch (e) { /* fired */ } res(v); };
    tm = Timer.schedule(OFFLINE_WAIT_S * 1000, false, () => { OFFLINE_SLOW = true; fin(null); });
    loadOffline(STATION).then(fin, () => fin(null));
  });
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
      req.headers = { "User-Agent": AWC_AGENT, Accept: "application/json" };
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
    const amb = OFFLINE_AMBIGUOUS[STATION];
    SITE.elevWhy = amb ? `code used by ${amb.length} airports in the airport data (${amb.slice(0, 3).join(", ")}): use the ICAO or FAA code`
      : OFFLINE_SLOW ? "airport data didn't load from iCloud in time, and no online record"
      : OFFLINE_DATA ? "not in the airport data"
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

// ---------- Colors ----------
const CAT = {
  VFR:  { label: "VFR",  top: "#22A447", bottom: "#146C2E" },
  MVFR: { label: "MVFR", top: "#2F6FEB", bottom: "#1B3FA0" },
  IFR:  { label: "IFR",  top: "#E0352B", bottom: "#8E1712" },
  LIFR: { label: "LIFR", top: "#C2339A", bottom: "#6A1053" }, // magenta, the usual LIFR color
  UNK:  { label: "N/A",  top: "#475569", bottom: "#1E293B" },
};
const ICON = { VFR: "☀️", MVFR: "🌥️", IFR: "☁️", LIFR: "🌫️", UNK: "❔" }; // header icon
// Header icon between sunset and sunrise. There's no cloud-and-moon emoji,
// so MVFR uses the moon with a cloud beside it.
const NIGHT_ICON = { VFR: "🌙", MVFR: "🌙☁️" };
const DOT = { VFR: "🟢", MVFR: "🔵", IFR: "🔴", LIFR: "🟣", UNK: "⚪️" };
const ROW_NOW = new Color("#FFFFFF", 0.22);
const ROW_LATER = new Color("#000000", 0.14);
const WARN = new Color("#FFD9A8");
const WHITE = Color.white();
const SOFT = new Color("#FFFFFF", 0.82);
const FAINT = new Color("#FFFFFF", 0.65);

// ---------- Data ----------
// ANSWERED["taf:KAMA"] / ["metar:KAMA"]: the weather service replied for that station this run, so
// "nothing usable" is real (not a timeout, no connection or no time left to ask)
const ANSWERED = {};
// WX_FAIL["taf:KAMA"] / ["metar:KAMA"]: why a request got no answer this run: "rate" (too many
// requests, HTTP 429), "http" (another server error), "bad" (unreadable reply), "timeout", "net"
const WX_FAIL = {};
// Sends the User-Agent aviationweather.gov asks for (AWC_AGENT, in core/airport.js). It answers a
// valid request with no data with HTTP 204 and no body (no TAF or recent METAR right now), and allows
// about 100 requests a minute (more: HTTP 429). Returns { list } (204: an empty list) or { fail: kind }.
async function awcList(url) {
  const req = new Request(url);
  req.timeoutInterval = NET_TIMEOUT();
  req.headers = { "User-Agent": AWC_AGENT, Accept: "application/json" };
  let body;
  try { body = await req.load(); } catch (e) { return { fail: /timed? ?out/i.test(String(e && e.message || e)) ? "timeout" : "net" }; }
  const st = num(req.response && req.response.statusCode);
  if (st === 204) return { list: [] };
  if (st === 429) return { fail: "rate" };
  if (st === null || st < 200 || st > 299) return { fail: "http", status: st };
  try {
    const data = JSON.parse(body && typeof body.toRawString === "function" ? body.toRawString() : "");
    return Array.isArray(data) ? { list: data } : { fail: "bad" };
  } catch (e) { return { fail: "bad" }; }   // empty or broken 200 reply: unreadable, never "no data"
}
// Only TAFs that name the station asked for count; of those, the newest usable one. Requests
// follow the run's time budget (NET_OK / NET_TIMEOUT, set by the widget).
async function loadTaf(id) {
  if (!id || !NET_OK()) return null;
  try {
    const r = await awcList(`https://aviationweather.gov/api/data/taf?ids=${id}&format=json`);
    if (r.fail) { WX_FAIL[`taf:${id}`] = r.fail; return null; }
    const data = r.list;
    ANSWERED[`taf:${id}`] = true;
    const mine = data.filter((t) => t && typeof t === "object" && String(t.icaoId || "").toUpperCase() === id)
      .map(cleanGroups).filter(tafUsable)
      .sort((a, b) => (Date.parse(b.issueTime) || 0) - (Date.parse(a.issueTime) || 0));
    if (!mine.length) return null;
    mine[0]._source = id;
    return mine[0];
  } catch (e) {
    return null;
  }
}

// Forecast groups checked: a start time; an end after the start (when given); both within the
// TAF's validity (1 h leeway). Malformed groups are dropped and counted (taf._badGroups), never
// guessed at.
function cleanGroups(taf) {
  if (!taf || !Array.isArray(taf.fcsts)) return taf;
  const vf = num(taf.validTimeFrom), vt = num(taf.validTimeTo);
  const ok = (p) => {
    if (!p || typeof p !== "object") return false;
    const f = num(p.timeFrom), to = p.timeTo === null || p.timeTo === undefined ? null : num(p.timeTo);
    if (f === null || (p.timeTo !== null && p.timeTo !== undefined && to === null)) return false;
    if (to !== null && to <= f) return false;
    // Change types as the feed writes them (FM, BECMG, TEMPO, PROB; PROB30/PROB40 accepted too)
    if (chg(p) && !/^(FM|BECMG|TEMPO|PROB(30|40)?)$/.test(chg(p))) return false;
    if (p.probability !== null && p.probability !== undefined && p.probability !== 0 && ![30, 40].includes(num(p.probability))) return false;
    if (isTemp(p) && to === null) return false;                       // TEMPO/PROB without an end time
    if (vf !== null && vt !== null && (f < vf - 3600 || f > vt + 3600 || (to !== null && to > vt + 3600))) return false;
    return true;
  };
  // Times as plain numbers from here on (the checks above accept numeric text)
  const good = taf.fcsts.filter(ok).map((p) => ({ ...p, fcstChange: chg(p) || null, timeFrom: num(p.timeFrom),
    timeTo: p.timeTo === null || p.timeTo === undefined ? null : num(p.timeTo),
    timeBec: p.timeBec === null || p.timeBec === undefined ? null : num(p.timeBec) }));
  if (vf !== null) taf.validTimeFrom = vf;
  if (vt !== null) taf.validTimeTo = vt;
  // A dropped main-forecast group with a readable start: from then on the forecast is unknown until
  // the next good main group (never the earlier group carried on through it)
  const badStarts = taf.fcsts.filter((p) => !ok(p) && p && typeof p === "object" && !isTemp(p) && num(p.timeFrom) !== null).map((p) => num(p.timeFrom));
  taf._badStarts = [...(Array.isArray(taf._badStarts) ? taf._badStarts : []), ...badStarts];
  taf._badGroups = taf.fcsts.length - good.length + (num(taf._badGroups) || 0);
  taf.fcsts = good;
  delete taf._groups;                    // raw-text groups are always worked out again from rawTAF
  if (taf.issueTime !== undefined && !Number.isFinite(Date.parse(taf.issueTime))) taf._badIssue = true;
  return taf;
}

// A TAF the widget can use: start and end times (epoch seconds), not expired, and at
// least one main forecast group with a start time. Used for live and saved TAFs alike.
function tafUsable(taf) {
  const ok = (v) => Number.isFinite(num(v));
  return !!taf && ok(taf.validTimeFrom) && ok(taf.validTimeTo) && num(taf.validTimeFrom) < num(taf.validTimeTo) &&
    num(taf.validTimeTo) > Date.now() / 1000 &&
    Array.isArray(taf.fcsts) && taf.fcsts.some((p) => isBase(p) && ok(p.timeFrom));
}
// A saved TAF must come from this airport, its TAF backup, or (_fallback) one of the
// nearby TAF airports tried automatically, still within 60 nm of this airport.
function tafSourceOk(t) {
  if (!t || String(t.icaoId || "").toUpperCase() !== t._source) return false;   // the saved TAF must be that station's
  if ([STATION, BACKUP_TAF_STATION].includes(t._source)) return true;
  if (!t._fallback || SITE.lat === null || SITE.lat === undefined || num(t.lat) === null || num(t.lon) === null) return false;
  return distNm({ lat: SITE.lat, lon: SITE.lon }, { lat: num(t.lat), lon: num(t.lon) }) <= 60;
}

// pre (optional): { taf } already downloaded for this airport this run (so it isn't asked twice)
async function fetchTaf(pre) {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(),
    CUSTOM ? `taf-${STATION}-cache.json` : "tdw-forecast-cache.json");
  let taf = pre && "taf" in pre ? pre.taf : await loadTaf(STATION);
  // No answer at all from the weather service for this airport (not "no TAF"): its own saved TAF,
  // if in effect and issued within 6 h, before another airport's
  if (!taf && !ANSWERED[`taf:${STATION}`]) {
    const c = cachedTaf();
    if (c && c.taf._source === STATION && Date.now() - Date.parse(c.taf.issueTime) < 6 * 3600000 && c.taf.validTimeFrom <= Date.now() / 1000) return c;
  }
  if (!taf && BACKUP_TAF_STATION) {
    taf = await loadTaf(BACKUP_TAF_STATION);
    // An automatic TAF backup that answered with no usable TAF: forgotten, so the next run looks again
    if (!taf && ANSWERED[`taf:${BACKUP_TAF_STATION}`] && BACKUP_TAF_AUTO && AUTO_BACKUP.taf) {
      try { if (fm.fileExists(AUTO_BACKUP.taf)) fm.remove(AUTO_BACKUP.taf); } catch (e) { /* next time */ }
    }
  }
  // Neither has a usable TAF: try the next two nearest TAF airports within 60 nm.
  if (!taf && SITE.lat !== null && SITE.lat !== undefined) {
    const tried = [STATION, BACKUP_TAF_STATION];
    const more = (await stationsNear({ lat: SITE.lat, lon: SITE.lon }, "taf"))
      .filter((x) => !tried.includes(x.id) && x.d <= 60).slice(0, 2);
    for (const x of more) if (!taf) taf = await loadTaf(x.id);
    if (taf) taf._fallback = true;
  }
  if (taf) {
    // A newly issued TAF can start up to an hour from now. Until it does, keep
    // the one in effect (saved last time, from this airport or its TAF backup;
    // the widget shows which) rather than show the new one's first period as now.
    const nowS = Date.now() / 1000;
    const prev = taf.validTimeFrom && taf.validTimeFrom > nowS ? readJson(fm, cache) : null;
    if (prev) {
      cleanGroups(prev);
      if (tafUsable(prev) && tafSourceOk(prev) && prev.validTimeFrom <= nowS) {
        // The saved TAF still in effect is shown until the new one starts, marked as saved
        // (_held); the new one (_next) takes over the timeline and warnings from its start
        prev._newFrom = taf.validTimeFrom;
        prev._next = taf;
        prev._held = true;
        saveTafs(fm, cache, prev, taf);
        return { taf: prev, stale: false };
      }
    }
    // No saved TAF in effect: the TAF backup's, if it's in effect now, until this one starts
    if (taf.validTimeFrom > nowS && taf._source === STATION && BACKUP_TAF_STATION) {
      const bk = await loadTaf(BACKUP_TAF_STATION);
      if (bk && num(bk.validTimeFrom) <= nowS) {
        bk._newFrom = taf.validTimeFrom;
        bk._next = taf;
        saveTafs(fm, cache, bk, taf);        // the in-effect one and the new one, kept for next time
        return { taf: bk, stale: false };
      }
    }
    saveTafs(fm, cache, taf, null);
    return { taf, stale: false };
  }
  const c = cachedTaf();
  if (c) return c;
  throw new Error("No TAF");
}
// The saved TAF (this airport's, its TAF backup's or a nearby one tried automatically), if still usable
function cachedTaf() {
  try {
    const fm = FileManager.local();
    const raw = readJson(fm, fm.joinPath(fm.documentsDirectory(), CUSTOM ? `taf-${STATION}-cache.json` : "tdw-forecast-cache.json"));
    const okTaf = (t) => { const c = t && cleanGroups(t); return c && tafUsable(c) && tafSourceOk(c) ? c : null; };
    const nxt = raw && okTaf(raw._nextSaved);
    const cur = okTaf(raw);
    const nowS = Date.now() / 1000;
    // The newer saved TAF once it has started (even with no connection), else the one in effect
    // with the newer one taking over at its start
    if (nxt && nxt.validTimeFrom <= nowS) return { taf: nxt, stale: true };
    if (cur && nxt) { cur._newFrom = nxt.validTimeFrom; cur._next = nxt; }
    return cur ? { taf: cur, stale: true } : null;
  } catch (e) { return null; }
}
// Saved: the TAF in effect, and (next) a newer one that hasn't started yet, each checked first. Not
// after the run has finished (a late answer never overwrites what a newer run saved).
function saveTafs(fm, path, cur, next) {
  if (typeof RUN_DONE !== "undefined" && RUN_DONE) return;
  const plain = (t) => { const { _next, _newFrom, _held, _nextSaved, _groups, ...rest } = t; return rest; };
  const ok = (t) => t && String(t.icaoId || "").toUpperCase() === t._source && tafUsable(t) && Number.isFinite(Date.parse(t.issueTime));
  if (!ok(cur)) return;
  writeJson(fm, path, { ...plain(cur), _nextSaved: next && ok(next) && next.validTimeFrom > cur.validTimeFrom ? plain(next) : undefined });
}

// Latest METAR (the airport, else its backup), or null if neither has a recent report.
async function loadMetar(id) {
  if (!id || !NET_OK()) return null;
  try {
    const r = await awcList(`https://aviationweather.gov/api/data/metar?ids=${id}&format=json`);
    if (r.fail) { WX_FAIL[`metar:${id}`] = r.fail; return null; }
    const data = r.list;
    ANSWERED[`metar:${id}`] = true;
    // This station's reports only (no time, bad time or too old: not used); the newest
    const mine = data.filter((m) => m && typeof m === "object" && String(m.icaoId || "").toUpperCase() === id && usableAge(m, OBS_MAX_AGE_MINUTES))
      .sort((a, b) => reportAgeMin(a) - reportAgeMin(b));
    if (!mine.length) return null;
    mine[0]._source = id;
    return mine[0];
  } catch (e) {
    return null;
  }
}

// Why this airport's TAF or METAR is missing: null when the weather service answered (none
// available), else a short reason the request failed
const FAIL_TEXT = { rate: "service busy (rate limit)", http: "service error", bad: "unreadable reply", timeout: "timed out", net: "no connection" };
function missingWhy(kind) {
  if (ANSWERED[`${kind}:${STATION}`]) return null;
  const f = WX_FAIL[`${kind}:${STATION}`];
  return f ? FAIL_TEXT[f] : remainingS() <= 4 ? "out of time" : "not received";
}

// pre (optional): { m } this airport's METAR, already downloaded this run
async function fetchObs(pre) {
  const own = pre && "m" in pre ? pre.m : await loadMetar(STATION);
  const o1 = own ? obsOf(own) : null;
  // This airport's report gives no category (sky and visibility missing): the backup's is used,
  // and this airport's own weather (e.g. TS) still warns
  if (o1 && o1.cat !== "UNK") return o1;
  const bk = BACKUP_STATION ? await loadMetar(BACKUP_STATION) : null;
  const o2 = bk ? obsOf(bk) : null;
  if (o2 && o2.cat !== "UNK") {
    if (o1) { o2.ownWx = o1.wx || ""; o2.ownWind = o1; o2.ownIncomplete = true; }   // kept apart, never merged
    return o2;
  }
  return o1 || o2;
}
// METAR -> the observation the widget shows (clouds and wind checked like forecast groups)
function obsOf(m) {
  const o = { clouds: cloudsOf(m), visib: m.visib, vertVis: m.vertVis,
    ...groupWind(m), wx: m.wxString, source: m._source };
  o.skyClear = metarClear(m);
  o.sky = skyKnown(o);
  o.ceil = ceilingOf(o);
  o.vis = parseVis(o.visib);
  o.time = m.obsTime ? new Date(m.obsTime * 1000) : (m.reportTime ? new Date(m.reportTime) : null);
  o.visQ = visQual(o.visib);
  o.lat = num(m.lat); o.lon = num(m.lon);
  o.cat = obsCategory(o, m.fltCat) || "UNK";
  const incomplete = !(o.vis !== null && o.sky);
  // Category from the report's own flight category (ceiling or visibility missing), not worked out
  o.catGiven = incomplete && o.cat !== "UNK" && o.cat === String(m.fltCat || "").toUpperCase();
  // The report says VFR but its ceiling or visibility is missing: not confirmed, so the widget shows N/A
  // (never green) with "rptd VFR" beside it
  o.rptdCat = incomplete && o.cat === "UNK" && String(m.fltCat || "").toUpperCase() === "VFR" ? "VFR" : null;
  // Kept even when the category can't be worked out, if it has wind or weather (e.g. TS) or a reported
  // category: the warnings still come from it
  const useful = o.cat !== "UNK" || !!o.rptdCat || num(o.wspd) !== null || !!o.wx;
  return useful ? o : null;
}

// Flight category of an observation. With a visibility, from ceiling and visibility
// (no cloud layers = no ceiling). Without one, the worse of the category the report
// itself gives and what the ceiling alone allows, so a missing value never looks better.
// Missing sky or visibility: the worse of the report's own category and what the known
// part shows, but only as a restriction (MVFR or worse). VFR needs both ceiling and visibility
// known: a report's own "VFR" with either missing is unconfirmed (null, shown as N/A).
// null = nothing usable.
function obsCategory(o, fltCat) {
  const own = category(o.ceil, o.vis, o.sky);
  if (o.vis !== null && o.sky) return own;
  const f = String(fltCat || "").toUpperCase();
  const given = ["MVFR", "IFR", "LIFR"].includes(f) ? f : null;   // a reported restriction stands
  const cat = given && RANK[given] > RANK[own] ? given : own;
  return cat === "UNK" || cat === "VFR" ? null : cat;
}

// METAR reported a clear sky. The feed gives no cloud layers then, with the clear code
// in "cover" (CLR, SKC ...); the raw report is checked too.
const CLEAR_SKY = /\b(SKC|CLR|NSC|NCD|CAVOK)\b/;
const metarClear = (m) => CLEAR_SKY.test(String((m && m.cover) || "").toUpperCase()) || CLEAR_SKY.test(String((m && m.rawOb) || ""));

// The sky is known: cloud layers (an SKC/CLR entry counts), vertical visibility, or a
// reported clear sky. An empty layer list alone means "not stated", never "clear".
// Cloud cover codes the widget recognizes; anything else makes the sky unknown
const COVERS = ["SKC", "CLR", "NSC", "NCD", "CAVOK", "FEW", "SCT", "BKN", "OVC", "OVX", "VV"];
// Cloud layers as a list (anything else: none; skyKnown treats it as unknown)
const layers = (p) => (p && Array.isArray(p.clouds) ? p.clouds : []);
function skyKnown(p) {
  if (!p) return false;
  if (p.clouds !== null && p.clouds !== undefined && !Array.isArray(p.clouds)) return false;   // malformed: unknown
  // An unrecognized cover code, or a layer height that isn't a number of 0 ft or more: unknown
  if (layers(p).some((c) => !c || !COVERS.includes(String(c.cover || "").toUpperCase()) ||
      (c.base !== null && c.base !== undefined && (num(c.base) === null || num(c.base) < 0)))) return false;
  if (p.vertVis !== null && p.vertVis !== undefined && (num(p.vertVis) === null || num(p.vertVis) < 0)) return false;
  // A ceiling layer with no height (e.g. OVC/// from an automated station): the
  // ceiling could be anywhere, so the sky isn't fully known (a lower known layer
  // still counts as a restriction).
  if (layers(p).some((c) => c && ["BKN", "OVC", "OVX", "VV"].includes(c.cover) && num(c.base) === null)) return false;
  if (layers(p).some((c) => c && c.cover)) return true;
  if (num(p.vertVis) !== null) return true;
  return p.skyClear === true;
}

// ---------- Parsing ----------
// Visibility in statute miles from the feed: a number, or text like "P6SM", "6+",
// "1 1/2SM", "1/2", or "M1/4SM" (less than 1/4). Anything unreadable, conflicting ("M6+"),
// not finite, negative, over 100 SM or with an impossible fraction ("3/2", "1 5/4") is null
// (unknown), never a guess.
// More / less than: the value sits VIS_EPS above / below the stated one, so it lands on the right
// side of a category boundary and nothing else changes (shown with ">" / "<", see visText):
//   "P6SM" = over 6: VFR. "P3" = over 3: at least MVFR (could be better; never shown better).
//   "M1/4", "M1" = under 1: LIFR (certain). "M3" = under 3: at least IFR. "M5" = under 5: at least MVFR.
//   "M6" and up: anything from VFR down, so unknown.
const VIS_EPS = 1e-6;
function parseVis(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
  if (typeof v !== "string") return null;
  let s = v.toUpperCase().replace(/\s+/g, " ").trim().replace(/\s*SM$/, "").trim();
  const plus = s.startsWith("P") || s.endsWith("+");
  const minus = s.startsWith("M");
  if (plus && minus) return null;   // "M6+": conflicting
  s = s.replace(/^[PM]\s*/, "").replace(/\+$/, "").trim();
  if (!/^\d+( \d+\/\d+)?$|^\d+\/\d+$|^\d*\.\d+$/.test(s)) return null;
  let val = 0;
  for (const part of s.split(" ")) {
    if (part.includes("/")) {
      const [a, b] = part.split("/").map(Number);
      if (!(a > 0 && b > 0 && a < b)) return null;   // a proper fraction only (1/2, 3/4, 5/16)
      val += a / b;
    } else val += Number(part);
  }
  if (!Number.isFinite(val) || val > 100) return null;
  if (minus) return val > 0 && val <= 5 ? val - VIS_EPS : null;
  return plus ? val + VIS_EPS : val;
}

// ">" (more than: P6SM, 6+) or "<" (less than: M1/4) from the visibility as reported, else ""
const visQual = (v) => { const s = String(v ?? "").trim().toUpperCase(); return /^P|\+$/.test(s) ? ">" : /^M/.test(s) ? "<" : ""; };

// Lowest BKN/OVC/OVX layer (or vertical visibility), in feet AGL. null = no ceiling.
function ceilingOf(p) {
  let ceil = null;
  for (const c of layers(p)) {
    const h = c ? num(c.base) : null;              // blank or malformed height: not a known ceiling
    if (c && ["BKN", "OVC", "OVX", "VV"].includes(c.cover) && h !== null && h >= 0) {
      if (ceil === null || h < ceil) ceil = h;
    }
  }
  const vv = num(p.vertVis);
  if (vv !== null && vv >= 0 && (ceil === null || vv < ceil)) ceil = vv;
  return ceil;
}

// Flight category from the ceiling (null = none) and visibility (null = unknown); sky =
// whether the sky is known at all (see skyKnown). With both known, the worse of the two.
// With only one known, a restriction it shows stands, but VFR is never claimed: "UNK"
// (shows as N/A). Unknown conditions are never shown as VFR.
function category(ceil, vis, sky = true) {
  let byCeil = ceil === null ? (sky ? "VFR" : null) : ceil < 500 ? "LIFR" : ceil < 1000 ? "IFR" : ceil <= 3000 ? "MVFR" : "VFR";
  if (!sky && byCeil === "VFR") byCeil = null; // sky partly unknown: a high ceiling can't rule out a lower one
  const byVis = vis === null ? null : vis < 1 ? "LIFR" : vis < 3 ? "IFR" : vis <= 5 ? "MVFR" : "VFR";
  if (byCeil && byVis) return RANK[byCeil] >= RANK[byVis] ? byCeil : byVis;
  const one = byCeil || byVis;
  return one && one !== "VFR" ? one : "UNK";
}

// A group with a probability (PROB30 / PROB40) is always temporary, even if the
// feed leaves its change type blank, so it can never replace the main forecast.
const hasProb = (p) => !!p && p.probability !== null && p.probability !== undefined && p.probability !== 0 && p.probability !== "";
const chg = (p) => (p && p.fcstChange !== null && p.fcstChange !== undefined ? String(p.fcstChange).toUpperCase() : "");
const isTemp = (p) => chg(p) === "TEMPO" || chg(p).startsWith("PROB") || hasProb(p);
// A real position: both numbers, in range, not 0,0
const posValid = (la, lo) => num(la) !== null && num(lo) !== null && Math.abs(num(la)) <= 90 && Math.abs(num(lo)) <= 180 && !(num(la) === 0 && num(lo) === 0);
const RANK = { UNK: -1, VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 }; // UNK never counts as worse
const isBase = (p) => !isTemp(p) && (!chg(p) || chg(p) === "FM" || chg(p) === "BECMG");

// A forecast group's wind, checked: speed and gust whole knots of 0 or more, gust above the
// speed, no gust with a calm wind, direction 0-360 or VRB. Anything else: wind unknown (null),
// never calm. Clouds: an array, or (anything else) a layer of unknown cover, so the sky is unknown.
function groupWind(p) {
  const s = num(p.wspd), g = p.wgst === null || p.wgst === undefined || p.wgst === "" ? null : num(p.wgst), d = num(p.wdir);
  const whole = (v) => Number.isInteger(v);
  const bad = (p.wspd !== null && p.wspd !== undefined && (s === null || !whole(s) || s < 0 || s > 150)) ||
    (g !== null && (!whole(g) || g < 0 || g > 200 || (s !== null && g > 0 && g <= s))) ||
    (p.wgst !== null && p.wgst !== undefined && p.wgst !== "" && g === null) ||
    (s === 0 && g > 0) ||
    (p.wdir !== null && p.wdir !== undefined && p.wdir !== "" && String(p.wdir).toUpperCase() !== "VRB" && (d === null || !whole(d) || d < 0 || d > 360));
  if (bad) return { wdir: null, wspd: null, wgst: null, windBad: true };
  const vrb = String(p.wdir ?? "").trim().toUpperCase() === "VRB";
  return { wdir: vrb ? "VRB" : p.wdir === "" ? null : p.wdir, wspd: s, wgst: g, windBad: false };
}
const cloudsOf = (p) => Array.isArray(p.clouds) ? p.clouds : p.clouds === null || p.clouds === undefined ? [] : [{ cover: "?", base: null }];
const fresh = (p) => ({
  clouds: cloudsOf(p), visib: p.visib, vertVis: p.vertVis,
  ...groupWind(p), wx: p.wxString,
});

// Conditions after a BECMG has finished: it changes only what it lists.
// True when a BECMG/TEMPO/PROB group's raw text forecasts clear sky (SKC, NSC,
// CLR or NCD). Used when the decoded group lists no cloud layers, which could mean
// either "clear" or "clouds not mentioned": the raw text says which.
function rawClearSky(taf, p) {
  if (!taf) return false;
  const want = isTemp(p) ? null : p.fcstChange === "BECMG" || p.fcstChange === "FM" ? p.fcstChange : "BASE";
  const g = rawGroups(taf).find((x) => Math.abs(x.s - p.timeFrom) < 60 &&
    (want ? x.kind === want : x.kind === "TEMPO" || x.kind === "PROB"));
  return !!g && /\b(SKC|NSC|CLR|NCD|CAVOK)\b/.test(g.g);
}

function becmgResult(cur, p, taf) {
  const next = { ...cur };
  // New sky conditions replace the old ones completely (clouds, vertical visibility, clear flag)
  const pc = cloudsOf(p);
  if (pc.length) { next.clouds = pc; next.vertVis = p.vertVis; next.skyClear = false; }
  else if (p.vertVis !== null && p.vertVis !== undefined) { next.clouds = []; next.vertVis = p.vertVis; next.skyClear = false; }
  else if (rawClearSky(taf, p)) { next.clouds = [{ cover: "SKC", base: null }]; next.vertVis = null; } // BECMG ... SKC
  if (p.visib !== null && p.visib !== undefined) next.visib = p.visib;
  if (p.wspd !== null && p.wspd !== undefined) {
    const gw = groupWind(p);                      // invalid: wind unknown from here (null), never calm
    next.wdir = gw.wdir; next.wspd = gw.wspd; next.wgst = gw.wgst;
    next.windEst = false; next.wdirEst = false;   // the BECMG's own wind, as forecast
  }
  if (p.wxString) next.wx = p.wxString === "NSW" ? "" : p.wxString; // NSW = weather ends
  return next;
}

// While a BECMG is in transition, assume the worse of before and after for
// each item: lower ceiling, lower visibility, stronger wind. So a worsening
// shows from the start of the transition, an improvement only at its end.
// Unknown on one side: the known side only if it is restrictive (a ceiling, or
// visibility of 5 SM or less), else unknown, so missing data never reads as good.
// Wind: the stronger one; if the direction swings WIND_DIR_CHANGE_DEG or more (or
// either is VRB), it shows as VRB at the stronger speed, since it can be anywhere between.
function worseOf(a, b) {
  const ka = skyKnown(a), kb = skyKnown(b);
  let sky;
  if (ka && kb) sky = (ceilingOf(b) ?? Infinity) < (ceilingOf(a) ?? Infinity) ? b : a;
  else {
    // Either side partly unknown: keep the lowest known ceiling as a restriction, plus a
    // layer of unknown height so the result is never read as fully known (or clear)
    const lows = [ceilingOf(a), ceilingOf(b)].filter((h) => h !== null);
    const low = lows.length ? Math.min(...lows) : null;
    sky = { clouds: [...(low !== null ? [{ cover: "BKN", base: low }] : []), { cover: "OVC", base: null }], vertVis: null };
  }
  const va = parseVis(a.visib), vb = parseVis(b.visib);
  let visib;
  if (va !== null && vb !== null) visib = vb < va ? b.visib : a.visib;
  else { const v = va !== null ? va : vb; visib = v !== null && v <= 5 ? (va !== null ? a.visib : b.visib) : null; }
  const gust = (x) => Math.max(Number(x.wspd) || 0, Number(x.wgst) || 0);
  const wind = gust(b) > gust(a) ? b : a;
  let wdir = wind.wdir;
  const da = num(a.wdir), db = num(b.wdir);
  const vrb = (x) => x.wdir === "VRB";
  const swing = da !== null && db !== null && Math.abs((((db - da) % 360) + 540) % 360 - 180) >= WIND_DIR_CHANGE_DEG;
  let wdirEst = false;
  if ((swing || vrb(a) || vrb(b)) && speed(wind) > 0 && speed(a) > 0 && speed(b) > 0) { wdir = "VRB"; wdirEst = !(vrb(a) && vrb(b)); }
  // Wind unknown on either side: speed unknown during the change (never read as calm); a gust either
  // side forecasts still counts (as a gust only)
  const sa = num(a.wspd), sb = num(b.wspd);
  const wspd = sa === null || sb === null ? null : Math.max(sa, sb);
  // Gust: the higher peak (sustained or gust) of the two, and only when it's above the sustained
  // speed shown, so it's never "35G30" (35 kt before the change, 20G30 after: 35, no gust)
  const peak = Math.max(sa ?? 0, gustOf(a), sb ?? 0, gustOf(b));
  const wgst = wspd === null ? Math.max(gustOf(a), gustOf(b)) || null : peak > wspd ? peak : null;
  // windEst: a wind worked out for the change (the two winds differ), not one the TAF gives as such;
  // shown with "~" after the direction
  const same = sa === sb && gustOf(a) === gustOf(b) && String(a.wdir ?? "") === String(b.wdir ?? "");
  return {
    clouds: sky.clouds, vertVis: sky.vertVis, skyClear: sky.skyClear,
    visib, wdirEst,                  // wdirEst: "VRB" worked out for the change, not reported
    windEst: wspd !== null && !same,
    wdir, wspd, wgst,
    wx: [a.wx, b.wx].filter(Boolean).join(" "), // either one's weather may occur
  };
}

// End of a BECMG transition: timeBec in the feed (its timeTo is when the group's
// conditions end, at the next change). Older data without timeBec: timeTo.
// Checked: after the group's start, no later than its end (timeTo) and the TAF's validity; anything
// else counts as unknown (null), which keeps the transition open and flags it
const becEnd = (p, taf) => {
  const okEnd = (e) => e !== null && e > p.timeFrom && (num(p.timeTo) === null || e <= num(p.timeTo) + 60) &&
    (num(taf && taf.validTimeTo) === null || e <= num(taf.validTimeTo));
  const bec = num(p.timeBec);
  if (bec !== null) return okEnd(bec) ? bec : null;
  const g = taf && rawGroups(taf).find((x) => x.kind === "BECMG" && Math.abs(x.s - p.timeFrom) < 60 && x.be);
  const e = g ? g.be : num(p.timeTo);    // raw "BECMG 0222/0224" end, else timeTo
  return okEnd(e) ? e : null;
};

// Prevailing conditions at time t (epoch seconds): FM resets, BECMG changes
// what it lists (conservatively while it is in transition).
// Before the first group, or in a gap no group covers: null (no forecast), never the next
// group's conditions. A BECMG with no known end stays in transition (worse of before and
// after) and is flagged (becUncertain).
function prevailingAt(taf, t) {
  // Outside the TAF's validity: no forecast
  if (num(taf.validTimeFrom) !== null && t < num(taf.validTimeFrom)) return null;
  if (num(taf.validTimeTo) !== null && t >= num(taf.validTimeTo)) return null;
  let cur = null, coveredTo = -Infinity, becUncertain = false, lastReset = -Infinity;
  const bases = taf.fcsts.filter(isBase).sort((a, b) => a.timeFrom - b.timeFrom);
  for (const p of bases) {
    if (p.timeFrom > t) break;
    const to = num(p.timeTo);
    if (!cur || p.fcstChange !== "BECMG") {
      cur = fresh(p);
      if (!skyKnown(cur) && rawClearSky(taf, p)) cur.skyClear = true; // SKC/CAVOK only in the raw text
      coveredTo = to ?? Infinity;
      becUncertain = false;                 // a new full forecast replaces an unclear transition
      lastReset = p.timeFrom;
    } else {
      // A BECMG after a gap changes only what it lists: everything else is unknown, not carried over
      // (strictly after: the feed ends the group before exactly where the BECMG starts, which is no gap)
      if (p.timeFrom > coveredTo) cur = { clouds: [{ cover: "?", base: null }], visib: null, vertVis: null, wdir: null, wspd: null, wgst: null, wx: "" };
      const after = becmgResult(cur, p, taf);
      const end = becEnd(p, taf);
      if (end === null) { cur = worseOf(cur, after); becUncertain = true; }
      else cur = t >= end ? after : worseOf(cur, after);
      coveredTo = Math.max(coveredTo, to ?? Infinity);
    }
  }
  if (!cur) return null;
  if (t >= coveredTo) return null;        // a gap the forecast doesn't explain
  // An unreadable main group since the last full (FM/opening) forecast: unknown until the next one
  // (a BECMG after it would only change part of conditions nobody can read)
  if ((taf._badStarts || []).some((b) => b <= t && b > lastReset)) return null;
  cur.becUncertain = becUncertain;
  const ceil = ceilingOf(cur);
  const vis = parseVis(cur.visib);
  const sky = skyKnown(cur);
  return { ...cur, ceil, vis, sky, visQ: visQual(cur.visib), cat: category(ceil, vis, sky) };
}

// Worst TEMPO/PROB group that is in effect now or starts within
// TEMPO_LOOKAHEAD_HRS, if it is worse than the prevailing conditions
// at the time it starts. Ties go to the one that starts first.
// until (optional): look no further than this (a held TAF stops where the new one takes over)
function temporaryAhead(taf, now, until = Infinity) {
  const end = Math.min(now + TEMPO_LOOKAHEAD_HRS * 3600, num(taf.validTimeTo) ?? Infinity, until); // never past the TAF's end
  let worst = null;
  for (const p of taf.fcsts.filter(isTemp)) {
    if (p.timeTo <= now) continue;                                 // already over
    if (p.timeFrom > now && p.timeFrom >= end) continue;           // too far ahead
    // Checked at its start and at every main-forecast change while it lasts: the main
    // forecast can improve partway through, which makes the TEMPO the worse one then.
    const from = Math.max(p.timeFrom, now);
    let t = null, cat = null;
    for (const at of [from, ...changeTimes(taf, from, Math.min(p.timeTo, end))]) {
      if (at >= end && at > now) break;
      // Main forecast unknown (gap, unreadable group): the TEMPO judged on what it gives itself
      const prevailing = prevailingAt(taf, at) || { cat: "UNK", ceil: null, vis: null, sky: false };
      // A TEMPO that lists clouds replaces the clouds; only borrow the main
      // forecast's ceiling when the TEMPO says nothing about clouds.
      const hasSky = cloudsOf(p).length || (p.vertVis !== null && p.vertVis !== undefined) ||
        rawClearSky(taf, p);
      const ceil = hasSky ? ceilingOf(p) : prevailing.ceil;
      // Visibility left out: the main forecast's; given but unreadable: unknown
      const given = p.visib !== null && p.visib !== undefined && p.visib !== "";
      const vis = given ? parseVis(p.visib) : prevailing.vis;
      // Sky the TEMPO gives must itself be known (an OVC with no height isn't "no ceiling")
      const c = category(ceil, vis, hasSky ? skyKnown(p) || rawClearSky(taf, p) : prevailing.sky);
      // Warn from the first time it's worse; report the worst category in the period
      // The time shown is when the worst category (the one shown) first applies
      // Only restrictions (MVFR or worse) warn; against an unknown main forecast any restriction does
      if (c !== "UNK" && c !== "VFR" && RANK[c] > RANK[prevailing.cat] && (cat === null || RANK[c] > RANK[cat])) { t = at; cat = c; }
    }
    if (t === null) continue;
    if (!worst || RANK[cat] > RANK[worst.cat] || (RANK[cat] === RANK[worst.cat] && t < worst.t)) {
      worst = {
        cat,
        t,
        active: t <= now,
        type: groupTag(p, taf).trim(), // e.g. "TEMPO", "PROB30", "PROB30 TEMPO"
      };
    }
  }
  return worst;
}

// Times where the main forecast can change: each FM/BECMG start, and each
// BECMG transition end (an FM1530 shows as 3:30 PM, not the next hour).
function changeTimes(taf, from, to) {
  const times = [];
  for (const p of taf.fcsts.filter(isBase)) {
    times.push(p.timeFrom);
    if (num(p.timeTo) !== null) times.push(num(p.timeTo));            // a group ending with no next one: a gap starts
  }
  for (const b of taf._badStarts || []) times.push(b);                // an unreadable group starts: N/A
  for (const p of taf.fcsts.filter(isBase)) {
    if (p.fcstChange === "BECMG" && becEnd(p, taf) !== null) times.push(becEnd(p, taf));
  }
  return [...new Set(times)].filter((t) => t > from && t < to).sort((a, b) => a - b);
}

const speed = (p) => num(p && p.wspd) ?? 0;
const gustOf = (p) => num(p && p.wgst) ?? 0;

// A wind change worth its own timeline row: speed or peak wind changes by
// WIND_CHANGE_KT or more, or gusts begin.
function windShift(a, b) {
  const sa = num(a && a.wspd), sb = num(b && b.wspd);
  if ((sa === null) !== (sb === null)) return true;   // wind known on one side only: its own row
  if (sa === null) return false;                       // both unknown: no change can be read
  // Direction becoming known or unknown (VRB counts as known), when the wind matters
  const known = (x) => num(x && x.wdir) !== null || (x && x.wdir === "VRB");
  if (known(a) !== known(b) && speed(a) >= WIND_DIR_MIN_KT && speed(b) >= WIND_DIR_MIN_KT) return true;
  if (Math.abs(speed(b) - speed(a)) >= WIND_CHANGE_KT) return true;
  const peakA = Math.max(speed(a), gustOf(a)), peakB = Math.max(speed(b), gustOf(b));
  if (Math.abs(peakB - peakA) >= WIND_CHANGE_KT) return true;
  if (gustOf(b) > 0 && gustOf(a) === 0) return true;
  // To or from a variable wind (e.g. a BECMG wind shift in progress), when it matters
  if ((a && a.wdir === "VRB") !== (b && b.wdir === "VRB") &&
      speed(a) >= WIND_DIR_MIN_KT && speed(b) >= WIND_DIR_MIN_KT) return true;
  // Direction swing (e.g. a front: 180 -> 360), when both winds are strong enough to matter
  const da = num(a && a.wdir), db = num(b && b.wdir); // missing direction is never 000
  if (da !== null && db !== null &&
      speed(a) >= WIND_DIR_MIN_KT && speed(b) >= WIND_DIR_MIN_KT) {
    const diff = Math.abs((((db - da) % 360) + 540) % 360 - 180);
    if (diff >= WIND_DIR_CHANGE_DEG) return true;
  }
  return false;
}

// Next time after `from` that the category changes (or, with withWind, the wind).
function nextChange(taf, from, lastP, withWind) {
  const end = taf.validTimeTo || from + 30 * 3600;
  for (const t of changeTimes(taf, from, end)) {
    const p = prevailingAt(taf, t);
    if (!p && lastP.cat !== "UNK" && t < (taf.validTimeTo || Infinity)) return { t, cat: "UNK", p: { wspd: null, gap: true } };   // gap: N/A
    if (p && (p.cat !== lastP.cat || (withWind && windShift(lastP, p)))) return { t, cat: p.cat, p };
  }
  return null;
}

// Timeline rows: now, then the next changes (3 rows small, MEDIUM_ROWS medium).
// Small marks category changes only; medium also marks big wind changes.
// If the forecast changes less often, later rows step ahead 3 hours.
function timeline(taf, now, cur, count = 3, withWind = false) {
  const rows = [{ t: now, cat: cur.cat, now: true, p: cur }];
  const end = taf.validTimeTo || now + 30 * 3600;
  let last = rows[0];
  while (rows.length < count) {
    const ch = nextChange(taf, last.t, last.p, withWind);
    if (ch) {
      last = { t: ch.t, cat: ch.cat, now: false, p: ch.p };
    } else {
      const t = Math.floor(last.t / 3600) * 3600 + 3 * 3600;
      if (t >= end) break;
      const p = prevailingAt(taf, t);
      // No forecast for that time (gap): shown as N/A, not the previous conditions carried on
      last = { t, cat: p ? p.cat : "UNK", now: false, p: p || { wspd: null } };
    }
    rows.push(last);
  }
  return rows;
}

// When the TAF's forecast starts: now, or later if it isn't in effect yet.
const tafStart = (taf, now) => Math.max(now, taf.validTimeFrom || 0);

// First gust at or above GUST_ALERT_KT, now or within GUST_LOOKAHEAD_HRS,
// in the main forecast or in a TEMPO/PROB group.
function gustAhead(taf, now, until = Infinity) {
  const end = Math.min(now + GUST_LOOKAHEAD_HRS * 3600, num(taf.validTimeTo) ?? Infinity, until);
  const hits = [];
  const t0 = tafStart(taf, now);
  for (const t of t0 < end ? [t0, ...changeTimes(taf, t0, end)] : []) {
    const pw = prevailingAt(taf, t);
    const g = gustOf(pw);
    if (g >= GUST_ALERT_KT) hits.push({ t, g, wind: pw, tag: "" });
  }
  for (const p of taf.fcsts.filter(isTemp)) {
    if (p.timeTo <= now || p.timeFrom >= end) continue;
    // The TEMPO/PROB group's own wind (its direction may differ from the main forecast's)
    const gw = { ...p, ...groupWind(p) };                  // checked like every other wind
    if (gustOf(gw) >= GUST_ALERT_KT) hits.push({ t: Math.max(p.timeFrom, now, num(taf.validTimeFrom) || 0), g: gustOf(gw), wind: gw, tag: groupTag(p, taf) });
  }
  if (!hits.length) return null;
  hits.sort((a, b) => a.t - b.t || b.g - a.g);
  // The strongest one too, when it's at least 10 kt more than the first (e.g. G22 now, G45 tonight)
  const max = hits.reduce((m, h) => (h.g > m.g ? h : m), hits[0]);
  return { ...hits[0], active: hits[0].t <= now, max: max.g >= hits[0].g + 10 ? max : null };
}

// Significant weather in a weather string like "-TSRA BR", most serious first.
const HAZARDS = [
  { re: /FC/,            rank: 9, icon: "🌪️", code: "FC" },   // funnel cloud
  { re: /TS/,            rank: 8, icon: "⛈️", code: "TS" },   // thunderstorm (incl. VCTS)
  { re: /FZRA/,          rank: 7, icon: "🧊", code: "FZRA" }, // freezing rain
  { re: /FZDZ/,          rank: 7, icon: "🧊", code: "FZDZ" }, // freezing drizzle
  { re: /GR/,            rank: 7, icon: "🧊", code: "GR" },   // hail
  { re: /PL/,            rank: 6, icon: "🧊", code: "PL" },   // ice pellets
  { re: /\+[A-Z]*SN/,    rank: 6, icon: "❄️", code: "+SN" },  // heavy snow
  { re: /SN/,            rank: 5, icon: "❄️", code: "SN" },   // snow
  { re: /SQ/,            rank: 5, icon: "💨", code: "SQ" },   // squall
  { re: /FZFG/,          rank: 4, icon: "🧊", code: "FZFG" }, // freezing fog
];
// Every significant weather in the string, most serious first ("+SN" covers "SN").
function wxHazards(wx) {
  if (!wx) return [];
  const list = HAZARDS.filter((h) => h.re.test(wx));
  return list.some((h) => h.code === "+SN") ? list.filter((h) => h.code !== "SN") : list;
}

function groupTag(p, taf) {
  const pr = hasProb(p) ? num(p.probability) : num((String(p.fcstChange || "").match(/^PROB(\d{2})$/) || [])[1]);
  if (pr === null) return p.fcstChange === "TEMPO" ? "TEMPO " : isTemp(p) ? "PROB " : "";
  const g = taf && rawGroups(taf).find((x) => x.kind === "PROB" && Math.abs(x.s - p.timeFrom) < 60);
  return `PROB${pr}${g && /^PROB\d{2} TEMPO\b/.test(g.g) ? " TEMPO" : ""} `;
}
const whenText = (t, now) => (t <= now ? "now" : dayTimeText(t)); // "Thu 3 AM" when not today

// The raw TAF text split into its parts, with times in epoch seconds:
// [{ g: text, kind: "BASE" | "FM" | "BECMG" | "TEMPO" | "PROB", s: start, e: end }].
// The opening part and FM last until the next FM; BECMG lasts until the next FM
// (its change stays); TEMPO/PROB end at their stated time. Worked out once per TAF.
function rawGroups(taf) {
  if (taf._groups) return taf._groups;
  const raw = String(taf.rawTAF || "").replace(/\s+/g, " ");
  const from = taf.validTimeFrom, to = taf.validTimeTo || (from ? from + 30 * 3600 : null);
  if (!from || !raw) return (taf._groups = []);
  const base = new Date(from * 1000);
  const at = (dd, hh, mm = 0) => {   // day/hour in the TAF's month (or the next, at month end)
    if (dd < 1 || dd > 31 || hh > 24 || mm > 59) return NaN;       // impossible: the group is ignored
    // This month, or the next one (Date.UTC carries December into January of the next year)
    for (const mo of [base.getUTCMonth(), base.getUTCMonth() + 1]) {
      const days = new Date(Date.UTC(base.getUTCFullYear(), mo + 1, 0)).getUTCDate();
      if (dd > days) continue;                                     // no such day that month
      const t = Date.UTC(base.getUTCFullYear(), mo, dd, hh, mm) / 1000;
      if (t >= from - 2 * 86400) return t;
    }
    return NaN;
  };
  // "PROB30 TEMPO ..." is one group: rejoin a bare "PROB30" with the TEMPO after it
  const parts = raw.split(/ (?=FM\d{6}|BECMG |TEMPO |PROB\d{2} )/)
    .reduce((acc, g) => (acc.length && /^PROB\d{2}$/.test(acc[acc.length - 1]) ? (acc[acc.length - 1] += " " + g) : acc.push(g), acc), []);
  const groups = parts.map((g, i) => {
    let m, s = from, e = null, be = null;
    const kind = i === 0 ? "BASE" : (g.match(/^(FM|BECMG|TEMPO|PROB)/) || [, "BASE"])[1];
    if ((m = g.match(/^FM(\d{2})(\d{2})(\d{2})/))) s = at(+m[1], +m[2], +m[3]);
    else if (i > 0 && !(m = g.match(/\b(\d{2})(\d{2})\/(\d{2})(\d{2})\b/))) s = NaN;   // no readable time: ignored
    else if (i > 0) {
      s = at(+m[1], +m[2]);
      if (kind !== "BECMG") e = at(+m[3], +m[4]);
      else be = at(+m[3], +m[4]);       // BECMG: when the transition ends
    }
    return { g, kind, s, e, be };
  });
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].e !== null) continue;
    // The opening part, FM and BECMG groups (and wind shear in them) last until the next FM: a BECMG
    // that doesn't mention wind shear isn't taken to end it (the cautious reading)
    const next = groups.slice(i + 1).find((x) => x.kind === "FM" && x.s > groups[i].s);
    groups[i].e = next ? next.s : to;
  }
  return (taf._groups = groups.filter((x) => Number.isFinite(x.s) && Number.isFinite(x.e) && x.e > x.s));
}

// Times of the raw-TAF parts that contain wind shear (WSxxx/xxxxxKT): [{ s, e }].
function rawShearTimes(taf) {
  return rawGroups(taf).filter((x) => /\bWS\d{3}\/\d{5,6}KT/.test(x.g)).map(({ g, s, e }) => ({ s, e,
    tag: (g.match(/^PROB\d{2}/) || [""])[0] ? `${g.match(/^PROB\d{2}/)[0]} ` : /^TEMPO/.test(g) ? "TEMPO " : "" }));
}

// Every warning for now and the next TEMPO_LOOKAHEAD_HRS (gusts: GUST_LOOKAHEAD_HRS),
// most serious first; ties go to the soonest. One per kind.
// until (optional): only this TAF's warnings before then (a held TAF, up to where the new one takes
// over): every look-ahead below stops there, so nothing later can replace or add to them.
function collectWarnings(taf, now, obs, until = Infinity) {
  const end = Math.min(now + TEMPO_LOOKAHEAD_HRS * 3600, num(taf.validTimeTo) ?? Infinity, until);
  const list = [];
  const add = (key, rank, t, text, wind = null, g = null) => list.push({ key, rank, t, text, wind, g });

  // Weather observed right now
  for (const w of obsHazards(obs)) add(w.key, w.rank, now, w.text, w.wind);

  // Weather in the main forecast, and in TEMPO/PROB groups
  const t0 = tafStart(taf, now);
  for (const t of t0 < end ? [t0, ...changeTimes(taf, t0, end)] : []) {
    for (const h of wxHazards((prevailingAt(taf, t) || {}).wx)) add(h.code, h.rank, t, `${h.icon} ${h.code} ${whenText(t, now)}`);
  }
  for (const p of taf.fcsts.filter(isTemp)) {
    if (p.timeTo <= now || p.timeFrom >= end) continue;
    const t = Math.max(p.timeFrom, now, num(taf.validTimeFrom) || 0);   // never "now" before the TAF starts
    for (const h of wxHazards(p.wxString)) add(h.code, h.rank, t, `${h.icon} ${groupTag(p, taf)}${h.code} ${whenText(t, now)}`);
  }

  // Low-level wind shear (WS group), only while it's in effect within the window. From the decoded
  // groups (any wind shear height or speed present; the widget uses only whether one is there, not its
  // values) and from the raw TAF text (the feed may decode only some). Each warning's time is its
  // group's own start, clipped to the TAF's validity and the window: "now" only when it's already in
  // effect, never for one that starts later. Ended or out-of-window groups don't warn; one LLWS kept below.
  const vf = num(taf.validTimeFrom) ?? -Infinity, vt = num(taf.validTimeTo) ?? Infinity;
  const shearAt = (s, e) => {
    const from = Math.max(s, now, vf), to = Math.min(e ?? Infinity, vt, end);
    return Number.isFinite(from) && from < to ? from : null;
  };
  for (const p of taf.fcsts) {
    const has = (num(p.wshearHgt) !== null && num(p.wshearHgt) >= 0) || (num(p.wshearSpd) !== null && num(p.wshearSpd) >= 0);
    if (!has) continue;
    const t = shearAt(p.timeFrom, num(p.timeTo));
    if (t !== null) add("LLWS", 7, t, `🌀 ${groupTag(p, taf)}LLWS ${whenText(t, now)}`);
  }
  for (const g of rawShearTimes(taf)) {
    const t = shearAt(g.s, g.e);
    if (t !== null) add("LLWS", 7, t, `🌀 ${g.tag}LLWS ${whenText(t, now)}`);
  }

  // TEMPO/PROB worse category
  const temp = temporaryAhead(taf, now, until);
  if (temp) {
    const when = temp.active ? "" : ` ${dayTimeText(temp.t)}`;
    add("CAT", { LIFR: 6, IFR: 5, MVFR: 3 }[temp.cat] || 3, temp.t, `⚠️ ${temp.type} ${CAT[temp.cat].label}${when}`);
  }

  // Gusts: observed now (outranks a forecast gust at the same time), then forecast
  // 9: a forecast gust at least 10 kt above the observed one is its own warning (not hidden by it)
  const gust = gustAhead(taf, now, until);
  const obsG = Math.max(0, ...obsHazards(obs).filter((w) => w.key === "GUST").map((w) => w.g));
  if (gust) add(obsG && Math.max(gust.g, gust.max ? gust.max.g : 0) >= obsG + 10 ? "GUSTF" : "GUST", 2, gust.t, `💨 ${gust.tag}G${gust.g} ${gust.active ? "now" : "at " + dayTimeText(gust.t)}` +
    // The strongest one too (small: without "max", so it fits)
    (gust.max ? ` · ${typeof widgetSize === "function" && widgetSize() === "small" ? "" : "max "}G${gust.max.g} ${dayTimeText(gust.max.t)}` : ""), gust.wind,
    Math.max(gust.g, gust.max ? gust.max.g : 0));

  // Soonest of each kind, then most serious first
  const best = {};
  for (const w of list.sort((a, b) => a.t - b.t || b.rank - a.rank)) if (!best[w.key]) best[w.key] = w;
  return Object.values(best).sort((a, b) => b.rank - a.rank || a.t - b.t);
}

// Warnings with a held TAF: the saved TAF's worked out only up to when the new one starts (so a
// later, worse TEMPO or a stronger gust in the old TAF can't replace an earlier valid one, and none of
// the old TAF's gusts carry on past it), then the new TAF's; observed weather from the METAR either
// way. One per kind (the soonest), most serious first. A gust in the new TAF at least 10 kt stronger than
// the old TAF's is kept as its own warning, never hidden by the earlier one.
function warningsFor(taf, now, obs) {
  if (!taf._next || !(taf._newFrom > now)) return collectWarnings(taf, now, obs);
  const nf = taf._newFrom;
  const before = collectWarnings(taf, now, obs, nf).filter((w) => w.t < nf);
  const oldG = Math.max(0, ...before.filter((w) => w.key === "GUST" || w.key === "GUSTF").map((w) => w.g || 0));
  const after = collectWarnings(taf._next, now, obs).map((w) =>
    (w.key === "GUST" || w.key === "GUSTF") && w.t >= nf && oldG && (w.g || 0) >= oldG + 10 ? { ...w, key: "GUSTN" } : w);
  const all = [...before, ...after];
  const best = {};
  for (const w of all.sort((a, b) => a.t - b.t || b.rank - a.rank)) if (!best[w.key]) best[w.key] = w;
  return Object.values(best).sort((a, b) => b.rank - a.rank || a.t - b.t);
}

// Warnings from the METAR alone (used when there's no TAF): observed weather and gusts.
function observedWarnings(obs) {
  return obsHazards(obs).map((w) => ({ ...w, t: 0 })).sort((a, b) => b.rank - a.rank);
}
// Observed weather and gusts, each naming where it was seen: this airport (no name), the backup
// ("(AMA)"), or this airport's own incomplete report when the backup gave the category ("at TDW")
function obsHazards(obs) {
  if (!obs) return [];
  const out = [];
  const from = (src) => (src && src !== STATION ? ` (${shortId(src)})` : "");
  const one = (wx, wind, tag) => {
    for (const h of wxHazards(wx)) out.push({ key: h.code, rank: h.rank + 0.5, text: `${h.icon} ${h.code} now${tag}`, wind: null });
    const g = gustOf(wind);
    if (g >= GUST_ALERT_KT) out.push({ key: "GUST", rank: 2.5, g, text: `💨 G${g} observed${tag}`, wind });
  };
  one(obs.wx, obs, from(obs.source));
  if (obs.ownWind) one(obs.ownWx, obs.ownWind, ` at ${LABEL}`);
  // One per kind: the airport's own report first
  const seen = new Set();
  return out.reverse().filter((w) => (seen.has(w.key) ? false : seen.add(w.key)));
}

// ---------- Text ----------
function ceilText(p) {
  // Sky not reported: don't claim SKC
  if (p.ceil === null && !skyKnown(p)) return "—";
  if (p.ceil === null) {
    const few = layers(p).find((c) => c && num(c.base) !== null);
    if (few) return `${few.cover}${String(Math.round(num(few.base) / 100)).padStart(3, "0")}`;
    return "SKC";
  }
  // The ceiling layer itself (heights compared as numbers); VV only when the ceiling is the vertical visibility
  const layer = layers(p).find((c) => c && ["BKN", "OVC", "OVX", "VV"].includes(c.cover) && num(c.base) === p.ceil);
  const cover = layer ? layer.cover : num(p.vertVis) === p.ceil ? "VV" : "BKN";
  return `${cover}${String(Math.round(p.ceil / 100)).padStart(3, "0")}`;
}

// q: ">" or "<" as reported (see visQual): kept, e.g. "<1/2", ">6"
function visText(v, q = "") {
  if (v === null) return "—";
  // The stated value back (without VIS_EPS), with its ">" / "<"
  const stated = (x) => Math.round(x * 10000) / 10000;
  if (q === "<") return `<${visText(stated(v + VIS_EPS))}`;
  if (q === ">" && stated(v - VIS_EPS) < 6) return `>${visText(stated(v - VIS_EPS))}`;
  if (v > 6) return "6+";
  if (v > 0 && v < 0.25) return "<1/4";
  if (Number.isInteger(v)) return String(v);
  // Show fractions the way a TAF writes them: 1/4, 1/2, 3/4, 1 1/2 ...
  const whole = Math.floor(v);
  const q4 = Math.round((v - whole) * 4) / 4;
  const frac = Math.abs(v - whole - q4) < 0.02 ? { 0.25: "1/4", 0.5: "1/2", 0.75: "3/4" }[q4] : null;   // exact quarters only
  if (frac) return whole ? `${whole} ${frac}` : frac;
  return String(Math.round(v * 100) / 100);
}

function windText(p) {
  const spd = num(p && p.wspd);
  if (p && p.windBad) return "?";                     // reported but invalid
  if (spd === null || spd < 0) return "—";          // not reported: never "Calm"
  const gst = num(p.wgst) ?? 0;
  if (spd === 0 && gst === 0) return "Calm";
  const d = num(p.wdir);
  // VRB only when reported; "~" after the direction = worked out for a BECMG change in progress
  // (VRB~: the direction swings; 180~: the speed or gust is the worse of before and after)
  const est = p.wdirEst || p.windEst ? "~" : "";
  const dir = (p.wdir === "VRB" ? "VRB" : d === null || d < 0 || d > 360 ? "---" : String(d).padStart(3, "0")) + est;
  return `${dir}@${spd}${gst > 0 ? "G" + gst : ""}`;
}

// "6 PM" if today, else "Mon 6 PM"
function dayTimeText(epoch) {
  const d = new Date(epoch * 1000);
  if (d.toDateString() === new Date().toDateString()) return timeText(epoch);
  const df = new DateFormatter();
  df.dateFormat = "EEE";
  return `${df.string(d)} ${timeText(epoch)}`;
}

function timeText(epoch) {
  const d = new Date(epoch * 1000);
  const df = new DateFormatter();
  df.dateFormat = d.getMinutes() ? "h:mm a" : "h a";
  return df.string(d);
}

// True between sunrise and sunset (sun's center above -0.833°, the standard
// sunrise/sunset definition). Accurate to a minute or two, plenty for an icon.
function sunIsUp(date, lat, lon) {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5; // days since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) * 15 * rad;
  const ha = gmst + lon * rad - ra;
  const alt = Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha));
  return alt / rad > -0.833;
}

function headerIcon(cat) {
  // Sun position: this airport's, else (icon only) the TAF station's, else TDW's
  // Each position used only whole (both numbers valid, in range, not 0,0): never one airport's latitude
  // with another's longitude
  const alt = typeof ICON_POS !== "undefined" && ICON_POS && posValid(ICON_POS.lat, ICON_POS.lon) ? ICON_POS : TDW;
  const pos = posValid(SITE.lat, SITE.lon) ? SITE : alt;
  const lat = num(pos.lat), lon = num(pos.lon);
  if (!sunIsUp(new Date(), lat, lon) && NIGHT_ICON[cat]) return NIGHT_ICON[cat];
  return ICON[cat];
}

// ---------- Widget ----------
function addLine(w, str, font, color) {
  const t = w.addText(str);
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.75;
  return t;
}

// One timeline row. On the "Now" row, if the latest METAR's category differs
// from what the TAF forecast for now, a small "fcst MVFR" shows before it.
function addTimelineRow(stack, row, withWind) {
  const r = stack.addStack();
  r.layoutHorizontally();
  r.centerAlignContent();
  r.setPadding(withWind ? 3 : 2, 7, withWind ? 3 : 2, 7);
  r.cornerRadius = 7;
  r.backgroundColor = row.now ? ROW_NOW : ROW_LATER;
  addLine(r, `${DOT[row.cat]} ${row.now ? "Now" : dayTimeText(row.t)}${row.fromNext ? " new" : ""}`, Font.semiboldSystemFont(10), WHITE);
  r.addSpacer();
  if (row.fcst) {
    addLine(r, `fcst ${CAT[row.fcst].label}`, Font.systemFont(9), RANK[row.cat] > RANK[row.fcst] ? WARN : FAINT);
    r.addSpacer(4);
  }
  if (withWind) {
    addLine(r, windText(row.p), Font.semiboldSystemFont(10), windColor(row.p, SOFT));
    const catBox = r.addStack();
    catBox.size = new Size(40, 0);
    catBox.addSpacer();
    addLine(catBox, CAT[row.cat].label, Font.heavySystemFont(11), WHITE);
  } else {
    addLine(r, CAT[row.cat].label, Font.heavySystemFont(11), WHITE);
  }
}

// Timeline rows from the TAF, with the "Now" row taken from the METAR if there is one.
// cur = the forecast at tafStart. If the TAF hasn't started yet, its rows begin at
// its start time (not labeled "Now"), after a "Now" row from the METAR if there is one.
function rowsFor(taf, now, cur, obs, count, withWind) {
  // A saved TAF held until a newer one starts: its rows up to then, the new TAF's after
  if (taf._next && taf._newFrom > now) {
    const nf = taf._newFrom, next = taf._next;
    const { _next, ...held } = taf;
    const before = rowsFor(held, now, cur, obs, count, withWind).filter((r) => r.t < nf);
    const nc = prevailingAt(next, nf);
    if (!nc || before.length >= count) return before.slice(0, count);
    const after = timeline(next, nf, nc, count - before.length, withWind).map((r) => ({ ...r, now: false, fromNext: true }));
    return [...before, ...after];
  }
  const start = tafStart(taf, now);
  if (start > now) {
    const later = timeline(taf, start, cur, obs ? count - 1 : count, withWind);
    later[0] = { ...later[0], now: false };
    return obs ? [{ t: now, cat: obs.cat, now: true, p: obs, fcst: null }, ...later] : later;
  }
  const rows = timeline(taf, now, cur, count, withWind);
  if (obs) rows[0] = { ...rows[0], cat: obs.cat, p: obs, fcst: obs.cat !== cur.cat ? cur.cat : null };
  return rows;
}


const windColor = (p, normal) => (gustOf(p) >= GUST_ALERT_KT ? WARN : normal);

function issuedText(taf) {
  const issued = taf.issueTime ? new Date(taf.issueTime) : null;
  if (!issued || isNaN(issued)) return "--";
  const df = new DateFormatter();
  df.useShortTimeStyle();
  return df.string(issued);
}

// Up to `max` warning lines, most serious first. If there are more, the last line
// says how many more (e.g. "⛈️ TS 3 PM · +2 more"). Returns how many were shown.
// minScale: how far a long line may shrink before it's cut (small widget: further, so the
// "+N more" count at the end stays visible)
function addWarningLines(stack, warnings, max, minScale = 0.75) {
  const shown = warnings.slice(0, max);
  const more = warnings.length - shown.length;
  shown.forEach((w, i) => {
    if (i > 0) stack.addSpacer(1);
    const last = i === shown.length - 1 && more > 0;
    const t = addLine(stack, last ? `${w.text} · +${more} more` : w.text, Font.semiboldSystemFont(10), WARN);
    t.minimumScaleFactor = minScale;
  });
  return shown.length;
}

// METAR report time, e.g. "METAR 11:31 PM", with the reporting airport when it's
// a backup ("AMA METAR 11:31 PM"). Orange when over METAR_OLD_MINUTES old at the
// last refresh, or "⚠️ No recent METAR" when there isn't one.
// split: another airport's report on two lines, broken after "METAR" ("⚠️ AMA est. METAR" /
// "9:53 PM (59m, 6 nm)"), the same in TDW TAF and TDW Runway medium. Unknown distance: "dist?".
// short (small widgets): "⚠️ AMA 10:53 PM (7m, 6 nm)" / "METAR 10:53 PM (7m)", as TDW Runway small.
function addMetarAge(stack, obs, size = 9, minScale = 0.75, split = false, short = false) {
  if (!obs || !obs.time) {
    const why = missingWhy("metar");   // the service had no recent report, or couldn't be reached
    return addLine(stack, why ? `⚠️ METAR not received · ${why}` : "⚠️ No recent METAR", Font.semiboldSystemFont(size), WARN);
  }
  const ageM = Math.max(0, Math.round((Date.now() - obs.time.getTime()) / 60000));
  const old = ageM > METAR_OLD_MINUTES;
  const other = obs.source && obs.source !== STATION;
  const src = other ? `${shortId(obs.source)} ` : "";
  // Another airport's report: its distance from this one, when both positions are known
  const nm = other && posValid(obs.lat, obs.lon) && posValid(SITE.lat, SITE.lon)
    ? Math.round(distNm({ lat: num(SITE.lat), lon: num(SITE.lon) }, { lat: num(obs.lat), lon: num(obs.lon) })) : null;
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const age = ageM < 60 ? `${ageM}m` : `${Math.floor(ageM / 60)}h${ageM % 60 ? ageM % 60 : ""}`;
  const t = addLine(stack, short ? `${old || other ? "⚠️ " : ""}${other ? `${shortId(obs.source)} ` : "METAR "}${df.string(obs.time)} (${age}${other ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})`
    : `${old || other ? "⚠️ " : ""}${other ? `${shortId(obs.source)} est. ` : ""}METAR${split && other ? "\n" : " "}${df.string(obs.time)} (${age}${other ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})`,
    Font.systemFont(size), old || other ? WARN : FAINT);
  if (split && other) t.lineLimit = 2;
  t.minimumScaleFactor = minScale;   // small: shrinks further rather than cut off the age at the end
  return t;                          // the caller may allow a second line
}

// "Issued 5:20 PM · KAMA", or "⚠️ Cached 5:20 PM · KAMA" when offline.
function addIssuedLine(stack, taf, stale) {
  // "AMA TAF 5:38 PM" (airport named when it's not this one), "⚠️ Cached AMA TAF 5:38 PM" when offline
  const src = taf._source && taf._source !== STATION ? `${shortId(taf._source)} ` : "";
  const nx = taf._next && taf._next._source && taf._next._source !== taf._source ? `${shortId(taf._next._source)} ` : "";
  const next = !stale && taf._newFrom ? ` · new ${nx}${timeText(taf._newFrom)}` : "";
  const until = !next && num(taf.validTimeTo) ? ` · to ${dayTimeText(taf.validTimeTo)}` : "";
  addLine(stack, `${stale ? "⚠️ Cached " : taf._held ? "Saved " : ""}${src}TAF ${issuedText(taf)}${next}${until} ${zoneText()}`,
    Font.systemFont(9), stale ? WARN : FAINT);
}

// Time zone the widget's times are in (the phone's), e.g. "CST"
function zoneText() { const df = new DateFormatter(); df.dateFormat = "zzz"; return df.string(new Date()); }
// "180T@15kt": the TAF/METAR wind is TRUE, in knots (the compact timeline rows leave these off)
const windLabel = (p) => { const t = windText(p); return /^\d{3}@/.test(t) ? t.replace(/^(\d{3})@/, "$1T@") + "kt" : /@/.test(t) ? `${t}kt` : t; };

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

// ---------- Profile ----------
// Standard-atmosphere helpers (troposphere, ISA): aircraft-neutral aviation math.
// Altitude words used here:
// - indicated altitude: what the altimeter shows with the local setting (≈ feet MSL in a
//   standard atmosphere); the profile and cruise altitudes you type are indicated altitudes
// - pressure altitude (PA): indicated altitude with 29.92 inHg set; flight levels are PA / 100;
//   the AFM climb table is by PA
// - true (geometric) altitude: the real height above sea level, what terrain is measured in;
//   it differs from indicated altitude when the temperature isn't standard
// - geopotential height: what the weather model gives for its pressure levels (within about
//   0.3% of geometric height below 25,000 ft; used as feet MSL)
// - cabin pressure altitude: in an unpressurized aircraft, the outside pressure altitude
// Standard temperature at a pressure altitude, °C
function isaTempC(paFt) { return 15 - (1.98 * paFt) / 1000; }
// Pressure altitude minus indicated altitude (ft) for an altimeter setting in hPa (standard-
// atmosphere formula: 30.42 inHg ≈ -460 ft). null when missing or outside 850-1100 hPa.
function paOffsetFt(altimHpa) {
  const a = typeof altimHpa === "number" ? altimHpa : Number(altimHpa);
  if (altimHpa === null || altimHpa === undefined || !Number.isFinite(a) || a < 850 || a > 1100) return null;
  return 145366.45 * (1 - Math.pow(a / 1013.25, 0.190284));
}
// True altitude estimate for terrain comparisons: colder than standard, the aircraft is lower
// than indicated (simple ICAO cold-temperature form: height above the altimeter station × ISA
// deviation / absolute standard temperature). Warmer than standard: no credit (indicated kept).
function coldTrueAltFt(indFt, stationFt, oatC, paFt) {
  if (oatC === null || oatC === undefined || !Number.isFinite(oatC)) return indFt;
  const dev = oatC - isaTempC(paFt);
  if (dev >= 0) return indFt;
  return indFt + (Math.max(0, indFt - stationFt) * dev) / (273.15 + isaTempC(paFt));
}
// True airspeed (kt) from calibrated airspeed at a pressure altitude and outside temperature
// (density ratio from pressure and actual temperature; compressibility ignored, < 1 kt here)
function casToTasKt(casKt, paFt, oatC) {
  const pr = Math.pow(1 - 6.87559e-6 * paFt, 5.2559);
  const t = (Number.isFinite(oatC) ? oatC : isaTempC(paFt)) + 273.15;
  return casKt / Math.sqrt(pr / (t / 288.15));
}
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
  const env0 = [], gi = [];
  const lineAt = (i, s) => env0[i] - gi[i] * (s - fl[i].s);
  fl.forEach((f, i) => {
    let h = f.ft;
    for (let j = 0; j < i; j++) h = Math.max(h, lineAt(j, f.s));
    env0.push(h);
    const d = D - f.s, need = d > 1e-9 ? (Math.min(top, h) - e1) / d : 0;
    gi.push(Math.max(g, need));
  });
  const floorAt = (s) => {
    let lo = -Infinity;
    for (let i = 0; i < fl.length && fl[i].s <= s + 1e-9; i++) lo = Math.max(lo, lineAt(i, s));
    return lo;
  };
  {
    let s = D, a = e1, tau = 0;
    while (a < top - 1e-6 && s > 0) {
      const gs = step(dc.tas, env(s, tGuess(s), a), s);
      // A step ends exactly on the next floor point (none skipped, none cut between two points)
      let nxt = -Infinity;
      for (const f of fl) if (f.s < s - 1e-6) nxt = f.s;
      let dt = Math.min(FP_DT_MIN, (top - a) / dc.fpm);
      if (nxt > -Infinity && gs > 0) dt = Math.min(dt, ((s - nxt) * 60) / gs);
      const ds = (gs * dt) / 60;
      s -= ds; tau += dt;
      let an = a + dc.fpm * dt;
      // Every floor point this step passed over counts too (descending, the aircraft is at least that
      // high before it), so a step never skips a ridge
      let need = floorAt(s);
      for (let i = 0; i < fl.length; i++) if (fl[i].s >= s - 1e-9 && fl[i].s <= s + ds + 1e-9) need = Math.max(need, env0[i]);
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

// ---------- Downloads ----------
const SOURCES = {};          // name -> "live" | "reused" (recent saved copy, not downloaded) | "cached" (download failed) | "failed"
const SOURCE_AGE = {};       // name -> age (ms) of the saved copy used
function cachePath(name) {
  const fm = FileManager.local();
  const dir = fm.joinPath(fm.documentsDirectory(), "route-cache");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* optional */ }
  return fm.joinPath(dir, `${name}.json`);
}
// A download with a saved copy: live if it answers and passes the check, else the saved copy
// (up to maxH hours old, marked cached), else null
// freshH: a saved copy this new is used without downloading again (data that only changes every
// few hours: guidance, airport positions), so refreshes don't spend the run's time on it
async function withCache(name, key, maxH, load, ok, freshH = 0) {
  const fm = FileManager.local();
  const path = cachePath(name);
  if (freshH > 0) {
    const c0 = readJson(fm, path), a0 = c0 ? Date.now() - num(c0.t) : NaN;
    // A recent saved copy reused (guidance runs, airport positions): "reused", never "live"
    if (c0 && c0.key === key && a0 >= 0 && a0 < freshH * 3600000 && ok(c0.d)) { if (!RUN_DONE) { SOURCES[name] = "reused"; SOURCE_AGE[name] = a0; } return c0.d; }
  }
  const started = Date.now();
  try {
    const d = await load();
    if (ok(d)) {
      // Saved unless the run has finished, or another run (widget and app at once) saved a newer copy
      // since this download started
      if (!RUN_DONE) { const cur = readJson(fm, path); if (!(cur && num(cur.t) > started)) writeJson(fm, path, { key, t: Date.now(), d }); }
      if (!RUN_DONE) SOURCES[name] = "live";
      return d;
    }
  } catch (e) { console.log(`${name}: ${e}`); }
  const c = readJson(fm, path);
  const age = c ? Date.now() - num(c.t) : NaN;
  if (c && c.key === key && age >= 0 && age < maxH * 3600000 && ok(c.d)) { if (!RUN_DONE) { SOURCES[name] = "cached"; SOURCE_AGE[name] = age; } return c.d; }
  if (!RUN_DONE) SOURCES[name] = "failed";
  return null;
}
// Open-Meteo's free service allows 10,000 calls a day, 5,000 an hour and 600 a minute, shared by every
// device on the same connection, and weighs each request (each location, and each 10 variables,
// counts). After it answers HTTP 429 (limit reached), nothing more is asked of it for a while (by the
// limit hit: see getJSON; owner, 10 Dec 2026): saved copies are used, and the widget says the limit was reached and when it
// asks again. OM_LIMIT: { until, reason } while backing off.
const OM_BLOCK_MIN = 60;
let OM_LIMIT = null;
const omFile = () => cachePath("openmeteo-limit");
function omBlocked() {
  const b = readJson(FileManager.local(), omFile()), u = b ? num(b.until) : null;
  // A time further ahead than the back-off itself (clock changed) is not trusted
  return u !== null && u > Date.now() && u <= Date.now() + 25 * 3600000 ? { until: u, reason: String(b.reason || "") } : null;
}
// "daily", "hourly", "per-minute" from Open-Meteo's own reason, else ""
const omKind = (r) => (/daily/i.test(r) ? "daily" : /hourly/i.test(r) ? "hourly" : /minut/i.test(r) ? "per-minute" : "");

// tmo: a shorter limit for this request (seconds), for downloads done one after another
async function getJSON(url, tmo) {
  if (!NET_OK()) throw new Error("no time");
  const om = /^https:\/\/api\.open-meteo\.com\//.test(url);
  if (om) { const b = omBlocked(); if (b) { OM_LIMIT = b; throw new Error("Open-Meteo limit reached: not asked"); } }
  const req = new Request(url);
  req.timeoutInterval = tmo ? Math.min(tmo, NET_TIMEOUT()) : NET_TIMEOUT();
  // aviationweather.gov asks for a custom user agent (requests without one can be filtered out)
  req.headers = { "User-Agent": "TDW Widgets (Scriptable; personal use)" };
  // "Nothing to report" can come back empty (no list at all): that's an answer, an empty list
  const text = await req.loadString();
  const code = req.response && num(req.response.statusCode);
  if (om && code === 429) {
    let reason = "";
    try { const j = JSON.parse(text); reason = String((j && j.reason) || "").slice(0, 120); } catch (e) { /* no reason given */ }
    // How long, by the limit hit (owner, 10 Dec 2026): per-minute 2 min, hourly 60 min, daily until the
    // daily count resets (0:00 UTC), unknown 60 min
    const kind = omKind(reason), now = Date.now(), d = new Date(now);
    const until = kind === "per-minute" ? now + 2 * 60000 : kind === "daily"
      ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) : now + OM_BLOCK_MIN * 60000;
    OM_LIMIT = { until, reason };
    if (!RUN_DONE) writeJson(FileManager.local(), omFile(), { ...OM_LIMIT, t: Date.now() });
    throw new Error(`HTTP 429${reason ? ` (${reason})` : ""}`);
  }
  if (code !== null && code >= 400) throw new Error(`HTTP ${code}`);
  if (!String(text || "").trim()) return [];
  return JSON.parse(text);
}

// Terrain along the route (Open-Meteo elevation, 90 m model, meters): feet MSL
// Asked for 100 points at a time (Open-Meteo's elevation API takes a list per request), all requests
// at once. A point it doesn't return stays null (unknown), never 0. A request that fails leaves only
// its own points unknown: the others are kept (used for this run, not saved), and a complete saved
// copy is preferred when there is one. name: the cache ("terrain" = the route line, as in #104, so
// its saved copies are still used; "terrain-side" = the corridor samples).
// Terrain doesn't change: a complete saved copy for the same route and points is always used without
// asking again (one file per route, so several Route widgets don't replace each other's).
const keyHash = (k) => { let h = 5381; for (let i = 0; i < k.length; i++) h = ((h * 33) ^ k.charCodeAt(i)) >>> 0; return h.toString(36); };
async function loadTerrain(pts, key, base = "terrain") {
  let partial = null;
  const name = `${base}-${keyHash(key)}`;
  const d = await withCache(name, key, 24 * 365, async () => {
    const chunks = [];
    for (let i = 0; i < pts.length; i += 100) chunks.push(pts.slice(i, i + 100));
    const res = await Promise.all(chunks.map((c) => getJSON(`https://api.open-meteo.com/v1/elevation?latitude=${c.map((p) => p.lat.toFixed(4)).join(",")}&longitude=${c.map((p) => p.lon.toFixed(4)).join(",")}`)
      .then((j) => (j && Array.isArray(j.elevation) ? j.elevation : null), (e) => { console.log(`${name}: ${e}`); return null; })));
    const out = [];
    res.forEach((e, ci) => chunks[ci].forEach((_, k) => { const m = e ? num(e[k]) : null; out.push(m === null || m < -460 || m > 9000 ? null : Math.round(m * 3.28084)); }));
    if (res.some((e) => e === null)) { partial = out; throw new Error(`${res.filter((e) => e === null).length} of ${res.length} requests failed`); }
    return out;
  }, (a) => Array.isArray(a) && a.length === pts.length && a.some((v) => v !== null), 24 * 365);
  if (base !== "terrain" && !RUN_DONE) delete SOURCES[name];   // side samples: unknown ones are counted, not listed
  if (d) return d;
  // Nothing saved for this route: the points that did come in (the unknown ones are counted and said)
  if (partial && partial.some((v) => v !== null)) { if (!RUN_DONE) delete SOURCES[name]; return partial; }
  return null;
}

// Model forecast at points along the route: pressure-level temperature, cloud, height and wind
async function loadModel(pts, hours, key) {
  const vars = [];
  for (const L of LEVELS) for (const v of ["temperature", "cloud_cover", "geopotential_height", "wind_speed", "wind_direction"]) vars.push(`${v}_${L}hPa`);
  vars.push("freezing_level_height");
  const lat = pts.map((p) => p.lat.toFixed(3)).join(","), lon = pts.map((p) => p.lon.toFixed(3)).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${vars.join(",")}` +
    `&wind_speed_unit=kn&timeformat=unixtime&past_hours=1&forecast_hours=${hours}`;
  // A saved copy under an hour old for the same route, points and departure hour is used without
  // asking again (owner, 10 Dec 2026): the model updates hourly, and this halves the calls
  return withCache("model", key, ROUTE_CACHE_HOURS, async () => {
    const d = await getJSON(url);
    return Array.isArray(d) ? d : d && d.hourly ? [d] : null;
  }, (a) => Array.isArray(a) && a.length === pts.length && a.every((x) => x && x.hourly && Array.isArray(x.hourly.time) && x.hourly.time.length > 0), 1);
}

// G-AIRMETs (icing, turbulence, IFR, mountain obscuration). The feed gives the current snapshot by
// default; later snapshots (every 3 h, up to 12 h after issuance) are asked for with fore=3, 6 ...
// only as far as the flight needs. A later snapshot counts only when the answer really is for that
// time (an answer for another time, e.g. the setting ignored, is never used as if it were).
// Kept: areas near the route (saves memory and storage). end = the last snapshot time covered.
async function loadGairmets(key, pts, arrMs) {
  const kinds = ["ice", "turb-hi", "turb-lo", "ifr", "mtn_obs"];
  const la = pts.map((p) => p.lat), lo = pts.map((p) => p.lon);
  const B = [Math.min(...la) - 1.5, Math.max(...la) + 1.5, Math.min(...lo) - 2, Math.max(...lo) + 2];
  const near = (g) => {
    const c = g && Array.isArray(g.coords) ? g.coords.map((x) => ({ la: num(x.lat), lo: num(x.lon) })).filter((x) => x.la !== null && x.lo !== null) : [];
    if (!c.length) return false;
    const a = Math.min(...c.map((x) => x.la)), b = Math.max(...c.map((x) => x.la)), d = Math.min(...c.map((x) => x.lo)), e = Math.max(...c.map((x) => x.lo));
    return a <= B[1] && b >= B[0] && d <= B[3] && e >= B[2];       // its box overlaps the route's
  };
  const one = (h, fore, T) => withCache(`gairmet-${h}${fore ? `-f${fore}` : ""}`, `${key}${fore ? `-${T}` : ""}`, ROUTE_CACHE_HOURS, async () => {
    const d = await getJSON(`https://aviationweather.gov/api/data/gairmet?format=json&hazard=${h}${fore ? `&fore=${fore}` : ""}`);
    if (!Array.isArray(d)) return null;
    const vts = d.map((x) => Date.parse(x && x.validTime)).filter(Number.isFinite);
    // Snapshot 0's time: validTime minus the forecast hour when given, else the earliest time
    const f0 = d.map((x) => { const v = Date.parse(x && x.validTime), f = num(x && (x.forecast ?? x.forecastHour)); return Number.isFinite(v) && f !== null ? v - f * 3600000 : null; }).filter((v) => v !== null);
    return { list: d.filter(near), times: [...new Set(vts)], base: f0.length ? Math.min(...f0) : vts.length ? Math.min(...vts) : null };
  }, (x) => !!x && Array.isArray(x.list) && Array.isArray(x.times), FRESH_H.gairmet);
  // Coverage is tracked for each hazard (review, Dec 2026): one hazard's answer for a time never
  // counts for another's. An answer is, for a snapshot time T: "time" (areas valid at T), "empty"
  // (an empty list), "wrong" (areas, none valid at T: e.g. the fore setting ignored) or "failed".
  const HZ = { ice: "ICE", "turb-hi": "TURB-HI", "turb-lo": "TURB-LO", ifr: "IFR", mtn_obs: "MT_OBSC" };
  const stateAt = (x, T) => (x === null ? "failed" : !x.times.length ? "empty" : x.times.some((t) => Math.abs(t - T) < 5 * 60000) ? "time" : "wrong");
  const cur = await Promise.all(kinds.map((h) => one(h, 0)));
  const list = cur.filter(Boolean).flatMap((x) => x.list);
  const all = cur.filter(Boolean).flatMap((x) => x.times);
  const bases = cur.filter((x) => x && x.base !== null).map((x) => x.base);
  const partial = cur.some((x) => x === null);
  // snaps: for each hazard, the snapshot times answered for it (an empty answer counts: none then)
  const snaps = {};
  if (!all.length) { kinds.forEach((h) => { snaps[HZ[h]] = []; }); return { list, partial, end: null, snaps, states: {} }; }
  const base = bases.length ? Math.min(...bases) : Math.min(...all);
  kinds.forEach((h, i) => { const x = cur[i]; snaps[HZ[h]] = x === null ? [] : [...new Set([base, ...x.times])].sort((p, q) => p - q); });
  // end: the last time every hazard is covered to (the least covered hazard decides)
  const lastOf = (h) => { const t = snaps[HZ[h]]; return t.length ? t[t.length - 1] : null; };
  const endNow = () => { const e = kinds.map(lastOf); return e.some((t) => t === null) ? base : Math.min(...e); };
  let end = endNow();
  const states = {};
  for (const f of [3, 6, 9, 12]) {
    if (end + 90 * 60000 >= arrMs || remainingS() < 8) break;      // covered, or no time left
    const T = base + f * 3600000;
    if (T <= end) continue;
    const got = await Promise.all(kinds.map((h) => one(h, f, T)));
    const st = got.map((x) => stateAt(x, T));
    states[f] = Object.fromEntries(kinds.map((h, i) => [HZ[h], st[i]]));
    // An empty answer is trusted only when another hazard's answer in the same round shows the feed
    // answered for T (an empty list carries no time of its own)
    const timed = st.includes("time");
    let allCovered = true;
    kinds.forEach((h, i) => {
      const ok = st[i] === "time" || (st[i] === "empty" && timed);
      if (!ok) { allCovered = false; return; }
      if (lastOf(h) !== null && lastOf(h) < T - 3.5 * 3600000) { allCovered = false; return; }   // a gap before: not continuous
      snaps[HZ[h]].push(T);
      list.push(...got[i].list.filter((g) => Math.abs(Date.parse(g.validTime) - T) < 5 * 60000));
    });
    end = endNow();
    if (!allCovered) break;                                       // incomplete for some hazard: stop here
  }
  return { list, partial, end, snaps, states };
}
// Domestic SIGMETs (convective, severe icing and turbulence ...)
async function loadSigmets() {
  return withCache("sigmet", "all", ROUTE_CACHE_HOURS, () => getJSON("https://aviationweather.gov/api/data/airsigmet?format=json&type=sigmet"), Array.isArray, FRESH_H.sigmet);
}
// Center Weather Advisories (short-notice warnings from the ARTCCs)
async function loadCwas() {
  return withCache("cwa", "all", ROUTE_CACHE_HOURS, () => getJSON("https://aviationweather.gov/api/data/cwa?format=json"), Array.isArray, FRESH_H.cwa);
}
// PIREPs (last 2 h) around a few stations along the route: the feed searches by station and distance.
// Reports kept: icing or turbulence, with a position and altitude, within the corridor.
const SEV_TEXT = { 0.5: "TRC", 1: "LGT", 1.5: "LGT-MOD", 2: "MOD", 2.5: "MOD-SEV", 3: "SEV", 4: "EXTM" };
function sevOf(v) {
  const u = String(v || "").toUpperCase();
  return /EXTM/.test(u) ? 4 : /MOD-SEV/.test(u) ? 2.5 : /SEV|HVY/.test(u) ? 3 : /LGT-MOD/.test(u) ? 1.5 : /MOD/.test(u) ? 2 : /LGT/.test(u) ? 1 : /TRC/.test(u) ? 0.5 : 0;
}
function pirepOf(p) {
  if (!p || typeof p !== "object") return null;
  const g = p.geometry && Array.isArray(p.geometry.coordinates) ? p.geometry.coordinates : null;
  const lat = num(p.lat) ?? (g ? num(g[1]) : null), lon = num(p.lon) ?? (g ? num(g[0]) : null);
  // Altitude in hundreds of feet: the field, else the report's own /FL080 (a 0 or blank field is
  // treated as not given); none at all: not used (never drawn at the surface by mistake)
  const raw = String(p.rawOb || "");
  let fl = num(p.fltLvl ?? p.fltlvl);
  if (fl === null || fl <= 0) { const m = raw.match(/\/FL(\d{3})\b/); fl = m ? Number(m[1]) : null; }
  if (!posOk(lat, lon) || fl === null || fl <= 0 || fl > 600) return null;
  const ms = tms(p.obsTime);
  return { lat, lon, ft: fl * 100, ms: Number.isFinite(ms) ? ms : null, raw: String(p.rawOb || ""),
    ice: Math.max(sevOf(p.icgInt1), sevOf(p.icgInt2)), turb: Math.max(sevOf(p.tbInt1), sevOf(p.tbInt2)) };
}
async function loadPireps(centers, key, fine) {
  const parts = await Promise.all(centers.map((c, i) => withCache(`pirep-${i}`, `${key}-${c.id}-${c.r}`, 1,
    () => getJSON(`https://aviationweather.gov/api/data/pirep?id=${c.id}&distance=${c.r}&age=2&format=json`), Array.isArray, FRESH_H.pirep)));
  const all = parts.filter(Boolean).flat().filter((x) => x && typeof x === "object");
  const read = all.map(pirepOf).filter(Boolean);
  const seen = new Set(), list = [];
  for (const r of read) {
    if (!(r.ice > 0 || r.turb > 0) || seen.has(r.raw + r.lat + r.lon)) continue;
    seen.add(r.raw + r.lat + r.lon);
    let best = Infinity, s = 0, i0 = 0;
    fine.forEach((p, i) => { const d = distNm(r, p); if (d < best) { best = d; s = p.s; i0 = i; } });
    if (best <= CORRIDOR_NM + 10) list.push({ ...r, s, i: i0 });
  }
  return { list, unread: all.length > 0 && read.length === 0, partial: parts.some((x) => x === null) };
}
// METARs and TAFs in boxes along the route
// Altimeter setting (hPa) for an airport: its own current METAR, else the nearest current one
// within 25 nm; { id, hpa } or null. The feed gives the altimeter in hPa (checked: 850-1100).
function altimFor(metars, ap) {
  if (!Array.isArray(metars) || !ap) return null;
  const ok = metars.filter((m) => m && posOk(m.lat, m.lon) && usableAge(m, OBS_MAX_AGE_MINUTES) && paOffsetFt(num(m.altim)) !== null);
  const own = ok.find((m) => [ap.id, shortId(ap.id), `K${shortId(ap.id)}`].includes(m.icaoId));
  const m = own || ok.map((x) => ({ x, d: distNm({ lat: num(x.lat), lon: num(x.lon) }, ap) })).filter((o) => o.d <= 25).sort((a, b) => a.d - b.d).map((o) => o.x)[0];
  return m ? { id: m.icaoId, hpa: num(m.altim) } : null;
}
async function loadStations(pts, key, extraIds = []) {
  // Boxes about 150 nm long, padded by the corridor width
  const n = Math.max(1, Math.ceil(pts.length / 15)), boxes = [];
  for (let i = 0; i < n; i++) {
    const seg = pts.slice(Math.floor((i * pts.length) / n), Math.ceil(((i + 1) * pts.length) / n) + 1);
    const pad = CORRIDOR_NM / 60 + 0.1;
    const la = seg.map((p) => p.lat), lo = seg.map((p) => p.lon);
    const lp = pad / Math.max(0.3, Math.cos((la[0] * Math.PI) / 180));
    boxes.push([Math.min(...la) - pad, Math.min(...lo) - lp, Math.max(...la) + pad, Math.max(...lo) + lp].map((v) => v.toFixed(2)).join(","));
  }
  // One retry for a failed box when there's time (a single failure left part of the strip empty)
  // METARs, then TAFs: each request at most 6 s, retried once (5 s) only with 12 s or more left, so a
  // slow server costs some cells (or uses saved copies), never the whole strip
  const once = (kind, b, ids) => {
    const url = `https://aviationweather.gov/api/data/${kind}?${ids ? `ids=${ids}` : `bbox=${b}`}&format=json`;
    return getJSON(url, 6).catch((e) => (remainingS() > 12 ? new Promise((r) => Timer.schedule(800, false, r)).then(() => getJSON(url, 5)) : Promise.reject(e)));
  };
  const m = await Promise.all(boxes.map((b, i) => withCache(`metar-${i}`, `${key}-${b}`, ROUTE_CACHE_HOURS, () => once("metar", b), Array.isArray, FRESH_H.metar)));
  // TAFs by station (one request for the whole corridor, instead of one per box): the reporting
  // stations near the route, plus both airports. A box whose METARs didn't load: its TAFs by box.
  const ids = new Set(extraIds);
  for (const x of m.flat()) {
    if (!x || !/^[A-Z0-9]{3,4}$/.test(String(x.icaoId || "")) || !posOk(x.lat, x.lon)) continue;
    const o = { lat: num(x.lat), lon: num(x.lon) };
    if (pts.some((p) => distNm(o, p) <= CORRIDOR_NM + 5)) ids.add(x.icaoId);
  }
  const list = [...ids].sort(), chunks = [];
  for (let i = 0; i < list.length; i += 30) chunks.push(list.slice(i, i + 30).join(","));
  const t = await Promise.all([
    ...chunks.map((c, i) => withCache(`taf-${i}`, `${key}-${c}`, ROUTE_CACHE_HOURS, () => once("taf", null, c), Array.isArray, FRESH_H.taf)),
    ...boxes.map((b, i) => (m[i] === null ? withCache(`taf-b${i}`, `${key}-${b}`, ROUTE_CACHE_HOURS, () => once("taf", b), Array.isArray, FRESH_H.taf) : [])),
  ]);
  return { metars: m.flat().filter(Boolean), tafs: t.flat().filter(Boolean), partial: [...m, ...t].some((x) => x === null) };
}


// ---------- Guidance rows: LAMP, GFS MOS, NWS ----------
// LAMP (hourly, out to 25 h) and GFS MOS (every 3 h, out to 3 days), one station at a time from the
// Iowa Environmental Mesonet's copy of the NWS bulletins (a few KB each; the NWS's own files hold
// every station, ~3 MB, too big for a widget). NWS: the weather.gov forecast grid at each station
// (ceiling and visibility when it has them; otherwise sky cover only).
const GUIDE_UA = { "User-Agent": "TDW Widgets (Scriptable; personal use)", Accept: "application/geo+json" };
// Ceiling and visibility categories (LAMP and MOS use the same ones) -> flight category
// CIG: 1 <200 ft, 2 200-400, 3 500-900, 4 1000-1900, 5 2000-3000, 6-8 above 3000
// VIS: 1 <1/2 mi, 2 1/2-<1, 3 1-<2, 4 2-<3, 5 3-5, 6 6, 7 >6
function catFromCodes(cig, vis) {
  const c = cig === null ? null : cig <= 2 ? "LIFR" : cig === 3 ? "IFR" : cig <= 5 ? "MVFR" : "VFR";
  const v = vis === null ? null : vis <= 2 ? "LIFR" : vis <= 4 ? "IFR" : vis === 5 ? "MVFR" : "VFR";
  if (!c || !v) return "UNK";                                      // both needed: never VFR from half the data
  return RANK[c] >= RANK[v] ? c : v;
}
// "2026-12-07 03:00:00+00", "2026-12-07T03:00Z", "2026-12-07 03:00" (UTC) -> ms
const utcMs = (s) => {
  let t = String(s || "").trim().replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(t)) t += "Z";
  return Date.parse(t);
};
// The newest run's forecasts from the Mesonet's CSV: [{ ms, cat }] ([] = the station has none)
function mosCsv(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return null;
  const head = lines[0].toLowerCase().split(",").map((x) => x.trim());
  const ix = (n) => head.indexOf(n);
  const [ir, iF, ic, iv] = [ix("runtime"), ix("ftime"), ix("cig"), ix("vis")];
  // LAMP: chance of lightning (thunderstorm) in the hour, %: LP1 (newer LAMP), else TP2/TP1 (older)
  const il = ["lp1", "tp2", "tp1"].map(ix).find((i) => i >= 0) ?? -1;
  if (ir < 0 || iF < 0 || ic < 0 || iv < 0) return null;             // not the table: treated as a failure
  const code = (v) => (/^\d+$/.test(String(v).trim()) ? Number(v) : null);
  const rows = lines.slice(1).map((l) => l.split(",")).map((c) => ({ run: utcMs(c[ir]), ms: utcMs(c[iF]), cig: code(c[ic]), vis: code(c[iv]), lp: il >= 0 ? code(c[il]) : null }))
    .filter((r) => Number.isFinite(r.run) && Number.isFinite(r.ms));
  if (!rows.length) return [];
  const run = Math.max(...rows.map((r) => r.run));
  return rows.filter((r) => r.run === run).map((r) => ({ ms: r.ms, cat: catFromCodes(r.cig, r.vis), lp: r.lp, ...(il < 0 ? { nolp: true } : {}) })).sort((a, b) => a.ms - b.ms);
}
// model: "LAV" (LAMP) or "GFS" (MOS). Runs from the last few hours; the newest is used.
// At most 3 Mesonet requests at once (it turns away many at once), each limited to 6 s so one
// slow answer can't hold the others; each station and model is asked once per run (shared).
const IEM = { busy: 0, wait: [], memo: new Map() };
async function iemSlot(fn) {
  while (IEM.busy >= 3) await new Promise((r) => IEM.wait.push(r));
  IEM.busy++;
  try { return await fn(); } finally { IEM.busy--; const n = IEM.wait.shift(); if (n) n(); }
}
function loadMos(model, id) {
  const k = `${model}-${id}`;
  if (!IEM.memo.has(k)) IEM.memo.set(k, loadMos1(model, id));
  return IEM.memo.get(k);
}
async function loadMos1(model, id) {
  const iso = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";
  const back = model === "LAV" ? 8 : 14;
  const name = `${model === "LAV" ? "lamp" : "mos"}-${id}`;
  const get = () => iemSlot(async () => {
    if (!NET_OK()) throw new Error("no time");
    const req = new Request(`https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py?station=${encodeURIComponent(id)}&model=${model}` +
      `&sts=${iso(Date.now() - back * 3600000)}&ets=${iso(Date.now() + 3600000)}&format=csv`);
    req.timeoutInterval = Math.min(6, NET_TIMEOUT());
    const text = await req.loadString();
    const code = req.response && num(req.response.statusCode);
    if (code >= 400) throw new Error(`HTTP ${code}`);
    const d = mosCsv(text);
    if (!Array.isArray(d)) throw new Error("not the table");
    return d;
  });
  return withCache(name, id, model === "LAV" ? 3 : 9, async () => {
    try { return await get(); }
    catch (e) {   // one retry, if there's time for it
      if (remainingS() <= 6) throw e;
      await new Promise((r) => Timer.schedule(700, false, r));
      return get();
    }
  }, Array.isArray, model === "LAV" ? FRESH_H.lamp : FRESH_H.mos);   // saved runs reused while current
}
// The forecast nearest a time, if close enough (LAMP hourly: 40 min; MOS 3-hourly: 100 min)
function seriesAt(series, ms, tolMin) { const p = seriesItem(series, ms, tolMin); return p ? p.cat : null; }
function seriesItem(series, ms, tolMin) {
  if (!series) return null;
  let best = null;
  for (const p of series) if (!best || Math.abs(p.ms - ms) < Math.abs(best.ms - ms)) best = p;
  return best && Math.abs(best.ms - ms) <= tolMin * 60000 ? best : null;
}
// NWS forecast grid at a station: ceiling, visibility and sky cover by hour
const isoDur = (s) => { const m = String(s || "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/); return m ? ((+m[1] || 0) * 24 + (+m[2] || 0) + (+m[3] || 0) / 60) * 3600000 : 0; };
// Only the hours that matter (the next two days) are kept
function nwsLayer(props, name) {
  const L = props && props[name];
  if (!L || !Array.isArray(L.values)) return [];
  const lo = Date.now() - 3 * 3600000, hi = Date.now() + 50 * 3600000;
  return L.values.map((v) => { const [a, d] = String(v.validTime || "").split("/"); const s = Date.parse(a); return { s, e: s + isoDur(d), v: num(v.value) }; })
    .filter((x) => Number.isFinite(x.s) && x.v !== null && x.e > lo && x.s < hi);
}
const nwsAt = (layer, ms) => { const x = layer.find((p) => ms >= p.s && ms < p.e); return x ? x.v : null; };
// Each station's grid asked for once per run (started early, used later)
const NWS_MEMO = new Map();
function loadNws(st) {
  if (!NWS_MEMO.has(st.id)) NWS_MEMO.set(st.id, loadNws1(st));
  return NWS_MEMO.get(st.id);
}
async function loadNws1(st) {
  // Grid location for this spot: saved for good (the grid doesn't move)
  const grid = await withCache(`nwspt-${st.id}`, `${st.lat.toFixed(3)},${st.lon.toFixed(3)}`, 24 * 365, async () => {
    const req = new Request(`https://api.weather.gov/points/${st.lat.toFixed(4)},${st.lon.toFixed(4)}`);
    req.headers = GUIDE_UA; req.timeoutInterval = NET_TIMEOUT();
    const d = await req.loadJSON();
    return d && d.properties && typeof d.properties.forecastGridData === "string" ? d.properties.forecastGridData : null;
  }, (u) => typeof u === "string" && /^https:\/\/api\.weather\.gov\/gridpoints\//.test(u), 24 * 365);
  delete SOURCES[`nwspt-${st.id}`];
  if (!grid) return null;
  return withCache(`nws-${st.id}`, grid, 2, async () => {
    const req = new Request(grid);
    req.headers = GUIDE_UA; req.timeoutInterval = NET_TIMEOUT();
    const d = await req.loadJSON();
    const p = d && d.properties;
    return p ? { sky: nwsLayer(p, "skyCover") } : null;
  }, (x) => !!x && Array.isArray(x.sky) && x.sky.length > 0, FRESH_H.nws);
}
// NWS at a time: a flight category when the grid has ceiling and visibility; else sky cover only
function nwsCat(n, ms) {
  if (!n) return null;
  // Sky cover only: the grid's ceiling and visibility layers gave LIFR where every other source said
  // MVFR (#63), and their meaning isn't documented well enough to turn into a flight category
  const sk = nwsAt(n.sky, ms);
  if (sk === null) return null;
  return { sky: sk < 6 ? "CLR" : sk < 25 ? "FEW" : sk < 50 ? "SCT" : sk < 88 ? "BKN" : "OVC", pct: sk };
}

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
  if (!h._t) h._t = h.time.map((t, i) => [num(t), i]).filter(([t], i, a) => t !== null && t > 1e9 && (i === 0 || t > a[i - 1][0])).map(([t, i]) => [t * 1000, i]);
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
// Advisory areas (SIGMET, CWA, G-AIRMET polygons): parsing and point/segment tests. Aircraft- and
// widget-neutral. An area is { polys: [{ outer: [{lat, lon}], holes: [[{lat, lon}]] }] }.
// Read from: an AWC JSON "coords" list ([{lat, lon}], one ring); GeoJSON geometry (Polygon or
// MultiPolygon: [lon, lat] rings, the first of each polygon its outline, the rest holes); or WKT
// text (POLYGON / MULTIPOLYGON, "lon lat" pairs). Longitudes are unwrapped along each ring, so an
// area across the 180° line stays one shape. Anything that can't be read returns null (the caller
// counts it as unreadable: never skipped as if it weren't there).
function areaRing(pts) {
  const r = [];
  for (const p of pts) {
    const lat = Number(p.lat), lon = Number(p.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 540) return null;
    let x = lon;
    if (r.length) { const prev = r[r.length - 1].lon; while (x - prev > 180) x -= 360; while (x - prev < -180) x += 360; }
    r.push({ lat, lon: x });
  }
  if (r.length > 1 && r[0].lat === r[r.length - 1].lat && r[0].lon === r[r.length - 1].lon) r.pop();   // closed: drop the repeat
  return r.length >= 3 ? r : null;
}
const lonLat = (a) => (Array.isArray(a) ? a.map((c) => (Array.isArray(c) && c.length >= 2 ? { lon: c[0], lat: c[1] } : { lon: NaN, lat: NaN })) : null);
function areaPolygon(rings) {
  if (!Array.isArray(rings) || !rings.length) return null;
  const rs = rings.map(areaRing);
  if (!rs[0] || rs.some((r) => !r)) return null;
  return { outer: rs[0], holes: rs.slice(1) };
}
// WKT: POLYGON ((x y, ...), (hole)) or MULTIPOLYGON (((...)), ((...)))
function wktPolys(text) {
  const t = String(text).trim().toUpperCase();
  const multi = /^MULTIPOLYGON/.test(t);
  if (!multi && !/^POLYGON/.test(t)) return null;
  const body = t.replace(/^[A-Z ]+/, "");
  const polys = [];
  let depth = 0, ring = "", rings = [];
  for (const ch of body) {
    if (ch === "(") { depth++; ring = ""; continue; }
    if (ch === ")") {
      if (depth === (multi ? 3 : 2)) {
        const pts = ring.split(",").map((pr) => pr.trim().split(/\s+/).map(Number)).map((a) => (a.length >= 2 ? { lon: a[0], lat: a[1] } : { lon: NaN, lat: NaN }));
        rings.push(pts);
      }
      if (depth === (multi ? 2 : 1)) { const pg = areaPolygon(rings.map((r) => r)); if (!pg) return null; polys.push(pg); rings = []; }
      depth--;
      continue;
    }
    if (depth === (multi ? 3 : 2)) ring += ch;
  }
  return depth === 0 && polys.length ? polys : null;
}
function areaOf(rec) {
  if (!rec || typeof rec !== "object") return null;
  let polys = null;
  if (Array.isArray(rec.coords)) { const pg = areaPolygon([rec.coords]); polys = pg ? [pg] : null; }
  else if (typeof rec.geometry === "string") polys = wktPolys(rec.geometry);
  else if (rec.geometry && typeof rec.geometry === "object") {
    const g = rec.geometry;
    if (g.type === "Polygon") { const pg = areaPolygon((g.coordinates || []).map(lonLat)); polys = pg ? [pg] : null; }
    else if (g.type === "MultiPolygon" && Array.isArray(g.coordinates)) {
      polys = g.coordinates.map((pc) => areaPolygon((pc || []).map(lonLat)));
      if (!polys.length || polys.some((x) => !x)) polys = null;
    }
  }
  return polys && polys.length ? { polys } : null;
}
// The point's longitude moved by whole turns to sit near the ring (for areas across 180°)
function nearLon(lon, ring) {
  const c = ring[0].lon;
  let x = lon;
  while (x - c > 180) x -= 360;
  while (x - c < -180) x += 360;
  return x;
}
function inRing(p, ring) {
  const lon = nearLon(p.lon, ring);
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].lon, yi = ring[i].lat, xj = ring[j].lon, yj = ring[j].lat;
    if ((yi > p.lat) !== (yj > p.lat) && lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Inside any polygon's outline and in none of its holes
function inArea(p, area) {
  return area.polys.some((pg) => inRing(p, pg.outer) && !pg.holes.some((h) => inRing(p, h)));
}
// Does the straight segment a-b (short: a few nm, lat/lon treated as flat) cross any edge of the
// area? Catches a narrow area, or a corner, lying between two sample points.
function segCrossesArea(a, b, area) {
  const cross = (p, q, r) => (q.lon - p.lon) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lon - p.lon);
  for (const pg of area.polys) for (const ring of [pg.outer, ...pg.holes]) {
    const A = { lat: a.lat, lon: nearLon(a.lon, ring) }, B = { lat: b.lat, lon: nearLon(b.lon, ring) };
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const C = ring[j], D = ring[i];
      const d1 = cross(C, D, A), d2 = cross(C, D, B), d3 = cross(A, B, C), d4 = cross(A, B, D);
      if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return true;
    }
  }
  return false;
}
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
function areaIdx(fine, area, when) {
  const inside = fine.map((p) => when(p.ms) && inArea(p, area));
  const idx = new Set();
  fine.forEach((p, i) => {
    if (inside[i]) idx.add(i);
    else if (i && !inside[i - 1] && when(p.ms) && when(fine[i - 1].ms) && segCrossesArea(fine[i - 1], p, area)) { idx.add(i - 1); idx.add(i); }
  });
  return [...idx].sort((x, y) => x - y);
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
function hazardsAlong(fine, gair, sigs, cwas) {
  const out = [], unread = { gair: 0, sig: 0, cwa: 0 };
  let altBad = 0;
  const hz = { ICE: "ICE", "TURB-HI": "TURB", "TURB-LO": "TURB", IFR: "IFR", MT_OBSC: "MTN OBSC" };
  // Snapshot times answered, for each hazard ({ ICE: [...], ... }); a point is covered only when every
  // hazard has a snapshot near its time (no times anywhere: no G-AIRMETs at all, nothing to cover)
  const sn = gair && gair.snaps && !Array.isArray(gair.snaps) ? gair.snaps : { ALL: gair && Array.isArray(gair.snaps) ? gair.snaps : [] };
  const snapOf = (h, ms) => { const t0 = sn[h] || sn.ALL || []; let best = null, d = Infinity; for (const t of t0) { const dd = Math.abs(t - ms); if (dd < d) { d = dd; best = t; } } return d <= 90 * 60000 ? best : null; };
  const anyTimes = Object.values(sn).some((t) => t.length);
  out.gairUncovered = anyTimes ? fine.filter((p) => Object.keys(sn).some((h) => snapOf(h, p.ms) === null)).length : 0;
  const bands = {};
  for (const g of (gair && gair.list) || []) {
    if (!g || !hz[g.hazard]) continue;
    const vt = Date.parse(g.validTime), area = areaOf(g);
    if (!Number.isFinite(vt) || !area) { unread.gair++; continue; }
    let base = GAIR_HUNDREDS(g.base), top = GAIR_HUNDREDS(g.top);
    const fzl = GAIR_HUNDREDS(g.fzlbase);
    if (base === undefined || top === undefined || top === "FZL") { altBad++; base = 0; top = null; }
    const at = (ms) => { const t = snapOf(g.hazard, ms); return t !== null && Math.abs(t - vt) < 5 * 60000; };
    const idx = areaIdx(fine, area, at);
    if (!idx.length) continue;
    const k = `${g.hazard}|${base}|${top}`;
    const b = bands[k] = bands[k] || { kind: g.hazard, label: hz[g.hazard], base, top, fzlFt: null, idx: new Set(), src: "G-AIRMET" };
    idx.forEach((i) => b.idx.add(i));
    if (base === "FZL" && typeof fzl === "number") b.fzlFt = b.fzlFt === null ? fzl : Math.min(b.fzlFt, fzl);
  }
  for (const b of Object.values(bands)) out.push({ ...b, idx: [...b.idx].sort((x, y) => x - y) });
  // SIGMETs and CWAs: those in effect now (or starting within 30 min) at the times you'd pass
  const advisory = (rec, src) => {
    const area = areaOf(rec);
    const vf = tms(src === "SIGMET" ? rec.validTimeFrom : rec.validTimeFrom ?? rec.validFrom);
    const vt = tms(src === "SIGMET" ? rec.validTimeTo : rec.validTimeTo ?? rec.validTo);
    if (!area || !Number.isFinite(vf) || !Number.isFinite(vt) || vt <= vf) return false;
    let base, top;
    if (src === "SIGMET") {
      const lows = [FEET(rec.altitudeLow1), FEET(rec.altitudeLow2)], highs = [FEET(rec.altitudeHi1), FEET(rec.altitudeHi2)];
      if ([...lows, ...highs].includes(undefined)) { altBad++; base = 0; top = null; }
      else { const l = lows.filter((v) => v !== null), h = highs.filter((v) => v !== null); base = l.length ? Math.min(...l) : 0; top = h.length ? Math.max(...h) : null; }
    } else {
      base = FEET(rec.base ?? rec.altitudeLow1); top = FEET(rec.top ?? rec.altitudeHi1);
      if (base === undefined || top === undefined) { altBad++; base = 0; top = null; }
      base = base ?? 0;
    }
    const idx = areaIdx(fine, area, (ms) => ms >= vf - 1800000 && ms <= vt);
    if (!idx.length) return true;
    const kind = String(rec.hazard || "").toUpperCase();
    if (src === "SIGMET") out.push({ kind: `SIG-${kind}`, label: `${kind === "CONVECTIVE" || kind === "CONV" ? "CONVECTIVE" : kind} SIGMET`, base, top, idx, src, sev: rec.severity });
    else out.push({ kind: `CWA-${kind}`, label: `CWA${kind ? ` ${kind}` : ""}`, base, top, idx, src });
    return true;
  };
  for (const r of sigs || []) if (r && !advisory(r, "SIGMET")) unread.sig++;
  for (const r of cwas || []) if (r && !advisory(r, "CWA")) unread.cwa++;
  out.unread = unread; out.altBad = altBad;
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
    const t = ms / 1000;
    const p = t >= st.taf.validTimeFrom && t < st.taf.validTimeTo ? prevailingAt(st.taf, t) : null;
    if (p) {
      let tempo = null;
      for (const g of st.taf.fcsts.filter(isTemp)) {
        if (!(g.timeFrom <= t && (g.timeTo || 0) > t)) continue;
        const hasSky = cloudsOf(g).length || (g.vertVis !== null && g.vertVis !== undefined);
        const given = g.visib !== null && g.visib !== undefined && g.visib !== "";
        const c = category(hasSky ? ceilingOf(g) : p.ceil, given ? parseVis(g.visib) : p.vis, hasSky ? skyKnown(g) : p.sky);
        if (c !== "UNK" && RANK[c] > RANK[p.cat] && (!tempo || RANK[c] > RANK[tempo])) tempo = c;
      }
      return { cat: p.cat, tempo, src: "taf" };
    }
  }
  return { cat: "UNK", src: "none" };
}

// ---------- Drawing ----------
// Width (pt) to show the chart at: the large widget's width less 24 pt padding. Scriptable doesn't
// report a widget's size, so it's taken from the screen (Apple's large widget sizes): phones 336 on
// the biggest, 312 on 6.1-inch, 300 smaller. iPads by their shorter side (orientation doesn't
// matter): 12.9/13-inch 379 pt widget -> 355; 11-inch and Air 342 -> 318; 10.2-inch 320 -> 296;
// smaller and mini 305 -> 281.
function chartWidth(sw, sh, pad) {
  if (!pad) return sw >= 428 ? 336 : sw >= 390 ? 312 : 300;
  const s = Math.min(sw, sh);
  return s >= 1024 ? 355 : s >= 820 ? 318 : s >= 810 ? 296 : 281;
}
const CW = 680, CH = 427;                        // canvas (shown at about half size)
const SX0 = 46, SX1 = CW - 8, SY0 = 26, SY1 = 268; // cross-section box
const STRIP_Y = 278, STRIP_H = 30;
function dashedLine(dc, x0, y0, x1, y1, on = 7, off = 5) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (!len) return;
  const p = new Path();
  for (let s = 0; s < len; s += on + off) {
    const e = Math.min(len, s + on);
    p.move(new Point(x0 + ((x1 - x0) * s) / len, y0 + ((y1 - y0) * s) / len));
    p.addLine(new Point(x0 + ((x1 - x0) * e) / len, y0 + ((y1 - y0) * e) / len));
  }
  dc.addPath(p); dc.strokePath();
}
// Wind barb at (x, y): staff toward where the wind comes from (north up, true), a full barb per
// 10 kt, half per 5, a pennant per 50
function windBarb(dc, x, y, dir, spd, color, len = 22) {
  if (!(spd >= 2.5)) { dc.setStrokeColor(color); dc.setLineWidth(1.3); dc.strokeEllipse(new Rect(x - 3, y - 3, 6, 6)); return; }   // calm
  const a = (dir * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), px = -dy, py = dx;
  const x2 = x + dx * len, y2 = y + dy * len;
  const st = new Path(); st.move(new Point(x, y)); st.addLine(new Point(x2, y2));
  let n = Math.round(spd / 5), pos = 0;
  const flags = new Path();
  while (n >= 10) { const bx = x2 - dx * pos, by = y2 - dy * pos;
    flags.move(new Point(bx, by)); flags.addLine(new Point(bx + px * 10 - dx * 3, by + py * 10 - dy * 3)); flags.addLine(new Point(bx - dx * 7, by - dy * 7)); flags.closeSubpath(); pos += 9; n -= 10; }
  while (n >= 2) { const bx = x2 - dx * pos, by = y2 - dy * pos; st.move(new Point(bx, by)); st.addLine(new Point(bx + px * 10 + dx * 3, by + py * 10 + dy * 3)); pos += 5; n -= 2; }
  if (n === 1) { const bx = x2 - dx * (pos || 5), by = y2 - dy * (pos || 5); st.move(new Point(bx, by)); st.addLine(new Point(bx + px * 6 + dx * 2, by + py * 6 + dy * 2)); }
  dc.addPath(st); dc.setStrokeColor(new Color("#0B1220", 0.85)); dc.setLineWidth(4); dc.strokePath();   // dark edge: readable over clouds
  dc.addPath(st); dc.setStrokeColor(color); dc.setLineWidth(2); dc.strokePath();
  if (pos && Math.round(spd / 5) >= 10) { dc.addPath(flags); dc.setFillColor(color); dc.fillPath(); }
}
function dashedRect(dc, x, y, w, h, color, width = 2) {
  dc.setStrokeColor(new Color(color, 0.95)); dc.setLineWidth(width);
  dashedLine(dc, x, y, x + w, y); dashedLine(dc, x + w, y, x + w, y + h); dashedLine(dc, x + w, y + h, x, y + h); dashedLine(dc, x, y + h, x, y);
}
function label(dc, str, x, y, size, color, align = "left", w = 200) {
  dc.setFont(Font.semiboldSystemFont(size)); dc.setTextColor(color);
  if (align === "center") { dc.setTextAlignedCenter(); dc.drawTextInRect(str, new Rect(x - w / 2, y, w, size + 6)); }
  else if (align === "right") { dc.setTextAlignedRight(); dc.drawTextInRect(str, new Rect(x - w, y, w, size + 6)); }
  else { dc.setTextAlignedLeft(); dc.drawTextInRect(str, new Rect(x, y, w, size + 6)); }
}
function drawRoute(ctx) {
  const { D, prof, fine, mpts, model, terrain, hazards, topFt, stations, frz } = ctx;
  const dc = new DrawContext();
  dc.size = new Size(CW, CH); dc.opaque = false; dc.respectScreenScale = true;
  const X = (s) => SX0 + ((SX1 - SX0) * s) / D;
  const Y = (ft) => SY1 - ((SY1 - SY0) * Math.max(0, Math.min(topFt, ft))) / topFt;
  // Grid and altitude labels
  for (let a = 0; a <= topFt; a += topFt > 20000 ? 10000 : 5000) {
    dc.setFillColor(R.grid); dc.fillRect(new Rect(SX0, Y(a), SX1 - SX0, 1));
    label(dc, a === 0 ? "SFC" : a >= 18000 ? `FL${a / 100}` : `${a / 1000}k`, 2, Math.max(SY0 + 1, Y(a) - 9), 15, R.faint, "left", 42);
  }
  // Model clouds (gray) and estimated icing (blue), per model point and level band
  const colW = (SX1 - SX0) / mpts.length;
  mpts.forEach((p, j) => {
    const m = modelAt(model || [], j, p.ms, 0, p.ground ?? null);   // air levels only (none under the terrain)
    if (!m) return;
    const lv = m.levels;
    lv.forEach((L, k) => {
      if (L.c === null || L.c < 20) return;
      const lo = k === 0 ? L.z - 400 : (lv[k - 1].z + L.z) / 2, hi = k === lv.length - 1 ? L.z + 1500 : (L.z + lv[k + 1].z) / 2;
      const x = Math.max(SX0, X(p.s) - colW / 2), w = Math.min(SX1, X(p.s) + colW / 2) - x;
      const icy = L.c >= ICE_CLOUD_PCT && L.t !== null && L.t >= ICE_T_MIN_C && L.t <= ICE_T_MAX_C;
      dc.setFillColor(new Color(icy ? R.ice : R.cloud, (icy ? 0.30 : 0.10) + (L.c / 100) * (icy ? 0.35 : 0.30)));
      dc.fillRect(new Rect(x, Y(hi), w, Math.max(1, Y(lo) - Y(hi))));
    });
  });
  // Freezing level (0 °C)
  const fz = frz.filter((f) => f.ft !== null);
  if (fz.length > 1) {
    dc.setStrokeColor(R.frz); dc.setLineWidth(2);
    for (let i = 1; i < fz.length; i++) dashedLine(dc, X(fz[i - 1].s), Y(fz[i - 1].ft), X(fz[i].s), Y(fz[i].ft), 5, 4);
    const lf = fz[Math.floor(fz.length / 2)];
    label(dc, "0°C", X(lf.s) + 4, Y(lf.ft) - 18, 14, R.frz);
  }
  // Hazard areas with altitudes (G-AIRMET ice/turbulence, SIGMETs)
  const step = D / (fine.length - 1);
  const runs = (idx) => { const r = []; let a = null, b = null; for (const i of idx) { if (a === null) { a = b = i; } else if (i === b + 1) b = i; else { r.push([a, b]); a = b = i; } } if (a !== null) r.push([a, b]); return r; };
  for (const h of hazards) {
    const cwa = h.kind.startsWith("CWA");
    if (!["ICE", "TURB-HI", "TURB-LO"].includes(h.kind) && !h.kind.startsWith("SIG-") && !cwa) continue;
    const color = h.kind === "ICE" ? R.ice : h.kind.startsWith("SIG-") ? R.sigmet : cwa ? R.cwa : R.turb;
    for (const [a, b] of runs(h.idx)) {
      const s0 = Math.max(0, a * step - step / 2), s1 = Math.min(D, b * step + step / 2);
      const baseFt = Math.min(...h.idx.map((i) => hzBase(h, fine[i].frzFt)));
      const topH = h.top ?? topFt;
      dashedRect(dc, X(s0), Y(topH), X(s1) - X(s0), Y(baseFt) - Y(topH), color, h.kind.startsWith("SIG-") || cwa ? 3 : 2);
      if (X(s1) - X(s0) > 40) label(dc, h.kind === "ICE" ? "ICE" : h.kind.startsWith("SIG-") ? h.label.replace(" SIGMET", "") : cwa ? h.label : h.kind.replace("TURB-", "TURB "),
        X(s0) + 4, Y(topH) + 2, 14, new Color(color));
    }
  }
  // Terrain
  const tp = new Path();
  tp.move(new Point(X(0), Y(0)));
  fine.forEach((p, i) => tp.addLine(new Point(X(p.s), Y(p.ground ?? p.groundNear ?? 0))));
  tp.addLine(new Point(X(D), Y(0))); tp.closeSubpath();
  dc.addPath(tp); dc.setFillColor(new Color("#8B5E34", 0.9)); dc.fillPath();
  // Mountain obscuration: hatched band above the terrain where the AIRMET applies
  for (const h of hazards.filter((x) => x.kind === "MT_OBSC")) {
    dc.setStrokeColor(new Color(R.obsc, 0.85)); dc.setLineWidth(1.5);
    const every = Math.max(1, Math.round(fine.length / 80));      // same hatch spacing on any route length
    for (const i of h.idx.filter((i) => i % every === 0)) {
      const x = X(fine[i].s), g = fine[i].ground ?? fine[i].groundNear ?? 0;
      for (let k = 0; k < 3; k++) dashedLine(dc, x - 4, Y(g + 600 + k * 900), x + 4, Y(g + 1300 + k * 900), 20, 0);
    }
    const mid = fine[h.idx[Math.floor(h.idx.length / 2)]];
    if (mid) label(dc, "Mtn obscn", X(mid.s) - 30, Y((terrain && terrain[h.idx[0]]) || 0) - 64, 13, new Color(R.obsc));
  }
  // Winds aloft: barbs every 3,000 ft (5,000 on tall pictures) at every other model point, at the
  // time you'd pass it, so other altitudes can be compared at a glance
  if (model) {
    const stepFt = topFt > 20000 ? 5000 : 3000, barbCol = new Color("#E2E8F0", 0.95);
    mpts.forEach((p, j) => {
      if (j % 2 === 0 || j === mpts.length - 1) return;
      const fi = fine.reduce((a, b, i) => (Math.abs(b.s - p.s) < Math.abs(fine[a].s - p.s) ? i : a), 0);
      const g = terrain && terrain[fi] !== null ? terrain[fi] : 0;
      for (let a = stepFt; a < topFt; a += stepFt) {
        if (a < g + 800) continue;
        const m = modelAt(model, j, p.ms, a, terrain && terrain[fi] !== null ? terrain[fi] : null);
        if (m && m.wind) windBarb(dc, X(p.s), Y(a), m.wind.dir, m.wind.spd, barbCol);
      }
    });
  }
  // Headwind band around your route line: red = headwind, green = tailwind, width = strength
  for (let i = 1; i < fine.length; i++) {
    const a = fine[i - 1], b = fine[i];
    if (a.hw === null || b.hw === null) continue;
    const h = (a.hw + b.hw) / 2, wd = Math.min(14, Math.abs(h) * 0.3) + 1;
    const q = new Path();
    q.move(new Point(X(a.s), Y(a.alt) - wd)); q.addLine(new Point(X(b.s), Y(b.alt) - wd));
    q.addLine(new Point(X(b.s), Y(b.alt) + wd)); q.addLine(new Point(X(a.s), Y(a.alt) + wd)); q.closeSubpath();
    dc.addPath(q); dc.setFillColor(new Color(h >= 0 ? "#E24B4A" : "#22A447", 0.5)); dc.fillPath();
  }
  // Route (your climb, cruise and descent) with dots at the stations
  const rp = new Path();
  fine.forEach((p, i) => (i ? rp.addLine(new Point(X(p.s), Y(p.alt))) : rp.move(new Point(X(p.s), Y(p.alt)))));
  dc.addPath(rp); dc.setStrokeColor(new Color("#0B1220", 0.9)); dc.setLineWidth(5); dc.strokePath();   // dark edge: visible over clouds
  dc.addPath(rp); dc.setStrokeColor(R.route); dc.setLineWidth(3); dc.strokePath();
  label(dc, `${Math.round(prof.top).toLocaleString("en-US")} ft${prof.capped ? " (peak)" : ""}`, X(D / 2) - 60, Y(prof.top) - 22, 15, R.white, "left", 160);
  // PIREPs: icing = blue dot, turbulence = yellow triangle; moderate or worse larger, white edge
  for (const r of ctx.pireps || []) {
    const x = X(r.s), y = Y(r.ft);
    if (r.ice > 0) {
      const big = r.ice >= 2, rad = big ? 7 : 5, xi = r.turb > 0 ? x - 5 : x;
      dc.setFillColor(new Color(R.ice, big ? 1 : 0.75)); dc.fillEllipse(new Rect(xi - rad, y - rad, rad * 2, rad * 2));
      if (big) { dc.setStrokeColor(R.white); dc.setLineWidth(1.5); dc.strokeEllipse(new Rect(xi - rad, y - rad, rad * 2, rad * 2)); }
    }
    if (r.turb > 0) {
      const big = r.turb >= 2, a = big ? 8 : 6, xt = r.ice > 0 ? x + 5 : x;
      const tri = new Path();
      tri.move(new Point(xt, y - a)); tri.addLine(new Point(xt + a, y + a * 0.8)); tri.addLine(new Point(xt - a, y + a * 0.8)); tri.closeSubpath();
      dc.addPath(tri); dc.setFillColor(new Color(R.turb, big ? 1 : 0.75)); dc.fillPath();
      if (big) { dc.addPath(tri); dc.setStrokeColor(R.white); dc.setLineWidth(1.5); dc.strokePath(); }
    }
  }
  // Stations along the top, ticks on the route
  let lastX = -99;
  for (const st of stations) {
    const x = X(st.s);
    dc.setFillColor(new Color("#FFFFFF", 0.25)); dc.fillRect(new Rect(x, SY0, 1, SY1 - SY0));
    // End airports aligned inward so they're never cut off at the edges
    const al = st.s === 0 ? "left" : st.s >= D ? "right" : "center";
    if (x - lastX > 44 || st.end || st.wp) { label(dc, disp(st.id), al === "left" ? x - 4 : al === "right" ? x + 4 : x, 2, 14, st.end || st.wp ? R.white : R.label, al, 70); lastX = x; }
  }
  // Surface category strip (TAF at your passing time; METAR near now); TEMPO worse: lower third
  for (let k = 0; k < stations.length; k++) {
    const st = stations[k];
    const x0 = k === 0 ? SX0 : (X(stations[k - 1].s) + X(st.s)) / 2;
    const x1 = k === stations.length - 1 ? SX1 : (X(st.s) + X(stations[k + 1].s)) / 2;
    dc.setFillColor(new Color(CATCOL[st.cat.cat] || CATCOL.UNK)); dc.fillRect(new Rect(x0 + 1, STRIP_Y, x1 - x0 - 2, STRIP_H));
    if (st.cat.tempo) { dc.setFillColor(new Color(CATCOL[st.cat.tempo])); dc.fillRect(new Rect(x0 + 1, STRIP_Y + STRIP_H * 0.62, x1 - x0 - 2, STRIP_H * 0.38)); }
    const txt = st.cat.cat === "UNK" ? (st.none ? "no wx" : st.m && !st.taf ? "no TAF" : "N/A") : `${st.cat.cat}${st.via ? ` ${disp(st.via)}` : ""}`;
    if (x1 - x0 > 52) label(dc, txt, (x0 + x1) / 2, STRIP_Y + 5, txt.length > 7 ? 12 : 14, R.white, "center", x1 - x0);
  }
  // IFR AIRMET: purple line under the strip
  for (const h of hazards.filter((x) => x.kind === "IFR")) {
    dc.setFillColor(new Color(CATCOL.LIFR));
    for (const [a, b] of runs(h.idx)) dc.fillRect(new Rect(X(Math.max(0, a * step - step / 2)), STRIP_Y + STRIP_H + 3, X(Math.min(D, b * step + step / 2)) - X(Math.max(0, a * step - step / 2)), 5));
  }
  label(dc, "TAF", 2, STRIP_Y + 6, 14, R.faint, "left", 42);
  // Guidance rows: LAMP, GFS MOS, NWS at each station's passing time (dark = no data)
  const ROWS = [["METAR", "metar"], ["LAMP", "lamp"], ["MOS", "mos"], ["NWS", "nws"]];   // METAR: now, not at your passing time
  ROWS.forEach(([name, k], r) => {
    const y = STRIP_Y + STRIP_H + 12 + r * 15;
    label(dc, name, 2, y - 2, 12, R.faint, "left", 42);
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i], g = st.guide && st.guide[k];
      const x0 = i === 0 ? SX0 : (X(stations[i - 1].s) + X(st.s)) / 2;
      const x1 = i === stations.length - 1 ? SX1 : (X(st.s) + X(stations[i + 1].s)) / 2;
      const col = !g ? new Color(CATCOL.UNK, 0.45) : g.sky ? new Color("#94A3B8", 0.15 + (g.pct / 100) * 0.5) : new Color(CATCOL[g.cat] || CATCOL.UNK, g.cat === "UNK" ? 0.45 : 1);
      dc.setFillColor(col); dc.fillRect(new Rect(x0 + 1, y, x1 - x0 - 2, 11));
      if (g && g.sky && x1 - x0 > 40) label(dc, g.sky, (x0 + x1) / 2, y - 2, 11, R.white, "center", x1 - x0);
      if (k === "lamp" && g && g.lp >= 20 && x1 - x0 > 16) label(dc, x1 - x0 > 50 ? `⚡${g.lp}%` : "⚡", (x0 + x1) / 2, y - 2, 11, R.white, "center", x1 - x0);
    }
  });
  // Times: departure, arrival
  label(dc, ctx.depText, SX0, STRIP_Y + STRIP_H + 73, 15, R.label, "left", 260);
  label(dc, ctx.arrText, SX1, STRIP_Y + STRIP_H + 73, 15, R.label, "right", 300);
  return dc.getImage();
}

// ---------- Text ----------
const clockText = (ms) => { const df = new DateFormatter(); df.dateFormat = new Date(ms).toDateString() === new Date().toDateString() ? "h:mm a" : "EEE h:mm a"; return df.string(new Date(ms)); };
const zone = (ms = Date.now()) => { const df = new DateFormatter(); df.dateFormat = "zzz"; return df.string(new Date(ms)); };   // CST/CDT at that time
const hm = (min) => { if (!Number.isFinite(min) || min < 0) return "?"; const m = Math.round(min); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
const ftText = (ft) => (ft === null || ft === undefined ? "?" : ft >= 18000 ? `FL${Math.round(ft / 100)}` : `${Math.round(ft / 100) * 100}`.replace(/\B(?=(\d{3})+(?!\d))/g, ","));

function rtxt(stack, str, size, weight, color, lines = 1) {
  const t = stack.addText(str);
  t.font = weight === "mono" ? Font.regularMonospacedSystemFont(size) : weight === "bold" ? Font.boldSystemFont(size) : weight === "semi" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color; t.lineLimit = lines; t.minimumScaleFactor = 0.7;
  return t;
}

// Hazard lines, worst first: at your altitude, then near it, then elsewhere along the route
function hazardLines(ctx) {
  const { hazards, fine, D } = ctx;
  const step = D / (fine.length - 1);
  const out = [];
  for (const h of hazards) {
    const nm = Math.round(h.idx.length * step);
    // At the altitude you'd be flying there
    const hit = h.idx.filter((i) => {
      const a = fine[i].alt, base = hzBase(h, fine[i].frzFt), top = h.top ?? 99999;
      return h.kind === "IFR" || h.kind === "MT_OBSC" ? a - (fine[i].ground ?? 0) < 3000 : a >= base - 500 && a <= top + 500;
    });
    const band = h.kind === "IFR" ? "surface" : h.kind === "MT_OBSC" ? "terrain" :
      `${h.base === "FZL" ? "FZL" : h.base === 0 ? "SFC" : ftText(h.base)}–${h.top ? ftText(h.top) : "?"}`;
    const rank = (h.kind.startsWith("SIG-") || h.kind.startsWith("CWA") ? 30 : h.kind === "ICE" ? 20 : h.kind.startsWith("TURB") ? 15 : 10) + (hit.length ? 10 : 0);
    out.push({ rank, sev: hit.length ? "warn" : "info",
      text: `${h.kind.startsWith("SIG-") ? "⚡️" : h.kind.startsWith("CWA") ? "📢" : h.kind === "ICE" ? "🧊" : h.kind.startsWith("TURB") ? "〰️" : h.kind === "IFR" ? "☁️" : "⛰️"} ` +
        `${h.label}${h.src === "G-AIRMET" ? " AIRMET" : ""} ${band} · ${nm} nm${hit.length && !["IFR", "MT_OBSC"].includes(h.kind) ? " · at your altitude" : hit.length ? " · on your climb/descent" : ""}` });
  }
  // What couldn't be checked (always listed, so "nothing found" is never read as "all clear")
  const cv = ctx.coverage || {};
  const gaps = [];
  if (!cv.gair) gaps.push("G-AIRMETs unavailable");
  else if (cv.gairShort) gaps.push(`G-AIRMETs end ${clockText(cv.gairEnd)}`);
  if (!cv.sig) gaps.push("SIGMETs unavailable");
  else if (cv.sigShort) gaps.push("SIGMETs: only those in effect now");
  if (!cv.model) gaps.push("no model data (clouds, icing est., winds)");
  if (!cv.cwa) gaps.push("CWAs unavailable");
  // Records that couldn't be read are counted, never skipped as if they weren't there
  const ur = hazards.unread || {};
  if (cv.cwa && ur.cwa) gaps.push(`${ur.cwa} CWA${ur.cwa > 1 ? "s" : ""} unreadable`);
  if (cv.sig && ur.sig) gaps.push(`${ur.sig} SIGMET${ur.sig > 1 ? "s" : ""} unreadable`);
  if (cv.gair && ur.gair) gaps.push(`${ur.gair} G-AIRMET area${ur.gair > 1 ? "s" : ""} unreadable`);
  if (hazards.altBad) gaps.push(`${hazards.altBad} advisory altitude${hazards.altBad > 1 ? "s" : ""} unreadable (shown from SFC)`);
  if (cv.gair && hazards.gairUncovered && !cv.gairShort) gaps.push(`G-AIRMETs miss ${Math.round((hazards.gairUncovered / fine.length) * 100)}% of the route times`);
  if (!cv.pirep) gaps.push("PIREPs unavailable");
  else if (cv.pirepUnread) gaps.push("PIREPs couldn't be read");
  if (cv.lampNoTs) gaps.push("no LAMP thunderstorm chance");
  if (cv.cwa && cv.cwaShort) gaps.push("CWAs: only those in effect now");
  if (cv.terrMissing) gaps.push(`terrain: ${cv.terrMissing} of ${fine.length} points unknown`);
  if (cv.terrSpacing > FINE_SPACING_NM * 1.05) gaps.push(`terrain every ${cv.terrSpacing.toFixed(1)} nm`);
  if (cv.corridorMissing) gaps.push(`terrain ±${TERRAIN_CORRIDOR_NM} nm: ${cv.corridorMissing} samples unknown`);
  if (cv.elevEst && cv.elevEst.length) gaps.push(`${cv.elevEst.join(", ")} elevation est. (terrain model)`);
  if (cv.apOld && cv.apOld.length) gaps.push(`airport data over a year old: ${cv.apOld.join(", ")}`);
  // Model values: unavailable, partly missing, or estimated (outside its hours / ground unknown)
  if (cv.model && cv.modelGap) gaps.push(`model data missing at ${Math.max(1, Math.round((cv.modelGap / fine.length) * 100))}% of points`);
  if (cv.model && cv.modelPartial) gaps.push(`model data partial at ${Math.max(1, Math.round((cv.modelPartial / fine.length) * 100))}%`);
  if (cv.model && cv.modelEst) gaps.push(`model data estimated at ${Math.max(1, Math.round((cv.modelEst / fine.length) * 100))}%`);
  if (cv.model && cv.iceUnknownNm && !cv.modelGap) gaps.push(`icing est. unknown ${cv.iceUnknownNm} nm`);
  ctx.gaps = gaps;                      // shown on the bottom line (never pushed out by hazards)
  // PIREPs: the worst icing and the worst turbulence report, and how many more
  const pl = ctx.pireps || [];
  const nearSt = (sv) => (ctx.stations || []).reduce((a, b) => (!a || Math.abs(b.s - sv) < Math.abs(a.s - sv) ? b : a), null);
  for (const k of ["ice", "turb"]) {
    const rs = pl.filter((r) => r[k] >= 1);
    if (!rs.length) continue;
    const r = rs.reduce((a, b) => (b[k] > a[k] || (b[k] === a[k] && Math.abs(b.ft - fine[b.i].alt) < Math.abs(a.ft - fine[a.i].alt)) ? b : a));
    const atAlt = Math.abs(r.ft - fine[r.i].alt) <= 3000, st = nearSt(r.s);
    const ago = r.ms ? Math.max(0, Math.round((Date.now() - r.ms) / 60000)) : null;
    out.push({ rank: 12 + r[k] * 5 + (atAlt ? 10 : 0), sev: r[k] >= 2 && atAlt ? "warn" : "info",
      text: `🛩️ PIREP ${SEV_TEXT[r[k]] || ""} ${k === "ice" ? "ICE" : "TURB"} ${ftText(r.ft)}${st ? ` near ${disp(st.id)}` : ""}` +
        `${ago !== null ? ` · ${ago < 60 ? `${ago} min` : `${Math.floor(ago / 60)} h ${ago % 60} min`} ago` : ""}${rs.length > 1 ? ` · ${rs.length} reports` : ""}` });
  }
  // LAMP thunderstorm chance (20% or more) at a station, at your passing time
  const ts = (ctx.stations || []).filter((st) => st.guide && st.guide.lamp && st.guide.lamp.lp >= 20);
  if (ts.length) {
    const t = ts.reduce((a, b) => (b.guide.lamp.lp > a.guide.lamp.lp ? b : a));
    out.push({ rank: 26, sev: "warn", text: `⚡ LAMP thunderstorm ${t.guide.lamp.lp}% near ${disp(t.id)}${ts.length > 1 ? ` (+${ts.length - 1} more)` : ""}` });
  }
  // Estimated profile close to (or below) the sampled terrain
  const tw = ctx.terrWarn;
  if (tw) { const st = nearSt(tw.p.s);
    out.push({ rank: 50, sev: "warn", text: `⛰️ Est. profile ${tw.c < 0 ? `${ftText(-tw.c)} ft BELOW` : `only ${ftText(tw.c)} ft above`} sampled terrain${st ? ` near ${disp(st.id)}` : ""} (±${TERRAIN_CORRIDOR_NM} nm, no obstacles)` }); }
  // Descent held high over terrain, then steeper than DESCENT_MAX_FPM to reach the field: said
  // (not when the profile is already below the terrain somewhere: that warning says what matters)
  const steep = tw && tw.c < 0 ? null : ctx.descSteep;
  if (steep) out.push({ rank: 52, sev: "warn", text: `⛰️ Descent into ${disp(ctx.destId)}: ~${ftText(Math.round(steep / 50) * 50)} fpm after terrain (>${ftText(DESCENT_MAX_FPM)} planned; held ${ftText(DESCENT_CLEAR_FT)} ft above)` });   // short: one line
  // More than one freezing level in the model (a warm layer aloft): freezing rain or drizzle possible
  const mf = fine.filter((p) => p.multiFrz);
  if (mf.length) { const st = nearSt(mf[0].s); out.push({ rank: 19, sev: "warn", text: `🌡️ Model: warm layer aloft with cloud${st ? ` near ${disp(st.id)}` : ""}: freezing rain/drizzle possible` }); }
  // Model icing estimate along your flight path
  const iceNm = Math.round(fine.filter((p) => p.iceEst).length * step);
  if (iceNm) out.push({ rank: 18, sev: "warn", text: `🧊 Model icing est. on your path · ${iceNm} nm (cloud ${ICE_T_MIN_C} to ${ICE_T_MAX_C}°C; rough rule, not CIP/FIP)` });
  return out.sort((a, b) => b.rank - a.rank);
}

function buildRoute(ctx) {
  const w = new ListWidget();
  const g = new LinearGradient(); g.colors = [R.bg1, R.bg2]; g.locations = [0, 1];
  w.backgroundGradient = g;
  w.setPadding(12, 12, 10, 12);
  w.refreshAfterDate = new Date(Date.now() + ROUTE_REFRESH_MINUTES * 60000);
  w.url = `https://aviationweather.gov/gfa/`;
  const P = ROUTE_PARAM;
  // Header: route, altitude, departure, time en route
  const h = w.addStack(); h.centerAlignContent();
  rtxt(h, P.codes.map(disp).join(" → "), 14, "bold", R.white);
  const altTxt = P.fl && !ctx.prof.capped ? `FL${Math.round(P.alt / 100)}` : `${ftText(ctx.prof.top)} ft`;
  rtxt(h, `  ${altTxt}${P.ifr ? " IFR" : ""}${P.altAssumed ? " (assumed)" : ctx.prof.capped ? " (peak: short route)" : ""} · ${Math.round(ctx.D)} nm `, 11, "", P.altAssumed || ctx.prof.capped ? R.warn : R.label);
  h.addSpacer();
  // No ETE when part of the route can't be flown against the wind (never a made-up time)
  // Times that didn't settle between passes are marked approximate (~)
  rtxt(h, ctx.wstat && ctx.wstat.noProgress ? "ETE ?" : `ETE ${ctx.approx ? "~" : ""}${hm(ctx.eteMin)}${ctx.wstat && ctx.wstat.noWind ? "*" : ""}`, 11, "semi", ctx.wstat && (ctx.wstat.noProgress || ctx.wstat.noWind) || ctx.approx ? R.warn : R.text);
  w.addSpacer(2);
  const img = drawRoute(ctx);
  const ss = typeof Device !== "undefined" && Device.screenSize ? Device.screenSize() : null;
  const pad = typeof Device !== "undefined" && Device.isPad && Device.isPad();
  const iw = chartWidth(ss ? ss.width : 390, ss ? ss.height : 844, pad);
  const wi = w.addImage(img);
  wi.imageSize = new Size(iw, (iw * CH) / CW);
  w.addSpacer(3);
  // The lines under the chart compete for a fixed space (about 8 rows on a phone; "Not checked"
  // takes 2 when shown). Each gets a priority; the most important are shown, in this order on
  // screen, and what didn't fit is counted ("+N more", or "N lines not shown"), so a critical
  // warning (AFM limits, fuel, below-terrain, no ETE) is never pushed out by lower-priority lines.
  const items = [];   // { pri, hz?, draw(extra) }
  const add = (pri, draw, hz = false) => items.push({ pri, draw, hz });
  // Winds and temperatures at cruise
  // At cruise; a route too short to level off: around its peak
  const hasCruise = ctx.fine.some((p) => p.phase === "cruise");
  const cr = ctx.fine.filter((p) => (hasCruise ? p.phase === "cruise" : p.alt >= ctx.prof.top - 500) && p.hw !== null);
  if (cr.length) {
    // Temperatures: only those known (an unknown one is never 0 °C)
    const ts = cr.map((p) => p.oat).filter((v) => v !== null && Number.isFinite(v));
    const avg = cr.reduce((s, p) => s + p.hw, 0) / cr.length, max = Math.max(...cr.map((p) => p.hw)), minT = ts.length ? Math.min(...ts) : null, maxT = ts.length ? Math.max(...ts) : null;
    const fz = ctx.frz.filter((f) => f.ft !== null).map((f) => f.ft);
    add(90, () => rtxt(w, `${P.fl && !ctx.prof.capped ? `FL${Math.round(P.alt / 100)}` : ftText(ctx.prof.top)}: ${avg >= 0 ? "HW" : "TW"} ${Math.abs(Math.round(avg))} kt avg${max >= 5 && max - avg >= 5 ? `, HW max ${Math.round(max)}` : ""} · OAT ${minT === null ? "?" : `${Math.round(minT)}/${Math.round(maxT)}°C`}${fz.length ? ` · 0°C ${ftText(Math.min(...fz))}–${ftText(Math.max(...fz))}` : ""}`,
      10, "semi", max >= 30 ? R.warn : R.text));
  } else add(90, () => rtxt(w, "Winds aloft unavailable: ETE without wind", 10, "semi", R.warn));
  const ws = ctx.wstat;
  if (ws && ws.noProgress) add(98, () => rtxt(w, `⚠️ Wind at or above airspeed on ${Math.round((ws.noProgress / ws.segs) * 100)}% of the route: no ETE`, 10, "semi", R.warn));
  else if (ws && ws.noWind && ctx.model) add(70, () => rtxt(w, `* No model winds on ${Math.round((ws.noWind / ws.segs) * 100)}% of the route: no-wind time used there`, 9, "", R.warn));
  else if (ws && ws.slow) add(85, () => rtxt(w, `⚠️ Ground speed under ${FP_SLOW_KT} kt on ${Math.max(1, Math.round((ws.slow / ws.segs) * 100))}% of the route`, 10, "semi", R.warn));
  // Fuel (AFM climb and cruise, descent estimate; from the same profile as the times). Owner's
  // choice: the total only; what's left, and warnings, only when they say something. Without FUEL,
  // compared with full tanks (said). The reserve is the personal one chosen (RES, 45 min default),
  // at the chosen power's flow: not a finding of 14 CFR 91.151/91.167 fuel compliance (alternate,
  // conditions and actual fuel aren't known here).
  const fu = ctx.fuel, cf = ctx.cruiseFlags || {};
  // AFM cruise table: gray cells or outside the table are said, never shown as sure numbers
  const afmNote = cf.gray ? " · AFM: may not be achievable (hot)" : cf.tempOut ? " · temp outside AFM table" : cf.altOut ? " · alt outside AFM table" : "";
  const pw = `${P.power}% (${fu ? fu.gph : CRUISE[P.power].gph} gph)`;
  if (fu && fu.assumedFull) add(95, () => rtxt(w, `⛽ ~${Math.ceil(fu.total)} gal${fu.est ? "*" : ""} at ${pw}` +
    (fu.short ? ` · MORE THAN ${USABLE_GAL} USABLE` : fu.underRes ? ` · under ${fu.resMin} min reserve even from full tanks` : "") + afmNote,
    10, "semi", fu.short ? R.red : fu.underRes || afmNote ? R.warn : R.text, 2));
  else if (fu) add(95, () => rtxt(w, `⛽ ~${Math.ceil(fu.total)} of ${fu.start} gal${fu.est ? "*" : ""} at ${pw} · lands ~${Math.max(0, Math.floor(fu.land))}` +
    (fu.short ? " · NOT ENOUGH FUEL" : fu.underRes ? ` · under ${fu.resMin} min reserve` : "") + afmNote,
    10, "semi", fu.short ? R.red : fu.underRes || afmNote ? R.warn : R.text, 2));
  else add(95, () => rtxt(w, "⛽ Fuel: can't compute (wind ≥ airspeed in part)", 10, "semi", R.warn));
  // AFM limitations (Section 2)
  if (ctx.limits && ctx.limits.length) add(100, () => rtxt(w, `⚠️ ${ctx.limits.join(" · ")}`, 10, "semi", R.red, 2));
  // Cruising altitude rule (VFR 91.159 / IFR 91.179): only when the altitude doesn't fit the direction, or can't be judged
  if (ctx.vfr && ctx.vfr.text) add(60, () => rtxt(w, `⚠️ ${ctx.vfr.text}`, 10, "semi", R.warn, 2));
  // Oxygen (14 CFR 91.211), by cabin pressure altitude (= pressure altitude here: unpressurized).
  // Crew must USE oxygen; above 15,000 each occupant must be PROVIDED with it. Minutes compared
  // unrounded; shown rounded up when over 30.
  const ox = ctx.o2;
  if (ox && ox.a125.min > 0) {
    const t = (ms) => clockText(ms);
    if (ox.a14.min > 0) add(84, () => rtxt(w, `🫁 Cabin >14,000 ${t(ox.a14.first)}, ${Math.ceil(ox.a14.min)} min: crew O2 throughout${ox.a15.min > 0 ? "; >15,000 O2 for each occupant" : ""} (91.211)`, 10, "semi", R.warn));
    else if (ox.a125.min > 30) add(84, () => rtxt(w, `🫁 Cabin >12,500 ${t(ox.a125.first)}, ${Math.ceil(ox.a125.min)} min: crew O2 after 30 min (91.211)`, 10, "semi", R.warn));
    else add(30, () => rtxt(w, `🫁 Cabin >12,500 ${Math.floor(ox.a125.min)} min (crew O2 after 30 min, 91.211)`, 10, "semi", R.text));
  }
  // Best altitude from the model's winds
  // Wind-only time comparison (not a recommendation); what the faster altitude passes through
  const b = ctx.best;
  if (b && b.skipped) add(35, () => rtxt(w, `⏱ Altitude comparison skipped: ${b.skipped}`, 10, "", R.label));
  else if (b && b.none) add(40, () => rtxt(w, `⏱ Wind only: ${ftText(b.lo)}–${ftText(b.hi)} not compared: ${b.none}`, 10, "", R.warn));
  else if (b) {
    const save = Math.round(b.mine.min - b.fast.min);
    const notes = [...b.fast.hz, ...(b.fast.ice ? [`model icing est. ${b.fast.ice} nm`] : []), ...(b.fast.o2.a14.min > 0 ? ["O2 required"] : b.fast.o2.a125.min > 30 ? ["crew O2 >30 min"] : b.fast.o2.a125.min > 0 ? ["O2 if >30 min"] : [])];
    // "Nothing found there" only when the advisories and the icing estimate covered it all
    const none = b.hzComplete && !b.fast.incomplete ? " · no advisories or icing est. found there" : " · advisory/icing coverage incomplete there";
    if (save >= 3) add(40, () => rtxt(w, `⏱ Wind only: ${ftText(b.fast.alt)} ft ${save} min faster${notes.length ? ` · ${notes.join(", ")}` : none}`, 10, "semi", b.fast.hz.length || b.fast.ice > b.mine.ice || !notes.length && none.includes("incomplete") ? R.warn : R.text));
    else add(35, () => rtxt(w, `⏱ Wind only: no altitude ${ftText(b.lo)}–${ftText(b.hi)} saves 3 min or more`, 10, "", R.label));
  }
  // Hazards, worst first: below/near terrain (92), at your altitude (80), elsewhere (45)
  const lines = hazardLines(ctx);
  if (!lines.length) add(50, () => rtxt(w, ctx.gaps && ctx.gaps.length ? "Nothing found in the sources that loaded (see Not checked): not an all-clear"
    : "None found: G-AIRMETs, SIGMETs, CWAs, PIREPs, model icing est. Not an all-clear.", 10, "", R.label));
  lines.forEach((l) => add(l.rank >= 50 ? 92 : l.sev === "warn" ? 80 : 45, (extra) => rtxt(w, `${l.text}${extra || ""}`, 10, "semi", l.sev === "warn" ? R.warn : R.text), true));
  // Fit: the highest priorities first (the order lines were added breaks ties), drawn in screen order
  const budget = (gaps) => (gaps ? ROUTE_ROWS - 2 : ROUTE_ROWS);
  let gapsShown = !!(ctx.gaps && ctx.gaps.length);
  const pickRows = (n) => new Set(items.map((x, i) => [x, i]).sort((x, y) => y[0].pri - x[0].pri || x[1] - y[1]).slice(0, n).map(([x]) => x));
  let shown = pickRows(budget(gapsShown));
  if (shown.size < items.length && !gapsShown && items.some((x) => !shown.has(x) && !x.hz)) { gapsShown = true; shown = pickRows(budget(true)); }
  const hidden = items.filter((x) => !shown.has(x)), hidHz = hidden.filter((x) => x.hz).length, hidOther = hidden.length - hidHz;
  const lastHz = [...items].reverse().find((x) => x.hz && shown.has(x));
  for (const x of items) if (shown.has(x)) x.draw(x === lastHz && hidHz ? ` · +${hidHz} more` : "");
  if (hidOther) ctx.gaps = [...(ctx.gaps || []), `${hidOther} lower-priority line${hidOther > 1 ? "s" : ""} not shown`];
  w.addSpacer();
  // Sources and the advisory
  const src = Object.entries(SOURCES).filter(([, v]) => v !== "live" && v !== "reused");
  const srcNote = sourceNote(SOURCES, SOURCE_AGE);
  if (ctx.gaps && ctx.gaps.length) rtxt(w, `⚠️ Not checked: ${ctx.gaps.join(" · ")}`, 9, "semi", R.warn, 2);
  // The data sources always used (a credit, not a status): labelled so they never read as part of the warning
  // The performance assumptions, always said: AFM cruise table weight, descent estimate, and the
  // pressure altitude when no altimeter setting was found
  // Open-Meteo limit reached: said, with when it's asked again
  const omNote = OM_LIMIT ? `⚠️ Open-Meteo limit reached${omKind(OM_LIMIT.reason) ? ` (${omKind(OM_LIMIT.reason)})` : ""}: asked again after ${clockText(OM_LIMIT.until)}. ` : "";
  // Saved copies reused this run without asking again: the oldest one's age said (terrain and grid
  // positions don't change, so they aren't counted)
  const reusedAges = Object.entries(SOURCES).filter(([k, v]) => v === "reused" && !/^(terrain|nwspt)/.test(k)).map(([k]) => Number(SOURCE_AGE[k]) || 0);
  const reusedMax = reusedAges.length ? Math.max(...reusedAges) : 0;
  const reusedTxt = reusedMax >= 60000 ? `; this refresh reused copies up to ${reusedMax >= 3600000 ? `${(reusedMax / 3600000).toFixed(1).replace(/\.0$/, "")} h` : `${Math.round(reusedMax / 60000)} min`} old` : "";
  rtxt(w, `${omNote}${srcNote}Data: Model · G-AIRMET/SIGMET/CWA · METAR/TAF · PIREP · LAMP/MOS/NWS (each reused while current, 10 min–3 h${reusedTxt}) · ${zone()} · SR22T AFM est. (ice-free, cruise 3,400 lb, descent est.${ctx.paSrc ? "" : ", PA≈alt"}) · not a briefing`, 8, "", src.length || OM_LIMIT ? R.warn : R.faint, OM_LIMIT ? 3 : 2);
  return w;
}

function routeError(msg) {
  const w = new ListWidget();
  w.backgroundColor = R.bg1;
  rtxt(w, "✈️ TDW Route", 13, "bold", R.label);
  w.addSpacer(8);
  rtxt(w, `⚠️ ${msg}`, 12, "", R.warn, 4);
  w.addSpacer();
  rtxt(w, "Parameter: FROM [VIA ...] TO ALTITUDE [time] [IFR] [55%/65%/85%] [FUEL80] [RES60], e.g. \"T82 MTJ 14000\", \"TDW CDS SNL 9500\" or \"TDW SNL 9000 IFR 65% FUEL70\"", 9, "", R.label, 3);
  rtxt(w, "Advisory only · get a full briefing", 9, "", R.faint);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60000);
  return w;
}

// Footer warning for sources that weren't live: "" when all were. A source can be split by area
// (several MOS or TAF requests): partly saved copy, partly missing, said once.
// "reused" (a recent saved guidance run or airport position, by design) isn't a warning; the data
// credit says guidance runs are reused. ages: name -> ms; the oldest saved copy is said.
function sourceNote(sources, ages = {}) {
  const src = Object.entries(sources).filter(([, v]) => v !== "live" && v !== "reused");
  const NAMES = { stations: "METAR/TAF", cwa: "CWA", pirep: "PIREP", gairmet: "G-AIRMET", sigmet: "SIGMET", metar: "METAR", taf: "TAF", terrain: "terrain", model: "model", lamp: "LAMP", mos: "GFS MOS", nws: "NWS" };
  const grp = (st) => [...new Set(src.filter(([, v]) => v === st).map(([k]) => NAMES[k.replace(/-.*$/, "")] || k))];
  const cached = grp("cached"), failed = grp("failed"), both = cached.filter((n) => failed.includes(n)), time = grp("time").filter((n) => !failed.includes(n));
  const onlyC = cached.filter((n) => !both.includes(n)), onlyF = failed.filter((n) => !both.includes(n));
  const oldest = Math.max(0, ...src.filter(([, v]) => v === "cached").map(([k]) => Number(ages[k]) || 0));
  const ageTxt = oldest >= 3600000 ? ` (up to ${Math.round(oldest / 3600000)} h old)` : oldest >= 60000 ? ` (up to ${Math.round(oldest / 60000)} min old)` : "";
  return src.length ? `⚠️ ${[onlyC.length ? `saved copy${ageTxt}: ${onlyC.join(", ")}` : "",
    both.length ? `${both.join(", ")}: part saved copy, part didn't load` : "",
    onlyF.length ? `didn't load: ${onlyF.join(", ")}` : "", time.length ? `out of time: ${time.join(", ")}` : ""].filter(Boolean).join(" · ")}${time.length || failed.some((n) => n === "TAF" || n === "METAR") ? " (part of the strip)" : ""}. ` : "";
}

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
