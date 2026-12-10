// Standard-atmosphere helpers (troposphere, ISA): aircraft-neutral aviation math.
// Altitude words used here:
// - indicated altitude: what the altimeter shows with the local setting (≈ feet MSL in a
//   standard atmosphere); the profile and cruise altitudes you type are indicated altitudes
// - pressure altitude (PA): indicated altitude with 29.92 inHg set; flight levels are PA / 100;
//   the AFM climb table is by PA
// - true (geometric) altitude: the real height above sea level, what terrain is measured in;
//   it differs from indicated altitude when the temperature isn't standard
// - geopotential height: what the weather model gives for its pressure levels (within about
//   0.3% of geometric height below 25,000 ft; used as feet MSL)
// - cabin pressure altitude: in an unpressurized aircraft, the outside pressure altitude
// Standard temperature at a pressure altitude, °C
function isaTempC(paFt) { return 15 - (1.98 * paFt) / 1000; }
// Pressure altitude minus indicated altitude (ft) for an altimeter setting in hPa (standard-
// atmosphere formula: 30.42 inHg ≈ -460 ft). null when missing or outside 850-1100 hPa.
function paOffsetFt(altimHpa) {
  const a = typeof altimHpa === "number" ? altimHpa : Number(altimHpa);
  if (altimHpa === null || altimHpa === undefined || !Number.isFinite(a) || a < 850 || a > 1100) return null;
  return 145366.45 * (1 - Math.pow(a / 1013.25, 0.190284));
}
// True altitude estimate for terrain comparisons: colder than standard, the aircraft is lower
// than indicated (simple ICAO cold-temperature form: height above the altimeter station × ISA
// deviation / absolute standard temperature). Warmer than standard: no credit (indicated kept).
function coldTrueAltFt(indFt, stationFt, oatC, paFt) {
  if (oatC === null || oatC === undefined || !Number.isFinite(oatC)) return indFt;
  const dev = oatC - isaTempC(paFt);
  if (dev >= 0) return indFt;
  return indFt + (Math.max(0, indFt - stationFt) * dev) / (273.15 + isaTempC(paFt));
}
// True airspeed (kt) from calibrated airspeed at a pressure altitude and outside temperature
// (density ratio from pressure and actual temperature; compressibility ignored, < 1 kt here)
function casToTasKt(casKt, paFt, oatC) {
  const pr = Math.pow(1 - 6.87559e-6 * paFt, 5.2559);
  const t = (Number.isFinite(oatC) ? oatC : isaTempC(paFt)) + 273.15;
  return casKt / Math.sqrt(pr / (t / 288.15));
}
