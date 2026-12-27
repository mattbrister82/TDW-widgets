// ---------- Weather ----------
//@include {"file": "core/net.js"}

// ANSWERED[id]: the weather service replied (so "nothing usable" is real, not a lost connection).
// WX_FAIL[id]: why a request got no answer (rate, http, bad, timeout, net; see awcList).
const ANSWERED = {};
const WX_FAIL = {};
let WX_HTTP = null;   // status of a failed request (HTTP error), for the message
const RECENT = {};    // RECENT[id]: a recent report came back (usable or not)
// Why this airport's own report wasn't used (owner, 20 Dec 2026: Perf showed OFF's weather for OMA
// with no reason; Runway has said why since #154): "no answer", or the newest report's time and what
// it lacks, e.g. "6:52 PM: altimeter missing". null when it was used, and when the airport has no
// recent report at all: many fields (TDW among them) have no weather of their own, and the header
// already names the airport whose weather is used.
let OWN_WHY = null;
// This station's newest report with usable time, temperature, altimeter and wind, or null.
async function loadMetar(id) {
  if (!id || !NET_OK()) return null;
  const r = await awcStations("metar", id, id === STATION ? BACKUP_STATION : null);
  if (r.fail) { WX_FAIL[id] = r.fail; if (r.fail === "http") WX_HTTP = r.status; if (id === STATION) OWN_WHY = "no answer"; return null; }
  ANSWERED[id] = true;   // HTTP 204 (no recent METAR) is an answer with nothing in it
  const recent = r.list.filter((m) => m && typeof m === "object" && String(m.icaoId || "").toUpperCase() === id &&
    usableAge(m, OBS_MAX_AGE_MINUTES));
  if (recent.length) RECENT[id] = true;
  const mine = recent.filter((m) => perfInputsOk(m)).sort((a, b) => reportAgeMin(a) - reportAgeMin(b));
  if (!mine.length) {
    if (id === STATION) {
      const n = [...recent].sort((a, b) => reportAgeMin(a) - reportAgeMin(b))[0];
      OWN_WHY = n ? `${clock(n)}: ${missingText(n)}` : null;
    }
    return null;
  }
  mine[0]._source = id;
  // A newer report from this station that can't be used (missing temperature, altimeter or wind):
  // the older one is used, labeled, and never green
  const newer = recent.filter((m) => !perfInputsOk(m) && reportAgeMin(m) < reportAgeMin(mine[0]))
    .sort((a, b) => reportAgeMin(a) - reportAgeMin(b))[0];
  if (newer) mine[0]._newer = { obsTime: newer.obsTime, reportTime: newer.reportTime, _source: id };
  return mine[0];
}

// What a report lacks for the performance numbers, in a few words: "altimeter missing",
// "temp, wind missing", "wind invalid" ...
function missingText(m) {
  const t = num(m.temp), a = num(m.altim), miss = [], bad = [];
  if (t === null) miss.push("temp"); else if (t < -60 || t > 60) bad.push("temp");
  if (a === null) miss.push("altimeter"); else if (a < 914 || a > 1084) bad.push("altimeter");
  if (!perfWindOk(m)) (num(m.wspd) === null ? miss : bad).push("wind");
  return [miss.length ? `${miss.join(", ")} missing` : "", bad.length ? `${bad.join(", ")} invalid` : ""].filter(Boolean).join("; ") || "unusable";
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
    return { m, stale: false, newer: m._newer || null, ownWhy: m._source !== STATION ? OWN_WHY : null };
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

//@include {"file": "core/age-text.js"}

// ---------- Flight category of the report used ----------
// Perf's numbers need only temperature, altimeter and wind, but the same report's ceiling and
// visibility matter to the pilot (owner, 21 Dec 2026: EDC showed calm and 15 °C while it was LIFR).
// The same rules as TDW Large and TAF: a missing ceiling or visibility never reads as VFR (N/A).
//@include {"file": "core/weather.js"}
//@include {"file": "core/sky.js"}
// { cat: "VFR" | "MVFR" | "IFR" | "LIFR" | "UNK", sky: "OVC002" / "SKC" / "sky ?", vis: "3 SM" / "6+ SM" / "vis ?" }
function perfWx(m) {
  const o = { clouds: metarClouds(m), visib: m.visib, vertVis: m.vertVis, skyClear: metarClear(m) };
  o.sky = skyKnown(o); o.ceil = ceilingOf(o); o.vis = parseVis(o.visib);
  const cat = obsCategory(o, m.fltCat) || "UNK";
  // The ceiling layer (or vertical visibility), else the lowest layer, else clear or unknown
  const L = layers(o).filter((c) => c && num(c.base) !== null).sort((a, b) => num(a.base) - num(b.base));
  const lay = (c) => `${String(c.cover).toUpperCase()}${String(Math.round(num(c.base) / 100)).padStart(3, "0")}`;
  const ceilL = L.find((c) => ["BKN", "OVC", "OVX"].includes(String(c.cover).toUpperCase()));
  const vv = num(o.vertVis);
  const sky = vv !== null && (o.ceil === vv) ? `VV${String(Math.round(vv / 100)).padStart(3, "0")}`
    : ceilL ? lay(ceilL) : !o.sky ? "sky ?" : L.length ? lay(L[0]) : o.skyClear ? (String(m.cover || "").toUpperCase().match(CLEAR_SKY) || ["SKC"])[0] : "sky ?";
  const v = o.vis, q = visQual(o.visib);
  const frac = (x) => { const w = Math.floor(x), f = Math.round((x - w) * 4) / 4, t = { 0.25: "1/4", 0.5: "1/2", 0.75: "3/4" }[f]; return t ? (w ? `${w} ${t}` : t) : String(Math.round(x * 10) / 10); };
  const vis = v === null ? "vis ?" : v > 6 || (q === ">" && v >= 6) ? "6+ SM" : `${q === "<" ? "<" : ""}${frac(q ? Math.round(v * 10000) / 10000 : v)} SM`;
  return { cat, sky, vis };
}
// Precipitation at the station in a report's weather ("-SN BR" -> ["SN"], "FZRA" -> ["FZRA"]); not
// weather only in the vicinity (VCSH, VCTS), nor fog or mist. [] when none is reported.
// From the feed's decoded weather and from the raw report's current observation (obsPart: never its
// remarks or trend), in either one: decoded weather that is missing or disagrees hides no rain or snow
// (ChatGPT's review of #196, PERF-007). In the raw report only a whole group made of weather codes counts,
// after the time (so not the station's code).
const RAW_PRECIP = /^[+-]?(?:MI|PR|BC|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP)+$/;
function precipIn(m) {
  const out = [];
  const raw = obsPart(m && m.rawOb).toUpperCase().replace(/^(?:.*?\b\d{6}Z|\s*(?:(?:METAR|SPECI|COR)\s+)*[A-Z][A-Z0-9]{3})\b/, "");
  const groups = [...String((m && m.wxString) || "").toUpperCase().split(/\s+/), ...raw.split(/[\s=]+/).filter((t) => RAW_PRECIP.test(t))];
  for (const t of groups) {
    const g = t.replace(/^[+-]/, "");
    if (/^VC/.test(g)) continue;
    for (const c of g.match(/.{2}/g) || []) {
      if (!["RA", "DZ", "SN", "SG", "PL", "GR", "GS", "UP"].includes(c)) continue;
      const code = `${/^FZ/.test(g) ? "FZ" : ""}${c}`;
      if (!out.includes(code)) out.push(code);
    }
  }
  return out;
}
// A report over METAR_OLD_MINUTES old (3,600 s; at exactly that it isn't yet)
const reportOld = (m) => reportAgeMin(m) > METAR_OLD_MINUTES;
// The weather used carries a reservation, so no number is green: a saved report, another airport's, one
// with a newer report skipped as incomplete, one over an hour old, or one with rain or snow (owner, 26
// Dec 2026, D1: the distances are for a dry runway and don't change; it doesn't say the runway is wet)
// old: whether it is over an hour old, when that was decided already (one decision for the whole widget)
const wxCaution = (met, old = reportOld(met.m)) => !!(met.stale || met.newer) || met.m._source !== STATION || old || precipIn(met.m).length > 0;
// Report age at this refresh, e.g. "12m", "1h 5m" (iOS decides when the widget refreshes)
function ageText(m) {
  const a = Math.max(0, Math.round(reportAgeMin(m)));
  return !Number.isFinite(a) ? "?" : ageShort(a);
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

// Density altitude (ft), for display: the shared code TDW Runway and Large use (review of #151,
// Dec 2026: Perf's own copy lacked its checks, so a dewpoint above the temperature showed a wrong
// density altitude here and none there). null when an input is missing or impossible.
//@include {"file": "core/density-altitude.js"}

