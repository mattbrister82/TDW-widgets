// Density altitude in feet (nearest 10), or null when an input is missing or out of range.
// Follows the NWS density-altitude formulas: station pressure estimated from the altimeter
// setting and field elevation (standard-atmosphere approximation, not a measured pressure),
// virtual temperature from the dewpoint, then the standard-atmosphere altitude with that
// density. The feed gives the altimeter in hPa (no unit guessing: anything outside
// 850-1100 hPa is rejected). Dewpoint missing: no humidity correction; present but
// impossible (above the temperature): null.
function densityAltitude(m) {
  const t = num(m.temp), alt = num(m.altim);
  if (!daInputsOk(m)) return null;
  if (typeof SITE.elevFt !== "number" || !Number.isFinite(SITE.elevFt) || SITE.elevFt < -1500 || SITE.elevFt > 15000) return null;
  const elevM = SITE.elevFt * 0.3048;
  const p = alt * Math.pow((288 - 0.0065 * elevM) / 288, 5.2561); // station pressure, hPa
  let T = t + 273.15;                                  // kelvin
  const d = num(m.dewp);
  if (d !== null) {                                    // humid air is lighter: virtual temperature
    const e = 6.1078 * Math.pow(10, (7.5 * d) / (237.3 + d)); // vapor pressure, hPa
    T = T / (1 - (e / p) * (1 - 0.622));
  }
  const ratio = p / 1013.25 / (T / 288.15);                 // air density relative to standard
  if (!(p > 0) || !(ratio > 0)) return null;
  const da = 145442.16 * (1 - Math.pow(ratio, 0.234969));
  // Very cold, high-pressure days near sea level reach -5,000 ft and below: allowed down to -10,000
  return isFinite(da) && da > -10000 && da < 25000 ? Math.round(da / 10) * 10 : null;
}
// Can a report's values be used for density altitude: a believable temperature and altimeter setting, and a
// dewpoint that isn't given, or is believable (present but unreadable: no)
const tempOk = (m) => { const t = num(m.temp); return t !== null && t >= -60 && t <= 60; };
const altimOk = (m) => { const a = num(m.altim); return a !== null && a >= 850 && a <= 1100; };
function dewpOk(m) {
  if (m.dewp === null || m.dewp === undefined || String(m.dewp).trim() === "") return true;
  const d = num(m.dewp);
  return d !== null && d <= num(m.temp) + 0.5 && d >= -80;
}
function daInputsOk(m) { return tempOk(m) && altimOk(m) && dewpOk(m); }
