// Generated from src/widgets/notam.js by src/build.mjs. Edit the files in src/, then run: node src/build.mjs
// TDW NOTAM — airport NOTAM widget for Scriptable (small, medium or large)
// Shows the NOTAMs that matter most: airport and runway closures, taxiway closures, lighting,
// fuel, navaid, weather-station and radio outages, procedure limits, and TFRs within 50 nm of the
// airport. NOTAMs and TFR areas active now or starting within 24 hours are shown.
// Small: the most important one. Medium: the top two or three. Large: one box per category.
//
// Sources: NOTAMs from the FAA NOTAM Search site (notams.aim.faa.gov; no official app interface,
// so if the FAA changes it this widget says NOTAMs are unavailable, or shows the last complete
// saved copy marked CACHED). TFRs from tfr.faa.gov: the list is downloaded every run; each TFR's
// area details are saved and re-downloaded whenever the list shows the TFR changed (max 24 h; files of ended TFRs are deleted). TFRs with no mapped area (nationwide notices, unmapped
// ones) can't be placed and are listed on every size; nationwide notices, and unmapped ones listed in a
// state more than 600 nm away (e.g. Washington DC rules seen from Texas), are listed only and
// don't block green; other unmapped ones do.
// Green only when NOTAMs were read completely just now AND every TFR was read and placed (or listed). Green
// means no matching restrictions were found, not that the airport or airspace is clear.
// Airport: Parameter code, or "NEAREST" = the nearest airport in your Airport Directory data
// (TDW within 3 nm; labeled fallbacks: last saved location, nearest weather-reporting airport, TDW).
// Times are the phone's local time. Checks the airport area only; not a route briefing.
// ADVISORY ONLY. Always get a full briefing before flight.

// ---------- Airport (the widget's Parameter field) ----------
// Shared with the other TDW widgets: the airport lookup only (core/airport-lookup.js).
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

// Network limits for the code below. Each widget can set these to its own run budget:
// NET_OK() false = start no new request (or iCloud download); NET_TIMEOUT() = seconds for one.
let NET_OK = () => true;
let NET_TIMEOUT = () => 8;
// aviationweather.gov asks every app for its own User-Agent (requests without one can be filtered
// out as unknown traffic). Sent with every aviationweather.gov request (here and core/net.js).
const AWC_AGENT = "TDW-Widgets/1.0 (Scriptable iOS widget; github.com/mattbrister82/TDW-widgets)";

// A saved JSON file, or null if it's missing or damaged (never throws, so one bad
// file can't take the whole widget down).
function readJson(fm, path) {
  try { return fm.fileExists(path) ? JSON.parse(fm.readString(path)) : null; } catch (e) { return null; }
}
let LABEL = shortId(STATION);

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

// ---------- Settings ----------
const REFRESH_MINUTES = 30;
const UPCOMING_HRS = 24;        // NOTAMs and TFRs starting within this many hours are shown (marked with their start)
const TFR_RADIUS_NM = 50;       // TFRs whose edge is within this distance
const TFR_NEAR_NM = 5;          // ...within this (or over the airport): red
const EDGE_NM = 1;              // margin on both limits: distances use a flat-map estimate (good to well
                                // under 1 nm within 50 nm), so a TFR edge near a limit counts as inside
const MAX_CACHE_HOURS = 12;     // offline: use saved NOTAMs up to this old (marked "Cached")
const TFR_CACHE_HOURS = 6;      // offline: use the saved TFR list up to this old (marked "Cached")
const MAX_NOTAM_PAGES = 30;     // NOTAM Search returns 30 per page: 900 NOTAMs; more = marked incomplete
const TFR_PARALLEL = 6;         // TFR detail downloads at a time
const RUN_BUDGET_S = 24;         // whole run: airport, NOTAM pages and TFR details stop starting new requests after this
                                // (Scriptable ends widget runs at about 30 s); what's missing is marked partial
const T_START = Date.now();
// Seconds left in this run's budget. The widget sets RUN_BUDGET_S and T_START before this.
const remainingS = () => RUN_BUDGET_S - (Date.now() - T_START) / 1000;
// Request timeout: at most 10 s, never past the run budget. iOS counts it from the last data received, so an
// answer that trickles in can take far longer (owner's iPhone, 1 Jan 2027: 10 s with 3 s allowed). Each NOTAM
// and TFR download is therefore also waited for only until the run's time is nearly up: withTimeout(...,
// remainingS() - 1). An answer after that is never used or saved
const timeoutS = () => Math.max(2, Math.min(10, remainingS() - 1));
const CACHE_SCHEMA = 2;         // saved NOTAM files from another version are ignored
const PREVIEW_SIZE = "large";   // size shown when run inside the Scriptable app
const NOTAM_URL = "https://notams.aim.faa.gov/notamSearch/search";
// getTfrList: same TFRs as exportTfrList, plus mod_date ("12/04/2026 02:41:00", UTC: matches the
// file's own dateIssued in real data), used to tell when a saved TFR file is out of date
const TFR_LIST_URL = "https://tfr.faa.gov/tfrapi/getTfrList";
const TFR_DETAIL_URL = (id) => `https://tfr.faa.gov/download/detail_${id.replace("/", "_")}.xml`;

// Categories, in priority order. Within the same severity, earlier categories come first.
const CATS = {
  rwy:   { label: "Runway",     big: "RUNWAY",     order: 0 },
  twy:   { label: "Taxiway",    big: "TAXIWAY",    order: 1 },
  lgt:   { label: "Lighting",   big: "LIGHTING",   order: 2 },
  fuel:  { label: "Fuel",       big: "FUEL",       order: 3 },
  nav:   { label: "Nav, weather and radio", big: "NAV/WX/COM", order: 4 },
  tfr:   { label: "TFR",        big: "TFR",        order: 5 },
  other: { label: "Other",      big: "NOTAM",      order: 6 },
};
const SEV = { red: 2, orange: 1, info: 0 };

// ---------- Colors ----------
const COL = {
  bg1: new Color("#1E293B"), bg2: new Color("#0F172A"), card: new Color("#FFFFFF", 0.08),
  label: new Color("#94A3B8"), text: new Color("#E2E8F0"), white: Color.white(),
  red: new Color("#F87171"), orange: new Color("#FBBF77"), green: new Color("#86EFAC"),
  redBg: new Color("#F87171", 0.2), orangeBg: new Color("#FBBF77", 0.16),
};
const sevColor = (s) => (s === "red" ? COL.red : s === "orange" ? COL.orange : COL.text);

// ---------- NOTAMs (FAA NOTAM Search) ----------
// The public NOTAM Search site's own search request (no key). Unofficial: the FAA can
// change it. Checked against real answers (Dec 2026): 30 NOTAMs per page; startRecordCount,
// endRecordCount and totalNotamCount give the paging; a wrong code answers with "error"
// ("Invalid location(s)"), never an empty list.
// Returns { list, complete }. Throws when the very first page fails or looks wrong.
async function searchNotams(id) {
  const list = [];
  const ids = new Set();
  let offset = 0, total = null, complete = false, why = "";
  for (let page = 0; page < MAX_NOTAM_PAGES; page++) {
    if (remainingS() < 4) { if (!page) throw new Error("no time"); why = "time limit"; break; }
    const req = new Request(NOTAM_URL);
    req.method = "POST";
    req.timeoutInterval = timeoutS();
    req.headers = { "Content-Type": "application/x-www-form-urlencoded" };
    req.body = `searchType=0&designatorsForLocation=${encodeURIComponent(id)}&sortColumns=5%20false&sortDirection=true&offset=${offset}&notamsOnly=false`;
    let j;
    try { j = await withTimeout(req.loadJSON(), remainingS() - 1); } catch (e) { if (!page) throw e; why = "page failed"; break; }
    if (!j || typeof j !== "object" || !Array.isArray(j.notamList) || (j.error && String(j.error).trim())) {
      if (!page) throw new Error(j && j.error ? String(j.error) : "unexpected NOTAM answer");
      why = "bad page"; break;
    }
    const tot = num(j.totalNotamCount), st = num(j.startRecordCount), end = num(j.endRecordCount);
    if (!isInt(tot) || !isInt(end) || (st !== null && !isInt(st))) { if (!page) throw new Error("NOTAM answer without counts"); why = "bad page"; break; }
    // Checked against real answers: start = offset + 1, end = start + records - 1 (0/0 when none)
    const n = j.notamList.length;
    const shapeOk = n === 0 ? end === 0 || end === offset : st === offset + 1 && end === offset + n;
    if (!shapeOk) { if (!page) throw new Error("NOTAM page counts don't match"); why = "page counts"; break; }
    if (total !== null && tot !== total) { why = "total changed"; break; }   // list changed while reading
    total = tot;
    let dup = false;
    for (const r of j.notamList) {
      // Required: an object with a NOTAM number, dates and text; anything else makes the download partial
      if (!wellFormed(r)) { why = "malformed record"; }
      const k = notamKey(r);
      if (ids.has(k)) dup = true;
      ids.add(k);
      list.push(r);
    }
    if (dup) { why = "duplicate records"; break; }
    if (end >= total) { complete = !why && ids.size === total && list.length === total; break; }
    if (!n) { why = "empty page"; break; }
    offset = end;
  }
  if (!complete && !why) why = "page limit";
  return { list, complete, total, why };
}

// Identity of one record in a download (paging checks, duplicates): includes transactionID
const notamKey = (r) => `${r && r.icaoId || ""}|${r && r.facilityDesignator || ""}|${r && r.notamNumber || ""}|${r && r.transactionID || ""}`;
// Identity of the NOTAM itself (merging saved copies): no transactionID, which may change when
// the FAA updates a NOTAM, so an updated NOTAM never shows twice
const notamId = (r) => `${r && r.icaoId || ""}|${r && r.facilityDesignator || ""}|${String(r && r.notamNumber || "").trim()}`;
const wellFormed = (r) => { const str = (v) => typeof v === "string" && v.trim().length > 0;
  return !!r && typeof r === "object" && str(r.notamNumber) && str(r.startDate) && str(r.endDate) &&
    (str(r.traditionalMessageFrom4thWord) || str(r.traditionalMessage)); };
const isInt = (v) => Number.isInteger(v) && v >= 0;
// Start and end both readable, and the end after the start
// A cached timing still usable: readable dates, saved no more than MAX_CACHE_HOURS ago (never in the future)
const timingEligible = (ct, nowMs) => { const a = ct ? nowMs - num(ct.t) : NaN;
  return !!ct && typeof ct === "object" && datesUsable(ct) && a >= 0 && a <= MAX_CACHE_HOURS * 3600000; };
const datesUsable = (r) => { const a = notamTime(r && r.startDate), b = notamTime(r && r.endDate); return Number.isFinite(a) && !Number.isNaN(b) && b > a; };

// NOTAM state: "current" (complete download), "incomplete" (some pages missing),
// "cached" (saved complete copy, offline) or "unavailable".
async function fetchNotams(ap) {
  const ID = ap.id;                 // fixed for this run, whatever the airport lookup does later
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `notam-${ID}.json`);
  const saved = () => {
    const c = readJson(fm, cache);
    const age = c ? Date.now() - num(c.t) : NaN;
    return c && c.v === CACHE_SCHEMA && c.station === ID && Array.isArray(c.list) && c.complete &&
      c.list.every(wellFormed) && (!Number.isInteger(c.total) || c.total === c.list.length) &&
      age >= 0 && age <= MAX_CACHE_HOURS * 3600000 ? c : null;
  };
  // A live record whose dates can't be read (review, Dec 2026): the last usable timing for the same
  // NOTAM is kept with it, labelled as cached; the live record itself (its text) is still shown. That
  // timing is the saved copy's own dates when usable, else the timing the saved copy already carried
  // from an earlier refresh with unreadable dates, while that timing is no older than MAX_CACHE_HOURS.
  // Applied to complete and partial downloads alike: a complete download (every page read) says
  // nothing about whether each record's dates can be read (review of #149, Dec 2026: a complete
  // answer with a garbled end date had overwritten the saved end date). A live record with usable
  // dates always replaces the cached timing.
  // getSaved: gives the saved copy; only called when some live record needs its timing (review of
  // #153: a complete refresh read and checked the saved file even when every date was readable), and
  // its NOTAMs are then indexed once by identity (the first of an identity, as before).
  const keepTiming = (list, getSaved) => {
    if (!list.some((n) => wellFormed(n) && !datesUsable(n))) return list;
    const c = getSaved();
    if (!c) return list;
    const byId = new Map();
    for (const o of c.list) { const k = notamId(o); if (!byId.has(k)) byId.set(k, o); }
    return list.map((n) => {
      if (!wellFormed(n) || datesUsable(n)) return n;
      const old = byId.get(notamId(n));
      const ct = !old ? null : datesUsable(old) ? { startDate: old.startDate, endDate: old.endDate, t: c.t }
        : timingEligible(old._cachedTiming, Date.now()) ? old._cachedTiming : null;
      return ct ? { ...n, _cachedTiming: { startDate: ct.startDate, endDate: ct.endDate, t: num(ct.t) } } : n;
    });
  };
  try {
    const r = await searchNotams(ID);
    const t = Date.now();
    if (r.complete) {
      const list = keepTiming(r.list, saved);     // the saved copy, if needed, is read before it is replaced
      writeJson(fm, cache, { v: CACHE_SCHEMA, station: ID, t, list, total: list.length, complete: true });
      return { state: "current", list, t };
    }
    // Partial: never replaces a complete saved copy. Restrictions from that copy (up to
    // MAX_CACHE_HOURS old) that the partial download didn't reach are added, marked "cached".
    const c = saved();
    // Only well-formed live records count as "already have": a malformed one can't hide a saved restriction
    const have = new Set(r.list.filter(wellFormed).map(notamId));
    const extra = c ? c.list.filter((n) => !have.has(notamId(n))).map((n) => ({ ...n, _cached: c.t })) : [];
    const live = keepTiming(r.list, () => c);
    return { state: "incomplete", list: [...live, ...extra], t, got: r.list.length, total: r.total, why: r.why,
      cachedT: extra.length ? c.t : null, cachedN: extra.length };
  } catch (e) {
    console.log(`NOTAMs: ${e}`);
    const c = saved();
    if (c) return { state: "cached", list: c.list, t: c.t };
    return { state: "unavailable", list: [], t: null, why: String(e && e.message || e) };
  }
}

// "12/08/2026 1400" (UTC) -> epoch ms. "PERM" -> Infinity. Anything else -> NaN.
function notamTime(s) {
  const t = String(s || "").trim().toUpperCase();
  if (/^PERM\b/.test(t)) return Infinity;
  const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2})(\d{2})(EST)?$/);
  if (!m) return NaN;
  const [mo, d, y, h, mi] = [+m[1], +m[2], +m[3], +m[4], +m[5]];
  const ms = Date.UTC(y, mo - 1, d, h, mi);
  const back = new Date(ms);       // impossible dates (02/31, 13/01, 25:00) don't survive the round trip
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d &&
    back.getUTCHours() === h && back.getUTCMinutes() === mi && y >= 2000 && y <= 2100 ? ms : NaN;
}

const OUT = /\b(U\/S|OTS|OUT OF SERVICE|UNSVC|UNSERVICEABLE|UNREL|UNRELIABLE|UNUSBL|UNUSABLE|UNMNT|UNMONITORED|INOP|INOPERATIVE|NOT AVBL|UNAVBL|NOT AVAILABLE|DECOMMISSIONED|DCMSND|CMSND? NOT|NOT CMSND|NOT IN SERVICE)\b/;
const LIGHTS = /\b(LGT|LGTS|LIGHT|LIGHTS|LIRL|MIRL|HIRL|REIL|PAPI|VASI|VGSI|ALS|ALSF|MALS|MALSR|MALSF|ODALS|SSALR|RAIL|RCLS|TDZL|CL|PCL|BCN|BEACON|ABN|WIND CONE|WDI)\b/;
const NAVAIDS = /\b(ILS|LOC|GS|GP|VOR|VORTAC|DME|NDB|TACAN|OM|MM|IM|LDA|SDF|GPS|WAAS|RNAV|LPV)\b/;
// Weather stations and radio frequencies (AWOS/ASOS/ATIS, CTAF, tower, approach, RCO ...)
const WXCOM = /\b(AWOS|ASOS|AWSS|ATIS|AUTOMATED WX|WX BCST|WEATHER|FREQ|FREQUENCY|CTAF|UNICOM|TWR|GND|APCH|DEP|CLNC|RCO|GCO|FSS|COM|ARTCC)\b/;
const FUEL = /\b(FUEL|FU|100LL|JET ?A|JETA|AVGAS|MOGAS|SELF[- ]SERVE)\b/;
const OTHERKW = ["OBST", "IAP", "ODP", "SID", "STAR", "CHART", "DATA", "ROUTE", "SPECIAL", "SECURITY", "VFP", "DVA"];
const CLOSED = /\b(CLSD|CLOSED)\b/;
// Runway limits seen in NOTAMs: displaced/relocated thresholds, shortened or declared distances,
// runway condition (FICON), braking action, contaminants, width or weight limits, work in progress.
// Only used on runway NOTAMs, except threshold and declared-distance wording ("LDA" alone is an approach type).
const RWY_LIMIT = /\b(THR|THRESHOLD)\b.*\b(DSPLCD|DISPLACED|RELOCATED)\b|\b(DSPLCD|DISPLACED|RELOCATED) THR|\bAVBL (LEN|LENGTH)\b|\bFT AVBL\b|\bDECLARED DIST|\b(TORA|TODA|ASDA)\b|\bFICON\b|\bBA (POOR|NIL|MEDIUM|FAIR|GOOD)|\bBRAKING\b|\b(SN|SNOW|ICE|SLUSH|FROST|COMPACTED|STANDING WATER|CONTAMINAT|RUBBER)\b|\bWIP\b|\bCONST\b|\bWIDTH\b|\bWEIGHT\b|\bSHORTENED\b/;
const RWY_LIMIT_ANY = /\b(THR|THRESHOLD)\b.*\b(DSPLCD|DISPLACED|RELOCATED)\b|\bDECLARED DIST|\b(TORA|TODA|ASDA)\b/;
const GPS_INT = /\bGPS\b.*\b(UNRELIABLE|UNREL|MAY NOT BE AVBL|INTERFERENCE|JAMMING|TESTING|TEST)\b|\bGNSS\b.*\bUNREL/;
const PARACHUTE = /\b(PJE|PARACHUTE|SKYDIV)/;
const AIRSPACE_KW = ["AIRSPACE", "SUA", "SAA"];
const PROC_OUT = /\b(NA|NOT AUTHORIZED|NOT AVBL|UNAVBL|UNUSBL|UNUSABLE|SUSPENDED|NOT AUTH)\b/;

// Category and severity for one NOTAM, from its keyword and text.
function classify(n) {
  const kw = String(n.keyword || "").toUpperCase();
  const t = String(n.traditionalMessageFrom4thWord || n.traditionalMessage || "").toUpperCase();
  const isRwy = kw === "RWY" || /^RWY\b/.test(t), isTwy = kw === "TWY" || /^TWY\b/.test(t);
  const cond = /\b(EXC|EXCEPT|TO [A-Z]|FOR [A-Z]|PPR|BTN|WHEN|IF|HEL|HELI|HELICOPTER|ONLY)\b/.test(t);
  // 1. Closures first: they win over lighting, fuel, navaid or any other words in the same NOTAM
  if (/\b(AD|AP) (AP )?(CLSD|CLOSED)\b/.test(t) || /\b(AIRPORT|AERODROME|ARPT) (CLSD|CLOSED)\b/.test(t)) return { cat: "rwy", sev: "red", head: cond ? "AIRPORT CLOSED (COND.)" : "AIRPORT CLOSED" };
  // Runway closed: "RWY 17/35 CLSD ..." anywhere in the text; lighting words elsewhere don't change that.
  // Only "RWY 17 EDGE LGT CLSD"-type wording (the lights closed, not the runway) is left to lighting.
  // A runway named as the end of a taxiway segment ("TWY C BTN TWY D AND RWY 17L/35R CLSD") is the
  // taxiway closed, not the runway (KCOS, 13 Dec 2026): that wording still counts as a taxiway closure
  const segEnd = /\b(TWY|TAXIWAY)\b.*\b(BTN|BETWEEN|FM|FROM)\b[^.]*\b(AND|TO) RWY [0-9]{1,2}[LRC]?(\/[0-9]{1,2}[LRC]?)? (CLSD|CLOSED)\b/.test(t)
    && !/(^|\. )RWY [0-9]{1,2}[LRC]?(\/[0-9]{1,2}[LRC]?)? (CLSD|CLOSED)\b/.test(t);
  if (segEnd) return { cat: "twy", sev: "orange", head: "TAXIWAY CLOSED" };
  const rwyClosed = /\bRWY [0-9]{1,2}[LRC]?(\/[0-9]{1,2}[LRC]?)? (CLSD|CLOSED)\b/.test(t) ||
    (isRwy && CLOSED.test(t) && !/\b(LGT|LGTS|LIGHTS?|REIL|PAPI|VASI|ALS|MALSR?)\b[^.]*\b(CLSD|CLOSED)\b/.test(t));
  if (/\bBA NIL\b|\bBRAKING (ACTION )?NIL\b|\bNIL BRAKING\b/.test(t)) return { cat: "rwy", sev: "red", head: "BRAKING ACTION NIL" };
  if (rwyClosed)
    return { cat: "rwy", sev: "red", head: cond ? "RUNWAY CLOSED (COND.)" : "RUNWAY CLOSED" };
  // Airport prior permission required
  if (/\b(AD|AP) (AP )?PPR\b|\bPPR (RQRD|REQUIRED)\b/.test(t)) return { cat: "rwy", sev: "orange", head: "AIRPORT PPR" };
  if (isTwy && CLOSED.test(t)) return { cat: "twy", sev: "orange", head: "TAXIWAY CLOSED" };
  // 2. Things that affect the whole area
  if (GPS_INT.test(t)) return { cat: "nav", sev: "orange", head: "GPS UNRELIABLE" };
  if (PARACHUTE.test(t)) return { cat: "other", sev: "orange", head: "PARACHUTE JUMPS" };
  if (AIRSPACE_KW.includes(kw) || /^AIRSPACE\b/.test(t)) return { cat: "other", sev: "orange", head: "AIRSPACE" };
  // 3. Procedures and obstacles
  if (OTHERKW.includes(kw) || /^(OBST|IAP|ODP|SID|STAR|CHART)\b/.test(t)) {
    if (["IAP", "ODP", "SID", "STAR", "VFP", "DVA"].includes(kw) && (PROC_OUT.test(t) || OUT.test(t) || CLOSED.test(t) || /\bPROHIBITED\b/.test(t))) return { cat: "other", sev: "orange", head: "PROCEDURE LIMITED" };
    // Obstacle light out: worth seeing within 5 nm ("(1.8NM W F21)"); farther ones are reference
    const od = num((t.match(/\((\d+(?:\.\d+)?)\s*NM\b/) || [])[1]);
    if (kw === "OBST" && LIGHTS.test(t) && OUT.test(t) && (od === null || od <= 5)) return { cat: "other", sev: "orange", head: "OBSTACLE UNLIT" };
    // Any obstacle (crane, tower ...) within 5 nm, or at an unknown distance, is worth seeing
    if (kw === "OBST" && (od === null || od <= 5)) return { cat: "other", sev: "orange", head: "OBSTACLE" };
    return { cat: "other", sev: "info" };
  }
  // 4. Outages and limits
  if (LIGHTS.test(t) && (OUT.test(t) || CLOSED.test(t))) return { cat: "lgt", sev: "orange" };   // incl. "EDGE LGT CLSD"
  if ((kw === "NAV" || NAVAIDS.test(t)) && OUT.test(t)) return { cat: "nav", sev: "orange" };
  if ((kw === "COM" || WXCOM.test(t)) && OUT.test(t)) return { cat: "nav", sev: "orange" };
  if (FUEL.test(t)) return { cat: "fuel", sev: OUT.test(t) || /\b(LTD|LIMITED|NO|OUT|EMPTY|CONTAMINATED|DELAYS?|SUSPENDED|SUSP|PPR)\b/.test(t) ? "orange" : "info" };
  if (isRwy) return { cat: "rwy", sev: "orange", head: RWY_LIMIT.test(t) || /\bLDA\b|\bOUT\b/.test(t) || OUT.test(t) ? "RUNWAY LIMITED" : "RUNWAY" };
  if (RWY_LIMIT_ANY.test(t)) return { cat: "rwy", sev: "orange", head: "RUNWAY LIMITED" };
  if (isTwy) return /\b(WIP|CONST|LTD|LIMITED|RSTD|RESTRICTED|WINGSPAN|WEIGHT|NOT AVBL|UNAVBL)\b/.test(t) || OUT.test(t) ? { cat: "twy", sev: "orange", head: "TAXIWAY LIMITED" } : { cat: "twy", sev: "info" };
  if (kw === "NAV") return { cat: "nav", sev: "info" };
  // Anything else closed, out, unavailable or prohibited is never just reference
  return { cat: "other", sev: OUT.test(t) || CLOSED.test(t) || /\b(PROHIBITED|RESTRICTED|NOT AUTH|PPR|UNAVBL|NOT AVBL)\b/.test(t) ? "orange" : "info" };
}

// Short plain-English text: "RWY 13/31 closed", "AWOS out of service"
const WORDS = [
  [/\bAUTOMATED WX BCST SYSTEM\b/g, "AWOS/ASOS"], [/\bCLSD\b/g, "closed"], [/\b(U\/S|OTS|OUT OF SERVICE|UNSVC)\b/g, "out of service"],
  [/\bUNAVBL\b|\bNOT AVBL\b/g, "not available"], [/\bUNSVC\b|\bUNSERVICEABLE\b/g, "unserviceable"], [/\bAVBL\b/g, "available"], [/\bBTN\b/g, "between"], [/\bAND\b/g, "and"], [/\bEXC\b/g, "except"],
  [/\bUNUSBL\b/g, "unusable"], [/\bLGT\b/g, "lights"], [/\bTFC\b/g, "traffic"], [/\bACFT\b/g, "aircraft"], [/\bTO\b/g, "to"],
  [/\bLDG\b/g, "landing"], [/\bTKOF\b/g, "takeoff"], [/\bWI\b/g, "within"], [/\bDLY\b/g, "daily"], [/\bFT\b/g, "ft"],
];
function plain(n) {
  let t = String(n.traditionalMessageFrom4thWord || n.traditionalMessage || "").replace(/\s+/g, " ").trim();
  t = t.replace(/\s*\d{10}-(\d{10}(EST)?|PERM)\s*$/i, "");     // trailing validity group
  t = t.replace(/^(SVC|NAV|AD|OBST|COM|AIRSPACE)\s+/, "");       // leading keyword (RWY/TWY kept)
  for (const [re, w] of WORDS) t = t.replace(re, w);
  return t;
}

// NOTAMs that matter now: active, or starting within UPCOMING_HRS. Status other than
// "Active" or cancelled/expired flags drop a NOTAM. Kept, and flagged, rather than dropped:
// unreadable dates (shown as "dates unclear"), and an estimated end time (EST) that has
// passed: the NOTAM is still listed as active, so it may well still apply.
function notamItems(list, now) {
  const items = [];
  const seen = new Set();
  for (const n of list || []) {
    if (!n || typeof n !== "object") continue;
    const st = String(n.status ?? "").trim();                      // missing status: unverified, not "Active" 
    if (n.cancelledOrExpired === true || /^(cancel+ed|expired|inactive|deleted)$/i.test(st)) continue;
    const statusOdd = !/^active$/i.test(st);                       // missing or unknown status: kept, flagged
    const key = notamKey(n) + (n.notamNumber ? "" : JSON.stringify(n).slice(0, 80));
    if (seen.has(key)) continue;
    seen.add(key);
    const start = notamTime(n.startDate), end = notamTime(n.endDate);
    const endEst = /EST/i.test(String(n.endDate || ""));
    const badDates = statusOdd || !wellFormed(n) || !Number.isFinite(start) || Number.isNaN(end) || end <= start;   // unreadable, impossible, reversed or odd status
    if (!badDates) {
      if (end <= now && !endEst) continue;                        // over
      if (start > now + UPCOMING_HRS * 3600000) continue;         // too far ahead
    }
    const c = classify(n);
    // Active only at certain times inside its validity window (daily hours, weekdays, sunrise-sunset,
    // intermittent): not evaluated, so shown as "scheduled: verify active times"
    const body = `${n.traditionalMessageFrom4thWord || ""} ${n.traditionalMessage || ""}`.toUpperCase().replace(/\s*\d{10}-(\d{10}(EST)?|PERM)\s*/g, " ");
    const MONTHS = "JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC";
    const dated = new RegExp(`\\b(${MONTHS})\\s?\\d{1,2}\\b.*\\d{4}-\\d{4}|\\b\\d{4}-\\d{4}\\b.*\\b(${MONTHS})\\s?\\d{1,2}\\b`).test(body);
    const weekdays = /\b(MON|TUE|WED|THU|FRI|SAT|SUN)(\s*-\s*|,\s*|\s+)(MON|TUE|WED|THU|FRI|SAT|SUN)\b|\bEXC (SAT|SUN|WKEND|WEEKENDS|HOL)/.test(body);
    const daily = dated || weekdays || (/\b(DLY|DAILY|MON|TUE|WED|THU|FRI|SAT|SUN|WKDAYS|WEEKDAYS|WKEND|WEEKENDS|NIGHTS?|SR|SS|SR-SS|SS-SR|SR-SS|INTMT|INTERMITTENT|HOURS|HRS|HR)\b/.test(body) &&
      /\d{4}\s*-\s*\d{4}|\bSR\b|\bSS\b|INTMT|INTERMITTENT|WKDAYS|WEEKDAYS|WKEND|WEEKENDS|NIGHTS?/.test(body)) || /\bINTMT\b|\bINTERMITTENT\b/.test(body);
    items.push({ ...c, sev: badDates && c.sev === "info" ? "orange" : c.sev, text: plain(n) || `Unreadable NOTAM ${n.notamNumber || ""}: see briefing`.trim(), start: badDates ? now : start,
      end: badDates ? NaN : end, endEst, estPassed: !badDates && endEst && end <= now, badDates, daily,
      active: badDates || start <= now, unverified: statusOdd || !wellFormed(n), id: n.notamNumber, cached: n._cached ? num(n._cached) || true : false,
      cachedTiming: badDates && timingEligible(n._cachedTiming, now) ? { start: notamTime(n._cachedTiming.startDate), end: notamTime(n._cachedTiming.endDate),
        endEst: /EST/i.test(String(n._cachedTiming.endDate || "")), t: num(n._cachedTiming.t) } : null });
  }
  return items;
}

// ---------- TFRs (tfr.faa.gov) ----------
// The TFR list (tfr.faa.gov/tfrapi/exportTfrList) has no positions, so every TFR's detail
// (download/detail_N_NNNN.xml) is read; details are saved, so after the first run only new
// TFRs are downloaded. Checked against real files (Dec 2026): each area is a <TFRAreaGroup>
// with the FAA's own merged outline (<abdMergedArea>, circles and arcs already as points),
// UTC times (dateEffective/dateExpire), and altitudes with FT/FL units and HEI (AGL) or
// ALT (MSL) references. A few national notices (e.g. Washington DC security rules, nationwide
// drone rules) have no outline at all: they're counted and shown as not mapped.
// (noMapArea: how those are told from a damaged file, and what can't be told: docs/DEVELOPMENT.md, "TFR geometry limitation")
// <name>value</name>, also with a namespace prefix or attributes (none seen in real files)
const tag = (x, name) => [...x.matchAll(new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([^<]*)</(?:\\w+:)?${name}>`, "g"))].map((m) => m[1].trim());
// "35.123N" / "101.83W" -> signed degrees; NaN when malformed or out of range
const coord = (s, axis) => {
  const m = String(s || "").trim().match(/^(\d{1,3}(?:\.\d+)?)([NSEW])$/);
  if (!m || (axis === "lat" && !/[NS]/.test(m[2])) || (axis === "lon" && !/[EW]/.test(m[2]))) return NaN;
  const v = +m[1] * (/[SW]/.test(m[2]) ? -1 : 1);
  return Math.abs(v) <= (axis === "lat" ? 90 : 180) ? v : NaN;
};

// Distance (nm) from p to the edge of a polygon, 0 when p is inside, and the bearing to
// the nearest point. Flat projection around p: plenty accurate within 50 nm.
function polyDist(p, poly) {
  const k = Math.cos((p.lat * Math.PI) / 180);
  const xy = poly.map((v) => [((((v.lon - p.lon) % 360) + 540) % 360 - 180) * 60 * k, (v.lat - p.lat) * 60]);   // date line safe
  let inside = false, best = Infinity, bx = 0, by = 0;
  for (let i = 0, j = xy.length - 1; i < xy.length; j = i++) {
    const [x1, y1] = xy[j], [x2, y2] = xy[i];
    if ((y2 > 0) !== (y1 > 0) && 0 < ((x1 - x2) * (0 - y2)) / (y1 - y2) + x2) inside = !inside;
    const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
    const u = L ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / L)) : 0;
    const cx = x1 + u * dx, cy = y1 + u * dy, d = Math.hypot(cx, cy);
    if (d < best) { best = d; bx = cx; by = cy; }
  }
  const brg = ((Math.atan2(bx, by) * 180) / Math.PI + 360) % 360;
  return { d: inside ? 0 : best, brg };
}
// Outline area in square nm (flat, around its first point): ~0 = a line or a point, not an area
function polyArea(poly) {
  const k = Math.cos((poly[0].lat * Math.PI) / 180);
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = ((((poly[i].lon - poly[0].lon) % 360) + 540) % 360 - 180) * 60 * k, yi = (poly[i].lat - poly[0].lat) * 60;
    const xj = ((((poly[j].lon - poly[0].lon) % 360) + 540) % 360 - 180) * 60 * k, yj = (poly[j].lat - poly[0].lat) * 60;
    a += xj * yi - xi * yj;
  }
  return Math.abs(a / 2);
}
// An area the FAA published without a map (NOTAM-001, Dec 2026). In the FAA's files of 1 Jan 2027 0437Z, the 17 such
// areas (12 nationwide, DC, TX, AZ) hold only the parts below; all 55 mapped ones also hold abdMergedArea, aseShapes
// and Aac. So an area with no outline is "no map" only when all of it, to its closing tag, is this layout: known
// parts in their places (0: text only), each closed by its own name, nothing between them, one area record with its
// number and both altitudes, and no position after it. Anything else (an attribute, a prefix, a comment, a stray "<"
// too: none in the 72 real areas) is damaged or in a form this widget doesn't know: unreadable, never "no map".
const NO_MAP = { InstructionsGroup: { txtInstr: 0 }, codeIncFRD: 0, codeShpPrt: 0, codeLclTime: 0, codeAuthATC: 0,
  aseTFRArea: { AseUid: { codeType: 0, codeId: 0 }, Att: { codeWorkHr: 0 }, txtName: 0, dayCode: 0, isScheduledTfrArea: 0,
    codeDistVerUpper: 0, valDistVerUpper: 0, uomDistVerUpper: 0, codeDistVerLower: 0, valDistVerLower: 0, uomDistVerLower: 0,
    codeExclVerUpper: 0, codeExclVerLower: 0, ScheduleGroup: { isTimeSeparate: 0, dateEffective: 0, dateExpire: 0, startTime: 0, endTime: 0 } } };
// g: the text after the area's opening tag, up to the next area or the end of the file
function noMapArea(g) {
  const open = [], part = /([^<>]*)<(\/?)([\w.:-]+)\s*(\/?)>/y, rec = {};
  let records = 0;
  for (let m; (m = part.exec(g)); ) {
    const [, text, end, name, empty] = m, top = open[open.length - 1], inText = !!top && top.may === 0;
    if (text.trim() && !(inText && end)) return false;                         // text where only parts belong
    if (!end) {
      const may = top ? top.may : NO_MAP;
      if (!may || !own(may, name)) return false;
      if (name === "aseTFRArea") records++;
      if (!empty) open.push({ name, may: may[name] });
    } else if (top) {
      if (empty || name !== top.name) return false;
      if (inText) rec[name] = text.trim();
      open.pop();
    } else {
      return name === "TFRAreaGroup" && !empty && records === 1 && !!rec.codeId && !!rec.uomDistVerLower && !!rec.uomDistVerUpper &&
        num(rec.valDistVerLower) !== null && num(rec.valDistVerUpper) !== null &&
        !/<[^<>]*(abdMerged|aseShapes|Aac|Avx|geoLat|geoLong)/i.test(g.slice(part.lastIndex));
    }
  }
  return false;                                                                // not closed, or not readable as parts
}
const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const dirOf = (b) => DIRS[Math.round(b / 45) % 8];

// "SFC", "3,500′ MSL", "400′ AGL", "FL180", "UNL"
// Units seen in real files: FT, FL; references: ALT (MSL), HEI (AGL). Anything else is shown as
// unknown ("?"), never assumed MSL or unlimited.
function altText(v, uom, ref, low) {
  const n = num(v), u = String(uom || "").toUpperCase(), r = String(ref || "").toUpperCase();
  if (n === null || n < 0) return "alt ?";
  if (low && n === 0 && r === "HEI" && (u === "FT" || !u)) return "SFC";   // only 0 AGL = surface; no reference -> "0′ (ref ?)" 
  if (u === "FL") return n > 0 && n < 1000 ? `FL${String(n).padStart(3, "0")}` : "alt ?";
  if (u !== "FT") return `${n} ${u || "units ?"} (alt ?)`;
  // No "unlimited" shown: no real file used one, and no documented threshold was found
  return `${n.toLocaleString("en-US")}′ ${r === "HEI" ? "AGL" : r === "ALT" ? "MSL" : "(ref ?)"}`;
}
const titleCase = (s) => String(s || "").toLowerCase().replace(/\b\w+/g, (w) => (["vip", "uas", "dc"].includes(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));

// TFR details are saved for TFR_DETAIL_HOURS (the list itself is always fresh); a saved file
// is checked like a download and replaced if it doesn't look right.
// 24 h (review of #151, Dec 2026; was 6 h): the FAA list's mod_date already says when a TFR changed,
// so an unchanged one isn't downloaded again four times a day; a day is the backstop
const TFR_DETAIL_HOURS = 24;      // and never older than the TFR's mod_date in the list
// The file must be the TFR asked for: "6/1013" = <noSeqNo>1013</noSeqNo>, year ending in 6 (real files)
const tfrIdOk = (x, id) => {
  const m = String(id).match(/^(\d)\/(\d+)$/), seq = tag(x, "noSeqNo")[0], yr = tag(x, "dateIndexYear")[0];
  return !!m && seq !== undefined && Number(seq) === Number(m[2]) && (!yr || String(yr).slice(-1) === m[1]);
};
const tfrXmlOk = (x) => typeof x === "string" && /<XNOTAM-Update[\s>]/.test(x) && /<\/XNOTAM-Update>\s*$/.test(x.trim());
const modTime = (s) => { const m = String(s || "").match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return NaN; const v = Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +(m[6] || 0));
  const d = new Date(v);
  return d.getUTCFullYear() === +m[3] && d.getUTCMonth() === +m[1] - 1 && d.getUTCDate() === +m[2] &&
    +m[4] < 24 && +m[5] < 60 && +(m[6] || 0) < 60 ? v : NaN; };
async function loadTfrDetail(fm, id, mod, modRaw) {
  const dir = fm.joinPath(fm.documentsDirectory(), "notam-tfr");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* cache optional */ }
  const path = fm.joinPath(dir, `${id.replace("/", "_")}.xml`), metaP = `${path}.json`;
  let old = null;
  try {
    // Saved with the FAA's mod_date it was downloaded under: reused only when the list shows the
    // same mod_date now, and within TFR_DETAIL_HOURS of the download
    const meta = readJson(fm, metaP), s = fm.fileExists(path) ? fm.readString(path) : null;
    if (s && tfrXmlOk(s) && tfrIdOk(s, id)) {
      old = { x: s, t: meta && num(meta.t) };
      const age = meta ? Date.now() - (num(meta.t) ?? NaN) : NaN;   // a download time in the future is not trusted
      if (meta && modRaw && meta.mod === modRaw && Number.isFinite(mod) && age >= 0 && age < TFR_DETAIL_HOURS * 3600000) return { x: s, saved: true, t: num(meta.t) };
    }
  } catch (e) { /* re-download */ }
  try {
    if (remainingS() < 3) throw new Error("time");      // no new request without time to finish it
    const req = new Request(TFR_DETAIL_URL(id));
    req.timeoutInterval = timeoutS();
    const x = await withTimeout(req.loadString(), remainingS() - 1);
    if (!tfrXmlOk(x) || !tfrIdOk(x, id)) throw new Error("bad TFR detail");
    try { fm.writeString(path, x); writeJson(fm, metaP, { mod: modRaw || null, t: Date.now() }); } catch (e) { /* cache optional */ }
    return { x, saved: false };
  } catch (e) {
    // Refresh failed: an older copy is still shown, marked outdated; the TFR check stays partial
    if (old) return { x: old.x, saved: true, outdated: true, t: old.t };
    throw e;
  }
}

// TFR state: "current", "incomplete" (some details couldn't be read), "cached" (saved list,
// offline) or "unavailable" (no list, or no airport position to measure from).
async function tfrList(fm) {
  const cache = fm.joinPath(fm.documentsDirectory(), "notam-tfr-list.json");
  try {
    if (remainingS() < 4) throw new Error("no time");
    const req = new Request(TFR_LIST_URL);
    req.timeoutInterval = timeoutS();
    const list = await withTimeout(req.loadJSON(), remainingS() - 1);
    if (!Array.isArray(list) || list.some((x) => !x || typeof x.notam_id !== "string" || !/^\d\/\d+$/.test(x.notam_id))) throw new Error("unexpected TFR list");
    // Duplicate numbers: kept once (the latest mod_date)
    const by = new Map();
    for (const x of list) { const o = by.get(x.notam_id); if (!o || (modTime(x.mod_date) || 0) > (modTime(o.mod_date) || 0)) by.set(x.notam_id, x); }
    list.length = 0; list.push(...by.values());
    writeJson(fm, cache, { v: CACHE_SCHEMA, t: Date.now(), list });
    return { list, t: Date.now(), cached: false };
  } catch (e) {
    console.log(`TFR list: ${e}`);
    const c = readJson(fm, cache);
    const age = c ? Date.now() - num(c.t) : NaN;
    if (c && c.v === CACHE_SCHEMA && Array.isArray(c.list) && c.list.every((x) => x && typeof x.notam_id === "string" && /^\d\/\d+$/.test(x.notam_id)) &&
        age >= 0 && age <= TFR_CACHE_HOURS * 3600000) return { list: c.list, t: c.t, cached: true };
    return null;
  }
}

// TFRs with no map area that are listed in a far-away state: shown, but listed only (your choice).
// State centers are approximate; FAR_STATE_NM is generous so a state next door never counts as far.
const FAR_STATE_NM = 600;
const STATE_CENTERS = { AL:[32.8,-86.8],AK:[64,-150],AZ:[34.3,-111.7],AR:[34.9,-92.4],CA:[37.2,-119.5],CO:[39,-105.5],CT:[41.6,-72.7],DE:[39,-75.5],
  DC:[38.9,-77],FL:[28.6,-82.4],GA:[32.7,-83.4],HI:[20.8,-156.3],ID:[44.4,-114.6],IL:[40,-89.2],IN:[39.9,-86.3],IA:[42.1,-93.5],KS:[38.5,-98.4],
  KY:[37.5,-85.3],LA:[31.1,-92],ME:[45.4,-69.2],MD:[39,-76.8],MA:[42.3,-71.8],MI:[44.3,-85.4],MN:[46.3,-94.3],MS:[32.7,-89.7],MO:[38.4,-92.5],
  MT:[47,-109.6],NE:[41.5,-99.8],NV:[39.3,-116.6],NH:[43.7,-71.6],NJ:[40.2,-74.7],NM:[34.4,-106.1],NY:[42.9,-75.5],NC:[35.6,-79.4],ND:[47.5,-100.5],
  OH:[40.3,-82.8],OK:[35.6,-97.5],OR:[43.9,-120.6],PA:[40.9,-77.8],RI:[41.7,-71.5],SC:[33.9,-80.9],SD:[44.4,-100.2],TN:[35.9,-86.4],
  TX:[31.5,-99.3],UT:[39.3,-111.7],VT:[44.1,-72.7],VA:[37.5,-78.9],WA:[47.4,-120.5],WV:[38.6,-80.6],WI:[44.6,-89.9],WY:[43,-107.6],PR:[18.2,-66.5] };

// Saved detail files of TFRs no longer in the FAA's list are deleted (review of #151, Dec 2026: nothing
// removed them, so the folder grew with every TFR ever seen). Only called with a list downloaded just
// now, never a saved one; at most TFR_PRUNE_MAX files a run, the rest next time. Returns how many.
const TFR_PRUNE_MAX = 200;
function pruneTfrFiles(fm, list) {
  let n = 0;
  try {
    const dir = fm.joinPath(fm.documentsDirectory(), "notam-tfr");
    if (!fm.fileExists(dir)) return 0;
    const keep = new Set(list.map((t) => String(t.notam_id).replace("/", "_")));
    for (const f of fm.listContents(dir)) {
      const m = String(f).match(/^(\d_\d+)\.xml(\.json)?$/);
      if (!m || keep.has(m[1])) continue;           // anything that isn't one of these files is left alone
      if (n >= TFR_PRUNE_MAX) break;
      try { fm.remove(fm.joinPath(dir, f)); n++; } catch (e) { /* next run */ }
    }
  } catch (e) { /* the saved files are optional */ }
  return n;
}

function tfrCached(fm, id) {
  try {
    const path = fm.joinPath(fm.joinPath(fm.documentsDirectory(), "notam-tfr"), `${id.replace("/", "_")}.xml`);
    return fm.fileExists(`${path}.json`);   // queue order only: saved ones first
  } catch (e) { return false; }
}

async function fetchTfrs(now, ap) {
  if (num(ap.lat) === null || num(ap.lon) === null || Math.abs(ap.lat) > 90 || Math.abs(ap.lon) > 180) {
    return { state: "unavailable", items: [], t: null, why: "no airport position" };
  }
  const here = { lat: ap.lat, lon: ap.lon };
  const fm = FileManager.local();
  const L = await tfrList(fm);
  if (!L) return { state: "unavailable", items: [], t: null, why: "TFR list unavailable" };
  const items = [];
  let failed = 0, skipped = 0, national = 0, badArea = 0, savedUsed = 0, oldest = Infinity;
  // Saved details first (no download), then the rest
  const unmappedIds = [], farIds = [];
  // Each entry's file checked once (review of #138: the sort had checked the same files again and
  // again), then a stable split: saved ones first, each group in the list's own order
  const isSaved = L.list.map((t) => tfrCached(fm, t.notam_id));
  const queue = [...L.list.filter((_, i) => isSaved[i]), ...L.list.filter((_, i) => !isSaved[i])];
  const one = async (t) => {
    let x;
    let outdated = false;
    try {
      const d = await loadTfrDetail(fm, t.notam_id, modTime(t.mod_date), t.mod_date);
      x = d.x;
      if (d.saved && Number.isFinite(d.t)) { savedUsed++; oldest = Math.min(oldest, d.t); }
      if (d.outdated) { outdated = true; failed++; }
    } catch (e) { failed++; return; }
    const uas = /^UAS/i.test(String(t.type || ""));
    // Every area is accounted for: mapped (checked), no outline (unmapped) or unreadable (partial)
    let areas = 0, mapped = 0, broken = 0, noOutline = 0;
    const alts = new Set(), keep = [];
    const groups = x.split(/<(?:\w+:)?TFRAreaGroup(?:\s[^>]*)?>/).slice(1);
    for (const g of groups) {
      // Every merged outline in the group (normally one), each checked on its own
      const outs = g.split(/<(?:\w+:)?abdMergedArea(?:\s[^>]*)?>/).slice(1).map((s) => s.split(/<\/(?:\w+:)?abdMergedArea>/)[0]);
      if (!outs.length) { if (noMapArea(g)) noOutline++; else broken++; continue; }
      for (const area of outs) {
        const lats = tag(area, "geoLat"), lons = tag(area, "geoLong");
        const avx = (area.match(/<(?:\w+:)?Avx[\s>]/g) || []).length;
        if (avx && avx !== lats.length) { broken++; continue; }          // a point without readable coordinates
        const poly = lats.map((la, i) => ({ lat: coord(la, "lat"), lon: coord(lons[i], "lon") }));
        const distinct = new Set(poly.map((v) => `${v.lat},${v.lon}`)).size;
        if (lats.length !== lons.length || poly.length < 3 || distinct < 3 || poly.some((v) => !Number.isFinite(v.lat) || !Number.isFinite(v.lon)) ||
            polyArea(poly) < 0.01) { broken++; continue; }
        mapped++;
        const effS = tag(g, "dateEffective")[0], expS = tag(g, "dateExpire")[0];
        // Real files: "2026-11-01T07:00:00" (UTC, no zone letter). A time that already ends in Z or
        // an offset is read as written. Missing, impossible or reversed times: "dates unclear", kept.
        const utc = (s) => { const v = String(s || "").trim(); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(v)) return NaN;
          const [y, mo, d, h, mi] = v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/).slice(1).map(Number);
          if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate() || h > 23 || mi > 59) return NaN;
          return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(v) ? v : `${v}Z`); };
        const eff = utc(effS), exp = utc(expS);
        const timesBad = !Number.isFinite(eff) || !Number.isFinite(exp) || exp <= eff;
        if (!timesBad && exp <= now) continue;
        if (!timesBad && eff > now + UPCOMING_HRS * 3600000) continue;
        const r = polyDist(here, poly);
        if (r.d > TFR_RADIUS_NM + EDGE_NM) continue;                     // margin: distance is an estimate
        areas++;
        const altHere = `${altText(tag(g, "valDistVerLower")[0], tag(g, "uomDistVerLower")[0], tag(g, "codeDistVerLower")[0], true)}–` +
          `${altText(tag(g, "valDistVerUpper")[0], tag(g, "uomDistVerUpper")[0], tag(g, "codeDistVerUpper")[0], false)}`;
        alts.add(altHere);
        const shape = poly.map((v) => `${v.lat.toFixed(4)},${v.lon.toFixed(4)}`).join(";");   // outline identity
        keep.push({ ...r, eff, exp, active: timesBad || eff <= now, timesBad, sched: /TRUE/i.test(tag(g, "isScheduledTfrArea")[0] || ""), alt: altHere,
          shape });
      }
    }
    if (!groups.length) { badArea++; return; }                         // no area structure: unreadable
    if (broken) badArea++;                                             // an outline that couldn't be read
    if (noOutline) {
      // Areas without an outline: "USA" = nationwide notice; otherwise it can't be placed (unmapped),
      // even when the same TFR has other, mapped areas
      if (String(t.state || "").toUpperCase() === "USA" && !mapped) national++;
      else {
        // Listed in a state whose center is more than FAR_STATE_NM away (e.g. Washington DC rules
        // seen from Texas): listed only, doesn't hold back green (your choice). Otherwise: unmapped.
        const st = String(t.state || "").toUpperCase(), c = STATE_CENTERS[st];
        const label = `${t.notam_id}${st ? " " + st : ""}${mapped ? " (part)" : ""}`;
        if (c && !mapped && distNm(here, { lat: c[0], lon: c[1] }) > FAR_STATE_NM) farIds.push(label);
        else unmappedIds.push(label);
      }
    }
    // Every qualifying area is its own item (own distance, altitudes and times); sorting and space
    // decide what shows. Only truly identical areas (same outline, altitudes, times and schedule) are merged.
    const seenA = new Set();
    for (const a of keep.sort((p, q) => (q.active - p.active) || p.d - q.d)) {
      const key = `${a.shape}|${a.alt}|${a.eff}|${a.exp}|${a.sched}`;
      if (seenA.has(key)) continue;
      seenA.add(key);
      // Inside (airport within the outline) vs near the edge
      const where = a.d === 0 ? "over the airport (inside)" : a.d < 1 ? `edge <1 nm ${dirOf(a.brg)}` : `${Math.round(a.d)} nm ${dirOf(a.brg)}`;
      items.push({ cat: "tfr", sev: a.d <= TFR_NEAR_NM + EDGE_NM ? "red" : "orange", head: uas ? "UAS TFR" : "TFR",
        text: `${outdated ? "OUTDATED COPY: " : ""}${uas ? "UAS TFR (verify if it applies to you)" : `${titleCase(t.type)} TFR`} ${where}`,
        sub: `${a.alt}${areas > 1 ? ` · ${areas} areas${alts.size > 1 ? ", altitudes differ" : ""}` : ""}`,
        d: a.d, start: a.timesBad ? now : a.eff, end: a.timesBad ? NaN : a.exp, badDates: a.timesBad, daily: a.sched,
        active: a.active, id: t.notam_id });
    }
  };
  const worker = async () => {
    while (queue.length) {
      const next = queue[0];
      if (remainingS() < 3 && !tfrCached(fm, next.notam_id)) { skipped += queue.length; queue.length = 0; return; }
      await one(queue.shift());
    }
  };
  await Promise.all(Array.from({ length: TFR_PARALLEL }, worker));
  if (!L.cached) { const gone = pruneTfrFiles(fm, L.list); if (gone) console.log(`TFRs: ${gone} saved files of ended TFRs removed`); }
  const missing = failed + skipped;
  // Unmapped TFRs don't make the check partial (they can never be placed); they're shown on every size
  return { state: missing || badArea ? "incomplete" : "current", cached: L.cached, items, t: L.t,
    missing, badArea, unmapped: unmappedIds.length, unmappedIds, far: farIds.length, farIds, national, savedUsed, oldest: Number.isFinite(oldest) ? oldest : null };
}

// ---------- Ordering and text ----------
function sortItems(items) {
  // Red before orange before reference; within each, active before upcoming, then category order
  const ap = (i) => (String(i.head || "").startsWith("AIRPORT CLOSED") ? 1 : 0);   // conditional ones too
  return items.sort((a, b) => SEV[b.sev] - SEV[a.sev] || (b.active - a.active) || ap(b) - ap(a) || CATS[a.cat].order - CATS[b.cat].order ||
    (a.d ?? 0) - (b.d ?? 0) || a.start - b.start);
}

// "6 PM", "Fri 6 PM", "Dec 18"
function whenText(ms) {
  const d = new Date(ms), now = new Date();
  const df = new DateFormatter();
  df.dateFormat = d.getMinutes() ? "h:mm a" : "h a";
  const time = df.string(d);
  if (d.toDateString() === now.toDateString()) return time;
  if (Math.abs(ms - now.getTime()) < 6 * 86400000) { df.dateFormat = "EEE"; return `${df.string(d)} ${time}`; }
  df.dateFormat = d.getFullYear() === now.getFullYear() ? "MMM d" : "MMM d, yyyy";
  return df.string(d);
}
// "until Fri 6 PM", "until ~Fri 6 PM" (estimated end), "permanent", "starts Mon 8 AM"
function timeText(it) {
  if (it.unverified) return "unverified record: see NOTAM";
  if (it.badDates && it.cachedTiming) {
    // The live dates are unreadable: the last readable timing, from the saved copy, said as cached
    const ct = it.cachedTiming, age = Number.isFinite(ct.t) ? ` ${ageText(ct.t)}` : "";
    const when = ct.start > Date.now() ? `starts ${whenText(ct.start)}` : ct.end === Infinity ? "permanent (PERM)" : `until ${ct.endEst ? "~" : ""}${whenText(ct.end)}`;
    return `dates unclear now · cached${age}: ${when}`;
  }
  if (it.badDates) return "dates unclear: see NOTAM";
  if (it.estPassed) return "est. end passed, still listed";
  if (!it.active) return `starts ${whenText(it.start)}`;
  if (it.daily) return "scheduled: verify active times";
  if (it.end === Infinity) return it.cat === "tfr" ? "end time unknown" : "permanent (PERM)";
  if (!Number.isFinite(it.end)) return "end time unknown";
  return `until ${it.endEst ? "~" : ""}${whenText(it.end)}`;
}
// An airspace notice's plain fields, when its text has exactly this shape (review of #155; owner, 20
// Dec 2026): "<what> WI AN AREA DEFINED AS <r>NM RADIUS OF <point> (<d>NM <dir> <ref>) <lower>-<upper>
// [schedule]". { what, where, alt, sched } or null: anything else is shown in the FAA's own words.
// Works on the text as the widget shows it (WI -> within, DLY -> daily, FT -> ft).
function airspaceFields(text) {
  const m = String(text || "").match(/^([A-Z][A-Z /-]{1,40}?) (?:WI|within) AN? AREA DEFINED AS (\d*\.?\d+) ?NM RADIUS OF \S+ \((\d*\.?\d+) ?NM ([NSEW]{1,3}) ([A-Z0-9]{3,4})\) (SFC|\d{1,5} ?(?:FT|ft)(?: (?:AGL|MSL))?)-(\d{1,5} ?(?:FT|ft)(?: (?:AGL|MSL))?|FL\d{3}|UNL)(?: (\S.*))?$/);
  if (!m) return null;
  const alt = (a) => a.replace(/(\d) ?(?:FT|ft)/, "$1 ft").replace(/\d{4,5}(?= ft)/, (n) => Number(n).toLocaleString("en-US"));
  const n = (v) => String(Number(v));
  const rest = (m[8] || "").trim();
  // "daily 1300-2100", "MON-FRI 1200-2359", "SAT SUN 1400-2000": NOTAM times are UTC, said so ("Z");
  // the days in plain case. Any other schedule text as written.
  const D = "MON|TUE|WED|THU|FRI|SAT|SUN";
  const sm = rest.match(new RegExp(`^(daily|DLY|(?:${D})(?:[- ,](?:${D}))*) (\\d{4})-(\\d{4})$`));
  const day = (x) => x.charAt(0) + x.slice(1).toLowerCase();
  const sched = !sm ? rest : `${/^(daily|DLY)$/.test(sm[1]) ? "daily" : sm[1].replace(new RegExp(D, "g"), day).replace(/-/g, "–").replace(/[ ,]+/g, ", ")} ${sm[2]}–${sm[3]}Z`;
  return { what: m[1].trim(), where: `${n(m[3])} NM ${m[4]} of ${m[5]} · ${n(m[2])} NM radius`, alt: `${alt(m[6])}–${alt(m[7])}`, sched };
}
// A limited procedure's text without its filler (owner, 19 Dec 2026): "IAP TULSA INTL, TULSA, OK.
// VOR/DME RWY 8, AMDT 4B... PROCEDURE NA." -> "VOR/DME RWY 8 (AMDT 4B): procedure NA". Only the exact
// shapes below are changed: the airport, city and state after IAP or ODP (this airport's own
// procedures: the widget's title names it), and "<procedure>, <amendment>... PROCEDURE NA." Anything
// else is shown as the FAA wrote it.
function procText(it) {
  const t = String((it && it.text) || "");
  if (!it || !/^PROCEDURE/.test(String(it.head || ""))) return t;
  const m = t.match(/^(?:IAP|ODP) [A-Z0-9 .'\/-]+, [A-Z .'-]+, [A-Z]{2}\.\s+(\S.*)$/);
  if (!m) return t;
  const p = m[1].match(/^([^.]+?), ((?:AMDT|ORIG)[ -]?[A-Z0-9-]*)\.\.\. PROCEDURE NA\.$/);
  return p ? `${p[1]} (${p[2]}): procedure NA` : m[1];
}
// Very short tag for the small widget's "+" line: "TWY K", "AWOS", "TFR 24 nm"
function shortTag(it) {
  if (it.cat === "tfr") return `${it.head === "UAS TFR" ? "UAS TFR" : "TFR"} ${it.d === 0 ? "here" : it.d < 1 ? "<1 nm" : `${Math.round(it.d)} nm`}`;
  if (it.cat === "other" && it.head) return titleCase(it.head.replace(/ \(COND\.\)$/, ""));   // "Obstacle", "Parachute Jumps"
  const m = it.text.match(/^(RWY|TWY) ([A-Z0-9/]+)/);
  if (m) return `${m[1]} ${m[2]}`;
  const k = it.text.match(/\b(AWOS\/ASOS|AWOS|ASOS|ATIS|CTAF|UNICOM|TWR|APCH|RCO|VOR|ILS|LOC|GS|DME|NDB|GPS)\b/);
  if (k) return k[1];
  return it.text.split(/[ ,.]/).slice(0, 2).join(" ");
}

// ---------- Widget ----------
// Text cut to a length that fits; anything cut ends "… READ FULL NOTAM"
const fit = (s, n) => (s.length <= n ? s : `${s.slice(0, Math.max(10, n - 19)).replace(/\s+\S*$/, "")} … READ FULL NOTAM`);
function txt(stack, str, size, weight, color, lines = 1) {
  const t = stack.addText(str);
  t.font = weight === "heavy" ? Font.heavySystemFont(size) : weight === "bold" ? Font.boldSystemFont(size)
    : weight === "semi" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = lines;
  t.minimumScaleFactor = 0.7;
  return t;
}

function widgetSize() {
  const fam = config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE;
  return ["large", "extraLarge"].includes(fam) ? "large" : fam === "medium" ? "medium" : "small";
}

// ---------- Nearest airport (NOTAM widget) ----------
// "NEAREST" here means the nearest actual airport in the Airport Directory data (every US
// airport with a runway), not the nearest one that reports weather. A small index of airport
// positions is built from that data once and rebuilt when the data is updated. Home bases
// (TDW) still win within 3 nm. No Airport Directory data: the nearest weather-reporting
// airport is used, and the widget says so.
let NEAREST_NOTE = "";
let SEARCH_DONE = false;             // set when the run moves on; a late lookup can't change the airport then
const pick = (id, backup) => { if (!SEARCH_DONE) setStation(id, backup); return !SEARCH_DONE; };
// Stops waiting after s seconds. It does not cancel the request itself (Scriptable can't), so the
// run budget is a best-effort limit: each request also gets a timeout from the time left.
// The timer is cleared when the step finishes first, so it never fires later in the run
// Stops waiting after s seconds. It does not cancel the work itself (Scriptable can't cancel a
// request: it may still finish later). The timer is stopped as soon as the work finishes, either way.
const withTimeout = (p, s) => {
  let tm = null;
  return Promise.race([p, new Promise((_, rej) => { tm = Timer.schedule(Math.max(500, s * 1000), false, () => rej(new Error("timeout"))); })])
    .finally(() => { try { if (tm && tm.invalidate) tm.invalidate(); } catch (e) { /* already fired */ } });
};
let LOCATION_WHY = "";   // why the location fix failed, when it did
let LOCATION_FIX = "";   // what to change in Settings, when the cause is a setting
// iOS's reason for no fix, in words, with the Settings change when that's the cause. Location
// Services off for the whole phone, or not allowed for Scriptable (iOS's "denied" error, Core
// Location error 1), or no position yet (error 0); anything else is shown as iOS gave it.
function locationWhy(msg) {
  if (/^timeout$/.test(msg)) return "no fix in 9 s";
  if (/bad fix/.test(msg)) return "invalid position";
  if (/location services (are |is )?(off|disabled)/i.test(msg)) {
    LOCATION_FIX = "Settings › Privacy & Security › Location Services";
    return "Location Services off";
  }
  if (/denied|not (been )?(authori[sz]ed|allowed)|kCLErrorDomain error 1\b/i.test(msg)) {
    LOCATION_FIX = "Settings › Apps › Scriptable › Location";
    return "Location not allowed for Scriptable";
  }
  if (/kCLErrorDomain error 0\b/.test(msg)) return "no GPS fix yet";
  return `iOS: ${msg.replace(/\s+/g, " ").slice(0, 60) || "no reason given"}`;
}
async function resolveNearestAirport() {
  if (!NEAREST) return;
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), "nearest-location.json");
  let loc = null;
  try {
    Location.setAccuracyToThreeKilometers();
    const l = await withTimeout(Location.current(), Math.max(1, Math.min(9, remainingS() - 12)));
    const la = num(l && l.latitude), lo = num(l && l.longitude);
    if (la === null || lo === null || Math.abs(la) > 90 || Math.abs(lo) > 180 || (la === 0 && lo === 0)) throw new Error("bad fix");
    loc = { lat: l.latitude, lon: l.longitude };
    writeJson(fm, cache, { lat: loc.lat, lon: loc.lon, t: Date.now() });
  } catch (e) {
    // Why there's no fix, shown on the widget: iOS's own message (e.g. permission denied), a bad
    // position, or no answer in time
    const msg = String(e && e.message || e || "");
    LOCATION_WHY = locationWhy(msg);
    console.log(`Location: ${msg}`);
    const s = readJson(fm, cache);
    const age = s ? Date.now() - num(s.t) : NaN, la = s ? num(s.lat) : null, lo = s ? num(s.lon) : null;
    if (age >= -300000 && age < 12 * 3600000 && la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
      loc = { lat: la, lon: lo };
      LOCATION_OLD = true;
    }
  }
  if (SEARCH_DONE) return;
  if (!loc) {
    LABEL = "TDW (no GPS)";
    // The Settings path only fits beside the reason on the medium and large widgets
    const small = (config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE) === "small";
    const fix = LOCATION_FIX && !small ? ` · fix: ${LOCATION_FIX}` : "";
    NEAREST_NOTE = LOCATION_FIX ? `${LOCATION_WHY}: showing TDW${fix}` : `No location (${LOCATION_WHY || "unknown"}): showing TDW`;
    return;
  }
  for (const h of HOME_BASES) {
    if (distNm(loc, h) <= 3) {
      if (pick(h.station, null)) { NEAREST_NM = distNm(loc, h); if (LOCATION_OLD) NEAREST_NOTE = `Using last saved location (${LOCATION_WHY || "no GPS fix"})`; }
      return;
    }
  }
  const idx = await airportIndex();
  if (idx && idx.length) {
    let best = null, bd = Infinity;
    for (const [code, la, lo] of idx) { const d = distNm(loc, { lat: la, lon: lo }); if (d < bd) { bd = d; best = realCode(code); } }
    if (best) {
      if (!pick(best, null)) return;
      NEAREST_NM = bd;
      if (bd > 3) LABEL += ` ${Math.round(bd)}nm`;
      if (LOCATION_OLD) NEAREST_NOTE = `Using last saved location (${LOCATION_WHY || "no GPS fix"})`;
      return;
    }
  }
  // No airport data: nearest weather-reporting airport, from the same location (no second GPS request)
  // stationsNear (shared code) uses its own 8 s timeout per try, up to 2 tries: only started with room for both
  const mets = remainingS() > 18 ? await stationsNear(loc, "metar") : [];
  if (mets.length && pick(mets[0].id, null)) {
    NEAREST_NM = mets[0].d;
    if (mets[0].d > 3) LABEL += ` ${Math.round(mets[0].d)}nm`;
    NEAREST_NOTE = `Nearest weather-reporting airport (run Airport Directory for all airports)${LOCATION_OLD ? " · last saved location" : ""}`;
  } else if (!SEARCH_DONE) { LABEL = "TDW"; NEAREST_NOTE = "No airport found nearby: showing TDW"; }
}

// ---------- Airport position (NOTAM widget) ----------
// Only the airport's position is needed (to measure TFR distances). From, in order: the exact
// records in KNOWN_AIRPORTS, your Airport Directory data, or the FAA airport feed, whose record
// must name this airport. Anything unproven: no position (TFRs then show as unavailable).
const posOk = (la, lo) => la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0);
async function loadPosition(id) {
  const k = KNOWN_AIRPORTS[id];
  if (k && posOk(num(k.lat), num(k.lon))) return { lat: num(k.lat), lon: num(k.lon), src: "known" };
  const off = await loadOffline(id);
  if (off && posOk(num(off.lat), num(off.lon))) return { lat: num(off.lat), lon: num(off.lon), src: "Airport Directory" };
  if (remainingS() < 6) return null;
  try {
    const req = new Request(`https://aviationweather.gov/api/data/airport?ids=${encodeURIComponent(id)}&format=json`);
    req.timeoutInterval = timeoutS();
    req.headers = { "User-Agent": AWC_AGENT, Accept: "application/json" };
    const data = await req.loadJSON();
    const a = Array.isArray(data) && data.length === 1 ? data[0] : null;
    // The record must name the airport asked for; no name, no position
    if (!namesAirport(a, id)) return null;
    const la = num(a.lat), lo = num(a.lon);
    return posOk(la, lo) ? { lat: la, lon: lo, src: "FAA airport feed" } : null;
  } catch (e) { return null; }
}

// ---------- Source status ----------
// Times on the widget are the phone's local time; the zone is shown with the update time.
function clock(ms, zone = false) {
  const df = new DateFormatter();
  df.dateFormat = zone ? "h:mm a zzz" : "h:mm a";
  return df.string(new Date(ms));
}
const ageText = (ms) => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); 
  // Hours and minutes (owner, 19 Dec 2026): it had been rounded to the nearest hour (2 h 29 min read "2 h old")
  return m < 60 ? `${m} min old` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""} old`; };
// "NOTAMs 8:05 PM", "NOTAMs cached 2 h old", "NOTAMs partial (60 of 135)", "TFRs partial (3 unread,
// 1 unmapped)", "TFRs cached 2 h old, partial (...)", "NOTAMs unavailable"
// short: the saved-details note in fewer words (the large widget's one-line status, 14 Dec 2026)
function srcText(name, s, short = false) {
  if (s.state === "unavailable") return `${name} UNAVAILABLE`;
  let when = s.state === "cached" || s.cached ? `CACHED ${ageText(s.t)}` : `CURRENT ${clock(s.t)}`;
  // TFR list downloaded now, but some area details from saved files: say how old the oldest is
  if (name === "TFRs" && s.savedUsed && s.oldest) when += short ? ` (${s.savedUsed} details saved, ≤${ageText(s.oldest)})` : ` (list; ${s.savedUsed} details saved, up to ${ageText(s.oldest)})`;
  if (s.state !== "incomplete") return `${name} ${when}`;
  if (name === "NOTAMs") return `${name} PARTIAL (${s.got} of ${s.total ?? "?"}) ${clock(s.t)}${s.cachedN ? ` + ${s.cachedN} CACHED ${ageText(s.cachedT)}` : ""}`;
  const bits = [s.missing ? `${s.missing} unread` : "", s.badArea ? `${s.badArea} unreadable area` : ""].filter(Boolean);
  return `${name} ${s.cached ? `CACHED ${ageText(s.t)}, ` : ""}PARTIAL (${bits.join(", ")})${s.cached ? "" : ` ${clock(s.t)}`}`;
}
// TFRs that can't be placed on a map: "12 nationwide · 2 unmapped TFRs: check briefing"
function tfrNotes(ctx, short = false) {
  const s = ctx.tfr, b = [];
  if (s.unmapped) b.push(`${s.unmapped} unmapped`);
  if (s.national) b.push(`${s.national} nationwide`);
  if (s.far) b.push(`${s.far} far by state center`);
  return b.length ? `${short ? "TFRs not mapped" : "TFRs without a map area"}: ${short ? b.join(" · ").replace(" far by state center", " far") : b.join(" · ")} (check briefing)` : "";
}
const srcOk = (s) => s.state === "current" && !s.cached;
function sourcesLine(ctx) {
  return `${srcText("NOTAMs", ctx.notam)} · times ${clock(Date.now(), true).split(" ").pop()}`;
}
// Green needs both sources complete AND every TFR placed: nationwide or unmapped notices left over
// mean the area check isn't complete, so no green
// (nationwide and far-away notices are listed in the footer but don't hold back green: your choice)
const tfrCovered = (ctx) => srcOk(ctx.tfr) && !ctx.tfr.unmapped;
// ...and no airport fallback (saved location, weather-airport substitute, timed-out search, TDW)
const allOk = (ctx) => srcOk(ctx.notam) && tfrCovered(ctx) && !ctx.ap.fallback;
const ADVISORY = "Advisory only · airport area, not a route · full briefing required";

function header(w, ctx, right) {
  const h = w.addStack();
  h.centerAlignContent();
  txt(h, `📋 ${ctx.ap.label} NOTAMs`, 13, "bold", COL.white);
  h.addSpacer();
  txt(h, right, 10, "", COL.label);
}

// Small widget footer: the same information as footer() below, compacted to fit: one status line
// for both sources, any warnings, then a short advisory
function footerSmall(w, ctx) {
  const st = (n, s) => `${n} ${s.state === "current" && !s.cached ? "✓" : s.state === "unavailable" ? "✗" :
    s.state === "incomplete" ? (s.cached || s.cachedN ? "partial+cached" : "partial") : "cached"}`;
  txt(w, `${allOk(ctx) ? "" : "⚠️ "}${st("NOTAMs", ctx.notam)} · ${st("TFRs", ctx.tfr)} · ${clock(Date.now(), true)}`, 9, "", allOk(ctx) ? COL.label : COL.orange, 2);
  if (ctx.tfr.unmapped) txt(w, `⚠️ ${ctx.tfr.unmapped} unmapped TFR${ctx.tfr.unmapped > 1 ? "s" : ""}`, 9, "", COL.orange);
  // Nationwide and far-away notices: listed, plain (they don't hold back green: your choice)
  const nf = [ctx.tfr.national ? `${ctx.tfr.national} national` : "", ctx.tfr.far ? `${ctx.tfr.far} distant` : ""].filter(Boolean);
  if (nf.length) txt(w, `TFRs not mapped: ${nf.join(" · ")}`, 9, "", COL.label);
  if (ctx.note) txt(w, `📍 ${ctx.note}`, 9, "", COL.orange, 2);
  txt(w, "Advisory only · full briefing required", 9, "", COL.label);
}
// Footer (medium and large): NOTAMs, TFRs (each on its own line), unplaced TFR notices, airport
// fallback, then the advisory. These are never dropped; the item lists above make room for them.
// compact (large widget; review, 14 Dec 2026: the footer took five lines and squeezed the restriction
// boxes above it): NOTAMs and TFRs status on one line (amber with ⚠️ when either isn't current and
// complete; each still says CURRENT, CACHED, PARTIAL or UNAVAILABLE), the TFR note shorter
function footer(w, ctx, size = 10, compact = false) {
  if (compact) {
    const ok = srcOk(ctx.notam) && srcOk(ctx.tfr), tf = ctx.tfr;
    const z = clock(Date.now(), true).split(" ").pop();
    // Both NOTAMs and TFRs current and complete (owner, 16 Dec 2026, option C): one line, 10 pt, with the
    // TFRs that can't be mapped after the time; amber with ⚠️ when any is unmapped (they hold back green),
    // grey when there are only nationwide or far-away notices. The saved-details note is dropped (saved
    // TFR details are reused only while the FAA list shows them unchanged)
    if (ok) {
      const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
      // The unmapped count isn't repeated here (owner, 19 Dec 2026: the TFR box just above says "3
      // unmapped", and with it the line wrapped for two words); the ⚠️ and amber still mark it
      const rest = [tf.national ? `${tf.national} nationwide` : "", tf.far ? `${tf.far} far` : ""].filter(Boolean);
      const bits = rest.length ? [`TFRs: ${rest.join(", ")}`] : tf.unmapped ? [`${pl(tf.unmapped, "TFR")} unmapped`] : [];
      // "as of": the time the NOTAMs and TFRs were fetched (owner, 21 Dec 2026, option A: "Current" left
      // the reader to work out that it meant how fresh the data is)
      const when = ctx.notam.t && tf.t && clock(ctx.notam.t) !== clock(tf.t)
        ? `NOTAMs as of ${clock(ctx.notam.t)}, TFRs ${clock(tf.t)} ${z}` : `${bits.length ? "NOTAMs" : "NOTAMs & TFRs"} as of ${clock(tf.t || ctx.notam.t)} ${z}`;
      txt(w, `${tf.unmapped ? "⚠️ " : ""}${when}${bits.length ? ` · ${bits.join(", ")}` : ""}`,
        10, "", tf.unmapped ? COL.orange : COL.label, 2);
    } else {
      // Cached, partial or unavailable: each source says which, as before, and the TFR notes on their own line
      txt(w, `⚠️ ${srcText("NOTAMs", ctx.notam)} · ${srcText("TFRs", tf, true)} · ${z}`, 10, "", COL.orange, 2);
      const n = tfrNotes(ctx, true), warnN = tf.unmapped;
      if (n) txt(w, `${warnN ? "⚠️ " : ""}${n}`, 10, "", warnN ? COL.orange : COL.label, 1);
    }
    if (ctx.note) txt(w, `📍 ${ctx.note}`, 10, "", COL.orange, 2);
    // Centered, 9 pt grey, each point starting with a capital, like the other large widgets' bottom
    // lines (owner, 16 Dec 2026); the medium and small widgets keep theirs
    // Bottom line: the same distance from the bottom edge in the four large widgets (14 pt) and 4 pt clear of the line above (owner, 21 Dec 2026)
    w.addSpacer(4);
    const adv = w.addStack();
    adv.addSpacer();
    txt(adv, "Advisory only · Airport area, not a route · Full briefing required", 9, "", COL.label, 1);
    adv.addSpacer();
    return;
  }
  txt(w, `${srcOk(ctx.notam) ? "" : "⚠️ "}${sourcesLine(ctx)}`, size, "", srcOk(ctx.notam) ? COL.label : COL.orange, 2);
  txt(w, `${srcOk(ctx.tfr) ? "" : "⚠️ "}${srcText("TFRs", ctx.tfr)}`, size, "", srcOk(ctx.tfr) ? COL.label : COL.orange, 2);
  const n = tfrNotes(ctx);
  const warnN = ctx.tfr.unmapped;                                  // nationwide / far-away only: plain, listed
  if (n) txt(w, `${warnN ? "⚠️ " : ""}${n}`, size, "", warnN ? COL.orange : COL.label, 2);
  if (ctx.note) txt(w, `📍 ${ctx.note}`, size, "", COL.orange, 2);
  txt(w, ADVISORY, size, "", COL.label, 2);
}
const footerLines = (ctx) => 3 + (tfrNotes(ctx) ? 1 : 0) + (ctx.note ? 1 : 0);
// Small widget footer lines (status, unmapped, national/distant, note, advisory)
const smallFooterLines = (ctx) => 2 + (ctx.tfr.unmapped ? 1 : 0) + (ctx.tfr.national || ctx.tfr.far ? 1 : 0) + (ctx.note ? 2 : 0);

// "No priority NOTAMs" is said only when both sources are current and complete
function allClear(ctx) {
  if (!srcOk(ctx.notam)) return { text: ctx.notam.state === "unavailable" ? "NOTAMs unavailable" : "Check NOTAMs", color: COL.orange };
  if (!srcOk(ctx.tfr)) return { text: "TFR check incomplete", color: COL.orange };
  if (!tfrCovered(ctx)) return { text: "No priority NOTAMs or mapped TFRs found; some TFRs unplaced", color: COL.orange };
  if (ctx.ap.fallback) return { text: "No priority NOTAMs found: check airport", color: COL.orange };
  return { text: `No priority NOTAMs or mapped TFRs found`, color: COL.green };
}

// Header counts: "active" = in effect now with no schedule or record doubts; scheduled or
// unverified ones are counted apart ("sched / check"), upcoming = starts within UPCOMING_HRS
function counts(items, long) {
  const now = items.filter((i) => i.active), firm = now.filter((i) => !i.daily && !i.badDates).length;
  const soft = now.length - firm, up = items.length - now.length;
  return `${firm} active${soft ? ` · ${soft} ${long ? "sched/check" : "sched"}` : ""}${up ? ` · ${up} ${long ? "upcoming" : "up"}` : ""}`;
}
// Small: the single most important item, big; the next ones as short tags
function buildSmall(w, ctx) {
  const top = ctx.items.filter((i) => i.sev !== "info");
  header(w, ctx, counts(ctx.items, false));
  w.addSpacer(8);
  if (!top.length) {
    const c = allClear(ctx);
    txt(w, c.text, 15, "heavy", c.color, 2);
    w.addSpacer(2);
    txt(w, !allOk(ctx) ? "Get a full briefing" : ctx.items.length ? `${ctx.items.length} other` : `None now or within ${UPCOMING_HRS} h`, 11, "", COL.label);
  } else {
    const it = top[0];
    txt(w, it.head || CATS[it.cat].big, 11, "bold", sevColor(it.sev));
    // Footer lines are reserved first: a bigger footer means fewer lines for the item
    const room = smallFooterLines(ctx) > 3;
    txt(w, fit(it.text, room ? 48 : 70), 14, "heavy", COL.white, room ? 2 : 3);   // closure conditions kept when possible
    if (it.sub) txt(w, fit(it.sub, 40), 11, "semi", COL.text, 1); // TFR altitudes
    txt(w, `${it.id ? `${it.id} · ` : ""}${it.cached ? `cached ${typeof it.cached === "number" ? ageText(it.cached) : ""} · ` : ""}${timeText(it)}`, 11, "", COL.label);
    if (top.length > 1) {
      w.addSpacer(3);
      const n = smallFooterLines(ctx) > 3 || it.sub ? 1 : 3;  // fewer tags when warnings need the room
      txt(w, `+${top.length - 1} more: ${top.slice(1, 1 + n).map(shortTag).join(" · ")}${top.length - 1 > n ? " …" : ""}`, 11, "semi", COL.orange);
    }
  }
  w.addSpacer();
  footerSmall(w, ctx);
}

// Medium: the three most important items, each with when it ends
function buildMedium(w, ctx) {
  const room = footerLines(ctx) > 3 ? 2 : 3;                    // fewer rows when warnings need the room
  const shown = ctx.items.slice(0, room);
  const more = ctx.items.length - shown.length;
  const morePri = ctx.items.slice(room).filter((i) => i.sev !== "info").length;
  header(w, ctx, `${counts(ctx.items, true)}${more > 0 ? ` · +${more} not shown${morePri ? ` (${morePri} priority)` : ""}` : ""}`);
  w.addSpacer(7);
  if (!shown.length) {
    const c = allClear(ctx);
    txt(w, c.text, 14, "heavy", c.color, 2);
    w.addSpacer(2);
    txt(w, allOk(ctx) ? `None now or within ${UPCOMING_HRS} h` : "Can't confirm: get a full briefing", 11, "", COL.label);
  }
  shown.forEach((it, i) => {
    if (i > 0) w.addSpacer(4);
    const row = w.addStack();
    row.centerAlignContent();
    const bar = row.addStack();
    bar.size = new Size(3, 26);
    bar.backgroundColor = it.sev === "info" ? COL.card : sevColor(it.sev);
    row.addSpacer(7);
    const body = row.addStack();
    body.layoutVertically();
    txt(body, fit(it.text, 90), 12, "semi", it.sev === "info" ? COL.text : COL.white, 2);
    txt(body, `${it.cached ? `Cached ${typeof it.cached === "number" ? ageText(it.cached) : ""} · ` : ""}${it.active ? "" : "Upcoming · "}${it.id ? `${it.id} · ` : ""}${CATS[it.cat].label}${it.sub ? ` · ${it.sub}` : ""} · ${timeText(it)}`, 10, "", COL.label);
    row.addSpacer();
  });
  w.addSpacer();
  footer(w, ctx, 9);
}

// Large: one box per category, worst first inside each
function buildLarge(w, ctx) {
  header(w, ctx, counts(ctx.items, true));
  w.addSpacer(7);
  for (const cat of ["rwy", "twy", "lgt", "fuel", "nav", "tfr"]) {
    const list = ctx.items.filter((i) => i.cat === cat);
    const worst = list.length ? list[0].sev : null;          // items are already in priority order
    const src = cat === "tfr" ? ctx.tfr : ctx.notam;
    const outer = w.addStack();                              // full-width box: content + flexible spacer
    outer.setPadding(5, 9, 5, 9);
    outer.cornerRadius = 9;
    outer.backgroundColor = worst === "red" ? COL.redBg : worst === "orange" ? COL.orangeBg : COL.card;
    const box = outer.addStack();
    box.layoutVertically();
    outer.addSpacer();
    const top = box.addStack();
    // A restriction with a heading (closed, limited ...): the affected runway or taxiway and the
    // action first, in its color, in place of the category name; the details below it (owner,
    // 13 Dec 2026, option B: the operative text had been cut off)
    const lead = cat !== "tfr" && list.length && list[0].head && list[0].sev !== "info" ? list[0] : null;
    const where = lead ? (lead.text.match(/^(RWY|TWY) [A-Z0-9/]+/) || [""])[0] : "";
    // Not at the start of the text (e.g. "PETERSON SPACE FORCE BASE: ... RWY 17L/35R CLSD"): the
    // runway or taxiway named in the heading anyway, and the detail line keeps the full text
    const named = !lead || where ? "" : ((/^RUNWAY/.test(lead.head) ? lead.text.match(/\bRWY [0-9]{1,2}[LRC]?(\/[0-9]{1,2}[LRC]?)?(?= (closed|CLSD|CLOSED)\b)/)
      : /^TAXIWAY/.test(lead.head) ? lead.text.match(/\bTWY [A-Z][A-Z0-9]*(?= (closed|CLSD|CLOSED)\b)/) : null) || [""])[0];
    const place = where || named;
    if (lead) txt(top, place ? `${place} ${lead.head.replace(/^(RUNWAY|TAXIWAY) /, "")}` : lead.head, 11, "bold", sevColor(lead.sev));
    else txt(top, cat === "tfr" ? `TFRs within ${TFR_RADIUS_NM} nm` : CATS[cat].label, 10, "", COL.label);
    // A category with nothing found: its result on the same line as its name (review, 14 Dec 2026), so
    // the boxes that do have NOTAMs keep room for their details (a closure's conditions)
    if (list.length) top.addSpacer();
    if (list.length > 1) txt(top, `+${list.length - 1} more`, 10, "", COL.label);
    if (!list.length) {
      top.centerAlignContent();
      top.addSpacer(6);
      // Green only when that source is current and complete
      // TFRs with no map area: their count leads the result (owner, 13 Dec 2026, option B), so "none
      // mapped" never reads as "none"
      const un = cat === "tfr" ? ctx.tfr.unmapped || 0 : 0;
      const what = cat === "tfr" ? (un ? `${un} unmapped · none mapped within ${TFR_RADIUS_NM} nm` : `No mapped TFRs found within ${TFR_RADIUS_NM} nm`) : "No NOTAMs found";   // the category's name is beside it
      // Green only when the whole check is complete; otherwise neutral gray (own source fine) or amber
      const ok = cat === "tfr" ? tfrCovered(ctx) : srcOk(src);
      const allGood = allOk(ctx);
      // TFR box: the plain result only; the unplaced-notice count is in the footer (no repeat, no cut-off)
      const qual = cat === "tfr" && srcOk(src) ? what
        : src.state === "unavailable" ? (cat === "tfr" ? "TFR check unavailable" : "NOTAMs unavailable")
        : src.state === "cached" || (src.cached && src.state === "current") ? `${what} (cached)` : `${what} (partial data)`;
      txt(top, ok ? what : qual, 12, "semi", ok ? (allGood ? COL.green : COL.text) : COL.orange);
      top.addSpacer();
    } else {
      const it = list[0];
      // The details without what the heading already says ("RWY 05/23", "closed")
      let detail = lead && where ? it.text.slice(where.length).replace(/^[\s,:-]+/, "") : it.text;
      if (lead && /CLOSED/.test(lead.head)) detail = detail.replace(/^closed\b[\s,:-]*/i, "");
      const bare = lead && !detail;           // nothing beyond the heading: "NOTAM 12/001 · until ..."
      if (bare) detail = it.id ? `NOTAM ${it.id}` : "see NOTAM";
      txt(box, `${[it.cached ? `Cached${typeof it.cached === "number" ? ` ${ageText(it.cached)}` : ""}` : "", it.active ? "" : "upcoming"].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase())}${it.cached || !it.active ? ": " : ""}${fit(detail, 100)}${it.id && !bare ? ` (${it.id})` : ""}${it.sub ? ` · ${it.sub}` : ""} · ${timeText(it)}`, 12, "semi", sevColor(it.sev), 2);
    }
    if (cat === "tfr" && ctx.tfr.unmappedIds && ctx.tfr.unmappedIds.length) txt(box, `Unmapped: ${ctx.tfr.unmappedIds.slice(0, 4).join(", ")}${ctx.tfr.unmappedIds.length > 4 ? " …" : ""}`, 9, "", COL.orange);
    if (cat === "tfr" && ctx.tfr.farIds && ctx.tfr.farIds.length) txt(box, `Far by state center (not mapped, not verified): ${ctx.tfr.farIds.slice(0, 4).join(", ")}${ctx.tfr.farIds.length > 4 ? " …" : ""}`, 9, "", COL.label);
    w.addSpacer(4);
  }
  // Other NOTAMs: significant ones (procedures, airspace, parachute jumps ...) are listed by name
  const other = ctx.items.filter((i) => i.cat === "other");
  const sig = other.filter((o) => o.sev !== "info");
  // The most important of them in a box of its own under the TFR result (review of #155; owner, 20
  // Dec 2026: it had been two small lines that ran into raw coordinates and cut off the schedule).
  // An airspace notice of the usual shape leads with what, where, altitude and schedule; anything
  // else keeps its own words, with when it ends and its number. Three text lines when few boxes
  // above have details, two when the widget is full.
  if (sig.length) {
    const it = sig[0], more = sig.length > 1 ? `+${sig.length - 1} more` : "";
    const busy = ["rwy", "twy", "lgt", "fuel", "nav"].filter((c) => ctx.items.some((i) => i.cat === c)).length >= 3;
    const outer = w.addStack();
    outer.setPadding(5, 9, 5, 9);
    outer.cornerRadius = 9;
    outer.backgroundColor = it.sev === "red" ? COL.redBg : COL.orangeBg;
    const box = outer.addStack();
    box.layoutVertically();
    outer.addSpacer();
    const top = box.addStack();
    const f = it.head === "AIRSPACE" && !it.badDates && !it.unverified && !it.cached ? airspaceFields(it.text) : null;
    const head = it.head ? it.head.toLowerCase().replace(/^./, (c) => c.toUpperCase()) : "Other";
    txt(top, f ? `${f.what} · ${f.where}` : head, 11, "bold", sevColor(it.sev));
    top.addSpacer();
    if (more) txt(top, more, 10, "", COL.label);
    // When it ends (or starts), without "scheduled: verify active times" where the schedule itself is shown
    const when = timeText(f && f.sched ? { ...it, daily: false } : it);
    const tail = `${when}${it.id ? ` (${it.id})` : ""}`;
    txt(box, f ? `${[f.alt, f.sched, tail].filter(Boolean).join(" · ")}` : `${it.cached ? "Cached: " : ""}${procText(it)} · ${tail}`, 10, "semi", sevColor(it.sev), f ? 2 : busy ? 2 : 3);
    w.addSpacer(4);
  }
  w.addSpacer();
  const ref = other.length - sig.length;
  if (ref > 0) txt(w, `+${ref} other NOTAM${ref > 1 ? "s" : ""} (reference)`, 10, "", COL.label);
  else if (!sig.length && srcOk(ctx.notam)) txt(w, "No other NOTAMs found", 10, "", COL.label);
  footer(w, ctx, 9, true);
}

function build(ctx) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [COL.bg1, COL.bg2];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60000);
  w.url = "https://notams.aim.faa.gov/notamSearch/";
  const size = widgetSize();
  if (size === "large") buildLarge(w, ctx);
  else if (size === "medium") buildMedium(w, ctx);
  else buildSmall(w, ctx);
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = COL.bg1;
  txt(w, `📋 ${LABEL} NOTAMs`, 12, "bold", COL.label);
  w.addSpacer(8);
  txt(w, `⚠️ ${msg}`, 12, "", COL.orange, 4);
  w.addSpacer();
  txt(w, ADVISORY, 9, "", COL.label, 2);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60000);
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
let widget;
try {
  // Airport choice and position, inside the run budget (each step gives up rather than hold up the widget)
  await withTimeout(resolveNearestAirport(), Math.max(1, remainingS() - 14)).catch((e) => {
    console.log(`Nearest: ${e}`);
    if (NEAREST) { NEAREST_NOTE = "Airport search timed out: showing TDW"; STATION = TDW.station; LABEL = "TDW"; }
  });
  SEARCH_DONE = true;                 // a lookup that finishes after this changes nothing
  timeStep("nearest");
  const ap0 = STATION;
  // One fixed airport for the rest of the run: code, label and position (null if unproven)
  const found = await withTimeout(loadPosition(ap0), Math.max(1, remainingS() - 12)).catch((e) => { console.log(`Airport: ${e}`); return null; });
  const pos = found ? { lat: found.lat, lon: found.lon } : { lat: null, lon: null };
  timeStep("airport");
  const AP = Object.freeze({ id: ap0, label: LABEL, ...pos, fallback: !!NEAREST_NOTE });
  const now = Date.now();
  // NOTAMs and TFRs at the same time; each keeps its own state, so one failing never hides the other
  const [notam, tfr] = await Promise.all([
    fetchNotams(AP).catch((e) => ({ state: "unavailable", list: [], t: null, why: String(e) })),
    fetchTfrs(now, AP).catch((e) => { console.log(`TFRs: ${e}`); return { state: "unavailable", items: [], t: null }; }),
  ]);
  timeStep("NOTAMs+TFRs");
  const items = sortItems([...notamItems(notam.list, now), ...tfr.items]);
  widget = build({ items, notam, tfr, ap: AP, note: NEAREST_NOTE });   // note fixed now too
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget(e.message || "No data");
}

timeStep("draw");
logTiming("TDW NOTAM");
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
