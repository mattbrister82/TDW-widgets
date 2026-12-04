// ---------- Settings ----------
const REFRESH_MINUTES = 30;
const UPCOMING_HRS = 24;        // NOTAMs and TFRs starting within this many hours are shown (marked with their start)
const TFR_RADIUS_NM = 50;       // TFRs whose edge is within this distance
const TFR_NEAR_NM = 5;          // ...within this (or over the airport): red
const MAX_CACHE_HOURS = 12;     // offline: use saved NOTAMs up to this old (marked "Cached")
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
// change it, so a failed or odd answer falls back to the saved copy, marked "Cached".
async function searchNotams(id) {
  const list = [];
  let offset = 0, total = Infinity;
  for (let page = 0; page < 6 && offset < total; page++) {
    const req = new Request(NOTAM_URL);
    req.method = "POST";
    req.timeoutInterval = 10;
    req.headers = { "Content-Type": "application/x-www-form-urlencoded" };
    req.body = `searchType=0&designatorsForLocation=${encodeURIComponent(id)}&sortColumns=5%20false&sortDirection=true&offset=${offset}&notamsOnly=false`;
    const j = await req.loadJSON();
    if (!j || !Array.isArray(j.notamList) || (j.error && String(j.error).trim())) throw new Error("bad NOTAM answer");
    list.push(...j.notamList);
    total = num(j.totalNotamCount) ?? list.length;
    const end = num(j.endRecordCount);
    if (end === null || end <= offset || !j.notamList.length) break;
    offset = end;
  }
  return list;
}

async function fetchNotams() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `notam-${STATION}.json`);
  try {
    const list = await searchNotams(STATION);
    writeJson(fm, cache, { t: Date.now(), list });
    return { list, t: Date.now(), stale: false };
  } catch (e) {
    console.log(`NOTAMs: ${e}`);
    const c = readJson(fm, cache);
    const age = c ? Date.now() - num(c.t) : NaN;
    if (c && Array.isArray(c.list) && age >= 0 && age <= MAX_CACHE_HOURS * 3600000) return { list: c.list, t: c.t, stale: true };
    return null;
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

// Category and severity for one NOTAM, from its keyword and text.
function classify(n) {
  const kw = String(n.keyword || "").toUpperCase();
  const t = String(n.traditionalMessageFrom4thWord || n.traditionalMessage || "").toUpperCase();
  if (/\b(AD|AP) (AP )?CLSD\b/.test(t)) return { cat: "rwy", sev: "red", head: "AIRPORT CLOSED" };
  if (OTHERKW.includes(kw) || /^(OBST|IAP|ODP|CHART)\b/.test(t)) return { cat: "other", sev: "info" };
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

function notamItems(list, now) {
  const items = [];
  const seen = new Set();
  for (const n of list || []) {
    if (!n || n.cancelledOrExpired || String(n.status || "Active") !== "Active") continue;
    const key = `${n.icaoId}-${n.notamNumber}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const start = notamTime(n.startDate), end = notamTime(n.endDate);
    if (!Number.isFinite(start) && start !== Infinity) continue;
    if (end <= now) continue;                                     // over
    if (start > now + UPCOMING_HRS * 3600000) continue;           // too far ahead
    const c = classify(n);
    items.push({ ...c, text: plain(n), start, end, endEst: /EST/i.test(String(n.endDate || "")),
      active: start <= now, id: n.notamNumber });
  }
  return items;
}

// ---------- TFRs (tfr.faa.gov) ----------
// Approximate state centers; only TFRs in states whose center is within STATE_NM are opened
// (each one is a separate download), the rest are skipped.
const STATE_NM = 450;
const STATES = { AL:[32.8,-86.8],AK:[64,-150],AZ:[34.3,-111.7],AR:[34.9,-92.4],CA:[37.2,-119.5],CO:[39,-105.5],CT:[41.6,-72.7],DE:[39,-75.5],
  DC:[38.9,-77],FL:[28.6,-82.4],GA:[32.7,-83.4],HI:[20.8,-156.3],ID:[44.4,-114.6],IL:[40,-89.2],IN:[39.9,-86.3],IA:[42.1,-93.5],KS:[38.5,-98.4],
  KY:[37.5,-85.3],LA:[31.1,-92],ME:[45.4,-69.2],MD:[39,-76.8],MA:[42.3,-71.8],MI:[44.3,-85.4],MN:[46.3,-94.3],MS:[32.7,-89.7],MO:[38.4,-92.5],
  MT:[47,-109.6],NE:[41.5,-99.8],NV:[39.3,-116.6],NH:[43.7,-71.6],NJ:[40.2,-74.7],NM:[34.4,-106.1],NY:[42.9,-75.5],NC:[35.6,-79.4],ND:[47.5,-100.5],
  OH:[40.3,-82.8],OK:[35.6,-97.5],OR:[43.9,-120.6],PA:[40.9,-77.8],RI:[41.7,-71.5],SC:[33.9,-80.9],SD:[44.4,-100.2],TN:[35.9,-86.4],
  TX:[31.5,-99.3],UT:[39.3,-111.7],VT:[44.1,-72.7],VA:[37.5,-78.9],WA:[47.4,-120.5],WV:[38.6,-80.6],WI:[44.6,-89.9],WY:[43,-107.6],PR:[18.2,-66.5] };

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

function altText(v, uom, low) {
  const n = num(v);
  if (n === null) return "?";
  if (low && n === 0) return "SFC";
  if (String(uom).toUpperCase() === "FL") return `FL${String(n).padStart(3, "0")}`;
  return `${n.toLocaleString("en-US")}′`;
}
const titleCase = (s) => String(s || "").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

async function loadTfrDetail(fm, id) {
  const dir = fm.joinPath(fm.documentsDirectory(), "notam-tfr");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* cache optional */ }
  const path = fm.joinPath(dir, `${id.replace("/", "_")}.xml`);
  try {
    if (fm.fileExists(path) && Date.now() - fm.modificationDate(path).getTime() < 6 * 3600000) return fm.readString(path);
  } catch (e) { /* re-download */ }
  const req = new Request(TFR_DETAIL_URL(id));
  req.timeoutInterval = 10;
  const x = await req.loadString();
  if (!/<TFRAreaGroup>/.test(x)) throw new Error("bad TFR detail");
  try { fm.writeString(path, x); } catch (e) { /* cache optional */ }
  return x;
}

async function fetchTfrs(now) {
  if (SITE.lat === null || SITE.lat === undefined || SITE.lon === null || SITE.lon === undefined) return { items: [], ok: false };
  const here = { lat: SITE.lat, lon: SITE.lon };
  const fm = FileManager.local();
  let list;
  try {
    const req = new Request(TFR_LIST_URL);
    req.timeoutInterval = 10;
    list = await req.loadJSON();
    if (!Array.isArray(list)) throw new Error("bad TFR list");
  } catch (e) {
    console.log(`TFR list: ${e}`);
    return { items: [], ok: false };
  }
  const near = list.filter((t) => t && t.notam_id && !/^UAS/i.test(String(t.type || "")) &&
    STATES[t.state] && distNm(here, { lat: STATES[t.state][0], lon: STATES[t.state][1] }) <= STATE_NM).slice(0, 25);
  let ok = true;
  const items = [];
  await Promise.all(near.map(async (t) => {
    let x;
    try { x = await loadTfrDetail(fm, t.notam_id); } catch (e) { ok = false; return; }
    let best = null;
    for (const g of x.split("<TFRAreaGroup>").slice(1)) {
      const area = (g.split("<abdMergedArea>")[1] || "").split("</abdMergedArea>")[0];
      const poly = tag(area, "geoLat").map((la, i) => ({ lat: coord(la), lon: coord(tag(area, "geoLong")[i]) }))
        .filter((v) => Number.isFinite(v.lat) && Number.isFinite(v.lon));
      if (poly.length < 3) continue;
      const eff = Date.parse(`${tag(g, "dateEffective")[0] || ""}Z`), exp = Date.parse(`${tag(g, "dateExpire")[0] || ""}Z`);
      if (Number.isFinite(exp) && exp <= now) continue;
      if (Number.isFinite(eff) && eff > now + UPCOMING_HRS * 3600000) continue;
      const r = polyDist(here, poly);
      if (r.d > TFR_RADIUS_NM || (best && best.d <= r.d)) continue;
      best = { ...r, eff, exp,
        alt: `${altText(tag(g, "valDistVerLower")[0], tag(g, "uomDistVerLower")[0], true)}–${altText(tag(g, "valDistVerUpper")[0], tag(g, "uomDistVerUpper")[0], false)}` };
    }
    if (!best) return;
    const where = best.d < 0.5 ? "over the airport" : `${Math.round(best.d)} nm ${dirOf(best.brg)}`;
    items.push({ cat: "tfr", sev: best.d <= TFR_NEAR_NM ? "red" : "orange", head: "TFR",
      text: `${titleCase(t.type)} TFR ${where}`, sub: best.alt, d: best.d,
      start: Number.isFinite(best.eff) ? best.eff : now, end: Number.isFinite(best.exp) ? best.exp : Infinity,
      active: !Number.isFinite(best.eff) || best.eff <= now, id: t.notam_id });
  }));
  return { items, ok };
}

// ---------- Ordering and text ----------
function sortItems(items) {
  return items.sort((a, b) => SEV[b.sev] - SEV[a.sev] || CATS[a.cat].order - CATS[b.cat].order ||
    (b.active - a.active) || (a.d ?? 0) - (b.d ?? 0) || a.start - b.start);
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
  if (!it.active) return `starts ${whenText(it.start)}`;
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

function updatedText(ctx) {
  const df = new DateFormatter();
  df.useShortTimeStyle();
  return `${ctx.stale ? "⚠️ Cached " : ""}${df.string(new Date(ctx.t))}`;
}

function header(w, ctx, right) {
  const h = w.addStack();
  h.centerAlignContent();
  txt(h, `📋 ${LABEL} NOTAMs`, 13, "bold", COL.white);
  h.addSpacer();
  txt(h, right, 10, "", ctx.stale ? COL.orange : COL.label);
}

// Small: the single most important item, big; the next ones as short tags
function buildSmall(w, ctx) {
  const top = ctx.items.filter((i) => i.sev !== "info");
  header(w, ctx, `${ctx.items.length}`);
  w.addSpacer(8);
  if (!top.length) {
    txt(w, "No priority NOTAMs", 15, "heavy", COL.green, 2);
    w.addSpacer(2);
    txt(w, ctx.items.length ? `${ctx.items.length} other` : "Nothing active", 11, "", COL.label);
  } else {
    const it = top[0];
    txt(w, it.head || CATS[it.cat].big, 11, "bold", sevColor(it.sev));
    txt(w, it.text, 16, "heavy", COL.white, 2);
    txt(w, timeText(it), 11, "", COL.label);
    if (top.length > 1) {
      w.addSpacer(4);
      txt(w, `+ ${top.slice(1, 4).map(shortTag).join(" · ")}${top.length > 4 ? " …" : ""}`, 11, "semi", COL.orange);
    }
  }
  w.addSpacer();
  txt(w, ctx.tfrOk ? `Updated ${updatedText(ctx)}` : `${updatedText(ctx)} · TFRs unavailable`, 10, "", ctx.tfrOk && !ctx.stale ? COL.label : COL.orange);
}

// Medium: the three most important items, each with when it ends
function buildMedium(w, ctx) {
  const shown = ctx.items.slice(0, 3);
  const more = ctx.items.length - shown.length;
  header(w, ctx, `${more > 0 ? `+${more} more · ` : ""}${updatedText(ctx)}`);
  w.addSpacer(8);
  if (!shown.length) {
    txt(w, "No active NOTAMs", 15, "heavy", COL.green);
    w.addSpacer(2);
    txt(w, `None in the next ${UPCOMING_HRS} h`, 11, "", COL.label);
  }
  shown.forEach((it, i) => {
    if (i > 0) w.addSpacer(5);
    const row = w.addStack();
    row.centerAlignContent();
    const bar = row.addStack();
    bar.size = new Size(3, 26);
    bar.backgroundColor = it.sev === "info" ? COL.card : sevColor(it.sev);
    row.addSpacer(7);
    const body = row.addStack();
    body.layoutVertically();
    txt(body, it.text, 12, "semi", it.sev === "info" ? COL.text : COL.white);
    txt(body, `${CATS[it.cat].label}${it.sub ? ` · ${it.sub}` : ""} · ${timeText(it)}`, 10, "", COL.label);
    row.addSpacer();
  });
  w.addSpacer();
  if (!ctx.tfrOk) txt(w, "⚠️ TFRs unavailable", 10, "", COL.orange);
}

// Large: one box per category, worst first inside each
function buildLarge(w, ctx) {
  header(w, ctx, `${ctx.items.length} active · ${updatedText(ctx)}`);
  w.addSpacer(8);
  for (const cat of ["rwy", "twy", "lgt", "fuel", "nav", "tfr"]) {
    const list = ctx.items.filter((i) => i.cat === cat);
    const worst = list.length ? list[0].sev : null;          // items are already in priority order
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
      const none = cat === "tfr" ? (ctx.tfrOk ? "No TFRs nearby" : "TFR list unavailable")
        : cat === "nav" ? "No navaid, weather or radio outages" : `No ${CATS[cat].label.toLowerCase()} NOTAMs`;
      txt(box, none, 12, "semi", cat === "tfr" && !ctx.tfrOk ? COL.orange : COL.green);
    } else {
      const it = list[0];
      txt(box, `${it.text}${it.sub ? ` · ${it.sub}` : ""} · ${timeText(it)}`, 12, "semi", sevColor(it.sev), 2);
    }
    w.addSpacer(5);
  }
  const other = ctx.items.filter((i) => i.cat === "other");
  w.addSpacer();
  const f = w.addStack();
  txt(f, other.length ? `+${other.length} other: ${other[0].text}` : "No other NOTAMs", 10, "", COL.label);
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
  await loadSite(false); // position only (for TFR distances)
  const now = Date.now();
  const nr = await fetchNotams();
  // No airport position yet (not in the airport data): use the one the NOTAMs give, "POINT(lon lat)"
  if (nr && (SITE.lat === null || SITE.lat === undefined)) {
    const p = (nr.list || []).map((n) => String(n.mapPointer || "").match(/POINT\((-?[\d.]+) (-?[\d.]+)\)/)).find(Boolean);
    if (p) { SITE.lat = Number(p[2]); SITE.lon = Number(p[1]); }
  }
  const tr = await fetchTfrs(now).catch((e) => { console.log(`TFRs: ${e}`); return { items: [], ok: false }; });
  if (!nr) throw new Error(`Couldn't get NOTAMs for ${LABEL}. Check the connection; the FAA NOTAM Search site may be down.`);
  const items = sortItems([...notamItems(nr.list, now), ...tr.items]);
  widget = build({ items, t: nr.t, stale: nr.stale, tfrOk: tr.ok });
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
