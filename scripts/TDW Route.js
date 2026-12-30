// Generated from src/widgets/route.js by src/build.mjs. Edit the files in src/, then run: node src/build.mjs
// TDW Route — large Home Screen widget for Scriptable: weather along your route
// Parameter: FROM [WAYPOINTS] TO ALTITUDE [departure] [IFR] [power] [FUEL] [RES], e.g. "T82 MTJ 14000", "TDW CDS SNL 9500",
// "TDW SAF FL150 +2H", "TDW LBB 9500 7:30PM" (up to 4 waypoint airports; straight legs between).
// Run in the Scriptable app, it asks for the route instead.
// Shows a cross-section of the route (terrain, your estimated climb/cruise/descent, model clouds,
// estimated icing, the freezing level, G-AIRMET icing/turbulence boxes, SIGMETs, CWAs, mountain
// obscuration, PIREPs of icing and turbulence), a surface strip from TAFs at your passing time,
// rows for current METARs and LAMP / GFS MOS / NWS forecasts (LAMP thunderstorm chance as ⚡),
// winds aloft with time en route, the fastest altitude by the model's winds, and the hazards.
// Data: Open-Meteo weather model (clouds, temperatures, winds by pressure level; 90 m terrain),
// aviationweather.gov G-AIRMETs, SIGMETs, CWAs, PIREPs, METARs and TAFs; LAMP and GFS MOS from the
// Iowa Environmental Mesonet; sky cover from the weather.gov forecast grid. Times are the phone's.
// The icing shown from the model is a rough estimate (cloud at 0 to -16 °C), NOT the FAA icing
// forecast (CIP/FIP); turbulence comes only from G-AIRMETs, SIGMETs, CWAs and PIREPs (no GTG).
// Climb and cruise follow the SR22T AFM (P/N 44767-001 Rev 1) Section 5 tables: cruise climb at
// 120 KIAS (5-38/39) and cruise at 75% power (55/65/85% by Parameter; 5-40 to 5-42), flown as one
// time-stepped profile (core/flight-profile.js) with the model's winds and temperatures, so ETE,
// fuel and weather passing times all come from the same profile. Those pages are marked NOT FAA
// APPROVED (manufacturer data). The descent (no AFM table) is a planning estimate.
// Options: 55% / 65% / 85% power, FUEL80 (usable gal at start), RES60 (reserve minutes, 45 default).
// Terrain is the 90 m elevation model sampled every ~2.5 nm on the route line: no obstacles and
// nothing off the line, so it never establishes terrain or obstacle clearance.
// The altitude comparison is by the model's winds only: not a recommendation, and not a check of
// weather, terrain or the cruising-altitude rules for each leg.
// ADVISORY ONLY: not a briefing. Get a full weather briefing before flight.

// Route never uses a backup station, the one-airport label or the one-airport station code (it has
// its own airports along the route), and nothing left in it reads them (reviews of #155 and #160):
// those declarations are taken out here. The build stops if any text is no longer found exactly once.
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
// Shown when a 3-letter code typed in Parameter isn't found (S204-D8): it is read as a US code. tokens: as
// typed; id: the code looked for. Nothing for a 4-letter code, or one that didn't get a K
const codeHint = (tokens, id) => (/^K[A-Z]{3}$/.test(id) && (tokens || []).includes(id.slice(1)) ? `. 3 letters = US code (${id}). Elsewhere use 4 letters` : "");
const PARAM_TOKENS = String((typeof args !== "undefined" && args.widgetParameter) || "")
  .toUpperCase().split(/[\s,]+/).filter(Boolean);
const NEAREST = PARAM_TOKENS.some((t) => ["NEAREST", "NEAR", "HERE"].includes(t));
const RESERVED_WORDS = ["NEAREST", "NEAR", "HERE", "OBS", "WET", "NOAC", "ROLL", "FLAP50"]; // never airport codes (OBS, WET, NOAC, ROLL, FLAP50: TDW Perf options; NIGHT is 5 letters)
const PARAM_CODES = NEAREST ? [] : PARAM_TOKENS.filter((c) => !RESERVED_WORDS.includes(c) && !/^\d+FT$/.test(c) && /^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(c))
  .map(stationCode);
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

// A saved JSON file, or null if it's missing or damaged (never throws, so one bad
// file can't take the whole widget down).
function readJson(fm, path) {
  try { return fm.fileExists(path) ? JSON.parse(fm.readString(path)) : null; } catch (e) { return null; }
}

// ---------- Nearest airport (Parameter "NEAREST") ----------

function distNm(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 3440.065 * 2 * Math.asin(Math.sqrt(h));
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

// ---------- Airport site (runways, elevation, backups: the weather widgets) ----------
// Builds on core/airport-lookup.js (included before it by core/airport.js). TDW NOTAM, which only
// needs the airport lookup, includes core/airport-lookup.js alone.

// The current airport (TDW until another is looked up). Here, not in core/airport-lookup.js, so
// TDW NOTAM, which never uses it, doesn't carry it.
let SITE = { lat: TDW.lat, lon: TDW.lon, elevFt: TDW.elevFt, magVarEast: TDW.magVarEast,
  runways: TDW.runways, exact: true };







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





// ---------- Colors ----------

// ---------- Data ----------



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




// ---------- What must not be forgotten about an airport's TAFs: taf-cancelled-KAMA.json ----------





// A TAF's issue time (ms), or NaN when it can't be compared: unreadable, or more than 1 h ahead of the
// clock (an impossible future date would otherwise pass for the newest until it expired)
const issuedAt = (t) => { const ms = Date.parse(t.issueTime); return ms <= Date.now() + 3600000 ? ms : NaN; };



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







// ---------- Text ----------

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






// ---------- Widget ----------
// A short age from whole minutes: "12m", "1h", "1h 5m" (owner, 19 Dec 2026: was "1h5")
const ageShort = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);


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








// ---------- Route settings ----------
// SR22T performance from the AFM, P/N 44767-001 Rev 1, Section 5 (those pages: Original Issue
// 01 Aug 2023, marked NOT FAA APPROVED: Cirrus's data, not an FAA-approved limitation; the
// interpolation and the flight model are the widget's own, not Cirrus's). Checked against the AFM
// PDF on 9 Dec 2026; tests/unit/route-perf.test.mjs compares every number with
// tests/unit/fixtures/afm-sr22t-climb-cruise.json (transcribed from the AFM, not from here).
// Owner's aircraft: 2025 SR22T G7, TSIO-550-K, 3,600 lb max gross, 92 gal usable, factory air
// conditioning (always counted ON: owner's choice), Enhanced Vision System and wheel pants fitted.
// Cruise climb (5-38/39): 120 KIAS, 30.5" MAP, 3,600 lb, zero wind. From sea level, by PRESSURE
// altitude (1,000 ft steps): [time min, fuel gal, still-air distance nm]. AFM note: add 10% to time,
// fuel and distance per 10 °C above standard (no credit below standard). 1.5 gal for start, taxi
// and takeoff (separate). The AFM's ~50 fpm A/C note is on the full-throttle rate-of-climb pages,
// not this cruise-climb table, so it isn't applied (no Cirrus guidance for this table).
const CLIMB_HOT_PCT_PER_10C = 10;
const CLIMB_TABLE = [[0, 0, 0], [1.1, 0.3, 2.2], [2.2, 0.7, 4.4], [3.3, 1.0, 6.7], [4.4, 1.3, 9.1], [5.5, 1.7, 11.5],
  [6.7, 2.0, 14.0], [7.8, 2.4, 16.6], [9.0, 2.7, 19.2], [10.2, 3.1, 21.9], [11.4, 3.5, 24.7], [12.6, 3.8, 27.6],
  [13.8, 4.2, 30.6], [15.1, 4.6, 33.6], [16.3, 5.0, 36.8], [17.6, 5.4, 40.0], [18.9, 5.8, 43.3], [20.2, 6.2, 46.8],
  [21.6, 6.6, 50.3], [22.9, 7.0, 53.8], [24.1, 7.4, 57.3], [25.4, 7.7, 60.7], [26.7, 8.1, 64.5], [28.2, 8.6, 68.7],
  [29.7, 9.1, 73.3], [31.5, 9.6, 78.6]];
// Cruise (5-40 to 5-42): 3,400 lb (no weight correction exists or is made), zero wind, wheel
// pants on. By altitude (the table's column is "ft MSL"): [alt, KTAS at ISA -30 °C, ISA, ISA +30 °C,
// then 1 where that cell is gray: "may not be achievable for engine temperature management reasons"].
// 80% is published only from 20,000 ft, so it isn't offered. Default 75%; Parameter 55%, 65%, 85%.
const CRUISE = {
  85: { gph: 18.3, rows: [[2000, 164, 170, 176, 0, 1, 1], [4000, 168, 174, 179, 0, 0, 1], [6000, 171, 177, 183, 0, 0, 1], [8000, 174, 180, 186, 0, 0, 1],
    [10000, 177, 184, 190, 0, 0, 1], [12000, 181, 187, 193, 0, 0, 1], [14000, 184, 191, 197, 0, 0, 1], [16000, 187, 194, 201, 0, 0, 1],
    [18000, 191, 198, 205, 0, 0, 1], [20000, 195, 202, 209, 0, 0, 1], [22000, 199, 206, 213, 0, 0, 1], [24000, 202, 210, 218, 0, 0, 1],
    [25000, 204, 213, 220, 0, 0, 1]] },
  75: { gph: 16.4, rows: [[2000, 157, 162, 167, 0, 0, 1], [4000, 160, 165, 170, 0, 0, 1], [6000, 163, 168, 174, 0, 0, 1], [8000, 166, 171, 177, 0, 0, 1],
    [10000, 169, 175, 180, 0, 0, 1], [12000, 172, 178, 183, 0, 0, 1], [14000, 175, 181, 187, 0, 0, 1], [16000, 178, 185, 191, 0, 0, 1],
    [18000, 181, 188, 194, 0, 0, 1], [20000, 185, 192, 198, 0, 0, 1], [22000, 188, 195, 202, 0, 0, 1], [24000, 192, 199, 206, 0, 0, 1],
    [25000, 194, 201, 208, 0, 0, 1]] },
  65: { gph: 14.6, rows: [[2000, 148, 154, 158, 0, 0, 1], [4000, 151, 156, 161, 0, 0, 1], [6000, 153, 159, 163, 0, 0, 1], [8000, 156, 161, 166, 0, 0, 1],
    [10000, 159, 164, 169, 0, 0, 1], [12000, 162, 167, 172, 0, 0, 1], [14000, 165, 170, 175, 0, 0, 1], [16000, 167, 173, 179, 0, 0, 1],
    [18000, 171, 176, 182, 0, 0, 1], [20000, 174, 180, 185, 0, 0, 0], [22000, 177, 183, 188, 0, 0, 0], [24000, 180, 186, 191, 0, 0, 0],
    [25000, 181, 188, 193, 0, 0, 0]] },
  55: { gph: 12.7, rows: [[2000, 138, 143, 147, 0, 0, 0], [4000, 140, 145, 149, 0, 0, 0], [6000, 143, 147, 152, 0, 0, 0], [8000, 145, 150, 154, 0, 0, 0],
    [10000, 148, 152, 157, 0, 0, 0], [12000, 150, 155, 159, 0, 0, 0], [14000, 153, 157, 162, 0, 0, 0], [16000, 155, 160, 164, 0, 0, 0],
    [18000, 158, 162, 167, 0, 0, 0], [20000, 160, 165, 169, 0, 0, 0], [22000, 163, 168, 172, 0, 0, 0], [24000, 165, 170, 174, 0, 0, 0],
    [25000, 166, 171, 176, 0, 0, 0]] },
};
const DEFAULT_POWER = 75;
const AC_CRUISE_LOSS_KT = 2;     // AFM 5-40: optional air conditioning, 2 kt
const EVS_CRUISE_LOSS_KT = 1;    // AFM 5-40: optional Enhanced Vision System, "up to 1 knot" (the full 1 kt used)
const TAXI_GAL = 1.5;            // AFM 5-38: start, taxi and takeoff
const USABLE_GAL = 92;           // AFM 2: total usable fuel
const MAX_PA_FT = 25000;         // AFM 2 (FAA APPROVED): maximum operating altitude FL250
const MAX_AIRPORT_ELEV_FT = 10000; // AFM 2 (FAA APPROVED): maximum airport elevation
const DEFAULT_RESERVE_MIN = 45;  // owner's personal reserve (not a regulatory finding); Parameter RES30 etc.
// Descent: no AFM table, planning estimates (fuel: the cruise flow of the chosen power, the cautious choice)
const DESCENT_FPM = 500;         // average descent rate (estimate)
const DESCENT_KTAS = 170;        // average true airspeed in the descent (estimate)
const DESCENT_MAX_FPM = 1000;     // steepest descent planned after high terrain (owner, 10 Dec 2026)
const DESCENT_CLEAR_FT = 1000;    // descent kept this far above the sampled terrain until past it
const END_ZONE_NM = 3;            // within this of the destination: the approach (no descent floor)
const DEFAULT_ALT_FT = 12000;    // when Parameter gives no altitude (shown as assumed)
const METAR_BOX_NM = 150;        // METAR search boxes: one per this much route (review of #126)
const METAR_PARALLEL = 4;        // METAR box requests at a time
const CORRIDOR_NM = 25;          // weather stations this close to the route line are used
const MAX_STATIONS = 10;         // stations in the surface strip (departure and destination included)
// Saved copies used without asking again while younger than this (hours), by how often each source is
// updated (owner, 12 Dec 2026): a refresh that runs out of time keeps what it got, and the next one
// fills in the rest instead of starting over. Ages show in the footer when a copy is older.
const FRESH_H = { sigmet: 10 / 60, cwa: 10 / 60, metar: 10 / 60, pirep: 0.25, taf: 0.5, gairmet: 0.5, lamp: 1, nws: 1, mos: 3, model: 1 };
const MODEL_POINTS = 16;         // fewest points along the route for model clouds, temperatures and winds
const MODEL_MAX_POINTS = 32;     // most (one request; ~1 MB answer at 32 points and 48 hours)
const MODEL_SPACING_NM = 40;     // wanted spacing: long routes get more points, up to the most
const FINE_POINTS = 80;          // fewest points along the route (more on long routes: every ~2.5 nm, up to 400)
const FINE_SPACING_NM = 2.5;     // terrain and AIRMET/SIGMET/CWA sample spacing along the route
const TERRAIN_CORRIDOR_NM = 2;   // terrain also sampled this far each side of the route line (the highest used)
const TERRAIN_SIDE_MAX = 300;    // most side samples (both sides); fewer points sampled on long routes, said
const MAX_ROUTE_NM = 1200;       // longer routes aren't drawn
const MAX_AHEAD_H = 36;          // a departure further ahead than this isn't forecast here
const ROUTE_REFRESH_MINUTES = 30;
const ROUTE_ROW_CHARS = 56;      // about what fits one row at full size on a phone (10 pt semibold): a longer hazard line may wrap when rows are free
const ROUTE_FOOT_CHARS = 66;     // the same for the 9 pt lines above the advisory (source problems): longer takes two rows (60 until 23 Dec 2026: a 61-character line fit one on the iPhone)
const ROUTE_ROWS = 8;            // text rows under the chart on a phone (the "Not checked" line takes 2)
const ROUTE_CACHE_HOURS = 3;     // saved data used when a download fails (marked cached)
// Model icing estimate: cloud cover at least this much, temperature in this range (°C). This is a
// rough rule of thumb from model clouds and temperatures, not the FAA's icing forecast (CIP/FIP).
const ICE_CLOUD_PCT = 60;
const ICE_T_MIN_C = -16;
const ICE_T_MAX_C = 0;
// Pressure levels read from the model (hPa), low to high altitude
const LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300];
// The shared TAF code Route uses needs these (same values as TDW TAF)
const OBS_MAX_AGE_MINUTES = 90;
const WIND_CHANGE_KT = 10;
const WIND_DIR_CHANGE_DEG = 60;
const WIND_DIR_MIN_KT = 8;

// ---------- Route colors ----------
const R = {
  bg1: new Color("#111827"), bg2: new Color("#0B1220"),
  text: new Color("#E2E8F0"), label: new Color("#94A3B8"), faint: new Color("#64748B"),
  warn: new Color("#FBBF77"), red: new Color("#F87171"), white: Color.white(),
  grid: new Color("#FFFFFF", 0.08), terrain: new Color("#8B5E34"), terrainEdge: new Color("#C08A55"),
  route: Color.white(), cloud: "#CBD5E1", ice: "#60A5FA", turb: "#FBBF24", sigmet: "#F87171",
  frz: new Color("#67E8F9"), obsc: "#A8A29E", cwa: "#E879F9",
};
const CATCOL = { VFR: "#22A447", MVFR: "#2F6FEB", IFR: "#E0352B", LIFR: "#C2339A", UNK: "#334155" };

// ---------- Run from the Scriptable app ----------
// No Parameter there: the script asks for the route (your last one filled in), so you can check
// it without the widget
const ROUTE_TOKENS = await (async () => {
  if (PARAM_TOKENS.length || (typeof config !== "undefined" && config.runsInWidget) || typeof Alert === "undefined") return PARAM_TOKENS;
  const fm = FileManager.local(), path = fm.joinPath(fm.documentsDirectory(), "route-last-param.txt");
  let last = "";
  try { if (fm.fileExists(path)) last = fm.readString(path).trim(); } catch (e) { /* none yet */ }
  const a = new Alert();
  a.title = "TDW Route";
  a.message = "From, [waypoints,] to, altitude, optionally a departure time and IFR\n(e.g. TDW SNL 9500, TDW CDS SNL 9500, TDW SAF 11500 +2H or TDW SNL 9000 IFR)\nOptions: 55%, 65%, 85% power (75% default); FUEL80 = usable gal at start; RES60 = reserve minutes (45 default)";
  a.addTextField("TDW SNL 10500", last);
  a.addAction("Show");
  a.addCancelAction("Cancel");
  if ((await a.presentAlert()) === -1) return null;                    // cancelled: nothing shown
  const v = a.textFieldValue(0).trim();
  try { if (v) fm.writeString(path, v); } catch (e) { /* not saved */ }
  return v.toUpperCase().split(/[\s,]+/).filter(Boolean);
})();

// ---------- Parameter ----------
// "T82 MTJ 14000", "KTDW KAPA FL150 +2H", "TDW SAF 11500 22:30", "TDW LBB 9500 7:30PM"
// Two airport codes (from, to), an altitude (feet MSL, or FL), and optionally a departure time:
// "+2H" / "+90M" from now, or a clock time (the phone's time zone; tomorrow if already past).
const ROUTE_PARAM = (() => {
  const toks = ROUTE_TOKENS || [];
  let alt = null, fl = false, dep = null, bad = null, ifr = null, power = null, fuel = null, res = null;
  const codes = [], dup = [];       // alt: { ft, fl } while reading (feet MSL and a flight level differ: ROUTE-003)
  // The same option twice with different values is refused (never a silent pick); IFR with VFR,
  // two altitudes and two departure times too
  const pick = (name, cur, v) => { if (cur !== null && JSON.stringify(cur) !== JSON.stringify(v)) dup.push(name); return v; };
  for (const t of toks) {
    let m;
    if ((m = t.match(/^(\d{1,3})%$/))) {
      if (!CRUISE[Number(m[1])]) bad = `power "${t}" (55%, 65%, 75% or 85%)`; else power = pick("power", power, Number(m[1]));
    }
    else if ((m = t.match(/^FUEL(\d{1,3}(?:\.\d)?)$/))) fuel = pick("FUEL", fuel, Number(m[1]));
    else if ((m = t.match(/^RES(\d{1,3})$/))) res = pick("RES", res, Number(m[1]));
    else if (t === "IFR") ifr = pick("IFR/VFR", ifr, true);    // cruising altitudes by the IFR rule (91.179); default VFR
    else if (t === "VFR") ifr = pick("IFR/VFR", ifr, false);
    else if ((m = t.match(/^\+(\d{1,2}(?:\.\d)?)H$/))) dep = pick("departure time", dep, { rel: Number(m[1]) * 60 });
    else if ((m = t.match(/^\+(\d{1,4})M$/))) dep = pick("departure time", dep, { rel: Number(m[1]) });
    else if ((m = t.match(/^(\d{1,2}):(\d{2})(AM|PM)?$/)) || (m = t.match(/^(\d{1,2})()(AM|PM)$/))) {
      let h = Number(m[1]), mi = Number(m[2] || 0);
      // 12-hour clock: 1 to 12 with AM/PM (13PM, 0AM refused); 24-hour: 0 to 23
      if (m[3] && (h < 1 || h > 12)) bad = `time "${t}" (1 to 12 with AM/PM)`;
      else {
        if (m[3] === "PM" && h < 12) h += 12;
        if (m[3] === "AM" && h === 12) h = 0;
        if (h > 23 || mi > 59) bad = `time "${t}"`; else dep = pick("departure time", dep, { h, mi });
      }
    }
    // Flight levels: FL010 to FL250 in 500 ft steps (FL095, FL150 ...); a pressure altitude
    else if ((m = t.match(/^FL(\d{2,3})$/))) {
      const v = Number(m[1]);
      if (v < 10 || v % 5) bad = `flight level "${t}"`; else { alt = pick("altitude", alt, { ft: v * 100, fl: true }); }
    }
    // Plain altitudes are feet MSL (altimeter setting) and stop at 17,999: from 18,000 up, a flight level
    else if (/^\d{3,5}$/.test(t)) {
      const v = Number(t);
      if (v >= 18000) bad = `altitude ${t}: at 18,000 and above use a flight level (e.g. FL${Math.round(v / 100)})`;
      else alt = pick("altitude", alt, { ft: v, fl: false });
    }
    else if (/^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(t)) codes.push(stationCode(t));
    else bad = `"${t}"`;
  }
  if (bad) return { err: `not understood: ${bad}` };
  if (alt) { fl = alt.fl; alt = alt.ft; }
  if (dup.includes("IFR/VFR")) return { err: "IFR and VFR both given: choose one" };
  if (dup.length) return { err: `${[...new Set(dup)].join(", ")} given twice with different values` };
  if (fuel !== null && !(fuel > 0 && fuel <= USABLE_GAL)) return { err: `FUEL must be 1 to ${USABLE_GAL} usable gal` };
  if (res !== null && res > 240) return { err: "RES must be 0 to 240 minutes" };
  // Two airports, or up to 4 waypoints between them (airport codes), e.g. "TDW CDS SNL 9500"
  if (codes.length < 2) return { err: "needs two airports, e.g. \"T82 MTJ 14000\"" };
  if (codes.length > 6) return { err: "at most 4 waypoints between the airports" };
  if (codes.some((c, i) => i && c === codes[i - 1])) return { err: `${disp(codes.find((c, i) => i && c === codes[i - 1]))} is listed twice in a row` };
  if (alt !== null && (alt < 1000 || alt > MAX_PA_FT)) return { err: "altitude must be 1,000 ft to FL250 (AFM limit)" };
  const now = Date.now();
  let depMs = now;
  if (dep && dep.rel !== undefined) depMs = now + dep.rel * 60000;
  else if (dep) {
    const d = new Date(); d.setHours(dep.h, dep.mi, 0, 0);
    if (d.getTime() < now - 15 * 60000) d.setDate(d.getDate() + 1);   // already past: tomorrow
    depMs = d.getTime();
  }
  // A clock time is the phone's time zone; a time the clock change skips (e.g. 2:30 AM when clocks
  // go forward) is refused. A time that happens twice (clocks go back) is the first one.
  if (dep && dep.rel === undefined) {
    const d = new Date(depMs);
    if (d.getHours() !== dep.h || d.getMinutes() !== dep.mi) return { err: "that clock time doesn't exist that day (clock change)" };
  }
  if (depMs > now + MAX_AHEAD_H * 3600000) return { err: `departure more than ${MAX_AHEAD_H} h ahead` };
  return { from: codes[0], to: codes[codes.length - 1], codes, alt: alt ?? DEFAULT_ALT_FT, altAssumed: alt === null, fl, depMs, depGiven: !!dep, ifr: ifr === true,
    power: power ?? DEFAULT_POWER, fuel, res: res ?? DEFAULT_RESERVE_MIN, resGiven: res !== null };
})();

// ---------- Time budget ----------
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
let RUN_DONE = false;

// ---------- Geometry ----------
const RAD = Math.PI / 180;
// Point a fraction f of the way along the great circle from a to b
function gcPoint(a, b, f) {
  const φ1 = a.lat * RAD, λ1 = a.lon * RAD, φ2 = b.lat * RAD, λ2 = b.lon * RAD;
  const d = 2 * Math.asin(Math.sqrt(Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2));
  if (d < 1e-9) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
  const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
  const z = A * Math.sin(φ1) + B * Math.sin(φ2);
  return { lat: Math.atan2(z, Math.sqrt(x * x + y * y)) / RAD, lon: Math.atan2(y, x) / RAD };
}
// True course from a to b (degrees)
function course(a, b) {
  const φ1 = a.lat * RAD, φ2 = b.lat * RAD, Δλ = (b.lon - a.lon) * RAD;
  const y = Math.sin(Δλ) * Math.cos(φ2), x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
// Cruising altitude for the direction of flight, by magnetic course (000-179 "eastbound", 180-359
// "westbound"), judged per leg:
// - VFR, 14 CFR 91.159(a): in level cruise more than 3,000 ft AGL: eastbound odd thousands + 500
//   (3,500, 5,500 ...), westbound even thousands + 500 (4,500, 6,500 ...). Not at 18,000 and above
//   (Class A is IFR only, 91.135).
// - IFR ("IFR" in the parameter), 14 CFR 91.179(b): in uncontrolled airspace (in controlled airspace
//   ATC assigns the altitude): below 18,000 eastbound odd thousands, westbound even thousands; from
//   18,000 to below FL290 eastbound odd flight levels (FL190, FL210 ...), westbound even (FL180 ...).
// Variation: the airport records at the leg's ends (built-in or FAA feed), allowed ±ALT_VAR_MARGIN
// for the change along the leg; none known: ±ALT_VAR_UNKNOWN (any lower-48 value), so a course that
// close to 000° or 180° isn't judged ("check"). Not checked: minimum IFR altitudes (91.177), ATC
// assignments, the course actually flown. aglMax: highest cruise height above the terrain (null =
// unknown: the VFR rule is taken to apply). Returns null when there's nothing to say; need: the
// direction every leg clearly has ("odd"/"even"), else null.
const ALT_VAR_MARGIN = 5, ALT_VAR_UNKNOWN = 20;
function altRuleCheck(alt, legs, aglMax, ifr = false) {
  const r = { text: null, need: null };
  // Magnetic course along each leg, not just at its start: the great-circle course at the start,
  // 1/4, 1/2, 3/4 and the end, each with the variation there (straight-line between the two
  // airports' variations; one known: that one, with a wider margin; none known: never taken as 0,
  // only a direction more than 20° from 000/180 is judged). A leg whose course crosses 000/180 on
  // the way can't be judged as one direction.
  const res = legs.filter((l) => l.d >= 1 && posOk(l.a.lat, l.a.lon) && posOk(l.b.lat, l.b.lon)).map((l) => {
    const va = Number.isFinite(l.a.magVarEast) ? l.a.magVarEast : null, vb = Number.isFinite(l.b.magVarEast) ? l.b.magVarEast : null;
    const both = va !== null && vb !== null, one = va !== null || vb !== null;
    const margin = both ? ALT_VAR_MARGIN : one ? ALT_VAR_MARGIN + Math.abs((va ?? vb)) / 2 + 3 : ALT_VAR_UNKNOWN;
    const samples = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const p = gcPoint(l.a, l.b, Math.min(f, 0.999)), q = gcPoint(l.a, l.b, Math.min(f, 0.999) + 0.001);
      const v = both ? va + (vb - va) * f : one ? (va ?? vb) : 0;
      return (((course(p, q) - v) % 360) + 360) % 360;
    });
    const edgeOf = (mc) => Math.min(mc, Math.abs(mc - 180), 360 - mc);         // degrees from 000/180
    const needs = new Set(samples.map((mc) => (mc < 180 ? "odd" : "even")));
    const mc = samples[2];
    return { l, mc, need: mc < 180 ? "odd" : "even", sure: needs.size === 1 && Math.min(...samples.map(edgeOf)) > margin, varKnown: both };
  });
  if (!res.length) return null;
  const needs = [...new Set(res.filter((x) => x.sure).map((x) => x.need))];
  if (needs.length === 1 && res.every((x) => x.sure)) r.need = needs[0];
  const tag = ifr ? "IFR alt (91.179, uncontrolled airspace)" : "VFR alt (91.159)";   // IFR: ATC assigns in controlled
  if (!ifr && alt >= 18000) { r.text = "VFR not allowed at 18,000 and above (Class A, 91.135): add IFR"; return r; }
  if (!ifr && aglMax !== null && aglMax <= 3000) return r.need ? r : null;   // VFR rule doesn't apply this low
  // Offset in a 2,000 ft cycle: VFR odd 1,500 / even 500; IFR odd 1,000 / even 0
  const off = (need) => (ifr ? (need === "odd" ? 1000 : 0) : need === "odd" ? 1500 : 500);
  const has = ["odd", "even"].find((n) => alt % 2000 === off(n)) || null;
  const opts = (need) => { const lo = Math.floor((alt - off(need)) / 2000) * 2000 + off(need);
    return [lo, lo + 2000].filter((a) => a >= 3000 && a <= (ifr ? 25000 : 17500) && a !== alt).map(ftText).join(" or "); };
  const rule = (need) => (ifr ? `${need} ${alt >= 17000 ? "thousands / flight levels" : "thousands"}` : `${need} thousands + 500`);
  const mag = (x) => `${x.varKnown ? "" : "~"}${String(Math.round(x.mc) % 360).padStart(3, "0")}° mag${x.varKnown ? "" : " est."}`;
  const dirTxt = (x) => `${x.need === "odd" ? "eastbound" : "westbound"} (${mag(x)})`;
  const legName = (x) => (res.length > 1 ? `${disp(x.l.a.id)}→${disp(x.l.b.id)} ` : "");
  const wrong = res.filter((x) => x.sure && has !== x.need);
  if (wrong.length) {
    const x = wrong[0];
    r.text = `${tag}: ${legName(x)}${dirTxt(x)} → ${rule(x.need)}${opts(x.need) ? `: ${opts(x.need)}` : ""}` +
      (wrong.length > 1 ? ` · +${wrong.length - 1} more leg` : "") + (needs.length > 1 ? " · legs differ: one altitude can't fit all" : "");
  } else if (res.some((x) => !x.sure)) {
    const x = res.find((y) => !y.sure);
    r.text = `${tag}: ${legName(x)}course ${mag(x)} is near 000°/180°: check your magnetic course`;
  }
  return r.text ? r : r.need ? r : null;
}
// Areas (polygons, holes, MultiPolygons, the 180° line): core/areas.js
// Station name as shown (disp: KSJT -> SJT, KT82 -> T82): core/airport-codes.js
const posOk = (la, lo) => num(la) !== null && num(lo) !== null && Math.abs(num(la)) <= 90 && Math.abs(num(lo)) <= 180 && !(num(la) === 0 && num(lo) === 0);

// ---------- Airports ----------
// Position and elevation: built-in records, your Airport Directory data, else the FAA airport feed
async function airportInfo(id) {
  const k = KNOWN_AIRPORTS[id];
  // src: where position and elevation came from (built-in, FAA directory with its cycle,
  // OurAirports, AWC feed); updated: when the directory data was saved (old data is said)
  if (k && posOk(k.lat, k.lon)) return { id, lat: k.lat, lon: k.lon, elevFt: num(k.elevFt), magVarEast: num(k.magVarEast), src: "built-in" };
  for (const key of new Set([id, shortId(id)])) {
    const off = await loadOffline(key);
    // Magnetic variation: the FAA directory's (OurAirports has none: unknown, never 0)
    if (off && posOk(off.lat, off.lon)) return { id, lat: off.lat, lon: off.lon, elevFt: off.elevFt, magVarEast: off.faaMagVarEast ?? null,
      src: off.source === "faa" ? `FAA${off.faaCycle ? ` ${off.faaCycle}` : ""}` : "OurAirports", updated: Number.isFinite(off.updated) ? off.updated : null,
      faaOld: off.source === "faa" && dataIsOld(off) ? (Number.isFinite(faaEffectiveMs(off.faaCycle)) ? off.faaCycle : "undated") : null };
  }
  // FAA airport feed, saved for a year (an airport doesn't move), so it works offline too
  return withCache(`apt-${id}`, id, 24 * 365, async () => {
    const data = await getJSON(`https://aviationweather.gov/api/data/airport?ids=${encodeURIComponent(id)}&format=json`);
    const a = Array.isArray(data) ? data.find((r) => namesAirport(r, id)) : null;
    if (!a || !posOk(a.lat, a.lon)) return null;
    const e = num(a.elev);
    // Variation ("6E", "10W", "-4"): kept only when it reads cleanly, else unknown (never 0)
    const md = String(a.magdec ?? "").trim().match(/^([+-]?\d+(?:\.\d+)?)\s*([EW])?$/i);
    const mv = md && Math.abs(Number(md[1])) <= 30 ? ((md[2] || "").toUpperCase() === "W" ? -Math.abs(Number(md[1])) : (md[2] || "").toUpperCase() === "E" ? Math.abs(Number(md[1])) : Number(md[1])) : null;
    return { id, lat: num(a.lat), lon: num(a.lon), elevFt: e !== null && e > -460 && e < 4600 ? Math.round(e * 3.28084) : null, magVarEast: mv, src: "AWC", names: { icaoId: a.icaoId, faaId: a.faaId, id: a.id } };
    // names: the codes the feed gave. A copy saved before they were kept (Dec 2026) can't show which airport it
    // is: refused for a wrong K code (KOME had been saved with Nome's position), as good as before otherwise
  }, (r) => !!r && posOk(r.lat, r.lon) && (r.names ? namesAirport(r.names, id) : !wrongK(id)), 24 * 365).finally(() => { delete SOURCES[`apt-${id}`]; });   // reused: no request each refresh
}

// ---------- Profile ----------
// Standard-atmosphere helpers (troposphere, ISA): aircraft-neutral aviation math.
// Altitude words used here:
// - indicated altitude: what the altimeter shows with the local setting (≈ feet MSL in a
//   standard atmosphere); the profile and cruise altitudes you type are indicated altitudes
// - pressure altitude (PA): indicated altitude with 29.92 inHg set; flight levels are PA / 100;
//   the AFM climb table is by PA
// - true (geometric) altitude: the real height above sea level, what terrain is measured in;
//   it differs from indicated altitude when the temperature isn't standard
// - geopotential height: what the weather model gives for its pressure levels (within about
//   0.3% of geometric height below 25,000 ft; used as feet MSL)
// - cabin pressure altitude: in an unpressurized aircraft, the outside pressure altitude
// Standard temperature at a pressure altitude, °C
function isaTempC(paFt) { return 15 - (1.98 * paFt) / 1000; }
// Pressure altitude minus indicated altitude (ft) for an altimeter setting in hPa (standard-
// atmosphere formula: 30.42 inHg ≈ -460 ft). null when missing or outside 850-1100 hPa.
function paOffsetFt(altimHpa) {
  const a = typeof altimHpa === "number" ? altimHpa : Number(altimHpa);
  if (altimHpa === null || altimHpa === undefined || !Number.isFinite(a) || a < 850 || a > 1100) return null;
  return 145366.45 * (1 - Math.pow(a / 1013.25, 0.190284));
}
// True altitude estimate for terrain comparisons: colder than standard, the aircraft is lower
// than indicated (simple ICAO cold-temperature form: height above the altimeter station × ISA
// deviation / absolute standard temperature). Warmer than standard: no credit (indicated kept).
function coldTrueAltFt(indFt, stationFt, oatC, paFt) {
  if (oatC === null || oatC === undefined || !Number.isFinite(oatC)) return indFt;
  const dev = oatC - isaTempC(paFt);
  if (dev >= 0) return indFt;
  return indFt + (Math.max(0, indFt - stationFt) * dev) / (273.15 + isaTempC(paFt));
}
// Time-stepped flight profile: aircraft-neutral. The aircraft's performance comes in `perf`, the
// weather in `env`; nothing here is specific to one aircraft.
// - Climb: a cumulative climb table (time min, fuel gal, still-air distance nm from sea level, one
//   row per 1,000 ft of pressure altitude). Climb rate, fuel flow and still-air speed come from the
//   differences between its rows. Above standard temperature, time (and so fuel and distance)
//   grows by perf.hotFactor(deviation) at each step, from the temperature there; colder than
//   standard gets no credit. Wind changes the ground covered, never the time to climb.
// - Cruise: perf.cruise(indicatedFt, pressureAltFt, oatC) gives { tas, gph, flags }.
// - Descent: a fixed rate, true airspeed and fuel flow (perf.descent), worked backwards from the
//   destination with the winds, so top of descent comes from the wind-corrected descent.
//   route.floor (optional, [{ s, ft }] ascending): the descent stays at or above each floor point
//   until past it, then comes down at up to perf.descent.maxFpm (still-air gradient), so it's held
//   high over terrain and steeper after it. Steeper than maxFpm still needed (the field too close
//   after the terrain): the floor line from that point is steepened just enough to reach the field,
//   so the drawn descent is one steady slope (no drop in the last step). The steepest slope actually
//   drawn is counted (stats.descSteepFpm, at the still-air speed, so a tailwind alone never counts)
//   and stats.descBeyond is set: the model's maximum rate can't accommodate it. Never above the
//   requested altitude.
// - Short routes: the climb and the descent meet below the requested altitude (the peak).
// - Times: climb and cruise use the weather at the time reached; the descent, worked backwards,
//   uses the times of the previous pass; passes repeat until the arrival time settles (bounded).
// - Ground speed: the wind triangle. Missing wind (counted) uses still air; a crosswind at or
//   above the airspeed, or no forward progress, is "impossible" (counted: no ETE or fuel should be
//   shown; the timeline continues in still air only so the drawing has times); a very low but
//   positive ground speed is flown and counted.
// Altitudes are indicated (≈ MSL); pressure altitude = indicated + route.paOff.
const FP_DT_MIN = 0.25;            // climb and descent step, minutes
const FP_CRUISE_DT_MIN = 0.5;      // cruise step, minutes
const FP_MAX_PASSES = 5;           // weather-time passes
const FP_MAX_HOURS = 20;           // longer than this: no result (flight time unavailable)
const FP_SLOW_KT = 25;             // ground speed below this is flagged (but flown)
const FP_RAD = Math.PI / 180;

// Ground speed along the course (true) with the wind (from, true; kt), with the crosswind correction:
// sqrt(TAS² - crosswind²) - headwind. null = no wind data; 0 or less = the track can't be held or
// no progress (crosswind at or above TAS, or headwind at or above what's left)
function groundSpeed(tas, wind, crs) {
  if (!wind || !Number.isFinite(wind.spd) || !Number.isFinite(wind.dir) || !(tas > 0)) return null;
  const a = (wind.dir - crs) * FP_RAD, xw = wind.spd * Math.sin(a), hw = wind.spd * Math.cos(a);
  if (Math.abs(xw) >= tas) return 0;
  return Math.sqrt(tas * tas - xw * xw) - hw;
}

// Rates in the climb-table row pair holding pressure altitude pa: ft/min, gal/min, still-air kt
function climbRates(tbl, pa) {
  const i = Math.max(0, Math.min(tbl.length - 2, Math.floor((pa + 1e-6) / 1000)));
  const a = tbl[i], b = tbl[i + 1], dt = b[0] - a[0];
  return { fpm: 1000 / dt, gpm: (b[1] - a[1]) / dt, kt: ((b[2] - a[2]) / dt) * 60 };
}

// One pass. tGuess(s) = time (ms) at s from the previous pass (used only by the descent).
function fpPass(route, perf, env, tGuess) {
  const { D, e0, e1, top, paOff, depMs, crsAt } = route;
  const st = { steps: 0, noWind: 0, impossible: 0, slow: 0, noTemp: 0, climbNoTemp: 0, belowTable: 0, descHeld: 0, descSteepFpm: 0, descBeyond: false, cruise: { gray: 0, tempOut: 0, altOut: 0, steps: 0 } };
  const fail = (why) => ({ ok: false, why, stats: st });
  const step = (air, e, s) => {               // ground speed for one step, with the counts
    st.steps++;
    const gs = groundSpeed(air, e && e.wind, crsAt(s));
    if (gs === null) { st.noWind++; return air; }
    if (!(gs > 0)) { st.impossible++; return air; }
    if (gs < FP_SLOW_KT) st.slow++;
    return gs;
  };
  const oatOf = (e) => (e && Number.isFinite(e.oat) ? e.oat : null);
  // Descent, backwards from the destination to the requested altitude (or to the departure)
  const dc = perf.descent;
  const desc = [{ s: D, alt: e1, tau: 0 }];
  // Lowest altitude allowed at s from the floor: each floor point's height, then down at the steepest
  // gradient past it (ft/nm, still air); -Infinity before the first point (no floor yet)
  const fl = Array.isArray(route.floor) ? route.floor.filter((f) => f && Number.isFinite(f.s) && Number.isFinite(f.ft)).sort((x, y) => x.s - y.s) : [];
  const g = dc.maxFpm > 0 && dc.tas > 0 ? (dc.maxFpm * 60) / dc.tas : Infinity;
  // Each floor point's line comes down at g, or steeper when g can't reach the field from it (so the
  // floor never ends above the field, and no step has to make up the difference at the end)
  const env0 = [], gi = [], pmax = [];
  const lineAt = (i, s) => env0[i] - gi[i] * (s - fl[i].s);
  // Scans stop early (review of #126, Dec 2026; same results): every line comes down at least at g,
  // so no line from a point at or before j can be above pmax[j] (the highest start up to j) less g
  // times the distance from point j; once that is no higher than the best so far, the rest can't change
  // it. Only with a finite, positive g (otherwise every line is scanned, as before).
  const prune = Number.isFinite(g) && g > 0;
  const bestBefore = (k, s, h) => {             // max(h, lineAt(j, s)) over j = k down to 0
    for (let j = k; j >= 0; j--) {
      if (prune && fl[j].s <= s && pmax[j] - g * (s - fl[j].s) <= h) break;
      h = Math.max(h, lineAt(j, s));
    }
    return h;
  };
  // Binary searches on the sorted points: the last index with s <= x (atOrBefore) or s < x (before); -1 when none
  const search = (x, strict) => { let lo = 0, hi = fl.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (strict ? fl[m].s < x : fl[m].s <= x) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
  fl.forEach((f, i) => {
    const h = bestBefore(i - 1, f.s, f.ft);
    env0.push(h);
    pmax.push(i ? Math.max(pmax[i - 1], h) : h);
    const d = D - f.s, need = d > 1e-9 ? (Math.min(top, h) - e1) / d : 0;
    gi.push(Math.max(g, need));
  });
  const floorAt = (s) => bestBefore(search(s + 1e-9, false), s, -Infinity);
  {
    let s = D, a = e1, tau = 0;
    while (a < top - 1e-6 && s > 0) {
      const gs = step(dc.tas, env(s, tGuess(s), a), s);
      // A step ends exactly on the next floor point (none skipped, none cut between two points)
      const ni = search(s - 1e-6, true);
      const nxt = ni >= 0 ? fl[ni].s : -Infinity;
      let dt = Math.min(FP_DT_MIN, (top - a) / dc.fpm);
      if (nxt > -Infinity && gs > 0) dt = Math.min(dt, ((s - nxt) * 60) / gs);
      const ds = (gs * dt) / 60;
      s -= ds; tau += dt;
      let an = a + dc.fpm * dt;
      // Every floor point this step passed over counts too (descending, the aircraft is at least that
      // high before it), so a step never skips a ridge
      let need = floorAt(s);
      for (let i = search(s - 1e-9, true) + 1; i < fl.length && fl[i].s <= s + ds + 1e-9; i++) need = Math.max(need, env0[i]);
      need = Math.min(top, need);
      const held = need > an;
      if (held) { an = need; st.descHeld++; }
      a = an;
      desc.push({ s, alt: a, tau, held });
      if (tau > FP_MAX_HOURS * 60) return fail("too long");
    }
    desc.reverse();                             // by distance, ascending
  }
  // Steeper than planned after the terrain: the steepest slope actually drawn (ft per nm), against
  // the still-air gradient, so a tailwind alone never counts; given as the rate at the descent's
  // still-air speed (in still air, exactly the drawn rate)
  if (fl.length) for (let i = 1; i < desc.length; i++) {
    const ds = desc[i].s - desc[i - 1].s, dh = desc[i - 1].alt - desc[i].alt;
    if (desc[i - 1].held && ds > 1e-6 && dh / ds > g * 1.05) { st.descSteepFpm = Math.max(st.descSteepFpm, ((dh / ds) * dc.tas) / 60); st.descBeyond = true; }
  }
  const reachedTop = desc[0].alt >= top - 1e-6;
  const dAt = (s, k) => {                       // descent path value (alt or tau) at s
    if (s <= desc[0].s) return k === "alt" && reachedTop ? top : desc[0][k];
    for (let i = 1; i < desc.length; i++) if (s <= desc[i].s) {
      const a = desc[i - 1], b = desc[i], f = (s - a.s) / (b.s - a.s || 1);
      return a[k] + (b[k] - a[k]) * f;
    }
    return desc[desc.length - 1][k];
  };
  if (!reachedTop && dAt(0, "alt") < e0 - 1) return fail("descent");   // can't get down in the distance
  // Climb, forward from the departure
  const pts = [{ s: 0, alt: e0, min: 0, phase: "climb" }];
  const fuel = { climb: 0, cruise: 0, descent: 0 };
  let s = 0, a = e0, min = 0, met = false, climbMin = 0;
  while (a < top - 1e-6) {
    const pa = a + paOff;
    if (pa < 0) st.belowTable++;
    const r = climbRates(perf.climbTable, pa);
    const e = env(s, depMs + min * 60000, a), oat = oatOf(e);
    if (oat === null) st.climbNoTemp++;
    const k = perf.hotFactor(oat === null ? 0 : oat - isaTempC(pa));
    const fpm = r.fpm / k;
    // A step ends at the next table row, so each row pair's rates are used only between its rows
    const nextRow = pa < 0 ? Infinity : (Math.floor((pa + 1e-6) / 1000) + 1) * 1000;
    let dt = Math.min(FP_DT_MIN, (top - a) / fpm, (nextRow - pa) / fpm);
    const gs = step(r.kt, e, s);
    const end = (f) => ({ s: s + (gs * dt * f) / 60, a: a + fpm * dt * f });
    // Meets the descent path (only past where the descent starts): the peak of a short route
    const meets = (y) => y.s > desc[0].s && y.a >= dAt(y.s, "alt") - 1e-6;
    if (meets(end(1))) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (meets(end(m))) hi = m; else lo = m; }
      dt *= hi; met = true;
    }
    s += (gs * dt) / 60; a += fpm * dt; min += dt; fuel.climb += r.gpm * dt;
    pts.push({ s, alt: a, min, phase: "climb" });
    if (s >= D && !met) return fail("climb");    // can't climb to the destination's elevation
    if (met) break;
    if (min > FP_MAX_HOURS * 60) return fail("too long");
  }
  climbMin = min;
  const toc = s, peak = a;
  // Cruise to the top of descent
  const tod = met ? s : Math.max(s, desc[0].s);
  while (s < tod - 1e-9) {
    const e = env(s, depMs + min * 60000, a), oat = oatOf(e);
    if (oat === null) st.noTemp++;
    const c = perf.cruise(a, a + paOff, oat);
    st.cruise.steps++;
    if (c.flags.gray) st.cruise.gray++;
    if (c.flags.tempOut) st.cruise.tempOut++;
    if (c.flags.altOut) st.cruise.altOut++;
    let dt = FP_CRUISE_DT_MIN;
    const gs = step(c.tas, e, s);
    let ds = (gs * dt) / 60;
    if (s + ds > tod) { dt *= (tod - s) / ds; ds = tod - s; }
    s += ds; min += dt; fuel.cruise += (c.gph * dt) / 60;
    pts.push({ s, alt: a, min, phase: "cruise" });
    if (min > FP_MAX_HOURS * 60) return fail("too long");
  }
  // Descent, forward along the backward-worked path
  const tau0 = dAt(tod, "tau"), m0 = min;
  for (const d of desc) if (d.s > tod + 1e-9) pts.push({ s: d.s, alt: d.alt, min: m0 + (tau0 - d.tau), phase: "desc" });
  fuel.descent = (dc.gph * tau0) / 60;
  const arrMin = m0 + tau0;
  // Checks: one path from departure to destination, phases in order, no negative distances
  for (let i = 1; i < pts.length; i++) if (pts[i].s < pts[i - 1].s - 1e-6 || pts[i].min < pts[i - 1].min - 1e-9) return fail("order");
  if (Math.abs(pts[pts.length - 1].s - D) > 0.01 || Math.abs(pts[pts.length - 1].alt - e1) > 1) return fail("ends");
  return { ok: true, pts, toc, tod, peak, capped: peak < top - 1, met, arrMin, climbMin, fuel, stats: st };
}

// Value at distance s along the pass's points (k: "alt" or "min"); phase by toc/tod
function fpAt(r, s, k) {
  const p = r.pts;
  if (s <= p[0].s) return p[0][k];
  let lo = 0, hi = p.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m].s < s) lo = m; else hi = m; }
  const a = p[lo], b = p[hi], f = (s - a.s) / (b.s - a.s || 1);
  return a[k] + (b[k] - a[k]) * Math.max(0, Math.min(1, f));
}

// The profile: passes until the times settle (arrival within 30 s and every point within 1 min
// of the previous pass), at most FP_MAX_PASSES. converged false = the times are approximate.
// route: { D, e0, e1, top (indicated ft), paOff (ft), depMs, crsAt(s), guessKt }
function flyProfile(route, perf, env) {
  let guess = (s) => route.depMs + (s / (route.guessKt || 150)) * 3600000, prev = null, r = null, passes = 0;
  for (passes = 1; passes <= FP_MAX_PASSES; passes++) {
    r = fpPass(route, perf, env, guess);
    if (!r.ok) return { ...r, passes };
    if (prev) {
      let worst = Math.abs(r.arrMin - prev.arrMin) * 2;   // arrival: 30 s
      for (let k = 0; k <= 20; k++) { const s = (route.D * k) / 20; worst = Math.max(worst, Math.abs(fpAt(r, s, "min") - fpAt(prev, s, "min"))); }
      if (worst < 1) { r.converged = true; break; }
    }
    prev = r;
    const rr = r;
    guess = (s) => route.depMs + fpAt(rr, s, "min") * 60000;
  }
  r.passes = Math.min(passes, FP_MAX_PASSES);
  r.converged = !!r.converged;
  r.altAt = (s) => fpAt(r, s, "alt");
  r.msAt = (s) => route.depMs + fpAt(r, s, "min") * 60000;
  r.phaseAt = (s) => (s < r.toc ? "climb" : s > r.tod ? "desc" : "cruise");
  r.arrMs = route.depMs + r.arrMin * 60000;
  r.top = r.peak;
  return r;
}
// Cruise at a power setting: AFM table by altitude (ft MSL; indicated altitude used) and the
// temperature's deviation from standard at the pressure altitude, minus the A/C and EVS losses.
// Flags (never silent): gray = a gray (may not be achievable) cell takes part; tempOut = colder
// or hotter than the table's ±30 °C (the edge column used); altOut = below 2,000 or above 25,000
// (the edge row used); noTemp = no temperature (standard used).
function cruiseAt(power, ind, pa, oat) {
  const T = CRUISE[power].rows, flags = {};
  if (ind < T[0][0] || ind > T[T.length - 1][0]) flags.altOut = true;
  const h = Math.min(T[T.length - 1][0], Math.max(T[0][0], ind));
  let i = T.findIndex((r) => r[0] >= h);
  if (i <= 0) i = 1;
  const A = T[i - 1], B = T[i], f = (h - A[0]) / (B[0] - A[0]);
  if (oat === null || oat === undefined || !Number.isFinite(oat)) flags.noTemp = true;
  const dev0 = flags.noTemp ? 0 : oat - isaTempC(pa);
  if (dev0 < -30 || dev0 > 30) flags.tempOut = true;
  const d = Math.max(-30, Math.min(30, dev0));
  // Columns used: ISA-30/ISA when colder, ISA/ISA+30 when warmer; and their weights
  const [c0, c1, g] = d >= 0 ? [2, 3, d / 30] : [2, 1, -d / 30];
  const col = (k) => A[k] + (B[k] - A[k]) * f;
  // Gray ("may not be achievable") only where the gray value itself applies (owner, 10 Dec 2026): at
  // a row in use, every temperature column used is gray, e.g. ISA+30 or warmer when only the ISA+30
  // column is gray. Between a gray and a clear column (ISA+2 at 75%) it isn't flagged.
  const tw = [[c0, 1 - g], [c1, g]].filter(([, w]) => w > 1e-9);
  if ([[A, 1 - f], [B, f]].some(([r, w]) => w > 1e-9 && tw.every(([k]) => r[k + 3]))) flags.gray = true;
  const tas = col(c0) + (col(c1) - col(c0)) * g - AC_CRUISE_LOSS_KT - EVS_CRUISE_LOSS_KT;
  return { tas, gph: CRUISE[power].gph, flags };
}
// Minutes above a cabin pressure altitude, and when first crossed: pts [{ ms, pa }]
function o2Exposure(pts) {
  const above = (k) => {
    let ms = 0, first = null;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dt = b.ms - a.ms;
      if (a.pa > k && b.pa > k) { ms += dt; first = first ?? a.ms; }
      else if (a.pa > k || b.pa > k) {
        const tc = a.ms + (dt * (k - a.pa)) / (b.pa - a.pa);               // crossing time
        if (a.pa > k) { ms += tc - a.ms; first = first ?? a.ms; } else { ms += b.ms - tc; first = first ?? tc; }
      }
    }
    return { min: ms / 60000, first };
  };
  return { top: Math.max(...pts.map((q) => q.pa)), a125: above(12500), a14: above(14000), a15: above(15000) };
}
// The SR22T's performance for the flight model
function sr22tPerf(power) {
  return {
    climbTable: CLIMB_TABLE,
    hotFactor: (dev) => 1 + (CLIMB_HOT_PCT_PER_10C / 100) * (Math.max(0, dev) / 10),
    cruise: (ind, pa, oat) => cruiseAt(power, ind, pa, oat),
    descent: { fpm: DESCENT_FPM, maxFpm: DESCENT_MAX_FPM, tas: DESCENT_KTAS, gph: CRUISE[power].gph },
  };
}
// Fuel (gal) from the profile: start/taxi/takeoff, climb, cruise, descent; then what's left and
// the reserve. start = usable fuel at engine start (null: not given, full tanks assumed and said).
function fuelPlan(pr, power, start, resMin) {
  const f = { taxi: TAXI_GAL, climb: pr.fuel.climb, cruise: pr.fuel.cruise, descent: pr.fuel.descent };
  f.total = f.taxi + f.climb + f.cruise + f.descent;
  f.start = start ?? USABLE_GAL; f.assumedFull = start === null || start === undefined;
  f.land = f.start - f.total;
  f.gph = CRUISE[power].gph;
  f.resMin = resMin; f.resGal = (CRUISE[power].gph * resMin) / 60;
  f.enduranceMin = (Math.max(0, f.land) / CRUISE[power].gph) * 60;   // at the chosen power
  f.short = f.land < 0; f.underRes = !f.short && f.land < f.resGal;
  return f;
}

// ---------- Downloads ----------
const SOURCES = {};          // name -> "live" | "reused" (recent saved copy, not downloaded) | "cached" (download failed) | "failed"
const SOURCE_AGE = {};       // name -> age (ms) of the saved copy used
// name -> why a download didn't give data, in a few words (owner, 16 Dec 2026: "didn't load" alone
// didn't say whether it timed out or was refused): "timed out", "HTTP 503", "no connection" ...
const SOURCE_WHY = {};
function failWhy(e) {
  const s = String((e && e.message) || e || "");
  return /timed? ?out/i.test(s) ? "timed out" : /^HTTP \d+/.test(s) ? s.match(/^HTTP \d+/)[0]
    : /no time/i.test(s) ? "out of time" : /offline|not connected|network connection/i.test(s) ? "no connection"
    : /empty reply/i.test(s) ? "empty reply" : /JSON|Unexpected|parse/i.test(s) ? "unreadable reply"
    : /budget/i.test(s) ? "next refresh" : "";
}
function cachePath(name) {
  const fm = FileManager.local();
  const dir = fm.joinPath(fm.documentsDirectory(), "route-cache");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* optional */ }
  return fm.joinPath(dir, `${name}.json`);
}
// A download with a saved copy: live if it answers and passes the check, else the saved copy
// (up to maxH hours old, marked cached), else null
// freshH: a saved copy this new is used without downloading again (data that only changes every
// few hours: guidance, airport positions), so refreshes don't spend the run's time on it
// freshOk (optional): a stricter check for reusing a recent copy without asking (the model forecast:
// it must still reach as far as this run needs). A copy that passes ok but not freshOk is still the
// fallback when the download fails, and its gaps are then said where they fall.
async function withCache(name, key, maxH, load, ok, freshH = 0, freshOk = ok) {
  const fm = FileManager.local();
  const path = cachePath(name);
  if (freshH > 0) {
    const c0 = readJson(fm, path), a0 = c0 ? Date.now() - num(c0.t) : NaN;
    // A recent saved copy reused (guidance runs, airport positions): "reused", never "live"
    if (c0 && c0.key === key && a0 >= 0 && a0 < freshH * 3600000 && ok(c0.d) && freshOk(c0.d)) { if (!RUN_DONE) { SOURCES[name] = "reused"; SOURCE_AGE[name] = a0; } return c0.d; }
  }
  const started = Date.now();
  try {
    const d = await load();
    if (!ok(d)) { if (!RUN_DONE) SOURCE_WHY[name] = "incomplete answer"; }
    else {
      // Saved unless the run has finished, or another run (widget and app at once) saved a newer copy
      // since this download started
      if (!RUN_DONE) { const cur = readJson(fm, path); if (!(cur && num(cur.t) > started)) writeJson(fm, path, { key, t: Date.now(), d }); }
      if (!RUN_DONE) SOURCES[name] = "live";
      return d;
    }
  } catch (e) { console.log(`${name}: ${e}`); if (!RUN_DONE) SOURCE_WHY[name] = failWhy(e); }
  const c = readJson(fm, path);
  const age = c ? Date.now() - num(c.t) : NaN;
  if (c && c.key === key && age >= 0 && age < maxH * 3600000 && ok(c.d)) { if (!RUN_DONE) { SOURCES[name] = "cached"; SOURCE_AGE[name] = age; } return c.d; }
  if (!RUN_DONE) SOURCES[name] = "failed";
  return null;
}
// Open-Meteo's free service allows 10,000 calls a day, 5,000 an hour and 600 a minute, shared by every
// device on the same connection, and weighs each request (each location, and each 10 variables,
// counts). After it answers HTTP 429 (limit reached), nothing more is asked of it for a while (by the
// limit hit: see getJSON; owner, 10 Dec 2026): saved copies are used, and the widget says the limit was reached and when it
// asks again. OM_LIMIT: { until, reason } while backing off.
const OM_BLOCK_MIN = 60;
let OM_LIMIT = null;
const omFile = () => cachePath("openmeteo-limit");
function omBlocked() {
  const b = readJson(FileManager.local(), omFile()), u = b ? num(b.until) : null;
  // A time further ahead than the back-off itself (clock changed) is not trusted
  return u !== null && u > Date.now() && u <= Date.now() + 25 * 3600000 ? { until: u, reason: String(b.reason || "") } : null;
}
// "daily", "hourly", "per-minute" from Open-Meteo's own reason, else ""
const omKind = (r) => (/daily/i.test(r) ? "daily" : /hourly/i.test(r) ? "hourly" : /minut/i.test(r) ? "per-minute" : "");
// Open-Meteo's weight for a request, as it counts calls: each location is a call, and more than 10
// variables or more than 2 weeks count as more (61 variables at 16 points: ~98 calls)
function omWeight(url) {
  // Read from the text (Scriptable has no URL object)
  const q = (k) => { const m = String(url).match(new RegExp(`[?&]${k}=([^&]*)`)); return m ? decodeURIComponent(m[1]) : ""; };
  const locs = q("latitude").split(",").filter(Boolean).length || 1;
  const vars = q("hourly").split(",").filter(Boolean).length;
  const days = (num(q("forecast_hours")) || 0) / 24;
  return locs * Math.max(1, vars / 10) * Math.max(1, days / 14);
}
// Per-minute budget (owner, 16 Dec 2026: a new route, ELP to SNL, asked ~520 calls at once, close to
// the 600-a-minute limit shared by every device on the connection, and the limit was hit). What this
// device asked in the last minute is kept in a file (all widgets on it); a request that would take it
// past OM_MINUTE_BUDGET isn't asked this run: its saved copy is used, or it's asked next refresh.
// Requests reserve in the order they start (Route: model, then route-line terrain, then the side
// samples), so the side samples wait first. Terrain is saved for a year once complete, so a new
// route settles within a refresh or two and later runs ask only for the model (~100 an hour).
const OM_MINUTE_BUDGET = 400;
const omUsedFile = () => cachePath("openmeteo-used");
function omReserve(w) {
  const fm = FileManager.local(), now = Date.now();
  const log = (readJson(fm, omUsedFile()) || []).filter((x) => x && num(x.t) !== null && now - x.t >= 0 && now - x.t < 60000);
  const used = log.reduce((s, x) => s + (num(x.w) || 0), 0);
  if (used + w > OM_MINUTE_BUDGET) return false;
  log.push({ t: now, w: Math.round(w * 10) / 10 });
  if (!RUN_DONE) writeJson(fm, omUsedFile(), log);
  return true;
}

// tmo: a shorter limit for this request (seconds), for downloads done one after another
async function getJSON(url, tmo) {
  if (!NET_OK()) throw new Error("no time");
  const om = /^https:\/\/api\.open-meteo\.com\//.test(url);
  if (om) { const b = omBlocked(); if (b) { OM_LIMIT = b; throw new Error("Open-Meteo limit reached: not asked"); } }
  if (om && !omReserve(omWeight(url))) throw new Error("held: Open-Meteo per-minute budget");
  const req = new Request(url);
  req.timeoutInterval = tmo ? Math.min(tmo, NET_TIMEOUT()) : NET_TIMEOUT();
  // aviationweather.gov asks for a custom user agent (requests without one can be filtered out): the
  // shared one (AWC_AGENT, core/airport-lookup.js), as every TDW widget sends (review, 16 Dec 2026)
  req.headers = { "User-Agent": AWC_AGENT };
  const text = await req.loadString();
  const code = req.response && num(req.response.statusCode);
  if (om && code === 429) {
    let reason = "";
    try { const j = JSON.parse(text); reason = String((j && j.reason) || "").slice(0, 120); } catch (e) { /* no reason given */ }
    // How long, by the limit hit (owner, 10 Dec 2026): per-minute 2 min, hourly 60 min, daily until the
    // daily count resets (0:00 UTC), unknown 60 min
    const kind = omKind(reason), now = Date.now(), d = new Date(now);
    const until = kind === "per-minute" ? now + 2 * 60000 : kind === "daily"
      ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) : now + OM_BLOCK_MIN * 60000;
    OM_LIMIT = { until, reason };
    if (!RUN_DONE) writeJson(FileManager.local(), omFile(), { ...OM_LIMIT, t: Date.now() });
    throw new Error(`HTTP 429${reason ? ` (${reason})` : ""}`);
  }
  if (code !== null && code >= 400) throw new Error(`HTTP ${code}`);
  // "Nothing to report" is HTTP 204 (aviationweather.gov: a valid request with no data): an answer, an
  // empty list. Any other reply must be JSON (review of #125, Dec 2026): a blank HTTP 200 had been
  // read as an empty list, i.e. as "no CWAs", when nothing was actually said
  if (code === 204) return [];
  if (!String(text || "").trim()) throw new Error(`empty reply (HTTP ${code ?? "?"})`);
  return JSON.parse(text);
}

// Terrain along the route (Open-Meteo elevation, 90 m model, meters): feet MSL
// Asked for 100 points at a time (Open-Meteo's elevation API takes a list per request), all requests
// at once. A point it doesn't return stays null (unknown), never 0. A request that fails leaves only
// its own points unknown: the others are kept (used for this run, not saved), and a complete saved
// copy is preferred when there is one. name: the cache ("terrain" = the route line, as in #104, so
// its saved copies are still used; "terrain-side" = the corridor samples).
// Terrain doesn't change: a complete saved copy for the same route and points is always used without
// asking again (one file per route, so several Route widgets don't replace each other's). Complete
// means every point has a valid elevation (review, 13 Dec 2026: a reply with fewer elevations than
// asked for had been padded with unknowns and saved for a year). A reply that is short, or has a
// value that can't be read, is used for this run only, not saved, and asked for again next refresh.
const keyHash = (k) => { let h = 5381; for (let i = 0; i < k.length; i++) h = ((h * 33) ^ k.charCodeAt(i)) >>> 0; return h.toString(36); };
async function loadTerrain(pts, key, base = "terrain") {
  let partial = null, held = 0;
  const name = `${base}-${keyHash(key)}`;
  // Each complete, valid batch of 100 is also saved on its own (review of #138: with the 4th of 4
  // batches held, the first 3 were used once and then asked for again). Kept by the batch's own
  // coordinates, so a saved batch is only ever used for exactly those points; the next refresh asks
  // only for the missing batches. The whole line counts as complete (and is saved as before) only
  // when every batch is in; until then it stays incomplete, and is said so.
  const partsPath = cachePath(`${name}-parts`);
  const elev = (v) => { const m = num(v); return m === null || m < -460 || m > 9000 ? null : Math.round(m * 3.28084); };
  // Elevations in feet within the same limits as elev's, for a saved copy too (ROUTE-004, Dec 2026: a
  // damaged one with -99,999 ft had been used as it was): refused, asked for again, else unknown
  const ftOk = (v) => Number.isFinite(v) && v >= -1510 && v <= 29530;
  const whole = (a) => Array.isArray(a) && a.length === pts.length && a.every(ftOk);
  const d = await withCache(name, key, 24 * 365, async () => {
    const fm = FileManager.local();
    const chunks = [];
    for (let i = 0; i < pts.length; i += 100) chunks.push(pts.slice(i, i + 100));
    const qs = chunks.map((c) => `latitude=${c.map((p) => p.lat.toFixed(4)).join(",")}&longitude=${c.map((p) => p.lon.toFixed(4)).join(",")}`);
    const saved0 = readJson(fm, partsPath);
    const saved = saved0 && saved0.key === key && saved0.parts && typeof saved0.parts === "object" ? saved0.parts : {};
    // A saved batch: same coordinates, one valid elevation (feet) per point
    const fromSaved = (ci) => { const b = saved[qs[ci]]; return Array.isArray(b) && b.length === chunks[ci].length && b.every(ftOk) ? b : null; };
    const have = chunks.map((_, ci) => fromSaved(ci));
    const res = await Promise.all(chunks.map((c, ci) => (have[ci] ? Promise.resolve(null) : getJSON(`https://api.open-meteo.com/v1/elevation?${qs[ci]}`)
      .then((j) => (j && Array.isArray(j.elevation) ? j.elevation : null), (e) => { console.log(`${name}: ${e}`); if (/budget/.test(String(e))) held++; return null; }))));
    // Newly complete batches saved (unless the run has finished)
    const fresh = {};
    res.forEach((e, ci) => { if (!have[ci] && e && e.length === chunks[ci].length && e.every((v) => elev(v) !== null)) fresh[qs[ci]] = e.map(elev); });
    const keep = {};
    qs.forEach((q, ci) => { if (have[ci]) keep[q] = have[ci]; else if (fresh[q]) keep[q] = fresh[q]; });
    // Saved whenever a batch came in, also when that completes the line (review of #153): the whole
    // line is saved after this returns, and if that save fails these batches are what the next refresh
    // has. Removed below, once the whole line is confirmed saved.
    if (Object.keys(fresh).length && !RUN_DONE) writeJson(fm, partsPath, { key, parts: keep });
    const out = [];
    res.forEach((e, ci) => chunks[ci].forEach((_, k) => out.push(have[ci] ? have[ci][k] : e ? elev(e[k]) : null)));
    if (have.some(Boolean)) res.forEach((e, ci) => { if (have[ci]) res[ci] = have[ci]; });   // counted as answered below
    const failed = res.filter((e) => e === null).length;
    // A reply with the wrong number of elevations, or any it can't read: incomplete
    const short = res.filter((e, ci) => e !== null && !have[ci] && (e.length !== chunks[ci].length || e.some((v) => elev(v) === null))).length;
    if (failed || short) {
      partial = out;
      throw new Error(`${failed ? `${failed} of ${res.length} requests failed${held === failed ? " (held: per-minute budget)" : ""}` : ""}${failed && short ? "; " : ""}${short ? `${short} incomplete` : ""}`);
    }
    return out;
  }, whole, 24 * 365);
  // The saved batches go only once the whole line is confirmed saved (review of #153: they were
  // removed before the whole line was written, so a failed write left neither; the elevations are
  // still used for this run either way)
  if (d && !RUN_DONE) {
    try {
      const fm = FileManager.local();
      if (fm.fileExists(partsPath)) { const c = readJson(fm, cachePath(name)); if (c && c.key === key && whole(c.d)) fm.remove(partsPath); }
    } catch (e) { /* stays: used again next refresh */ }
  }
  if (base !== "terrain" && !RUN_DONE) delete SOURCES[name];   // side samples: unknown ones are counted, not listed
  if (d) return d;
  // Nothing saved for this route: the points that did come in (the unknown ones are counted and said)
  if (partial && partial.some((v) => v !== null)) { if (!RUN_DONE) delete SOURCES[name]; return partial; }
  return null;
}

const MODEL_COPIES = 6;
// Review of #124 (Dec 2026): each copy's age comes from the file's modification time (no forecast
// is read and parsed just to find it; a copy whose time can't be read is parsed as before), and the
// cleanup runs after this route's copy is written, so at most MODEL_COPIES are left. current: this
// route's file name, never removed by its own run.
function pruneModelCopies(current) {
  try {
    const fm = FileManager.local(), dir = fm.joinPath(fm.documentsDirectory(), "route-cache");
    if (!fm.fileExists(dir)) return;
    const old = fm.joinPath(dir, "model.json");                       // before December 2026: one file for all routes
    if (fm.fileExists(old)) fm.remove(old);
    const timeOf = (p) => {
      try { const d = fm.modificationDate(p), t = d ? d.getTime() : NaN; if (Number.isFinite(t)) return t; } catch (e) { /* below */ }
      const c = readJson(fm, p); return c ? num(c.t) : null;
    };
    const list = fm.listContents(dir).filter((n) => /^model-[0-9a-z]+\.json$/.test(n))
      .map((n) => { const p = fm.joinPath(dir, n); return { n, p, t: timeOf(p) }; });
    const now = Date.now();
    const fresh = (x) => x.t !== null && now - x.t >= -60000 && now - x.t < ROUTE_CACHE_HOURS * 3600000;
    const keep = list.filter((x) => x.n === `${current}.json` || fresh(x))
      .sort((a, b) => (b.n === `${current}.json`) - (a.n === `${current}.json`) || b.t - a.t);
    const drop = [...list.filter((x) => !keep.includes(x)), ...keep.slice(MODEL_COPIES)];
    for (const x of drop) { try { fm.remove(x.p); } catch (e) { /* next time */ } }
  } catch (e) { /* the copies are optional */ }
}
// Model forecast at points along the route: pressure-level temperature, cloud, height and wind
async function loadModel(pts, hours, key) {
  const vars = [];
  for (const L of LEVELS) for (const v of ["temperature", "cloud_cover", "geopotential_height", "wind_speed", "wind_direction"]) vars.push(`${v}_${L}hPa`);
  vars.push("freezing_level_height");
  const lat = pts.map((p) => p.lat.toFixed(3)).join(","), lon = pts.map((p) => p.lon.toFixed(3)).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${vars.join(",")}` +
    `&wind_speed_unit=kn&timeformat=unixtime&past_hours=1&forecast_hours=${hours}`;
  // A saved copy under an hour old for the same route, points and departure hour is used without
  // asking again (owner, 10 Dec 2026): the model updates hourly, and this halves the calls.
  // One file per route, points and departure hour (review, 13 Dec 2026: a single model.json was
  // replaced each time another Route widget ran, so alternating widgets asked again every time);
  // kept bounded: copies past their ROUTE_CACHE_HOURS go, and at most MODEL_COPIES are kept.
  const name = `model-${keyHash(key)}`;
  const ok = (a) => Array.isArray(a) && a.length === pts.length && a.every((x) => x && x.hourly && Array.isArray(x.hourly.time) && x.hourly.time.length > 0);
  // Reused without asking only when it reaches as far as this run asks for (review of #156: the key
  // has the departure hour, not the length, so a 5-hour copy had been reused for an 8-hour request).
  // A longer copy covers a shorter request. One hour short is allowed: a copy saved in the previous
  // clock hour ends an hour earlier, and the request already has 3 hours to spare.
  const need = (Math.floor(Date.now() / 3600000) + hours - 2) * 3600;
  const reaches = (a) => a.every((x) => Math.max(...x.hourly.time.map(num).filter((t) => t !== null)) >= need);
  const d = await withCache(name, key, ROUTE_CACHE_HOURS, async () => {
    const d = await getJSON(url);
    return Array.isArray(d) ? d : d && d.hourly ? [d] : null;
  }, ok, 1, reaches);
  pruneModelCopies(name);
  return d;
}

// G-AIRMETs (icing, turbulence, IFR, mountain obscuration). The feed gives the current snapshot by
// default; later snapshots (every 3 h, up to 12 h after issuance) are asked for with fore=3, 6 ...
// only as far as the flight needs. A later snapshot counts only when the answer really is for that
// time (an answer for another time, e.g. the setting ignored, is never used as if it were).
// Kept: areas near the route (saves memory and storage). end = the last snapshot time covered.
async function loadGairmets(key, pts, arrMs) {
  const kinds = ["ice", "turb-hi", "turb-lo", "ifr", "mtn_obs"];
  const la = pts.map((p) => p.lat), lo = pts.map((p) => p.lon);
  const B = [Math.min(...la) - 1.5, Math.max(...la) + 1.5, Math.min(...lo) - 2, Math.max(...lo) + 2];
  const near = (g) => {                                             // readable records only
    const c = g.coords.map((x) => ({ la: num(x.lat), lo: num(x.lon) }));
    if (!c.length) return false;
    const a = Math.min(...c.map((x) => x.la)), b = Math.max(...c.map((x) => x.la)), d = Math.min(...c.map((x) => x.lo)), e = Math.max(...c.map((x) => x.lo));
    return a <= B[1] && b >= B[0] && d <= B[3] && e >= B[2];       // its box overlaps the route's
  };
  // Every hazard comes in one answer per snapshot time (no hazard filter: checked on the owner's device,
  // 13 Dec 2026, each hazard's areas identical to its own filtered request), then is split by hazard
  // here: 2 requests for now and +3 h instead of 10. Each hazard is still judged on its own below.
  const HZ = { ice: "ICE", "turb-hi": "TURB-HI", "turb-lo": "TURB-LO", ifr: "IFR", mtn_obs: "MT_OBSC" };
  // A record that can't be read (no valid time, or an outline with any point that can't be) is counted
  // (bad), never dropped as if it weren't there: a hazard with one is not covered for that time
  // (review, 13 Dec 2026: an unreadable icing record had made icing count as "empty").
  const readable = (x) => !!x && Number.isFinite(Date.parse(x.validTime)) && Array.isArray(x.coords) && !!areaOf({ coords: x.coords });
  const summary = (d, unknown = 0) => {
    const bad = d.filter((x) => !readable(x)).length + unknown;
    d = d.filter(readable);
    const vts = d.map((x) => Date.parse(x && x.validTime)).filter(Number.isFinite);
    // Snapshot 0's time: validTime minus the forecast hour when given, else the earliest time
    const f0 = d.map((x) => { const v = Date.parse(x && x.validTime), f = num(x && (x.forecast ?? x.forecastHour)); return Number.isFinite(v) && f !== null ? v - f * 3600000 : null; }).filter((v) => v !== null);
    return { list: d.filter(near), times: [...new Set(vts)], base: f0.length ? Math.min(...f0) : vts.length ? Math.min(...vts) : null, bad };
  };
  const answers = {};
  const allAt = (fore, T) => (answers[fore] = answers[fore] || withCache(`gairmet-all${fore ? `-f${fore}` : ""}`, `${key}${fore ? `-${T}` : ""}`, ROUTE_CACHE_HOURS, async () => {
    const d = await getJSON(`https://aviationweather.gov/api/data/gairmet?format=json${fore ? `&fore=${fore}` : ""}`);
    if (!Array.isArray(d)) return null;
    // A record with no hazard name could be any hazard: counted as unreadable for every one
    const unknown = d.filter((x) => !x || typeof x !== "object" || typeof x.hazard !== "string" || !x.hazard.trim()).length;
    return { byHz: Object.fromEntries(kinds.map((h) => [h, summary(d.filter((x) => x && typeof x.hazard === "string" && x.hazard.toUpperCase() === HZ[h]), unknown)])) };
  }, (x) => !!x && !!x.byHz && kinds.every((h) => x.byHz[h] && Array.isArray(x.byHz[h].list) && Array.isArray(x.byHz[h].times)), FRESH_H.gairmet));
  const one = async (h, fore, T) => { const x = await allAt(fore, T); return x ? x.byHz[h] : null; };
  // Coverage is tracked for each hazard (review, Dec 2026): one hazard's answer for a time never
  // counts for another's. An answer is, for a snapshot time T: "time" (areas valid at T), "empty"
  // (an empty list), "wrong" (areas, none valid at T: e.g. the fore setting ignored), "unreadable"
  // (a record for it that can't be read: never "empty") or "failed".
  const stateAt = (x, T) => (x === null ? "failed" : (x.bad || 0) > 0 ? "unreadable" : !x.times.length ? "empty" : x.times.some((t) => Math.abs(t - T) < 5 * 60000) ? "time" : "wrong");
  const cur0 = await Promise.all(kinds.map((h) => one(h, 0)));
  // Now: a hazard with an unreadable record counts as not answered (not covered, partial)
  const curBad = Object.fromEntries(kinds.map((h, i) => [HZ[h], !!cur0[i] && (cur0[i].bad || 0) > 0]));
  const cur = cur0.map((x) => (x && (x.bad || 0) > 0 ? null : x));
  // The readable records of every hazard are shown, those of a hazard with an unreadable record too
  // (review of #124, Dec 2026: one malformed icing record had hidden a valid icing area on the route);
  // coverage (snaps, partial, end) is tracked apart and still counts that hazard as not covered.
  // shown: for each hazard, the snapshot times its listed areas are drawn for
  const list = cur0.filter(Boolean).flatMap((x) => x.list);
  const shown = {};
  kinds.forEach((h, i) => { shown[HZ[h]] = cur0[i] ? [...cur0[i].times] : []; });
  const all = cur.filter(Boolean).flatMap((x) => x.times);
  const bases = cur.filter((x) => x && x.base !== null).map((x) => x.base);
  const partial = cur.some((x) => x === null);
  const unreadable = Object.keys(curBad).filter((k) => curBad[k]);
  // snaps: for each hazard, the snapshot times answered for it (an empty answer counts: none then)
  const snaps = {};
  if (!all.length) { kinds.forEach((h) => { snaps[HZ[h]] = []; }); return { list, partial, end: null, snaps, shown, states: {}, unreadable }; }
  const base = bases.length ? Math.min(...bases) : Math.min(...all);
  kinds.forEach((h, i) => { const x = cur[i]; snaps[HZ[h]] = x === null ? [] : [...new Set([base, ...x.times])].sort((p, q) => p - q); });
  // end: the last time every hazard is covered to (the least covered hazard decides)
  const lastOf = (h) => { const t = snaps[HZ[h]]; return t.length ? t[t.length - 1] : null; };
  const endNow = () => { const e = kinds.map(lastOf); return e.some((t) => t === null) ? base : Math.min(...e); };
  let end = endNow();
  const states = {};
  for (const f of [3, 6, 9, 12]) {
    if (end + 90 * 60000 >= arrMs || remainingS() < 8) break;      // covered, or no time left
    const T = base + f * 3600000;
    if (T <= end) continue;
    const got = await Promise.all(kinds.map((h) => one(h, f, T)));
    const st = got.map((x) => stateAt(x, T));
    states[f] = Object.fromEntries(kinds.map((h, i) => [HZ[h], st[i]]));
    // An empty answer is trusted only when another hazard's answer in the same round shows the feed
    // answered for T (an empty list carries no time of its own)
    const timed = st.includes("time");
    let allCovered = true;
    kinds.forEach((h, i) => {
      const ok = st[i] === "time" || (st[i] === "empty" && timed);
      // Unreadable for T: not covered, but its readable areas valid at T are still shown
      if (st[i] === "unreadable" && got[i] && got[i].times.some((t) => Math.abs(t - T) < 5 * 60000)) {
        list.push(...got[i].list.filter((g) => Math.abs(Date.parse(g.validTime) - T) < 5 * 60000));
        shown[HZ[h]].push(T);
      }
      if (!ok) { allCovered = false; return; }
      // A gap before (or not covered now at all: failed or unreadable): not continuous, never covered from T
      if (lastOf(h) === null || lastOf(h) < T - 3.5 * 3600000) { allCovered = false; return; }
      snaps[HZ[h]].push(T);
      shown[HZ[h]].push(T);
      list.push(...got[i].list.filter((g) => Math.abs(Date.parse(g.validTime) - T) < 5 * 60000));
    });
    end = endNow();
    if (!allCovered) break;                                       // incomplete for some hazard: stop here
  }
  return { list, partial, end, snaps, shown, states, unreadable };
}
// Domestic SIGMETs (convective, severe icing and turbulence ...)
async function loadSigmets() {
  return withCache("sigmet", "all", ROUTE_CACHE_HOURS, () => getJSON("https://aviationweather.gov/api/data/airsigmet?format=json&type=sigmet"), Array.isArray, FRESH_H.sigmet);
}
// Center Weather Advisories (short-notice warnings from the ARTCCs)
async function loadCwas() {
  return withCache("cwa", "all", ROUTE_CACHE_HOURS, () => getJSON("https://aviationweather.gov/api/data/cwa?format=json"), Array.isArray, FRESH_H.cwa);
}
// PIREPs (last 2 h) around a few stations along the route: the feed searches by station and distance.
// Reports kept: icing or turbulence, with a position and altitude, within the corridor.
const SEV_TEXT = { 0.5: "TRC", 1: "LGT", 1.5: "LGT-MOD", 2: "MOD", 2.5: "MOD-SEV", 3: "SEV", 4: "EXTM" };
function sevOf(v) {
  const u = String(v || "").toUpperCase();
  return /EXTM/.test(u) ? 4 : /MOD-SEV/.test(u) ? 2.5 : /SEV|HVY/.test(u) ? 3 : /LGT-MOD/.test(u) ? 1.5 : /MOD/.test(u) ? 2 : /LGT/.test(u) ? 1 : /TRC/.test(u) ? 0.5 : 0;
}
function pirepOf(p) {
  if (!p || typeof p !== "object") return null;
  const g = p.geometry && Array.isArray(p.geometry.coordinates) ? p.geometry.coordinates : null;
  const lat = num(p.lat) ?? (g ? num(g[1]) : null), lon = num(p.lon) ?? (g ? num(g[0]) : null);
  // Altitude in hundreds of feet: the field, else the report's own /FL080 (a 0 or blank field is
  // treated as not given); none at all: not used (never drawn at the surface by mistake)
  const raw = String(p.rawOb || "");
  let fl = num(p.fltLvl ?? p.fltlvl);
  if (fl === null || fl <= 0) { const m = raw.match(/\/FL(\d{3})\b/); fl = m ? Number(m[1]) : null; }
  if (!posOk(lat, lon) || fl === null || fl <= 0 || fl > 600) return null;
  const ms = tms(p.obsTime);
  return { lat, lon, ft: fl * 100, ms: Number.isFinite(ms) ? ms : null, raw: String(p.rawOb || ""),
    ice: Math.max(sevOf(p.icgInt1), sevOf(p.icgInt2)), turb: Math.max(sevOf(p.tbInt1), sevOf(p.tbInt2)) };
}
async function loadPireps(centers, key, fine) {
  const parts = await Promise.all(centers.map((c, i) => withCache(`pirep-${i}`, `${key}-${c.id}-${c.r}`, 1,
    () => getJSON(`https://aviationweather.gov/api/data/pirep?id=${c.id}&distance=${c.r}&age=2&format=json`), Array.isArray, FRESH_H.pirep)));
  // One record per report before anything is counted (review of #138: search areas overlap, so the
  // same unreadable report from two searches had been counted twice). Identity: the feed's id when it
  // gives one, else the report's text, time and position as given
  const pid = (p) => (p.pirepId !== undefined && p.pirepId !== null && String(p.pirepId) !== "" ? `id:${p.pirepId}`
    : `${String(p.rawOb || "").replace(/\s+/g, " ").trim()}|${p.obsTime ?? ""}|${p.lat ?? ""}|${p.lon ?? ""}`);
  const uniq = new Map();
  for (const p of parts.filter(Boolean).flat()) if (p && typeof p === "object" && !uniq.has(pid(p))) uniq.set(pid(p), p);
  const all = [...uniq.values()];
  const parsed = all.map((p) => ({ p, r: pirepOf(p) }));
  const read = parsed.map((x) => x.r).filter(Boolean);
  // Reports of icing or turbulence that can't be used (no position or altitude: review of #126, Dec
  // 2026: a severe icing report with no altitude had been dropped with nothing said, because the flag
  // only came on when every report failed): counted and said, the usable ones still shown. A report
  // says icing or turbulence by its decoded intensity, or by /IC or /TB in its text.
  const saysHz = (p) => Math.max(sevOf(p.icgInt1), sevOf(p.icgInt2), sevOf(p.tbInt1), sevOf(p.tbInt2)) > 0 || /\/(IC|TB)\b/.test(String(p.rawOb || ""));
  const unreadHz = parsed.filter((x) => !x.r && saysHz(x.p)).length;
  const seen = new Set(), list = [];
  for (const r of read) {
    if (!(r.ice > 0 || r.turb > 0) || seen.has(r.raw + r.lat + r.lon)) continue;
    seen.add(r.raw + r.lat + r.lon);
    let best = Infinity, s = 0, i0 = 0;
    fine.forEach((p, i) => { const d = distNm(r, p); if (d < best) { best = d; s = p.s; i0 = i; } });
    if (best <= CORRIDOR_NM + 10) list.push({ ...r, s, i: i0 });
  }
  return { list, unread: all.length > 0 && read.length === 0, unreadHz, partial: parts.some((x) => x === null) };
}
// METARs and TAFs in boxes along the route
// Altimeter setting (hPa) for an airport: its own current METAR, else the nearest current one
// within 25 nm; { id, hpa } or null. The feed gives the altimeter in hPa (checked: 850-1100).
function altimFor(metars, ap) {
  if (!Array.isArray(metars) || !ap) return null;
  const ok0 = metars.filter((m) => m && posOk(m.lat, m.lon) && usableAge(m, OBS_MAX_AGE_MINUTES) && paOffsetFt(num(m.altim)) !== null);
  // The newest usable report for each station first (review of #126, Dec 2026: the first in the answer
  // had been used, which could be an older one), then the airport's own, else the nearest within 25 nm
  const byId = new Map();
  for (const m of ok0) { const o = byId.get(m.icaoId); if (!o || reportAgeMin(m) < reportAgeMin(o)) byId.set(m.icaoId, m); }
  const ok = [...byId.values()];
  const own = ok.find((m) => ownStation(m.icaoId, ap.id));
  const m = own || ok.map((x) => ({ x, d: distNm({ lat: num(x.lat), lon: num(x.lon) }, ap) })).filter((o) => o.d <= 25).sort((a, b) => a.d - b.d).map((o) => o.x)[0];
  return m ? { id: m.icaoId, hpa: num(m.altim) } : null;
}
// The newest TAF seen for each station, and the one in effect until it starts, kept in one file for every
// route (owner, 26 Dec 2026: the same protection as TDW TAF and Large, TAF-003). When a download has an
// older issue than a saved one that is still valid (a lagging server), the saved one is added to the list,
// marked with when it was saved (_savedAt). Only for a station the download has a record for.
// - Only a TAF that can be used, with an issue time that can be compared (issuedAt), counts: a damaged one
//   never beats a saved one (review of #197). A later cancellation (CNL) does end the older ones, and is
//   kept too: a lagging server that sends the cancelled TAF again must not bring it back.
// - A saved TAF is dropped once a newer issue covers all that is left of it: normally the one in effect and
//   the next one stay. Which of them counts at a time is stationCat's to say.
// got: [{ t: when it was downloaded (ms), d: TAF }]
const TAF_NEWEST_MAX = 200;
function newestTafs(got) {
  if (!got.length) return [];
  const fm = FileManager.local(), path = cachePath("taf-newest"), now = Date.now(), nowS = now / 1000;
  const entry = (s, dl) => {
    try {
      const d = s.d, c = cleanGroups({ ...d }), iss = issuedAt(c), use = tafUsable(c), cnl = !use && saysCnl(c.rawTAF);
      if (!/^[A-Z0-9]{3,4}$/.test(String(d.icaoId || "")) || (!cnl && !posOk(d.lat, d.lon)) || !Number.isFinite(iss) || !(use || cnl)) return null;
      // A saved time that can't be right (after now, or before the issue): counted from the issue, never as newer
      const t = num(s.t), okT = t !== null && t <= now && t >= iss - 3600000;
      return { id: d.icaoId, d, dl, cnl, iss, from: c.validTimeFrom, to: c.validTimeTo, t: okT ? t : Math.min(iss, now) };
    } catch (e) { return null; }                                  // a damaged record in the file
  };
  const covers = (n, s) => n.cnl || (n.from <= Math.max(nowS, s.from) && s.to <= n.to);
  // null: no file yet; undefined: it's there but can't be read now (then it isn't saved over)
  const read = () => { try { return fm.fileExists(path) ? fm.readString(path) : null; } catch (e) { return undefined; } };
  // A file cut off while it was being saved: the whole records before the cut
  const parse = (text) => { try { return JSON.parse(text); } catch (e) { /* below */ } try { return JSON.parse(`${text.slice(0, text.lastIndexOf(',{"t":'))}]}`); } catch (e) { return null; } };
  const dls = got.map((g) => entry(g, true)).filter(Boolean), here = new Set(got.map((g) => g.d.icaoId));
  let kept = [];
  // Read again just before saving, and once more after it: if another run saved meanwhile, merged with that.
  // Scriptable has no file lock: this makes a lost save unlikely, not impossible
  for (let i = 0; i < 4; i++) {
    const text = read(), file = text ? parse(text) : null;
    const all = [...dls, ...(file && Array.isArray(file.list) ? file.list : []).map((s) => entry(s, false)).filter(Boolean)];
    // The same issue twice: the copy downloaded last. Of the cancellations, a station's newest
    kept = all.filter((s, k) => (!s.cnl || now < s.iss + CNL_KEEP_MS) && !all.some((n, m) => m !== k && n.id === s.id && (s.cnl ? n.cnl : covers(n, s)) && (n.iss > s.iss || (n.iss === s.iss && ((n.cnl && !s.cnl) || n.t > s.t || (n.t === s.t && m < k))))));
    const by = new Map(), out = [];
    for (const s of [...kept].sort((a, b) => here.has(b.id) - here.has(a.id) || b.iss - a.iss)) by.set(s.id, [...(by.get(s.id) || []), s]);
    for (const l of by.values()) if (out.length + l.length <= TAF_NEWEST_MAX) out.push(...l.map((s) => ({ t: s.t, d: s.d })));   // a station whole, or not at all
    const next = JSON.stringify({ list: out });
    if (RUN_DONE || text === undefined || next === text) break;
    if (read() !== text) continue;
    writeJson(fm, path, { list: out });
  }
  const gone = (id, iss) => kept.some((n) => n.cnl && n.id === id && n.iss >= iss);
  return [...got.map((g) => g.d).filter((d) => !gone(d.icaoId, issuedAt(d))),
    ...kept.filter((s) => !s.dl && !s.cnl && here.has(s.id) && !dls.some((n) => n.id === s.id && n.iss === s.iss && covers(n, s))).map((s) => ({ ...s.d, _savedAt: s.t }))];
}
async function loadStations(pts, key, extraIds = []) {
  // Boxes about METAR_BOX_NM of route long, by distance along the route (review of #126, Dec 2026:
  // the count had come from the number of terrain points, 27 boxes on a 400-point route), each the
  // bounding box of its stretch (a bend in a multi-leg route stays inside it), padded by the corridor
  // width; neighbouring stretches share their end point, so no part of the line is between boxes
  const D = pts.length ? pts[pts.length - 1].s : 0;
  const n = Math.max(1, Math.ceil(D / METAR_BOX_NM)), boxes = [];
  for (let i = 0; i < n; i++) {
    const s0 = (D * i) / n, s1 = (D * (i + 1)) / n;
    let a = pts.findIndex((p) => p.s >= s0), b = pts.findIndex((p) => p.s >= s1);
    if (a < 0) a = pts.length - 1; if (b < 0) b = pts.length - 1;
    const seg = pts.slice(Math.max(0, a - 1), b + 1);
    const pad = CORRIDOR_NM / 60 + 0.1;
    const la = seg.map((p) => p.lat), lo = seg.map((p) => p.lon);
    const lp = pad / Math.max(0.3, Math.cos((la[0] * Math.PI) / 180));
    boxes.push([Math.min(...la) - pad, Math.min(...lo) - lp, Math.max(...la) + pad, Math.max(...lo) + lp].map((v) => v.toFixed(2)).join(","));
  }
  // One retry for a failed box when there's time (a single failure left part of the strip empty)
  // METARs, then TAFs: each request at most 6 s, retried once (5 s) only with 12 s or more left, so a
  // slow server costs some cells (or uses saved copies), never the whole strip
  const once = (kind, b, ids) => {
    const url = `https://aviationweather.gov/api/data/${kind}?${ids ? `ids=${ids}` : `bbox=${b}`}&format=json`;
    return getJSON(url, 6).catch((e) => (remainingS() > 12 ? new Promise((r) => Timer.schedule(800, false, r)).then(() => getJSON(url, 5)) : Promise.reject(e)));
  };
  // At most METAR_PARALLEL at a time (aviationweather.gov allows about 100 requests a minute)
  const m = new Array(boxes.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(METAR_PARALLEL, boxes.length) }, async () => {
    while (next < boxes.length) { const i = next++, b = boxes[i]; m[i] = await withCache(`metar-${i}`, `${key}-${b}`, ROUTE_CACHE_HOURS, () => once("metar", b), Array.isArray, FRESH_H.metar); }
  }));
  // TAFs by station (one request for the whole corridor, instead of one per box): the reporting
  // stations near the route, plus both airports. A box whose METARs didn't load: its TAFs by box.
  const ids = new Set(extraIds);
  for (const x of m.flat()) {
    if (!x || !/^[A-Z0-9]{3,4}$/.test(String(x.icaoId || "")) || !posOk(x.lat, x.lon)) continue;
    const o = { lat: num(x.lat), lon: num(x.lon) };
    if (pts.some((p) => distNm(o, p) <= CORRIDOR_NM + 5)) ids.add(x.icaoId);
  }
  const list = [...ids].sort(), chunks = [];
  for (let i = 0; i < list.length; i += 30) chunks.push(list.slice(i, i + 30).join(","));
  const t = await Promise.all([
    ...chunks.map((c, i) => withCache(`taf-${i}`, `${key}-${c}`, ROUTE_CACHE_HOURS, () => once("taf", null, c), Array.isArray, FRESH_H.taf)),
    ...boxes.map((b, i) => (m[i] === null ? withCache(`taf-b${i}`, `${key}-${b}`, ROUTE_CACHE_HOURS, () => once("taf", b), Array.isArray, FRESH_H.taf) : [])),
  ]);
  // Each TAF with when it was downloaded: a saved answer used again keeps its own time
  const names = [...chunks.map((c, i) => `taf-${i}`), ...boxes.map((b, i) => `taf-b${i}`)], now = Date.now();
  const got = t.flatMap((l, i) => (l || []).filter(Boolean).map((d) => ({ t: SOURCES[names[i]] === "live" ? now : now - (num(SOURCE_AGE[names[i]]) || 0), d })));
  return { metars: m.flat().filter(Boolean), tafs: newestTafs(got), partial: [...m, ...t].some((x) => x === null) };
}


// ---------- Guidance rows: LAMP, GFS MOS, NWS ----------
// LAMP (hourly, out to 25 h) and GFS MOS (every 3 h, out to 3 days) from the Iowa Environmental
// Mesonet's copy of the NWS bulletins, through its newer API (api/1/mos.json): several stations in
// one request, a few KB (the NWS's own files hold every station, ~3 MB, too big for a widget). NWS: the weather.gov forecast grid at each station
// (ceiling and visibility when it has them; otherwise sky cover only).
// weather.gov asks for a User-Agent that names the app and a contact: the shared one, with the repo link
const GUIDE_UA = { "User-Agent": AWC_AGENT, Accept: "application/geo+json" };
// Ceiling and visibility categories (LAMP and MOS use the same ones) -> flight category
// CIG: 1 <200 ft, 2 200-400, 3 500-900, 4 1000-1900, 5 2000-3000, 6-8 above 3000
// VIS: 1 <1/2 mi, 2 1/2-<1, 3 1-<2, 4 2-<3, 5 3-5, 6 6, 7 >6
// Codes outside these ranges (review of #138: cig 99 and vis 99 had read as VFR) are unsupported:
// the hour's category is UNK, never a category guessed from an unknown code.
const CIG_CODES = [1, 8], VIS_CODES = [1, 7];
const inCodes = (v, [a, b]) => v !== null && Number.isInteger(v) && v >= a && v <= b;
function catFromCodes(cig, vis) {
  if (!inCodes(cig, CIG_CODES)) cig = null;
  if (!inCodes(vis, VIS_CODES)) vis = null;
  const c = cig === null ? null : cig <= 2 ? "LIFR" : cig === 3 ? "IFR" : cig <= 5 ? "MVFR" : "VFR";
  const v = vis === null ? null : vis <= 2 ? "LIFR" : vis <= 4 ? "IFR" : vis === 5 ? "MVFR" : "VFR";
  if (!c || !v) return "UNK";                                      // both needed: never VFR from half the data
  return RANK[c] >= RANK[v] ? c : v;
}
// "2026-12-07 03:00:00+00", "2026-12-07T03:00Z", "2026-12-07 03:00" (UTC) -> ms
const utcMs = (s) => {
  let t = String(s || "").trim().replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(t)) t += "Z";
  return Date.parse(t);
};
// A time from the Mesonet API: text (as utcMs) or a number (ms, or seconds when small); NaN if neither
const apiMs = (v) => (typeof v === "number" ? (Number.isFinite(v) ? (v < 1e11 ? v * 1000 : v) : NaN) : utcMs(v));
// The Mesonet API's answer (api/1/mos.json) -> { STATION: [{ ms, cat, lp }] }, the newest run of each
// station asked for (a station with no rows: []); null when the answer isn't the forecast table.
// Times: runtime_utc / ftime_utc when readable, else runtime / ftime (also UTC).
function mosJson(d, ids) {
  const rows = Array.isArray(d) ? d : d && Array.isArray(d.data) ? d.data : null;
  if (!rows) return null;
  const has = (r, k) => !!r && typeof r === "object" && k in r;
  if (rows.length && !rows.some((r) => has(r, "station") && (has(r, "ftime") || has(r, "ftime_utc")) && has(r, "cig") && has(r, "vis"))) return null;
  const code = (v) => (typeof v === "number" ? (Number.isInteger(v) ? v : null) : /^\s*\d+\s*$/.test(String(v ?? "")) ? Number(v) : null);
  const t = (r, k) => { const a = apiMs(r[`${k}_utc`]); return Number.isFinite(a) ? a : apiMs(r[k]); };
  const out = {};
  for (const id of ids) {
    const mine = rows.filter((r) => r && typeof r === "object" && String(r.station || "").trim().toUpperCase() === id)
      .map((r) => {
        // LAMP: chance of lightning (thunderstorm) in the hour, %: LP1 (newer LAMP), else TP2/TP1 (older)
        // A chance outside 0-100% (review of #138: 999 had been kept and drawn) is unreadable: no
        // number, and flagged (lpBad) so the gap is said, never read as "no thunderstorms"
        const lk = ["lp1", "tp2", "tp1"].find((k) => code(r[k]) !== null);
        const lp = lk ? code(r[lk]) : null, lpOk = lp !== null && lp >= 0 && lp <= 100;
        return { run: t(r, "runtime"), ms: t(r, "ftime"), cig: code(r.cig), vis: code(r.vis), lp: lpOk ? lp : null, nolp: !lk, lpBad: !!lk && !lpOk };
      })
      .filter((r) => Number.isFinite(r.run) && Number.isFinite(r.ms));
    if (!mine.length) { out[id] = []; continue; }
    const run = Math.max(...mine.map((r) => r.run));
    const latest = mine.filter((r) => r.run === run);
    const nolp = latest.every((r) => r.nolp);
    out[id] = latest.map((r) => ({ ms: r.ms, cat: catFromCodes(r.cig, r.vis), lp: r.lp, ...(nolp ? { nolp: true } : {}), ...(r.lpBad ? { lpBad: true } : {}) })).sort((a, b) => a.ms - b.ms);
  }
  return out;
}
// model: "LAV" (LAMP) or "GFS" (MOS). The API gives each station's latest run.
// The Mesonet limits requests by address (HTTP 429): its older service (cgi-bin/request/mos.py, one
// station per request) refused Route's requests on the owner's devices (13 and 14 Dec 2026). Its newer
// API names several stations in one request (checked on the owner's iPad, 14 Dec 2026: LAMP for KAMA
// and KLBB in one request, 0.4 s, 38 rows each; GFS MOS, 21 rows each). So: the stations asked for
// within IEM_BATCH_MS go in one request per model (at most IEM_BATCH_MAX stations), one request at a
// time, each started at least IEM_GAP_MS after the last, each limited to 6 s; after a 429, nothing more
// is asked of it for IEM_BLOCK_MIN minutes (saved copies are used, and the widget says so), and a 429
// is never retried. Saved runs are reused while current, so only missing stations are asked for.
// Each station and model is asked once per run (shared).
const IEM_GAP_MS = 1000;
const IEM_BATCH_MS = 60;
// The Mesonet API takes at most 6 stations per request (checked on the owner's iPad, 16 Dec 2026: 7
// answered HTTP 422 "List should have at most 6 items"; 5, 3, 2 and 1 answered 200), so a full strip
// (MAX_STATIONS = 10) goes in two requests per model
const IEM_BATCH_MAX = 6;
const IEM_BLOCK_MIN = 15;
let IEM_LIMIT = null;                     // { until } while backing off
const iemFile = () => cachePath("mesonet-limit");
function iemBlocked() {
  const b = readJson(FileManager.local(), iemFile()), u = b ? num(b.until) : null;
  // A time further ahead than the back-off itself (clock changed) is not trusted
  return u !== null && u > Date.now() && u <= Date.now() + (IEM_BLOCK_MIN + 5) * 60000 ? { until: u } : null;
}
const IEM = { busy: 0, wait: [], memo: new Map(), last: 0, open: {} };
async function iemSlot(fn) {
  while (IEM.busy >= 1) await new Promise((r) => IEM.wait.push(r));
  IEM.busy++;
  try {
    const gap = IEM.last + IEM_GAP_MS - Date.now();
    if (gap > 0) await new Promise((r) => Timer.schedule(gap, false, r));
    IEM.last = Date.now();
    return await fn();
  } finally { IEM.busy--; const n = IEM.wait.shift(); if (n) n(); }
}
// One request for the stations asked for (per model) within IEM_BATCH_MS of the first; each caller
// gets the whole answer ({ STATION: rows }), or the request's error
function iemBatch(model, id, blocked) {
  let b = IEM.open[model];
  if (!b || b.ids.length >= IEM_BATCH_MAX) {
    const nb = { ids: [] };
    IEM.open[model] = nb;
    nb.p = new Promise((r) => Timer.schedule(IEM_BATCH_MS, false, r)).then(() => {
      if (IEM.open[model] === nb) delete IEM.open[model];         // stations asked for later: a new request
      blocked();
      return iemSlot(async () => {
        if (!NET_OK()) throw new Error("no time");
        blocked();                            // a 429 while this one waited for its turn
        const req = new Request(`https://mesonet.agron.iastate.edu/api/1/mos.json?${nb.ids.map((x) => `station=${encodeURIComponent(x)}`).join("&")}&model=${model}`);
        req.timeoutInterval = Math.min(6, NET_TIMEOUT());
        req.headers = { "User-Agent": AWC_AGENT };   // names the app and its repo, as for the other services
        const text = await req.loadString();
        const code = req.response && num(req.response.statusCode);
        if (code === 429) {
          IEM_LIMIT = { until: Date.now() + IEM_BLOCK_MIN * 60000 };
          if (!RUN_DONE) writeJson(FileManager.local(), iemFile(), { ...IEM_LIMIT, t: Date.now() });
          throw Object.assign(new Error("HTTP 429"), { limit: true });
        }
        if (code >= 400) throw new Error(`HTTP ${code}`);
        let d;
        try { d = JSON.parse(text); } catch (e) { throw new Error("not JSON"); }
        const all = mosJson(d, nb.ids);
        if (!all) throw new Error("not the table");
        return all;
      });
    });
    nb.p.catch(() => null);
    b = nb;
  }
  if (!b.ids.includes(id)) b.ids.push(id);
  return b.p;
}
function loadMos(model, id) {
  const k = `${model}-${id}`;
  if (!IEM.memo.has(k)) IEM.memo.set(k, loadMos1(model, id));
  return IEM.memo.get(k);
}
async function loadMos1(model, id) {
  const name = `${model === "LAV" ? "lamp" : "mos"}-${id}`;
  // While backing off, nothing is asked, and nothing waits for a turn or the 1 s spacing (the owner's
  // log, 13 Dec 2026: 13 skipped requests took 11 s when this was checked inside the queue)
  const blocked = () => { const b = iemBlocked(); if (b) { IEM_LIMIT = b; throw Object.assign(new Error("Mesonet limit reached: not asked"), { limit: true }); } };
  const get = async () => { blocked(); const all = await iemBatch(model, id, blocked); return all[id] || []; };
  return withCache(name, id, model === "LAV" ? 3 : 9, async () => {
    try { return await get(); }
    catch (e) {   // one retry, if there's time for it (never after the Mesonet's limit)
      if (e && e.limit) throw e;
      if (remainingS() <= 6) throw e;
      await new Promise((r) => Timer.schedule(700, false, r));
      return get();
    }
  }, Array.isArray, model === "LAV" ? FRESH_H.lamp : FRESH_H.mos);   // saved runs reused while current
}
// The forecast nearest a time, if close enough (LAMP hourly: 40 min; MOS 3-hourly: 100 min)
function seriesAt(series, ms, tolMin) { const p = seriesItem(series, ms, tolMin); return p ? p.cat : null; }
function seriesItem(series, ms, tolMin) {
  if (!series) return null;
  let best = null;
  for (const p of series) if (!best || Math.abs(p.ms - ms) < Math.abs(best.ms - ms)) best = p;
  return best && Math.abs(best.ms - ms) <= tolMin * 60000 ? best : null;
}
// NWS forecast grid at a station: ceiling, visibility and sky cover by hour
const isoDur = (s) => { const m = String(s || "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/); return m ? ((+m[1] || 0) * 24 + (+m[2] || 0) + (+m[3] || 0) / 60) * 3600000 : 0; };
// Only the hours that matter (the next two days) are kept
function nwsLayer(props, name) {
  const L = props && props[name];
  if (!L || !Array.isArray(L.values)) return [];
  const lo = Date.now() - 3 * 3600000, hi = Date.now() + 50 * 3600000;
  return L.values.map((v) => { const [a, d] = String(v.validTime || "").split("/"); const s = Date.parse(a); return { s, e: s + isoDur(d), v: num(v.value) }; })
    .filter((x) => Number.isFinite(x.s) && x.v !== null && x.e > lo && x.s < hi);
}
const nwsAt = (layer, ms) => { const x = layer.find((p) => ms >= p.s && ms < p.e); return x ? x.v : null; };
// Each station's grid asked for once per run (started early, used later)
const NWS_MEMO = new Map();
function loadNws(st) {
  if (!NWS_MEMO.has(st.id)) NWS_MEMO.set(st.id, loadNws1(st));
  return NWS_MEMO.get(st.id);
}
async function loadNws1(st) {
  // Grid location for this spot: saved for good (the grid doesn't move)
  const grid = await withCache(`nwspt-${st.id}`, `${st.lat.toFixed(3)},${st.lon.toFixed(3)}`, 24 * 365, async () => {
    const req = new Request(`https://api.weather.gov/points/${st.lat.toFixed(4)},${st.lon.toFixed(4)}`);
    req.headers = GUIDE_UA; req.timeoutInterval = NET_TIMEOUT();
    const d = await req.loadJSON();
    return d && d.properties && typeof d.properties.forecastGridData === "string" ? d.properties.forecastGridData : null;
  }, (u) => typeof u === "string" && /^https:\/\/api\.weather\.gov\/gridpoints\//.test(u), 24 * 365);
  delete SOURCES[`nwspt-${st.id}`];
  // No grid location: the grid itself was never asked, so its cell says why (failed, or out of time)
  // rather than "none" (review of #156)
  if (!grid) { if (!RUN_DONE) SOURCES[`nws-${st.id}`] = /out of time|next refresh/.test(SOURCE_WHY[`nwspt-${st.id}`] || "") ? "time" : "failed"; return null; }
  return withCache(`nws-${st.id}`, grid, 2, async () => {
    const req = new Request(grid);
    req.headers = GUIDE_UA; req.timeoutInterval = NET_TIMEOUT();
    const d = await req.loadJSON();
    const p = d && d.properties;
    return p ? { sky: nwsLayer(p, "skyCover") } : null;
  }, (x) => !!x && Array.isArray(x.sky) && x.sky.length > 0, FRESH_H.nws);
}
// NWS at a time: a flight category when the grid has ceiling and visibility; else sky cover only
function nwsCat(n, ms) {
  if (!n) return null;
  // Sky cover only: the grid's ceiling and visibility layers gave LIFR where every other source said
  // MVFR (#63), and their meaning isn't documented well enough to turn into a flight category
  const sk = nwsAt(n.sky, ms);
  if (sk === null) return null;
  return { sky: sk < 6 ? "CLR" : sk < 25 ? "FEW" : sk < 50 ? "SCT" : sk < 88 ? "BKN" : "OVC", pct: sk };
}

// ---------- Model at a point ----------
// Open-Meteo pressure-level forecast (per route point: hourly time in Unix seconds; per level
// temperature °C, cloud cover %, geopotential height m, wind speed kt, wind direction ° true;
// freezing_level_height m). Every value is checked before use; one that is missing or out of range
// is unknown, never 0. Geopotential heights must rise level by level (a level out of order is
// dropped). Levels under the terrain hold the model's filler values and are never used as air.
const MODEL_OK = { t: [-90, 60], c: [0, 100], ws: [0, 300], wd: [0, 360], z: [-500, 16000], frz: [0, 8000] };
const inRange = (v, k) => (v !== null && v >= MODEL_OK[k][0] && v <= MODEL_OK[k][1] ? v : null);
// Valid levels for model point j, hour k (feet, sorted by height): cached on the model point
function modelLevels(model, j, k) {
  const pt = model[j], h = pt && pt.hourly;
  if (!h) return null;
  pt._lv = pt._lv || {};
  if (pt._lv[k] !== undefined) return pt._lv[k];
  const val = (name) => { const a = h[name]; return Array.isArray(a) ? num(a[k]) : null; };
  const out = [];
  for (const L of LEVELS) {                                      // 1000 hPa first: heights must rise
    const z = inRange(val(`geopotential_height_${L}hPa`), "z");
    if (z === null || (out.length && z * 3.28084 <= out[out.length - 1].z)) continue;
    const ws = inRange(val(`wind_speed_${L}hPa`), "ws"), wd = inRange(val(`wind_direction_${L}hPa`), "wd");
    out.push({ L, z: z * 3.28084, t: inRange(val(`temperature_${L}hPa`), "t"), c: inRange(val(`cloud_cover_${L}hPa`), "c"),
      ws: ws !== null && wd !== null ? ws : null, wd: ws !== null && wd !== null ? wd : null });
  }
  const fz = inRange(val("freezing_level_height"), "frz");
  return (pt._lv[k] = out.length >= 2 ? { lv: out, frzFt: fz !== null ? fz * 3.28084 : null } : null);
}
// The model hours around time ms for point j: [[k, weight], ...]; estimated = outside the hours
// given (up to 30 min past the first or last: that hour, marked); null = no forecast for that time
function modelHours(model, j, ms) {
  const h = model[j] && model[j].hourly;
  if (!h || !Array.isArray(h.time)) return null;
  // Each valid time kept with its own index, then sorted (review, 13 Dec 2026: out-of-order times had
  // been dropped, so an exact hour could be skipped). A time given more than once is ambiguous (which
  // sample is it?): none of its samples is used, and the gap rule below then decides what is bridged.
  if (!h._t) {
    const pairs = h.time.map((t, i) => [num(t), i]).filter(([t]) => t !== null && t > 1e9);
    const n = new Map();
    for (const [t] of pairs) n.set(t, (n.get(t) || 0) + 1);
    h._t = pairs.filter(([t]) => n.get(t) === 1).sort((x, y) => x[0] - y[0]).map(([t, i]) => [t * 1000, i]);
  }
  const T = h._t;
  if (!T.length) return null;
  if (ms <= T[0][0]) return ms >= T[0][0] - 1800000 ? { ks: [[T[0][1], 1]], est: ms < T[0][0] - 60000 } : null;
  if (ms >= T[T.length - 1][0]) return ms <= T[T.length - 1][0] + 1800000 ? { ks: [[T[T.length - 1][1], 1]], est: ms > T[T.length - 1][0] + 60000 } : null;
  let i = 1;
  while (T[i][0] < ms) i++;
  const [t0, k0] = T[i - 1], [t1, k1] = T[i];
  if (t1 === ms) return { ks: [[k1, 1]], est: false };          // exactly a forecast hour: used, gap before or not
  if (t1 - t0 > 3 * 3600000) return null;                      // a gap in the hours: not bridged
  const f = (ms - t0) / (t1 - t0);
  return { ks: [[k0, 1 - f], [k1, f]], est: false };
}
const RAD_M = Math.PI / 180;
const toUV = (spd, dir) => [-spd * Math.sin(dir * RAD_M), -spd * Math.cos(dir * RAD_M)];
const fromUV = (u, v) => ({ spd: Math.hypot(u, v), dir: (Math.atan2(-u, -v) / RAD_M + 360) % 360 });
// Values at altitude ft in one hour's levels. groundFt: the terrain there (levels at or below it
// aren't air); unknown ground: all levels used, marked estimated. Between two levels a value
// missing at one of them is used from the other only within the nearer quarter (marked partial).
// Below the lowest air level (the layer next to the ground): that level's values, the nearest the
// model has (surface = true; routine near airports, so not counted as estimated).
function levelValues(L, ft, groundFt) {
  const air = groundFt === null || groundFt === undefined ? L.lv : L.lv.filter((x) => x.z > groundFt);
  if (!air.length || ft > air[air.length - 1].z + 500) return null;   // above the model's top: none
  const q = { est: groundFt === null || groundFt === undefined, partial: false };
  let a, b, f;
  if (ft <= air[0].z) { a = b = air[0]; f = 0; if (ft < air[0].z - 100) q.surface = true; }
  else if (ft >= air[air.length - 1].z) { a = b = air[air.length - 1]; f = 0; }
  else { const i = air.findIndex((x) => x.z >= ft); a = air[i - 1]; b = air[i]; f = (ft - a.z) / (b.z - a.z); }
  const lerp = (x, y) => {
    if (x !== null && y !== null) return x + (y - x) * f;
    q.partial = true;
    return x !== null && f <= 0.25 ? x : y !== null && f >= 0.75 ? y : null;
  };
  const ua = a.ws !== null ? toUV(a.ws, a.wd) : null, ub = b.ws !== null ? toUV(b.ws, b.wd) : null;
  let uv = null;
  if (ua && ub) uv = [ua[0] + (ub[0] - ua[0]) * f, ua[1] + (ub[1] - ua[1]) * f];
  else { q.partial = true; uv = ua && f <= 0.25 ? ua : ub && f >= 0.75 ? ub : null; }
  return { t: lerp(a.t, b.t), c: lerp(a.c, b.c), uv, q, air };
}
// Freezing levels from one hour's air levels: each change of sign above the ground. More than one =
// a warm layer aloft, flagged only with cloud (60%+) in or above it (moisture that could fall
// through it as freezing rain or drizzle); a clear-night surface inversion alone isn't flagged.
function warmLayer(air) {
  const a = air.filter((x) => x.t !== null);
  let n = 0, warm = false;
  for (let q = 1; q < a.length; q++) if ((a[q - 1].t > 0) !== (a[q].t > 0)) n++;
  if (n > 1) { const wi = a.findIndex((x, q) => q > 0 && x.t > 0 && a[q - 1].t <= 0); warm = wi > 0 && a.slice(wi).some((x) => x.c !== null && x.c >= ICE_CLOUD_PCT); }
  return { n, warm };
}
// Model values at point j, time ms (between the two hours around it), altitude ft:
// { t, c, wind, levels, frzFt, frzN, warmAloft, q: { est, partial } } or null (unavailable).
// A value known in only one of the two hours is used only when that hour is the nearer (partial).
function modelAt(model, j, ms, ft, groundFt = null) {
  const hrs = modelHours(model, j, ms);
  if (!hrs) return null;
  const got = hrs.ks.map(([k, w]) => { const L = modelLevels(model, j, k); const v = L && levelValues(L, ft, groundFt); return v ? { w, L, v } : { w, miss: true }; });
  const ok = got.filter((x) => !x.miss);
  if (!ok.length || ok.reduce((a, x) => a + x.w, 0) < 0.5) return null;
  const q = { est: hrs.est || ok.some((x) => x.v.q.est), partial: ok.length < got.length || ok.some((x) => x.v.q.partial) };
  const mix = (get) => {
    const xs = ok.map((x) => [get(x), x.w]).filter(([v]) => v !== null && v !== undefined);
    const w = xs.reduce((a, [, ww]) => a + ww, 0);
    if (xs.length < ok.length) q.partial = true;
    return w >= 0.5 ? xs.reduce((a, [v, ww]) => a + v * ww, 0) / w : null;
  };
  const u = mix((x) => (x.v.uv ? x.v.uv[0] : null)), v = mix((x) => (x.v.uv ? x.v.uv[1] : null));
  const near = ok.reduce((a, x) => (x.w > a.w ? x : a));
  const wl = warmLayer(near.v.air);
  return { t: mix((x) => x.v.t), c: mix((x) => x.v.c), wind: u !== null && v !== null ? fromUV(u, v) : null,
    levels: near.v.air, frzFt: mix((x) => x.L.frzFt), frzN: wl.n, warmAloft: wl.warm, q };
}
// Model values at distance s along the route: between the two model points around it (by
// distance). A point with no values is left out only when the other is the nearer (partial).
function wxAt(model, mpts, s, ms, ft, groundFt = null) {
  if (!model || !mpts.length) return null;
  let j = mpts.findIndex((p) => p.s >= s);
  if (j <= 0) return modelAt(model, j === 0 ? 0 : mpts.length - 1, ms, ft, groundFt);
  const f = (s - mpts[j - 1].s) / (mpts[j].s - mpts[j - 1].s || 1);
  const a = modelAt(model, j - 1, ms, ft, groundFt), b = modelAt(model, j, ms, ft, groundFt);
  if (!a || !b) { const x = f < 0.5 ? a : b; if (x) x.q = { ...x.q, partial: true }; return x; }
  const lin = (x, y) => (x === null || y === null ? (f < 0.5 ? x : y) : x + (y - x) * f);
  let wind = null;
  if (a.wind && b.wind) { const ua = toUV(a.wind.spd, a.wind.dir), ub = toUV(b.wind.spd, b.wind.dir); wind = fromUV(ua[0] + (ub[0] - ua[0]) * f, ua[1] + (ub[1] - ua[1]) * f); }
  else wind = f < 0.5 ? a.wind : b.wind;
  const partial = a.q.partial || b.q.partial || (a.t === null) !== (b.t === null) || (a.c === null) !== (b.c === null) || !a.wind !== !b.wind;
  return { t: lin(a.t, b.t), c: lin(a.c, b.c), wind, levels: (f < 0.5 ? a : b).levels, frzFt: lin(a.frzFt, b.frzFt),
    frzN: Math.max(a.frzN, b.frzN), warmAloft: a.warmAloft || b.warmAloft, q: { est: a.q.est || b.q.est, partial } };
}
const headwind = (wind, crs) => (wind ? wind.spd * Math.cos((wind.dir - crs) * RAD) : 0);   // + = headwind
// Ground speed (the wind triangle): groundSpeed() in core/flight-profile.js

// ---------- Hazards ----------
// Advisory areas (SIGMET, CWA, G-AIRMET polygons): parsing and point/segment tests. Aircraft- and
// widget-neutral. An area is { polys: [{ outer: [{lat, lon}], holes: [[{lat, lon}]] }] }.
// Read from: an AWC JSON "coords" list ([{lat, lon}], one ring); GeoJSON geometry (Polygon or
// MultiPolygon: [lon, lat] rings, the first of each polygon its outline, the rest holes); or WKT
// text (POLYGON / MULTIPOLYGON, "lon lat" pairs). Longitudes are unwrapped along each ring, so an
// area across the 180° line stays one shape. Anything that can't be read returns null (the caller
// counts it as unreadable: never skipped as if it weren't there). One point that can't be read (missing,
// null, not a number, or outside ±90 / ±180) makes the whole area unreadable: never an outline drawn
// without it, or with 0 in its place (ROUTE-002, Dec 2026: a null point had stopped the whole widget).
function areaRing(pts) {
  if (!Array.isArray(pts)) return null;
  const r = [];
  for (const p of pts) {
    const lat = p ? num(p.lat) : null, lon = p ? num(p.lon) : null;
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    let x = lon;
    if (r.length) { const prev = r[r.length - 1].lon; while (x - prev > 180) x -= 360; while (x - prev < -180) x += 360; }
    r.push({ lat, lon: x });
  }
  if (r.length > 1 && r[0].lat === r[r.length - 1].lat && r[0].lon === r[r.length - 1].lon) r.pop();   // closed: drop the repeat
  return new Set(r.map((p) => `${p.lat},${p.lon}`)).size >= 3 ? r : null;   // three different points at least
}
const lonLat = (a) => (Array.isArray(a) ? a.map((c) => (Array.isArray(c) && (c.length === 2 || c.length === 3) ? { lon: c[0], lat: c[1] } : { lon: NaN, lat: NaN })) : null);
function areaPolygon(rings) {
  if (!Array.isArray(rings) || !rings.length) return null;
  const rs = rings.map(areaRing);
  if (!rs[0] || rs.some((r) => !r)) return null;
  return { outer: rs[0], holes: rs.slice(1) };
}
// WKT: POLYGON ((x y, ...), (hole)) or MULTIPOLYGON (((...)), ((...))). The whole text must have that
// form, 2 numbers a point (3 with a height): a stray bracket, a missing comma or extra text had dropped
// corners without a word (review of #197, Dec 2026)
const WKT_RING = "\\( *[^ ,()]+ [^ ,()]+( [-+.0-9]+)? *(, *[^ ,()]+ [^ ,()]+( [-+.0-9]+)? *)*\\)";
const WKT_POLY = `\\( *${WKT_RING} *(, *${WKT_RING} *)*\\)`;
function wktPolys(text) {
  const t = String(text).trim().replace(/\s+/g, " ").toUpperCase();
  const multi = /^MULTIPOLYGON/.test(t);
  if (!multi && !/^POLYGON/.test(t)) return null;
  const body = t.replace(/^[A-Z ]+/, "");
  if (!new RegExp(multi ? `^\\( *${WKT_POLY} *(, *${WKT_POLY} *)*\\)$` : `^${WKT_POLY}$`).test(body)) return null;
  const polys = [];
  let depth = 0, ring = "", rings = [];
  for (const ch of body) {
    if (ch === "(") { depth++; ring = ""; continue; }
    if (ch === ")") {
      if (depth === (multi ? 3 : 2)) {
        const pts = ring.split(",").map((pr) => pr.trim().split(/\s+/)).map((a) => (a.length >= 2 ? { lon: a[0], lat: a[1] } : { lon: NaN, lat: NaN }));
        rings.push(pts);
      }
      if (depth === (multi ? 2 : 1)) { const pg = areaPolygon(rings.map((r) => r)); if (!pg) return null; polys.push(pg); rings = []; }
      depth--;
      continue;
    }
    if (depth === (multi ? 3 : 2)) ring += ch;
  }
  return depth === 0 && polys.length ? polys : null;
}
function areaOf(rec) {
  if (!rec || typeof rec !== "object") return null;
  let polys = null;
  if (Array.isArray(rec.coords)) { const pg = areaPolygon([rec.coords]); polys = pg ? [pg] : null; }
  else if (typeof rec.geometry === "string") polys = wktPolys(rec.geometry);
  else if (rec.geometry && typeof rec.geometry === "object") {
    const g = rec.geometry;
    if (g.type === "Polygon") { const pg = Array.isArray(g.coordinates) ? areaPolygon(g.coordinates.map(lonLat)) : null; polys = pg ? [pg] : null; }
    else if (g.type === "MultiPolygon" && Array.isArray(g.coordinates)) {
      polys = g.coordinates.map((pc) => (Array.isArray(pc) ? areaPolygon(pc.map(lonLat)) : null));
      if (!polys.length || polys.some((x) => !x)) polys = null;
    }
  }
  return polys && polys.length ? { polys } : null;
}
// The point's longitude moved by whole turns to sit near the ring (for areas across 180°)
function nearLon(lon, ring) {
  const c = ring[0].lon;
  let x = lon;
  while (x - c > 180) x -= 360;
  while (x - c < -180) x += 360;
  return x;
}
function inRing(p, ring) {
  const lon = nearLon(p.lon, ring);
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].lon, yi = ring[i].lat, xj = ring[j].lon, yj = ring[j].lat;
    if ((yi > p.lat) !== (yj > p.lat) && lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Inside any polygon's outline and in none of its holes
function inArea(p, area) {
  return area.polys.some((pg) => inRing(p, pg.outer) && !pg.holes.some((h) => inRing(p, h)));
}
// Does the straight segment a-b (short: a few nm, lat/lon treated as flat) cross any edge of the
// area? Catches a narrow area, or a corner, lying between two sample points.
function segCrossesArea(a, b, area) {
  const cross = (p, q, r) => (q.lon - p.lon) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lon - p.lon);
  for (const pg of area.polys) for (const ring of [pg.outer, ...pg.holes]) {
    const A = { lat: a.lat, lon: nearLon(a.lon, ring) }, B = { lat: b.lat, lon: nearLon(b.lon, ring) };
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const C = ring[j], D = ring[i];
      const d1 = cross(C, D, A), d2 = cross(C, D, B), d3 = cross(A, B, C), d4 = cross(A, B, D);
      if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return true;
    }
  }
  return false;
}
// Altitudes, by feed (from AWC answers, checked against recorded answers, Nov 2026; no guessing
// by size): G-AIRMET base/top/fzlbase/fzltop are text in hundreds of feet ("120" = 12,000;
// "SFC"; base "FZL" = the freezing level); SIGMET altitudeLow1/Low2/Hi1/Hi2 and CWA base/top are
// feet ("BTN FL240 AND FL370" comes as altitudeLow1 24000, altitudeHi2 37000). A value that can't
// be read, or a feet value from 1 to 999, is unknown: the area is then taken from the surface up
// (never narrowed) and counted.
const GAIR_HUNDREDS = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const t = String(v).trim().toUpperCase();
  if (t === "SFC") return 0;
  if (t === "FZL") return "FZL";
  return /^\d{1,3}$/.test(t) ? Number(t) * 100 : undefined;           // undefined = unreadable
};
const FEET = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = num(v);
  return n === null || n < 0 || n > 70000 || (n > 0 && n < 1000) ? undefined : n;
};
// A time from the feeds: Unix seconds, milliseconds or ISO text
const tms = (v) => { const n = num(v); return n !== null ? (n < 1e12 ? n * 1000 : n) : typeof v === "string" ? Date.parse(v) : NaN; };
// Fine-point indexes inside an area at the time each point is passed (when: ms -> bool). A segment
// between two points that crosses the area's edge adds both (a narrow area between samples).
// g (optional): this area's saved answers for these positions ({ in: [], cross: [] }, filled as
// they're needed), so profiles over the same points at other times and altitudes don't test the
// same points again. Same tests, in the same order of need: never more work than without it.
function areaIdx(fine, area, when, g) {
  const inPt = g ? (i) => (g.in[i] !== undefined ? g.in[i] : (g.in[i] = inArea(fine[i], area))) : (i) => inArea(fine[i], area);
  const crossSeg = g ? (i) => (g.cross[i] !== undefined ? g.cross[i] : (g.cross[i] = segCrossesArea(fine[i - 1], fine[i], area)))
    : (i) => segCrossesArea(fine[i - 1], fine[i], area);
  const inside = fine.map((p, i) => when(p.ms, i) && inPt(i));
  const idx = new Set();
  fine.forEach((p, i) => {
    if (inside[i]) idx.add(i);
    else if (i && !inside[i - 1] && when(p.ms, i) && when(fine[i - 1].ms, i - 1) && crossSeg(i)) { idx.add(i - 1); idx.add(i); }
  });
  return [...idx].sort((x, y) => x - y);
}
// Advisory geometry worked out once for a route's points and reused by every profile over them
// (review of #138: each candidate altitude parsed every polygon and tested every point again).
// Only positions are shared: each profile still applies its own passing times, snapshots, validity
// windows and altitudes. Used only for the same points (count and every position must match).
const geoPos = (fine) => fine.map((p) => `${p.lat},${p.lon}`).join(";");
function hazardGeo(fine) { return { n: fine.length, pos: geoPos(fine), recs: new Map() }; }
const geoFits = (geo, fine) => !!geo && geo.n === fine.length && geo.pos === geoPos(fine);
// A record's area (parsed once) and its saved point answers; g.in null when not shared
function geoRecOf(geo, rec) {
  if (!geo) return { area: areaOf(rec), in: null };
  let g = geo.recs.get(rec);
  if (!g) geo.recs.set(rec, (g = { area: areaOf(rec), in: [], cross: [] }));
  return g;
}
// The advisories a "nothing found" summary speaks for (G-AIRMET, SIGMET, CWA) all loaded and reaching
// time ms: SIGMETs and CWAs are only those in effect now (about 4 h and 2 h), G-AIRMETs reach their
// last snapshot covered for every hazard (+90 min). cv: the run's coverage ({ gair, sig, cwa, gairEnd })
function advisoriesCover(cv, ms, now) {
  return !!(cv && cv.gair && cv.sig && cv.cwa) && Number.isFinite(ms) && ms <= cv.gairEnd && ms <= now + 4 * 3600000 && ms <= now + 2 * 3600000;
}
// Every advisory area along the route at the time you'd be there:
// [{ kind, label, base, top, fzlFt, idx: [fine point indexes], src }] plus counts of what
// couldn't be read (unread: { gair, sig, cwa }, alt: altitudes unreadable) and of points no
// G-AIRMET snapshot covers (gairUncovered).
// gair: { list, snaps: { hazard: [snapshot times] } }. G-AIRMET snapshots are every 3 h; a point uses
// that hazard's snapshot nearest its time, within 90 min; a snapshot with no area for a hazard means none then
// (an earlier snapshot's area is never carried forward).
// geo (optional): hazardGeo(fine) from an earlier call over the same points (see above)
function hazardsAlong(fine, gair, sigs, cwas, geo) {
  const out = [], unread = { gair: 0, sig: 0, cwa: 0 };
  if (!geoFits(geo, fine)) geo = null;               // other points: nothing shared
  const geoRec = (rec) => geoRecOf(geo, rec);
  // Advisories on the route whose altitudes can't be read (drawn from the surface up). Counted only
  // when the advisory reaches the route at the times you'd pass (owner, 20 Dec 2026: every SIGMET and
  // CWA in the country, and every G-AIRMET near the route, had been counted, so the line could be
  // about one hundreds of miles away). altBadWhat: what each said, for the log.
  let altBad = 0;
  const altBadWhat = [];
  const said = (src, rec, fields) => `${src} ${String(rec.hazard || "").toUpperCase()} ${fields.map((k) => `${k}=${JSON.stringify(rec[k] ?? null)}`).join(" ")}`;
  const hz = { ICE: "ICE", "TURB-HI": "TURB", "TURB-LO": "TURB", IFR: "IFR", MT_OBSC: "MTN OBSC" };
  // Snapshot times answered, for each hazard ({ ICE: [...], ... }); a point is covered only when every
  // hazard has a snapshot near its time (no times anywhere: no G-AIRMETs at all, nothing to cover)
  const sn = gair && gair.snaps && !Array.isArray(gair.snaps) ? gair.snaps : { ALL: gair && Array.isArray(gair.snaps) ? gair.snaps : [] };
  const snapOf = (h, ms) => { const t0 = sn[h] || sn.ALL || []; let best = null, d = Infinity; for (const t of t0) { const dd = Math.abs(t - ms); if (dd < d) { d = dd; best = t; } } return d <= 90 * 60000 ? best : null; };
  // The nearest snapshot depends only on the hazard and the point's time: worked out once per hazard
  // and point in this call (review of #138: searched again for every record at every point)
  const perPoint = (f) => { const memo = new Map(); return (h, list, i) => { let a = memo.get(h); if (!a) memo.set(h, (a = new Array(fine.length)));
    return a[i] !== undefined ? a[i] : (a[i] = f(h, list, fine[i].ms)); }; };
  const snapAt = perPoint((h, _l, ms) => snapOf(h, ms));
  const anyTimes = Object.values(sn).some((t) => t.length);
  out.gairUncovered = anyTimes ? fine.filter((p) => Object.keys(sn).some((h) => snapOf(h, p.ms) === null)).length : 0;
  // The same for the times a hazard's areas are listed for (gair.shown), when given
  const shownAt = perPoint((_h, list, ms) => { let t = null, d = Infinity; for (const x of list) { const dd = Math.abs(x - ms); if (dd < d) { d = dd; t = x; } } return d > 90 * 60000 ? null : t; });
  const bands = {};
  for (const g of (gair && gair.list) || []) {
    if (!g || !hz[g.hazard]) continue;
    const gg = geoRec(g), vt = Date.parse(g.validTime), area = gg.area;
    if (!Number.isFinite(vt) || !area) { unread.gair++; continue; }
    let base = GAIR_HUNDREDS(g.base), top = GAIR_HUNDREDS(g.top);
    const fzl = GAIR_HUNDREDS(g.fzlbase);
    const bad = base === undefined || top === undefined || top === "FZL";
    if (bad) { base = 0; top = null; }
    // Drawn at the snapshot nearest each point's time among the times its hazard's areas are listed for
    // (gair.shown: includes a hazard that isn't covered because one of its records was unreadable)
    const shownT = gair && gair.shown && Array.isArray(gair.shown[g.hazard]) ? gair.shown[g.hazard] : null;
    const at = (ms, i) => { const t = shownT ? shownAt(g.hazard, shownT, i) : snapAt(g.hazard, null, i);
      return t !== null && Math.abs(t - vt) < 5 * 60000; };
    const idx = areaIdx(fine, area, at, gg.in ? gg : null);
    if (!idx.length) continue;
    if (bad) { altBad++; altBadWhat.push(said("G-AIRMET", g, ["base", "top"])); }
    const k = `${g.hazard}|${base}|${top}`;
    const b = bands[k] = bands[k] || { kind: g.hazard, label: hz[g.hazard], base, top, fzlFt: null, idx: new Set(), src: "G-AIRMET" };
    idx.forEach((i) => b.idx.add(i));
    if (base === "FZL" && typeof fzl === "number") b.fzlFt = b.fzlFt === null ? fzl : Math.min(b.fzlFt, fzl);
  }
  for (const b of Object.values(bands)) out.push({ ...b, idx: [...b.idx].sort((x, y) => x - y) });
  // SIGMETs and CWAs: those in effect now (or starting within 30 min) at the times you'd pass
  const advisory = (rec, src) => {
    const gg = geoRec(rec), area = gg.area;
    const vf = tms(src === "SIGMET" ? rec.validTimeFrom : rec.validTimeFrom ?? rec.validFrom);
    const vt = tms(src === "SIGMET" ? rec.validTimeTo : rec.validTimeTo ?? rec.validTo);
    if (!area || !Number.isFinite(vf) || !Number.isFinite(vt) || vt <= vf) return false;
    let base, top, bad = false;
    if (src === "SIGMET") {
      const lows = [FEET(rec.altitudeLow1), FEET(rec.altitudeLow2)], highs = [FEET(rec.altitudeHi1), FEET(rec.altitudeHi2)];
      if ([...lows, ...highs].includes(undefined)) { bad = true; base = 0; top = null; }
      else { const l = lows.filter((v) => v !== null), h = highs.filter((v) => v !== null); base = l.length ? Math.min(...l) : 0; top = h.length ? Math.max(...h) : null; }
    } else {
      base = FEET(rec.base ?? rec.altitudeLow1); top = FEET(rec.top ?? rec.altitudeHi1);
      if (base === undefined || top === undefined) { bad = true; base = 0; top = null; }
      base = base ?? 0;
    }
    const idx = areaIdx(fine, area, (ms) => ms >= vf - 1800000 && ms <= vt, gg.in ? gg : null);
    if (!idx.length) return true;
    if (bad) { altBad++; altBadWhat.push(said(src, rec, src === "SIGMET" ? ["altitudeLow1", "altitudeLow2", "altitudeHi1", "altitudeHi2"] : ["base", "top", "altitudeLow1", "altitudeHi1"])); }
    const kind = String(rec.hazard || "").toUpperCase();
    if (src === "SIGMET") out.push({ kind: `SIG-${kind}`, label: `${kind === "CONVECTIVE" || kind === "CONV" ? "CONVECTIVE" : kind} SIGMET`, base, top, idx, src, sev: rec.severity });
    else out.push({ kind: `CWA-${kind}`, label: `CWA${kind ? ` ${kind}` : ""}`, base, top, idx, src });
    return true;
  };
  for (const r of sigs || []) if (!r || !advisory(r, "SIGMET")) unread.sig++;
  for (const r of cwas || []) if (!r || !advisory(r, "CWA")) unread.cwa++;
  out.unread = unread; out.altBad = altBad; out.altBadWhat = altBadWhat;
  return out;
}
// The lower edge of an advisory at a point: the freezing level for "FZL" bases (the lower of the
// G-AIRMET's own lowest freezing level and the model's there; neither known: the surface)
function hzBase(h, frzFt) {
  if (h.base !== "FZL") return h.base ?? 0;
  const v = [h.fzlFt, frzFt].filter((x) => x !== null && x !== undefined && Number.isFinite(x));
  return v.length ? Math.min(...v) : 0;
}

// ---------- Surface strip ----------
// Flight category at a station at time ms: the METAR near now, else the TAF; worst TEMPO/PROB too
function stationCat(st, ms) {
  const nowMs = Date.now();
  if (st.obs && Math.abs(ms - nowMs) <= 75 * 60000 && st.obs.cat !== "UNK") return { cat: st.obs.cat, src: "obs" };
  if (st.taf) {
    // The newest TAF in effect then (st.tafs: newest first). An older one counts only until a newer one
    // starts, or when it starts after that one ends (the next period): never one a newer one had replaced
    const t = ms / 1000, tafs = st.tafs || [st.taf];
    const taf = tafs.find((x, k) => t >= x.validTimeFrom && t < x.validTimeTo && !tafs.slice(0, k).some((n) => t >= n.validTimeFrom && x.validTimeFrom < n.validTimeTo));
    const p = taf ? prevailingAt(taf, t) : null;
    if (p) {
      let tempo = null;
      for (const g of taf.fcsts.filter(isTemp)) {
        if (!(g.timeFrom <= t && (g.timeTo || 0) > t)) continue;
        const hasSky = cloudsOf(g).length || (g.vertVis !== null && g.vertVis !== undefined);
        const given = g.visib !== null && g.visib !== undefined && g.visib !== "";
        const c = category(hasSky ? ceilingOf(g) : p.ceil, given ? parseVis(g.visib) : p.vis, hasSky ? skyKnown(g) : p.sky);
        if (c !== "UNK" && RANK[c] > RANK[p.cat] && (!tempo || RANK[c] > RANK[tempo])) tempo = c;
      }
      return { cat: p.cat, tempo, src: "taf", savedAt: taf._savedAt };
    }
  }
  return { cat: "UNK", src: "none" };
}

// ---------- Drawing ----------
// Width (pt) to show the chart at: the large widget's width less 24 pt padding. Scriptable doesn't
// report a widget's size, so it's taken from the screen (Apple's large widget sizes): phones 336 on
// the biggest, 312 on 6.1-inch, 300 smaller. iPads by their shorter side (orientation doesn't
// matter): 12.9/13-inch 379 pt widget -> 355; 11-inch and Air 342 -> 318; 10.2-inch 320 -> 296;
// smaller and mini 305 -> 281.
function chartWidth(sw, sh, pad) {
  if (!pad) return sw >= 428 ? 336 : sw >= 390 ? 312 : 300;
  const s = Math.min(sw, sh);
  return s >= 1024 ? 355 : s >= 820 ? 318 : s >= 810 ? 296 : 281;
}
const CW = 680, CH = 427;                        // canvas (shown at about half size)
const SX0 = 46, SX1 = CW - 8, SY0 = 26, SY1 = 268; // cross-section box
const STRIP_Y = 278, STRIP_H = 30;
function dashedLine(dc, x0, y0, x1, y1, on = 7, off = 5) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (!len) return;
  const p = new Path();
  for (let s = 0; s < len; s += on + off) {
    const e = Math.min(len, s + on);
    p.move(new Point(x0 + ((x1 - x0) * s) / len, y0 + ((y1 - y0) * s) / len));
    p.addLine(new Point(x0 + ((x1 - x0) * e) / len, y0 + ((y1 - y0) * e) / len));
  }
  dc.addPath(p); dc.strokePath();
}
// Wind barb at (x, y): staff toward where the wind comes from (north up, true), a full barb per
// 10 kt, half per 5, a pennant per 50
function windBarb(dc, x, y, dir, spd, color, len = 22) {
  if (!(spd >= 2.5)) { dc.setStrokeColor(color); dc.setLineWidth(1.3); dc.strokeEllipse(new Rect(x - 3, y - 3, 6, 6)); return; }   // calm
  const a = (dir * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), px = -dy, py = dx;
  const x2 = x + dx * len, y2 = y + dy * len;
  const st = new Path(); st.move(new Point(x, y)); st.addLine(new Point(x2, y2));
  let n = Math.round(spd / 5), pos = 0;
  const flags = new Path();
  while (n >= 10) { const bx = x2 - dx * pos, by = y2 - dy * pos;
    flags.move(new Point(bx, by)); flags.addLine(new Point(bx + px * 10 - dx * 3, by + py * 10 - dy * 3)); flags.addLine(new Point(bx - dx * 7, by - dy * 7)); flags.closeSubpath(); pos += 9; n -= 10; }
  while (n >= 2) { const bx = x2 - dx * pos, by = y2 - dy * pos; st.move(new Point(bx, by)); st.addLine(new Point(bx + px * 10 + dx * 3, by + py * 10 + dy * 3)); pos += 5; n -= 2; }
  if (n === 1) { const bx = x2 - dx * (pos || 5), by = y2 - dy * (pos || 5); st.move(new Point(bx, by)); st.addLine(new Point(bx + px * 6 + dx * 2, by + py * 6 + dy * 2)); }
  dc.addPath(st); dc.setStrokeColor(new Color("#0B1220", 0.85)); dc.setLineWidth(4); dc.strokePath();   // dark edge: readable over clouds
  dc.addPath(st); dc.setStrokeColor(color); dc.setLineWidth(2); dc.strokePath();
  if (pos && Math.round(spd / 5) >= 10) { dc.addPath(flags); dc.setFillColor(color); dc.fillPath(); }
}
function dashedRect(dc, x, y, w, h, color, width = 2) {
  dc.setStrokeColor(new Color(color, 0.95)); dc.setLineWidth(width);
  dashedLine(dc, x, y, x + w, y); dashedLine(dc, x + w, y, x + w, y + h); dashedLine(dc, x + w, y + h, x, y + h); dashedLine(dc, x, y + h, x, y);
}
// back: a dark backing behind a left-aligned label, so a wind barb or cloud under it doesn't run
// through the text (owner, 19 Dec 2026). Its width is estimated from the text (a drawing can't
// measure text): about 0.58 of the font size for each character.
function label(dc, str, x, y, size, color, align = "left", w = 200, back = false) {
  if (back && align === "left") { dc.setFillColor(new Color("#0B1220", 0.85)); dc.fillRect(new Rect(x - 3, y, Math.min(w, Math.round(str.length * size * 0.58) + 6), size + 5)); }
  dc.setFont(Font.semiboldSystemFont(size)); dc.setTextColor(color);
  if (align === "center") { dc.setTextAlignedCenter(); dc.drawTextInRect(str, new Rect(x - w / 2, y, w, size + 6)); }
  else if (align === "right") { dc.setTextAlignedRight(); dc.drawTextInRect(str, new Rect(x - w, y, w, size + 6)); }
  else { dc.setTextAlignedLeft(); dc.drawTextInRect(str, new Rect(x, y, w, size + 6)); }
}
// Why a guidance row (lamp, mos, nws) has no data at any station, or "" when some station has it.
// LAMP and MOS are asked for every strip station; a station they don't cover stays dark.
function emptyGuideWhy(k, stations) {
  if (stations.some((st) => st.guide && st.guide[k])) return "";
  if (!stations.some((st) => !st.none)) return "";
  const states = Object.keys(SOURCES).filter((n) => n.startsWith(k + "-") || n === k).map((n) => SOURCES[n]);
  const busy = k !== "nws" && typeof IEM_LIMIT !== "undefined" && IEM_LIMIT;
  return busy ? `not loaded · Mesonet busy until ${clockText(IEM_LIMIT.until)}`
    : states.includes("time") ? "not loaded · out of time"
    : states.includes("failed") || !states.length ? "not loaded"
    : "none for these stations at your passing times";       // answered, but nothing at those times
}
// Why one guidance cell (lamp, mos, nws) is empty, in a word: "late" (no answer before the widget's
// time ran out), "failed" (the request failed), "none" (answered: nothing for this station at your
// passing time). "" for a station with no weather at all (the TAF strip says "no wx").
function guideCellWhy(k, st, sources) {
  if (!st || st.none) return "";
  const s = sources[k === "nws" ? `nws-${st.id}` : `${k}-${st.via || st.id}`];
  return s === "time" ? "late" : s === "failed" ? "failed" : "none";
}
// ---------- Labels of the hazard boxes (S204-F05, Dec 2026) ----------
// Where each box's label goes, so that none is printed over another (the owner's iPad had "TURB" over "ICE"),
// over your route line, the altitude, 0°C and "Mtn obscn" labels, or a PIREP. In order (S204-D10, D19, D28):
//   in the box's top left corner, as always; if that's taken, a row lower or further right in the box
//   turbulence in a short box: "TURB HI", else "TURB" with "HI" under it, else "HI"; else "HI" beside the box,
//     only where no other box is; LO the same way
//   a hazard wholly above the chart: "↑TURB FL240" (its base) in a row of its own under the chart's top edge, the
//     other labels a row lower. It never costs a hazard on the chart its label
//   no place: no label; its line under the chart comes first among hazards of equal rank (S204-D11: fitRows)
// The boxes take their turns in one fixed order (labelOrder), never the order the FAA lists them in (B-V02).
// boxes: [{ h, kind, base, top (feet; top null: not given), name, hl: "HI" | "LO" | null, x0, x1, y0, y1, above:
//   base in feet or null, hit }], one for each stretch; hit: at your altitude, labelled first. area: { x0, x1, y0, y1 }. blocked(x, y, w, h): something there.
// Returns [{ text, x, y, box }]. Text widths are estimated (a drawing can't measure text): LABEL_EM a character.
const LABEL_SIZE = 14, LABEL_ROW = 17, LABEL_H = 19, LABEL_EM = 0.65;
const labelW = (t) => t.length * LABEL_SIZE * LABEL_EM;
// At your altitude first; then ice, turbulence high, turbulence low, SIGMETs, CWAs (these two by hazard name); within
// a kind the lower base, the lower top (none given: last), further left. Only for the labels: not a ranking
const LABEL_KINDS = ["ICE", "TURB-HI", "TURB-LO", "SIG-", "CWA"];
const labelOrder = (a, b) => {
  const key = (x) => [x.hit ? 0 : 1, LABEL_KINDS.findIndex((k) => x.kind.startsWith(k)), x.kind, x.base, x.top ?? Infinity, x.x0, x.x1], p = key(a), q = key(b);
  for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] < q[i] ? -1 : 1;
  return 0;
};
function placeHazardLabels(boxes, area, blocked) {
  const sorted = [...boxes].sort(labelOrder), on = sorted.filter((b) => b.above === null), over = sorted.filter((b) => b.above !== null);
  const run = (first, last) => {
    const put = [];
    const free = (x, y, w) => x >= area.x0 + 2 && x + w <= area.x1 && y + LABEL_ROW <= area.y1 && !blocked(x, y, w, LABEL_ROW) && !put.some((p) => x < p.x + labelW(p.text) + 5 && x + w + 5 > p.x && y < p.y + LABEL_ROW && y + LABEL_ROW > p.y);
    const top = (b) => { const t = `↑${b.name} ${ftText(b.above)}`, w = labelW(t), x = Math.max(area.x0 + 4, Math.min(b.x0 + 4, area.x1 - w));
      for (let r = 0; r < 3; r++) if (free(x, area.y0 + 2 + r * LABEL_ROW, w)) return put.push({ text: t, x, y: area.y0 + 2 + r * LABEL_ROW, box: b }); };
    const inside = (b) => {
      const room = b.x1 - b.x0 - 8, forms = b.hl ? [[`${b.name} ${b.hl}`], [b.name, b.hl], [b.hl]].filter((f) => Math.max(...f.map(labelW)) <= room) : room > 32 ? [[b.name]] : [];
      for (const f of forms) {
        const w = Math.max(...f.map(labelW)), end = b.hl ? b.x1 - w - 2 : b.x1 - 32;
        const fits = (r) => b.y0 + 2 + (r + f.length) * LABEL_ROW <= b.y1 + 1;
        // Rows down first, then further right. The first row may reach below a very low box, as it always has
        for (let x = Math.max(area.x0 + 2, Math.min(b.x0 + 4, area.x1 - w)); x <= Math.max(b.x0 + 4, end); x += 6) {
          for (let r = 0; fits(r) || (r === 0 && f.length === 1); r++) {
            if (f.every((t, i) => free(x, b.y0 + 2 + (r + i) * LABEL_ROW, labelW(t)))) return f.forEach((text, i) => put.push({ text, x, y: b.y0 + 2 + (r + i) * LABEL_ROW, box: b }));
          }
        }
      }
      if (!b.hl) return;
      const w = labelW(b.hl), y = b.y0 + 2;
      for (const x of [b.x1 + 6, b.x0 - w - 6]) {
        if (free(x, y, w) && !boxes.some((o) => o !== b && o.above === null && x < o.x1 + 3 && x + w > o.x0 - 3 && y < o.y1 && y + LABEL_ROW > o.y0)) return put.push({ text: b.hl, x, y, box: b });
      }
    };
    first.forEach(top); on.forEach(inside); last.forEach(top);
    return put;
  };
  const got = (l) => new Set(l.map((p) => p.box)), alone = got(run([], []));
  // The labels above the chart go first, unless one of them costs a box on the chart its label: then after
  for (let n = over.length; ; n--) {
    const l = run(over.slice(0, n), over.slice(n)), g = got(l);
    if (!n || [...alone].every((b) => g.has(b))) return l;
  }
}
function drawRoute(ctx) {
  const { D, prof, fine, mpts, model, terrain, hazards, topFt, stations, frz } = ctx;
  const dc = new DrawContext();
  dc.size = new Size(CW, CH); dc.opaque = false; dc.respectScreenScale = true;
  const X = (s) => SX0 + ((SX1 - SX0) * s) / D;
  const Y = (ft) => SY1 - ((SY1 - SY0) * Math.max(0, Math.min(topFt, ft))) / topFt;
  // Grid and altitude labels
  for (let a = 0; a <= topFt; a += topFt > 20000 ? 10000 : 5000) {
    dc.setFillColor(R.grid); dc.fillRect(new Rect(SX0, Y(a), SX1 - SX0, 1));
    label(dc, a === 0 ? "SFC" : a >= 18000 ? `FL${a / 100}` : `${a / 1000}k`, 2, Math.max(SY0 + 1, Y(a) - 9), a >= 18000 ? 14 : 15, R.faint, "left", 60);   // room for "FL200" (cut to "FL20" on the owner's iPad, 27 Dec 2026)
  }
  // Model clouds (gray) and estimated icing (blue), per model point and level band
  const colW = (SX1 - SX0) / mpts.length;
  mpts.forEach((p, j) => {
    const m = modelAt(model || [], j, p.ms, 0, p.ground ?? null);   // air levels only (none under the terrain)
    if (!m) return;
    const lv = m.levels;
    lv.forEach((L, k) => {
      if (L.c === null || L.c < 20) return;
      const lo = k === 0 ? L.z - 400 : (lv[k - 1].z + L.z) / 2, hi = k === lv.length - 1 ? L.z + 1500 : (L.z + lv[k + 1].z) / 2;
      const x = Math.max(SX0, X(p.s) - colW / 2), w = Math.min(SX1, X(p.s) + colW / 2) - x;
      const icy = L.c >= ICE_CLOUD_PCT && L.t !== null && L.t >= ICE_T_MIN_C && L.t <= ICE_T_MAX_C;
      dc.setFillColor(new Color(icy ? R.ice : R.cloud, (icy ? 0.30 : 0.10) + (L.c / 100) * (icy ? 0.35 : 0.30)));
      dc.fillRect(new Rect(x, Y(hi), w, Math.max(1, Y(lo) - Y(hi))));
    });
  });
  // Freezing level (0 °C)
  const fz = frz.filter((f) => f.ft !== null);
  if (fz.length > 1) {
    dc.setStrokeColor(R.frz); dc.setLineWidth(2);
    for (let i = 1; i < fz.length; i++) dashedLine(dc, X(fz[i - 1].s), Y(fz[i - 1].ft), X(fz[i].s), Y(fz[i].ft), 5, 4);
  }
  // Hazard areas with altitudes (G-AIRMET ice/turbulence, SIGMETs)
  const step = D / (fine.length - 1);
  const runs = (idx) => { const r = []; let a = null, b = null; for (const i of idx) { if (a === null) { a = b = i; } else if (i === b + 1) b = i; else { r.push([a, b]); a = b = i; } } if (a !== null) r.push([a, b]); return r; };
  const boxes = [];
  for (const h of hazards) {
    const cwa = h.kind.startsWith("CWA");
    if (!["ICE", "TURB-HI", "TURB-LO"].includes(h.kind) && !h.kind.startsWith("SIG-") && !cwa) continue;
    const color = h.kind === "ICE" ? R.ice : h.kind.startsWith("SIG-") ? R.sigmet : cwa ? R.cwa : R.turb;
    for (const [a, b] of runs(h.idx)) {
      const s0 = Math.max(0, a * step - step / 2), s1 = Math.min(D, b * step + step / 2);
      const baseFt = Math.min(...h.idx.map((i) => hzBase(h, fine[i].frzFt)));
      const topH = h.top ?? topFt;
      dashedRect(dc, X(s0), Y(topH), X(s1) - X(s0), Y(baseFt) - Y(topH), color, h.kind.startsWith("SIG-") || cwa ? 3 : 2);
      const hl = h.kind.startsWith("TURB-") ? h.kind.slice(5) : null;
      boxes.push({ h, kind: h.kind, base: baseFt, top: h.top ?? null, color, hl, name: h.kind === "ICE" ? "ICE" : hl ? "TURB" : h.kind.startsWith("SIG-") ? h.label.replace(" SIGMET", "") : h.label,
        x0: X(s0), x1: X(s1), y0: Y(topH), y1: Y(baseFt), above: baseFt >= topFt ? baseFt : null, hit: atAltitude(h, fine).length > 0 });
    }
  }
  // Terrain
  const tp = new Path();
  tp.move(new Point(X(0), Y(0)));
  fine.forEach((p) => tp.addLine(new Point(X(p.s), Y(p.ground ?? p.groundNear ?? 0))));
  tp.addLine(new Point(X(D), Y(0))); tp.closeSubpath();
  dc.addPath(tp); dc.setFillColor(new Color("#8B5E34", 0.9)); dc.fillPath();
  const keep = [];   // [x, y, w, h]: what no hazard label may cover
  // Mountain obscuration: hatched band above the terrain where the AIRMET applies
  for (const h of hazards.filter((x) => x.kind === "MT_OBSC")) {
    dc.setStrokeColor(new Color(R.obsc, 0.85)); dc.setLineWidth(1.5);
    const every = Math.max(1, Math.round(fine.length / 80));      // same hatch spacing on any route length
    for (const i of h.idx.filter((i) => i % every === 0)) {
      const x = X(fine[i].s), g = fine[i].ground ?? fine[i].groundNear ?? 0;
      for (let k = 0; k < 3; k++) dashedLine(dc, x - 4, Y(g + 600 + k * 900), x + 4, Y(g + 1300 + k * 900), 20, 0);
    }
    const mid = fine[h.idx[Math.floor(h.idx.length / 2)]];
    if (mid) { const at = [X(mid.s) - 30, Y((terrain && terrain[h.idx[0]]) || 0) - 64]; label(dc, "Mtn obscn", ...at, 13, new Color(R.obsc)); keep.push([at[0] - 3, at[1], 82, 19]); }
  }
  // Winds aloft: barbs every 3,000 ft (5,000 on tall pictures) at every other model point, at the
  // time you'd pass it, so other altitudes can be compared at a glance
  if (model) {
    const stepFt = topFt > 20000 ? 5000 : 3000, barbCol = new Color("#E2E8F0", 0.95);
    mpts.forEach((p, j) => {
      if (j % 2 === 0 || j === mpts.length - 1) return;
      const fi = fine.reduce((a, b, i) => (Math.abs(b.s - p.s) < Math.abs(fine[a].s - p.s) ? i : a), 0);
      const g = terrain && terrain[fi] !== null ? terrain[fi] : 0;
      for (let a = stepFt; a < topFt; a += stepFt) {
        if (a < g + 800) continue;
        const m = modelAt(model, j, p.ms, a, terrain && terrain[fi] !== null ? terrain[fi] : null);
        if (m && m.wind) windBarb(dc, X(p.s), Y(a), m.wind.dir, m.wind.spd, barbCol);
      }
    });
  }
  // The hazard boxes' labels: over the barbs, on a dark backing (S204-D29), and before everything the backing must
  // not cover: your route line with its wind band, the altitude, 0°C and the PIREPs (drawn below)
  const halfBand = (h) => (h === null || h === undefined ? 0 : Math.min(14, Math.abs(h) * 0.3) + 1);
  const crossesRoute = (x, y, w, ht) => { for (let i = 1; i < fine.length; i++) { const a = fine[i - 1], b = fine[i], xa = X(a.s), xb = X(b.s); if (xb < x || xa > x + w) continue;
    const m = Math.max(4, halfBand(a.hw), halfBand(b.hw)) + 1, ya = Y(a.alt), yb = Y(b.alt), at = (v) => ya + ((yb - ya) * (Math.max(xa, Math.min(xb, v)) - xa)) / Math.max(1e-6, xb - xa), p = at(x), q = at(x + w);
    if (Math.min(p, q) - m < y + ht && Math.max(p, q) + m > y) return true; } return false; };
  const frzAt = fz.length > 1 ? fz[Math.floor(fz.length / 2)] : null, topText = `${Math.round(prof.top).toLocaleString("en-US")} ft${prof.capped ? " (peak)" : ""}`;
  if (frzAt) keep.push([X(frzAt.s) + 1, Y(frzAt.ft) - 18, 32, 19]);
  keep.push([X(D / 2) - 63, Y(prof.top) - 22, topText.length * 15 * LABEL_EM + 6, 20]);
  for (const r of ctx.pireps || []) if (r.ice > 0 || r.turb > 0) keep.push([X(r.s) - 14, Y(r.ft) - 10, 28, 20]);
  const labels = placeHazardLabels(boxes, { x0: SX0, x1: SX1, y0: SY0, y1: SY1 }, (x, y, w, ht) => crossesRoute(x - 3, y, w + 6, ht + 2) || keep.some((k) => x - 3 < k[0] + k[2] && x + w + 3 > k[0] && y < k[1] + k[3] && y + ht + 2 > k[1]));
  for (const l of labels) label(dc, l.text, l.x, l.y, LABEL_SIZE, new Color(l.box.color), "left", 200, true);
  // Hazards drawn as boxes with no label on any stretch: their lines come first among equals (S204-D11)
  const named = new Set(labels.map((l) => l.box.h));
  ctx.unlabelled = new Set(boxes.map((b) => b.h).filter((h) => !named.has(h)));
  // Headwind band around your route line: red = headwind, green = tailwind, width = strength
  for (let i = 1; i < fine.length; i++) {
    const a = fine[i - 1], b = fine[i];
    if (a.hw === null || b.hw === null) continue;
    const h = (a.hw + b.hw) / 2, wd = Math.min(14, Math.abs(h) * 0.3) + 1;
    const q = new Path();
    q.move(new Point(X(a.s), Y(a.alt) - wd)); q.addLine(new Point(X(b.s), Y(b.alt) - wd));
    q.addLine(new Point(X(b.s), Y(b.alt) + wd)); q.addLine(new Point(X(a.s), Y(a.alt) + wd)); q.closeSubpath();
    dc.addPath(q); dc.setFillColor(new Color(h >= 0 ? "#E24B4A" : "#22A447", 0.5)); dc.fillPath();
  }
  // Route (your climb, cruise and descent) with dots at the stations
  const rp = new Path();
  fine.forEach((p, i) => (i ? rp.addLine(new Point(X(p.s), Y(p.alt))) : rp.move(new Point(X(p.s), Y(p.alt)))));
  dc.addPath(rp); dc.setStrokeColor(new Color("#0B1220", 0.9)); dc.setLineWidth(5); dc.strokePath();   // dark edge: visible over clouds
  dc.addPath(rp); dc.setStrokeColor(R.route); dc.setLineWidth(3); dc.strokePath();
  // The labels last, each on a dark backing (drawn after the barbs and the route, so nothing crosses them)
  if (frzAt) label(dc, "0°C", X(frzAt.s) + 4, Y(frzAt.ft) - 18, 14, R.frz, "left", 200, true);
  label(dc, topText, X(D / 2) - 60, Y(prof.top) - 22, 15, R.white, "left", 160, true);
  // PIREPs: icing = blue dot, turbulence = yellow triangle; moderate or worse larger, white edge
  for (const r of ctx.pireps || []) {
    const x = X(r.s), y = Y(r.ft);
    if (r.ice > 0) {
      const big = r.ice >= 2, rad = big ? 7 : 5, xi = r.turb > 0 ? x - 5 : x;
      dc.setFillColor(new Color(R.ice, big ? 1 : 0.75)); dc.fillEllipse(new Rect(xi - rad, y - rad, rad * 2, rad * 2));
      if (big) { dc.setStrokeColor(R.white); dc.setLineWidth(1.5); dc.strokeEllipse(new Rect(xi - rad, y - rad, rad * 2, rad * 2)); }
    }
    if (r.turb > 0) {
      const big = r.turb >= 2, a = big ? 8 : 6, xt = r.ice > 0 ? x + 5 : x;
      const tri = new Path();
      tri.move(new Point(xt, y - a)); tri.addLine(new Point(xt + a, y + a * 0.8)); tri.addLine(new Point(xt - a, y + a * 0.8)); tri.closeSubpath();
      dc.addPath(tri); dc.setFillColor(new Color(R.turb, big ? 1 : 0.75)); dc.fillPath();
      if (big) { dc.addPath(tri); dc.setStrokeColor(R.white); dc.setLineWidth(1.5); dc.strokePath(); }
    }
  }
  // Stations along the top, ticks on the route
  let lastX = -99;
  for (const st of stations) {
    const x = X(st.s);
    dc.setFillColor(new Color("#FFFFFF", 0.25)); dc.fillRect(new Rect(x, SY0, 1, SY1 - SY0));
    // End airports aligned inward so they're never cut off at the edges
    const al = st.s === 0 ? "left" : st.s >= D ? "right" : "center";
    if (x - lastX > 44 || st.end || st.wp) { label(dc, disp(st.id), al === "left" ? x - 4 : al === "right" ? x + 4 : x, 2, 14, st.end || st.wp ? R.white : R.label, al, 70); lastX = x; }
  }
  // Surface category strip (TAF at your passing time; METAR near now); TEMPO worse: lower third
  for (let k = 0; k < stations.length; k++) {
    const st = stations[k];
    const x0 = k === 0 ? SX0 : (X(stations[k - 1].s) + X(st.s)) / 2;
    const x1 = k === stations.length - 1 ? SX1 : (X(st.s) + X(stations[k + 1].s)) / 2;
    dc.setFillColor(new Color(CATCOL[st.cat.cat] || CATCOL.UNK)); dc.fillRect(new Rect(x0 + 1, STRIP_Y, x1 - x0 - 2, STRIP_H));
    if (st.cat.tempo) { dc.setFillColor(new Color(CATCOL[st.cat.tempo])); dc.fillRect(new Rect(x0 + 1, STRIP_Y + STRIP_H * 0.62, x1 - x0 - 2, STRIP_H * 0.38)); }
    const txt = st.cat.cat === "UNK" ? (st.none ? "no wx" : st.m && !st.taf && !st.tafBad ? "no TAF" : "N/A") : `${st.cat.cat}${st.via ? ` ${disp(st.via)}` : ""}`;
    if (x1 - x0 > 52) label(dc, txt, (x0 + x1) / 2, STRIP_Y + 5, txt.length > 7 ? 12 : 14, R.white, "center", x1 - x0);
  }
  // IFR AIRMET: purple line under the strip
  for (const h of hazards.filter((x) => x.kind === "IFR")) {
    dc.setFillColor(new Color(CATCOL.LIFR));
    for (const [a, b] of runs(h.idx)) dc.fillRect(new Rect(X(Math.max(0, a * step - step / 2)), STRIP_Y + STRIP_H + 3, X(Math.min(D, b * step + step / 2)) - X(Math.max(0, a * step - step / 2)), 5));
  }
  label(dc, "TAF", 2, STRIP_Y + 6, 14, R.faint, "left", 42);
  // Guidance rows: LAMP, GFS MOS, NWS at each station's passing time (dark = no data)
  const ROWS = [["METAR", "metar"], ["LAMP", "lamp"], ["MOS", "mos"], ["NWS", "nws"]];   // METAR: now, not at your passing time
  ROWS.forEach(([name, k], r) => {
    const y = STRIP_Y + STRIP_H + 12 + r * 15;
    label(dc, name, 2, y - 2, 12, R.faint, "left", 42);
    const rowWhy = k !== "metar" && emptyGuideWhy(k, stations);       // the whole row empty: said once, below
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i], g = st.guide && st.guide[k];
      const x0 = i === 0 ? SX0 : (X(stations[i - 1].s) + X(st.s)) / 2;
      const blank = !g && !rowWhy && k !== "metar" ? guideCellWhy(k, st, SOURCES) : "";
      const x1 = i === stations.length - 1 ? SX1 : (X(st.s) + X(stations[i + 1].s)) / 2;
      const col = !g ? new Color(CATCOL.UNK, 0.45) : g.sky ? new Color("#94A3B8", 0.15 + (g.pct / 100) * 0.5) : new Color(CATCOL[g.cat] || CATCOL.UNK, g.cat === "UNK" ? 0.45 : 1);
      dc.setFillColor(col); dc.fillRect(new Rect(x0 + 1, y, x1 - x0 - 2, 11));
      if (g && g.sky && x1 - x0 > 40) label(dc, g.sky, (x0 + x1) / 2, y - 2, 11, R.white, "center", x1 - x0);
      // An empty cell says why when that's known (review of #155; owner, 20 Dec 2026), as the TAF
      // strip says "no TAF": never read as a quiet forecast
      if (blank && x1 - x0 > 40) label(dc, blank, (x0 + x1) / 2, y - 2, 11, blank === "none" ? R.label : R.warn, "center", x1 - x0);
      if (k === "lamp" && g && g.lp >= 20 && x1 - x0 > 16) label(dc, x1 - x0 > 50 ? `⚡${g.lp}%` : "⚡", (x0 + x1) / 2, y - 2, 11, R.white, "center", x1 - x0);
    }
    // A guidance row with nothing in it says why, in the row itself (review, 14 Dec 2026): an empty row
    // is never read as a quiet forecast
    if (rowWhy) label(dc, rowWhy, (SX0 + SX1) / 2, y - 2, 11, R.warn, "center", SX1 - SX0);
  });
  // Times: departure, arrival
  label(dc, ctx.depText, SX0, STRIP_Y + STRIP_H + 73, 15, R.label, "left", 260);
  label(dc, ctx.arrText, SX1, STRIP_Y + STRIP_H + 73, 15, R.label, "right", 300);
  return dc.getImage();
}

// ---------- Text ----------
const clockText = (ms) => { const df = new DateFormatter(); df.dateFormat = new Date(ms).toDateString() === new Date().toDateString() ? "h:mm a" : "EEE h:mm a"; return df.string(new Date(ms)); };
const zone = (ms = Date.now()) => { const df = new DateFormatter(); df.dateFormat = "zzz"; return df.string(new Date(ms)); };   // CST/CDT at that time
const hm = (min) => { if (!Number.isFinite(min) || min < 0) return "?"; const m = Math.round(min); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
const ftText = (ft) => (ft === null || ft === undefined ? "?" : ft >= 18000 ? `FL${Math.round(ft / 100)}` : `${Math.round(ft / 100) * 100}`.replace(/\B(?=(\d{3})+(?!\d))/g, ","));

function rtxt(stack, str, size, weight, color, lines = 1) {
  const t = stack.addText(str);
  t.font = weight === "mono" ? Font.regularMonospacedSystemFont(size) : weight === "bold" ? Font.boldSystemFont(size) : weight === "semi" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color; t.lineLimit = lines; t.minimumScaleFactor = 0.7;
  return t;
}

// PIREP lines, one for icing and one for turbulence. A report near your altitude (within
// PIREP_NEAR_FT of the planned altitude where it was made, or of the cruise altitude) takes the line, the worst of those first
// (owner, 19 Dec 2026: a LGT-MOD report at FL380 had taken the line on a 10,500 ft flight, because
// the worst report anywhere came first). Reports at other altitudes are never dropped unsaid: they
// are counted; with none near, the line says so and names the worst; a worse one elsewhere than the
// near one gets a line of its own.
// Short (owner, 19 Dec 2026, on the phone: about 58 characters fit a row at full size, and the first
// wording, over 80, was shrunk and still cut off). With none near: the count and the worst only (no
// place or age: the chart's marker shows where).
const PIREP_NEAR_FT = 3000;
const pirepAlt = (ft) => (ft >= 18000 ? ftText(ft) : `${ftText(ft)} ft`);
function pirepLines(pl, fine, stations, nowMs) {
  const out = [];
  const nearSt = (sv) => stations.reduce((x, y) => (!x || Math.abs(y.s - sv) < Math.abs(x.s - sv) ? y : x), null);
  // Near: within PIREP_NEAR_FT of your altitude where the report was made, or of your cruise altitude
  // (owner, 21 Dec 2026: moderate icing reported 1,000 ft above a 12,500 ft cruise read "not near
  // your alt", because at that spot the descent was down to about 6,000 ft)
  const cruise = Math.max(...fine.map((p) => p.alt).filter(Number.isFinite));
  const off = (r) => Math.min(Math.abs(r.ft - fine[r.i].alt), Number.isFinite(cruise) ? Math.abs(r.ft - cruise) : Infinity);
  for (const k of ["ice", "turb"]) {
    const rs = pl.filter((r) => r[k] >= 1);
    if (!rs.length) continue;
    const K = k === "ice" ? "ICE" : "TURB";
    const worst = (list) => list.reduce((x, y) => (y[k] > x[k] || (y[k] === x[k] && off(y) < off(x)) ? y : x));
    const near = rs.filter((r) => off(r) <= PIREP_NEAR_FT), far = rs.filter((r) => off(r) > PIREP_NEAR_FT);
    // "near CDS · 40m ago" (each only when known)
    const where = (r) => { const st = nearSt(r.s), ago = r.ms ? Math.max(0, Math.round((nowMs - r.ms) / 60000)) : null;
      return `${st ? ` near ${disp(st.id)}` : ""}${ago !== null ? ` · ${ageShort(ago)} ago` : ""}`; };
    const sevOf1 = (r) => SEV_TEXT[r[k]] || "";
    if (!near.length) {
      const r = worst(far);
      out.push({ rank: 12 + r[k] * 5, sev: "info", text: rs.length > 1 ? `🛩️ ${rs.length} ${K} PIREPs, none near your alt · worst ${sevOf1(r)} ${pirepAlt(r.ft)}`
        : `🛩️ 1 ${K} PIREP, not near your alt · ${sevOf1(r)} ${pirepAlt(r.ft)}` });
      continue;
    }
    const r = worst(near), others = rs.length - 1, wf = far.length ? worst(far) : null;
    const more = !others ? "" : far.length === others ? ` · +${others} other alt${others > 1 ? "s" : ""}` : ` · +${others} more`;
    out.push({ rank: 22 + r[k] * 5, sev: r[k] >= 2 ? "warn" : "info", text: `🛩️ PIREP ${sevOf1(r)} ${K} ${pirepAlt(r.ft)}${where(r)}${more}` });
    // A worse report at another altitude: named on its own line, never hidden behind the near one
    if (wf && wf[k] > r[k]) out.push({ rank: 12 + wf[k] * 5, sev: "info", text: `🛩️ Also ${sevOf1(wf)} ${K} ${pirepAlt(wf.ft)}${where(wf)}` });
  }
  return out;
}
// The points where a hazard is at the altitude you'd be flying there
const atAltitude = (h, fine) => h.idx.filter((i) => {
  const a = fine[i].alt, base = hzBase(h, fine[i].frzFt), top = h.top ?? 99999;
  return h.kind === "IFR" || h.kind === "MT_OBSC" ? a - (fine[i].ground ?? 0) < 3000 : a >= base - 500 && a <= top + 500;
});
// Hazard lines, worst first: at your altitude, then near it, then elsewhere along the route
function hazardLines(ctx) {
  const { hazards, fine, D } = ctx;
  const step = D / (fine.length - 1);
  const out = [];
  for (const h of hazards) {
    const nm = Math.round(h.idx.length * step);
    const hit = atAltitude(h, fine);
    const band = h.kind === "IFR" ? "surface" : h.kind === "MT_OBSC" ? "terrain" :
      `${h.base === "FZL" ? "FZL" : h.base === 0 ? "SFC" : ftText(h.base)}–${h.top ? ftText(h.top) : "?"}`;
    const rank = (h.kind.startsWith("SIG-") || h.kind.startsWith("CWA") ? 30 : h.kind === "ICE" ? 20 : h.kind.startsWith("TURB") ? 15 : 10) + (hit.length ? 10 : 0);
    out.push({ rank, sev: hit.length ? "warn" : "info", unlabelled: !!(ctx.unlabelled && ctx.unlabelled.has(h)),
      text: `${h.kind.startsWith("SIG-") ? "⚡️" : h.kind.startsWith("CWA") ? "📢" : h.kind === "ICE" ? "🧊" : h.kind.startsWith("TURB") ? "〰️" : h.kind === "IFR" ? "☁️" : "⛰️"} ` +
        `${h.label}${h.src === "G-AIRMET" ? " AIRMET" : ""} ${band} · ${nm} nm${hit.length && !["IFR", "MT_OBSC"].includes(h.kind) ? " · at your altitude" : hit.length ? " · on your climb/descent" : ""}` });
  }
  // What couldn't be checked (always listed, so "nothing found" is never read as "all clear"). In order of
  // what matters most, in few words (owner, 27 Dec 2026, option A): a phone may cut off the end
  const cv = ctx.coverage || {};
  const gaps = [], pct = (n) => `${Math.max(1, Math.round((n / fine.length) * 100))}%`, many = (n, one) => `${n} ${one}${n > 1 ? "s" : ""}`;
  // Advisories missing, incomplete or unreadable. Records that couldn't be read are counted, never
  // skipped as if they weren't there
  const ur = hazards.unread || {};
  if (!cv.gair) gaps.push(cv.gairUnread && cv.gairUnread.length ? `G-AIRMET ${cv.gairUnread.join(", ")} partly unreadable (readable areas shown)` : "G-AIRMETs unavailable");
  else if (cv.gairShort) gaps.push(`G-AIRMETs end ${clockText(cv.gairEnd)}`);
  if (!cv.sig) gaps.push("SIGMETs unavailable");
  if (!cv.cwa) gaps.push("CWAs unavailable");
  if (cv.cwa && ur.cwa) gaps.push(`${many(ur.cwa, "CWA")} unreadable`);
  if (cv.sig && ur.sig) gaps.push(`${many(ur.sig, "SIGMET")} unreadable`);
  if (cv.gair && ur.gair) gaps.push(`${many(ur.gair, "G-AIRMET area")} unreadable`);
  if (hazards.altBad) gaps.push(`${many(hazards.altBad, "advisory altitude")} unreadable (shown from SFC)`);
  if (cv.gair && hazards.gairUncovered && !cv.gairShort) gaps.push(`G-AIRMETs miss ${Math.round((hazards.gairUncovered / fine.length) * 100)}% of the route times`);
  // Terrain: points on the route line, and samples TERRAIN_CORRIDOR_NM each side of it (the corridor)
  if (cv.terrMissing || cv.corridorMissing) gaps.push(`terrain unknown: ${[cv.terrMissing ? `${cv.terrMissing}/${fine.length} points` : "", cv.corridorMissing ? many(cv.corridorMissing, "corridor sample") : ""].filter(Boolean).join(", ")}`);
  if (cv.terrNoTemp) gaps.push(`terrain: no cold correction${cv.terrNoTemp < fine.length - (cv.terrMissing || 0) ? ` at ${pct(cv.terrNoTemp)}` : ""}`);
  if (cv.terrSpacing > FINE_SPACING_NM * 1.05) gaps.push(`terrain every ${cv.terrSpacing.toFixed(1)} nm`);
  // Icing
  if (!cv.model) gaps.push("no model data (clouds, icing est., winds)");
  else if (cv.iceUnknownNm && !cv.modelGap) gaps.push(`icing unknown ${cv.iceUnknownNm} nm`);
  if (!cv.pirep) gaps.push("PIREPs unavailable");
  else if (cv.pirepUnread) gaps.push("PIREPs couldn't be read");
  else if (cv.pirepUnreadHz) gaps.push(`${many(cv.pirepUnreadHz, "icing/turb PIREP")} unreadable (no position or altitude)`);
  // Only those in effect now: none is issued yet for later on the route
  if (cv.sig && cv.sigShort) gaps.push("SIGMETs: now only");
  if (cv.cwa && cv.cwaShort) gaps.push("CWAs: now only");
  if (cv.lampNoTs) gaps.push("no LAMP thunderstorm chance");
  else if (cv.lampTsBad) gaps.push("LAMP thunderstorm chance unreadable at some hours");
  if (cv.elevEst && cv.elevEst.length) gaps.push(`${cv.elevEst.join(", ")} elevation est. (terrain model)`);
  if (cv.apOld && cv.apOld.length) gaps.push(`airport data over a year old: ${cv.apOld.join(", ")}`);
  if (cv.apFaaOld && cv.apFaaOld.length) gaps.push(`FAA airport data old: ${cv.apFaaOld.join(", ")}`);
  // Model values: missing, partly missing, or estimated (outside its hours / ground unknown)
  const mdl = cv.model ? [cv.modelGap ? `missing ${pct(cv.modelGap)}` : "", cv.modelPartial ? `partial ${pct(cv.modelPartial)}` : "", cv.modelEst ? `est. ${pct(cv.modelEst)}` : ""].filter(Boolean) : [];
  if (mdl.length) gaps.push(`model ${mdl.join(", ")}`);
  ctx.gaps = gaps;                      // shown on the bottom line (never pushed out by hazards)
  out.push(...pirepLines(ctx.pireps || [], fine, ctx.stations || [], Date.now()));
  const nearSt = (sv) => (ctx.stations || []).reduce((a, b) => (!a || Math.abs(b.s - sv) < Math.abs(a.s - sv) ? b : a), null);
  // LAMP thunderstorm chance (20% or more) at a station, at your passing time
  const ts = (ctx.stations || []).filter((st) => st.guide && st.guide.lamp && st.guide.lamp.lp >= 20);
  if (ts.length) {
    const t = ts.reduce((a, b) => (b.guide.lamp.lp > a.guide.lamp.lp ? b : a));
    out.push({ rank: 26, sev: "warn", text: `⚡ LAMP thunderstorm ${t.guide.lamp.lp}% near ${disp(t.id)}${ts.length > 1 ? ` (+${ts.length - 1} more)` : ""}` });
  }
  // Estimated profile close to (or below) the sampled terrain
  const tw = ctx.terrWarn;
  if (tw) { const st = nearSt(tw.p.s);
    out.push({ rank: 50, sev: "warn", text: `⛰️ ${tw.c < 0 ? `${ftText(-tw.c)} ft BELOW` : `Only ${ftText(tw.c)} ft above`} terrain${st ? ` near ${disp(st.id)}` : ""} (est. ±${TERRAIN_CORRIDOR_NM} nm, excl. obstacles)` }); }
  // Descent held high over terrain, then steeper than DESCENT_MAX_FPM to reach the field: said
  // (not when the profile is already below the terrain somewhere: that warning says what matters)
  const steep = tw && tw.c < 0 ? null : ctx.descSteep;
  // Short, so it fits one line at the terrain lines' larger size (owner, 13 Dec 2026, option B)
  if (steep) out.push({ rank: 52, sev: "warn", text: `⛰️ Descent into ${disp(ctx.destId)} ~${ftText(Math.round(steep / 50) * 50)} fpm (held ${ftText(DESCENT_CLEAR_FT)} ft above terrain)` });
  // More than one freezing level in the model (a warm layer aloft): freezing rain or drizzle possible
  const mf = fine.filter((p) => p.multiFrz);
  if (mf.length) { const st = nearSt(mf[0].s); out.push({ rank: 19, sev: "warn", text: `🌡️ Model: warm layer aloft with cloud${st ? ` near ${disp(st.id)}` : ""}: freezing rain/drizzle possible` }); }
  // Model icing estimate along your flight path (a rough rule: cloud at ICE_T_MIN_C to ICE_T_MAX_C). Short
  // (owner, 23 Dec 2026): on a full widget the long wording was cut off, and with it the count of hidden lines
  const iceNm = Math.round(fine.filter((p) => p.iceEst).length * step);
  if (iceNm) out.push({ rank: 18, sev: "warn", text: `🧊 Model icing est. ${iceNm} nm on path (not CIP/FIP)` });
  return out.sort((a, b) => b.rank - a.rank);
}

// The rows left for the lines under the chart: ROUTE_ROWS less the "Not checked" line (2 when shown)
// and the source-problems line. That line is drawn with up to two lines, so a text longer than one
// row (ROUTE_FOOT_CHARS at its 9 pt) is given two (review of #155: it was always given one, and a
// long provider warning on a crowded route took a row the budget hadn't set aside).
function rowBudget(gapsShown, problems) {
  const p = !problems ? 0 : [...String(problems)].length > ROUTE_FOOT_CHARS ? 2 : 1;
  return ROUTE_ROWS - (gapsShown ? 2 : 0) - p;
}
// The lines in the order they get a row: the highest priorities first; among hazards of the same priority and the
// same rank, one with no label on the chart (S204-D11); else the order added. The order on screen doesn't change
const claimOrder = (items) => items.map((x, i) => [x, i]).sort(([a, i], [b, j]) => b.pri - a.pri ||
  (a.hz && b.hz && a.rank !== undefined && a.rank === b.rank ? (b.unlabelled ? 1 : 0) - (a.unlabelled ? 1 : 0) : 0) || i - j).map(([x]) => x);
// The lines that fit the rows, in that order, one row each (a line drawn with two counts as one: see buildRoute)
function fitRows(items, rows) {
  return new Set(claimOrder(items).slice(0, Math.max(0, rows)));
}
// Rows for each line shown, in screen order: 1, or 2 for a hazard line longer than a row
// (ROUTE_ROW_CHARS) while free rows remain. free: rows of the budget not used (0 when a line is hidden).
function rowsFor2(shownItems, free) {
  let spare = Math.max(0, free);
  return shownItems.map((x) => (x.hz && x.len > ROUTE_ROW_CHARS && spare > 0 ? (spare--, 2) : 1));
}

// The oxygen line (14 CFR 91.211(a), by cabin pressure altitude), or null. The rule's three parts:
// (1) above 12,500 up to and including 14,000: the crew uses oxygen for the part of the flight at
//     those altitudes of more than 30 minutes; (2) above 14,000: the crew uses it the entire time;
// (3) above 15,000: each occupant is provided with it. Each part that applies is said (review of
// #160: time above 14,000 had hidden part 1, and part 1's 30 minutes had counted the time above 14,000
// too). ox: o2Exposure(); clock(ms): a time as text.
function o2Line(ox, clock) {
  if (!ox || !(ox.a125.min > 0)) return null;
  const band = Math.max(0, ox.a125.min - ox.a14.min);              // 12,500 to 14,000 only
  const parts = [];
  if (ox.a14.min > 0) parts.push(`>14,000 ${clock(ox.a14.first)}, ${Math.ceil(ox.a14.min)} min: crew O2 throughout`);
  if (band > 30) parts.push(`${ox.a14.min > 0 ? "12,500–14,000" : `>12,500 ${clock(ox.a125.first)},`} ${Math.ceil(band)} min: crew O2 after 30 min`);
  if (ox.a15.min > 0) parts.push(">15,000: O2 for each occupant");
  if (parts.length) return { pri: 84, warn: true, text: `🫁 Cabin ${parts.join(" · ")} (91.211)` };
  return { pri: 30, warn: false, text: `🫁 Cabin >12,500 ${Math.floor(band)} min (crew O2 after 30 min, 91.211)` };
}

// Which lines are shown, and where the hidden hazards are counted: on the last hazard line shown; with
// none, or a terrain line (its "excl. obstacles" would be pushed off the end), on the bottom line. budget:
// the rows free with or without a bottom line. When that line is there only for the count, it is one short
// row: a line ranked below an advisory at your altitude (HZ_PRI) gives way to it. When every line shown
// ranks above that (oxygen, fuel, limits, terrain), none does: the row comes from the slack ROUTE_ROWS
// leaves (review of #198, Dec 2026: two rows had been set aside, and the oxygen warning was hidden)
const HZ_PRI = 80;
function placeLines(items, gaps, budget) {
  let gapsShown = gaps, shown = fitRows(items, budget(gapsShown));
  const hid = (hz) => items.filter((x) => !shown.has(x) && !!x.hz === hz).length;
  if (!gapsShown && hid(false)) { gapsShown = true; shown = fitRows(items, budget(true)); }
  const lastHz = [...items].reverse().find((x) => x.hz && shown.has(x)), own = !!lastHz && !lastHz.terr;
  if (!gapsShown && hid(true) && !own) {
    const low = claimOrder(items).filter((x) => shown.has(x)).pop();
    if (low.pri < HZ_PRI) shown.delete(low);
  }
  return { shown, gapsShown, hz: hid(true), other: hid(false), lastHz, onHz: own ? hid(true) : 0 };
}
// Hidden hazards counted at the start of a hazard line, after its icon: never the part cut off
function withHidden(text, n) {
  return n ? text.replace(/^(\S+ )/, `$1(+${n} hazard${n > 1 ? "s" : ""}) `) : text;
}
// The line under the hazards: what is hidden first (hazards apart from other lines), then what wasn't checked
function bottomLine(hz, other, gaps) {
  const hid = [hz ? `${hz} hazard${hz > 1 ? "s" : ""}` : "", other ? `${other} other line${other > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
  const l = [hid ? `${hid} hidden` : "", gaps.length ? `Not checked: ${gaps.join(" · ")}` : ""].filter(Boolean).join(" · ");
  return l ? `⚠️ ${l}` : "";
}
function buildRoute(ctx) {
  const w = new ListWidget();
  const g = new LinearGradient(); g.colors = [R.bg1, R.bg2]; g.locations = [0, 1];
  w.backgroundGradient = g;
  w.setPadding(12, 12, 14, 12);   // bottom 14: the bottom line as far from the edge as in Perf, NOTAM, Large
  w.refreshAfterDate = new Date(Date.now() + ROUTE_REFRESH_MINUTES * 60000);
  w.url = `https://aviationweather.gov/gfa/`;
  const P = ROUTE_PARAM;
  // Header: route, altitude, departure, time en route
  const h = w.addStack(); h.centerAlignContent();
  rtxt(h, `✈️ ${P.codes.map(disp).join(" → ")}`, 14, "bold", R.white);   // an icon like the other large widgets (owner, 17 Dec 2026)
  const altTxt = P.fl && !ctx.prof.capped ? `FL${Math.round(P.alt / 100)}` : `${ftText(ctx.prof.top)} ft`;
  rtxt(h, `  ${altTxt}${P.ifr ? " IFR" : ""}${P.altAssumed ? " (assumed)" : ctx.prof.capped ? " (peak: short route)" : ""} · ${Math.round(ctx.D)} nm `, 11, "", P.altAssumed || ctx.prof.capped ? R.warn : R.label);
  h.addSpacer();
  // No ETE when part of the route can't be flown against the wind (never a made-up time)
  // Times that didn't settle between passes are marked approximate (~)
  rtxt(h, ctx.wstat && ctx.wstat.noProgress ? "ETE ?" : `ETE ${ctx.approx ? "~" : ""}${hm(ctx.eteMin)}${ctx.wstat && ctx.wstat.noWind ? "*" : ""}`, 11, "semi", ctx.wstat && (ctx.wstat.noProgress || ctx.wstat.noWind) || ctx.approx ? R.warn : R.text);
  w.addSpacer(2);
  const img = drawRoute(ctx);
  const ss = typeof Device !== "undefined" && Device.screenSize ? Device.screenSize() : null;
  const pad = typeof Device !== "undefined" && Device.isPad && Device.isPad();
  const iw = chartWidth(ss ? ss.width : 390, ss ? ss.height : 844, pad);
  const wi = w.addImage(img);
  wi.imageSize = new Size(iw, (iw * CH) / CW);
  w.addSpacer(3);
  // The lines under the chart compete for a fixed space (about 8 rows on a phone; "Not checked"
  // takes 2 when shown). Each gets a priority; the most important are shown, in this order on
  // screen, and what didn't fit is counted ("+N hazards", "N other lines hidden"), so a critical
  // warning (AFM limits, fuel, below-terrain, no ETE) is never pushed out by lower-priority lines.
  const items = [];   // { pri, hz?, draw(extra) }
  // Each line counts as one row. Three (fuel, AFM limits, the cruising-altitude rule) are drawn with
  // up to two lines and still count as one: ROUTE_ROWS leaves about a row of slack for that on a
  // phone, and counting them as two hid the altitude-rule warning on ordinary routes (tried in the
  // review of #155, not kept).
  const add = (pri, draw, hz = false, len = 0, terr = false, l = {}) => items.push({ pri, draw, hz, len, terr, rank: l.rank, unlabelled: l.unlabelled });
  const add2 = (pri, text, color) => add(pri, () => rtxt(w, text, 10, "semi", color, 2));
  // Winds and temperatures at cruise
  // At cruise; a route too short to level off: around its peak
  const hasCruise = ctx.fine.some((p) => p.phase === "cruise");
  const cr = ctx.fine.filter((p) => (hasCruise ? p.phase === "cruise" : p.alt >= ctx.prof.top - 500) && p.hw !== null);
  if (cr.length) {
    // Temperatures: only those known (an unknown one is never 0 °C)
    const ts = cr.map((p) => p.oat).filter((v) => v !== null && Number.isFinite(v));
    const avg = cr.reduce((s, p) => s + p.hw, 0) / cr.length, max = Math.max(...cr.map((p) => p.hw)), minT = ts.length ? Math.min(...ts) : null, maxT = ts.length ? Math.max(...ts) : null;
    const fz = ctx.frz.filter((f) => f.ft !== null).map((f) => f.ft);
    add(90, () => rtxt(w, `${P.fl && !ctx.prof.capped ? `FL${Math.round(P.alt / 100)}` : ftText(ctx.prof.top)}: ${avg >= 0 ? "HW" : "TW"} ${Math.abs(Math.round(avg))} kt avg${max >= 5 && max - avg >= 5 ? `, HW max ${Math.round(max)}` : ""} · OAT ${minT === null ? "?" : `${Math.round(minT)}/${Math.round(maxT)}°C`}${fz.length ? ` · 0°C ${ftText(Math.min(...fz))}–${ftText(Math.max(...fz))}` : ""}`,
      10, "semi", max >= 30 ? R.warn : R.text));
  } else add(90, () => rtxt(w, "Winds aloft unavailable: ETE without wind", 10, "semi", R.warn));
  const ws = ctx.wstat;
  if (ws && ws.noProgress) add(98, () => rtxt(w, `⚠️ Wind at or above airspeed on ${Math.round((ws.noProgress / ws.segs) * 100)}% of the route: no ETE`, 10, "semi", R.warn));
  else if (ws && ws.noWind && ctx.model) add(70, () => rtxt(w, `* No model winds on ${Math.round((ws.noWind / ws.segs) * 100)}% of the route: no-wind time used there`, 9, "", R.warn));
  else if (ws && ws.slow) add(85, () => rtxt(w, `⚠️ Ground speed under ${FP_SLOW_KT} kt on ${Math.max(1, Math.round((ws.slow / ws.segs) * 100))}% of the route`, 10, "semi", R.warn));
  // Fuel (AFM climb and cruise, descent estimate; from the same profile as the times). Owner's
  // choice: the total only; what's left, and warnings, only when they say something. Without FUEL,
  // compared with full tanks (said). The reserve is the personal one chosen (RES, 45 min default),
  // at the chosen power's flow: not a finding of 14 CFR 91.151/91.167 fuel compliance (alternate,
  // conditions and actual fuel aren't known here).
  const fu = ctx.fuel, cf = ctx.cruiseFlags || {};
  // AFM cruise table: gray cells or outside the table are said, never shown as sure numbers
  const afmNote = cf.gray ? " · AFM: may not be achievable (hot)" : cf.tempOut ? " · temp outside AFM table" : cf.altOut ? " · alt outside AFM table" : "";
  const pw = `${P.power}% (${fu ? fu.gph : CRUISE[P.power].gph} gph)`;
  if (fu && fu.assumedFull) add2(95, `⛽ ~${Math.ceil(fu.total)} gal${fu.est ? "*" : ""} at ${pw}` +
    (fu.short ? ` · MORE THAN ${USABLE_GAL} USABLE` : fu.underRes ? ` · under ${fu.resMin} min reserve even from full tanks` : "") + afmNote,
    fu.short ? R.red : fu.underRes || afmNote ? R.warn : R.text);
  else if (fu) add2(95, `⛽ ~${Math.ceil(fu.total)} of ${fu.start} gal${fu.est ? "*" : ""} at ${pw} · lands ~${Math.max(0, Math.floor(fu.land))}` +
    (fu.short ? " · NOT ENOUGH FUEL" : fu.underRes ? ` · under ${fu.resMin} min reserve` : "") + afmNote,
    fu.short ? R.red : fu.underRes || afmNote ? R.warn : R.text);
  else add(95, () => rtxt(w, "⛽ Fuel: can't compute (wind ≥ airspeed in part)", 10, "semi", R.warn));
  // AFM limitations (Section 2)
  if (ctx.limits && ctx.limits.length) add2(100, `⚠️ ${ctx.limits.join(" · ")}`, R.red);
  // Cruising altitude rule (VFR 91.159 / IFR 91.179): only when the altitude doesn't fit the direction, or can't be judged
  if (ctx.vfr && ctx.vfr.text) add2(60, `⚠️ ${ctx.vfr.text}`, R.warn);
  // Oxygen (14 CFR 91.211), by cabin pressure altitude (= pressure altitude here: unpressurized).
  // Crew must USE oxygen; above 15,000 each occupant must be PROVIDED with it. Minutes compared
  // unrounded; shown rounded up when over 30.
  const ol = o2Line(ctx.o2, clockText);
  if (ol) add(ol.pri, () => rtxt(w, ol.text, 10, "semi", ol.warn ? R.warn : R.text, 2));
  // Best altitude from the model's winds
  // Wind-only time comparison (not a recommendation); what the faster altitude passes through
  const b = ctx.best;
  if (b && b.skipped) add(35, () => rtxt(w, `⏱ Altitude comparison skipped: ${b.skipped}`, 10, "", R.label));
  else if (b && b.none) add(40, () => rtxt(w, `⏱ Wind only: ${ftText(b.lo)}–${ftText(b.hi)} not compared: ${b.none}`, 10, "", R.warn));
  else if (b) {
    const save = Math.round(b.mine.min - b.fast.min);
    const notes = [...b.fast.hz, ...(b.fast.ice ? [`model icing est. ${b.fast.ice} nm`] : []), ...(b.fast.o2.a14.min > 0 ? ["O2 required"] : b.fast.o2.a125.min > 30 ? ["crew O2 >30 min"] : b.fast.o2.a125.min > 0 ? ["O2 if >30 min"] : [])];
    // "Nothing found there" only when the advisories and the icing estimate covered it all
    // Incomplete coverage is said beside what was found too (ROUTE-005, Dec 2026: only the advisory was),
    // and first, so it is never the part cut off; that line may take two
    const full = b.hzComplete && !b.fast.incomplete;
    const found = notes.length ? ` · ${full ? "" : "coverage incomplete there · "}${notes.join(", ")}` : full ? " · no advisories or icing est. found there" : " · advisory/icing coverage incomplete there";
    if (save >= 3) add(40, () => rtxt(w, `⏱ Wind only: ${ftText(b.fast.alt)} ft ${save} min faster${found}`, 10, "semi", b.fast.hz.length || b.fast.ice > b.mine.ice || !full ? R.warn : R.text, notes.length && !full ? 2 : 1));
    else add(35, () => rtxt(w, `⏱ Wind only: no altitude ${ftText(b.lo)}–${ftText(b.hi)} saves 3 min or more`, 10, "", R.label));
  }
  // Hazards, worst first: below/near terrain (92), at your altitude (80), elsewhere (45)
  const lines = hazardLines(ctx);
  if (!lines.length) add(50, () => rtxt(w, ctx.gaps && ctx.gaps.length ? "Nothing found in the sources that loaded (see Not checked): not an all-clear"
    : "None found: G-AIRMETs, SIGMETs, CWAs, PIREPs, model icing est. Not an all-clear.", 10, "", R.label));
  // Terrain and descent lines (rank 50+): a size larger, so they stand out from the rest (owner,
  // 13 Dec 2026, option B)
  lines.forEach((l) => add(l.rank >= 50 ? 92 : l.sev === "warn" ? HZ_PRI : 45, (more, rows) => rtxt(w, withHidden(l.text, more), l.rank >= 50 ? 11 : 10, "semi", l.sev === "warn" ? R.warn : R.text, rows || 1), true, [...l.text].length, l.rank >= 50, l));
  // Source problems (saved copies, missing sources, a provider's limit) get their own line above the
  // data credit (owner, 13 Dec 2026, option B), so the row budget leaves room for it
  const iemNote = IEM_LIMIT ? `⚠️ Mesonet busy (too many requests): LAMP/MOS asked again after ${clockText(IEM_LIMIT.until)}. ` : "";
  const omNote = OM_LIMIT ? `⚠️ Open-Meteo limit reached${omKind(OM_LIMIT.reason) ? ` (${omKind(OM_LIMIT.reason)})` : ""}: asked again after ${clockText(OM_LIMIT.until)}. ` : "";
  const srcNote = sourceNote(SOURCES, SOURCE_AGE, SOURCE_WHY);
  const problems = `${omNote}${iemNote}${srcNote}`.trim();
  // Fit: the highest priorities first (the order lines were added breaks ties), drawn in screen order
  const budget = (gaps) => rowBudget(gaps, problems);
  const { shown, gapsShown, hz: hidHz, other: hidOther, lastHz, onHz } = placeLines(items, !!(ctx.gaps && ctx.gaps.length), budget);
  // A long hazard line may take a second row while rows are free (owner, 19 Dec 2026: a long PIREP
  // line was shrunk to fit one row and still cut off, with three rows empty under it). Rows are
  // free only when every line is shown; each second row comes out of what is left of the budget.
  const vis = items.filter((x) => shown.has(x));
  const rows = rowsFor2(vis, hidHz + hidOther ? 0 : budget(gapsShown) - vis.length);
  vis.forEach((x, i) => x.draw(x === lastHz ? onHz : 0, rows[i]));
  // What wasn't checked comes straight under the lines it qualifies (review of #155; owner, 20 Dec
  // 2026: it had sat at the bottom, a blank band away from "Nothing found in the sources that
  // loaded"). Its two rows are still set aside in the budget, so hazards never push it out; the
  // source problems and the advisory stay at the bottom.
  const bottom = bottomLine(hidHz - onHz, hidOther, ctx.gaps || []);
  if (bottom) rtxt(w, bottom, 9, "semi", R.warn, 2);
  w.addSpacer();
  // The performance assumptions, always said: AFM cruise table weight (the descent estimate isn't
  // named here any more: owner, 17 Dec 2026), and the
  // pressure altitude when no altimeter setting was found. Open-Meteo and Mesonet limits, and sources
  // that didn't load or came from an old saved copy, are said in amber (above). The source list and
  // the reuse explanation (saved copies used while still current) were dropped (owner, 16 Dec 2026)
  if (problems) rtxt(w, problems, 9, "semi", R.warn, 2);
  // "Not a briefing" first, so it's never the part cut off. Centered, 9 pt grey, like the other large
  // widgets' bottom lines (owner, 16 Dec 2026)
  w.addSpacer(4);   // the same distance from the bottom edge in the four large widgets (14 pt) and 4 pt clear of the line above (owner, 21 Dec 2026)
  const adv = w.addStack();
  adv.addSpacer();
  const at = rtxt(adv, `Not a briefing · ${zone()} · SR22T AFM est. (ice-free, cruise 3,400 lb${ctx.paSrc ? "" : ", PA≈alt"})`, 9, "", R.label, 2);
  at.centerAlignText();
  adv.addSpacer();
  return w;
}

function routeError(msg) {
  const w = new ListWidget();
  w.backgroundColor = R.bg1;
  rtxt(w, "✈️ TDW Route", 13, "bold", R.label);
  w.addSpacer(8);
  rtxt(w, `⚠️ ${msg}`, 12, "", R.warn, 4);
  w.addSpacer();
  rtxt(w, "Parameter: FROM [VIA ...] TO ALTITUDE [time] [IFR] [55%/65%/85%] [FUEL80] [RES60], e.g. \"T82 MTJ 14000\", \"TDW CDS SNL 9500\" or \"TDW SNL 9000 IFR 65% FUEL70\"", 9, "", R.label, 3);
  rtxt(w, "Advisory only · Get a full briefing", 9, "", R.faint);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60000);
  return w;
}

// Footer warning for sources that weren't live: "" when all were. A source can be split by area
// (several MOS or TAF requests): partly saved copy, partly missing, said once.
// "reused" (a recent saved guidance run or airport position, by design) isn't a warning; the data
// credit says guidance runs are reused. ages: name -> ms; the oldest saved copy is said.
// why: name -> the reason a download failed (said after the source that didn't load, when known)
function sourceNote(sources, ages = {}, why = {}) {
  const src = Object.entries(sources).filter(([, v]) => v !== "live" && v !== "reused");
  const NAMES = { stations: "METAR/TAF", cwa: "CWA", pirep: "PIREP", gairmet: "G-AIRMET", sigmet: "SIGMET", metar: "METAR", taf: "TAF", terrain: "terrain", model: "model", lamp: "LAMP", mos: "GFS MOS", nws: "NWS" };
  const grp = (st) => [...new Set(src.filter(([, v]) => v === st).map(([k]) => NAMES[k.replace(/-.*$/, "")] || k))];
  const cached = grp("cached"), failed = grp("failed"), both = cached.filter((n) => failed.includes(n)), time = grp("time").filter((n) => !failed.includes(n));
  const onlyC = cached.filter((n) => !both.includes(n));
  // Each source that didn't load, with why when known: "model (timed out)"
  const whyOf = (n) => [...new Set(src.filter(([k, v]) => v === "failed" && (NAMES[k.replace(/-.*$/, "")] || k) === n).map(([k]) => why[k]).filter(Boolean))].join(", ");
  // "part of the strip" beside METAR and TAF, the sources it is about (it had come after the last source
  // listed: "METAR (timed out), PIREP (part of the strip)"); said once when both failed the same way
  const failedOnly = failed.filter((n) => !both.includes(n)), strip = failedOnly.filter((n) => n === "TAF" || n === "METAR");
  const oneStrip = strip.length > 1 && strip.every((n) => whyOf(n) === whyOf(strip[0]));
  const onlyF = failedOnly.filter((n) => !(oneStrip && n === strip[1])).map((n) => {
    const notes = [whyOf(n), strip.includes(n) ? "part of the strip" : ""].filter(Boolean).join(", ");
    return `${oneStrip && n === strip[0] ? strip.join(", ") : n}${notes ? ` (${notes})` : ""}`;
  });
  const oldest = Math.max(0, ...src.filter(([, v]) => v === "cached").map(([k]) => Number(ages[k]) || 0));
  const ageTxt = oldest >= 3600000 ? ` (up to ${Math.round(oldest / 3600000)} h old)` : oldest >= 60000 ? ` (up to ${Math.round(oldest / 60000)} min old)` : "";
  return src.length ? `⚠️ ${[onlyC.length ? `saved copy${ageTxt}: ${onlyC.join(", ")}` : "",
    both.length ? `${both.join(", ")}: part saved copy, part didn't load` : "",
    onlyF.length ? `didn't load: ${onlyF.join(", ")}` : "", time.length ? `out of time: ${time.join(", ")} (part of the strip)` : ""].filter(Boolean).join(" · ")}. ` : "";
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
  if (ROUTE_PARAM.err) throw Object.assign(new Error(`Parameter: ${ROUTE_PARAM.err}`), { user: true });
  NET_OK = () => remainingS() > 4;
  NET_TIMEOUT = () => Math.max(2, Math.min(10, remainingS() - 2));
  const P = ROUTE_PARAM;
  // #62 saved the complete LAMP/MOS files (~3 MB each): removed
  try { const fm0 = FileManager.local(); for (const n of ["lamp", "mos"]) { const p0 = cachePath(n); if (fm0.fileExists(p0)) fm0.remove(p0); } } catch (e) { /* next time */ }
  // Saved per-hazard G-AIRMET copies from before 2 requests replaced 10 (Dec 2026): removed
  try { const fm0 = FileManager.local(); for (const h of ["ice", "turb-hi", "turb-lo", "ifr", "mtn_obs"]) for (const f of ["", "-f3", "-f6", "-f9", "-f12"]) { const p0 = cachePath(`gairmet-${h}${f}`); if (fm0.fileExists(p0)) fm0.remove(p0); } } catch (e) { /* next time */ }
  const aps = await withTimeout(Promise.all(P.codes.map((c) => airportInfo(c).catch(() => null))), Math.max(1, remainingS() - 16)).catch(() => P.codes.map(() => null));
  timeStep("airports");
  const missing = P.codes.filter((c, i) => !aps[i]).map(disp);
  const amb = P.codes.filter((c, i) => !aps[i]).map((c) => [c, OFFLINE_AMBIGUOUS[c] || OFFLINE_AMBIGUOUS[shortId(c)]]).find((x) => x[1]);
  // Only when the airport feed answered without it (not when it couldn't be reached)
  const notFoundHint = P.codes.filter((c, i) => !aps[i] && SOURCE_WHY[`apt-${c}`] === "incomplete answer").map((c) => codeHint(ROUTE_TOKENS, c)).find(Boolean) || "";
  if (missing.length) throw Object.assign(new Error(amb ? `${disp(amb[0])}: code used by several airports in the airport data (${amb[1].slice(0, 3).join(", ")}): use the ICAO or FAA code`
    : `Couldn't find ${missing.join(", ")} (check the code; offline data from the Airport Directory script helps)${notFoundHint}`), { user: true });
  const A = aps[0], B = aps[aps.length - 1];
  // Legs between the airports (a straight line when there are no waypoints); s = nm from the start
  const legs = [];
  let D = 0;
  for (let i = 0; i + 1 < aps.length; i++) { const d = distNm(aps[i], aps[i + 1]); legs.push({ a: aps[i], b: aps[i + 1], d, s0: D }); D += d; }
  const pointAt = (s) => { const L = legs.find((l) => s <= l.s0 + l.d) || legs[legs.length - 1]; return gcPoint(L.a, L.b, L.d ? Math.min(1, Math.max(0, (s - L.s0) / L.d)) : 0); };
  const apS = aps.map((ap, k) => (k === 0 ? 0 : k === aps.length - 1 ? D : legs[k].s0));
  if (D < 5) throw Object.assign(new Error("The airports are less than 5 nm apart"), { user: true });
  if (D > MAX_ROUTE_NM) throw Object.assign(new Error(`Route is ${Math.round(D)} nm: over ${MAX_ROUTE_NM} nm isn't drawn`), { user: true });
  // Field elevations: from the airport data, else the ground elevation there; never assumed sea level
  // No published elevation: the terrain model's at that spot, marked as an estimate (said)
  for (const ap of [A, B]) if (num(ap.elevFt) === null) { ap.elevFt = await groundElevFt(ap.lat, ap.lon); ap.elevEst = num(ap.elevFt) !== null; }
  const noElev = [A, B].filter((ap) => num(ap.elevFt) === null).map((ap) => disp(ap.id));
  if (noElev.length) throw Object.assign(new Error(`No field elevation for ${noElev.join(" or ")} (try again with a connection, or run the Airport Directory script)`), { user: true });
  const e0 = num(A.elevFt), e1 = num(B.elevFt);
  if (!P.fl && P.alt < Math.max(e0, e1) + 500) throw Object.assign(new Error(`Altitude ${ftText(P.alt)} ft is less than 500 ft above ${e0 >= e1 ? disp(A.id) : disp(B.id)} (${ftText(Math.max(e0, e1))} ft)`), { user: true });
  // Points along the route (passing times and altitudes come from the flight profile)
  const mk = (n) => Array.from({ length: n }, (_, i) => { const s = (i / (n - 1)) * D; return { ...pointAt(s), s }; });
  const fineN = Math.min(400, Math.max(FINE_POINTS, Math.ceil(D / FINE_SPACING_NM) + 1));
  const modelN = Math.min(MODEL_MAX_POINTS, Math.max(MODEL_POINTS, Math.ceil(D / MODEL_SPACING_NM) + 1));
  const fine = mk(fineN), mpts = mk(modelN);
  const crs = fine.map((p, i) => course(i < fine.length - 1 ? p : fine[i - 1], i < fine.length - 1 ? fine[i + 1] : p));
  const crsAt = (s) => crs[Math.min(fine.length - 1, Math.max(0, Math.round((s / D) * (fine.length - 1))))];
  // Pressure altitude = indicated + paOff, from an altimeter setting once the METARs are in (until
  // then, and when none is found: 0, i.e. PA taken as the altitude, and said)
  let paOff = 0, paSrc = null;
  const perf = sr22tPerf(P.power);
  const topInd = () => (P.fl ? P.alt - paOff : P.alt);    // a flight level is a pressure altitude
  let floor = null;                                       // descent floor along the route (set once the terrain is in)
  const fly = (top, env) => flyProfile({ D, e0, e1, top, paOff, depMs: P.depMs, crsAt, guessKt: 160, floor }, perf, env);
  const profileError = (pr) => Object.assign(new Error(pr.why === "descent" ? `Route too short to descend to ${disp(B.id)} at ${DESCENT_FPM} fpm (planning estimate): no profile`
    : pr.why === "climb" ? `Can't climb to ${disp(B.id)}'s elevation within the route (AFM cruise climb): no profile`
    : pr.why === "too long" ? `Flight time over ${FP_MAX_HOURS} h: no profile` : "Flight profile check failed: not drawn"), { user: true });
  const wstat = { segs: 0, noWind: 0, noProgress: 0, slow: 0 };
  const syncTimes = () => mpts.forEach((p) => { const f = fine.reduce((a, b) => (Math.abs(b.s - p.s) < Math.abs(a.s - p.s) ? b : a)); p.ms = f.ms; });
  const applyProfile = (pr) => {
    fine.forEach((p) => { p.alt = pr.altAt(p.s); p.ms = pr.msAt(p.s); p.phase = pr.phaseAt(p.s); p.pa = p.alt + paOff; });
    syncTimes();
    Object.assign(wstat, { segs: pr.stats.steps, noWind: pr.stats.noWind, noProgress: pr.stats.impossible, slow: pr.stats.slow });
  };
  // First: still air, standard temperature (for which forecast hours to fetch)
  let prof = fly(topInd(), () => null);
  if (!prof.ok) throw profileError(prof);
  applyProfile(prof);
  // Cache key: the codes and their positions, so a moved or corrected airport never reuses saved
  // terrain, model or advisory data for the old position
  const key = `${P.codes.join("-")}@${aps.map((a) => `${a.lat.toFixed(4)},${a.lon.toFixed(4)}`).join(";")}`;
  // Terrain corridor: at every sideEvery-th point, a sample TERRAIN_CORRIDOR_NM each side of the line
  // (local flat-earth offset, fine at 2 nm)
  const sideEvery = Math.max(1, Math.ceil((2 * fineN) / TERRAIN_SIDE_MAX));
  const sideIdx = fine.map((_, i) => i).filter((i) => i % sideEvery === 0 || i === fineN - 1);
  const side = sideIdx.flatMap((i) => [-90, 90].map((turn) => {
    const b = (crs[i] + turn) * (Math.PI / 180), d = TERRAIN_CORRIDOR_NM / 60;
    return { lat: fine[i].lat + d * Math.cos(b), lon: fine[i].lon + (d * Math.sin(b)) / Math.cos(fine[i].lat * (Math.PI / 180)) };
  }));
  // Forecast hours: the still-air time plus 60% (a strong headwind) and 3 h
  const hours = Math.max(2, Math.ceil(((prof.arrMs - Date.now()) / 3600000) * 1.6) + 3);
  // Everything at once, each part on its own (one failing never stops the others)
  const part = (p, name) => withTimeout(p, Math.max(1, remainingS() - 3)).catch((e) => { console.log(`${name}: ${e}`); SOURCES[name] = SOURCES[name] || "failed"; return null; });
  // LAMP and GFS MOS for the airports you named that report weather start as soon as the reports
  // are in (the stations along the way are chosen later)
  // Weather stations in the corridor, spread along the route; departure and destination always.
  // Picked as soon as the station list is in (only the route's shape is needed), so their LAMP, MOS
  // and NWS requests start then, alongside the model and terrain (owner, 12 Dec 2026)
  // The same station answer always gives the same picks: worked out once and reused (review of #125,
  // Dec 2026: early guidance requests and the strip had each worked them out)
  let PICKED = null;
  const pickStations = (sta) => {
    if (PICKED && PICKED.sta === sta) return PICKED.list.map((x) => ({ ...x }));
    const list = pickStations1(sta);
    PICKED = { sta, list };
    return list.map((x) => ({ ...x }));
  };
  const pickStations1 = (sta) => {
    const byId = {};
    for (const m of sta.metars) if (m && /^[A-Z0-9]{3,4}$/.test(String(m.icaoId || "")) && posOk(m.lat, m.lon) && usableAge(m, OBS_MAX_AGE_MINUTES)) {
      const o = byId[m.icaoId] = byId[m.icaoId] || { id: m.icaoId, lat: num(m.lat), lon: num(m.lon) };
      if (!o.m || reportAgeMin(m) < reportAgeMin(o.m)) o.m = m;
    }
    for (const t of sta.tafs) if (t && /^[A-Z0-9]{3,4}$/.test(String(t.icaoId || "")) && posOk(t.lat, t.lon)) {
      const c = cleanGroups(t);
      if (!tafUsable(c)) continue;
      const o = byId[t.icaoId] = byId[t.icaoId] || { id: t.icaoId, lat: num(t.lat), lon: num(t.lon) };
      // An issue time that can't be read, or is in the future, can't say which TAF is newest: not used (N/A)
      if (!Number.isFinite(issuedAt(c))) { o.tafBad = true; continue; }
      o.tafs = [...(o.tafs || []), c].sort((x, y) => issuedAt(y) - issuedAt(x));   // newest first
      o.taf = o.tafs[0];
    }
    const cand = Object.values(byId).map((o) => {
      let best = Infinity, s = 0;
      for (const p of fine) { const d = distNm(o, p); if (d < best) { best = d; s = p.s; } }
      return { ...o, d: best, s };
    }).filter((o) => o.d <= CORRIDOR_NM);
    // The airport's own weather only when the ID matches; another station nearby is a named stand-in
    const isEnd = (o, ap) => ownStation(o.id, ap.id);
    // An airport with no weather of its own (e.g. TDW): the nearest one with a TAF or METAR within
    // 15 nm stands in for it (as the other TDW widgets use AMA for TDW), and is named in the strip
    const stand = (ap) => cand.filter((o) => (o.taf || o.m) && distNm(o, ap) <= 15).sort((x, y) => distNm(x, ap) - distNm(y, ap))[0];
    // The airports you name (both ends and any waypoints) are always in the strip
    const ends = aps.map((ap) => { const own = cand.find((o) => isEnd(o, ap)); if (own) return own; const sb = stand(ap); return sb ? { ...sb, via: sb.id } : null; });
    const bins = Math.max(3, MAX_STATIONS - aps.length), picked = [];
    const nearFixed = (o) => apS.some((s0, k) => k && k < aps.length - 1 && Math.abs(o.s - s0) < D / (bins + 1) / 2);
    for (let b = 0; b < bins; b++) {
      const lo = (D * (b + 0.5)) / (bins + 1), hi = (D * (b + 1.5)) / (bins + 1);
      const inBin = cand.filter((o) => o.s >= lo && o.s < hi && !ends.includes(o) && !nearFixed(o) && (o.taf || o.m));
      inBin.sort((x, y) => (y.taf ? 1 : 0) - (x.taf ? 1 : 0) || x.d - y.d);
      if (inBin[0]) picked.push(inBin[0]);
    }
    const pk = picked.filter((o) => !ends.some((e) => e && e.id === o.id));     // a stand-in isn't listed twice
    const fixed = aps.map((ap, k) => {
      const e = ends[k], flag = { s: apS[k], end: k === 0 || k === aps.length - 1, wp: k > 0 && k < aps.length - 1 };
      return e ? { ...e, id: e.via ? ap.id : e.id, ...flag } : { id: ap.id, none: true, ...flag };
    });
    return [...fixed, ...pk].sort((x, y) => x.s - y.s);
  };
  // PIREPs: searched around up to 6 reporting stations spread along the route
  const pirCenters = (sta) => {
    const nPir = Math.min(6, Math.max(1, Math.ceil(D / 200)));
    const pool = sta ? sta.metars.filter((m) => m && /^[A-Z0-9]{3,4}$/.test(String(m.icaoId || "")) && posOk(m.lat, m.lon)).map((m) => ({ id: m.icaoId, lat: num(m.lat), lon: num(m.lon) })) : [];
    if (!pool.length) aps.forEach((a) => pool.push({ id: a.id, lat: a.lat, lon: a.lon }));
    return Array.from({ length: nPir }, (_, k) => {
      const c = pointAt(((k + 0.5) * D) / nPir);
      const near = pool.reduce((a, b) => (distNm(b, c) < distNm(a, c) ? b : a));
      return { id: near.id, r: Math.ceil((D / nPir / 2 + CORRIDOR_NM + distNm(near, c)) * 1.2 + 10) };
    });
  };
  let PIR_EARLY = null;   // PIREPs asked for as soon as the stations are in (before LAMP/MOS/NWS)
  const staP = loadStations(fine, key, aps.map((a) => a.id));
  // Guidance for the picked stations started now: LAMP and GFS MOS (one Mesonet request per model for
  // the stations asked for together: see loadMos), and the NWS grids; used later (asked once per run)
  staP.then((sta) => {
    if (!sta || RUN_DONE) return;
    try { PIR_EARLY = loadPireps(pirCenters(sta), key, fine); PIR_EARLY.catch(() => null); } catch (e) { console.log(`pirep: ${e}`); }
    let early = [];
    try { early = pickStations(sta).filter((st) => !st.none); } catch (e) { console.log(`stations: ${e}`); return; }
    // LAMP and GFS MOS for every strip station (owner, 16 Dec 2026: "we need all the LAMP and MOS data";
    // until then the named airports only). They go in one Mesonet API request per model (up to
    // IEM_BATCH_MAX = 6 stations each, the Mesonet's limit: a full strip of 10 is two requests per model).
    for (const model of ["LAV", "GFS"]) early.forEach((st) => loadMos(model, st.via || st.id).catch(() => null));
    early.filter((st) => posOk(st.lat, st.lon)).slice(0, 2).forEach((st) => loadNws(st).catch(() => null));
  }).catch(() => null);
  staP.then((sta) => {
    const has = (id) => sta && Array.isArray(sta.metars) && sta.metars.some((m) => m && m.icaoId === id);
    for (const model of ["LAV", "GFS"]) aps.forEach((a) => { if (has(a.id)) loadMos(model, a.id).catch(() => null); });
  }).catch(() => null);
  timeStep("setup");
  // The model asks Open-Meteo first, then the route-line terrain, then the side samples: the order
  // they reserve the per-minute budget in (see omReserve), so the side samples wait first
  const modelP = part(loadModel(mpts, Math.min(48, hours), `${key}-${modelN}-${Math.floor(P.depMs / 3600000)}`), "model");
  const [terrain0, sideAll, model, gair, sigs, sta, cwas] = await Promise.all([
    part(loadTerrain(fine, `${key}-${fineN}`), "terrain"),
    // Corridor samples on their own: failing, they're only counted as unknown (said), never the route line
    withTimeout(loadTerrain(side, `${key}-${fineN}-c${TERRAIN_CORRIDOR_NM}x${sideEvery}`, "terrain-side"), Math.max(1, remainingS() - 3))
      .catch((e) => { console.log(`terrain-side: ${e}`); return null; }),
    modelP,
    part(loadGairmets(key, fine, fine[fine.length - 1].ms + 20 * 60000), "gairmet"),
    part(loadSigmets(), "sigmet"),
    part(staP, "stations"),
    part(loadCwas(), "cwa"),
  ]);
  timeStep("terrain+model+advisories");
  const terrain = terrain0;                                         // the centerline
  // The profile again with the model's winds and temperatures (every phase), from the altimeter
  // setting of the departure's METAR (or the nearest within 25 nm), else the destination's
  // Terrain at a distance along the route (null = unknown): model levels under it aren't air
  const fineIdx = (s) => Math.min(fine.length - 1, Math.max(0, Math.round((s / D) * (fine.length - 1))));
  const groundAt = (s) => (terrain && terrain[fineIdx(s)] !== null && terrain[fineIdx(s)] !== undefined ? terrain[fineIdx(s)] : null);
  mpts.forEach((p) => { p.ground = groundAt(p.s); });
  const am = sta ? altimFor(sta.metars, A) || altimFor(sta.metars, B) : null;
  if (am) { paOff = paOffsetFt(am.hpa); paSrc = am.id; }
  // Terrain: unknown points stay unknown (counted); for drawing only, the nearest known value
  // The corridor's highest sample near each point (centerline, and the side samples within one
  // sampling step); centerline unknown: unknown (never 0). terrain = the centerline (drawn).
  const sideVals = terrain ? sideAll || side.map(() => null) : null;   // unknown sides counted
  // Worked out once for every point (review of #125, Dec 2026: it had been worked out twice, each time
  // scanning every side sample), and used for both the descent floor and the points' groundMax
  const corrMax = fine.map((_, i) => {
    if (!terrain || terrain[i] === null) return null;
    let m = terrain[i];
    sideIdx.forEach((j, k) => { if (Math.abs(j - i) <= sideEvery && sideVals) for (const v of [sideVals[2 * k], sideVals[2 * k + 1]]) if (v !== null && v !== undefined) m = Math.max(m, v); });
    return m;
  });
  const corridorMax = (i) => corrMax[i];
  const env = model ? (s, ms, ind) => { const m = wxAt(model, mpts, s, ms, ind, groundAt(s)); return m ? { wind: m.wind, oat: m.t } : null; } : () => null;
  // Descent floor (owner, 10 Dec 2026): the descent stays at least DESCENT_CLEAR_FT above the corridor's
  // highest sample (as true altitude: colder than standard counted, from the model temperature
  // there) until past it, then descends up to DESCENT_MAX_FPM; not within END_ZONE_NM of the
  // destination (the approach), and none where the terrain is unknown
  // The altimeter station's elevation the cold correction measures from. Within END_ZONE_NM of an
  // airport: that airport's (its setting is right on the ground there; measured from the lower of the
  // two, a cold TDW -> TUL climb read "100 ft BELOW sampled terrain" on the runway; owner's iPhone,
  // 23 Dec 2026). Between them, or within it of both: the lower of the two (the larger correction).
  const stationAt = (sv) => {
    const nearA = sv < END_ZONE_NM, nearB = D - sv < END_ZONE_NM;
    return nearA && !nearB ? e0 : nearB && !nearA ? e1 : Math.min(e0, e1);
  };
  floor = fine.map((p, i) => {
    const gm = corridorMax(i);
    if (gm === null || D - p.s < END_ZONE_NM) return null;
    const want = gm + DESCENT_CLEAR_FT, e = env(p.s, P.depMs, want), oat = e ? e.oat : null;
    let ind = want;
    for (let k = 0; k < 3; k++) ind += want - coldTrueAltFt(ind, stationAt(p.s), oat, ind + paOff);
    return { s: p.s, ft: Math.ceil(ind) };
  }).filter(Boolean);
  prof = fly(topInd(), env);
  if (!prof.ok) throw profileError(prof);
  applyProfile(prof);
  const cruiseFlags = prof.stats.cruise;
  const corridorMissing = sideVals ? sideVals.filter((v) => v === null).length : 0;
  const terrMissing = terrain ? terrain.filter((v) => v === null).length : fine.length;
  fine.forEach((p, i) => {
    p.ground = terrain && terrain[i] !== null ? terrain[i] : null;
    p.groundMax = corridorMax(i);
    if (p.ground === null && terrain) { for (let k = 1; k < fine.length; k++) { const v = terrain[i - k] ?? terrain[i + k]; if (v !== undefined && v !== null) { p.groundNear = v; break; } } }
    const m = model ? wxAt(model, mpts, p.s, p.ms, p.alt, p.ground) : null;
    p.hw = m && m.wind ? headwind(m.wind, crs[i]) : null;
    p.oat = m ? m.t : null;
    p.frzFt = m ? m.frzFt : null;
    // Model icing estimate in every phase, close to the terrain too. Cloud or temperature unknown:
    // icing unknown there (counted and said), never "no icing".
    p.iceEst = !!(m && m.c !== null && m.t !== null && m.c >= ICE_CLOUD_PCT && m.t >= ICE_T_MIN_C && m.t <= ICE_T_MAX_C);
    p.iceUnknown = !m || m.c === null || m.t === null;
    p.noModel = !m;                                      // no model values here: not "no icing"
    p.modelPartial = !!(m && m.q.partial); p.modelEst = !!(m && m.q.est);
    p.multiFrz = !!(m && m.warmAloft);
  });
  const frz = mpts.map((p, j) => { const m = model ? modelAt(model, j, p.ms, 0, p.ground) : null; return { s: p.s, ft: m ? m.frzFt : null }; });
  // Advisory geometry for the route's points, worked out once and shared with every candidate altitude
  const hzGeo = hazardGeo(fine);
  const hazards = hazardsAlong(fine, gair, sigs, cwas, hzGeo);
  // Which advisory altitudes couldn't be read, as the feed gave them, in Scriptable's log (seen when
  // Route is run in the app), so a format the widget doesn't know yet can be found and added
  if (hazards.altBadWhat && hazards.altBadWhat.length) console.log(`Advisory altitudes unreadable (shown from SFC): ${hazards.altBadWhat.join(" | ")}`);
  // How far ahead the hazard products reach: G-AIRMET snapshots (every 3 h, about 12 h ahead; none
  // anywhere = assume 12 h), SIGMETs (only those in effect now are published: about 4 h)
  // (no G-AIRMETs anywhere for any hazard: nothing in effect, taken as covering their usual 12 h)
  // (no G-AIRMET snapshot times at all: coverage counted only to now, not assumed for 12 h)
  const gEnd = (gair && gair.end !== null ? gair.end : Date.now()) + 90 * 60000;
  const arrMs0 = fine[fine.length - 1].ms;
  const coverage = { gair: !!gair && !gair.partial, gairUnread: gair && Array.isArray(gair.unreadable) ? gair.unreadable : [], gairEnd: gEnd, gairShort: arrMs0 > gEnd, sig: !!sigs, sigShort: arrMs0 > Date.now() + 4 * 3600000, model: !!model,
    cwaShort: arrMs0 > Date.now() + 2 * 3600000,                // CWAs last up to 2 h: only those in effect now
    // Terrain compared without the cold correction: no temperature there (ROUTE-001: said, not guessed)
    terrNoTemp: fine.filter((p) => p.groundMax !== null && p.oat === null).length,
    terrMissing, wind: { ...wstat }, modelGap: model ? fine.filter((p) => p.noModel).length : 0,
    modelPartial: model ? fine.filter((p) => !p.noModel && p.modelPartial).length : 0, modelEst: model ? fine.filter((p) => !p.noModel && p.modelEst).length : 0,
    iceUnknownNm: model ? Math.round((fine.filter((p) => p.iceUnknown).length * D) / (fine.length - 1)) : null,
    // Terrain sampling actually done (the 400-point limit spreads long routes), side samples unknown,
    // and airport data that is estimated or old
    terrSpacing: D / (fineN - 1), corridorMissing,
    elevEst: [A, B].filter((a) => a.elevEst).map((a) => disp(a.id)),
    // FAA data goes by its cycle (PERF-012, Dec 2026), the rest by when it was downloaded
    apOld: aps.filter((a) => !/^FAA/.test(a.src || "") && Number.isFinite(a.updated) && Date.now() - a.updated > 365 * 86400000).map((a) => disp(a.id)),
    apFaaOld: aps.filter((a) => a.faaOld).map((a) => `${disp(a.id)} (${a.faaOld})`) };
  // Weather stations in the corridor (picked above as soon as the stations were in)
  const stations = [];
  if (sta) {
    const list = pickStations(sta);
    for (const st of list) {
      if (st.m) st.obs = obsOf({ ...st.m, _source: st.id });
      const f = fine.reduce((a, b) => (Math.abs(b.s - st.s) < Math.abs(a.s - st.s) ? b : a));
      st.cat = st.none ? { cat: "UNK" } : stationCat(st, f.ms);
      stations.push(st);
    }
    // A newer saved TAF used in the strip in place of an older download: said with the saved copies
    const kept = stations.map((st) => st.cat.savedAt).filter((v) => v !== undefined && v !== null);
    if (kept.length) { SOURCES["taf-newest"] = "cached"; SOURCE_AGE["taf-newest"] = Date.now() - Math.min(...kept); }
  }
  const pirP = part(PIR_EARLY || loadPireps(pirCenters(sta), key, fine), "pirep");
  // Guidance at each station's passing time; NWS grids fetched now that the stations are known
  // Two stations at a time (each NWS grid download is large; fewer at once keeps memory down)
  const guide = stations.map(() => ({ lamp: null, mos: null, nws: null }));
  // LAMP and MOS (a few KB each): all stations at once; NWS grids (large): two at a time
  // LAMP and MOS: the stations asked for together go in one request per model, one request at a time,
  // about a second apart (the Mesonet's limit: see loadMos); NWS grids (large): two at a time. Saved
  // results are reused (see loadMos), so later refreshes only ask for what's missing.
  const mosQ = [], nwsQ = [];
  stations.forEach((st, i) => {
    if (st.none) return;
    for (const [model, k] of [["LAV", "lamp"], ["GFS", "mos"]]) mosQ.push({ model, name: `${k}-${st.via || st.id}`, run: async () => {
      const x = await loadMos(model, st.via || st.id).catch(() => null);   // a stand-in airport's own guidance
      if (!RUN_DONE) guide[i][k] = x;
    } });
    if (posOk(st.lat, st.lon)) nwsQ.push({ name: `nws-${st.id}`, run: async () => { const x = await loadNws(st).catch(() => null); if (!RUN_DONE) guide[i].nws = x; } });   // a late answer never changes a finished widget
  });
  const nwsNames = nwsQ.map((q) => q.name);
  const worker = (q) => async () => { while (q.length && remainingS() > 3) await q.shift().run(); };
  // LAMP before GFS MOS (LAMP is the nearer-term guidance); started all at once, the stations join
  // one request per model and the shared limit above keeps it to one Mesonet request at a time
  const mosAll = [...mosQ.filter((q) => q.model === "LAV"), ...mosQ.filter((q) => q.model === "GFS")].map((q) => q.run());
  await withTimeout(Promise.all([...mosAll, worker(nwsQ)(), worker(nwsQ)()]), Math.max(1, remainingS() - 2)).catch(() => null);
  // Out of time before an answer came: said as not loaded (an empty cell isn't "nothing forecast")
  mosQ.forEach((q) => { if (!SOURCES[q.name]) SOURCES[q.name] = "time"; });   // no answer before the widget's time ran out
  // The same for NWS grids never started or not finished in time (review of #156: they had no status,
  // and an empty cell then read "none", as if the grid had been asked and had nothing then)
  nwsNames.forEach((n) => { if (!SOURCES[n]) SOURCES[n] = "time"; });
  timeStep("LAMP/MOS/NWS");
  const nwsData = guide.map((g) => g.nws);
  const pireps = await pirP;
  timeStep("PIREPs");
  coverage.cwa = !!cwas;
  const advisoryCovered = (ms) => advisoriesCover(coverage, ms, Date.now());
  // LAMP loaded but without a thunderstorm column: said, so no ⚡ isn't read as "no storms"
  const lampAll = guide.filter((g) => Array.isArray(g.lamp) && g.lamp.length);
  coverage.lampNoTs = lampAll.length > 0 && lampAll.every((g) => g.lamp.every((x) => x.nolp));
  coverage.lampTsBad = lampAll.some((g) => g.lamp.some((x) => x.lpBad));
  coverage.pirep = !!pireps && !pireps.partial;
  coverage.pirepUnread = !!pireps && pireps.unread;
  coverage.pirepUnreadHz = pireps ? pireps.unreadHz || 0 : 0;
  RUN_DONE = true;
  for (const k of ["lamp", "mos", "nws"]) if (stations.some((st) => !st.none) && guide.every((g) => g[k] === null) && !Object.keys(SOURCES).some((n) => n.startsWith(k + "-"))) SOURCES[k] = "failed";
  stations.forEach((st, i) => {
    const f = fine.reduce((a, b) => (Math.abs(b.s - st.s) < Math.abs(a.s - st.s) ? b : a));
    const li = seriesItem(guide[i].lamp, f.ms, 40), mc = seriesAt(guide[i].mos, f.ms, 100);
    const lc = li ? li.cat : null;
    st.guide = { metar: st.obs && st.obs.cat !== "UNK" ? { cat: st.obs.cat } : null, lamp: lc ? { cat: lc, lp: li.lp } : null, mos: mc ? { cat: mc } : null, nws: nwsCat(nwsData[i], f.ms) };
  });
  // Altitude comparison by the model's winds only (time en route; not a recommendation, and not a
  // terrain, altitude-rule or weather clearance). Candidates 2,000 ft apart (VFR altitudes for the
  // direction when it's clear, see altRuleCheck), from 2,000 ft
  // above the highest sampled terrain to 17,500. For each: time (wind triangle, every phase), model
  // icing estimate and the official advisories its profile passes through, and oxygen. Skipped when
  // the terrain or winds are incomplete.
  // Cruising altitude for the direction (VFR 91.159, or IFR 91.179 with "IFR"); VFR judged on the
  // cruise part's height above the terrain
  const crz = fine.some((p) => p.phase === "cruise") ? fine.filter((p) => p.phase === "cruise") : fine.filter((p) => p.alt >= prof.top - 500);
  const aglMax = terrMissing || crz.some((p) => p.ground === null) ? null : Math.max(...crz.map((p) => p.alt - p.ground));
  const vfr = altRuleCheck(P.alt, legs, aglMax, P.ifr);
  let best = null;
  // Terrain comparisons, against the corridor's highest sample, as true altitude (colder than
  // standard: lower than indicated; estimate, no credit when warmer). Within 3 nm of the departure
  // or destination (never a waypoint), terrain no more than 300 ft above that field is left out
  // (the field itself and its surroundings, where the climb starts and the descent ends); a profile
  // more than 100 ft below the terrain (the elevation model's noise) is never left out.
  const endExempt = (sv, ground, c) => {
    const f = sv < 3 ? e0 : D - sv < 3 ? e1 : null;
    return f !== null && ground <= f + 300 && c >= -100;
  };
  // Within END_ZONE_NM of the destination (the final approach; owner, 10 Dec 2026) or of the departure
  // (the initial climb; 12 Dec 2026, same reason): the ground under the route only, not the samples
  // 2 nm to the side, which are often higher than a normal climb-out or final
  const terrClose = (q, alt, oat, pa, phase) => {
    const gnd = D - q.s < END_ZONE_NM || q.s < END_ZONE_NM ? q.ground : q.groundMax;
    if (gnd === null || gnd === undefined) return null;
    const c = coldTrueAltFt(alt, stationAt(q.s), oat, pa) - gnd;
    return c < (phase === "cruise" ? 1000 : 500) && !endExempt(q.s, gnd, c) ? c : null;
  };
  // Oxygen (14 CFR 91.211) by CABIN pressure altitude: unpressurized, so the outside pressure
  // altitude. Time above each threshold worked from the exact crossing times (straight-line between
  // points), never rounded before it is compared with the 30 minutes.
  const o2 = (pts) => o2Exposure(pts.map((q) => ({ ms: q.ms, pa: q.pa ?? q.alt + paOff })));
  if (model && !prof.capped && !terrMissing && wstat.noWind === 0 && wstat.noProgress === 0) {
    // Each candidate gets its own complete profile: climb and descent, passing times, ground speed,
    // ETE and fuel; then along that profile, at its own times: the advisories (worked again for its
    // times, never the first profile's), the model icing estimate and freezing level, oxygen, and
    // the sampled terrain in every phase. A candidate that can't be flown, or comes close to the
    // sampled terrain, is left out. Coverage that isn't complete is said, never "nothing found".
    // pr0: a profile already solved for this altitude (yours: the one above), not solved again
    const eteAt = (alt, pr0) => {
      const pr = pr0 || fly(alt, env);
      if (!pr.ok) return { alt, ok: false, capped: true };
      const pts = fine.map((p) => ({ lat: p.lat, lon: p.lon, s: p.s, alt: pr.altAt(p.s), ms: pr.msAt(p.s), pa: pr.altAt(p.s) + paOff, ground: p.ground, groundMax: p.groundMax }));
      let ice = 0, iceUnknown = 0, terr = false;
      pts.forEach((q, i) => {
        const m = wxAt(model, mpts, q.s, q.ms, q.alt, q.ground);
        q.frzFt = m ? m.frzFt : null;
        const ds = i ? q.s - pts[i - 1].s : 0;
        if (!m || m.c === null || m.t === null) iceUnknown += ds;
        else if (m.c >= ICE_CLOUD_PCT && m.t >= ICE_T_MIN_C && m.t <= ICE_T_MAX_C) ice += ds;
        // Every phase, descent included, on this candidate's own profile (review, 13 Dec 2026: each
        // candidate's descent starts from its own altitude at its own top of descent, so it crosses the
        // terrain differently; it had been left to yours). The destination exceptions (endExempt, the
        // final-approach zone) apply as they do for yours.
        const ph = pr.phaseAt(q.s);
        if (terrClose(q, q.alt, m ? m.t : null, q.pa, ph) !== null) terr = true;
      });
      // Official advisories at this profile's own passing times and altitudes
      const hzList = hazardsAlong(pts, gair, sigs, cwas, hzGeo);
      const hz = new Set();
      for (const h of hzList) {
        if (h.kind === "IFR" || h.kind === "MT_OBSC") continue;
        if (h.idx.some((i) => { const a2 = pts[i].alt, lo = hzBase(h, pts[i].frzFt), hi = h.top ?? 99999; return a2 >= lo - 500 && a2 <= hi + 500; }))
          hz.add(h.src === "G-AIRMET" ? `${h.label} AIRMET` : h.label);
      }
      const unreadHz = Object.values(hzList.unread || {}).some((n) => n > 0) || hzList.altBad > 0 || hzList.gairUncovered > 0;
      // Every advisory feed the summary speaks for (G-AIRMET, SIGMET, CWA) loaded and reaching this
      // profile's own arrival time (review, Dec 2026: CWAs were left out)
      const advOk = advisoryCovered(pr.msAt(D));
      return { advOk, alt, min: pr.arrMin, ice: Math.round(ice), iceUnknown: Math.round(iceUnknown), terr, capped: pr.capped,
        ok: pr.stats.noWind === 0 && pr.stats.impossible === 0, hz: [...hz], o2: o2(pts), incomplete: unreadHz || iceUnknown > 0 };
    };
    const hiTerr = Math.max(e0, e1, ...terrain);
    const alts = [];
    // Candidates 2,000 ft apart: on the altitudes for the direction (VFR 91.159 / IFR 91.179) when
    // every leg's direction is clear, else 2,000 ft steps from yours
    const start = vfr && vfr.need ? (P.ifr ? (vfr.need === "odd" ? 1000 : 0) : vfr.need === "odd" ? 1500 : 500) : P.alt % 2000;
    for (let a = start; a <= 17500; a += 2000) if (a >= Math.max(3000, hiTerr + 2000) && a !== P.alt) alts.push(a);
    const all = alts.map((a) => eteAt(a)), mine = eteAt(topInd(), prof);   // yours: the profile already solved
    const tried = all.filter((x) => !x.capped && x.ok && !x.terr);
    if (tried.length && mine.ok) {
      const fast = tried.reduce((a, b) => (b.min < a.min ? b : a));
      best = { mine, fast, lo: Math.min(...alts), hi: Math.max(...alts), hzComplete: fast.advOk,
        terrOut: all.filter((x) => x.terr).length };
    } else if (alts.length && mine.ok && all.every((x) => !x.ok || x.capped || x.terr)) {
      // None could be compared: said (never just left out)
      best = { none: all.some((x) => x.terr) ? "each too close to sampled terrain" : "winds incomplete for each",
        lo: Math.min(...alts), hi: Math.max(...alts) };
    }
  } else if (model && !prof.capped) best = { skipped: terrMissing ? "terrain incomplete" : wstat.noProgress ? "no progress possible in part" : "winds missing in part" };
  // Estimated profile against the sampled terrain (90 m elevation model, centerline only, no
  // obstacles), away from the airports (3 nm): below it, or within 1,000 ft (500 in climb/descent)
  const tc = fine.map((p) => ({ p, c: terrClose(p, p.alt, p.oat, p.pa, p.phase) })).filter((x) => x.c !== null);
  const terrWarn = tc.length ? tc.reduce((a, b) => (b.c < a.c ? b : a)) : null;
  const allTop = Math.max(prof.top + 5000, ...(terrain || [0]).map((v) => (v || 0) + 5000));
  const topFt = Math.min(30000, Math.max(12000, Math.ceil(allTop / 5000) * 5000));
  const arrMs = prof.arrMs;
  // Fuel from the same profile (AFM climb, cruise at the chosen power, descent estimate); none
  // when part of the route can't be flown against the wind
  const fuel = wstat.noProgress ? null : fuelPlan(prof, P.power, P.fuel, P.res);
  if (fuel) fuel.est = wstat.noWind > 0;
  // AFM limitations (Section 2): maximum operating altitude FL250, maximum airport elevation 10,000 ft
  const limits = [];
  const paTop = prof.top + paOff;
  if (paTop > MAX_PA_FT + 1) limits.push(`above FL250 (pressure alt ${ftText(paTop)}): AFM limit`);
  const hiAp = [A, B].filter((ap) => num(ap.elevFt) > MAX_AIRPORT_ELEV_FT).map((ap) => disp(ap.id));
  if (hiAp.length) limits.push(`${hiAp.join(", ")} above 10,000 ft elevation: AFM airport limit`);
  // Run in the app: the details in the log
  if (!config.runsInWidget) console.log(`Profile: top ${Math.round(prof.top)} ft (PA offset ${Math.round(paOff)} ft${paSrc ? ` from ${paSrc}` : ", no altimeter"}), TOC ${prof.toc.toFixed(1)} nm, TOD ${prof.tod.toFixed(1)} nm, ` +
    `climb ${prof.climbMin.toFixed(1)} min, ETE ${prof.arrMin.toFixed(1)} min, passes ${prof.passes}${prof.converged ? "" : " (not settled)"}` +
    (fuel ? ` · fuel: taxi ${fuel.taxi} + climb ${fuel.climb.toFixed(1)} + cruise ${fuel.cruise.toFixed(1)} + descent ${fuel.descent.toFixed(1)} = ${fuel.total.toFixed(1)} gal; ` +
      `start ${fuel.start}${fuel.assumedFull ? " (full tanks assumed)" : ""}, lands ${fuel.land.toFixed(1)}, reserve ${fuel.resMin} min = ${fuel.resGal.toFixed(1)} gal` : " · fuel: can't compute"));
  const hzComplete = advisoryCovered(arrMs0) && coverage.model;
  widget = buildRoute({ D, prof, fine, mpts, model, terrain, hazards, topFt, stations: stations.length ? stations : [{ id: A.id, s: 0, end: true, cat: { cat: "UNK" } }, { id: B.id, s: D, end: true, cat: { cat: "UNK" } }],
    frz, eteMin: (arrMs - P.depMs) / 60000, hzComplete, coverage, pireps: pireps ? pireps.list : [], best, terrWarn, descSteep: prof.stats.descSteepFpm > 0 ? prof.stats.descSteepFpm : null, destId: B.id, o2: o2(fine), wstat, fuel, vfr, limits, cruiseFlags, paSrc, approx: !prof.converged,
    depText: `${P.depGiven ? "Dep" : "Dep now"} ${clockText(P.depMs)}`, arrText: wstat.noProgress ? "Arr: can't compute (wind ≥ airspeed)" : `Arr ~${clockText(arrMs)} ${zone(arrMs)}` });
} catch (e) {
  console.log(String(e && e.stack || e));
  widget = routeError(e && e.user ? e.message : `Script error: ${String(e && e.message || e).slice(0, 80)}`);
}
timeStep("draw");
logTiming("TDW Route");

if (config.runsInWidget) Script.setWidget(widget);
else if (ROUTE_TOKENS !== null) await widget.presentLarge();
Script.complete();
