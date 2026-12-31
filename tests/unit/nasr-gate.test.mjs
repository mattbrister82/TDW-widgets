// The check before FAA airport data is published (tools/nasr/gate.mjs, last-published.sh and the GitHub job's own
// steps; S204-F04, D9, D21, reviews B-R03 and B-R04, Dec 2026). Made-up files only: nothing is downloaded or
// published, and "gh" is a stand-in.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { convertNasr } from "../../tools/nasr/convert.mjs";
import { buildSchema3, manifestFor } from "../../tools/nasr/schema3.mjs";
import { runGate, readSet, approvalFits } from "../../tools/nasr/gate.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "..", ".."), sha = (t) => crypto.createHash("sha256").update(t).digest("hex");
const SRC = sha("the FAA zip"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-gate-"));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// { id: icao | null | [icao, lat, lon] } -> what convert.mjs writes, and the set with its manifest
const nasrOf = (m, cycle) => ({ format: "tdw-nasr-1", cycle, effective: cycle.replace(/-/g, "/"), built: `${cycle}T09:01:00.000Z`, airports: Object.fromEntries(Object.entries(m).map(([id, v]) => {
  const [icao, lat = 35, lon = -100] = Array.isArray(v) ? v : [v]; return [id, { icao, name: id, state: "TX", lat, lon, elev: 1000, magVar: 8, runways: [] }]; })) });
const setOf = (m, cycle) => { const n = nasrOf(m, cycle), set = buildSchema3(n).set, text = JSON.stringify(set); return { nasr: JSON.stringify(n), data: text, manifest: JSON.stringify(manifestFor(set, text)) }; };
const BASE = { LBB: "KLBB", AMA: "KAMA", OME: "PAOM", MYK: null, F21: null, T82: null };
const gate = (now, o = {}, prev = BASE) => { const a = setOf(now, "2027-01-21"), b = setOf(prev, "2026-12-24");
  return runGate({ nasr: a.nasr, data: a.data, manifest: a.manifest, source: `${SRC}  apt.zip`, prevData: b.data, prevManifest: b.manifest, ...o.files }, { phone: false, ...o.opts }); };
const ok4 = (g) => JSON.stringify(g.want), codes = (l) => l.map((x) => x.code), md = (g) => g.lines.join("\n");

test("nothing changed: passes; new and closed airports are only listed", () => {
  assert.equal(gate(BASE).status, "pass");
  const { AMA, ...rest } = BASE, g = gate({ ...rest, NEW: "KNEW", X99: null });
  assert.equal(g.status, "pass"); assert.deepEqual(g.c.added, ["NEW (KNEW)", "X99"]); assert.deepEqual(g.c.removed, ["AMA"]);
  assert.match(md(g), /New airports \(for information\): 2: NEW \(KNEW\), X99\. No longer listed: 1: AMA/);
});
test("held: an airport's ICAO code changed, added or taken away", () => {
  for (const [now, why] of [[{ ...BASE, F21: "KF21" }, /F21\*\*: ICAO code was none, now KF21/]]) { const g = gate(now); assert.equal(g.status, "held"); assert.match(md(g), why); }
  const g = gate({ ...BASE, F21: null }, {}, { ...BASE, F21: "KF21" }); assert.equal(g.status, "held"); assert.match(md(g), /F21\*\*: ICAO code was KF21, now none/);
});
test("held: a code that would open another airport than before, or an FAA code now somewhere else", () => {
  let g = gate({ ...BASE, F21: null, T82: "KF21" }, {}, { ...BASE, F21: "KF21" });
  assert.equal(g.status, "held"); assert.deepEqual(codes(g.c.held), ["F21", "KF21", "T82"]); assert.match(md(g), /KF21\*\*: opened F21, would now open T82/);
  g = gate({ ...BASE, F21: [null, 44, -70] }); assert.equal(g.status, "held"); assert.match(md(g), /F21\*\*: now \d+ nm from where it was/);
});
test("a held set says in plain words what is held, why, and what to do", () => {
  const g = gate({ ...BASE, F21: "KF21" }), t = md(g);
  for (const re of [/HELD, waiting for you/, /\*\*Nothing was published\.\*\*/, /What is held, and why/, /What you have to do/, /1\. Send Claude the link/, /approvals\/2027-01-21\.json/, /If you don't agree, do nothing/]) assert.match(t, re);
  assert.deepEqual(JSON.parse(t.match(/```json\n([\s\S]*?)\n```/)[1]), g.want);
});
test("an approval releases a held set only when all four match exactly", () => {
  const now = { ...BASE, F21: "KF21" }, g = gate(now), good = ok4(g);
  const a = gate(now, { files: { approval: good } }); assert.equal(a.status, "approved"); assert.match(md(a), /approved exactly this set[\s\S]*F21/);
  for (const [k, name] of [["cycle", "cycle"], ["source", "FAA download"], ["report", "approval report"], ["data", "built file"]]) {
    for (const v of [sha("other"), "", null, undefined, g.want[k].toUpperCase() + " "]) {
      const b = gate(now, { files: { approval: JSON.stringify({ ...g.want, [k]: v }) } }); assert.equal(b.status, "held", `${k} ${v}`); assert.match(md(b), new RegExp(`can't be used: the approval doesn't match: ${name}`));
    }
  }
  for (const x of ["{", "[]", "null", "\"yes\"", ""]) assert.equal(gate(now, { files: { approval: x } }).status, "held", x);
  // An approval of one change isn't one of another
  assert.equal(gate({ ...now, T82: "KT82" }, { files: { approval: good } }).status, "held");
  assert.ok(approvalFits(null, g.want)); assert.equal(approvalFits({ ...g.want, note: "x" }, g.want), null);
});
test("refused, approval or not: a wrong mapping, a code that opens another airport or none, an unreadable ICAO code", () => {
  const cases = [
    [{ ...BASE, MYK: "KMYK" }, {}, /MYK\*\*: the widgets look for MYK; the FAA has KMYK/],
    [{ ...BASE, QQQ: null }, {}, /QQQ\*\*: the widgets look for KQQQ; the FAA has no ICAO code/],
    [{ ...BASE, QQQ: "PAQQ" }, {}, /QQQ\*\*: the widgets look for KQQQ; the FAA has PAQQ/],
    [{ ...BASE, QQQ: null, T82: "KQQQ" }, {}, /QQQ\*\*: the widgets look for KQQQ, which is T82/],
    [{ ...BASE, F21: "KLBB" }, {}, /LBB\*\*:[^\n]*KLBB opens F21 or LBB/],
    [{ ...BASE, KS55: null }, {}, /KS55\*\*: the widgets would show it as S55/],
    [BASE, { opts: { codeFor: (c) => ({ LBB: "KLBB", AMA: "KAMA", OME: "KOME", MYK: "MYK" })[c] } }, /OME\*\*: the widgets look for KOME; the FAA has PAOM/],
  ];
  for (const [now, o, why] of cases) {
    const g = gate(now, o); assert.equal(g.status, "refused", JSON.stringify(now)); assert.match(md(g), why);
    const a = gate(now, { ...o, files: { approval: ok4(g) } }); assert.equal(a.status, "refused"); assert.match(md(a), /It isn't used: these problems can't be approved/);
  }
  const a = setOf(BASE, "2027-01-21"), n = JSON.parse(a.nasr); n.airports.LBB.icao = null; n.airports.LBB.icaoBad = "K?BB";
  assert.match(md(gate(BASE, { files: { nasr: JSON.stringify(n) } })), /LBB\*\*:[^\n]*ICAO code "K\?BB" can't be read/);
});
test("refused: a set that isn't what the FAA's own identifiers say", () => {
  const a = setOf(BASE, "2027-01-21"), s = JSON.parse(a.data); s.aliases.KLBB = "AMA"; s.aliases.KAMA = "LBB";
  const text = JSON.stringify(s), g = gate(BASE, { files: { data: text, manifest: JSON.stringify(manifestFor(s, text)) } });
  assert.equal(g.status, "refused"); assert.match(md(g), /KLBB\*\*: the set has "AMA", the FAA file "LBB"/);
});
test("refused: anything missing, damaged or not matching: the new set, the last published one, the FAA file", () => {
  const b = setOf(BASE, "2026-12-24"), m = JSON.parse(b.manifest), cut = b.data.slice(0, -5), alt = b.data.replace('"KLBB":"LBB"', '"KLBB":"AMA"');
  assert.notEqual(alt, b.data);
  const bad = { "no last published set": { prevData: undefined }, "no last published manifest": { prevManifest: undefined }, "neither": { prevData: undefined, prevManifest: undefined }, "empty": { prevData: "" }, "cut short": { prevData: cut }, "changed": { prevData: alt },
    "manifest of something else": { prevManifest: JSON.stringify({ ...m, sha256: sha("x") }) }, "manifest unreadable": { prevManifest: "{" }, "manifest of another schema": { prevManifest: JSON.stringify({ ...m, schema: 2 }) }, "another cycle in it": { prevManifest: JSON.stringify({ ...m, cycle: "2026-11-26" }) },
    "counts differ": { prevManifest: JSON.stringify({ ...m, counts: { ...m.counts, airports: 5 } }) },
    "no FAA identifiers": { nasr: undefined }, "FAA identifiers unreadable": { nasr: "[" }, "no download hash": { source: undefined }, "new set missing": { data: undefined }, "new manifest missing": { manifest: undefined }, "FAA file of another cycle": { nasr: setOf(BASE, "2026-12-24").nasr } };
  for (const [what, files] of Object.entries(bad)) { const g = gate(BASE, { files: { ...files, approval: "{}" } }); assert.equal(g.status, "refused", what); assert.match(md(g), /Nothing was published, and an approval can't change that/); }
  assert.equal(gate(BASE, { files: { prevData: setOf(BASE, "2027-02-18").data, prevManifest: setOf(BASE, "2027-02-18").manifest } }).status, "refused", "older than the last published");
  assert.ok(readSet(b.data, b.manifest, "x").set);
});
test("publish job: the FAA download, the report and the built file must be the first job's", () => {
  const w = gate(BASE).want;
  assert.equal(gate(BASE, { opts: { source: w.source, data: w.data, report: w.report } }).status, "pass");
  for (const k of ["source", "data", "report"]) for (const v of [sha("other"), "missing"]) assert.equal(gate(BASE, { opts: { ...w, cycle: undefined, [k]: v } }).status, "refused", k);
});
test("the phone's own check is part of it: a set a phone would refuse is refused here", () => {
  assert.match(md(gate(BASE, { opts: { phone: true } })), /the phone would refuse it: FAA set: only 6 airports/);
});

// ---- The job's own files ----
const YML = fs.readFileSync(path.join(ROOT, ".github", "workflows", "nasr-airports.yml"), "utf8");
test("the GitHub job: no way around: nothing ignored, the check runs in both jobs, the publish job needs a pass", () => {
  for (const l of YML.split("\n")) if (/\|\| true/.test(l)) assert.match(l, /cp apt\.zip\.sha256 out\/ 2>/, l);   // only the copy for the summary assert.doesNotMatch(YML, /continue-on-error/);
  const [one, two] = YML.split("\n  publish:\n");
  const order = (t, l) => l.map((x) => { const i = t.indexOf(x); assert.ok(i > 0, x); return i; });
  let o = order(one, ["tools/nasr/convert.mjs", "last-published.sh prev", "schema3.mjs out/nasr-airports.json out --previous", "tools/nasr/gate.mjs out prev tools/nasr/approvals $PUBLISH", "Keep the result"]);
  assert.deepEqual([...o].sort((a, b) => a - b), o);
  assert.match(two, /needs\.nasr\.outputs\.gate == 'pass' \|\| needs\.nasr\.outputs\.gate == 'approved'/); assert.match(two, /github\.ref == 'refs\/heads\/main'/);
  o = order(two, ["actions/checkout", "actions/download-artifact", "last-published.sh prev", "--publish --source \"$SOURCE\" --data \"$DATA\" --report \"$REPORT\"", "gh release create"]);
  assert.deepEqual([...o].sort((a, b) => a - b), o);
  assert.doesNotMatch(one, /release create/);
});
// last-published.sh with a stand-in "gh": FAKE says how it behaves
const bin = path.join(tmp, "bin"), rel = path.join(tmp, "rel"); fs.mkdirSync(bin); fs.mkdirSync(rel);
fs.writeFileSync(path.join(bin, "gh"), `#!/usr/bin/env bash
if [ "$2" = list ]; then [ "$FAKE" = nolist ] && exit 1; if [ "$FAKE" = none ]; then echo ""; else echo "airport-data-2026-12-24"; fi; exit 0; fi
if [ "$2" = download ]; then [ "$FAKE" = nodownload ] && exit 1; while [ $# -gt 0 ]; do [ "$1" = --dir ] && d="$2"; shift; done
cp "$REL"/* "$d"/; [ "$FAKE" = nodata ] && rm "$d/airport-data.json"; [ "$FAKE" = nomanifest ] && rm "$d/airport-data-manifest.json"; [ "$FAKE" = empty ] && : > "$d/airport-data.json"; [ "$FAKE" = othercycle ] && sed -i 's/"cycle":"2026-12-24"/"cycle":"2026-11-26"/' "$d/airport-data-manifest.json"; exit 0; fi
exit 9
`, { mode: 0o755 });
const last = setOf(BASE, "2026-12-24"); fs.writeFileSync(path.join(rel, "airport-data.json"), last.data); fs.writeFileSync(path.join(rel, "airport-data-manifest.json"), last.manifest);
test("the last published set: both files or the job stops, with the reason", () => {
  const go = (FAKE) => spawnSync("bash", [path.join(ROOT, "tools/nasr/last-published.sh"), path.join(tmp, "prev")], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GITHUB_REPOSITORY: "x/y", FAKE, REL: rel } });
  const g = go("ok"); assert.equal(g.status, 0, g.stderr); assert.equal(fs.readFileSync(path.join(tmp, "prev", "airport-data.json"), "utf8"), last.data);
  for (const [f, why] of [["nolist", /couldn't be read/], ["none", /No published airport data/], ["nodownload", /couldn't be downloaded/], ["nodata", /has no airport-data\.json/], ["nomanifest", /has no airport-data-manifest\.json/], ["empty", /has no airport-data\.json/], ["othercycle", /holds cycle 2026-11-26/]]) {
    const r = go(f); assert.notEqual(r.status, 0, f); assert.match(r.stdout, why, f); assert.match(r.stdout, /::error::.*Nothing is published/, f);
  }
});
test("schema3.mjs: a last published manifest that is missing or unreadable stops it (it had gone on without comparing)", () => {
  for (const previous of [null, {}, { schema: 2 }]) { const r = buildSchema3(nasrOf(BASE, "2027-01-21"), { previous, previousGiven: true }); assert.equal(r.ok, false); assert.match(r.problems.join(), /missing or can't be read/); }
});

// ---- Whole runs of the three programs, as the job runs them, twice ----
const letters = (i) => String.fromCharCode(65 + (i % 26));
// more: { FAA id: ICAO_ID as the FAA's file gives it }, added or in place of the ones below
function faaTexts(eff, more = {}) {
  // 14,000 made-up airports with codes of a digit and letters, and a few real codes
  const ids = [...Array.from({ length: 14000 }, (_, i) => [`${i % 10}${letters(i / 10 | 0)}${letters(i / 260 | 0)}${(i / 6760 | 0)}`, ""]), ...Object.entries({ LBB: "KLBB", OME: "PAOM", MYK: "", F21: "", T82: "", Z13: "PFZK", "37AK": "", ...more })];
  const A = ["EFF_DATE,SITE_NO,SITE_TYPE_CODE,STATE_CODE,ARPT_ID,ARPT_NAME,ICAO_ID,LAT_DECIMAL,LONG_DECIMAL,ELEV,MAG_VARN,MAG_HEMIS,MAG_VARN_YEAR,ARPT_STATUS"], R = ["SITE_NO,SITE_TYPE_CODE,RWY_ID,RWY_LEN,RWY_WIDTH,SURFACE_TYPE_CODE,COND"],
    E = ["SITE_NO,SITE_TYPE_CODE,RWY_ID,RWY_END_ID,TRUE_ALIGNMENT,LAT_DECIMAL,LONG_DECIMAL,RWY_END_ELEV,DISPLACED_THR_LEN,TKOF_RUN_AVBL,TKOF_DIST_AVBL,ACLT_STOP_DIST_AVBL,LNDG_DIST_AVBL"];
  ids.forEach(([id, icao], i) => { A.push(`${eff},${i}.A,A,TX,${id},FIELD,${icao},${30 + (i % 100) / 10},${-100 - (i % 77) / 10},1000,8,E,2020,O`); R.push(`${i}.A,A,17/35,5000,75,ASPH,GOOD`); E.push(`${i}.A,A,17/35,17,180,30,-100,1000,,,,,`, `${i}.A,A,17/35,35,0,30,-100,1000,,,,,`); });
  return Object.fromEntries([["base", A], ["rwy", R], ["end", E], ["rmk", ["SITE_NO,SITE_TYPE_CODE,ELEMENT,REMARK", "1.A,A,A110,NONE."]]].map(([k, l]) => [k, l.join("\n") + "\n"]));
}
function faaFiles(dir, eff, more = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const t = faaTexts(eff, more);
  for (const [k, n] of Object.entries({ base: "APT_BASE", rwy: "APT_RWY", end: "APT_RWY_END", rmk: "APT_RMK" })) fs.writeFileSync(path.join(dir, `${n}.csv`), t[k]);
}
// ---- Every FAA identifier, not only 3 letters (B-V01, 30 Dec 2026): full-size sets, the phone's check on ----
const fullSet = (eff, more) => { const cycle = eff.replace(/\//g, "-"), r = convertNasr(faaTexts(eff, more), { cycle }); assert.ok(r.ok, r.report.problems.join()); const set = buildSchema3(r.data).set, data = JSON.stringify(set); return { nasr: JSON.stringify(r.data), data, manifest: JSON.stringify(manifestFor(set, data)) }; };
let DEC = null;
const fullGate = (more, prevMore) => { const now = fullSet("2027/01/21", more), prev = prevMore ? fullSet("2026/12/24", prevMore) : (DEC ??= fullSet("2026/12/24")), f = { ...now, source: `${SRC}  apt.zip`, prevData: prev.data, prevManifest: prev.manifest };
  const g = runGate(f); return [g, runGate({ ...f, approval: ok4(g) })]; };
for (const [what, more, why, prev] of [
  ["two airports claim one ICAO code (F21 and T82, KF21)", { F21: "KF21", T82: "KF21" }, [/F21\*\*:[^\n]*KF21 is claimed by F21 and T82/, /T82\*\*:[^\n]*KF21 is claimed by F21 and T82/]],
  ["the same when one of them already had it", { F21: "KF21", T82: "KF21" }, [/T82\*\*:[^\n]*KF21 is claimed by F21 and T82/], { F21: "KF21" }],
  ["the same when both already had it: nothing changed, still refused", { F21: "KF21", T82: "KF21" }, [/KF21 is claimed by F21 and T82/], { F21: "KF21", T82: "KF21" }],
  ["an ICAO code claimed by a new airport too (X9Z9, KLBB)", { X9Z9: "KLBB" }, [/X9Z9\*\*:[^\n]*KLBB is claimed by LBB and X9Z9/]],
  ["an unreadable ICAO code where there was none (T82, K?82)", { T82: "K?82" }, [/T82\*\*:[^\n]*"K\?82" can't be read/]],
  ["an unreadable ICAO code where there was one (Z13, PF?K)", { Z13: "PF?K" }, [/Z13\*\*:[^\n]*"PF\?K" can't be read/]],
  ["an unreadable ICAO code of 3 letters (T82, K82)", { T82: "K82" }, [/T82\*\*:[^\n]*"K82" can't be read/]],
  ["an unreadable ICAO code of a new airport (X9Z9, K?99)", { X9Z9: "K?99" }, [/X9Z9\*\*:[^\n]*"K\?99" can't be read/]],
  ["a new airport whose ICAO code is another airport's FAA code (X9Z9, 37AK)", { X9Z9: "37AK" }, [/X9Z9\*\*:[^\n]*37AK is the FAA code of another airport/]],
  ["an existing airport whose ICAO code is another airport's FAA code (T82, 37AK)", { T82: "37AK" }, [/T82\*\*:[^\n]*37AK is the FAA code of another airport/]],
]) test(`B-V01, refused with and without an exact approval: ${what}`, () => {
  const [g, a] = fullGate(more, prev);
  assert.equal(g.status, "refused"); assert.equal(a.status, "refused"); assert.match(md(a), /an approval can't change that/);
  for (const re of why) assert.match(md(g), re);
});
test("B-V01 protection, full-size: no ICAO code at all passes, also for a new airport; its own FAA code as ICAO code passes; an ordinary change is held, then approved", () => {
  for (const more of [{}, { X9Z9: "" }, { X9Z9: "KX9Z" }]) assert.equal(fullGate(more)[0].status, "pass", JSON.stringify(more));
  assert.equal(fullGate({ "37AK": "37AK" })[0].status, "pass");
  for (const more of [{ F21: "KF21" }, { Z13: "PFZZ" }, { Z13: "" }]) assert.deepEqual(fullGate(more).map((g) => g.status), ["held", "approved"], JSON.stringify(more));
});
test("B-V01: the report and the summary count unreadable, duplicate and shadowed ICAO codes across all airports", () => {
  const n = (more) => fullGate(more)[0], line = (g) => (md(g).match(/ICAO codes of all airports:[^\n]*/) || [""])[0];
  let g = n({}); assert.deepEqual(g.c.checked.icao, { given: 3, unreadable: 0, duplicate: 0, shadowed: 0 }); assert.equal(line(g), "ICAO codes of all airports: 3 given; 0 unreadable, 0 claimed by two or more airports, 0 that are another airport's FAA code.");
  g = n({ F21: "KF21", T82: "KF21", Z13: "PF?K", X9Z9: "37AK" }); assert.deepEqual(g.c.checked.icao, { given: 6, unreadable: 1, duplicate: 1, shadowed: 1 }); assert.match(line(g), /6 given; 1 unreadable, 1 claimed/);
});
const node = (...a) => spawnSync(process.execPath, a, { cwd: ROOT, encoding: "utf8", env: { ...process.env, GITHUB_OUTPUT: "", GITHUB_STEP_SUMMARY: "" } });
const build = (src, cycle, out, prev) => { let r = node("tools/nasr/convert.mjs", src, out, "--cycle", cycle); assert.equal(r.status, 0, r.stdout.slice(0, 500) + r.stderr); fs.writeFileSync(path.join(out, "apt.zip.sha256"), `${SRC}  apt.zip\n`);
  r = node("tools/nasr/schema3.mjs", path.join(out, "nasr-airports.json"), out, ...(prev ? ["--previous", path.join(prev, "airport-data-manifest.json")] : [])); assert.equal(r.status, 0, r.stdout.slice(-500) + r.stderr); };
const h = (d, f) => sha(fs.readFileSync(path.join(d, f)));
test("B-R04: two separate builds of the same FAA files at different times give the same data and the same approval report; held, approved, checked again for publishing", async () => {
  const d = (n) => path.join(tmp, n), ap = d("approvals"); fs.mkdirSync(ap);
  faaFiles(d("dec"), "2026/12/24"); faaFiles(d("jan"), "2027/01/21", { F21: "KF21" });
  build(d("dec"), "2026-12-24", d("prev1"));
  build(d("jan"), "2027-01-21", d("a"), d("prev1"));
  const g = (out, ...x) => node("tools/nasr/gate.mjs", out, d("prev1"), ap, ...x);
  assert.equal(g(d("a")).status, 0, "held, not publishing: the run itself isn't an error");
  assert.equal(g(d("a"), "--publish").status, 1, "held: a publish run stops");
  await new Promise((r) => setTimeout(r, 1100));
  build(d("jan"), "2027-01-21", d("b"), d("prev1")); g(d("b"));
  for (const f of ["airport-data.json", "airport-data-manifest.json", "nasr-airports.json", "codes-report.json", "report.json"]) assert.equal(h(d("a"), f), h(d("b"), f), f);
  assert.equal(JSON.parse(fs.readFileSync(path.join(d("a"), "airport-data.json"), "utf8")).built, "2027-01-21T09:01:00.000Z");
  // The owner's approval, then both checks on the second build
  const want = { cycle: "2027-01-21", source: SRC, report: h(d("b"), "codes-report.json"), data: h(d("b"), "airport-data.json") };
  fs.writeFileSync(path.join(ap, "2027-01-21.json"), JSON.stringify(want));
  assert.equal(g(d("b"), "--publish").status, 0);
  const again = (o = {}) => { const w = { ...want, ...o }; return g(d("b"), "--publish", "--source", w.source, "--data", w.data, "--report", w.report); };
  assert.equal(again().status, 0, again().stdout);
  for (const k of ["source", "data", "report"]) { assert.equal(again({ [k]: sha("x") }).status, 1, k); assert.equal(again({ [k]: "" }).status, 1, `${k} empty`); }
  // A file changed after the first job
  const f = path.join(d("b"), "codes-report.json"), t = fs.readFileSync(f, "utf8"); fs.writeFileSync(f, t.replace("F21", "F22")); assert.equal(again().status, 1); fs.writeFileSync(f, t);
  const f2 = path.join(d("b"), "airport-data.json"), t2 = fs.readFileSync(f2, "utf8"); fs.writeFileSync(f2, t2.replace("FIELD", "FIELB")); assert.equal(again().status, 1); fs.writeFileSync(f2, t2);
  fs.rmSync(path.join(ap, "2027-01-21.json")); assert.equal(again().status, 1, "the approval taken away"); 
  fs.rmSync(path.join(d("prev1"), "airport-data.json")); fs.writeFileSync(path.join(ap, "2027-01-21.json"), JSON.stringify(want)); assert.equal(again().status, 1, "no last published set");
});
