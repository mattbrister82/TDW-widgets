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
