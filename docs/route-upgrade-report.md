# TDW Route accuracy upgrade: final report (Dec 2026)

ChatGPT's review of TDW Route (blob efebea82, rated 91/100) asked for a consistent, defensible SR22T
flight-planning and weather-awareness widget. It was done in four pull requests:
#34 flight model, fuel and power; #35 weather and hazards; #36 terrain, rules, airport data, input
and caches; #37 display priorities and this report. Before the four PRs, the code was at release #104 (813cc11).
TDW Route stays advisory only: not the AFM, not approved navigation data, not a briefing, NOTAMs,
ATC or the pilot's judgment.

## 1. Confirmed defects (fixed)
1. Top of climb and top of descent placed by still-air distance, wind applied only to time (#34).
2. The climb table read with MSL instead of pressure altitude (#34).
3. A step crossing a climb-table row used the lower row's rates (found and fixed while building #34).
4. Cruise speed missed the Enhanced Vision loss (owner: fitted; #34).
5. ETE, fuel and weather passing times came from different calculations (#34: one profile now).
6. SIGMET tops lost when given as `altitudeHi2` (Low1 24000 / Hi1 null / Hi2 37000) (#35).
7. Advisory altitude units guessed by size (≤ 600 = hundreds) (#35).
8. An earlier G-AIRMET snapshot's area carried into a later snapshot that had none (#35).
9. "FZL" bases took only the model's freezing level, not the G-AIRMET's own (#35).
10. Model values from the nearest point and nearest hour (up to 2 h away), unchecked, levels under the
    terrain usable as air; unknown temperatures shown as 0 °C (#35).
11. Model icing: missing data counted as none; points within 500 ft of terrain skipped (#35).
12. Unreadable SIGMETs, CWAs and G-AIRMETs silently skipped (#35).
13. Altitude candidates reused the first profile's hazard times and freezing levels; candidates
    through terrain on climb/descent not excluded (#35).
14. Terrain warnings suppressed within 3 nm of every airport, waypoints included (#36).
15. Oxygen judged on MSL altitude with rounded minutes (#36).
16. Magnetic course from the leg's start only (#36); the FAA directory variation unused.
17. Contradictory or impossible Parameters silently resolved (two altitudes, IFR+VFR, 13PM, DST gaps)
    (#36).
18. Recent saved copies labelled "live"; a slower run could overwrite a newer cache; late NWS answers
    could change a finished widget (#36).
19. Lower-priority lines could push critical warnings or the footer out of the widget (#37).

## 2. AFM references and independent verification
AFM P/N 44767-001 Rev 1 (the owner's PDF): Section 5 pages 5-38 to 5-42 (Original Issue, 01 Aug
2023, NOT FAA APPROVED); Section 2 (FAA APPROVED, Rev 1): maximum operating altitude FL250,
maximum airport elevation 10,000 ft. Fixture `tests/unit/fixtures/afm-sr22t-climb-cruise.json`
transcribed from the PDF (text layer, climb rows re-parsed separately: 26/26 match; 56 cruise rows;
gray cells from the rendered pages at 220 dpi, checked by eye). Every table value in the widget is
tested against it. Verified: 3,600 lb cruise climb, 120 KIAS, 30.5 inHg, +10%/10 °C, 1.5 gal start
and taxi; 3,400 lb cruise, 16.4 GPH at 75%, A/C −2 kt, EVS "up to 1 kt". Gray cells: ISA only 85%
at 2,000 ft; ISA+30 85/75/65% to 18,000 and 85/80/75% from 20,000 (55% never).
Worked baselines (hand-calculated from the AFM rows, all in the tests and all matching):

| Case | Expected | Widget |
|---|---|---|
| SL→12,000 ISA | 13.8 min, 4.2 gal, 30.6 nm | same |
| Same, ISA +10 | 15.18, 4.62, 33.66 | same |
| 40 kt headwind / tailwind | 13.8 min; 21.4 / 39.8 nm | same |
| 4,000→12,000 | 9.4, 2.9, 21.5 | same |
| 12,000 ISA 75% | 178 KTAS (176 A/C on), 16.4 GPH | 178/176 (175 with EVS) |

## 3. Calculation methodology
- `src/core/flight-profile.js` (aircraft-neutral): 15 s steps in climb and descent, 30 s in cruise.
  Climb rate, fuel flow and still-air speed from climb-table row differences, a step never crossing a
  row; hot-day factor per step from the temperature there (no cold credit); wind changes ground
  distance only. Descent (500 fpm, 170 KTAS, cruise fuel flow: planning estimates) worked backwards
  from the destination with winds; short routes peak where climb meets descent; infeasible routes
  refused. Weather times from bounded passes (≤ 5) until arrival settles (else "~").
- Pressure altitude = indicated + offset from the departure METAR's altimeter (`src/core/atmosphere.js`);
  flight levels are pressure altitudes; terrain compared with a cold-temperature true altitude.
- Fuel: taxi + climb + cruise + descent from the profile; `FUEL` = usable at start (else full tanks,
  said); personal reserve `RES` (45 min default) at the chosen power; no 91.151/91.167 compliance claim.
- Model weather: range-checked, levels above terrain only, linear in time and along the route;
  partial/estimated marked. Advisories: per-feed units, `src/core/areas.js` geometry (holes,
  MultiPolygons, WKT, 180°, segment crossings), validity at each passing time.
- Display: a priority budget of 8 rows; what doesn't fit is counted.

## 4. Assumptions and unresolved manufacturer questions
- Cruise table weight 3,400 lb (no weight correction published or made).
- The AFM climb distances imply ~5% less still-air speed than 120 KIAS converted to TAS (e.g. 125 vs
  131 kt at 5,000-6,000 ft): the AFM distances are used. Question for Cirrus: what airspeed/wind
  basis the distance column assumes.
- The ~50 fpm A/C climb note appears on the full-throttle pages only; not applied to the cruise-climb
  table (no Cirrus guidance). EVS loss taken as the full 1 kt.
- Descent: no AFM table; estimates labelled.
- Known-icing approval (IPS) not recorded: ice-free performance only.

## 5. Before and after (simulated runs, same made-up weather)
| Route | Before (#104) | After |
|---|---|---|
| TDW→SNL 10,500 | ETE 1:13, ~22 gal; "17,500 3 min faster" | ETE 1:14, ~23 gal; 17,500 saves 2.1 min (under 3): not shown |
| TDW→APA 10,500 | "1,700 ft BELOW terrain" | "2,900 ft BELOW" (corridor ±2 nm); candidates not compared (terrain) |
| TDW→SNL FL190 IFR 85% FUEL60 | (new options; no earlier case) | "~24 of 60 gal at 85% · lands ~36"; cabin >14,000 from 8:12 PM, 33 min |

## 6. Weather source and schema verification
aviationweather.gov wasn't reachable from the build workspace (network allowlist) and no browser was
available. Shapes were taken from recorded live answers (github.com/Fraser-Isbester/airspace,
Nov 2026, GeoJSON), Navigraph's published SDK types, and another project's documented API checks
(JSON `coords` with text lat/lon). Not verified: the G-AIRMET `fore=` parameter (OpenAPI lists `date`);
if ignored, coverage stops at the current snapshot and is said. CIP/FIP/GTG: see
`docs/route-icing-turbulence-feasibility.md`.

## 7. Automated test results (as run for #37)
`node src/build.mjs` ✓ · `node src/build.mjs --check` ✓ · `node --test tests/unit/*.test.mjs` 236 pass,
0 fail · `node tests/run.mjs` 78 of 78 match. 19 simulated Route cases (4 before).

## 8. Execution time and memory
Simulated runs (Node, made-up network): 159 ms before; 182 (#34), 193 (#35), 198–276 (#36/#37, the
extra elevation requests). Requests: elevation 3–7 (was 1–4); one model request with 16–32 points
(~1 MB at 32 points × 48 h). The 24 s run budget and 30-min refresh are unchanged. Real iPhone/iPad
time and memory not measured.

## 9. Files changed
`src/widgets/route.js`; new `src/core/flight-profile.js`, `src/core/atmosphere.js`, `src/core/areas.js`;
`src/core/airport-data.js` (FAA variation exposed); tests (`route-perf`, new `route-weather`,
fixture, cases, harness world, snapshots); README, `docs/DEVELOPMENT.md`, the feasibility note, this
report; generated `scripts/*` and `release.json`.

## 10. Branches and pull requests
`route/flight-model` #34, `route/weather-hazards` #35, `route/terrain-rules-input` #36,
`route/display-docs` #37. No release yet: publishing needs the owner's approval (manifest bump).

## 11. Remaining limitations
No obstacle data; terrain is a 90 m model sampled along a ±2 nm corridor (no minimum IFR or safe
altitude check). Icing is a model heuristic (no CIP/FIP); turbulence from advisories and PIREPs only
(no GTG). SIGMETs/CWAs only those in effect now. Live AWC schemas not fetched from here. Descent is an
estimate. The model's geopotential height is used as MSL. Airport elevations from the terrain model
are estimates (said).

## 12. Validation still required
- Owner: run on iPhone and iPad (readability of the 8-row budget and footer; run time; the new
  Parameter options and refusals; a real route with FUEL/RES).
- Independent aviation review of the AFM transcription and the methodology (a CFI or Cirrus
  training center), and a comparison with a flight-planning tool (e.g. ForeFlight) on a few routes.
- A live check of the AWC feeds (G-AIRMET `fore=`, SIGMET/CWA field shapes) from a device.
