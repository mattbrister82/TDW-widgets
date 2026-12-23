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
