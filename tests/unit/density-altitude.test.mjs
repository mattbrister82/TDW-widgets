// Density altitude (src/core/density-altitude.js), checked two independent ways:
// 1. The standard atmosphere itself: at standard pressure and temperature for the field's
//    elevation, density altitude equals that elevation (the definition of density altitude).
// 2. The National Weather Service's published formula (weather.gov/media/epz/wxcalc/densityAltitude.pdf):
//      e  = 6.11 × 10^(7.5 Td / (237.3 + Td))              vapor pressure, mb
//      Tv = T / (1 − (e / P) × (1 − 0.622))                 virtual temperature, K (then °R)
//      DA = 145366 × (1 − (17.326 × P_inHg / Tv_R)^0.235)   feet
//    The widget uses the standard-atmosphere constants (145442.16, 0.234969, 6.1078), which are
//    slightly different from the NWS's rounded ones, and rounds to 10 ft: the two must agree within
//    30 ft across the range tested. Both use the same station pressure (from the altimeter setting
//    and field elevation), since the NWS formula starts from station pressure.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore } from "./load-core.mjs";

const C = loadCore(["core/airport.js", "core/density-altitude.js"], ["densityAltitude"]);
const DA = (elevFt, m) => { C.setSite({ elevFt }); return C.densityAltitude(m); };
const stationMb = (alt, elevFt) => alt * Math.pow((288 - 0.0065 * elevFt * 0.3048) / 288, 5.2561);
const nws = (tC, dC, pMb) => {
  const e = dC === null ? 0 : 6.11 * 10 ** ((7.5 * dC) / (237.3 + dC));
  const TvR = ((tC + 273.15) / (1 - (e / pMb) * (1 - 0.622))) * 9 / 5;
  return 145366 * (1 - ((17.326 * (pMb / 33.8639)) / TvR) ** 0.235);
};

test("standard day at sea level: 0 ft", () => {
  assert.equal(DA(0, { temp: 15, altim: 1013.25 }), 0);
});
test("standard day at 5,000 ft (5.1 °C, 1013.25 hPa): 5,000 ft", () => {
  assert.ok(Math.abs(DA(5000, { temp: 15 - 1.98 * 5, altim: 1013.25 }) - 5000) <= 10);
});
test("agrees with the NWS formula within 30 ft (elevations 0-8,000 ft, -20 to 45 °C, humid and dry)", () => {
  let worst = 0;
  for (const el of [0, 1000, 3649, 5885, 8000]) for (const t of [-20, 0, 15, 30, 45])
    for (const spread of [null, 0, 10, 25]) for (const alt of [990, 1013.25, 1035]) {
      const d = spread === null ? null : t - spread;
      const got = DA(el, { temp: t, dewp: d, altim: alt });
      assert.notEqual(got, null, `no value for ${el} ft ${t} °C`);
      worst = Math.max(worst, Math.abs(got - nws(t, d, stationMb(alt, el))));
    }
  assert.ok(worst <= 30, `largest difference ${worst.toFixed(0)} ft`);
});
test("hotter and more humid both raise density altitude", () => {
  const base = DA(3649, { temp: 20, dewp: 0, altim: 1013 });
  assert.ok(DA(3649, { temp: 35, dewp: 0, altim: 1013 }) > base);
  assert.ok(DA(3649, { temp: 20, dewp: 18, altim: 1013 }) > base);
});
test("missing or impossible inputs give no value, never a guess", () => {
  assert.equal(DA(3649, { temp: 20, altim: 30.12 }), null);           // inHg given: not guessed
  assert.equal(DA(3649, { temp: null, altim: 1013 }), null);
  assert.equal(DA(3649, { temp: 20, dewp: 25, altim: 1013 }), null);  // dewpoint above temperature
  assert.equal(DA(3649, { temp: 20, dewp: "x", altim: 1013 }), null); // dewpoint unreadable
  assert.equal(DA(null, { temp: 20, altim: 1013 }), null);            // no field elevation
});
test("no dewpoint: dry air used (lower bound), still a value", () => {
  assert.ok(DA(3649, { temp: 20, altim: 1013 }) < DA(3649, { temp: 20, dewp: 15, altim: 1013 }));
});
