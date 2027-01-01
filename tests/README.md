# Tests

Offline tests for the TDW widgets. They need only Node.js (version 18 or later); nothing is
installed and nothing goes over the network.

```
node --test tests/unit/*.test.mjs   # unit tests: src/core, Perf's METAR request, NOTAM, the build, this runner
node tests/run.mjs                  # all cases, compared with tests/snapshots/
node tests/run.mjs route            # only cases whose name contains "route"
node tests/run.mjs --ref main       # run the scripts from another commit against the same snapshots
node tests/run.mjs --update         # save the current output as the snapshots (review the diff first)
```

A case that fails to run (the harness exits with an error or is stopped after 60 s, the output
isn't a complete record, the widget script crashes, or no widget is set) fails the run and is
never saved as a snapshot, even with `--update`. A filter that matches no case is an error. The
exit code is 1 whenever a case fails or differs, so GitHub marks the check failed.

```
```

## How it works

- `unit/load-core.mjs` loads source code for unit tests as whole files (`"core/areas.js"`,
  `"widgets/route/load.js"`). Code a test needs lives in its own file: shared code in `src/core/`,
  a widget's parts in `src/widgets/<widget>/`. A fourth argument (`stubs`) replaces functions the
  loaded files define (e.g. a download) after loading. Slices cut by text markers (`{ file, from,
  to }`) still work but none are used: they break when a heading is renamed. The simulated runs and snapshots below still cover the built scripts.
- `cases.mjs` lists the cases: widget, size, Parameter, clock time and weather options.
  Each run uses one time zone for everything (a case's `tz`, America/Chicago by default): the
  script's own local-time code ("today", midnight, weekday names) and the displayed times.
- `harness/run-one.mjs` runs one widget script in a stand-in for Scriptable. It records the
  widget it builds (each text with its font and color, stacks, spacers, refresh time) and every
  drawing call (summarized as a count and a fingerprint, plus the drawn text).
  `TDW_TEST_DRAWINGS=<file>` also writes every drawing call of the last drawing there (tests of where things are drawn).
- `harness/world.mjs` answers every request the widgets make with made-up weather computed from
  the clock: METARs, TAFs (with TEMPO, PROB30, FM, wind shear and BECMG groups), airport records,
  terrain, model winds and clouds, G-AIRMETs, PIREPs, LAMP/MOS, NWS sky cover, NOTAMs and TFRs
  (`fixtures/notam-tdw.json`). None of it is real weather. Case options can set the temperature at
  every station (`temp`) or add a newer report with no temperature (`newerIncomplete`).
- `unit/fixtures/afm-sr22t-tables.json`: the SR22T AFM performance tables, taken from the AFM
  (not from the widget), for `unit/perf-afm.test.mjs`; `unit/fixtures/afm-sr22t-climb-cruise.json`:
  the AFM cruise-climb and 75% cruise tables, for `unit/route-perf.test.mjs`.
- `unit/perf-eval.test.mjs`: TDW Perf's runway evaluation on synthetic runways (TORA/TODA/LDA,
  finite checks, fallback ranking, ROLL mode, FLAP50, TORA and TODA as separate requirements,
  inconsistent or invalid declared distances), with expected values worked from the AFM.
- `knownPatch` (a case option) gives a built-in airport test-only runways, e.g. KAPA with declared
  distances for the `perf-*-kapa-decl-*` cases. Those runways are made up, not airport data.
- `unit/large-run.test.mjs`: the whole built TDW Large: which report its density altitude line uses.
  `unit/ranch.test.mjs` also runs the built TDW Ranch offline with damaged saved readings.
- `unit/notam-tfr-run.test.mjs`: the whole built TDW NOTAM in all three sizes with no NOTAMs at all, so only
  the TFRs can hold back green: details missing, damaged, outdated, a saved list, one good and one failed.
  Areas with no outline use real FAA files, trimmed (`fixtures/notam-tfr-real.json`): notices published without
  a map, and a mapped one damaged in several ways.
- `unit/airport-data.test.mjs`: Airport Directory import (download checks, record validation,
  collisions, headings, surfaces, displaced thresholds), the reader (generations, partial iCloud
  sync, files changed after they were saved, a damaged pointer, schema 1, ambiguous codes) and the versioned install, on synthetic CSV and an
  in-memory file system. `unit/directory-run.test.mjs` runs the whole built Airport Directory script
  with stand-ins (synthetic downloads, a temporary folder): update, re-run, refused downloads, an FAA
  cycle published early (not used before 0901Z on its date), another update in progress.
- `unit/updater-run.test.mjs`: the whole built Update TDW Widgets against a fake GitHub (release tags,
  files by commit) and a temporary folder: first install, update keeping icons and a complete
  previous version, already up to date, a bad or missing download and a release that doesn't check
  out (nothing changed), a failed write (put back), an install cut short (finished, or undone),
  undo, a mixed set repaired, a script still arriving from iCloud, another update running, and the
  real `release.json` against the real scripts. Also: rollback and undo removing scripts the update
  added, the lock taken before recovery and renewed while working, another device taking over
  mid-install, an undo cut short and finished, the journal or lock still arriving from iCloud,
  put-back failures reported as such, and `release.json` with duplicate, unexpected or unsafe names. Audit Step 4 (UPDATE-001, UPDATE-002):
  damaged or missing records, the app closed at every single file step of an update and an undo (with
  half-written files), mixed sets, releases that leave out a script. `unit/build.test.mjs` checks `release.json` and the
  tag name.
- `files` (a case option) puts files in the simulated documents folder before a run, e.g. Airport
  Directory data in the schema 3, 2 or schema 1 layout for the `*-dir3` / `*-dir2` / `*-dir1` cases (made up).
- `snapshots/` holds the expected output of each case. A difference shows exactly which line
  changed; whether it's intended or a regression has to be decided by reading it.
- Service rules (`harness/run-one.mjs`, from `docs/DEVELOPMENT.md` "Service limits"): every
  aviationweather.gov and api.weather.gov request must carry the shared User-Agent (`AWC_AGENT`), a
  run makes at most 100 aviationweather.gov requests and at most 600 Open-Meteo calls (weighed as
  Open-Meteo counts them), and the simulated Mesonet answers HTTP 422 above 6 stations. A run that
  breaks a rule gets a "service rules broken" section in its output, so its snapshot can't match.

## Limits

These tests can't check how a widget looks on a phone (layout, fonts, text cut off), memory
limits, iCloud, location services, or real network timing and failures. Those need a check in
Scriptable on the phone.
