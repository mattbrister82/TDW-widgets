// Generated from src/widgets/directory.js by src/build.mjs. Edit the files in src/, then run: node src/build.mjs
// Airport Directory — offline airport data for the TDW widgets (Scriptable)
// Run this once in the Scriptable app (tap ▶︎), then again every few months.
// It downloads the free OurAirports database (ourairports.com: US airports with
// elevation, runways, surfaces, headings and displaced thresholds), keeps the US
// airports and saves them in small files in Scriptable's iCloud folder
// ("Airport Data" folder), so iPhone and iPad both get them. The TDW widgets look
// airports up there first and only go online for airports it doesn't have.
// Advisory only: OurAirports is not FAA-verified and not a navigation database.
//
// Safe updates: both files are checked completely (HTTP status, columns, complete records,
// counts, airports and runways matching) before anything is written; the new data goes into its
// own folder, every file is read back, and only then does "current.json" switch to it. The
// previous data is kept, so an interrupted or failed update never leaves the widgets without data.
// Layout and record format: src/core/airport-data.js.
//
// Not a widget: run it in the app. It takes 10–30 seconds.

const COUNTRIES = ["US"];          // add e.g. "CA", "MX", "BS" if you fly there
const TYPES = ["small_airport", "medium_airport", "large_airport"]; // no heliports / seaplane bases
const SOURCES = [
  "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/",
  "https://davidmegginson.github.io/ourairports-data/",
];
let NET_OK = () => true;           // used by the shared reader (no time limit here)

// ---------- Airport data (Airport Directory) ----------
// Shared by the Airport Directory script (which builds the data) and every widget (which reads it),
// so both use the same rules. Advisory only: built from OurAirports, not a certified navigation
// database; it never replaces official airport information or NOTAMs.
//
// Layout (schema 2), in Scriptable's documents folder (iCloud when on, else this device):
//   Airport Data/current.json         {schema: 2, gen, previous}: the generation to read, written last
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

const AIRPORT_DATA_DIR = "Airport Data";
const AIRPORT_DATA_SCHEMA = 2;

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
// Any unpaved part makes the whole runway unpaved (water, dirt and gravel before grass); paved only
// when a part is a known asphalt or concrete code. Blank, PER (permanent, type unknown), BIT, MAC,
// TRTD/COP/COM on their own and anything unrecognized: "unknown", never assumed paved.
function surfaceKind(s) {
  const u = String(s || "").toUpperCase().trim();
  if (/WATER/.test(u) || u === "W") return "water";
  if (/DIRT|SOIL|SAND|CLAY|CALICHE|EARTH/.test(u) || u === "D") return "dirt";
  if (/GVL|GRVL|GRAVEL|(^|[^A-Z])GRE([^A-Z]|$)/.test(u) || u === "G") return "gravel"; // GRE = OurAirports gravel
  if (/TURF|TORF|GRS|GRAS|SOD/.test(u) || u === "T") return "grass";
  const PAVED = ["A", "C", "ASP", "ASPH", "ASPHALT", "ASHPHALT", "CON", "CONC", "CONCRETE", "PEM", "PAVED", "TARMAC"];
  if (u.split(/[^A-Z]+/).some((part) => PAVED.includes(part))) return null;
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
    if (meta && meta.schema === AIRPORT_DATA_SCHEMA && meta.gen === g && meta.files && typeof meta.files === "object") out.push({ dir, gen: g, schema: 2, meta });
  }
  for (const folder of [AIRPORT_DATA_DIR, "Airport Directory"]) {
    const dir = fm.joinPath(docs, folder);
    out.push({ dir, gen: null, schema: 1, meta: await dataJson(fm, fm.joinPath(dir, "info.json")) });
  }
  return out;
}
// When the data was downloaded (ms), or NaN
const dataUpdated = (src) => Date.parse(src.meta ? (src.schema === 2 ? src.meta.downloaded : src.meta.updated) : "");

// A record as the widgets use it (KNOWN_AIRPORTS-style), or null if damaged
function offlineRecord(rec, src) {
  if (!Array.isArray(rec)) return null;
  const [lat, lon, elevFt, rwys] = rec;
  if (!latLonOk(num(lat), num(lon)) || !Array.isArray(rwys)) return null;
  const pad = (i) => typeof i === "string" ? i.trim().toUpperCase().replace(/^(\d)(?![\d])/, "0$1") : i;   // "7" -> "07"
  const all = rwys.filter((r) => Array.isArray(r)).map((r) => {
    const v2 = r.length >= 14;
    return {
      ids: [pad(r[0]), pad(r[1])], hdg: [r[2], r[3]], len: r[4], lda: [r[5], r[6]], elev: [r[7], r[8]],
      // Paved only for the directory's explicit null (a recognized paved code); a missing or
      // damaged field (undefined, "", anything else) is "unknown"
      paved: r.length >= 10 && r[9] === null,
      surf: r.length >= 10 && r[9] === null ? null : ["grass", "dirt", "gravel", "unknown", "water"].includes(r[9]) ? r[9] : (typeof r[9] === "string" && surfaceKind(r[9])) || "unknown",
      hdgApprox: !!r[10], hdgMag: !!r[10],
      // Landing distance known only when the displaced threshold was given (schema 2: a number,
      // 0 included); schema 1 can't tell a blank from 0, so a full-length landing distance is unknown
      ldaUnknown: v2 ? [num(r[11]) === null, num(r[12]) === null] : [num(r[5]) === num(r[4]), num(r[6]) === num(r[4])],
      hdgSource: v2 ? r[13] : r[10] ? "number" : "data or coords",
    };
  });
  const list = all.filter(rwyRecordOk);
  if (rwys.length && !list.length) return null;           // every runway malformed
  const ef = num(elevFt);
  return { lat: num(lat), lon: num(lon), elevFt: elevOk(ef) ? ef : null, magVarEast: 0, offline: true,
    runways: list, dropped: rwys.length - list.length, updated: dataUpdated(src),
    ident: typeof rec[4] === "string" ? rec[4] : null, gen: src.gen, schema: src.schema };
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
      if (prev.rec[4] === recd[4]) reject(tag, "runway: duplicate record (one kept)");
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
    schema: AIRPORT_DATA_SCHEMA, gen: opts.gen, downloaded: new Date(opts.now).toISOString(),
    source: "OurAirports (ourairports.com, public domain): not FAA-verified", sourceUrl: opts.sourceUrl || null,
    sourceModified: opts.sourceModified || null, countries: opts.countries, types: opts.types,
    airports: count, runways, closedRunwaysSkipped: closed, ambiguousCodes: ambiguous,
    files: Object.fromEntries(Object.entries(shards).map(([c, s]) => [c, Object.keys(s).length])),
    validation: { airportRows: ap.rows.length, runwayRows: rw.rows.length, malformedRows: ap.bad + rw.bad, rejected },
    rejectedSample: sample,
  };
  return { ok: problems.length === 0, problems, shards, manifest };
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

// Counts of the data in use (to catch a much smaller, broken download)
async function inUse(fm) {
  const s = (await airportDataSources(fm)).find((x) => x.meta);
  return s ? { airports: num(s.meta.airports), runways: s.schema === 2 ? num(s.meta.runways) : null } : {};
}

// Writes a generation, reads it back, then switches current.json to it. Returns the folder's size.
async function install(fm, built) {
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
  const old = await dataJson(fm, ptrPath);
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
      if (/^gen-/.test(n) && n !== `gen-${gen}` && n !== `gen-${previous}`) { try { fm.remove(fm.joinPath(base, n)); } catch (e) { /* next run */ } }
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
  const d = await downloadBoth();
  const now = Date.now();
  const gen = new Date(now).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const built = buildAirportData(d.a.text, d.r.text, {
    countries: COUNTRIES, types: TYPES, prev: await inUse(fm), gen, now,
    sourceUrl: d.base, sourceModified: { airports: d.a.modified, runways: d.r.modified },
  });
  if (!built.ok) throw Object.assign(new Error(`The download didn't pass the checks: ${built.problems.join("; ")}`), { stage: "validate" });
  const r = await install(fm, built);
  return { m: built.manifest, bytes: r.bytes, icloud };
}

const al = new Alert();
try {
  const { m, bytes, icloud } = await run();
  const rej = Object.values(m.validation.rejected).reduce((x, y) => x + y, 0);
  al.title = "Airport Directory updated";
  al.message = `${m.airports.toLocaleString("en-US")} airports, ${m.runways.toLocaleString("en-US")} runways (${(bytes / 1e6).toFixed(1)} MB) ` +
    `${icloud ? "to iCloud. Your other devices will get them too." : "on this device. Run this on your other devices as well."}` +
    `\n${rej ? `${rej.toLocaleString("en-US")} records or values not used (details in manifest.json). ` : ""}` +
    `${m.ambiguousCodes ? `${m.ambiguousCodes} codes shared by several airports: use the ICAO or FAA code for those. ` : ""}` +
    `\nSource: OurAirports, downloaded ${new Date(m.downloaded).toLocaleDateString()}. Not FAA-verified: advisory only.`;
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
