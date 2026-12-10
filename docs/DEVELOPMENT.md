# Developing the TDW widgets

The short rules are in `CLAUDE.md`. This file explains them and holds the details: how the code is
organised, how a change is checked and reported, how releases and rollbacks work, and where a
widget keeps its own version of shared code on purpose.

## How the code is organised

- `src/core/`: code shared by several widgets (airport and Parameter handling, METAR/TAF download
  and interpretation, wind components, density altitude, display helpers). `src/BUILD.md` lists
  each file and the widgets that use it.
- `src/widgets/`: one template per widget. A template is plain JavaScript plus `//@include` and
  `//@drop` lines that say where shared code goes.
- `src/build.mjs`: builds `scripts/<widget>.js` from the templates. Each generated script is
  complete on its own (Scriptable can't load shared files at run time), starts with a "Generated
  from" line, and must never be edited by hand. The build stops, writing nothing for that widget,
  when it can't do a step exactly (see the comment at the top of `src/build.mjs`), and it checks that
  every generated script parses.
- `scripts/Update TDW Widgets.js` is not generated: edit it in `scripts/` directly.
  `node src/build.mjs --check` parses it too. `scripts/Airport Directory.js` is generated from
  `src/widgets/directory.js` (December 2026), so it shares the data rules with the widgets.
- `manifest.json`: the scripts Update TDW Widgets installs, and the version shown.
- `tests/`: unit tests, the Scriptable stand-in, the cases and their snapshots (`tests/README.md`).
- `.github/workflows/check.yml`: runs the build check, unit tests and snapshots on every push.

A change in `src/core/` can change several widgets: `src/BUILD.md` says which, and the snapshots
show it.

## Checking a change

```
node src/build.mjs                  # regenerate scripts/
node src/build.mjs --check          # scripts/ matches src/, builds are identical, every script parses
node --test tests/unit/*.test.mjs   # unit tests (shared code, Perf's request, build, runner)
node tests/run.mjs                  # every case against its snapshot
```

All four must pass before a change is merged; GitHub runs the last three on every push. A
snapshot difference is reviewed line by line and either explained as intended or fixed.
`node tests/run.mjs --update` saves new snapshots only for runs that completed: a crash, timeout,
broken output or missing widget fails and is never saved.

### Kinds of testing (never claim one for another)
| Kind | What it shows | Who |
|---|---|---|
| Unit tests | a function gives the expected answer for made-up inputs | automatic |
| Simulated Scriptable runs | the whole script runs in a stand-in with made-up weather | automatic |
| Snapshot comparison | the widget's content didn't change unexpectedly | automatic |
| Device run | it really works and fits on the phone or iPad | the owner only |
| Live API check | a provider really answers as assumed | only when actually done, and said so |
| Aviation verification | a number matches an authoritative source (FAA, NWS, POH) | only when actually done, with the source |

## Reporting a change

Short form (small fixes): what changed and why, widgets affected, tests run and results,
anything not tested, anything needing approval.

Full form (changes to shared code, behaviour changes, releases):
1. Summary, and the reason for each correction
2. Source files modified, shared modules affected, widgets affected, generated scripts updated
3. Tests added or changed; tests actually run, with their results
4. Snapshot differences, each explained; build check result
5. Remaining limitations and unverified aviation assumptions
6. What needs the owner's approval; branch and commit

## Branches, releases and rollback

- Substantial work happens on a branch with a pull request (Claude opens it with
  `gh api repos/mattbrister82/TDW-widgets/pulls`; `gh pr create` doesn't work from its sessions).
  GitHub checks every push; the owner reviews the report and taps "Merge" on GitHub.
  Claude can't change repository settings or delete branches on GitHub from its sessions.
- A release is a commit that changes `manifest.json`'s version (`YYYY-MM-DD #N`). Bump it only when
  a generated script's output changes, every check passes and the owner approves. The phone gets it
  when Update TDW Widgets is run.
- `backup/pre-core` is the state before the shared-core restructure (version #83 plus the Large
  change 4b16ee5). Never delete or force-push it.

**Rolling back a bad release**
1. Find the release commit on GitHub (its message starts with "Version #N").
2. Revert it, and the change commit before it, with new commits (`git revert`), never by
   rewriting history. Then bump the version again (#N+1) so the phone sees a newer version.
3. Run Update TDW Widgets on the phone.

For an emergency without a computer: edit `const BRANCH = "main"` in Update TDW Widgets on the
phone to `"backup/pre-core"` and run it. That installs the scripts from before the restructure,
including that branch's own Update TDW Widgets, which points back at `main`.

## Recommended GitHub settings

Settings → Branches (or Rules → Rulesets) → add a rule for `main`:
- Require status checks to pass: "check" (the "Check widgets" workflow)
- Block force pushes; restrict deletions
- Optional: require a pull request before merging (every change, even a one-line fix, then waits
  for the owner to merge on GitHub)

A second rule for `backup/pre-core`: block force pushes, restrict deletions.

## Intentional differences: TDW Perf

TDW Perf keeps some of its own code on purpose. Reviewed December 2026:

| Perf function | Shared version | Why Perf keeps its own |
|---|---|---|
| `perfWindOk` | `windCheck` (core/wind.js) | Stricter: whole knots only, and a missing direction makes the report unusable. Performance needs a definite wind; the runway widgets can show "direction not reported" instead. |
| `windOn` | `components` (core/wind.js) | SR22T planning conventions: headwind credit from the sustained wind only, tailwind penalty from the worse of wind and gust, no headwind credit with a variable wind, unrounded values (rounded cautiously only when shown). It already uses the shared `windRange` and `rangeWorst`. |
| `pressureAltitude` | none | Only Perf needs pressure altitude (the POH tables use it). |
| `densityAltitude(m, elevFt)` | `densityAltitude(m)` (core/density-altitude.js) | Same NWS formula. Perf's is unrounded (shown rounded up), takes the elevation as a parameter, and relies on `perfInputsOk` for its range checks. It doesn't reject a dewpoint above the temperature, which the shared version does; that case gives a slightly higher (more cautious) density altitude. Switching to the shared one would change Perf's displayed number (rounding to 10 ft), so it's a behaviour change needing approval, not a cleanup. |
| `obsDate` | `obsDate` (core/obs-date.js) | Differs only for a report with no time (1970 vs "invalid"), which Perf never shows because such reports are rejected first. Could use the shared one with no visible change; low value. |
| `loadMetar` | `loadMetar` (core/weather-data.js) | Different selection: only reports with usable temperature, altimeter and wind count. Since Stage 4 it uses the shared `awcList`. |

The POH tables, interpolation, weight blending, slope, grass, wet, A/C and safety-factor
corrections, and the tailwind and crosswind limits are aircraft-specific and are not changed
without an independent source.

### SR22T performance data (checked December 2026)
- Source: Cirrus SR22T AFM P/N 44767-001, **Revision 1, 15 Jan 2025**. The performance pages used
  (5-21, 5-23, 5-61, 5-63) and the correction notes (5-20, 5-22, 5-60, 5-62) are the Original Issue,
  01 Aug 2023, unchanged in Rev 1. Limitations: 2-4 (tailwind 10 kt, Original Issue), 2-10 (max
  takeoff weight 3,600 lb), 2-16 (Rev 1: max airport elevation 10,000 ft MSL, min takeoff temperature
  −40 °C). 5-3: below the lowest chart temperature, use the lowest temperature shown.
- All 528 entries were compared with the AFM: no differences. `tests/unit/fixtures/afm-sr22t-tables.json`
  is a separate copy from the AFM; `tests/unit/perf-afm.test.mjs` compares the two and checks the
  corrections and the worked example (3,600 lb, 4,000 ft, 20 °C).
- Not available when checked: temporary revisions and Section 9 supplements. Check the aircraft's own.
- Widget choices, not AFM methods (documented in `perf.js`): straight-line interpolation between
  table rows, columns and the two takeoff weights (between weights: an estimate, never green); the SL
  row below sea level; the order corrections are combined in (penalties on the larger of table and
  wind-corrected roll, credits on the table roll, A/C increment scaled up with a tailwind); headwind
  plus slope credit capped at 20%; the 1.25 margin; the 21 kt crosswind planning threshold.
- Re-checked 8 Dec 2026 with a separate extraction (the PDF's `pdftotext -layout` text, parsed again,
  pages 5-21/5-23/5-61/5-63 by their printed folios): 528 of 528 match the fixture. Page 5-23 also
  checked against the rendered page image. The 2,900 lb takeoff table is much lower than 3,600 lb
  (ground roll about 36%, 50 ft about 41%); it is printed that way, and the widget only uses it for
  the in-between estimate, which is never green.

### Combined corrections: basis and limits
- The combination is a planning estimate, not a manufacturer-approved method.
- From the AFM: the tables (dry, level, paved, zero wind, A/C off for takeoff) and the separate
  correction notes (headwind/tailwind, slope, grass/wet, A/C on). The AFM gives each correction on
  its own and doesn't say how to combine them.
- Widget choices (documented above `corrected()` in `perf.js`): wind factor first; slope and grass as
  a share of ground roll added to roll and total; penalties use the larger of the table and
  wind-corrected roll, credits the table roll; A/C on adds +100 ft roll / +150 ft total, scaled up
  with a tailwind. Headwind and slope credits together can cut at most 20% (`MAX_CREDIT`) from the
  distance with every penalty and no credit. 20% is a planning guard, not an AFM figure: a 30 kt
  headwind plus 2% downhill would otherwise take 39% off, beyond anything the AFM validates. When
  the cap applies it is flagged ("credit capped"); it never makes a distance shorter.
- Not modelled (no AFM data): gust effects beyond the tailwind check, runway contamination, wet
  pavement (dry data, flagged), pilot technique, aircraft condition. The ×1.25 margin is the
  owner's planning margin.
- For Cirrus to confirm: the order the corrections combine in; whether the A/C increment applies
  before or after the wind factor; whether the A/C increment should be scaled with a tailwind.
- Runway distances: see `runwayEnds` in `perf.js`. TORA, TODA and LDA come from the record when it
  has them; otherwise TORA = TODA = length (AIM 4-3-6) and LDA from the displaced threshold. ASDA is
  not used (no accelerate-stop data in the AFM).
- Takeoff on the 50 ft basis: factored ground roll ≤ TORA and factored 50 ft distance ≤ TODA, each
  on its own. The takeoff percentage is the worse of the two (`limit` says which); fits, ranking,
  margins, colors and the "more margin" choice all use it. ROLL basis: ground roll vs TORA, with the
  50 ft distance still checked against TODA (never green at 70%, red over 100%).
- Declared distances are never repaired: TODA shorter than TORA, or a declared value missing from
  its pair, zero, negative, not finite or out of range, makes those ends invalid (`distErr`): no
  numbers, named in the footer and warnings, never ranked. No tora/toda at all is the normal case.

## Airport data (Airport Directory), December 2026

- Sources: the FAA's NASR airport data (converted by the GitHub job in `tools/nasr/` and published
  as a release `airport-data-<cycle>`; stage 3 of `docs/airport-data-faa-proposal.md`), and
  OurAirports (public domain, community-maintained, **not FAA-verified**) for airports the FAA data
  doesn't have. Neither is verified by these scripts: Airport Directory data keeps TDW Perf's
  numbers capped (orange at best). Built-in records (`KNOWN_AIRPORTS` in `core/airport.js`) are the
  only checked ones; each has its check date, source and FAA effective date.
- FAA set on the phone (`src/core/airport-faa.js`): newest release, manifest, then the set; its
  byte count, SHA-256, schema, cycle and counts checked (never an older cycle). Merge: FAA ids and
  ICAO aliases first; an OurAirports code only where the FAA data doesn't have it, or the FAA
  record when its K-code's FAA id lies within 2 nm. One source failing: the other is installed alone
  only when the data in use lacks the failed one (never a downgrade from FAA to OurAirports).
- Owner's rules (9 Dec 2026) as the widgets apply them: published declared distances used and
  labelled ("FAA published"); none published → runway length (AIM 4-3-6); a contradiction → the
  shorter distance and, stricter, nothing longer than the runway (TODA and ASDA included; X10),
  enforced on the phone too because the first published set predates it; a blank threshold is
  none; runway-number headings made true with the airport's variation (still approximate);
  compass-named runways compared only with a true heading, otherwise listed as not compared.
- Format and layout: the comment at the top of `src/core/airport-data.js` (schema 2 and 3: a generation
  folder per download, `current.json` naming the current and previous generation; schema 1 files
  at the top of "Airport Data" left in place for scripts not yet updated).
- Import rules (`src/core/airport-import.js`): both files from one source; HTTP status, columns,
  complete records, counts, relationships and a 10% drop limit checked before anything is written.
  Blank displaced thresholds are unknown (never 0); TDW Perf then names "LDA = length". Headings
  are published true, the reciprocal of one published end, the bearing between valid end
  coordinates, or the runway number (magnetic, approximate), never a mix within a pair. A code two
  airports share at the same rank is stored as ambiguous and never resolved by picking one.
  Rejections are counted and sampled in each generation's `manifest.json`.
- Install (`src/widgets/directory.js`): write the generation, read every file back, write its
  manifest, then switch `current.json`; keep the previous generation; remove only older ones.
- Reader (`loadOffline`, TDW NOTAM's NEAREST index): current generation, else the previous one when
  a file is missing, not yet synced by iCloud or damaged, else schema 1. A complete generation that
  lacks a code ends the search (an airport removed from newer data never comes back from older
  data). One lookup never mixes generations.
- Directory data never shows green in TDW Perf (unverified runway data).

### Built-in airport check, 8 December 2026 (FAA data effective 26 Nov 2026, via AirNav)
- KTDW, KAPA: checked against the FAA Chart Supplement and FAA record (see their comments).
- F21: position, elevation, variation, both runways (dimensions, surface, headings, 17/35 end
  elevations) and obstacles match; no displaced thresholds or declared distances published.
- H81: matches, except a conflict inside the FAA data: the RWY 17 displaced threshold field reads
  151 ft while the FAA remark reads "RWY 17 DSPLCD THR MKD AT 415 FT". 415 ft (landing 5,600 ft,
  the cautious value) is kept until the Chart Supplement settles it.
- KAMA (not a built-in record; used as backup weather and for distances): FAA lists declared
  distances equal to the runway lengths (4/22 13,502 ft, 13/31 7,901 ft).

## Adding a widget
1. Read `src/core/` and `src/BUILD.md`; reuse what fits.
2. Put genuinely new shared code in `src/core/`; keep widget-only code in the template.
3. Add the template, its `WIDGETS` entry in `src/build.mjs`, and the script in `manifest.json`.
4. Add cases to `tests/cases.mjs` (and weather to `tests/harness/world.mjs` if needed), snapshots,
   and unit tests for new calculations.
5. Use the same terms and source/uncertainty labels as the other widgets; update the README.
