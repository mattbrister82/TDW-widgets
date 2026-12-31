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
// own folder, every file is read back and compared, and only then does "current.json" switch to it. The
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

// ---------- Airport codes ----------
// Which airport a code names, and its short form. The only place with a rule about a leading K (S204-F04, Dec
// 2026: separate copies had called KOME, which doesn't exist, OME, and TDW Route had flown it from Nome).
// tests/unit/airport-codes.test.mjs fails when another file under src/ or tools/ gets a rule of its own.
// US airports whose ICAO code isn't K + their FAA code (owner, 27 Dec 2026: "OME" became "KOME", which isn't
// Nome). FAA code + the end of the ICAO code, by how the ICAO code starts: PA "OMEOM" = OME is PAOM. The last
// line: no ICAO code, so the FAA code itself. From the FAA airport data of 24 Dec 2026 (tests/unit/
// airport.test.mjs checks the form; tools/nasr checks every new set against it). A 3-letter code not listed here gets a K, as before.
const NOT_K = {
  PA: "ADKDK ADQDQ AFEFE AFMFM AJCJC AKAAK AKKKH AKNKN AKPKP AKWKW ANCNC ANINI ANNNT ANVNV AQHQH AQTQT ARCRC " +
    "ATKTQ ATMTM ATUAT AUKUK AWIWI BCVBV BETBE BGQGQ BIGBI BLGBG BRWBR BTIBA BTTBT BVKBL CDBCD CDVCV CEMCE " +
    "CFKCK CIKCI CJXCJ CKXAY CRCCR CXCAX CXFCX CZFCZ DEEDE DGGDG DLGDL DUTDU DUYDY EAAEG EDFED EEKEE EHMEH " +
    "EIIII EILEI ENAEN ENMEM ENNNN EWUEW FAIFA FBKFB FLTFT FRNFR FSPFS GALGA GAMGM GBHGB GGVGG GKNGK GLVGL " +
    "GSTGS GSZGZ HCAHC HLAHL HNHOH HNSHN HOMHO HPBHP HRRHV HUSHU IANIK IEMWR IGGIG IGTGT IIKKI IKOKO ILIIL " +
    "INRIN IWKIW IYSWS JNUJN JZZJZ KALKV KDKKD KEBAW KEKAV KFPKF KGXGX KKAKK KLGLG KNWNW KPCPC KSMSM KTNKT " +
    "KVCVC KVLVL KYKKY LHDLH LKKKL LURLU MBAMB MCGMC MDMDM MDOMD MHMMH MLYML MOUMO MRIMR MYUMY NULNU OBUOB " +
    "OMEOM OOKOO ORTOR OTZOT OULOU PAQAQ PBVPB PEVPE PHOPO PKAPK PNPPN PPCPR PSGPG PTHPH PTUPM PXKXK RBYRY " +
    "RSHRS SCCSC SCMCM SDPSD SGYGY SHGGH SHHSH SHXHX SITSI SKWSW SLQSL SMKMK SMUSP SNPSN SOVSO SVASA SVWSV " +
    "SWDWD SXPAU SXQSX SYASY TALTA TERTE TKATK TLJTL TLTLT TNCTC TNWFL TOGTG TTWTW UBWKU UMMST UMTUM UNKUN " +
    "UTOIM UUOUO VAKVA VDZVD VEEVE WBBAS WBQWB WCRLR WLKSK WMOWM WNANA WRGWG WTKWN YAKYA",
  PH: "BKHBK BSFSF HDHDH HFSHF HHIHI HNLNL HNMHN ITOTO JHMJH JRFJR KOAKO LIHLI LNYNY LUPLU MKKMK MUEMU NGFNG " +
    "OGGOG PAKPA UPPUP",
  PF: "AKIAK CLPCL ELIEL FYUYU KTSKT KWTKW KYUKU RMPMP SVSSV WSNWS",
  TJ: "ABOAB BQNBQ CPXCP MAZMZ PSEPS RVRRV SIGIG SJUSJ VQSVQ",
  PG: "GRORO GSNSN GUMUM TNIWT UAMUA",
  PT: "PNIPN RORRO TKKKK TTKSA",
  PK: "KWAWA MAJMJ ROIRO",
  PO: "DCKDC ORIRI",
  NS: "FAQFQ PPGTU",
  PP: "PIZIZ TCTCT",
  TI: "STTST STXSX",
  PW: "AWKAK",
  PM: "MDYDY",
  "": "ANG AQY BYA CHP CKU CSR CZN CZO DDT GNU IBN JLA KCL KCR KGZ KKU MTF NIN PGM RDV SRV TPO TSG TYE UGB WSM" +
    " ZNC MYK",
};
let NOT_K_IDS = null;   // FAA code -> the airport's code: OME -> PAOM, CKU -> CKU
function notKIds() {
  if (!NOT_K_IDS) { NOT_K_IDS = new Map(); for (const [p, list] of Object.entries(NOT_K)) for (const e of list.split(" ")) NOT_K_IDS.set(e.slice(0, 3), p ? p + e.slice(3) : e); }
  return NOT_K_IDS;
}
// A K code that only looks like a US airport's: KOME (OME is PAOM), KMYK (MYK has no ICAO code)
const wrongK = (id) => /^K[A-Z]{3}$/.test(id) && notKIds().has(id.slice(1));
// The FAA code a K code may stand for (K100 -> 100, KMYK -> MYK): only to match a record that is also at that
// airport's position, never to look an airport up
const faaPart = (code) => (/^K[A-Z0-9]{3}$/.test(code) ? code.slice(1) : null);
// Codes in order of use for one airport: its ICAO code (Kxxx/Pxxx), else the FAA code with a digit (F21, H81)
const icaoLike = (k) => /^[KP][A-Z]{3}$/.test(k) && !wrongK(k);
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

// ---------- SHA-256 (no crypto in Scriptable) ----------
// Used by Airport Directory (the FAA data set) and Update TDW Widgets (each script of a release),
// both checked against the SHA-256 and byte count published with them. Unit-tested against Node's
// crypto (tests/unit/airport-faa.test.mjs).

// SHA-256 of a string's UTF-8 bytes, as lowercase hex (no crypto in Scriptable).
// Worked out 64 bytes at a time, never holding a second copy of the text: iOS stops a widget that uses too
// much memory (it shows black), and the whole airport list for NEAREST goes through here (about 1.6 MB;
// one array entry per byte took some 40 MB, found on the owner's iPad with #169, 27 Dec 2026)
function sha256Hex(str) {
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const W = new Int32Array(64), m = new Uint8Array(64);
  let at = 0, n = 0;                                        // bytes waiting in m; bytes in all
  const block = () => {
    for (let t = 0; t < 16; t++) W[t] = (m[4 * t] << 24) | (m[4 * t + 1] << 16) | (m[4 * t + 2] << 8) | m[4 * t + 3];
    for (let t = 16; t < 64; t++) {
      const x = W[t - 15], y = W[t - 2];
      W[t] = (W[t - 16] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + W[t - 7] +
        (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let t = 0; t < 64; t++) {
      const t1 = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
      const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    at = 0;
  };
  const put = (x) => { m[at++] = x; if (at === 64) block(); };
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) { put(c); n++; continue; }
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const d = str.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
    }
    if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;             // a lone surrogate, as UTF-8 encoders do
    if (c < 0x800) { put(0xc0 | (c >> 6)); n += 2; }
    else if (c < 0x10000) { put(0xe0 | (c >> 12)); put(0x80 | ((c >> 6) & 63)); n += 3; }
    else { put(0xf0 | (c >> 18)); put(0x80 | ((c >> 12) & 63)); put(0x80 | ((c >> 6) & 63)); n += 4; }
    put(0x80 | (c & 63));
  }
  const bits = n * 8;
  put(0x80);
  while (at !== 56) put(0);
  for (let i = 7; i >= 0; i--) put(Math.floor(bits / 2 ** (8 * i)) & 255);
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
  return keys.find(icaoLike) || keys.find((k) => /^[A-Z0-9]{3}$/.test(k) && /\d/.test(k)) ||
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

// Compass-named runway ends (N/S, NE/SW, WNW/ESE): a reciprocal pair, else not a compass runway
const COMPASS16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
function compassPairOk(a, b) {
  const i = COMPASS16.indexOf(String(a || "").trim().toUpperCase()), j = COMPASS16.indexOf(String(b || "").trim().toUpperCase());
  return i >= 0 && j >= 0 && (i + 8) % 16 === j;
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
// Needs core/airport-data.js (num, latLonOk, faaEffectiveMs, SHA-256) and core/airport-import.js (feetBetween, rwyIdsOk).

const FAA_SET_SCHEMA = 3;
const FAA_MIN = { airports: 11500, runways: 13300 };   // as tools/nasr/convert.mjs
const FAA_MATCH_FT = 2 * 6076;                         // OurAirports and FAA positions: within 2 nm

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
    }).filter((r) => r && Number.isFinite(faaEffectiveMs(r.cycle))).sort((x, y) => (x.cycle < y.cycle ? 1 : x.cycle > y.cycle ? -1 : 0));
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

// What is damaged in one FAA record, or null. Damage is what can't be true of any airport (a type, a range,
// a name). Not damage, since the real FAA data has it: an unknown elevation or variation, no runways,
// distances that contradict each other (D7: faaDeclared), a heading pair that isn't opposite (three
// Canadian runways in the 24 Dec 2026 set: the reader leaves those runways out, and the widgets say so).
function faaRecordBad(id, r) {
  const n = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi, orNull = (v, lo, hi) => v === null || n(v, lo, hi);
  if (!/^[A-Z0-9]{2,7}$/.test(id) || !Array.isArray(r) || r[4] !== id) return "id";
  if (!n(r[0], -90, 90) || !n(r[1], -180, 180) || !latLonOk(r[0], r[1])) return "position";
  if (!orNull(r[2], -1500, 15000)) return "elevation";
  if (!orNull(r[5], -180, 180)) return "variation";
  if (!Array.isArray(r[3])) return "runways";
  for (const w of r[3]) {
    if (!Array.isArray(w) || w.length < 19 || !(rwyIdsOk(w[0], w[1]) || compassPairOk(w[0], w[1]))) return "runway names";
    const at = ` of ${w[0]}/${w[1]}`;
    // Both headings, unless there's nothing to go on; from the runway number: marked approximate
    if (!["faa", "recip", "coords", "number", "none"].includes(w[13]) || ![2, 3].every((k) => (w[13] === "none" ? w[k] === null : n(w[k], 0, 360))) || w[10] !== (w[13] === "number" ? 1 : 0)) return `heading${at}`;
    if (!n(w[4], 1, 30000)) return `length${at}`;
    if (![5, 6].every((k) => n(w[k], 0, 60000)) || ![11, 12].every((k) => orNull(w[k], 0, 30000)) || ![14, 15].every((k) => Array.isArray(w[k]) && w[k].length === 4 && w[k].every((v) => n(v, 0, 60000))) ||
      ![16, 17].every((k) => ["pub", "part", "len", "fix"].includes(w[k])) || w[5] !== w[14][3] || w[6] !== w[15][3]) return `distances${at}`;
    if (!orNull(w[7], -1500, 15000) || !orNull(w[8], -1500, 15000)) return `end elevation${at}`;
    if (![null, "grass", "dirt", "gravel", "unknown", "water"].includes(w[9]) || typeof w[18] !== "string") return `surface${at}`;
    if (![19, 20].every((k) => w[k] === undefined || w[k] === null || w[k] === 0 || w[k] === 1)) return `pattern${at}`;
  }
  return null;
}
// An alias (an ICAO code): the FAA id of an airport in the set, or {amb: [ids]}, two or more different ones.
// The converter never writes one that is itself an FAA id
function faaAliasBad(k, v, records) {
  const there = (id) => typeof id === "string" && Object.prototype.hasOwnProperty.call(records, id);
  if (!/^[A-Z0-9]{2,7}$/.test(k) || there(k)) return "alias";
  if (typeof v === "string") return there(v) ? null : "names no airport";
  if (!v || !Array.isArray(v.amb) || v.amb.length < 2) return "alias";
  return !v.amb.every(there) ? "names no airport" : new Set(v.amb).size < v.amb.length ? "alias" : null;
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
  // One damaged record: the whole set is refused (D8, 26 Dec 2026), so it's never installed with a hole
  const bad = [];
  for (const [id, r] of Object.entries(set.records)) { const w = faaRecordBad(id, r); if (w) bad.push(`${id}: ${w}`); }
  for (const [k, v] of Object.entries(set.aliases)) { const w = faaAliasBad(k, v, set.records); if (w) bad.push(`${k}: ${w}`); }
  if (bad.length) problems.push(`FAA set: ${bad.length} damaged record${bad.length === 1 ? "" : "s"} (${bad.slice(0, 5).join(", ")}${bad.length > 5 ? ", …" : ""})`);
  if (!Number.isFinite(faaEffectiveMs(set.cycle))) problems.push(`FAA set: ${set.cycle} isn't a real date`);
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
      if (wrongK(k)) continue;                                  // KMYK: not that airport's code (MYK is found as MYK)
      // The same airport in the FAA data: its K-code's FAA id, or its OurAirports ident
      const ident = String(rec[4] || "");
      const cand = [faaPart(k), ident, faaPart(ident)]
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

// Is a generation (readGen) whole: every file as saved (its SHA-256; before Dec 2026: its entry count)?
// null: not all of it is on this device
async function genWhole(fm, src) {
  if (src === undefined) return null;
  if (!src) return false;
  for (const [c, n] of Object.entries(src.meta.files)) {
    const p = fm.joinPath(src.dir, `${c}.json`);
    if (fm.fileExists(p) && !(await dataFileReady(fm, p))) return null;
    try { if (Object.keys(JSON.parse(await shardText(fm, src, c))).length !== n) return false; } catch (e) { return false; }
  }
  return true;
}

// Writes a generation, reads it back, then switches current.json to it, unless another update
// switched it meanwhile (startGen: current.json's generation when this run began). Returns the size.
async function install(fm, built, startGen, beat = () => {}) {
  const base = fm.joinPath(fm.documentsDirectory(), AIRPORT_DATA_DIR);
  if (!fm.fileExists(base)) fm.createDirectory(base, true);
  const gen = built.manifest.gen, dir = fm.joinPath(base, `gen-${gen}`);
  let bytes = 0;
  // Written and read back: exactly the same text, not only as many entries (DIR-001, Dec 2026: an elevation
  // changed on its way to the file was installed). Returns its SHA-256, kept in the manifest: the widgets
  // compare it at every read, so a file damaged later isn't used either
  const save = (name, s) => {
    const p = fm.joinPath(dir, `${name}.json`);
    fm.writeString(p, s);
    if (fm.readString(p) !== s) throw new Error(`${name}.json didn't read back as written`);
    return sha256Hex(s);
  };
  const sums = {};
  let sealSum = null;
  try {
    if (fm.fileExists(dir)) fm.remove(dir);
    fm.createDirectory(dir, true);
    for (const [c, shard] of Object.entries(built.shards)) {
      const s = JSON.stringify(shard);
      bytes += s.length;
      sums[c] = save(c, s);
    }
    // Every file listed is there and complete before the manifest (which makes the folder usable)
    for (const [c, n] of Object.entries(built.manifest.files)) {
      const back = built.shards[c] || {};
      if (!sums[c] || Object.keys(back).length !== n) throw new Error(`${c}.json: ${Object.keys(back).length} of ${n} entries written`);
    }
    // The airport position index for NEAREST, built from these shards and tied to this generation
    // (review of #126, Dec 2026). Optional: if it can't be written, the widgets build it as before.
    try {
      const seen = new Map();
      for (const shard of Object.values(built.shards)) indexAdd(seen, shard);
      sums.index = save("index", JSON.stringify({ v: AIRPORT_INDEX_V, gen, a: indexOf(seen) }));
    } catch (e) { try { fm.remove(fm.joinPath(dir, "index.json")); } catch (e2) { /* the widgets build it */ } }
    sealSum = save("manifest", JSON.stringify({ ...built.manifest, sha256: sums, integrity: 1 }));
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
  // The fallback: the data just replaced, unless it's damaged and the one before it is whole (then that
  // one is kept). With no readable pointer: what was known to be in use
  const good = await readPointer(fm, base), place = dataPlace(fm), used = usedGens(place);
  const before = (good ? [good.gen, good.previous] : (await airportDataSources(fm)).map((s) => s.gen)).filter((g) => genOk(g) && g !== gen);
  const at = (g) => readGen(fm, base, g, good, used.find((u) => u.gen === g));
  let previous = before[0] || null;
  if (before[1] && (await genWhole(fm, await at(before[0]))) === false && (await genWhole(fm, await at(before[1])))) previous = before[1];
  // What current.json says of it: new data or older, with its manifest's SHA-256. Only once it has passed the
  // check (readGen); else it's named without one, and not used where nothing can confirm it
  const prev = previous ? await at(previous) : null, named = prev ? { [prev.gen]: prev.manifest } : {};
  const text = (p) => { try { return fm.fileExists(p) ? fm.readString(p) : null; } catch (e) { return null; } }, was = text(ptrPath);
  try {
    const s = JSON.stringify({ schema: AIRPORT_DATA_SCHEMA, gen, previous, switched: new Date().toISOString(), integrity: 1,
      manifests: { [gen]: sealSum, ...(prev && prev.sealed ? named : {}) }, older: prev && !prev.sealed ? named : {} });
    fm.writeString(ptrPath, s);
    if (fm.readString(ptrPath) !== s) throw new Error("not confirmed");
  } catch (e) {
    // The old pointer put back; then nothing has changed, and the new folder goes
    let back = false;
    try { if (text(ptrPath) !== was) { if (was === null) fm.remove(ptrPath); else fm.writeString(ptrPath, was); } back = text(ptrPath) === was; } catch (e2) { back = text(ptrPath) === was; }
    if (back) {
      try { fm.remove(dir); } catch (e2) { /* removed later */ }
      throw Object.assign(new Error(`Couldn't switch to the new data (${e.message || e})`), { stage: "write" });
    }
    throw Object.assign(new Error(`The new data was saved but the switch to it wasn't confirmed (${e.message || e})`), { stage: "switch" });
  }
  usedGens(place, [{ gen, manifest: sealSum, sealed: true }]);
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
  const { m, oa, bytes, icloud, faaPending } = await run();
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
