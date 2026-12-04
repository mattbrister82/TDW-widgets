// ---------- Settings ----------
const REFRESH_MINUTES = 30;
const UPCOMING_HRS = 24;        // NOTAMs and TFRs starting within this many hours are shown (marked with their start)
const TFR_RADIUS_NM = 50;       // TFRs whose edge is within this distance
const TFR_NEAR_NM = 5;          // ...within this (or over the airport): red
const MAX_CACHE_HOURS = 12;     // offline: use saved NOTAMs up to this old (marked "Cached")
const TFR_CACHE_HOURS = 6;      // offline: use the saved TFR list up to this old (marked "Cached")
const MAX_NOTAM_PAGES = 30;     // NOTAM Search returns 30 per page: 900 NOTAMs; more = marked incomplete
const TFR_PARALLEL = 6;         // TFR detail downloads at a time
const TFR_TIME_BUDGET_S = 18;   // stop starting new TFR downloads after this (marked incomplete; cached for next time)
const PREVIEW_SIZE = "large";   // size shown when run inside the Scriptable app
const NOTAM_URL = "https://notams.aim.faa.gov/notamSearch/search";
const TFR_LIST_URL = "https://tfr.faa.gov/tfrapi/exportTfrList";
const TFR_DETAIL_URL = (id) => `https://tfr.faa.gov/download/detail_${id.replace("/", "_")}.xml`;

// Categories, in priority order. Within the same severity, earlier categories come first.
const CATS = {
  rwy:   { label: "Runway",     big: "RUNWAY",     order: 0 },
  twy:   { label: "Taxiway",    big: "TAXIWAY",    order: 1 },
  lgt:   { label: "Lighting",   big: "LIGHTING",   order: 2 },
  fuel:  { label: "Fuel",       big: "FUEL",       order: 3 },
  nav:   { label: "Nav, weather and radio", big: "NAV/WX/COM", order: 4 },
  tfr:   { label: "TFR",        big: "TFR",        order: 5 },
  other: { label: "Other",      big: "NOTAM",      order: 6 },
};
const SEV = { red: 2, orange: 1, info: 0 };

// ---------- Colors ----------
const COL = {
  bg1: new Color("#1E293B"), bg2: new Color("#0F172A"), card: new Color("#FFFFFF", 0.08),
  label: new Color("#94A3B8"), text: new Color("#E2E8F0"), white: Color.white(),
  red: new Color("#F87171"), orange: new Color("#FBBF77"), green: new Color("#86EFAC"),
  redBg: new Color("#F87171", 0.2), orangeBg: new Color("#FBBF77", 0.16),
};
const sevColor = (s) => (s === "red" ? COL.red : s === "orange" ? COL.orange : COL.text);

// ---------- NOTAMs (FAA NOTAM Search) ----------
// The public NOTAM Search site's own search request (no key). Unofficial: the FAA can
// change it. Checked against real answers (Dec 2026): 30 NOTAMs per page; startRecordCount,
// endRecordCount and totalNotamCount give the paging; a wrong code answers with "error"
// ("Invalid location(s)"), never an empty list.
// Returns { list, complete }. Throws when the very first page fails or looks wrong.
async function searchNotams(id) {
  const list = [];
  let offset = 0, total = null, complete = false;
  for (let page = 0; page < MAX_NOTAM_PAGES; page++) {
    const req = new Request(NOTAM_URL);
    req.method = "POST";
    req.timeoutInterval = 10;
    req.headers = { "Content-Type": "application/x-www-form-urlencoded" };
    req.body = `searchType=0&designatorsForLocation=${encodeURIComponent(id)}&sortColumns=5%20false&sortDirection=true&offset=${offset}&notamsOnly=false`;
    let j;
    try { j = await req.loadJSON(); } catch (e) { if (!page) throw e; break; }   // later page failed: partial
    if (!j || typeof j !== "object" || !Array.isArray(j.notamList) || (j.error && String(j.error).trim())) {
      if (!page) throw new Error(j && j.error ? String(j.error) : "unexpected NOTAM answer");
      break;
    }
    const tot = num(j.totalNotamCount), end = num(j.endRecordCount);
    if (tot === null || end === null) { if (!page) throw new Error("NOTAM answer without counts"); break; }
    total = tot;
    list.push(...j.notamList);
    if (end >= total) { complete = list.length >= total; break; }
    if (end <= offset || !j.notamList.length) break;      // no progress: stop, incomplete
    offset = end;
  }
  return { list, complete, total };
}

// NOTAM state: "current" (complete download), "incomplete" (some pages missing),
// "cached" (saved complete copy, offline) or "unavailable".
async function fetchNotams() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `notam-${STATION}.json`);
  const saved = () => {
    const c = readJson(fm, cache);
    const age = c ? Date.now() - num(c.t) : NaN;
    return c && Array.isArray(c.list) && c.complete && age >= 0 && age <= MAX_CACHE_HOURS * 3600000 ? c : null;
  };
  try {
    const r = await searchNotams(STATION);
    const t = Date.now();
    if (r.complete) { writeJson(fm, cache, { t, list: r.list, complete: true }); return { state: "current", list: r.list, t }; }
    // Partial: never replaces a complete saved copy; shown, marked incomplete
    return { state: "incomplete", list: r.list, t, got: r.list.length, total: r.total };
  } catch (e) {
    console.log(`NOTAMs: ${e}`);
    const c = saved();
    if (c) return { state: "cached", list: c.list, t: c.t };
    return { state: "unavailable", list: [], t: null, why: String(e && e.message || e) };
  }
}

// "12/08/2026 1400" (UTC) -> epoch ms. "PERM" -> Infinity. Anything else -> NaN.
function notamTime(s) {
  const t = String(s || "").trim().toUpperCase();
  if (t.startsWith("PERM")) return Infinity;
  const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2})(\d{2})/);
  return m ? Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5]) : NaN;
}

const OUT = /\b(U\/S|OTS|OUT OF SERVICE|UNUSBL|UNUSABLE|UNMNT|UNMONITORED|INOP|NOT AVBL|UNAVBL|DECOMMISSIONED|CMSND? NOT)\b/;
const LIGHTS = /\b(LGT|LGTS|LIGHT|LIGHTS|LIRL|MIRL|HIRL|REIL|PAPI|VASI|VGSI|ALS|ALSF|MALS|MALSR|MALSF|ODALS|SSALR|RAIL|RCLS|TDZL|CL|PCL|BCN|BEACON|ABN|WIND CONE|WDI)\b/;
const NAVAIDS = /\b(ILS|LOC|GS|GP|VOR|VORTAC|DME|NDB|TACAN|OM|MM|IM|LDA|SDF|GPS|WAAS|RNAV|LPV)\b/;
// Weather stations and radio frequencies (AWOS/ASOS/ATIS, CTAF, tower, approach, RCO ...)
const WXCOM = /\b(AWOS|ASOS|AWSS|ATIS|AUTOMATED WX|WX BCST|WEATHER|FREQ|FREQUENCY|CTAF|UNICOM|TWR|GND|APCH|DEP|CLNC|RCO|GCO|FSS|COM|ARTCC)\b/;
const FUEL = /\b(FUEL|FU|100LL|JET ?A|JETA|AVGAS|MOGAS|SELF[- ]SERVE)\b/;
const OTHERKW = ["OBST", "IAP", "ODP", "SID", "STAR", "CHART", "DATA", "ROUTE", "SPECIAL", "SECURITY", "VFP", "DVA"];
const PROC_OUT = /\b(NA|NOT AUTHORIZED|NOT AVBL|UNAVBL|UNUSBL|UNUSABLE|SUSPENDED|NOT AUTH)\b/;

// Category and severity for one NOTAM, from its keyword and text.
function classify(n) {
  const kw = String(n.keyword || "").toUpperCase();
  const t = String(n.traditionalMessageFrom4thWord || n.traditionalMessage || "").toUpperCase();
  if (/\b(AD|AP) (AP )?CLSD\b/.test(t)) return { cat: "rwy", sev: "red", head: "AIRPORT CLOSED" };
  if (OTHERKW.includes(kw) || /^(OBST|IAP|ODP|SID|STAR|CHART)\b/.test(t)) {
    // Procedures not available, and unlit obstacles, are worth seeing; the rest is reference
    if (["IAP", "ODP", "SID", "STAR"].includes(kw) && PROC_OUT.test(t)) return { cat: "other", sev: "orange", head: "PROCEDURE LIMITED" };
    // Obstacle light out: worth seeing within 5 nm ("(1.8NM W F21)"); farther ones are reference
    const od = num((t.match(/\((\d+(?:\.\d+)?)\s*NM\b/) || [])[1]);
    if (kw === "OBST" && LIGHTS.test(t) && OUT.test(t) && (od === null || od <= 5)) return { cat: "other", sev: "orange", head: "OBSTACLE UNLIT" };
    return { cat: "other", sev: "info" };
  }
  if (LIGHTS.test(t) && OUT.test(t)) return { cat: "lgt", sev: "orange" };
  if ((kw === "NAV" || NAVAIDS.test(t)) && OUT.test(t)) return { cat: "nav", sev: "orange" };
  if ((kw === "COM" || WXCOM.test(t)) && OUT.test(t)) return { cat: "nav", sev: "orange" };
  if (FUEL.test(t)) return { cat: "fuel", sev: /\b(NOT AVBL|UNAVBL|U\/S|OTS|LTD|LIMITED|OUT OF SERVICE|NO)\b/.test(t) ? "orange" : "info" };
  if (kw === "RWY" || /^RWY\b/.test(t)) return /\bCLSD\b/.test(t) ? { cat: "rwy", sev: "red", head: "RUNWAY CLOSED" } : { cat: "rwy", sev: "orange" };
  if (kw === "TWY" || /^TWY\b/.test(t)) return /\bCLSD\b/.test(t) ? { cat: "twy", sev: "orange", head: "TAXIWAY CLOSED" } : { cat: "twy", sev: "info" };
  if (kw === "NAV") return { cat: "nav", sev: "info" };
  return { cat: "other", sev: OUT.test(t) ? "orange" : "info" };
}

// Short plain-English text: "RWY 13/31 closed", "AWOS out of service"
const WORDS = [
  [/\bAUTOMATED WX BCST SYSTEM\b/g, "AWOS/ASOS"], [/\bCLSD\b/g, "closed"], [/\b(U\/S|OTS|OUT OF SERVICE|UNSVC)\b/g, "out of service"],
  [/\bUNAVBL\b|\bNOT AVBL\b/g, "not available"], [/\bAVBL\b/g, "available"], [/\bBTN\b/g, "between"], [/\bAND\b/g, "and"], [/\bEXC\b/g, "except"],
  [/\bUNUSBL\b/g, "unusable"], [/\bLGT\b/g, "lights"], [/\bTFC\b/g, "traffic"], [/\bACFT\b/g, "aircraft"], [/\bTO\b/g, "to"],
  [/\bLDG\b/g, "landing"], [/\bTKOF\b/g, "takeoff"], [/\bWI\b/g, "within"], [/\bDLY\b/g, "daily"], [/\bFT\b/g, "ft"],
];
function plain(n) {
  let t = String(n.traditionalMessageFrom4thWord || n.traditionalMessage || "").replace(/\s+/g, " ").trim();
  t = t.replace(/\s*\d{10}-(\d{10}(EST)?|PERM)\s*$/i, "");     // trailing validity group
  t = t.replace(/^(SVC|NAV|AD|OBST|COM|AIRSPACE)\s+/, "");       // leading keyword (RWY/TWY kept)
  for (const [re, w] of WORDS) t = t.replace(re, w);
  return t;
}

// NOTAMs that matter now: active, or starting within UPCOMING_HRS. Status other than
// "Active" or cancelled/expired flags drop a NOTAM. Kept, and flagged, rather than dropped:
// unreadable dates (shown as "dates unclear"), and an estimated end time (EST) that has
// passed: the NOTAM is still listed as active, so it may well still apply.
function notamItems(list, now) {
  const items = [];
  const seen = new Set();
  for (const n of list || []) {
    if (!n || n.cancelledOrExpired === true || !/^active$/i.test(String(n.status || "Active"))) continue;
    const key = `${n.icaoId || ""}|${n.facilityDesignator || ""}|${n.notamNumber || n.transactionID || JSON.stringify(n).slice(0, 80)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const start = notamTime(n.startDate), end = notamTime(n.endDate);
    const endEst = /EST/i.test(String(n.endDate || ""));
    const badDates = !Number.isFinite(start) || Number.isNaN(end);
    if (!badDates) {
      if (end <= now && !endEst) continue;                        // over
      if (start > now + UPCOMING_HRS * 3600000) continue;         // too far ahead
    }
    const c = classify(n);
    const daily = /\b(DLY|DAILY|MON|TUE|WED|THU|FRI|SAT|SUN)\b.*\d{4}-\d{4}/.test(String(n.traditionalMessageFrom4thWord || ""));
    items.push({ ...c, sev: badDates && c.sev === "info" ? "orange" : c.sev, text: plain(n), start: badDates ? now : start,
      end: badDates ? NaN : end, endEst, estPassed: !badDates && endEst && end <= now, badDates, daily,
      active: badDates || start <= now, id: n.notamNumber });
  }
  return items;
}

// ---------- TFRs (tfr.faa.gov) ----------
// The TFR list (tfr.faa.gov/tfrapi/exportTfrList) has no positions, so every TFR's detail
// (download/detail_N_NNNN.xml) is read; details are saved, so after the first run only new
// TFRs are downloaded. Checked against real files (Dec 2026): each area is a <TFRAreaGroup>
// with the FAA's own merged outline (<abdMergedArea>, circles and arcs already as points),
// UTC times (dateEffective/dateExpire), and altitudes with FT/FL units and HEI (AGL) or
// ALT (MSL) references. A few national notices (e.g. Washington DC security rules, nationwide
// drone rules) have no outline at all: they're counted and shown as not mapped.
const tag = (x, name) => [...x.matchAll(new RegExp(`<${name}>([^<]*)</${name}>`, "g"))].map((m) => m[1]);
const coord = (s) => { const m = String(s).match(/^([\d.]+)([NSEW])$/); return m ? (+m[1]) * (/[SW]/.test(m[2]) ? -1 : 1) : NaN; };

// Distance (nm) from p to the edge of a polygon, 0 when p is inside, and the bearing to
// the nearest point. Flat projection around p: plenty accurate within 50 nm.
function polyDist(p, poly) {
  const k = Math.cos((p.lat * Math.PI) / 180);
  const xy = poly.map((v) => [(v.lon - p.lon) * 60 * k, (v.lat - p.lat) * 60]);
  let inside = false, best = Infinity, bx = 0, by = 0;
  for (let i = 0, j = xy.length - 1; i < xy.length; j = i++) {
    const [x1, y1] = xy[j], [x2, y2] = xy[i];
    if ((y2 > 0) !== (y1 > 0) && 0 < ((x1 - x2) * (0 - y2)) / (y1 - y2) + x2) inside = !inside;
    const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
    const u = L ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / L)) : 0;
    const cx = x1 + u * dx, cy = y1 + u * dy, d = Math.hypot(cx, cy);
    if (d < best) { best = d; bx = cx; by = cy; }
  }
  const brg = ((Math.atan2(bx, by) * 180) / Math.PI + 360) % 360;
  return { d: inside ? 0 : best, brg };
}
const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const dirOf = (b) => DIRS[Math.round(b / 45) % 8];

// "SFC", "3,500′ MSL", "400′ AGL", "FL180", "UNL"
function altText(v, uom, ref, low) {
  const n = num(v);
  if (n === null) return "?";
  if (low && n === 0) return "SFC";
  if (!low && n >= 99999) return "UNL";
  if (String(uom).toUpperCase() === "FL") return `FL${String(n).padStart(3, "0")}`;
  return `${n.toLocaleString("en-US")}′${String(ref).toUpperCase() === "HEI" ? " AGL" : " MSL"}`;
}
const titleCase = (s) => String(s || "").toLowerCase().replace(/\b\w+/g, (w) => (["vip", "uas", "dc"].includes(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));

async function loadTfrDetail(fm, id) {
  const dir = fm.joinPath(fm.documentsDirectory(), "notam-tfr");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* cache optional */ }
  const path = fm.joinPath(dir, `${id.replace("/", "_")}.xml`);
  try {
    // A TFR number's details don't change (changes come as a new NOTAM number); 24 h keeps the folder tidy
    if (fm.fileExists(path) && Date.now() - fm.modificationDate(path).getTime() < 24 * 3600000) return fm.readString(path);
  } catch (e) { /* re-download */ }
  const req = new Request(TFR_DETAIL_URL(id));
  req.timeoutInterval = 10;
  const x = await req.loadString();
  if (!/<TFRAreaGroup>/.test(x)) throw new Error("bad TFR detail");
  try { fm.writeString(path, x); } catch (e) { /* cache optional */ }
  return x;
}

// TFR state: "current", "incomplete" (some details couldn't be read), "cached" (saved list,
// offline) or "unavailable" (no list, or no airport position to measure from).
async function tfrList(fm) {
  const cache = fm.joinPath(fm.documentsDirectory(), "notam-tfr-list.json");
  try {
    const req = new Request(TFR_LIST_URL);
    req.timeoutInterval = 10;
    const list = await req.loadJSON();
    if (!Array.isArray(list) || list.some((x) => !x || !x.notam_id)) throw new Error("unexpected TFR list");
    writeJson(fm, cache, { t: Date.now(), list });
    return { list, t: Date.now(), cached: false };
  } catch (e) {
    console.log(`TFR list: ${e}`);
    const c = readJson(fm, cache);
    const age = c ? Date.now() - num(c.t) : NaN;
    if (c && Array.isArray(c.list) && age >= 0 && age <= TFR_CACHE_HOURS * 3600000) return { list: c.list, t: c.t, cached: true };
    return null;
  }
}

async function fetchTfrs(now) {
  if (num(SITE.lat) === null || num(SITE.lon) === null || Math.abs(SITE.lat) > 90 || Math.abs(SITE.lon) > 180) {
    return { state: "unavailable", items: [], t: null, why: "no airport position" };
  }
  const here = { lat: SITE.lat, lon: SITE.lon };
  const fm = FileManager.local();
  const L = await tfrList(fm);
  if (!L) return { state: "unavailable", items: [], t: null, why: "TFR list unavailable" };
  const items = [];
  let failed = 0, skipped = 0, unmapped = 0;
  const t0 = Date.now();
  const queue = [...L.list];
  const one = async (t) => {
    let x;
    try { x = await loadTfrDetail(fm, t.notam_id); } catch (e) { failed++; return; }
    const uas = /^UAS/i.test(String(t.type || ""));
    let best = null, areas = 0, mapped = 0;
    for (const g of x.split("<TFRAreaGroup>").slice(1)) {
      const area = (g.split("<abdMergedArea>")[1] || "").split("</abdMergedArea>")[0];
      const lats = tag(area, "geoLat"), lons = tag(area, "geoLong");
      const poly = lats.map((la, i) => ({ lat: coord(la), lon: coord(lons[i]) }));
      if (poly.length < 3 || poly.some((v) => !Number.isFinite(v.lat) || !Number.isFinite(v.lon))) continue;
      mapped++;
      const eff = Date.parse(`${tag(g, "dateEffective")[0] || ""}Z`), exp = Date.parse(`${tag(g, "dateExpire")[0] || ""}Z`);
      if (Number.isFinite(exp) && exp <= now) continue;
      if (Number.isFinite(eff) && eff > now + UPCOMING_HRS * 3600000) continue;
      const r = polyDist(here, poly);
      if (r.d > TFR_RADIUS_NM) continue;
      areas++;
      const active = !Number.isFinite(eff) || eff <= now;
      // Each area on its own (its own altitudes and times); the one shown: active before
      // upcoming, then nearest
      if (best && (best.active && !active || (best.active === active && best.d <= r.d))) continue;
      best = { ...r, eff, exp, active, sched: /TRUE/i.test(tag(g, "isScheduledTfrArea")[0] || ""),
        alt: `${altText(tag(g, "valDistVerLower")[0], tag(g, "uomDistVerLower")[0], tag(g, "codeDistVerLower")[0], true)}–` +
          `${altText(tag(g, "valDistVerUpper")[0], tag(g, "uomDistVerUpper")[0], tag(g, "codeDistVerUpper")[0], false)}` };
    }
    if (!mapped) { unmapped++; return; }
    if (!best) return;
    const where = best.d < 0.5 ? "over the airport" : `${Math.round(best.d)} nm ${dirOf(best.brg)}`;
    items.push({ cat: "tfr", sev: uas ? "info" : best.d <= TFR_NEAR_NM ? "red" : "orange", head: uas ? "UAS-ONLY TFR" : "TFR",
      text: `${uas ? "Drone-only" : titleCase(t.type)} TFR ${where}`, sub: `${best.alt}${areas > 1 ? ` · ${areas} areas` : ""}${best.sched ? " · scheduled times" : ""}`,
      d: best.d, start: Number.isFinite(best.eff) ? best.eff : now, end: Number.isFinite(best.exp) ? best.exp : Infinity,
      active: best.active, id: t.notam_id });
  };
  const worker = async () => {
    while (queue.length) {
      if ((Date.now() - t0) / 1000 > TFR_TIME_BUDGET_S) { skipped += queue.length; queue.length = 0; return; }
      await one(queue.shift());
    }
  };
  await Promise.all(Array.from({ length: TFR_PARALLEL }, worker));
  const missing = failed + skipped;
  return { state: L.cached ? "cached" : missing ? "incomplete" : "current", items, t: L.t, missing, unmapped };
}

// ---------- Ordering and text ----------
function sortItems(items) {
  // Red before orange before reference; within each, active before upcoming, then category order
  return items.sort((a, b) => SEV[b.sev] - SEV[a.sev] || (b.active - a.active) || CATS[a.cat].order - CATS[b.cat].order ||
    (a.d ?? 0) - (b.d ?? 0) || a.start - b.start);
}

// "6 PM", "Fri 6 PM", "Dec 18"
function whenText(ms) {
  const d = new Date(ms), now = new Date();
  const df = new DateFormatter();
  df.dateFormat = d.getMinutes() ? "h:mm a" : "h a";
  const time = df.string(d);
  if (d.toDateString() === now.toDateString()) return time;
  if (Math.abs(ms - now.getTime()) < 6 * 86400000) { df.dateFormat = "EEE"; return `${df.string(d)} ${time}`; }
  df.dateFormat = d.getFullYear() === now.getFullYear() ? "MMM d" : "MMM d, yyyy";
  return df.string(d);
}
// "until Fri 6 PM", "until ~Fri 6 PM" (estimated end), "permanent", "starts Mon 8 AM"
function timeText(it) {
  if (it.badDates) return "dates unclear: see NOTAM";
  if (it.estPassed) return "est. end passed, still listed";
  if (!it.active) return `starts ${whenText(it.start)}`;
  if (it.daily) return `${it.end === Infinity ? "permanent" : `until ${it.endEst ? "~" : ""}${whenText(it.end)}`} · see times`;
  if (it.end === Infinity) return it.cat === "tfr" ? "until further notice" : "permanent";
  return `until ${it.endEst ? "~" : ""}${whenText(it.end)}`;
}
// Very short tag for the small widget's "+" line: "TWY K", "AWOS", "TFR 24 nm"
function shortTag(it) {
  if (it.cat === "tfr") return it.d < 0.5 ? "TFR here" : `TFR ${Math.round(it.d)} nm`;
  const m = it.text.match(/^(RWY|TWY) ([A-Z0-9/]+)/);
  if (m) return `${m[1]} ${m[2]}`;
  const k = it.text.match(/\b(AWOS\/ASOS|AWOS|ASOS|ATIS|CTAF|UNICOM|TWR|APCH|RCO|VOR|ILS|LOC|GS|DME|NDB|GPS)\b/);
  if (k) return k[1];
  return it.text.split(/[ ,.]/).slice(0, 2).join(" ");
}

// ---------- Widget ----------
function txt(stack, str, size, weight, color, lines = 1) {
  const t = stack.addText(str);
  t.font = weight === "heavy" ? Font.heavySystemFont(size) : weight === "bold" ? Font.boldSystemFont(size)
    : weight === "semi" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = lines;
  t.minimumScaleFactor = 0.7;
  return t;
}

function widgetSize() {
  const fam = config.runsInWidget ? config.widgetFamily : PREVIEW_SIZE;
  return ["large", "extraLarge"].includes(fam) ? "large" : fam === "medium" ? "medium" : "small";
}

// ---------- Source status ----------
// Times on the widget are the phone's local time; the zone is shown with the update time.
function clock(ms, zone = false) {
  const df = new DateFormatter();
  df.dateFormat = zone ? "h:mm a zzz" : "h:mm a";
  return df.string(new Date(ms));
}
const ageText = (ms) => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 60 ? `${m} min old` : `${Math.round(m / 60)} h old`; };
// "NOTAMs 8:05 PM", "NOTAMs cached 2 h old", "NOTAMs incomplete (60 of 135)", "NOTAMs unavailable"
function srcText(name, s) {
  if (s.state === "current") return `${name} ${clock(s.t)}`;
  if (s.state === "cached") return `${name} cached ${ageText(s.t)}`;
  if (s.state === "incomplete") return name === "NOTAMs" && s.total ? `${name} partial (${s.got} of ${s.total})`
    : `${name} partial${s.missing ? ` (${s.missing} unread)` : ""}`;
  return `${name} unavailable`;
}
const srcOk = (s) => s.state === "current";
// One footer line: both sources, then "times CST"
function sourcesLine(ctx) {
  const parts = [srcText("NOTAMs", ctx.notam), srcText("TFRs", ctx.tfr)];
  return `${parts.join(" · ")} · times ${clock(Date.now(), true).split(" ").pop()}`;
}
const allOk = (ctx) => srcOk(ctx.notam) && srcOk(ctx.tfr);

function header(w, ctx, right) {
  const h = w.addStack();
  h.centerAlignContent();
  txt(h, `📋 ${LABEL} NOTAMs`, 13, "bold", COL.white);
  h.addSpacer();
  txt(h, right, 10, "", COL.label);
}

function footer(w, ctx, size = 10) {
  txt(w, `${allOk(ctx) ? "" : "⚠️ "}${sourcesLine(ctx)}`, size, "", allOk(ctx) ? COL.label : COL.orange, 2);
}

// "No priority NOTAMs" is said only when both sources are current and complete
function allClear(ctx) {
  if (!srcOk(ctx.notam)) return { text: ctx.notam.state === "unavailable" ? "NOTAMs unavailable" : "Check NOTAMs", color: COL.orange };
  if (!srcOk(ctx.tfr)) return { text: "TFR check incomplete", color: COL.orange };
  return { text: "No priority NOTAMs", color: COL.green };
}

// Small: the single most important item, big; the next ones as short tags
function buildSmall(w, ctx) {
  const top = ctx.items.filter((i) => i.sev !== "info");
  const act = ctx.items.filter((i) => i.active).length;
  header(w, ctx, `${act}`);
  w.addSpacer(8);
  if (!top.length) {
    const c = allClear(ctx);
    txt(w, c.text, 15, "heavy", c.color, 2);
    w.addSpacer(2);
    txt(w, !allOk(ctx) ? "Get a full briefing" : ctx.items.length ? `${ctx.items.length} other` : `None now or within ${UPCOMING_HRS} h`, 11, "", COL.label);
  } else {
    const it = top[0];
    txt(w, it.head || CATS[it.cat].big, 11, "bold", sevColor(it.sev));
    txt(w, it.text, 16, "heavy", COL.white, 2);
    if (it.sub) txt(w, it.sub, 11, "semi", COL.text);           // TFR altitudes
    txt(w, timeText(it), 11, "", COL.label);
    if (top.length > 1) {
      w.addSpacer(3);
      txt(w, `+ ${top.slice(1, 4).map(shortTag).join(" · ")}${top.length > 4 ? " …" : ""}`, 11, "semi", COL.orange);
    }
  }
  w.addSpacer();
  footer(w, ctx, 9);
}

// Medium: the three most important items, each with when it ends
function buildMedium(w, ctx) {
  const shown = ctx.items.slice(0, 3);
  const more = ctx.items.length - shown.length;
  header(w, ctx, more > 0 ? `+${more} more` : "");
  w.addSpacer(7);
  if (!shown.length) {
    const c = allClear(ctx);
    txt(w, c.text === "No priority NOTAMs" ? "No NOTAMs" : c.text, 15, "heavy", c.color);
    w.addSpacer(2);
    txt(w, allOk(ctx) ? `None now or within ${UPCOMING_HRS} h` : "Can't confirm: get a full briefing", 11, "", COL.label);
  }
  shown.forEach((it, i) => {
    if (i > 0) w.addSpacer(4);
    const row = w.addStack();
    row.centerAlignContent();
    const bar = row.addStack();
    bar.size = new Size(3, 26);
    bar.backgroundColor = it.sev === "info" ? COL.card : sevColor(it.sev);
    row.addSpacer(7);
    const body = row.addStack();
    body.layoutVertically();
    txt(body, it.text, 12, "semi", it.sev === "info" ? COL.text : COL.white);
    txt(body, `${it.active ? "" : "Upcoming · "}${CATS[it.cat].label}${it.sub ? ` · ${it.sub}` : ""} · ${timeText(it)}`, 10, "", COL.label);
    row.addSpacer();
  });
  w.addSpacer();
  footer(w, ctx, 9);
}

// Large: one box per category, worst first inside each
function buildLarge(w, ctx) {
  const act = ctx.items.filter((i) => i.active).length, up = ctx.items.length - act;
  header(w, ctx, `${act} active${up ? ` · ${up} upcoming` : ""}`);
  w.addSpacer(7);
  for (const cat of ["rwy", "twy", "lgt", "fuel", "nav", "tfr"]) {
    const list = ctx.items.filter((i) => i.cat === cat);
    const worst = list.length ? list[0].sev : null;          // items are already in priority order
    const src = cat === "tfr" ? ctx.tfr : ctx.notam;
    const outer = w.addStack();                              // full-width box: content + flexible spacer
    outer.setPadding(5, 9, 5, 9);
    outer.cornerRadius = 9;
    outer.backgroundColor = worst === "red" ? COL.redBg : worst === "orange" ? COL.orangeBg : COL.card;
    const box = outer.addStack();
    box.layoutVertically();
    outer.addSpacer();
    const top = box.addStack();
    txt(top, cat === "tfr" ? `TFRs within ${TFR_RADIUS_NM} nm` : CATS[cat].label, 10, "", COL.label);
    top.addSpacer();
    if (list.length > 1) txt(top, `+${list.length - 1} more`, 10, "", COL.label);
    if (!list.length) {
      // Green only when that source is current and complete
      const what = cat === "tfr" ? "No TFRs nearby" : cat === "nav" ? "No navaid, weather or radio outages" : `No ${CATS[cat].label.toLowerCase()} NOTAMs`;
      const ok = srcOk(src);
      const qual = src.state === "unavailable" ? (cat === "tfr" ? "TFR check unavailable" : "NOTAMs unavailable")
        : src.state === "cached" ? `${what} (cached)` : `${what} found (partial data)`;
      txt(box, ok ? what : qual, 12, "semi", ok ? COL.green : COL.orange);
    } else {
      const it = list[0];
      txt(box, `${it.active ? "" : "Upcoming: "}${it.text}${it.sub ? ` · ${it.sub}` : ""} · ${timeText(it)}`, 12, "semi", sevColor(it.sev), 2);
    }
    if (cat === "tfr" && ctx.tfr.unmapped) txt(box, `${ctx.tfr.unmapped} national notice${ctx.tfr.unmapped > 1 ? "s have" : " has"} no mapped area: check briefing`, 9, "", COL.label);
    w.addSpacer(4);
  }
  const other = ctx.items.filter((i) => i.cat === "other");
  w.addSpacer();
  txt(w, other.length ? `+${other.length} other: ${other[0].text}` : srcOk(ctx.notam) ? "No other NOTAMs" : "", 10, "", other.some((o) => o.sev !== "info") ? COL.orange : COL.label);
  footer(w, ctx, 9);
}

function build(ctx) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [COL.bg1, COL.bg2];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60000);
  w.url = "https://notams.aim.faa.gov/notamSearch/";
  const size = widgetSize();
  if (size === "large") buildLarge(w, ctx);
  else if (size === "medium") buildMedium(w, ctx);
  else buildSmall(w, ctx);
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = COL.bg1;
  txt(w, `📋 ${LABEL} NOTAMs`, 12, "bold", COL.label);
  w.addSpacer(8);
  txt(w, `⚠️ ${msg}`, 12, "", COL.orange, 4);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60000);
  return w;
}

// ---------- Run ----------
let widget;
try {
  await resolveNearest(false);
  await loadSite(false); // airport position (for TFR distances): known airports, offline data, or the FAA airport feed
  const now = Date.now();
  // NOTAMs and TFRs at the same time; each keeps its own state, so one failing never hides the other
  const [notam, tfr] = await Promise.all([
    fetchNotams().catch((e) => ({ state: "unavailable", list: [], t: null, why: String(e) })),
    fetchTfrs(now).catch((e) => { console.log(`TFRs: ${e}`); return { state: "unavailable", items: [], t: null }; }),
  ]);
  const items = sortItems([...notamItems(notam.list, now), ...tfr.items]);
  widget = build({ items, notam, tfr });
} catch (e) {
  console.log(String(e && e.stack || e)); // details in Scriptable's log when run in the app
  widget = errorWidget(e.message || "No data");
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else if (widgetSize() === "large") {
  await widget.presentLarge();
} else if (widgetSize() === "medium") {
  await widget.presentMedium();
} else {
  await widget.presentSmall();
}
Script.complete();
