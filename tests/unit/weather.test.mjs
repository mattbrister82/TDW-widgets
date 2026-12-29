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
], ["category", "obsOf", "parseVis", "visQual", "skyKnown", "prevailingAt", "temporaryAhead", "gustAhead", "collectWarnings",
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

// ---------- Step 1 of the audit corrections (Dec 2026): WX-001, TAF-001, TAF-002, TAF-003 ----------
// "protection" in a name: right before the corrections too, kept so they can't break it. Every other
// test here fails on release #167. All reports and forecasts are made up.
const rawM = (body, tail = "") => `METAR KAMA 041745Z 20012KT 10SM ${body}20/00 A2992${tail ? ` ${tail}` : ""}`;
const noSky = (rawOb, fltCat, o = {}) => C.obsOf(metar({ clouds: [], rawOb, fltCat, ...o }));
const TAILS = ["RMK AO2 CLR BLO 120", "BECMG NSC", "TEMPO SKC", "NOSIG SKC", "BECMG FM1900 CAVOK", "RMK SKC"];

test("WX-001: a clear sky only in the remarks or trend, reported IFR: IFR, marked as reported", () => {
  for (const tail of TAILS) {
    const o = noSky(rawM("", tail), "IFR");
    assert.deepEqual([o.cat, o.sky, o.catGiven, o.rptdCat], ["IFR", false, true, "IFR"], tail);
  }
});
test("WX-001: a clear sky only in the remarks or trend, reported VFR: N/A, \"rptd VFR\"", () => {
  for (const tail of TAILS) {
    const o = noSky(rawM("", tail), "VFR");
    assert.deepEqual([o.cat, o.sky, o.rptdCat], ["UNK", false, "VFR"], tail);
  }
});
test("WX-001: a clear sky only in the remarks and no reported category: N/A", () => {
  assert.equal(noSky(rawM("", "RMK AO2 CLR BLO 120"), null).cat, "UNK");
});
test("WX-001: a worse reported category stands when sky and visibility are complete, and is marked", () => {
  for (const f of ["MVFR", "IFR", "LIFR"]) {
    for (const o of [noSky(rawM("CLR "), f), C.obsOf(metar({ clouds: [L("SCT", 8000)], fltCat: f }))])
      assert.deepEqual([o.cat, o.catGiven, o.rptdCat], [f, true, f], f);
  }
  assert.equal(C.obsOf(metar({ clouds: [L("OVC", 2500)], fltCat: "LIFR" })).cat, "LIFR");   // calculated MVFR
});
test("WX-001 protection: a clear sky in the observation, reported VFR: VFR, no mark (remarks and trend after it change nothing)", () => {
  for (const code of ["CLR", "SKC", "NSC", "NCD", "CAVOK"]) for (const tail of ["", "RMK AO2", "NOSIG", "BECMG BKN010"]) {
    const o = noSky(rawM(`${code} `, tail), "VFR");
    assert.deepEqual([o.cat, o.sky, o.catGiven, o.rptdCat], ["VFR", true, false, null], `${code} ${tail}`);
  }
  assert.equal(noSky("", "VFR", { cover: "CLR" }).cat, "VFR");             // the feed's own clear-sky code
});
test("WX-001 protection: a worse calculated category wins, with no mark; the same category isn't marked", () => {
  for (const f of ["VFR", "MVFR", "IFR"]) {
    const o = C.obsOf(metar({ clouds: [L("OVC", 600)], fltCat: f }));
    assert.deepEqual([o.cat, o.catGiven, o.rptdCat], ["IFR", false, null], f);
  }
});
test("WX-001 protection: no sky and no category, or a category nobody knows: never a favourable one", () => {
  assert.equal(noSky(rawM(""), null).cat, "UNK");
  assert.equal(noSky(rawM(""), "VFR").cat, "UNK");
  assert.equal(C.obsOf(metar({ fltCat: "XYZ" })).cat, "VFR");              // complete: worked out as before
});

// ChatGPT's review of #195: the feed's own clear-sky field, or a clear layer in its cloud list, while the
// raw report has a clear-sky code only in its remarks or trend, or none at all
const STRUCT = [["cover", { cover: "CLR" }], ["layer", { clouds: [L("CLR", null)] }], ["cover CAVOK", { cover: "CAVOK" }]];
test("WX-001: a structured clear sky the raw observation doesn't bear out is no clear sky", () => {
  for (const [what, o] of STRUCT) for (const tail of [...TAILS, "RMK AO2"]) {
    const v = noSky(rawM("", tail), "VFR", o), n = noSky(rawM("", tail), null, o), i = noSky(rawM("", tail), "IFR", o);
    assert.deepEqual([v.cat, v.sky, v.rptdCat], ["UNK", false, "VFR"], `${what}, ${tail}, VFR`);
    assert.equal(n.cat, "UNK", `${what}, ${tail}, none`);
    assert.deepEqual([i.cat, i.rptdCat], ["IFR", "IFR"], `${what}, ${tail}, IFR`);
  }
});
test("WX-001 protection: a structured clear sky with the same in the raw observation, or with no raw report: clear", () => {
  for (const [what, o] of STRUCT) for (const raw of [rawM("CLR ", "RMK AO2"), rawM("CAVOK ", "NOSIG"), "", null])
    assert.equal(noSky(raw, "VFR", o).cat, "VFR", `${what}, ${raw}`);
});
test("WX-001 protection: cloud layers count whatever the remarks say", () => {
  assert.equal(noSky(rawM("OVC006 ", "RMK CLR BLO 120"), "VFR", { cover: "CLR", clouds: [L("OVC", 600)] }).cat, "IFR");
  assert.equal(noSky(rawM("FEW060 ", "RMK AO2"), "VFR", { cover: "FEW", clouds: [L("FEW", 6000)] }).cat, "VFR");
});

// A TAF that starts in 30 minutes, and a temporary group around that start
const VF = NOW + H / 2;
const soon = (p, o = {}) => taf([g({ timeFrom: VF }), g({ fcstChange: "TEMPO", visib: 2, clouds: [L("OVC", 800)], wxString: "TSRA", wspd: 20, wgst: 35, ...p })], { validTimeFrom: VF, ...o });
const keys = (t, now = NOW) => plain(C.collectWarnings(t, now, null)).map((w) => w.key).sort();
test("TAF-001: a TEMPO from before the TAF's start isn't active before the start", () => {
  const t = soon({ timeFrom: NOW - 600, timeTo: NOW + 3 * H });
  const w = plain(C.temporaryAhead(t, NOW));
  assert.deepEqual([w.cat, w.t, w.active], ["IFR", VF, false]);
  for (const x of plain(C.collectWarnings(t, NOW, null))) { assert.equal(x.t, VF, x.key); assert.ok(!/now/.test(x.text), x.text); }
});
test("TAF-001: a TEMPO that ends before the TAF starts, or exactly at its start, gives no warning at all", () => {
  for (const timeTo of [VF - 600, VF]) {
    const t = soon({ timeFrom: NOW - 600, timeTo });
    assert.equal(C.temporaryAhead(t, NOW), null);
    assert.equal(C.gustAhead(t, NOW), null);
    assert.deepEqual(keys(t), []);
  }
});
test("TAF-001: the same for a PROB group", () => {
  assert.deepEqual(keys(soon({ fcstChange: "PROB", probability: 30, timeFrom: NOW - 600, timeTo: VF - 60 })), []);
});
test("TAF-001: no temporary group counts from the TAF's end on", () => {
  // The group itself runs 30 min past the end (within the hour's leeway cleanGroups allows)
  const end = NOW + 2 * H, t = taf([g({ timeTo: end }), g({ fcstChange: "TEMPO", timeFrom: NOW, timeTo: end + H / 2, visib: 2, clouds: [L("OVC", 800)], wxString: "TSRA", wspd: 20, wgst: 35 })], { validTimeTo: end });
  assert.equal(C.temporaryAhead(t, end - 1).cat, "IFR");
  for (const at of [end, end + 60]) { assert.equal(C.temporaryAhead(t, at), null); assert.equal(C.gustAhead(t, at), null); assert.deepEqual(keys(t, at), []); }
});
test("TAF-001 protection: from the TAF's start on, the TEMPO is active", () => {
  const t = soon({ timeFrom: NOW - 600, timeTo: NOW + 3 * H });
  for (const at of [VF, VF + 60]) assert.deepEqual([C.temporaryAhead(t, at).cat, C.temporaryAhead(t, at).active], ["IFR", true]);
  assert.deepEqual(keys(t, VF), ["CAT", "GUST", "TS"]);
});
test("TAF-001 protection: a TEMPO wholly inside the TAF keeps its own time", () => {
  const t = soon({ timeFrom: VF + H, timeTo: VF + 3 * H });
  assert.deepEqual([C.temporaryAhead(t, NOW).t, C.gustAhead(t, NOW).t], [VF + H, VF + H]);
});

const badFm = (h) => g({ fcstChange: "FM", timeFrom: NOW + h * H, timeTo: NOW + (h - 1) * H });   // ends before it starts: unreadable
const goodFm = (h, to, o = {}) => g({ fcstChange: "FM", timeFrom: NOW + h * H, timeTo: NOW + to * H, ...o });
test("TAF-002: an unreadable main group at the same start as a readable one: N/A in both orders, until the next readable one", () => {
  for (const pair of [[badFm(2), goodFm(2, 6)], [goodFm(2, 6), badFm(2)]]) {
    const t = taf([g({ timeTo: NOW + 2 * H }), ...pair, goodFm(6, 24)]);
    assert.equal(C.prevailingAt(t, NOW + 2 * H - 1).cat, "VFR");
    for (const at of [2 * H, 4 * H, 6 * H - 1]) assert.equal(C.prevailingAt(t, NOW + at), null, `+${at / H} h`);
    assert.equal(C.prevailingAt(t, NOW + 6 * H).cat, "VFR");
    assert.deepEqual(plain(C.timeline(t, NOW, C.prevailingAt(t, NOW), 3)).map((r) => [(r.t - NOW) / H, r.cat]), [[0, "VFR"], [2, "UNK"], [6, "VFR"]]);
  }
});
test("TAF-002: the same at the TAF's opening", () => {
  for (const pair of [[badFm(0), g({ timeTo: NOW + 6 * H })], [g({ timeTo: NOW + 6 * H }), badFm(0)]]) {
    const t = taf([...pair, goodFm(6, 24)]);
    assert.equal(C.prevailingAt(t, NOW), null);
    assert.equal(C.prevailingAt(t, NOW + 6 * H).cat, "VFR");
  }
});
test("TAF-002 protection: an unreadable TEMPO at the same start leaves the main forecast alone", () => {
  const t = taf([g({ timeTo: NOW + 2 * H }), goodFm(2, 24), g({ fcstChange: "TEMPO", timeFrom: NOW + 2 * H, timeTo: NOW + H })]);
  assert.equal(C.prevailingAt(t, NOW + 3 * H).cat, "VFR");
});

// Saved TAFs: an in-memory file, a clock at 18:00:30 UTC, and downloads given by the test
function tafStore({ param = "KAMA", at = NOW, answers = {}, file = null } = {}) {
  const files = {};
  const fm = { local: () => fm, documentsDirectory: () => "", joinPath: (a, b) => b, fileExists: (f) => f in files,
    readString: (f) => files[f], writeString: (f, s) => { files[f] = s; }, remove: (f) => { delete files[f]; }, isFileStoredIniCloud: () => false };
  const P = loadCore(["core/airport.js", "widgets/taf/settings.js", "core/taf-colors.js", "core/weather-data.js", "core/weather.js", "core/weather-text.js"],
    ["saveTafs", "fetchTaf", "cleanGroups"],
    { Date: fixedDate(at * 1000), DateFormatter, Color, FileManager: fm, args: { widgetParameter: param }, config: { runsInWidget: true } },
    { remainingS: () => 20, loadTafNow: async () => null, loadTaf: async (id) => answers[id] ? P.cleanGroups(plain(answers[id])) : null });
  const path = param ? `taf-${param}-cache.json` : "tdw-forecast-cache.json";
  if (file) files[path] = JSON.stringify(file);
  return { P, fm, path, files, saved: () => (files[path] ? JSON.parse(files[path]) : null),
    save: (cur, next = null) => P.saveTafs(fm, path, plain(cur), next && plain(next)) };
}
const clockT = (h, m) => Date.UTC(2026, 11, 4, h, m) / 1000;
// A TAF issued at h:m UTC, in effect from an hour ago unless said otherwise
const iss = (h, m, o = {}) => { const vf = o.validTimeFrom ?? NOW - H, vt = o.validTimeTo ?? NOW + 24 * H, id = o.icaoId || "KAMA";
  return { icaoId: id, _source: id, rawTAF: "", issueTime: new Date(clockT(h, m) * 1000).toISOString(), validTimeFrom: vf, validTimeTo: vt, fcsts: [g({ timeFrom: vf, timeTo: vt })], ...o }; };
const hm = (t) => (t ? String(t.issueTime).slice(11, 16) : null);

test("TAF-003: an older issue never replaces a newer one that is still valid", () => {
  const s = tafStore();
  s.save(iss(17, 45)); s.save(iss(17, 0));
  assert.equal(hm(s.saved()), "17:45");
});
test("TAF-003: an older issue doesn't replace a newer saved one that hasn't started yet, nor drop it", () => {
  const s = tafStore();
  s.save(iss(11, 30), iss(17, 45, { validTimeFrom: NOW + H / 2 }));
  s.save(iss(11, 30));
  assert.deepEqual([hm(s.saved()), hm(s.saved()._nextSaved)], ["11:30", "17:45"]);
});
test("TAF-003: a download older than the saved TAF: the saved one is shown as cached, and stays saved", async () => {
  const s = tafStore({ file: iss(17, 45), answers: { KAMA: iss(17, 0) } });
  const r = await s.P.fetchTaf();
  assert.deepEqual([hm(r.taf), r.stale, hm(s.saved())], ["17:45", true, "17:45"]);
});
test("TAF-003: an older download while the newer saved one waits for its start: both kept, shown as cached", async () => {
  const wait = iss(17, 45, { validTimeFrom: NOW + H / 2 });
  // The download is the one in effect; or one between the two (the later of those in effect is shown)
  for (const [dl, cur] of [[[11, 30], "11:30"], [[14, 0], "14:00"], [[9, 0], "11:30"]]) {
    const s = tafStore({ file: { ...iss(11, 30), _nextSaved: wait }, answers: { KAMA: iss(...dl) } });
    const r = await s.P.fetchTaf();
    assert.deepEqual([hm(r.taf), hm(r.taf._next), r.taf._newFrom, r.stale], [cur, "17:45", NOW + H / 2, true], dl.join(":"));
    assert.deepEqual([hm(s.saved()), hm(s.saved()._nextSaved)], [cur, "17:45"], dl.join(":"));
  }
});
test("TAF-003: the same with the TAF backup's in effect until the newer saved one starts", async () => {
  const lbb = (h, m) => iss(h, m, { icaoId: "KLBB", validTimeFrom: NOW + H / 2 });
  const s = tafStore({ param: "KLBB KAMA", answers: { KLBB: lbb(17, 0), KAMA: iss(11, 30) } });
  const path = "taf-KLBB-cache.json";
  s.files[path] = JSON.stringify({ ...iss(11, 30), _nextSaved: lbb(17, 45) });
  const r = await s.P.fetchTaf(), kept = JSON.parse(s.files[path]);
  assert.deepEqual([r.taf._source, r.taf._next._source, hm(r.taf._next), r.stale], ["KAMA", "KLBB", "17:45", true]);
  assert.deepEqual([kept._source, hm(kept._nextSaved)], ["KAMA", "17:45"]);
});
// ChatGPT's review of #195: a next TAF that the save would refuse must not count in the comparison
const later = (h, m, o = {}) => iss(h, m, { validTimeFrom: NOW + H / 2, ...o });
const REFUSED = {
  "expired": later(17, 55, { validTimeFrom: NOW - 5 * H, validTimeTo: NOW - 60 }),
  "unreadable issue time": later(17, 55, { issueTime: "x" }),
  "no issue time": later(17, 55, { issueTime: undefined }),
  "an impossible future issue time": later(17, 55, { issueTime: "2027-12-04T17:55:00.000Z" }),
  "another station's under this name": later(17, 55, { icaoId: "KLBB", _source: "KAMA" }),
  "no usable group": later(17, 55, { fcsts: [] }),
  "not after the current one": iss(17, 55),
};
for (const [why, next] of Object.entries(REFUSED)) test(`TAF-003: a refused next TAF (${why}) never costs a newer saved one`, () => {
  // In effect, and waiting for its start behind an older one
  for (const [file, cur, nxt] of [[iss(17, 45), "17:45", null], [{ ...iss(11, 30), _nextSaved: later(17, 45) }, "11:30", "17:45"]]) {
    const s = tafStore({ file });
    s.save(iss(11, 30), next);
    assert.deepEqual([hm(s.saved()), hm(s.saved()._nextSaved)], [cur, nxt]);
  }
});
test("TAF-003: a later TAF that hasn't started never costs the newest one in effect", () => {
  const s = tafStore({ file: iss(17, 45) });
  s.save(iss(17, 0), later(17, 55));
  assert.equal(hm(s.saved()), "17:45");
});
test("TAF-003: a download with an unreadable or impossible issue time never costs a saved one", async () => {
  for (const issueTime of ["x", "2027-12-04T17:55:00.000Z"]) for (const [o, file, cur, nxt] of [
    [{}, iss(17, 45), "17:45", null],
    [{ validTimeFrom: NOW + H / 2 }, { ...iss(11, 30), _nextSaved: later(17, 45) }, "11:30", "17:45"]]) {
    const s = tafStore({ file, answers: { KAMA: iss(17, 55, { ...o, issueTime }) } });
    await s.P.fetchTaf();
    assert.deepEqual([hm(s.saved()), hm(s.saved()._nextSaved)], [cur, nxt], issueTime);
  }
});
test("TAF-003 protection: valid pairs are saved: amendments of either one, and a next one from another station", () => {
  for (const [file, cur, next, want] of [
    [iss(11, 30), iss(11, 30), later(17, 45), ["11:30", "17:45"]],
    [{ ...iss(11, 30), _nextSaved: later(17, 45) }, iss(11, 30), later(17, 55), ["11:30", "17:55"]],
    [{ ...iss(11, 30), _nextSaved: later(17, 45) }, iss(14, 0), later(17, 45), ["14:00", "17:45"]],
    [{ ...iss(11, 30), _nextSaved: later(17, 45) }, iss(17, 50), null, ["17:50", null]],
    [later(17, 0), later(17, 45, { validTimeFrom: NOW + H }), null, ["17:45", null]],
    [iss(17, 45, { icaoId: "KLBB" }), iss(11, 30), later(17, 45), ["11:30", "17:45"]],
  ]) {
    const s = tafStore({ file });
    s.save(cur, next);
    assert.deepEqual([hm(s.saved()), hm(s.saved()._nextSaved)], want);
  }
});
test("TAF-003: at the newer saved one's start it takes over, while the older one still downloads", async () => {
  const start = NOW + H / 2, file = { ...iss(11, 30), _nextSaved: later(17, 45) };
  for (const [at, shown, next] of [[start - 1, "11:30", "17:45"], [start, "17:45", null], [start + 60, "17:45", null]]) {
    const s = tafStore({ at, file, answers: { KAMA: iss(11, 30) } });
    const r = await s.P.fetchTaf();
    assert.deepEqual([hm(r.taf), hm(r.taf._next), r.stale, hm(s.saved()), hm(s.saved()._nextSaved)], [shown, next, true, shown, next], `${at - start} s`);
  }
});
// Owner, 26 Dec 2026: the airport's own newer TAF, saved and still to start, is kept when only its backup's downloads
const LF = "taf-KLBB-cache.json", lbbT = (h, m, o = {}) => iss(h, m, { icaoId: "KLBB", validTimeFrom: NOW + H / 2, ...o });
const lbbStore = (file, answers, at = NOW) => { const s = tafStore({ param: "KLBB KAMA", at, answers }); s.files[LF] = JSON.stringify(file); return s; };
const lbbKept = (s) => { const f = JSON.parse(s.files[LF]), one = (x) => (x ? `${x._source} ${hm(x)}` : null); return [one(f), one(f._nextSaved)]; };
test("TAF-003: only the backup's TAF downloads: the airport's own, waiting for its start, stays saved", async () => {
  for (const file of [{ ...iss(11, 30), _nextSaved: lbbT(17, 45) }, lbbT(17, 45)]) {      // behind the backup's, or alone
    const s = lbbStore(file, { KAMA: iss(17, 30) });
    const r = await s.P.fetchTaf();
    assert.deepEqual([r.taf._source, hm(r.taf), r.stale], ["KAMA", "17:30", false]);
    assert.deepEqual(lbbKept(s), ["KAMA 17:30", "KLBB 17:45"]);
    // From its start, with no answer for the airport: shown, as cached
    const later = lbbStore(JSON.parse(s.files[LF]), { KAMA: iss(17, 30) }, NOW + H / 2), r2 = await later.P.fetchTaf();
    assert.deepEqual([r2.taf._source, hm(r2.taf), r2.stale], ["KLBB", "17:45", true]);
  }
});
test("TAF-003 protection: with the backup's download, no other saved TAF is kept", async () => {
  for (const [why, file] of Object.entries({
    "in effect, over 6 h old": lbbT(11, 0, { validTimeFrom: NOW - H }),
    expired: lbbT(17, 45, { validTimeFrom: NOW - 5 * H, validTimeTo: NOW - 60 }),
    "impossible date": lbbT(17, 45, { issueTime: "2027-12-04T17:45:00.000Z" }),
    "a third station's": { ...iss(11, 30), _nextSaved: lbbT(17, 45, { icaoId: "KDHT" }) },
  })) {
    const s = lbbStore(file, { KAMA: iss(17, 30) });
    await s.P.fetchTaf();
    assert.deepEqual(lbbKept(s), ["KAMA 17:30", null], why);
  }
});
test("TAF-003 protection: a new download from the airport itself replaces its waiting one", async () => {
  const s = lbbStore({ ...iss(11, 30), _nextSaved: lbbT(17, 45) }, { KAMA: iss(17, 30), KLBB: lbbT(17, 55) });
  await s.P.fetchTaf();
  assert.deepEqual(lbbKept(s), ["KAMA 11:30", "KLBB 17:55"]);
});
test("TAF-003 protection: a later amendment, and the same issue downloaded again, replace the saved one", async () => {
  for (const m of [45, 50]) {
    const s = tafStore({ file: iss(17, 45, { mark: "old" }), answers: { KAMA: iss(17, m, { mark: "new" }) } });
    const r = await s.P.fetchTaf();
    assert.deepEqual([r.taf.mark, r.stale, s.saved().mark], ["new", false, "new"], `17:${m}`);
  }
});
test("TAF-003 protection: an expired copy, another station's, one with an impossible future date or none: replaced", async () => {
  for (const [why, old] of Object.entries({
    expired: iss(17, 45, { validTimeFrom: NOW - 5 * H, validTimeTo: NOW - H }),      // ended as the download starts (S204-D23: not overlapping it)
    station: iss(17, 45, { icaoId: "KLBB" }),
    future: iss(17, 45, { issueTime: "2027-12-04T17:45:00.000Z" }),
    noDate: iss(17, 45, { issueTime: "x" }),
  })) {
    const s = tafStore({ file: old, answers: { KAMA: iss(17, 0) } });
    const r = await s.P.fetchTaf();
    assert.deepEqual([hm(r.taf), r.taf._source, r.stale, hm(s.saved()), s.saved()._source], ["17:00", "KAMA", false, "17:00", "KAMA"], why);
  }
});
test("TAF-003 protection: a new TAF that hasn't started: the saved one in effect is held until then, not cached", async () => {
  const s = tafStore({ file: iss(11, 30), answers: { KAMA: iss(17, 45, { validTimeFrom: NOW + H / 2 }) } });
  const r = await s.P.fetchTaf();
  assert.deepEqual([hm(r.taf), hm(r.taf._next), r.taf._held, r.stale], ["11:30", "17:45", true, false]);
});
