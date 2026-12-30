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
// The FAA code a K code may stand for (K100 -> 100, KMYK -> MYK): only to match a record that is also at that
// airport's position, never to look an airport up
const faaPart = (code) => (/^K[A-Z0-9]{3}$/.test(code) ? code.slice(1) : null);
// The code to use for one from a saved list of airports (NEAREST): a wrong K code -> that airport's own
const realCode = (code) => (wrongK(code) ? stationCode(code.slice(1)) : code);
// Codes in order of use for one airport: its ICAO code (Kxxx/Pxxx), else the FAA code with a digit (F21, H81)
const icaoLike = (k) => /^[KP][A-Z]{3}$/.test(k) && !wrongK(k);
// Shown when a 3-letter code typed in Parameter isn't found (S204-D8): it is read as a US code. tokens: as
// typed; id: the code looked for. Nothing for a 4-letter code, or one that didn't get a K
const codeHint = (tokens, id) => (/^K[A-Z]{3}$/.test(id) && (tokens || []).includes(id.slice(1)) ? `. 3 letters = US code (${id}). Elsewhere use 4 letters` : "");
