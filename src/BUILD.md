# How the scripts are built

All eight scripts in `scripts/` (six widgets, Airport Directory and Update TDW Widgets) are **generated**. Their first line says so. Edit the files in
`src/`, then run the build from the repository root:

```
node src/build.mjs            # writes scripts/
node src/build.mjs --check    # changes nothing; fails if scripts/ differs from what src/ builds
node --test tests/unit/*.test.mjs   # unit tests of the shared code
node tests/run.mjs            # runs every test case and compares with tests/snapshots/
```

For a release, bump `version` in `manifest.json` (with the owner's approval) and build again: the build
also writes `release.json` (each script's size and SHA-256), which `--check` compares. What is built
(`WIDGETS` in `src/build.mjs`) and what is released (`scripts` in `manifest.json`) must agree; a
script built on purpose but not released is listed in `NOT_RELEASED` in `src/build.mjs` with its
reason (none today). Nothing is written unless every script and `release.json` check out. Every script is
generated: `Airport Directory.js` from `src/widgets/directory.js`, `Update TDW Widgets.js` from
`src/widgets/updater.js` (both since December 2026).

## Where the code lives

| File | What it is | Used by |
| --- | --- | --- |
| `src/core/airport.js` | Two includes: `core/airport-lookup.js`, then `core/airport-site.js` | Runway, TAF, Large, Perf, Route |
| `src/core/airport-codes.js` | Which airport a code names, its short form, and whether a record or station is that airport's: the only rules about a leading K | Runway, TAF, Large, Perf, Route, NOTAM, Airport Directory, `tools/nasr` |
| `src/core/airport-lookup.js` | Parameter (airport codes, NEAREST), report ages (`usableAge`), the aviationweather.gov User-Agent (`AWC_AGENT`), the NEAREST search helpers (`stationsNear`, `airportIndex`, `setStation`), built-in records (`KNOWN_AIRPORTS`), Airport Directory lookups (`loadOffline`), `readJson`/`writeJson`/`distNm`/`shortId` | Runway, TAF, Large, Perf, Route (through `core/airport.js`); NOTAM (on its own) |
| `src/core/airport-site.js` | The current airport (`SITE`), an entered field elevation (`elevOverrideFt`), runways, field elevation and backups for the weather widgets: `resolveNearest`, `loadSite`, `applyRecord`, `runwaysFrom`, `fillBackup`, `useMetarElevation` | Runway, TAF, Large, Perf, Route |
| `src/core/airport-data.js` | Airport Directory data: layout and record formats, `num`, surface classification, the reader that picks the current, previous or schema 1 data (included inside `core/airport-lookup.js`). Schemas read: 2 (OurAirports) and 3 (FAA NASR merged with OurAirports: FAA runway records add declared distances and their source), plus the older schema 1 files as a fallback (`AIRPORT_DATA_SCHEMAS`) | Runway, TAF, Large, Perf, Route, NOTAM, Airport Directory |
| `src/core/airport-import.js` | Airport Directory importer: strict CSV reading, download and record validation, collisions, headings (pure functions) | Airport Directory |
| `src/core/airport-faa.js` | FAA set on the phone: the release in effect, the set checked against its manifest and tag, the merge with OurAirports | Airport Directory |
| `src/core/sha256.js` | SHA-256 and UTF-8 byte count (Scriptable has no crypto; included inside `core/airport-data.js`, which checks every airport data file read) | Every script but TDW Ranch |
| `src/core/wind-range.js` | METAR variable wind range and its worst case (included inside `core/airport-site.js`) | Runway, TAF, Large, Perf, Route |
| `src/core/atmosphere.js` | Standard atmosphere: ISA temperature, pressure altitude from the altimeter, cold-temperature true altitude | Route |
| `src/core/flight-profile.js` | Time-stepped climb, cruise and descent (aircraft-neutral; the SR22T numbers stay in `route.js`), the descent floor over terrain | Route |
| `src/core/areas.js` | Advisory areas (SIGMET, CWA, G-AIRMET): coords, GeoJSON and WKT shapes, point and segment tests | Route |
| `src/core/wind.js` | Runway wind components (cautious rounding), wind checks, variable-range checks, runway ranking | Runway, Large |
| `src/core/density-altitude.js` | Density altitude (station pressure, virtual temperature) | Runway, Large, Perf |
| `src/core/net.js` | aviationweather.gov requests: User-Agent, HTTP 204 (no data), 429 (rate limit), errors, timeouts; one request for an airport and its backup (`awcStations`); fresh copies shared between widgets on the device ("TDW Shared Weather", under 5 min) (included inside `core/weather-data.js`; Perf and Runway include it directly) | Runway, TAF, Large, Route, Perf |
| `src/core/timing.js` | Run-time log: one line per run in Scriptable's log with each step's time | Runway, TAF, Large, Perf, Route, NOTAM |
| `src/core/weather-data.js` | METAR and TAF downloads, saved TAFs, backups, METAR interpretation (category, sky, incomplete reports) | TAF, Large, Route |
| `src/core/weather.js` | Visibility, ceiling and category rules; TAF groups (FM, BECMG, TEMPO, PROB), when a TAF starts (`tafStart`), gaps, timeline, gusts, wind shear, hazards and warnings | TAF, Large, Route |
| `src/core/weather-text.js` | Ceiling, visibility, wind and time text; day/night icon | TAF, Large, Route |
| `src/core/taf-colors.js` | Flight-category colors and icons, timeline row colors | TAF, Large, Route |
| `src/core/taf-display.js` | TAF timeline rows, warning lines, METAR age, issued line | TAF, Large, Route |
| `src/core/runway-colors.js` | Runway widget colors | Runway, Large |
| `src/core/obs-date.js` | A METAR's report time; the note for a newer incomplete report (`newerText`) | Runway, Large |
| `src/core/run-budget.js` | `remainingS`: seconds left in the run's budget (the widget sets `RUN_BUDGET_S` and `T_START` first) | Runway, TAF, Large, Perf, Route, NOTAM |
| `src/core/with-timeout.js` | `withTimeout`: stop waiting for a step after a number of seconds | Runway, TAF, Large, Perf, Route, NOTAM |
| `src/core/age-text.js` | `ageShort`: a short age, "12m", "1h 5m" (included by `core/taf-display.js` too) | Runway, TAF, Large, Perf, Route, Ranch |
| `src/core/runway-display.js` | Runway grid and rows (best runway, caution color) | Runway, Large |
| `src/widgets/runway.js` | TDW Runway | |
| `src/widgets/taf.js` | TDW TAF | |
| `src/widgets/taf/settings.js` | TDW TAF's settings | TAF |
| `src/widgets/large.js` | TDW Large's own code; everything shared comes from `src/core/` | |
| `src/widgets/perf.js` | TDW Perf's widget drawing and run. Its other parts are in `src/widgets/perf/`, each included where it was cut out | |
| `src/widgets/perf/settings.js` | Planning choices, Parameter and weight | Perf |
| `src/widgets/perf/afm-tables.js` | SR22T AFM performance tables | Perf |
| `src/widgets/perf/runway.js` | Runway details | Perf |
| `src/widgets/perf/weather.js` | The METAR (download, saved copy, checks), pressure and density altitude | Perf |
| `src/widgets/perf/performance.js` | Takeoff and landing performance from the tables | Perf |
| `src/widgets/route.js` | TDW Route's header and run; everything shared comes from `src/core/`. Its other parts are in `src/widgets/route/`, each included where it was cut out (the built script is unchanged by the split) | |
| `src/widgets/route/settings.js` | Settings and colors | Route |
| `src/widgets/route/ask.js` | Asks for the route when run in the Scriptable app | Route |
| `src/widgets/route/setup.js` | Parameter, time budget, route geometry, airports | Route |
| `src/widgets/route/profile.js` | Aircraft profile: climb, cruise, fuel, oxygen | Route |
| `src/widgets/route/load.js` | Downloads (saved copies, model, terrain, advisories, METAR/TAF, PIREP) and the LAMP/MOS/NWS guidance | Route |
| `src/widgets/route/evaluate.js` | Model values at a point, hazards along the route, the surface strip | Route |
| `src/widgets/route/draw.js` | The chart and the text lines, the footer | Route |
| `src/widgets/notam.js` | TDW NOTAM's widget drawing and run. Its other parts are in `src/widgets/notam/` | |
| `src/widgets/notam/settings.js` | Settings | NOTAM |
| `src/widgets/notam/notams.js` | NOTAMs from FAA NOTAM Search | NOTAM |
| `src/widgets/notam/tfr.js` | TFRs (tfr.faa.gov) | NOTAM |
| `src/widgets/notam/text.js` | Ordering and text | NOTAM |
| `src/widgets/notam/nearest.js` | NEAREST: location, nearest airport, fallbacks | NOTAM |
| `src/widgets/notam/position.js` | The airport's position (for TFR distances) | NOTAM |
| `src/widgets/notam/status.js` | Source status lines | NOTAM |
| `src/widgets/directory.js` | Airport Directory: downloads and message | |
| `src/widgets/directory/install.js` | Airport Directory's update lock and versioned install | Airport Directory |
| `src/widgets/updater.js` | Update TDW Widgets: the approved release, checks, backup, journal, undo | |

A widget file is plain JavaScript plus `//@include` and `//@drop` lines that say which code goes
where; `src/build.mjs` explains them. The build refuses to finish if a top-level name is declared
twice.

**Unused shared code is left out** (December 2026). After the includes are expanded, the build
removes each top-level function, const or one-line let that came from `src/core/` and is named
nowhere else in that script (repeated, so code used only by removed code goes too). A widget's own
files are never trimmed: unused code there is deleted in `src/`. Only blocks whose end is certain
are removed (`pruneUnused` in `src/build.mjs`), and the result is checked like any script. So
`scripts/TDW Route.js` doesn't carry the TAF widget's drawing code, for example. Unit tests load
the source files, so they still cover all the shared code.

Core files sit exactly where their code sat in the widgets, so moving code into `src/core/` changes
no generated script. Small helpers (`readJson`, `writeJson`, `distNm`) are inside
`core/airport-lookup.js`, `shortId` in `core/airport-codes.js`; `num` moved to `core/airport-data.js` (December 2026). The airport code
was split in December 2026 so TDW NOTAM includes only the lookup it needs (no strip list): the
weather widgets got the same code reordered (lookup first, then site), with no other change.

## Rules

- Never edit a generated script in `scripts/` by hand: the next build overwrites it, and
  `--check` (run by GitHub on every pull request and on main) reports it.
- The build stops with a clear error, writing nothing at all, when a step can't be done
  exactly: a marker ("from", "replace", "strip", "drop") not found exactly once, a missing file, an
  include loop, a name declared twice, a leftover directive, or a generated script that doesn't
  parse as JavaScript, or when `WIDGETS` and `manifest.json` disagree. `--check` also builds each widget twice (must be identical) and compares
  `release.json` with the scripts and `manifest.json`. The full list is at the
  top of `src/build.mjs`; the build's own tests are `tests/unit/build.test.mjs`.
- A change in `src/core/` can change several widgets.
  Run `node tests/run.mjs` and explain every snapshot difference before committing.
