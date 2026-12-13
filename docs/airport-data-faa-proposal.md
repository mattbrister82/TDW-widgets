# Proposal: FAA NASR as the primary source for US airport data

> **Historical record (completed).** Approved and built in December 2026; kept for its reasoning and
> the owner's rules. Current guidance: `docs/DEVELOPMENT.md` ("Airport data") and `tools/nasr/README.md`.

Status: **approved 9 Dec 2026; all three stages built and released (#101, 9 Dec 2026; first set:
cycle 2026-11-26).** Follow-ups (pull request after #101): a cycle is used only from 0901Z on its
date; tag, manifest, set and FAA effective date must name the same cycle (phone and GitHub job).
- Stage 1 (`tools/nasr/convert.mjs`, `.github/workflows/nasr-airports.yml`): download, check and
  convert the FAA files. First real runs 9 Dec 2026 (cycle 2026-11-26): every expected column
  present; 12,742 open airports, 14,766 runways, 29,532 ends; TDW, F21, APA agree with the built-in
  records, H81 differs only on the known rwy 17 threshold (151 vs 415 ft).
- Stage 2 (`tools/nasr/schema3.mjs`): the schema 3 set with the owner's rules (below), published
  as a GitHub release `airport-data-<cycle>` only on a hand-started run with "publish" on.
- Stage 3 (the phone: Airport Directory downloads the set; the widgets read schema 3): built, with
  the owner's stricter conflict rule (9 Dec 2026): when an end's FAA figures contradict each other,
  no distance is longer than the runway (TODA and ASDA too). Applied in `tools/nasr/schema3.mjs` and
  in the phone reader (`faaDeclared` in `src/core/airport-data.js`).

## Rules decided by the owner (9 Dec 2026)
1. The FAA data contradicting itself (TORA longer than the runway, LDA longer than the runway less
   the displaced threshold, TODA shorter than TORA): the shorter distance is used, marked "fix".
2. Declared distances not published: TORA = TODA = ASDA = the runway length, LDA = the length less
   any displaced threshold, as FAA InFO 26004 states from AIM 4-3-6. Marked "len" (the widgets will
   say the distances come from the runway length).
3. A blank displaced threshold is none: in the first real data only 7 of 29,532 ends gave 0.
4. Runways named by compass direction (N/S, E/W, NE/SW, NW/SE: 584 in the first data) are kept
   with the FAA true heading or the end positions; with neither, without a heading (never in a wind
   comparison). Water lanes (18W/36W) and other names stay out.
5. Published by the GitHub job as release files; Airport Directory (stage 3) downloads them and
   keeps OurAirports as the fallback.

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

## Decision needed (decided 9 Dec 2026: built, US only; see Status above)
- Approve building this (in stages: Action and validation first, then schema 3, then the phone
  side), or stay on OurAirports with today's validation.
- Countries: US only (NASR is US only), with OurAirports for any others in `COUNTRIES`.
