// Generated from src/widgets/ranch.js by src/build.mjs. Edit the files in src/, then run: node src/build.mjs
// TDW Ranch — a Davis Instruments weather station (WeatherLink) on the Home Screen: small, medium
// or large. General weather only: temperature, feels-like, humidity, dew point, wind and gusts, rain,
// pressure and its trend, and (large) solar and UV when the station has them. It's a private
// station's reading, not an official aviation observation (not a METAR).
//
// Setup, once: run TDW Ranch in the Scriptable app. It asks for your WeatherLink v2 API Key and API
// Secret (weatherlink.com/account, "Generate v2 Key", signed in with the account that sees the
// station) and keeps them in Scriptable's Keychain on this device, never in the script. Then pick the
// station from your WeatherLink list. Running it in the app later offers a preview, another station,
// or removing the key.
// Parameter (optional): a station name or part of it ("Brister Creek") or its WeatherLink station
// ID, to show another of your stations on this widget.
//
// Data: WeatherLink v2 API (api.weatherlink.com), the station's latest current-conditions record. With
// a Basic subscription that's the latest 15-minute record (Pro: 5 minutes), so a reading can be up to
// about 15 minutes old when it arrives; its own time and age are always shown. Over STALE_MINUTES old:
// amber; over OFFLINE_MINUTES: "not reporting". Field names differ between Davis consoles (WeatherLink
// Live and Console, WeatherLink IP / Vantage Connect, EnviroMonitor), so each value is read under every
// name those use; a value the station doesn't report shows "—", never a guess. Units as WeatherLink
// gives them: °F, mph, inches, inHg.
// No connection: the last reading saved on this device (up to SAVED_MAX_HOURS old), marked "saved".
// Refresh: asks iOS for every REFRESH_MINUTES; iOS decides when it actually refreshes.

// ---------- Settings ----------
const REFRESH_MINUTES = 10;
const STALE_MINUTES = 30;        // a reading older than this shows in amber
const OFFLINE_MINUTES = 180;     // older than this: "station not reporting"
const SAVED_MAX_HOURS = 24;      // no connection: a saved reading up to this old
const PREVIEW_SIZE = "medium";   // size shown by "Preview" when run in the app
const KC_KEY = "tdw-ranch-weatherlink-key";       // Keychain names (this device only)
const KC_SECRET = "tdw-ranch-weatherlink-secret";
const RUN_BUDGET_S = 20;         // the whole run; Scriptable stops widgets at about 30 s

// ---------- Colors ----------
const RC = {
  bgTop: new Color("#1E293B"), bgBottom: new Color("#0F172A"),
  label: new Color("#94A3B8"), text: new Color("#E2E8F0"), white: Color.white(),
  tile: new Color("#FFFFFF", 0.07), warn: new Color("#FBBF77"), bad: new Color("#F87171"),
  cold: new Color("#93C5FD"), hot: new Color("#FCA5A5"),
};

// ---------- Small helpers ----------
// The run budget is for Home Screen runs only. In the app (setup) there's no 30 s limit, and time
// spent typing in an alert must never count against a request (owner's first setup, 13 Dec 2026:
// "Ran out of time before WeatherLink answered" after pasting the key)
const IN_WIDGET = config.runsInWidget || !config.runsInApp;
const T_START = Date.now();
const remainingS = () => (IN_WIDGET ? RUN_BUDGET_S - (Date.now() - T_START) / 1000 : 30);
// A finite number, or null (numbers and plain decimal text only)
const num = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !/^\s*[+-]?(\d+(\.\d*)?|\.\d+)\s*$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const fm = FileManager.local();
const filePath = (name) => fm.joinPath(fm.documentsDirectory(), name);
function readJson(name) { try { const p = filePath(name); return fm.fileExists(p) ? JSON.parse(fm.readString(p)) : null; } catch (e) { return null; } }
function writeJson(name, obj) { try { fm.writeString(filePath(name), JSON.stringify(obj)); } catch (e) { console.log(`Couldn't save ${name}: ${e}`); } }
const kcGet = (k) => { try { return Keychain.contains(k) ? Keychain.get(k) : null; } catch (e) { return null; } };
const PARAM = String((typeof args !== "undefined" && args.widgetParameter) || "").trim();
const CHOICE_FILE = "tdw-ranch-station.json";      // the station picked in the app: { id, name }
const savedFile = (id) => `tdw-ranch-${id}.json`;  // last good reading for a station

// ---------- WeatherLink v2 API ----------
// The key goes in the URL (api-key), the secret in the X-Api-Secret header, as WeatherLink's docs say.
// Returns { data } or { fail }: "auth" (key or secret refused, 401), "access" (403), "nostation" (404),
// "rate" (429), "http" (another error), "bad" (unreadable reply), "timeout", "net", "time" (no time left)
const WL_AGENT = "TDW-Widgets/1.0 (Scriptable iOS widget; github.com/mattbrister82/TDW-widgets)";
async function wl(path, key, secret) {
  if (remainingS() < 3) return { fail: "time" };
  const req = new Request(`https://api.weatherlink.com/v2/${path}${path.includes("?") ? "&" : "?"}api-key=${encodeURIComponent(key)}`);
  req.timeoutInterval = IN_WIDGET ? Math.max(2, Math.min(10, remainingS() - 2)) : 20;
  req.headers = { "X-Api-Secret": secret, Accept: "application/json", "User-Agent": WL_AGENT };
  let body;
  try { body = await req.load(); } catch (e) { return { fail: /timed? ?out/i.test(String(e && e.message || e)) ? "timeout" : "net" }; }
  const st = num(req.response && req.response.statusCode);
  if (st === 401) return { fail: "auth" };
  if (st === 403) return { fail: "access" };
  if (st === 404) return { fail: "nostation" };
  if (st === 429) return { fail: "rate" };
  if (st === null || st < 200 || st > 299) return { fail: "http" };
  try {
    const data = JSON.parse(body && typeof body.toRawString === "function" ? body.toRawString() : "");
    return data && typeof data === "object" ? { data } : { fail: "bad" };
  } catch (e) { return { fail: "bad" }; }
}
const FAIL_TEXT = {
  auth: "WeatherLink didn't accept the API key or secret. Run TDW Ranch in Scriptable to enter them again",
  access: "This WeatherLink account can't read that station (not owned or shared)",
  nostation: "WeatherLink doesn't know that station. Run TDW Ranch in Scriptable to pick it again",
  rate: "WeatherLink is limiting requests. Try again in a few minutes",
  http: "WeatherLink service error. Try again later", bad: "WeatherLink sent an unreadable reply",
  timeout: "WeatherLink didn't answer in time (slow connection)", net: "No connection",
  time: "Ran out of time before WeatherLink answered",
};

// Stations this account can read: [{ id, name, place }]
function stationList(data) {
  return (Array.isArray(data && data.stations) ? data.stations : [])
    .filter((s) => s && num(s.station_id) !== null)
    .map((s) => ({ id: num(s.station_id), name: String(s.station_name || `Station ${s.station_id}`).trim(),
      place: [s.city, s.region].filter((x) => x && String(x).trim()).join(", "), uuid: s.station_id_uuid || null }));
}
// The station a Parameter means: its ID (number or UUID), else the first whose name contains it
// (case ignored)
function matchStation(list, text) {
  const t = text.toLowerCase();
  return list.find((s) => String(s.id) === text || (s.uuid && String(s.uuid).toLowerCase() === t)) ||
    list.find((s) => s.name.toLowerCase() === t) || list.find((s) => s.name.toLowerCase().includes(t)) || null;
}

// ---------- Reading ----------
// One reading from a /current answer: each value from the newest record that has it, under any of
// the names Davis consoles use, and only when it's in a believable range (anything else is "not
// reported"). Indoor values (temp_in, hum_in) are never used.
const FIELDS = {
  temp: [["temp", "temp_out"], -80, 150],
  hum: [["hum", "hum_out"], 0, 100],
  dew: [["dew_point", "dew_point_out"], -100, 120],
  thw: [["thw_index"], -100, 170],
  heat: [["heat_index", "heat_index_out"], -80, 170],
  chill: [["wind_chill"], -120, 150],
  wspd: [["wind_speed_last", "wind_speed", "wind_speed_avg_last_1_min"], 0, 200],
  wdir: [["wind_dir_last", "wind_dir", "wind_dir_scalar_avg_last_1_min"], 0, 360],
  wavg10: [["wind_speed_avg_last_10_min", "wind_speed_10_min_avg"], 0, 200],
  gust: [["wind_speed_hi_last_10_min", "wind_gust_10_min", "wind_speed_hi_last_2_min"], 0, 250],
  rainDay: [["rainfall_daily_in", "rain_day_in"], 0, 50],
  rain24: [["rainfall_last_24_hr_in", "rain_24_hr_in"], 0, 50],
  rainRate: [["rain_rate_last_in", "rain_rate_in"], 0, 50],
  rainMonth: [["rainfall_monthly_in", "rain_month_in"], 0, 200],
  rainYear: [["rainfall_year_in", "rain_year_in"], 0, 500],
  bar: [["bar_sea_level", "bar"], 25, 32.5],
  barTrend: [["bar_trend", "bar_trend_3_hr"], -100, 100],
  solar: [["solar_rad"], 0, 2000],
  uv: [["uv_index", "uv"], 0, 25],
};
// Record times (review of #124, Dec 2026): each value keeps the time of the record it came from. A
// record with no readable time, or one dated more than CLOCK_SKEW_S in the future, is never used (its
// values could be from any time). The reading's time is its newest value's (review of #125, Dec 2026:
// it had been the temperature's, so a fresh wind showed under a 2-hour-old time); any value more than
// FIELD_MAX_LAG_MIN older than that, the temperature included, is left out ("—") and named in r.old
// ("no current temperature"), so values shown together are always from within 30 min of the time shown.
const CLOCK_SKEW_S = 300;
const FIELD_MAX_LAG_MIN = 30;
const FIELD_NAMES = { wspd: "wind", wdir: "wind", wavg10: "wind", gust: "wind", bar: "pressure", barTrend: "pressure",
  temp: "temperature", hum: "humidity", dew: "humidity", rainDay: "rain", rain24: "rain", rainRate: "rain", rainMonth: "rain", rainYear: "rain",
  solar: "sun", uv: "sun", thw: "feels-like", heat: "feels-like", chill: "feels-like" };
function readingFrom(data, nowS = Date.now() / 1000) {
  const recs = [];
  for (const s of Array.isArray(data && data.sensors) ? data.sensors : []) {
    for (const d of Array.isArray(s && s.data) ? s.data : []) {
      if (!d || typeof d !== "object") continue;
      const ts = num(d.ts);
      if (ts === null || ts <= 0 || ts > nowS + CLOCK_SKEW_S) continue;   // undated or in the future: not used
      recs.push({ d, ts });
    }
  }
  const r = { ts: null, at: {}, old: [] };
  for (const [k, [names, lo, hi]] of Object.entries(FIELDS)) {
    let best = null;
    for (const { d, ts } of recs) {
      for (const n of names) {
        const v = num(d[n]);
        if (v === null || v < lo || v > hi) continue;
        if (!best || ts > best.ts) best = { v, ts };
        break;
      }
    }
    r[k] = best ? best.v : null;
    r.at[k] = best ? best.ts : null;
  }
  const times = Object.values(r.at).filter((t) => t !== null);
  r.ts = times.length ? Math.max(...times) : null;
  if (r.ts !== null) for (const k of Object.keys(FIELDS)) {
    if (r[k] !== null && r.ts - r.at[k] > FIELD_MAX_LAG_MIN * 60) {
      r[k] = null;
      const name = FIELD_NAMES[k] || k;
      if (!r.old.includes(name)) r.old.push(name);
    }
  }
  return r;
}
// Usable: a time, and at least a temperature or a wind speed
const usable = (r) => !!r && num(r.ts) !== null && (r.temp !== null || r.wspd !== null);

// Feels like: the station's THW index when it gives one; else heat index (80 °F and up) or wind
// chill (50 °F and below) when given; else the temperature
function feelsLike(r) {
  if (r.thw !== null) return r.thw;
  if (r.temp !== null && r.temp >= 80 && r.heat !== null) return r.heat;
  if (r.temp !== null && r.temp <= 50 && r.chill !== null) return r.chill;
  return r.temp;
}
const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
const compass = (d) => COMPASS[Math.round((((d % 360) + 360) % 360) / 22.5) % 16];
// "N 3 mph", "Calm", "—"; gust added when it's above the wind: "G 12" (small), or with gust = "long"
// "· Gust 12" (medium: owner's review of #149, Dec 2026, "0 mph G 2" was unclear); false: no gust
function windText(r, withGust = true) {
  if (r.wspd === null) return "—";
  if (Math.round(r.wspd) === 0 && !(r.gust > 0)) return "Calm";
  const dir = r.wdir === null || Math.round(r.wspd) === 0 ? "" : `${compass(r.wdir)} `;
  const g = withGust && r.gust !== null && Math.round(r.gust) > Math.round(r.wspd) ? `${withGust === "long" ? " · Gust " : " G "}${Math.round(r.gust)}` : "";
  return `${dir}${Math.round(r.wspd)} mph${g}`;
}
const deg = (v) => (v === null ? "—" : `${Math.round(v)}°`.replace("-", "−"));
const inch = (v) => (v === null ? "—" : `${v.toFixed(2)} in`);
// Pressure trend over 3 h: WeatherLink Live / Console give the change in inHg; WeatherLink IP and
// Vantage consoles give a code (-60 falling rapidly, -20 falling slowly, 0 steady, 20 rising slowly,
// 60 rising rapidly). Unknown: no trend shown.
function trendText(v) {
  if (v === null) return "";
  if ([-60, -20, 0, 20, 60].includes(v) && Number.isInteger(v)) return { "-60": "falling fast", "-20": "falling", 0: "steady", 20: "rising", 60: "rising fast" }[v];
  if (Math.abs(v) > 1) return "";
  return v <= -0.06 ? "falling fast" : v <= -0.02 ? "falling" : v >= 0.06 ? "rising fast" : v >= 0.02 ? "rising" : "steady";
}
const trendArrow = (t) => ({ "falling fast": "⇊", falling: "↓", steady: "→", rising: "↑", "rising fast": "⇈" }[t] || "");
// Clock time; over a day old, the date too ("Nov 3, 8:00 PM")
function timeText(sec) {
  const df = new DateFormatter();
  if (ageMin(sec) > 24 * 60) df.dateFormat = "MMM d, h:mm a"; else df.useShortTimeStyle();
  return df.string(new Date(sec * 1000));
}
function zoneText() { const df = new DateFormatter(); df.dateFormat = "zzz"; return df.string(new Date()); }
const ageMin = (sec) => Math.max(0, Math.round((Date.now() / 1000 - sec) / 60));
// A short age from whole minutes: "12m", "1h", "1h 5m" (owner, 19 Dec 2026: was "1h5")
const ageShort = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);
const ageText = (m) => (m < 48 * 60 ? ageShort(m) : `${Math.round(m / 1440)}d`);

// Saved readings (offline fallback): versioned (review of #125, Dec 2026). A copy saved before
// per-value times (no version) could mix values of different ages under one time, so it's never shown;
// a current one is checked again: its own time not in the future, every value's time within
// FIELD_MAX_LAG_MIN of it, at most SAVED_MAX_HOURS old.
// Each value has the live value's limits too (FIELDS; RANCH-001, Dec 2026: a saved 999 °F was shown, and a
// pressure that wasn't a number stopped the widget): one that fails is left out ("—") and named in old, the
// others stay. The reading as it may be shown, its time the newest value's left; null: none.
const SAVED_V = 2;
function savedReading(sv, nowS = Date.now() / 1000) {
  const s = sv && sv.v === SAVED_V ? sv.reading : null, ts = s ? num(s.ts) : null;
  if (ts === null || !s.at || typeof s.at !== "object" || !Array.isArray(s.old)) return null;
  if (ts > nowS + CLOCK_SKEW_S || nowS - ts > SAVED_MAX_HOURS * 3600) return null;
  const r = { ts: null, at: {}, old: s.old.filter((x) => Object.values(FIELD_NAMES).includes(x)) };
  for (const [k, [, lo, hi]] of Object.entries(FIELDS)) {
    r[k] = r.at[k] = null;
    if (s[k] === null || s[k] === undefined) continue;                       // not reported then
    const v = num(s[k]), t = num(s.at[k]);
    if (v === null || v < lo || v > hi) { if (!r.old.includes(FIELD_NAMES[k])) r.old.push(FIELD_NAMES[k]); continue; }
    if (t === null || t > ts || ts - t > FIELD_MAX_LAG_MIN * 60) return null;   // its time can't be trusted, nor the copy
    r[k] = v; r.at[k] = t;
    if (r.ts === null || t > r.ts) r.ts = t;
  }
  // The time left can be older than the one it was saved with: the limit holds for it too (S6-F02)
  return usable(r) && nowS - r.ts <= SAVED_MAX_HOURS * 3600 ? r : null;
}

// ---------- Getting the reading ----------
// { station: { id, name, place }, reading, saved (from this device), why (why the live one is missing) }
// or { error } (nothing to show)
async function getReading() {
  const key = kcGet(KC_KEY), secret = kcGet(KC_SECRET);
  if (!key || !secret) return { error: "Run TDW Ranch in the Scriptable app once to enter your WeatherLink API key" };
  const choice = readJson(CHOICE_FILE);
  let station = null;
  if (PARAM) {
    // A station named in the Parameter: from the station list (saved for a day, so it isn't asked every time)
    let list = (readJson("tdw-ranch-stations.json") || {});
    if (!(Date.now() - (num(list.t) ?? 0) < 86400000) || !Array.isArray(list.stations)) {
      const s = await wl("stations", key, secret);
      if (s.data) { list = { t: Date.now(), stations: stationList(s.data) }; writeJson("tdw-ranch-stations.json", list); }
      else if (!Array.isArray(list.stations)) return { error: FAIL_TEXT[s.fail] };
    }
    station = matchStation(list.stations, PARAM);
    if (!station) return { error: `No station named "${PARAM}" in this WeatherLink account` };
  } else if (choice && num(choice.id) !== null) station = { id: num(choice.id), name: String(choice.name || ""), place: String(choice.place || "") };
  else return { error: "Run TDW Ranch in the Scriptable app to pick the station" };

  const c = await wl(`current/${station.id}`, key, secret);
  const live = c.data ? readingFrom(c.data) : null;
  if (usable(live)) {
    // Saved only when it's at least as new as the station's saved reading (review of #149, Dec 2026):
    // a slower request (another widget, or the app) carrying an older observation never replaces a newer
    // one. Compared by the readings' own validated times; an equal time replaces it (the same observation).
    // A saved copy that fails its checks (old version, too old, bad times) is always replaced.
    const prev = readJson(savedFile(station.id));
    const pr = savedReading(prev);
    if (!(pr && pr.ts > num(live.ts))) writeJson(savedFile(station.id), { v: SAVED_V, station, reading: live, t: Date.now() });
    return { station, reading: live, saved: false, hilo: hiLo(station.id, live) };
  }
  const why = c.fail ? FAIL_TEXT[c.fail] : "WeatherLink returned no current reading for this station";
  // Key refused or no access: said, never covered by an old reading
  if (c.fail === "auth" || c.fail === "access" || c.fail === "nostation") return { error: why, station };
  const sr = savedReading(readJson(savedFile(station.id)));
  if (sr) return { station, reading: sr, saved: true, why, hilo: hiLo(station.id, null) };
  return { error: why, station };
}

// Today's high and low (owner, 14 Dec 2026). WeatherLink's v2 API gives no daily high/low (Davis
// retired those records; the day's history needs a Pro+ subscription), so they're kept from the
// readings this device receives: each live temperature updates the day's high and low, and the
// count starts over at local midnight (by the reading's own time). Readings come every 15 minutes at
// best and only when iOS refreshes the widget, so a short peak can be missed: shown as "from N
// readings" (and "since" the first one when that was well after midnight), never as the station's
// own high/low. { hi, lo, n, first } or null (no reading today).
const dayKey = (sec) => { const d = new Date(sec * 1000); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function hiLo(id, r) {
  const name = `tdw-ranch-hilo-${id}.json`, today = dayKey(Date.now() / 1000);
  let h = readJson(name);
  // The day's saved values have a live temperature's limits (RANCH-001), and their times must be possible: all
  // today, none ahead (CLOCK_SKEW_S), none twice, at most the 200 kept, the first the earliest of them (or
  // earlier, once older ones have been let go) (S6-F03). In doubt the day starts over
  const isToday = (t) => num(t) !== null && num(t) <= Date.now() / 1000 + CLOCK_SKEW_S && dayKey(num(t)) === today;
  const [, lowest, highest] = FIELDS.temp, okT = (v) => num(v) !== null && num(v) >= lowest && num(v) <= highest;
  h = h && h.day === today && okT(h.hi) && okT(h.lo) && num(h.lo) <= num(h.hi) && isToday(h.first) && Array.isArray(h.seen) && h.seen.length > 0 && h.seen.length <= 200 && h.seen.every(isToday) &&
    new Set(h.seen.map(num)).size === h.seen.length && (h.seen.length < 200 ? num(h.first) === Math.min(...h.seen.map(num)) : num(h.first) <= Math.min(...h.seen.map(num)))
    ? { day: today, hi: num(h.hi), lo: num(h.lo), seen: h.seen.map(num), first: num(h.first) } : null;
  const tt = r && r.at && num(r.at.temp) !== null ? num(r.at.temp) : r ? num(r.ts) : null;   // the temperature's own time
  if (r && r.temp !== null && tt !== null && dayKey(tt) === today && !(h && h.seen.includes(tt))) {
    h = h ? { ...h, hi: Math.max(h.hi, r.temp), lo: Math.min(h.lo, r.temp), seen: [...h.seen, tt].slice(-200), first: Math.min(h.first, tt) }
      : { day: today, hi: r.temp, lo: r.temp, seen: [tt], first: tt };
    writeJson(name, h);
  }
  return h ? { hi: h.hi, lo: h.lo, n: h.seen.length, first: h.first } : null;
}
const sinceMidnightMin = (sec) => { const d = new Date(sec * 1000); return d.getHours() * 60 + d.getMinutes(); };

// ---------- Widget ----------
function addText(stack, str, size, weight, color, minScale = 0.7) {
  const t = stack.addText(str);
  t.font = weight === "heavy" ? Font.heavySystemFont(size) : weight === "bold" ? Font.boldSystemFont(size)
    : weight === "semi" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = minScale;
  return t;
}
function base() {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [RC.bgTop, RC.bgBottom];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.url = "https://www.weatherlink.com/";
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60000);
  return w;
}
const tempColor = (t) => (t === null ? RC.text : t <= 32 ? RC.cold : t >= 95 ? RC.hot : RC.white);
// The reading's time and age: "Obs 10:45 PM (5m)", amber when old, "not reporting" past OFFLINE_MINUTES
function ageLine(res, long) {
  const r = res.reading, m = ageMin(r.ts);
  const old = m > STALE_MINUTES, off = m > OFFLINE_MINUTES;
  const head = res.saved ? "⚠️ Saved " : off ? "⚠️ Not reporting since " : old ? "⚠️ Obs " : "Obs ";
  // Values left out because their own records were older than the reading (shown "—"): named
  const lag = Array.isArray(r.old) && r.old.length ? ` · no current ${r.old.join(", ")}` : "";
  const text = `${head}${timeText(r.ts)}${long ? ` ${zoneText()}` : ""} (${ageText(m)})${lag}`;
  return { text, color: off ? RC.bad : res.saved || old || lag ? RC.warn : RC.label };
}
const NOT_METAR = "Private station · not a METAR";

function buildSmall(w, res) {
  const r = res.reading;
  addText(w, `🌡 ${res.station.name.toUpperCase()}`, 10, "bold", RC.label, 0.6);
  w.addSpacer(2);
  addText(w, r.temp === null ? "—" : `${Math.round(r.temp)}°F`, 34, "heavy", tempColor(r.temp));
  const f = feelsLike(r);
  addText(w, `Feels ${deg(f)}${r.hum !== null ? ` · ${Math.round(r.hum)}%` : ""}`, 11, "semi", RC.text);
  w.addSpacer(3);
  addText(w, `💨 ${windText(r)}`, 12, "semi", RC.text, 0.6);
  addText(w, `☔ ${r.rain24 !== null ? `${inch(r.rain24)} 24h` : `${inch(r.rainDay)} today`}`, 11, "", RC.text);
  w.addSpacer();
  const a = ageLine(res, false);
  addText(w, a.text, 9, "", a.color, 0.6);
}

// wide: each line in a row with a spacer after it, so tiles side by side share the row's full width
function tile(stack, label, value, sub, color = RC.text, wide = false) {
  const t = stack.addStack();
  t.layoutVertically();
  t.setPadding(5, 8, 5, 8);
  t.cornerRadius = 8;
  t.backgroundColor = RC.tile;
  const line = (str, size, weight, col, ms) => {
    if (!wide) return addText(t, str, size, weight, col, ms);
    const l = t.addStack(); addText(l, str, size, weight, col, ms); l.addSpacer();
  };
  line(label, 9, "", RC.label);
  line(value, 13, "semi", color, 0.6);
  if (sub) line(sub, 9, "", RC.label, 0.6);
  return t;
}
function header(w, res, size) {
  const h = w.addStack();
  h.centerAlignContent();
  addText(h, `🌡 ${res.station.name.toUpperCase()}`, size, "bold", RC.white, 0.6);
  h.addSpacer();
  if (res.station.place) addText(h, res.station.place, 10, "", RC.label, 0.6);
}

function buildMedium(w, res) {
  const r = res.reading;
  header(w, res, 12);
  w.addSpacer(6);
  const body = w.addStack();
  body.spacing = 10;
  const left = body.addStack();
  left.layoutVertically();
  addText(left, r.temp === null ? "—" : `${Math.round(r.temp)}°F`, 36, "heavy", tempColor(r.temp));
  addText(left, `Feels ${deg(feelsLike(r))}`, 11, "semi", RC.text);
  addText(left, `Hum ${r.hum === null ? "—" : `${Math.round(r.hum)}%`} · Dew ${deg(r.dew)}`, 10, "", RC.label);
  const right = body.addStack();
  right.layoutVertically();
  right.spacing = 4;
  // Two rows across the full width (owner, 14 Dec 2026): wind and today's high/low; rain, rain rate
  // and pressure
  const top = right.addStack();
  top.spacing = 4;
  tile(top, "Wind", windText(r, "long"), r.wavg10 !== null ? `10-min avg ${Math.round(r.wavg10)} mph` : null, RC.text, true);
  const hl = res.hilo;
  tile(top, "Today hi / lo", hl ? `${deg(hl.hi)} / ${deg(hl.lo)}` : "—",
    hl ? (sinceMidnightMin(hl.first) > 60 ? `since ${timeText(hl.first)}` : `${hl.n} reading${hl.n > 1 ? "s" : ""}`) : "no reading today", RC.text, true);
  const row = right.addStack();
  row.spacing = 4;
  // Each bottom tile has a second line, so the three are the same height, and the rate's unit sits
  // on it so the number is drawn at full size (owner, 14 Dec 2026)
  const r2 = (v) => (v === null ? "—" : v.toFixed(2));
  // "Today 0.00 in" (owner's review of #149, Dec 2026: "today 0.00" had no unit); not reported: "Today —"
  if (r.rain24 !== null) tile(row, "Rain 24 h", inch(r.rain24), `Today ${inch(r.rainDay)}`, RC.text, true);
  else tile(row, "Rain today", inch(r.rainDay), r.rainMonth !== null ? `month ${r2(r.rainMonth)}` : "in", RC.text, true);
  tile(row, "Rain rate", r2(r.rainRate), "in/h", r.rainRate ? RC.warn : RC.text, true);
  const tr = trendText(r.barTrend);
  tile(row, "Pressure", r.bar === null ? "—" : `${r.bar.toFixed(2)} ${trendArrow(tr)}`.trim(), tr || null, RC.text, true);
  w.addSpacer();
  const f = w.addStack();
  const a = ageLine(res, true);
  addText(f, a.text, 9, "", a.color, 0.6);
  f.addSpacer();
  addText(f, NOT_METAR, 8, "", RC.label, 0.6);
}

function buildLarge(w, res) {
  const r = res.reading;
  header(w, res, 14);
  w.addSpacer(8);
  const top = w.addStack();
  top.centerAlignContent();
  addText(top, r.temp === null ? "—" : `${Math.round(r.temp)}°F`, 48, "heavy", tempColor(r.temp));
  top.addSpacer(12);
  const side = top.addStack();
  side.layoutVertically();
  addText(side, `Feels ${deg(feelsLike(r))}`, 14, "semi", RC.text);
  addText(side, `Humidity ${r.hum === null ? "—" : `${Math.round(r.hum)}%`}`, 12, "", RC.text);
  addText(side, `Dew point ${deg(r.dew)}`, 12, "", RC.text);
  top.addSpacer();
  w.addSpacer(10);
  const rows = [
    [["Wind", windText(r, false), r.wdir !== null && r.wspd ? `from ${Math.round(r.wdir)}°` : null],
     ["Gust (10 min)", r.gust === null ? "—" : `${Math.round(r.gust)} mph`, r.wavg10 !== null ? `avg ${Math.round(r.wavg10)} mph` : null]],
    [["Rain today", inch(r.rainDay), r.rain24 !== null ? `24 h: ${inch(r.rain24)}` : null],
     ["Rain rate", r.rainRate === null ? "—" : `${r.rainRate.toFixed(2)} in/h`, r.rainMonth !== null ? `month ${inch(r.rainMonth)}` : null]],
    [["Pressure", r.bar === null ? "—" : `${r.bar.toFixed(2)} inHg`, trendText(r.barTrend) ? `${trendArrow(trendText(r.barTrend))} ${trendText(r.barTrend)} (3 h)` : null],
     ["Sun", r.solar === null && r.uv === null ? "—" : [r.solar !== null ? `${Math.round(r.solar)} W/m²` : "", r.uv !== null ? `UV ${r.uv.toFixed(1)}` : ""].filter(Boolean).join(" · "), r.rainYear !== null ? `rain year ${inch(r.rainYear)}` : null]],
  ];
  rows.forEach((pair, i) => {
    if (i) w.addSpacer(6);
    const line = w.addStack();
    line.spacing = 6;
    for (const [l, v, s] of pair) {
      tile(line, l, v, s, l === "Rain rate" && r.rainRate ? RC.warn : RC.text);
    }
  });
  w.addSpacer();
  const a = ageLine(res, true);
  addText(w, a.text, 10, "", a.color, 0.6);
  if (res.saved && res.why) addText(w, `Live reading not received: ${res.why}`, 9, "", RC.warn, 0.6);
  addText(w, `${NOT_METAR} · Davis WeatherLink`, 9, "", RC.label, 0.6);
}

function errorWidget(msg, station) {
  const w = base();
  addText(w, `🌡 ${station && station.name ? station.name.toUpperCase() : "TDW RANCH"}`, 11, "bold", RC.label, 0.6);
  w.addSpacer(8);
  const e = w.addText(`⚠️ ${msg}`);
  e.font = Font.systemFont(11);
  e.textColor = RC.warn;
  e.lineLimit = 4;
  w.addSpacer();
  addText(w, NOT_METAR, 8, "", RC.label, 0.6);
  w.refreshAfterDate = new Date(Date.now() + 5 * 60000);
  return w;
}

function widgetSize(fam) {
  const f = fam || (config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE);
  return f === "small" ? "small" : f === "medium" ? "medium" : "large";
}
async function build(fam) {
  const res = await getReading();
  if (res.error) return errorWidget(res.error, res.station);
  const w = base();
  const size = widgetSize(fam);
  if (size === "small") buildSmall(w, res);
  else if (size === "medium") buildMedium(w, res);
  else buildLarge(w, res);
  return w;
}

// ---------- Setup (run in the Scriptable app) ----------
async function ask(title, message, actions, cancel = "Cancel") {
  const a = new Alert();
  a.title = title;
  a.message = message;
  for (const x of actions) a.addAction(x);
  if (cancel) a.addCancelAction(cancel);
  return a.presentSheet ? a.presentSheet() : a.presentAlert();
}
async function enterKey() {
  const a = new Alert();
  a.title = "WeatherLink API key";
  a.message = "On weatherlink.com, signed in with the account that sees your station: Account, then \"Generate v2 Key\". Paste the API Key and API Secret. They're kept in Scriptable's Keychain on this device only.";
  a.addTextField("API Key", kcGet(KC_KEY) || "");
  a.addSecureTextField("API Secret", "");
  a.addAction("Save");
  a.addCancelAction("Cancel");
  if ((await a.presentAlert()) !== 0) return false;
  const key = a.textFieldValue(0).trim(), secret = a.textFieldValue(1).trim();
  if (!key || !secret) { await ask("Not saved", "Both the API Key and the API Secret are needed.", ["OK"], null); return false; }
  const s = await wl("stations", key, secret);
  if (!s.data) {
    const why = s.fail === "auth" ? "WeatherLink didn't accept that API Key and Secret. Check both (copy them again from weatherlink.com/account) and try again." : FAIL_TEXT[s.fail] || "WeatherLink didn't answer";
    await ask("Not saved", why, ["OK"], null); return false;
  }
  Keychain.set(KC_KEY, key);
  Keychain.set(KC_SECRET, secret);
  const list = stationList(s.data);
  writeJson("tdw-ranch-stations.json", { t: Date.now(), stations: list });
  return list;                            // the station list just read: the first pick uses it (no second request)
}
// known: the station list just read with the key (first setup); otherwise it's asked for again
async function pickStation(known) {
  let list = Array.isArray(known) ? known : null;
  if (!list) {
    const key = kcGet(KC_KEY), secret = kcGet(KC_SECRET);
    if (!key || !secret) return false;
    const s = await wl("stations", key, secret);
    if (!s.data) { await ask("Stations", FAIL_TEXT[s.fail] || "WeatherLink didn't answer", ["OK"], null); return false; }
    list = stationList(s.data);
    writeJson("tdw-ranch-stations.json", { t: Date.now(), stations: list });
  }
  if (!list.length) { await ask("Stations", "This WeatherLink account has no stations.", ["OK"], null); return false; }
  const i = await ask("Which station?", "Shown on TDW Ranch widgets with no Parameter.", list.map((x) => (x.place ? `${x.name} — ${x.place}` : x.name)));
  if (i < 0 || i >= list.length) return false;
  writeJson(CHOICE_FILE, { id: list[i].id, name: list[i].name, place: list[i].place });
  return true;
}
async function runInApp() {
  if (!kcGet(KC_KEY) || !kcGet(KC_SECRET)) { const list = await enterKey(); if (!list) return; if (!(await pickStation(list))) return; }
  else if (!readJson(CHOICE_FILE) && !PARAM) { if (!(await pickStation())) return; }
  for (;;) {
    const choice = readJson(CHOICE_FILE);
    const i = await ask("TDW Ranch", choice ? `Station: ${choice.name}` : "No station picked yet",
      ["Preview small", "Preview medium", "Preview large", "Pick another station", "Enter the API key again", "Remove the saved key"], "Done");
    if (i < 0) return;
    if (i <= 2) {
      const fam = ["small", "medium", "large"][i];
      const w = await build(fam);
      await (fam === "small" ? w.presentSmall() : fam === "medium" ? w.presentMedium() : w.presentLarge());
    } else if (i === 3) await pickStation();
    else if (i === 4) await enterKey();
    else if (i === 5) {
      if ((await ask("Remove the saved key?", "TDW Ranch widgets will stop until a key is entered again.", ["Remove"])) === 0) {
        try { Keychain.remove(KC_KEY); Keychain.remove(KC_SECRET); } catch (e) { /* already gone */ }
      }
    }
  }
}

// ---------- Run ----------
if (IN_WIDGET) {
  let widget;
  try { widget = await build(); }
  catch (e) { console.log(String(e && e.stack || e)); widget = errorWidget(`Script error: ${String(e && e.message || e).slice(0, 80)}`); }
  Script.setWidget(widget);
} else {
  try { await runInApp(); } catch (e) { console.log(String(e && e.stack || e)); }
}
Script.complete();
