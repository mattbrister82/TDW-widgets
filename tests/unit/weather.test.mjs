// METAR and TAF interpretation (src/core/weather*.js) with the constants TDW TAF uses.
// Flight categories follow the FAA/aviationweather.gov definitions the code states:
//   LIFR ceiling < 500 ft or vis < 1 SM · IFR 500-999 ft or 1-<3 SM · MVFR 1,000-3,000 ft or 3-5 SM ·
//   VFR above both. Missing data never shows as VFR.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore, fixedDate, DateFormatter, Color } from "./load-core.mjs";

const NOW = Date.UTC(2026, 11, 4, 18, 0, 30) / 1000, H = 3600;
const C = loadCore([
  "core/airport.js",
  "widgets/taf/settings.js", "core/taf-colors.js",   // TDW TAF's settings and colors
  "core/weather-data.js", "core/weather.js", "core/weather-text.js",
  // tafStart is used by the warnings but still sits in TDW TAF's display code (moves to core in Stage 3)
], ["category", "obsOf", "parseVis", "visQual", "skyKnown", "prevailingAt", "temporaryAhead", "collectWarnings",
  "observedWarnings", "cleanGroups", "tafUsable", "timeline", "awcList", "loadTaf", "loadMetar", "ANSWERED", "WX_FAIL"],
{ Date: fixedDate(NOW * 1000), DateFormatter, Color });
const plain = (o) => JSON.parse(JSON.stringify(o));
const L = (cover, base) => ({ cover, base });
const g = (o) => ({ timeFrom: NOW, timeTo: NOW + 24 * H, fcstChange: null, wdir: 180, wspd: 10, visib: "6+", clouds: [L("SCT", 8000)], ...o });
const taf = (fcsts, o = {}) => C.cleanGroups({ icaoId: "KAMA", validTimeFrom: NOW, validTimeTo: NOW + 24 * H, rawTAF: "", fcsts, ...o });

// ---------- Flight category ----------
test("ceiling boundaries: 499 LIFR, 500 IFR, 999 IFR, 1000 MVFR, 3000 MVFR, 3001 VFR", () => {
  assert.deepEqual([499, 500, 999, 1000, 3000, 3001].map((c) => C.category(c, 10)), ["LIFR", "IFR", "IFR", "MVFR", "MVFR", "VFR"]);
});
test("visibility boundaries: 0.99 LIFR, 1 IFR, 2.99 IFR, 3 MVFR, 5 MVFR, 6 VFR", () => {
  assert.deepEqual([0.99, 1, 2.99, 3, 5, 6].map((v) => C.category(null, v)), ["LIFR", "IFR", "IFR", "MVFR", "MVFR", "VFR"]);
});
test("the worse of ceiling and visibility wins", () => {
  assert.equal(C.category(800, 10), "IFR");
  assert.equal(C.category(5000, 2), "IFR");
});
test("missing data never shows VFR; a restriction still shows", () => {
  assert.equal(C.category(null, null), "UNK");          // no visibility, no ceiling
  assert.equal(C.category(5000, null), "UNK");          // high ceiling, visibility unknown
  assert.equal(C.category(null, 10, false), "UNK");     // sky unknown, good visibility
  assert.equal(C.category(800, null), "IFR");           // a low ceiling is enough to say IFR
});

// ---------- Visibility text ----------
test("visibility: P6SM, M1/4, 1 1/2SM, 10+, and unreadable values", () => {
  assert.ok(C.parseVis("P6SM") > 6);
  assert.ok(C.parseVis("M1/4SM") < 0.25 && C.parseVis("M1/4SM") > 0.24);
  assert.equal(C.parseVis("1 1/2SM"), 1.5);
  assert.ok(C.parseVis("10+") > 10);
  for (const bad of ["M6+", "3/2", "1 5/4", "abc", "-2", "150"]) assert.equal(C.parseVis(bad), null, bad);
  assert.equal(C.visQual("P6SM"), ">"); assert.equal(C.visQual("M1/4"), "<"); assert.equal(C.visQual("3"), "");
});
test("\"less than 3 SM\" is at least IFR, \"more than 3 SM\" never better than MVFR", () => {
  assert.equal(C.category(null, C.parseVis("M3")), "IFR");
  assert.equal(C.category(5000, C.parseVis("P3")), "MVFR");
});

// ---------- Sky ----------
test("sky known only when it really is", () => {
  assert.equal(C.skyKnown({ clouds: [L("OVC", null)] }), false);      // OVC/// from an automated station
  assert.equal(C.skyKnown({ clouds: [] }), false);                     // nothing said is not "clear"
  assert.equal(C.skyKnown({ clouds: [], skyClear: true }), true);
  assert.equal(C.skyKnown({ clouds: [L("XYZ", 3000)] }), false);       // unknown cover code
  assert.equal(C.skyKnown({ clouds: [L("BKN", 1200)] }), true);
});

// ---------- METAR ----------
const metar = (o) => ({ icaoId: "KAMA", obsTime: NOW - 900, wdir: 200, wspd: 12, visib: "10+", clouds: [L("FEW", 6000)], rawOb: "KAMA", _source: "KAMA", ...o });
test("complete METAR: category from its ceiling and visibility", () => {
  assert.equal(C.obsOf(metar({ clouds: [L("OVC", 900)] })).cat, "IFR");
});
test("a report's own VFR without visibility is not confirmed (N/A, rptd VFR)", () => {
  const o = C.obsOf(metar({ visib: null, fltCat: "VFR" }));
  assert.equal(o.cat, "UNK"); assert.equal(o.rptdCat, "VFR");
});
test("a report's own IFR stands when visibility is missing", () => {
  assert.equal(C.obsOf(metar({ visib: null, fltCat: "IFR" })).cat, "IFR");
});
test("hazards kept when the category can't be worked out", () => {
  const o = C.obsOf(metar({ visib: null, clouds: null, wxString: "+TSRA", fltCat: null }));
  assert.ok(o, "kept"); assert.equal(o.cat, "UNK");
  assert.ok(plain(C.observedWarnings(o)).some((w) => w.key === "TS"));
});

// ---------- TAF ----------
test("FM: conditions change at the FM time", () => {
  const t = taf([g({ timeTo: NOW + 3 * H }), g({ fcstChange: "FM", timeFrom: NOW + 3 * H, clouds: [L("OVC", 800)], visib: 2 })]);
  assert.equal(C.prevailingAt(t, NOW).cat, "VFR");
  assert.equal(C.prevailingAt(t, NOW + 3 * H).cat, "IFR");
});
test("BECMG: worse of before and after during the change, the new conditions once it ends", () => {
  const t = taf([g({ timeTo: NOW + 2 * H, clouds: [L("OVC", 800)], visib: 2 }),
    g({ fcstChange: "BECMG", timeFrom: NOW + 2 * H, timeBec: NOW + 4 * H, timeTo: NOW + 24 * H, clouds: [L("SCT", 5000)], visib: "6+" })]);
  assert.equal(C.prevailingAt(t, NOW + 3 * H).cat, "IFR");
  assert.equal(C.prevailingAt(t, NOW + 4 * H).cat, "VFR");
});
test("BECMG with no readable end: stays in transition and is flagged", () => {
  const t = taf([g({ timeTo: NOW + 2 * H, clouds: [L("OVC", 800)], visib: 2 }),
    g({ fcstChange: "BECMG", timeFrom: NOW + 2 * H, timeBec: NOW - H, timeTo: NOW + 24 * H, clouds: [L("SCT", 5000)] })]);
  const p = C.prevailingAt(t, NOW + 10 * H);
  assert.equal(p.cat, "IFR"); assert.equal(p.becUncertain, true);
});
test("a gap the TAF doesn't cover is no forecast, never the next group's", () => {
  const t = taf([g({ timeTo: NOW + 2 * H }), g({ fcstChange: "FM", timeFrom: NOW + 4 * H })]);
  assert.equal(C.prevailingAt(t, NOW + 3 * H), null);
});
test("TEMPO worse than the main forecast warns, with its time", () => {
  const t = taf([g({ clouds: [L("BKN", 2000)] }), g({ fcstChange: "TEMPO", timeFrom: NOW + H, timeTo: NOW + 4 * H, visib: 2, clouds: [L("OVC", 800)] })]);
  const w = C.temporaryAhead(t, NOW);
  assert.equal(w.cat, "IFR"); assert.equal(w.t, NOW + H); assert.equal(w.type, "TEMPO");
});
test("PROB30 thunderstorm warns as PROB30, never replaces the main forecast", () => {
  const t = taf([g({}), g({ fcstChange: "PROB", probability: 30, timeFrom: NOW + 2 * H, timeTo: NOW + 5 * H, visib: 1, wxString: "TSRA", clouds: [L("BKN", 1500)] })]);
  assert.equal(C.prevailingAt(t, NOW + 3 * H).cat, "VFR");
  const ts = plain(C.collectWarnings(t, NOW, null)).find((w) => w.key === "TS");
  assert.ok(ts && /PROB30 TS/.test(ts.text), JSON.stringify(ts));
});
test("a forecast in effect now says \"fcst now\"; TEMPO and PROB tags already say it's a forecast (23 Dec 2026)", () => {
  const text = (t, key) => (plain(C.collectWarnings(t, NOW, null)).find((w) => w.key === key) || {}).text || "";
  assert.match(text(taf([g({ wspd: 14, wgst: 25 })]), "GUST"), /G25 fcst now/);
  assert.match(text(taf([g({ wxString: "SN" })]), "SN"), /SN fcst now/);
  assert.match(text(taf([g({ wshearHgt: 20, wshearSpd: 45 })]), "LLWS"), /LLWS fcst now/);
  const tempo = text(taf([g({}), g({ fcstChange: "TEMPO", timeFrom: NOW - H, timeTo: NOW + 2 * H, wxString: "TSRA" })]), "TS");
  assert.match(tempo, /TEMPO TS now/);
});
test("wind shear later in the TAF warns from its own start, not \"now\"", () => {
  const t = taf([g({ timeTo: NOW + 6 * H }), g({ fcstChange: "FM", timeFrom: NOW + 6 * H, wshearHgt: 20, wshearSpd: 45 })]);
  const ws = plain(C.collectWarnings(t, NOW, null)).find((w) => w.key === "LLWS");
  assert.ok(ws); assert.equal(ws.t, NOW + 6 * H);
  assert.ok(!/now/.test(ws.text));
});
test("wind shear beyond the 12-hour look-ahead doesn't warn", () => {
  const t = taf([g({ timeTo: NOW + 13 * H }), g({ fcstChange: "FM", timeFrom: NOW + 13 * H, wshearHgt: 20, wshearSpd: 45 })]);
  assert.equal(plain(C.collectWarnings(t, NOW, null)).find((w) => w.key === "LLWS"), undefined);
});
test("wind shear that has ended doesn't warn", () => {
  const t = taf([g({ timeFrom: NOW - 6 * H, timeTo: NOW - H, wshearHgt: 20, wshearSpd: 45 }), g({ fcstChange: "FM", timeFrom: NOW - H })],
    { validTimeFrom: NOW - 6 * H });
  assert.equal(plain(C.collectWarnings(t, NOW, null)).find((w) => w.key === "LLWS"), undefined);
});
test("malformed groups are dropped and counted; an unreadable main group makes later times unknown", () => {
  const t = taf([g({ timeTo: NOW + 2 * H }), g({ fcstChange: "FM", timeFrom: NOW + 2 * H, timeTo: NOW + H }), g({ fcstChange: "XX", timeFrom: NOW + 3 * H })]);
  assert.equal(t._badGroups, 2);
  assert.equal(C.prevailingAt(t, NOW + 2.5 * H), null);
});
test("an expired TAF isn't usable", () => {
  assert.equal(C.tafUsable({ validTimeFrom: NOW - 30 * H, validTimeTo: NOW - H, fcsts: [g({ timeFrom: NOW - 30 * H })] }), false);
  assert.equal(C.tafUsable(taf([g({})])), true);
});
test("timeline: a row at each category change", () => {
  const t = taf([g({ timeTo: NOW + 3 * H }), g({ fcstChange: "FM", timeFrom: NOW + 3 * H, clouds: [L("OVC", 800)], visib: 2 })]);
  assert.deepEqual(plain(C.timeline(t, NOW, C.prevailingAt(t, NOW), 2)).map((r) => [r.t - NOW, r.cat]), [[0, "VFR"], [3 * H, "IFR"]]);
});

// Review of #160: "ovc" passed the sky check (which capitalised it) but not the ceiling check (which
// didn't), so a 300 ft overcast with 10 SM read VFR, and an overcast of unknown height read VFR too.
// Cover codes are now capitalised where the layers are read, for every check.
test("cloud cover codes in any case: the same category as in capitals", () => {
  const m = (clouds, o = {}) => ({ icaoId: "KAMA", obsTime: NOW - 600, wdir: 180, wspd: 8, visib: 10, clouds, ...o });
  const cat = (clouds, o) => C.obsOf(m(clouds, o)).cat;
  for (const cov of ["OVC", "ovc", "Ovc", " ovc "]) assert.equal(cat([L(cov, 300)]), "LIFR", cov);
  assert.equal(cat([L("bkn", 800)]), "IFR");
  assert.equal(cat([L("few", 2000), L("Bkn", 2500)]), "MVFR");
  assert.equal(cat([L("vv", 100)]), "LIFR");
  // Overcast with no height: the ceiling could be anywhere, never VFR (N/A)
  for (const cov of ["OVC", "ovc"]) assert.equal(cat([L(cov, null)]), "UNK", cov);
  assert.equal(C.skyKnown({ clouds: [L("ovc", null)] }), false);
  // The layer text shown is capitalised too
  assert.equal(C.obsOf(m([L("ovc", 300)])).ceil, 300);
  // A cover code nobody knows still makes the sky unknown
  assert.equal(cat([L("xyz", 300)]), "UNK");
  // TAF groups: a lowercase overcast in the forecast counts as a ceiling
  assert.equal(C.prevailingAt(taf([g({ clouds: [L("ovc", 400)] })]), NOW + 600).cat, "LIFR");
});
