// FAA NASR converter and cycle dates (tools/nasr). Synthetic CSV only: no network, no real FAA files.
// Column names as in the public copies of the FAA tables; the GitHub job checks them on real data.
import test from "node:test";
import assert from "node:assert/strict";
import { convertNasr, reportMarkdown, REQUIRED } from "../../tools/nasr/convert.mjs";
import { cycleFor, parseCycle, cycleInfo } from "../../tools/nasr/cycle.mjs";

const BASE_H = ["EFF_DATE", "SITE_NO", "SITE_TYPE_CODE", "STATE_CODE", "ARPT_ID", "CITY", "ARPT_NAME", "ICAO_ID", "LAT_DECIMAL",
  "LONG_DECIMAL", "ELEV", "MAG_VARN", "MAG_HEMIS", "MAG_VARN_YEAR", "ARPT_STATUS"];
const RWY_H = ["EFF_DATE", "SITE_NO", "SITE_TYPE_CODE", "ARPT_ID", "RWY_ID", "RWY_LEN", "RWY_WIDTH", "SURFACE_TYPE_CODE", "COND"];
const END_H = ["EFF_DATE", "SITE_NO", "SITE_TYPE_CODE", "ARPT_ID", "RWY_ID", "RWY_END_ID", "TRUE_ALIGNMENT", "LAT_DECIMAL", "LONG_DECIMAL",
  "RWY_END_ELEV", "DISPLACED_THR_LEN", "TKOF_RUN_AVBL", "TKOF_DIST_AVBL", "ACLT_STOP_DIST_AVBL", "LNDG_DIST_AVBL"];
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
    e: [end({ SITE_NO: site, ARPT_ID: id, RWY_END_ID: "17", ...T, ...extra.e17 }), end({ SITE_NO: site, ARPT_ID: id, RWY_END_ID: "35", TRUE_ALIGNMENT: 0, ...T, ...extra.e35 })] };
}
function files(list) {
  return { base: csv(BASE_H, list.flatMap((x) => x.b)), rwy: csv(RWY_H, list.flatMap((x) => x.r)), end: csv(END_H, list.flatMap((x) => x.e)) };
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

test("runway ids that aren't numbered pairs are listed by kind in the report", () => {
  const r = convertNasr(files([airport("1.A", "AAA"), airport("2.A", "BBB", { r: { RWY_ID: "N/S" }, e17: { RWY_ID: "N/S", RWY_END_ID: "N" }, e35: { RWY_ID: "N/S", RWY_END_ID: "S" } })]), { minimums: SMALL });
  assert.deepEqual(r.report.oddRunwayIds, ["N/S (1)"]);
  assert.match(reportMarkdown(r.report, r.ok), /Runway ids left out/);
});
