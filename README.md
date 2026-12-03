# TDW Widgets

Scriptable widgets for flying out of Tradewind (KTDW), Amarillo, and other airports.

| Script | What it is |
|---|---|
| **TDW Runway** | Wind components by runway (small, medium) |
| **TDW TAF** | Flight category, TAF timeline and warnings (small, medium) |
| **TDW Large** | Runways, conditions and TAF in one large widget |
| **TDW Perf** | SR22T takeoff and landing distances from the POH tables |
| **Airport Directory** | Saves offline airport data (OurAirports) in the "Airport Data" folder for the widgets. Run in the app; rerun every few months |
| **Update TDW Widgets** | Installs the latest versions of all of the above |

## Updating

Open Scriptable and run **Update TDW Widgets** (tap ▶︎). It downloads the newest scripts from
this repository and saves them over the old ones, keeping each script's icon and color. With
iCloud on for Scriptable, your other devices get them too.

First time: create a new script in Scriptable named **Update TDW Widgets**, paste in
[`scripts/Update TDW Widgets.js`](scripts/Update%20TDW%20Widgets.js), and run it.

## Widget Parameter

Blank = Tradewind (KTDW, backup KAMA). Or an airport code (`AMA`, `F21`, `KAPA`), optionally
a backup code (`HRX AMA`), `NEAREST`, a field elevation (`2102FT`). TDW Perf also takes a weight
(`3200`) and `OBS` (judge takeoff over a 50 ft obstacle).

Advisory only: not a substitute for an official weather briefing or the POH.

## Layout

- `scripts/` — the scripts as installed in Scriptable
- `manifest.json` — the scripts the updater installs, and the version
- `src/` — shared pieces the scripts are built from (see `src/BUILD.md`)
