// TDW Perf's runway evaluation (src/widgets/perf.js evaluate / rankEnds): declared distances,
// finite checks, fallback ranking, ROLL mode and the landing flap setting. Synthetic runway records
// (not real airports) so each case isolates one rule. Numbers checked by hand against the AFM tables.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore, DateFormatter, Color } from "./load-core.mjs";

const W = "widgets/perf.js";
const load = (param) => loadCore(["core/airport.js",
  { file: W, from: "// ---------- Settings ----------", to: "// ---------- Widget ----------" }],
  ["evaluate", "rankEnds", "takeoff", "landing", "applyRecord", "obsWarn", "obsTight", "LDG_FLAPS", "ROLL_ONLY"],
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

test("declared distances: ground roll vs TORA, 50 ft takeoff vs TODA, landing vs LDA", () => {
  const P = load("");
  const e = run(P, { len: 5000, lda: [4500, 4600], tora: [4800, 5000], toda: [5600, 5000] }).ends[0];
  assert.equal(e.tora, 4800); assert.equal(e.toda, 5600); assert.equal(e.lda, 4500);
  assert.ok(Math.abs(e.to.rollPct - (e.to.rollNeed / 4800) * 100) < 1e-9);
  assert.ok(Math.abs(e.to.obsPct - (e.to.obsNeed / 5600) * 100) < 1e-9);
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
