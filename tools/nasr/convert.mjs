// FAA NASR airport data -> a checked, compact airport file (stage 1 of docs/airport-data-faa-proposal.md).
// Runs in the "FAA airport data" GitHub job (.github/workflows/nasr-airports.yml), never on the phone.
//
//   node tools/nasr/convert.mjs <folder with the unzipped APT CSV files> <output folder> [--cycle YYYY-MM-DD]
//
// Reads APT_BASE.csv (airports), APT_RWY.csv (runways), APT_RWY_END.csv (runway ends) and APT_RMK.csv
// (remarks), found anywhere under the input folder. Column names come from public copies of these same FAA tables
// (BTS/NTAD "Runway Ends", "Runways", "Airports"); this job is what checks them against the real
// files: any required column missing stops it, and the report lists every header it found.
//
// Writes:
//   nasr-airports.json  the airports, runways and runway ends (format "tdw-nasr-1", below)
//   report.json         counts, what was left out and why, how often each field is filled in,
//                       conflicts, the headers found, and a comparison with the built-in airports
//   report.md           the same, readable in the job summary
// Exit code 1 (nasr-airports.json not written) when a file is missing, damaged or incomplete, a
// required column is missing, or the counts are implausibly low. Conflicts never stop it: they are
// recorded and kept, never silently dropped or "fixed".
//
// Nothing missing becomes a favourable value: a blank displaced threshold or declared distance is
// null (not given), never 0 or the runway length. Deciding what null means is for the reader (stage 2).
//
// Format "tdw-nasr-1":
//   { format, cycle, effective, built, source, counts, airports: { <FAA id>: airport } }
//   built: when the data takes effect (builtStamp)
//   airport: { icao (icaoBad: what was there, when it can't be read), name, state, lat, lon, elev, magVar (east +, null = not given), magVarYear,
//              runways: [ { id, len, width, surface (FAA code), surf (null = paved, else grass/dirt/
//              gravel/water/unknown), ends: [ { id, hdgT, lat, lon, elev, dthr, tora, toda, asda, lda } ] } ] }
//   Every number is a number or null; feet and degrees as the FAA gives them.
import fs from "fs";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { expandFile } from "../../src/build.mjs";

// Shared rules from the widgets' own code (CSV reader, number check, surface codes, runway names),
// so the FAA data is judged the same way as the OurAirports data
function loadShared() {
  const air = expandFile("core/airport.js");
  const i = air.indexOf("const KNOWN_AIRPORTS = {"), j = air.indexOf("\n};", i);
  if (i < 0 || j < 0) throw new Error("KNOWN_AIRPORTS not found in core/airport.js");
  const src = [expandFile("core/airport-codes.js"), expandFile("core/airport-data.js"), expandFile("core/airport-import.js"), expandFile("core/airport-faa.js"), air.slice(i, j + 3)].join("\n") +
    "\n;({ parseCsvStrict, num, surfaceKind, rwyIdsOk, KNOWN_AIRPORTS, stationCode, shortId, disp, checkFaaSet })";
  return vm.runInContext(src, vm.createContext({ console, Date, Math, JSON }), { filename: "core" });
}
const S = loadShared();
export const { parseCsvStrict, num, stationCode, disp, checkFaaSet } = S;

export const FILES = { base: "APT_BASE.csv", rwy: "APT_RWY.csv", end: "APT_RWY_END.csv", rmk: "APT_RMK.csv" };
export const REQUIRED = {
  base: ["EFF_DATE", "SITE_NO", "SITE_TYPE_CODE", "STATE_CODE", "ARPT_ID", "ARPT_NAME", "ICAO_ID", "LAT_DECIMAL", "LONG_DECIMAL",
    "ELEV", "MAG_VARN", "MAG_HEMIS", "MAG_VARN_YEAR", "ARPT_STATUS"],
  rwy: ["SITE_NO", "SITE_TYPE_CODE", "RWY_ID", "RWY_LEN", "RWY_WIDTH", "SURFACE_TYPE_CODE", "COND"],
  end: ["SITE_NO", "SITE_TYPE_CODE", "RWY_ID", "RWY_END_ID", "TRUE_ALIGNMENT", "LAT_DECIMAL", "LONG_DECIMAL", "RWY_END_ELEV", "DISPLACED_THR_LEN",
    "TKOF_RUN_AVBL", "TKOF_DIST_AVBL", "ACLT_STOP_DIST_AVBL", "LNDG_DIST_AVBL"],
  // Remarks (owner, 14 Dec 2026). Columns as in the real file (cycle 2026-11-26): EFF_DATE, SITE_NO,
  // SITE_TYPE_CODE, ..., LEGACY_ELEMENT_NUMBER, TAB_NAME, REF_COL_NAME, ELEMENT, REF_COL_SEQ_NO, REMARK
  rmk: ["SITE_NO", "SITE_TYPE_CODE", "ELEMENT", "REMARK"],
};
// Read when present, never required: a file without them still converts, and the report says which
// were missing. RIGHT_HAND_TRAFFIC_PAT_FLAG: Y = right traffic for that end, N (or blank) = left
// (14 CFR 91.126: left unless marked otherwise); anything else is "not known".
export const OPTIONAL = { end: ["RIGHT_HAND_TRAFFIC_PAT_FLAG"] };
// A runway closed indefinitely, as the FAA writes it in a remark: "RWY 16/34 CLSD INDEFLY." (KEDC,
// Chart Supplement remark A30-16/34, Nov 2026); also CLOSED and INDEFINITELY spelled out
const CLOSED_RWY = /\bRWY\s+([0-9]{1,2}[LRC]?\/[0-9]{1,2}[LRC]?|[NSEW]{1,3}\/[NSEW]{1,3})\s+(?:CLSD|CLOSED)\s+(?:INDEFLY|INDEFINITELY)\b/g;
// The same filed under the runway itself (ELEMENT = "16/34"): the remark starts with the closure, with or
// without the runway named again ("CLSD INDEFLY."; KEDC, cycle 2026-11-26, wasn't caught by the form above)
const CLOSED_HERE = /^(?:RWY\s+\S+\s+)?(?:CLSD|CLOSED)\s+(?:INDEFLY|INDEFINITELY)\b/;
// The FAA's runway condition (COND): FAILED (the word, or L as the older code) = surface failed
const FAILED_COND = /^(FAILED|L)$/;
// First real run (cycle 2026-11-26): 12,742 open airports, 14,766 runways, 29,532 ends. The minimums
// are about 90% of those, so a file missing a tenth or more is refused.
export const MINIMUMS = { airports: 11500, runways: 13300, ends: 26500 };
// A declared distance or LDA this close to the runway length counts as rounding in the FAA data
// (most first-run conflicts were 1-3 ft); still recorded, but listed apart from the larger ones
const ROUNDING_FT = 5;
const MAX_BROKEN_REFS = 0.005;   // over 0.5% of runways or ends pointing at nothing: refused

// Compass directions in sixteenths, and whether two names are a reciprocal pair (N/S, NE/SW, WNW/ESE)
const DIRS16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export function dirPairOk(a, b) {
  const i = DIRS16.indexOf(String(a || "").trim().toUpperCase()), j = DIRS16.indexOf(String(b || "").trim().toUpperCase());
  return i >= 0 && j >= 0 && (i + 8) % 16 === j;
}
export const dirDeg = (d) => { const i = DIRS16.indexOf(String(d || "").trim().toUpperCase()); return i < 0 ? null : i * 22.5; };
const blank = (v) => v === undefined || v === null || String(v).trim() === "";
// A number from a field, with its own range; blank = null; anything else unreadable = { bad }
function field(v, lo, hi) {
  if (blank(v)) return { v: null };
  const n = num(String(v).trim());
  return n === null || n < lo || n > hi ? { bad: true } : { v: n };
}

// "built" in the data: when the FAA's data takes effect (0901Z on its date), not when the job ran (S204, B-R04,
// Dec 2026). The same FAA file then always gives the same bytes, so an approval of its SHA-256 still fits when the
// job runs again. When the job ran is in GitHub's own record of the run. No reader uses it: Airport Directory only
// keeps it in its manifest. Sets published before then have the time of the run
export const builtStamp = (eff) => { const m = /^(\d{4})[-/](\d{2})[-/](\d{2})$/.exec(String(eff || "")); return m ? `${m[1]}-${m[2]}-${m[3]}T09:01:00.000Z` : null; };

// texts: { base, rwy, end } file contents. opts: { cycle, minimums }
export function convertNasr(texts, opts = {}) {
  const mins = { ...MINIMUMS, ...(opts.minimums || {}) };
  const problems = [], conflicts = [], dropped = {}, headers = {}, optionalMissing = [];
  const drop = (why) => { dropped[why] = (dropped[why] || 0) + 1; };
  const small = [];   // within ROUNDING_FT: listed apart
  const conflict = (id, what, diff = Infinity) => { (Math.abs(diff) <= ROUNDING_FT ? small : conflicts).push(`${id}: ${what}`); };
  const p = {};
  for (const k of ["base", "rwy", "end", "rmk"]) {
    const t = texts[k];
    if (typeof t !== "string" || !t.length) { problems.push(`${FILES[k]}: not found or empty`); continue; }
    p[k] = parseCsvStrict(t);
    headers[FILES[k]] = p[k].header;
    const missing = REQUIRED[k].filter((c) => !p[k].header.includes(c));
    if (missing.length) problems.push(`${FILES[k]}: missing columns ${missing.join(", ")}`);
    for (const c of OPTIONAL[k] || []) if (!p[k].header.includes(c)) optionalMissing.push(`${FILES[k]}: ${c}`);
    if (p[k].quoteOpen) problems.push(`${FILES[k]}: ends inside a quoted field (incomplete)`);
    if (p[k].lastBad || !p[k].endsClean) problems.push(`${FILES[k]}: last record incomplete`);
    if (p[k].bad > Math.max(5, p[k].rows.length * 0.001)) problems.push(`${FILES[k]}: ${p[k].bad} malformed records`);
  }
  const report = { problems, conflicts, roundingConflicts: [], dropped, headers, counts: {}, fill: {}, known: [], oddRunwayIds: [],
    closedRunways: [], failedRunways: [], optionalMissing };
  if (problems.length) return { ok: false, report };
  const col = (k) => Object.fromEntries(p[k].header.map((h, i) => [h, i]));
  const B = col("base"), R = col("rwy"), E = col("end"), M = col("rmk");
  // Runways the FAA's remarks say are closed indefinitely: "<site>|<runway>"
  const closedRwy = new Set();
  for (const r of p.rmk.rows) {
    const site = `${String(r[M.SITE_NO] || "").trim()}|${String(r[M.SITE_TYPE_CODE] || "").trim()}`;
    const text = String(r[M.REMARK] || "").toUpperCase().trim(), el = String(r[M.ELEMENT] || "").toUpperCase().trim();
    for (const m of text.matchAll(CLOSED_RWY)) closedRwy.add(`${site}|${m[1]}`);
    // Filed under a runway (its id as the element): the closure at the start of the remark. A remark that
    // names another runway ("RWY 13/31 CLSD ...") counts for that one only (the form above)
    const named = text.match(/^RWY\s+(\S+)/);
    if (/^[0-9A-Z]{1,3}\/[0-9A-Z]{1,3}$/.test(el) && CLOSED_HERE.test(text) && (!named || named[1].replace(/\.$/, "") === el)) closedRwy.add(`${site}|${el}`);
  }

  // Airports: open airports only (site type A, status O); other facilities and closed ones counted
  const airports = {}, bySite = new Map(), seenSite = new Set();
  const effs = new Set();
  for (const r of p.base.rows) {
    // A facility is SITE_NO and SITE_TYPE_CODE together: the FAA reuses a SITE_NO for different
    // facility types at one place (first real run: 23747.31 twice)
    const site = `${r[B.SITE_NO].trim()}|${r[B.SITE_TYPE_CODE].trim()}`;
    if (seenSite.has(site)) { problems.push(`${FILES.base}: facility ${site} appears twice`); continue; }
    seenSite.add(site);
    effs.add(r[B.EFF_DATE].trim());
    if (r[B.SITE_TYPE_CODE].trim() !== "A") { drop("not an airport (heliport, seaplane base ...)"); continue; }
    if (r[B.ARPT_STATUS].trim() !== "O") { drop(`airport status ${r[B.ARPT_STATUS].trim() || "blank"} (not open)`); continue; }
    const id = r[B.ARPT_ID].trim().toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(id)) { drop("airport id unreadable"); continue; }
    if (airports[id]) { problems.push(`${FILES.base}: airport ${id} appears twice`); continue; }
    const lat = field(r[B.LAT_DECIMAL], -90, 90), lon = field(r[B.LONG_DECIMAL], -180, 180);
    if (lat.v === null || lon.v === null || lat.bad || lon.bad || (lat.v === 0 && lon.v === 0)) { drop("airport position missing or unreadable"); continue; }
    const elev = field(r[B.ELEV], -1500, 15000);
    if (elev.bad) conflict(id, `elevation unreadable "${r[B.ELEV]}" (kept as null)`);
    // Variation: a number with E or W. A number without a side, or a side without a number: null
    const mv = field(r[B.MAG_VARN], 0, 30), side = r[B.MAG_HEMIS].trim().toUpperCase();
    let magVar = null;
    if (mv.v !== null && (side === "E" || side === "W")) magVar = side === "W" ? -mv.v : mv.v;
    else if (mv.bad || mv.v !== null || side) conflict(id, `variation "${r[B.MAG_VARN]}${side}" unreadable (kept as null)`);
    const icao = r[B.ICAO_ID].trim().toUpperCase();
    const a = { icao: /^[A-Z0-9]{4}$/.test(icao) ? icao : null, name: r[B.ARPT_NAME].trim(), state: r[B.STATE_CODE].trim(),
      lat: lat.v, lon: lon.v, elev: elev.bad ? null : elev.v, magVar, magVarYear: field(r[B.MAG_VARN_YEAR], 1900, 2100).v ?? null, runways: [] };
    // An ICAO code that can't be read is left out and recorded; for a 3-letter airport the gate refuses the set
    if (icao && !a.icao) { a.icaoBad = icao; conflict(id, `ICAO code unreadable "${icao}" (left out)`); }
    airports[id] = a;
    Object.defineProperty(a, "id", { value: id, enumerable: false });   // for labels; not written out
    bySite.set(site, a);
  }

  // Runways: numbered pairs (17/35, 17L/35R) and pairs named by compass direction (N/S, NE/SW,
  // WNW/ESE: owner's decision 9 Dec 2026, used only with a true heading, see schema3.mjs); helipads,
  // water lanes (18W/36W) and any other names left out, counted and listed
  const rwyByKey = new Map(), allRwyKeys = new Set(), odd = new Map();
  let rwyOrphans = 0;
  for (const r of p.rwy.rows) {
    const site = `${r[R.SITE_NO].trim()}|${r[R.SITE_TYPE_CODE].trim()}`;
    const rid = r[R.RWY_ID].trim().toUpperCase();
    allRwyKeys.add(`${site}|${rid}`);
    if (!seenSite.has(site)) { rwyOrphans++; continue; }
    const a = bySite.get(site);
    if (!a) continue;                                       // facility left out above
    const ends = rid.split("/");
    if (ends.length !== 2 || !(S.rwyIdsOk(ends[0], ends[1]) || dirPairOk(ends[0], ends[1]))) {
      const kind = /^H/.test(rid) ? "helipad" : "other";
      drop(`runway id not a numbered or compass pair (${kind})`);
      if (kind === "other") odd.set(rid, (odd.get(rid) || 0) + 1);   // listed in the report: what they are
      continue;
    }
    // Closed indefinitely in the FAA's remarks: left out, counted and listed (owner, 14 Dec 2026: KEDC
    // 16/34 had been shown as an open paved runway)
    if (closedRwy.has(`${site}|${rid}`)) { drop("runway closed indefinitely (FAA remark)"); report.closedRunways.push(`${a.id} ${rid}`); continue; }
    const code = r[R.SURFACE_TYPE_CODE].trim().toUpperCase();
    let surf = S.surfaceKind(code);
    // Surface condition FAILED: never counted as paved (surface unknown, so never suggested while a
    // paved runway exists), listed in the report
    if (FAILED_COND.test(String(r[R.COND] || "").trim().toUpperCase())) {
      report.failedRunways.push(`${a.id} ${rid}`);
      if (surf === null) surf = "unknown";
    }
    if (surf === "water") { drop("water runway"); continue; }
    const len = field(r[R.RWY_LEN], 1, 30000), width = field(r[R.RWY_WIDTH], 1, 1000);
    if (len.v === null || len.bad) { drop("runway length missing or unreadable"); continue; }
    const rw = { id: rid, len: len.v, width: width.bad ? null : width.v, surface: code || null, surf, ends: [] };
    a.runways.push(rw);
    rwyByKey.set(`${site}|${rid}`, { rw, id: a.id });
  }

  // Runway ends, each attached to its runway; values checked, blanks kept as null
  let endOrphans = 0;
  const fill = { hdgT: 0, elev: 0, dthr: 0, dthrZero: 0, tora: 0, toda: 0, asda: 0, lda: 0, rightTraffic: 0 };
  let endCount = 0;
  for (const r of p.end.rows) {
    const site = `${r[E.SITE_NO].trim()}|${r[E.SITE_TYPE_CODE].trim()}`, rid = r[E.RWY_ID].trim().toUpperCase();
    // An end whose runway isn't in APT_RWY at all: a broken reference. One whose runway was left out
    // (helipad, water, closed airport ...): left out with it
    if (!allRwyKeys.has(`${site}|${rid}`)) { endOrphans++; continue; }
    const hit = rwyByKey.get(`${site}|${rid}`);
    if (!hit) continue;
    const { rw, id: apId } = hit;
    const eid = r[E.RWY_END_ID].trim().toUpperCase();
    const label = `${apId} ${eid}`;
    if (!rid.split("/").includes(eid)) { conflict(label, `end id not part of runway ${rid}`); continue; }
    if (rw.ends.some((x) => x.id === eid)) { conflict(label, "end listed twice (first kept)"); continue; }
    const g = (c, lo, hi, name) => { const f = field(r[E[c]], lo, hi); if (f.bad) conflict(label, `${name} unreadable "${r[E[c]]}" (kept as null)`); return f.bad ? null : f.v; };
    const end = { id: eid, hdgT: g("TRUE_ALIGNMENT", 0, 360, "true heading"), lat: g("LAT_DECIMAL", -90, 90, "latitude"),
      lon: g("LONG_DECIMAL", -180, 180, "longitude"), elev: g("RWY_END_ELEV", -1500, 15000, "end elevation"),
      dthr: g("DISPLACED_THR_LEN", 0, 30000, "displaced threshold"), tora: g("TKOF_RUN_AVBL", 1, 30000, "TORA"),
      toda: g("TKOF_DIST_AVBL", 1, 30000, "TODA"), asda: g("ACLT_STOP_DIST_AVBL", 1, 30000, "ASDA"), lda: g("LNDG_DIST_AVBL", 1, 30000, "LDA"),
      rp: rpFlag(E.RIGHT_HAND_TRAFFIC_PAT_FLAG === undefined ? undefined : r[E.RIGHT_HAND_TRAFFIC_PAT_FLAG]) };
    if (end.rp === null && E.RIGHT_HAND_TRAFFIC_PAT_FLAG !== undefined) conflict(label, `traffic pattern flag unreadable "${r[E.RIGHT_HAND_TRAFFIC_PAT_FLAG]}" (kept as not known)`);
    // Consistency with the runway (recorded, never corrected)
    if (end.dthr !== null && end.dthr >= rw.len) conflict(label, `displaced threshold ${end.dthr} ft not shorter than the runway (${rw.len} ft)`);
    if (end.tora !== null && end.tora > rw.len) conflict(label, `TORA ${end.tora} ft longer than the runway (${rw.len} ft)`, end.tora - rw.len);
    if (end.lda !== null && end.lda > rw.len) conflict(label, `LDA ${end.lda} ft longer than the runway (${rw.len} ft)`, end.lda - rw.len);
    if (end.lda !== null && end.dthr !== null && end.lda > rw.len - end.dthr) conflict(label, `LDA ${end.lda} ft longer than runway less displaced threshold (${rw.len - end.dthr} ft)`, end.lda - (rw.len - end.dthr));
    if (end.toda !== null && end.tora !== null && end.toda < end.tora) conflict(label, `TODA ${end.toda} ft shorter than TORA ${end.tora} ft`);
    rw.ends.push(end);
    endCount++;
    for (const k of ["hdgT", "elev", "dthr", "tora", "toda", "asda", "lda"]) if (end[k] !== null) fill[k]++;
    if (end.dthr === 0) fill.dthrZero++;
    if (end.rp === true) fill.rightTraffic++;
  }
  // Runways missing an end: kept, recorded (the reader decides what an end it can't see means)
  let rwys = 0, halfRwys = 0;
  for (const [id, a] of Object.entries(airports)) for (const rw of a.runways) {
    rwys++;
    if (rw.ends.length < 2) { halfRwys++; conflict(`${id} ${rw.id}`, `${rw.ends.length} of 2 runway ends in the data`); }
  }
  const apCount = Object.keys(airports).length;
  if (rwyOrphans > p.rwy.rows.length * MAX_BROKEN_REFS) problems.push(`${FILES.rwy}: ${rwyOrphans} runways point at no airport`);
  if (endOrphans > p.end.rows.length * MAX_BROKEN_REFS) problems.push(`${FILES.end}: ${endOrphans} runway ends point at no runway`);
  if (apCount < mins.airports) problems.push(`only ${apCount} open airports (expected over ${mins.airports})`);
  if (rwys < mins.runways) problems.push(`only ${rwys} runways (expected over ${mins.runways})`);
  if (endCount < mins.ends) problems.push(`only ${endCount} runway ends (expected over ${mins.ends})`);
  if (effs.size !== 1) problems.push(`${FILES.base}: ${effs.size} different EFF_DATE values (${[...effs].slice(0, 3).join(", ")})`);
  // The FAA's effective date must be the cycle asked for (a file from another cycle is never labelled as this one)
  if (effs.size === 1 && opts.cycle && [...effs][0].replace(/\//g, "-") !== opts.cycle) problems.push(`${FILES.base}: EFF_DATE ${[...effs][0]} isn't cycle ${opts.cycle}`);

  report.counts = { baseRows: p.base.rows.length, rwyRows: p.rwy.rows.length, endRows: p.end.rows.length,
    airports: apCount, runways: rwys, ends: endCount, runwaysMissingAnEnd: halfRwys, rwyOrphans, endOrphans };
  report.fill = Object.fromEntries(Object.entries(fill).map(([k, v]) => [k, { n: v, pct: endCount ? Math.round((v / endCount) * 1000) / 10 : 0 }]));
  report.effective = [...effs][0] || null;
  report.roundingConflicts = small;
  report.oddRunwayIds = [...odd].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} (${n})`);
  report.known = compareKnown(airports);
  if (problems.length) return { ok: false, report };
  const data = { format: "tdw-nasr-1", cycle: opts.cycle || null, effective: report.effective,
    built: builtStamp(report.effective), source: "FAA NASR 28-day subscription, APT CSV",
    counts: { airports: apCount, runways: rwys, ends: endCount }, airports };
  return { ok: true, data, report };
}

// The built-in airports (checked by hand against the FAA record) next to what this data says, so
// each run shows whether the two agree. Differences are listed for a person to look at, never used.
// The FAA's right-traffic flag: true (Y), false (N or blank: left), null (column missing or unreadable)
export function rpFlag(v) {
  if (typeof v !== "string") return null;
  const t = v.trim().toUpperCase();
  return t === "Y" ? true : t === "N" || t === "" ? false : null;
}

export function compareKnown(airports) {
  const out = [];
  for (const [code, k] of Object.entries(S.KNOWN_AIRPORTS)) {
    const id = S.shortId(code);
    const a = airports[id];
    if (!a) { out.push({ id, found: false }); continue; }
    const diffs = [];
    if (a.elev !== null && Math.abs(a.elev - k.elevFt) > 2) diffs.push(`field elevation ${a.elev} vs ${k.elevFt}`);
    if (a.magVar !== null && a.magVar !== k.magVarEast) diffs.push(`variation ${a.magVar} vs ${k.magVarEast}`);
    for (const kr of k.runways) {
      const rw = a.runways.find((r) => r.id === kr.ids.join("/"));
      if (!rw) { diffs.push(`runway ${kr.ids.join("/")} not in the data`); continue; }
      if (rw.len !== kr.len) diffs.push(`${rw.id} length ${rw.len} vs ${kr.len}`);
      kr.ids.forEach((eid, i) => {
        const e = rw.ends.find((x) => x.id === eid);
        if (!e) { diffs.push(`end ${eid} not in the data`); return; }
        const landing = e.lda ?? (e.dthr !== null ? rw.len - e.dthr : null);
        if (landing !== null && landing !== kr.lda[i]) diffs.push(`${eid} landing distance ${landing} (${e.lda !== null ? "LDA" : "length less displaced threshold"}) vs ${kr.lda[i]}`);
        if (e.elev !== null && kr.elev[i] !== null && Math.abs(e.elev - kr.elev[i]) > 1) diffs.push(`${eid} end elevation ${e.elev} vs ${kr.elev[i]}`);
        if (Array.isArray(kr.rp) && typeof e.rp === "boolean" && e.rp !== kr.rp[i]) diffs.push(`${eid} traffic ${e.rp ? "right" : "left"} vs ${kr.rp[i] ? "right" : "left"}`);
      });
    }
    out.push({ id, found: true, diffs });
  }
  return out;
}

export function reportMarkdown(r, ok) {
  const L = [`# FAA airport data (NASR): ${ok ? "checked" : "REFUSED"}`, ""];
  if (r.effective) L.push(`Effective date in the data: ${r.effective}`, "");
  if (r.problems.length) L.push("## Problems (data not written)", ...r.problems.map((x) => `- ${x}`), "");
  if (Object.keys(r.counts).length) L.push("## Counts", ...Object.entries(r.counts).map(([k, v]) => `- ${k}: ${v}`), "");
  if (Object.keys(r.dropped).length) L.push("## Left out", ...Object.entries(r.dropped).map(([k, v]) => `- ${k}: ${v}`), "");
  if (Object.keys(r.fill).length) L.push("## Runway-end fields filled in", ...Object.entries(r.fill).map(([k, v]) => `- ${k}: ${v.n} (${v.pct}%)`), "");
  if (r.known.length) L.push("## Built-in airports compared", ...r.known.map((k) => `- ${k.id}: ${!k.found ? "not in the data" : k.diffs.length ? k.diffs.join("; ") : "agrees"}`), "");
  if (r.closedRunways && r.closedRunways.length) L.push(`## Runways closed indefinitely (FAA remark), left out: ${r.closedRunways.length}`, r.closedRunways.slice(0, 60).join(" · "), "");
  if (r.failedRunways && r.failedRunways.length) L.push(`## Runways in FAILED condition (surface counted as unknown): ${r.failedRunways.length}`, r.failedRunways.slice(0, 60).join(" · "), "");
  if (r.oddRunwayIds && r.oddRunwayIds.length) L.push(`## Runway ids left out (not a numbered or compass pair): ${r.oddRunwayIds.length} kinds`, r.oddRunwayIds.slice(0, 40).join(" · "), "");
  L.push(`## Conflicts over ${ROUNDING_FT} ft (${r.conflicts.length}, kept as given)`, ...r.conflicts.slice(0, 100).map((x) => `- ${x}`), r.conflicts.length > 100 ? `- … ${r.conflicts.length - 100} more in report.json` : "", "");
  if (r.roundingConflicts && r.roundingConflicts.length) L.push(`## Conflicts within ${ROUNDING_FT} ft (rounding, kept as given): ${r.roundingConflicts.length}`, "Listed in report.json.", "");
  if (r.optionalMissing && r.optionalMissing.length) L.push("## Optional columns not found (left as not known)", ...r.optionalMissing.map((x) => `- ${x}`), "");
  L.push("## Headers found", ...Object.entries(r.headers).map(([f, h]) => `- ${f}: ${h.join(", ")}`));
  return L.join("\n") + "\n";
}

// Every file under dir with that name (the ZIP may hold a folder)
function findFile(dir, name) {
  const hits = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f); else if (e.name.toUpperCase() === name.toUpperCase()) hits.push(f);
  } };
  walk(dir);
  return hits;
}

function main(argv) {
  const [inDir, outDir] = argv.filter((a) => !a.startsWith("--"));
  const ci = argv.indexOf("--cycle"), cycle = ci >= 0 ? argv[ci + 1] : null;
  if (!inDir || !outDir) { console.error("usage: convert.mjs <input folder> <output folder> [--cycle YYYY-MM-DD]"); return 2; }
  const texts = {};
  const dupes = [];
  for (const [k, name] of Object.entries(FILES)) {
    const hits = findFile(inDir, name);
    if (hits.length > 1) dupes.push(`${name} found ${hits.length} times`);
    if (hits.length) texts[k] = fs.readFileSync(hits[0], "latin1");   // NASR text: plain ASCII; latin1 never fails
  }
  const res = convertNasr(texts, { cycle });
  if (dupes.length) { res.ok = false; res.report.problems.push(...dupes); }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(res.report, null, 1));
  const md = reportMarkdown(res.report, res.ok);
  fs.writeFileSync(path.join(outDir, "report.md"), md);
  if (res.ok) fs.writeFileSync(path.join(outDir, "nasr-airports.json"), JSON.stringify(res.data));
  console.log(md);
  return res.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) process.exitCode = main(process.argv.slice(2));
