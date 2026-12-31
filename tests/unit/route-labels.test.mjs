// Labels of the hazard boxes on TDW Route's chart (S204-F05, D10, D11, D19, D28, D29; reviews B-R05 and B-R06, Dec
// 2026): never over another label, your route line, the altitude, 0°C or a PIREP. The placing on its own, then the
// built script with every drawing call checked. Weather is made up; text widths are estimates, so whether the
// words fit on a phone or iPad is for a device check. TDW_TEST_SCRIPTS: another scripts folder (an older release).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync, execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";
import { loadCore, Color } from "./load-core.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), SCRIPTS = process.env.TDW_TEST_SCRIPTS || path.join(HERE, "..", "..", "scripts");
const HAS = fs.readFileSync(path.join(HERE, "../../src/widgets/route/draw.js"), "utf8").includes("function placeHazardLabels(");
const D = HAS ? loadCore(["core/airport.js", "widgets/route/settings.js", "widgets/route/setup.js", "widgets/route/draw.js"], ["placeHazardLabels", "labelW", "fitRows", "placeLines"], { Color, ROUTE_TOKENS: null, args: { widgetParameter: "" }, config: { runsInWidget: false } }) : {};
// ROW: one row to the next. The real sizes are larger (B-V03): the dark backing is 19 px high and the box the text is
// drawn in 20, so a label's backing covers the bottom 2 px of the row above it, and the text boxes share 3. Capital
// letters end about 4 px above a row's end, so no letter should be covered; only a device shows that
const AREA = { x0: 46, x1: 600, y0: 26, y1: 268 }, ROW = 17, BACK = 19, TEXT = 20;
const turb = (x0, x1, y0, y1, o = {}) => ({ h: {}, kind: `TURB-${o.hl || "HI"}`, base: 0, top: null, name: "TURB", hl: "HI", x0, x1, y0, y1, above: null, hit: false, ...o });
const ice = (x0, x1, y0, y1, o = {}) => ({ h: {}, kind: "ICE", base: 0, top: null, name: "ICE", hl: null, x0, x1, y0, y1, above: null, hit: true, ...o });
const over = (x0, x1, o = {}) => turb(x0, x1, 26, 26, { above: 24000, base: o.above || 24000, ...o });
const place = (boxes, blocked = () => false) => D.placeHazardLabels(boxes, AREA, blocked);
const txt = (l) => Array.from(l, (p) => p.text), at = (l, b) => Array.from(l).filter((p) => p.box === b);
const clash = (l) => { const a = Array.from(l); return a.some((p, i) => a.some((q, j) => j > i && p.x < q.x + D.labelW(q.text) && q.x < p.x + D.labelW(p.text) && p.y < q.y + ROW && q.y < p.y + ROW)); };

test("D28: turbulence above the chart gets its own top row with its real height; ICE one row down in its box; either order", () => {
  const i = ice(46, 130, 26, 120), t = over(46, 135);
  for (const l of [place([i, t]), place([t, i])]) {
    assert.deepEqual(at(l, t).map((p) => [p.text, p.y]), [["↑TURB FL240", 28]]); assert.deepEqual(at(l, i).map((p) => [p.text, p.y]), [["ICE", 45]]); assert.ok(!clash(l));
  }
});
test("D28: a label above the chart never costs a box on the chart its label", () => {
  const i = ice(46, 130, 26, 44), t = over(46, 135), l = place([t, i]);       // room for one row only
  assert.deepEqual(at(l, i).map((p) => [p.text, p.y]), [["ICE", 28]]); assert.ok(!clash(l));
  assert.ok(at(l, t).every((p) => p.y > 28));
});
test("hazards at your altitude are labelled first when there isn't room for both", () => {
  const a = ice(46, 90, 26, 44, { hit: false }), b = ice(46, 90, 26, 44, { name: "TURB", hit: true });
  for (const bs of [[a, b], [b, a]]) assert.deepEqual(txt(place(bs)), ["TURB"]);
});
test("D10, D19: TURB HI, else HI under TURB, else HI, else HI beside the box; LO the same", () => {
  for (const hl of ["HI", "LO"]) {
    assert.deepEqual(txt(place([turb(100, 180, 60, 160, { hl })])), [`TURB ${hl}`]);
    const two = place([turb(100, 150, 60, 160, { hl })]); assert.deepEqual(txt(two), ["TURB", hl]); assert.equal(two[1].y - two[0].y, ROW); assert.equal(two[0].x, two[1].x);
    assert.deepEqual(txt(place([turb(100, 150, 60, 80, { hl })])), [hl], "too low for two rows");
    assert.deepEqual(txt(place([turb(100, 130, 60, 160, { hl })])), [hl]);
    const s = place([turb(100, 112, 60, 160, { hl })]); assert.deepEqual(txt(s), [hl]); assert.equal(s[0].x, 118);
    const left = place([turb(585, 598, 60, 160, { hl })]); assert.deepEqual(txt(left), [hl]); assert.ok(left[0].x + D.labelW(hl) <= 585, "at the right edge: on the left of the box");
  }
});
test("D19: beside a very narrow box only where no other box is; else no label", () => {
  const t = turb(100, 112, 60, 160);
  const r = place([t, ice(113, 200, 50, 200)]); assert.deepEqual(at(r, t).map((p) => [p.text, p.x < 100]), [["HI", true]], "the free side");
  assert.equal(at(place([t, ice(113, 200, 50, 200), ice(60, 99, 50, 200)]), t).length, 0, "no free side");
  assert.equal(place([t], () => true).length, 0, "nothing free at all");
});
test("two boxes at the same height: two rows, one under the other, however wide; further right only when no row is free", () => {
  for (const x1 of [135, 400]) {
    const l = place([ice(46, x1, 26, 160), turb(46, x1, 26, 110)]);
    assert.deepEqual(txt(l), ["ICE", "TURB HI"]); assert.deepEqual(Array.from(l, (p) => [p.x, p.y]), [[50, 28], [50, 45]]);
  }
  const l = place([ice(46, 400, 26, 44), turb(46, 400, 26, 44)]); assert.deepEqual(txt(l), ["ICE", "TURB HI"]); assert.equal(l[1].y, 28); assert.ok(l[1].x > 50);
});
test("a sweep of boxes, up to four at once: no label over another, off the chart, on something blocked, or (boxes with no HI or LO form) outside its own box", () => {
  let n = 0, seed = 7; const rnd = (a, b) => { seed = (seed * 1103515245 + 12345) % 2147483648; return a + (seed / 2147483648) * (b - a); };
  for (let k = 0; k < 6000; k++) {
    const boxes = Array.from({ length: 1 + (k % 4) }, () => { const x0 = rnd(46, 590), x1 = Math.min(600, x0 + rnd(4, 220)), y0 = rnd(26, 240), y1 = Math.min(268, y0 + rnd(3, 150)), kind = rnd(0, 4);
      return kind < 1 ? over(x0, x1, { above: 20000 + Math.floor(rnd(0, 20)) * 1000 }) : kind < 2 ? ice(x0, x1, y0, y1, { hit: rnd(0, 1) > 0.5 }) : turb(x0, x1, y0, y1, { hl: kind < 3 ? "HI" : "LO", hit: rnd(0, 1) > 0.5 }); });
    const z = [rnd(46, 500), rnd(26, 240), 60, 20], hit = (x, y, w, h) => x < z[0] + z[2] && x + w > z[0] && y < z[1] + z[3] && y + h > z[1], l = place(boxes, hit);
    assert.ok(!clash(l), `overlap ${k}`);
    for (const p of l) { const w = D.labelW(p.text); n++;
      assert.ok(p.x >= 46 && p.x + w <= 600.001 && p.y >= 26 && p.y + ROW <= 268.001, `off the chart ${k}`); assert.ok(!hit(p.x, p.y, w, ROW), `blocked ${k}`);
      if (p.box.above === null && !p.box.hl) assert.ok(p.x >= p.box.x0 - 33 && p.x <= p.box.x1 && p.y >= p.box.y0, `ICE outside its box ${k}`);
      if (p.box.hl && p.box.above === null) assert.match(p.text, new RegExp(`^(TURB|TURB ${p.box.hl}|${p.box.hl})$`)); }
    // Never "TURB" without its HI or LO
    for (const b of boxes.filter((x) => x.hl && x.above === null)) { const t = at(l, b).map((p) => p.text).join(" "); assert.ok(t === "" || t.endsWith(b.hl), t); }
    const alone = new Set(Array.from(place(boxes.filter((b) => b.above === null), hit), (p) => p.box)); for (const b of alone) assert.ok(at(l, b).length, `a label above the chart cost one on it ${k}`);
  }
  assert.ok(n > 5000);
});

// ---- One fixed order (B-V02, 30 Dec 2026) ----
const perms = (l) => (l.length < 2 ? [l] : l.flatMap((x, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map((p) => [x, ...p])));
const other = (kind, name, o = {}) => ({ h: {}, kind, base: 0, top: 40000, name, hl: null, x0: 46, x1: 400, y0: 26, y1: 268, above: null, hit: false, ...o });
const W = { x0: 46, x1: 400, y0: 26, y1: 200 };
test("B-V02: every mix of kinds on one stretch, in every order of the list: the same labels in the same places", () => {
  const all = [ice(46, 400, 26, 200, { hit: false }), turb(46, 400, 26, 200), turb(46, 400, 26, 200, { hl: "LO" }), other("SIG-CONVECTIVE", "CONVECTIVE"), other("SIG-ICE", "ICE"), other("SIG-TURB", "TURB"), other("CWA-TS", "CWA TS"), other("CWA-TURB", "CWA TURB"),
    over(46, 400), over(46, 400, { hl: "LO" }), over(46, 400, { kind: "ICE", name: "ICE", hl: null })];
  const key = (l, bs) => Array.from(l, (p) => `${bs.indexOf(p.box)} ${p.text} ${p.x} ${p.y}`).sort().join("|");
  let n = 0;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const p = [all[i], all[j]]; assert.equal(key(place(p), all), key(place([p[1], p[0]]), all), `${all[i].kind} ${all[j].kind}`); n++;
    for (let k = j + 1; k < all.length; k++) { const t = perms([...p, all[k]]).map((x) => key(place(x), all)); assert.equal(new Set(t).size, 1, `${all[i].kind} ${all[j].kind} ${all[k].kind}`); n++; } }
  assert.equal(n, 55 + 165);
});
test("B-V02: the order: at your altitude, then ICE, TURB HI, TURB LO, SIGMETs, CWAs; within a kind lower base, lower top, further left", () => {
  const rows = (bs) => Array.from(place(bs)).sort((a, b) => a.y - b.y || a.x - b.x).map((p) => p.box);
  const say = (want) => { for (const p of [want, [...want].reverse()]) assert.deepEqual(rows(p).map((b) => want.indexOf(b)), want.map((_, i) => i)); };
  say([ice(46, 400, 26, 200, { hit: false }), turb(46, 400, 26, 200), turb(46, 400, 26, 200, { hl: "LO" }), other("SIG-CONVECTIVE", "CONVECTIVE"), other("SIG-TURB", "TURB"), other("CWA-TS", "CWA TS"), other("CWA-TURB", "CWA TURB")]);
  say([other("CWA-TS", "CWA TS", { hit: true }), ice(46, 400, 26, 200, { hit: false })]);
  say([over(46, 400, { above: 24000, top: 34000 }), over(46, 400, { above: 26000, top: 38000 })]);
  say([over(46, 400, { above: 24000, top: 30000 }), over(46, 400, { above: 24000, top: 34000 }), over(46, 400, { above: 24000, top: null })]);
  say([turb(46, 400, 26, 200, { base: 5000, top: 20000 }), turb(46, 400, 26, 200, { base: 8000, top: 20000 })]);
  say([ice(46, 390, 26, 200), ice(48, 390, 26, 200)]);
});
test("B-V02: a sweep of up to four boxes in every order: the same labels", () => {
  let seed = 11; const rnd = (a, b) => { seed = (seed * 1103515245 + 12345) % 2147483648; return a + (seed / 2147483648) * (b - a); };
  for (let k = 0; k < 1500; k++) {
    const bs = Array.from({ length: 2 + (k % 3) }, () => { const x0 = 46 + 30 * Math.floor(rnd(0, 4)), x1 = x0 + 20 + 30 * Math.floor(rnd(0, 5)), y0 = 26 + 20 * Math.floor(rnd(0, 3)), y1 = y0 + 10 + 20 * Math.floor(rnd(0, 5)), o = { hit: rnd(0, 1) > 0.5, base: 1000 * Math.floor(rnd(0, 3)), top: 1000 * Math.floor(rnd(10, 13)) }, t = rnd(0, 5);
      return t < 1 ? over(x0, x1, { above: 20000 + o.base, base: 20000 + o.base, top: o.top + 20000 }) : t < 2 ? ice(x0, x1, y0, y1, o) : t < 3 ? turb(x0, x1, y0, y1, o) : t < 4 ? turb(x0, x1, y0, y1, { ...o, hl: "LO" }) : other("SIG-TURB", "TURB", { ...o, x0, x1, y0, y1 }); });
    const key = (l) => Array.from(l, (p) => `${p.text} ${p.x} ${p.y}`).sort().join("|"), all = perms(bs).map((p) => key(place(p)));
    assert.equal(new Set(all).size, 1, `${k}: ${[...new Set(all)].join(" // ")}`);
  }
});

// ---- Lines under the chart ----
test("D11: among hazards of equal rank and priority, one with no label on the chart gets a line first; ranks and priorities stay", () => {
  const L = (id, pri, rank, unlabelled = false, hz = true) => ({ id, pri, rank, unlabelled, hz }), ids = (s) => [...s].map((x) => x.id);
  const a = L("a", 45, 15), b = L("b", 45, 15, true), c = L("c", 45, 20), d = L("d", 80, 25), e = L("e", 60, undefined, false, false);
  assert.deepEqual(ids(D.fitRows([d, c, a, b], 3)), ["d", "c", "b"]);
  assert.deepEqual(ids(D.fitRows([d, L("c", 45, 20), a, L("x", 45, 10, true)], 3)), ["d", "c", "a"], "a lower rank never passes a higher one");
  assert.deepEqual(ids(D.fitRows([d, e, a, b], 3)), ["d", "e", "b"]); assert.deepEqual(ids(D.fitRows([d, c, a], 2)), ["d", "c"]);
  // Making room for the count takes the last in the same order: not the one with no label
  const p = D.placeLines([d, a, b, { id: "t", pri: 92, rank: 50, hz: true, terr: true }, L("z", 45, 15)], false, () => 4); assert.ok(p.shown.has(b)); assert.ok(!p.shown.has(a) || p.shown.has(b));
  assert.equal(p.hz, 5 - p.shown.size);
});

// ---- The built script ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-labels-")), CASES = path.join(tmp, "cases.mjs"), OPS = path.join(tmp, "ops.json");
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const box = (e, w = -102.5) => [{ lat: 34, lon: w }, { lat: 34, lon: e }, { lat: 36.5, lon: e }, { lat: 36.5, lon: w }];
const G = (hazard, base, top, e, w) => ({ hazard, base, top, coords: box(e, w) });
const RUN = path.join(HERE, "..", "harness", "run-one.mjs"), ROUTE = path.join(SCRIPTS, "TDW Route.js");
const prep = (gairAdd, o, cases, ops) => { fs.writeFileSync(cases, `export const CASES = ${JSON.stringify([{ name: "x", widget: "TDW Route", family: "large", param: "TDW SNL 13500", now: "2026-12-04T02:00:30Z", ...o, world: { gairOnly: true, gairAdd, ...(o.world || {}) } }])};`);
  fs.rmSync(ops, { force: true }); return { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: cases, TDW_TEST_DRAWINGS: ops }; };
const show = (gairAdd, o = {}) => { const r = spawnSync(process.execPath, [RUN, ROUTE, "x"], { encoding: "utf8", env: prep(gairAdd, o, CASES, OPS) }); assert.equal(r.status, 0, r.stderr); return read(r.stdout, OPS); };
// The same, many at once (each run mostly waits): jobs: [[gairAdd, options], ...] -> their results in order
async function showAll(jobs) {
  const out = []; let next = 0;
  await Promise.all(Array.from({ length: 8 }, async () => { while (next < jobs.length) { const n = next++, c = path.join(tmp, `c${n}.mjs`), f = path.join(tmp, `o${n}.json`);
    const r = await promisify(execFile)(process.execPath, [RUN, ROUTE, "x"], { env: prep(jobs[n][0], jobs[n][1] || {}, c, f), maxBuffer: 1e8 }); out[n] = read(r.stdout, f); } }));
  return out;
}
const read = (stdout, file) => {
  assert.ok(!/^CRASH /m.test(stdout), stdout.slice(0, 300));
  const ops = JSON.parse(fs.readFileSync(file, "utf8")), texts = [], backs = [], marks = []; let fill = "", stroke = "", lastRect = null, font = 0, path0 = null, lw = 0, route = null;
  ops.forEach(([k, ...a], i) => {
    if (k === "setFillColor") fill = a[0]; else if (k === "setStrokeColor") stroke = a[0]; else if (k === "setLineWidth") lw = a[0]; else if (k === "setFont") font = Number(String(a[0]).match(/[\d.]+$/)[0]);
    else if (k === "fillRect") { lastRect = a[0]; if (/0B1220/.test(fill)) backs.push({ r: a[0], i }); }
    else if (k === "addPath") path0 = a[0];
    else if (k === "strokePath" && lw === 3) route = { p: path0, i };
    else if (k === "fillEllipse" && a[0][2] >= 10) marks.push({ r: a[0], i });
    else if (k === "drawTextInRect") texts.push({ t: a[0], x: a[1][0], y: a[1][1], w: a[0].length * font * 0.65, h: a[1][3], i, back: backs.find((b) => b.i > i - 8 && b.i < i && b.r[0] === a[1][0] - 3 && b.r[1] === a[1][1]) });
  });
  const lines = [...stdout.matchAll(/^ *"(.*)"  \{\w+ [\d.]+; #/gm)].map((m) => m[1]).filter((x) => /AIRMET|SIGMET|hidden|hazard/.test(x));
  return { texts, haz: texts.filter((x) => /^(↑|ICE$|TURB|HI$|LO$|CONVECTIVE|CWA|TS)/.test(x.t)), backs, marks, route, lines };
};
// The real sizes: how many px two things share up and down where they share any width
const shared = (a, b) => (a.x < b.x + b.w && b.x < a.x + a.w ? Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) : 0);
const hit = (a, b) => shared(a, b) > 0, rect = (r) => ({ x: r[0], y: r[1], w: r[2], h: r[3] });
const check = (s) => {
  for (let i = 0; i < s.haz.length; i++) {
    const a = s.haz[i];
    assert.ok(a.back, `"${a.t}" has no dark backing`);
    const back = rect(a.back.r); assert.equal(back.h, BACK); assert.equal(a.h, TEXT);
    // Another hazard label: at most the 2 px (backing) and 3 px (text box) of the next row. Anything else: nothing
    for (const b of s.haz) if (b !== a) { assert.ok(shared(back, rect(b.back.r)) <= BACK - ROW, `backing of "${a.t}" over "${b.t}"`); assert.ok(shared(a, b) <= TEXT - ROW, `"${a.t}" over "${b.t}"`); }
    for (const b of s.texts) if (!s.haz.includes(b) && b.y >= 26 && b.x >= 46) assert.ok(!hit(back, { ...b, h: b.h - 3 }), `backing of "${a.t}" on "${b.t}"`);
    assert.ok(a.i < s.route.i, "drawn before the route line, so its backing can't cover it");
    for (const m of s.marks) assert.ok(!hit(a, { x: m.r[0], y: m.r[1], w: m.r[2], h: m.r[3] }), `"${a.t}" over a PIREP`);
    const p = s.route.p.filter((q) => q[0] !== "c"); for (let k = 1; k < p.length; k++) for (let f = 0; f <= 1; f += 0.25) { const x = p[k - 1][1] + (p[k][1] - p[k - 1][1]) * f, y = p[k - 1][2] + (p[k][2] - p[k - 1][2]) * f; assert.ok(!(x > a.x - 3 && x < a.x + a.w && y > a.y - 1 && y < a.y + a.h), `"${a.t}" on the route line`); }
  }
};
const names = (s) => s.haz.map((x) => x.t);
test("F05: the owner's iPad case (ice 12,000-FL200, turbulence FL240-FL340 on the same stretch): both readable, in either order", () => {
  const a = [G("ICE", "120", "200", -101.1), G("TURB-HI", "240", "340", -101.0)];
  for (const g of [a, [...a].reverse()]) { const s = show(g); check(s); assert.deepEqual(names(s).sort(), ["ICE", "↑TURB FL240"]); const [i, t] = ["ICE", "↑TURB FL240"].map((n) => s.haz.find((x) => x.t === n)); assert.ok(i.y > t.y); }
});
test("F05: the chart's ceiling exactly: base at it is above, base just under or a top through it is on the chart", () => {
  for (const [b, t, want] of [["200", "340", "↑TURB FL200"], ["199", "340", "TURB HI"], ["150", "340", "TURB HI"], ["150", "200", "TURB HI"], ["201", "340", "↑TURB FL201"]]) { const s = show([G("TURB-HI", b, t, -100.6)]); check(s); assert.deepEqual(names(s), [want], b); }
});
test("F05: short and very narrow boxes say HI or LO; never TURB alone", () => {
  for (const [k, b, t, hl] of [["TURB-HI", "150", "340", "HI"], ["TURB-LO", "SFC", "150", "LO"]]) {
    let s = show([G(k, b, t, -101.35)]); check(s); assert.deepEqual(names(s), ["TURB", hl]);
    s = show([G(k, b, t, -101.2, -101.35)]); check(s); assert.deepEqual(names(s), [hl]);
  }
});
test("F05: separate stretches of one area each get a label, and count as one hazard", () => {
  const far = { hazard: "TURB-HI", base: "150", top: "340", coords: [[34, -102.5], [34, -97], [36.5, -97], [36.5, -99], [34.6, -99], [34.6, -101], [36.5, -101], [36.5, -102.5]].map(([lat, lon]) => ({ lat, lon })) };
  const s = show([far]); check(s); assert.deepEqual(names(s), ["TURB HI", "TURB HI"]);
  assert.equal(s.lines.filter((l) => /TURB/.test(l)).length, 1); assert.ok(!s.lines.some((l) => /hazards?\)/.test(l)), s.lines.join("\n"));
});
test("F05: a crowded chart: SIGMET, CWA, ice, turbulence high, low and above: nothing over anything", () => {
  const sg = (o) => ({ hazard: "CONVECTIVE", severity: "1", altitudeLow1: 0, altitudeHi1: 40000, airSigmetType: "SIGMET", coords: box(-99.4), ...o });
  for (const p of ["TDW SNL 13500", "TDW SNL 9500", "TDW SNL FL230 IFR", "TDW APA 15500 IFR"]) {
    const s = show([G("ICE", "080", "200", -100.8), G("TURB-HI", "180", "340", -100.9), G("TURB-LO", "SFC", "120", -101.2), G("TURB-HI", "300", "400", -100.2), G("ICE", "120", "180", -98, -99)], { param: p, world: { sigmets: [sg({})], cwas: [{ hazard: "TS", base: 0, top: 45000, coords: box(-98.4, -99.2) }] } });
    check(s); assert.ok(s.haz.length >= 3, names(s).join());
  }
});
test("F05 protection: one wide box: the same words in the same corner as before", () => {
  const s = show([G("ICE", "150", "190", -98)]), t = s.haz[0]; assert.deepEqual(names(s), ["ICE"]); assert.equal(t.x, 50); 
});
// ---- One fixed order in the built widget (B-V02), and the real row sizes (B-V03) ----
const spot = (s) => s.haz.map((x) => `${x.t} ${Math.round(x.x)} ${x.y}`).sort();
const WX = { SIG: (h, lo, hi) => ({ hazard: h, severity: "1", altitudeLow1: lo, altitudeHi1: hi, airSigmetType: "SIGMET", coords: box(-99.4) }), CWA: (h) => ({ hazard: h, base: 0, top: 45000, coords: box(-99.4) }) };
test("B-V02: two turbulence areas above the chart (FL240-340, FL260-380) on one stretch: the lower base first, whatever the list's order", () => {
  const a = [G("TURB-HI", "240", "340", -100.6), G("TURB-HI", "260", "380", -100.6)];
  for (const g of [a, [...a].reverse()]) { const s = show(g); check(s); assert.deepEqual(s.haz.map((x) => [x.t, x.y]).sort((x, y) => x[1] - y[1]).map((x) => x[0]), ["↑TURB FL240", "↑TURB FL260"]); }
});
test("B-V02: every pair of kinds in the built widget, the list in both orders: the same labels in the same places, the same lines and hidden counts", async () => {
  const K = { ICE: ["g", G("ICE", "080", "200", -99.4)], ICE2: ["g", G("ICE", "100", "180", -99.4)], HI: ["g", G("TURB-HI", "140", "200", -99.4)], HI2: ["g", G("TURB-HI", "120", "340", -99.4)], LO: ["g", G("TURB-LO", "SFC", "150", -99.4)], LO2: ["g", G("TURB-LO", "SFC", "120", -99.4)], UP: ["g", G("TURB-HI", "240", "340", -99.4)], UPICE: ["g", G("ICE", "220", "260", -99.4)],
    SC: ["s", WX.SIG("CONVECTIVE", 0, 40000)], ST: ["s", WX.SIG("TURB", 10000, 30000)], ST2: ["s", WX.SIG("TURB", 12000, 18000)], CT: ["c", WX.CWA("TS")], CU: ["c", WX.CWA("TURB")] };
  const go = (l) => [l.filter((x) => x[0] === "g").map((x) => x[1]), { world: { sigmets: l.filter((x) => x[0] === "s").map((x) => x[1]), cwas: l.filter((x) => x[0] === "c").map((x) => x[1]) } }];
  const ks = Object.keys(K), pairs = ks.flatMap((x, i) => ks.slice(i + 1).map((y) => [K[x], K[y]])), done = await showAll(pairs.flatMap((p) => [go(p), go([...p].reverse())])); let n = 0;
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
    const a = done[2 * n], b = done[2 * n + 1]; check(a); check(b); n++;
    assert.deepEqual(spot(a), spot(b), `${ks[i]} ${ks[j]}`); assert.ok(a.haz.length >= 1);
    // The lines under the chart keep the list's order among equals, as before; the same lines and the same count hidden
    const bare = (l) => l.map((x) => x.replace(/^\S+ (\(\+\d+ hazards?\) )?/, "")).sort(), hid = (l) => l.map((x) => (x.match(/\+\d+ hazards?/) || [""])[0]).join("");
    assert.deepEqual(bare(a.lines), bare(b.lines), `${ks[i]} ${ks[j]}`); assert.equal(hid(a.lines), hid(b.lines), `${ks[i]} ${ks[j]}`);
  }
  assert.equal(n, 78);
});
test("B-V03: three label rows, one under the other: rows 17 px apart, each backing over the bottom 2 px of the row above; nothing else", () => {
  const s = show([G("ICE", "080", "200", -100.4), G("TURB-HI", "120", "200", -100.4), G("TURB-HI", "240", "340", -100.3)]); check(s);
  const l = [...s.haz].sort((a, b) => a.y - b.y); assert.deepEqual(l.map((x) => x.t), ["↑TURB FL240", "ICE", "TURB HI"]);
  for (let i = 1; i < l.length; i++) { assert.equal(l[i].y - l[i - 1].y, ROW); assert.equal(l[i].x, l[0].x); assert.equal(shared(rect(l[i].back.r), rect(l[i - 1].back.r)), 2); assert.equal(shared(l[i], l[i - 1]), 3); }
});
