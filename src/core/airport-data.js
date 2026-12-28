// ---------- Airport data (Airport Directory) ----------
// Shared by the Airport Directory script (which builds the data) and every widget (which reads it),
// so both use the same rules. Advisory only: built from the FAA's NASR data (prepared by this repo's
// GitHub job, tools/nasr/) and OurAirports, not a certified navigation database; it never replaces
// official airport information or NOTAMs.
//
// Layout (schema 2 and 3: the same folders), in Scriptable's documents folder (iCloud when on, else
// this device):
//   Airport Data/current.json         {schema, gen, previous, manifests, integrity}: the generation to read,
//                                     written last
//   Airport Data/gen-<gen>/manifest.json   what was built: dates, source, counts, validation, and
//                                     (since 27 Dec 2026) sha256: {<c>: hex, index: hex} and integrity: 1, checked at every read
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

// FAA NASR data takes effect at 0901 UTC on its cycle date and is replaced 28 days later. NaN for a date
// that doesn't exist (DIR-004, Dec 2026: Date.UTC had made 3 March of 31 February).
const FAA_CYCLE_DAYS = 28, FAA_LATE_DAYS = 28;
const faaEffectiveMs = (cycle) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(cycle || ""));
  const t = m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 9, 1) : NaN;
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === m[0] ? t : NaN;
};

//@include {"file": "core/sha256.js"}

// Coordinates and elevations a record may have
const latLonOk = (la, lo) => la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0);
const elevOk = (e) => e !== null && e >= -1500 && e <= 15000;

// ---------- Airport position index (NEAREST) ----------
// Every airport as [code, lat, lon], one entry per airport (the same airport is stored under several
// codes). Built by Airport Directory with each generation (index.json in its folder; review of #126,
// Dec 2026: the first NEAREST after an update had opened every shard during a widget refresh), and by
// the widgets themselves when a generation has none (older installs) or it can't be read.
const AIRPORT_INDEX_V = 2;
// Preferred code for an airport: its ICAO code (Kxxx/Pxxx), else the FAA code (F21, H81)
function bestCode(keys) {
  return keys.find((k) => /^[KP][A-Z]{3}$/.test(k)) || keys.find((k) => /^[A-Z0-9]{3}$/.test(k) && /\d/.test(k)) ||
    keys.find((k) => /^[A-Z0-9]{3,4}$/.test(k)) || keys[0];
}
// Adds one shard's records to seen (ident -> { la, lo, keys }); indexOf(seen) gives the entries
function indexAdd(seen, shard) {
  for (const [k, rec] of Object.entries(shard || {})) {
    const la = num(rec && rec[0]), lo = num(rec && rec[1]);
    if (!Array.isArray(rec) || la === null || lo === null || Math.abs(la) > 90 || Math.abs(lo) > 180 || !/^[A-Z0-9]{2,7}$/.test(k)) continue;
    const id = typeof rec[4] === "string" ? rec[4] : `${la},${lo}`;
    (seen.get(id) || seen.set(id, { la, lo, keys: [] }).get(id)).keys.push(k);
  }
}
const indexOf = (seen) => [...seen.values()].map((v) => [bestCode(v.keys), v.la, v.lo]);
// An index's entries, checked: [code, lat, lon] each, enough of them for the airports the data holds
// (a block, so the build can leave it out of a script that never searches the index)
const indexOk = (a, want) => {
  return Array.isArray(a) && a.length > 0 && (!want || a.length >= want * 0.95) &&
    a.every((e) => Array.isArray(e) && typeof e[0] === "string" && Math.abs(num(e[1]) ?? 999) <= 90 && Math.abs(num(e[2]) ?? 999) <= 180);
};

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
const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o), own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const hex64 = (h) => typeof h === "string" && /^[0-9a-f]{64}$/.test(h);

// Integrity (DIR-001, Dec 2026). A generation written since then can't pass for an older one:
//   current.json  manifests: {<gen>: SHA-256 of its manifest.json}, integrity: 1; older: {<gen>: the same}
//                 when the previous generation is older data. In neither: that generation isn't used (S5-F05)
//   manifest.json sha256: {<c>: SHA-256 of <c>.json, index: ...}, integrity: 1
// and each device remembers both (usedGens). Any one of these marks it as new, and then its list must be
// whole. Older data has none of them: read as before.

// A file of a generation, as text: only when it still is what Airport Directory wrote. Not there yet, or not
// the same: null.
async function shardText(fm, src, name) {
  const p = fm.joinPath(src.dir, `${name}.json`), m = src.meta;
  if (!(await dataFileReady(fm, p))) return null;
  const t = fm.readString(p);
  if (!m || !own(m, "sha256") || (isObj(m.sha256) && own(m.sha256, name) && m.sha256[name] === sha256Hex(t))) return t;
  console.log(`Airport data: ${name}.json of ${src.gen} isn't as it was saved: not used`);
  return null;
}

// The generations that current.json has named, newest first, kept on this device (whatever iCloud does), each
// with the storage place it was in ("icloud" or "local"), its manifest's SHA-256, and whether it was a new one
// (sealed). With the pointer damaged or missing, only these may be used, only in that place and only with that
// very manifest: a folder's name doesn't say that it was ever put in use (an update can stop just before the
// switch), and the other place may have a folder with the same name.
const usedPath = (lf) => lf.joinPath(lf.documentsDirectory(), "airport-data-used.json");
function dataPlace(fm) { try { return fm.documentsDirectory() === FileManager.local().documentsDirectory() ? "local" : "icloud"; } catch (e) { return "icloud"; } }
function usedGens(place, add = []) {
  let lf, all = [];
  try {
    lf = FileManager.local();
    const j = lf.fileExists(usedPath(lf)) ? JSON.parse(lf.readString(usedPath(lf))) : null;
    if (j && Array.isArray(j.used)) all = j.used.filter((u) => u && genOk(u.gen) && hex64(u.manifest) && (u.place === "local" || u.place === "icloud"));
  } catch (e) { /* none */ }
  const mine = [...add.map((u) => ({ place, gen: u.gen, manifest: u.manifest, sealed: u.sealed ? 1 : 0 })), ...all.filter((u) => u.place === place && !add.some((a) => a.gen === u.gen))].slice(0, 6);
  if (add.length) {
    const next = [...mine, ...all.filter((u) => u.place !== place)];
    if (JSON.stringify(next) !== JSON.stringify(all)) { try { lf.writeString(usedPath(lf), JSON.stringify({ used: next })); } catch (e) { /* next time */ } }
  }
  return mine;
}

// current.json, or null: also when it's a new one whose list of manifests is damaged
async function readPointer(fm, base) {
  const p = await dataJson(fm, fm.joinPath(base, "current.json"));
  if (!isObj(p) || !genOk(p.gen)) return null;
  if ((own(p, "manifests") || own(p, "integrity")) && !(isObj(p.manifests) && hex64(p.manifests[p.gen]))) return null;
  return p;
}
// One generation, checked: {dir, gen, schema, meta, manifest, sealed}, or null when it can't be trusted; undefined
// when it isn't on this device yet. ptr: current.json (readPointer), or null: then it must be exactly the one
// this device remembers. seen: what it remembers.
async function readGen(fm, base, gen, ptr, seen) {
  const strict = !ptr, told = (k) => (ptr && isObj(ptr[k]) && hex64(ptr[k][gen]) ? ptr[k][gen] : null), want = told("manifests"), older = told("older");
  // A new current.json says what each generation is: one it doesn't name can't be told from damaged data,
  // unless this device saw it as new data before
  if (ptr && own(ptr, "integrity") && !want && !older && !(seen && seen.sealed)) { console.log(`Airport data: current.json doesn't confirm ${gen}: not used`); return null; }
  const dir = fm.joinPath(base, `gen-${gen}`), p = fm.joinPath(dir, "manifest.json");
  if (!fm.fileExists(p) || !(await dataFileReady(fm, p))) return undefined;
  let text, meta;
  try { text = fm.readString(p); meta = JSON.parse(text); } catch (e) { return null; }
  if (!isObj(meta) || !AIRPORT_DATA_SCHEMAS.includes(meta.schema) || meta.gen !== gen || !isObj(meta.files)) return null;
  const manifest = sha256Hex(text), sealed = !!want || !!(seen && seen.sealed) || own(meta, "integrity") || own(meta, "sha256");
  const bad = (want && want !== manifest) || (older && older !== manifest) || (seen && (seen.sealed || strict) && seen.manifest !== manifest) || (strict && !seen) ||
    (sealed && !(isObj(meta.sha256) && Object.keys(meta.files).every((c) => own(meta.sha256, c)) && Object.values(meta.sha256).every(hex64)));
  if (bad) { console.log(`Airport data: the manifest of ${gen} isn't as it was saved: not used`); return null; }
  return { dir, gen, schema: meta.schema, meta, manifest, sealed };
}

// The places to read airport data from, for one FileManager, best first: the current generation,
// the previous one, then the schema 1 files. Each: {dir, gen, schema, meta} (meta = its manifest or
// info.json: dates and counts; null when it couldn't be read).
async function airportDataSources(fm) {
  const docs = fm.documentsDirectory(), base = fm.joinPath(docs, AIRPORT_DATA_DIR), out = [];
  const ptr = await readPointer(fm, base), place = dataPlace(fm), used = usedGens(place);
  // No pointer (or unreadable): the ones known to have been in use here
  for (const g of ptr ? [ptr.gen, ...(genOk(ptr.previous) ? [ptr.previous] : [])] : used.map((u) => u.gen)) {
    const s = await readGen(fm, base, g, ptr, used.find((u) => u.gen === g));
    if (s) out.push(s);
    if (out.length === 2) break;
  }
  if (ptr && out.length) usedGens(place, out);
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
// FAA figures contradict each other (marked "fix", or seen here: faaConflict) never gets a distance
// longer than the runway (TODA and ASDA included), nor an LDA longer than the runway less its displaced
// threshold (D7). ADDED LIMIT, the owner's own policy (27 Dec 2026), not an FAA rule: nor longer than its
// ASDA less that threshold. The FAA shortens ASDA and LDA alike for a safety area past the stop end
// (CertAlert 09-05, runway 9 example), but says nowhere that LDA can't exceed ASDA less the threshold, and
// where the ASDA is counted from the threshold this takes the threshold off twice. It only ever lowers.
// So a "fix" end's distances are planning figures, never named as published by the FAA.
// A threshold that can't be read, or nothing left: null, no numbers.
const thrOf = (dthr) => (dthr === null || dthr === undefined ? 0 : num(dthr));   // blank: none (owner's rule 3)
function faaConflict(d, len, dthr) {
  if (!Array.isArray(d) || d.length !== 4) return false;
  const [tora, toda, , lda] = d.map(num), L = num(len), t = thrOf(dthr);
  return L !== null && t !== null && (tora > L || lda > L - t || (toda !== null && tora > toda));
}
function faaDeclared(d, src, len, dthr) {
  if (!Array.isArray(d) || d.length !== 4 || !["pub", "part", "len", "fix"].includes(src)) return null;
  const v = d.map(num), L = num(len), t = thrOf(dthr);
  if (L === null || L <= 0 || t === null || t < 0 || t >= L || v.some((x) => x === null || x <= 0 || x > 30000)) return null;
  let [tora, toda, asda, lda] = v;
  if (src === "fix" || faaConflict(d, len, dthr)) { tora = Math.min(tora, L); toda = Math.min(toda, L); asda = Math.min(asda, L); lda = Math.min(lda, L - t, asda - t); }
  tora = Math.min(tora, toda);                 // never a takeoff run longer than the takeoff distance
  if (lda <= 0) return null;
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
    // A conflict the data doesn't mark is one too (DIR-002)
    const from = v3 ? [0, 1].map((k) => (faaConflict(r[14 + k], r[4], r[11 + k]) ? "fix" : r[16 + k])) : null;
    const pub = !!(dd && dd[0] && dd[1] && (from[0] !== "len" || from[1] !== "len"));
    // Published figures that can't be read: never replaced by the runway length (no numbers)
    const bad = v3 && dd && [0, 1].some((k) => !dd[k] && from[k] !== "len");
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
      ...(v3 ? { declSrc: from, faa: true } : {}),
      // Traffic pattern per end (FAA, indices 19, 20): 1 right, 0 left, null not given. Older data
      // has no such fields: not known (never shown as right)
      ...(v3 && r.length >= 21 ? { rp: [r[19] === 1 ? true : r[19] === 0 ? false : null, r[20] === 1 ? true : r[20] === 0 ? false : null] } : {}),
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
// Is a record's data old? FAA records: by their cycle alone, over 28 days past its end, not known, or not
// in effect yet (D9, 26 Dec 2026: a recent download of old data proves nothing). OurAirports has no cycle:
// downloaded over a year ago, or not known when.
function dataIsOld(k) {
  const now = Date.now();
  if (k.source === "faa") { const e = faaEffectiveMs(k.faaCycle); return !(now >= e && now <= e + (FAA_CYCLE_DAYS + FAA_LATE_DAYS) * 86400000); }
  return !(now - k.updated >= 0 && now - k.updated < AIRPORT_DATA_MAX_DAYS * 86400000);
}
