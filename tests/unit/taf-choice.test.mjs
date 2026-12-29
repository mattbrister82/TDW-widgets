// Which TAF is used (src/core/taf-choice.js; S204-F01, F02, F03): the built TDW TAF and TDW Large run whole in the
// simulated Scriptable, with made-up records. Nothing here shows what a real cancelled TAF from
// aviationweather.gov looks like: none has been found (F01 stays open for that).
//   TDW_TEST_SCRIPTS: another scripts folder (to run the same checks on an older release)
// "protection": right before this change too, and must stay so.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { loadCore, fixedDate, DateFormatter, Color } from "./load-core.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), SCRIPTS = process.env.TDW_TEST_SCRIPTS || path.join(HERE, "..", "..", "scripts");
const NOW = "2026-12-04T02:00:30Z", D3 = "2026-12-03T", D4 = "2026-12-04T", D5 = "2026-12-05T", at = (s) => Date.parse(s) / 1000;   // 8:00 PM Central
const FILE = "taf-KAMA-cache.json", MARK = "taf-cancelled-KAMA.json";
const SKY = { VFR: ["6+", 8000, "SCT", "P6SM SCT080"], MVFR: ["6+", 2500, "OVC", "P6SM OVC025"], IFR: [2, 600, "OVC", "2SM OVC006"], LIFR: [1, 400, "OVC", "1SM OVC004"] };
const MIL = { VFR: "9999 SCT080 QNH2992INS", MVFR: "9999 OVC025 QNH2992INS", IFR: "3200 OVC006 QNH2992INS", LIFR: "1600 OVC004 QNH2992INS" };
const z = (s) => s.slice(8, 10) + s.slice(11, 13);
// issue, start and end (UTC), category. o: { id, mil: a military one, raw, wx, gst, fcsts, none: no groups, set }
const taf = (issue, from, to, cat = "VFR", o = {}) => {
  const [visib, base, cover, text] = SKY[cat], id = o.id || "KAMA";
  return { icaoId: id, lat: 35.22, lon: -101.71, issueTime: issue, validTimeFrom: at(from), validTimeTo: at(to),
    rawTAF: o.raw ?? `TAF ${id} ${issue.slice(8, 10)}${issue.slice(11, 13)}${issue.slice(14, 16)}Z ${z(from)}/${z(to)} 20008KT ${o.mil ? MIL[cat] : text}`,
    fcsts: o.none ? [] : [{ timeFrom: at(from), timeTo: at(to), fcstChange: null, wdir: 200, wspd: 8, wgst: o.gst || null, visib, wxString: o.wx || null, clouds: [{ cover, base }] }], ...(o.set || {}) };
};
const OLD = taf(`${D3}23:40:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`);                                   // 5:40 PM, in effect, VFR
const NEXT = (o = {}) => taf(`${D4}01:20:00Z`, `${D4}03:00:00Z`, `${D5}03:00:00Z`, "IFR", o);             // 7:20 PM, coded from 9 PM, IFR
const AMEND = taf(`${D4}01:40:00Z`, `${D4}01:00:00Z`, `${D5}00:00:00Z`, "LIFR");                          // 7:40 PM, in effect, LIFR
const M_OLD = taf(OLD.issueTime, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "VFR", { mil: true }), M_NEXT = NEXT({ mil: true });
const CNL = (o = {}) => taf(`${D4}01:10:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "VFR", { none: true, raw: "TAF AMD KAMA 040110Z 0400/0500 CNL", ...o });   // 7:10 PM
const NIL = (o = {}) => CNL({ raw: "TAF KAMA 040110Z NIL", ...o });
const BAD = taf(`${D4}01:10:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "VFR", { none: true });
const save = (t, next) => ({ ...t, _source: t.icaoId, _nextSaved: next ? { ...next, _source: next.icaoId } : undefined });
const store = (t, next) => ({ [FILE]: JSON.stringify(save(t, next)) });
const mark = (o) => ({ [MARK]: JSON.stringify({ id: "KAMA", ...o }) });
const OTHERS = "KLBB KDUX KCAO KSPD KLAA KLHX KTAD KPUB KCOS KFLY KAPA KBKF KGUY KBGD KRTN KCSM KOJA KRQO KOKC KPPA KCDS KCVN KTCC KLVS KSAF".split(" ");
const only = (list, more = {}) => ({ tafList: { KAMA: list }, noTaf: OTHERS, ...more });                  // no other airport has a TAF
const near = (list, more = {}) => ({ tafList: { KAMA: list, KBGD: [taf(`${D3}23:41:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "MVFR", { id: "KBGD" })] }, ...more });   // a nearby one has
const NO_METAR = { metarStatus: 204 };

// ---------- Cases ----------
const CASES = [], WIDGETS = [["TAF", "TDW TAF", "medium"], ["small", "TDW TAF", "small"], ["Large", "TDW Large", "large"]];
const TESTS = [];
// check(out, w): out = { all: every text, line, cats, file, mark, requests }
function both(name, c, check, which = ["TAF", "Large"]) {
  for (const [w, widget, family] of WIDGETS) if (which.includes(w)) {
    const n = `${w}: ${name}`;
    CASES.push({ param: "KAMA", now: NOW, files: {}, savedTaf: FILE, showFiles: [MARK, FILE], ...(typeof c === "function" ? c(w) : c), name: n, widget, family });
    assert.ok(!TESTS.some(([x]) => x === n), `two cases called ${n}`);
    TESTS.push([n, (o) => check(o, w)]);
  }
}
const ALL3 = ["TAF", "small", "Large"];
const has = (o, re) => assert.match(o.all.join("\n"), re), hasnt = (o, re) => assert.doesNotMatch(o.all.join("\n"), re);
const kept = (o, a, b = "none") => assert.equal(o.file, `saved TAF: ${a}; next: ${b}`);
const T = { old: "KAMA 2026-12-03T23:40:00Z", next: "KAMA 2026-12-04T01:20:00Z", amend: "KAMA 2026-12-04T01:40:00Z" };
const shows = (o, issued) => assert.ok(o.line.includes(issued), `${issued} not in: ${o.line}`);
const cancelled = (o) => { has(o, /AMA TAF cancelled 7:10 PM/); hasnt(o, /TAF 5:40 PM|AMA · issued 5:40 PM/); };

// F01: cancelled, NIL, unreadable
both("a cancellation alone, the older TAF saved, no other airport", { files: store(OLD), world: only([CNL()]) }, (o) => { cancelled(o); hasnt(o, /valid until|· to /); });
both("a cancellation and the older TAF in one answer", { world: only([OLD, CNL()]) }, cancelled);
both("a cancellation that still has forecast groups", { files: store(OLD), world: only([{ ...OLD, issueTime: CNL().issueTime, rawTAF: "TAF AMD KAMA 040110Z 0400/0500 CNL 20008KT P6SM SCT080" }]) }, cancelled);
both("a cancellation with no groups field and no validity times", { files: store(OLD), world: only([CNL({ set: { fcsts: null, validTimeFrom: null, validTimeTo: null } })]) }, cancelled);
both("a cancellation, a nearby airport has a TAF: used, named, with the note", { files: store(OLD), world: near([CNL()]) }, (o, w) => { cancelled(o); has(o, /BGD/);
  if (w === "TAF") has(o, /^⚠️ AMA TAF cancelled 7:10 PM · Summary only$/m); if (w === "small") has(o, /^⚠️ AMA TAF cancelled 7:10 PM · .*Not a briefing$/m); }, ALL3);
both("a cancellation, no METAR either", { files: store(OLD), world: only([CNL()], NO_METAR) }, (o) => has(o, /AMA TAF cancelled 7:10 PM\. No current METAR for AMA/), ALL3);
both("small: a cancellation, no other TAF: said at the top right", { files: store(OLD), world: only([CNL()]) }, (o) => { cancelled(o); has(o, /^TAF cancelled$/m); }, ["small"]);
both("the cancelled TAF is sent again an hour later", { files: store(OLD), runs: 2, gapMin: 60, world: only([CNL()]), worldSecondRun: only([OLD]) }, cancelled);
both("offline an hour after a cancellation", { files: store(OLD), runs: 2, gapMin: 60, world: only([CNL()]), worldSecondRun: { offline: true } }, (o) => { hasnt(o, /5:40 PM/); has(o, /AMA TAF cancelled 7:10 PM/); });
both("a saved TAF still to start, issued before the cancellation, is dropped", { files: store(M_OLD, taf(`${D4}01:00:00Z`, `${D4}03:00:00Z`, `${D5}03:00:00Z`, "IFR", { mil: true })), world: only([CNL()]) }, (o) => { cancelled(o); hasnt(o, /9 PM/); });
both("the backup's TAF is cancelled", { param: "KLBB KAMA", files: { "taf-KLBB-cache.json": JSON.stringify(save(OLD)) }, savedTaf: "taf-KLBB-cache.json", world: only([CNL()]) }, cancelled);
both("a cancellation with no readable time: for this run", { files: store(OLD), world: only([CNL({ set: { issueTime: "x" } }), OLD]) }, (o) => { has(o, /AMA TAF cancelled, time unknown/); hasnt(o, /5:40 PM/); assert.equal(o.mark, "none"); });
both("protection: ... and not remembered", { files: store(OLD), runs: 2, gapMin: 10, world: only([CNL({ set: { issueTime: "x" } }), OLD]), worldSecondRun: only([OLD]) }, (o) => { shows(o, "5:40 PM"); hasnt(o, /cancelled/); });
both("protection: a later TAF after a cancellation is normal", { files: store(OLD), world: only([CNL(), AMEND]) }, (o) => { shows(o, "7:40 PM"); hasnt(o, /cancelled/); });
both("protection: another airport's cancellation changes nothing", { files: store(OLD), world: near([OLD, CNL({ id: "KLBB", raw: "TAF AMD KLBB 040110Z CNL" })]) }, (o) => { shows(o, "5:40 PM"); hasnt(o, /cancelled/); });
both("protection: CNL and NIL only in the remarks", { world: only([{ ...OLD, rawTAF: `${OLD.rawTAF} RMK PREV CNL NIL` }]) }, (o) => { shows(o, "5:40 PM"); hasnt(o, /cancelled|NIL:/); });
both("a NIL ends the older TAF, in its own words", { files: store(OLD), world: only([NIL()]) }, (o, w) => { has(o, /AMA TAF is NIL 7:10 PM: no forecast issued/); hasnt(o, /5:40 PM|cancelled|unreadable/); if (w === "small") has(o, /^TAF NIL$/m); }, ALL3);
both("a NIL is remembered", { files: store(OLD), runs: 2, gapMin: 60, world: only([NIL()]), worldSecondRun: only([OLD]) }, (o) => { has(o, /AMA TAF is NIL 7:10 PM/); hasnt(o, /5:40 PM/); });
both("a NIL, no METAR either", { world: only([NIL()], NO_METAR) }, (o) => has(o, /AMA TAF is NIL 7:10 PM\. No current METAR for AMA/));
both("a newer record nobody can read: the older TAF, in amber", { files: store(OLD), world: only([BAD]) }, (o, w) => { shows(o, "5:40 PM"); has(o, /⚠️.*newer AMA TAF unreadable/); hasnt(o, /cancelled|NIL/); assert.ok(/⚠️/.test(o.line), o.line); });
both("... and that is remembered when only the older one is sent", { files: store(OLD), runs: 2, gapMin: 30, world: only([BAD, OLD]), worldSecondRun: only([OLD]) }, (o) => { shows(o, "5:40 PM"); has(o, /newer AMA TAF unreadable/); });
both("protection: ... until a later one can be read", { files: store(OLD), runs: 2, gapMin: 30, world: only([BAD, OLD]), worldSecondRun: only([AMEND]) }, (o) => { shows(o, "7:40 PM"); hasnt(o, /unreadable/); });

// The separate file: kept, expired, damaged, another airport's
const end = (iss) => mark({ end: { iss: Date.parse(iss), kind: "cnl" } });
both("a cancellation saved by the other widget counts here", { files: { ...store(OLD), ...end(`${D4}01:10:00Z`) }, world: only([OLD]) }, cancelled);
both("just under 36 h: remembered", { now: "2026-12-04T02:00:00Z", fixedClock: true, files: end("2026-12-02T14:00:01Z"), world: only([taf("2026-12-02T14:00:00Z", `${D3}00:00:00Z`, `${D5}00:00:00Z`)]) }, (o) => has(o, /AMA TAF cancelled Wed 8 AM|AMA TAF cancelled Wed 8:00 AM/));
both("protection: at 36 h: forgotten", { now: "2026-12-04T02:00:00Z", fixedClock: true, files: end("2026-12-02T14:00:00Z"), world: only([taf("2026-12-02T14:00:00Z", `${D3}00:00:00Z`, `${D5}00:00:00Z`)]) }, (o) => hasnt(o, /cancelled/));
for (const [why, text] of [["cut off", '{"id":"KAMA","end":{"iss":17'], ["empty", ""], ["not JSON", "x"], ["another airport's inside", '{"id":"KLBB","end":{"iss":1,"kind":"cnl"}}'], ["an unreadable record with no date", '{"id":"KAMA","bads":[{"rawTAF":"TAF KAMA"}]}'], ["a date a year ahead", JSON.stringify({ id: "KAMA", end: { iss: Date.parse("2027-12-04T01:00:00Z"), kind: "cnl" } })]])
  both(`a damaged cancellation file (${why}) is said, not taken for none`, { files: { ...store(OLD), [MARK]: text }, world: only([OLD]) }, (o) => { shows(o, "5:40 PM"); has(o, /⚠️.*AMA TAF may be cancelled: record damaged/); assert.ok(JSON.parse(o.mark).lost > 0); });
both("... still said an hour later", { files: { ...store(OLD), [MARK]: "x" }, runs: 2, gapMin: 60, world: only([OLD]) }, (o) => has(o, /AMA TAF may be cancelled/));
both("protection: ... and no longer once a later TAF comes", { files: { ...store(OLD), [MARK]: "x" }, runs: 2, gapMin: 60, world: only([OLD]), worldSecondRun: only([taf(`${D4}02:30:00Z`, `${D4}02:00:00Z`, `${D5}00:00:00Z`)]) }, (o) => { shows(o, "8:30 PM"); hasnt(o, /may be cancelled/); });
both("a normal run remembers the TAF whole there, and nothing else", { world: only([OLD]) }, (o) => { const m = JSON.parse(o.mark); assert.deepEqual([Object.keys(m), m.tafs.map((t) => t.rawTAF)], [["id", "tafs"], [OLD.rawTAF]]); });

// S204-D22: an NWS TAF counts from its issue; any other from its coded start
const coded = (o, w) => { has(o, /TAF in effect, coded from 9 PM/); hasnt(o, /starts/); if (w === "small") has(o, /^coded 9 PM$/m); };
both("protection: held, nothing else to show: it \"starts\"", { world: only([M_NEXT], NO_METAR) }, (o) => { has(o, /TAF starts 9 PM/); hasnt(o, /in effect/); assert.equal(o.cats[0], "N/A"); }, ALL3);
both("NWS: a new TAF is used at once, not the saved older one", { files: store(OLD), world: only([NEXT()]) }, (o, w) => { shows(o, "7:20 PM"); coded(o, w); hasnt(o, /5:40 PM/); kept(o, T.next); });
both("NWS: ... without a METAR: its first period, with its start", { files: store(OLD), world: only([NEXT()], NO_METAR) }, (o, w) => { assert.equal(o.cats[0], "IFR"); coded(o, w); hasnt(o, /5:40 PM/); }, ALL3);
both("NWS: ... the older one's warnings aren't shown", { files: store({ ...OLD, fcsts: [{ ...OLD.fcsts[0], wxString: "TSRA" }] }), world: only([NEXT()], NO_METAR) }, (o) => hasnt(o, /⛈️/));
both("NWS: ... and the one in effect before isn't asked for", { files: store(OLD), world: only([NEXT()], { tafNowList: { KAMA: [OLD] } }) }, (o) => assert.ok(!o.requests.some((r) => /time=valid/.test(r)), o.requests.join("\n")));
both("NWS: ... two whose order can't be told: the worse first period, not \"starts\"", { world: only([{ ...NEXT(), fcsts: [{ ...NEXT().fcsts[0], visib: "6+", clouds: [{ cover: "SCT", base: 8000 }] }] }, NEXT()], NO_METAR) }, (o, w) => { assert.equal(o.cats[0], "IFR"); coded(o, w); has(o, /disagree/); });
both("NWS: an amendment coded from the next hour counts at once", { files: store(OLD), now: "2026-12-04T01:42:00Z", world: only([taf(`${D4}01:40:00Z`, `${D4}02:00:00Z`, `${D5}00:00:00Z`, "LIFR")], NO_METAR) }, (o) => { assert.equal(o.cats[0], "LIFR"); shows(o, "7:40 PM"); has(o, /TAF in effect, coded from 8 PM/); });
for (const [s, want, no] of [["01:19:59", "5:40 PM", /^TAF 7:20 PM|issued 7:20 PM|partial/m], ["01:20:00", "7:20 PM", /5:40 PM/], ["01:20:01", "7:20 PM", /5:40 PM/]])
  both(`NWS: ${s}Z against an issue at 01:20:00Z`, { now: `${D4}${s}Z`, fixedClock: true, files: store(OLD), world: only([NEXT()]) }, (o) => { shows(o, want); hasnt(o, no); assert.ok(o.cats.includes("IFR"), "the new TAF's rows"); });
for (const [who, next, old] of [["military", M_NEXT, M_OLD], ["no raw text", NEXT({ raw: "" }), taf(OLD.issueTime, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "VFR", { raw: "" })]])
  both(`protection: not known to be NWS (${who}): held until its coded start`, { files: store(old), world: only([next]) }, (o) => { shows(o, "5:40 PM"); has(o, /new (TAF )?9 PM/); kept(o, T.old, T.next); });
both("protection: a foreign TAF in statute miles: held", { param: "CYYZ", savedTaf: "taf-CYYZ-cache.json", files: { "taf-CYYZ-cache.json": JSON.stringify(save(taf(OLD.issueTime, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "VFR", { id: "CYYZ" }))) }, world: { tafList: { CYYZ: [NEXT({ id: "CYYZ" })] }, noTaf: OTHERS } }, (o) => { shows(o, "5:40 PM"); has(o, /new (TAF )?9 PM/); });
for (const [s, want] of [["02:59:59", "5:40 PM"], ["03:00:00", "7:20 PM"], ["03:00:01", "7:20 PM"]])
  both(`protection: military: ${s}Z against a start at 03:00:00Z`, { now: `${D4}${s}Z`, fixedClock: true, files: store(M_OLD), world: only([M_NEXT]) }, (o) => shows(o, want));

// S204-D23 and D4: after a newer one ends
const SHORT = taf(`${D4}01:00:00Z`, `${D4}01:00:00Z`, `${D4}02:00:00Z`, "IFR");                          // 7:00 PM, ended 8 PM
both("a newer TAF has ended: the older one it overlapped doesn't come back", { files: store(SHORT), world: only([OLD]) }, (o) => { has(o, /AMA TAF ended 8 PM: no newer TAF/); hasnt(o, /5:40 PM/); });
both("small: ... said at the top right", { files: store(SHORT), world: only([OLD]) }, (o) => has(o, /^TAF ended$/m), ["small"]);
both("... nor on the next run, after another TAF was saved over it", { files: store(SHORT), runs: 2, gapMin: 40, world: near([OLD]), worldSecondRun: only([OLD]) }, (o) => { has(o, /AMA TAF ended 8 PM/); hasnt(o, /5:40 PM/); });
both("... offline on the run after", { files: store(SHORT), runs: 2, gapMin: 40, world: only([OLD]), worldSecondRun: { offline: true } }, (o) => { has(o, /AMA TAF ended 8 PM/); hasnt(o, /5:40 PM/); });
both("... three runs, the older one sent each time", { files: store(SHORT), runs: 3, gapMin: 20, world: only([OLD]) }, (o) => { has(o, /AMA TAF ended 8 PM: no newer TAF/); hasnt(o, /5:40 PM/); });
both("... the TAF file gone, the other one still there", { files: mark({ tafs: [save(SHORT)] }), world: only([OLD]) }, (o) => { has(o, /AMA TAF ended 8 PM/); hasnt(o, /5:40 PM/); });
both("no answer: the ended TAF isn't extended, and why there is none is said", { files: store(SHORT), world: { offline: true } }, (o) => has(o, /AMA TAF ended 8 PM: no connection/));
const SHORT2 = taf(`${D4}01:40:00Z`, `${D4}01:00:00Z`, `${D4}03:00:00Z`), AFTER = taf(`${D4}01:20:00Z`, `${D4}03:00:00Z`, `${D5}03:00:00Z`, "IFR", { mil: true }), WITHIN = taf(`${D4}01:20:00Z`, `${D4}02:59:00Z`, `${D5}03:00:00Z`, "IFR", { mil: true });
for (const [how, c] of [["downloaded", (a) => ({ world: only([SHORT2, a]) })], ["saved", (a) => ({ files: store(SHORT2, a), world: only([a]) })]]) {
  both(`an older TAF that starts as the newer one ends follows it (${how})`, c(AFTER), (o) => { shows(o, "7:40 PM"); assert.equal(o.cats.at(-1), "IFR"); has(o, /9 PM older/); if (how === "downloaded") has(o, /then older TAF from 9 PM CST/); hasnt(o, /new (TAF )?9 PM|9 PM new/); });
  both(`protection: ... one that starts a minute before that doesn't (${how})`, c(WITHIN), (o) => { shows(o, "7:40 PM"); assert.ok(!o.cats.includes("IFR"), o.cats.join()); has(o, /(to|until) 9 PM/); });
}
both("hours neither TAF covers get a row of their own", { world: only([taf(M_OLD.issueTime, `${D4}00:00:00Z`, `${D4}05:00:00Z`, "VFR", { mil: true }), taf(`${D4}01:20:00Z`, `${D4}07:00:00Z`, `${D5}03:00:00Z`, "IFR", { mil: true })]) }, (o) => { has(o, /11 PM/); assert.ok(o.cats.includes("N/A"), o.cats.join()); });
both("a third TAF: not shown, and said", { world: only([M_OLD, M_NEXT, taf(`${D4}01:50:00Z`, `${D4}09:00:00Z`, `${D5}09:00:00Z`, "LIFR", { mil: true })]) }, (o) => { has(o, /later TAF from Fri 3 AM not shown/); assert.ok(!o.cats.slice(1).includes("LIFR")); });

// S204-D15: order unknown
const TWIN = taf(OLD.issueTime, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "IFR", { wx: "FZRA" });
const TS = taf(OLD.issueTime, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "VFR", { wx: "TSRA", gst: 30 });
both("same issue time, different contents: the worse category, both TAFs' warnings, in amber", { world: only([TS, TWIN], NO_METAR) }, (o, w) => { assert.equal(o.cats[0], "IFR"); has(o, w === "Large" ? /⚠️ AMA TAFs disagree · / : /⚠️.*2 AMA TAFs disagree: newest unknown/); has(o, /⛈️/); if (w !== "small") has(o, /🧊 FZRA/); if (w === "small") has(o, /^⚠️ TAFs disagree$/m);
  else hasnt(o, /^\d+@\d+G30$/m); }, ALL3);   // the IFR row has the IFR TAF's own wind, not the other one's gust
both("... in the other order", { world: only([TWIN, TS], NO_METAR) }, (o) => { assert.equal(o.cats[0], "IFR"); has(o, /⛈️/); has(o, /🧊 FZRA/); });
both("no readable issue time beside another: the worse one for each hour", { files: {}, world: only([{ ...taf(OLD.issueTime, `${D4}04:00:00Z`, `${D5}00:00:00Z`, "LIFR"), issueTime: "x" }, OLD], NO_METAR) }, (o) => { assert.equal(o.cats[0], "VFR"); assert.ok(o.cats.includes("LIFR")); has(o, /disagree/); });
both("protection: the same TAF twice isn't a disagreement", { world: only([OLD, OLD]) }, (o) => { shows(o, "5:40 PM"); hasnt(o, /disagree/); });

// Corrected TAFs (10-813, Appendix C3): the correction has the original's issue time in the service's data and its
// own time in its text ("TAF COR KAMA 032352Z"). Made
// up: the 23 real ones seen on 29 Dec 2026 had their own time as issue time, so were simply later issues
const at2 = (head, time, cat, o = {}) => ({ ...taf(o.issue || OLD.issueTime, o.from || `${D4}00:00:00Z`, o.to || `${D5}00:00:00Z`, cat, o), rawTAF: `TAF ${head}KAMA ${time}Z ${z(o.from || `${D4}00:00:00Z`)}/${z(o.to || `${D5}00:00:00Z`)} 20008KT ${o.mil ? MIL[cat] : SKY[cat][3]}` });
const COR = at2("COR ", "032352", "IFR"), COR2 = at2("COR ", "040005", "LIFR"), COR_SAME = at2("COR ", "032340", "IFR"), PLAIN_LATER = at2("", "032358", "VFR");
const A0 = at2("AMD ", "040140", "VFR", { issue: AMEND.issueTime, from: `${D4}01:00:00Z` }), A_COR = at2("COR ", "040151", "LIFR", { issue: AMEND.issueTime, from: `${D4}01:00:00Z` });
const TEXTLESS = { ...OLD, rawTAF: "" };
// Every forecast row after Now
const all = (cat) => (o) => { const f = o.cats.slice(o.cats[0] === "N/A" ? 0 : 1); assert.ok(f.length && f.every((k) => k === cat), o.cats.join()); };
const isCor = (cat) => (o) => { all(cat)(o); hasnt(o, /disagree/); };
both("COR saved, the service sends the original again: the COR", { files: store(COR), world: only([OLD], NO_METAR) }, (o, w) => { isCor("IFR")(o); has(o, w === "small" ? /^⚠️ 5:40 PM$/m : /⚠️ cached/i); assert.match(o.saved, /TAF COR KAMA 032352Z/); }, ALL3);
// As the service sends them (29 Dec 2026): the COR's issue time is its own
const REAL_COR = { ...COR, issueTime: `${D3}23:52:00Z` };
both("a COR with its own issue time, and the original: the COR", { files: store(OLD), world: only([OLD, REAL_COR], NO_METAR) }, isCor("IFR"));
both("protection: a COR with its own issue time saved, the original sent again: the COR", { files: store(REAL_COR), world: only([OLD], NO_METAR) }, isCor("IFR"));
both("COR and original in one answer: the COR, no disagreement", { world: only([OLD, COR], NO_METAR) }, isCor("IFR"), ALL3);
both("COR and original, in the other order", { world: only([COR, OLD], NO_METAR) }, isCor("IFR"));
both("COR downloaded, the original saved: the COR", { files: store(OLD), world: only([COR], NO_METAR) }, isCor("IFR"));
both("COR with the original's time in its text: the COR", { world: only([OLD, COR_SAME], NO_METAR) }, isCor("IFR"));
both("COR with the original's time, saved; the original sent again", { files: store(COR_SAME), world: only([OLD], NO_METAR) }, isCor("IFR"));
both("two CORs and the original: the later COR", { world: only([COR, COR2, OLD], NO_METAR) }, isCor("LIFR"));
both("two CORs: the later one saved, the first one sent", { files: store(COR2), world: only([COR], NO_METAR) }, isCor("LIFR"));
both("two CORs: the first one saved, the second one sent", { files: store(COR), world: only([COR2], NO_METAR) }, isCor("LIFR"));
both("COR of an amended TAF, both sent", { files: store(OLD), world: only([OLD, A0, A_COR], NO_METAR) }, isCor("LIFR"));
both("COR of an amended TAF saved, the amendment sent", { files: store(A_COR), world: only([A0, OLD], NO_METAR) }, isCor("LIFR"));
both("an amendment made after the COR, with the same issue time: the amendment", { world: only([COR, at2("AMD ", "040110", "LIFR")], NO_METAR) }, isCor("LIFR"));
both("no COR in the text, only a later time: the later one", { world: only([OLD, at2("", "032352", "IFR")], NO_METAR) }, isCor("IFR"));
both("COR for a TAF still to start (military): the COR waits, not the original", { files: store(M_OLD), world: only([M_NEXT, at2("COR ", "040131", "LIFR", { issue: M_NEXT.issueTime, from: `${D4}03:00:00Z`, to: `${D5}03:00:00Z`, mil: true })]) }, (o) => { shows(o, "5:40 PM"); assert.ok(o.cats.includes("LIFR") && !o.cats.includes("IFR"), o.cats.join()); hasnt(o, /disagree/); });
both("COR saved by another widget while the METAR is awaited", { param: "KAMA KLBB", files: store(OLD), slowUrls: [["/metar?", 1200]], writeOn: { text: "/metar?", afterMs: 600, files: store(COR) }, world: only([OLD]) }, (o) => { assert.ok(o.cats.slice(2).length && o.cats.slice(2).every((k) => k === "IFR"), o.cats.join()); hasnt(o, /disagree/); });
both("COR sent, then the original on the next run", { runs: 2, gapMin: 30, world: only([OLD, COR], NO_METAR), worldSecondRun: only([OLD], NO_METAR) }, isCor("IFR"));
both("COR sent, then the original twice", { runs: 3, gapMin: 20, world: only([OLD, COR], NO_METAR), worldSecondRun: only([OLD], NO_METAR) }, isCor("IFR"));
both("COR sent, then no connection", { runs: 2, gapMin: 30, world: only([COR, OLD]), worldSecondRun: { offline: true } }, all("IFR"));
// #170 saves the original over the COR, and leaves the other file alone
both("COR kept through a run of #170, which saved the original over it", { files: { ...store(OLD), ...mark({ tafs: [save(COR)] }) }, world: only([OLD], NO_METAR) }, isCor("IFR"));
both("... one for a TAF now over isn't used", { files: mark({ tafs: [save(at2("COR ", "031752", "IFR", { issue: `${D3}17:40:00Z`, from: `${D3}18:00:00Z`, to: `${D4}00:00:00Z` }))] }), world: only([OLD], NO_METAR) }, isCor("VFR"));
both("... a damaged one is said", { files: { ...store(OLD), ...mark({ tafs: [{ icaoId: "KAMA", rawTAF: COR.rawTAF }] }) }, world: only([OLD]) }, (o) => { shows(o, "5:40 PM"); has(o, /may be cancelled: record damaged/); });
both("protection: a COR kept there doesn't hold back a later TAF", { files: { ...store(OLD), ...mark({ tafs: [save(COR)] }) }, world: only([at2("AMD ", "040140", "LIFR", { issue: AMEND.issueTime, from: `${D4}01:00:00Z` })], NO_METAR) }, isCor("LIFR"));
both("a cancellation ends a COR kept there too", { files: { ...store(OLD), ...mark({ tafs: [save(COR)] }) }, world: only([CNL()]) }, cancelled);
// The text doesn't settle it: S204-D15
both("a TAF that isn't an amendment, timed after the COR: order unknown", { world: only([COR, PLAIN_LATER], NO_METAR) }, (o) => { assert.equal(o.cats[0], "IFR"); has(o, /disagree/); });
both("two CORs with the same time, different contents: order unknown", { world: only([COR, at2("COR ", "032352", "LIFR")], NO_METAR) }, (o) => { assert.equal(o.cats[0], "LIFR"); has(o, /disagree/); });
both("COR saved, the same issue sent without its text: order unknown", { files: store(COR), world: only([TEXTLESS], NO_METAR) }, (o) => { assert.equal(o.cats[0], "IFR"); has(o, /disagree/); assert.match(o.saved, /TAF COR KAMA 032352Z/); });
both("protection: the same TAF sent again with a repaired record replaces the saved one", { files: store(OLD), world: only([{ ...OLD, fcsts: TWIN.fcsts }], NO_METAR) }, isCor("IFR"));
both("COR only in the remarks isn't a correction", { world: only([{ ...OLD, rawTAF: `${OLD.rawTAF} RMK COR` }, TWIN], NO_METAR) }, (o) => has(o, /disagree/));

// A correction nobody can read, with the original's issue time: said, like any newer record nobody can read (owner, 29 Dec 2026)
const badOf = (t) => ({ ...t, fcsts: [] }), unread = (cat) => (o) => { all(cat)(o); has(o, /newer AMA TAF unreadable/); assert.ok(/⚠️/.test(o.line) || o.all.some((x) => /^⚠️ newer AMA TAF unreadable/.test(x)), "no ⚠️ on the TAF line or the note"); hasnt(o, /disagree/); }, clean = (cat) => (o) => { all(cat)(o); hasnt(o, /unreadable/); };
const EVENING0 = taf(`${D3}17:40:00Z`, `${D3}18:00:00Z`, `${D4}18:00:00Z`);
const shows2 = (o) => has(o, /5:40 PM|new 9 PM/);   // small names the one waiting instead
both("unreadable COR and the original: the original, in amber", { world: only([OLD, badOf(COR)], NO_METAR) }, unread("VFR"), ALL3);
both("unreadable COR alone, the original saved", { files: store(OLD), world: only([badOf(COR)], NO_METAR) }, unread("VFR"), ALL3);
both("unreadable COR with the original's time in its text", { world: only([OLD, badOf(COR_SAME)], NO_METAR) }, unread("VFR"), ALL3);
both("unreadable COR, then only the original on the next run: still said", { runs: 2, gapMin: 30, world: only([OLD, badOf(COR)], NO_METAR), worldSecondRun: only([OLD], NO_METAR) }, unread("VFR"), ALL3);
both("unreadable COR, then no connection: still said", { runs: 2, gapMin: 30, world: only([OLD, badOf(COR)], NO_METAR), worldSecondRun: { offline: true } }, (o) => has(o, /newer AMA TAF unreadable/), ALL3);
both("a first COR that can be read, a second one that can't: the first, in amber", { world: only([OLD, COR, badOf(COR2)], NO_METAR) }, unread("IFR"), ALL3);
both("an unreadable TAF timed after a COR, not an amendment: said too", { world: only([COR, badOf(PLAIN_LATER)], NO_METAR) }, unread("IFR"), ALL3);
both("unreadable COR of an amended TAF", { world: only([A0, badOf(A_COR)], NO_METAR) }, unread("VFR"), ALL3);
both("unreadable COR, then the same one readable: no note any more", { runs: 2, gapMin: 30, world: only([OLD, badOf(COR)], NO_METAR), worldSecondRun: only([OLD, COR], NO_METAR) }, clean("IFR"), ALL3);
both("protection: unreadable COR, then a later TAF", { runs: 2, gapMin: 30, world: only([OLD, badOf(COR)], NO_METAR), worldSecondRun: only([AMEND], NO_METAR) }, clean("LIFR"), ALL3);
both("protection: an unreadable original beside its COR isn't newer", { world: only([badOf(OLD), COR], NO_METAR) }, clean("IFR"), ALL3);
both("protection: an unreadable first COR beside the second isn't newer", { world: only([badOf(COR), COR2], NO_METAR) }, clean("LIFR"), ALL3);
both("unreadable COR first, then the original, in one answer", { world: only([badOf(COR), OLD], NO_METAR) }, unread("VFR"), ALL3);
both("unreadable COR and the original downloaded, the original saved too", { files: store(OLD), world: only([OLD, badOf(COR)], NO_METAR) }, unread("VFR"), ALL3);
both("unreadable COR, no COR in the text of either, only a later time", { world: only([OLD, badOf(at2("", "032352", "IFR"))], NO_METAR) }, unread("VFR"), ALL3);
both("a COR saved, a later one that can't be read sent: the saved one, in amber", { files: store(COR), world: only([badOf(COR2)], NO_METAR) }, unread("IFR"), ALL3);
both("unreadable COR, then the original twice: still said", { runs: 3, gapMin: 20, world: only([OLD, badOf(COR)], NO_METAR), worldSecondRun: only([OLD], NO_METAR) }, unread("VFR"), ALL3);
both("... what is remembered: which record, and its text", { world: only([OLD, badOf(COR)], NO_METAR) }, (o) => { const b = JSON.parse(o.mark).bads[0]; assert.equal(Date.parse(b.issueTime), Date.parse(OLD.issueTime)); assert.match(b.rawTAF, /^TAF COR KAMA 032352Z /); }, ALL3);
// #170 saves the original over the TAF file, and leaves the other file alone
const BAD_MARK = mark({ bads: [{ issueTime: COR.issueTime, rawTAF: "TAF COR KAMA 032352Z 0400/0500" }] });
both("unreadable COR remembered, the original saved by #170 in between, and sent again", { files: { ...store(OLD), ...BAD_MARK }, world: only([OLD], NO_METAR) }, unread("VFR"), ALL3);
both("... and no connection", { files: { ...store(OLD), ...BAD_MARK }, world: { offline: true } }, (o) => has(o, /newer AMA TAF unreadable/), ALL3);
// Arriving during a wait: saved by the other widget meanwhile, or only in the answer for the TAF in effect now
both("unreadable COR noted by the other widget while the METAR is awaited", { param: "KAMA KLBB", files: store(OLD), slowUrls: [["/metar?", 1200]], writeOn: { text: "/metar?", afterMs: 600, files: BAD_MARK }, world: only([OLD]) }, (o) => { has(o, /⚠️.*newer AMA TAF unreadable/); shows2(o); }, ALL3);
const M_COR = at2("COR ", "032352", "IFR", { mil: true });
both("unreadable COR of the TAF in effect while another waits for its start", { world: only([M_NEXT, M_OLD, badOf(M_COR)]) }, (o) => { has(o, /⚠️.*newer AMA TAF unreadable/); shows2(o); }, ALL3);
both("... only in the answer for the TAF in effect now", { world: only([M_NEXT], { tafNowList: { KAMA: [M_OLD, badOf(M_COR)] } }) }, (o) => { has(o, /⚠️.*newer AMA TAF unreadable/); shows2(o); }, ALL3);
const N_COR = at2("COR ", "040131", "LIFR", { issue: M_NEXT.issueTime, from: `${D4}03:00:00Z`, to: `${D5}03:00:00Z`, mil: true });
both("unreadable COR of the TAF waiting for its start", { files: store(M_OLD), world: only([M_NEXT, badOf(N_COR)]) }, (o) => { has(o, /⚠️.*newer AMA TAF unreadable/); shows2(o); }, ALL3);
both("... no longer once it comes readable", { files: store(M_OLD), runs: 2, gapMin: 20, world: only([M_NEXT, badOf(N_COR)]), worldSecondRun: only([M_NEXT, N_COR]) }, (o, w) => { hasnt(o, /unreadable/); if (w !== "small") assert.ok(o.cats.includes("LIFR"), o.cats.join()); }, ALL3);
both("an unreadable record beside a TAF with no readable issue time is said", { world: only([{ ...OLD, issueTime: "x" }, BAD], NO_METAR) }, (o) => has(o, /newer AMA TAF unreadable/), ALL3);
// Not newer, or not this airport's: nothing said
both("protection: an unreadable older TAF", { world: only([OLD, badOf(EVENING0)], NO_METAR) }, clean("VFR"), ALL3);
both("protection: another airport's unreadable COR", { world: only([OLD, { ...badOf(COR), icaoId: "KLBB", rawTAF: COR.rawTAF.replace("KAMA", "KLBB") }], NO_METAR) }, clean("VFR"), ALL3);
both("protection: an unreadable older TAF in the answer for the TAF in effect now", { world: only([M_NEXT], { tafNowList: { KAMA: [M_OLD, badOf(EVENING0)] } }) }, (o) => { shows2(o); hasnt(o, /unreadable/); }, ALL3);

// S204-D22: the first period stands in until the coded start; every later group keeps its own time (ChatGPT, 29 Dec 2026)
const grp = (from, to, cat, o = {}) => ({ ...taf(NEXT().issueTime, from, to, cat, o).fcsts[0], fcstChange: o.change || "FM" });
const STEPS = { ...NEXT(), fcsts: [{ ...grp(`${D4}03:00:00Z`, `${D4}07:00:00Z`, "IFR"), fcstChange: null }, grp(`${D4}04:00:00Z`, `${D4}06:00:00Z`, "LIFR", { change: "TEMPO", wx: "TSRA" }), grp(`${D4}07:00:00Z`, `${D4}10:00:00Z`, "MVFR"), grp(`${D4}10:00:00Z`, `${D5}03:00:00Z`, "VFR")] };
both("NWS, no METAR: later groups keep their own times", { files: store(OLD), world: only([STEPS], NO_METAR) }, (o, w) => {
  assert.equal(o.cats[0], "IFR"); const rows = o.all.filter((x) => /^(🔴|🟣|🔵|🟢)/u.test(x)).map((x) => x.replace(/^\S+ /, ""));
  assert.equal(rows[0], "9 PM"); if (w !== "small") { assert.ok(rows.includes("Fri 1 AM") && rows.includes("Fri 4 AM"), rows.join()); assert.deepEqual([o.cats[1 + rows.indexOf("Fri 1 AM")], o.cats[1 + rows.indexOf("Fri 4 AM")]], ["MVFR", "VFR"]); }
  has(o, /⛈️ .*TS.* 10 PM/); }, ALL3);
// Delayed (10-813, Appendix C2): issued late, coded from the hour of its issue to the original end
const DELAYED = taf(`${D4}01:35:00Z`, `${D4}02:00:00Z`, `${D5}00:00:00Z`, "IFR"), DELAYED_LATE = taf(`${D4}01:55:00Z`, `${D4}02:00:00Z`, `${D5}00:00:00Z`, "IFR"), EVENING = taf(`${D3}17:40:00Z`, `${D3}18:00:00Z`, `${D4}18:00:00Z`);
both("NWS delayed: in effect once issued, over the older one", { files: store(EVENING), world: only([DELAYED, EVENING], NO_METAR) }, isCor("IFR"));
both("NWS delayed: before its coded hour too", { now: `${D4}01:56:00Z`, files: store(EVENING), world: only([DELAYED_LATE, EVENING], NO_METAR) }, (o) => { assert.equal(o.cats[0], "IFR"); hasnt(o, /11:40 AM/); has(o, /coded from 8 PM|coded 8 PM/); });
both("protection: NWS delayed, not sent yet: the older one stays", { files: store(EVENING), world: only([EVENING], NO_METAR) }, isCor("VFR"));

// F02: the forecast changes while the widget is working
const SLOW = [["taf?ids=KAMA&format=json&time=valid", 4000]];
const late = { now: `${D4}02:59:57Z`, slowUrls: SLOW, world: only([M_NEXT], { tafNowList: { KAMA: [M_OLD] } }) };
both("3 s before the start, the answer after 4 s: the new TAF", late, (o) => { shows(o, "7:20 PM"); assert.ok(o.cats.includes("IFR")); hasnt(o, /5:40 PM/); });
both("... no answer in time, the old one saved", { ...late, files: store(M_OLD), stuckUrls: ["time=valid"], slowUrls: [] }, (o) => { shows(o, "7:20 PM"); hasnt(o, /5:40 PM/); });
both("... the request fails", { ...late, files: store(M_OLD), world: only([M_NEXT]) }, (o) => shows(o, "7:20 PM"));
// (how long the requests before it take differs: the run ends about 5 s after the start)
both("the start passes while the backup is asked", (w) => ({ now: `${D4}02:59:${w === "TAF" ? 44 : 48}Z`, slowHosts: { "aviationweather.gov": 3500 }, world: near([M_NEXT]) }), (o) => { shows(o, "7:20 PM"); hasnt(o, /BGD/); });
// A typed backup, so no lookup of a nearby airport comes first. In TDW TAF only the backup's METAR can be that late
both("a slow METAR alone: the start passes meanwhile", { now: `${D4}02:59:57Z`, param: "KAMA KLBB", files: store(M_OLD), slowUrls: [["/metar?", 4000]], world: only([M_NEXT]) }, (o) => { shows(o, "7:20 PM"); hasnt(o, /5:40 PM/); });
both("the TAF ends while the METAR is awaited, nothing after it", { now: `${D4}02:59:57Z`, slowUrls: [["/metar?", 4000]], world: only([taf(OLD.issueTime, `${D4}00:00:00Z`, `${D4}03:00:00Z`)]) }, (o) => { has(o, /AMA TAF ended 9 PM: no newer TAF/); hasnt(o, /5:40 PM/); });
both("protection: every answer slow: drawn within the run's 24 s", { delayMs: 3500, files: store(M_OLD), world: near([M_NEXT], { tafNowList: { KAMA: [M_OLD] } }) }, (o) => { assert.ok(o.secs < 26, `${o.secs} s`); has(o, /AMA/); });

// F03: another widget saves a later TAF while this one waits
for (const [when, text, param] of [["the METAR", "/metar?", "KAMA KLBB"], ["the one in effect now", "time=valid"]]) {
  const c = { param: param || "KAMA", files: store(M_OLD), slowUrls: [[text, 1200]], writeOn: { text, afterMs: 600, files: store(AMEND, M_NEXT) }, world: only([M_NEXT], { tafNowList: { KAMA: [M_OLD] } }) };
  both(`an amendment saved while ${when} is awaited is shown, and stays saved`, c, (o) => { shows(o, "7:40 PM"); assert.ok(o.cats.includes("LIFR")); hasnt(o, /5:40 PM/); assert.ok(o.file.includes(T.amend), o.file); });
  const mid = taf(`${D4}01:00:00Z`, `${D4}00:00:00Z`, `${D5}00:00:00Z`, "LIFR", { mil: true });
  both(`... issued before the next TAF, saved without it: both shown, both kept (${when})`, { ...c, writeOn: { text, afterMs: 600, files: store(mid) } }, (o) => { shows(o, "7:00 PM"); has(o, /new (TAF )?9 PM/); kept(o, "KAMA 2026-12-04T01:00:00Z", T.next); });
}
// The later TAF downloaded, saved, or arriving during the wait: the same choice
const PERIODS = { "ends first": ["00:00", "2026-12-04T20:00:00Z"], "ends last": ["01:00", "2026-12-05T06:00:00Z"], "lies inside": ["01:00", "2026-12-04T20:00:00Z"], "the same period": ["00:00", "2026-12-05T00:00:00Z"] };
for (const [p, [from, to]] of Object.entries(PERIODS)) {
  const x = taf(`${D4}01:40:00Z`, `${D4}${from}:00Z`, to, "LIFR"), files = store(x);
  for (const [how, c] of [["downloaded", { files: store(OLD), world: only([x, OLD]) }], ["saved", { files, world: only([OLD]) }], ["arriving", { files: store(OLD), slowUrls: [["/metar?", 600]], writeOn: { text: "/metar?", files }, world: only([OLD]) }]])
    both(`protection: later TAF ${p}, ${how}: it is used, to its own end`, c, (o) => { shows(o, "7:40 PM"); assert.ok(o.cats.slice(2).every((k) => k === "LIFR"), o.cats.join()); assert.ok(o.file.includes(T.amend), o.file); });
}

// A TAF that disappears from the service's answer: nothing says why
both("protection: a TAF disappears, no other airport: the saved one, as cached", { files: store(OLD), world: only([]) }, (o, w) => { shows(o, "5:40 PM"); assert.match(o.line, /⚠️ cached/i); if (w === "TAF") has(o, /saved TAF: no live TAF/); });

// ---------- The parts on their own ----------
{
  const files = {}, hooks = {};
  const fm = { local: () => fm, documentsDirectory: () => "", joinPath: (a, b) => b, fileExists: (f) => f in files, isFileStoredIniCloud: () => false, remove: (f) => { delete files[f]; },
    readString: (f) => { const t = files[f]; if (hooks.read) hooks.read(f); return t; }, writeString: (f, s) => { if (hooks.write) return hooks.write(f, s); files[f] = s; } };
  const ms = Date.parse(NOW), iss = (min) => ms - min * 60000;
  const P = loadCore(["core/airport.js", "widgets/taf/settings.js", "core/taf-colors.js", "core/weather-data.js", "core/weather.js", "core/weather-text.js"], ["saveMark", "isNwsTaf", "tafKind"],
    { Date: fixedDate(ms), DateFormatter, Color, FileManager: fm, args: { widgetParameter: "KAMA" }, config: { runsInWidget: true } });
  const reset = (t) => { for (const f of Object.keys(files)) delete files[f]; delete hooks.read; delete hooks.write; if (t !== undefined) files[MARK] = t; };
  const now = () => JSON.parse(files[MARK]), c = (min, kind = "cnl") => ({ iss: iss(min), kind }), BADREC = { issueTime: new Date(iss(5)).toISOString(), rawTAF: "TAF KAMA 040155Z" };
  test("cancellation file: the newest one is kept, whichever is saved last", () => {
    reset(); P.saveMark(fm, "KAMA", { end: c(10) }); P.saveMark(fm, "KAMA", { end: c(50, "nil") });
    assert.deepEqual(now().end, c(10));
  });
  test("cancellation file: another widget saves between the reading and the writing: both are kept", () => {
    reset(JSON.stringify({ id: "KAMA" }));
    let n = 0; hooks.read = () => { if (++n === 1) files[MARK] = JSON.stringify({ id: "KAMA", bads: [BADREC] }); };
    P.saveMark(fm, "KAMA", { end: c(10) });
    assert.deepEqual([now().end, now().bads], [c(10), [BADREC]]);
  });
  test("cancellation file: another widget writes over this one's: saved again, with that one's", () => {
    reset(); let n = 0;
    hooks.write = (f, s) => { files[f] = ++n === 1 ? JSON.stringify({ id: "KAMA", bads: [BADREC] }) : s; };
    P.saveMark(fm, "KAMA", { end: c(10) });
    assert.deepEqual([now().end, now().bads], [c(10), [BADREC]]);
  });
  test("cancellation file: a save cut off is written again, and what it held is said to be unknown", () => {
    reset(); let n = 0;
    hooks.write = (f, s) => { files[f] = ++n === 1 ? s.slice(0, 20) : s; };
    P.saveMark(fm, "KAMA", { end: c(10) });
    assert.deepEqual([now().end, now().lost], [c(10), ms]);
  });
  test("cancellation file: one that can't be read now isn't saved over; a write that fails doesn't stop the widget", () => {
    reset("x"); hooks.read = () => { throw new Error("locked"); };
    P.saveMark(fm, "KAMA", { end: c(10) }); assert.equal(files[MARK], "x");
    reset(); hooks.write = () => { throw new Error("full"); };
    P.saveMark(fm, "KAMA", { end: c(10) }); assert.ok(!(MARK in files));
  });
  const T0 = (icaoId, body) => ({ icaoId, rawTAF: `TAF ${icaoId} 040120Z 0403/0503 ${body}` });
  for (const [id, body, want] of [["KAMA", "20008KT P6SM SCT080", true], ["KAMA", "20008KT 1 1/2SM BR OVC006", true], ["PANC", "20008KT P6SM SKC", true], ["PHNL", "07012KT P6SM FEW025", true], ["PGUM", "08012G18KT P6SM VCSH FEW024", true],
    ["PTRO", "07012KT P6SM SCT017", true], ["TJSJ", "09010KT P6SM FEW025", true], ["NSTU", "09010KT P6SM FEW025", true],
    ["KBAD", "24010KT 9999 FEW100 QNH2992INS", false], ["KDYS", "18012KT 9999 SCT040 510005 QNH2992INS", false], ["KDYS", "18012KT 6000 BR SCT040 620304", false],
    ["CYYZ", "20008KT P6SM SCT080", false], ["MMMX", "20008KT P6SM SCT080", false], ["EGLL", "20008KT 9999 SCT040", false], ["PLCH", "09010KT 9999 FEW025", false], ["KAMA", "", false]])
    test(`US NWS or not: ${id} ${body || "(no forecast text)"}: ${want}`, () => assert.equal(P.isNwsTaf(T0(id, body)), want));
  test("US NWS or not: no raw text: not known", () => assert.equal(P.isNwsTaf({ icaoId: "KAMA" }), false));
}

// ---------- Run ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-tafchoice-"));
fs.writeFileSync(path.join(tmp, "cases.mjs"), `export const CASES = ${JSON.stringify(CASES)};`);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const start = (c) => new Promise((done) => {
  const t0 = Date.now(), p = spawn(process.execPath, [path.join(HERE, "..", "harness", "run-one.mjs"), path.join(SCRIPTS, `${c.widget}.js`), c.name], { env: { ...process.env, TZ: "America/Chicago", TDW_TEST_CASES: path.join(tmp, "cases.mjs") } });
  let out = "", err = "";
  p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
  p.on("close", (code) => done({ code, out, err, secs: (Date.now() - t0) / 1000 }));
});
const RESULT = new Map(), queue = [...CASES];
const ready = Promise.all(Array.from({ length: Math.max(2, Math.min(4, os.cpus().length)) }, async () => { for (let c; (c = queue.shift());) RESULT.set(c.name, await start(c)); }));
for (const [n, check] of TESTS) test(n, async () => {
  await ready;
  const { code, out, err, secs } = RESULT.get(n);
  assert.equal(code, 0, err); assert.ok(!/^CRASH /m.test(out), out.slice(0, 300));
  const all = [...out.split("\nrequests:")[0].matchAll(/^ *"([^\n]*)"(?:  \{|$)/gm)].map((m) => m[1]);
  check({ all, secs, line: all.find((x) => /TAF \d+:\d\d|· issued \d/.test(x)) || "(no TAF line)", cats: all.filter((x) => /^(VFR|MVFR|IFR|LIFR|N\/A)$/.test(x)),
    file: (out.match(/^saved TAF: .*/m) || [""])[0], mark: (out.match(/^file taf-cancelled-KAMA\.json: (.*)/m) || [])[1], saved: (out.match(/^file taf-KAMA-cache\.json: (.*)/m) || [])[1] || "", requests: (out.split("\nrequests:")[1] || "").split("\n") });
});
