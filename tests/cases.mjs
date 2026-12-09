// Test cases: each runs one widget at a fixed time against the made-up weather in harness/world.mjs.
//   name     unique; also the snapshot's file name (tests/snapshots/<name>.txt)
//   widget   the script in scripts/ ("TDW Runway" ...)
//   family   small | medium | large
//   param    the widget's Parameter text
//   now      the clock at the start of the run (UTC); 30 s past the minute so minutes don't flip
//   world    options for the weather: { gust, wind: {dir, spd, gst}, allVfr, offline, temp (°C at every
//            station), newerIncomplete (each station also has a newer report with no temperature),
//            metarStatus: every METAR request answered with this HTTP status (204, 429, 500) }
//   location [lat, lon] for NEAREST (none: location services off)
//   knownPatch JavaScript run after KNOWN_AIRPORTS is defined (test-only runway records, e.g. declared distances)
const NOW = "2026-12-04T02:00:30Z";
// Airport Directory data written by the Airport Directory script (made up, not real data): schema 2
// (a generation folder, its manifest and current.json) and the schema 1 layout (files at the top)
const LBB_RWYS = [["17R", "35L", 179.5, 359.5, 11500, 11500, 11500, 3280, 3250, null, 0, null, null, "data"],
  ["08", "26", 86.5, 266.5, 8000, 7500, 8000, 3270, 3260, null, 0, 500, 0, "coords"]];
const dir2 = (shards, extra = {}) => ({
  "Airport Data/current.json": JSON.stringify({ schema: 2, gen: "20261201T000000Z", previous: null }),
  "Airport Data/gen-20261201T000000Z/manifest.json": JSON.stringify({ schema: 2, gen: "20261201T000000Z", downloaded: "2026-12-01T00:00:00Z",
    airports: 1, files: Object.fromEntries(Object.entries(shards).map(([c, v]) => [c, Object.keys(v).length])), ...extra }),
  ...Object.fromEntries(Object.entries(shards).map(([c, v]) => [`Airport Data/gen-20261201T000000Z/${c}.json`, JSON.stringify(v)])) });
const LBB2 = dir2({ B: { KLBB: [33.66, -101.82, 3282, LBB_RWYS, "KLBB"], LBB: [33.66, -101.82, 3282, LBB_RWYS, "KLBB"] },
  9: { TX99: { amb: ["KTRE", "KTWO"] } } });
const LBB1 = { "Airport Data/B.json": JSON.stringify({ KLBB: [33.66, -101.82, 3282, LBB_RWYS.map((r) => r.slice(0, 11))] }),
  "Airport Data/info.json": JSON.stringify({ updated: "2026-06-01T00:00:00Z", airports: 1 }) };
// KAPA with one test runway 17/35 (made up, not real data) and declared distances, for TDW Perf
const kapaDecl = (tora, toda, len = 9000) => `KNOWN_AIRPORTS.KAPA = { ...KNOWN_AIRPORTS.KAPA, runways: [{ ids: ["17", "35"], hdg: [170, 350], len: ${len}, lda: [${len}, ${len}], elev: [5850, 5850], paved: true, tora: ${tora}, toda: ${toda} }] };`;
const c = (widget, family, param, extra = {}) => ({
  name: `${widget.replace("TDW ", "").toLowerCase()}-${family}-${(param || "default").toLowerCase().replace(/[^a-z0-9]+/g, "-")}${extra.suffix ? `-${extra.suffix}` : ""}`,
  widget, family, param, now: NOW, ...extra,
});
export const CASES = [
  c("TDW Runway", "small", ""), c("TDW Runway", "medium", ""), c("TDW Runway", "medium", "KLBB"),
  c("TDW Runway", "medium", "F21"), c("TDW Runway", "medium", "", { suffix: "offline", world: { offline: true } }),
  c("TDW Runway", "small", "NEAREST", { location: [35.2, -101.7] }),
  c("TDW TAF", "small", ""), c("TDW TAF", "medium", ""), c("TDW TAF", "large", ""), c("TDW TAF", "medium", "KLBB"),
  c("TDW TAF", "medium", "", { suffix: "offline", world: { offline: true } }),
  c("TDW Large", "large", ""), c("TDW Large", "large", "KLBB"), c("TDW Large", "large", "H81", { suffix: "calm", world: { wind: { dir: 0, spd: 0, gst: 0 } } }),
  c("TDW Large", "large", "", { suffix: "offline", world: { offline: true } }),
  c("TDW Large", "large", "", { suffix: "crosswind-gust", world: { wind: { dir: 270, spd: 20, gst: 35 } } }),
  c("TDW Large", "large", "NEAREST", { location: [35.2, -101.7] }),
  c("TDW Perf", "small", ""), c("TDW Perf", "medium", "3400"), c("TDW Perf", "large", "H81 NIGHT"), c("TDW Perf", "large", "F21 3200"),
  c("TDW Perf", "large", "", { suffix: "offline", world: { offline: true } }),
  c("TDW Perf", "large", "", { suffix: "metar-204", world: { metarStatus: 204 } }),
  c("TDW Perf", "large", "", { suffix: "metar-429", world: { metarStatus: 429 } }),
  c("TDW Perf", "large", "", { suffix: "metar-500", world: { metarStatus: 500 } }),
  // AFM accuracy update: own weather at a checked airport (the only green case), landing flaps 50%,
  // the medium size at the default, A/C off, the limitations (weight, temperature, airport elevation
  // through an entered field elevation), a newer incomplete METAR, and a tailwind over the limit
  c("TDW Perf", "large", "KAPA"), c("TDW Perf", "large", "KAPA FLAP50"), c("TDW Perf", "medium", "KAPA 3200"),
  c("TDW Perf", "medium", ""), c("TDW Perf", "small", "KAPA NOAC"), c("TDW Perf", "small", "KAPA 3700"),
  c("TDW Perf", "medium", "KAPA 10100FT"), c("TDW Perf", "medium", "KAPA 9900FT"),
  c("TDW Perf", "medium", "KAPA", { suffix: "minus41", world: { temp: -41 } }),
  c("TDW Perf", "medium", "KAPA", { suffix: "minus40", world: { temp: -40 } }),
  c("TDW Perf", "small", "KAPA", { suffix: "newer-incomplete", world: { newerIncomplete: true } }),
  c("TDW Perf", "large", "KAPA", { suffix: "tailwind-11", world: { wind: { dir: 360, spd: 11, gst: 0 } } }),
  // Declared distances (test runway): ground roll over TORA with a long TODA, on every size and in ROLL mode
  ...["small", "medium", "large"].map((f) => c("TDW Perf", f, "KAPA", { suffix: "decl-roll-short", knownPatch: kapaDecl("[2200, 2200]", "[9000, 9000]") })),
  c("TDW Perf", "large", "KAPA ROLL", { suffix: "decl-roll-short", knownPatch: kapaDecl("[2200, 2200]", "[9000, 9000]") }),
  c("TDW Perf", "medium", "KAPA", { suffix: "decl-roll-limits", knownPatch: kapaDecl("[2600, 2600]", "[9000, 9000]") }),
  c("TDW Perf", "large", "KAPA", { suffix: "decl-toda-long", knownPatch: kapaDecl("[3600, 3600]", "[5000, 5000]") }),
  c("TDW Perf", "medium", "KAPA", { suffix: "decl-obs-short", knownPatch: kapaDecl("[3000, 3000]", "[3000, 3000]") }),
  // Inconsistent or invalid declared distances: rejected and named, never repaired
  ...["small", "medium", "large"].map((f) => c("TDW Perf", f, "KAPA", { suffix: "decl-toda-under-tora", knownPatch: kapaDecl("[5000, 5000]", "[4000, 5000]") })),
  c("TDW Perf", "large", "KAPA ROLL", { suffix: "decl-toda-under-tora", knownPatch: kapaDecl("[5000, 5000]", "[4000, 5000]") }),
  c("TDW Perf", "large", "KAPA", { suffix: "decl-zero", knownPatch: kapaDecl("[0, 5000]", "[5000, 5000]") }),
  c("TDW Route", "large", "TDW SNL 10500"), c("TDW Route", "large", "TDW APA 10500"), c("TDW Route", "large", "TDW CDS SNL 9500"),
  c("TDW Route", "large", "TDW APA 9000 IFR"),
  c("TDW NOTAM", "medium", ""), c("TDW NOTAM", "large", ""),
  // Airport Directory data: schema 2 (new), schema 1 (old layout, still read), an ambiguous code
  c("TDW Perf", "large", "KLBB", { suffix: "dir2", files: LBB2 }), c("TDW Runway", "medium", "KLBB", { suffix: "dir2", files: LBB2 }),
  c("TDW Runway", "medium", "KLBB", { suffix: "dir1", files: LBB1 }), c("TDW Runway", "medium", "TX99", { suffix: "dir2-ambiguous", files: LBB2 }),
  c("TDW NOTAM", "medium", "NEAREST", { suffix: "dir2", files: LBB2, location: [33.7, -101.8] }),
  c("TDW Route", "large", "TDW TX99 9500", { suffix: "dir2-ambiguous", files: LBB2 }),
];
