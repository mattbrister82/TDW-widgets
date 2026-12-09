# Proposal: FAA NASR as the primary source for US airport data

Status: **approved 9 Dec 2026; stage 1 built** (the GitHub job and its checks: `tools/nasr/`,
`.github/workflows/nasr-airports.yml`). Stage 1 downloads, checks and converts the FAA files and
keeps the result as a job artifact with a report; nothing is published for the phone yet. Stages 2
(schema 3 and publishing) and 3 (the phone side) wait until the first real runs have been looked at.
Written December 2026 after the Airport Directory reliability work (schema 2, versioned install).

## Why
OurAirports (today's source) is community-maintained and not FAA-verified. It has no declared
distances (TORA, TODA, ASDA, LDA), often leaves displaced thresholds blank (now treated as unknown,
so TDW Perf names "LDA = length"), and its heading and surface data vary in quality. The FAA's
National Airspace System Resource (NASR) data is the authoritative US record behind the Chart
Supplement.

## What the FAA publishes (checked 8 Dec 2026)
- The 28-day NASR subscription page (e.g. faa.gov/air_traffic/flight_info/aeronav/aero_data/
  NASR_Subscription/2026-12-24) links three ZIP downloads on nfdc.faa.gov: the full subscription,
  all CSV files with a README, and one CSV group per subject, including "Airports and Other Landing
  Facilities (APT)" (`24_Dec_2026_APT_CSV.zip`). A "Legacy TXT to CSV Mapping Document" and the
  legacy fixed-width layouts are also published. File sizes aren't shown on the page.
- **Not yet verified (must be before building):** the exact CSV file names inside the APT ZIP and
  their columns. In particular, whether runway-end records carry declared distances, displaced
  thresholds, true headings, end elevations and coordinates as separate fields. The README in the
  ZIP is the document to check; no field is assumed here.
- ADIP (adip.faa.gov) and the Chart Supplement PDFs are human-readable; neither is proposed as a
  machine source.

## The constraint
Scriptable can't open ZIP files, and the FAA serves NASR only as ZIPs. The phone can't use NASR
directly.

## Proposed approach
1. **A scheduled GitHub Action in this repository** (every 28 days, on the cycle date, plus manual
   runs): downloads the APT CSV ZIP, unzips it, validates it with the same rules as the Airport
   Directory importer (columns, complete records, counts, relationships, no big drops), merges with
   OurAirports (FAA preferred where both have a value; conflicts recorded in the manifest, never
   silently dropped; OurAirports kept for airports the FAA data lacks and for non-US countries) and
   writes schema 3 shards plus a manifest with the NASR effective date.
2. **Published as release files** in the repository (not in `scripts/`), with a checksum.
3. **Airport Directory on the phone** downloads that one prebuilt set (instead of the two
   OurAirports CSVs), checks the checksum, manifest and counts, and installs it with today's
   versioned install. OurAirports stays as the fallback source if the prebuilt set is unavailable.
4. **Schema 3** adds, per runway end: TORA, TODA, ASDA, LDA (each marked published / derived from
   length and displaced threshold / unknown), displaced threshold (published / unknown), the
   heading reference, and the NASR effective date. Readers keep reading schemas 1 and 2.

## Sizes and downloads (estimates, to be measured)
- Phone download: about the size of today's saved data (measured on the device by Airport
  Directory's "MB" message), instead of today's two whole-world CSVs. Likely smaller than today.
- Stored on iCloud: two generations plus the schema 1 files, as today.
- The Action downloads the APT ZIP every cycle (size not published; to be measured on first run).

## Compatibility
- Widgets: unchanged code paths for schema 1 and 2; schema 3 adds fields they would use (TDW Perf:
  declared distances, published displaced thresholds).
- New dependency: GitHub release files as a data host, and a scheduled Action with network access
  to nfdc.faa.gov. The repository owner's GitHub account runs it.
- Claude can't reach nfdc.faa.gov from its sessions (blocked), so the first real download and the
  field mapping would be checked in the Action's own run log, not here.

## Decision needed
- Approve building this (in stages: Action and validation first, then schema 3, then the phone
  side), or stay on OurAirports with today's validation.
- Countries: US only (NASR is US only), with OurAirports for any others in `COUNTRIES`.
