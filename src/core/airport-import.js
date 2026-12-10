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

