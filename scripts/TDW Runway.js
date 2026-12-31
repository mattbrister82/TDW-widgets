// Generated from src/widgets/runway.js by src/build.mjs. Edit the files in src/, then run: node src/build.mjs
// TDW Runway — Home Screen widget for Scriptable (small or medium)
// Wind alignment only: which runway end lines up best with the reported wind. It does not
// show runway availability (NOTAMs), aircraft performance or approval for flight.
// Small: the best-aligned runway end and the next one. Medium: the two best runways, both ends.
// Paved runways are preferred: an unpaved one is never highlighted while a paved one exists
// (AVOID_UNPAVED), but the widget says when an unpaved one lines up clearly better.
// Green ⭐ = best alignment with reliable inputs. Amber ⚠️ = best alignment, but with a reason to
// check: backup, cached or old weather, approximate runway headings (±5°, worked as a range),
// an unreadable wind range, old runway data, a saved or fallback location, unknown surface,
// or a possible tailwind. The reasons are listed on the bottom line.
// Weather: the latest METAR from aviationweather.gov (wind is TRUE; runway headings are
// magnetic, so the local variation is needed: without it no runway is ranked). Backup weather
// comes from the nearest reporting airport within 60 nm when the airport has none.
// Saved copies: weather up to 3 h (marked cached), airport records 30 days (older ones marked).
// NEAREST: the nearest airport that REPORTS WEATHER (a current METAR with wind), not necessarily
// the nearest airport; TDW when within 3 nm. (TDW NOTAM's NEAREST is the nearest airport.)
// Airport Directory data over a year old, or undated, is marked; so are partly unreadable records.
// Wind components are in knots.
// Refresh: asks iOS for every 10 minutes; iOS decides when it actually refreshes.
// Tradewind (KTDW) by default; any airport via the widget's Parameter field.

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
const MAX_AGE_MINUTES = 90;    // older reports count as "not reporting"
const MAX_CACHE_HOURS = 3;     // when offline, don't show a saved report older than this
// With gusts, also show the gust crosswind (e.g. "XW 4R G7"). false hides it only when it's under
// 5 kt above the sustained crosswind; a gust tailwind always shows, and the warnings and amber
// highlighting never depend on this setting.
const SHOW_GUSTS = true;
// Density altitude, from the METAR temperature and altimeter setting.
const DA_ALERT_FT = 6000;     // DA shows in orange at or above this
const REFRESH_MINUTES = 10;
// Size shown when you run the script inside the Scriptable app: "small" or "medium".
// On the Home Screen the widget picks its layout from the size you chose.
const PREVIEW_SIZE = "small";
// Whole run (location, airport, backup, METAR): new requests stop after this, so there's
// always time to show what was found or a clear error (Scriptable ends widget runs at ~30 s)
const RUN_BUDGET_S = 24;
const T_START = Date.now();
// Seconds left in this run's budget. The widget sets RUN_BUDGET_S and T_START before this.
const remainingS = () => RUN_BUDGET_S - (Date.now() - T_START) / 1000;
const reqTimeout = () => Math.max(2, Math.min(8, remainingS() - 2));
// Stops waiting after s seconds (the request itself can't be cancelled in Scriptable: it may still
// finish later, which RUN_DONE and the locks keep from changing anything). The timer is stopped as
// soon as the work finishes, either way.
// Stops waiting after s seconds. It does not cancel the work itself (Scriptable can't cancel a
// request: it may still finish later). The timer is stopped as soon as the work finishes, either way.
const withTimeout = (p, s) => {
  let tm = null;
  return Promise.race([p, new Promise((_, rej) => { tm = Timer.schedule(Math.max(500, s * 1000), false, () => rej(new Error("timeout"))); })])
    .finally(() => { try { if (tm && tm.invalidate) tm.invalidate(); } catch (e) { /* already fired */ } });
};
let RUN_DONE = false;   // set once the widget's weather is final: a late answer saves nothing
// Errors meant for the widget face (not a script fault)
// SITE_TIMED_OUT (core/airport.js): the airport lookup ran out of time (said so on the widget)
const userErr = (msg) => Object.assign(new Error(msg), { user: true });

// Parameter problems are shown, never quietly guessed around: two different elevations,
// an elevation out of range, NEAREST together with an airport code, more than two codes,
// or a word this widget doesn't know. Plain numbers (a weight for TDW Perf) and the
// TDW Perf options are allowed, so one Parameter can be shared.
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

// ---------- Colors ----------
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

// ---------- Data ----------
// Returns a usable METAR for one station, or null if it isn't reporting.
// Only reports that name this station count; of those, the newest with a real report time
// (none, unreadable or in the future = not usable). Wind is checked separately (windCheck).
// Returns { m, answered, fail }: answered = the weather service replied (so "no report" is real,
// not a timeout, no connection or no time left to ask). fail = why it didn't: "rate" (too many
// requests, HTTP 429), "http" (another server error), "bad" (unreadable reply), "timeout", "net",
// or "time" (no time left to ask). The request (core/net.js) asks for this airport and its backup
// together; fresh = a separate request (the early second try below).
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
async function loadStation(id, fresh = false) {
  if (!id) return { m: null, answered: false, fail: null };
  if (remainingS() < 3) return { m: null, answered: false, fail: "time" };
  try {
    const r = await awcStations("metar", id, id === STATION ? BACKUP_STATION : null, fresh);
    if (r.fail) return { m: null, answered: false, fail: r.fail };
    const mine = r.list.filter((m) => m && typeof m === "object" && String(m.icaoId || "").toUpperCase() === id && usableAge(m, MAX_AGE_MINUTES))
      .sort((a, b) => reportAgeMin(a) - reportAgeMin(b));
    if (!mine.length) return { m: null, answered: true, fail: null };
    // A copy: the same answer may serve both stations this run
    const m = { ...mine[0], _source: id };
    return { m, answered: true, fail: null };
  } catch (e) {
    return { m: null, answered: false, fail: "bad" };
  }
}
// How usable a report's wind is: 3 = complete (direction, VRB or calm), 2 = speed but no
// direction, 1 = wind missing or invalid, 0 = no report
function windQuality(m) {
  if (!m) return 0;
  const w = windCheck(m);
  if (w.bad || w.none) return 1;
  return w.spd > 0 && w.dir === null ? 2 : 3;
}

async function fetchMetar() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(),
    CUSTOM ? `runway-${STATION}-cache.json` : "tdw-runway-cache.json");

  // Order: a complete live report (airport, then backup); a saved complete report; a live
  // report with speed but no direction; a live report with missing or invalid wind (shown as
  // such). Only complete reports are saved, so a bad one never replaces a good saved copy.
  // A backup already known (typed in, or picked earlier) is asked at the same time when this
  // airport hasn't answered within 3 s, so a slow connection doesn't spend the budget twice in a
  // row; a complete report from this airport is always preferred. Each request waits on its own,
  // so a backup that times out never loses this airport's report.
  const ownP = loadStation(STATION);
  let qt = null;
  const quick = await Promise.race([ownP, new Promise((res) => { qt = Timer.schedule(3000, false, () => res(null)); })]);
  try { if (qt && qt.invalidate) qt.invalidate(); } catch (e) { /* already fired */ }
  const early = quick === null && BACKUP_STATION ? loadStation(BACKUP_STATION, true) : null;   // started now, used only if needed
  const ownR = await ownP;
  const own = ownR.m;
  let answered = ownR.answered;
  const fails = [ownR.fail];
  let bk = null;
  // No backup typed in: only now (the airport's own report isn't enough) is one looked up
  if (windQuality(own) < 3 && !BACKUP_STATION && CUSTOM && !NEAREST && !SITE_TIMED_OUT && remainingS() > 8) {   // (airport lookup stays locked)
    await withTimeout(fillBackup(false), Math.max(1, remainingS() - 6)).catch((e) => console.log(`Backup: ${e}`));
    BACKUP_LOCKED = true;                // a backup lookup finishing later changes nothing
  }
  if (windQuality(own) < 3 && BACKUP_STATION) {
    const r = await withTimeout(early || loadStation(BACKUP_STATION), Math.max(1, remainingS() - 1))
      .catch(() => ({ m: null, answered: false, fail: "timeout" }));
    bk = r.m && r.m._source === BACKUP_STATION ? r.m : null;
    answered = answered || r.answered;
    fails.push(r.fail);
    // An automatic backup that answered with no current report at all: forgotten at once.
    // One whose report has unusable wind: forgotten after 3 runs in a row. Either way the next run
    // looks for another. A timeout, no connection, a busy or broken weather service, or no time
    // left never counts against it.
    if (r.answered && BACKUP_AUTO && AUTO_BACKUP.metar && !RUN_DONE) {
      try {
        const f = AUTO_BACKUP.metar, saved = readJson(fm, f);
        const strikes = !bk ? 3 : windQuality(bk) < 3 ? (num(saved && saved.strikes) ?? 0) + 1 : 0;
        if (strikes >= 3) { if (fm.fileExists(f)) fm.remove(f); }
        else if (saved && (num(saved.strikes) ?? 0) !== strikes) { writeJson(fm, f, { ...saved, strikes }); }
      } catch (e) { /* next time */ }
    }
  }
  const full = [own, bk].find((m) => windQuality(m) === 3);
  if (full) {
    const rc = rangeChecked(full);
    if (!(rc && (rc.bad || rc.odd)) && !RUN_DONE) writeJson(fm, cache, full);   // reduced-quality range: shown, not saved
    // The backup's complete report used because this airport's own has incomplete wind (review of
    // #153: that reason was only said beside a saved report): its time and what's missing go with
    // "WX from ...". The wind shown and compared is the backup's alone, never mixed with it.
    const ownInc = full !== own && own && windQuality(own) < 3 ? own : null;
    return { metar: full, stale: false, ownInc };
  }
  const partial = [own, bk].find((m) => windQuality(m) === 2) || [own, bk].find((m) => windQuality(m) === 1);
  // Saved report: only from this airport or its current backup, complete wind, recent
  const cached = readJson(fm, cache);
  if (cached && [STATION, BACKUP_STATION].includes(cached._source) && String(cached.icaoId || "").toUpperCase() === cached._source &&
      windQuality(cached) === 3 && !(rangeChecked(cached) && (rangeChecked(cached).bad || rangeChecked(cached).odd)) &&
      usableAge(cached, MAX_CACHE_HOURS * 60)) {
    // A newer live report with incomplete wind is never hidden: it's named on the widget (its time and
    // what's missing, and its wind or gust when stronger than the saved report's), and the saved
    // report is used whole, never mixed with it
    const newer = partial && reportAgeMin(partial) < reportAgeMin(cached) ? partial : null;
    return { metar: cached, stale: true, newer };
  }
  if (partial) return { metar: partial, stale: false };       // shown as "direction not reported" / invalid
  // The weather service answered with nothing usable, or couldn't be reached (and why)
  const why = fails.find((f) => f && f !== "time") || fails.find(Boolean);
  throw userErr(answered ? `No current METAR from ${shortId(STATION)}${BACKUP_STATION ? ` or ${shortId(BACKUP_STATION)}` : ""}${notFoundHint()}`
    : why === "rate" ? "Weather service is limiting requests (too many). Try again in a few minutes"
    : why === "http" ? "Weather service error. Try again later"
    : why === "bad" ? "Weather service sent an unreadable reply"
    : why === "timeout" || why === "time" ? "Weather service didn't answer in time (slow connection)"
    : "Weather service not reachable (no connection)");
}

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

// "180T@15G25": METAR wind direction is TRUE. Missing direction: "dir?"; invalid wind: "Wind ?"
function windText(m) {
  const w = windCheck(m);
  if (w.none) return "Wind —";
  if (w.bad) return "Wind ?";
  if (w.spd === 0) return "Calm";
  const dir = w.dir === "VRB" ? "VRB" : w.dir === null ? "dir?" : `${String(w.dir).padStart(3, "0")}T`;
  return `${dir}@${w.spd}${w.gst ? `G${w.gst}` : ""}kt`;
}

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
// A short age from whole minutes: "12m", "1h", "1h 5m" (owner, 19 Dec 2026: was "1h5")
const ageShort = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);

// ---------- Widget ----------
function widgetSize() {
  const fam = config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE;
  return ["medium", "large", "extraLarge"].includes(fam) ? "medium" : "small";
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
// The runways (both ends, "17/35"), paved first, for the small widget
const calmPairs = () => {
  const out = [];
  for (let i = 0; i + 1 < SITE.runways.length; i += 2) out.push({ id: `${SITE.runways[i].id}/${SITE.runways[i + 1].id}`, surf: SITE.runways[i].surf, calm: true });
  return out.sort(pavedFirst);
};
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

function buildWidget(metar, stale, newer = null, ownInc = null) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [C.bgTop, C.bgBottom];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.url = `https://aviationweather.gov/data/metar/?ids=${metar._source || STATION}`;
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);

  // Header
  const head = w.addStack();
  head.centerAlignContent();
  const usingBackup = metar._source && metar._source !== STATION;
  const title = head.addText(usingBackup ? `🛬 ${LABEL}·${shortId(metar._source)}` : `🛬 ${LABEL}`);
  title.font = Font.boldSystemFont(10);
  title.textColor = usingBackup ? C.warn : C.white;   // bright white (owner, 17 Dec 2026: every widget's title bright white, every METAR time line the same 82% white)
  title.lineLimit = 1;
  title.minimumScaleFactor = 0.6;   // long codes and backup names shrink rather than get cut
  head.addSpacer();
  const rq = rangeChecked(metar);
  // Wind in kt. Small: without the "kt" (like the HW/XW figures), and allowed to shrink further, so the
  // gust at the end is never cut off ("350T@16G2…")
  const small = widgetSize() !== "medium";
  const wTxt = small ? windText(metar).replace(/kt$/, "") : windText(metar);
  const wind = head.addText(`🧭 ${wTxt}${rq && !rq.bad ? rangeText(metar) : rq ? " V?" : ""}`);
  wind.font = Font.semiboldSystemFont(10);
  wind.textColor = C.text;
  wind.lineLimit = 1;
  wind.minimumScaleFactor = small ? 0.5 : 0.7;

  w.addSpacer(7);

  const ranked = rankRunways(metar);
  const list = ranked.list;
  const usingBk = !!(metar._source && metar._source !== STATION);
  const reasons = cautionReasons(metar, stale, ranked, newer, ownInc);
  BEST_CAUTION = reasons.length > 0;
  if (ranked.mode === "nowind" || ranked.mode === "norwy" || ranked.mode === "badwind") {
    const t = w.addText(ranked.msg);
    t.font = Font.semiboldSystemFont(12);
    t.textColor = C.warn;
    t.lineLimit = 2;
  } else if (ranked.mode === "calm" && SITE.runways.length >= 2) {
    // Calm (owner, 14 Dec 2026): the runways listed, none suggested; medium says so above them
    if (widgetSize() === "medium") {
      const t = w.addText("Calm · no wind preference");
      t.font = Font.semiboldSystemFont(12); t.textColor = C.white; t.lineLimit = 1; t.minimumScaleFactor = 0.8;
      w.addSpacer(4);
      addGrid(w, calmList(), 2, true, true);
    } else {
      const ps = calmPairs();
      addRow(w, ps[0], false);
      if (ps[1]) { w.addSpacer(6); addRow(w, ps[1], false); }
    }
  } else if (ranked.mode !== "wind") {
    // Calm, variable, direction missing or variation unknown: no runway is ranked. Where the
    // wind could come from any direction, crosswind/tailwind could be up to the full wind/gust.
    const t = w.addText(ranked.msg);
    t.font = Font.heavySystemFont(ranked.mode === "novar" || ranked.mode === "nodir" ? 13 : 16);
    t.textColor = ranked.mode === "calm" || ranked.mode === "variable" ? C.white : C.warn;
    t.lineLimit = 2;
    t.minimumScaleFactor = 0.8;
    w.addSpacer(4);
    const s = w.addText(ranked.max ? `No wind preference · XW/TW up to ${ranked.max} kt` : "No wind preference");
    s.font = Font.semiboldSystemFont(11);
    s.textColor = ranked.max && (ranked.max >= 10 || ranked.mode !== "variable") ? C.warn : C.rowText;
    s.lineLimit = 1;
    s.minimumScaleFactor = 0.7;
  } else if (widgetSize() === "medium") {
    addGrid(w, list, 2, false, true);   // one runway: taller boxes (owner, 16 Dec 2026)
  } else {
    addRow(w, list[0], true);
    w.addSpacer(reasons.length ? 4 : 6);
    addRow(w, list[1], false);
  }

  w.addSpacer();

  // Medium: laid out like TDW TAF medium (bottom left: DA, then the METAR line, then caution notes;
  // bottom right: "Wind alignment only · Check NOTAMs")
  if (widgetSize() === "medium") { mediumFooter(w, metar, stale, newer, reasons, ranked, usingBk); return w; }

  // Small: DA (other cautions to its right), then the METAR line as TDW TAF small shows it
  // ("⚠️ AMA 10:53 PM (7m, 6 nm)", "METAR 10:53 PM (7m)"), then the reminder
  smallFooter(w, metar, stale, reasons, ranked, usingBk);
  return w;
}

// Small footer, matching TDW TAF small (owner's choice, Option B): line 1 DA≈… with any other
// caution notes on its right (amber); line 2 the METAR line in TDW TAF small's short wording;
// line 3 "Wind alignment only · Check NOTAMs". The weather-source, cached and age notes are in the
// METAR line, so they aren't repeated. Same three lines as before: never taller.
function smallFooter(w, metar, stale, reasons, ranked, usingBk) {
  const row = w.addStack();
  row.centerAlignContent();
  const da = densityAltitude(metar);
  const tags = [SITE.elevApprox ? "elev≈" : "", num(metar.dewp) === null ? "no dewpt" : "", SITE.elevSet ? "set elev" : ""].filter(Boolean);
  const daT = row.addText(da !== null ? `DA≈${da.toLocaleString("en-US")}′` : num(metar.temp) !== null ? "DA —" : "");
  daT.font = Font.semiboldSystemFont(10);
  daT.textColor = da === null ? C.label : da >= DA_ALERT_FT || usingBk ? C.warn : C.text;
  daT.lineLimit = 1;
  daT.minimumScaleFactor = 0.7;
  const rest = [...reasons.filter((t) => !/^WX from [^;]*$/.test(t) && t !== "report >1 h" && t !== "cached wx").map((t) => t.replace(/^(cached wx|WX from [^;]*); /, "")),
    ...tags.map((t) => `DA ${t}`), ...(ranked.unpavedBetter ? [`${rwyLabel(ranked.unpavedBetter)} aligns better`] : [])];
  row.addSpacer(4);
  if (rest.length) {
    row.addSpacer();
    const c = row.addText(`⚠️${rest.length > 1 ? `+${rest.length - 1} ` : " "}${rest[0]}`);   // the most important, and how many more
    c.font = Font.systemFont(8);
    c.textColor = C.warn;
    c.lineLimit = 1;
    c.minimumScaleFactor = 0.6;
  }
  // METAR line: TDW TAF small's wording
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const ageM = Math.max(0, Math.round(reportAgeMin(metar)));
  const old = !isFinite(ageM) || ageM > 60;
  const ml = num(metar.lat), mo = num(metar.lon), sl = num(SITE.lat), so = num(SITE.lon);
  const pos = (a, b) => a !== null && b !== null && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0);
  const nm = usingBk && pos(ml, mo) && pos(sl, so) ? Math.round(distNm({ lat: sl, lon: so }, { lat: ml, lon: mo })) : null;
  const age = isFinite(ageM) ? ageShort(ageM) : "?";
  const warn = stale || usingBk || old;
  const mt = w.addText(`${warn ? "⚠️ " : ""}${stale ? "Cached " : ""}${usingBk ? `${shortId(metar._source)} ` : "METAR "}${df.string(obsDate(metar))} (${age}${usingBk ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""})`);
  mt.font = Font.systemFont(9);
  mt.textColor = warn ? C.warn : C.metar;
  mt.lineLimit = 1;
  mt.minimumScaleFactor = 0.75;
  w.addSpacer(1);
  const a = w.addText("Wind alignment only · Check NOTAMs");
  a.font = Font.systemFont(8);
  a.textColor = C.label;
  a.lineLimit = 1;
  a.minimumScaleFactor = 0.7;
}

// Medium footer, matching TDW TAF medium so the same things are in the same place:
//   left: DA≈… (amber with backup weather or high DA), then the METAR line in TDW TAF's wording
//         ("⚠️ AMA METAR 9:53 PM (48m, 6 nm)", "METAR 9:53 PM (12m)", "⚠️ Cached METAR …"),
//         then any other caution notes (amber, up to 2 lines);
//   right, at the bottom: "Wind alignment only · Check NOTAMs · CST" (the times' zone).
// The weather-source, cached and age notes are in the METAR line, so they aren't repeated.
// The phone's time zone, e.g. "CST"
function zoneNow() { const zf = new DateFormatter(); zf.dateFormat = "zzz"; return zf.string(new Date()); }
function mediumFooter(w, metar, stale, newer, reasons, ranked, usingBk) {
  const foot = w.addStack();
  foot.bottomAlignContent();
  const L = foot.addStack();
  L.layoutVertically();
  const da = densityAltitude(metar);
  const tags = [usingBk ? `${shortId(metar._source)} wx` : "", SITE.elevApprox ? "elev≈" : "", num(metar.dewp) === null ? "no dewpt" : "", SITE.elevSet ? "set elev" : ""].filter(Boolean);
  const daT = L.addText(da !== null ? `DA≈${da.toLocaleString("en-US")}′${tags.length ? ` ${tags.join(",")}` : ""}` : num(metar.temp) !== null ? "DA —" : "");
  daT.font = Font.semiboldSystemFont(10);
  daT.textColor = da === null ? C.label : da >= DA_ALERT_FT || usingBk ? C.warn : C.text;
  daT.lineLimit = 1;
  daT.minimumScaleFactor = 0.7;
  L.addSpacer(1);
  // METAR line: TDW TAF's wording (backup airport, its distance, the report's own time and age)
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const ageM = Math.max(0, Math.round(reportAgeMin(metar)));
  const old = !isFinite(ageM) || ageM > 60;
  const ml = num(metar.lat), mo = num(metar.lon), sl = num(SITE.lat), so = num(SITE.lon);
  const pos = (a, b) => a !== null && b !== null && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0);
  const nm = usingBk && pos(ml, mo) && pos(sl, so) ? Math.round(distNm({ lat: sl, lon: so }, { lat: ml, lon: mo })) : null;
  const age = isFinite(ageM) ? ageShort(ageM) : "?";
  const warn = stale || usingBk || old;
  // Backup weather: two lines split after "METAR", exactly as TDW TAF medium shows it
  const mt = L.addText(`${warn ? "⚠️ " : ""}${stale ? "Cached " : ""}${usingBk ? `${shortId(metar._source)} ` : ""}METAR${usingBk ? "\n" : " "}${df.string(obsDate(metar))} (${age}${usingBk ? `, ${nm !== null ? `${nm} nm` : "dist?"}` : ""}) · ${zoneNow()}`);
  mt.font = Font.systemFont(9);
  mt.textColor = warn ? C.warn : C.metar;
  mt.lineLimit = usingBk ? 2 : 1;
  mt.minimumScaleFactor = 0.75;
  // Other caution notes (the weather-source, cached and age notes are in the METAR line above)
  const rest = reasons.filter((t) => !/^WX from [^;]*$/.test(t) && t !== "report >1 h" && t !== "cached wx")
    .map((t) => t.replace(/^(cached wx|WX from [^;]*); /, ""));
  if (ranked.unpavedBetter) rest.push(`${rwyLabel(ranked.unpavedBetter)} aligns better`);
  if (rest.length) {
    L.addSpacer(1);
    const parts = rest.slice(0, 4), more = rest.length - parts.length;
    const c = L.addText(`⚠️${more ? `+${more} more ·` : ""} ${parts.join(" · ")}`);
    c.font = Font.systemFont(8);
    c.textColor = C.warn;
    c.lineLimit = 2;
    c.minimumScaleFactor = 0.6;
  }
  foot.addSpacer();
  // The times' zone is on the METAR line (owner, 16 Dec 2026)
  const a = foot.addText("Wind alignment only · Check NOTAMs");
  a.font = Font.systemFont(8);
  a.textColor = C.label;
  a.lineLimit = 1;
  a.minimumScaleFactor = 0.7;
}

// Why the best runway is amber, in a few words each (shown on the bottom line, both sizes).
// Backup weather is an estimate of conditions here: its distance from this airport is shown.
function cautionReasons(metar, stale, ranked, newer = null, ownInc = null) {
  // Collected with a priority (lower = shown first): where the weather comes from and how old
  // it is, then whether runways could be compared at all, then tailwind, then data quality
  const out = [];
  const r = { push: (t, p = 5) => out.push({ t, p }) };
  if (metar._source && metar._source !== STATION) {
    const ml = num(metar.lat), mo = num(metar.lon), sl = num(SITE.lat), so = num(SITE.lon);
    const pos = (a, b) => a !== null && b !== null && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0);
    const nm = pos(ml, mo) && pos(sl, so) ? Math.round(distNm({ lat: sl, lon: so }, { lat: ml, lon: mo })) : null;
    // With why, when this airport did report but its wind can't be used: "; LBB 8:55 PM: dir missing"
    r.push(`WX from ${shortId(metar._source)}${nm !== null ? ` (${nm} nm)` : " (dist?)"}${ownInc ? `; ${newerText(ownInc, metar, shortId(STATION))}` : ""}`, 0);
  }
  // Cached weather; a newer live report with incomplete wind is named with it, never hidden
  if (stale) r.push(newer ? `cached wx; ${newerText(newer, metar)}` : "cached wx", 0);
  if (reportAgeMin(metar) > 60) r.push("report >1 h", 1.5);
  const rw = SITE.runways && SITE.runways.length > 0;     // no runways: those notes add nothing
  if (rw && SITE.magVarUnknown) r.push("var?", 1);
  if (rw && SITE.hdgApprox) r.push("hdg est. (±5° assumed)");
  if (ranked && ranked.rangeBad) r.push("wind range unreadable: ≤ = full wind", 3);
  if (ranked && ranked.rangeOdd) r.push("wind range irregular");
  if (SITE.recordOld) r.push("old rwy data");
  if (SITE.dataOld) r.push("airport data old/undated");
  if (SITE.rwyPartial) r.push("some rwy records unusable");
  if (LOCATION_OLD) r.push("saved location", 1.5);
  if (NEAREST && /^TDW \(/.test(LABEL)) r.push("airport fallback", 0);
  if (NEAREST && LOCATION_ROUGH) r.push(`location ±${(LOCATION_ROUGH / 1000).toFixed(1)} km`, 1.5);
  if (SITE.knownUnchecked) r.push("rwy data unverified", 5);
  const b = ranked && ranked.list && ranked.list[0];
  if (b && b.surf === "unknown") r.push("surface?");
  // Possible tailwind on the best runway: reported, in gusts, or within the variable range
  const tw = b ? Math.max(b.hw < 0 ? -b.hw : 0, b.gtw || 0, b.vtw || 0) : 0;   // worst case shown
  if (tw > 0) r.push(b.hw < 0 && tw === -b.hw ? `TW ${tw} kt` : `TW up to ${tw} kt`, 1);   // right after the weather source
  if (ranked && ranked.lessTW) r.push(`${rwyLabel(ranked.lessTW)} less TW`, 2);
  if (SITE.notCompared && SITE.notCompared.length) r.push(`${SITE.notCompared.join(",")} not compared`, 1);
  return out.sort((a, b) => a.p - b.p).map((x) => x.t);          // stable: same priority keeps its order
}

// Bottom line on both sizes: the caution reasons (amber, up to 2 lines), an unpaved runway that
// lines up better, and always the reminder that this is wind alignment only
// Most important first: weather source and age, then data limits, then tailwinds. Small widget:
// one line (iOS shrinks it to fit, then ends it with "…"); medium: up to two.
function addAdvisory(w, reasons = [], unpaved = null) {
  const all = [...reasons];
  if (unpaved) all.push(`${rwyLabel(unpaved)} aligns better`);
  // Only as many as fit: 2 on small, 4 on medium. The count of the rest goes first ("⚠️+3 ·"), so
  // a line that iOS cuts at the end ("…") never loses it
  const max = widgetSize() === "medium" ? 4 : 2;
  const parts = all.slice(0, max);
  const more = all.length - parts.length;
  if (parts.length) {
    w.addSpacer(2);
    const c = w.addText(`⚠️${more ? `+${more} more ·` : ""} ${parts.join(" · ")}`);
    c.font = Font.systemFont(8);
    c.textColor = C.warn;
    c.lineLimit = widgetSize() === "medium" ? 2 : 1;
    c.minimumScaleFactor = 0.6;
  }
  w.addSpacer(1);
  const a = w.addText("Wind alignment only · Check NOTAMs");   // always its own line
  a.font = Font.systemFont(8);
  a.textColor = C.label;
  a.lineLimit = 1;
  a.minimumScaleFactor = 0.7;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = C.bgTop;
  const t = w.addText(`🛬 ${LABEL} RUNWAY`);
  t.font = Font.boldSystemFont(11);
  t.textColor = C.label;
  w.addSpacer(8);
  const e = w.addText(`⚠️ ${msg}`);
  e.font = Font.systemFont(11);
  e.textColor = C.warn;
  e.lineLimit = /3 letters = /.test(msg) ? 5 : 4;   // the hint is longer (S204-D8)
  w.addSpacer();
  addAdvisory(w);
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
// Each step is limited to the time left; what's missing is said plainly:
// no weather, invalid weather (shown on the widget), no runway data, no variation
// (shown on the widget), Parameter problems, or an unexpected script error.
let widget;
try {
  if (PARAM_ISSUE) throw userErr(`Parameter: ${PARAM_ISSUE}`);
  // Every request in the shared airport code follows this run's budget too
  NET_OK = () => remainingS() > 4;
  NET_TIMEOUT = reqTimeout;
  await withTimeout(resolveNearest(false), Math.max(1, Math.min(10, remainingS() - 12))).catch((e) => {
    console.log(`Nearest: ${e}`);
    if (NEAREST && !STATION_LOCKED) LABEL = "TDW (location timed out)";
  });
  STATION_LOCKED = true;               // a NEAREST search finishing later changes nothing
  timeStep("nearest");
  // Airport record, then backup: a lookup still running when the widget moves on can't change
  // the airport or backup afterwards (SITE_LOCKED)
  await withTimeout(loadSite(), Math.max(1, remainingS() - 8)).catch((e) => { console.log(`Airport: ${e}`); SITE_LOCKED = true; SITE_TIMED_OUT = true; });
  SITE_LOCKED = true;                  // backup (if needed) is looked up in fetchMetar
  timeStep("airport");
  const { metar, stale, newer, ownInc } = await fetchMetar();
  RUN_DONE = true;                     // weather final: a backup request still running saves nothing
  timeStep("METAR");
  useMetarElevation(metar);
  widget = buildWidget(metar, stale, newer, ownInc);
  timeStep("draw");
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget(e && e.user ? e.message : `Script error: ${String(e && e.message || e).slice(0, 80)}`);
}
logTiming("TDW Runway");

if (config.runsInWidget) {
  Script.setWidget(widget);
} else if (widgetSize() === "medium") {
  await widget.presentMedium();
} else {
  await widget.presentSmall();
}
Script.complete();