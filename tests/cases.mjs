// Test cases: each runs one widget at a fixed time against the made-up weather in harness/world.mjs.
//   name     unique; also the snapshot's file name (tests/snapshots/<name>.txt)
//   widget   the script in scripts/ ("TDW Runway" ...)
//   family   small | medium | large
//   param    the widget's Parameter text
//   now      the clock at the start of the run (UTC); 30 s past the minute so minutes don't flip
//   tz       the device's time zone (default America/Chicago): local-time code and displayed times both use it
//   world    options for the weather: { gust, wind: {dir, spd, gst}, allVfr, offline, temp (°C at every
//            station), newerIncomplete (each station also has a newer report with no temperature),
//            metarStatus: every METAR request answered with this HTTP status (204, 429, 500) }
//   location [lat, lon] for NEAREST (none: location services off)
//   locationError  the error iOS gives instead of a fix (default "Location services are off")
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
// Schema 3 (FAA data merged by Airport Directory, made up, not real data): LBB under its FAA id and
// ICAO alias. 17/35: runway-number headings made true with the variation (8° E, approximate); 17 has
// published declared distances (clearway: TODA 6,500), 35 an X10-like conflict ("fix": TODA 6,400
// on a 6,000 ft runway, cut to 6,000 by the stricter rule). 08/26: true headings, none published
// (AIM 4-3-6). NE/SW: compass-named with no heading (listed, never compared).
const LBB_FAA_RWYS = [
  ["17", "35", 170, 350, 6000, 5700, 6000, null, null, null, 1, 300, null, "number", [6000, 6500, 6000, 5700], [6000, 6400, 6000, 6000], "pub", "fix", "ASPH"],
  ["08", "26", 86.5, 266.5, 8000, 8000, 8000, 3270, 3260, null, 0, null, null, "faa", [8000, 8000, 8000, 8000], [8000, 8000, 8000, 8000], "len", "len", "ASPH"],
  ["NE", "SW", null, null, 2500, 2500, 2500, null, null, "grass", 0, null, null, "none", [2500, 2500, 2500, 2500], [2500, 2500, 2500, 2500], "len", "len", "TURF"]];
const LBB_FAA = [33.66, -101.82, 3282, LBB_FAA_RWYS, "LBB", 8, "faa", "2026-11-26"];
// NEAREST near Memphis, TX (made-up records): F21 (no weather of its own) 7 nm away, CDS (reports
// weather) about 21 nm from F21 (owner, 12 Dec 2026: the nearest airport, CDS weather as an estimate)
const RW_ONE = (a, b, h) => [[a, b, h, (h + 180) % 360, 5000, 5000, 5000, null, null, null, 0, null, null, "faa", [5000, 5000, 5000, 5000], [5000, 5000, 5000, 5000], "len", "len", "ASPH"]];
const F21_FAA = [34.7396, -100.5297, 2102, RW_ONE("17", "35", 181), "F21", 8, "faa", "2026-11-26"];
const CDS_FAA = [34.4338, -100.2879, 1957, RW_ONE("18", "36", 180), "CDS", 8, "faa", "2026-11-26"];
const dir3 = (shards) => ({
  "Airport Data/current.json": JSON.stringify({ schema: 3, gen: "20261209T000000Z", previous: null }),
  "Airport Data/gen-20261209T000000Z/manifest.json": JSON.stringify({ schema: 3, gen: "20261209T000000Z", downloaded: "2026-12-01T00:00:00Z",
    sources: { faa: { cycle: "2026-11-26" }, oa: null }, airports: 1, files: Object.fromEntries(Object.entries(shards).map(([c, v]) => [c, Object.keys(v).length])) }),
  ...Object.fromEntries(Object.entries(shards).map(([c, v]) => [`Airport Data/gen-20261209T000000Z/${c}.json`, JSON.stringify(v)])) });
const MEMPHIS = dir3({ 1: { F21: F21_FAA }, S: { CDS: CDS_FAA, KCDS: CDS_FAA } });
const LBB3 = dir3({ B: { KLBB: LBB_FAA, LBB: LBB_FAA } });
// KAPA with one test runway 17/35 (made up, not real data) and declared distances, for TDW Perf
const kapaDecl = (tora, toda, len = 9000) => `KNOWN_AIRPORTS.KAPA = { ...KNOWN_AIRPORTS.KAPA, runways: [{ ids: ["17", "35"], hdg: [170, 350], len: ${len}, lda: [${len}, ${len}], elev: [5850, 5850], paved: true, tora: ${tora}, toda: ${toda} }] };`;
const c = (widget, family, param, extra = {}) => ({
  name: `${widget.replace("TDW ", "").toLowerCase()}-${family}-${(param || "default").toLowerCase().replace(/[^a-z0-9]+/g, "-")}${extra.suffix ? `-${extra.suffix}` : ""}`,
  widget, family, param, now: NOW, ...extra,
});
// TDW Ranch: a made-up WeatherLink key in the Keychain stand-in, and the station picked in the app
const RANCH_KEY = { "tdw-ranch-weatherlink-key": "test-key", "tdw-ranch-weatherlink-secret": "test-secret" };
const RANCH_PICK = { "tdw-ranch-station.json": JSON.stringify({ id: 101, name: "Made-up Ranch", place: "Testville, TX" }) };
// Step 1 of the audit corrections (Dec 2026, WX-001): no cloud layers and no clear-sky code in the
// observation, "CLR" only in the remarks, and the report's own category IFR. Made up, not a real report
const RMK_CLR = (id) => ({ report: { [id]: { clouds: [], visib: "10+", wxString: null, fltCat: "IFR",
  rawOb: `METAR ${id} 040143Z AUTO 20014G24KT 10SM 04/M03 A3011 RMK AO2 CLR BLO 120` } } });
// These stations' TAFs issued so many minutes later, IFR at first
const IFR_AT = (ids, issueMin) => Object.fromEntries(ids.map((id) => [id, { issueMin, opening: { visib: 2, clouds: [{ cover: "OVC", base: 800 }] } }]));
// A box as advisory outline points (south-west and north-east corners)
const AREA = (la0, lo0, la1, lo1) => [{ lat: la0, lon: lo0 }, { lat: la0, lon: lo1 }, { lat: la1, lon: lo1 }, { lat: la1, lon: lo0 }];
// A SIGMET near New York with one damaged point: it can't be read
const FAR_BAD_SIGMET = { hazard: "CONVECTIVE", altitudeHi1: 45000, coords: [...AREA(40, -75, 42, -73), { lat: "x", lon: -74 }] };
export const CASES = [
  c("TDW Runway", "small", ""), c("TDW Runway", "medium", ""), c("TDW Runway", "medium", "KLBB"),
  c("TDW Runway", "medium", "F21"), c("TDW Runway", "medium", "", { suffix: "offline", world: { offline: true } }),
  // One runway (owner, 16 Dec 2026): the two ends in taller boxes with larger text on the medium widget
  c("TDW Runway", "medium", "KAMA", { suffix: "one-runway", world: { oneRunway: true } }),
  c("TDW Runway", "small", "NEAREST", { location: [35.2, -101.7] }),
  c("TDW TAF", "small", ""), c("TDW TAF", "medium", ""), c("TDW TAF", "large", ""), c("TDW TAF", "medium", "KLBB"),
  c("TDW TAF", "medium", "", { suffix: "offline", world: { offline: true } }),
  // More TAF situations (review of the repo, 16 Dec 2026): a gap in the forecast (N/A, never the
  // previous group carried on), a group that can't be read (counted and said), AMA's new TAF not in
  // effect yet, and no TAF at AMA at all (TDW has none of its own, so AMA is the TAF used)
  c("TDW TAF", "medium", "", { suffix: "gap", world: { tafGap: true } }),
  c("TDW TAF", "small", "", { suffix: "bad-group", world: { tafBad: true } }),
  c("TDW TAF", "medium", "", { suffix: "not-started", world: { tafLater: ["KAMA"] } }),
  // Owner, 21 Dec 2026 (iPad): a saved TAF held until the new one starts. The header no longer says
  // "saved" (it was cut off); the footer's TAF line still starts "Saved". Since S204-D22 (29 Dec 2026) only a TAF
  // not known to be from the US National Weather Service is held; an NWS one (the first case) counts at once
  c("TDW TAF", "medium", "", { suffix: "held", runs: 2, gapMin: 30, worldSecondRun: { tafLater: ["KAMA"] } }),
  c("TDW TAF", "medium", "", { suffix: "held-not-nws", runs: 2, gapMin: 30, worldSecondRun: { tafLater: ["KAMA"], tafEdit: { KAMA: { set: { rawTAF: "" } } } } }),
  // A cancelled TAF (S204-F01; made up: no real one has been found), a nearby one used in its place
  ...[["TDW TAF", "small"], ["TDW TAF", "medium"], ["TDW Large", "large"]].map(([w, f]) => c(w, f, "KAMA", { suffix: "cancelled", runs: 2, gapMin: 30,
    worldSecondRun: { tafList: { KAMA: [{ icaoId: "KAMA", issueTime: "2026-12-04T01:10:00Z", validTimeFrom: null, validTimeTo: null, rawTAF: "TAF AMD KAMA 040110Z 0400/0424 CNL", fcsts: [] }] } } })),
  // ... and Large says when the forecast starts, not "partial forecast coverage"
  c("TDW Large", "large", "KAMA", { suffix: "not-started-quiet", world: { tafLater: "all", tafQuiet: true, wind: { dir: 200, spd: 8, gst: 0 } } }),
  c("TDW TAF", "medium", "", { suffix: "ama-no-taf", world: { noTaf: ["KAMA"] } }),
  // Fresh reports shared between widgets (core/net.js): a second run 1 min later uses the copy the
  // first saved (no METAR or TAF request); 6 min later the copy is too old and it downloads again
  c("TDW TAF", "medium", "", { suffix: "shared-1min", runs: 2, gapMin: 1 }),
  c("TDW TAF", "medium", "", { suffix: "shared-6min", runs: 2, gapMin: 6 }),
  c("TDW Runway", "medium", "", { suffix: "shared-1min", runs: 2, gapMin: 1 }),
  c("TDW Large", "large", ""), c("TDW Large", "large", "KLBB"), c("TDW Large", "large", "H81", { suffix: "calm", world: { wind: { dir: 0, spd: 0, gst: 0 } } }),
  // Calm wind: the runways listed, none suggested (owner, 14 Dec 2026)
  c("TDW Runway", "small", "", { suffix: "calm", world: { wind: { dir: 0, spd: 0, gst: 0 } } }),
  c("TDW Runway", "medium", "KAPA", { suffix: "calm", world: { wind: { dir: 0, spd: 0, gst: 0 } } }),
  // Review of #153: this airport's own report is newer but has no wind direction, so the backup's
  // complete report is used: the caution line says why (the airport's report, its time, what's missing)
  c("TDW Runway", "small", "KLBB KAMA", { suffix: "own-no-dir", world: { noDir: ["KLBB"] } }),
  c("TDW Runway", "medium", "KLBB KAMA", { suffix: "own-no-dir", world: { noDir: ["KLBB"] } }),
  c("TDW Large", "large", "", { suffix: "offline", world: { offline: true } }),
  // LARGE-001 (Step 6, Dec 2026): no temperature in the airport's report: the backup's; in neither: "DA unavailable"
  c("TDW Large", "large", "KLBB KAMA", { suffix: "own-no-temp", world: { report: { KLBB: { temp: null } } } }),
  c("TDW Large", "large", "KLBB KAMA", { suffix: "no-temp-anywhere", world: { report: { KLBB: { temp: null }, KAMA: { temp: null } } } }),
  c("TDW Large", "large", "", { suffix: "crosswind-gust", world: { wind: { dir: 270, spd: 20, gst: 35 } } }),
  c("TDW Large", "large", "NEAREST", { location: [35.2, -101.7] }),
  c("TDW Perf", "small", ""), c("TDW Perf", "medium", "3400"), c("TDW Perf", "large", "H81 NIGHT"), c("TDW Perf", "large", "F21 3200"),
  c("TDW Perf", "large", "", { suffix: "offline", world: { offline: true } }),
  c("TDW Perf", "large", "", { suffix: "metar-204", world: { metarStatus: 204 } }),
  // Owner, 20 Dec 2026 (OMA showed OFF's weather with no reason): this airport's report lacks an
  // altimeter setting, so the backup's is used, and the widget says why
  c("TDW Perf", "large", "KLBB KAMA", { suffix: "own-no-altim", world: { noAltim: ["KLBB"] } }),
  // Owner, 21 Dec 2026: Perf shows the report's flight category (EDC was LIFR, OVC002 3 SM)
  c("TDW Perf", "large", "KLBB", { suffix: "lifr", world: { lifr: ["KLBB"] } }),
  c("TDW Perf", "small", "KLBB", { suffix: "lifr", world: { lifr: ["KLBB"] } }),
  // A METAR over an hour old: the header's time is ⚠️ amber, as TDW Runway and TAF show it (owner, 21 Dec 2026)
  c("TDW Perf", "large", "KAPA", { suffix: "metar-old", world: { metarOld: ["KAPA"] } }),
  // Owner, 21 Dec 2026: the small caution line repeated the grey line ("WX from AMA", the weight) and was
  // cut off; now each is said once. TDW at 3,200 lb on AMA's weather, as on the owner's iPad
  c("TDW Perf", "small", "3200", { suffix: "said-once" }),
  // Review of #160: a lowercase "ovc" 300 ft with 10 SM read VFR; LIFR in every widget that uses the rules
  c("TDW Large", "large", "KAMA", { suffix: "lower-ovc", world: { lowerOvc: ["KAMA"] } }),
  c("TDW TAF", "small", "KAMA", { suffix: "lower-ovc", world: { lowerOvc: ["KAMA"] } }),
  c("TDW Perf", "small", "KAMA", { suffix: "lower-ovc", world: { lowerOvc: ["KAMA"] } }),
  c("TDW Perf", "small", "KLBB KAMA 3200", { suffix: "own-no-altim", world: { noAltim: ["KLBB"] } }),
  c("TDW Perf", "medium", "KLBB KAMA", { suffix: "own-no-altim", world: { noAltim: ["KLBB"] } }),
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
  // Calm and variable wind: no end is better for the wind, so the label says so (owner, 14 Dec 2026)
  c("TDW Perf", "large", "KAPA", { suffix: "calm", world: { wind: { dir: 0, spd: 0, gst: 0 } } }),
  c("TDW Perf", "large", "KAPA", { suffix: "vrb-4", world: { wind: { dir: "VRB", spd: 4, gst: 0 } } }),
  // Perf picks a runway that isn't the most into the wind (made-up runways): 20 is most into the wind but
  // short, 17 has 1 kt less headwind (as TDW Runway rounds it) and far more length, so 17 is picked as
  // "most margin" (owner, 14 Dec 2026: not "best for wind")
  // The same with 20 long enough not to be tight: 20 is picked, as TDW Large and TDW Runway do, though 17
  // has more margin (owner, 23 Dec 2026: AMA 31 and 04)
  c("TDW Perf", "large", "KAPA", { suffix: "wind-pick", world: { wind: { dir: 200, spd: 10, gst: 0 } },
    knownPatch: `KNOWN_AIRPORTS.KAPA = { ...KNOWN_AIRPORTS.KAPA, runways: [{ ids: ["02", "20"], hdg: [12, 192], len: 7500, lda: [7500, 7500], elev: [5850, 5850], paved: true }, { ids: ["17", "35"], hdg: [170, 350], len: 12000, lda: [12000, 12000], elev: [5850, 5850], paved: true }] };` }),
  c("TDW Perf", "large", "KAPA", { suffix: "margin-pick", world: { wind: { dir: 200, spd: 10, gst: 0 } },
    knownPatch: `KNOWN_AIRPORTS.KAPA = { ...KNOWN_AIRPORTS.KAPA, runways: [{ ids: ["02", "20"], hdg: [12, 192], len: 4500, lda: [4500, 4500], elev: [5850, 5850], paved: true }, { ids: ["17", "35"], hdg: [170, 350], len: 9000, lda: [9000, 9000], elev: [5850, 5850], paved: true }] };` }),
  // Small, tight best runway (made-up runways): 20 is best for the wind but landing uses nearly all of
  // it; the caution line says what's left and that 13 has more margin (owner, 21 Dec 2026, option B)
  c("TDW Perf", "small", "KAPA", { suffix: "tight-margin", world: { wind: { dir: 200, spd: 10, gst: 0 } },
    knownPatch: `KNOWN_AIRPORTS.KAPA = { ...KNOWN_AIRPORTS.KAPA, runways: [{ ids: ["02", "20"], hdg: [12, 192], len: 3400, lda: [3400, 3400], elev: [5850, 5850], paved: true }, { ids: ["13", "31"], hdg: [130, 310], len: 4800, lda: [4800, 4800], elev: [5850, 5850], paved: true }] };` }),
  // Snow and below 0 °C (as AMA, 22 Dec 2026): dry-runway note on every size; nothing about the 0 °C column.
  // Small with a tight runway: the dry-runway note comes before the tight notes
  ...["small", "medium", "large"].map((f) => c("TDW Perf", f, "KAPA", { suffix: "snow", world: { temp: -2, wx: { KAPA: "-SN BR" } } })),
  c("TDW Perf", "small", "KAPA", { suffix: "tight-rain", world: { wx: { KAPA: "RA" } }, knownPatch: kapaDecl("[3400, 3400]", "[3400, 3400]") }),
  // Step 2 of the audit corrections (Dec 2026). A report 61 min old: amber and ⚠️ on every size (PERF-011)
  ...["small", "medium", "large"].map((f) => c("TDW Perf", f, "KAPA", { suffix: "metar-61min", world: { metarAge: { KAPA: 61 } } })),
  // ROLL mode, 8 kt down 17 (PERF-003): 35 fits completely and 17 on the ground roll only: 35 is picked;
  // neither fits completely: 17, "ground roll only"
  ...["small", "medium", "large"].map((f) => c("TDW Perf", f, "KAPA ROLL", { suffix: "full-fit-first", world: { wind: { dir: 170, spd: 8, gst: 0 } }, knownPatch: kapaDecl("[2800, 9000]", "[2800, 9000]") })),
  ...["small", "medium"].map((f) => c("TDW Perf", f, "KAPA ROLL", { suffix: "roll-only", world: { wind: { dir: 170, spd: 8, gst: 0 } }, knownPatch: kapaDecl("[2800, 2800]", "[2800, 2800]") })),
  // Several conditions at once (ChatGPT's review of #196): is every required text still there? Small: a
  // lower weight, a backup 94 nm away and its report 61 min old. Medium: a far backup and several reasons
  // against each end. Large: several reasons, in ROLL mode with the 50 ft distance too long. Large: the
  // "More margin" runway fits on the ground roll only
  c("TDW Perf", "small", "KLBB KAMA 2800", { suffix: "combined", world: { noAltim: ["KLBB"], metarAge: { KAMA: 61 } } }),
  c("TDW Perf", "medium", "KAPA KAMA", { suffix: "combined", world: { noAltim: ["KAPA"], wind: { dir: 110, spd: 28, gst: 0 } }, knownPatch: kapaDecl("[2600, 2600]", "[2600, 2600]") }),
  c("TDW Perf", "large", "KAPA ROLL", { suffix: "combined", world: { wind: { dir: 110, spd: 28, gst: 0 } }, knownPatch: kapaDecl("[2700, 2700]", "[2700, 2700]") }),
  c("TDW Perf", "large", "KAPA ROLL", { suffix: "margin-roll-only", world: { wind: { dir: 170, spd: 4, gst: 0 } }, knownPatch: kapaDecl("[2700, 4150]", "[2700, 4150]") }),
  // Forecast gusts with none reported (as TDW, 23 Dec 2026): "fcst now", never just "now"
  c("TDW Large", "large", "KAMA", { suffix: "gust-fcst-only", world: { tafQuiet: true, tafGustNow: 25, wind: { dir: 340, spd: 10, gst: 0 } } }),
  c("TDW TAF", "small", "KAMA", { suffix: "gust-fcst-only", world: { tafQuiet: true, tafGustNow: 25, wind: { dir: 340, spd: 10, gst: 0 } } }),
  // Declared distances (test runway): ground roll over TORA with a long TODA, on every size and in ROLL mode
  ...["small", "medium", "large"].map((f) => c("TDW Perf", f, "KAPA", { suffix: "decl-roll-short", knownPatch: kapaDecl("[2200, 2200]", "[9000, 9000]") })),
  c("TDW Perf", "large", "KAPA ROLL", { suffix: "decl-roll-short", knownPatch: kapaDecl("[2200, 2200]", "[9000, 9000]") }),
  // ROLL mode, ground roll fits but the 50 ft distance doesn't: the best card is red, not amber (review of #164, PERF-003)
  c("TDW Perf", "large", "KAPA ROLL", { suffix: "roll-fits-obs-short", knownPatch: kapaDecl("[2600, 2600]", "[2600, 2600]") }),
  c("TDW Perf", "medium", "KAPA", { suffix: "decl-roll-limits", knownPatch: kapaDecl("[2600, 2600]", "[9000, 9000]") }),
  c("TDW Perf", "large", "KAPA", { suffix: "decl-toda-long", knownPatch: kapaDecl("[3600, 3600]", "[5000, 5000]") }),
  c("TDW Perf", "medium", "KAPA", { suffix: "decl-obs-short", knownPatch: kapaDecl("[3000, 3000]", "[3000, 3000]") }),
  // Inconsistent or invalid declared distances: rejected and named, never repaired
  ...["small", "medium", "large"].map((f) => c("TDW Perf", f, "KAPA", { suffix: "decl-toda-under-tora", knownPatch: kapaDecl("[5000, 5000]", "[4000, 5000]") })),
  c("TDW Perf", "large", "KAPA ROLL", { suffix: "decl-toda-under-tora", knownPatch: kapaDecl("[5000, 5000]", "[4000, 5000]") }),
  c("TDW Perf", "large", "KAPA", { suffix: "decl-zero", knownPatch: kapaDecl("[0, 5000]", "[5000, 5000]") }),
  c("TDW Route", "large", "TDW SNL 10500"), c("TDW Route", "large", "TDW APA 10500"), c("TDW Route", "large", "TDW CDS SNL 9500"),
  c("TDW Route", "large", "TDW APA 9000 IFR"),
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "cwa-blank-200", world: { cwaBlank200: true } }),
  // Power, fuel on board and reserve options; options refused (over 92 gal, a power the AFM has no
  // full table for, two different powers)
  c("TDW Route", "large", "TDW SNL 10500 65% FUEL30 RES60"), c("TDW Route", "large", "TDW SNL FL190 IFR 85% FUEL60"),
  c("TDW Route", "large", "TDW SNL 10500 FUEL95"), c("TDW Route", "large", "TDW SNL 10500 80%"), c("TDW Route", "large", "TDW SNL 10500 65% 85%"),
  // Refused: two altitudes, IFR with VFR, 13PM, a plain altitude at 18,000+, a flight level off the 500 ft steps
  c("TDW Route", "large", "TDW SNL 9500 10500"), c("TDW Route", "large", "TDW SNL 9500 IFR VFR"), c("TDW Route", "large", "TDW SNL 9500 1PM 13PM"),
  c("TDW Route", "large", "TDW SNL 19000"), c("TDW Route", "large", "TDW SNL FL093"),
  // Terrain requests failing (iPad, 10 Dec 2026): the ±2 nm side samples only (the route line kept,
  // the unknown samples said), or every one of them (terrain unknown, altitudes not compared)
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "terrain-sides-fail", world: { elevFailFrom: 2 } }),
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "terrain-all-fail", world: { elevFailFrom: 1 } }),
  // Descent over high ground (iPhone, TDW->SAF, 10 Dec 2026): a 5,000 ft ridge 25 nm before SNL (held
  // high, then down within 1,000 fpm; other altitudes still compared), and a 6,000 ft ridge 6 nm
  // before it (more than 1,000 fpm needed after it: said)
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "ridge-25nm", world: { ridge: { lat: 35.34, lon: -97.45, nm: 2.5, ft: 5000 } } }),
  // A hill 2 nm beside the final approach, 1.5 nm before SNL (in the side samples, not under the
  // route), like SAF on the iPhone: the final 3 nm are checked against the route line only (owner,
  // 10 Dec 2026), so no "BELOW terrain" (the old code said 1,900 ft below); the descent held over the
  // hill just outside 3 nm needs ~1,700 fpm after it (said)
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "hill-beside-final", world: { ridge: { lat: 35.392, lon: -96.975, nm: 1.2, ft: 3000 } } }),
  // The same 2 nm beside the climb-out, 1.5 nm after TDW (iPad, TDW->STL, 12 Dec 2026: "100 ft BELOW
  // sampled terrain near TDW" and every other altitude skipped): the route line only there too
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "hill-beside-climb", world: { ridge: { lat: 35.205, lon: -101.80, nm: 1.2, ft: 4600 } } }),
  // Cold air leaving the higher airport (iPhone, TDW->TUL, 23 Dec 2026: "100 ft BELOW sampled terrain near
  // TDW" on the runway): the cold correction is measured from TDW there, so nothing is said; a real
  // ridge under the route 5 nm after TDW in the same cold air is still said
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "cold-departure", world: { modelColder: 18 } }),
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "cold-ridge-climb", world: { modelColder: 18, ridge: { lat: 35.225, lon: -101.725, nm: 1.5, ft: 6500 } } }),
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "ridge-6nm", world: { ridge: { lat: 35.355, lon: -97.06, nm: 2, ft: 6000 } } }),
  // Open-Meteo's limit (HTTP 429, iPad 10 Dec 2026): reached in this run (said, back-off saved), and a
  // run during the back-off (Open-Meteo not asked at all; no saved copies here)
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "openmeteo-429", world: { openMeteo429: true } }),
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "openmeteo-429-minute", world: { openMeteo429: "Minutely API request limit exceeded. Please try again in one minute." } }),
  // A second refresh (iPhone, 10 Dec 2026): terrain and model come from the saved copies, so
  // Open-Meteo is asked nothing at all
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "second-refresh", runs: 2 }),
  // A refresh 20 min later: SIGMET, CWA, METAR and PIREP asked again; TAF, G-AIRMET, LAMP, MOS, NWS,
  // model and terrain reused (owner's windows, 12 Dec 2026), and their age said
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "refresh-20min", runs: 2, gapMin: 20 }),
  // The Mesonet too slow to answer before the widget's time ends (long routes, iPad 12 Dec 2026):
  // LAMP and GFS MOS said "out of time", the rest of the widget complete
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "mesonet-slow", slowHosts: { "mesonet.agron.iastate.edu": 40000 } }),
  // The Mesonet's limit (HTTP 429): said in the footer, no retry, and a refresh 5 min later doesn't ask it
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "mesonet-429", world: { mesonet429: true } }),
  // Review of #160: a crowded layout (oxygen above 14,000 and over 30 min between 12,500 and 14,000,
  // terrain, advisories and a provider warning together): which lines are kept and what is counted
  c("TDW Route", "large", "TDW APA 15500 IFR", { suffix: "crowded-o2", world: { mesonet429: true } }),
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "mesonet-429-then-5min", world: { mesonet429: true }, runs: 2, gapMin: 5 }),
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "openmeteo-backoff",
    files: { "route-cache/openmeteo-limit.json": JSON.stringify({ until: Date.parse(NOW) + 40 * 60000, reason: "Hourly API request limit exceeded. Please try again in the next hour.", t: Date.parse(NOW) - 20 * 60000 }) } }),
  // A TFR with no map area: its count leads the TFR result (owner, 13 Dec 2026)
  // Review of #155 (owner, 20 Dec 2026): the most important other NOTAM in a box of its own. An
  // airspace notice of the usual shape leads with what, where, altitude and schedule; one that isn't
  // keeps its own words
  c("TDW NOTAM", "large", "", { suffix: "airspace-uas", world: { notamAdd: ["AIRSPACE UAS WI AN AREA DEFINED AS 1NM RADIUS OF 351000N1014800W (3.2NM SE TDW) SFC-400FT AGL DLY 1300-2100 2612011300-2612242100"] } }),
  c("TDW NOTAM", "large", "", { suffix: "airspace-other", world: { notamAdd: ["AIRSPACE AEROBATIC ACFT WI AN AREA DEFINED AS TDW090005 TO TDW120008 SFC-5000FT 2612011300-2612242100"] } }),
  // The same review: an empty LAMP/MOS cell says why ("none": no guidance for that station)
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "no-guidance-at-one", world: { noGuidance: ["KCSM"] } }),
  // Review of #156: one NWS row with grids (BKN), a station whose lookup never answers ("late": it had
  // read "none"), one whose grid has nothing at its passing time ("none") and one whose lookup fails ("failed")
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "nws-mixed", world: { nwsLater: ["KCSM"], nwsPointsFail: ["KRQO"] }, stuckUrls: ["/points/35.5400,-98.6700"] }),
  // ... and Large's quiet line names the alerts it speaks for, beside IFR rows
  c("TDW Large", "large", "KAMA", { suffix: "quiet-ifr-later", world: { tafQuiet: true, wind: { dir: 200, spd: 8, gst: 0 } } }),
  c("TDW NOTAM", "large", "", { suffix: "tfr-unmapped", world: { tfrUnmappedOnly: true } }),
  // Owner, 19 Dec 2026: with nationwide and far notices too, the bottom line no longer repeats the
  // unmapped count (the TFR box above it gives it), so it fits one line
  c("TDW NOTAM", "large", "", { suffix: "tfr-unmapped-mixed", world: { tfrUnmappedMixed: true } }),
  c("TDW NOTAM", "large", "", { suffix: "mil-wording", world: { notamMil: true } }),
  // No lighting or fuel NOTAMs: each empty category on one line, name and result (review, 14 Dec 2026)
  c("TDW NOTAM", "large", "", { suffix: "no-lgt-fuel", world: { notamDrop: ["12/003", "12/004"] } }),
  // Small Runway with a long runway name (KAPA 17L/R): smaller text, whole name and marker
  c("TDW Runway", "small", "KAPA", {}),
  c("TDW NOTAM", "medium", ""), c("TDW NOTAM", "large", ""),
  // Airport Directory data: schema 2 (new), schema 1 (old layout, still read), an ambiguous code
  // No airport data at all: the online feed's runways (approximate; owner, 15 Dec 2026: said once, under the distances)
  c("TDW Perf", "large", "KLBB", { suffix: "feed" }),
  c("TDW Perf", "large", "KLBB", { suffix: "dir2", files: LBB2 }), c("TDW Runway", "medium", "KLBB", { suffix: "dir2", files: LBB2 }),
  // iCloud still downloading the airport data's file (iPhone, TDW Large at AMA, 10 Dec 2026): after
  // 6 s the online airport feed is used (approximate headings, said), not "No runway data"
  c("TDW Large", "large", "KLBB", { suffix: "dir2-icloud-slow", files: LBB2, slowShards: true }),
  c("TDW Runway", "medium", "KLBB", { suffix: "dir1", files: LBB1 }), c("TDW Runway", "medium", "TX99", { suffix: "dir2-ambiguous", files: LBB2 }),
  c("TDW NOTAM", "medium", "NEAREST", { suffix: "dir2", files: LBB2, location: [33.7, -101.8] }),
  // No Airport Directory data: the nearest weather-reporting airport (review, Dec 2026: usableAge was
  // stripped from NOTAM, so this search always found nothing and fell back to TDW)
  c("TDW NOTAM", "medium", "NEAREST", { suffix: "no-data", location: [33.7, -101.8] }),
  // No location: the reason in words and the Settings change (Location Services off; not allowed
  // for Scriptable, as Core Location's error 1), and any other iOS reason as given
  c("TDW NOTAM", "medium", "NEAREST", { suffix: "no-location" }),
  c("TDW NOTAM", "medium", "NEAREST", { suffix: "location-denied", locationError: "The operation couldn’t be completed. (kCLErrorDomain error 1.)" }),
  c("TDW NOTAM", "small", "NEAREST", { suffix: "location-denied", locationError: "The operation couldn’t be completed. (kCLErrorDomain error 1.)" }),
  c("TDW NOTAM", "medium", "NEAREST", { suffix: "location-other", locationError: "The operation couldn’t be completed. (kCLErrorDomain error 0.)" }),
  c("TDW Route", "large", "TDW TX99 9500", { suffix: "dir2-ambiguous", files: LBB2 }),
  // Schema 3 (FAA data): declared distances and their source, the conflict rule, compass runways
  c("TDW Perf", "large", "KLBB", { suffix: "dir3", files: LBB3 }), c("TDW Perf", "medium", "KLBB", { suffix: "dir3", files: LBB3 }),
  c("TDW Perf", "large", "KLBB", { suffix: "dir3-north", files: LBB3, world: { wind: { dir: 350, spd: 15, gst: 0 } } }),
  c("TDW Runway", "medium", "KLBB", { suffix: "dir3", files: LBB3 }), c("TDW Large", "large", "KLBB", { suffix: "dir3", files: LBB3 }),
  c("TDW Perf", "medium", "KLBB", { suffix: "dir3-north", files: LBB3, world: { wind: { dir: 350, spd: 15, gst: 0 } } }),
  // NEAREST 7 nm from F21 (iPhone, 12 Dec 2026, was CDS 26 nm): F21's runways, CDS weather as an estimate
  ...["TDW Runway medium", "TDW Large large", "TDW Perf large", "TDW TAF medium"].map((x) => { const [w1, w2, size] = x.split(" ");
    return c(`${w1} ${w2}`, size, "NEAREST", { suffix: "near-f21", files: MEMPHIS, location: [34.83, -100.62] }); }),
  c("TDW NOTAM", "medium", "NEAREST", { suffix: "dir3", files: LBB3, location: [33.7, -101.8] }),

  // Clear sky only in the remarks, reported IFR (WX-001): never VFR; TAF marks it, Large says "rptd IFR"
  c("TDW Perf", "large", "KAPA", { suffix: "remarks-clr", world: RMK_CLR("KAPA") }),
  c("TDW TAF", "medium", "KAMA", { suffix: "remarks-clr", world: RMK_CLR("KAMA") }),
  c("TDW Large", "large", "KAMA", { suffix: "remarks-clr", world: RMK_CLR("KAMA") }),
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "remarks-clr", world: RMK_CLR("KAMA") }),
  // A TAF issued 45 min earlier than the saved one arrives 10 min later (TAF-003): the saved one stays, cached
  ...["TDW TAF medium", "TDW Large large"].map((x) => { const [w1, w2, size] = x.split(" "); return c(`${w1} ${w2}`, size, "KAMA", { suffix: "older-download", runs: 2, gapMin: 10,
    world: { tafEdit: { KAMA: { opening: { visib: 2, clouds: [{ cover: "OVC", base: 800 }] } } } }, worldSecondRun: { tafEdit: { KAMA: { issueMin: -45 } } } }); }),

  // TDW Route audit corrections (Step 3, Dec 2026; made-up advisories, terrain and weather)
  // ROUTE-002: a SIGMET, a CWA and a G-AIRMET each with one damaged point: counted; the valid SIGMET and CWA stay
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "advisories-damaged", world: {
    sigmets: [{ hazard: "CONVECTIVE", altitudeHi1: 45000, coords: [...AREA(40, -75, 42, -73), null] }, { hazard: "CONVECTIVE", altitudeHi1: 45000, coords: AREA(34, -100, 36.5, -98) }],
    cwas: [{ hazard: "TS", base: 0, top: 45000, coords: [...AREA(40, -75, 42, -73), { lat: 41, lon: null }] }, { hazard: "TS", base: 0, top: 45000, coords: AREA(34, -100, 36.5, -98) }],
    gairAdd: [{ hazard: "ICE", base: "040", top: "160", coords: [...AREA(34, -100, 36.5, -98), null] }] } }),
  // ROUTE-003: 15,000 ft MSL and FL150 aren't the same altitude: refused
  c("TDW Route", "large", "TDW SNL 15000 FL150"),
  // ROUTE-004: the saved terrain holds -99,999 ft and Open-Meteo doesn't answer: terrain unknown
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "saved-terrain-damaged", runs: 2, gapMin: 5, editSaved: { file: "terrain-", find: '"d":\\[-?\\d+', put: '"d":[-99999' }, worldSecondRun: { elevFailFrom: 1 } }),
  // ROUTE-005: one SIGMET can't be read: "coverage incomplete there" beside what was found at the faster altitude
  c("TDW Route", "large", "TDW CDS SNL 9500", { suffix: "coverage-incomplete", world: { sigmets: [{ hazard: "CONVECTIVE", altitudeHi1: 45000, coords: [...AREA(40, -75, 42, -73), { lat: "x", lon: -74 }] }] } }),
  // ROUTE-001: no model temperatures: the terrain check has no cold correction, and says so
  c("TDW Route", "large", "TDW SNL 10500", { suffix: "no-temperatures", world: { modelNoTemp: true } }),
  // Route's saved TAFs (TAF-003): older TAFs arrive 40 min later: the newer saved ones stay (IFR), said as a saved copy
  c("TDW Route", "large", "TDW SNL 10500 11PM", { suffix: "older-taf-download", runs: 2, gapMin: 40, worldSecondRun: { tafEdit: {} },
    world: { tafEdit: Object.fromEntries(["KOKC", "KRQO", "KOJA"].map((id) => [id, { issueMin: 30, opening: { visib: 2, clouds: [{ cover: "OVC", base: 800 }] } }])) } }),
  // Review of #197: newer IFR TAFs saved; then an older TAF, one with an unreadable issue time and one dated a
  // year ahead (all VFR): the saved ones stay. At Oklahoma City nothing is saved and the issue time is unreadable: N/A
  c("TDW Route", "large", "TDW SNL 10500 11PM", { suffix: "untrusted-taf-download", runs: 2, gapMin: 40,
    world: { tafEdit: IFR_AT(["KCSM", "KOJA"], 30), noTaf: ["KOKC"] },
    worldSecondRun: { noTaf: [], tafEdit: { KOKC: { set: { issueTime: "yesterday" } } }, tafAdd: ["KCSM", "KOJA"].flatMap((id) => [{ id, set: { issueTime: "yesterday" } }, { id, first: true, issueMin: 60 * 24 * 365 }]) } }),
  // The IFR TAF in effect and a newer VFR one from 06Z are saved; older VFR ones come in: IFR until 06Z
  c("TDW Route", "large", "TDW SNL 10500 11PM", { suffix: "current-and-next-taf", runs: 2, gapMin: 40,
    world: { tafEdit: IFR_AT(["KCSM", "KOJA", "KRQO"], 10), tafAdd: ["KCSM", "KOJA", "KRQO"].map((id) => ({ id, issueMin: 30, shiftH: 6 })) }, worldSecondRun: { tafEdit: {} } }),

  // Third review of #197: OJA's TAF is cancelled (CNL, issued later); 40 min later the cancelled one is sent again: "no TAF"
  c("TDW Route", "large", "TDW SNL 10500 11PM", { suffix: "cancelled-taf-sent-again", runs: 2, gapMin: 40,
    world: { tafAdd: [{ id: "KOJA", issueMin: 30, set: { fcsts: [], rawTAF: "TAF AMD KOJA CNL" } }] }, worldSecondRun: { tafAdd: [] } }),

  // Combined warnings (second review of #197, 27 Dec 2026). Text only: whether it all fits is for a phone to show
  // All five at once: incomplete coverage, an advisory and oxygen at the faster altitude, no temperatures, terrain samples missing
  c("TDW Route", "large", "TDW CDS SNL 9500", { suffix: "combined-faster-altitude", world: { sigmets: [FAR_BAD_SIGMET], modelNoTemp: true } }),
  // The same at 13,500 ft, with a SIGMET on the route and part of the route line's terrain missing too
  c("TDW Route", "large", "TDW CDS SNL 13500", { suffix: "combined-terrain-missing", world: { sigmets: [FAR_BAD_SIGMET, { hazard: "CONVECTIVE", altitudeHi1: 45000, coords: AREA(34, -100, 36.5, -98) }], modelNoTemp: true, elevFailFrom: 2 } }),
  // The longest "Not checked" of these; and the profile below the terrain, which comes before the rest
  c("TDW Route", "large", "TDW APA 13500", { suffix: "combined-longest", world: { sigmets: [FAR_BAD_SIGMET], modelNoTemp: true, elevFailFrom: 2 } }),
  c("TDW Route", "large", "TDW APA 13500", { suffix: "combined-below-terrain", world: { sigmets: [FAR_BAD_SIGMET], modelNoTemp: true } }),

  // TDW Ranch (WeatherLink, made-up stations and readings): the station picked in the app, every size;
  // a station named in the Parameter; Vantage field names; old, offline, saved, and refused-key runs
  ...["small", "medium", "large"].map((f) => c("TDW Ranch", f, "", { keychain: RANCH_KEY, files: RANCH_PICK })),
  c("TDW Ranch", "medium", "Second", { keychain: RANCH_KEY }),
  c("TDW Ranch", "medium", "", { suffix: "old-pressure", keychain: RANCH_KEY, files: RANCH_PICK, world: { wl: { oldBar: true } } }),
  c("TDW Ranch", "large", "", { suffix: "vantage-rain", keychain: RANCH_KEY, files: RANCH_PICK, world: { wl: { console: "vantage", rain: 0.35 } } }),
  c("TDW Ranch", "medium", "", { suffix: "stale", keychain: RANCH_KEY, files: RANCH_PICK, world: { wl: { ageMin: 45 } } }),
  c("TDW Ranch", "medium", "", { suffix: "not-reporting", keychain: RANCH_KEY, files: RANCH_PICK, world: { wl: { ageMin: 60 * 24 * 30 } } }),
  c("TDW Ranch", "small", "", { suffix: "offline-saved", keychain: RANCH_KEY, files: RANCH_PICK, runs: 2, gapMin: 30, worldSecondRun: { offline: true } }),
  // Review of #149 (Dec 2026): the medium wording ("· Gust", "Today … in") on a saved reading
  c("TDW Ranch", "medium", "", { suffix: "offline-saved", keychain: RANCH_KEY, files: RANCH_PICK, runs: 2, gapMin: 30, worldSecondRun: { offline: true } }),
  // Review of #151 (Dec 2026): the clock's zone is Central for local-time code too. Two runs either
  // side of local midnight (11:50 PM and 12:20 AM Central): today's high/low starts over
  c("TDW Ranch", "medium", "", { suffix: "past-midnight", keychain: RANCH_KEY, files: RANCH_PICK, now: "2026-12-04T05:50:30Z", runs: 2, gapMin: 30 }),
  c("TDW Ranch", "medium", "", { suffix: "before-midnight", keychain: RANCH_KEY, files: RANCH_PICK, now: "2026-12-04T05:10:30Z", runs: 2, gapMin: 30 }),
  // Owner, 19 Dec 2026: an age over an hour reads "1h 5m" (was "1h5")
  c("TDW Ranch", "medium", "", { suffix: "age-65min", keychain: RANCH_KEY, files: RANCH_PICK, world: { wl: { ageMin: 65 } } }),
  c("TDW Ranch", "small", "", { suffix: "offline-nothing-saved", keychain: RANCH_KEY, files: RANCH_PICK, world: { offline: true } }),
  c("TDW Ranch", "medium", "", { suffix: "key-refused", keychain: RANCH_KEY, files: RANCH_PICK, world: { wl: { status: 401 } } }),
  c("TDW Ranch", "medium", "", { suffix: "rate-limited", keychain: RANCH_KEY, files: RANCH_PICK, world: { wl: { status: 429 } } }),
  c("TDW Ranch", "small", "", { suffix: "no-key" }),
  c("TDW Ranch", "small", "", { suffix: "no-station-picked", keychain: RANCH_KEY }),
  c("TDW Ranch", "small", "Nowhere", { keychain: RANCH_KEY }),
  // First setup in the app (owner, 13 Dec 2026): 40 s pasting the key and secret, 10 s picking the
  // station. The key is checked and saved, the station saved; the run budget doesn't apply in the app
  c("TDW Ranch", "medium", "", { suffix: "app-first-setup", app: true, alerts: [
    { pick: 0, fields: ["test-key", "test-secret"], thinkS: 40 }, { pick: 0, thinkS: 10 }, { pick: -1 }] }),
  // A refused key in setup: "Not saved", with WeatherLink's reason, and nothing kept
  c("TDW Ranch", "medium", "", { suffix: "app-key-refused", app: true, world: { wl: { status: 401 } }, alerts: [
    { pick: 0, fields: ["wrong", "wrong"], thinkS: 40 }, { pick: 0 }] }),
];
