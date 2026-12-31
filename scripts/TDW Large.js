// Generated from src/widgets/large.js by src/build.mjs. Edit the files in src/, then run: node src/build.mjs
// TDW Large — large Home Screen widget for Scriptable (iPad or iPhone)
// One view of an airport: current conditions, runway headwind / crosswind,
// density altitude, and the TAF timeline with warnings.
// Built from the same code as TDW Runway and TDW TAF, so it behaves the same.
// Tradewind (KTDW, backup KAMA) by default; any airport via the Parameter field.

// Shared airport code for the weather widgets (TDW Runway, TAF, Large, Perf, Route): the lookup
// (Parameter, airport data, NEAREST, built-in records, offline data) and then the site (runways,
// elevation, backups). TDW NOTAM includes core/airport-lookup.js alone.
// ---------- Airport (the widget's Parameter field) ----------
// Leave Parameter blank for Tradewind (TDW). Or type an airport code, e.g.
// "KLBB" or "LBB" (a 3-letter US code becomes its ICAO code: K added, or Nome's OME -> PAOM). A second code is a backup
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
// The station a typed code means: "LBB" -> KLBB, "OME" -> PAOM, "CKU" -> CKU; 4 letters or a digit: as typed
const stationCode = (c) => (/^[A-Z]{3}$/.test(c) ? notKIds().get(c) || `K${c}` : c);
// A K code that only looks like a US airport's: KOME (OME is PAOM), KMYK (MYK has no ICAO code)
const wrongK = (id) => /^K[A-Z]{3}$/.test(id) && notKIds().has(id.slice(1));
// The short form, only when it means the same airport: KLBB -> LBB; KOME stays KOME
const shortId = (id) => { const s = id ? String(id) : ""; return /^K[A-Z]{3}$/.test(s) && !wrongK(s) ? s.slice(1) : s; };
// As shown on TDW Route: also a weather station at an airport whose FAA code has a digit, KT82 -> T82 (no FAA
// code of 4 characters starts with K: checked with every new set, tools/nasr)
const disp = (id) => { const s = shortId(id); return /^K[A-Z0-9]{3}$/.test(s) && /\d/.test(s) ? s.slice(1) : s; };
// Is this weather station the airport's own?
const ownStation = (station, airport) => station === airport || shortId(station) === shortId(airport) || (/\d/.test(airport) && disp(station) === airport);
// Does an online airport record (its icaoId, faaId, id) name this airport? A 4-letter ICAO code that isn't the
// one asked for is another airport, whatever else the record says
function namesAirport(r, id) {
  if (!r || typeof r !== "object") return false;
  const up = (x) => String(x || "").trim().toUpperCase(), icao = up(r.icaoId);
  if (/^[A-Z]{4}$/.test(id) && /^[A-Z]{4}$/.test(icao) && icao !== id) return false;
  return [icao, up(r.faaId), up(r.id)].some((x) => x === id || x === shortId(id) || x === disp(id));
}
// A record found under a wrong K code (wrongK) that is really the other airport's: data saved before Dec 2026,
// or an OurAirports code. key: the code looked up; ident: the airport the record says it is
const wrongKRecord = (key, ident) => wrongK(key) && (ident === key || ident === key.slice(1));
// The code to use for one from a saved list of airports (NEAREST): a wrong K code -> that airport's own
const realCode = (code) => (wrongK(code) ? stationCode(code.slice(1)) : code);
// Codes in order of use for one airport: its ICAO code (Kxxx/Pxxx), else the FAA code with a digit (F21, H81)
const icaoLike = (k) => /^[KP][A-Z]{3}$/.test(k) && !wrongK(k);
// Shown when a 3-letter code typed in Parameter isn't found (S204-D8): it is read as a US code. tokens: as
// typed; id: the code looked for. Nothing for a 4-letter code, or one that didn't get a K
const codeHint = (tokens, id) => (/^K[A-Z]{3}$/.test(id) && (tokens || []).includes(id.slice(1)) ? `. 3 letters = US code (${id}). Elsewhere use 4 letters` : "");
const PARAM_TOKENS = String((typeof args !== "undefined" && args.widgetParameter) || "")
  .toUpperCase().split(/[\s,]+/).filter(Boolean);
const NEAREST = PARAM_TOKENS.some((t) => ["NEAREST", "NEAR", "HERE"].includes(t));
const RESERVED_WORDS = ["NEAREST", "NEAR", "HERE", "OBS", "WET", "NOAC", "ROLL", "FLAP50"]; // never airport codes (OBS, WET, NOAC, ROLL, FLAP50: TDW Perf options; NIGHT is 5 letters)
const PARAM_CODES = NEAREST ? [] : PARAM_TOKENS.filter((c) => !RESERVED_WORDS.includes(c) && !/^\d+FT$/.test(c) && /^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(c))
  .map(stationCode);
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
let LABEL = shortId(STATION);
// Added to a not-found message for a 3-letter code (S204-D8), when the airport wasn't found (SITE.notFound)
const notFoundHint = () => (SITE.notFound ? codeHint(PARAM_TOKENS, STATION) : "");

// ---------- Nearest airport (Parameter "NEAREST") ----------
// Home bases: within 3 nm of one of these, use it (with its backup weather)
// rather than whichever nearby airport happens to publish its own METAR.
const HOME_BASES = [{ station: "KTDW", backup: "KAMA", lat: 35.17, lon: -101.83 }];
let NEAREST_NM = null;
let LOCATION_OLD = false;   // NEAREST used the last saved location (no fix right now)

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

// Every airport in the Airport Directory data, as [code, lat, lon]: for NEAREST (the nearest airport,
// any kind), in TDW NOTAM and (owner, 12 Dec 2026) the weather widgets. Saved on the device and built
// again only when the data changes (the same file TDW NOTAM has used since December 2026).
// (AIRPORT_INDEX_V, bestCode, indexAdd, indexOf, indexOk: core/airport-data.js)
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
        // Saved with a SHA-256 of the list and of the data it was made from (S5-F06, Dec 2026: a changed
        // coordinate had NEAREST choose another airport). Missing or different: built again below
        const sum = (a) => sha256Hex(JSON.stringify([AIRPORT_INDEX_V, stamp, src.manifest || null, a]));
        const keep = (a) => { writeJson(lf, idxP, { v: AIRPORT_INDEX_V, updated: stamp, a, sum: sum(a) }); return a; };
        if (idx && idx.v === AIRPORT_INDEX_V && idx.updated === stamp && indexOk(idx.a) && idx.sum === sum(idx.a)) return idx.a;
        // The index Airport Directory wrote with this generation (one small file instead of every
        // shard): used when it's for this generation and complete; else built below, as before
        if (src.schema >= 2 && src.gen) {
          let gi = null;
          try { gi = JSON.parse(await shardText(fm, src, "index")); } catch (e) { /* built below */ }
          if (gi && gi.v === AIRPORT_INDEX_V && gi.gen === src.gen && indexOk(gi.a, num(src.meta.airports))) {
            return keep(gi.a);
          }
        }
        const files = src.schema >= 2 ? Object.keys(src.meta.files).map((c) => `${c}.json`)
          : fm.listContents(src.dir).filter((f) => /^[A-Z0-9]\.json$/.test(f));
        // Build: one entry per airport (the same airport appears under several codes)
        const seen = new Map();
        let complete = true;
        for (const f of files) {
          if (typeof remainingS === "function" ? remainingS() < 8 : !NET_OK()) return null;   // not enough time: next run
          const t = await shardText(fm, src, f.slice(0, -5));
          if (t === null) { complete = false; break; }
          indexAdd(seen, JSON.parse(t));
        }
        if (!complete) continue;                                    // part not synced: an older generation
        const a = indexOf(seen);
        // Complete only if it covers about all the airports the directory says it saved
        const want = num(src.meta.airports);
        if (want && a.length < want * 0.95) { console.log(`Airport index: ${a.length} of ${want}`); continue; }
        return keep(a);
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
    // Traffic pattern (FAA record via AirNav, eff. 26 Nov 2026; SkyVector agrees): 17 right, 35 left,
    // 05 left, 23 right
    { ids: ["17", "35"], hdg: [172, 352], len: 5098, lda: [4808, 4809], elev: [3648.5, 3639.2], paved: true,
      obsTO: [true, true], rp: [true, false] },
    { ids: ["05", "23"], hdg: [48, 228], len: 3000, lda: [3000, 3000], elev: [3642.6, 3626.9], paved: true,
      // Off the departure end from 05: pole, housing and school (rwy 23 end); from 23: fence (rwy 05 end)
      obsTO: [true, true], obsNote: ["houses & school off departure end", null], rp: [false, true] },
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
      // Traffic pattern (FAA record via AirNav and SkyVector, eff. 29 Oct 2026): left both ways, both runways
      obsTO: [true, false], obsNote: ["25 ft trees off departure end", null], rp: [false, false] },
    { ids: ["08", "26"], hdg: [82, 262], len: 2750, lda: [2750, 2750], elev: [null, null], paved: false, surf: "grass",
      obsTO: [true, true], obsNote: ["22 ft trees close off departure end", "8 ft road off departure end"], rp: [false, false] },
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
      // Traffic pattern (FAA data via SkyVector, eff. 26 Nov 2026): 35 and 04 right; 17 and 22 not
      // flagged right, i.e. left (FlightAware lists 17 as left)
      obsTO: [false, true], obsNote: [null, "road & fence off departure end"], rp: [false, true] },
    { ids: ["04", "22"], hdg: [36, 216], len: 3200, lda: [3200, 3200], elev: [3575.0, 3580.0], paved: false, surf: "grass", rp: [true, false] },
  ] },
  KAPA: { lat: 39.57, lon: -104.85, elevFt: 5885, magVarEast: 8,
    // FAA (via AirNav/SkyVector, FAA data effective 29 Oct 2026; FAA Flight Deck page): rwy 10
    // threshold displaced 400 ft (landing 10: 4,400 ft); no declared distances published
    checked: "2026-12-08", checkNote: "FAA record via AirNav/SkyVector (eff. 29 Oct 2026): lengths, 10/28 111/291 true, 400 ft displaced threshold on rwy 10 match; no declared distances",
    runways: [
    // Traffic pattern (FAA record via AirNav, SkyVector and AOPA, 2026): 17L left, 35R right, 17R right,
    // 35L left, 10/28 left (towered: ATC instructions come first)
    { ids: ["17L", "35R"], hdg: [170, 350], len: 10001, lda: [10001, 10001], elev: [5793.0, 5884.9], paved: true, rp: [false, true] },
    { ids: ["17R", "35L"], hdg: [170, 350], len: 7001, lda: [7001, 7001], elev: [5803.7, 5868.7], paved: true, rp: [true, false] },
    { ids: ["10", "28"], hdg: [103, 283], len: 4800, lda: [4400, 4800], elev: [5824.1, 5793.8], paved: true, rp: [false, false] },
  ] },
};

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
// Offline Airport Directory data (OurAirports) older than this, or of unknown age, is marked old; FAA data
// goes by its cycle (dataIsOld, core/airport-data.js)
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
    writeJson(FileManager.local(), offlineCopyPath(key), { key, gen: src.gen, schema: src.schema, meta, rec, sum: sha256Hex(JSON.stringify(rec)), t: Date.now() });
  } catch (e) { /* a copy is optional */ }
}
async function loadOffline(id) {
  const key = String(id || "").toUpperCase();
  if (!key) return null;
  // The local copy first, when it belongs to the data's current generation (or that can't be told
  // without a download)
  const copy = readJson(FileManager.local(), offlineCopyPath(key));
  if (copy && copy.key === key && copy.rec && (copy.gen === null || genOk(copy.gen)) &&
      copy.sum === sha256Hex(JSON.stringify(copy.rec))) {   // changed since it was saved, or saved without one (before Dec 2026): read again
    const cur = currentGenNow();
    if (cur === undefined || cur === copy.gen) {
      const src = { dir: null, gen: copy.gen, schema: copy.schema, meta: copy.meta };
      if (!Array.isArray(copy.rec) && Array.isArray(copy.rec.amb)) { OFFLINE_DATA = true; OFFLINE_AMBIGUOUS[key] = copy.rec.amb.map(String); return null; }
      if (Array.isArray(copy.rec) && wrongKRecord(key, copy.rec[4])) { OFFLINE_DATA = true; return null; }   // KMYK saved as MYK: not that code's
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
        const t = await shardText(fm, src, key.slice(-1));
        if (t === null) continue;                         // not downloaded and no time to, or not as saved: the next source
        const data = JSON.parse(t);
        if (!data || typeof data !== "object") continue;  // damaged: the next source
        const rec = data[key];
        if (!rec) { if (src.schema >= 2) break; continue; }   // schema 1: try the older folder too
        if (!Array.isArray(rec) && rec && Array.isArray(rec.amb)) { OFFLINE_AMBIGUOUS[key] = rec.amb.map(String); saveOfflineCopy(key, src, rec); return null; }
        if (Array.isArray(rec) && wrongKRecord(key, rec[4])) return null;   // KMYK listed as MYK (data made before Dec 2026)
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
// The current airport (TDW until another is looked up). Here, not in core/airport-lookup.js, so
// TDW NOTAM, which never uses it, doesn't carry it.
let SITE = { lat: TDW.lat, lon: TDW.lon, elevFt: TDW.elevFt, magVarEast: TDW.magVarEast,
  runways: TDW.runways, exact: true };

// A field elevation typed in the Parameter ("2102FT"), or null. A function, so the build can leave
// it out of the scripts that don't use an entered elevation (Route, TAF).
const elevOverrideFt = () => {
  const t = PARAM_TOKENS.find((x) => /^\d{2,5}FT$/.test(x));
  return t ? parseInt(t, 10) : null;
};

// For "NEAREST": find where you are and pick the nearest airport (Airport Directory data; else the
// nearest with a current METAR: the search only returns airports reporting now). Its METAR backup is the
// next nearest one; with needTaf, the TAF backup is the nearest TAF airport.
// No location: the last known one is used; failing that, TDW.
let LOCATION_ROUGH = null;   // the fix's accuracy in meters, when worse than 1,500 m (or null)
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
    for (const [code, la, lo] of idx) { const d = distNm(loc, { lat: la, lon: lo }); if (d < bd) { bd = d; best = { code: realCode(code), lat: la, lon: lo }; } }
    if (best) {
      const ap = { lat: best.lat, lon: best.lon };
      const near = await stationsNear(ap, "metar");
      if (STATION_LOCKED) return;
      const self = (x) => ownStation(x.id, best.code);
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
    // Same numbers and headings only; grass next to paved stays separate, and so do parallels whose
    // traffic patterns differ (KAPA: 17L left, 17R right), so an "RP" mark is never shared wrongly
    const key = `${n(a)}/${n(b)}/${a.hdg}/${b.hdg}/${a.surf || ""}/${a.rp === true}/${b.rp === true}`;
    (groups[key] = groups[key] || { a: [], b: [], ha: a.hdg, hb: b.hdg, surf: a.surf || null, ra: a.rp === true, rb: b.rp === true }).a.push(a.id);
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
  // rp: right traffic published for that end (FAA); false when left or not known (no mark either way)
  for (const g of Object.values(groups)) out.push({ id: name(g.a), hdg: g.ha, surf: g.surf, rp: g.ra }, { id: name(g.b), hdg: g.hb, surf: g.surf, rp: g.rb });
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
    const rp = (k) => Array.isArray(r.rp) && r.rp[k] === true;   // right traffic only when the record says so
    return [{ id: r.ids[0], hdg: r.hdg[0], surf, rp: rp(0) }, { id: r.ids[1], hdg: r.hdg[1], surf, rp: rp(1) }];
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
    dataOld: k.offline ? dataIsOld(k) : false };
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
  // Saved record's age comes from when it was downloaded (_fetchedAt), not the file date: adding a
  // ground elevation later rewrites the file but mustn't make an old record look current
  let a = null, old = false;
  const saved = readJson(fm, cache);
  const age = saved ? Date.now() - (num(saved._fetchedAt) ?? NaN) : NaN;   // no date / a future date: not current
  const current = age >= 0 && age < 30 * 86400000;
  // A record is usable: it names this airport (namesAirport), a real position, a runway list (saved copies too)
  const usableRec = (r) => namesAirport(r, STATION) && num(r.lat) !== null && num(r.lon) !== null && Math.abs(num(r.lat)) <= 90 &&
    Math.abs(num(r.lon)) <= 180 && !(num(r.lat) === 0 && num(r.lon) === 0) && Array.isArray(r.runways);
  if (current && usableRec(saved)) a = saved;
  let req = null;
  if (!a) {
    try {
      if (!NET_OK()) throw new Error("no time");
      req = new Request(`https://aviationweather.gov/api/data/airport?ids=${STATION}&format=json`);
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
    // Not found: the online feed answered, without this airport (200, or 204: no data), and the code isn't one
    // several airports use. No connection, an error or a timeout says nothing about the code
    SITE.notFound = !amb && !!req && [200, 204].includes(num(req.response && req.response.statusCode));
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
const BACKUP_NEAR_NM = 15;
const BACKUP_RECHECK_MIN = 60;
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
  const savedOk = saved && age >= 0 && age < 30 * 86400000 && /^[A-Z][A-Z0-9]{3}$/.test(String(saved.id || "")) &&
      saved.id !== STATION && saved.for === STATION && nm !== null && nm >= 0 && nm <= 60;
  // A backup more than BACKUP_NEAR_NM away is looked for again every BACKUP_RECHECK_MIN (owner, 16 Dec
  // 2026: END, 59 nm, had stuck for OKC while Tinker, 11 nm, was reporting again); a closer one
  // reporting then takes its place. Close backups keep the 30 days.
  const checked = saved ? num(saved.checkedAt) ?? num(saved.selectedAt) : null;
  const recheck = savedOk && nm > BACKUP_NEAR_NM && !(checked !== null && Date.now() - checked >= 0 && Date.now() - checked < BACKUP_RECHECK_MIN * 60000);
  if (savedOk && !recheck) return saved.id;
  const list = await stationsNear({ lat: SITE.lat, lon: SITE.lon }, kind);
  const pick = list.find((x) => x.id !== STATION && x.d <= 60);
  if (recheck && !(pick && pick.id !== saved.id && pick.d < nm - 0.5)) {
    // Nothing closer (or no answer): the saved backup stays, checked again after BACKUP_RECHECK_MIN
    if (!BACKUP_LOCKED) writeJson(fm, cache, { ...saved, checkedAt: Date.now() });
    return saved.id;
  }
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
  if (CUSTOM && SITE.exact && (SITE.elevFt === null || SITE.elevFt === undefined) && sensor0 !== null && elevOverrideFt() === null) {
    SITE.elevFt = Math.round(sensor0);
    SITE.elevApprox = true;
  }
  if (!CUSTOM || SITE.exact) {
    if (elevOverrideFt() !== null) { SITE.elevFt = elevOverrideFt(); SITE.elevApprox = false; SITE.elevGround = false; SITE.elevSet = true; }
    return;
  }
  const sensorFt = m && m._source === STATION && num(m.elev) !== null ? num(m.elev) * 3.28084 : null;
  if (SITE.elevRaw !== null && SITE.elevRaw !== undefined) {
    // already set from the record (meters)
  } else if (sensorFt !== null && !SITE.elevGround) {
    SITE.elevFt = Math.round(sensorFt);
    SITE.elevApprox = true;               // the weather sensor's elevation, not the field's
  }
  if (elevOverrideFt() !== null) {
    SITE.elevFt = elevOverrideFt();
    SITE.elevApprox = false;
    SITE.elevSet = true;
  }
}

// ---------- Settings ----------
const LARGE_REFRESH_MINUTES = 10;
const LARGE_ROWS = 5;            // TAF timeline rows
const OBS_MAX_AGE_MINUTES = 90;  // older METARs count as "not reporting"
const MAX_CACHE_HOURS = 3;       // when offline, don't use a saved METAR older than this
const FOG_SPREAD_C = 3;          // temp/dewpoint spread at or below this shows in orange
const SHOW_GUSTS = true;
const DA_ALERT_FT = 6000;
const TEMPO_LOOKAHEAD_HRS = 12;
const WIND_CHANGE_KT = 10;
const WIND_DIR_CHANGE_DEG = 60;   // timeline row when the wind swings this much...
const WIND_DIR_MIN_KT = 8;         // ...and both winds are at least this strong
const METAR_OLD_MINUTES = 60;      // METAR age shows in orange past this
const GUST_ALERT_KT = 20;
const GUST_LOOKAHEAD_HRS = 24;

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
// Amber for the category colors (TDW TAF's green/blue/red backgrounds). TDW Large, on a dark
// background, sets WARN to the runway amber (C.warn) so it has one amber (owner, 17 Dec 2026)
const WARN_ON_COLOR = new Color("#FFD9A8");
let WARN = WARN_ON_COLOR;
const WHITE = Color.white();
const SOFT = new Color("#FFFFFF", 0.82);
const FAINT = new Color("#FFFFFF", 0.65);

// Runway colors
const C = {
  bgTop: new Color("#1E293B"),
  bgBottom: new Color("#334155"),
  label: new Color("#94A3B8"),
  text: new Color("#E2E8F0"),
  white: Color.white(),
  bestBg: new Color("#34C759", 0.24),
  bestText: new Color("#B9F5C9"),
  cautionBg: new Color("#FBBF77", 0.22),   // best runway when the inputs aren't fully reliable
  cautionText: new Color("#FDE1C0"),
  rowBg: new Color("#FFFFFF", 0.08),
  rowText: new Color("#CBD5E1"),
  warn: new Color("#FBBF77"),
  // The METAR time line, the same 82% white in every widget (owner, 17 Dec 2026: every widget's title bright white, every METAR time line the same 82% white)
  metar: new Color("#FFFFFF", 0.82),
};
// One amber on this dark widget, the runway amber (owner, 17 Dec 2026): the TAF warnings, gust winds and METAR
// line used the paler amber made for TDW TAF's colored backgrounds. The green category box keeps it.
WARN = C.warn;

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
// Fresh reports shared between the widgets on this device (owner, 13 Dec 2026): after a METAR or
// TAF download, each station's reports are saved in "TDW Shared Weather" (this device only), and
// another widget asking for the same station within SHARED_WX_MIN minutes uses that copy instead of
// downloading again. Optional: with no copy (a widget installed alone, or the first to refresh) the
// widget downloads as before. A copy is used only when it is this kind and station, saved less than
// SHARED_WX_MIN minutes ago (never in the future), readable, and holds only that station's reports;
// each widget then checks the reports exactly as if it had just downloaded them.
// A copy's age counts from when its request started (t). A newer report is never replaced by an older
// one (review, 13 Dec 2026: a slow request finishing late had overwritten a newer copy): the copy is
// replaced only when the new answer's newest report is newer, or as new and from a later request.
const SHARED_WX_MIN = 5;
const SHARED_WX_V = 2;
// The newest report time in a list (ms): METAR obsTime (s) or reportTime, TAF issueTime; -Infinity if none
function newestReportMs(list) {
  let best = -Infinity;
  for (const x of list || []) {
    if (!x || typeof x !== "object") continue;
    const o = num(x.obsTime), t = o !== null && o > 0 ? o * 1000 : Date.parse(x.issueTime || x.reportTime || "");
    if (Number.isFinite(t) && t > best) best = t;
  }
  return best;
}
function sharedWxPath(kind, id) {
  const fm = FileManager.local(), dir = fm.joinPath(fm.documentsDirectory(), "TDW Shared Weather");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* sharing is optional */ }
  return fm.joinPath(dir, `${kind}-${String(id).replace(/[^A-Z0-9]/g, "_")}.json`);
}
function sharedWxGet(kind, id) {
  try {
    const c = readJson(FileManager.local(), sharedWxPath(kind, id));
    const age = c ? Date.now() - num(c.t) : NaN;
    if (!c || c.v !== SHARED_WX_V || c.kind !== kind || c.id !== id || !(age >= 0 && age < SHARED_WX_MIN * 60000) || !Array.isArray(c.list) ||
        !c.list.every((x) => x && typeof x === "object" && String(x.icaoId || "").toUpperCase() === id)) return null;
    console.log(`${kind} ${id}: shared copy from another widget, ${Math.round(age / 1000)} s old`);
    return { list: c.list, shared: true };
  } catch (e) { return null; }
}
// started: when this answer's request was sent (ms)
function sharedWxPut(kind, ids, list, started) {
  if (typeof RUN_DONE !== "undefined" && RUN_DONE) return;            // a late answer never overwrites a newer copy
  for (const id of ids) {
    try {
      const mine = list.filter((x) => x && typeof x === "object" && String(x.icaoId || "").toUpperCase() === id);
      const path = sharedWxPath(kind, id), newest = newestReportMs(mine);
      const old = readJson(FileManager.local(), path);
      if (old && old.v === SHARED_WX_V && old.kind === kind && old.id === id && Array.isArray(old.list)) {
        const oldNewest = newestReportMs(old.list), oldT = num(old.t);
        // An older report, or the same one from an earlier request: the copy already there is kept
        if (newest < oldNewest || (newest === oldNewest && oldT !== null && oldT >= started)) continue;
      }
      writeJson(FileManager.local(), path, { v: SHARED_WX_V, kind, id, t: started, list: mine });
    } catch (e) { /* sharing is optional */ }
  }
}

// One request for an airport and its backup (owner, 13 Dec 2026): the first ask for this airport's
// METAR or TAF also asks for the backup ("ids=KTDW,KAMA"), and the answer is kept for this run, so
// asking for the backup later costs nothing. Each widget still picks out each station's own reports.
// A failed combined request isn't reused for the backup: it gets its own request when asked.
// fresh: a separate request now, never the kept one or a shared copy (a second try at the same time
// on a slow connection).
const AWC_RUN = {};
function awcStations(kind, id, backup, fresh = false) {
  const url = (ids) => `https://aviationweather.gov/api/data/${kind}?ids=${ids.join(",")}&format=json`;
  if (fresh) return awcList(url([id]));
  const k = (x) => `${kind}:${x}`;
  if (AWC_RUN[k(id)]) return AWC_RUN[k(id)];
  // Another widget's fresh copy (see above), station by station
  const own = sharedWxGet(kind, id);
  if (own) { AWC_RUN[k(id)] = Promise.resolve(own); return AWC_RUN[k(id)]; }
  const ids = backup && backup !== id && !AWC_RUN[k(backup)] && !sharedWxGet(kind, backup) ? [id, backup] : [id];
  const started = Date.now();
  const p = awcList(url(ids));
  for (const x of ids) if (!AWC_RUN[k(x)]) AWC_RUN[k(x)] = p;
  p.then((r) => {
    if (r.fail) { for (const x of ids) if (x !== id && AWC_RUN[k(x)] === p) delete AWC_RUN[k(x)]; return; }
    sharedWxPut(kind, ids, r.list, started);
  });
  return p;
}
// Only TAFs that name the station asked for count; of those, the newest usable one. Requests
// follow the run's time budget (NET_OK / NET_TIMEOUT, set by the widget).
async function loadTaf(id) {
  if (!id || !NET_OK()) return null;
  try {
    const r = await awcStations("taf", id, id === STATION ? BACKUP_TAF_STATION : null);
    if (r.fail) { WX_FAIL[`taf:${id}`] = r.fail; return null; }
    const data = r.list;
    ANSWERED[`taf:${id}`] = true;
    // Every record it has for a station is kept for the choice (taf-choice.js), cancellations and unreadable
    // ones included; the backup's too, when it was asked for in the same request
    const of = (x) => data.filter((t) => t && typeof t === "object" && String(t.icaoId || "").toUpperCase() === x).map((t) => { cleanGroups(t); t._source = x; return t; });
    const all = of(id);
    seeTafs(id, all);
    if (id === STATION && BACKUP_TAF_STATION && BACKUP_TAF_STATION !== id) seeTafs(BACKUP_TAF_STATION, of(BACKUP_TAF_STATION));
    return all.filter((t) => tafKind(t) === "taf" && tafUsable(t)).sort((a, b) => (Date.parse(b.issueTime) || 0) - (Date.parse(a.issueTime) || 0))[0] || null;
  } catch (e) {
    return null;
  }
}

// The TAF in effect now, from the weather service (owner, 27 Dec 2026). Once a new TAF is out, the plain answer
// has only that one, up to about 40 minutes before it starts; asked by valid time with a date, the service
// gives the one in effect, amendments included (seen on the owner's iPad, 28 Dec 2026 0536Z: KAMA's of 0435Z).
// null: no answer in time, or none in effect (then the saved TAF, as before). Not asked for an NWS TAF, which
// counts from its issue (S204-D22). Its other records (cancelled, unreadable) are kept for the choice too
async function loadTafNow(id) {
  if (!id || !NET_OK() || remainingS() < 9) return null;
  const at = new Date().toISOString().replace(/^(\d+)-(\d+)-(\d+)T(\d+):(\d+).*$/, "$1$2$3_$4$5"), nowS = Date.now() / 1000;
  const r = await withTimeout(awcList(`https://aviationweather.gov/api/data/taf?ids=${id}&format=json&time=valid&date=${at}`), Math.max(1, Math.min(6, remainingS() - 6))).catch(() => ({}));
  const all = (r.list || []).filter((x) => x && typeof x === "object" && String(x.icaoId || "").toUpperCase() === id).map((x) => { cleanGroups(x); x._source = id; return x; });
  const use = all.filter((x) => tafKind(x) === "taf" && tafUsable(x) && x.validTimeFrom <= nowS && Number.isFinite(issuedAt(x)));
  seeTafs(id, all.filter((x) => use.includes(x) || tafKind(x) !== "taf"));
  return use.sort((a, b) => issuedAt(b) - issuedAt(a))[0] || null;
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
const tafUsable = (taf) => tafReadable(taf) && num(taf.validTimeTo) > Date.now() / 1000;
// The same, expired or not
function tafReadable(taf) {
  const ok = (v) => Number.isFinite(num(v));
  return !!taf && ok(taf.validTimeFrom) && ok(taf.validTimeTo) && num(taf.validTimeFrom) < num(taf.validTimeTo) &&
    Array.isArray(taf.fcsts) && taf.fcsts.some((p) => isBase(p) && ok(p.timeFrom));
}
// A cancelled TAF: CNL in this text (shared with TDW Route), and how long a cancellation is kept: longer than
// any TAF issued before it is valid (30 h at most, starting soon after its issue)
const saysCnl = (text) => /\bCNL\b/.test(String(text || ""));
const CNL_KEEP_MS = 36 * 3600000;
// A saved TAF must come from this airport, its TAF backup, or (_fallback) one of the
// nearby TAF airports tried automatically, still within 60 nm of this airport.
function tafSourceOk(t) {
  if (!t || String(t.icaoId || "").toUpperCase() !== t._source) return false;   // the saved TAF must be that station's
  if ([STATION, BACKUP_TAF_STATION].includes(t._source)) return true;
  if (!t._fallback || SITE.lat === null || SITE.lat === undefined || num(t.lat) === null || num(t.lon) === null) return false;
  return distNm({ lat: SITE.lat, lon: SITE.lon }, { lat: num(t.lat), lon: num(t.lon) }) <= 60;
}

// Which TAF is used, for TDW TAF and TDW Large (S204-F01, F02, F03; owner's decisions S204-D1 to D23, Dec 2026).
// One rule for every TAF of an airport, whether downloaded, "in effect now", saved or still to start:
// 1. Each record is first read as a usable TAF, cancelled (CNL), NIL, or unreadable. Only then filtered.
// 2. A cancellation or a NIL ends every TAF from that airport issued at or before it, and is kept 36 h.
// 3. The latest-issued TAF counts from its start. For a US National Weather Service TAF that's its issue
//    time, even before the first hour it's coded for (NWS Instruction 10-813, 4.10: "valid immediately");
//    for any other TAF, or one that can't be told, the coded start.
// 4. An older TAF never fills in after a newer one it overlapped, even once the newer one has ended (the
//    same rule as TDW Route's stationCat). One that starts when the newer one ends may follow it.
//    With the same issue time, a correction (COR) or the later time in the TAF's own text comes first (tafBeats).
// 5. Two that can't be put in order: the worse category for each hour, both TAFs' warnings, in amber.
// Chosen again after every wait, and once more just before drawing, always from what is saved then.

// Is this a US NWS TAF? From the airport code (US, its territories, and the Pacific islands NWS Guam
// forecasts for) and the TAF's own text: visibility in statute miles (P6SM), as 10-813 codes it. A US military
// TAF gives it in meters (9999), with QNH and 5/6 turbulence and icing groups (AFMAN 15-124), so isn't one.
// No text, or text that doesn't show it: not known, so not treated as one (held until its coded start)
function isNwsTaf(t) {
  const us = /^(K[A-Z0-9]{3}|P[AFGHKMOPTW][A-Z0-9]{2}|T[IJ][A-Z0-9]{2}|NSTU)$/;
  const raw = ` ${String(t.rawTAF || "").replace(/\s+/g, " ")} `;
  return us.test(String(t.icaoId || "").toUpperCase()) && /[ /]P?\d+SM /.test(raw) && !/ QNH\d{4}INS| \d{4} | [56]\d{5} /.test(raw);
}
// When a TAF starts to count (epoch s)
function tafCounts(t) {
  const iss = issuedAt(t) / 1000;
  return isNwsTaf(t) && Number.isFinite(iss) ? Math.min(t.validTimeFrom, iss) : t.validTimeFrom;
}
// "taf", "cnl", "nil" or "bad". CNL and NIL only in the TAF's own text, never in its remarks; NIL only where
// the forecast would be, unless there is no forecast at all
function tafKind(t) {
  const text = String(t.rawTAF || "").replace(/\s+/g, " ").split(/ RMK\b/)[0];
  if (saysCnl(text)) return "cnl";
  const read = tafReadable(t);
  if (/^ ?(TAF )?((AMD|COR) )*([A-Z][A-Z0-9]{3} )?(\d{6}Z )?(\d{4}\/\d{4} )?NIL\b/.test(text) || (!read && /\bNIL\b/.test(text))) return "nil";
  return read ? "taf" : "bad";
}

// The time in the TAF's own text (ms; "TAF COR KAMA 032352Z"), or NaN; and whether it's a correction. A corrected
// TAF keeps the original's header time, and has its own in its text (NWS Instruction 10-813, Appendix C3).
// odd: there is a time, but not one to believe
function tafText(t) {
  const m = String(t.rawTAF || "").replace(/\s+/g, " ").match(/^ ?((?:[A-Z][A-Z0-9]{2,3} )*)(\d\d)(\d\d)(\d\d)Z (.{0,12})/), iss = issuedAt(t);
  if (!m) return { time: NaN, odd: false, cor: false, amd: false };
  const d = new Date(iss), has = (w) => w.test(`${m[1]}${m[5].split(/\d{4}\/\d{4}/)[0]}`);
  // The month isn't in the text: the one nearest the issue time. Over 30 h from it, or 1 h ahead of now: not believed
  // Only in a month that has that day: Date.UTC would read 31 November as 1 December
  const at = [-1, 0, 1].map((k) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, +m[2], +m[3], +m[4])).filter((x) => new Date(x).getUTCDate() === +m[2]).sort((a, b) => Math.abs(a - iss) - Math.abs(b - iss))[0];
  const ok = +m[3] < 24 && +m[4] < 60 && Math.abs(at - iss) <= 30 * 3600000 && at <= Date.now() + 3600000;
  return { time: ok ? at : NaN, odd: !ok, cor: has(/\b(COR|CC[A-Z])\b/), amd: has(/\bAMD\b/) };
}
// Two records with the same issue time: does a come after b? By their text only: the later time in it; at the
// same time, or with a time that can't be read, the correction. One timed after a correction that isn't an amendment
// or a correction itself contradicts it: not settled. One without its text can't be compared either
function tafBeats(a, b) {
  if (!a.t.rawTAF || !b.t.rawTAF) return false;
  const x = tafText(a.t), y = tafText(b.t), known = Number.isFinite(x.time) && Number.isFinite(y.time);
  if (!known || x.time === y.time) return x.cor && !y.cor;
  return x.time > y.time && (x.cor || x.amd || !y.cor);
}

// Every record this run got, by station: { KAMA: [record] }. A nearby airport tried automatically: TAF_NEAR
const TAF_SEEN = {};
const TAF_NEAR = [];
function seeTafs(id, list) {
  const l = TAF_SEEN[id] || (TAF_SEEN[id] = []);
  for (const t of list) if (t && !l.includes(t)) l.push(t);
}
const tafEntry = (t, live) => {
  const kind = tafKind(t), iss = issuedAt(t);
  return { t, live, kind, iss, from: t.validTimeFrom, to: t.validTimeTo, start: kind === "taf" ? tafCounts(t) : null };
};
const tafCachePath = (fm) => fm.joinPath(fm.documentsDirectory(), CUSTOM ? `taf-${STATION}-cache.json` : "tdw-forecast-cache.json");
// The saved file as it is now: both TAFs, ended ones too (so an older one can't come back after them)
function savedEntries(fm, path) {
  const raw = readJson(fm, path);
  return [raw, raw && raw._nextSaved].map((s) => (s && typeof s === "object" && Array.isArray(s.fcsts) ? tafEntry(cleanGroups(s), false) : null))
    .filter((s) => s && s.kind === "taf" && tafSourceOk(s.t));
}

// ---------- What must not be forgotten about an airport's TAFs: taf-cancelled-KAMA.json ----------
// A file of its own (S204-D18): release #170 drops a field it doesn't know from the TAF file, and leaves this
// file alone. { id, end: { iss, kind }, bads: [{ issueTime, rawTAF }], tafs: [TAF], lost: ms }:
//   end: the newest cancellation or NIL
//   bads: newer records nobody can read (issue time, and the start of the text), each until something settles it (badOpen)
//   tafs: the newest TAFs, whole, from when they're known until 36 h after their end: the one that counts, one
//   still to start, one an older TAF could come back after (tidyTafs); and both of two that can't be put in order
//   (two), until the service sends only one of them. The TAF file can't be relied on for that:
//   #170 can save an original over its correction, and a nearby airport's TAF is saved over this airport's
//   lost: this file was found damaged then. What it held isn't known, so a TAF issued before that may be
//   cancelled: shown in amber, never as if nothing had happened. A damaged file is not the same as no file.
const markPath = (fm, id) => fm.joinPath(fm.documentsDirectory(), `taf-cancelled-${id}.json`);
const markText = (fm, id) => { try { const p = markPath(fm, id); return fm.fileExists(p) ? fm.readString(p) : null; } catch (e) { return undefined; } };
const badEntry = (t) => ({ iss: issuedAt(t), t: { issueTime: t.issueTime, rawTAF: String(t.rawTAF || "").replace(/\s+/g, " ").slice(0, 60) } });
function readMark(text, id) {
  if (text === null) return { tafs: [], bads: [] };
  const now = Date.now(), fresh = (ms) => ms > now - CNL_KEEP_MS, time = (v) => typeof v === "number" && Number.isFinite(v) && v <= now + 3600000;
  try {
    const m = JSON.parse(text);
    const good = m && m.id === id && (!m.end || (time(m.end.iss) && ["cnl", "nil"].includes(m.end.kind))) && [m.tafs || [], m.bads || []].every(Array.isArray) &&
      (m.bads || []).every((b) => b && typeof b.rawTAF === "string" && time(Date.parse(b.issueTime))) && (m.lost === undefined || time(m.lost));
    const tafs = good ? (m.tafs || []).map((t) => tafEntry(cleanGroups({ ...t, _source: id, _fallback: ![STATION, BACKUP_TAF_STATION].includes(id) || undefined }), false)) : [];
    if (good && tafs.every((e) => e.kind === "taf" && (time(e.iss) || (tafs.length > 1 && !Number.isFinite(e.iss))) && String(e.t.icaoId).toUpperCase() === id)) return { tafs: tafs.map((e) => ({ ...e, two: !Number.isFinite(e.iss) || tafs.some((x) => x !== e && x.iss === e.iss) })).filter((e) => fresh(e.to * 1000)), end: m.end && fresh(m.end.iss) ? { iss: m.end.iss, kind: m.end.kind } : undefined,
      bads: (m.bads || []).map(badEntry).filter((b) => fresh(b.iss)), lost: fresh(m.lost) ? m.lost : undefined };
  } catch (e) { /* damaged: below */ }
  return { tafs: [], bads: [], lost: now };
}
const laterOf = (a, b, k) => (!a ? b : !b || k(a) >= k(b) ? a : b);
// The same forecast in two records (a saved copy, and the same one downloaded again)
const sameTaf = (a, b) => a.from === b.from && a.to === b.to && JSON.stringify(a.t.fcsts) === JSON.stringify(b.t.fcsts);
// Of these TAFs of one airport, those that still matter (the first of two alike is kept): not one a cancellation ended,
// not one another with the same issue time comes after, and not one a newer TAF has replaced for good: a newer one
// that already counts, and ends as late or later, keeps out everything the older one would. Two that can't be put in
// order (two) both stay; one of them with no issue time that can be compared, only beside another and until it ends
function tidyTafs(list, end, nowS) {
  const l = list.filter((e) => e.kind === "taf" && Number.isFinite(e.iss) && e.to * 1000 > Date.now() - CNL_KEEP_MS && (!end || e.iss > end.iss)), isCor = (e) => tafText(e.t).cor, out = [];
  for (const e of l.filter((x) => !l.some((y) => y.iss === x.iss && tafBeats(y, x))).sort((a, b) => b.iss - a.iss || isCor(b) - isCor(a)))
    if (!out.some((n) => (n.iss === e.iss ? !(n.two && e.two) || sameTaf(n, e) : n.start <= nowS && n.to >= e.to))) out.push(e);
  for (const e of list) if (e.two && e.kind === "taf" && !end && !Number.isFinite(e.iss) && e.to > nowS && out.length && !out.some((n) => sameTaf(n, e))) out.push(e);
  return out;
}
// What was remembered, less what the service has just answered without: when it sends one of two that couldn't be put
// in order, that one is its answer. Never a correction for a record that isn't one
const stillTwo = (was, live) => was.filter((w) => (Number.isFinite(w.iss) ? !live.some((y) => y.iss === w.iss && !tafBeats(w, y) && (tafText(y.t).cor || !tafText(w.t).cor)) : !live.length));
// Does an unreadable record come after this TAF? A later issue; or the same one with a correction, a later time in its
// text, or a time that can't be believed where this TAF's can (their order isn't known, so it's still said)
function badAfter(bad, x) {
  const a = tafText(bad.t), b = tafText(x.t);
  return bad.iss > x.iss || (bad.iss === x.iss && (tafBeats(bad, x) || a.time > b.time || (a.odd && !b.odd)));
}
// Those still open: not once a cancellation or a newer TAF that counts has come, or the same issue came readable
const badOpen = (bads, tafs, end, nowS) => bads.filter((b, i) => !bads.slice(0, i).some((o) => o.iss === b.iss && o.t.rawTAF === b.t.rawTAF) && !(end && end.iss >= b.iss) && !tafs.some((x) => !badAfter(b, x) && (x.iss === b.iss || x.start <= nowS)));
// Read again just before saving, so what another widget saved meanwhile is kept: the newest of each. Scriptable
// has no file lock: this makes a lost save unlikely, not impossible. One that can't be read now isn't saved over
function saveMark(fm, id, add) {
  if (typeof RUN_DONE !== "undefined" && RUN_DONE) return;
  for (let i = 0; i < 4; i++) {
    const text = markText(fm, id);
    if (text === undefined) return;
    const was = readMark(text, id), nowS = Date.now() / 1000, end = laterOf(was.end, add.end, (x) => x.iss), all = add.tafs || [], sent = all.filter((e) => e.live), tafs = tidyTafs([...sent, ...stillTwo(was.tafs, sent), ...all.filter((e) => !e.live)], end, nowS), bads = badOpen([...was.bads, ...(add.bads || [])], tafs, end, nowS);
    // Damaged only if it is now too (was.lost): one read while another widget was writing it is whole by now
    const m = { id, end, bads: bads.length ? bads.map((b) => b.t) : undefined, tafs: tafs.map((e) => ({ ...plainTaf(e.t), _fallback: undefined })), lost: was.lost };
    const next = JSON.stringify(m);
    if (next === text || (text === null && !m.end && !m.bads && !m.tafs.length)) return;
    if (markText(fm, id) !== text) continue;
    writeJson(fm, markPath(fm, id), m);
    if (markText(fm, id) === next) return;
  }
}

// One airport's TAFs at nowS: { cur, next, at, clip, unsure, why, mark }
//   cur: the one that counts now · next, at: the one after it and when · clip: when a third one would follow
//   unsure: TAFs whose place in the order can't be told · why: [{ kind, ms or to }] what else to say
function tafState(fm, id, nowS, saved) {
  const text = markText(fm, id), mark = text === undefined ? { tafs: [], bads: [], lost: Date.now() } : readMark(text, id);
  const live = (TAF_SEEN[id] || []).map((t) => tafEntry(t, true)), all = [...live, ...saved.filter((s) => s.t._source === id), ...mark.tafs];
  const ends = live.filter((e) => e.kind === "cnl" || e.kind === "nil");
  const noTime = ends.find((e) => !Number.isFinite(e.iss));               // for this run only, never saved
  const end = ends.filter((e) => Number.isFinite(e.iss)).reduce((a, e) => laterOf(a, { iss: e.iss, kind: e.kind }, (x) => x.iss), mark.end);
  // With a cancellation, only a TAF known to be issued after it is left
  const left = all.filter((e) => e.kind === "taf" && !noTime && (!end || e.iss > end.iss));
  const dated = [], unsure = [], twins = [], sent = live.some((e) => e.kind === "taf");
  const known = left.filter((x) => Number.isFinite(x.iss));
  // The same issue time: first what the text settles. Then a downloaded record replaces the saved copy, unless
  // that's a correction and the downloaded one isn't. Whatever is left can't be put in order
  const beaten = (e) => known.some((x) => x !== e && x.iss === e.iss && tafBeats(x, e));
  const first = known.filter((e) => !beaten(e)), isCor = (e) => tafText(e.t).cor;
  const kept = first.filter((e) => e.live || !first.some((x) => x.live && x.iss === e.iss && (sameTaf(x, e) || !isCor(e) || isCor(x))));
  for (const e of kept.sort((a, b) => b.iss - a.iss || isCor(b) - isCor(a) || b.live - a.live)) {
    const twin = dated.find((d) => d.iss === e.iss);
    if (!twin) dated.push(e);
    else if ((twin.live || e.live || twin.two || e.two) && ![twin, ...twins].some((u) => sameTaf(u, e))) twins.push(e);
  }
  // Not once a newer one has replaced both; one that has ended isn't drawn, but the other's place is still not known
  const replaced = (e) => dated.some((n) => n.iss > e.iss && n.start <= nowS && e.from < n.to);
  unsure.push(...twins.filter((e) => e.to > nowS && !replaced(e)));
  // No issue time that can be compared: a downloaded one, or one remembered beside another while nothing is sent (a
  // saved one alone: see pickTaf)
  for (const e of left.filter((x) => !Number.isFinite(x.iss) && (x.live || (x.two && !sent)) && x.to > nowS)) if (![...dated, ...unsure].some((d) => sameTaf(d, e))) unsure.push(e);
  dated.sort((a, b) => b.iss - a.iss);
  const ruling = (s) => dated.find((x, k) => s >= x.start && s < x.to && !dated.slice(0, k).some((n) => s >= n.start && x.from < n.to)) || null;
  let cur = ruling(nowS), next = null, at = null, clip = null;
  for (const s of [...new Set(dated.flatMap((x) => [x.start, x.to]))].filter((x) => x > nowS).sort((a, b) => a - b)) {
    const r = ruling(s);
    if (!r || r === cur) continue;
    if (!next) { next = r; at = s; } else if (r !== next) { clip = s; break; }
  }
  const pair = [...twins, ...unsure].map((e) => ({ ...e, two: true }));
  // Nothing to compare with: a single TAF with no readable issue time is just used
  if (!cur && !next && unsure.length) cur = unsure.shift();
  const top = dated[0], why = [];
  // The latest downloaded one: a saved TAF that comes before it (a later issue, or its correction) is later
  const lastLive = known.filter((e) => e.live).reduce((a, e) => (!a || e.iss > a.iss || (e.iss === a.iss && tafBeats(e, a)) ? e : a), null);
  const pastLive = (x) => !x.live && !!lastLive && (x.iss > lastLive.iss || (x.iss === lastLive.iss && tafBeats(x, lastLive)));
  const bads = live.filter((e) => e.kind === "bad"), open = badOpen([...mark.bads, ...bads.filter((e) => Number.isFinite(e.iss)).map((e) => badEntry(e.t))], known, end, nowS);
  // Newer than the one that counts now (another may wait for its start), else than the newest; and still open
  const ref = cur && Number.isFinite(cur.iss) ? cur : top, unread = open.some((b) => !ref || badAfter(b, ref));
  const bad = !noTime && ((bads.length && bads.some((e) => !Number.isFinite(e.iss))) || unread);
  const over = top && top.to <= nowS && top.to > nowS - CNL_KEEP_MS / 1000 ? top : null;
  if (noTime) why.push({ kind: noTime.kind });
  else if (end && !cur) why.push({ kind: end.kind, ms: end.iss });
  if (over && !cur && !noTime) why.push({ kind: "ended", to: over.to });
  if (bad) why.push({ kind: "bad" });
  if (mark.lost && (cur || next) && !((cur || next).iss > mark.lost)) why.push({ kind: "lost" });
  const shown = cur || next, half = shown && !replaced(shown) && twins.some((e) => e.iss === shown.iss) && (twins.includes(shown) || twins.some((e) => e.iss === shown.iss && e.to <= nowS));
  if (unsure.length || half) why.push({ kind: "unsure", n: Math.max(2, 1 + unsure.length) });
  return { id, cur, next, at, clip, unsure, why, pastLive, anyLive: sent, dated,
    lost: mark.lost, mark: { end, bads: open, tafs: [...dated.map((d) => ({ ...d, two: pair.some((e) => e.iss === d.iss) })), ...pair] } };
}

// What the widget says about it. label: the airport's short name
function tafWhyText(w, id) {
  const a = shortId(id), when = w.ms ? ` ${dayTimeText(w.ms / 1000)}` : "";
  if (w.kind === "cnl") return `${a} TAF cancelled${when || ", time unknown"}`;
  if (w.kind === "nil") return `${a} TAF is NIL${when || ", time unknown"}: no forecast issued`;
  // "no newer TAF" only when the service answered; else why it didn't
  if (w.kind === "ended") return `${a} TAF ended ${dayTimeText(w.to)}: ${ANSWERED[`taf:${id}`] ? "no newer TAF" : id === STATION ? missingWhy("taf") : "not received"}`;
  if (w.kind === "bad") return `newer ${a} TAF unreadable`;
  if (w.kind === "lost") return `${a} TAF may be cancelled: record damaged`;
  if (w.kind === "unsure") return `${w.n} ${a} TAFs disagree: newest unknown`;
  return "";
}
const WHY_SHORT = { cnl: "TAF cancelled", nil: "TAF NIL", ended: "TAF ended", unsure: "TAFs disagree", bad: "newer TAF unreadable", lost: "TAF may be cancelled" };

// TAFs whose order isn't known, drawn as one: weather.js gives the worse of them for each hour
function joinTafs(e, more) {
  if (!more.length) return { ...e.t };
  return { ...e.t, validTimeFrom: Math.min(e.from, ...more.map((x) => x.from)), validTimeTo: Math.max(e.to, ...more.map((x) => x.to)),
  _badGroups: [e, ...more].reduce((n, x) => n + (x.t._badGroups || 0), 0), _worst: [e.t, ...more.map((x) => x.t)] };
}

// The TAF to show at nowS, from everything downloaded this run and saved now; null: none.
// last: nothing more will be asked, so a saved copy is used if that is all there is.
// { taf, stale, amber, notes: [text], why: text when there's no TAF, short, waiting, keep: [entries to save], states }
function pickTaf(nowS, last = false) {
  const fm = FileManager.local(), saved = savedEntries(fm, tafCachePath(fm));
  const ids = [...new Set([STATION, BACKUP_TAF_STATION, ...TAF_NEAR, ...saved.filter((s) => s.t._fallback).map((s) => s.t._source)].filter(Boolean))];
  const states = ids.map((id) => tafState(fm, id, nowS, saved)), own = states[0];
  const others = states.slice(1);
  // Out (or its later issue saved), and still to start
  const due = (x) => x && x.next && (x.next.live || x.anyLive);
  let s = null, n = null, at = null, held = false;           // the station shown; another station's TAF taking over
  // This airport's: downloaded, or saved while the service sent an older one or one still to start, or
  // (no answer at all) saved and issued within 6 h
  const ownNow = own.cur && (own.anyLive || (!ANSWERED[`taf:${STATION}`] && Date.now() - own.cur.iss < 6 * 3600000));
  if (ownNow) s = own;
  else if (due(own)) {
    // Its new TAF hasn't started: the backup's meanwhile, downloaded or saved
    s = others.find((x) => x.cur) || own;
    if (s !== own) { n = own.next; at = own.at; }
  } else {
    s = others.find((x) => x.anyLive && x.cur) || null;
    if (!s && (s = others.find(due) || null) && own.cur) { n = s.next; at = s.at; s = own; held = true; }
  }
  const lastOnly = !s;
  if (!s && last) s = states.find((x) => x.cur) || states.find((x) => x.next) || null;
  const undated = !s && last ? saved.find((x) => !Number.isFinite(x.iss) && x.to > nowS && !states.some((y) => y.id === x.t._source && y.mark.end)) : null;
  if (undated) s = { ...states.find((x) => x.id === undated.t._source), cur: undated };
  // What to say: about the station shown, and about each one before it that has no TAF now
  const said = states.slice(0, s ? states.indexOf(states.find((x) => x.id === s.id)) + 1 : ids.length);
  // That two disagree is said only where one of them is shown, now or later: not beside a nearby airport's TAF alone
  const drawn = (x) => !s || x.id === s.id || (n && n.t._source === x.id);
  const whys = said.flatMap((x) => x.why.filter((w) => w.kind !== "unsure" || drawn(x)).map((w) => ({ ...w, id: x.id, text: tafWhyText(w, x.id) })));
  const out = { id: whys.length ? whys[0].id : null, states, notes: whys.map((w) => w.text), why: null, short: null, taf: null, stale: false, amber: whys.length > 0, waiting: null, keep: [] };
  if (whys.length) { out.short = WHY_SHORT[whys[0].kind] || null; if (!s) out.why = whys[0].text; }
  if (!s || (lastOnly && !last)) return last ? out : null;
  const e = s.cur || s.next;
  if (s.cur && !n && s.next) { n = s.next; at = s.at; }
  const taf = joinTafs(e, s.unsure);
  if (n) {
    taf._next = joinTafs(n, s.unsure.length && n.t._source === s.id ? s.unsure : []);
    taf._newFrom = at;
    if (n.t._source === e.t._source && n.iss < e.iss) taf._follows = true;      // an older one that starts when this one ends
    // Only two fit: a third one isn't shown, so the second stops where it would take over
    if (s.clip && n === s.next && s.clip < taf._next.validTimeTo) { taf._next.validTimeTo = s.clip; out.notes.push(`later TAF from ${dayTimeText(s.clip)} not shown`); }
  }
  const newLive = (x) => { const st = states.find((y) => y.id === x.t._source); return x.live || (st.anyLive && !st.pastLive(x)); };
  // Cached: a saved TAF with no download behind it, or a later issue than the one downloaded (TAF-003), or its correction
  const older = [e, n].filter(Boolean).some((x) => states.some((y) => y.id === x.t._source && y.pastLive(x)));
  if (older) taf._olderDl = true;
  out.stale = older || (!e.live && !held && !newLive(e) && !(n && newLive(n)));
  if (!e.live && !out.stale) taf._held = true;
  // Before the first hour it's coded for, but already the one that counts
  if (s.cur && taf.validTimeFrom > nowS) taf._issued = true;
  out.taf = taf;
  // Nothing in effect, or only a saved copy of it, while a downloaded one waits for its start: more can be asked
  const w = n && newLive(n) ? n : !s.cur && newLive(e) ? e : null;
  out.waiting = w && !(e !== w && e.live) ? { id: w.t._source, nws: isNwsTaf(w.t), none: e === w } : null;
  // Saved: the one shown and this airport's newest, never a TAF with no known place in the order
  const spare = own.dated.find((x) => x !== e && x.to > nowS && x.start > nowS && own.dated.indexOf(x) === 0);
  out.keep = [e, spare || n].filter((x) => x && Number.isFinite(x.iss));
  return out;
}
// Remembered as soon as it's known, not only at the end: the run may be stopped before that
function noteTafs() {
  const fm = FileManager.local(), saved = savedEntries(fm, tafCachePath(fm));
  for (const id of Object.keys(TAF_SEEN)) if (TAF_SEEN[id].length) saveMark(fm, id, tafState(fm, id, Date.now() / 1000, saved).mark);
}
// Chosen, and saved as chosen. If another widget saved meanwhile, chosen again with that
function settleTaf(nowS) {
  const fm = FileManager.local(), path = tafCachePath(fm);
  const text = () => { try { return fm.fileExists(path) ? fm.readString(path) : null; } catch (e) { return undefined; } };
  let p = null;
  for (let i = 0; i < 3; i++) {
    const was = text();
    p = pickTaf(nowS, true);
    for (const s of p.states) saveMark(fm, s.id, s.mark);
    // Its other file looked damaged, but only while another widget was writing it: chosen again, with it whole
    const whole = (s) => { const t = markText(fm, s.id); return t !== undefined && !readMark(t, s.id).lost; };
    if (text() !== was || p.states.some((s) => s.lost && whole(s))) continue;
    if (p.keep.length) saveTafs(fm, path, p.keep[0].t, p.keep[1] ? p.keep[1].t : null);
    break;
  }
  return p;
}

// pre (optional): { taf } already downloaded for this airport this run (so it isn't asked twice).
// Asks only for what is still needed, chosen again after each answer; then settleTaf. Throws when there's none
async function fetchTaf(pre) {
  const secs = () => Date.now() / 1000;
  const ask = async (id) => { const t = await loadTaf(id); if (t) seeTafs(id, [t]); noteTafs(); return t; };
  if (pre && "taf" in pre) { if (pre.taf) seeTafs(STATION, [pre.taf]); noteTafs(); } else await ask(STATION);
  // The TAF in effect until a downloaded one starts (loadTafNow). Not for an NWS TAF: once issued it has
  // replaced the one before it
  const fillIn = async (p) => {
    if (!p || !p.waiting || p.waiting.nws || p.stale) return p;
    const t = await loadTafNow(p.waiting.id);
    if (t) { if (TAF_NEAR.includes(p.waiting.id)) t._fallback = true; seeTafs(p.waiting.id, [t]); }
    noteTafs();
    return pickTaf(secs());
  };
  let p = await fillIn(pickTaf(secs()));
  if ((!p || (p.waiting && p.waiting.none && p.waiting.id === STATION)) && BACKUP_TAF_STATION) {
    const bk = await ask(BACKUP_TAF_STATION);
    // An automatic TAF backup that answered with no usable TAF: forgotten, so the next run looks again
    if (!bk && ANSWERED[`taf:${BACKUP_TAF_STATION}`] && BACKUP_TAF_AUTO && AUTO_BACKUP.taf) {
      const fm = FileManager.local();
      try { if (fm.fileExists(AUTO_BACKUP.taf)) fm.remove(AUTO_BACKUP.taf); } catch (e) { /* next time */ }
    }
    const was = p;
    p = pickTaf(secs());
    if (!was) p = await fillIn(p);
  }
  // Neither has a usable TAF: try the next two nearest TAF airports within 60 nm.
  if (!p && SITE.lat !== null && SITE.lat !== undefined) {
    const tried = [STATION, BACKUP_TAF_STATION];
    const more = (await stationsNear({ lat: SITE.lat, lon: SITE.lon }, "taf"))
      .filter((x) => !tried.includes(x.id) && x.d <= 60).slice(0, 2);
    for (const x of more) if (!p) {
      const t = await ask(x.id);
      if (t) { t._fallback = true; TAF_NEAR.push(x.id); p = await fillIn(pickTaf(secs())); }
    }
  }
  const r = settleTaf(secs());
  if (!r.taf) throw new Error("No TAF");
  return r;
}
// A TAF's issue time (ms), or NaN when it can't be compared: unreadable, or more than 1 h ahead of the
// clock (an impossible future date would otherwise pass for the newest until it expired)
const issuedAt = (t) => { const ms = Date.parse(t.issueTime); return ms <= Date.now() + 3600000 ? ms : NaN; };
// The saved TAFs (in effect, and still to start) that could themselves be shown: from a station this
// airport uses, not expired, with an issue time that can be compared
function savedTafs(fm, path) {
  const raw = readJson(fm, path);
  return [raw, raw && raw._nextSaved].map((s) => (s && typeof s === "object" ? cleanGroups(s) : null))
    .filter((s) => s && tafUsable(s) && tafSourceOk(s) && Number.isFinite(issuedAt(s)));
}
// A TAF without what was only worked out for this run
function plainTaf(t) {
  const { _next, _newFrom, _held, _nextSaved, _groups, _olderDl, _follows, _issued, _worst, ...rest } = t;
  return rest;
}
// Saved: the TAF in effect, and (next) a newer one that hasn't started yet, each checked first. Not
// after the run has finished (a late answer never overwrites what a newer run saved), and never in
// place of a later issue from the same station that is still valid (TAF-003).
function saveTafs(fm, path, cur, next) {
  if (typeof RUN_DONE !== "undefined" && RUN_DONE) return;
  const ok = (t) => t && String(t.icaoId || "").toUpperCase() === t._source && tafUsable(t) && Number.isFinite(Date.parse(t.issueTime));
  if (!ok(cur)) return;
  // Only what would really be saved is compared: a next TAF refused here can't stand in for a newer saved
  // one, nor can one with an impossible issue time, or one still to start for the newest in effect
  const nxt = next && ok(next) && next.validTimeFrom > cur.validTimeFrom ? next : null, set = nxt ? [cur, nxt] : [cur], nowS = Date.now() / 1000;
  // A TAF starts to count at its issue (NWS) or its coded start (tafCounts). One that a cancellation ended isn't lost
  const have = savedTafs(fm, path).filter((s) => { const e = readMark(markText(fm, s._source), s._source).end; return !e || issuedAt(s) > e.iss; });
  const lost = have.some((s) => set.some((t) => t._source === s._source) &&
    !set.some((t) => t._source === s._source && (issuedAt(t) > issuedAt(s) || (issuedAt(t) === issuedAt(s) && !tafBeats({ t: s }, { t }))) && (tafCounts(s) > nowS || tafCounts(t) <= nowS)));
  if (lost) return;
  // Only another station's TAF (the backup's) came in: this airport's own, saved and still to start, is
  // kept behind it (owner, 26 Dec 2026), so it's there from its start if the airport's still doesn't answer
  const own = nxt || cur._source === STATION ? null : have.find((s) => s._source === STATION && s.validTimeFrom > nowS && s.validTimeFrom > cur.validTimeFrom);
  writeJson(fm, path, { ...plainTaf(cur), _nextSaved: nxt || own ? plainTaf(nxt || own) : undefined });
}

// Latest METAR (the airport, else its backup), or null if neither has a recent report.
// fresh: a separate request, not the one shared with this airport (a second try at the same time)
async function loadMetar(id, fresh = false) {
  if (!id || !NET_OK()) return null;
  try {
    const r = await awcStations("metar", id, id === STATION ? BACKUP_STATION : null, fresh);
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

// METAR -> the observation the widget shows (clouds and wind checked like forecast groups)
function obsOf(m) {
  const o = { clouds: metarClouds(m), visib: m.visib, vertVis: m.vertVis,
    ...groupWind(m), wx: m.wxString, source: m._source };
  o.skyClear = metarClear(m);
  o.sky = skyKnown(o);
  o.ceil = ceilingOf(o);
  o.vis = parseVis(o.visib);
  o.time = m.obsTime ? new Date(m.obsTime * 1000) : (m.reportTime ? new Date(m.reportTime) : null);
  o.visQ = visQual(o.visib);
  o.lat = num(m.lat); o.lon = num(m.lon);
  o.cat = obsCategory(o, m.fltCat) || "UNK";
  const incomplete = !(o.vis !== null && o.sky), given = String(m.fltCat || "").toUpperCase();
  // The report's own category is worse than the one worked out from its ceiling and visibility: it's the
  // one shown, and said to be the report's (owner, 26 Dec 2026)
  const worse = o.cat !== "UNK" && o.cat === given && RANK[given] > RANK[category(o.ceil, o.vis, o.sky)];
  // Category from the report's own flight category (worse, or ceiling or visibility missing), not worked out
  o.catGiven = worse || (incomplete && o.cat !== "UNK" && o.cat === given);
  // The reported category named on the widget ("rptd IFR"): the worse one shown; or VFR when the ceiling or
  // visibility is missing: not confirmed, so the widget shows N/A (never green) with "rptd VFR" beside it
  o.rptdCat = worse ? given : incomplete && o.cat === "UNK" && given === "VFR" ? "VFR" : null;
  // Kept even when the category can't be worked out, if it has wind or weather (e.g. TS) or a reported
  // category: the warnings still come from it
  const useful = o.cat !== "UNK" || !!o.rptdCat || num(o.wspd) !== null || !!o.wx;
  return useful ? o : null;
}

// Sky and flight category of a METAR: the category rule for an observation (obsCategory), clear-sky
// codes, the cloud cover codes and whether the sky is known. Used with core/weather.js (ceilingOf,
// category, parseVis). Included inside core/weather-data.js (TAF, Large, Route) and by TDW Perf.
// Flight category of an observation: the worse of the category the report itself gives and what its
// ceiling and visibility allow (no cloud layers = no ceiling), also when both are known (owner,
// 26 Dec 2026, D4: a report saying IFR never shows as VFR). A better reported category never counts.
// Missing sky or visibility: the worse of the report's own category and what the known
// part shows, but only as a restriction (MVFR or worse). VFR needs both ceiling and visibility
// known: a report's own "VFR" with either missing is unconfirmed (null, shown as N/A).
// null = nothing usable.
function obsCategory(o, fltCat) {
  const own = category(o.ceil, o.vis, o.sky);
  const f = String(fltCat || "").toUpperCase();
  const given = ["MVFR", "IFR", "LIFR"].includes(f) ? f : null;   // a reported restriction stands
  const cat = given && RANK[given] > RANK[own] ? given : own;
  if (o.vis !== null && o.sky) return cat;
  return cat === "UNK" || cat === "VFR" ? null : cat;
}

// METAR reported a clear sky. With the raw report there, its current observation decides: the text from
// the remarks (RMK) or the trend (TEMPO, BECMG, NOSIG) on says nothing about the sky now (WX-001, Dec
// 2026: "RMK ... CLR BLO 120" and "BECMG NSC" had counted as a clear sky). The feed's own clear code, in
// "cover" or as a cloud layer (CLR, SKC ...), counts only when the observation has one too: the feed
// doesn't say which part of the report it comes from. Without a raw report the feed's code is all there is.
const CLEAR_SKY = /\b(SKC|CLR|NSC|NCD|CAVOK)\b/;
const obsPart = (raw) => String(raw || "").split(/\b(?:RMK|TEMPO|BECMG|NOSIG)\b/i)[0];
const noRaw = (m) => !String((m && m.rawOb) || "").trim();
const metarClear = (m) => CLEAR_SKY.test((noRaw(m) ? String((m && m.cover) || "") : obsPart(m.rawOb)).toUpperCase());
// A METAR's cloud layers, without a clear-sky layer that its raw observation doesn't bear out
const metarClouds = (m) => cloudsOf(m).filter((c) => noRaw(m) || metarClear(m) || !(c && CLEAR_SKY.test(c.cover)));

// The sky is known: cloud layers (an SKC/CLR entry counts), vertical visibility, or a
// reported clear sky. An empty layer list alone means "not stated", never "clear".
// Cloud cover codes the widget recognizes; anything else makes the sky unknown
const COVERS = ["SKC", "CLR", "NSC", "NCD", "CAVOK", "FEW", "SCT", "BKN", "OVC", "OVX", "VV"];
// Cloud layers as a list, cover codes in capitals (upCover, core/weather.js); anything else: none
// (skyKnown treats it as unknown)
const layers = (p) => (p && Array.isArray(p.clouds) ? p.clouds.map(upCover) : []);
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
// A layer's cover code in capitals, as every check compares it (review of #160: "ovc" passed the sky
// check, which capitalised it, but not the ceiling check, which didn't, so a 300 ft overcast read VFR)
const upCover = (c) => (c && typeof c === "object" ? { ...c, cover: String(c.cover ?? "").trim().toUpperCase() } : c);
const cloudsOf = (p) => Array.isArray(p.clouds) ? p.clouds.map(upCover) : p.clouds === null || p.clouds === undefined ? [] : [{ cover: "?", base: null }];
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
function prevailingIn(taf, t) {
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
  // An unreadable main group since the last full (FM/opening) forecast, or starting at the same time as
  // it (TAF-002: which of the two applies can't be told, whatever their order): unknown until the next
  // one (a BECMG after it would only change part of conditions nobody can read)
  if ((taf._badStarts || []).some((b) => b <= t && b >= lastReset)) return null;
  cur.becUncertain = becUncertain;
  const ceil = ceilingOf(cur);
  const vis = parseVis(cur.visib);
  const sky = skyKnown(cur);
  return { ...cur, ceil, vis, sky, visQ: visQual(cur.visib), cat: category(ceil, vis, sky) };
}

// TAFs whose order can't be told (S204-D15): the worse of them at one time, the whole forecast of that one (ties:
// the stronger gust, then the lower ceiling). One that can't be read then leaves it unknown, unless another is
// worse than VFR: missing data never makes it look better. at: what each one that covers it gives (prevailingIn)
function worstOf(at) {
  const known = at.filter((p) => p && p.cat !== "UNK").sort((a, b) => RANK[b.cat] - RANK[a.cat] || Math.max(gustOf(b), speed(b)) - Math.max(gustOf(a), speed(a)) || (a.ceil ?? Infinity) - (b.ceil ?? Infinity));
  const p = known[0] || null;
  if (known.length < at.length && !(p && RANK[p.cat] > 0)) return at.find((x) => x && x.cat === "UNK") || null;
  return p;
}

// The same for the TAF shown, which can be several whose order can't be told (_worst: see taf-choice.js)
function prevailingAt(taf, t) {
  return taf._worst ? worstOf(taf._worst.filter((x) => t >= x.validTimeFrom && t < x.validTimeTo).map((x) => prevailingIn(x, t))) : prevailingIn(taf, t);
}

// Worst TEMPO/PROB group that is in effect now or starts within
// TEMPO_LOOKAHEAD_HRS, if it is worse than the prevailing conditions
// at the time it starts. Ties go to the one that starts first. Only the part of a group inside the
// TAF's validity counts (tafStart to its end; TAF-001), as in gustAhead and collectWarnings.
// until (optional): look no further than this (a held TAF stops where the new one takes over)
function temporaryAhead(taf, now, until = Infinity) {
  const end = Math.min(now + TEMPO_LOOKAHEAD_HRS * 3600, num(taf.validTimeTo) ?? Infinity, until); // never past the TAF's end
  let worst = null;
  for (const p of taf.fcsts.filter(isTemp)) {
    const from = Math.max(p.timeFrom, tafStart(taf, now));
    if (p.timeTo <= from) continue;                                // already over, or over before the TAF starts
    if (from >= end) continue;                                     // too far ahead, or the TAF has ended
    // Checked at its start and at every main-forecast change while it lasts: the main
    // forecast can improve partway through, which makes the TEMPO the worse one then.
    let t = null, cat = null;
    for (const at of [from, ...changeTimes(taf, from, Math.min(p.timeTo, end))]) {
      if (at >= end) break;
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
  const all = taf._worst ? taf._worst.flatMap((x) => [...changesIn(x), x.validTimeFrom, x.validTimeTo]) : changesIn(taf);
  return [...new Set(all)].filter((t) => t > from && t < to).sort((a, b) => a - b);
}
function changesIn(taf) {
  const times = [];
  for (const p of taf.fcsts.filter(isBase)) {
    times.push(p.timeFrom);
    if (num(p.timeTo) !== null) times.push(num(p.timeTo));            // a group ending with no next one: a gap starts
  }
  for (const b of taf._badStarts || []) times.push(b);                // an unreadable group starts: N/A
  for (const p of taf.fcsts.filter(isBase)) {
    if (p.fcstChange === "BECMG" && becEnd(p, taf) !== null) times.push(becEnd(p, taf));
  }
  return times;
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
    const t = Math.max(p.timeFrom, t0);                    // never before the TAF starts
    if (p.timeTo <= t || t >= end) continue;
    // The TEMPO/PROB group's own wind (its direction may differ from the main forecast's)
    const gw = { ...p, ...groupWind(p) };                  // checked like every other wind
    if (gustOf(gw) >= GUST_ALERT_KT) hits.push({ t, g: gustOf(gw), wind: gw, tag: groupTag(p, taf) });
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
// When a forecast condition applies: "Thu 3 AM" when not today. In effect now: "fcst now", since it's the
// TAF's, not observed (owner, 23 Dec 2026: "G25 now" beside a METAR with no gusts); after a TEMPO or PROB
// tag, which already says it's a forecast, just "now". Observed weather is worded in obsHazards.
const whenText = (t, now, tag = "") => (t <= now ? (tag ? "now" : "fcst now") : dayTimeText(t));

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
function warningsIn(taf, now, obs, until = Infinity) {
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
    const t = Math.max(p.timeFrom, t0);   // never "now" before the TAF starts
    if (p.timeTo <= t || t >= end) continue;
    for (const h of wxHazards(p.wxString)) add(h.code, h.rank, t, `${h.icon} ${groupTag(p, taf)}${h.code} ${whenText(t, now, groupTag(p, taf))}`);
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
    if (t !== null) add("LLWS", 7, t, `🌀 ${groupTag(p, taf)}LLWS ${whenText(t, now, groupTag(p, taf))}`);
  }
  for (const g of rawShearTimes(taf)) {
    const t = shearAt(g.s, g.e);
    if (t !== null) add("LLWS", 7, t, `🌀 ${g.tag}LLWS ${whenText(t, now, g.tag)}`);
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
  if (gust) add(obsG && Math.max(gust.g, gust.max ? gust.max.g : 0) >= obsG + 10 ? "GUSTF" : "GUST", 2, gust.t, `💨 ${gust.tag}G${gust.g} ${gust.active ? whenText(now, now, gust.tag) : "at " + dayTimeText(gust.t)}` +
    // The strongest one too (small: without "max", so it fits)
    (gust.max ? ` · ${typeof widgetSize === "function" && widgetSize() === "small" ? "" : "max "}G${gust.max.g} ${dayTimeText(gust.max.t)}` : ""), gust.wind,
    Math.max(gust.g, gust.max ? gust.max.g : 0));

  // Soonest of each kind, then most serious first
  const best = {};
  for (const w of list.sort((a, b) => a.t - b.t || b.rank - a.rank)) if (!best[w.key]) best[w.key] = w;
  return Object.values(best).sort((a, b) => b.rank - a.rank || a.t - b.t);
}

// The warnings of TAFs whose order can't be told: every kind either one has, the more serious (then sooner) of
// two of a kind; a gust at least 10 kt stronger than the one kept is a warning of its own
function bothWarnings(lists) {
  const best = {};
  for (const w of lists.flat().sort((a, b) => b.rank - a.rank || a.t - b.t)) {
    if (!best[w.key]) best[w.key] = w;
    else if (w.key.startsWith("GUST") && (w.g || 0) >= (best[w.key].g || 0) + 10 && !(best.GUSTN && best.GUSTN.g >= w.g)) best.GUSTN = { ...w, key: "GUSTN" };
  }
  return Object.values(best).sort((a, b) => b.rank - a.rank || a.t - b.t);
}

// The same for the TAF shown, which can be several whose order can't be told (_worst)
function collectWarnings(taf, now, obs, until = Infinity) {
  return taf._worst ? bothWarnings(taf._worst.map((x) => (x.validTimeTo > now ? warningsIn(x, now, obs, until) : []))) : warningsIn(taf, now, obs, until);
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
// A short age from whole minutes: "12m", "1h", "1h 5m" (owner, 19 Dec 2026: was "1h5")
const ageShort = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);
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
  addLine(r, `${DOT[row.cat]} ${row.now ? "Now" : dayTimeText(row.t)}${row.fromNext || ""}`, Font.semiboldSystemFont(10), WHITE);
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
    // Hours between the two that neither covers: their own row, N/A, never the first one carried on
    if (num(held.validTimeTo) !== null && held.validTimeTo < nf && before.length < count) before.push({ t: held.validTimeTo, cat: "UNK", now: false, p: { wspd: null, gap: true } });
    // From the first hour it's coded for, when that's after it takes over (an NWS TAF counts from its issue)
    const ns = tafStart(next, nf), nc = prevailingAt(next, ns);
    if (!nc || before.length >= count) return before.slice(0, count);
    const after = timeline(next, ns, nc, count - before.length, withWind).map((r) => ({ ...r, now: false, fromNext: taf._follows ? " older" : " new" }));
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
// normal: the color when nothing needs a warning (TDW TAF passes SOFT, 82% white, for contrast on
// the category colors: owner, 16 Dec 2026; TDW Large keeps FAINT)
function addMetarAge(stack, obs, size = 9, minScale = 0.75, split = false, short = false, normal = FAINT) {
  if (!obs || !obs.time) {
    const why = missingWhy("metar");   // the service had no recent report, or couldn't be reached
    return addLine(stack, why ? `⚠️ METAR not received · ${why}` : "⚠️ No recent METAR", Font.semiboldSystemFont(size), WARN);
  }
  // Old by its actual age; rounded only to show it (S6-F01, Dec 2026: 60 min 20 s hadn't been old)
  const exactM = (Date.now() - obs.time.getTime()) / 60000, ageM = Math.max(0, Math.round(exactM)), old = exactM > METAR_OLD_MINUTES;
  const other = obs.source && obs.source !== STATION;
  // Another airport's report: its distance from this one, when both positions are known
  const nm = other && posValid(obs.lat, obs.lon) && posValid(SITE.lat, SITE.lon)
    ? Math.round(distNm({ lat: num(SITE.lat), lon: num(SITE.lon) }, { lat: num(obs.lat), lon: num(obs.lon) })) : null;
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const age = ageShort(ageM);
  const t = addLine(stack, short ? `${old || other ? "⚠️ " : ""}${other ? `${shortId(obs.source)} ` : "METAR "}${df.string(obs.time)} (${age}${other ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})`
    : `${old || other ? "⚠️ " : ""}${other ? `${shortId(obs.source)} ` : ""}METAR${split && other ? "\n" : " "}${df.string(obs.time)} (${age}${other ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})`,
    Font.systemFont(size), old || other ? WARN : normal);
  if (split && other) t.lineLimit = 2;
  t.minimumScaleFactor = minScale;   // small: shrinks further rather than cut off the age at the end
  return t;                          // the caller may allow a second line
}

// Before the first hour a TAF is coded for: an NWS one is in effect from its issue (_issued: S204-D22), another
// isn't yet (owner's wording, 29 Dec 2026)
const startText = (taf) => `${taf._issued ? "TAF in effect, coded from" : "TAF starts"} ${dayTimeText(taf.validTimeFrom)}`;

// Time zone the widget's times are in (the phone's), e.g. "CST"
function zoneText() { const df = new DateFormatter(); df.dateFormat = "zzz"; return df.string(new Date()); }

// ---------- Runways ----------
function normalize(deg) {
  // -> range -180..180
  let d = ((deg % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
}

// Rounded the cautious way: headwind down, tailwind and crosswind up, so rounding never
// hides a tailwind (-0.3 kt shows as TW 1) or shrinks a crosswind.
const EPS = 1e-6;
function components(windMag, speed, rwyHdg) {
  const angle = normalize(windMag - rwyHdg);
  const rad = (angle * Math.PI) / 180;
  const hw = speed * Math.cos(rad);
  const xw = speed * Math.sin(rad);
  return {
    hwRaw: hw,                               // unrounded, for ranking
    hw: hw >= -EPS ? Math.floor(hw + EPS) : -Math.ceil(-hw - EPS),
    xw: Math.ceil(Math.abs(xw) - EPS),
    side: xw >= 0 ? "R" : "L",
  };
}

// Wind as reported, checked: { spd, gst, dir } where dir is degrees TRUE (1-360), "VRB"
// (reported variable) or null (missing). bad = a reason the wind can't be used.
function windCheck(m) {
  const spd = num(m && m.wspd);
  const gRaw = m ? m.wgst : null;
  const gst = gRaw === null || gRaw === undefined || gRaw === "" ? 0 : num(gRaw);
  if (spd === null) return { none: true };
  if (spd < 0 || spd > 150) return { bad: "Wind speed invalid" };
  if (gst === null || gst < 0 || gst > 200) return { bad: "Gust value invalid" };
  if (gst > 0 && gst <= spd) return { bad: "Gust not above the wind speed" };
  if (spd === 0 && gst > 0) return { bad: "Calm wind with gusts" };
  const raw = m.wdir;
  if (String(raw ?? "").trim().toUpperCase() === "VRB") return { spd, gst, dir: "VRB" };
  const d = num(raw);
  if (spd === 0) return { spd, gst, dir: d };               // calm: direction doesn't matter
  if (raw === null || raw === undefined || String(raw).trim() === "") return { spd, gst, dir: null };   // missing, not VRB, not north
  if (d === null || !Number.isInteger(d) || d < 1 || d > 360) return { bad: "Wind direction invalid" };
  return { spd, gst, dir: d };
}
// Variable range from the raw METAR, checked: tens of degrees, 10-360, two different ends
// METAR rules (FMH-1 / aviationweather.gov): the dndndnVdxdxdx group follows the wind when the
// direction varies by 60° or more and the speed is over 6 kt, in tens of degrees TRUE, listed
// clockwise (so it can cross north, e.g. 320V040). Checked here:
//   bad:  unreadable (not tens of degrees, over 360, both ends equal, or a V group that isn't
//         three digits each, e.g. "12V240"): the range is ignored, and flagged
//   odd:  readable but not as the rules describe (span under 50°, i.e. 60° allowing for each
//         end rounded to 10°; speed 6 kt or less; prevailing direction outside the range): used,
//         widened to include the prevailing direction, and flagged
function rangeChecked(m) {
  const r = windRange(m);
  if (!r) {
    // A V group next to the wind that isn't the 3+3 digit form: malformed
    const raw = String((m && m.rawOb) || "");
    return /\b(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS)\s+\d{1,3}V\d{1,3}\b/.test(raw) ? { bad: true } : null;
  }
  const ok = (v) => v >= 0 && v <= 360 && v % 10 === 0;
  if (!ok(r.from) || !ok(r.to)) return { bad: true };
  const from = r.from || 360, to = r.to || 360;           // 000 = north = 360
  if (from === to) return { bad: true };
  const span = (((to - from) % 360) + 360) % 360;
  const odd = [];
  if (span < 50) odd.push("span");
  const spd = num(m.wspd);
  if (spd !== null && spd <= 6) odd.push("speed");
  const d = num(m.wdir);
  let f = from, t = to;
  if (d !== null && d > 0) {
    const inside = ((((d - from) % 360) + 360) % 360) <= span;
    if (!inside) {                                          // widen the nearer end to include it
      odd.push("prevailing");
      const back = (((from - d) % 360) + 360) % 360, fwd = (((d - to) % 360) + 360) % 360;
      if (back <= fwd) f = d; else t = d;
    }
  }
  return { from: f, to: t, raw: r, odd: odd.length ? odd : null };
}

// Ranked by sustained-wind headwind (paved runways first: see AVOID_UNPAVED). With gusts, each end also gets the gust
// crosswind and tailwind (gxw, gtw), since those are what to check against limits.
// Modes other than "wind" carry msg (what to show) and, where a wind could come from any
// direction, max (crosswind/tailwind could be up to this).
function rankRunways(metar) {
  const w = windCheck(metar);
  if (w.none) return { mode: "nowind", list: [], msg: "Wind not reported" }; // never shown as calm
  if (w.bad) return { mode: "badwind", list: [], msg: `${w.bad}: see METAR` };
  const { spd, gst, dir } = w;
  if (spd === 0) return { mode: "calm", list: [], msg: "Calm" };
  const max = Math.max(spd, gst);
  if (dir === "VRB") return { mode: "variable", list: [], max, msg: `Variable ${spd} kt` };
  if (dir === null) return { mode: "nodir", list: [], max, msg: "Wind direction not reported" };
  if (!SITE.runways.length && SITE.magVarUnknown && SITE.exact) return { mode: "novar", list: [], max, msg: "Runway winds unknown: no magnetic variation" };
  if (!SITE.runways.length) return { mode: "norwy", list: [], msg: typeof SITE_TIMED_OUT !== "undefined" && SITE_TIMED_OUT ? `Airport data for ${LABEL} not loaded in time`
    : typeof OFFLINE_SLOW !== "undefined" && OFFLINE_SLOW ? `Airport data for ${LABEL} not loaded in time (iCloud)` : `No runway data for ${LABEL}` };
  // Runway headings from the runway number are MAGNETIC; METAR wind is TRUE. Without the local
  // variation the components could be 20° off, so no runway is ranked.
  if (SITE.magVarUnknown) return { mode: "novar", list: [], max, msg: "Runway winds unknown: no magnetic variation" };
  const windMag = dir - SITE.magVarEast;
  // Variable direction (e.g. 120V240): the worst crosswind and tailwind anywhere in that
  // range, at the gust speed (vxw, vtw), shown when worse than at the prevailing direction
  // (which is always counted). A malformed range is ignored and flagged (rangeBad).
  const range = rangeChecked(metar);
  const rangeOk = range && !range.bad ? range : null;
  // Headings worked out from the runway number: ±5° is ASSUMED (a runway number is its magnetic
  // heading rounded to 10°), and the wind is treated as anywhere in that band. The real heading can
  // be further off (variation drift since the runway was numbered, an out-of-date record), so the
  // "≤" bounds are the worst case only within that assumption, not guaranteed limits; the best
  // runway stays amber and the bottom line says "hdg est. (±5° assumed)".
  const pad = SITE.hdgApprox ? 5 : 0;                // an estimate from the runway numbering, not a guarantee
  // An unreadable range: the wind could have been anywhere, so the "≤" bounds use the full
  // circle (the whole wind or gust); the prevailing-wind numbers stay shown for reference
  const base = range && range.bad ? { from: dir, to: dir } : rangeOk || (pad ? { from: dir, to: dir } : null);
  const baseSpan = range && range.bad ? 360 : base ? (((base.to - base.from) % 360) + 360) % 360 : 0;
  // span: the real width (360°+ = full circle, never wrapped back to a narrow range)
  const rangeMag = base && { from: base.from - SITE.magVarEast - pad, to: base.to - SITE.magVarEast + pad, span: baseSpan + 2 * pad };
  const list = SITE.runways.map((r, i) => {
    const c = components(windMag, spd, r.hdg);
    c._i = i;                                    // own slot: same-named runways never overwrite each other
    if (gst > spd) {                             // always worked out (cautions use it); SHOW_GUSTS: display only
      const g = components(windMag, gst, r.hdg);
      if (g.xw > c.xw) c.gxw = g.xw;
      if (g.hwRaw < -EPS && -g.hw > Math.max(0, -c.hw)) c.gtw = -g.hw;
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
  // Paved preferred, but say so when an unpaved end has at least 5 kt more headwind
  const ub = !list[0].surf ? list.find((r) => r.surf && r.hwRaw >= list[0].hwRaw + 5) : null;
  // Ranking stays by headwind; but say so when another end (same surface preference) has at
  // least 5 kt less worst-case tailwind (sustained, gust or in the range)
  const worstTW = (r) => Math.max(r.hw < 0 ? -r.hw : 0, r.gtw || 0, r.vtw || 0);
  const lessTW = list.find((r) => r !== list[0] && pavedFirst(r, list[0]) <= 0 && worstTW(r) <= worstTW(list[0]) - 5) || null;
  return { mode: "wind", list, rangeBad: !!(range && range.bad), rangeOdd: !!(range && range.odd), unpavedBetter: ub || null, lessTW }; // every runway end, best first
}

function densityAltitude(m) {
  const t = num(m.temp), alt = num(m.altim);
  if (!daInputsOk(m)) return null;
  if (typeof SITE.elevFt !== "number" || !Number.isFinite(SITE.elevFt) || SITE.elevFt < -1500 || SITE.elevFt > 15000) return null;
  const elevM = SITE.elevFt * 0.3048;
  const p = alt * Math.pow((288 - 0.0065 * elevM) / 288, 5.2561); // station pressure, hPa
  let T = t + 273.15;                                  // kelvin
  const d = num(m.dewp);
  if (d !== null) {                                    // humid air is lighter: virtual temperature
    const e = 6.1078 * Math.pow(10, (7.5 * d) / (237.3 + d)); // vapor pressure, hPa
    T = T / (1 - (e / p) * (1 - 0.622));
  }
  const ratio = p / 1013.25 / (T / 288.15);                 // air density relative to standard
  if (!(p > 0) || !(ratio > 0)) return null;
  const da = 145442.16 * (1 - Math.pow(ratio, 0.234969));
  // Very cold, high-pressure days near sea level reach -5,000 ft and below: allowed down to -10,000
  return isFinite(da) && da > -10000 && da < 25000 ? Math.round(da / 10) * 10 : null;
}
// Can a report's values be used for density altitude: a believable temperature and altimeter setting, and a
// dewpoint that isn't given, or is believable (present but unreadable: no)
const tempOk = (m) => { const t = num(m.temp); return t !== null && t >= -60 && t <= 60; };
const altimOk = (m) => { const a = num(m.altim); return a !== null && a >= 850 && a <= 1100; };
function dewpOk(m) {
  if (m.dewp === null || m.dewp === undefined || String(m.dewp).trim() === "") return true;
  const d = num(m.dewp);
  return d !== null && d <= num(m.temp) + 0.5 && d >= -80;
}
function daInputsOk(m) { return tempOk(m) && altimOk(m) && dewpOk(m); }

function obsDate(m) {
  if (m.obsTime) return new Date(m.obsTime * 1000);
  if (m.reportTime) return new Date(m.reportTime);
  return new Date(NaN); // no time: never shown as "now"
}

// The newer incomplete report beside a saved one, in a few words: "newer 9:53 PM: dir missing,
// 25G35 kt" (its wind shown when it's stronger than the saved report's: a known worse wind isn't hidden)
// label: the first word ("newer" beside a saved report; the airport's name beside a backup's report)
function newerText(newer, used, label = "newer") {
  if (!newer) return "";
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const w = windCheck(newer), u = windCheck(used);
  const what = w.none ? "wind missing" : w.bad ? "wind invalid" : "dir missing";
  const peak = (x) => (x.none || x.bad ? 0 : Math.max(x.spd, x.gst || 0));
  const stronger = !w.none && !w.bad && peak(w) > peak(u) ? `, ${w.spd}${w.gst ? `G${w.gst}` : ""} kt` : "";
  return `${label} ${df.string(obsDate(newer))}: ${what}${stronger}`;
}

// Medium: one line per runway, both ends side by side (17 | 35, 05 | 23).
// Airports with more than two runways show the two best-aligned ones.
// BEST_CAUTION: set by the widget when the weather or headings aren't fully reliable (backup or
// cached weather, approximate headings): the best runway is then amber, not green.
let BEST_CAUTION = false;
// Calm wind (owner, 14 Dec 2026): the runways are still listed, none marked best (no star, no
// color), each saying "Calm" and "no pref" in place of its headwind and crosswind.
// The runway ends as a list for addGrid, every one marked calm
const calmList = () => SITE.runways.map((r, i) => ({ ...r, _i: i, hw: 0, hwRaw: 0, xw: 0, side: "", calm: true }));
// big: one pair of ends only (TDW Runway medium at a one-runway airport): taller boxes and larger
// text, filling the space that would otherwise sit empty (owner, 16 Dec 2026)
function addGrid(w, list, maxLines = 2, noBest = false, big = false) {
  const bySlot = {};
  list.forEach((r) => (bySlot[r._i] = r));     // by position, so same-named runways stay separate
  const bestI = noBest ? -1 : list[0]._i;
  const pairs = [];
  for (let i = 0; i + 1 < SITE.runways.length; i += 2) pairs.push([i, i + 1]);
  // More runways than lines: the best runway's pair always shows, then paved before
  // unpaved, then most headwind (unrounded).
  const rank = (pair) => Math.max(...pair.map((i) => bySlot[i].hwRaw));
  const hasBest = (pair) => pair.includes(bestI);
  const shown = pairs.length > maxLines
    ? [...pairs].sort((a, b) => hasBest(b) - hasBest(a) || pavedFirst(bySlot[a[0]], bySlot[b[0]]) || rank(b) - rank(a)).slice(0, maxLines)
    : pairs;
  shown.forEach((pair, i) => {
    if (i > 0) w.addSpacer(6);
    const line = w.addStack();
    line.layoutHorizontally();
    line.spacing = 8;
    for (const i of pair) addRow(line, bySlot[i], i === bestI, big && shown.length === 1);
  });
}

function addRow(w, rwy, best, big = false) {
  const row = w.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  row.setPadding(big ? 12 : 5, 8, big ? 12 : 5, 8);
  row.cornerRadius = 10;
  // Best wind alignment (not a runway approval): green ⭐ only when the inputs are reliable;
  // amber ⚠️ with backup/cached weather, approximate headings or a possible tailwind
  const tailRisk = rwy.hw < 0 || rwy.gtw > 0 || rwy.vtw > 0;
  const caution = best && (BEST_CAUTION || tailRisk || !!SITE.hdgApprox || !!SITE.recordOld || rwy.surf === "unknown");
  row.backgroundColor = best ? (caution ? C.cautionBg : C.bestBg) : C.rowBg;
  // "RP": right traffic published for this end (owner, 17 Dec 2026, option A); nothing when left or not known
  const name = row.addText((best ? `${rwyLabel(rwy)} ${caution ? "⚠️" : "⭐"}` : rwyLabel(rwy)) + (rwy.rp === true ? " RP" : ""));
  // Small widget, a long name ("35L/R", "17 🌱"): smaller text, so the whole name and its marker fit
  // (owner, 13 Dec 2026, option B: it had been cut to "35L/R…"); the medium and large are unchanged
  const fam = typeof config !== "undefined" ? (config.runsInWidget ? config.widgetFamily : (typeof PREVIEW_SIZE !== "undefined" ? PREVIEW_SIZE : "")) : "";
  const small = fam === "small", long = String(rwyLabel(rwy)).length > 3 || rwy.rp === true;
  name.font = Font.heavySystemFont(big ? 26 : small && long ? 15 : 20);
  name.textColor = C.white;
  name.lineLimit = 1;
  name.minimumScaleFactor = small ? 0.5 : 0.7;

  row.addSpacer();

  const col = row.addStack();
  col.layoutVertically();
  const sub = best ? (caution ? C.cautionText : C.bestText) : C.rowText;

  if (rwy.calm) {                              // calm: no headwind or crosswind to give, no preference
    for (const s of ["Calm", "no pref"]) {
      const r0 = col.addStack(); r0.addSpacer();
      const t0 = r0.addText(s); t0.font = Font.semiboldSystemFont(big ? 13 : 10); t0.textColor = C.rowText; t0.lineLimit = 1; t0.minimumScaleFactor = 0.7;
    }
    return;
  }
  const tail = rwy.hw < 0 || rwy.gtw || rwy.vtw;
  let hwLabel = rwy.hw >= 0 ? `HW ${rwy.hw}` : `TW ${Math.abs(rwy.hw)}`;
  // Gust tailwind: added after the sustained value (a headwind stays shown): "HW 3 · gust TW 5".
  // Always shown, SHOW_GUSTS or not: a tailwind is never hidden by a display setting
  if (rwy.gtw) hwLabel = rwy.hw < 0 ? `${hwLabel} G${rwy.gtw}` : `${hwLabel} · gust TW ${rwy.gtw}`;
  if (rwy.vtw) hwLabel += ` TW≤${rwy.vtw}`; // tailwind possible within the variable range
  const hwRow = col.addStack();
  hwRow.addSpacer();
  const hwT = hwRow.addText(hwLabel);
  hwT.font = Font.semiboldSystemFont(big ? 13 : 10);
  hwT.textColor = tail ? C.warn : sub;
  hwT.lineLimit = 1;
  hwT.minimumScaleFactor = 0.7;

  let xwLabel = rwy.xw === 0 ? "XW 0" : `XW ${rwy.xw}${rwy.side}`;
  // Gust crosswind: shown with SHOW_GUSTS, and always when it's 5 kt or more above the sustained one
  if (rwy.gxw && (SHOW_GUSTS || rwy.gxw - rwy.xw >= 5)) xwLabel = `XW ${rwy.xw}${rwy.side} G${rwy.gxw}`;
  if (rwy.vxw) xwLabel += ` ≤${rwy.vxw}`;    // up to this within the variable range
  const xwRow = col.addStack();
  xwRow.addSpacer();
  const xwT = xwRow.addText(xwLabel);
  xwT.font = Font.semiboldSystemFont(big ? 13 : 10);
  xwT.textColor = sub;
  xwT.lineLimit = 1;
  xwT.minimumScaleFactor = 0.7;
}

// ---------- Large widget ----------
// How usable a report's wind is (as TDW Runway): 3 = complete (direction, VRB or calm), 2 = speed
// but no direction, 1 = wind missing or invalid, 0 = no report
function windQuality(m) {
  if (!m) return 0;
  const w = windCheck(m);
  if (w.bad || w.none) return 1;
  return w.spd > 0 && w.dir === null ? 2 : 3;
}
const largeMetarPath = (fm) => fm.joinPath(fm.documentsDirectory(), CUSTOM ? `large-${STATION}-metar-cache.json` : "tdw-large-metar-cache.json");
// Saved report: only from this airport or its current backup (its own station id), recent
// (MAX_CACHE_HOURS), and with complete wind and a readable wind range: only such reports are saved
function cachedLargeMetar() {
  try {
    const fm = FileManager.local();
    const c = readJson(fm, largeMetarPath(fm));
    const rc = c && rangeChecked(c);
    if (c && [STATION, BACKUP_STATION].includes(c._source) && String(c.icaoId || "").toUpperCase() === c._source &&
        usableAge(c, MAX_CACHE_HOURS * 60) && windQuality(c) === 3 && !(rc && (rc.bad || rc.odd))) return { m: c, stale: true };
  } catch (e) { /* none */ }
  return null;
}

// This airport's METAR (already asked for: ownP) and, when needed, its backup's. Each section of the
// widget uses whole reports, never a mix, and names where they come from:
//   now:   this airport's observation (obsOf: a missing sky or visibility never shows as VFR, and
//          its weather and wind still warn); its backup's only when this airport's gives no
//          category, with this airport's own weather kept beside it (as TDW TAF)
//   windM: the report the runway grid uses (as TDW Runway): complete wind from this airport, else
//          from the backup, else a saved complete report (windStale, with any newer incomplete
//          live report named: newer), else a report with incomplete wind (shown as such)
//   perfM: density altitude, altimeter and temperature, all from one report (LARGE-001, Dec 2026): the first
//          with believable values, at most OBS_MAX_AGE_MINUTES old: this airport's newest, its older one from
//          the same answer, the backup's; else the saved one when the winds use it too (perfStale); else null
// A backup already known is asked at the same time when this airport hasn't answered within 3 s;
// each request waits on its own, so a backup that times out never loses this airport's report.
// got: the station's newest report (loadMetar), first in the list; then its older ones from the same answer
async function reportsOf(id, got) {
  if (!got) return [];
  const p = AWC_RUN[`metar:${id}`], r = p ? await withTimeout(p, 1).catch(() => null) : null;
  const rest = (r && Array.isArray(r.list) ? r.list : []).filter((m) => m && typeof m === "object" && m !== got && String(m.icaoId || "").toUpperCase() === id && usableAge(m, OBS_MAX_AGE_MINUTES))
    .sort((a, b) => reportAgeMin(a) - reportAgeMin(b)).map((m) => ({ ...m, _source: id }));
  return [got, ...rest];
}
async function fetchLargeMetar(ownP) {
  const fm = FileManager.local();
  let qt = null;
  const quick = await Promise.race([ownP, new Promise((res) => { qt = Timer.schedule(3000, false, () => res(undefined)); })]);
  try { if (qt && qt.invalidate) qt.invalidate(); } catch (e) { /* already fired */ }
  const early = quick === undefined && BACKUP_STATION ? loadMetar(BACKUP_STATION, true) : null;   // a separate request; used only if needed
  const own = await ownP;
  const o1 = own ? obsOf(own) : null;
  if (o1) o1._m = own;
  let bk = null, bkAsked = false;
  if ((!own || windQuality(own) < 3 || !o1 || o1.cat === "UNK") && BACKUP_STATION) {
    bkAsked = true;
    bk = await withTimeout(early || loadMetar(BACKUP_STATION), Math.max(1, remainingS() - 1)).catch(() => null);
    if (bk && bk._source !== BACKUP_STATION) bk = null;
    // An automatic backup that answered with no current report: forgotten at once; one whose wind is
    // unusable: after 3 runs in a row (as TDW Runway). A failed request never counts against it.
    if (ANSWERED[`metar:${BACKUP_STATION}`] && BACKUP_AUTO && AUTO_BACKUP.metar && !RUN_DONE) {
      try {
        const f = AUTO_BACKUP.metar, saved = readJson(fm, f);
        const strikes = !bk ? 3 : windQuality(bk) < 3 ? (num(saved && saved.strikes) ?? 0) + 1 : 0;
        if (strikes >= 3) { if (fm.fileExists(f)) fm.remove(f); }
        else if (saved && (num(saved.strikes) ?? 0) !== strikes) { writeJson(fm, f, { ...saved, strikes }); }
      } catch (e) { /* next time */ }
    }
  }
  const o2 = bk ? obsOf(bk) : null;
  if (o2) o2._m = bk;
  let now = o1;
  if ((!o1 || o1.cat === "UNK") && o2 && o2.cat !== "UNK") {
    if (o1) { o2.ownWx = o1.wx || ""; o2.ownWind = o1; o2.ownIncomplete = true; }   // kept apart, never merged
    now = o2;
  } else if (!o1 && o2) now = o2;
  let windM = [own, bk].find((m) => windQuality(m) === 3) || null, windStale = false, newer = null;
  if (windM) {
    const rc = rangeChecked(windM);
    if (!(rc && (rc.bad || rc.odd)) && !RUN_DONE) writeJson(fm, largeMetarPath(fm), windM);   // complete reports only
  } else {
    const partial = [own, bk].find((m) => windQuality(m) === 2) || [own, bk].find((m) => windQuality(m) === 1) || null;
    const c = cachedLargeMetar();
    if (c) { windM = c.m; windStale = true; newer = partial && reportAgeMin(partial) < reportAgeMin(c.m) ? partial : null; }
    else windM = partial;
  }
  let perfM = (await reportsOf(STATION, own)).find(daInputsOk) || null, perfStale = false;
  if (!perfM && BACKUP_STATION) {
    // Normally already here, in this airport's own answer; asked for only when it isn't (a backup found this
    // run). For this line only: the winds and the weather now don't change
    let b = bk;
    if (!bkAsked) b = await withTimeout(loadMetar(BACKUP_STATION), Math.max(1, remainingS() - 1)).catch(() => null);
    perfM = (await reportsOf(BACKUP_STATION, b && b._source === BACKUP_STATION ? b : null)).find(daInputsOk) || null;
  }
  if (!perfM && windStale && daInputsOk(windM)) { perfM = windM; perfStale = true; }
  return { own, bk, now, windM, windStale, newer, perfM, perfStale };
}
// No answer in time at all: the saved report only (runway winds and performance, marked cached)
function offlineLargeMetar() {
  const c = cachedLargeMetar();
  return { own: null, bk: null, now: null, windM: c ? c.m : null, windStale: !!c, newer: null, perfM: c && daInputsOk(c.m) ? c.m : null, perfStale: !!c && daInputsOk(c.m) };
}

// Distance from this airport to another report's station, or null when either position is unknown
function stationNm(m) {
  return posValid(m && m.lat, m && m.lon) && posValid(SITE.lat, SITE.lon)
    ? Math.round(distNm({ lat: num(SITE.lat), lon: num(SITE.lon) }, { lat: num(m.lat), lon: num(m.lon) })) : null;
}
// Why the best runway is amber (as TDW Runway's caution reasons), most important first: where the
// winds come from and how old, whether runways could be compared, tailwinds, then data quality
let METAR_IN_TOP = false;   // the runway-winds line gives the report's time (the bottom line doesn't repeat it)
function largeCautions(metar, stale, ranked, newer) {
  const out = [];
  const r = { push: (t, p = 5) => out.push({ t, p }) };
  // Another airport's report, or one over an hour old: named with its time, age and distance here
  // (owner, 15 Dec 2026: the METAR timing said once; the bottom line then leaves it out)
  const other = !!(metar._source && metar._source !== STATION), oldR = reportAgeMin(metar) > 60;
  if ((other || oldR) && !stale) {
    const nm = other ? stationNm(metar) : null;
    const ageM = Math.max(0, Math.round(reportAgeMin(metar)));
    const age = !Number.isFinite(ageM) ? "?" : ageShort(ageM);
    const df0 = new DateFormatter();
    df0.useShortTimeStyle();
    r.push({ metar: true, toString: () => `${other ? `${shortId(metar._source)} ` : ""}METAR ${df0.string(obsDate(metar))} (${age}${other ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})` }, 0);
  } else if (other) {
    const nm = stationNm(metar);
    r.push(`${shortId(metar._source)} METAR${nm !== null ? ` (${nm} nm)` : " (dist?)"}`, 0);
  }
  if (stale) {
    const df = new DateFormatter();
    df.useShortTimeStyle();
    r.push(`cached ${df.string(obsDate(metar))}${newer ? `; ${newerText(newer, metar)}` : ""}`, 0);
  }
  if (oldR && stale) r.push("report >1 h", 1.5);
  const rw = SITE.runways && SITE.runways.length > 0;
  if (rw && SITE.magVarUnknown) r.push("var?", 1);
  if (rw && SITE.hdgApprox) r.push("hdg est. (±5° assumed)");
  if (ranked.rangeBad) r.push("wind range unreadable: ≤ = full wind", 3);
  if (ranked.rangeOdd) r.push("wind range irregular");
  if (SITE.recordOld) r.push("old rwy data");
  if (SITE.dataOld) r.push("airport data old/undated");
  if (SITE.rwyPartial) r.push("some rwy records unusable");
  if (LOCATION_OLD) r.push("saved location", 1.5);
  if (NEAREST && /^TDW \(/.test(LABEL)) r.push("airport fallback", 0);
  if (NEAREST && LOCATION_ROUGH) r.push(`location ±${(LOCATION_ROUGH / 1000).toFixed(1)} km`, 1.5);
  if (SITE.knownUnchecked) r.push("rwy data unverified", 5);
  const b = ranked.list[0];
  if (b && b.surf === "unknown") r.push("surface?");
  const tw = b ? Math.max(b.hw < 0 ? -b.hw : 0, b.gtw || 0, b.vtw || 0) : 0;
  if (tw > 0) r.push(b.hw < 0 && tw === -b.hw ? `TW ${tw} kt` : `TW up to ${tw} kt`, 1);
  if (ranked.lessTW) r.push(`${rwyLabel(ranked.lessTW)} less TW`, 2);
  if (ranked.unpavedBetter) r.push(`${rwyLabel(ranked.unpavedBetter)} aligns better`, 2.5);
  if (SITE.notCompared && SITE.notCompared.length) r.push(`${SITE.notCompared.join(",")} not compared`, 1);
  return out.sort((a, c) => a.p - c.p).map((x) => x.t);
}

// What the hazard check couldn't cover, in a few words each (empty = the METAR and the TAF covered
// the whole look-ahead): no or incomplete METAR, no TAF, forecast gaps or shorter than
// TEMPO_LOOKAHEAD_HRS, unreadable groups, an unclear BECMG, a saved TAF
function coverageNotes(tafR, obs, wx, cur, now) {
  const { taf, stale: tafStale } = tafR, out = [...tafR.notes];
  if (!obs) out.push(wx && wx.windStale ? "no live METAR" : "no recent METAR");
  else if (obs.vis === null || !obs.sky) out.push("METAR incomplete");
  if (!taf) { if (!tafR.why) out.push("TAF unavailable"); return out; }
  const end = now + TEMPO_LOOKAHEAD_HRS * 3600;
  const nf = taf._next && taf._newFrom > now ? taf._newFrom : Infinity;
  const fc = (t) => (t >= nf ? prevailingAt(taf._next, tafStart(taf._next, t)) : prevailingAt(taf, t));
  let gap = false;
  for (let t = Math.max(now, num(taf.validTimeFrom) ?? now); t < end && !gap; t += 1800) if (!fc(t)) gap = true;
  if (!gap) for (const t of [...changeTimes(taf, now, Math.min(end, nf)), ...(taf._next && nf < end ? changeTimes(taf._next, nf, end) : [])]) if (!fc(t)) gap = true;
  if (gap) out.push("partial forecast coverage");
  // Nothing forecast before the TAF starts: said with the time (owner, 21 Dec 2026: "partial forecast
  // coverage" alone didn't say that AUS's TAF for EDC only started at midnight)
  if (num(taf.validTimeFrom) > now) out.push(taf._issued ? startText(taf) : `no forecast until ${dayTimeText(num(taf.validTimeFrom))}`);
  if (taf._badGroups || (taf._next && taf._next._badGroups)) out.push("TAF groups unreadable");
  if (cur && cur.becUncertain) out.push("BECMG end unclear");
  if (tafStale) out.push("saved TAF");
  return out;
}

function txt(stack, str, size, weight, color) {
  const f = weight === "heavy" ? Font.heavySystemFont(size)
          : weight === "bold" ? Font.boldSystemFont(size)
          : weight === "semi" ? Font.semiboldSystemFont(size)
          : Font.systemFont(size);
  return addLine(stack, str, f, color);
}

const altText = (m) => {
  let a = num(m.altim);
  if (!a || a <= 0) return null;
  if (a > 100) a = a / 33.8639;                    // hPa -> inHg
  return a.toFixed(2);
};
const degText = (v) => (num(v) === null ? null : `${Math.round(num(v))}°`.replace("-", "−"));

function divider(w) {
  const d = w.addStack();
  d.size = new Size(0, 1);
  d.backgroundColor = new Color("#FFFFFF", 0.18);
}
// Always on the widget, last line: what this is and isn't
const LARGE_ADVISORY = "Wind alignment only · Check NOTAMs · Not a briefing";
function addLargeAdvisory(w) {
  const a = txt(w, LARGE_ADVISORY, 9, "", C.label);
  a.minimumScaleFactor = 0.7;
}

// tafR: the choice (taf-choice.js), made for the time "now": everything drawn uses that one time
function buildLarge(tafR, wx, now) {
  const { taf, stale: tafStale } = tafR;
  const obs = wx ? wx.now : null;                  // live observation for "now" (a saved one never is)
  const windM = wx ? wx.windM : null, windStale = !!(wx && wx.windStale);
  const curFc = taf ? prevailingAt(taf, tafStart(taf, now)) : null;
  // In a gap the forecast doesn't cover: "now" is N/A, but later groups and warnings still show
  const cur = curFc || (taf ? { cat: "UNK", clouds: [], wspd: null, gap: true } : null);
  const tafStarted = taf ? tafStart(taf, now) <= now : true;
  // Never a TAF that doesn't count yet as "now". An NWS one counts from its issue (_issued): its first period
  const shown = obs || (tafStarted || (taf && taf._issued) ? curFc : null);
  const catKey = shown ? shown.cat : "UNK";
  const df = new DateFormatter();
  df.useShortTimeStyle();

  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [C.bgTop, new Color("#0F172A")];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(16, 16, 14, 16);   // bottom 14: the bottom line as far from the edge as in Perf, NOTAM, Route
  w.url = `https://aviationweather.gov/data/taf/?ids=${(taf && taf._source) || STATION}`;
  w.refreshAfterDate = new Date(Date.now() + LARGE_REFRESH_MINUTES * 60 * 1000);

  // ── Now: category badge + current conditions
  // The badge and the conditions share the width equally, 8 pt apart like the runway boxes below, so
  // the badge is as wide as a runway box (owner, 17 Dec 2026, option B: the badge had filled most of
  // the width; the conditions beside it are larger now that they have half). Height kept to what it
  // was before (owner, 17 Dec 2026, option A: #146 made the widget too tall, cutting off its top and the
  // bottom line): the source back beside the airport, the badge's padding and small lines trimmed
  const top = w.addStack();
  top.centerAlignContent();
  top.spacing = 8;
  const badge = top.addStack();
  badge.layoutVertically();
  badge.centerAlignContent();
  badge.setPadding(4, 4, 4, 4);
  badge.cornerRadius = 10;
  badge.backgroundColor = new Color(CAT[catKey].top);
  const b1 = badge.addStack(); b1.addSpacer(); txt(b1, CAT[catKey].label, 26, "heavy", WHITE); b1.addSpacer();
  // "rptd VFR": the METAR says VFR but its sky or visibility is missing, so it isn't confirmed (N/A).
  // "rptd IFR" (MVFR, LIFR): the METAR's own category, worse than its sky and visibility show
  const b2 = badge.addStack(); b2.addSpacer();
  txt(b2, obs ? (obs.rptdCat ? `rptd ${obs.rptdCat}` : "Observed") : shown ? "Forecast" : "no obs", 11, "semi", obs && obs.rptdCat ? WARN_ON_COLOR : SOFT); b2.addSpacer();
  // The observation's age right under "Observed" (review, 14 Dec 2026), amber past METAR_OLD_MINUTES;
  // the METAR line at the bottom still gives its time
  if (obs && obs.time) {
    const exactM = (Date.now() - obs.time.getTime()) / 60000, ageM = Math.max(0, Math.round(exactM));   // old by the actual age (S6-F01)
    const b3 = badge.addStack(); b3.addSpacer();
    txt(b3, `${ageShort(ageM)} old`, 11, "semi", exactM > METAR_OLD_MINUTES ? WARN_ON_COLOR : SOFT); b3.addSpacer();
  }
  const info = top.addStack();
  info.layoutVertically();
  // Where the conditions shown come from: the METAR (named if a backup airport), or the TAF
  const srcNote = obs ? (obs.source && obs.source !== STATION ? ` · ${shortId(obs.source)} METAR` : "")
    : shown && taf ? ` · ${shortId(taf._source || STATION)} TAF` : "";
  const l1 = info.addStack();
  const lt = txt(l1, `${headerIcon(catKey)} ${LABEL}`, 15, "bold", WHITE);
  lt.minimumScaleFactor = 0.6;
  if (srcNote) { const st = txt(l1, srcNote, 12, "", C.label); st.minimumScaleFactor = 0.6; }
  l1.addSpacer();                       // flexible: the conditions take their half of the width
  info.addSpacer(2);
  if (shown) {
    // Wind from the same report as the ceiling and visibility (never a saved METAR's wind with the
    // TAF's sky); the runway grid below names its own source
    txt(info, `🧭 ${windText(shown)}${obs && obs._m ? rangeText(obs._m) : ""}${windNote()}`, 17, "semi", windColor(shown, C.text));
    info.addSpacer(1);
    txt(info, `☁️ ${ceilText(shown)}   👁️ ${visText(shown.vis, shown.visQ)} SM`, 17, "semi", C.text);
  }
  // An incomplete observation is said plainly (and this airport's own, when the backup's is used)
  const missing = obs && (obs.vis === null || !obs.sky) ? (obs.vis === null && !obs.sky ? "sky, vis" : obs.vis === null ? "vis" : "sky") : "";
  if (obs && (missing || obs.ownIncomplete)) {
    info.addSpacer(1);
    txt(info, obs.ownIncomplete ? `⚠️ ${LABEL} METAR incomplete: ${shortId(obs.source)}'s used` : `⚠️ METAR ${missing} missing`, 10, "semi", C.warn);
  }
  if (obs && cur && !cur.gap && tafStarted && obs.cat !== cur.cat) {
    info.addSpacer(1);
    txt(info, `TAF forecast for now: ${CAT[cur.cat].label}`, 10, "", RANK[obs.cat] > RANK[cur.cat] ? WARN : C.label);
  }
  if (taf && !tafStarted) {
    info.addSpacer(1);
    txt(info, startText(taf), 10, "semi", C.warn);
  }

  w.addSpacer(6);

  // ── Runways: one report (windM), its source and limits named on the amber line above the grid
  const ranked = windM ? rankRunways(windM) : null;
  const srcTag = windM && (windStale || windM._source !== STATION)
    ? ` (${windStale ? "cached " : ""}${shortId(windM._source)} METAR)` : "";
  if (!ranked) {
    txt(w, "No current wind report", 13, "semi", C.warn);
  } else if (ranked.mode === "nowind") {
    txt(w, `Wind not reported in the ${shortId(windM._source)} METAR`, 13, "semi", C.warn);
  } else if (ranked.mode === "norwy" || ranked.mode === "badwind") {
    txt(w, `${ranked.msg}${srcTag}`, 13, "semi", C.warn);
  } else if (ranked.mode !== "wind") {
    // Calm, variable, direction missing or variation unknown: no runway ranked
    const plain = ranked.mode === "calm" || (ranked.mode === "variable" && ranked.max < 10);
    txt(w, `${ranked.msg}${srcTag} · no wind preference${ranked.max ? ` · XW/TW up to ${ranked.max}` : ""}`, 13, "semi", plain && !srcTag ? C.text : C.warn);
    // Calm (owner, 14 Dec 2026): the runways listed under it, none suggested
    if (ranked.mode === "calm" && SITE.runways.length >= 2) { w.addSpacer(4); addGrid(w, calmList(), 2, true); }
  } else {
    const reasons = largeCautions(windM, windStale, ranked, wx.newer);
    BEST_CAUTION = reasons.length > 0;     // green only with no reason to check (as TDW Runway)
    if (reasons.length) {
      // Up to 3, the count of the rest first so a cut line never loses it
      const shownR = reasons.slice(0, 3), more = reasons.length - shownR.length;
      // The report's time is on this line: the bottom METAR line leaves it out when it's the same report
      METAR_IN_TOP = shownR.some((x) => x && x.metar) && !!obs && obs._m === windM;
      const t = txt(w, `⚠️${more ? `+${more} more ·` : ""} Rwy winds: ${shownR.join(" · ")}`, 10, "semi", C.warn);
      t.minimumScaleFactor = 0.6;
      w.addSpacer(4);
    }
    addGrid(w, ranked.list, 2);
  }

  // ── Performance: density altitude (always an estimate: "≈"), altimeter, temperature / dewpoint,
  // and where they come from, with its age, when it isn't this airport's newest report or that's over
  // METAR_OLD_MINUTES old (then all amber). None that can be used: "DA unavailable", with this airport's own
  // altimeter and temperature when they're readable
  const pm = wx ? wx.perfM : null;
  {
    w.addSpacer(6);
    const perf = w.addStack();
    perf.centerAlignContent();
    const m = pm || (wx && wx.own) || {}, da = pm ? densityAltitude(pm) : null, stale = !!(pm && wx.perfStale);
    const other = !!(pm && pm._source && pm._source !== STATION), exactM = pm ? reportAgeMin(pm) : 0, ageM = Math.max(0, Math.round(exactM));
    const doubt = other || stale || !!(pm && pm !== wx.own) || exactM > METAR_OLD_MINUTES, nm = other ? stationNm(pm) : null;
    const from = !doubt ? "" : stale ? `${other ? `${shortId(pm._source)} ` : ""}cached ${df.string(obsDate(pm))} (${ageShort(ageM)})`
      : `${shortId(pm._source)} ${ageShort(ageM)} old${other ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""}`;
    const tags = [from,
      SITE.elevApprox ? "elev≈" : "", da !== null && num(m.dewp) === null ? "no dewpt" : "", SITE.elevSet ? "set elev" : ""].filter(Boolean);
    const parts = [];
    parts.push(da !== null ? { s: `DA≈${da.toLocaleString("en-US")}′`, c: da >= DA_ALERT_FT || doubt ? C.warn : C.text } : pm ? { s: "DA —", c: C.label } : { s: "DA unavailable", c: C.warn });
    const alt = altimOk(m) ? altText(m) : null;
    if (alt) parts.push({ s: `Alt ${alt}`, c: doubt ? C.warn : C.text });
    const t = tempOk(m) && dewpOk(m) ? degText(m.temp) : null, d = degText(m.dewp);
    if (t && d) {
      const spread = Number(m.temp) - Number(m.dewp);
      parts.push({ s: `${t} / ${d}C`, c: spread <= FOG_SPREAD_C || doubt ? C.warn : C.text });
    }
    parts.forEach((p, i) => {
      if (i > 0) perf.addSpacer();
      txt(perf, p.s, 12, "semi", p.c);
    });
    if (tags.length) { perf.addSpacer(); const tg = txt(perf, tags.join(", "), 9, "", doubt ? C.warn : C.label); tg.minimumScaleFactor = 0.6; }
  }

  w.addSpacer(7);
  divider(w);
  w.addSpacer(6);

  // ── TAF timeline
  const th = w.addStack();
  th.centerAlignContent();
  txt(th, "TAF", 12, "bold", WHITE);
  th.addSpacer();
  if (taf) {
    // Issue time, then when it starts (not yet in effect), the new TAF taking over (and whose), or
    // its end; "saved" = a saved TAF still in effect; times in the phone's time zone
    const valid = taf.validTimeTo ? ` · valid until ${dayTimeText(taf.validTimeTo)}` : "";
    const nx = taf._next && taf._next._source && taf._next._source !== taf._source ? `${shortId(taf._next._source)} ` : "";
    const next = !tafStale && taf._newFrom && taf._follows ? ` · then older TAF from ${dayTimeText(taf._newFrom)}` : !tafStale && taf._newFrom ? ` · new ${nx}TAF ${timeText(taf._newFrom)}` : "";
    const starts = !tafStarted ? ` · ${taf._issued ? "coded from" : "starts"} ${dayTimeText(taf.validTimeFrom)}` : "";
    // What's wrong with the TAFs, in short, when the warnings below leave no line for it (it's then in "+N more")
    const lead = tafR.short && warningsFor(taf, now, obs).length > 2 ? `⚠️ ${shortId(tafR.id)} ${tafR.short} · ` : "";
    const ht = txt(th, `${lead}${tafStale ? "⚠️ cached " : taf._held ? "saved " : tafR.amber && !lead ? "⚠️ " : ""}${shortId(taf._source)} · issued ${issuedText(taf)}${starts || next || valid} ${zoneText()}`, 10, "",
      tafStale || tafR.amber || !tafStarted || taf._source !== STATION ? WARN : C.label);
    ht.minimumScaleFactor = 0.6;
  }
  w.addSpacer(5);

  let warnings = observedWarnings(obs); // no TAF: observed weather and gusts still warn
  if (taf && cur) {
    rowsFor(taf, now, cur, obs, LARGE_ROWS, true).forEach((row, i) => {
      if (i > 0) w.addSpacer(3);
      addTimelineRow(w, row, true);
    });
    warnings = warningsFor(taf, now, obs);   // a held TAF: its warnings only until the new one starts
    // A forecast gust warning gets the runway that forecast wind would favor ("fcst rwy"): from the
    // wind group that gave the warning (main forecast or the TEMPO/PROB group's own), only when that
    // wind is complete and valid; "~" when it's a BECMG-change estimate, "est." for another airport's TAF
    for (const wn of warnings) {
      if (!["GUST", "GUSTF", "GUSTN"].includes(wn.key)) continue;
      const p = wn.wind;
      if (!p || p === obs || p.windBad || windQuality(p) < 3) continue;
      const r = rankRunways(p);
      if (r && r.mode === "wind") {
        const b = r.list[0];
        wn.text += ` · fcst rwy ${rwyLabel(b)}${SITE.hdgApprox ? "≈" : ""} XW ${b.xw}${b.xw ? b.side : ""}${b.gxw ? " G" + b.gxw : ""}` +
          `${p.windEst || p.wdirEst ? "~" : ""}${taf._source !== STATION ? " est." : ""}`;
      }
    }
  } else {
    const why = missingWhy("taf");
    txt(w, tafR.why || (why ? `TAF not received · ${why}` : `No TAF available${BACKUP_TAF_STATION ? ` for ${LABEL} or ${shortId(BACKUP_TAF_STATION)}` : ""}`), 12, "semi", C.warn);
  }

  w.addSpacer();

  // ── Warnings + report time. What the check couldn't cover is never hidden: with no warnings it
  // qualifies "no hazards flagged"; with warnings it's one more line (or counted in "+N more")
  const cover = coverageNotes(tafR, obs, wx, cur, now);
  const list = cover.length && warnings.length ? [...warnings, { text: `⚠️ ${cover.join(" · ")}` }] : warnings;
  // With warnings, they get the full width and the METAR time goes on its own line below
  // (side by side, both were cut off: "fcst rwy 35 XW…", "(17m, 6 n…")
  const wl = w.addStack();
  wl.layoutVertically();
  if (!addWarningLines(wl, list, 3)) {
    // Names what this line speaks for (review of #155; owner, 20 Dec 2026): it had read "No hazards
    // flagged" beside IFR rows. The flight categories are in the rows above; this line is about the
    // alerts only: significant weather (storms, freezing precipitation, hail, snow), low-level wind
    // shear, gusts, and a TEMPO/PROB drop in category.
    const t = cover.length ? `No alerts flagged · ${cover.join(" · ")}` : `No storm, ice/snow, wind-shear, gust or TEMPO alerts · next ${TEMPO_LOOKAHEAD_HRS} h`;
    const nt = txt(wl, t, 10, "", cover.length ? C.warn : C.label);
    nt.minimumScaleFactor = 0.6;
  }
  w.addSpacer(4);   // the same distance from the bottom edge in the four large widgets (14 pt) and 4 pt clear of the line above (owner, 21 Dec 2026)
  // Bottom line: the report's time first, then the advisory (owner, 16 Dec 2026: "in front of wind");
  // the time is left out when the runway-winds line already gives it
  // Centered, 9 pt grey, like the other large widgets' bottom lines (owner, 16 Dec 2026)
  const bot = w.addStack();
  bot.centerAlignContent();
  bot.addSpacer();
  let mtShown = true;
  if (obs && METAR_IN_TOP) mtShown = false;
  else if (obs) addMetarAge(bot, obs, 9, 0.6, false, false, C.metar);   // 82% white, as every METAR line             // the observation's own time and age (not the refresh)
  else if (windM && windStale) txt(bot, `⚠️ Cached obs ${df.string(obsDate(windM))}`, 9, "", C.warn);
  else addMetarAge(bot, null, 9, 0.6);                     // "⚠️ No recent METAR" or why it wasn't received
  const adv = txt(bot, `${mtShown ? " · " : ""}${LARGE_ADVISORY}`, 9, "", C.label);
  adv.minimumScaleFactor = 0.6;
  bot.addSpacer();
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = C.bgTop;
  txt(w, `🛬 ${LABEL}`, 12, "bold", C.label);
  w.addSpacer(8);
  const e = txt(w, `⚠️ ${msg}`, 12, "", C.warn);
  e.lineLimit = 3;
  w.addSpacer();
  addLargeAdvisory(w);
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
  return w;
}

// ---------- Run ----------
// Run-time log (owner, 13 Dec 2026): how long each step of this run took, as one line in
// Scriptable's log, e.g. "TDW Runway 2.4 s: airport 0.3 s · METAR 1.9 s · draw 0.1 s". Shown when the
// script is run in the Scriptable app (the log under the script); nothing on the widget changes.
const TIMING = { t0: Date.now(), last: Date.now(), steps: [] };
function timeStep(name) {
  const now = Date.now();
  TIMING.steps.push(`${name} ${((now - TIMING.last) / 1000).toFixed(1)} s`);
  TIMING.last = now;
}
function logTiming(widgetName) {
  console.log(`${widgetName} ${((Date.now() - TIMING.t0) / 1000).toFixed(1)} s: ${TIMING.steps.join(" · ") || "no steps"}`);
}
// Whole run on a time budget (as TDW TAF and Perf): Scriptable stops a widget script at about
// 30 s, so every request checks the time left, each step stops waiting when its share is used up,
// and the locks keep a late answer from changing the airport, backup or saved data afterwards.
// (Giving up on a slow request doesn't cancel it in Scriptable; it may still finish, changing nothing.)
const RUN_BUDGET_S = 24;
const T_START = Date.now();
// Seconds left in this run's budget. The widget sets RUN_BUDGET_S and T_START before this.
const remainingS = () => RUN_BUDGET_S - (Date.now() - T_START) / 1000;
// Stops waiting after s seconds. It does not cancel the work itself (Scriptable can't cancel a
// request: it may still finish later). The timer is stopped as soon as the work finishes, either way.
const withTimeout = (p, s) => {
  let tm = null;
  return Promise.race([p, new Promise((_, rej) => { tm = Timer.schedule(Math.max(500, s * 1000), false, () => rej(new Error("timeout"))); })])
    .finally(() => { try { if (tm && tm.invalidate) tm.invalidate(); } catch (e) { /* already fired */ } });
};
let RUN_DONE = false;   // data final: a late answer saves nothing
let ICON_POS = null;    // the TAF station's position, for the day/night icon only
// Parameter problems are shown before anything is downloaded, never guessed around (same rules as
// TDW Runway and TAF, so one Parameter can be shared): two elevations, an elevation over 15,000 ft,
// NEAREST with a code, more than two codes, or a word these widgets don't use
const PARAM_ISSUE = (() => {
  const ft = PARAM_TOKENS.filter((t) => /FT$/.test(t));
  if (ft.some((t) => !/^\d{2,5}FT$/.test(t))) return `elevation not understood: ${ft.find((t) => !/^\d{2,5}FT$/.test(t))}`;
  if (new Set(ft.map((t) => parseInt(t, 10))).size > 1) return "two different elevations";
  if (elevOverrideFt() !== null && elevOverrideFt() > 15000) return "elevation over 15,000 ft";
  const codes = PARAM_TOKENS.filter((c) => !RESERVED_WORDS.includes(c) && !/FT$/.test(c) && /^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(c));
  if (NEAREST && codes.length) return "NEAREST and an airport code";
  if (codes.length > 2) return "more than two airport codes";
  const odd = PARAM_TOKENS.find((t) => !RESERVED_WORDS.includes(t) && t !== "NIGHT" && !/FT$/.test(t) &&
    !/^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(t) && !/^\d+(\.\d+)?$/.test(t));
  return odd ? `not understood: ${odd}` : null;
})();
let widget;
let wx = null;
if (PARAM_ISSUE) widget = errorWidget(`Parameter: ${PARAM_ISSUE}`);
else {
  NET_OK = () => remainingS() > 4;
  NET_TIMEOUT = () => Math.max(2, Math.min(8, remainingS() - 2));
  let pTafP = Promise.resolve(null), pMetP = Promise.resolve(null);
  try {
    await withTimeout(resolveNearest(true), Math.max(1, Math.min(10, remainingS() - 14))).catch((e) => {
      console.log(`Nearest: ${e}`);
      if (NEAREST && !STATION_LOCKED) LABEL = "TDW (location timed out)";
    });
    STATION_LOCKED = true;
    timeStep("nearest");
    // This airport's TAF and METAR are asked for now, while its record and any backups load
    pTafP = loadTaf(STATION).catch(() => null);
    pMetP = loadMetar(STATION).catch(() => null);
    await withTimeout(loadSite(), Math.max(1, remainingS() - 12)).catch((e) => { console.log(`Airport: ${e}`); SITE_TIMED_OUT = true; });
    SITE_LOCKED = true;
    if (remainingS() > 12) await withTimeout(fillBackup(true), Math.max(1, remainingS() - 10)).catch((e) => console.log(`Backup: ${e}`));
    BACKUP_LOCKED = true;
    timeStep("airport");
  } catch (e) { console.log(`Airport setup: ${e && e.stack || e}`); } // carry on with what we have
  SITE_LOCKED = true; BACKUP_LOCKED = true;
  // TAF and METAR (with backups) at the same time; each falls back to its saved copy on its own
  const [, wxR] = await Promise.all([
    withTimeout(pTafP.then((t) => fetchTaf({ taf: t })), Math.max(1, remainingS() - 2)).catch((e) => console.log(`TAF: ${e}`)),
    withTimeout(fetchLargeMetar(pMetP), Math.max(1, remainingS() - 2)).catch((e) => { console.log(`METAR: ${e}`); return offlineLargeMetar(); }),
  ]);
  // Everything is in, the METAR too: one time and one choice for the whole widget (S204-F02), with what is
  // saved now (F03)
  const now = Date.now() / 1000, tafR = settleTaf(now), taf = tafR.taf;
  RUN_DONE = true;
  timeStep("TAF+METAR");
  wx = wxR;
  useMetarElevation(wx && (wx.own || wx.perfM || wx.windM));   // field elevation: never a backup station's
  // No position for this airport: the TAF station's is used for the day/night icon only
  if (taf && !posValid(SITE.lat, SITE.lon) && posValid(taf.lat, taf.lon)) ICON_POS = { lat: num(taf.lat), lon: num(taf.lon) };
  const any = wx && (wx.now || wx.windM || wx.perfM);
  try {
    if (taf || any) widget = buildLarge(tafR, wx, now);
    else {
      // This airport's TAF and METAR both answered "none": no data. Otherwise why they failed
      const asked = ANSWERED[`taf:${STATION}`] && ANSWERED[`metar:${STATION}`];
      const fails = [WX_FAIL[`taf:${STATION}`], WX_FAIL[`metar:${STATION}`]];
      widget = errorWidget(tafR.why ? `${tafR.why.replace(/: (no forecast issued|no newer TAF)$/, "")}. No current METAR for ${LABEL}` : asked ? `No TAF or current METAR for ${LABEL}${BACKUP_STATION ? " or " + shortId(BACKUP_STATION) : ""}${notFoundHint()}`
        : fails.includes("rate") ? "Weather service is limiting requests (too many). Try again in a few minutes"
        : fails.includes("http") ? "Weather service error. Try again later"
        : fails.includes("bad") ? "Weather service sent an unreadable reply"
        : remainingS() <= 4 || fails.includes("timeout") ? "Ran out of time before the weather service answered (slow connection)"
        : "Weather service not reachable (no connection)");
    }
  } catch (e) {
    console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
    widget = errorWidget("Couldn't build the widget");
  }
}

timeStep("draw");
logTiming("TDW Large");
if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentLarge();
}
Script.complete();
