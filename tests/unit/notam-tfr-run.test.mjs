// TDW NOTAM run whole (the built script, in the simulated Scriptable of tests/harness), small, medium and
// large: TFRs whose details are missing, unreadable or out of date (NOTAM-001, Dec 2026). The airport has no
// NOTAMs in any of these runs, so only the TFRs can hold back green; the control shows that green does appear.
// Each test protects what the widget already does. The TFRs are made up, near or far from TDW.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "..", ".."), SCRIPTS = process.env.TDW_TEST_SCRIPTS || path.join(ROOT, "scripts");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-notamtfr-")), CASES = path.join(tmp, "cases.mjs");
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const SIZES = ["small", "medium", "large"];
const NO_NOTAMS = { notamDrop: JSON.parse(fs.readFileSync(path.join(HERE, "..", "fixtures", "notam-tdw.json"), "utf8")).notam.KTDW.notamList.map((n) => n.notamNumber) };

// Any color that looks green, text or background, whatever the widget calls it
const isGreen = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return g > r + 30 && g > b + 30; };
const show = (family, tfr, o = {}) => {
  const c = { name: "x", widget: "TDW NOTAM", family, param: "", now: "2026-12-04T02:00:30Z", fixedClock: true, world: { ...NO_NOTAMS, tfr } };
  // o.then: the TFR service on a second run, o.gapMin minutes later, with what the first one saved
  if (o.then) Object.assign(c, { runs: 2, gapMin: o.gapMin, worldSecondRun: { tfr: o.then } });
  fs.writeFileSync(CASES, `export const CASES = ${JSON.stringify([c])};`);
  const r = spawnSync(process.execPath, [path.join(HERE, "..", "harness", "run-one.mjs"), path.join(SCRIPTS, "TDW NOTAM.js"), "x"], { encoding: "utf8", env: { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: CASES } });
  assert.equal(r.status, 0, r.stderr); assert.ok(!/^CRASH /m.test(r.stdout), r.stdout.slice(0, 300));
  const body = r.stdout.split("\nrequests:")[0], text = [...body.matchAll(/^ *"(.*)"  \{/gm)].map((m) => m[1]);
  assert.ok(text.length > 3, body);
  return { text, all: text.join("\n"), green: body.split("\n").filter((l) => (l.match(/#[0-9A-F]{6}/g) || []).some(isGreen)) };
};

// ---- Made-up TFRs ----
const listed = (id, state = "TX", mod = "12/04/2026 01:00:00") => ({ notam_id: id, type: "HAZARDS", state, description: "x", mod_date: mod });
const point = (la, lo) => `<Avx><geoLat>${la}</geoLat><geoLong>${lo}</geoLong></Avx>`;
const box = (la, lo) => [[0, 0], [0, 0.1], [0.1, 0.1], [0.1, 0]].map(([a, b]) => point(`${(la + a).toFixed(4)}N`, `${(lo + b).toFixed(4)}W`));
const xml = (id, inside) => `<XNOTAM-Update><noSeqNo>${id.slice(2)}</noSeqNo><dateIndexYear>2026</dateIndexYear><Group><Add><Not>${inside}</Not></Add></Group></XNOTAM-Update>`;
const area = (pts) => "<TFRAreaGroup><aseTFRArea><valDistVerLower>0</valDistVerLower><uomDistVerLower>FT</uomDistVerLower><codeDistVerLower>HEI</codeDistVerLower><valDistVerUpper>5000</valDistVerUpper><uomDistVerUpper>FT</uomDistVerUpper><codeDistVerUpper>ALT</codeDistVerUpper></aseTFRArea>" +
  `<dateEffective>2026-12-03T00:00:00</dateEffective><dateExpire>2026-12-10T00:00:00</dateExpire><abdMergedArea>${pts.join("")}</abdMergedArea></TFRAreaGroup>`;
const NEAR = box(35.4, 101.8), FAR = box(31.2, 100.4);     // about 14 nm and 240 nm from TDW
const A = "6/4001", B = "6/4002";

// ---- What every one of these must do, in every size ----
const PARTIAL = { small: /⚠️ NOTAMs ✓ · TFRs partial · /, medium: (why) => new RegExp(`^⚠️ TFRs PARTIAL \\(${why}\\) `, "m"), large: (why) => new RegExp(`^⚠️ NOTAMs CURRENT .* · TFRs PARTIAL \\(${why}\\) `, "m") };
const notClean = (r, why) => {
  assert.deepEqual(r.green, [], `green: ${why}`);
  assert.doesNotMatch(r.all, /No priority NOTAMs or mapped TFRs found|None now or within|No mapped TFRs found within 50 nm$/m, why);
};
const partial = (size, r, reason, why) => {
  notClean(r, why);
  assert.match(r.all, size === "small" ? PARTIAL.small : PARTIAL[size](reason), why);
  if (size === "large") return;
  assert.match(r.all, size === "small" ? /Get a full briefing/ : /Can't confirm: get a full briefing/, why);
  assert.match(r.all, /^TFR check incomplete$/m, why);
};

for (const size of SIZES) {
  test(`NOTAM-001 control (${size}): every TFR's details load and none is near: green, and it says so`, () => {
    const all = { list: [listed(A), listed(B)], detail: { [A]: xml(A, area(FAR)), [B]: xml(B, area(FAR)) } };
    // Also half an hour later, with the details saved by the first run and a new list
    for (const r of [show(size, all), show(size, all, { then: all, gapMin: 30 })]) {
      assert.ok(r.green.length > 0, r.all);
      assert.match(r.all, size === "large" ? /^No mapped TFRs found within 50 nm$/m : /^No priority NOTAMs or mapped TFRs found$/m);
      assert.doesNotMatch(r.all, /⚠️|partial|cached|incomplete|unread|can't confirm|get a full briefing/i);
      if (size !== "large") assert.match(r.all, /^None now or within 24 h$/m);
    }
  });

  test(`NOTAM-001 1 (${size}): one TFR's details can't be loaded and no copy is saved`, () => {
    // Wherever the list says it is: an unread TFR is never excused as far away (FL) or nationwide (USA)
    for (const state of ["TX", "FL", "USA"]) {
      const r = show(size, { list: [listed(A, state)], detail: {} });
      partial(size, r, "1 unread", state);
      if (size === "large") assert.match(r.all, /^No mapped TFRs found within 50 nm \(partial data\)$/m, state);
    }
  });

  test(`NOTAM-001 2 (${size}): details with a damaged outline, or with no area structure`, () => {
    const bad = {
      "every coordinate unreadable": area(NEAR.map(() => point("35.4", "abc"))),
      "one coordinate unreadable": area([...NEAR.slice(0, 3), point("3x.5000N", "101.8000W")]),
      "a point without a longitude": area([...NEAR.slice(0, 3), "<Avx><geoLat>35.5000N</geoLat></Avx>"]),
      "an empty outline": area([]),
      "no area structure": "<txtDescrUSNS>Temporary flight restriction</txtDescrUSNS>",
    };
    for (const [what, inside] of Object.entries(bad)) for (const state of what === "no area structure" || what.startsWith("every") ? ["TX", "FL", "USA"] : ["TX"]) {
      const r = show(size, { list: [listed(A, state)], detail: { [A]: xml(A, inside) } });
      partial(size, r, "1 unreadable area", `${what}, ${state}`);
      if (size === "large") assert.match(r.all, /^No mapped TFRs found within 50 nm \(partial data\)$/m, what);
    }
  });

  test(`NOTAM-001 3 (${size}): details that can't be refreshed, an outdated saved copy used`, () => {
    // The FAA's list shows a change an hour after the copy was saved, and the new details don't load
    const again = (pts) => show(size, { list: [listed(A)], detail: { [A]: xml(A, area(pts)) } }, { gapMin: 120, then: { list: [listed(A, "TX", "12/04/2026 03:00:00")], detail: {} } });
    const near = again(NEAR);
    notClean(near, "near");
    assert.match(near.all, /OUTDATED COPY: Hazards TFR 14 nm N/);
    assert.match(near.all, size === "small" ? PARTIAL.small : size === "medium" ? /^⚠️ TFRs PARTIAL \(1 unread\) /m : /^⚠️ NOTAMs CURRENT .* · TFRs PARTIAL \(1 unread\) /m);
    // The copy has it far away: no TFR to show, and that alone doesn't make it clear
    partial(size, again(FAR), "1 unread", "far");
  });

  test(`NOTAM-001 4 (${size}): the TFR list itself is a saved copy`, () => {
    const all = { list: [listed(A)], detail: { [A]: xml(A, area(FAR)) } };
    const r = show(size, all, { gapMin: 60, then: {} });
    notClean(r, "saved list");
    assert.match(r.all, size === "small" ? /⚠️ NOTAMs ✓ · TFRs cached · / : size === "medium" ? /^⚠️ TFRs CACHED 1 h old/m : /^⚠️ NOTAMs CURRENT .* · TFRs CACHED 1 h old/m);
    assert.match(r.all, size === "large" ? /^No mapped TFRs found within 50 nm \(cached\)$/m : /^TFR check incomplete$/m);
  });

  test(`NOTAM-001 5 (${size}): one good TFR far away and one that fails`, () => {
    for (const list of [[listed(A), listed(B)], [listed(B), listed(A)]]) {
      const good = { [A]: xml(A, area(FAR)) };
      partial(size, show(size, { list, detail: good }), "1 unread", "B not loaded");
      partial(size, show(size, { list, detail: { ...good, [B]: xml(B, area(NEAR.map(() => point("35.4", "abc")))) } }), "1 unreadable area", "B damaged");
    }
  });
}
