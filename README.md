# TDW Widgets

[Scriptable](https://scriptable.app) widgets for iPhone and iPad, made for flying an SR22T out of
Tradewind (KTDW), Amarillo, and usable at other US airports. They're supplemental awareness and
preliminary planning tools, **not a weather briefing, not a substitute for the POH, and not
approval to fly**.

## The widgets

| Script | What it shows | Sizes | Refresh asked for |
|---|---|---|---|
| **TDW Runway** | Headwind and crosswind for each runway end from the latest METAR, best wind alignment highlighted, density altitude | small, medium | 10 min |
| **TDW TAF** | Flight category now (METAR, else TAF), TAF timeline, warnings (thunderstorms, freezing precipitation, snow, wind shear, worse TEMPO/PROB, strong gusts) | small, medium | 30 min |
| **TDW Large** | Runway, TAF and conditions in one view, with density altitude, altimeter and temperature/dewpoint | large | 10 min |
| **TDW Perf** | SR22T takeoff and landing distances on every runway end from the POH tables, with a 1.25 safety factor, against the runway available | small, medium, large | 15 min |
| **TDW Route** | Weather along a route: cross-section with terrain, your estimated profile, model clouds and icing estimate, freezing level, G-AIRMETs, SIGMETs, CWAs, PIREPs, winds aloft; TAF strip and METAR/LAMP/GFS MOS/NWS rows; time en route and fuel | large | 30 min |
| **TDW NOTAM** | Priority NOTAMs (closures, lighting, fuel, navaid, weather-station and radio outages, procedures) and TFRs within 50 nm | small, medium, large | 30 min |
| **TDW Ranch** | A Davis Instruments weather station through WeatherLink: temperature, feels-like, humidity, dew point, wind and gusts, rain, pressure and trend, solar and UV. A private station, not a METAR. Setup: run it in the app once, paste your WeatherLink v2 API Key and Secret (weatherlink.com/account, "Generate v2 Key"; kept in Scriptable's Keychain on that device) and pick the station; Parameter: another station's name or ID | small, medium, large | 10 min |
| **Airport Directory** | Not a widget: run it in the app to save offline airport data (FAA NASR, a new cycle every 28 days, published by this repo's GitHub job, plus OurAirports for airports the FAA data lacks) in the "Airport Data" iCloud folder. Rerun after each FAA cycle takes effect (0901Z on its date; a cycle published early is not used before then, and the alert says when the next one starts). Downloads are checked completely before anything is saved, and the previous data is kept, so a failed or interrupted update never leaves the widgets without data | | |
| **Update TDW Widgets** | Not a widget: installs the latest approved release of all of the above, checked before anything is replaced, with "Undo last update" | | |

iOS decides when a widget actually refreshes; the times above are requests.

## Installing and updating

First time: in Scriptable, create a script named **Update TDW Widgets**, paste in its code **from
the newest approved release** and run it (▶︎). It installs every script of that release.
1. Open the [list of tags](https://github.com/mattbrister82/TDW-widgets/tags) and tap the newest
   one named `scripts-…` (for example `scripts-2026-12-12-111`). Only an approved release gets
   such a tag; it is made automatically when the owner merges a release.
2. In that tag, open `scripts/Update TDW Widgets.js`, tap **Raw**, and copy all of it.

Don't copy the updater from the `main` branch: `main` can hold changes that aren't released yet.

To update: run **Update TDW Widgets** again. It shows the version and what changed. Every script of
the release comes from one approved commit and is checked against the release's list of sizes and
SHA-256 hashes before anything is replaced; if a download fails, a script is still arriving from
iCloud, or another update is running, nothing is changed. Each script keeps its icon and color.
The scripts that were installed are kept, so **Undo last update** (shown after an update) puts them
back and removes any script the update added; running the updater again reinstalls the newest
release. If an update or undo is interrupted, the next run finishes or undoes it first; when
something couldn't be put back, the alert says which scripts. If its own record is damaged, it keeps
your saved previous version and installs the newest release in full. Only TDW's scripts are ever touched.
With iCloud on for Scriptable, your other devices get the scripts too, after a few minutes; until
iCloud catches up they can show a mix, which the next run there repairs. Widgets pick up new code
at their next refresh.

Then add a Scriptable widget to the Home Screen, choose the script, and (optionally) type a
Parameter. Run **Airport Directory** once: the widgets look airports up there first (offline), and TDW NOTAM's
NEAREST uses it to find the nearest airport.

## Parameters

Blank = Tradewind (KTDW, weather backup KAMA).

**TDW Runway, TAF, Large and Perf**
- An airport code: `AMA`, `KLBB`, `F21` (a 3-letter US code gets a K added, or its own ICAO code where that differs: `OME` is PAOM, `HNL` is PHNL). Outside the US, use the 4-letter code (`EGLL`, not `LHR`).
- A second code is the weather backup: `HHF AMA`. Without one, an airport with no weather of its
  own uses the nearest reporting airport within 60 nm (separately for METAR and TAF).
- `NEAREST` (or `NEAR`, `HERE`): the nearest airport reporting a current METAR (TDW within 3 nm).
- A field elevation: `2102FT`.
- TDW Perf also takes a weight in pounds (`3200`; blank = 3,600 lb, shown as assumed), `WET` (wet
  grass corrections; paved runways keep dry numbers, flagged), `NOAC` (A/C off for takeoff), `ROLL`
  (judge takeoff on ground roll instead of over 50 ft, except where an obstacle is recorded; the 50 ft
  distance still keeps a runway from green at 70% and shows red over 100%),
  `NIGHT` (night runway limits recorded for an airport) and `FLAP50` (landing flaps 50% instead of
  100%: used for the comparison and colors, the other setting shown for reference).

These four accept each other's options, so one Parameter can be shared between them.

**TDW Route**: `FROM [up to 4 waypoint airports] TO ALTITUDE [departure]`, e.g. `T82 MTJ 14000`,
`TDW CDS SNL 9500`, `TDW SAF FL150 +2H`, `TDW LBB 9500 7:30PM`. Altitude 1,000–25,000 ft (12,000
if left out, shown as assumed); departure `+2H`, `+90M` or a clock time, up to 36 h ahead. Add `IFR`
(e.g. `TDW SNL 9000 IFR`) to check the altitude against the IFR rule instead of VFR. Options:
`55%`, `65%` or `85%` cruise power (75% if left out); `FUEL80` = usable gallons at engine start (1–92;
without it the fuel line compares with full tanks and says so); `RES60` = your reserve in minutes at
the chosen power (45 if left out). The same option twice with different values is refused, as are
two altitudes or departure times, IFR with VFR, 13PM-style times, a clock time the daylight-saving
change skips, plain altitudes of 18,000 and above (use a flight level, e.g. `FL190`) and flight levels
off the 500 ft steps. Clock times are the phone's time zone. Run in the app, it asks for the route.

Cruising altitude for the direction of flight, by magnetic course per leg (000–179 eastbound,
180–359 westbound), shown only when the altitude doesn't fit or the course is too close to call:
VFR (14 CFR 91.159, above 3,000 ft AGL) odd thousands + 500 eastbound, even + 500 westbound, and no
VFR at 18,000 and above; IFR (91.179, uncontrolled airspace; ATC assigns in controlled) odd
thousands eastbound, even westbound, flight levels from 18,000. Variation comes from the airport
records; where none is known, a course within 20° of 000/180 isn't judged. The "Wind only"
comparison tries altitudes that fit the rule when the direction is clear.

**TDW NOTAM**: an airport code, or `NEAREST` = the nearest airport in your Airport Directory data.

## Data sources

- aviationweather.gov: METARs, TAFs, airport records, G-AIRMETs, SIGMETs, CWAs, PIREPs
- Open-Meteo: weather model (clouds, temperatures, winds by level) and 90 m terrain elevation
- Iowa Environmental Mesonet: LAMP and GFS MOS
- api.weather.gov: sky cover from the NWS forecast grid
- FAA NOTAM Search (notams.aim.faa.gov) and tfr.faa.gov: NOTAMs and TFRs
- FAA NASR airport data (via Airport Directory, from this repo's GitHub releases, checked by SHA-256):
  runways, declared distances, displaced thresholds and magnetic variation; advisory, not a
  navigation database
- OurAirports (via Airport Directory): offline airport data, not FAA-verified (advisory only; it never
  replaces official airport information or NOTAMs). A code that two airports share is reported, not
  guessed: use the ICAO or FAA code. A few airports (TDW, F21, H81, APA) have records in the code,
  each with the date and source it was last checked against

## Limitations

- **Not a briefing.** The widgets summarize some products; they don't include everything a
  briefing does, and a source can be unavailable, late or wrong. Each widget says when it uses
  backup, cached, incomplete or estimated data; read those labels.
- VFR doesn't mean safe; no hazard shown doesn't mean none exists; best wind alignment doesn't mean
  the runway is open or suitable (check NOTAMs).
- Backup weather comes from another airport and is an estimate for yours.
- TDW Perf follows the SR22T AFM tables (P/N 44767-001 Rev 1) with stated corrections and assumptions;
  it doesn't establish that a takeoff or landing is safe. Green means only that the factored distance
  fits the runway distance used, under those assumptions. It covers normal, ice-free operation only;
  weights between 2,900 and 3,600 lb are an estimate; backup and cached weather, a report over an hour old, and
  one with rain or snow (the distances stay those for a dry runway) are never green; the
  50 ft figure isn't obstacle clearance. The way corrections are combined is a planning estimate, not
  a method from Cirrus. Ground roll and the 50 ft takeoff are both compared with TORA, and both
  must fit (a longer TODA is shown but never counted); landing is compared with LDA. With ROLL in the
  Parameter, a runway that also fits the 50 ft distance comes first; with none, the one shown says
  "ground roll only". Where no
  declared distances are published (all built-in airports, as checked December 2026) TORA = TODA =
  runway length and LDA = length less any displaced threshold. Declared distances that are
  inconsistent (TODA shorter than TORA) or invalid are rejected and named, never adjusted. A distance
  that can't be worked out (not a finite, positive number) is a calculation error, never a fit and
  never the suggested runway. Over 3,600 lb, a field above 10,000 ft or below −40 °C (AFM limitations) it shows no
  numbers. Confirm with the AFM.
- TDW Route: icing from the model is a rough estimate (cloud at 0 to −16 °C), not the FAA icing
  forecast (CIP/FIP); where the model has no cloud or temperature, icing is "unknown", never "none";
  turbulence comes only from advisories and PIREPs (no GTG; see
  `docs/route-icing-turbulence-feasibility.md`); model values are checked, interpolated between
  forecast hours and model points, never taken from levels under the terrain, and marked when
  partial or estimated; advisory records or altitudes that can't be read are counted under "Not
  checked"; without a model temperature the terrain check has no cold correction, and says so;
  terrain is sampled along the
  centerline with no obstacles; climb, cruise (75% default, A/C on, Enhanced Vision) and fuel come
  from the SR22T AFM Section 5 tables (manufacturer data marked not FAA approved; the cruise table is
  for 3,400 lb; gray "may not be achievable" cells and temperatures outside the table are flagged),
  flown as one time-stepped profile with the model's winds and temperatures; the descent is a
  planning estimate; the reserve is your personal one, not a check of 14 CFR 91.151/91.167 (alternate
  and conditions aren't known); the altitude comparison gives each altitude its own full profile but
  uses model winds and the AFM speeds only; terrain is the highest of the route line and 2 nm each
side (the actual spacing said when a long route spreads the samples), never an obstacle or
minimum-altitude check; oxygen (14 CFR 91.211) uses the cabin pressure altitude with exact times. Under the chart, lines compete for about 8 rows:
  AFM limits, fuel, terrain and no-ETE warnings come first; what doesn't fit is counted. Full write-up:
  `docs/route-upgrade-report.md`.
- TDW NOTAM uses the FAA NOTAM Search website, which has no official app interface: if it changes,
  the widget says NOTAMs are unavailable. TFRs without a mapped area can't be placed.
- iOS controls refresh timing, and a widget run is limited to about 30 seconds, so a slow
  connection can leave a widget with partial or saved data (labeled).

### TFR geometry limitation

TDW NOTAM checks recognized FAA TFR geometry and identifies missing, malformed or unfamiliar area structures where detectable.

A response from which every trace of geometry has been removed may be structurally indistinguishable from a legitimate FAA notice published without map geometry.

Nationwide and distant-state notices classified as intentionally unmapped remain subject to the owner’s existing display policy. Their classification does not independently establish geographic non-applicability.

A green indication means no matching restrictions were found using the available interpreted data. It does not establish that the airspace is clear or that an official briefing is unnecessary.

## For developers

- Edit `src/core/` (shared code) and `src/widgets/` (one template per widget). Every script in
  `scripts/`, and `release.json`, is generated by `node src/build.mjs` and must not be edited by
  hand. See `src/BUILD.md`.
- Checks, also run by GitHub on every pull request and on main:
  ```
  node src/build.mjs --check
  node --test tests/unit/*.test.mjs
  node tests/run.mjs
  ```
  See `tests/README.md`.
- Workflow, versions (`manifest.json`, `YYYY-MM-DD #N`), release tags (`scripts-YYYY-MM-DD-N`),
  `release.json`, releases and rollback:
  `docs/DEVELOPMENT.md`. Standing instructions for Claude Code: `CLAUDE.md`.
