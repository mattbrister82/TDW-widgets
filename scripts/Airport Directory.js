// Generated from src/widgets/directory.js by src/build.mjs. Edit the files in src/, then run: node src/build.mjs
// Airport Directory — offline airport data for the TDW widgets (Scriptable)
// Run this once in the Scriptable app (tap ▶︎), then again every few months.
// It downloads the FAA's airport data (NASR: US airports with runways, declared distances,
// displaced thresholds and magnetic variation), as converted and published by this repo's GitHub
// job every 28-day cycle, and the free OurAirports database (ourairports.com), which fills in
// airports the FAA data doesn't have. Both are saved in small files in Scriptable's iCloud folder
// ("Airport Data" folder), so iPhone and iPad both get them. The TDW widgets look airports up
// there first and only go online for airports it doesn't have.
// Advisory only: not a certified navigation database; check official sources and NOTAMs.
//
// Safe updates: the FAA set is checked against its manifest (size, SHA-256, counts, cycle); the
// OurAirports files are checked completely (HTTP status, columns, complete records,
// counts, airports and runways matching) before anything is written; the new data goes into its
// own folder, every file is read back, and only then does "current.json" switch to it. The
// previous data is kept, so an interrupted or failed update never leaves the widgets without data.
// One source failing: the other is installed alone only when the data in use doesn't have the failed
// one (a first run); otherwise nothing changes, so FAA data is never replaced by OurAirports alone.
// Layout and record format: src/core/airport-data.js.
//
// Not a widget: run it in the app. It takes 10–30 seconds.

const COUNTRIES = ["US"];          // add e.g. "CA", "MX", "BS" if you fly there
const TYPES = ["small_airport", "medium_airport", "large_airport"]; // no heliports / seaplane bases
const SOURCES = [
  "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/",
  "https://davidmegginson.github.io/ourairports-data/",
];
const FAA_RELEASES = "https://api.github.com/repos/mattbrister82/TDW-widgets/releases?per_page=30";
let NET_OK = () => true;           // used by the shared reader (no time limit here)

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

// ---------- Airport data importer (Airport Directory script only) ----------
// Builds and validates the airport database from the OurAirports CSV files (layout and record
// format: core/airport-data.js). Pure functions: nothing here downloads or writes files.

// Strict CSV reader: quoted fields, "" escapes, commas and line breaks inside quotes, a byte order
// mark. Reports what a truncated or damaged download looks like instead of guessing:
// quoteOpen = the text ends inside a quoted field; bad = rows whose field count differs from the
// header; lastBad = the final row is incomplete; endsClean = the text ends with a line break.
function parseCsvStrict(text) {
  const t = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(field); field = "";
      rows.push(row); row = [];
    } else field += c;
  }
  const endsClean = !q && (t.endsWith("\n") || t.endsWith("\r"));
  if (field || row.length) { row.push(field); rows.push(row); }
  const blank = (r) => r.length === 1 && r[0] === "";             // an empty line: not a record
  const header = (rows.shift() || []).map((h) => h.trim());
  const n = header.length;
  const recs = rows.filter((r) => !blank(r));
  const bad = recs.filter((r) => r.length !== n).length;
  const last = recs.length ? recs[recs.length - 1] : null;
  return { header, rows: recs.filter((r) => r.length === n), bad, quoteOpen: q, endsClean, lastBad: !!last && last.length !== n };
}

const AIRPORT_COLUMNS = ["ident", "type", "latitude_deg", "longitude_deg", "elevation_ft", "iso_country", "gps_code", "local_code", "icao_code"];
const RUNWAY_COLUMNS = ["airport_ident", "length_ft", "surface", "closed", "le_ident", "le_latitude_deg", "le_longitude_deg",
  "le_elevation_ft", "le_heading_degT", "le_displaced_threshold_ft", "he_ident", "he_latitude_deg", "he_longitude_deg",
  "he_elevation_ft", "he_heading_degT", "he_displaced_threshold_ft"];
// Whole-world files (OurAirports, December 2026: about 80,000 airports and 47,000 runways). Far
// fewer means a partial file, whatever its size.
const MIN_AIRPORT_ROWS = 40000, MIN_RUNWAY_ROWS = 25000;
const MAX_DROP = 0.10;            // more than 10% fewer airports or runways than the previous data: refused

// Checks one downloaded file. Returns a list of problems (empty = usable).
function csvProblems(name, p, required, minRows) {
  const out = [];
  const missing = required.filter((c) => !p.header.includes(c));
  if (missing.length) out.push(`${name}: missing columns ${missing.join(", ")}`);
  if (p.quoteOpen) out.push(`${name}: ends inside a quoted field (incomplete download)`);
  if (p.lastBad || !p.endsClean) out.push(`${name}: last record incomplete (incomplete download)`);
  if (p.bad > Math.max(5, p.rows.length * 0.001)) out.push(`${name}: ${p.bad} malformed records`);
  if (p.rows.length < minRows) out.push(`${name}: only ${p.rows.length} records (expected over ${minRows})`);
  return out;
}

// True bearing from point a to point b, degrees.
function trueBearing(la1, lo1, la2, lo2) {
  const r = Math.PI / 180;
  const y = Math.sin((lo2 - lo1) * r) * Math.cos(la2 * r);
  const x = Math.cos(la1 * r) * Math.sin(la2 * r) - Math.sin(la1 * r) * Math.cos(la2 * r) * Math.cos((lo2 - lo1) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}
// Distance in feet between two points (haversine)
function feetBetween(la1, lo1, la2, lo2) {
  const r = Math.PI / 180, dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return 20902231 * 2 * Math.asin(Math.sqrt(h));
}
const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);
// Runway end pair: numbers 01-36, 18 apart, sides L-R / R-L / C-C / none
function rwyIdsOk(le, he) {
  const m = [le, he].map((i) => String(i || "").trim().toUpperCase().match(/^(0?[1-9]|[12]\d|3[0-6])([LRC]?)$/));
  if (!m[0] || !m[1]) return false;
  return Math.abs(+m[0][1] - +m[1][1]) === 18 && ({ L: "R", R: "L", C: "C", "": "" })[m[0][2]] === m[1][2];
}
const angDiff = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

// Builds the whole database in memory from the two CSV texts, validating everything. Nothing is
// written here. opts: {countries, types, prev: {airports, runways} of the data in use, gen, now}.
// Returns {ok, problems, shards: {c: {code: record}}, manifest}.
function buildAirportData(apText, rwText, opts) {
  const problems = [];
  const ap = parseCsvStrict(apText), rw = parseCsvStrict(rwText);
  problems.push(...csvProblems("airports.csv", ap, AIRPORT_COLUMNS, MIN_AIRPORT_ROWS));
  problems.push(...csvProblems("runways.csv", rw, RUNWAY_COLUMNS, MIN_RUNWAY_ROWS));
  if (problems.length) return { ok: false, problems };
  const A = Object.fromEntries(ap.header.map((h, i) => [h, i])), R = Object.fromEntries(rw.header.map((h, i) => [h, i]));
  const rejected = {}, sample = [];
  const reject = (id, why) => { rejected[why] = (rejected[why] || 0) + 1; if (sample.length < 200) sample.push([id, why]); };
  // Airports
  const world = new Set(), airports = {};
  for (const f of ap.rows) {
    const ident = String(f[A.ident] || "").trim().toUpperCase();
    if (ident) world.add(ident);
    if (!opts.countries.includes(f[A.iso_country]) || !opts.types.includes(f[A.type])) continue;
    if (!/^[A-Z0-9-]{2,10}$/.test(ident)) { reject(ident || "?", "airport: missing or invalid ident"); continue; }
    if (airports[ident]) { reject(ident, "airport: duplicate ident"); airports[ident].dup = true; continue; }
    const lat = num(f[A.latitude_deg]), lon = num(f[A.longitude_deg]);
    if (!latLonOk(lat, lon)) { reject(ident, "airport: invalid coordinates"); continue; }
    let elev = num(f[A.elevation_ft]);
    if (String(f[A.elevation_ft] || "").trim() !== "" && !elevOk(elev)) { reject(ident, "airport: invalid elevation (left unknown)"); elev = null; }
    if (!elevOk(elev)) elev = null;
    const code = (v) => String(v || "").toUpperCase().trim();
    airports[ident] = { ident, lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4, elev, rwys: [], seen: {},
      keys: [[ident, 0], [code(f[A.icao_code]), 1], [code(f[A.gps_code]), 2], [code(f[A.local_code]), 3]].filter(([k]) => /^[A-Z0-9]{2,7}$/.test(k)) };
  }
  for (const id of Object.keys(airports)) if (airports[id].dup) delete airports[id];   // contradictory: neither kept
  // Runways must belong to airports in the airport file (both files from the same download)
  const linked = rw.rows.filter((f) => world.has(String(f[R.airport_ident] || "").trim().toUpperCase())).length;
  if (linked < rw.rows.length * 0.98) problems.push(`runways.csv: ${rw.rows.length - linked} runways name airports not in airports.csv (files don't match)`);
  let closed = 0;
  for (const f of rw.rows) {
    const a = airports[String(f[R.airport_ident] || "").trim().toUpperCase()];
    if (!a) continue;
    if (String(f[R.closed]).trim() === "1") { closed++; continue; }
    const surf = surfaceKind(f[R.surface]);
    if (surf === "water") continue;
    const le = String(f[R.le_ident] || "").trim().toUpperCase().replace(/^(\d)(?!\d)/, "0$1");
    const he = String(f[R.he_ident] || "").trim().toUpperCase().replace(/^(\d)(?!\d)/, "0$1");
    const tag = `${a.ident} ${le}/${he}`;
    if (!rwyIdsOk(le, he)) { reject(tag, "runway: invalid or non-reciprocal identifiers"); continue; }
    const len = num(f[R.length_ft]);
    if (len === null || len <= 0 || len > 20000) { reject(tag, "runway: missing, zero, negative or impossible length"); continue; }
    // Displaced thresholds: blank = unknown (never 0); negative or not shorter than the runway: dropped
    const dt = (v) => {
      if (String(v || "").trim() === "") return null;
      const d = num(v);
      if (d === null || d < 0 || d >= len) { reject(tag, "runway: invalid displaced threshold (left unknown)"); return null; }
      return d;
    };
    const dl = dt(f[R.le_displaced_threshold_ft]), dh = dt(f[R.he_displaced_threshold_ft]);
    const el = (v) => { if (String(v || "").trim() === "") return null; const e = num(v); if (!elevOk(e)) { reject(tag, "runway: invalid end elevation (left unknown)"); return null; } return e; };
    const e1 = el(f[R.le_elevation_ft]), e2 = el(f[R.he_elevation_ft]);
    // Headings, all TRUE except "number": published, else the reciprocal of the other end's,
    // else the bearing between valid, separate end coordinates, else runway number x 10 (magnetic)
    const hd = (v) => { const h = num(v); return h !== null && h >= 0 && h <= 360 ? h % 360 : null; };
    let hl = hd(f[R.le_heading_degT]), hh = hd(f[R.he_heading_degT]), src = "data";
    if (hl !== null && hh !== null && angDiff(hl, (hh + 180) % 360) > 10) { reject(tag, "runway: published headings not reciprocal (not used)"); hl = hh = null; }
    if (hl !== null && hh === null) { hh = (hl + 180) % 360; src = "recip"; }
    else if (hh !== null && hl === null) { hl = (hh + 180) % 360; src = "recip"; }
    if (hl === null) {
      const p = [f[R.le_latitude_deg], f[R.le_longitude_deg], f[R.he_latitude_deg], f[R.he_longitude_deg]].map(num);
      const ok = latLonOk(p[0], p[1]) && latLonOk(p[2], p[3]);
      const d = ok ? feetBetween(p[0], p[1], p[2], p[3]) : 0;
      if (ok && d >= 300 && d <= len * 1.5 + 500 && d >= len * 0.5) { hl = trueBearing(p[0], p[1], p[2], p[3]); hh = trueBearing(p[2], p[3], p[0], p[1]); src = "coords"; }
      else {
        if (ok) reject(tag, "runway: end coordinates coincident or don't match the length (not used)");
        const n = (id) => +id.match(/^\d+/)[0];
        hl = n(le) * 10 % 360; hh = n(he) * 10 % 360; src = "number";
      }
    }
    const key = `${le}/${he}`, recd = [le, he, r1(hl), r1(hh), Math.round(len), Math.round(len - (dl ?? 0)), Math.round(len - (dh ?? 0)),
      r1(e1), r1(e2), surf, src === "number" ? 1 : 0, dl === null ? null : Math.round(dl), dh === null ? null : Math.round(dh), src];
    const prev = a.seen[key];
    if (prev) {
      // The whole record (length, distances, headings, elevations, surface, thresholds), not just the length
      if (JSON.stringify(prev.rec) === JSON.stringify(recd)) reject(tag, "runway: duplicate record (one kept)");
      else { reject(tag, "runway: contradictory duplicate records (neither kept)"); prev.bad = true; }
      continue;
    }
    a.seen[key] = { rec: recd };
  }
  let runways = 0, count = 0;
  const claims = {};                                   // code -> [[ident, rank]]
  for (const a of Object.values(airports)) {
    a.rwys = Object.values(a.seen).filter((s) => !s.bad).map((s) => s.rec);
    if (a.elev === null && !a.rwys.length) continue;   // nothing a widget could use
    count++; runways += a.rwys.length;
    for (const [k, rank] of a.keys) (claims[k] = claims[k] || []).push([a.ident, rank]);
  }
  // Codes: the best rank wins; several different airports at that rank: ambiguous
  const shards = {};
  let ambiguous = 0;
  for (const [k, list] of Object.entries(claims)) {
    const best = Math.min(...list.map((x) => x[1]));
    const ids = [...new Set(list.filter((x) => x[1] === best).map((x) => x[0]))];
    let rec;
    if (ids.length > 1) { rec = { amb: ids.sort() }; ambiguous++; reject(k, `code: claimed by ${ids.length} airports (${ids.join(", ")})`); }
    else { const a = airports[ids[0]]; rec = [a.lat, a.lon, a.elev, a.rwys, a.ident]; }
    (shards[k.slice(-1)] = shards[k.slice(-1)] || {})[k] = rec;
  }
  // Counts against the data in use: a big drop means a bad download, not airports closing
  const prev = opts.prev || {};
  if (num(prev.airports) && count < prev.airports * (1 - MAX_DROP)) problems.push(`only ${count} airports (the data in use has ${prev.airports})`);
  if (num(prev.runways) && runways < prev.runways * (1 - MAX_DROP)) problems.push(`only ${runways} runways (the data in use has ${prev.runways})`);
  if (count < 1000) problems.push(`only ${count} airports for ${opts.countries.join(", ")}`);
  const manifest = {
    // The OurAirports part, records in the schema 2 format (Airport Directory merges it)
    schema: 2, gen: opts.gen, downloaded: new Date(opts.now).toISOString(),
    source: "OurAirports (ourairports.com, public domain): not FAA-verified", sourceUrl: opts.sourceUrl || null,
    sourceModified: opts.sourceModified || null, countries: opts.countries, types: opts.types,
    airports: count, runways, closedRunwaysSkipped: closed, ambiguousCodes: ambiguous,
    files: Object.fromEntries(Object.entries(shards).map(([c, s]) => [c, Object.keys(s).length])),
    validation: { airportRows: ap.rows.length, runwayRows: rw.rows.length, malformedRows: ap.bad + rw.bad, rejected },
    rejectedSample: sample,
  };
  return { ok: problems.length === 0, problems, shards, manifest };
}


// ---------- SHA-256 (no crypto in Scriptable) ----------
// Used by Airport Directory (the FAA data set) and Update TDW Widgets (each script of a release),
// both checked against the SHA-256 and byte count published with them. Unit-tested against Node's
// crypto (tests/unit/airport-faa.test.mjs).

// SHA-256 of a string's UTF-8 bytes, as lowercase hex (no crypto in Scriptable)
function sha256Hex(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const d = str.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
    }
    if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;           // a lone surrogate, as UTF-8 encoders do
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  const n = bytes.length, total = Math.ceil((n + 9) / 64) * 64;
  const m = new Uint8Array(total);
  m.set(bytes); m[n] = 0x80;
  const bits = n * 8;
  for (let i = 0; i < 8; i++) m[total - 1 - i] = Math.floor(bits / 2 ** (8 * i)) & 255;
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const W = new Uint32Array(64);
  const rotr = (x, r) => (x >>> r) | (x << (32 - r));
  for (let o = 0; o < total; o += 64) {
    for (let t = 0; t < 16; t++) W[t] = (m[o + 4 * t] << 24) | (m[o + 4 * t + 1] << 16) | (m[o + 4 * t + 2] << 8) | m[o + 4 * t + 3];
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

// UTF-8 byte count of a string (the manifest's "bytes")
function utf8Bytes(str) {
  let n = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) n += 1; else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length && str.charCodeAt(i + 1) >= 0xdc00 && str.charCodeAt(i + 1) <= 0xdfff) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

// ---------- FAA airport data (Airport Directory) ----------
// The FAA's airport data (NASR), converted by this repo's GitHub job (tools/nasr/) and published as
// a GitHub release "airport-data-<cycle>": airport-data.json (the set, schema 3) and
// airport-data-manifest.json (cycle, byte count, SHA-256, counts). Airport Directory downloads both,
// checks the set completely against its manifest, and merges it with OurAirports:
//   - every FAA airport is stored under its FAA id, and under its ICAO id (the set's aliases)
//   - an OurAirports code is kept only when the FAA data doesn't have it; an OurAirports airport the
//     FAA data has (same code, or its K-code's FAA id, within 2 nm) gets the FAA record
//   - non-US and FAA-missing airports stay OurAirports records, marked "oa"
// Either source alone is still installed (the other's failure is recorded); neither: nothing changes.
// Needs core/airport-data.js (num, latLonOk), core/airport-import.js (feetBetween) and core/sha256.js.

const FAA_SET_SCHEMA = 3;
const FAA_MIN = { airports: 11500, runways: 13300 };   // as tools/nasr/convert.mjs
const FAA_MATCH_FT = 2 * 6076;                         // OurAirports and FAA positions: within 2 nm

// FAA NASR data takes effect at 0901 UTC on its cycle date (28-day cycle).
const faaEffectiveMs = (cycle) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(cycle || ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 9, 1) : NaN;
};
// "2026/11/26" (the FAA's EFF_DATE) or "2026-11-26" -> "2026-11-26"; else null
const faaDate = (s) => { const m = /^(\d{4})[-/](\d{2})[-/](\d{2})$/.exec(String(s || "").trim()); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };

// Every "airport-data-YYYY-MM-DD" release from a GitHub releases list with both files attached
// (drafts and pre-releases never), newest cycle first.
function faaReleases(list) {
  if (!Array.isArray(list)) return [];
  const ok = list.filter((r) => r && !r.draft && !r.prerelease && /^airport-data-\d{4}-\d{2}-\d{2}$/.test(String(r.tag_name || "")))
    .map((r) => {
      const a = (n) => (Array.isArray(r.assets) ? r.assets : []).find((x) => x && x.name === n);
      const set = a("airport-data.json"), man = a("airport-data-manifest.json");
      return set && man && set.browser_download_url && man.browser_download_url
        ? { tag: r.tag_name, cycle: r.tag_name.slice(13), setUrl: set.browser_download_url, manifestUrl: man.browser_download_url } : null;
    }).filter(Boolean).sort((x, y) => (x.cycle < y.cycle ? 1 : x.cycle > y.cycle ? -1 : 0));
  return ok;
}
// The newest release in effect at now (ms): a cycle published early is never used before 0901Z on
// its date. null when none is. Also: { pending } — the newest cycle not yet in effect, if any.
function pickFaaRelease(list, now) {
  const all = faaReleases(list);
  const t = Number.isFinite(now) ? now : Date.now();
  const inForce = all.filter((r) => faaEffectiveMs(r.cycle) <= t);
  const later = all.filter((r) => !(faaEffectiveMs(r.cycle) <= t));
  const pick = inForce[0] || null;
  return { release: pick, pending: later.length ? later[0].cycle : null };
}

// Checks the downloaded set completely against its manifest. Returns {ok, problems, set}.
// prevCycle: the FAA cycle in use (an older set is refused, the same one is fine). tag: the release
// it came from ("airport-data-<cycle>"); the tag, the manifest and the set must name one cycle, and
// the FAA's effective date in it must be that cycle's date. now (ms): a set not yet in effect is refused.
function checkFaaSet(text, manifest, prevCycle, tag, now) {
  const problems = [];
  const m = manifest && typeof manifest === "object" ? manifest : null;
  if (!m || m.schema !== FAA_SET_SCHEMA || m.file !== "airport-data.json") return { ok: false, problems: ["FAA manifest missing or not schema 3"] };
  if (typeof text !== "string" || !text) return { ok: false, problems: ["FAA set: empty download"] };
  if (num(m.bytes) !== utf8Bytes(text)) problems.push(`FAA set: ${utf8Bytes(text)} bytes, manifest says ${m.bytes} (incomplete download)`);
  if (!/^[0-9a-f]{64}$/.test(String(m.sha256 || "")) || sha256Hex(text) !== m.sha256) problems.push("FAA set: SHA-256 doesn't match the manifest");
  if (problems.length) return { ok: false, problems };
  let set;
  try { set = JSON.parse(text); } catch (e) { return { ok: false, problems: ["FAA set: not valid JSON"] }; }
  if (!set || set.schema !== FAA_SET_SCHEMA || set.source !== "faa-nasr" || set.cycle !== m.cycle || !/^\d{4}-\d{2}-\d{2}$/.test(String(set.cycle))
    || !set.records || typeof set.records !== "object" || !set.aliases || typeof set.aliases !== "object") return { ok: false, problems: ["FAA set: not a schema 3 FAA set, or not the manifest's cycle"] };
  const recs = Object.values(set.records);
  const runways = recs.reduce((n, r) => n + (Array.isArray(r) && Array.isArray(r[3]) ? r[3].length : 0), 0);
  const c = m.counts || {};
  if (recs.length !== num(c.airports)) problems.push(`FAA set: ${recs.length} airports, manifest says ${c.airports}`);
  if (runways !== num(c.runways)) problems.push(`FAA set: ${runways} runways, manifest says ${c.runways}`);
  if (Object.keys(set.aliases).length !== num(c.aliases)) problems.push(`FAA set: ${Object.keys(set.aliases).length} aliases, manifest says ${c.aliases}`);
  if (recs.length < FAA_MIN.airports || runways < FAA_MIN.runways) problems.push(`FAA set: only ${recs.length} airports, ${runways} runways`);
  if (prevCycle && set.cycle < prevCycle) problems.push(`FAA set ${set.cycle} is older than the one in use (${prevCycle})`);
  if (tag !== undefined && tag !== `airport-data-${set.cycle}`) problems.push(`FAA set: release ${tag} holds cycle ${set.cycle}`);
  if (faaDate(set.effective) !== set.cycle || (m.effective !== undefined && faaDate(m.effective) !== set.cycle)) problems.push(`FAA set: effective date ${set.effective} isn't cycle ${set.cycle}`);
  if (now !== undefined && !(faaEffectiveMs(set.cycle) <= now)) problems.push(`FAA set ${set.cycle} isn't in effect yet (from 0901Z on ${set.cycle})`);
  return { ok: problems.length === 0, problems, set };
}

// Merges OurAirports shards (buildAirportData; or null) and an FAA set (checkFaaSet; or null) into
// phone shards. FAA record: [lat, lon, elev, runways, FAA id, magVarEast|null, "faa", cycle];
// OurAirports record: [lat, lon, elev, runways, ident, null, "oa"]; ambiguous: {amb: [...]}.
function mergeAirportData(oaShards, faaSet) {
  const out = {};
  const put = (k, rec) => { (out[k.slice(-1)] = out[k.slice(-1)] || {})[k] = rec; };
  const faaRec = {}, stats = { faaAirports: 0, faaRunways: 0, oaAirports: 0, oaRunways: 0, oaMatched: 0, ambiguous: 0 };
  if (faaSet) {
    for (const [id, r] of Object.entries(faaSet.records)) {
      if (!Array.isArray(r) || !latLonOk(num(r[0]), num(r[1])) || !Array.isArray(r[3])) continue;
      faaRec[id] = [r[0], r[1], r[2], r[3], id, num(r[5]), "faa", faaSet.cycle];
      put(id, faaRec[id]); stats.faaAirports++; stats.faaRunways += r[3].length;
    }
    for (const [k, v] of Object.entries(faaSet.aliases)) {
      if (faaRec[k]) continue;                                  // an FAA id wins over an alias
      if (typeof v === "string" && faaRec[v]) put(k, faaRec[v]);
      else if (v && Array.isArray(v.amb)) { put(k, { amb: v.amb.map(String) }); stats.ambiguous++; }
    }
  }
  const has = (k) => !!(out[k.slice(-1)] && out[k.slice(-1)][k]);
  const near = (rec, f) => feetBetween(num(rec[0]), num(rec[1]), num(f[0]), num(f[1])) <= FAA_MATCH_FT;
  const oaIdents = new Set();
  for (const shard of Object.values(oaShards || {})) {
    for (const [k, rec] of Object.entries(shard)) {
      if (has(k)) continue;                                     // the FAA data has this code
      if (!Array.isArray(rec)) { put(k, rec); if (rec && rec.amb) stats.ambiguous++; continue; }
      // The same airport in the FAA data: its K-code's FAA id, or its OurAirports ident
      const ident = String(rec[4] || "");
      const cand = [k.length === 4 && k[0] === "K" ? k.slice(1) : null, ident, ident.length === 4 && ident[0] === "K" ? ident.slice(1) : null]
        .filter((c) => c && faaRec[c] && near(rec, faaRec[c]));
      if (cand.length) { put(k, faaRec[cand[0]]); stats.oaMatched++; continue; }
      put(k, [rec[0], rec[1], rec[2], rec[3], rec[4], null, "oa"]);
      if (!oaIdents.has(ident)) { oaIdents.add(ident); stats.oaAirports++; stats.oaRunways += Array.isArray(rec[3]) ? rec[3].length : 0; }
    }
  }
  return { shards: out, stats };
}

// One file, with its HTTP status and Last-Modified date. Throws on a failed request.
async function download(base, name) {
  const req = new Request(base + name);
  req.timeoutInterval = 120;
  const text = await req.loadString();
  const res = req.response || {};
  const status = num(res.statusCode);
  if (status !== null && status !== 200) throw new Error(`${name}: HTTP ${status}`);
  const h = res.headers || {};
  const modified = h["Last-Modified"] || h["last-modified"] || null;
  return { text, modified };
}

// Both files from the same source (so they belong together), first source that answers fully
async function downloadBoth() {
  const errors = [];
  for (const base of SOURCES) {
    try {
      const a = await download(base, "airports.csv");
      const r = await download(base, "runways.csv");
      return { base, a, r };
    } catch (e) { errors.push(`${base}: ${e.message || e}`); }
  }
  throw Object.assign(new Error(`Download failed: ${errors.join("; ")}`), { stage: "download" });
}

// The FAA set: the newest release in effect now, its manifest, then the set, checked. Throws with
// stage "faa". pending: a newer cycle already published but not yet in effect (reported, not used).
async function downloadFaa(prevCycle, now) {
  const get = async (url, json) => {
    const req = new Request(url);
    req.timeoutInterval = 120;
    req.headers = { "User-Agent": "TDW-widgets Airport Directory", Accept: json ? "application/vnd.github+json" : "*/*" };
    const text = await req.loadString();
    const status = num((req.response || {}).statusCode);
    if (status !== null && status !== 200) throw new Error(`HTTP ${status}`);
    return text;
  };
  try {
    const { release: rel, pending } = pickFaaRelease(JSON.parse(await get(FAA_RELEASES, true)), now);
    if (!rel) throw Object.assign(new Error(pending ? `no FAA data set in effect yet (cycle ${pending} takes effect at 0901Z on ${pending})` : "no published FAA data set found"), { pending });
    const manifest = JSON.parse(await get(rel.manifestUrl, false));
    const text = await get(rel.setUrl, false);
    const c = checkFaaSet(text, manifest, prevCycle, rel.tag, now);
    if (!c.ok) throw Object.assign(new Error(c.problems.join("; ")), { pending });
    return { set: c.set, manifest, tag: rel.tag, pending };
  } catch (e) { throw Object.assign(new Error(`FAA data: ${e.message || e}`), { stage: "faa", pending: e.pending || null }); }
}

// The data in use: OurAirports counts (to catch a much smaller, broken download), FAA cycle
async function inUse(fm) {
  const s = (await airportDataSources(fm)).find((x) => x.meta);
  if (!s) return { oa: {}, faa: null, hasOa: false };
  if (s.schema === 3) {
    const src = s.meta.sources || {};
    return { oa: src.oa ? { airports: num(src.oa.airports), runways: num(src.oa.runways) } : {}, hasOa: !!src.oa,
      faa: src.faa || null };
  }
  return { oa: { airports: num(s.meta.airports), runways: s.schema === 2 ? num(s.meta.runways) : null }, faa: null, hasOa: true };
}

// One update at a time: a lock in the data folder, renewed at each stage, abandoned when not renewed
// for UPDATE_LOCK_MIN. iCloud delivers it late, so two devices can still both run: the re-check of
// current.json before switching (install) is what keeps their data from mixing.
const UPDATE_LOCK_MIN = 10;
const KEEP_NEW_GEN_MS = 3600000;            // a generation under an hour old is never removed (another device's)
function takeUpdateLock(fm) {
  const base = fm.joinPath(fm.documentsDirectory(), AIRPORT_DATA_DIR);
  if (!fm.fileExists(base)) fm.createDirectory(base, true);
  const f = fm.joinPath(base, "update-lock.json");
  const busy = (m) => Object.assign(new Error(m), { stage: "busy" });
  if (fm.fileExists(f) && fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(f) && !fm.isFileDownloaded(f)) {
    throw busy("Couldn't check for another update (its lock is still arriving from iCloud). Try again shortly");
  }
  let l = null;
  try { l = fm.fileExists(f) ? JSON.parse(fm.readString(f)) : null; } catch (e) { l = null; }
  let last = l ? Math.max(Date.parse(l.started) || 0, Date.parse(l.beat) || 0) : NaN;
  if (!l && fm.fileExists(f)) { try { last = fm.modificationDate(f).getTime(); } catch (e) { last = Date.now(); } }   // unreadable: by its file date
  if (Math.abs(Date.now() - last) < UPDATE_LOCK_MIN * 60000) {
    throw busy(`Another update is running (on this or another device; started or last active under ${UPDATE_LOCK_MIN} minutes ago). Try again later`);
  }
  const me = { started: new Date().toISOString(), beat: new Date().toISOString(), id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
  fm.writeString(f, JSON.stringify(me));
  return {
    // Still ours (else another device took over: stop, nothing switched), then renewed
    beat() {
      let c = null;
      try { c = JSON.parse(fm.readString(f)); } catch (e) { c = null; }
      if (!c || c.id !== me.id) throw Object.assign(new Error("Another device took over the update"), { stage: "busy" });
      me.beat = new Date().toISOString();
      fm.writeString(f, JSON.stringify(me));
    },
    release() { try { const c = JSON.parse(fm.readString(f)); if (c && c.id === me.id) fm.remove(f); } catch (e) { /* expires */ } },
  };
}
// A generation's time from its name ("20261209T220000Z" or, from now on, "20261209T220000123Z"); NaN if unreadable
function genTime(g) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})?Z$/.exec(String(g || ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +(m[7] || 0)) : NaN;
}

// Writes a generation, reads it back, then switches current.json to it, unless another update
// switched it meanwhile (startGen: current.json's generation when this run began). Returns the size.
async function install(fm, built, startGen, beat = () => {}) {
  const base = fm.joinPath(fm.documentsDirectory(), AIRPORT_DATA_DIR);
  if (!fm.fileExists(base)) fm.createDirectory(base, true);
  const gen = built.manifest.gen, dir = fm.joinPath(base, `gen-${gen}`);
  let bytes = 0;
  try {
    if (fm.fileExists(dir)) fm.remove(dir);
    fm.createDirectory(dir, true);
    for (const [c, shard] of Object.entries(built.shards)) {
      const s = JSON.stringify(shard);
      bytes += s.length;
      fm.writeString(fm.joinPath(dir, `${c}.json`), s);
    }
    // Every file read back and complete before the manifest (which makes the folder usable)
    for (const [c, n] of Object.entries(built.manifest.files)) {
      const back = JSON.parse(fm.readString(fm.joinPath(dir, `${c}.json`)));
      if (Object.keys(back).length !== n) throw new Error(`${c}.json: ${Object.keys(back).length} of ${n} entries written`);
    }
    fm.writeString(fm.joinPath(dir, "manifest.json"), JSON.stringify(built.manifest));
    if (JSON.parse(fm.readString(fm.joinPath(dir, "manifest.json"))).gen !== gen) throw new Error("manifest not written");
  } catch (e) {
    try { if (fm.fileExists(dir)) fm.remove(dir); } catch (e2) { /* left for the next run to replace */ }
    throw Object.assign(new Error(`Couldn't save the new data (${e.message || e})`), { stage: "write" });
  }
  // Switch: the previous generation stays as the fallback
  const ptrPath = fm.joinPath(base, "current.json");
  try { beat(); } catch (e) { try { fm.remove(dir); } catch (e2) { /* removed later */ } throw e; }
  const old = await dataJson(fm, ptrPath);
  if ((old && genOk(old.gen) ? old.gen : null) !== (startGen || null)) {
    try { fm.remove(dir); } catch (e) { /* removed later */ }
    throw Object.assign(new Error("Another update finished while this one was running: its data is kept"), { stage: "conflict" });
  }
  const previous = old && genOk(old.gen) && old.gen !== gen ? old.gen : null;
  try {
    fm.writeString(ptrPath, JSON.stringify({ schema: AIRPORT_DATA_SCHEMA, gen, previous, switched: new Date().toISOString() }));
    if (JSON.parse(fm.readString(ptrPath)).gen !== gen) throw new Error("not confirmed");
  } catch (e) {
    throw Object.assign(new Error(`The new data was saved but the switch to it wasn't confirmed (${e.message || e})`), { stage: "switch" });
  }
  // Older generations removed only now; the schema 1 files stay for scripts not yet updated
  try {
    for (const n of fm.listContents(base)) {
      const t = genTime(n.slice(4));
      if (/^gen-/.test(n) && n !== `gen-${gen}` && n !== `gen-${previous}` && Number.isFinite(t) && Date.now() - t > KEEP_NEW_GEN_MS) { try { fm.remove(fm.joinPath(base, n)); } catch (e) { /* next run */ } }
    }
  } catch (e) { /* next run */ }
  // The data folders much older versions used (one had this script's name and showed up as a
  // second "Airport Directory" in Scriptable)
  for (const oldName of ["Airport Directory", "TDW Airports"]) {
    const o = fm.joinPath(fm.documentsDirectory(), oldName);
    try { if (fm.fileExists(o) && fm.isDirectory(o)) fm.remove(o); } catch (e) { /* leave it */ }
  }
  return { bytes, previous };
}

async function run() {
  let fm, icloud = true;
  try { fm = FileManager.iCloud(); fm.documentsDirectory(); } catch (e) { fm = FileManager.local(); icloud = false; }
  const now = Date.now();
  // Milliseconds in the name: two devices updating in the same second get different folders
  const gen = new Date(now).toISOString().replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, "$1Z");
  const lock = takeUpdateLock(fm);
  try { return await runLocked(fm, icloud, now, gen, lock.beat); } finally { lock.release(); }
}

async function runLocked(fm, icloud, now, gen, beat) {
  const ptr = await dataJson(fm, fm.joinPath(fm.joinPath(fm.documentsDirectory(), AIRPORT_DATA_DIR), "current.json"));
  const startGen = ptr && genOk(ptr.gen) ? ptr.gen : null;
  const cur = await inUse(fm);
  // OurAirports
  let oa = null, oaErr = null;
  try {
    const d = await downloadBoth();
    const built = buildAirportData(d.a.text, d.r.text, {
      countries: COUNTRIES, types: TYPES, prev: cur.oa, gen, now,
      sourceUrl: d.base, sourceModified: { airports: d.a.modified, runways: d.r.modified },
    });
    if (!built.ok) throw new Error(`OurAirports didn't pass the checks: ${built.problems.join("; ")}`);
    oa = built;
  } catch (e) { oaErr = e.message || String(e); }
  beat();
  // FAA
  let faa = null, faaErr = null;
  let faaPending = null;
  try { faa = await downloadFaa(cur.faa && cur.faa.cycle, now); faaPending = faa.pending; } catch (e) { faaErr = e.message || String(e); faaPending = e.pending || null; }
  beat();
  if (!oa && !faa) throw Object.assign(new Error(`${faaErr}\n${oaErr}`), { stage: "download" });
  // One failed: only when the data in use doesn't have that source either (never a downgrade)
  if (!faa && cur.faa) throw Object.assign(new Error(`${faaErr}\n(OurAirports alone would replace the FAA data in use: not installed)`), { stage: "validate" });
  if (!oa && cur.hasOa) throw Object.assign(new Error(`${oaErr}\n(FAA data alone would drop the OurAirports airports in use: not installed)`), { stage: "validate" });
  const merged = mergeAirportData(oa && oa.shards, faa && faa.set);
  const st = merged.stats;
  const manifest = {
    schema: AIRPORT_DATA_SCHEMA, gen, downloaded: new Date(now).toISOString(),
    source: [faa ? `FAA NASR ${faa.set.cycle} (via ${faa.tag})` : null, oa ? "OurAirports (ourairports.com, public domain): not FAA-verified" : null].filter(Boolean).join(" + "),
    sources: {
      faa: faa ? { cycle: faa.set.cycle, effective: faa.set.effective, built: faa.set.built, release: faa.tag, sha256: faa.manifest.sha256,
        airports: st.faaAirports, runways: st.faaRunways } : null,
      oa: oa ? { sourceUrl: oa.manifest.sourceUrl, sourceModified: oa.manifest.sourceModified, airports: oa.manifest.airports, runways: oa.manifest.runways,
        kept: st.oaAirports, matchedToFaa: st.oaMatched, validation: oa.manifest.validation, rejectedSample: oa.manifest.rejectedSample } : null,
      faaError: faaErr, oaError: oaErr,
    },
    countries: COUNTRIES, types: TYPES,
    airports: st.faaAirports + st.oaAirports, runways: st.faaRunways + st.oaRunways, ambiguousCodes: st.ambiguous,
    files: Object.fromEntries(Object.entries(merged.shards).map(([c, x]) => [c, Object.keys(x).length])),
  };
  const r = await install(fm, { shards: merged.shards, manifest }, startGen, beat);
  return { m: manifest, oa, faa, bytes: r.bytes, icloud, faaPending };
}

const al = new Alert();
try {
  const { m, oa, faa, bytes, icloud, faaPending } = await run();
  const f = (n) => Number(n).toLocaleString("en-US");
  const s = m.sources;
  const rej = oa ? Object.values(oa.manifest.validation.rejected).reduce((x, y) => x + y, 0) : 0;
  al.title = "Airport Directory updated";
  al.message = `${f(m.airports)} airports, ${f(m.runways)} runways (${(bytes / 1e6).toFixed(1)} MB) ` +
    `${icloud ? "to iCloud. Your other devices will get them too." : "on this device. Run this on your other devices as well."}` +
    (s.faa ? `\nFAA data: cycle ${s.faa.cycle}, ${f(s.faa.airports)} airports, ${f(s.faa.runways)} runways (checked against its SHA-256).` : `\nFAA data not added: ${s.faaError}`) +
    (s.oa ? `\nOurAirports: ${f(s.oa.kept)} airports the FAA data doesn't have` + `, downloaded ${new Date(m.downloaded).toLocaleDateString()} (not FAA-verified).`
      : `\nOurAirports not added: ${s.oaError}`) +
    (faaPending && (!s.faa || faaPending > s.faa.cycle) ? `\nNext FAA cycle ${faaPending} is published but not in effect until 0901Z on ${faaPending}: run this again then.` : "") +
    `\n${rej ? `${f(rej)} OurAirports records or values not used (details in manifest.json). ` : ""}` +
    `${m.ambiguousCodes ? `${m.ambiguousCodes} codes shared by several airports: use the ICAO or FAA code for those. ` : ""}` +
    `\nAdvisory only: not a navigation database.`;
} catch (e) {
  al.title = "Update failed";
  const intact = e.stage === "switch"
    ? "Both the new and the previous data are complete; the widgets use one or the other until this runs again."
    : "Nothing in use was changed: the widgets keep using the data they have.";
  al.message = `${e.message || e}\n${intact}${e.stage === "download" ? "\nCheck the internet connection and try again." : ""}`;
}
al.addAction("OK");
await al.present();
Script.complete();
