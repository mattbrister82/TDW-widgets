// TDW TAF and TDW Large run whole (the built scripts, in the simulated Scriptable of tests/harness) with
// a saved TAF on the device and another one downloaded: which TAF is shown, whether it's marked cached,
// and what stays saved (ChatGPT's review of #195, TAF-003). Also the clear-sky field of WX-001 in the
// widgets that show a category. Weather is made up. "protection": right on release #167 too.
//   TDW_TEST_SCRIPTS: another scripts folder (to run the same checks on an older release)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "..", "..");
const SCRIPTS = process.env.TDW_TEST_SCRIPTS || path.join(ROOT, "scripts");
// The clock: 02:00:30 UTC (8:00 PM Central). The download, unless edited: issued 23:40 (5:40 PM), valid from 00:00
const NOW = "2026-12-04T02:00:30Z", at = (s) => Date.parse(s) / 1000, FILE = "taf-KAMA-cache.json";
const saved = (issue, from, o = {}) => { const vf = at(from), vt = o.to ? at(o.to) : vf + 24 * 3600, id = o.id || "KAMA";
  return { icaoId: id, _source: id, lat: 35.22, lon: -101.71, rawTAF: "", issueTime: issue, validTimeFrom: vf, validTimeTo: vt,
    fcsts: [{ timeFrom: vf, timeTo: vt, fcstChange: null, wdir: 200, wspd: 8, visib: "6+", clouds: [{ cover: "SCT", base: 8000 }] }] }; };
const D3 = "2026-12-03T", D4 = "2026-12-04T";
const CUR = saved(`${D3}23:40:00Z`, `${D4}00:00:00Z`);                 // the same issue as the download
const NEWER = saved(`${D4}00:30:00Z`, `${D4}00:00:00Z`);               // a later one, in effect
const WAIT = saved(`${D4}01:30:00Z`, `${D4}03:00:00Z`);                // a later one that starts at 9:00 PM
const START3 = { shiftH: 3 };                                          // the download starts at 03:00 too
// Not known to be from the US National Weather Service: held until its coded start. One that is counts from its
// issue since S204-D22 (29 Dec 2026): see taf-choice.test.mjs
const NOT_NWS = { set: { rawTAF: "" } };
// name, saved file, download edits, issue time shown (Central), cached?, saved afterwards (current; next)
const T = { cur: "KAMA 2026-12-03T23:40:00Z", newer: "KAMA 2026-12-04T00:30:00Z", wait: "KAMA 2026-12-04T01:30:00Z" };
const SCEN = [
  ["an older download, a newer saved one in effect", NEWER, {}, "6:30 PM", true, [T.newer, "none"]],
  ["an older download, a newer saved one waiting for its start", { ...CUR, _nextSaved: WAIT }, {}, "5:40 PM", true, [T.cur, T.wait]],
  ["an older download, the newer saved one just started", { ...CUR, _nextSaved: saved(`${D4}01:30:00Z`, `${D4}02:00:00Z`) }, {}, "7:30 PM", true, [T.wait, "none"]],
  ["a download with an unreadable issue time, a newer saved one waiting", { ...CUR, _nextSaved: WAIT }, { ...START3, set: { issueTime: "x" } }, "5:40 PM", false, [T.cur, T.wait]],
  ["a download dated a year ahead, a newer saved one waiting", { ...CUR, _nextSaved: WAIT }, { ...START3, set: { issueTime: "2027-12-04T01:40:00Z" } }, "5:40 PM", false, [T.cur, T.wait]],
  ["a download dated a year ahead, a newer saved one in effect", NEWER, { set: { issueTime: "2027-12-03T23:40:00Z" } }, "6:30 PM", false, [T.newer, "none"]],
  ["protection: a later amendment", saved(`${D3}23:20:00Z`, `${D4}00:00:00Z`), {}, "5:40 PM", false, [T.cur, "none"]],
  ["protection: a later issue that hasn't started", CUR, { ...START3, ...NOT_NWS, issueMin: 100 }, "5:40 PM", false, [T.cur, "KAMA 2026-12-04T01:20:00Z"]],
  // (ended before the download starts: one that overlapped it would keep it out, S204-D23)
  ["protection: an expired saved one", saved(`${D4}00:30:00Z`, `${D3}20:00:00Z`, { to: `${D4}00:00:00Z` }), {}, "5:40 PM", false, [T.cur, "none"]],
  ["protection: another station's saved one", saved(`${D4}00:30:00Z`, `${D4}00:00:00Z`, { id: "KLBB" }), {}, "5:40 PM", false, [T.cur, "none"]],
  ["protection: a saved one dated a year ahead", saved("2027-12-04T00:30:00Z", `${D4}00:00:00Z`), {}, "5:40 PM", false, [T.cur, "none"]],
];
const RMK = "METAR KAMA 040143Z AUTO 20014G24KT 10SM 04/M03 A3011 RMK AO2 CLR BLO 120";
const COVER = { cover: "CLR", clouds: [], visib: "10+", wxString: null, fltCat: null };
const CASES = [["TDW TAF", "medium"], ["TDW Large", "large"]].flatMap(([widget, family]) => SCEN.map(([name, file, edit], i) =>
  ({ name: `${widget} ${i}`, widget, family, param: "KAMA", now: NOW, savedTaf: FILE, files: { [FILE]: JSON.stringify(file) }, world: { tafEdit: { KAMA: edit } } })))
  .concat([["TDW Perf", "large"], ["TDW TAF", "medium"], ["TDW Large", "large"], ["TDW Route", "large"]].flatMap(([widget, family]) => [["remarks", RMK], ["observation", RMK.replace("10SM", "10SM CLR")]].map(([k, rawOb]) =>
    // The backup is the same station, so no other report stands in for this one. Route: AMA's TAF is IFR, so
    // its strip shows whether the report or the forecast was used
    ({ name: `${widget} cover ${k}`, widget, family, param: widget === "TDW Route" ? "TDW SNL 10500" : "KAMA KAMA", now: NOW, world: { allVfr: true, ...(widget === "TDW Route" ? { tafEdit: { KAMA: { opening: { visib: 2, clouds: [{ cover: "OVC", base: 800 }] } } } } : {}), report: { KAMA: { ...COVER, rawOb } } } }))));
// LBB with AMA as its backup: LBB's own TAF is saved, waiting for its start, and only AMA's downloads
for (const [widget, family] of [["TDW TAF", "medium"], ["TDW Large", "large"]]) CASES.push({ name: `${widget} backup only`, widget, family, param: "KLBB KAMA", now: NOW, savedTaf: "taf-KLBB-cache.json",
  files: { "taf-KLBB-cache.json": JSON.stringify({ ...CUR, _nextSaved: saved(`${D4}01:30:00Z`, `${D4}03:00:00Z`, { id: "KLBB" }) }) }, world: { noTaf: ["KLBB"] } });
// The new TAF is out but hasn't started, and the one in effect was amended since this device last downloaded
// (owner's iPhone and iPad, 27 Dec 2026). name, saved file (or null), the service's answer for "in effect now",
// issue time shown, marked saved?, saved afterwards
const NEXT = "KAMA 2026-12-04T01:20:00Z", AMENDED = "KAMA 2026-12-04T00:40:00Z";
const SCEN2 = [
  ["an amendment never downloaded, an older one saved", CUR, { issueMin: 60 }, "6:40 PM", false, [AMENDED, NEXT]],
  ["nothing saved (first run)", null, { issueMin: 60 }, "6:40 PM", false, [AMENDED, NEXT]],
  ["the same one as saved: no longer marked saved", CUR, {}, "5:40 PM", false, [T.cur, NEXT]],
  ["protection: no answer: the saved one, marked saved", CUR, null, "5:40 PM", true, [T.cur, NEXT]],
  ["protection: a later one saved is kept", NEWER, { issueMin: 10 }, "6:30 PM", true, [T.newer, NEXT]],
  ["protection: an answer not in effect yet isn't used", CUR, { issueMin: 60, shiftH: 3 }, "5:40 PM", true, [T.cur, NEXT]],
  ["protection: an answer with an unreadable issue time isn't used", CUR, { set: { issueTime: "x" } }, "5:40 PM", true, [T.cur, NEXT]],
  ["protection: another station's answer isn't used", CUR, { issueMin: 60, set: { icaoId: "KLBB" } }, "5:40 PM", true, [T.cur, NEXT]],
];
for (const [widget, family] of [["TDW TAF", "medium"], ["TDW Large", "large"]]) SCEN2.forEach(([, file, now], i) => CASES.push({ name: `${widget} now ${i}`, widget, family, param: "KAMA", now: NOW,
  savedTaf: FILE, files: file ? { [FILE]: JSON.stringify(file) } : {}, world: { tafEdit: { KAMA: { ...START3, ...NOT_NWS, issueMin: 100 } }, ...(now ? { tafNow: { KAMA: now } } : {}) } }));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-tafcache-"));
fs.writeFileSync(path.join(tmp, "cases.mjs"), `export const CASES = ${JSON.stringify(CASES)};`);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name) => {
  const c = CASES.find((x) => x.name === name);
  const r = spawnSync(process.execPath, [path.join(HERE, "..", "harness", "run-one.mjs"), path.join(SCRIPTS, `${c.widget}.js`), name],
    { encoding: "utf8", env: { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: path.join(tmp, "cases.mjs") } });
  assert.equal(r.status, 0, r.stderr); assert.ok(!/^CRASH /m.test(r.stdout), r.stdout.slice(0, 300));
  return r.stdout;
};

for (const [widget, line] of [["TDW TAF", /^ *"((?:⚠️ Cached |Saved )?)(?:AMA )?TAF (\d+:\d\d [AP]M)/m], ["TDW Large", /^ *"(?:⚠️ AMA TAFs disagree · )?((?:⚠️ cached |saved )?)AMA · issued (\d+:\d\d [AP]M)/m]])
  SCEN.forEach(([name, , , shown, cached, kept], i) => test(`${widget}, TAF-003 ${name}`, () => {
    const out = run(`${widget} ${i}`), m = out.match(line);
    assert.ok(m, out);
    console.log(`${widget} | ${name} | shown ${m[2]} "${m[1].trim()}" | ${out.match(/^saved TAF: .*/m)[0]}`);
    assert.deepEqual([m[2], /cached/i.test(m[1])], [shown, cached]);
    assert.ok(out.includes(`\nsaved TAF: ${kept[0]}; next: ${kept[1]}\n`), out.match(/^saved TAF: .*/m)[0]);
  }));

for (const [widget, line] of [["TDW TAF", /^ *"((?:⚠️ Cached |Saved )?)(?:AMA )?TAF (\d+:\d\d [AP]M) · new 9 PM/m], ["TDW Large", /^ *"((?:⚠️ cached |saved )?)AMA · issued (\d+:\d\d [AP]M) · new TAF 9 PM/m]])
  SCEN2.forEach(([name, , , shown, marked, kept], i) => test(`${widget}, TAF in effect before a new one starts: ${name}`, () => {
    const out = run(`${widget} now ${i}`), m = out.match(line);
    assert.ok(m, out);
    assert.deepEqual([m[2], /saved/i.test(m[1])], [shown, marked]);
    assert.ok(out.includes(`\nsaved TAF: ${kept[0]}; next: ${kept[1]}\n`), out.match(/^saved TAF: .*/m)[0]);
  }));

for (const widget of ["TDW TAF", "TDW Large"]) test(`${widget}, TAF-003 only the backup's TAF downloads: the airport's own waiting one stays saved`, () => {
  const out = run(`${widget} backup only`);
  assert.match(out, /AMA (TAF|· issued) 5:40 PM/);
  assert.match(out, /^saved TAF: KAMA 2026-12-03T23:40:00Z; next: KLBB 2026-12-04T01:30:00Z$/m);
});
// The feed says CLR and gives no category; the raw report has CLR only in its remarks, or in the observation
const CATEGORY = { "TDW Perf": [/"sky \? 6\+SM".*\n *"N\/A"/, /"CLR 6\+SM".*\n *"VFR"/], "TDW TAF": [/"N\/A"  \{heavySystemFont 30/, /"VFR"  \{heavySystemFont 30/],
  "TDW Large": [/"N\/A"  \{heavySystemFont 26/, /"VFR"  \{heavySystemFont 26/], "TDW Route": [/text "IFR AMA"/, /text "VFR AMA"/] };
for (const [widget, [no, yes]] of Object.entries(CATEGORY)) {
  test(`${widget}, WX-001: a structured CLR with CLR only in the raw report's remarks isn't VFR`, () => { const o = run(`${widget} cover remarks`); assert.match(o, no); assert.doesNotMatch(o, yes); });
  test(`${widget}, WX-001 protection: a structured CLR with CLR in the raw observation is VFR`, () => assert.match(run(`${widget} cover observation`), yes));
}
