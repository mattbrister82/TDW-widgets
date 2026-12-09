# FAA airport data job (NASR)

Stage 1 of `docs/airport-data-faa-proposal.md`. Runs on GitHub (`.github/workflows/nasr-airports.yml`),
every Thursday and on demand (Actions → "FAA airport data (NASR)" → Run workflow, optionally with a
cycle date). Never runs on the phone.

1. `cycle.mjs` works out the 28-day cycle in effect (cycles are 28 days apart from 26 Nov 2026) and
   the FAA download for it: `https://nfdc.faa.gov/webContent/28DaySub/extra/<dd_Mon_yyyy>_APT_CSV.zip`.
2. The job downloads and unzips it, and records the download's SHA-256.
3. `convert.mjs` reads `APT_BASE.csv`, `APT_RWY.csv` and `APT_RWY_END.csv`, checks them and writes
   `nasr-airports.json` (format `tdw-nasr-1`, described in the file) with `report.json` and
   `report.md`. The report is also shown in the job summary.
4. The output folder is kept as a job artifact for 35 days. Nothing is published and nothing in
   the repository changes.

What it checks: every required column present (the report lists every header found, which is how
the column names, taken from public copies of the FAA tables, get verified); no truncated or
damaged file; one effective date; no airport twice; runways and ends that point at nothing (over
0.5% refuses the data); counts over minimums (11,500 open airports, 13,300 runways, 26,500
ends: about 90% of the first real run's 12,742 / 14,766 / 29,532). Values are range-checked; blanks stay null
(never 0 or the runway length); conflicts (LDA longer than the runway, TODA shorter than TORA, ...)
are recorded and kept as given. The built-in airports (TDW, F21, H81, APA) are compared with the
data in every report.

Local run (no network here): `node tools/nasr/convert.mjs <unzipped folder> <output folder>`.
Tests: `tests/unit/nasr.test.mjs` (synthetic data).
