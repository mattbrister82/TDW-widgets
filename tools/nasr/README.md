# FAA airport data job (NASR)

Stages 1 and 2 of `docs/airport-data-faa-proposal.md`. Runs on GitHub
(`.github/workflows/nasr-airports.yml`) every Thursday and on demand (Actions → "FAA airport data
(NASR)" → Run workflow, optionally with a cycle date and "publish"). Never runs on the phone.

1. `cycle.mjs` works out the 28-day cycle in effect (cycles are 28 days apart from 26 Nov 2026; the
   FAA's data takes effect at 0901Z on the cycle date) and
   the FAA download for it: `https://nfdc.faa.gov/webContent/28DaySub/extra/<dd_Mon_yyyy>_APT_CSV.zip`.
2. The job downloads and unzips it, and records the download's SHA-256.
3. `convert.mjs` reads `APT_BASE.csv`, `APT_RWY.csv`, `APT_RWY_END.csv` and `APT_RMK.csv`, checks them and writes
   `nasr-airports.json` (format `tdw-nasr-1`: the FAA values as given, blanks as null) with
   `report.json` and `report.md`. A runway the FAA's remarks call closed indefinitely ("RWY 16/34 CLSD
   INDEFLY") is left out; one whose condition (`COND`) is FAILED is kept with its surface counted as
   unknown, never paved (owner, 14 Dec 2026). Both are listed in the report. `APT_RMK.csv`'s column
   names (`SITE_NO`, `SITE_TYPE_CODE`, `REMARK`) were not yet seen in a real file: if one is missing
   the job stops and the report lists the headers found.
4. `schema3.mjs` applies the owner's rules (conflicts: the shorter distance, and then no distance
   longer than the runway (TODA and ASDA included); no declared distances:
   AIM 4-3-6; blank displaced threshold: none; compass-named runways only with a real heading) and
   writes `airport-data.json` (schema 3, described in the file) and `airport-data-manifest.json`
   (cycle, counts, size, SHA-256). It refuses a set 5% smaller than the last published one, or an
   older cycle.
5. Everything is kept as a job artifact for 35 days, and the report is in the job summary.
6. **Publishing:** only a run started by hand with "publish" on, from main, after every check
   passed. It checks the manifest against the file again, and that the job's cycle, the
   manifest's, the set's and the FAA effective date in it are one cycle, then creates the GitHub release
   `airport-data-<cycle>` (not marked "latest", so it never stands in for anything else) with
   `airport-data.json`, the manifest and `report.json`. A run with "publish" on for a cycle that's already published stops at once, in red, and
   names the next cycle (a blank date box means the cycle in effect today, not the next one).
   Scheduled runs never publish.

What convert.mjs checks: every required column present (the report lists every header found);
no truncated or damaged file; one effective date, which is the cycle asked for; no facility (SITE_NO + SITE_TYPE_CODE) or airport
twice; runways and ends that point at nothing (over 0.5% refuses the data); counts over minimums
(11,500 open airports, 13,300 runways, 26,500 ends: about 90% of the first real run's 12,742 /
14,766 / 29,532). Values are range-checked; conflicts are recorded and kept as given (differences
of 5 ft or less listed apart as rounding). The built-in airports (TDW, F21, H81, APA) are compared
with the data in every report.

Local run (no network here): `node tools/nasr/convert.mjs <unzipped folder> <out>` then
`node tools/nasr/schema3.mjs <out>/nasr-airports.json <out> [--previous <manifest.json>]`.
Tests: `tests/unit/nasr.test.mjs` (synthetic data).

The phone side (stage 3): Airport Directory finds the newest `airport-data-<cycle>` release already
in effect (from 0901Z on its date), checks the set against its manifest (bytes, SHA-256, counts,
cycle; tag, manifest, set and effective date agree) and merges it with OurAirports
(`src/core/airport-faa.js`).
