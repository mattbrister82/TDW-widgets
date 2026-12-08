# How the scripts are built

The six widget scripts in `scripts/` are **generated**. Their first line says so. Edit the files in
`src/`, then run the build from the repository root:

```
node src/build.mjs            # writes scripts/
node src/build.mjs --check    # changes nothing; fails if scripts/ differs from what src/ builds
node --test tests/unit/*.test.mjs   # unit tests of the shared code
node tests/run.mjs            # runs every test case and compares with tests/snapshots/
```

Then bump `version` in `manifest.json`. `Airport Directory.js` and `Update TDW Widgets.js` are not
generated; edit them directly in `scripts/`.

## Where the code lives

| File | What it is | Used by |
| --- | --- | --- |
| `src/core/airport.js` | Airport and Parameter code: NEAREST, backups, airport records, Airport Directory data | Runway, TAF, Large, Perf; NOTAM (a trimmed part) |
| `src/core/wind-range.js` | METAR variable wind range and its worst case (included inside `core/airport.js`) | Runway, TAF, Large, Perf |
| `src/core/wind.js` | Runway wind components (cautious rounding), wind checks, variable-range checks, runway ranking | Runway, Large |
| `src/core/density-altitude.js` | Density altitude (station pressure, virtual temperature) | Runway, Large |
| `src/core/net.js` | aviationweather.gov requests: User-Agent, HTTP 204 (no data), 429 (rate limit), errors, timeouts (included inside `core/weather-data.js`) | TAF, Large, Route |
| `src/core/weather-data.js` | METAR and TAF downloads, saved TAFs, backups, METAR interpretation (category, sky, incomplete reports) | TAF, Large, Route |
| `src/core/weather.js` | Visibility, ceiling and category rules; TAF groups (FM, BECMG, TEMPO, PROB), gaps, timeline, gusts, wind shear, hazards and warnings | TAF, Large, Route |
| `src/core/weather-text.js` | Ceiling, visibility, wind and time text; day/night icon | TAF, Large, Route |
| `src/widgets/runway.js` | TDW Runway | also supplies Large's runway functions and grid |
| `src/widgets/taf.js` | TDW TAF | also supplies the METAR/TAF code in Large and Route |
| `src/widgets/large.js` | TDW Large's own code, plus the parts it takes from TAF and Runway | |
| `src/widgets/perf.js` | TDW Perf (POH tables and performance code included) | |
| `src/widgets/route.js` | TDW Route's own code, plus the parts it takes from TAF | |
| `src/widgets/route-airport-legacy.js` | An older copy of the airport code that Route still uses. Temporary: replaced by `core/airport.js` in Stage 5 | Route |
| `src/widgets/notam.js` | TDW NOTAM | |

A widget file is plain JavaScript plus `//@include` and `//@drop` lines that say which code goes
where; `src/build.mjs` explains them. The build refuses to finish if a top-level name is declared
twice.

Core files sit exactly where their code sat in the widgets, so moving code into `src/core/` changes
no generated script. Small helpers (`num`, `readJson`, `writeJson`, `distNm`, `shortId`) are still
inside `core/airport.js`; they move when a stage is allowed to reorder code. So does `tafStart`, which the TAF warnings use but
which still sits in TDW TAF's display code.

## Rules

- Never edit a generated script in `scripts/` by hand: the next build overwrites it, and
  `--check` (run by GitHub on every push) reports it.
- A change in `src/core/` or in `src/widgets/taf.js` / `runway.js` can change several widgets.
  Run `node tests/run.mjs` and explain every snapshot difference before committing.
