# TDW Widgets: standing instructions

Scriptable (iOS) aviation widgets: TDW Runway, TAF, Large, Perf, Route, NOTAM, plus the Airport
Directory and Update TDW Widgets scripts. Supplemental awareness and planning tools for an SR22T
pilot at Tradewind (KTDW), never a briefing. The owner uses an iPhone and iPad (no Mac) and
approves every merge and release. The reasoning behind these rules is in `docs/DEVELOPMENT.md`.

## Architecture
- Edit only `src/core/` (shared code) and `src/widgets/` (one template per widget). Everything in
  `scripts/` is generated (Airport Directory from `src/widgets/directory.js`, Update TDW Widgets from
  `src/widgets/updater.js`), and so is `release.json`: never edit them by hand.
- Shared behaviour belongs in `src/core/`. Don't copy shared code into a widget; a widget keeps its
  own version only for a documented reason (see "Intentional differences" in `docs/DEVELOPMENT.md`).
- Keep SR22T performance math (POH tables, corrections, limitations) in TDW Perf's own files
  (`src/widgets/perf.js` and `src/widgets/perf/`),
  separate from general aviation math. Don't change POH data or aircraft assumptions without an
  independent source, documented in the change.
- Each script must run on its own in Scriptable: no runtime downloads of code, no shared runtime state
  between widgets, no new network dependencies without a reason.
- No major architectural rewrite without the owner's approval.
- `tools/nasr/` (the FAA airport data job, run on GitHub by `.github/workflows/nasr-airports.yml`) is
  Node code for GitHub only, never part of a script; it reuses `src/core/` rules through the build.

## Preserve unless asked
Visual design and layouts (all sizes), colors, icons, features, parameters, KTDW default, NEAREST,
automatic and manual backups (METAR and TAF separately), Airport Directory, refresh intervals, run
time budgets, offline behaviour, caches where practical, source labels, warnings, manifest format,
install URLs and the Update TDW Widgets process. No unrequested cosmetic changes.

## Every change
1. Read the current source; find the root cause; decide shared vs widget; list affected widgets.
2. Make the smallest reliable fix, with a test for it where practical.
3. Run, in order, and report the real results:
   `node src/build.mjs`, `node src/build.mjs --check`, `node --test tests/unit/*.test.mjs`, `node tests/run.mjs`
4. Explain every snapshot difference. Never update a snapshot or change a test to hide a defect.
5. Report briefly: what changed and why, files, widgets affected, tests and results, snapshot
   differences, what wasn't tested or verified, and what needs approval. For shared-code changes,
   behaviour changes or releases, give the full detail (see `docs/DEVELOPMENT.md`).
If these commands change, update this file and `tests/README.md`.

## Testing honesty
Keep separate: unit tests, simulated Scriptable runs (`tests/harness`), snapshot comparison, real
device runs, live API checks, and independent aviation verification. None stands in for another.
Only the owner can run on a device; say so when it hasn't happened. Never claim FAA, POH, API or
airport verification that wasn't done, and never invent weather data or test results.

## Aviation safety
Missing or invalid data never becomes a favourable result (never VFR, calm, green or "no hazards").
Keep observed vs forecast, primary vs backup, live vs cached, complete vs incomplete, official vs
model estimate, verified vs approximate, and missing vs favourable visibly distinct. Never imply that
VFR is safe, no reported hazard means none, best wind alignment means a usable runway, sampled
terrain means obstacle clearance, calculated performance means suitability, or the widget is a briefing.

## Network and run reliability
Keep run time budgets and time to render; validate responses; tell "no data" (HTTP 204) from
failure; handle 429; send the aviationweather.gov User-Agent (`AWC_AGENT`); keep sources that
succeeded; clear timeout timers; late answers never change a finished widget or overwrite newer
caches; check cache identity, schema, age and validity; label stale or partial data. A timed-out
wait doesn't cancel the request: never say it does.

## Git and releases
- Substantial changes go on a branch with a pull request (open it with
  `gh api repos/mattbrister82/TDW-widgets/pulls -f title=... -f head=<branch> -f base=main -f body=...`);
  the owner merges on GitHub after approval. Small fixes only with the owner's go-ahead.
  Focused commits with clear messages.
- Bump `manifest.json`'s version only when a generated script's output changes, all checks pass
  and the owner approves the release. Never publish without approval. The build then rewrites
  `release.json` (each script's size and SHA-256); after the owner merges, the "Release tag" job
  tags that commit `scripts-YYYY-MM-DD-N`, and Update TDW Widgets installs only from such a tag.
  Never create, move or delete a `scripts-*` tag by hand.
- Never force-push to or delete `main` or `backup/pre-core`. Rollback steps: `docs/DEVELOPMENT.md`.
- After a release, refresh the scriptable/*.js docs in the claude.ai project if one is attached.

## New widgets
Reuse `src/core/`, add new shared parts there, add a template, a `WIDGETS` entry in
`src/build.mjs`, the manifest entry, test cases and snapshots, and README documentation.
