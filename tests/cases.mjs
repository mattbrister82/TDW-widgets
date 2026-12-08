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
const NOW = "2026-12-04T02:00:30Z";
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
  c("TDW Route", "large", "TDW SNL 10500"), c("TDW Route", "large", "TDW APA 10500"), c("TDW Route", "large", "TDW CDS SNL 9500"),
  c("TDW NOTAM", "medium", ""), c("TDW NOTAM", "large", ""),
];
