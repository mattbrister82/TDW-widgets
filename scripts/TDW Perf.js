// Generated from src/widgets/perf.js by src/build.mjs. Edit the files in src/, then run: node src/build.mjs
// TDW Perf — SR22T takeoff and landing distance widget for Scriptable
// Uses the latest METAR and the SR22T AFM performance tables (Section 5) to work out the
// takeoff and landing distance on every runway end, picks the best runway for
// the wind, and shows how much of each runway you'd need with a safety factor.
// Source: Cirrus SR22T AFM P/N 44767-001, Revision 1 (15 Jan 2025). The aircraft: 2025 SR22T
// G7, 3,600 lb max gross, TSIO-550-K, air conditioning installed. Temporary revisions and
// Section 9 supplements were not available when this was checked: check yours.
//
// Parameter field: airport code and/or weight, e.g. "KAPA 3200", "3200", "LBB".
// Blank = Tradewind (TDW) at 3,600 lb. Large widget shows everything; medium
// and small show the best runway.
//
// Scope: normal, ice-free takeoff (flaps 50%) and landing (flaps 100%, or 50% with FLAP50).
// The AFM's flaps-up and ice-accumulation landing data aren't used, and nothing here can tell
// whether the airplane is free of ice. Green means only that the factored distance fits the
// runway distance under the stated assumptions: never that a runway is safe or approved.
// ADVISORY ONLY. Always confirm with the AFM before flight.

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
// Planning choices (yours, not AFM requirements)
const SAFETY_FACTOR = 1.25;     // distances x this, compared with the runway: a chosen margin, not an AFM factor
const CAUTION_PCT = 70;         // orange at or above this share of the runway
const XW_LIMIT_KT = 21;         // crosswind planning threshold: 21 kt = demonstrated crosswind, not an AFM limitation
const MAX_CREDIT = 0.20;        // headwind and downhill credits together never cut a distance by more than 20%
                                // (the AFM gives no limit; a planning guard against unrealistic credits)
const DEFAULT_WEIGHT_LB = 3600; // used when Parameter has no weight
// SR22T operating limitations (AFM P/N 44767-001 Rev 1, Section 2). Beyond one: no performance numbers.
const MAX_TAKEOFF_WEIGHT_LB = 3600;   // AFM 2-10: maximum takeoff weight
const MAX_AIRPORT_ELEV_FT = 10000;    // AFM 2-16: maximum airport elevation (field elevation, not pressure altitude)
const MIN_TAKEOFF_TEMP_C = -40;       // AFM 2-16: minimum takeoff temperature
const TW_LIMIT_KT = 10;               // AFM 2-4: maximum tailwind for takeoff and landing
// Air conditioner assumed ON for takeoff (POH: +100 ft roll, +150 ft over 50 ft).
// Put "NOAC" in Parameter for takeoff with it off.
const AC_ON = !PARAM_TOKENS.includes("NOAC");
// Runway condition: "WET" in Parameter = wet grass corrections (POH: takeoff +30%, landing +60% of
// ground roll). The POH has no wet-pavement data, so paved numbers stay dry ones (flagged).
const WET = PARAM_TOKENS.includes("WET");
// "NIGHT" in Parameter applies night-only runway limits recorded for an airport (H81 17/35: 5,000 ft).
const NIGHT = PARAM_TOKENS.includes("NIGHT");
// Landing flaps: 100% (AFM 5-61) unless "FLAP50" is in Parameter (AFM 5-63). The setting chosen is
// used for the runway comparison, margins, ranking and colors; the other is shown for reference.
const LDG_FLAPS = PARAM_TOKENS.includes("FLAP50") ? 50 : 100;
const OBS_MAX_AGE_MINUTES = 90; // older METARs count as "not reporting"
const METAR_OLD_MINUTES = 60;   // the METAR time shows ⚠️ amber past this, as in TDW Runway and TAF
const MAX_CACHE_HOURS = 3;      // offline: don't use a saved METAR older than this
const REFRESH_MINUTES = 15;
const PREVIEW_SIZE = "large";   // size shown when run inside the Scriptable app
// Takeoff is judged on the distance over a 50 ft obstacle (landing: from 50 ft over the
// threshold). "ROLL" in Parameter judges takeoff on ground roll instead, except at runway
// ends with a known obstacle off the departure end. Both are always shown on the large widget.
// The 50 ft figure is the POH's; it doesn't establish clearance of actual obstacles.
const ROLL_ONLY = PARAM_TOKENS.includes("ROLL");
const OBS_ALL = !ROLL_ONLY;

// Weight from the Parameter field: a 4-digit number, e.g. "KAPA 3200" or "3200".
// A number that isn't a weight (e.g. "0000", "900", "36000") is an error, never the default.
// Every Parameter word must be understood: an airport code, a field elevation (2100FT),
// one weight, or an option (WET, NOAC, ROLL, NIGHT, FLAP50, NEAREST). Anything else ("3200.5",
// "-3200", two weights) stops the widget with an error, never a silent default weight.
let WEIGHT_BAD = null;
const PARAM_OK = (t) => RESERVED_WORDS.includes(t) || t === "NIGHT" || /^\d{2,5}FT$/.test(t) ||
  /^\d{3,6}(LB|LBS)?$/.test(t) || /^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(t);
const PARAM_BAD = PARAM_TOKENS.find((t) => !PARAM_OK(t)) || null;
const WEIGHT_PARAM = (() => {
  const toks = PARAM_TOKENS.filter((t) => /^\d{3,6}(LB|LBS)?$/.test(t));
  if (!toks.length) return null;
  if (toks.length > 1) { WEIGHT_BAD = toks.join(" + "); return null; }
  const v = parseInt(toks[0], 10);
  if (v < 1500 || v > 5000) { WEIGHT_BAD = toks[0]; return null; }
  return v;
})();

// Width of the best card's bars (points), so the card (bars + 10 a side) fits inside the widget's 14 pt
// margins. A script can't ask for the widget's width, only the screen's: known iPhones by screen width
// (402: measured on the owner's iPhone, 23 Dec 2026), else 66 less than the screen, the most any iPhone
// differs. Too wide, and iOS shifts the whole widget left and clips text (seen at 402: the card was
// 14 pt too wide). iPads: fixed widths known to fit.
const WIDGET_W = { 390: 338, 393: 338, 402: 350 };
function barWidth(screenW, isPad, compact) {
  const inner = isPad ? 316 : (WIDGET_W[Math.round(screenW)] || screenW - 66) - 28 - 20;
  return Math.max(200, compact ? Math.min(isPad ? 250 : 290, inner) : Math.min(316, inner));
}
// ---------- SR22T AFM performance tables ----------
// AFM P/N 44767-001 Revision 1 (15 Jan 2025). These pages are unchanged in Revision 1: each is the
// Original Issue, 01 Aug 2023 (pages 5-21, 5-23, 5-61, 5-63). All 528 entries (ISA columns not
// used) were compared with the AFM on 7 Dec 2026: no differences. tests/unit/fixtures/afm-tables.json
// holds a separate copy taken from the AFM, and the unit tests compare the two.
// Rows: pressure altitude SL..10,000 ft by 1,000. Columns: OAT 0..50 °C by 10 (actual temperature,
// not ISA: the ISA column isn't used). Distances in feet; conditions per page (dry, level, paved,
// zero wind; takeoff flaps 50% with A/C off).
const TABLE_PA = [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000];
const TABLE_T = [0, 10, 20, 30, 40, 50];
const POH = {
  // Takeoff, flaps 50%, 3,600 lb (5-21): 85 KIAS over 50 ft, ~80 KIAS liftoff
  to3600: {
    roll: [[1352,1461,1574,1692,1814,1941],[1443,1559,1680,1805,1936,2071],[1540,1664,1793,1927,2066,2210],[1645,1777,1914,2058,2206,2361],[1757,1898,2045,2198,2357,2522],[1878,2029,2186,2350,2520,2696],[2008,2170,2338,2513,2694,2883],[2149,2322,2501,2688,2883,3084],[2300,2485,2678,2878,3086,3302],[2463,2661,2868,3082,3305,3536],[2640,2852,3073,3303,3541,3789]],
    total: [[1865,2007,2154,2307,2465,2629],[1980,2131,2288,2450,2618,2792],[2104,2264,2431,2603,2782,2967],[2236,2407,2584,2767,2958,3154],[2378,2559,2748,2943,3146,3355],[2530,2723,2924,3132,3347,3570],[2693,2899,3113,3334,3564,3802],[2868,3088,3315,3552,3796,4050],[3056,3290,3533,3785,4046,4316],[3258,3508,3767,4036,4314,4603],[3476,3742,4019,4306,4603,4911]],
  },
  // Takeoff, flaps 50%, 2,900 lb (5-23): 72 KIAS over 50 ft, ~67 KIAS liftoff
  to2900: {
    roll: [[485,524,564,606,650,695],[517,559,602,647,694,742],[552,596,642,690,740,792],[589,637,686,737,791,846],[630,680,733,788,845,904],[673,727,783,842,903,966],[720,778,838,900,965,1033],[770,832,896,963,1033,1105],[824,890,959,1031,1106,1183],[883,954,1028,1104,1184,1267],[946,1022,1101,1183,1269,1358]],
    total: [[766,823,882,944,1007,1073],[812,872,935,1000,1068,1138],[861,925,992,1061,1133,1207],[914,982,1053,1126,1202,1281],[970,1043,1118,1196,1277,1360],[1030,1108,1188,1271,1357,1446],[1095,1177,1262,1351,1442,1537],[1164,1252,1343,1437,1534,1634],[1239,1332,1428,1529,1632,1739],[1318,1418,1521,1627,1738,1852],[1404,1510,1620,1733,1851,1973]],
  },
  // Landing, flaps 100%, 3,600 lb (5-61): 79 KIAS over obstacle
  ldg100: {
    roll: [[1117,1158,1198,1239,1280,1321],[1158,1200,1243,1285,1327,1370],[1201,1245,1289,1333,1377,1421],[1246,1292,1337,1383,1428,1474],[1293,1340,1388,1435,1482,1530],[1342,1391,1440,1489,1539,1588],[1393,1444,1495,1546,1598,1649],[1447,1500,1553,1606,1659,1712],[1503,1558,1613,1668,1724,1779],[1562,1619,1677,1734,1791,1848],[1624,1683,1743,1802,1862,1921]],
    total: [[2447,2505,2565,2625,2685,2747],[2506,2567,2630,2693,2757,2821],[2568,2633,2699,2765,2832,2900],[2635,2702,2771,2841,2911,2983],[2705,2776,2848,2922,2996,3070],[2779,2854,2930,3007,3085,3163],[2857,2936,3016,3097,3179,3261],[2941,3024,3108,3193,3279,3365],[3029,3116,3205,3294,3384,3475],[3122,3214,3307,3401,3496,3592],[3221,3318,3416,3515,3614,3715]],
  },
  // Landing, flaps 50%, 3,600 lb (5-63): 87 KIAS over obstacle
  ldg50: {
    roll: [[1166,1209,1251,1294,1337,1379],[1209,1253,1298,1342,1386,1430],[1254,1300,1346,1392,1438,1484],[1301,1349,1396,1444,1491,1539],[1350,1399,1449,1498,1548,1597],[1401,1453,1504,1555,1607,1658],[1455,1508,1561,1615,1668,1721],[1511,1566,1622,1677,1732,1788],[1570,1627,1685,1742,1800,1857],[1631,1691,1751,1810,1870,1930],[1695,1758,1820,1882,1944,2006]],
    total: [[2681,2745,2810,2875,2942,3010],[2745,2813,2881,2950,3020,3091],[2814,2885,2957,3029,3103,3178],[2886,2961,3037,3113,3191,3269],[2963,3042,3121,3202,3283,3366],[3045,3127,3211,3296,3382,3468],[3131,3218,3306,3395,3485,3576],[3223,3314,3407,3501,3595,3691],[3320,3416,3514,3612,3712,3812],[3423,3524,3627,3731,3835,3941],[3532,3639,3747,3856,3966,4077]],
  },
};

// Bilinear interpolation in a table (straight-line between rows and columns: common practice; the
// AFM doesn't describe interpolation). Below 0 °C: the 0 °C column, as the AFM says (5-3: "use the
// lowest temperature shown ... more conservative"). Pressure altitude below sea level: the SL row
// (this widget's choice: the SL distances are the longer ones). Above 10,000 ft or 50 °C nothing is
// extrapolated: evaluate() reports those as outside the tables, and lookup itself gives no number
// there (review of #164, PERF-004: it had clamped them to the table's edge).
function lookup(tab, pa, t) {
  if (!Number.isFinite(pa) || !Number.isFinite(t)) return NaN;   // never a number from missing inputs
  if (pa > 10000 || t > 50) return NaN;                         // above the tables: never the edge value
  const p = Math.min(Math.max(pa, 0), 10000), tc = Math.min(Math.max(t, 0), 50);
  const i = Math.min(Math.floor(p / 1000), 9), fp = (p - TABLE_PA[i]) / 1000;
  const j = Math.min(Math.floor(tc / 10), 4), ft = (tc - TABLE_T[j]) / 10;
  const row = (r) => tab[r][j] + (tab[r][j + 1] - tab[r][j]) * ft;
  return row(i) + (row(i + 1) - row(i)) * fp;
}

// ---------- Runway details ----------
// Exact runway data lives in KNOWN_AIRPORTS (shared airport code above), so all
// four widgets use the same headings, variation and elevation.
// Airports not saved there come from the offline airport data (Airport Directory
// script), which has the same details (true headings, displaced thresholds,
// end elevations when known), else from the online airport feed (approximate).

// One entry per runway END: id, hdg, TORA, TODA, LDA, slope % in the direction of travel (+ uphill),
// paved, slopeKnown. Declared distances (optional tora/toda arrays in a record, like lda) are used
// when published; none of the built-in airports publishes any (FAA Chart Supplement, checked Dec
// 2026), so, as AIM 4-3-6 says, TORA = TODA = runway length and LDA = length less a displaced
// threshold. Ground roll and the 50 ft takeoff distance are both compared with TORA (PERF-002: TODA is
// read, checked and shown, never counted), landing with LDA. ASDA isn't used: the AFM has no accelerate-stop data.
// Declared distances are never repaired: a TODA shorter than TORA, or any declared value that is
// missing from its pair, zero, negative, not a finite number or out of range, makes that runway's
// ends invalid (distErr, shown as a declared-distance error and listed in the footer). A record
// with no tora/toda at all is the normal case above (TORA = TODA = length).
function runwayEnds() {
  const ends = [];
  const add = (r) => {
    for (const k of [0, 1]) {
      const e0 = r.elev[k], e1 = r.elev[1 - k];
      // Slope only from two real end elevations, and only when believable (under 3%)
      const known = e0 !== null && e1 !== null && Math.abs(((e1 - e0) / r.len) * 100) < 3;
      const nl = NIGHT && r.nightLen ? r.nightLen : Infinity; // night limit, when asked for
      const tora0 = Array.isArray(r.tora) ? r.tora[k] : r.len;
      const toda0 = Array.isArray(r.toda) ? r.toda[k] : tora0;        // none declared: TODA = TORA
      const distErr = r.distErr || (toda0 < tora0 ? "TODA shorter than TORA" : null);
      const tora = distErr ? NaN : Math.min(tora0, nl), toda = distErr ? NaN : Math.min(toda0, nl);
      ends.push({ id: r.ids[k], hdg: r.hdg[k], tora, toda, lda: Math.min(r.lda[k], nl), nightLimited: nl < Infinity,
        declared: Array.isArray(r.tora) || Array.isArray(r.toda), distErr,
        // Airport Directory data: no displaced threshold given, so LDA = length is an assumption
        ldaUnknown: !!(Array.isArray(r.ldaUnknown) && r.ldaUnknown[k]),
        slope: known ? ((e1 - e0) / r.len) * 100 : 0, slopeKnown: known, paved: r.paved,
        surf: r.paved ? null : (r.surf || "unknown"),          // never assumed grass or paved
        obsTO: !!(r.obsTO && r.obsTO[k]), obsNote: (r.obsNote && r.obsNote[k]) || null, hdgApprox: !!r.hdgApprox,
        // FAA data (Airport Directory): where this end's distances come from (pub/part/len/fix)
        declSrc: Array.isArray(r.declSrc) ? r.declSrc[k] : null,
        // Right traffic published for this end (FAA); false when left or not known
        rp: Array.isArray(r.rp) && r.rp[k] === true });
    }
  };
  if (SITE.known) {
    // Only well-formed runways (reciprocal ends, headings, a real length and landing distances);
    // magnetic-only headings are not evaluated (listed in the footer)
    const lenOk = (v) => num(v) !== null && num(v) >= 500 && num(v) <= 20000;
    const pairOk = (a, max) => a === undefined || (Array.isArray(a) && a.length === 2 && a.every((v) => lenOk(v) && (max === null || num(v) <= max)));
    // One left out for its length or landing distance is counted: the footer says so (PERF-013). Declared
    // distances that aren't a list are an error of that runway, never of the widget (PERF-010)
    const list = (Array.isArray(SITE.known.runways) ? SITE.known.runways : []).filter((r) => !(r && (r.hdgMag || r.noHdg)));
    const nums = (a) => (Array.isArray(a) ? a.map(num) : undefined);
    const usable = list.filter((r) => rwyRecordOk(r) && lenOk(r.len) && Array.isArray(r.lda) && r.lda.length === 2 && r.lda.every((v) => lenOk(v) && num(v) <= num(r.len)));
    if (usable.length < list.length) SITE.rwyPartial = true;
    usable.forEach((r) => add({ ...r, len: num(r.len), lda: r.lda.map(num), tora: nums(r.tora), toda: nums(r.toda),
        distErr: r.distErr || (pairOk(r.tora, num(r.len)) && pairOk(r.toda, null) ? null : "declared distances invalid"),
        elev: Array.isArray(r.elev) ? r.elev.map((v) => (num(v) !== null && num(v) > -1500 && num(v) < 15000 ? num(v) : null)) : [null, null] }));
    return ends;
  }
  // Online feed: a malformed record (null, not an object) is counted and skipped; the valid runways
  // are kept and the footer says some records were unusable (as the shared reader does)
  const raw = SITE.raw && SITE.raw.runways;
  if (raw !== undefined && raw !== null && !Array.isArray(raw)) SITE.rwyPartial = true;
  for (const r of Array.isArray(raw) ? raw : []) {
    if (!r || typeof r !== "object") { SITE.rwyPartial = true; continue; }
    const parts = String(r.id || "").split("/").map((p) => p.trim());
    const m = parts.map((p) => p.match(/^(\d{1,2})[LRC]?$/));
    const len = num((String(r.dimension || "").match(/(\d{3,5})\s*x/i) || [])[1]);
    // No usable length: said, unless it isn't a runway for this airplane anyway (closed, water, a helipad)
    if (parts.length === 2 && m[0] && m[1] && (!len || len < 500 || len > 20000) && !/WATER/i.test(String(r.surface || "")) && String(r.surface || "").trim().toUpperCase() !== "W" &&
        !(r.closed === true || r.closed === 1 || /^(1|Y|YES|TRUE)$/i.test(String(r.closed || "")))) SITE.rwyPartial = true;
    if (parts.length !== 2 || !m[0] || !m[1] || !len || len < 500 || len > 20000 || m.some((x) => +x[1] < 1 || +x[1] > 36)) continue;
    // Reciprocal ends only: numbers 18 apart, L with R, C with C
    const sd = parts.map((q) => (q.match(/[LRC]$/) || [""])[0]);
    if (Math.abs(+m[0][1] - +m[1][1]) !== 18 || ({ L: "R", R: "L", C: "C", "": "" })[sd[0]] !== sd[1]) continue;
    if (r.closed === true || r.closed === 1 || /^(1|Y|YES|TRUE)$/i.test(String(r.closed || "")) ||
        /CLOSED/i.test(String(r.id || ""))) continue;        // closed runways never count
    const surf = String(r.surface || "").toUpperCase().trim();
    if (/WATER/.test(surf) || surf === "W") continue;
    const kind = surfaceKind(surf), paved = !kind;
    add({ ids: parts, hdg: [Number(m[0][1]) * 10, Number(m[1][1]) * 10], len, lda: [len, len],
      elev: [null, null], paved, surf: kind });
  }
  return ends;
}

// Runway name with a surface mark: "26 🌱" for grass, "26 dirt" / "26 gravel".
// Paved runways get no mark.
function rwyName(e) {
  return e.paved ? e.id : rwyLabel({ id: e.id, surf: e.surf || "grass" });
}
// The same with "RP" when right traffic is published for the end (owner, 17 Dec 2026, option A): the
// best card's title and the "Other ends" rows; sentences keep the plain name
const rwyTagged = (e) => rwyName(e) + (e.rp ? " RP" : "");
// Surface notes. Unknown, dirt and gravel surfaces have no POH data and never get numbers.
const surfNote = (e) => (e.paved ? (WET ? " · wet: dry data only" : "") : e.noData ? ` · ${e.surf === "unknown" ? "surface unknown" : e.surf}: no POH data`
  : WET ? " · wet grass" : ` · ${e.surf}`);

// ---------- Weather ----------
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

// ANSWERED[id]: the weather service replied (so "nothing usable" is real, not a lost connection).
// WX_FAIL[id]: why a request got no answer (rate, http, bad, timeout, net; see awcList).
const ANSWERED = {};
const WX_FAIL = {};
let WX_HTTP = null;   // status of a failed request (HTTP error), for the message
const RECENT = {};    // RECENT[id]: a recent report came back (usable or not)
// Why this airport's own report wasn't used (owner, 20 Dec 2026: Perf showed OFF's weather for OMA
// with no reason; Runway has said why since #154): "no answer", or the newest report's time and what
// it lacks, e.g. "6:52 PM: altimeter missing". null when it was used, and when the airport has no
// recent report at all: many fields (TDW among them) have no weather of their own, and the header
// already names the airport whose weather is used.
let OWN_WHY = null;
// This station's newest report with usable time, temperature, altimeter and wind, or null.
async function loadMetar(id) {
  if (!id || !NET_OK()) return null;
  const r = await awcStations("metar", id, id === STATION ? BACKUP_STATION : null);
  if (r.fail) { WX_FAIL[id] = r.fail; if (r.fail === "http") WX_HTTP = r.status; if (id === STATION) OWN_WHY = "no answer"; return null; }
  ANSWERED[id] = true;   // HTTP 204 (no recent METAR) is an answer with nothing in it
  const recent = r.list.filter((m) => m && typeof m === "object" && String(m.icaoId || "").toUpperCase() === id &&
    usableAge(m, OBS_MAX_AGE_MINUTES));
  if (recent.length) RECENT[id] = true;
  const mine = recent.filter((m) => perfInputsOk(m)).sort((a, b) => reportAgeMin(a) - reportAgeMin(b));
  if (!mine.length) {
    if (id === STATION) {
      const n = [...recent].sort((a, b) => reportAgeMin(a) - reportAgeMin(b))[0];
      OWN_WHY = n ? `${clock(n)}: ${missingText(n)}` : null;
    }
    return null;
  }
  mine[0]._source = id;
  // A newer report from this station that can't be used (missing temperature, altimeter or wind):
  // the older one is used, labeled, and never green
  const newer = recent.filter((m) => !perfInputsOk(m) && reportAgeMin(m) < reportAgeMin(mine[0]))
    .sort((a, b) => reportAgeMin(a) - reportAgeMin(b))[0];
  if (newer) mine[0]._newer = { obsTime: newer.obsTime, reportTime: newer.reportTime, _source: id };
  return mine[0];
}

// What a report lacks for the performance numbers, in a few words: "altimeter missing",
// "temp, wind missing", "wind invalid" ...
function missingText(m) {
  const t = num(m.temp), a = num(m.altim), miss = [], bad = [];
  if (t === null) miss.push("temp"); else if (t < -60 || t > 60) bad.push("temp");
  if (a === null) miss.push("altimeter"); else if (a < 914 || a > 1084) bad.push("altimeter");
  if (!perfWindOk(m)) (num(m.wspd) === null ? miss : bad).push("wind");
  return [miss.length ? `${miss.join(", ")} missing` : "", bad.length ? `${bad.join(", ")} invalid` : ""].filter(Boolean).join("; ") || "unusable";
}
// Temperature, altimeter and wind all present and sensible (missing wind is never "calm").
// Wind checked: whole knots; gust (when given) above the wind; no gust with a calm wind; a
// non-calm wind's direction 10-360 (000 only with calm) or VRB. Missing or invalid: not usable.
function perfWindOk(m) {
  const s = num(m.wspd), gRaw = m.wgst, g = gRaw === null || gRaw === undefined || gRaw === "" ? 0 : num(gRaw);
  if (s === null || !Number.isInteger(s) || s < 0 || s > 150) return false;
  if (g === null || !Number.isInteger(g) || g < 0 || g > 200 || (g > 0 && g <= s) || (s === 0 && g > 0)) return false;
  if (s === 0) return true;
  if (String(m.wdir ?? "").trim().toUpperCase() === "VRB") return true;
  const d = num(m.wdir);
  return d !== null && Number.isInteger(d) && d >= 1 && d <= 360;
}
// Temperature, altimeter (the feed gives hPa) and wind all present and sensible; missing wind is never "calm"
function perfInputsOk(m) {
  const t = num(m.temp), a = num(m.altim);
  if (t === null || t < -60 || t > 60 || a === null || a < 914 || a > 1084) return false;   // 27-32 inHg
  return perfWindOk(m);
}

async function fetchMetar() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `perf-${STATION}-metar.json`);
  const m = (await loadMetar(STATION)) || (await loadMetar(BACKUP_STATION));
  if (m) {
    if (!RUN_DONE) writeJson(fm, cache, m);          // a late answer never overwrites a newer save
    return { m, stale: false, newer: m._newer || null, ownWhy: m._source !== STATION ? OWN_WHY : null };
  }
  return cachedMetar();
}
// Saved report: from this airport or its current backup (its own station id matching), recent, usable
function cachedMetar() {
  const fm = FileManager.local();
  const c = readJson(fm, fm.joinPath(fm.documentsDirectory(), `perf-${STATION}-metar.json`));
  if (c && [STATION, BACKUP_STATION].includes(c._source) && String(c.icaoId || "").toUpperCase() === c._source &&
      usableAge(c, MAX_CACHE_HOURS * 60) && perfInputsOk(c)) {
    return { m: c, stale: true };
  }
  return null;
}

// A short age from whole minutes: "12m", "1h", "1h 5m" (owner, 19 Dec 2026: was "1h5")
const ageShort = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);

// ---------- Flight category of the report used ----------
// Perf's numbers need only temperature, altimeter and wind, but the same report's ceiling and
// visibility matter to the pilot (owner, 21 Dec 2026: EDC showed calm and 15 °C while it was LIFR).
// The same rules as TDW Large and TAF: a missing ceiling or visibility never reads as VFR (N/A).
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

const RANK = { UNK: -1, VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 }; // UNK never counts as worse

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










const speed = (p) => num(p && p.wspd) ?? 0;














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
// { cat: "VFR" | "MVFR" | "IFR" | "LIFR" | "UNK", sky: "OVC002" / "SKC" / "sky ?", vis: "3 SM" / "6+ SM" / "vis ?" }
function perfWx(m) {
  const o = { clouds: metarClouds(m), visib: m.visib, vertVis: m.vertVis, skyClear: metarClear(m) };
  o.sky = skyKnown(o); o.ceil = ceilingOf(o); o.vis = parseVis(o.visib);
  const cat = obsCategory(o, m.fltCat) || "UNK";
  // The ceiling layer (or vertical visibility), else the lowest layer, else clear or unknown
  const L = layers(o).filter((c) => c && num(c.base) !== null).sort((a, b) => num(a.base) - num(b.base));
  const lay = (c) => `${String(c.cover).toUpperCase()}${String(Math.round(num(c.base) / 100)).padStart(3, "0")}`;
  const ceilL = L.find((c) => ["BKN", "OVC", "OVX"].includes(String(c.cover).toUpperCase()));
  const vv = num(o.vertVis);
  const sky = vv !== null && (o.ceil === vv) ? `VV${String(Math.round(vv / 100)).padStart(3, "0")}`
    : ceilL ? lay(ceilL) : !o.sky ? "sky ?" : L.length ? lay(L[0]) : o.skyClear ? (String(m.cover || "").toUpperCase().match(CLEAR_SKY) || ["SKC"])[0] : "sky ?";
  const v = o.vis, q = visQual(o.visib);
  const frac = (x) => { const w = Math.floor(x), f = Math.round((x - w) * 4) / 4, t = { 0.25: "1/4", 0.5: "1/2", 0.75: "3/4" }[f]; return t ? (w ? `${w} ${t}` : t) : String(Math.round(x * 10) / 10); };
  const vis = v === null ? "vis ?" : v > 6 || (q === ">" && v >= 6) ? "6+ SM" : `${q === "<" ? "<" : ""}${frac(q ? Math.round(v * 10000) / 10000 : v)} SM`;
  return { cat, sky, vis };
}
// Precipitation at the station in a report's weather ("-SN BR" -> ["SN"], "FZRA" -> ["FZRA"]); not
// weather only in the vicinity (VCSH, VCTS), nor fog or mist. [] when none is reported.
// From the feed's decoded weather and from the raw report's current observation (obsPart: never its
// remarks or trend), in either one: decoded weather that is missing or disagrees hides no rain or snow
// (ChatGPT's review of #196, PERF-007). In the raw report only a whole group made of weather codes counts,
// after the time (so not the station's code).
const RAW_PRECIP = /^[+-]?(?:MI|PR|BC|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP)+$/;
function precipIn(m) {
  const out = [];
  const raw = obsPart(m && m.rawOb).toUpperCase().replace(/^(?:.*?\b\d{6}Z|\s*(?:(?:METAR|SPECI|COR)\s+)*[A-Z][A-Z0-9]{3})\b/, "");
  const groups = [...String((m && m.wxString) || "").toUpperCase().split(/\s+/), ...raw.split(/[\s=]+/).filter((t) => RAW_PRECIP.test(t))];
  for (const t of groups) {
    const g = t.replace(/^[+-]/, "");
    if (/^VC/.test(g)) continue;
    for (const c of g.match(/.{2}/g) || []) {
      if (!["RA", "DZ", "SN", "SG", "PL", "GR", "GS", "UP"].includes(c)) continue;
      const code = `${/^FZ/.test(g) ? "FZ" : ""}${c}`;
      if (!out.includes(code)) out.push(code);
    }
  }
  return out;
}
// A report over METAR_OLD_MINUTES old (3,600 s; at exactly that it isn't yet)
const reportOld = (m) => reportAgeMin(m) > METAR_OLD_MINUTES;
// The weather used carries a reservation, so no number is green: a saved report, another airport's, one
// with a newer report skipped as incomplete, one over an hour old, or one with rain or snow (owner, 26
// Dec 2026, D1: the distances are for a dry runway and don't change; it doesn't say the runway is wet)
// old: whether it is over an hour old, when that was decided already (one decision for the whole widget)
const wxCaution = (met, old = reportOld(met.m)) => !!(met.stale || met.newer) || met.m._source !== STATION || old || precipIn(met.m).length > 0;
// Report age at this refresh, e.g. "12m", "1h 5m" (iOS decides when the widget refreshes)
function ageText(m) {
  const a = Math.max(0, Math.round(reportAgeMin(m)));
  return !Number.isFinite(a) ? "?" : ageShort(a);
}
function obsDate(m) {
  if (m.obsTime) return new Date(m.obsTime * 1000);
  if (m.reportTime) return new Date(m.reportTime);
  return new Date(0);
}
// A report's time, e.g. "9:53 PM"
function clock(m) { const df = new DateFormatter(); df.useShortTimeStyle(); return df.string(obsDate(m)); }

// Pressure altitude (ft) from the altimeter setting and field elevation.
function pressureAltitude(m, elevFt) {
  let alt = num(m.altim);
  if (alt < 100) alt *= 33.8639;
  const p = alt * Math.pow((288 - 0.0065 * elevFt * 0.3048) / 288, 5.2561);
  return 145366.45 * (1 - Math.pow(p / 1013.25, 0.190284));
}

// Density altitude (ft), for display: the shared code TDW Runway and Large use (review of #151,
// Dec 2026: Perf's own copy lacked its checks, so a dewpoint above the temperature showed a wrong
// density altitude here and none there). null when an input is missing or impossible.
// Density altitude in feet (nearest 10), or null when an input is missing or out of range.
// Follows the NWS density-altitude formulas: station pressure estimated from the altimeter
// setting and field elevation (standard-atmosphere approximation, not a measured pressure),
// virtual temperature from the dewpoint, then the standard-atmosphere altitude with that
// density. The feed gives the altimeter in hPa (no unit guessing: anything outside
// 850-1100 hPa is rejected). Dewpoint missing: no humidity correction; present but
// impossible (above the temperature): null.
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

// ---------- Performance ----------
function windOn(m, hdg, magVar, hdgApprox = false) {
  const spd = num(m.wspd) ?? 0, gst = Math.max(num(m.wgst) ?? 0, spd); // checked first (perfWindOk): a gust is above the wind
  const dirNum = num(m.wdir);
  if (spd === 0 && gst === 0) return { hw: 0, tw: 0, xw: 0, gxw: 0, gx1: 0, side: "", vrb: false };
  if (m.wdir === "VRB" || dirNum === null) {
    // Variable: no headwind credit; the full wind/gust could be a tailwind or a crosswind
    const peak = Math.max(spd, gst);
    return { hw: 0, tw: peak, xw: peak, gxw: peak, gx1: peak, side: "", vrb: true };
  }
  const a = ((((dirNum - magVar - hdg) % 360) + 540) % 360 - 180) * Math.PI / 180;
  const hwS = spd * Math.cos(a), xS = spd * Math.sin(a);
  const hwG = (gst || spd) * Math.cos(a), xG = (gst || spd) * Math.sin(a);
  const w = {
    hw: Math.max(0, hwS),                    // headwind credit: sustained wind only
    tw: Math.max(0, -Math.min(hwS, hwG)),     // tailwind penalty: worst of wind and gust
    xw: Math.abs(xS), gxw: Math.abs(xG), gx1: Math.abs(xG), side: xS >= 0 ? "R" : "L", vrb: false, rxw: 0,
  };
  // Variable direction (e.g. 120V240): use the worst case anywhere in the range: least
  // headwind credit, most tailwind, most crosswind (gxw is what the crosswind limit checks).
  // Heading taken from the runway number: a runway number is usually the magnetic heading rounded
  // to the nearest 10°, so the wind is treated as anywhere in a ±5° band. That band is an
  // assumption, not a guaranteed bound (numbers can lag variation changes), so these ends are never green.
  const pad = hdgApprox ? 5 : 0; // unknown variation is blocked before this (see Run)
  // A variable range must be tens of degrees, 0-360, two different ends; a V group that can't be
  // read that way (e.g. "12V240") means the wind could be anywhere: full circle, never a fixed wind
  let reported = windRange(m);
  const okEnd = (v) => v >= 0 && v <= 360 && v % 10 === 0;
  const malformed = (!reported && /\b(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS)\s+\d{1,3}V\d{1,3}\b/.test(String(m.rawOb || ""))) ||
    (reported && (!okEnd(reported.from) || !okEnd(reported.to) || (reported.from % 360) === (reported.to % 360)));
  if (malformed) reported = null;
  w.rangeBad = !!malformed;
  const range = malformed ? { from: dirNum, to: dirNum } : reported || (pad ? { from: dirNum, to: dirNum } : null);
  if (range) {
    const width = malformed ? 360 : reported ? (((reported.to - reported.from) % 360) + 360) % 360 : 0;
    const rg = { from: range.from - magVar - pad, to: range.to - magVar + pad, span: width + 2 * pad };   // 360°+ = full circle
    const s = rangeWorst(rg, spd, hdg), g = rangeWorst(rg, gst || spd, hdg);
    w.hw = Math.max(0, Math.min(w.hw, s.hw));
    w.tw = Math.max(w.tw, s.tw, g.tw);
    w.rxw = g.xw;
    w.gxw = Math.max(w.gxw, g.xw);
  }
  return w;
}

// Takeoff weight factor between the 2,900 and 3,600 lb tables (straight line). The AFM gives
// the two tables only and no method between them, so this is an ESTIMATE (shown as one on every
// size, never green, with the 3,600 lb figure as a reference). Below 2,900 lb the 2,900 lb table is
// used as it is (the lightest data available).
const WT_INTERP = (w) => w > 2900 && w < 3600;
function weightBlend(w) {
  return Math.min(Math.max((w - 2900) / 700, 0), 1);
}

function slopePct(pa, up) {
  // % of ground roll per 1% gradient, interpolated SL / 5,000 / 10,000 ft (POH 5-20)
  const pts = up ? [[0, 22], [5000, 30], [10000, 43]] : [[0, 7], [5000, 10], [10000, 14]];
  const p = Math.min(Math.max(pa, 0), 10000);
  const [a, b] = p <= 5000 ? [pts[0], pts[1]] : [pts[1], pts[2]];
  return a[1] + ((b[1] - a[1]) * (p - a[0])) / (b[0] - a[0]);
}

// Corrections (AFM 5-20/5-22 takeoff, 5-60/5-62 landing). The AFM lists each factor but not how
// to combine them, so this widget uses a conservative order, documented here (not an AFM method):
// 1. table distance (and weight estimate); 2. wind factor on roll and total (headwind credit from
// the sustained wind only, tailwind penalty from the worst of wind, gust and variable range);
// 3. slope and grass as a share of ground roll, added to both roll and total. Penalties (grass,
// uphill takeoff, downhill landing) use the larger of the table and wind-corrected roll; credits
// (downhill takeoff, uphill landing) use the table roll; 4. headwind and slope credits together cut
// at most MAX_CREDIT; 5. takeoff A/C on: +100 ft roll, +150 ft total (scaled up with a tailwind).
// creditCapped: the cap was applied.
// Basis and limits (see also docs/DEVELOPMENT.md, "SR22T performance data"):
// - Each factor is the AFM's own (5-20, 5-22, 5-60, 5-62); what isn't from the AFM is how they are
//   combined. The AFM applies the slope and grass factors to "ground roll" and the wind factors to
//   the distances; it gives no rule for several at once, so penalties are applied to the larger
//   roll (never smaller than the AFM's own single factor would give) and credits to the table roll.
// - MAX_CREDIT (20%) is a planning guard, not from the AFM: a headwind and downhill slope together
//   could otherwise shorten a distance by more than any single AFM factor allows (e.g. 30 kt headwind
//   + 2% downhill: 39%). Values above it are not validated by any data; the cap is applied, flagged
//   ("credit capped") and never makes a distance shorter.
// - Not covered by any AFM data, so not modelled: gust factors beyond the tailwind check, runway
//   contamination, wet pavement (dry data only, flagged), pilot technique, aircraft condition.
//   The ×1.25 margin is the owner's planning margin, not an AFM factor.
// - Needs Cirrus confirmation if exact figures matter: the order of combination, the A/C increment
//   with tailwind, and whether the A/C takeoff increments apply before or after the wind factor.
function corrected(roll0, total0, windF, penaltyShare, creditShare) {
  const rollW = roll0 * windF;
  const pen = Math.max(roll0, rollW) * penaltyShare, cred = roll0 * creditShare;
  let roll = rollW + pen - cred, total = total0 * windF + pen - cred;
  const tw = Math.max(1, windF);                         // the distance with every penalty, no credit
  const minRoll = (roll0 * tw + pen) * (1 - MAX_CREDIT), minTotal = (total0 * tw + pen) * (1 - MAX_CREDIT);
  const capped = roll < minRoll - 1e-9 || total < minTotal - 1e-9;
  return { roll: Math.max(roll, minRoll), total: Math.max(total, minTotal), capped };
}

function takeoff(pa, t, weight, end, w) {
  const f = weightBlend(weight);
  const mix = (k) => lookup(POH.to2900[k], pa, t) + f * (lookup(POH.to3600[k], pa, t) - lookup(POH.to2900[k], pa, t));
  const roll0 = mix("roll"), total0 = mix("total");
  const wind = w.tw > 0 ? 1 + (0.10 * w.tw) / 2 : 1 - (0.10 * w.hw) / 12;   // 10% per 2 kt tailwind / 12 kt headwind
  let pen = 0, cred = 0;
  if (end.slope > 0) pen += (slopePct(pa, true) / 100) * end.slope;
  if (end.slope < 0) cred += (slopePct(pa, false) / 100) * -end.slope;
  if (!end.paved) pen += WET ? 0.30 : 0.15; // grass only (unknown surfaces get no numbers): dry +15%, wet +30%
  const c = corrected(roll0, total0, wind, pen, cred);
  let roll = c.roll, total = c.total;
  if (AC_ON) { roll += 100 * Math.max(1, wind); total += 150 * Math.max(1, wind); }
  const obs = OBS_ALL || end.obsTO;            // judge on the 50 ft figure?
  // Every input and result must be a finite positive number (distances, runway lengths, percentages);
  // anything else is a calculation problem, never a short runway or a fit
  const okN = (x) => Number.isFinite(x) && x > 0;
  // TORA and TODA are used as given: never filled in from each other, and TODA under TORA is invalid
  const bad = { roll: NaN, total: NaN, basis: obs ? "obs" : "roll", limit: obs ? "obs" : "roll", need: NaN, pct: Infinity,
    obsNeed: NaN, obsPct: Infinity, rollNeed: NaN, rollPct: Infinity, invalid: true };
  if (!okN(roll) || !okN(total) || !okN(end.tora) || !okN(end.toda) || end.toda < end.tora) return bad;
  const rollNeed = roll * SAFETY_FACTOR, obsNeed = total * SAFETY_FACTOR;
  // Both against TORA, the runway itself (review of #164, PERF-002): TODA adds a clearway, which an
  // SR22T under Part 91 has no rule or AFM data for counting (AIM 4-3-6 leaves its use to the
  // operating rules and the aircraft's performance data). TODA is still read, checked and shown.
  const rollPct = (rollNeed / end.tora) * 100, obsPct = (obsNeed / end.tora) * 100;
  if (![rollNeed, obsNeed, rollPct, obsPct].every(okN)) return bad;
  // 50 ft basis: the factored ground roll and the factored 50 ft distance must each fit TORA. pct is the worse of the two and
  // limit says which; it drives fits, ranking, margins and colors. ROLL basis: the ground roll vs
  // TORA (the 50 ft distance is still checked, see obsWarn/obsTight).
  const limit = obs && obsPct >= rollPct ? "obs" : "roll";
  return {
    roll, total, basis: obs ? "obs" : "roll", limit, capped: c.capped,
    need: limit === "obs" ? obsNeed : rollNeed, pct: obs ? Math.max(rollPct, obsPct) : rollPct, obsNeed, obsPct, rollNeed, rollPct,
  };
}

// ROLL mode (takeoff judged on ground roll) never hides the 50 ft distance: obsWarn = the factored
// 50 ft distance exceeds TORA (red, named on every size); obsTight = it's at or above CAUTION_PCT
// (never green, named on every size). Neither can be removed by choosing ROLL.
const obsWarn = (to) => to.basis === "roll" && !(to.obsPct <= 100);
const obsTight = (to) => to.basis === "roll" && !(to.obsPct < CAUTION_PCT);

// Landing tables are for 3,600 lb only (no weight correction is applied for lighter weights)
function landing(pa, t, end, w, table) {
  const roll0 = lookup(table.roll, pa, t), total0 = lookup(table.total, pa, t);
  const wind = w.tw > 0 ? 1 + (0.10 * w.tw) / 2 : 1 - (0.10 * w.hw) / 13;   // 10% per 2 kt tailwind / 13 kt headwind
  let pen = 0, cred = 0;
  if (end.slope > 0) cred += 0.09 * end.slope;           // uphill: -9% of ground roll per 1%
  if (end.slope < 0) pen += 0.27 * -end.slope;           // downhill: +27% per 1%
  if (!end.paved) pen += WET ? 0.60 : 0.20; // grass: dry +20%, wet +60%
  const { roll, total, capped } = corrected(roll0, total0, wind, pen, cred);
  const okN = (x) => Number.isFinite(x) && x > 0;
  const need = total * SAFETY_FACTOR, pct = (need / end.lda) * 100;
  if (![roll, total, end.lda, need, pct].every(okN)) return { roll: NaN, total: NaN, need: NaN, pct: Infinity, invalid: true };
  return { roll, total, capped, need, pct };
}

// Ranking. usable = fits, within the tailwind limit and crosswind threshold, not wet-pavement
// reference. With none usable, the fallback shown (red, "no runway") is the best-aligned end that
// has valid numbers: an end with no AFM data or an invalid calculation is never ranked or shown as best.
// Ranked by the selected landing flap setting (ldg), through fits and worst.
// ROLL mode (PERF-003; owner, 26 Dec 2026, D3): among the usable ends, those where the 50 ft takeoff
// distance fits too come first; an end that fits on the ground roll only is used when there is no other,
// and is then labelled "ground roll only". (Outside ROLL mode a fit always includes the 50 ft distance.)
// comp(e): the sustained wind on an end, { hw, xw }; null when calm or variable (no end is into the wind)
function rankEnds(ends, outside, comp = null) {
  const anyPaved = ends.some((e) => e.paved);
  const withData = ends.filter((e) => !e.noData);  // dirt/gravel: never picked, never shown with numbers
  const pickable = AVOID_UNPAVED && anyPaved ? ends.filter((e) => e.paved) : withData;
  const eligible = outside ? [] : pickable.filter((e) => e.fits && e.xwOk && e.twOk && !e.wetRef);
  const full = eligible.filter((e) => e.obsFits !== false), usable = full.length ? full : eligible;
  const pool = usable.length ? usable : pickable.filter((e) => !e.noData && !e.invalid && Number.isFinite(e.worst));
  const score = (e) => (e.w.tw > 0 ? -e.w.tw * 3 : e.w.hw);
  const top = pool.length ? Math.max(...pool.map(score)) : 0;
  const near = pool.filter((e) => score(e) >= top - 3);
  // Of the ends within 3 kt of the best wind score: the one most into the wind (as TDW Runway and TDW
  // Large pick it; as good within half a knot: the one with more margin), unless it is tight. Then,
  // or with no wind to choose by, the one with the most margin (owner, 23 Dec 2026: it had always
  // been margin, so Perf took 04 at AMA with 31 more into the wind and plenty of room on both).
  // A fixed rule, the same whatever order the runways come in.
  const byMargin = (a, b) => a.worst - b.worst || score(b) - score(a);
  let best = [...near].sort(byMargin)[0] || null;
  if (comp && usable.length) {
    const c = near.map((e) => ({ e, ...comp(e) })), hw = Math.max(...c.map((x) => x.hw));
    const lead = c.filter((x) => hw - x.hw < 0.5), xw = Math.min(...lead.map((x) => x.xw));
    const into = lead.filter((x) => x.xw - xw < 0.5).map((x) => x.e).sort(byMargin)[0];
    if (into && into.worst < CAUTION_PCT && !into.obsTight) best = into;
  }
  return { anyPaved, pickable, usable, best, score };
}

function evaluate(m, elevFt, magVar, weight) {
  const pa = pressureAltitude(m, elevFt);
  const t = num(m.temp);
  const flags = [];
  // Below 0 °C the 0 °C column is used, as the AFM says (5-3), and the distances are the longer ones:
  // not said on the widget (owner, 22 Dec 2026)
  if (pa < 0) flags.push("press alt below SL: SL row used");
  if (weight < 2900) flags.push("below 2,900 lb: 2,900 lb takeoff table used");
  // Above the tables (PA over 10,000 ft or over 50°C): no numbers at all, never clamped
  const outside = !Number.isFinite(pa) || !Number.isFinite(t) || t > 50 || pa > 10000;
  const ends = runwayEnds().map((e) => {
    const w = windOn(m, e.hdg, magVar, e.hdgApprox || !SITE.known);
    const to = takeoff(pa, t, weight, e, w);
    const ldg = landing(pa, t, e, w, LDG_FLAPS === 50 ? POH.ldg50 : POH.ldg100);      // the chosen flap setting
    const ldgAlt = landing(pa, t, e, w, LDG_FLAPS === 50 ? POH.ldg100 : POH.ldg50);   // the other, for reference
    const toRef = WT_INTERP(weight) ? takeoff(pa, t, 3600, e, w) : null;               // 3,600 lb reference
    const xwOk = w.gxw <= XW_LIMIT_KT;
    const twOk = w.tw <= TW_LIMIT_KT;                 // AFM limitation (checked with gusts and variable winds included)
    const noData = e.surf === "dirt" || e.surf === "gravel" || e.surf === "unknown"; // POH: grass corrections only; unknown could be anything
    // Any distance that isn't a real positive number: a calculation problem, not a short runway
    const okN = (v) => Number.isFinite(v) && v > 0;
    const invalid = !noData && (!!(e.distErr || to.invalid || ldg.invalid) || ![e.tora, e.toda, e.lda, to.roll, to.total, to.need, to.pct, to.obsPct,
      ldg.roll, ldg.total, ldg.need, ldg.pct].every(okN));
    const fits = !noData && !invalid && to.pct <= 100 && ldg.pct <= 100;
    // The two takeoff distances, each on its own (fits uses the one or both the takeoff is judged on)
    const rollFits = !noData && !invalid && to.rollPct <= 100, obsFits = !noData && !invalid && to.obsPct <= 100;
    // WET on pavement: the POH has no wet-pavement data, so these dry numbers are reference only
    const wetRef = WET && e.paved;
    return { ...e, w, to, ldg, ldgAlt, toRef, xwOk, twOk, noData, invalid, wetRef, fits, rollFits, obsFits, worst: Math.max(to.pct, ldg.pct),
      obsTight: !invalid && obsTight(to),
      creditCapped: !!(to.capped || ldg.capped) };
  });
  // Best for wind: usable ends (fit + within crosswind limit), most headwind,
  // least tailwind; when that one is tight, another within 3 kt with more margin (rankEnds).
  // Grass/dirt/gravel ends are never picked while a paved runway exists (AVOID_UNPAVED);
  // they still appear under "Other ends" with their numbers.
  // The sustained wind on each end, unrounded, as TDW Runway ranks them; null when calm or variable
  const spd = Number(m.wspd) || 0, dirNum = Number(m.wdir);
  const comp = spd > 0 && m.wdir !== "VRB" && !isNaN(dirNum) ? (e) => {
    const a = (((((dirNum - magVar - e.hdg) % 360) + 540) % 360) - 180) * Math.PI / 180;
    return { hw: spd * Math.cos(a), xw: Math.abs(spd * Math.sin(a)) };
  } : null;
  const { anyPaved, pickable, usable, best } = rankEnds(ends, outside, comp);
  // More margin: a usable end clearly better than the best one, when that one is tight
  let margin = null;
  if (best && best.worst >= CAUTION_PCT) {
    const alt = usable.filter((e) => e !== best).sort((a, b) => a.worst - b.worst)[0];
    if (alt && alt.worst < best.worst - 15) margin = alt;
  }
  // What TDW Runway picks (most sustained headwind, then least crosswind, by
  // whole knots), and if it's a different runway, why this widget didn't.
  let differs = null;
  if (best && comp) {
    const pick = pickable.filter((e) => !e.invalid && !e.noData).map((e) => ({ e, c: comp(e) }))
      .sort((a, b) => b.c.hw - a.c.hw || a.c.xw - b.c.xw)[0];
    const w = pick ? pick.e : best;
    const cw = comp(w), cb = comp(best);
    const tie = Math.abs(cw.hw - cb.hw) < 0.5 && Math.abs(cw.xw - cb.xw) < 0.5; // within half a knot: nothing to explain
    if (w.hdg !== best.hdg && !tie) {
      if (!w.fits) {
        differs = { text: `Most into wind: ${rwyName(w)} — doesn't fit (${Math.round(w.worst)}%)`, warn: true };
      } else if (!w.twOk) {
        differs = { text: `Most into wind: ${rwyName(w)} — tailwind over ${TW_LIMIT_KT} kt`, warn: true };
      } else if (!w.xwOk) {
        differs = { text: `Most into wind: ${rwyName(w)} — gust crosswind over ${XW_LIMIT_KT} kt`, warn: true };
      } else if (!w.obsFits && best.obsFits) {   // ROLL mode: passed over for an end that fits completely
        differs = { text: `Most into wind: ${rwyName(w)} — 50′ takeoff doesn't fit (${Math.ceil(w.to.obsPct - 1e-9)}%)`, warn: true,
          short: `${w.id}: 50′ doesn't fit` };   // small and medium
      } else {
        // Rounded as TDW Runway shows them (headwind down, crosswind up), so the difference named here
        // matches the two numbers on that widget (HW 3 vs HW 2: "1 kt more", never "2 kt")
        const hwR = (v) => (v >= 0 ? Math.floor(v + 1e-6) : -Math.ceil(-v - 1e-6)), xwR = (v) => Math.ceil(v - 1e-6);
        const d = hwR(cw.hw) - hwR(cb.hw), dx = xwR(cb.xw) - xwR(cw.xw);
        differs = { text: d > 0 ? `${w.id} has ${d} kt more headwind; ${best.id} has more runway margin`
          : dx > 0 ? `${w.id} has less crosswind; ${best.id} has more runway margin`
          : `${w.id} is slightly more into the wind; ${best.id} has more runway margin`, warn: false, margin: true };
      }
    }
  }
  const grassFits = AVOID_UNPAVED && anyPaved && !usable.length && ends.some((e) => !e.paved && e.fits && e.xwOk && e.twOk);
  // WET with only paved runways: the dry numbers are shown as reference, never as qualifying
  const wetOnly = WET && !usable.length && pickable.some((e) => e.wetRef && e.fits && e.xwOk && e.twOk);
  // Landing distance not known (Airport Directory data gives no displaced threshold): length used, named
  const lu = ends.filter((e) => e.ldaUnknown && !e.noData);
  if (lu.length) flags.push(`rwy ${lu.map((e) => e.id).join(",")}: LDA = length (no displaced threshold in the airport data)`);
  const de = ends.filter((e) => e.distErr);
  if (de.length) flags.push(`rwy ${de.map((e) => e.id).join(",")}: ${[...new Set(de.map((e) => e.distErr))].join("; ")} (no numbers)`);
  if (ends.some((e) => e.creditCapped)) flags.push(`wind/slope credit capped at ${Math.round(MAX_CREDIT * 100)}%`);
  // No end with valid numbers (every calculation invalid): said so, never "no runway data"
  const allInvalid = !best && ends.length > 0 && ends.some((e) => e.invalid);
  return { pa, t, da: densityAltitude(m), ends, best, margin, differs, anyUsable: usable.length > 0, grassFits, wetOnly, flags, outside, allInvalid };
}

// ---------- Widget ----------
const COL = {
  bg1: new Color("#1E293B"), bg2: new Color("#0F172A"), card: new Color("#FFFFFF", 0.08),
  label: new Color("#94A3B8"), text: new Color("#E2E8F0"), white: Color.white(),
  metar: new Color("#FFFFFF", 0.82),   // the METAR time in the header (owner, 17 Dec 2026: every widget's title bright white, every METAR time line the same 82% white)
  green: new Color("#34C759"), greenT: new Color("#B9F5C9"), orange: new Color("#F59E0B"),
  orangeT: new Color("#FBBF77"), red: new Color("#EF4444"), redT: new Color("#F87171"),
};
// capped = the numbers carry a reservation: never shown green, at best orange. Reasons: backup
// weather (any distance, KAMA for KTDW too), cached weather, a newer report skipped as incomplete,
// a report over an hour old, rain or snow reported (wxCaution, perf/weather.js),
// wet pavement with dry data, takeoff weight between the tables (estimate), runway data that isn't a
// checked built-in record (feed or Airport Directory data: no verified declared distances), an
// approximate field elevation, runways not compared, approximate heading or unknown slope.
// Built-in records (KNOWN_AIRPORTS) were checked against FAA data; with no declared distances
// published, runway length is used (AIM 4-3-6) and LDA is runway length less a displaced threshold.
let CAP_ALL = false;
let WX_NM = null; // distance to the weather station when it's another airport
const wxNm = () => (WX_NM !== null ? `${Math.round(WX_NM)} nm` : "dist?");
let WEIGHT_USED = DEFAULT_WEIGHT_LB;
const rwyVerified = () => !!SITE.known && !SITE.known.offline && !SITE.knownUnchecked;
const capOf = (e) => CAP_ALL || (WET && e && e.paved) || !rwyVerified() || !!SITE.dataOld || !!SITE.elevApprox ||
  WT_INTERP(WEIGHT_USED) || !!(SITE.notCompared && SITE.notCompared.length) ||
  (e && (e.hdgApprox || !e.slopeKnown)) ||   // runway geometry incomplete
  !!(e && e.obsTight);                       // ROLL: the 50 ft takeoff distance is tight or doesn't fit
const pctColor = (p, capped) => (p > 100 ? COL.redT : p >= CAUTION_PCT || capped ? COL.orangeT : COL.greenT);
const barColor = (p, capped) => (p > 100 ? COL.red : p >= CAUTION_PCT || capped ? COL.orange : COL.green);
// Distances and percentages rounded UP (never shown shorter than calculated)
const ft = (v) => (Number.isFinite(v) ? `${Math.ceil(v - 1e-9).toLocaleString("en-US")}′` : "—");
const pctText = (p) => (Number.isFinite(p) ? `${Math.ceil(p - 1e-9)}%` : "N/A");
// Runway left over after the needed distance, or how much is missing
const ftDown = (v) => `${Math.floor(v + 1e-9).toLocaleString("en-US")}′`;
// Runway left (rounded down) or short (rounded up): never shown better than calculated
const leftText = (len, need) => (!Number.isFinite(need) ? "" : len - need >= 0 ? `${ftDown(len - need)} left` : `${ft(need - len)} short`);

function txt(stack, str, size, weight, color) {
  const t = stack.addText(str);
  t.font = weight === "heavy" ? Font.heavySystemFont(size)
         : weight === "bold" ? Font.boldSystemFont(size)
         : weight === "semi" ? Font.semiboldSystemFont(size)
         : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

function widgetSize() {
  const fam = config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE;
  return ["large", "extraLarge"].includes(fam) ? "large" : fam === "medium" ? "medium" : "small";
}

// A bar: solid = ground roll, mid = rest of total over 50 ft, faint = safety margin.
// h: bar height (large 10, medium 8)
function bar(stack, r, len, width, h = 10) {
  const b = stack.addStack();
  b.size = new Size(width, h);
  b.cornerRadius = 4;
  b.backgroundColor = COL.card;
  const c = barColor(r.pct, r.capped);
  const seg = (frac, alpha) => {
    const w = Math.max(0, Math.min(width, frac * width));
    if (w < 1) return 0;
    const s = b.addStack();
    s.size = new Size(w, h);
    s.backgroundColor = new Color(c.hex, alpha);
    return w;
  };
  let used = 0;
  used += seg(r.roll / len, 1);
  if (r.basis !== "roll") used += seg(Math.min(r.total / len, 1) - used / width, 0.55);
  seg(Math.min(r.need / len, 1) - used / width, 0.25);
  b.addSpacer();
}

function windText(e) {
  if (e.w.vrb) return `VRB TW/XW≤${Math.ceil(e.w.gxw - 1e-9)}`; // full wind possible from any side
  // Never shown better than the value checked: tailwind and crosswind rounded up, headwind down
  const up = (v) => Math.ceil((v || 0) - 1e-9);
  const hw = e.w.tw > 0 ? `TW ${up(e.w.tw)}` : `HW ${Math.floor(e.w.hw + 1e-9)}`;
  const xw = up(e.w.xw), gx = up(e.w.gx1), rx = up(e.w.rxw);
  // "≤22": crosswind up to 22 kt somewhere in a variable wind range
  return `${hw} · XW ${xw}${xw ? e.w.side : ""}${gx > xw ? " G" + gx : ""}${rx > Math.max(xw, gx) ? " ≤" + rx : ""}`;
}

function header(w, ctx, size) {
  const h = w.addStack();
  h.centerAlignContent();
  const wt = size === "medium" ? ` · ${ctx.weight.toLocaleString("en-US")} lb${ctx.defaultWeight ? " (assumed)" : ""}` : "";
  // Medium (layout C): the best runway in the header, so the card has room for the two bars
  const rw = size === "medium" && ctx.ev && ctx.ev.best && !ctx.block ? ` · Rwy ${rwyTagged(ctx.ev.best)}` : "";
  const title = txt(h, `✈️ SR22T · ${LABEL}${rw}${wt}`, size === "small" ? 12 : 14, "bold", ctx.weight > 3600 && wt ? COL.redT : COL.white);
  title.minimumScaleFactor = 0.8;
  h.addSpacer();
  // Small and medium: the report's flight category as a pill (owner, 21 Dec 2026); large has its box
  if (size !== "large" && ctx.m) {
    const fx = perfWx(ctx.m), p = h.addStack();
    p.setPadding(1, 5, 1, 5);
    p.cornerRadius = 5;
    p.backgroundColor = new Color(CAT_BG[fx.cat]);
    txt(p, fx.cat === "UNK" ? "N/A" : fx.cat, size === "small" ? 9 : 10, "heavy", COL.white);
    h.addSpacer(size === "small" ? 0 : 5);
  }
  // "AMA METAR 10:12 PM" (airport named when it's not this one), "⚠️ Cached AMA METAR …" offline
  // Another airport's weather (owner, 15 Dec 2026: one wording everywhere, no "est."): "AMA METAR …"
  const src = ctx.m._source !== STATION ? `${shortId(ctx.m._source)} ` : "";
  // Large: the times' zone after it (owner, 15 Dec 2026: moved up from the footer's grey line)
  const zh = new DateFormatter(); zh.dateFormat = "zzz";
  // Large, another airport's weather: its distance with the age, as TDW Large shows it ("(29m, 6 nm)";
  // owner, 19 Dec 2026: it had been a line of its own at the bottom, "WX from AMA, 6 nm")
  // Medium too (owner, 26 Dec 2026, D6), without the word "METAR" so the line is no longer than before
  const nm = src ? `, ${wxNm()}` : "", what = size === "medium" && src ? "" : "METAR ";
  // Over an hour old: ⚠️ and amber, as TDW Runway and TAF show it (owner, 21 Dec 2026)
  const old = ctx.old;
  if (size !== "small") txt(h, `${ctx.stale ? "⚠️ Cached " : old ? "⚠️ " : ""}${src}${what}${clock(ctx.m)} (${ageText(ctx.m)}${nm})${size === "large" ? ` · ${zh.string(new Date())}` : ""}`, 10, "", ctx.stale || src || old ? COL.orangeT : COL.metar);
}

// Flight-category colours, as TDW Large and TAF draw them
const CAT_BG = { VFR: "#22A447", MVFR: "#2F6FEB", IFR: "#E0352B", LIFR: "#C2339A", UNK: "#475569" };
function chips(w, ctx) {
  const row = w.addStack();
  // Five chips: flight category, weight, temp, wind, DA (pressure altitude is in the footer). Each fits
  // its text and all are CHIP_H tall, with flexible spaces between them, so the row reaches both edges
  // (owner, 22 Dec 2026, option A). Equal widths (#162 to #164) were too narrow for "Weight (asm)" and
  // a gusty wind: iOS shrank or cut the text, and the boxes then differed in height too.
  const CHIP_H = 38;
  const fx = perfWx(ctx.m);
  const catLabel = `${fx.sky} ${fx.vis.replace(" SM", "SM")}`;
  let n = 0;
  const chip = (label, value, color, bg = null, labelColor = null) => {
    if (n++ > 0) row.addSpacer();
    // On a narrow phone, or with a long wind (200@14G24 120V240), text may shrink before anything is
    // cut off: 75%, the wind's value 60%; the box keeps its height
    const c = row.addStack();
    c.size = new Size(0, CHIP_H);   // 0: as wide as its text
    c.centerAlignContent();
    c.setPadding(4, 6, 4, 6);
    c.cornerRadius = 9;
    c.backgroundColor = bg || COL.card;
    const inner = c.addStack();
    inner.layoutVertically();
    const l = txt(inner, label, 10, "", labelColor || COL.label);
    l.minimumScaleFactor = 0.75;
    const v = txt(inner, value, 12, bg ? "heavy" : "semi", color || COL.white);
    v.minimumScaleFactor = label === "Wind" ? 0.6 : 0.75;
  };
  // The report's flight category first, in its colour (owner, 21 Dec 2026, option A): the ceiling and
  // visibility above it. N/A (grey) when the report lacks one of them; never green then.
  chip(catLabel, fx.cat === "UNK" ? "N/A" : fx.cat, COL.white, new Color(CAT_BG[fx.cat]), new Color("#FFFFFF", 0.85));
  const wt = ctx.weight;
  chip(ctx.defaultWeight ? "Wt (asm)" : "Wt", `${wt.toLocaleString("en-US")} lb`, wt > 3600 ? COL.redT : COL.white);
  chip("Temp", `${Math.round(ctx.ev.t)}°C`);
  const spd = Number(ctx.m.wspd) || 0;
  const wdir = ctx.m.wdir === "VRB" || isNaN(Number(ctx.m.wdir)) ? "VRB" : String(Number(ctx.m.wdir)).padStart(3, "0");
  chip("Wind", spd === 0 ? "Calm" : `${wdir}@${spd}${ctx.m.wgst ? "G" + ctx.m.wgst : ""}${rangeText(ctx.m)}`);
  // Density altitude: supplemental only (the tables use pressure altitude and OAT). "~" = estimated:
  // backup or cached weather, approximate field elevation, or no dewpoint (no humidity correction)
  const daApprox = SITE.elevApprox || ctx.m._source !== STATION || ctx.stale || num(ctx.m.dewp) === null;
  // Rounded to 10 ft for display, as TDW Runway and Large show it (an estimate, never to the foot)
  const da = Number.isFinite(ctx.ev.da) ? Math.round(ctx.ev.da / 10) * 10 : ctx.ev.da;
  chip("DA", Number.isFinite(da) ? `${daApprox ? "≈" : ""}${ft(da)}` : "—", Number.isFinite(da) && da >= 6000 ? COL.orangeT : COL.white);
}

// Why no runway qualifies (shown on every size): tailwind limit, crosswind, grass only, or distance.
// more: more about the runway shown, said right after its own reasons
function whyNone(ev, more = "") {
  // Every reason that rules out the candidate ends (paved ones while any exist): the runway shown first,
  // then the others' (PERF-014: together, "TW > 10 kt" had stood beside a runway with a headwind), e.g.
  // "NO RUNWAY · too short · other ends: TW > 10 kt (AFM limit) · too short"
  const cands = ev.ends.filter((x) => x.paved).length ? ev.ends.filter((x) => x.paved) : ev.ends;
  const own = reasons(cands.filter((x) => x === ev.best)), rest = reasons(cands.filter((x) => x !== ev.best));
  if (ev.grassFits) return `NO PAVED RUNWAY FITS${more}`;
  if (ev.wetOnly) return `WET: DRY DATA, REFERENCE ONLY${more}`;
  return `${own.length || rest.length ? `NO RUNWAY${own.length ? ` · ${own.join(" · ")}` : ""}` : "NO RUNWAY QUALIFIES"}${more}${rest.length ? ` · other ends: ${rest.join(" · ")}` : ""}`;
}
function reasons(cands) {
  const why = [];
  if (cands.some((x) => !x.twOk)) why.push(`TW > ${TW_LIMIT_KT} kt (AFM limit)`);
  if (cands.some((x) => !x.xwOk)) why.push(`XW > ${XW_LIMIT_KT} kt (demo, planning)`);
  if (cands.some((x) => x.distErr)) why.push("declared distance error");
  if (cands.some((x) => x.invalid && !x.distErr)) why.push("calculation error");
  if (cands.some((x) => !x.noData && !x.invalid && !x.fits)) why.push("too short");
  if (cands.some((x) => x.wetRef)) why.push("wet pavement: no AFM data");
  if (cands.some((x) => x.noData)) why.push("no AFM data");
  return why;
}

// What makes the best runway's distances uncertain (null when nothing does)
// (owner, 16 Dec 2026: the runway data's source and check are said on the footer's grey line, rwyNote;
// only an FAA declared-distance conflict stays here)
function rwyDoubt(e) {
  return e && e.declSrc === "fix" ? "FAA decl. dist conflict: shorter planning distances used" : null;
}
// Such an end's distances are worked out here from figures that contradict each other: named as planning
// distances, never as the FAA's (S5-F03, 27 Dec 2026)
const planned = (e) => (e && e.declSrc === "fix" ? "plan " : "");
// Where the runway data comes from when it isn't a checked built-in record, for the grey line
function rwyNote() {
  if (!SITE.known) return "rwy data approx (no slope or displaced thresholds)";
  if (rwyVerified()) return "";
  return !SITE.known.offline ? "rwy record not checked recently"
    : SITE.known.source === "faa" ? `rwy data FAA${SITE.known.faaCycle ? ` ${SITE.known.faaCycle}` : ""}` : "rwy data Airport Directory";   // (owner, 16 Dec 2026: no "not checked")
}

function bestCard(w, ctx, compact) {
  const e = ctx.ev.best;
  const card = w.addStack();
  card.layoutVertically();
  card.setPadding(8, 10, 8, 10);
  card.cornerRadius = 12;
  // Red too when ROLL mode's 50 ft takeoff distance doesn't fit (review of #164, PERF-003)
  const tone = ctx.ev.wetOnly ? COL.orange : !ctx.ev.anyUsable || e.worst > 100 || !e.xwOk || obsWarn(e.to) ? COL.red : e.worst >= CAUTION_PCT || capOf(e) ? COL.orange : COL.green;
  card.backgroundColor = new Color(tone.hex, 0.14);

  // Medium (layout C): no top row (runway in the header, wind on the note line), so both bars fit
  const top = compact ? null : card.addStack();
  if (top) {
  top.centerAlignContent();
  txt(top, `Rwy ${rwyTagged(e)}`, 17, "heavy", COL.white);
  // No usable runway: say why (distance, or gust crosswind over XW_LIMIT_KT)
  const note = !ctx.ev.anyUsable ? `  ${whyNone(ctx.ev)}`
    // "best for wind" only when it is the end most into the wind; else what it was picked for
    // Calm or variable wind (owner, 14 Dec 2026): no end is better for the wind, so that's what it says
    // ROLL mode with no runway that fits the 50 ft distance too: only that (D3)
    : `  ${obsWarn(e.to) ? "ground roll only" : num(ctx.m.wspd) === 0 ? "calm wind" : String(ctx.m.wdir).toUpperCase() === "VRB" ? "variable wind"
      : ctx.ev.differs ? (ctx.ev.differs.margin ? "most margin" : "best usable") : "best for wind"}${e.worst >= CAUTION_PCT ? " · tight" : ""}`;
  const nt = txt(top, note, 10, "", pctColor(ctx.ev.anyUsable && !obsWarn(e.to) ? e.worst : 101));
  if (!ctx.ev.anyUsable) nt.lineLimit = 2;   // every end's reasons: wraps rather than cut off
  top.addSpacer();
  const slope = e.slopeKnown && Math.abs(e.slope) >= 0.2 ? (e.slope > 0 ? " · uphill" : " · downhill") : "";
  // TORA / TODA / LDA named (TODA only when it differs from TORA); one figure only when all equal
  const dist = (planned(e) ? "Planning " : "") + (e.lda !== e.tora || e.toda !== e.tora
    ? `TORA ${ft(e.tora)}${e.toda !== e.tora ? ` · TODA ${ft(e.toda)}` : ""} · LDA ${ft(e.lda)}` : `TORA/LDA ${ft(e.tora)}`);
  // On their own line under the runway name (review, 14 Dec 2026: beside it they were cut off), with
  // the doubts about them right below
  card.addSpacer(2);
  txt(card, `${dist}${surfNote(e)} · ${windText(e)}${slope}`, 11, "", e.xwOk ? COL.text : COL.redT);
  // Doubts about the runway distances just shown, said right under them in orange (owner, 13 Dec
  // 2026, option A); the footer notes still say them too
  const doubt = rwyDoubt(e);
  if (doubt) { card.addSpacer(2); const d = txt(card, `⚠️ ${doubt}`, 10, "semi", COL.orange); d.lineLimit = 1; d.minimumScaleFactor = 0.7; }
  card.addSpacer(6);
  }

  // Bar width: what fits this device's widget (barWidth, perf/settings.js)
  const sw = (typeof Device !== "undefined" && Device.screenSize) ? Device.screenSize().width : 430;
  const pad = typeof Device !== "undefined" && Device.isPad && Device.isPad();
  const width = barWidth(sw, pad, compact);
  const cap = capOf(e) || !ctx.ev.anyUsable; // a non-qualifying runway's numbers are never green
  // alt: the other landing flap setting's result, beside this one's
  const line = (icon, name, r, len, detail, left = "", alt = null) => {
    const l = card.addStack();
    l.centerAlignContent();
    txt(l, `${icon} ${name}`, 11, "semi", COL.white);
    l.addSpacer();
    if (alt) txt(l, `${alt.name} ${pctText(alt.pct)}   `, 11, "", alt.pct <= 100 ? COL.label : COL.redT);   // grey; red when it doesn't fit or isn't known
    txt(l, pctText(r.pct), 12, "bold", pctColor(r.pct, cap));
    card.addSpacer(2);
    {
      bar(card, { ...r, capped: cap }, len, width, compact ? 8 : 10);
      card.addSpacer(compact ? 1 : 2);
      // Detail under the bar, with the runway left (or short) at the bar's right end
      const d = card.addStack();
      d.size = new Size(width, 0);
      txt(d, detail, 10, "", r.pct > 100 ? COL.redT : COL.text);
      if (left) { d.addSpacer(); txt(d, left, 10, "semi", r.pct > 100 ? COL.redT : COL.text); }
      card.addSpacer(compact ? 3 : 4);
    }
  };
  const to = e.to, sf = `× ${SAFETY_FACTOR}`;
  const rollFitsObsNot = to.rollPct <= 100 && to.obsPct > 100;
  if (!compact) {
    // Large: takeoff ground roll, takeoff over 50 ft, landing, each with its own bar
    line("🛫", `Takeoff · ground roll${to.basis === "roll" ? "" : ""}`, { roll: to.roll, total: to.roll, need: to.rollNeed, pct: to.rollPct, basis: "roll" }, e.tora,
      `Roll ${ft(to.roll)} ${sf} = ${ft(to.rollNeed)}`, leftText(e.tora, to.rollNeed));
    line("🛫", "Takeoff · over 50′", { roll: to.roll, total: to.total, need: to.obsNeed, pct: to.obsPct, basis: "obs" }, e.tora,
      `Over 50′ ${ft(to.total)} ${sf} = ${ft(to.obsNeed)}`, leftText(e.tora, to.obsNeed));
    // The other flap setting's result on the landing line, and no bar legend (owner, 23 Dec 2026: with two
    // alerts the widget was too tall for the iPhone, and iOS shrank this card's text)
    line("🛬", `Landing · 50′ · flaps ${LDG_FLAPS}%`, e.ldg, e.lda, `Roll ${ft(e.ldg.roll)} · 50′ ${ft(e.ldg.total)} ${sf} = ${ft(e.ldg.need)}`, leftText(e.lda, e.ldg.need),
      { name: `F${LDG_FLAPS === 50 ? 100 : 50}`, pct: e.ldgAlt.pct });
    if (rollFitsObsNot) {
      txt(card, "Ground roll fits, but the factored 50′ takeoff distance exceeds the runway.", 10, "semi", COL.redT);
    } else if (e.obsNote) {
      txt(card, `⚠️ ${e.obsNote}`, 10, "", COL.orangeT);
    }
    return;
  }
  // Medium: takeoff (on the planning basis) and landing, then the most important note
  // The limiting takeoff distance: over 50 ft or the ground roll, whichever takes more of TORA
  // Medium (layout C): each check with its bar, the distance it needs out of the runway distance it's
  // judged against (TORA or LDA, named), and what's left or short
  const lim = to.limit === "obs";
  const toLen = e.tora;   // both takeoff distances against TORA (PERF-002)
  line("🛫", `${lim ? "Takeoff · over 50′" : "Takeoff · ground roll"} · A/C ${AC_ON ? "on" : "off"}`, { ...to, basis: lim ? "obs" : "roll" }, toLen,
    `${lim ? `Over 50′ ${ft(to.total)}` : `Roll ${ft(to.roll)}`} ×${SAFETY_FACTOR} = ${ft(to.need)} of ${planned(e)}TORA ${ft(toLen)}`, leftText(toLen, to.need));
  // The landing tables are for 3,600 lb only: said when a lower weight is entered (owner, 26 Dec 2026, D5)
  line("🛬", `${ctx.weight < 3600 ? "LDG 3,600 lb" : "Landing"} · flaps ${LDG_FLAPS}% · ice-free · advisory`, e.ldg, e.lda,
    `From 50′ ${ft(e.ldg.total)} ×${SAFETY_FACTOR} = ${ft(e.ldg.need)} of ${planned(e)}LDA ${ft(e.lda)}`, leftText(e.lda, e.ldg.need));
  // Note line: wind first (as the large card's top row gives it), then the most important note
  const slopeM = e.slopeKnown && Math.abs(e.slope) >= 0.2 ? (e.slope > 0 ? " · uphill" : " · downhill") : "";
  const dn = dataNote();
  const wind = `${windText(e)}${surfNote(e)}${slopeM}`;
  const notes = keyNotes(ctx);
  if (!ctx.ev.anyUsable) txt(card, `⚠️ ${whyNone(ctx.ev, `${obsWarn(to) ? ` · 50′ TO ${pctText(to.obsPct)}` : ""} · ${wind}`)}`, 10, "semi", COL.redT).lineLimit = 2;   // never cut: room left by the top row
  else if (!e.xwOk) txt(card, `⚠️ ${wind} · XW > ${XW_LIMIT_KT} kt`, 10, "semi", COL.redT);
  else if (to.basis === "roll" && to.obsPct > 100) txt(card, `⚠️ Ground roll only · 50′ takeoff ${pctText(to.obsPct)}, doesn't fit · ${wind}`, 10, "semi", COL.redT);
  else if (notes.length) txt(card, `${wind} · ⚠️ ${notes.slice(0, 3).join(" · ")}${notes.length > 3 ? ` · +${notes.length - 3} more` : ""}`, 10, "semi", COL.orangeT);
  else if (ctx.ev.differs) txt(card, `${wind} · ${ctx.ev.differs.text}`, 10, "", ctx.ev.differs.warn ? COL.orangeT : COL.label);
  else txt(card, `${wind} · landing flaps ${LDG_FLAPS === 50 ? 100 : 50}%: ${pctText(e.ldgAlt.pct)}`, 10, "", COL.label);
  // On its own line, so no other note can push it out
  if (dn) txt(card, `⚠️ ${dn}`, 10, "semi", COL.orangeT);
}

// Short warnings for the small and medium widgets, most important first
// The small widget's caution line: the key notes, less what its grey line under it already says
// (owner, 21 Dec 2026: "⚠️ WX from AMA · TO 3,200 lb est." was cut off, with AMA and the weight both
// in the grey line too). Another airport's weather is named there in amber, so only the reason this
// airport's own report wasn't used stays here; "cached wx" and "wt assumed" are said there too.
// First, when the best runway is tight (a calculation at or above CAUTION_PCT): what's left on the
// tighter of takeoff and landing, and a runway with clearly more margin (owner, 21 Dec 2026, option B:
// 23 showed landing 100% with no sign that 10 ft were left, or that 17 was at 69%), e.g.
// "LDG 10′ left · 17: 69%". The large widget shows both in full.
function tightNotes(ctx) {
  const e = ctx.ev && ctx.ev.best;
  if (!e || !ctx.ev.anyUsable || !(e.worst >= CAUTION_PCT)) return [];
  const ldg = e.ldg.pct >= e.to.pct;
  const left = ldg ? leftText(e.lda, e.ldg.need) : leftText(e.tora, e.to.need);
  const a = ctx.ev.margin;
  return [left ? `${ldg ? "LDG" : "TO"} ${left}` : "", a ? `${a.id}: ${pctText(a.worst)}` : ""].filter(Boolean);
}
function smallNotes(ctx) {
  const why = ctx.ownWhy && ctx.m._source !== STATION ? `${shortId(STATION)} ${ctx.ownWhy.replace(/^\d{1,2}:\d{2}\s?[AP]M: /, "")}` : null;
  // Rain or snow with dry-runway numbers comes first, so a tight runway's notes never push it into "+N more"
  const dry = dryNote(ctx);
  // Then why the runway most into the wind was passed over, so both always show (review of #196, PERF-003)
  const first = [dry, passedOver(ctx)].filter(Boolean);
  return [...first, ...tightNotes(ctx), ...keyNotes(ctx).filter((t) => !first.includes(t))].flatMap((t) => (/^WX from /.test(t) ? (why ? [why] : []) : t === "cached wx" || t === "wt assumed" || t === "rwy data approx" ? [] : [t]));
}
// Rain, snow or other precipitation in the report used: the AFM distances are for a dry runway (owner,
// 22 Dec 2026: snow at AMA with nothing said). The numbers don't change; with WET its own note says it.
function dryNote(ctx) {
  const p = WET ? [] : precipIn(ctx.m);
  return p.length ? `${p.join("/")}: dry-rwy data` : "";
}
// The airport data itself: an old or unknown FAA cycle (D9), and runways left out because their record can't
// be used (PERF-013). Said on every size, whatever else the widget has to say (owner, 26 Dec 2026)
function dataNote() {
  const k = SITE.known;
  const old = !SITE.dataOld ? "" : k && k.source === "faa" ? (Number.isFinite(faaEffectiveMs(k.faaCycle)) ? `FAA data old (${k.faaCycle})` : "FAA data undated") : "airport data old/undated";
  return [old, SITE.rwyPartial ? "some rwy records unusable" : ""].filter(Boolean).join(" · ");
}
// ROLL mode: the runway most into the wind fits on the ground roll only, so one that fits completely was
// picked, perhaps with a tailwind: "17: 50′ doesn't fit" (large says it in full)
const passedOver = (ctx) => (ctx.ev.differs && ctx.ev.differs.short) || "";
function keyNotes(ctx) {
  const b = ctx.ev.best, n = [];
  const dry = dryNote(ctx);
  if (dry) n.push(dry);
  if (passedOver(ctx)) n.push(passedOver(ctx));
  if (b && b.obsTight && !obsWarn(b.to)) n.push(`50′ TO ${pctText(b.to.obsPct)}`);   // ROLL: the 50 ft distance is tight
  if (b && b.to.basis === "obs" && b.to.limit === "roll") n.push(`roll ${pctText(b.to.rollPct)} of TORA`);   // TORA limits, not TODA
  const de = ctx.ev.ends.filter((e) => e.distErr);
  if (de.length) n.push(`rwy ${de.map((e) => e.id).join(",")} decl. dist error`);       // rejected, never repaired
  if (b && b.declSrc === "fix") n.push("FAA data conflict");                            // shorter distance used
  if (ctx.m._source !== STATION) n.push(`WX from ${shortId(ctx.m._source)}${ctx.ownWhy ? ` (${shortId(STATION)} ${ctx.ownWhy.replace(/^\d{1,2}:\d{2}\s?[AP]M: /, "")})` : ""}`);
  if (ctx.stale) n.push("cached wx");
  if (ctx.newer) n.push("newer METAR incomplete");
  if (WT_INTERP(ctx.weight)) n.push(`TO ${ctx.weight.toLocaleString("en-US")} lb est.`);
  if (ctx.weight < 2900) n.push("2,900 lb TO table");
  if (ctx.ev.pa < 0) n.push("PA<SL: SL row");
  if (WET && b && b.paved) n.push("WET: dry data only");
  if (!rwyVerified()) n.push("rwy data approx");
  if (SITE.notCompared && SITE.notCompared.length) n.push(`${SITE.notCompared.join(",")} not evaluated`);
  else if (b && !b.slopeKnown) n.push("slope unknown");
  if (SITE.known && SITE.known.note) n.push(NIGHT && /night/.test(SITE.known.note) ? "NIGHT limits" : SITE.known.note.replace(" (use NIGHT)", ""));
  if (b && b.creditCapped) n.push("credit capped");
  if (ctx.defaultWeight) n.push("wt assumed");
  if (!AC_ON) n.push("A/C off");
  return n;
}

function marginLine(w, ctx) {
  const a = ctx.ev.margin;
  if (!a) return;
  const s = w.addStack();
  s.setPadding(6, 10, 6, 10);
  s.cornerRadius = 10;
  // ROLL mode, when no runway fits completely: this one doesn't either. Red, with its 50 ft percentage
  const only = obsWarn(a.to);
  s.backgroundColor = new Color((only ? COL.red : capOf(a) ? COL.orange : COL.green).hex, 0.12);
  s.centerAlignContent();
  txt(s, `More margin${only ? " (ground roll only)" : ""}: ${rwyName(a)}`, 12, "semi", COL.white);
  txt(s, `  ${only ? `50′ TO ${pctText(a.to.obsPct)} · ` : ""}${ft(a.tora)}${surfNote(a)} · ${windText(a)}`, 10, "", only ? COL.redT : COL.label);
  s.addSpacer();
  txt(s, `${pctText(a.to.pct)} · ${pctText(a.ldg.pct)}`, 12, "bold", only ? COL.redT : pctColor(a.worst, capOf(a)));
}

function otherEnds(w, ctx, max) {
  const all = ctx.ev.ends.filter((e) => e !== ctx.ev.best && e !== ctx.ev.margin).sort((a, b) => a.worst - b.worst);
  const others = all.slice(0, max);
  if (!others.length) return;
  const hd = w.addStack();
  txt(hd, `Other ends${all.length > others.length ? ` (+${all.length - others.length} more)` : ""}`, 10, "", COL.label);
  hd.addSpacer();
  const marks = [];
  if (others.some((e) => e.surf === "grass")) marks.push("🌱 grass");
  if (others.some((e) => e.surf === "unknown")) marks.push("? surface unknown");
  if (ROLL_ONLY && others.some((e) => e.to.basis === "obs")) marks.push("ᵒ over 50′");
  const legend = marks.length ? `  (${marks.join(", ")})` : "";
  txt(hd, `TO · LDG${legend}`, 10, "", COL.label);
  for (const e of others) {
    w.addSpacer(2);
    const r = w.addStack();
    const lenNote = e.lda !== e.tora ? ` (${planned(e)}LDA ${ft(e.lda)})` : "";
    txt(r, `${rwyTagged(e)} · ${ft(e.tora)}${lenNote}`, 11, "", COL.text);
    r.addSpacer();
    const lim = !e.twOk ? ` TW>${TW_LIMIT_KT}` : !e.xwOk ? ` XW>${XW_LIMIT_KT}` : "";
    txt(r, windText(e) + lim + "   ", 10, "", !e.xwOk || !e.twOk ? COL.redT : e.w.tw > 0 ? COL.orangeT : COL.label);
    if (e.noData) { txt(r, "N/A · no POH data", 11, "semi", COL.label); continue; }
    if (e.invalid) { txt(r, e.distErr ? "decl. dist error" : "calc error", 11, "semi", COL.redT); continue; }
    const capE = capOf(e) || !e.xwOk || !e.twOk || e.wetRef;   // outside a limit: never green
    txt(r, pctText(e.to.pct) + (obsWarn(e.to) ? "⚠️" : e.to.basis === "obs" && ROLL_ONLY ? "ᵒ" : ""), 11, "semi",
      obsWarn(e.to) ? COL.redT : pctColor(e.to.pct, capE));
    txt(r, " · ", 11, "", COL.label);
    txt(r, pctText(e.ldg.pct), 11, "semi", pctColor(e.ldg.pct, capE));
  }
}

function footer(w, ctx) {
  const notes = [];
  if (ctx.weightNote) notes.push(ctx.weightNote);
  notes.push(...ctx.ev.flags);
  const b = ctx.ev.best;
  // An assumed weight is said once, in the weight box ("Wt (asm)"; owner, 21 Dec 2026)
  if (ctx.newer) notes.unshift(`newer ${shortId(ctx.newer._source || ctx.m._source)} METAR ${clock(ctx.newer)} incomplete: ${clock(ctx.m)} used`);
  // Another airport's weather (named in the header): why this airport's own wasn't used
  if (ctx.ownWhy && ctx.m._source !== STATION) notes.unshift(`${shortId(STATION)} ${/^no /.test(ctx.ownWhy) ? `METAR: ${ctx.ownWhy}` : `METAR ${ctx.ownWhy}`}`);
  if (WT_INTERP(ctx.weight)) {
    const r = b && b.toRef;
    // Owner, 15 Dec 2026: short ("TO 3,200 lb est. · TO 3,600 lb @ 56%"); interpolated, not AFM
    notes.unshift(`TO ${ctx.weight.toLocaleString("en-US")} lb est.` +
      (r && Number.isFinite(r.pct) ? ` · TO 3,600 lb @ ${pctText(r.pct)}` : ""));
  }
  if (dryNote(ctx)) notes.unshift(`${precipIn(ctx.m).join("/")} reported: distances are for a dry runway`);
  if (WET) notes.push(b && b.paved ? "DRY DATA ONLY — WET PERFORMANCE UNKNOWN" : "WET grass");
  if (ctx.stale) notes.push("cached wx");
  if (SITE.known && SITE.known.note) notes.push(NIGHT && /night/.test(SITE.known.note) ? "NIGHT limits applied" : SITE.known.note);
  // Whether the runway data is approximate or unchecked (and an FAA declared-distance conflict) is said
  // once, on the grey line below (rwyNote; owner, 16 Dec 2026), not as an alert
  if (dataNote()) notes.unshift(dataNote());
  if (rwyVerified() && b && !b.slopeKnown) notes.push("slope unknown (level used)");
  if (SITE.notCompared && SITE.notCompared.length) {
    const nh = SITE.noHdg || [], mag = SITE.notCompared.filter((x) => !nh.includes(x));
    if (mag.length) notes.push(`rwy ${mag.join(", ")} not evaluated (magnetic heading only)`);
    if (nh.length) notes.push(`rwy ${nh.join(", ")} not evaluated (no heading in FAA data)`);
  }
  // FAA data: where the best end's declared distances come from (owner's rules, 9 Dec 2026)
  // Published: nothing to caution about, so not listed (owner, 15 Dec 2026)
  // Declared distances not (fully) published: not listed (owner, 16 Dec 2026); a conflict is said under the distances
  if (ctx.ev.best && ctx.ev.best.hdgApprox) notes.push("rwy heading approx (from runway number, ±5° assumed)");
  if (ctx.ev.ends.some((e) => e.w.rangeBad)) notes.push("wind range unreadable: any direction assumed");
  if (SITE.elevApprox) notes.push(`field elev ≈${ft(ctx.elevFt)} (ground)`);
  // Owner, 15 Dec 2026 (layout as TDW NOTAM's bottom): full-width lines, each warning on its own
  // amber line (most important first, at most MAX_LINES; the last one starts with the count of the
  // rest, so none is lost), then one grey line of assumptions
  const f = w.addStack();
  f.layoutVertically();
  f.spacing = 1;
  const MAX_LINES = 3;
  const lines = notes.length > MAX_LINES
    ? [...notes.slice(0, MAX_LINES - 1), `+${notes.length - MAX_LINES + 1} more · ${notes[MAX_LINES - 1]}`] : notes;
  for (const t of lines) {
    // Set in a little from the left edge (owner, 15 Dec 2026)
    const row = f.addStack();
    row.addSpacer(6);
    const nt = txt(row, `⚠️ ${t}`, 10, "", COL.orangeT);
    nt.lineLimit = 2;   // wraps rather than cut off
  }
  // Assumptions; the landing tables' weight beside them (owner: "after TO 50′"), lined up under the
  // alerts' ⚠️ (owner, 15 Dec 2026); the time zone is in the header
  // Centered, 9 pt grey, each point starting with a capital, like the other large widgets' bottom
  // lines (owner, 16 Dec 2026)
  // Bottom line: the same distance from the bottom edge in the four large widgets (14 pt) and 4 pt clear of the line above (owner, 21 Dec 2026)
  f.addSpacer(4);
  const ar = f.addStack();
  ar.addSpacer();
  // Both takeoff distances have their own bar above, so the default basis isn't named; ROLL (takeoff
  // judged on the ground roll only) changes the colors and ranking, so it stays said (owner, 15 Dec 2026)
  const cap = (t) => t.replace(/^./, (c) => c.toUpperCase());
  // Pressure altitude: what the AFM tables are entered with (with the temperature), for checking the
  // numbers against the book; here, not in a box (owner, 21 Dec 2026: the box row had no room for
  // the flight category's ceiling and visibility)
  const pa = Number.isFinite(ctx.ev.pa) ? `PA ${ft(ctx.ev.pa)} · ` : "";
  const line = `${pa}${rwyNote() ? `${cap(rwyNote())} · ` : ""}${ROLL_ONLY ? "TO judged on roll · " : ""}${ctx.weight < 3600 ? "LDG 3,600 lb · " : ""}A/C ${AC_ON ? "on" : "off"} · Advisory only`;   // ×1.25 is on every bar's line (owner, 16 Dec 2026)
  const as = txt(ar, line, 9, "", COL.label);
  // One line, shrinking a little if needed (owner, 23 Dec 2026: with a weight entered "Advisory only"
  // dropped to a second line, squeezing the card above); only a much longer one may wrap
  as.lineLimit = [...line].length > 85 ? 2 : 1;
  as.centerAlignText();
  ar.addSpacer();
}

function build(ctx) {
  const size = widgetSize();
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [COL.bg1, COL.bg2];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);
  w.url = `https://aviationweather.gov/data/metar/?ids=${ctx.m._source}`;

  if (ctx.block) { // over max gross or outside the POH tables: no numbers
    header(w, ctx, size);
    w.addSpacer(8);
    txt(w, ctx.block, size === "small" ? 13 : 15, "heavy", COL.redT);
    w.addSpacer(4);
    txt(w, ctx.blockWhy, 10, "", COL.text);
    w.addSpacer();
    txt(w, "Advisory only · normal, ice-free AFM data · use the AFM and official airport data", 9, "", COL.label);
    return w;
  }
  if (!ctx.ev.best) {
    header(w, ctx, size);
    w.addSpacer(8);
    const nd = ctx.ev.ends.length && ctx.ev.ends.every((e) => e.noData);
    txt(w, ctx.ev.allInvalid ? (ctx.ev.ends.some((e) => e.distErr) ? `DECLARED DISTANCE ERROR · no valid runway distances for ${LABEL}` : `CALCULATION ERROR · no valid performance numbers for ${LABEL}`)
      : nd ? `NO AFM DATA · ${LABEL} runways are dirt, gravel or unknown surface` : SITE_TIMED_OUT || OFFLINE_SLOW ? `Airport data for ${LABEL} not loaded in time${SITE_TIMED_OUT ? "" : " (iCloud)"}: try again` : `No runway data for ${LABEL}`, 13, "semi", ctx.ev.allInvalid ? COL.redT : COL.orangeT);
    if (dataNote()) { w.addSpacer(4); txt(w, `⚠️ ${dataNote()}`, 10, "semi", COL.orangeT); }
    w.addSpacer();
    txt(w, "Advisory only · normal, ice-free AFM data · use the AFM and official airport data", 9, "", COL.label);
    return w;
  }

  if (size === "small") {
    const e = ctx.ev.best, sn = smallNotes(ctx);   // worked out once
    header(w, ctx, size);
    w.addSpacer(4);
    txt(w, `Rwy ${rwyTagged(e)}`, 20, "heavy", COL.white);
    txt(w, windText(e) + surfNote(e), 10, "", e.xwOk ? COL.label : COL.redT);
    w.addSpacer(6);
    const row = (name, r) => {
      const s = w.addStack();
      txt(s, name, 12, "semi", COL.text);
      s.addSpacer();
      txt(s, pctText(r.pct), 14, "bold", pctColor(r.pct, capOf(e) || !ctx.ev.anyUsable));
    };
    row("🛫 Takeoff", e.to);
    w.addSpacer(2);
    row(`🛬 Landing F${LDG_FLAPS}`, e.ldg);
    if (!ctx.ev.anyUsable) {
      w.addSpacer(3);
      const t = txt(w, `⚠️ ${whyNone(ctx.ev, obsWarn(e.to) ? ` · 50′ TO ${pctText(e.to.obsPct)}` : "")}`, 10, "semi", COL.redT);
      t.lineLimit = 2;
    } else if (obsWarn(e.to)) {
      w.addSpacer(3);
      txt(w, `⚠️ Ground roll only · 50′ TO ${pctText(e.to.obsPct)}`, 10, "semi", COL.redT);
    } else if (sn.length) {
      w.addSpacer(3);
      const kn = sn;
      txt(w, `⚠️ ${kn.slice(0, 2).join(" · ")}${kn.length > 2 ? ` · +${kn.length - 2} more` : ""}`, 10, "semi", COL.orangeT);
    }
    w.addSpacer();
    // Over an hour old: ⚠️ and amber here too; another airport's: its distance (owner, 26 Dec 2026, D1 and D6)
    const other = ctx.m._source !== STATION;
    const wx = `${ctx.old && !ctx.stale ? "⚠️ " : ""}${other ? shortId(ctx.m._source) + " " : ""}${clock(ctx.m)} (${ageText(ctx.m)}${other ? `, ${wxNm()}` : ""}) · `;
    // The weight is left out of the grey line when the caution line above already gives it
    const shownNotes = ctx.ev.anyUsable && !obsWarn(e.to) ? sn.slice(0, 2) : [];
    const wtSaid = shownNotes.some((t) => /\d lb est\.$/.test(t));
    // Weather source and age, then the assumptions: weight (assumed or entered), A/C, takeoff
    // basis, margin. Two lines allowed so the end is never cut off
    // "A⁠/⁠C" with word joiners, so the line never breaks inside it (it had wrapped as "A/" and "C on")
    // The landing numbers are for 3,600 lb whatever lower weight is entered (D5)
    // Old or partly unusable airport data first: this line is there whatever the caution line says
    const dn = dataNote();
    const line = `${dn ? `⚠️ ${dn} · ` : ""}${ctx.stale ? "⚠️ cached · " : ""}${wx}${wtSaid ? "" : `${ctx.weight.toLocaleString("en-US")} lb${ctx.defaultWeight ? " asm" : ""} · `}${ctx.weight < 3600 ? "LDG 3,600 lb · " : ""}A\u2060/\u2060C ${AC_ON ? "on" : "off"} · ${ROLL_ONLY ? "ROLL" : "TO 50′"} · × ${SAFETY_FACTOR} · ice-free`;
    const bl = txt(w, line, 9, "", ctx.weight > 3600 || ctx.stale || ctx.old || other || dn ? COL.orangeT : COL.label);
    bl.lineLimit = [...line].length > 80 ? 3 : 2;   // the longest (backup and a lower weight) may take a third
    return w;
  }

  header(w, ctx, size);
  w.addSpacer(8);
  if (size === "large") {
    chips(w, ctx);
    w.addSpacer(8);
  }
  bestCard(w, ctx, size === "medium");
  if (size === "large") {
    if (ctx.ev.differs) {
      w.addSpacer(5);
      txt(w, `ⓘ ${ctx.ev.differs.text}`, 10, "", ctx.ev.differs.warn ? COL.orangeT : COL.label);
    }
    w.addSpacer(7);
    marginLine(w, ctx);
    if (ctx.ev.margin) w.addSpacer(7);
    otherEnds(w, ctx, Math.max(1, (ctx.ev.margin ? 1 : 2) - (ctx.ev.differs ? 1 : 0)));   // one row less: room for the bar legend
    w.addSpacer();
    footer(w, ctx);
  } else {
    w.addSpacer();
  }
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = COL.bg1;
  txt(w, `✈️ SR22T · ${LABEL}`, 12, "bold", COL.label);
  w.addSpacer(8);
  const t = txt(w, `⚠️ ${msg}`, 12, "", COL.orangeT);
  t.lineLimit = /3 letters = /.test(msg) ? 6 : 4;   // the hint is longer (S204-D8)
  w.addSpacer();
  txt(w, "Advisory only · normal, ice-free AFM data · use the AFM and official airport data", 9, "", COL.label);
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
// Whole run on a time budget (as TDW TAF): every request checks the time left, each step stops
// waiting when its share is used up, and the locks keep a late answer from changing the airport,
// backup or saved weather once the widget has moved on. (Scriptable can't cancel a request.)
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
let RUN_DONE = false;   // weather final: a late answer saves nothing
// Parameter problems are checked before anything is downloaded
const PARAM_ISSUE = (() => {
  if (PARAM_BAD) return `"${PARAM_BAD}" isn't understood. Use e.g. "KAPA 3200 WET".`;
  if (WEIGHT_BAD) return `weight "${WEIGHT_BAD}" isn't valid. Enter one weight in pounds, e.g. "3200".`;
  const ft = PARAM_TOKENS.filter((t) => /^\d{2,5}FT$/.test(t));
  if (new Set(ft.map((t) => parseInt(t, 10))).size > 1) return "two different field elevations.";
  if (elevOverrideFt() !== null && elevOverrideFt() > 15000) return "field elevation over 15,000 ft.";
  const codes = PARAM_TOKENS.filter((c) => !RESERVED_WORDS.includes(c) && c !== "NIGHT" && !/FT$/.test(c) && !/^\d+(LB|LBS)?$/.test(c) && /^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(c));
  if (NEAREST && codes.length) return "NEAREST and an airport code.";
  if (codes.length > 2) return "more than two airport codes.";
  return null;
})();
let widget;
try {
  if (PARAM_ISSUE) throw new Error(`Parameter: ${PARAM_ISSUE}`);
  NET_OK = () => remainingS() > 4;
  NET_TIMEOUT = () => Math.max(2, Math.min(8, remainingS() - 2));
  await withTimeout(resolveNearest(false), Math.max(1, Math.min(10, remainingS() - 14))).catch((e) => {
    console.log(`Nearest: ${e}`);
    if (NEAREST && !STATION_LOCKED) LABEL = "TDW (location timed out)";
  });
  STATION_LOCKED = true;
  timeStep("nearest");
  await withTimeout(loadSite(), Math.max(1, remainingS() - 10)).catch((e) => { console.log(`Airport: ${e}`); SITE_TIMED_OUT = true; });
  SITE_LOCKED = true;
  if (remainingS() > 8) await withTimeout(fillBackup(false), Math.max(1, remainingS() - 7)).catch((e) => console.log(`Backup: ${e}`));
  BACKUP_LOCKED = true;
  timeStep("airport");
  // Weather: live if it answers in time, else the saved report (time is kept for drawing)
  const met = await withTimeout(fetchMetar(), Math.max(1, remainingS() - 2)).catch((e) => { console.log(`METAR: ${e}`); return cachedMetar(); });
  RUN_DONE = true;
  timeStep("METAR");
  const asked = Object.keys(ANSWERED).length > 0;
  if (!met && CUSTOM && SITE.lat === null) {
    // Not found anywhere, so there's no position to find nearby weather from.
    throw new Error(OFFLINE_DATA
      ? `${LABEL} isn't in the airport data${notFoundHint()}. Check the code (or try its 4-letter code), or add weather and elevation, e.g. "${shortId(STATION)} KAMA 3585FT".`
      : `${LABEL} isn't in the online airport data${notFoundHint()}. Run the Airport Directory script once to add offline airport data.`);
  }
  // Why no request was answered: the first failure that wasn't a lost connection or timeout says more
  const fails = Object.values(WX_FAIL), why = ["rate", "http", "bad"].find((f) => fails.includes(f));
  if (!met) throw new Error(!asked ? (why === "rate" ? "Weather service busy (too many requests). Try again in a minute."
      : why === "http" ? `Weather service error${WX_HTTP ? ` (HTTP ${WX_HTTP})` : ""}. Try again later.`
      : why === "bad" ? "Weather service sent an unreadable reply."
      : remainingS() <= 4 ? "Ran out of time before the weather service answered (slow connection)."
      : "Weather service not reachable (no connection).")
    : !Object.keys(RECENT).length ? `No recent METAR for ${LABEL}${BACKUP_STATION ? ` or ${shortId(BACKUP_STATION)}` : ""}. Add a backup airport, e.g. "${shortId(STATION)} KCDS".`
    : `No usable weather for ${LABEL}${BACKUP_STATION ? ` or ${shortId(BACKUP_STATION)}` : ""} (missing or invalid temperature, altimeter or wind). Add a backup airport, e.g. "${shortId(STATION)} KCDS".`);
  useMetarElevation(met.m); // known airports keep their exact elevation (or your FT override)
  const elevFt = SITE.elevFt;
  if (elevFt === null || elevFt === undefined || !(elevFt >= -1500 && elevFt <= 15000)) {
    throw new Error(`No usable field elevation for ${LABEL}${SITE.elevWhy ? ": " + SITE.elevWhy : ""}. Add it to Parameter, e.g. "${shortId(STATION)} 2100FT".`);
  }
  const magVar = SITE.magVarEast ?? 0;
  // Distance to the weather station when it's another airport (shown in the footer only; it never
  // makes backup weather acceptable). Unknown when either position is missing or invalid.
  const src = met.m._source !== STATION;
  const okPos = (la, lo) => num(la) !== null && num(lo) !== null && Math.abs(num(la)) <= 90 && Math.abs(num(lo)) <= 180 && !(num(la) === 0 && num(lo) === 0);
  WX_NM = src && okPos(met.m.lat, met.m.lon) && okPos(SITE.lat, SITE.lon)
    ? distNm({ lat: num(SITE.lat), lon: num(SITE.lon) }, { lat: num(met.m.lat), lon: num(met.m.lon) }) : null;
  // Never green with backup weather (any distance: it's an estimate for this airport), cached
  // weather, a newer report from the station used skipped as incomplete, a report over an hour old, or
  // rain or snow. The age is judged once, so the colors and the warning always agree
  const old = reportOld(met.m);
  CAP_ALL = wxCaution(met, old);
  const raw = WEIGHT_PARAM || DEFAULT_WEIGHT_LB;
  WEIGHT_USED = raw;
  const weightNote = "";   // weight notes are in the flags and footer
  const ev = evaluate(met.m, elevFt, magVar, raw);
  // Aircraft limitations first (AFM Section 2), each checked on its own; then the table range
  // (a data boundary, not a limitation)
  let block = null, blockWhy = "";
  const t0 = num(met.m.temp);
  if (raw > MAX_TAKEOFF_WEIGHT_LB) { block = "OVER MAX TAKEOFF WEIGHT"; blockWhy = `${raw.toLocaleString("en-US")} lb · AFM limit 3,600 lb (2-10) · no performance numbers`; }
  else if (elevFt > MAX_AIRPORT_ELEV_FT) { block = "ABOVE MAX AIRPORT ELEVATION"; blockWhy = `${LABEL} ${ft(elevFt)} MSL · AFM limit 10,000 ft (2-16) · no performance numbers`; }
  else if (t0 !== null && t0 < MIN_TAKEOFF_TEMP_C) { block = "BELOW MIN TAKEOFF TEMP"; blockWhy = `${t0}°C · AFM limit −40°C (2-16) · no performance numbers`; }
  else if (SITE.magVarUnknown && !((num(met.m.wspd) ?? 1) === 0 && !(num(met.m.wgst) > 0))) {
    // Runway headings are magnetic, the wind true, and the difference here is unknown:
    // no headwind, tailwind or crosswind can be trusted (calm wind is the exception)
    block = "RUNWAY WIND UNKNOWN"; blockWhy = `Magnetic variation unknown for ${LABEL}: its runway headings can't be compared with the wind`;
  } else if (ev.outside) { block = "OUTSIDE AFM TABLES"; blockWhy = `Press alt ${ft(ev.pa)} · ${Math.round(ev.t)}°C · tables cover SL–10,000 ft press alt, up to 50°C (table range, not a limitation) · no numbers`; }
  widget = build({ m: met.m, old, stale: met.stale, newer: met.newer || null, ownWhy: met.ownWhy || null, ev, weight: raw, weightNote, elevFt, block, blockWhy, defaultWeight: !WEIGHT_PARAM });
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget(e.message || "No data");
}

timeStep("calc+draw");
logTiming("TDW Perf");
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
