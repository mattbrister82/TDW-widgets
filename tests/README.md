# Tests

Offline tests for the TDW widgets. They need only Node.js (version 18 or later); nothing is
installed and nothing goes over the network.

```
node --test tests/unit/*.test.mjs   # unit tests of src/core (wind, density altitude, METAR/TAF, requests, report times, airport lookups, NOTAM)
node tests/run.mjs                  # all cases, compared with tests/snapshots/
node tests/run.mjs route            # only cases whose name contains "route"
node tests/run.mjs --ref main       # run the scripts from another commit against the same snapshots
node tests/run.mjs --update         # save the current output as the snapshots (review the diff first)
```

## How it works

- `cases.mjs` lists the cases: widget, size, Parameter, clock time and weather options.
- `harness/run-one.mjs` runs one widget script in a stand-in for Scriptable. It records the
  widget it builds (each text with its font and color, stacks, spacers, refresh time) and every
  drawing call (summarized as a count and a fingerprint, plus the drawn text).
- `harness/world.mjs` answers every request the widgets make with made-up weather computed from
  the clock: METARs, TAFs (with TEMPO, PROB30, FM, wind shear and BECMG groups), airport records,
  terrain, model winds and clouds, G-AIRMETs, PIREPs, LAMP/MOS, NWS sky cover, NOTAMs and TFRs
  (`fixtures/notam-tdw.json`). None of it is real weather.
- `snapshots/` holds the expected output of each case. A difference shows exactly which line
  changed; whether it's intended or a regression has to be decided by reading it.

## Limits

These tests can't check how a widget looks on a phone (layout, fonts, text cut off), memory
limits, iCloud, location services, or real network timing and failures. Those need a check in
Scriptable on the phone.
