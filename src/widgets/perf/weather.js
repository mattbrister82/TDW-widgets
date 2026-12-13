// ---------- Weather ----------
//@include {"file": "core/net.js"}

// ANSWERED[id]: the weather service replied (so "nothing usable" is real, not a lost connection).
// WX_FAIL[id]: why a request got no answer (rate, http, bad, timeout, net; see awcList).
const ANSWERED = {};
const WX_FAIL = {};
let WX_HTTP = null;   // status of a failed request (HTTP error), for the message
const RECENT = {};    // RECENT[id]: a recent report came back (usable or not)
// This station's newest report with usable time, temperature, altimeter and wind, or null.
async function loadMetar(id) {
  if (!id || !NET_OK()) return null;
  const r = await awcList(`https://aviationweather.gov/api/data/metar?ids=${id}&format=json`);
  if (r.fail) { WX_FAIL[id] = r.fail; if (r.fail === "http") WX_HTTP = r.status; return null; }
  ANSWERED[id] = true;   // HTTP 204 (no recent METAR) is an answer with nothing in it
  const recent = r.list.filter((m) => m && typeof m === "object" && String(m.icaoId || "").toUpperCase() === id &&
    usableAge(m, OBS_MAX_AGE_MINUTES));
  if (recent.length) RECENT[id] = true;
  const mine = recent.filter((m) => perfInputsOk(m)).sort((a, b) => reportAgeMin(a) - reportAgeMin(b));
  if (!mine.length) return null;
  mine[0]._source = id;
  // A newer report from this station that can't be used (missing temperature, altimeter or wind):
  // the older one is used, labeled, and never green
  const newer = recent.filter((m) => !perfInputsOk(m) && reportAgeMin(m) < reportAgeMin(mine[0]))
    .sort((a, b) => reportAgeMin(a) - reportAgeMin(b))[0];
  if (newer) mine[0]._newer = { obsTime: newer.obsTime, reportTime: newer.reportTime, _source: id };
  return mine[0];
}

// Temperature, altimeter and wind all present and sensible (missing wind is never "calm").
// Wind checked: whole knots; gust (when given) above the wind; no gust with a calm wind; a
// non-calm wind's direction 10-360 (000 only with calm) or VRB. Missing or invalid: not usable.
function perfWindOk(m) {
  const s = num(m.wspd), gRaw = m.wgst, g = gRaw === null || gRaw === undefined || gRaw === "" ? 0 : num(gRaw);
  if (s === null || !Number.isInteger(s) || s < 0 || s > 150) return false;
  if (g === null || !Number.isInteger(g) || g < 0 || g > 200 || (g > 0 && g <= s) || (s === 0 && g > 0)) return false;
  if (s === 0) return true;
  if (String(m.wdir ?? "").trim().toUpperCase() === "VRB") return true;
  const d = num(m.wdir);
  return d !== null && Number.isInteger(d) && d >= 1 && d <= 360;
}
// Temperature, altimeter (the feed gives hPa) and wind all present and sensible; missing wind is never "calm"
function perfInputsOk(m) {
  const t = num(m.temp), a = num(m.altim);
  if (t === null || t < -60 || t > 60 || a === null || a < 914 || a > 1084) return false;   // 27-32 inHg
  return perfWindOk(m);
}

async function fetchMetar() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `perf-${STATION}-metar.json`);
  const m = (await loadMetar(STATION)) || (await loadMetar(BACKUP_STATION));
  if (m) {
    if (!RUN_DONE) writeJson(fm, cache, m);          // a late answer never overwrites a newer save
    return { m, stale: false, newer: m._newer || null };
  }
  return cachedMetar();
}
// Saved report: from this airport or its current backup (its own station id matching), recent, usable
function cachedMetar() {
  const fm = FileManager.local();
  const c = readJson(fm, fm.joinPath(fm.documentsDirectory(), `perf-${STATION}-metar.json`));
  if (c && [STATION, BACKUP_STATION].includes(c._source) && String(c.icaoId || "").toUpperCase() === c._source &&
      usableAge(c, MAX_CACHE_HOURS * 60) && perfInputsOk(c)) {
    return { m: c, stale: true };
  }
  return null;
}

// Report age at this refresh, e.g. "12m", "1h5" (iOS decides when the widget refreshes)
function ageText(m) {
  const a = Math.max(0, Math.round(reportAgeMin(m)));
  return !Number.isFinite(a) ? "?" : a < 60 ? `${a}m` : `${Math.floor(a / 60)}h${a % 60 ? a % 60 : ""}`;
}
function obsDate(m) {
  if (m.obsTime) return new Date(m.obsTime * 1000);
  if (m.reportTime) return new Date(m.reportTime);
  return new Date(0);
}
// A report's time, e.g. "9:53 PM"
function clock(m) { const df = new DateFormatter(); df.useShortTimeStyle(); return df.string(obsDate(m)); }

// Pressure altitude (ft) from the altimeter setting and field elevation.
function pressureAltitude(m, elevFt) {
  let alt = num(m.altim);
  if (alt < 100) alt *= 33.8639;
  const p = alt * Math.pow((288 - 0.0065 * elevFt * 0.3048) / 288, 5.2561);
  return 145366.45 * (1 - Math.pow(p / 1013.25, 0.190284));
}

// Density altitude (ft), exact NWS method with humidity, for display.
function densityAltitude(m, elevFt) {
  let alt = num(m.altim);
  if (alt < 100) alt *= 33.8639;
  const p = alt * Math.pow((288 - 0.0065 * elevFt * 0.3048) / 288, 5.2561);
  let T = num(m.temp) + 273.15;
  const d = num(m.dewp);
  if (d !== null) T = T / (1 - ((6.1078 * Math.pow(10, (7.5 * d) / (237.3 + d))) / p) * (1 - 0.622));
  return 145442.16 * (1 - Math.pow(p / 1013.25 / (T / 288.15), 0.234969));
}

