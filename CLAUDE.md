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
  between widgets, no new network dependencies without a reason. One approved exception (owner,
  13 Dec 2026): fresh METAR/TAF copies in "TDW Shared Weather" (`core/net.js`), optional, used only
  for the same kind and station under 5 minutes old, and checked like a download.
- No major architectural rewrite without the owner's approval.
- `tools/nasr/` (the FAA airport data job, run on GitHub by `.github/workflows/nasr-airports.yml`) is
  Node code for GitHub only, never part of a script; it reuses `src/core/` rules through the build.

## Shareable widgets (owner, 13 Dec 2026)
The owner may share these widgets with friends and family: the whole set, or just one or two.
Every change must keep each widget usable that way. The test: does it still work for someone who
installs only this widget, at their own airport, flying their own aircraft?
- A widget installed alone works fully. Another TDW widget, Airport Directory or saved data from
  another widget may make it better (faster, more airports), never required; without it, the widget
  falls back as it does today and says so.
- Nothing new is tied to the owner: no new hard-coded airport, aircraft, person, account or device.
  The owner's choices (KTDW default, KNOWN_AIRPORTS, the SR22T G7 configuration) stay as defaults
  others can change. Put any new one in Settings or Parameter, clearly marked.
- A widget never shows another airport's or another aircraft's data as its own: anything shared or
  saved is checked for airport, time and source before use.
- Requests stay polite for many users: the AWC User-Agent, saved copies, no extra polling.
- Owner-specific today: blank Parameter = KTDW (AMA backup, TDW home base for NEAREST); the
  checked KNOWN_AIRPORTS; the owner's SR22T G7 (A/C, EVS) in Perf and Route; Update TDW Widgets
  installs every script in a release; the "TDW" names. Making these changeable is separate work,
  done only when the owner asks.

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
  merged only when the owner says so (see "Merging" below). Small fixes only with the owner's go-ahead.
  Focused commits with clear messages.
- Bump `manifest.json`'s version only when a generated script's output changes, all checks pass
  and the owner approves the release. Never publish without approval. The build then rewrites
  `release.json` (each script's size and SHA-256); once the release PR is merged, the "Release tag" job
  tags that commit `scripts-YYYY-MM-DD-N`, and Update TDW Widgets installs only from such a tag.
  Never create, move or delete a `scripts-*` tag by hand.
- Never force-push to or delete `main` or `backup/pre-core`. Rollback steps: `docs/DEVELOPMENT.md`.
- After a release, refresh the scriptable/*.js docs in the claude.ai project if one is attached.

## Working with the owner (owner, 16 Dec 2026)
- The owner works from an iPhone and iPad (no Mac) and reviews by screenshot. Write in plain words.
- Ask with tappable choices (multiple-choice buttons) whenever an answer is needed, the recommended
  option first. For a layout or wording change with real alternatives, show mockups of the options
  before building.
- Device checks: only the owner can run on a device. When a live service's behaviour is unknown,
  write a one-off Scriptable script that shows the raw answers (status, start of the reply) and ask
  for a screenshot; never guess a service's limits.
- New tests must fail on the old code (check with `git stash push -- src`, or `-- tools`).
- GitHub: use the REST API through `gh api` (`gh pr create`, `gh release list` and GraphQL may be
  blocked). Open PRs with
  `gh api repos/mattbrister82/TDW-widgets/pulls -f title=... -f head=<branch> -f base=main -F body=@/tmp/pr.md --jq .html_url`.
  Commits and PR bodies end with the session's attribution lines.
- Merging (owner, 17 Dec 2026): Claude merges, but only after the owner taps to approve that PR in
  the chat; never on Claude's own judgement, and an approval covers that one PR only. After opening
  a PR: send its link (as a markdown link and the bare URL), then ask with the choices "Merge it,
  release #N" / "Merge it, don't release yet" / "Not yet" (a release PR: "Merge it" / "Not yet").
  Before merging: confirm the PR is still open, its head is the commit that was checked, and the
  "Check widgets" run on that commit succeeded; then merge with
  `gh api -X PUT repos/mattbrister82/TDW-widgets/pulls/<n>/merge -f merge_method=merge -f sha=<head sha>`.
  If GitHub refuses (checks failing, ruleset, conflict), report why and don't work around it.
  The owner may still merge on GitHub; re-check the merge state before acting either way.
- A release: from up-to-date `main`, branch `release/N`, set `manifest.json` to `"YYYY-MM-DD #N"` (the
  next number), run the four checks, open the PR, and merge it once the owner approves. Then wait about a minute and
  confirm the `scripts-YYYY-MM-DD-N` tag is on the merge commit and the "Release tag" and "Check
  widgets" workflows succeeded; then refresh the changed `scriptable/*.js` project docs.
- Two open PRs both change `release.json`: after the first merges, merge `main` into the other branch,
  rebuild, re-run the checks and push (no force-push).
- One-off scripts and fixes made for a check are not committed; say when the owner can delete them.

## New widgets
Reuse `src/core/`, add new shared parts there, add a template, a `WIDGETS` entry in
`src/build.mjs`, the manifest entry, test cases and snapshots, and README documentation.
