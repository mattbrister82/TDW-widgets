// FAA NASR converter and cycle dates (tools/nasr). Synthetic CSV only: no network, no real FAA files.
// Column names as in the public copies of the FAA tables; the GitHub job checks them on real data.
import test from "node:test";
import assert from "node:assert/strict";
import { convertNasr, reportMarkdown, REQUIRED, rpFlag } from "../../tools/nasr/convert.mjs";
import { cycleFor, parseCycle, cycleInfo, nextCycle } from "../../tools/nasr/cycle.mjs";
import { buildSchema3, declared, headings, manifestFor } from "../../tools/nasr/schema3.mjs";

const BASE_H = ["EFF_DATE", "SITE_NO", "SITE_TYPE_CODE", "STATE_CODE", "ARPT_ID", "CITY", "ARPT_NAME", "ICAO_ID", "LAT_DECIMAL",
  "LONG_DECIMAL", "ELEV", "MAG_VARN", "MAG_HEMIS", "MAG_VARN_YEAR", "ARPT_STATUS"];
const RWY_H = ["EFF_DATE", "SITE_NO", "SITE_TYPE_CODE", "ARPT_ID", "RWY_ID", "RWY_LEN", "RWY_WIDTH", "SURFACE_TYPE_CODE", "COND"];
const END_H = ["EFF_DATE", "SITE_NO", "SITE_TYPE_CODE", "ARPT_ID", "RWY_ID", "RWY_END_ID", "TRUE_ALIGNMENT", "LAT_DECIMAL", "LONG_DECIMAL",
  "RWY_END_ELEV", "DISPLACED_THR_LEN", "TKOF_RUN_AVBL", "TKOF_DIST_AVBL", "ACLT_STOP_DIST_AVBL", "LNDG_DIST_AVBL"];
// APT_RMK.csv: column names as expected (not yet seen in a real file; the job checks them)
const RMK_H = ["EFF_DATE", "SITE_NO", "SITE_TYPE_CODE", "ARPT_ID", "TAB_NAME", "REF_COL_NAME", "ELEMENT", "REMARK"];
const EFF = "2026/11/26";
const csv = (h, rows) => [h.join(","), ...rows.map((o) => h.map((c) => {
  const v = o[c] ?? "";
  return /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v;
}).join(","))].join("\n") + "\n";
const base = (o) => ({ EFF_DATE: EFF, SITE_TYPE_CODE: "A", STATE_CODE: "TX", CITY: "TEST", ARPT_NAME: "TEST FIELD", ICAO_ID: "",
  LAT_DECIMAL: 35, LONG_DECIMAL: -101, ELEV: 3000, MAG_VARN: 8, MAG_HEMIS: "E", MAG_VARN_YEAR: 2020, ARPT_STATUS: "O", ...o });
const rwy = (o) => ({ EFF_DATE: EFF, SITE_TYPE_CODE: "A", RWY_ID: "17/35", RWY_LEN: 5000, RWY_WIDTH: 75, SURFACE_TYPE_CODE: "ASPH", COND: "G", ...o });
const end = (o) => ({ EFF_DATE: EFF, SITE_TYPE_CODE: "A", RWY_ID: "17/35", TRUE_ALIGNMENT: 180, LAT_DECIMAL: 35, LONG_DECIMAL: -101, RWY_END_ELEV: 3000, ...o });
const SMALL = { airports: 1, runways: 1, ends: 1 };
// A test airport: one runway, both ends
// (the facility type goes on all three files: SITE_NO and SITE_TYPE_CODE together name a facility)
function airport(site, id, extra = {}) {
  const T = { SITE_TYPE_CODE: (extra.b && extra.b.SITE_TYPE_CODE) || "A" };
  return { b: [base({ SITE_NO: site, ARPT_ID: id, ...extra.b })],
    r: [rwy({ SITE_NO: site, ARPT_ID: id, ...T, ...extra.r })],
    e: [end({ SITE_NO: site, ARPT_ID: id, RWY_END_ID: "17", ...T, ...extra.e17 }), end({ SITE_NO: site, ARPT_ID: id, RWY_END_ID: "35", TRUE_ALIGNMENT: 0, ...T, ...extra.e35 })],
    m: (extra.m || []).map((x) => ({ EFF_DATE: EFF, SITE_NO: site, ARPT_ID: id, ...T, ...(typeof x === "string" ? { REMARK: x } : x) })) };
}
function files(list) {
  return { base: csv(BASE_H, list.flatMap((x) => x.b)), rwy: csv(RWY_H, list.flatMap((x) => x.r)), end: csv(END_H, list.flatMap((x) => x.e)),
    rmk: csv(RMK_H, list.flatMap((x) => x.m || [])) };
}

test("cycle dates: 28 days from 26 Nov 2026, download name as the FAA writes it", () => {
  assert.equal(new Date(cycleFor(Date.UTC(2026, 11, 9))).toISOString().slice(0, 10), "2026-11-26");
  assert.equal(new Date(cycleFor(Date.UTC(2026, 11, 24))).toISOString().slice(0, 10), "2026-12-24");
  assert.equal(new Date(cycleFor(Date.UTC(2026, 11, 23, 23))).toISOString().slice(0, 10), "2026-11-26");
  assert.equal(new Date(cycleFor(Date.UTC(2026, 9, 30))).toISOString().slice(0, 10), "2026-10-29");   // before the anchor
  const c = cycleInfo(parseCycle("2026-12-24"));
  assert.equal(c.name, "24_Dec_2026");
  assert.equal(c.url, "https://nfdc.faa.gov/webContent/28DaySub/extra/24_Dec_2026_APT_CSV.zip");
  assert.equal(parseCycle("2026-12-25"), null, "not a cycle date");
  assert.equal(nextCycle(parseCycle("2026-11-26")), "2026-12-24");
  assert.equal(nextCycle(parseCycle("2026-12-24")), "2027-01-21");
  assert.equal(parseCycle("2026-02-30"), null, "impossible date");
  assert.equal(parseCycle("24_Dec_2026; rm -rf /"), null, "anything else refused");
});

test("a good file: airports, runways and ends kept with their values", () => {
  const r = convertNasr(files([airport("1.A", "TST", { b: { ICAO_ID: "KTST" }, e17: { DISPLACED_THR_LEN: 290, TKOF_RUN_AVBL: 5000, TKOF_DIST_AVBL: 5000, ACLT_STOP_DIST_AVBL: 5000, LNDG_DIST_AVBL: 4710 } })]),
    { minimums: SMALL, cycle: "2026-11-26", now: Date.UTC(2026, 11, 9) });
  assert.equal(r.ok, true, JSON.stringify(r.report.problems));
  const a = r.data.airports.TST;
  assert.equal(r.data.format, "tdw-nasr-1");
  assert.equal(r.data.effective, EFF);
  assert.equal(a.icao, "KTST");
  assert.equal(a.magVar, 8);
  assert.equal(a.runways[0].surf, null, "asphalt = paved");
  const e17 = a.runways[0].ends.find((x) => x.id === "17");
  assert.deepEqual([e17.dthr, e17.tora, e17.toda, e17.asda, e17.lda], [290, 5000, 5000, 5000, 4710]);
  assert.equal(r.report.conflicts.length, 0, r.report.conflicts.join("; "));
});

test("blank never becomes a value: displaced threshold and declared distances stay null; 0 stays 0", () => {
  const r = convertNasr(files([airport("1.A", "TST", { e35: { DISPLACED_THR_LEN: 0 } })]), { minimums: SMALL });
  const ends = r.data.airports.TST.runways[0].ends;
  const e17 = ends.find((x) => x.id === "17"), e35 = ends.find((x) => x.id === "35");
  assert.deepEqual([e17.dthr, e17.tora, e17.toda, e17.asda, e17.lda], [null, null, null, null, null]);
  assert.equal(e35.dthr, 0);
  assert.equal(r.report.fill.dthr.n, 1);
  assert.equal(r.report.fill.dthrZero.n, 1);
});

test("variation: west is negative; a number without a side is null and recorded", () => {
  const r = convertNasr(files([airport("1.A", "AAA", { b: { MAG_VARN: 12, MAG_HEMIS: "W" } }), airport("2.A", "BBB", { b: { MAG_HEMIS: "" } })]), { minimums: SMALL });
  assert.equal(r.data.airports.AAA.magVar, -12);
  assert.equal(r.data.airports.BBB.magVar, null);
  assert.ok(r.report.conflicts.some((c) => /^BBB: variation/.test(c)));
});

test("left out and counted: closed airports, heliports, helipads, water runways", () => {
  const r = convertNasr(files([
    airport("1.A", "OPN"),
    airport("2.A", "CLS", { b: { ARPT_STATUS: "CI" } }),
    airport("3.H", "HEL", { b: { SITE_TYPE_CODE: "H" } }),
    airport("4.A", "HPD", { r: { RWY_ID: "H1" }, e17: { RWY_ID: "H1", RWY_END_ID: "H1" }, e35: { RWY_ID: "H1", RWY_END_ID: "H1" } }),
    airport("5.A", "SEA", { r: { SURFACE_TYPE_CODE: "WATER" } }),
  ]), { minimums: SMALL });
  assert.equal(r.ok, true, JSON.stringify(r.report.problems));
  assert.deepEqual(Object.keys(r.data.airports).sort(), ["HPD", "OPN", "SEA"]);
  assert.equal(r.data.airports.HPD.runways.length, 0);
  assert.equal(r.data.airports.SEA.runways.length, 0);
  assert.equal(r.report.dropped["airport status CI (not open)"], 1);
  assert.equal(r.report.dropped["not an airport (heliport, seaplane base ...)"], 1);
  assert.equal(r.report.dropped["water runway"], 1);
  assert.equal(r.report.counts.endOrphans, 0, "ends of left-out runways aren't broken references");
});

test("conflicts are recorded and kept, never corrected", () => {
  const r = convertNasr(files([airport("1.A", "TST", { e17: { LNDG_DIST_AVBL: 5200, DISPLACED_THR_LEN: 400, TKOF_RUN_AVBL: 5000, TKOF_DIST_AVBL: 4800 } })]), { minimums: SMALL });
  assert.equal(r.ok, true);
  const e17 = r.data.airports.TST.runways[0].ends.find((x) => x.id === "17");
  assert.equal(e17.lda, 5200, "kept as given");
  const c = r.report.conflicts.join(" | ");
  assert.match(c, /LDA 5200 ft longer than the runway/);
  assert.match(c, /longer than runway less displaced threshold \(4600 ft\)/);
  assert.match(c, /TODA 4800 ft shorter than TORA 5000 ft/);
});

test("a runway missing an end is kept and recorded; unreadable numbers become null and are recorded", () => {
  const a = airport("1.A", "TST", { e17: { TRUE_ALIGNMENT: "abc" } });
  a.e = a.e.slice(0, 1);
  const r = convertNasr(files([a]), { minimums: SMALL });
  assert.equal(r.ok, true);
  assert.equal(r.data.airports.TST.runways[0].ends.length, 1);
  assert.equal(r.data.airports.TST.runways[0].ends[0].hdgT, null);
  assert.ok(r.report.conflicts.some((x) => /1 of 2 runway ends/.test(x)));
  assert.ok(r.report.conflicts.some((x) => /true heading unreadable/.test(x)));
});

test("refused: missing file, missing column, truncated file, broken references, too few airports", () => {
  const good = files([airport("1.A", "TST")]);
  let r = convertNasr({ ...good, end: "" }, { minimums: SMALL });
  assert.equal(r.ok, false); assert.match(r.report.problems.join(), /APT_RWY_END.csv: not found/);

  r = convertNasr({ ...good, end: good.end.replace("LNDG_DIST_AVBL", "LDA_X") }, { minimums: SMALL });
  assert.equal(r.ok, false); assert.match(r.report.problems.join(), /missing columns LNDG_DIST_AVBL/);

  r = convertNasr({ ...good, rwy: good.rwy.slice(0, -10) }, { minimums: SMALL });
  assert.equal(r.ok, false); assert.match(r.report.problems.join(), /last record incomplete/);

  const orphan = files([airport("1.A", "TST")]);
  orphan.end += csv(END_H, [end({ SITE_NO: "9.A", RWY_END_ID: "17" })]).split("\n").slice(1).join("\n");
  r = convertNasr(orphan, { minimums: SMALL });
  assert.equal(r.ok, false); assert.match(r.report.problems.join(), /1 runway ends point at no runway/);

  r = convertNasr(good);
  assert.equal(r.ok, false); assert.match(r.report.problems.join(), /only 1 open airports \(expected over 11500\)/);
  assert.match(reportMarkdown(r.report, false), /REFUSED/);
});

test("refused: the same airport twice, or two effective dates in one file", () => {
  const d = files([airport("1.A", "TST"), airport("2.A", "TST")]);
  assert.match(convertNasr(d, { minimums: SMALL }).report.problems.join(), /airport TST appears twice/);
  const f = files([airport("1.A", "AAA"), airport("1.A", "BBB")]);
  assert.match(convertNasr(f, { minimums: SMALL }).report.problems.join(), /facility 1\.A\|A appears twice/);
  const e = files([airport("1.A", "AAA"), airport("2.A", "BBB", { b: { EFF_DATE: "2026/12/24" } })]);
  assert.match(convertNasr(e, { minimums: SMALL }).report.problems.join(), /2 different EFF_DATE values/);
});

test("refused: a file whose FAA effective date isn't the cycle it's built as", () => {
  const d = files([airport("1.A", "TST")]);
  assert.equal(convertNasr(d, { minimums: SMALL, cycle: "2026-11-26" }).ok, true);
  assert.match(convertNasr(d, { minimums: SMALL, cycle: "2026-12-24" }).report.problems.join(), /EFF_DATE 2026\/11\/26 isn't cycle 2026-12-24/);
});

test("built-in airports compared with the data: agreements and differences listed", () => {
  // TDW as the widgets have it: 17/35 5,098 ft, displaced thresholds 290 / 289 (landing 4,808 / 4,809)
  const tdw = { b: [base({ SITE_NO: "1.A", ARPT_ID: "TDW", ELEV: 3649 })],
    r: [rwy({ SITE_NO: "1.A", RWY_ID: "17/35", RWY_LEN: 5098 }), rwy({ SITE_NO: "1.A", RWY_ID: "05/23", RWY_LEN: 3000 })],
    e: [end({ SITE_NO: "1.A", RWY_END_ID: "17", DISPLACED_THR_LEN: 290, RWY_END_ELEV: 3648.5 }),
      end({ SITE_NO: "1.A", RWY_END_ID: "35", DISPLACED_THR_LEN: 300, RWY_END_ELEV: 3639.2 }),
      end({ SITE_NO: "1.A", RWY_ID: "05/23", RWY_END_ID: "05", RWY_END_ELEV: 3642.6 }),
      end({ SITE_NO: "1.A", RWY_ID: "05/23", RWY_END_ID: "23", RWY_END_ELEV: 3626.9 })] };
  const r = convertNasr(files([tdw]), { minimums: SMALL });
  const k = r.report.known.find((x) => x.id === "TDW");
  assert.equal(k.found, true);
  assert.deepEqual(k.diffs, ["35 landing distance 4798 (length less displaced threshold) vs 4809"]);
  assert.equal(r.report.known.find((x) => x.id === "F21").found, false);
});

test("every required column is checked", () => {
  for (const k of ["base", "rwy", "end"]) assert.ok(REQUIRED[k].length >= 5);
});

test("one SITE_NO, two facility types (as in the real data): both read, runways on the right one", () => {
  const heli = airport("23747.31", "HHH", { b: { SITE_TYPE_CODE: "H" }, r: { RWY_ID: "H1" }, e17: { RWY_ID: "H1", RWY_END_ID: "H1" }, e35: { RWY_ID: "H1", RWY_END_ID: "H1" } });
  const r = convertNasr(files([airport("23747.31", "AAA", { r: { RWY_LEN: 4000 } }), heli]), { minimums: SMALL });
  assert.equal(r.ok, true, JSON.stringify(r.report.problems));
  assert.deepEqual(Object.keys(r.data.airports), ["AAA"]);
  assert.equal(r.data.airports.AAA.runways.length, 1);
  assert.equal(r.data.airports.AAA.runways[0].len, 4000);
  assert.equal(r.report.counts.rwyOrphans + r.report.counts.endOrphans, 0);
});

test("differences of 5 ft or less are listed apart as rounding; larger ones stay in conflicts", () => {
  const r = convertNasr(files([airport("1.A", "AAA", { e17: { TKOF_RUN_AVBL: 5002 } }), airport("2.A", "BBB", { e17: { TKOF_RUN_AVBL: 5300 } })]), { minimums: SMALL });
  assert.equal(r.report.roundingConflicts.length, 1);
  assert.match(r.report.roundingConflicts[0], /^AAA 17: TORA 5002/);
  assert.ok(r.report.conflicts.some((c) => /^BBB 17: TORA 5300/.test(c)));
  assert.equal(r.data.airports.AAA.runways[0].ends[0].tora, 5002, "kept as given");
});

test("compass-named runways (N/S) are kept; water lanes and other names are left out and listed by kind", () => {
  const r = convertNasr(files([airport("1.A", "AAA"), airport("2.A", "BBB", { r: { RWY_ID: "N/S" }, e17: { RWY_ID: "N/S", RWY_END_ID: "N" }, e35: { RWY_ID: "N/S", RWY_END_ID: "S" } }),
    airport("3.A", "CCC", { r: { RWY_ID: "18W/36W" }, e17: { RWY_ID: "18W/36W", RWY_END_ID: "18W" }, e35: { RWY_ID: "18W/36W", RWY_END_ID: "36W" } })]), { minimums: SMALL });
  assert.equal(r.data.airports.BBB.runways[0].id, "N/S");
  assert.equal(r.data.airports.BBB.runways[0].ends.length, 2);
  assert.deepEqual(r.report.oddRunwayIds, ["18W/36W (1)"]);
  assert.match(reportMarkdown(r.report, r.ok), /Runway ids left out/);
});

// ---------- Schema 3 (stage 2): the owner's rules of 9 Dec 2026 ----------
const nasrOf = (list) => convertNasr(files(list), { minimums: SMALL, cycle: "2026-11-26" }).data;
const rwOf = (set, code, i = 0) => set.records[code][3][i];

test("rule 2: nothing published -> TORA = TODA = ASDA = length, LDA = length less the threshold (AIM 4-3-6)", () => {
  assert.deepEqual(declared(5000, { dthr: 300, tora: null, toda: null, asda: null, lda: null }), { d: [5000, 5000, 5000, 4700], src: "len", dthr: 300 });
  const p = declared(5000, { dthr: null, tora: 4800, toda: null, asda: null, lda: null });
  assert.deepEqual(p.d, [4800, 5000, 5000, 5000]);
  assert.equal(p.src, "part");
});

test("rule 3: a blank displaced threshold is none (0); a given one is used", () => {
  assert.equal(declared(5000, { dthr: null, tora: null, toda: null, asda: null, lda: null }).dthr, 0);
  assert.equal(declared(5000, { dthr: 290, tora: null, toda: null, asda: null, lda: null }).d[3], 4710);
});

test("rule 1: contradictions -> the shorter distance, marked fix; then nothing longer than the runway", () => {
  // TORA longer than the runway (X10): stricter rule, TODA and ASDA cut to the runway length too
  let r = declared(3449, { dthr: 0, tora: 3750, toda: 3750, asda: 3750, lda: 3449 });
  assert.deepEqual(r.d, [3449, 3449, 3449, 3449]); assert.equal(r.src, "fix");
  // LDA longer than length less threshold (FZY-like)
  r = declared(5196, { dthr: 414, tora: 5196, toda: 5196, asda: 5196, lda: 5196 });
  assert.deepEqual(r.d, [5196, 5196, 5196, 4782]); assert.equal(r.src, "fix");
  // TODA shorter than TORA (HOB-like): TORA cut to TODA
  r = declared(4370, { dthr: 0, tora: 4370, toda: 3418, asda: 4370, lda: 4370 });
  assert.deepEqual(r.d, [3418, 3418, 4370, 4370]); assert.equal(r.src, "fix");
  // A contradiction elsewhere also removes a clearway / stopway credit (stricter rule)
  r = declared(5000, { dthr: 0, tora: 5200, toda: 6000, asda: 5500, lda: 5000 });
  assert.deepEqual(r.d, [5000, 5000, 5000, 5000]); assert.equal(r.src, "fix");
  // Consistent figures: clearway and stopway (TODA and ASDA longer than the runway) kept as published
  r = declared(8000, { dthr: 0, tora: 8000, toda: 9000, asda: 8300, lda: 8000 });
  assert.deepEqual(r.d, [8000, 9000, 8300, 8000]); assert.equal(r.src, "pub");
});

test("rule 4: compass-named runways use the FAA true heading, else end positions, else no heading", () => {
  const rw = { id: "N/S" };
  assert.deepEqual(headings(rw, { hdgT: 3 }, { hdgT: 183 }), [3, 183, "faa", 0]);
  assert.deepEqual(headings(rw, { hdgT: null }, { hdgT: 183 }), [3, 183, "recip", 0]);
  assert.deepEqual(headings(rw, { hdgT: null, lat: 35, lon: -101 }, { hdgT: null, lat: 35.01, lon: -101 }), [0, 180, "coords", 0]);
  assert.deepEqual(headings(rw, { hdgT: null, lat: null, lon: null }, { hdgT: null, lat: null, lon: null }), [null, null, "none", 0]);
  // A numbered runway with nothing published: runway number x 10, magnetic, approx
  assert.deepEqual(headings({ id: "17/35" }, { hdgT: null, lat: null, lon: null }, { hdgT: null, lat: null, lon: null }), [170, 350, "number", 1]);
});

test("schema 3 set: each airport once under its FAA id, ICAO id as an alias; runway arrays as schema 2 plus the FAA fields", () => {
  const set = buildSchema3(nasrOf([airport("1.A", "TST", { b: { ICAO_ID: "KTST", MAG_VARN: 8, MAG_HEMIS: "E" }, e17: { DISPLACED_THR_LEN: 290 } })])).set;
  assert.equal(set.schema, 3);
  assert.equal(set.cycle, "2026-11-26");
  assert.equal(set.records.KTST, undefined);
  assert.equal(set.aliases.KTST, "TST");
  const rec = set.records.TST;
  assert.equal(rec[4], "TST"); assert.equal(rec[5], 8);
  const rw = rwOf(set, "TST");
  assert.deepEqual(rw.slice(0, 14), ["17", "35", 180, 0, 5000, 4710, 5000, 3000, 3000, null, 0, 290, 0, "faa"]);
  assert.deepEqual([rw[14], rw[15], rw[16], rw[17], rw[18]], [[5000, 5000, 5000, 4710], [5000, 5000, 5000, 5000], "len", "len", "ASPH"]);
});

test("schema 3 set: one ICAO id for two airports -> ambiguous, never a pick; an FAA id always wins", () => {
  const set = buildSchema3(nasrOf([airport("1.A", "AAA", { b: { ICAO_ID: "KZZZ" } }), airport("2.A", "BBB", { b: { ICAO_ID: "KZZZ" } }),
    airport("3.A", "CCCC"), airport("4.A", "DDD", { b: { ICAO_ID: "CCCC" } })])).set;
  assert.deepEqual(set.aliases.KZZZ, { amb: ["AAA", "BBB"] });
  assert.equal(set.records.AAA[4], "AAA");
  assert.equal(set.records.CCCC[4], "CCCC");
  assert.equal(set.aliases.CCCC, undefined);
  assert.equal(set.counts.aliasesShadowed, 1);
});

test("schema 3 set: refused when much smaller than the last published set, or an older cycle", () => {
  const nasr = nasrOf([airport("1.A", "AAA")]);
  let r = buildSchema3(nasr, { previous: { schema: 3, cycle: "2026-10-29", counts: { airports: 100, runways: 1, ends: 2 } } });
  assert.equal(r.ok, false); assert.match(r.problems.join(), /airports: 1 vs 100/);
  r = buildSchema3(nasr, { previous: { schema: 3, cycle: "2026-12-24", counts: { airports: 1, runways: 1, ends: 2 } } });
  assert.equal(r.ok, false); assert.match(r.problems.join(), /older than the last published/);
  r = buildSchema3(nasr, { previous: { schema: 3, cycle: "2026-10-29", counts: { airports: 1, runways: 1, ends: 2 } } });
  assert.equal(r.ok, true);
});

test("manifest: size and SHA-256 of exactly the published text", () => {
  const set = buildSchema3(nasrOf([airport("1.A", "AAA")])).set, text = JSON.stringify(set);
  const m = manifestFor(set, text);
  assert.equal(m.bytes, Buffer.byteLength(text));
  assert.match(m.sha256, /^[0-9a-f]{64}$/);
  assert.equal(m.file, "airport-data.json");
});

// Closed and failed runways (owner, 14 Dec 2026: KEDC 16/34, "RWY 16/34 CLSD INDEFLY.", condition
// failed, had been shown as an open paved runway)
test("a runway closed indefinitely in the remarks is left out; a FAILED one is never paved", () => {
  const two = (site, id, rm, cond) => {
    const a = airport(site, id, { m: rm, r: { COND: cond } });
    a.r.push(rwy({ SITE_NO: site, ARPT_ID: id, RWY_ID: "13/31", RWY_LEN: 6025, COND: "G" }));
    a.e.push(end({ SITE_NO: site, ARPT_ID: id, RWY_ID: "13/31", RWY_END_ID: "13", TRUE_ALIGNMENT: 132 }),
      end({ SITE_NO: site, ARPT_ID: id, RWY_ID: "13/31", RWY_END_ID: "31", TRUE_ALIGNMENT: 312 }));
    return a;
  };
  const r = convertNasr(files([two("1.A", "EDC", ["RWY 17/35 CLSD INDEFLY."], "FAILED"), two("2.A", "TST", ["RWY 17/35 CLSD 2612031400-2612051800"], "FAILED"),
    two("3.A", "OK1", [], "GOOD"), two("4.A", "OK2", ["RWY 13/31 CLOSED INDEFINITELY"], "L")]), { minimums: SMALL });
  assert.equal(r.ok, true, JSON.stringify(r.report.problems));
  const ids = (k) => r.data.airports[k].runways.map((x) => x.id);
  assert.deepEqual(ids("EDC"), ["13/31"], "closed indefinitely: left out");
  assert.deepEqual(ids("TST"), ["17/35", "13/31"], "a dated closure is a NOTAM matter: kept");
  assert.equal(r.data.airports.TST.runways[0].surf, "unknown", "FAILED: never paved");
  assert.equal(r.data.airports.OK1.runways[0].surf, null, "GOOD asphalt: paved");
  assert.deepEqual(ids("OK2"), ["17/35"], "spelled out, another runway");
  assert.equal(r.data.airports.OK2.runways[0].surf, "unknown", "condition L (older code): failed");
  assert.deepEqual(r.report.closedRunways.sort(), ["EDC 17/35", "OK2 13/31"]);
  assert.equal(r.report.dropped["runway closed indefinitely (FAA remark)"], 2);
  assert.ok(r.report.failedRunways.includes("TST 17/35"));
  assert.ok(r.data.airports.EDC.runways.every((x) => x.ends.length === 2), "the closed runway's ends left out with it");
  assert.match(reportMarkdown(r.report, true), /Runways closed indefinitely \(FAA remark\), left out: 2/);
});
test("the remarks file is required: missing, the job stops and says so", () => {
  const f = files([airport("1.A", "TST")]);
  delete f.rmk;
  const r = convertNasr(f, { minimums: SMALL });
  assert.equal(r.ok, false);
  assert.ok(r.report.problems.some((x) => /APT_RMK\.csv: not found/.test(x)));
});

test("a closure filed under the runway itself (ELEMENT), as for KEDC in cycle 2026-11-26", () => {
  const r = convertNasr(files([
    airport("1.A", "EDC", { m: [{ ELEMENT: "17/35", REMARK: "CLSD INDEFLY." }] }),
    airport("2.A", "ONE", { m: [{ ELEMENT: "17/35", REMARK: "RWY 17/35 CLSD INDEFLY." }] }),
    airport("3.A", "TWO", { m: [{ ELEMENT: "17/35", REMARK: "EXTSV CRACKING, VEGETATION GROWING THROUGH." }] }),
    airport("4.A", "SIX", { m: [{ ELEMENT: "17/35", REMARK: "CLSD 2300-0600 DLY." }] }),
    airport("5.A", "OTH", { m: [{ ELEMENT: "17/35", REMARK: "RWY 13/31 CLSD INDEFLY." }] }),
    airport("6.A", "APT", { m: [{ ELEMENT: "", REMARK: "CLSD INDEFLY TO TRANSIENT ACFT." }] }),
  ]), { minimums: SMALL });
  assert.equal(r.ok, true, JSON.stringify(r.report.problems));
  const n = (k) => r.data.airports[k].runways.length;
  assert.equal(n("EDC"), 0, "closure under the runway's element: left out");
  assert.equal(n("ONE"), 0);
  assert.equal(n("TWO"), 1, "another remark: kept");
  assert.equal(n("SIX"), 1, "nightly closure: kept (not indefinite)");
  assert.equal(n("OTH"), 1, "names another runway: not this one");
  assert.equal(n("APT"), 1, "no runway element: not a runway closure");
});

// Right traffic (owner, 17 Dec 2026): RIGHT_HAND_TRAFFIC_PAT_FLAG, read when the file has it
test("traffic pattern flag: Y right, N or blank left, anything else not known; schema 3 writes 1 / 0 / null", () => {
  assert.equal(rpFlag("Y"), true); assert.equal(rpFlag(" y "), true);
  assert.equal(rpFlag("N"), false); assert.equal(rpFlag(""), false);
  assert.equal(rpFlag("X"), null); assert.equal(rpFlag(undefined), null);
  const withFlag = (list) => {
    const f = files(list);
    f.end = csv([...END_H, "RIGHT_HAND_TRAFFIC_PAT_FLAG"], list.flatMap((x) => x.e));
    return convertNasr(f, { minimums: SMALL, cycle: "2026-11-26" });
  };
  const out = withFlag([airport("1.A", "TST", { e17: { RIGHT_HAND_TRAFFIC_PAT_FLAG: "Y" }, e35: { RIGHT_HAND_TRAFFIC_PAT_FLAG: "N" } }),
    airport("2.A", "TSU", { e17: { RIGHT_HAND_TRAFFIC_PAT_FLAG: "?" } })]);
  assert.equal(out.ok, true);
  same3(out.data.airports.TST.runways[0].ends.map((e) => e.rp), [true, false]);
  same3(out.data.airports.TSU.runways[0].ends.map((e) => e.rp), [null, false]);
  assert.ok(out.report.conflicts.some((c) => /TSU 17: traffic pattern flag unreadable/.test(c)));
  assert.equal(out.report.fill.rightTraffic.n, 1);
  assert.deepEqual(out.report.optionalMissing, []);
  const set = buildSchema3(out.data).set;
  assert.deepEqual(rwOf(set, "TST").slice(19), [1, 0]);
  assert.deepEqual(rwOf(set, "TSU").slice(19), [null, 0]);
});

test("traffic pattern flag missing from the file: converts, every end not known, the report says so", () => {
  const out = convertNasr(files([airport("1.A", "TST")]), { minimums: SMALL, cycle: "2026-11-26" });
  assert.equal(out.ok, true);
  same3(out.data.airports.TST.runways[0].ends.map((e) => e.rp), [null, null]);
  assert.deepEqual(out.report.optionalMissing, ["APT_RWY_END.csv: RIGHT_HAND_TRAFFIC_PAT_FLAG"]);
  assert.match(reportMarkdown(out.report, true), /Optional columns not found[\s\S]*RIGHT_HAND_TRAFFIC_PAT_FLAG/);
  assert.deepEqual(rwOf(buildSchema3(out.data).set, "TST").slice(19), [null, null]);
});
const same3 = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
