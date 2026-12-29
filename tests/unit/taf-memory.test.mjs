// What is remembered about an airport's TAFs (taf-cancelled-<airport>.json, src/core/taf-choice.js): consecutive runs of the
// built TDW TAF (small, medium) and TDW Large in the simulated Scriptable, every run checked, not only the last. Made-up TAFs.
// Closing review of PR #206 (29 Dec 2026): V1 a settled "unreadable" note came back; V2 a replaced TAF came back once
// the newer one was lost from the TAF file; V3 a date that doesn't exist put two TAFs in order.
//   TDW_TEST_SCRIPTS: another scripts folder (to run the same checks on an older version)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { loadCore, fixedDate, DateFormatter, Color } from "./load-core.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), SCRIPTS = process.env.TDW_TEST_SCRIPTS || path.join(HERE, "..", "..", "scripts");
const D3 = "2026-12-03T", D4 = "2026-12-04T", D5 = "2026-12-05T", FILE = "taf-KAMA-cache.json", MARK = "taf-cancelled-KAMA.json";
const S = (s) => Date.parse(s) / 1000, z = (s) => s.slice(8, 10) + s.slice(11, 13), T = (hm) => `${D4}${hm}:30Z`;
const SKY = { VFR: ["6+", 8000, "SCT", "P6SM SCT080", "9999 SCT080"], MVFR: ["6+", 2500, "OVC", "P6SM OVC025", "9999 OVC025"], IFR: [2, 600, "OVC", "2SM OVC006", "3200 OVC006"], LIFR: [1, 400, "OVC", "1SM OVC004", "1600 OVC004"] };
// o: id, mil (military text: held until its coded start), head ("COR "), time (the text's own), bad (no groups: unreadable)
const taf = (issue, from, to, cat, o = {}) => {
  const [visib, base, cover, us, mil] = SKY[cat], id = o.id || "KAMA";
  return { icaoId: id, lat: 35.22, lon: -101.71, issueTime: issue, validTimeFrom: S(from), validTimeTo: S(to),
    rawTAF: `TAF ${o.head || ""}${id} ${o.time || issue.slice(8, 10) + issue.slice(11, 13) + issue.slice(14, 16)}Z ${z(from)}/${z(to)} 20008KT ${o.mil ? `${mil} QNH2992INS` : us}`,
    fcsts: o.bad ? [] : [{ timeFrom: S(from), timeTo: S(to), fcstChange: null, wdir: 200, wspd: 8, wgst: null, visib, wxString: null, clouds: [{ cover, base }] }] };
};
const bad = (t) => ({ ...t, fcsts: [] }), save = (t, next) => ({ ...t, _source: t.icaoId, _nextSaved: next ? { ...next, _source: next.icaoId } : undefined });
const NEAR = taf(`${D3}23:41:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "MVFR", { id: "KBGD" });
const OTHERS = "KLBB KDUX KCAO KSPD KLAA KLHX KTAD KPUB KCOS KFLY KAPA KBKF KGUY KRTN KCSM KOJA KRQO KOKC KPPA KCDS KCVN KTCC KLVS KSAF".split(" ");
// What release #170 leaves in the TAF file (it never touches the other file)
const r170 = (t) => ({ [FILE]: JSON.stringify(save(t)) }), NEAR170 = { [FILE]: JSON.stringify({ ...save(NEAR), _fallback: true }) };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-tafmemory-")); let N = 0;
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (widget, family, now, sent, files, near, param = "KAMA") => new Promise((done, fail) => {
  const c = { name: "x", widget, family, param, now, files, showFiles: [FILE, MARK, "taf-KLBB-cache.json"], world: sent ? { metarStatus: 204, tafList: { KAMA: sent, ...(near ? { KBGD: [NEAR] } : {}) }, noTaf: near ? OTHERS : [...OTHERS, "KBGD"] } : { offline: true } };
  const f = path.join(tmp, `${N++}.mjs`); fs.writeFileSync(f, `export const CASES = ${JSON.stringify([c])};`);
  const p = spawn(process.execPath, [path.join(HERE, "..", "harness", "run-one.mjs"), path.join(SCRIPTS, `${widget}.js`), "x"], { env: { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: f } });
  let out = "", err = ""; p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
  p.on("close", (code) => {
    if (code || /^CRASH /m.test(out)) return fail(new Error(err || out.slice(0, 300)));
    const next = {}; for (const n of c.showFiles) { const t = (out.match(new RegExp(`^file ${n.replace(/\./g, "\\.")}: (.*)`, "m")) || [])[1]; if (t && t !== "none") next[n] = t; }
    const all = [...out.split("\nrequests:")[0].matchAll(/^ *"([^\n]*)"(?:  \{|$)/gm)].map((m) => m[1]);
    done({ files: next, text: all.join("\n"), cat: all.find((x) => /^(VFR|MVFR|IFR|LIFR|N\/A)$/.test(x)) });
  });
});
// steps: [now, sent (null: no connection), { near: a nearby airport has a TAF (held: the TAF file keeps this airport's), put: files another widget saved before this run,
// drop: files gone }, { cat, has, not }]: what this run must show
const UNREAD = /unreadable/, WARN = /disagree|unreadable|cancelled|ended|NIL/;
function scene(name, steps, param) {
  for (const [widget, family] of [["TDW TAF", "small"], ["TDW TAF", "medium"], ["TDW Large", "large"]]) test(`${family}: ${name}`, async () => {
    let files = {};
    for (const [i, [now, sent, o, want]] of steps.entries()) {
      for (const d of o.drop || []) delete files[d];
      const r = await run(widget, family, now, sent, { ...files, ...(o.put || {}) }, o.near, param), at = `run ${i + 1} (${now.slice(11, 16)}Z), shown:\n${r.text}`;
      files = r.files;
      if (o.near && !o.held) assert.match(files[FILE] || "", /"_source":"KBGD"/, `the nearby TAF is saved over this airport's: ${at}`);
      if (want.cat) assert.equal(r.cat, want.cat, at);
      if (want.has) assert.match(r.text, want.has, at);
      if (want.not) assert.doesNotMatch(r.text, want.not, at);
      if (want.mark) want.mark(JSON.parse(files[MARK]));
    }
  });
}

const OLD = taf(`${D3}23:40:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "VFR");                                 // 5:40 PM
const COR = taf(OLD.issueTime, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "IFR", { head: "COR ", time: "032352" });
const PLAIN = taf(OLD.issueTime, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "IFR", { time: "032352" });              // a later time in its text, no "COR"
const SHORT = taf(`${D4}01:10:00Z`, `${D4}01:00:00Z`, `${D4}03:00:00Z`, "IFR");                               // 7:10 PM, ends 9 PM
const LONG = taf(`${D4}01:10:00Z`, `${D4}01:00:00Z`, `${D5}00:00:00Z`, "IFR");
const FOLLOW = taf(`${D4}00:50:00Z`, `${D4}03:00:00Z`, `${D5}03:00:00Z`, "VFR");                              // older, starts when SHORT ends
const AMD = taf(`${D4}02:10:00Z`, `${D4}02:00:00Z`, `${D5}00:00:00Z`, "LIFR", { head: "AMD " });

// ---------- V1: a settled "unreadable" note ----------
const unread = { has: UNREAD }, clean = (cat) => ({ cat, not: UNREAD });
scene("V1 (1f) unreadable, then readable; it ends and an older one that starts then follows: no note", [
  [T("02:00"), [bad(SHORT), FOLLOW], {}, { cat: "VFR", has: UNREAD }], [T("02:20"), [SHORT, FOLLOW], {}, clean("IFR")],
  [T("03:10"), [FOLLOW], {}, clean("VFR")], [T("03:30"), [FOLLOW], {}, clean("VFR")]]);
scene("V1 (1h) settled by a newer TAF, that one lost to a nearby TAF: neither the note nor the original comes back", [
  [T("02:00"), [OLD, bad(COR)], {}, { cat: "VFR", has: UNREAD }], [T("02:20"), [AMD], {}, clean("LIFR")], [T("02:40"), [], { near: true }, clean("MVFR")],
  [T("03:00"), [OLD], {}, clean("LIFR")], [T("03:20"), null, {}, clean("LIFR")]]);
scene("V1 (1h) ... and with the TAF file gone", [
  [T("02:00"), [OLD, bad(COR)], {}, unread], [T("02:20"), [AMD], {}, clean("LIFR")], [T("02:40"), [OLD], { drop: [FILE] }, clean("LIFR")]]);
scene("V1 a readable COR settles it, #170 saves the original over the COR twice", [
  [T("02:00"), [OLD, bad(COR)], {}, unread], [T("02:20"), [OLD, COR], {}, clean("IFR")], [T("02:40"), [OLD], { put: r170(OLD) }, clean("IFR")], [T("03:00"), [OLD], { put: r170(OLD) }, clean("IFR")]]);
scene("V1 the unreadable record is sent again after it was settled", [
  [T("02:00"), [OLD, bad(COR)], {}, unread], [T("02:20"), [OLD, COR], {}, clean("IFR")], [T("02:40"), [OLD, bad(COR)], {}, clean("IFR")]]);
scene("V1 a newer unreadable one that nothing settled is kept: the readable one is older", [
  [T("02:00"), [OLD, bad(AMD)].map((t) => (t.issueTime === AMD.issueTime ? { ...t, issueTime: `${D4}01:50:00Z` } : t)), {}, { cat: "VFR", has: UNREAD }],
  [T("02:20"), [LONG], {}, { cat: "IFR", has: UNREAD }], [T("02:40"), [LONG], { put: r170(OLD) }, { cat: "IFR", has: UNREAD }], [T("03:00"), null, {}, { cat: "IFR", has: UNREAD }]]);
{
  // A newer TAF still waiting to start doesn't settle it: the unreadable one may have changed the one in effect
  const B = taf(`${D4}00:30:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "VFR", { mil: true }), X = bad(taf(`${D4}01:00:00Z`, `${D4}01:00:00Z`, `${D5}00:00:00Z`, "IFR", { mil: true })), W = taf(`${D4}01:40:00Z`, `${D4}04:00:00Z`, `${D5}04:00:00Z`, "MVFR", { mil: true });
  scene("V1 a newer TAF settles it only once it counts", [
    [T("02:00"), [B, X], {}, { cat: "VFR", has: UNREAD }], [T("02:20"), [B, W], {}, { cat: "VFR", has: UNREAD }], [T("04:10"), [W], {}, clean("MVFR")], [T("04:30"), [W], { drop: [FILE] }, clean("MVFR")]]);
  scene("V1 two unreadable ones, only the later one settled: the other is still said", [
    [T("02:00"), [B, X, bad(W)], {}, { cat: "VFR", has: UNREAD }], [T("02:20"), [B, W], {}, { cat: "VFR", has: UNREAD }], [T("02:40"), [B, W], {}, { cat: "VFR", has: UNREAD }], [T("04:10"), [W], {}, clean("MVFR")]]);
}

// ---------- V2: a replaced TAF ----------
const NOT_OLD = /TAF 5:40 PM|· issued 5:40 PM/, ended = { has: /AMA TAF ended 9 PM/, not: NOT_OLD }, IFR = { cat: "IFR", not: NOT_OLD };
scene("V2 (2c, 2f) #170 saves a nearby TAF over it; the older one is sent before and after its end", [
  [T("02:00"), [SHORT, OLD], {}, IFR], [T("02:45"), [OLD], { put: NEAR170 }, IFR], [T("03:10"), [OLD], {}, ended], [T("03:30"), [OLD], { put: r170(OLD) }, ended], [T("04:30"), [OLD], { drop: [FILE] }, ended]]);
scene("V2 (2c) ... and first sent after its end", [[T("02:00"), [SHORT, OLD], {}, IFR], [T("03:10"), [OLD], { put: NEAR170 }, ended]]);
scene("V2 (2d) this version saves the nearby TAF over it", [
  [T("02:00"), [SHORT, OLD], {}, IFR], [T("02:30"), [], { near: true }, { cat: "MVFR", has: /BGD/ }], [T("02:45"), [OLD], {}, IFR], [T("03:10"), [OLD], {}, ended]]);
// The present rule for a nearby TAF is unchanged: used when the service answers without this airport's TAF. When it has none near
// either, or doesn't answer, this airport's own is shown, cached, even after a nearby one was saved over it
scene("V2 this airport's TAF still valid but missing from the answer: a nearby one's; none near, or no connection: its own, cached", [
  [T("02:00"), [LONG], {}, IFR], [T("02:20"), [], { near: true }, { cat: "MVFR", has: /BGD/, not: WARN }], [T("02:40"), [], {}, { cat: "IFR", has: /cached|saved TAF/, not: /BGD|unreadable|cancelled/ }],
  [T("03:00"), [], { near: true }, { cat: "MVFR", has: /BGD/ }], [T("03:20"), null, {}, { cat: "IFR", has: /cached|saved TAF/, not: /BGD|unreadable|cancelled/ }]]);
scene("V2 the typed-in backup's TAF: the same, its older one doesn't come back", [
  [T("02:00"), [LONG, OLD], {}, IFR], [T("02:20"), [OLD], { drop: ["taf-KLBB-cache.json"] }, IFR]], "KLBB KAMA");
scene("V2 (2e) the TAF file is gone", [[T("02:00"), [SHORT, OLD], {}, IFR], [T("02:20"), [OLD], { drop: [FILE] }, IFR], [T("03:10"), [OLD], { drop: [FILE] }, ended]]);
scene("V2 (2h) a COR with an issue time of its own", [
  [T("02:00"), [taf(`${D3}23:52:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "IFR", { head: "COR " }), OLD], {}, IFR], [T("02:30"), [], { near: true }, { cat: "MVFR" }], [T("02:45"), [OLD], {}, IFR]]);
scene("V2 (1e) only a later time in its text, no \"COR\"; #170 saves the original over it", [
  [T("02:00"), [OLD, bad(PLAIN)], {}, unread], [T("02:20"), [OLD, PLAIN], {}, clean("IFR")], [T("03:00"), [OLD], { put: r170(OLD) }, clean("IFR")]]);
{
  // Military text: B in effect, W waiting for its start, A older. Both B and W are remembered
  const B = taf(`${D4}00:30:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "IFR", { mil: true }), W = taf(`${D4}01:40:00Z`, `${D4}04:00:00Z`, `${D5}04:00:00Z`, "MVFR", { mil: true }), A = taf(`${D3}23:40:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "VFR", { mil: true });
  const b = { cat: "IFR", not: NOT_OLD }, w = { cat: "MVFR", not: NOT_OLD };
  scene("V2 B in effect and W waiting; the TAF file gone, W and A sent", [[T("02:00"), [B, W], {}, b], [T("02:20"), [W, A], { drop: [FILE] }, b], [T("03:50"), [A], { drop: [FILE] }, b], [T("04:10"), [A], { drop: [FILE] }, w]]);
  scene("V2 B in effect and W waiting; a nearby TAF saved over both, W and A sent", [[T("02:00"), [B, W], {}, b], [T("02:10"), [], { near: true, held: true }, { cat: "MVFR", has: /BGD/ }], [T("02:20"), [W, A], { put: NEAR170 }, b], [T("04:10"), [W, A], {}, w]]);
  scene("V2 B in effect and W waiting; #170 in between, W and A sent", [[T("02:00"), [B, W], {}, b], [T("02:20"), [W, A], { put: NEAR170 }, b], [T("02:40"), [W, A], { put: { [FILE]: JSON.stringify(save(A, W)) } }, b], [T("04:10"), [A], { put: r170(A) }, w]]);
}
scene("V2 a cancellation ends the remembered ones too, and one issued after it counts", [
  [T("02:00"), [SHORT, OLD], {}, IFR], [T("02:20"), [{ ...bad(LONG), issueTime: `${D4}02:10:00Z`, rawTAF: "TAF AMD KAMA 040210Z 0402/0500 CNL" }], {}, { has: /AMA TAF cancelled 8:10 PM/ }],
  [T("02:40"), [SHORT, OLD], { drop: [FILE] }, { has: /AMA TAF cancelled 8:10 PM/, not: NOT_OLD }], [T("03:00"), [taf(`${D4}02:50:00Z`, `${D4}02:00:00Z`, `${D5}00:00:00Z`, "MVFR")], {}, { cat: "MVFR", not: /cancelled/ }]]);
scene("V2 a NIL ends the remembered ones too", [
  [T("02:00"), [SHORT, OLD], {}, IFR], [T("02:20"), [{ ...bad(LONG), issueTime: `${D4}02:10:00Z`, rawTAF: "TAF KAMA 040210Z NIL" }], {}, { has: /AMA TAF is NIL 8:10 PM/ }], [T("02:40"), [SHORT, OLD], { put: r170(OLD) }, { has: /AMA TAF is NIL 8:10 PM/, not: NOT_OLD }]]);
scene("V2 one that only starts when the newer one ends still follows it, the TAF file gone", [
  [T("02:00"), [SHORT, FOLLOW], {}, { cat: "IFR", has: /older/ }], [T("02:20"), [FOLLOW], { drop: [FILE] }, { cat: "IFR", has: /older/ }], [T("03:10"), [FOLLOW], {}, { cat: "VFR", not: WARN }]]);
scene("V2 the remembering file damaged and the TAF file gone: the older one never unmarked, until a newer one comes", [
  [T("02:00"), [LONG, OLD], {}, IFR], [T("02:20"), [OLD], { drop: [FILE], put: { [MARK]: "{\"id\":\"KAMA\",\"tafs\":[{\"icaoId\"" } }, { cat: "VFR", has: /may be cancelled/ }], [T("02:40"), [OLD], {}, { cat: "VFR", has: /may be cancelled/ }],
  [T("03:00"), [taf(`${D4}02:50:00Z`, `${D4}02:00:00Z`, `${D5}00:00:00Z`, "MVFR")], {}, { cat: "MVFR", not: WARN }]]);
scene("V2 normal use, TAF after TAF: never a note", [
  [T("00:10"), [OLD], {}, { cat: "VFR", not: WARN }], [T("00:30"), [OLD], {}, { cat: "VFR", not: WARN }], [T("01:20"), [LONG], {}, { cat: "IFR", not: WARN }], [T("02:20"), [AMD], {}, { cat: "LIFR", not: WARN }]]);
scene("V2 what is remembered: both that matter, whole; none that is replaced", [
  [T("00:10"), [OLD], {}, { mark: (m) => assert.deepEqual(m.tafs.map((t) => t.issueTime), [OLD.issueTime]) }], [T("02:00"), [SHORT, OLD], {}, { mark: (m) => assert.deepEqual(m.tafs.map((t) => t.issueTime), [SHORT.issueTime, OLD.issueTime]) }],
  [T("02:20"), [AMD], {}, { mark: (m) => { assert.deepEqual(m.tafs.map((t) => t.issueTime), [AMD.issueTime]); assert.equal(m.tafs[0].fcsts.length, 1); } }]]);

// ---------- Two that can't be put in order: both remembered (owner, 29 Dec 2026) ----------
{
  const DUO = taf(OLD.issueTime, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "IFR"), both = { cat: "IFR", has: /2 AMA TAFs disagree|TAFs disagree/ };   // the same issue time, and the same time in the text
  for (const [order, pair] of [["VFR first", [OLD, DUO]], ["IFR first", [DUO, OLD]]]) {
    scene(`disagree (${order}): no connection, twice: still the worse one, still said`, [[T("02:00"), pair, {}, both], [T("02:20"), null, {}, both], [T("02:40"), null, {}, both]]);
    scene(`disagree (${order}): the TAF file gone, or #170 saved one of them, no connection`, [[T("02:00"), pair, {}, both], [T("02:20"), null, { drop: [FILE] }, both], [T("02:40"), null, { put: r170(OLD) }, both], [T("03:00"), null, { put: r170(DUO) }, both]]);
    scene(`disagree (${order}): missing from the answer: a nearby one; then no connection, and none near`, [[T("02:00"), pair, {}, both], [T("02:20"), [], { near: true }, { cat: "MVFR", has: /BGD/, not: /disagree/ }], [T("02:40"), null, {}, both], [T("03:00"), [], {}, both]]);
    scene(`disagree (${order}): only one of them sent: that's the service's answer, also later with no connection`, [[T("02:00"), pair, {}, both], [T("02:20"), [OLD], {}, { cat: "VFR", not: WARN }], [T("02:40"), null, {}, { cat: "VFR", not: WARN }]]);
    scene(`disagree (${order}): a newer TAF, a correction or a cancellation ends it`, [[T("02:00"), pair, {}, both], [T("02:20"), [COR], {}, { cat: "IFR", not: WARN }], [T("02:30"), null, {}, { cat: "IFR", not: WARN }], [T("02:40"), pair, {}, { cat: "IFR", not: WARN }], [T("02:50"), [AMD], {}, { cat: "LIFR", not: WARN }], [T("03:10"), null, { drop: [FILE] }, { cat: "LIFR", not: WARN }],
      [T("03:20"), [{ ...bad(AMD), issueTime: `${D4}03:15:00Z`, rawTAF: "TAF AMD KAMA 040315Z 0403/0500 CNL" }], {}, { has: /cancelled 9:15 PM/, not: /disagree/ }], [T("03:40"), pair, {}, { has: /cancelled 9:15 PM/, not: /disagree/ }]]);
  }
  const ENDS = taf(OLD.issueTime, `${D4}00:00:00Z`, `${D4}03:00:00Z`, "IFR");
  for (const [order, pair] of [["it is first", [ENDS, OLD]], ["it is second", [OLD, ENDS]]]) scene(`disagree: one of them ends (${order}): the other is still said to be uncertain`, [
    [T("02:00"), pair, {}, both], [T("03:10"), pair, {}, { cat: "VFR", has: /disagree/ }], [T("03:30"), null, {}, { cat: "VFR", has: /disagree/ }], [T("03:50"), [OLD], {}, { cat: "VFR", not: WARN }]]);
  // A newer one that ends before the two: they're replaced by it, so never said to disagree with it, and don't come back (D23)
  scene("disagree: a newer TAF that ends before the two replaced them", [[T("02:00"), [OLD, DUO], {}, both], [T("02:20"), [SHORT], {}, { cat: "IFR", not: WARN }], [T("02:40"), null, {}, { cat: "IFR", not: WARN }], [T("02:50"), [SHORT, OLD, DUO], {}, { cat: "IFR", not: WARN }], [T("03:10"), [OLD, DUO], {}, ended], [T("03:30"), null, {}, { ...ended, not: /5:40 PM|disagree/ }]]);
  // One with no readable issue time can't be put in order either
  const UNDATED = { ...DUO, issueTime: "x" };
  scene("disagree: one without a readable issue time: remembered too, until the service answers without it", [
    [T("02:00"), [OLD, UNDATED], {}, both], [T("02:20"), null, {}, both], [T("02:40"), null, { drop: [FILE] }, both], [T("03:00"), [OLD], {}, { cat: "VFR", not: WARN }], [T("03:20"), null, {}, { cat: "VFR", not: WARN }]]);
  scene("disagree: the one saved copy downloaded again with small differences isn't two TAFs", [
    [T("02:00"), [OLD], {}, { cat: "VFR", not: WARN }], [T("02:20"), null, { put: r170({ ...OLD, fcsts: [{ ...OLD.fcsts[0], wspd: 9 }] }) }, { cat: "VFR", not: WARN }], [T("02:40"), [{ ...OLD, fcsts: [{ ...OLD.fcsts[0], wspd: 10 }] }], {}, { cat: "VFR", not: WARN }], [T("03:00"), null, {}, { cat: "VFR", not: WARN }]]);
}

// ---------- V3: a date that doesn't exist ----------
{
  const D = (d) => `2026-12-0${d}T`, a = taf(`${D(1)}00:10:00Z`, `${D(1)}00:00:00Z`, `${D(2)}00:00:00Z`, "IFR", { time: "010900" }), odd = taf(a.issueTime, `${D(1)}00:00:00Z`, `${D(2)}00:00:00Z`, "VFR", { time: "311000" });
  scene("V3 (3a) the same issue time, one timed 31 November: order unknown, the worse one, said", [[`${D(1)}10:30:30Z`, [a, odd], {}, { cat: "IFR", has: /disagree/ }], [`${D(1)}10:50:30Z`, [odd, a], {}, { cat: "IFR", has: /disagree/ }]]);
  const v = taf(a.issueTime, `${D(1)}00:00:00Z`, `${D(2)}00:00:00Z`, "VFR", { time: "010900" });
  scene("V3 an unreadable one timed 31 November, the readable one has the same issue time: still said", [[`${D(1)}10:30:30Z`, [v, bad(odd)], {}, { cat: "VFR", has: UNREAD }], [`${D(1)}10:50:30Z`, [v], {}, { cat: "VFR", has: UNREAD }]]);
}
const part = (now) => loadCore(["core/airport.js", "widgets/taf/settings.js", "core/taf-colors.js", "core/weather-data.js", "core/weather.js", "core/weather-text.js"], ["tafText"], { Date: fixedDate(Date.parse(now)), DateFormatter, Color, args: { widgetParameter: "KAMA" }, config: { runsInWidget: true } });
for (const [now, issue, time, want] of [
  ["2026-12-01T02:00:00Z", "2026-11-30T23:40:00Z", "010005", "2026-12-01T00:05"], ["2026-12-01T02:00:00Z", "2026-12-01T00:05:00Z", "302352", "2026-11-30T23:52"],
  ["2027-01-01T02:00:00Z", "2026-12-31T23:40:00Z", "010005", "2027-01-01T00:05"], ["2027-01-01T02:00:00Z", "2027-01-01T00:05:00Z", "312352", "2026-12-31T23:52"],
  ["2028-02-29T02:00:00Z", "2028-02-28T23:40:00Z", "290005", "2028-02-29T00:05"], ["2028-03-01T02:00:00Z", "2028-02-29T23:40:00Z", "010005", "2028-03-01T00:05"], ["2028-03-01T02:00:00Z", "2028-03-01T00:05:00Z", "292352", "2028-02-29T23:52"],
  ["2027-03-01T02:00:00Z", "2027-02-28T23:40:00Z", "010005", "2027-03-01T00:05"], ["2027-03-01T02:00:00Z", "2027-03-01T00:05:00Z", "282352", "2027-02-28T23:52"],
  ["2027-03-01T14:00:00Z", "2027-03-01T00:10:00Z", "291000", null], ["2027-03-02T14:00:00Z", "2027-03-02T00:10:00Z", "301000", null], ["2027-03-03T14:00:00Z", "2027-03-03T00:10:00Z", "311000", null], ["2028-03-01T14:00:00Z", "2028-03-01T00:10:00Z", "301000", null],
  ["2026-12-01T14:00:00Z", "2026-12-01T00:10:00Z", "311000", null], ["2027-05-01T14:00:00Z", "2027-05-01T00:10:00Z", "311000", null], ["2027-07-01T14:00:00Z", "2027-07-01T00:10:00Z", "311000", null], ["2027-10-01T14:00:00Z", "2027-10-01T00:10:00Z", "311000", null],
  ["2026-12-04T02:00:00Z", "2026-12-03T23:40:00Z", "002352", null], ["2026-12-04T02:00:00Z", "2026-12-03T23:40:00Z", "322352", null], ["2026-12-04T02:00:00Z", "2026-12-03T23:40:00Z", "032452", null], ["2026-12-04T02:00:00Z", "2026-12-03T23:40:00Z", "032360", null]])
  test(`V3 text time ${time}Z, issued ${issue}: ${want || "not believed"}`, () => {
    const t = part(now).tafText({ icaoId: "KAMA", issueTime: issue, rawTAF: `TAF COR KAMA ${time}Z 0100/0200` }).time;
    assert.equal(Number.isFinite(t) ? new Date(t).toISOString().slice(0, 16) : null, want);
  });

// ---------- The file itself: cut off, damaged, two widgets at once (the choice run on its own, one process) ----------
const NOW = Date.parse(T("02:20")), D = (o) => JSON.stringify({ id: "KAMA", ...o });
function store(files, sent, hook) {
  let n = 0;                                                       // how many times the remembering file was read or written
  const fm = { local: () => fm, documentsDirectory: () => "", joinPath: (a, b) => b, fileExists: (f) => f in files, createDirectory() {}, isFileStoredIniCloud: () => false, remove: (f) => { delete files[f]; },
    readString: (f) => { if (f === MARK) n++; const h = f === MARK && hook ? hook(n, "read", files, files[f]) : undefined; return h === undefined ? files[f] : h; },
    writeString: (f, t) => { if (f === MARK) n++; const h = f === MARK && hook ? hook(n, "write", files, t) : undefined; files[f] = h === undefined ? t : h; } };
  class Request { async load() { if (!sent) throw new Error("offline"); this.response = { statusCode: 200 }; return { toRawString: () => JSON.stringify(sent) }; } }
  const P = loadCore(["core/airport.js", "widgets/taf/settings.js", "core/taf-colors.js", "core/weather-data.js", "core/weather.js", "core/weather-text.js"], ["loadTaf", "fetchTaf", "settleTaf", "saveMark", "tidyTafs", "tafEntry"],
    { Date: fixedDate(NOW), DateFormatter, Color, FileManager: fm, Request, URL, console: { log() {} }, args: { widgetParameter: "KAMA" }, config: { runsInWidget: true } }, { remainingS: () => 20, withTimeout: (p) => p, stationsNear: async () => [] });
  return { P, count: () => n, go: async () => { await P.fetchTaf({ taf: await P.loadTaf("KAMA") }).catch(() => {}); return P.settleTaf(NOW / 1000); } };
}
const V2SRC = !process.env.TDW_TEST_SCRIPTS, whole = D({ tafs: [save(LONG)] });      // these read src/, not built scripts
if (V2SRC) {
  test("file: a save cut off at any length, the TAF file gone: the older TAF never unmarked", async () => {
    for (let k = 0; k < whole.length; k += 5) {
      const r = await store({ [MARK]: whole.slice(0, k) }, [OLD]).go();
      assert.ok(r.taf.issueTime === OLD.issueTime && r.amber && /may be cancelled: record damaged/.test(r.notes.join()), `cut at ${k}: ${r.notes}`);
    }
  });
  test("file: damaged in other ways (another airport's, a TAF of another airport, no groups, not a list)", async () => {
    for (const t of ["", "null", "[]", "{}", D({ tafs: {} }), D({ tafs: [null] }), D({ tafs: [save(NEAR)] }), D({ tafs: [save(bad(LONG))] }), whole.replace('"id":"KAMA"', '"id":"KLBB"')]) {
      const r = await store({ [MARK]: t }, [OLD]).go();
      assert.ok(r.amber && /record damaged/.test(r.notes.join()), `${t.slice(0, 60)}: ${r.notes}`);
    }
  });
  test("file: this run's own save cut off: written again whole, the newer TAF still there next time", async () => {
    for (const cut of [0, 10, 200]) {
      const files = {}; let once = true;
      await store(files, [LONG, OLD], (n, what, f, t) => { if (what === "write" && once) { once = false; return t.slice(0, cut); } }).go();
      delete files[FILE];
      const r = await store(files, [OLD]).go();
      assert.equal(r.taf.issueTime, LONG.issueTime, `cut at ${cut}`);
    }
  });
  // Everything another widget's run saves (both files, as it really does), put in at each reading or writing of the file by this
  // one, just before it: also in the gap between this one's last look and its save, which a file lock would be needed to close
  test("file: another widget saves the newer TAF at any moment of this one's run (sent only the older): kept, no note", async () => {
    const start = { [FILE]: JSON.stringify(save(OLD)) }, other = { ...start }; await store(other, [LONG]).go();
    const quiet = store({ ...start }, [OLD]); await quiet.go(); assert.ok(quiet.count() > 5);
    for (let at = 1; at <= quiet.count(); at++) {
      const files = { ...start };
      await store(files, [OLD], (n) => { if (n === at) Object.assign(files, other); }).go();
      assert.equal(JSON.parse(files[MARK]).lost, undefined, `moment ${at}`);
      const r = await store({ [MARK]: files[MARK] }, [OLD]).go();          // the next run, the TAF file gone
      assert.deepEqual([r.taf.issueTime, r.notes.length], [LONG.issueTime, 0], `moment ${at}`);
    }
  });
  test("file: read while another widget is writing it (half there): no note stays, and none is shown", async () => {
    const files0 = { [FILE]: JSON.stringify(save(LONG)), [MARK]: whole }, quiet = store({ ...files0 }, [LONG]); await quiet.go(); assert.ok(quiet.count() > 1);
    for (let at = 1; at <= quiet.count(); at++) {
      const files = { ...files0 }, r = await store(files, [LONG], (n, what, f, t) => (n === at && what === "read" ? t.slice(0, 40) : undefined)).go();
      assert.equal(JSON.parse(files[MARK]).lost, undefined, `read ${at}`); assert.deepEqual(r.notes.length, 0, `read ${at}: ${r.notes}`);
    }
  });
}
