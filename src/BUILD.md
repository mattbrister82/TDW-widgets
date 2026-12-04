# How the scripts are built

- `airport-block.js` — shared airport/Parameter code. It appears verbatim in TDW Runway, TDW TAF,
  TDW Perf and TDW NOTAM, between `// ---------- Airport (the widget's Parameter field) ----------` and
  `// ---------- Settings ----------`. After editing it, replace that section in each script.
- **TDW Perf** = its header comment + `airport-block.js` + `perf-body.js`.
- **TDW NOTAM** = `notam-header.js` + `airport-block.js` (minus the weather/wind/elevation parts it doesn't use) + `notam-body.js`. Built by `build_notam.py`.
- **TDW Large** = built by `build_large.py` from TDW TAF (data, parsing, warnings, helpers),
  TDW Runway (runway functions, grid) and `large-tail.js`. Run it in a folder holding all of
  those files (named as in `scripts/`); it writes `TDW Large.js`.
- **TDW TAF**, **TDW Runway**, **Airport Directory** and **Update TDW Widgets** are edited directly.

After changing scripts, bump `version` in `manifest.json`.
