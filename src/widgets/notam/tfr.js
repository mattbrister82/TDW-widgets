// ---------- TFRs (tfr.faa.gov) ----------
// The TFR list (tfr.faa.gov/tfrapi/exportTfrList) has no positions, so every TFR's detail
// (download/detail_N_NNNN.xml) is read; details are saved, so after the first run only new
// TFRs are downloaded. Checked against real files (Dec 2026): each area is a <TFRAreaGroup>
// with the FAA's own merged outline (<abdMergedArea>, circles and arcs already as points),
// UTC times (dateEffective/dateExpire), and altitudes with FT/FL units and HEI (AGL) or
// ALT (MSL) references. A few national notices (e.g. Washington DC security rules, nationwide
// drone rules) have no outline at all: they're counted and shown as not mapped.
// (noMapArea: how those are told from a damaged file, and what can't be told: docs/DEVELOPMENT.md, "TFR geometry limitation")
// <name>value</name>, also with a namespace prefix or attributes (none seen in real files)
const tag = (x, name) => [...x.matchAll(new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([^<]*)</(?:\\w+:)?${name}>`, "g"))].map((m) => m[1].trim());
// "35.123N" / "101.83W" -> signed degrees; NaN when malformed or out of range
const coord = (s, axis) => {
  const m = String(s || "").trim().match(/^(\d{1,3}(?:\.\d+)?)([NSEW])$/);
  if (!m || (axis === "lat" && !/[NS]/.test(m[2])) || (axis === "lon" && !/[EW]/.test(m[2]))) return NaN;
  const v = +m[1] * (/[SW]/.test(m[2]) ? -1 : 1);
  return Math.abs(v) <= (axis === "lat" ? 90 : 180) ? v : NaN;
};

// Distance (nm) from p to the edge of a polygon, 0 when p is inside, and the bearing to
// the nearest point. Flat projection around p: plenty accurate within 50 nm.
function polyDist(p, poly) {
  const k = Math.cos((p.lat * Math.PI) / 180);
  const xy = poly.map((v) => [((((v.lon - p.lon) % 360) + 540) % 360 - 180) * 60 * k, (v.lat - p.lat) * 60]);   // date line safe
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
// Outline area in square nm (flat, around its first point): ~0 = a line or a point, not an area
function polyArea(poly) {
  const k = Math.cos((poly[0].lat * Math.PI) / 180);
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = ((((poly[i].lon - poly[0].lon) % 360) + 540) % 360 - 180) * 60 * k, yi = (poly[i].lat - poly[0].lat) * 60;
    const xj = ((((poly[j].lon - poly[0].lon) % 360) + 540) % 360 - 180) * 60 * k, yj = (poly[j].lat - poly[0].lat) * 60;
    a += xj * yi - xi * yj;
  }
  return Math.abs(a / 2);
}
// An area the FAA published without a map (NOTAM-001, Dec 2026). In the FAA's files of 1 Jan 2027 0437Z, the 17 such
// areas (12 nationwide, DC, TX, AZ) hold only the parts below; all 55 mapped ones also hold abdMergedArea, aseShapes
// and Aac. So an area with no outline is "no map" only when all of it, to its closing tag, is this layout: known
// parts in their places (0: text only), each closed by its own name, nothing between them, one area record with its
// number and both altitudes, and no position after it. Anything else (an attribute, a prefix, a comment, a stray "<"
// too: none in the 72 real areas) is damaged or in a form this widget doesn't know: unreadable, never "no map".
const NO_MAP = { InstructionsGroup: { txtInstr: 0 }, codeIncFRD: 0, codeShpPrt: 0, codeLclTime: 0, codeAuthATC: 0,
  aseTFRArea: { AseUid: { codeType: 0, codeId: 0 }, Att: { codeWorkHr: 0 }, txtName: 0, dayCode: 0, isScheduledTfrArea: 0,
    codeDistVerUpper: 0, valDistVerUpper: 0, uomDistVerUpper: 0, codeDistVerLower: 0, valDistVerLower: 0, uomDistVerLower: 0,
    codeExclVerUpper: 0, codeExclVerLower: 0, ScheduleGroup: { isTimeSeparate: 0, dateEffective: 0, dateExpire: 0, startTime: 0, endTime: 0 } } };
// g: the text after the area's opening tag, up to the next area or the end of the file
function noMapArea(g) {
  const open = [], part = /([^<>]*)<(\/?)([\w.:-]+)\s*(\/?)>/y, rec = {};
  let records = 0;
  for (let m; (m = part.exec(g)); ) {
    const [, text, end, name, empty] = m, top = open[open.length - 1], inText = !!top && top.may === 0;
    if (text.trim() && !(inText && end)) return false;                         // text where only parts belong
    if (!end) {
      const may = top ? top.may : NO_MAP;
      if (!may || !own(may, name)) return false;
      if (name === "aseTFRArea") records++;
      if (!empty) open.push({ name, may: may[name] });
    } else if (top) {
      if (empty || name !== top.name) return false;
      if (inText) rec[name] = text.trim();
      open.pop();
    } else {
      return name === "TFRAreaGroup" && !empty && records === 1 && !!rec.codeId && !!rec.uomDistVerLower && !!rec.uomDistVerUpper &&
        num(rec.valDistVerLower) !== null && num(rec.valDistVerUpper) !== null &&
        !/<[^<>]*(abdMerged|aseShapes|Aac|Avx|geoLat|geoLong)/i.test(g.slice(part.lastIndex));
    }
  }
  return false;                                                                // not closed, or not readable as parts
}
const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const dirOf = (b) => DIRS[Math.round(b / 45) % 8];

// "SFC", "3,500′ MSL", "400′ AGL", "FL180", "UNL"
// Units seen in real files: FT, FL; references: ALT (MSL), HEI (AGL). Anything else is shown as
// unknown ("?"), never assumed MSL or unlimited.
function altText(v, uom, ref, low) {
  const n = num(v), u = String(uom || "").toUpperCase(), r = String(ref || "").toUpperCase();
  if (n === null || n < 0) return "alt ?";
  if (low && n === 0 && r === "HEI" && (u === "FT" || !u)) return "SFC";   // only 0 AGL = surface; no reference -> "0′ (ref ?)" 
  if (u === "FL") return n > 0 && n < 1000 ? `FL${String(n).padStart(3, "0")}` : "alt ?";
  if (u !== "FT") return `${n} ${u || "units ?"} (alt ?)`;
  // No "unlimited" shown: no real file used one, and no documented threshold was found
  return `${n.toLocaleString("en-US")}′ ${r === "HEI" ? "AGL" : r === "ALT" ? "MSL" : "(ref ?)"}`;
}
const titleCase = (s) => String(s || "").toLowerCase().replace(/\b\w+/g, (w) => (["vip", "uas", "dc"].includes(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));

// TFR details are saved for TFR_DETAIL_HOURS (the list itself is always fresh); a saved file
// is checked like a download and replaced if it doesn't look right.
// 24 h (review of #151, Dec 2026; was 6 h): the FAA list's mod_date already says when a TFR changed,
// so an unchanged one isn't downloaded again four times a day; a day is the backstop
const TFR_DETAIL_HOURS = 24;      // and never older than the TFR's mod_date in the list
// The file must be the TFR asked for: "6/1013" = <noSeqNo>1013</noSeqNo>, year ending in 6 (real files)
const tfrIdOk = (x, id) => {
  const m = String(id).match(/^(\d)\/(\d+)$/), seq = tag(x, "noSeqNo")[0], yr = tag(x, "dateIndexYear")[0];
  return !!m && seq !== undefined && Number(seq) === Number(m[2]) && (!yr || String(yr).slice(-1) === m[1]);
};
const tfrXmlOk = (x) => typeof x === "string" && /<XNOTAM-Update[\s>]/.test(x) && /<\/XNOTAM-Update>\s*$/.test(x.trim());
const modTime = (s) => { const m = String(s || "").match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return NaN; const v = Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +(m[6] || 0));
  const d = new Date(v);
  return d.getUTCFullYear() === +m[3] && d.getUTCMonth() === +m[1] - 1 && d.getUTCDate() === +m[2] &&
    +m[4] < 24 && +m[5] < 60 && +(m[6] || 0) < 60 ? v : NaN; };
async function loadTfrDetail(fm, id, mod, modRaw) {
  const dir = fm.joinPath(fm.documentsDirectory(), "notam-tfr");
  try { if (!fm.fileExists(dir)) fm.createDirectory(dir, true); } catch (e) { /* cache optional */ }
  const path = fm.joinPath(dir, `${id.replace("/", "_")}.xml`), metaP = `${path}.json`;
  let old = null;
  try {
    // Saved with the FAA's mod_date it was downloaded under: reused only when the list shows the
    // same mod_date now, and within TFR_DETAIL_HOURS of the download
    const meta = readJson(fm, metaP), s = fm.fileExists(path) ? fm.readString(path) : null;
    if (s && tfrXmlOk(s) && tfrIdOk(s, id)) {
      old = { x: s, t: meta && num(meta.t) };
      const age = meta ? Date.now() - (num(meta.t) ?? NaN) : NaN;   // a download time in the future is not trusted
      if (meta && modRaw && meta.mod === modRaw && Number.isFinite(mod) && age >= 0 && age < TFR_DETAIL_HOURS * 3600000) return { x: s, saved: true, t: num(meta.t) };
    }
  } catch (e) { /* re-download */ }
  try {
    if (remainingS() < 3) throw new Error("time");      // no new request without time to finish it
    const req = new Request(TFR_DETAIL_URL(id));
    req.timeoutInterval = timeoutS();
    const x = await withTimeout(req.loadString(), remainingS() - 1);
    if (!tfrXmlOk(x) || !tfrIdOk(x, id)) throw new Error("bad TFR detail");
    try { fm.writeString(path, x); writeJson(fm, metaP, { mod: modRaw || null, t: Date.now() }); } catch (e) { /* cache optional */ }
    return { x, saved: false };
  } catch (e) {
    // Refresh failed: an older copy is still shown, marked outdated; the TFR check stays partial
    if (old) return { x: old.x, saved: true, outdated: true, t: old.t };
    throw e;
  }
}

// TFR state: "current", "incomplete" (some details couldn't be read), "cached" (saved list,
// offline) or "unavailable" (no list, or no airport position to measure from).
async function tfrList(fm) {
  const cache = fm.joinPath(fm.documentsDirectory(), "notam-tfr-list.json");
  try {
    if (remainingS() < 4) throw new Error("no time");
    const req = new Request(TFR_LIST_URL);
    req.timeoutInterval = timeoutS();
    const list = await withTimeout(req.loadJSON(), remainingS() - 1);
    if (!Array.isArray(list) || list.some((x) => !x || typeof x.notam_id !== "string" || !/^\d\/\d+$/.test(x.notam_id))) throw new Error("unexpected TFR list");
    // Duplicate numbers: kept once (the latest mod_date)
    const by = new Map();
    for (const x of list) { const o = by.get(x.notam_id); if (!o || (modTime(x.mod_date) || 0) > (modTime(o.mod_date) || 0)) by.set(x.notam_id, x); }
    list.length = 0; list.push(...by.values());
    writeJson(fm, cache, { v: CACHE_SCHEMA, t: Date.now(), list });
    return { list, t: Date.now(), cached: false };
  } catch (e) {
    console.log(`TFR list: ${e}`);
    const c = readJson(fm, cache);
    const age = c ? Date.now() - num(c.t) : NaN;
    if (c && c.v === CACHE_SCHEMA && Array.isArray(c.list) && c.list.every((x) => x && typeof x.notam_id === "string" && /^\d\/\d+$/.test(x.notam_id)) &&
        age >= 0 && age <= TFR_CACHE_HOURS * 3600000) return { list: c.list, t: c.t, cached: true };
    return null;
  }
}

// TFRs with no map area that are listed in a far-away state: shown, but listed only (your choice).
// State centers are approximate; FAR_STATE_NM is generous so a state next door never counts as far.
const FAR_STATE_NM = 600;
const STATE_CENTERS = { AL:[32.8,-86.8],AK:[64,-150],AZ:[34.3,-111.7],AR:[34.9,-92.4],CA:[37.2,-119.5],CO:[39,-105.5],CT:[41.6,-72.7],DE:[39,-75.5],
  DC:[38.9,-77],FL:[28.6,-82.4],GA:[32.7,-83.4],HI:[20.8,-156.3],ID:[44.4,-114.6],IL:[40,-89.2],IN:[39.9,-86.3],IA:[42.1,-93.5],KS:[38.5,-98.4],
  KY:[37.5,-85.3],LA:[31.1,-92],ME:[45.4,-69.2],MD:[39,-76.8],MA:[42.3,-71.8],MI:[44.3,-85.4],MN:[46.3,-94.3],MS:[32.7,-89.7],MO:[38.4,-92.5],
  MT:[47,-109.6],NE:[41.5,-99.8],NV:[39.3,-116.6],NH:[43.7,-71.6],NJ:[40.2,-74.7],NM:[34.4,-106.1],NY:[42.9,-75.5],NC:[35.6,-79.4],ND:[47.5,-100.5],
  OH:[40.3,-82.8],OK:[35.6,-97.5],OR:[43.9,-120.6],PA:[40.9,-77.8],RI:[41.7,-71.5],SC:[33.9,-80.9],SD:[44.4,-100.2],TN:[35.9,-86.4],
  TX:[31.5,-99.3],UT:[39.3,-111.7],VT:[44.1,-72.7],VA:[37.5,-78.9],WA:[47.4,-120.5],WV:[38.6,-80.6],WI:[44.6,-89.9],WY:[43,-107.6],PR:[18.2,-66.5] };

// Saved detail files of TFRs no longer in the FAA's list are deleted (review of #151, Dec 2026: nothing
// removed them, so the folder grew with every TFR ever seen). Only called with a list downloaded just
// now, never a saved one; at most TFR_PRUNE_MAX files a run, the rest next time. Returns how many.
const TFR_PRUNE_MAX = 200;
function pruneTfrFiles(fm, list) {
  let n = 0;
  try {
    const dir = fm.joinPath(fm.documentsDirectory(), "notam-tfr");
    if (!fm.fileExists(dir)) return 0;
    const keep = new Set(list.map((t) => String(t.notam_id).replace("/", "_")));
    for (const f of fm.listContents(dir)) {
      const m = String(f).match(/^(\d_\d+)\.xml(\.json)?$/);
      if (!m || keep.has(m[1])) continue;           // anything that isn't one of these files is left alone
      if (n >= TFR_PRUNE_MAX) break;
      try { fm.remove(fm.joinPath(dir, f)); n++; } catch (e) { /* next run */ }
    }
  } catch (e) { /* the saved files are optional */ }
  return n;
}

function tfrCached(fm, id) {
  try {
    const path = fm.joinPath(fm.joinPath(fm.documentsDirectory(), "notam-tfr"), `${id.replace("/", "_")}.xml`);
    return fm.fileExists(`${path}.json`);   // queue order only: saved ones first
  } catch (e) { return false; }
}

async function fetchTfrs(now, ap) {
  if (num(ap.lat) === null || num(ap.lon) === null || Math.abs(ap.lat) > 90 || Math.abs(ap.lon) > 180) {
    return { state: "unavailable", items: [], t: null, why: "no airport position" };
  }
  const here = { lat: ap.lat, lon: ap.lon };
  const fm = FileManager.local();
  const L = await tfrList(fm);
  if (!L) return { state: "unavailable", items: [], t: null, why: "TFR list unavailable" };
  const items = [];
  let failed = 0, skipped = 0, national = 0, badArea = 0, savedUsed = 0, oldest = Infinity;
  // Saved details first (no download), then the rest
  const unmappedIds = [], farIds = [];
  // Each entry's file checked once (review of #138: the sort had checked the same files again and
  // again), then a stable split: saved ones first, each group in the list's own order
  const isSaved = L.list.map((t) => tfrCached(fm, t.notam_id));
  const queue = [...L.list.filter((_, i) => isSaved[i]), ...L.list.filter((_, i) => !isSaved[i])];
  const one = async (t) => {
    let x;
    let outdated = false;
    try {
      const d = await loadTfrDetail(fm, t.notam_id, modTime(t.mod_date), t.mod_date);
      x = d.x;
      if (d.saved && Number.isFinite(d.t)) { savedUsed++; oldest = Math.min(oldest, d.t); }
      if (d.outdated) { outdated = true; failed++; }
    } catch (e) { failed++; return; }
    const uas = /^UAS/i.test(String(t.type || ""));
    // Every area is accounted for: mapped (checked), no outline (unmapped) or unreadable (partial)
    let areas = 0, mapped = 0, broken = 0, noOutline = 0;
    const alts = new Set(), keep = [];
    const groups = x.split(/<(?:\w+:)?TFRAreaGroup(?:\s[^>]*)?>/).slice(1);
    for (const g of groups) {
      // Every merged outline in the group (normally one), each checked on its own
      const outs = g.split(/<(?:\w+:)?abdMergedArea(?:\s[^>]*)?>/).slice(1).map((s) => s.split(/<\/(?:\w+:)?abdMergedArea>/)[0]);
      if (!outs.length) { if (noMapArea(g)) noOutline++; else broken++; continue; }
      for (const area of outs) {
        const lats = tag(area, "geoLat"), lons = tag(area, "geoLong");
        const avx = (area.match(/<(?:\w+:)?Avx[\s>]/g) || []).length;
        if (avx && avx !== lats.length) { broken++; continue; }          // a point without readable coordinates
        const poly = lats.map((la, i) => ({ lat: coord(la, "lat"), lon: coord(lons[i], "lon") }));
        const distinct = new Set(poly.map((v) => `${v.lat},${v.lon}`)).size;
        if (lats.length !== lons.length || poly.length < 3 || distinct < 3 || poly.some((v) => !Number.isFinite(v.lat) || !Number.isFinite(v.lon)) ||
            polyArea(poly) < 0.01) { broken++; continue; }
        mapped++;
        const effS = tag(g, "dateEffective")[0], expS = tag(g, "dateExpire")[0];
        // Real files: "2026-11-01T07:00:00" (UTC, no zone letter). A time that already ends in Z or
        // an offset is read as written. Missing, impossible or reversed times: "dates unclear", kept.
        const utc = (s) => { const v = String(s || "").trim(); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(v)) return NaN;
          const [y, mo, d, h, mi] = v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/).slice(1).map(Number);
          if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate() || h > 23 || mi > 59) return NaN;
          return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(v) ? v : `${v}Z`); };
        const eff = utc(effS), exp = utc(expS);
        const timesBad = !Number.isFinite(eff) || !Number.isFinite(exp) || exp <= eff;
        if (!timesBad && exp <= now) continue;
        if (!timesBad && eff > now + UPCOMING_HRS * 3600000) continue;
        const r = polyDist(here, poly);
        if (r.d > TFR_RADIUS_NM + EDGE_NM) continue;                     // margin: distance is an estimate
        areas++;
        const altHere = `${altText(tag(g, "valDistVerLower")[0], tag(g, "uomDistVerLower")[0], tag(g, "codeDistVerLower")[0], true)}–` +
          `${altText(tag(g, "valDistVerUpper")[0], tag(g, "uomDistVerUpper")[0], tag(g, "codeDistVerUpper")[0], false)}`;
        alts.add(altHere);
        const shape = poly.map((v) => `${v.lat.toFixed(4)},${v.lon.toFixed(4)}`).join(";");   // outline identity
        keep.push({ ...r, eff, exp, active: timesBad || eff <= now, timesBad, sched: /TRUE/i.test(tag(g, "isScheduledTfrArea")[0] || ""), alt: altHere,
          shape });
      }
    }
    if (!groups.length) { badArea++; return; }                         // no area structure: unreadable
    if (broken) badArea++;                                             // an outline that couldn't be read
    if (noOutline) {
      // Areas without an outline: "USA" = nationwide notice; otherwise it can't be placed (unmapped),
      // even when the same TFR has other, mapped areas
      if (String(t.state || "").toUpperCase() === "USA" && !mapped) national++;
      else {
        // Listed in a state whose center is more than FAR_STATE_NM away (e.g. Washington DC rules
        // seen from Texas): listed only, doesn't hold back green (your choice). Otherwise: unmapped.
        const st = String(t.state || "").toUpperCase(), c = STATE_CENTERS[st];
        const label = `${t.notam_id}${st ? " " + st : ""}${mapped ? " (part)" : ""}`;
        if (c && !mapped && distNm(here, { lat: c[0], lon: c[1] }) > FAR_STATE_NM) farIds.push(label);
        else unmappedIds.push(label);
      }
    }
    // Every qualifying area is its own item (own distance, altitudes and times); sorting and space
    // decide what shows. Only truly identical areas (same outline, altitudes, times and schedule) are merged.
    const seenA = new Set();
    for (const a of keep.sort((p, q) => (q.active - p.active) || p.d - q.d)) {
      const key = `${a.shape}|${a.alt}|${a.eff}|${a.exp}|${a.sched}`;
      if (seenA.has(key)) continue;
      seenA.add(key);
      // Inside (airport within the outline) vs near the edge
      const where = a.d === 0 ? "over the airport (inside)" : a.d < 1 ? `edge <1 nm ${dirOf(a.brg)}` : `${Math.round(a.d)} nm ${dirOf(a.brg)}`;
      items.push({ cat: "tfr", sev: a.d <= TFR_NEAR_NM + EDGE_NM ? "red" : "orange", head: uas ? "UAS TFR" : "TFR",
        text: `${outdated ? "OUTDATED COPY: " : ""}${uas ? "UAS TFR (verify if it applies to you)" : `${titleCase(t.type)} TFR`} ${where}`,
        sub: `${a.alt}${areas > 1 ? ` · ${areas} areas${alts.size > 1 ? ", altitudes differ" : ""}` : ""}`,
        d: a.d, start: a.timesBad ? now : a.eff, end: a.timesBad ? NaN : a.exp, badDates: a.timesBad, daily: a.sched,
        active: a.active, id: t.notam_id });
    }
  };
  const worker = async () => {
    while (queue.length) {
      const next = queue[0];
      if (remainingS() < 3 && !tfrCached(fm, next.notam_id)) { skipped += queue.length; queue.length = 0; return; }
      await one(queue.shift());
    }
  };
  await Promise.all(Array.from({ length: TFR_PARALLEL }, worker));
  if (!L.cached) { const gone = pruneTfrFiles(fm, L.list); if (gone) console.log(`TFRs: ${gone} saved files of ended TFRs removed`); }
  const missing = failed + skipped;
  // Unmapped TFRs don't make the check partial (they can never be placed); they're shown on every size
  return { state: missing || badArea ? "incomplete" : "current", cached: L.cached, items, t: L.t,
    missing, badArea, unmapped: unmappedIds.length, unmappedIds, far: farIds.length, farIds, national, savedUsed, oldest: Number.isFinite(oldest) ? oldest : null };
}

