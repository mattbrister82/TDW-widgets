# TDW Route: official icing (CIP/FIP) and turbulence (GTG) guidance: feasibility

Researched 9 Dec 2026 for the TDW Route accuracy review (section 12). Nothing here is
implemented: this is for the owner's decision. No API endpoints are assumed beyond what the
sources below document.

## What the widget does now
- Icing: a model heuristic (Open-Meteo cloud ≥ 60% at −16 to 0 °C), a rough rule labeled "Model icing
  est. … (not CIP/FIP)". It can't establish that there is no icing; where cloud or temperature
  is missing, icing is now "unknown" (counted and shown), never "none".
- Turbulence: only official advisories (G-AIRMET TANGO, SIGMETs, CWAs) and PIREPs; no GTG.
- Neither is equivalent to the official CIP/FIP or GTG guidance.

## CIP / FIP (Current and Forecast Icing Product)
- Format and distribution: GRIB2 grids. NWS service change notices give NOMADS directories
  (e.g. `nomads.ncep.noaa.gov/pub/data/nccf/com/cip/prod`, file `cip.tHHz.3km.grib2`, 60 levels
  every 500 ft from 500 to 30,000 ft, icing severity GRIB2 parameter 37, code table 4.228: SCN 26-87),
  the NWS tgftp server, and NOAAPort. The 3 km FIP (IFI v2.0) comes from the new DAFS system on
  NOMADS (SCN 25-80).
- Update frequency: CIP hourly analysis; FIP hourly forecasts (DAFS: out to 18 h).
- Coverage: CONUS (and Alaska for IFI v2.0).
- Licensing: NWS operational data on NOMADS/tgftp is public US Government data.
- AviationWeather.gov shows CIP/FIP as images; its data API (OpenAPI v3.12, as fetched) lists no
  icing-grid endpoint.

## GTG (Graphical Turbulence Guidance) and GTG Nowcast
- Format: GRIB2 (EDR). GTG v4.0 3 km on NOMADS via DAFS: CONUS, hourly F000–F018, about
  155 MB per forecast hour and 2.7 GB per cycle (SCN 25-80). 13 km GTG on the SBN/NOAAPort and
  tgftp (`DS.gtggb`).
- GTG Nowcast (GTGN): every 15 min, EDR every 1,000 ft to 50,000 ft, 3 km GRIB2 on NOMADS
  (`nccf/com/gtgn/prod`). Note: SCN 26-46 announcing its implementation was later issued as
  "RESCINDED"; the NWS news item says it's on aviationweather.gov and NOMADS. Status to confirm.
- NCAR's GTGN "semi-operational" feed needs a license (RAL); the NOMADS operational data doesn't.
- GTG is a supplement to AIRMETs/SIGMETs, not a substitute (NWS notices).

## Feasibility on the iPhone/iPad (Scriptable)
- No documented JSON or point-query API for CIP/FIP or GTG was found; only GRIB2 files (and
  WIFS, which needs an approved account and is for WAFS data).
- Scriptable has no GRIB2 decoder. A JavaScript decoder for GRIB2 with complex packing and
  bitmaps would have to be written and tested; whole-CONUS files (tens to hundreds of MB) are far
  beyond a widget's ~30 s run and memory limits.
- NOMADS "grib filter" sub-setting (by area, level, variable) might cut the size; whether it is
  offered for the cip/dafs/gtgn directories wasn't verified.
- Conclusion: **not feasible directly in the widget**.

## A possible route (owner's decision; not started)
A scheduled GitHub Actions job (like the FAA airport data job) could fetch the hourly GRIB2,
reduce it to a small JSON (e.g. severity by 2,000 ft layer on a coarse grid, a few hundred KB), and
publish it with the release files. The widget would then read that JSON like its other sources,
labeled with the run time, and fall back to the current heuristic (labeled) when it's missing or
older than 2 h. Costs: a new data dependency on the repository's job running every hour, GRIB2
decoding in Node (e.g. eccodes or wgrib2 in the job), storage and bandwidth, and its own
validation and tests. It would still be guidance, not an icing or turbulence clearance.

## Aircraft
The owner's SR22T configuration for flight into known icing (Ice Protection System) is not
recorded. The AFM permits flight into known icing only for serials with IPS (Section 2, Kinds of
Operation), and Section 5's ice-accumulation tables are separate from the normal tables the
widget uses. TDW Route assumes no icing approval and uses ice-free performance only.

## Sources
- NWS SCN 26-87, Upgrade Current Icing Product: https://www.weather.gov/media/notification/pdf_2026/scb26-87_Upgrade_Current_Icing_Product.pdf
- NWS SCN 25-80, DAFS (FIP and GTG v4.0): https://www.weather.gov/media/notification/pdf_2025/scn25-80_DAFS.pdf and update https://www.weather.gov/media/notification/pdf_2026/scn25-80_Update_DAFS_AAB.pdf
- NWS SCN 26-46 GTGN (and its rescinded update): https://www.weather.gov/media/notification/pdf_2026/scn26-46_gtgn_implementation.pdf
- NWS news, GTGN: https://weather.gov/news/260803-gtgn
- NCAR RAL GTGN data access: https://ral.ucar.edu/projects/graphical-turbulence-guidance-nowcast-gtgn
- AviationWeather.gov data API: https://aviationweather.gov/data/api/swagger.yaml
- WIFS: https://www.aviationweather.gov/wifs/users_guide
