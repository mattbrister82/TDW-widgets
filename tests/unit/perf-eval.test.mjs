// TDW Perf's runway evaluation (src/widgets/perf.js evaluate / rankEnds): declared distances,
// finite checks, fallback ranking, ROLL mode and the landing flap setting. Synthetic runway records
// (not real airports) so each case isolates one rule. Numbers checked by hand against the AFM tables.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore, DateFormatter, Color } from "./load-core.mjs";

const W = "widgets/perf";   // Perf's section files (widgets/perf.js includes them)
const load = (param) => loadCore(["core/airport.js", ...["settings", "afm-tables", "runway", "weather", "performance"].map((f) => `${W}/${f}.js`)],
  ["evaluate", "rankEnds", "takeoff", "landing", "applyRecord", "obsWarn", "obsTight", "LDG_FLAPS", "ROLL_ONLY", "runwayEnds", "perfWx", "precipIn", "barWidth", "windOn"],
  { DateFormatter, Color, args: { widgetParameter: param }, config: { runsInWidget: false } });

// Calm, 20 °C, altimeter 1013.25 hPa at a sea-level field: pressure altitude ~0, AFM SL/20 °C row
const METAR = { temp: 20, dewp: 0, altim: 1013.25, wdir: 0, wspd: 0, wgst: null, rawOb: "" };
// One paved runway 18/36 at sea level, level, true headings (variation 0)
const record = (rw) => ({ lat: 35, lon: -101, elevFt: 0, magVarEast: 0, checked: "2026-12-08",
  runways: [{ ids: ["18", "36"], hdg: [180, 360], elev: [0, 0], paved: true, ...rw }] });
const run = (P, rw) => { P.applyRecord(record(rw)); return P.evaluate(METAR, 0, 0, 3600); };

test("the selected landing flap setting drives fits, ranking and worst (FLAP50)", () => {
  // SL, 20 °C, 3,600 lb: landing 100% 2,565 ft x1.25 = 3,206; 50% 2,810 x1.25 = 3,513 (AFM 5-61, 5-63)
  // LDA 3,400: fits with 100%, not with 50%. Takeoff (A/C on) 2,304 x1.25 = 2,880 fits 3,400.
  const rw = { len: 3400, lda: [3400, 3400] };
  const f100 = run(load(""), rw), f50 = run(load("FLAP50"), rw);
  assert.equal(f100.anyUsable, true);
  assert.ok(f100.best.ldg.pct < 100 && f100.best.ldgAlt.pct > 100);
  assert.equal(f50.anyUsable, false);                          // ranking follows 50%
  assert.ok(f50.best.ldg.pct > 100 && f50.best.ldgAlt.pct < 100);
  assert.equal(f50.best.worst, Math.max(f50.best.to.pct, f50.best.ldg.pct));
});

test("declared distances: both takeoff distances vs TORA (a clearway isn't counted), landing vs LDA", () => {
  const P = load("");
  const e = run(P, { len: 5000, lda: [4500, 4600], tora: [4800, 5000], toda: [5600, 5000] }).ends[0];
  assert.equal(e.tora, 4800); assert.equal(e.toda, 5600); assert.equal(e.lda, 4500);
  assert.ok(Math.abs(e.to.rollPct - (e.to.rollNeed / 4800) * 100) < 1e-9);
  assert.ok(Math.abs(e.to.obsPct - (e.to.obsNeed / 4800) * 100) < 1e-9);
  // None published (the built-in airports): TORA = TODA = length
  const d = run(P, { len: 5000, lda: [4500, 4600] }).ends[0];
  assert.equal(d.tora, 5000); assert.equal(d.toda, 5000);
});

test("non-finite or non-positive distances are invalid, never a fit", () => {
  const P = load("");
  const w0 = { hw: 0, tw: 0, xw: 0, gxw: 0 };
  for (const bad of [Infinity, NaN, 0, -100]) {
    const to = P.takeoff(0, 20, 3600, { slope: 0, paved: true, tora: bad, toda: bad, obsTO: false }, w0);
    assert.equal(to.invalid, true, `TORA ${bad}`); assert.equal(to.pct, Infinity);
    const ld = P.landing(0, 20, { slope: 0, paved: true, lda: bad }, w0, { roll: [[1, 1], [1, 1]], total: [[1, 1], [1, 1]] });
    assert.equal(ld.invalid, true, `LDA ${bad}`);
  }
});

test("fallback ranking never picks an end with an invalid calculation or no AFM data", () => {
  const P = load("");
  const end = (id, o) => ({ id, paved: true, w: { tw: 0, hw: 0 }, fits: false, xwOk: true, twOk: true, wetRef: false,
    noData: false, invalid: false, worst: 120, ...o });
  // No usable end; the invalid one has the best wind
  const r = P.rankEnds([end("A", { invalid: true, worst: Infinity, w: { tw: 0, hw: 20 } }), end("B", { w: { tw: 0, hw: 5 } })], false);
  assert.equal(r.best.id, "B");
  // Every end invalid: no best (shown as a calculation error, never as a runway)
  assert.equal(P.rankEnds([end("A", { invalid: true, worst: Infinity })], false).best, null);
});

test("ROLL mode can't hide the 50 ft takeoff distance", () => {
  // ROLL: judged on ground roll. SL 20 °C 3,600 lb A/C on: roll 1,674 x1.25 = 2,093; 50 ft 2,304 x1.25 = 2,880
  const P = load("ROLL");
  assert.equal(P.ROLL_ONLY, true);
  // LDA 4,000 so landing fits; TORA/TODA 3,000: roll 70% (fits), 50 ft 96%: tight (never green), not over
  const a = run(P, { len: 4000, lda: [4000, 4000], tora: [3000, 3000], toda: [3000, 3000] }).ends[0];
  assert.equal(a.to.basis, "roll"); assert.ok(a.to.pct <= 100 && a.fits, `roll ${a.to.pct}%`);
  assert.equal(a.obsTight, true); assert.equal(P.obsWarn(a.to), false);
  // TORA 2,700: 50 ft 107%: over (red on every size)
  const b = run(P, { len: 4000, lda: [4000, 4000], tora: [2700, 2700], toda: [2700, 2700] }).ends[0];
  assert.equal(P.obsWarn(b.to), true); assert.equal(b.obsTight, true);
  // A recorded obstacle off the departure end: the 50 ft figure is the basis there
  const c = run(P, { len: 3000, lda: [3000, 3000], obsTO: [true, true] }).ends[0];
  assert.equal(c.to.basis, "obs");
  // Default (not ROLL): always the 50 ft basis
  assert.equal(run(load(""), { len: 3000, lda: [3000, 3000] }).ends[0].to.basis, "obs");
});

// ---- TORA and TODA as separate requirements (50 ft basis) ----
// SL, 20 °C, calm, 3,600 lb, A/C on: factored roll 2,092.5 ft, factored 50 ft 2,880 ft; LDA 4,000 (landing fits)
const ROLL_NEED = 1674 * 1.25, OBS_NEED = 2304 * 1.25;
const pctOf = (need, d) => (need / d) * 100;
const ld = { len: 4000, lda: [4000, 4000] };

test("TORA = TODA: both checked, the 50 ft distance limits", () => {
  const e = run(load(""), { ...ld, tora: [3000, 3000], toda: [3000, 3000] }).ends[0];
  assert.ok(Math.abs(e.to.rollPct - pctOf(ROLL_NEED, 3000)) < 1e-9 && Math.abs(e.to.obsPct - pctOf(OBS_NEED, 3000)) < 1e-9);
  assert.equal(e.to.limit, "obs"); assert.equal(e.to.pct, e.to.obsPct); assert.ok(e.fits);
});

test("TODA longer than TORA: both takeoff distances vs TORA, worse of the two (PERF-002)", () => {
  const e = run(load(""), { ...ld, tora: [3000, 3000], toda: [4000, 4000] }).ends[0];
  assert.equal(e.toda, 4000);                                                // still read and shown
  assert.ok(Math.abs(e.to.obsPct - pctOf(OBS_NEED, 3000)) < 1e-9);          // 96.0%
  assert.ok(Math.abs(e.to.rollPct - pctOf(ROLL_NEED, 3000)) < 1e-9);         // 69.75%
  assert.equal(e.to.pct, Math.max(e.to.rollPct, e.to.obsPct)); assert.ok(e.fits);
});

test("a 50 ft distance longer than the runway never fits on a clearway (PERF-002)", () => {
  const ev = run(load(""), { ...ld, tora: [2600, 2600], toda: [5000, 5000] }), e = ev.ends[0];
  assert.ok(e.to.rollPct < 100 && e.to.obsPct > 100);                        // would fit TODA (5,000 ft)
  assert.equal(e.fits, false); assert.equal(ev.anyUsable, false);
});

test("ground roll over TORA is never made up by a long TODA", () => {
  const ev = run(load(""), { ...ld, tora: [2000, 2000], toda: [6000, 6000] }), e = ev.ends[0];
  assert.ok(e.to.rollPct > 100);                                             // 104.6%
  assert.equal(e.to.limit, "obs"); assert.equal(e.to.pct, e.to.obsPct);     // both vs TORA: the 50 ft limits
  assert.equal(e.fits, false); assert.equal(ev.anyUsable, false); assert.ok(e.worst > 100);
});

test("ground roll fits TORA but the 50 ft distance exceeds TODA: doesn't fit", () => {
  const e = run(load(""), { ...ld, tora: [2800, 2800], toda: [2800, 2800] }).ends[0];
  assert.ok(e.to.rollPct < 100 && e.to.obsPct > 100);
  assert.equal(e.to.limit, "obs"); assert.equal(e.fits, false);
});

test("ranking, margin and worst use both: a long TODA can't make a short TORA the best runway", () => {
  const P = load("");
  P.applyRecord({ lat: 35, lon: -101, elevFt: 0, magVarEast: 0, checked: "2026-12-08", runways: [
    { ids: ["18", "36"], hdg: [180, 360], elev: [0, 0], paved: true, len: 4000, lda: [4000, 4000], tora: [2000, 2000], toda: [6000, 6000] },
    { ids: ["09", "27"], hdg: [90, 270], elev: [0, 0], paved: true, len: 3600, lda: [3600, 3600] }] });
  const ev = P.evaluate(METAR, 0, 0, 3600);
  assert.equal(ev.best.id === "09" || ev.best.id === "27", true);
  assert.ok(ev.best.fits);
  for (const e of ev.ends.filter((x) => x.id === "18" || x.id === "36")) assert.ok(!e.fits && e.worst > 100);
});

test("TODA shorter than TORA is rejected, never raised to TORA", () => {
  for (const param of ["", "ROLL"]) {
    const ev = run(load(param), { ...ld, tora: [3000, 3000], toda: [2900, 3000] });
    const [a, b] = ev.ends;
    assert.equal(a.distErr, "TODA shorter than TORA"); assert.equal(a.invalid, true);
    assert.ok(Number.isNaN(a.toda) && Number.isNaN(a.tora)); assert.equal(a.fits, false);
    assert.equal(b.distErr, null); assert.equal(b.invalid, false);          // the other end is consistent
    assert.ok(ev.flags.some((f) => /18: TODA shorter than TORA/.test(f)), ev.flags.join(" | "));
  }
});

test("declared distances: missing means runway length; zero, negative, non-finite or malformed are rejected", () => {
  const P = load("");
  // Missing TODA: TODA = TORA (AIM 4-3-6); no declared distances at all: both = length
  const m = run(P, { ...ld, tora: [3500, 3500] }).ends[0];
  assert.equal(m.toda, 3500); assert.equal(m.invalid, false);
  assert.equal(run(P, ld).ends[0].tora, 4000);
  const badSets = [
    { tora: [0, 3000] }, { tora: [-3000, 3000] }, { tora: [NaN, 3000] }, { tora: [Infinity, 3000] },
    { toda: [0, 4000] }, { toda: [-4000, 4000] }, { toda: [NaN, 4000] }, { toda: [Infinity, 4000] },
    { tora: [3000] }, { tora: [3000, null] }, { toda: null }, { tora: ["abc", 3000] }, { tora: [4500, 4500] },   // last: TORA > length
  ];
  for (const d of badSets) {
    const ev = run(P, { ...ld, ...d });
    assert.equal(ev.ends.length, 2, JSON.stringify(d));                        // kept and flagged, not dropped
    for (const e of ev.ends) {
      assert.equal(e.distErr, "declared distances invalid", JSON.stringify(d));
      assert.equal(e.invalid, true); assert.equal(e.fits, false);
    }
    assert.equal(ev.best, null); assert.equal(ev.allInvalid, true);
  }
});

test("ROLL mode with declared distances: ground roll vs TORA, 50 ft vs TODA still reported", () => {
  const P = load("ROLL");
  const e = run(P, { ...ld, tora: [2000, 2000], toda: [6000, 6000] }).ends[0];
  assert.equal(e.to.basis, "roll"); assert.equal(e.to.pct, e.to.rollPct); assert.equal(e.fits, false);
  const f = run(P, { ...ld, tora: [3000, 3000], toda: [2800, 2800] });      // TODA < TORA: rejected in ROLL too
  assert.equal(f.ends[0].invalid, true);
  const g = run(P, { ...ld, tora: [3000, 3000], toda: [3000, 3000] }).ends[0];
  assert.equal(g.to.pct, g.to.rollPct); assert.equal(g.obsTight, true);       // 50 ft 96%: never green
});

// Review finding (Dec 2026): in the online fallback, a valid runway followed by null threw a TypeError
// and lost the valid runway. Malformed records are skipped and said ("some rwy records unusable").
test("online runway feed: a null record is skipped, the valid runway kept, partial data flagged", () => {
  const P = load("");
  const site = { lat: 35, lon: -101, elevFt: 0, magVarEast: 0, runways: [], exact: false,
    raw: { runways: [{ id: "18/36", dimension: "6000 x 100", surface: "ASPH" }, null, 7] } };
  P.setSite(site);
  const ends = P.runwayEnds();
  assert.deepEqual([...ends.map((e) => e.id)], ["18", "36"]);
  assert.equal(site.rwyPartial, true);
  // All well-formed: not flagged
  const ok = { ...site, raw: { runways: [{ id: "18/36", dimension: "6000 x 100", surface: "ASPH" }] }, rwyPartial: false };
  P.setSite(ok);
  assert.equal(P.runwayEnds().length, 2);
  assert.equal(ok.rwyPartial, false);
});

// Review of #151 (Dec 2026): Perf had its own density-altitude code without the shared checks. It now
// uses the shared one (TDW Runway and Large): a dewpoint above the temperature gives no density altitude
// (it had shown a wrong, higher one); a normal report gives the same value the other widgets show.
test("density altitude: the shared checks apply (impossible dewpoint: none shown)", () => {
  const P = load("");
  P.applyRecord(record({ len: 5000, lda: [5000, 5000] }));
  assert.equal(P.evaluate({ ...METAR, temp: 10, dewp: 40 }, 0, 0, 3600).da, null);
  assert.equal(P.evaluate({ ...METAR, temp: 10, dewp: "x" }, 0, 0, 3600).da, null);
  const da = P.evaluate(METAR, 0, 0, 3600).da;
  assert.ok(Number.isFinite(da) && da % 10 === 0 && da > 500 && da < 1200, `sea level, 20 °C: ${da}`);
  assert.ok(Number.isFinite(P.evaluate({ ...METAR, dewp: null }, 0, 0, 3600).da));   // no dewpoint: still shown (marked ~)
});

// Owner, 21 Dec 2026 (EDC LIFR, OVC002 3 SM, while Perf showed only calm and 15 °C): Perf shows the
// report's flight category with its ceiling and visibility, by the same rules as Large and TAF
test("perfWx: category, ceiling and visibility of the report; missing data never VFR", () => {
  const { perfWx } = load("");
  const m = (o) => ({ temp: 15, altim: 1016, wspd: 0, wdir: 0, ...o });
  const w = (o) => ({ ...perfWx(m(o)) });
  assert.deepEqual(w({ clouds: [{ cover: "OVC", base: 200 }], visib: 3 }), { cat: "LIFR", sky: "OVC002", vis: "3 SM" });
  assert.deepEqual(w({ clouds: [{ cover: "FEW", base: 3000 }, { cover: "BKN", base: 900 }], visib: "6+" }), { cat: "IFR", sky: "BKN009", vis: "6+ SM" });
  assert.deepEqual(w({ clouds: [{ cover: "SCT", base: 2500 }], visib: "1 1/2" }), { cat: "IFR", sky: "SCT025", vis: "1 1/2 SM" });
  assert.deepEqual(w({ clouds: [], cover: "CLR", visib: "10+" }), { cat: "VFR", sky: "CLR", vis: "6+ SM" });
  assert.deepEqual(w({ clouds: [], vertVis: 100, visib: "M1/4" }), { cat: "LIFR", sky: "VV001", vis: "<1/4 SM" });
  // Ceiling or visibility missing: N/A, never VFR (a reported "VFR" isn't enough)
  assert.deepEqual(w({ clouds: [{ cover: "FEW", base: 6000 }], visib: null, fltCat: "VFR" }), { cat: "UNK", sky: "FEW060", vis: "vis ?" });
  assert.deepEqual(w({ visib: 10, fltCat: "VFR" }), { cat: "UNK", sky: "sky ?", vis: "6+ SM" });
  // A known restriction still shows with the other half missing
  assert.equal(w({ clouds: [{ cover: "OVC", base: 400 }], visib: null }).cat, "LIFR");
});

// Review of #160: the same rule in Perf's category box (shared code)
// Step 1 of the audit corrections (Dec 2026)
test("WX-001 perfWx: a clear sky only in the remarks or trend is no clear sky; a worse reported category stands", () => {
  const { perfWx } = load("");
  const w = (o) => ({ ...perfWx({ ...METAR, visib: 10, clouds: [], ...o }) });
  for (const tail of ["RMK AO2 CLR BLO 120", "BECMG NSC", "TEMPO SKC", "NOSIG SKC"]) {
    const rawOb = `KAMA 041753Z 20012KT 10SM 20/00 A2992 ${tail}`;
    assert.deepEqual(w({ rawOb, fltCat: "IFR" }), { cat: "IFR", sky: "sky ?", vis: "6+ SM" }, tail);
    assert.deepEqual(w({ rawOb, fltCat: "VFR" }), { cat: "UNK", sky: "sky ?", vis: "6+ SM" }, tail);
  }
  assert.equal(w({ clouds: [{ cover: "SCT", base: 8000 }], fltCat: "IFR" }).cat, "IFR");
});
test("WX-001 protection, perfWx: a clear sky in the observation is still clear", () => {
  const { perfWx } = load("");
  assert.deepEqual({ ...perfWx({ ...METAR, visib: 10, clouds: [], fltCat: "VFR", rawOb: "KAMA 041753Z 20012KT 10SM CLR 20/00 A2992 RMK AO2" }) },
    { cat: "VFR", sky: "SKC", vis: "6+ SM" });
});
test("perfWx: lowercase cover codes read the same as capitals", () => {
  const { perfWx } = load("");
  const m = (o) => ({ temp: 15, altim: 1016, wspd: 0, wdir: 0, visib: 10, ...o });
  assert.deepEqual({ ...perfWx(m({ clouds: [{ cover: "ovc", base: 300 }] })) }, { cat: "LIFR", sky: "OVC003", vis: "6+ SM" });
  assert.equal(perfWx(m({ clouds: [{ cover: "ovc", base: null }] })).cat, "UNK");
});

test("precipIn: rain, snow and ice at the station; not vicinity weather, fog or mist", () => {
  const p = (wxString) => [...load("").precipIn({ wxString })];
  assert.deepEqual(p("-SN BR"), ["SN"]);
  assert.deepEqual(p("+TSRA"), ["RA"]);
  assert.deepEqual(p("-FZRA"), ["FZRA"]);
  assert.deepEqual(p("RASN"), ["RA", "SN"]);
  for (const none of ["VCSH", "VCTS BR", "FG", "HZ", "TS", null, undefined, ""]) assert.deepEqual(p(none), [], String(none));
});

test("below 0 °C: the 0 °C distances, with no note about it (owner, 22 Dec 2026)", () => {
  const P = load("");
  P.applyRecord(record({ len: 5000, lda: [5000, 5000] }));
  const ev = P.evaluate({ ...METAR, temp: -5, dewp: -10 }, 0, 0, 3600);
  assert.ok(ev.anyUsable && !ev.flags.some((t) => /0°C/.test(t)));
});

// Widget widths by iPhone screen width: usual published sizes (not checked on each phone); 402 measured on the owner's phone
test("barWidth: the best card fits inside the widget's margins on every iPhone size", () => {
  const P = load("");
  for (const [screen, widget] of [[375, 321], [375, 329], [390, 338], [393, 338], [402, 350], [414, 348], [414, 360], [428, 364], [430, 364]])
    for (const compact of [false, true]) {
      const card = P.barWidth(screen, false, compact) + 20;                 // 10 pt a side
      assert.ok(card <= widget - 28, `${screen}: card ${card} in ${widget - 28}`);
    }
  assert.equal(P.barWidth(402, false, false), 302);
  assert.equal(P.barWidth(430, false, false), 316);
  assert.equal(P.barWidth(1024, true, false), 316);
  assert.equal(P.barWidth(1024, true, true), 250);
});

// Owner, 23 Dec 2026 (AMA: Perf took 04 for margin, TDW Large 31 for 3 kt more headwind, plenty of room on
// both): the end most into the wind, unless it is tight
test("the runway most into the wind is picked unless it is tight; then the one with more margin", () => {
  const P = load("");
  const end = (id, hw, xw, worst, o = {}) => ({ id, paved: true, w: { tw: 0, hw }, sus: { hw, xw }, fits: true, xwOk: true, twOk: true, wetRef: false,
    noData: false, invalid: false, obsTight: false, worst, ...o });
  const pick = (ends, comp = (e) => e.sus) => { const a = P.rankEnds(ends, false, comp).best.id; assert.equal(P.rankEnds([...ends].reverse(), false, comp).best.id, a, "any order"); return a; };
  assert.equal(pick([end("31", 9, 2, 40), end("04", 6, 6, 24)]), "31");
  assert.equal(pick([end("31", 9, 2, 69.9), end("04", 6, 6, 24)]), "31");
  assert.equal(pick([end("31", 9, 2, 70), end("04", 6, 6, 24)]), "04", "tight: more margin");
  assert.equal(pick([end("31", 9, 2, 60, { obsTight: true }), end("04", 6, 6, 24)]), "04", "ROLL: the 50 ft takeoff tight");
  assert.equal(pick([end("31", 9, 2, 40, { fits: false }), end("04", 6, 6, 24)]), "04", "not usable: never picked");
  assert.equal(pick([end("17L", 9, 2, 60), end("17R", 9, 2, 40)]), "17R", "equal wind: more margin");
  assert.equal(pick([end("31", 9, 2, 40), end("04", 9, 6, 24)]), "31", "equal headwind: less crosswind");
  // The sustained wind favors 31, but gusts or a variable direction leave it well behind: not picked
  assert.equal(pick([end("31", 1, 2, 40, { sus: { hw: 9, xw: 2 } }), end("04", 6, 6, 24)]), "04");
  assert.equal(pick([end("31", 0, 0, 40), end("04", 0, 0, 24)], null), "04", "calm or variable wind: more margin");
});

// ---------- Step 2 of the audit corrections (Dec 2026) ----------
// PERF-003 (owner, D3): in ROLL mode a runway that fits both the ground roll and the 50 ft distance comes
// before one that fits the ground roll only. SL, 20 °C, 3,600 lb, A/C on (made-up runways)
const two = (P, tora, m = {}, more = []) => { P.applyRecord({ ...record({ len: 9000, lda: [9000, 9000], tora, toda: tora }), runways: [
  { ids: ["18", "36"], hdg: [180, 360], elev: [0, 0], paved: true, len: 9000, lda: [9000, 9000], tora, toda: tora }, ...more] }); return P.evaluate({ ...METAR, ...m }, 0, 0, 3600); };
test("PERF-003: ROLL mode picks the end that fits completely over one that fits the ground roll only", () => {
  const ev = two(load("ROLL"), [2400, 9000], { wdir: 180, wspd: 8 });      // 18: headwind, 50 ft doesn't fit; 36: tailwind 8, all fits
  const [a, b] = ev.ends;
  assert.ok(a.to.rollPct <= 100 && a.to.obsPct > 100 && b.to.obsPct <= 100);
  assert.deepEqual([a.rollFits, a.obsFits, b.rollFits, b.obsFits], [true, false, true, true]);
  assert.equal(ev.best.id, "36");
  assert.match(ev.differs.text, /18 — 50′ takeoff doesn't fit/);
});
test("PERF-003: with no end that fits completely, the ground-roll-only end is still picked", () => {
  const ev = two(load("ROLL"), [2400, 2400], { wdir: 180, wspd: 8 });
  assert.equal(ev.best.id, "18"); assert.equal(ev.anyUsable, true); assert.equal(ev.best.obsFits, false);
});
test("PERF-003: a complete fit never overrides the wind limits, nor pavement over grass", () => {
  // 36 fits completely but has 11 kt of tailwind: not eligible
  assert.equal(two(load("ROLL"), [2400, 9000], { wdir: 180, wspd: 11 }).best.id, "18");
  // A grass runway that fits completely isn't picked while a paved one is there
  const grass = { ids: ["17", "35"], hdg: [170, 350], elev: [0, 0], paved: false, surf: "grass", len: 9000, lda: [9000, 9000] };
  assert.ok(["18", "36"].includes(two(load("ROLL"), [2400, 2400], {}, [grass]).best.id));
});
test("PERF-003 protection: outside ROLL mode nothing changes: a 50 ft distance that doesn't fit is no fit", () => {
  const ev = two(load(""), [2400, 9000], { wdir: 180, wspd: 8 });
  assert.equal(ev.ends[0].fits, false); assert.equal(ev.best.id, "36");
  assert.equal(two(load(""), [2400, 2400], { wdir: 180, wspd: 8 }).anyUsable, false);
});
test("PERF-008 protection: called with no direction, the wind counts as full tailwind and crosswind, never headwind", () => {
  const P = load("");
  for (const wdir of [null, undefined, "abc", "VRB"]) {
    const w = P.windOn({ wdir, wspd: 12, wgst: 18, rawOb: "" }, 180, 0);
    assert.deepEqual([w.hw, w.tw, w.gxw], [0, 18, 18], String(wdir));
  }
});
test("PERF-001 protection (D2 not approved): over 10 kt of tailwind, distances are still calculated and the end refused", () => {
  const e = two(load(""), [9000, 9000], { wdir: 180, wspd: 11 }).ends[1];
  assert.equal(e.twOk, false); assert.ok(e.w.tw > 10 && Number.isFinite(e.to.pct) && Number.isFinite(e.ldg.pct));
});

// ---------- ChatGPT's review of #196 (Dec 2026) ----------
// PERF-003: "More margin" in ROLL mode, over a grid of made-up runway pairs and winds
const grid = (fn) => { const P = load("ROLL");
  for (const a of [2100, 2300, 2600, 2900, 3300, 5000]) for (const b of [2100, 2300, 2600, 2900, 3300, 5000]) for (const wdir of [170, 180, 260, 350]) for (const wspd of [2, 4, 8, 11, 24])
    fn(two(P, [a, b], { wdir, wspd }), `${a}/${b} ft, ${wdir}/${wspd}`); };
test("PERF-003: a runway that fits completely never has a ground-roll-only one as \"More margin\"", () => {
  let full = 0, only = 0;
  grid((ev, what) => {
    if (!ev.margin) return;
    if (ev.best.obsFits) { full++; assert.equal(ev.margin.obsFits, true, what); } else { only++; assert.equal(ev.margin.obsFits, false, what); }
  });
  assert.ok(only > 0, "the ground-roll-only case is reached");
});
test("PERF-003 protection: \"More margin\" always meets every eligibility rule", () => {
  let n = 0;
  grid((ev, what) => { const a = ev.margin; if (!a) return; n++;
    assert.ok(a.fits && a.rollFits && a.twOk && a.xwOk && !a.noData && !a.invalid && a.paved && a.worst < ev.best.worst - 15, what); });
  assert.ok(n > 0);
});
// PERF-007: precipitation in the raw observation when the feed's decoded weather lacks it. [] = none
const RAW = (wx, tail = "RMK AO2") => `METAR KAMA 041753Z 20012KT 6SM ${wx ? `${wx} ` : ""}OVC020 05/03 A2992 ${tail}`;
const pr = (o) => [...load("").precipIn(o)];
test("PERF-007: rain, snow or drizzle in the raw observation counts when the decoded weather is missing or empty", () => {
  for (const [wx, want] of [["RA", ["RA"]], ["-SN", ["SN"]], ["DZ", ["DZ"]], ["+TSRA", ["RA"]], ["-RASN BR", ["RA", "SN"]], ["FZDZ", ["FZDZ"]], ["SHRA", ["RA"]], ["UP", ["UP"]]])
    for (const wxString of [undefined, null, "", " "]) assert.deepEqual(pr({ wxString, rawOb: RAW(wx) }), want, `${wx}, ${JSON.stringify(wxString)}`);
});
test("PERF-007: the two disagree: precipitation in either one counts", () => {
  assert.deepEqual(pr({ wxString: "BR", rawOb: RAW("-RA BR") }), ["RA"]);
  assert.deepEqual(pr({ wxString: "RA", rawOb: RAW("SN") }), ["RA", "SN"]);
  assert.deepEqual(pr({ wxString: "RA", rawOb: RAW("BR") }), ["RA"]);
  assert.deepEqual(pr({ wxString: "-RA", rawOb: RAW("-RA") }), ["RA"]);          // said once
});
test("PERF-007 protection: precipitation only in the remarks or trend, recent, in the vicinity, or none: doesn't count", () => {
  for (const [wx, tail] of [["", "RMK AO2 RAB15E30 P0002"], ["", "RMK RA SN"], ["", "TEMPO RA"], ["", "BECMG -SN"], ["", "NOSIG RA"], ["BR", "RERA NOSIG"], ["VCSH", "RMK AO2"], ["BR", "RMK AO2"], ["FG", "RMK AO2"], ["TS", "RMK AO2"]])
    for (const wxString of [undefined, "", wx]) assert.deepEqual(pr({ wxString, rawOb: RAW(wx, tail) }), [], `${wx} ${tail}`);
  // A station whose own code reads like weather
  assert.deepEqual(pr({ wxString: "", rawOb: "METAR SNRA 041753Z 20012KT 9999 FEW020 25/20 Q1013" }), []);
  assert.deepEqual(pr({ wxString: "", rawOb: "SNRA 20012KT 9999 FEW020 25/20 Q1013" }), []);
});

// ---------- Step 5 of the audit corrections (27 Dec 2026): PERF-010, PERF-013 ----------
test("PERF-010: declared distances that aren't a list of two: no exception, that runway invalid, the others as they were", () => {
  const P = load(""), other = { ids: ["09", "27"], hdg: [90, 270], elev: [0, 0], paved: true, len: 6000, lda: [6000, 6000] };
  const go = (o) => { const r = record({ len: 5000, lda: [5000, 5000], ...o }); r.runways.push(other); P.applyRecord(r); return P.evaluate(METAR, 0, 0, 3600).ends; };
  for (const k of ["tora", "toda"]) for (const v of ["5000", 5000, {}, true, null, [], [5000], [5000, 5000, 5000], ["x", 5000], [5000, null]]) {
    const e = go({ [k]: v }), bad = e.filter((x) => x.distErr), why = `${k} ${JSON.stringify(v)}`;
    assert.deepEqual(bad.map((x) => x.id), ["18", "36"], why); assert.ok(bad.every((x) => x.invalid && !x.fits), why); assert.ok(e.filter((x) => ["09", "27"].includes(x.id)).every((x) => x.fits && !x.invalid), why);
  }
  for (const v of ["5000", 5000, {}, null]) { const e = go({ lda: v }); assert.deepEqual(e.map((x) => x.id), ["09", "27"], JSON.stringify(v)); }
});
test("PERF-013: a runway left out for its length or landing distance is counted as unusable; the others stay", () => {
  const X = loadCore(["core/airport.js", ...["settings", "afm-tables", "runway"].map((f) => `${W}/${f}.js`)], ["runwayEnds", "applyRecord", "getSite: () => SITE"], { DateFormatter, Color, args: { widgetParameter: "" }, config: { runsInWidget: false } });
  const two = (o) => { const r = record({ len: 5000, lda: [5000, 5000] }); r.runways.push({ ids: ["09", "27"], hdg: [90, 270], elev: [0, 0], paved: true, len: 6000, lda: [6000, 6000], ...o }); X.applyRecord(r); return [X.runwayEnds().map((e) => e.id).join(), !!X.getSite().rwyPartial]; };
  assert.deepEqual(two({}), ["18,36,09,27", false]);
  for (const o of [{ len: -5000 }, { len: null }, { lda: [7000, 6000] }, { lda: [0, 6000] }, { lda: "6000" }]) assert.deepEqual(two(o), ["18,36", true], JSON.stringify(o));
  assert.deepEqual(two({ hdgMag: true }), ["18,36", false], "a magnetic-only heading is named on its own");
  // The online feed: a runway with no length
  X.setSite({ raw: { runways: [{ id: "18/36", dimension: "5000x75", surface: "ASPH" }, { id: "09/27", surface: "ASPH" }, { id: "04/22", surface: "WATER" }, { id: "H1", dimension: "50x50" }] } }); assert.equal(X.runwayEnds().map((e) => e.id).join(), "18,36"); assert.equal(X.getSite().rwyPartial, true);
  X.setSite({ raw: { runways: [{ id: "18/36", dimension: "5000x75", surface: "ASPH" }, { id: "04/22", surface: "WATER" }, { id: "09/27", closed: true }, { id: "H1", dimension: "50x50" }] } }); X.runwayEnds(); assert.ok(!X.getSite().rwyPartial, "water, closed and helipads aren't damage");
});
