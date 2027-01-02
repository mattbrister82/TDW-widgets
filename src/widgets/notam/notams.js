// ---------- NOTAMs (FAA NOTAM Search) ----------
// The public NOTAM Search site's own search request (no key). Unofficial: the FAA can
// change it. Checked against real answers (Dec 2026): 30 NOTAMs per page; startRecordCount,
// endRecordCount and totalNotamCount give the paging; a wrong code answers with "error"
// ("Invalid location(s)"), never an empty list.
// Returns { list, complete }. Throws when the very first page fails or looks wrong.
async function searchNotams(id) {
  const list = [];
  const ids = new Set();
  let offset = 0, total = null, complete = false, why = "";
  for (let page = 0; page < MAX_NOTAM_PAGES; page++) {
    if (remainingS() < 4) { if (!page) throw new Error("no time"); why = "time limit"; break; }
    const req = new Request(NOTAM_URL);
    req.method = "POST";
    req.timeoutInterval = timeoutS();
    req.headers = { "Content-Type": "application/x-www-form-urlencoded" };
    req.body = `searchType=0&designatorsForLocation=${encodeURIComponent(id)}&sortColumns=5%20false&sortDirection=true&offset=${offset}&notamsOnly=false`;
    let j;
    try { j = await withTimeout(req.loadJSON(), remainingS() - 1); } catch (e) { if (!page) throw e; why = "page failed"; break; }
    if (!j || typeof j !== "object" || !Array.isArray(j.notamList) || (j.error && String(j.error).trim())) {
      if (!page) throw new Error(j && j.error ? String(j.error) : "unexpected NOTAM answer");
      why = "bad page"; break;
    }
    const tot = num(j.totalNotamCount), st = num(j.startRecordCount), end = num(j.endRecordCount);
    if (!isInt(tot) || !isInt(end) || (st !== null && !isInt(st))) { if (!page) throw new Error("NOTAM answer without counts"); why = "bad page"; break; }
    // Checked against real answers: start = offset + 1, end = start + records - 1 (0/0 when none)
    const n = j.notamList.length;
    const shapeOk = n === 0 ? end === 0 || end === offset : st === offset + 1 && end === offset + n;
    if (!shapeOk) { if (!page) throw new Error("NOTAM page counts don't match"); why = "page counts"; break; }
    if (total !== null && tot !== total) { why = "total changed"; break; }   // list changed while reading
    total = tot;
    let dup = false;
    for (const r of j.notamList) {
      // Required: an object with a NOTAM number, dates and text; anything else makes the download partial
      if (!wellFormed(r)) { why = "malformed record"; }
      const k = notamKey(r);
      if (ids.has(k)) dup = true;
      ids.add(k);
      list.push(r);
    }
    if (dup) { why = "duplicate records"; break; }
    if (end >= total) { complete = !why && ids.size === total && list.length === total; break; }
    if (!n) { why = "empty page"; break; }
    offset = end;
  }
  if (!complete && !why) why = "page limit";
  return { list, complete, total, why };
}

// Identity of one record in a download (paging checks, duplicates): includes transactionID
const notamKey = (r) => `${r && r.icaoId || ""}|${r && r.facilityDesignator || ""}|${r && r.notamNumber || ""}|${r && r.transactionID || ""}`;
// Identity of the NOTAM itself (merging saved copies): no transactionID, which may change when
// the FAA updates a NOTAM, so an updated NOTAM never shows twice
const notamId = (r) => `${r && r.icaoId || ""}|${r && r.facilityDesignator || ""}|${String(r && r.notamNumber || "").trim()}`;
const wellFormed = (r) => { const str = (v) => typeof v === "string" && v.trim().length > 0;
  return !!r && typeof r === "object" && str(r.notamNumber) && str(r.startDate) && str(r.endDate) &&
    (str(r.traditionalMessageFrom4thWord) || str(r.traditionalMessage)); };
const isInt = (v) => Number.isInteger(v) && v >= 0;
// Start and end both readable, and the end after the start
// A cached timing still usable: readable dates, saved no more than MAX_CACHE_HOURS ago (never in the future)
const timingEligible = (ct, nowMs) => { const a = ct ? nowMs - num(ct.t) : NaN;
  return !!ct && typeof ct === "object" && datesUsable(ct) && a >= 0 && a <= MAX_CACHE_HOURS * 3600000; };
const datesUsable = (r) => { const a = notamTime(r && r.startDate), b = notamTime(r && r.endDate); return Number.isFinite(a) && !Number.isNaN(b) && b > a; };

// NOTAM state: "current" (complete download), "incomplete" (some pages missing),
// "cached" (saved complete copy, offline) or "unavailable".
async function fetchNotams(ap) {
  const ID = ap.id;                 // fixed for this run, whatever the airport lookup does later
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), `notam-${ID}.json`);
  const saved = () => {
    const c = readJson(fm, cache);
    const age = c ? Date.now() - num(c.t) : NaN;
    return c && c.v === CACHE_SCHEMA && c.station === ID && Array.isArray(c.list) && c.complete &&
      c.list.every(wellFormed) && (!Number.isInteger(c.total) || c.total === c.list.length) &&
      age >= 0 && age <= MAX_CACHE_HOURS * 3600000 ? c : null;
  };
  // A live record whose dates can't be read (review, Dec 2026): the last usable timing for the same
  // NOTAM is kept with it, labelled as cached; the live record itself (its text) is still shown. That
  // timing is the saved copy's own dates when usable, else the timing the saved copy already carried
  // from an earlier refresh with unreadable dates, while that timing is no older than MAX_CACHE_HOURS.
  // Applied to complete and partial downloads alike: a complete download (every page read) says
  // nothing about whether each record's dates can be read (review of #149, Dec 2026: a complete
  // answer with a garbled end date had overwritten the saved end date). A live record with usable
  // dates always replaces the cached timing.
  // getSaved: gives the saved copy; only called when some live record needs its timing (review of
  // #153: a complete refresh read and checked the saved file even when every date was readable), and
  // its NOTAMs are then indexed once by identity (the first of an identity, as before).
  const keepTiming = (list, getSaved) => {
    if (!list.some((n) => wellFormed(n) && !datesUsable(n))) return list;
    const c = getSaved();
    if (!c) return list;
    const byId = new Map();
    for (const o of c.list) { const k = notamId(o); if (!byId.has(k)) byId.set(k, o); }
    return list.map((n) => {
      if (!wellFormed(n) || datesUsable(n)) return n;
      const old = byId.get(notamId(n));
      const ct = !old ? null : datesUsable(old) ? { startDate: old.startDate, endDate: old.endDate, t: c.t }
        : timingEligible(old._cachedTiming, Date.now()) ? old._cachedTiming : null;
      return ct ? { ...n, _cachedTiming: { startDate: ct.startDate, endDate: ct.endDate, t: num(ct.t) } } : n;
    });
  };
  try {
    const r = await searchNotams(ID);
    const t = Date.now();
    if (r.complete) {
      const list = keepTiming(r.list, saved);     // the saved copy, if needed, is read before it is replaced
      writeJson(fm, cache, { v: CACHE_SCHEMA, station: ID, t, list, total: list.length, complete: true });
      return { state: "current", list, t };
    }
    // Partial: never replaces a complete saved copy. Restrictions from that copy (up to
    // MAX_CACHE_HOURS old) that the partial download didn't reach are added, marked "cached".
    const c = saved();
    // Only well-formed live records count as "already have": a malformed one can't hide a saved restriction
    const have = new Set(r.list.filter(wellFormed).map(notamId));
    const extra = c ? c.list.filter((n) => !have.has(notamId(n))).map((n) => ({ ...n, _cached: c.t })) : [];
    const live = keepTiming(r.list, () => c);
    return { state: "incomplete", list: [...live, ...extra], t, got: r.list.length, total: r.total, why: r.why,
      cachedT: extra.length ? c.t : null, cachedN: extra.length };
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
  if (/^PERM\b/.test(t)) return Infinity;
  const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2})(\d{2})(EST)?$/);
  if (!m) return NaN;
  const [mo, d, y, h, mi] = [+m[1], +m[2], +m[3], +m[4], +m[5]];
  const ms = Date.UTC(y, mo - 1, d, h, mi);
  const back = new Date(ms);       // impossible dates (02/31, 13/01, 25:00) don't survive the round trip
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d &&
    back.getUTCHours() === h && back.getUTCMinutes() === mi && y >= 2000 && y <= 2100 ? ms : NaN;
}

const OUT = /\b(U\/S|OTS|OUT OF SERVICE|UNSVC|UNSERVICEABLE|UNREL|UNRELIABLE|UNUSBL|UNUSABLE|UNMNT|UNMONITORED|INOP|INOPERATIVE|NOT AVBL|UNAVBL|NOT AVAILABLE|DECOMMISSIONED|DCMSND|CMSND? NOT|NOT CMSND|NOT IN SERVICE)\b/;
const LIGHTS = /\b(LGT|LGTS|LIGHT|LIGHTS|LIRL|MIRL|HIRL|REIL|PAPI|VASI|VGSI|ALS|ALSF|MALS|MALSR|MALSF|ODALS|SSALR|RAIL|RCLS|TDZL|CL|PCL|BCN|BEACON|ABN|WIND CONE|WDI)\b/;
const NAVAIDS = /\b(ILS|LOC|GS|GP|VOR|VORTAC|DME|NDB|TACAN|OM|MM|IM|LDA|SDF|GPS|WAAS|RNAV|LPV)\b/;
// Weather stations and radio frequencies (AWOS/ASOS/ATIS, CTAF, tower, approach, RCO ...)
const WXCOM = /\b(AWOS|ASOS|AWSS|ATIS|AUTOMATED WX|WX BCST|WEATHER|FREQ|FREQUENCY|CTAF|UNICOM|TWR|GND|APCH|DEP|CLNC|RCO|GCO|FSS|COM|ARTCC)\b/;
const FUEL = /\b(FUEL|FU|100LL|JET ?A|JETA|AVGAS|MOGAS|SELF[- ]SERVE)\b/;
const OTHERKW = ["OBST", "IAP", "ODP", "SID", "STAR", "CHART", "DATA", "ROUTE", "SPECIAL", "SECURITY", "VFP", "DVA"];
const CLOSED = /\b(CLSD|CLOSED)\b/;
// Runway limits seen in NOTAMs: displaced/relocated thresholds, shortened or declared distances,
// runway condition (FICON), braking action, contaminants, width or weight limits, work in progress.
// Only used on runway NOTAMs, except threshold and declared-distance wording ("LDA" alone is an approach type).
const RWY_LIMIT = /\b(THR|THRESHOLD)\b.*\b(DSPLCD|DISPLACED|RELOCATED)\b|\b(DSPLCD|DISPLACED|RELOCATED) THR|\bAVBL (LEN|LENGTH)\b|\bFT AVBL\b|\bDECLARED DIST|\b(TORA|TODA|ASDA)\b|\bFICON\b|\bBA (POOR|NIL|MEDIUM|FAIR|GOOD)|\bBRAKING\b|\b(SN|SNOW|ICE|SLUSH|FROST|COMPACTED|STANDING WATER|CONTAMINAT|RUBBER)\b|\bWIP\b|\bCONST\b|\bWIDTH\b|\bWEIGHT\b|\bSHORTENED\b/;
const RWY_LIMIT_ANY = /\b(THR|THRESHOLD)\b.*\b(DSPLCD|DISPLACED|RELOCATED)\b|\bDECLARED DIST|\b(TORA|TODA|ASDA)\b/;
const GPS_INT = /\bGPS\b.*\b(UNRELIABLE|UNREL|MAY NOT BE AVBL|INTERFERENCE|JAMMING|TESTING|TEST)\b|\bGNSS\b.*\bUNREL/;
const PARACHUTE = /\b(PJE|PARACHUTE|SKYDIV)/;
const AIRSPACE_KW = ["AIRSPACE", "SUA", "SAA"];
const PROC_OUT = /\b(NA|NOT AUTHORIZED|NOT AVBL|UNAVBL|UNUSBL|UNUSABLE|SUSPENDED|NOT AUTH)\b/;

// Category and severity for one NOTAM, from its keyword and text.
function classify(n) {
  const kw = String(n.keyword || "").toUpperCase();
  const t = String(n.traditionalMessageFrom4thWord || n.traditionalMessage || "").toUpperCase();
  const isRwy = kw === "RWY" || /^RWY\b/.test(t), isTwy = kw === "TWY" || /^TWY\b/.test(t);
  const cond = /\b(EXC|EXCEPT|TO [A-Z]|FOR [A-Z]|PPR|BTN|WHEN|IF|HEL|HELI|HELICOPTER|ONLY)\b/.test(t);
  // 1. Closures first: they win over lighting, fuel, navaid or any other words in the same NOTAM
  if (/\b(AD|AP) (AP )?(CLSD|CLOSED)\b/.test(t) || /\b(AIRPORT|AERODROME|ARPT) (CLSD|CLOSED)\b/.test(t)) return { cat: "rwy", sev: "red", head: cond ? "AIRPORT CLOSED (COND.)" : "AIRPORT CLOSED" };
  // Runway closed: "RWY 17/35 CLSD ..." anywhere in the text; lighting words elsewhere don't change that.
  // Only "RWY 17 EDGE LGT CLSD"-type wording (the lights closed, not the runway) is left to lighting.
  // A runway named as the end of a taxiway segment ("TWY C BTN TWY D AND RWY 17L/35R CLSD") is the
  // taxiway closed, not the runway (KCOS, 13 Dec 2026): that wording still counts as a taxiway closure
  const segEnd = /\b(TWY|TAXIWAY)\b.*\b(BTN|BETWEEN|FM|FROM)\b[^.]*\b(AND|TO) RWY [0-9]{1,2}[LRC]?(\/[0-9]{1,2}[LRC]?)? (CLSD|CLOSED)\b/.test(t)
    && !/(^|\. )RWY [0-9]{1,2}[LRC]?(\/[0-9]{1,2}[LRC]?)? (CLSD|CLOSED)\b/.test(t);
  if (segEnd) return { cat: "twy", sev: "orange", head: "TAXIWAY CLOSED" };
  const rwyClosed = /\bRWY [0-9]{1,2}[LRC]?(\/[0-9]{1,2}[LRC]?)? (CLSD|CLOSED)\b/.test(t) ||
    (isRwy && CLOSED.test(t) && !/\b(LGT|LGTS|LIGHTS?|REIL|PAPI|VASI|ALS|MALSR?)\b[^.]*\b(CLSD|CLOSED)\b/.test(t));
  if (/\bBA NIL\b|\bBRAKING (ACTION )?NIL\b|\bNIL BRAKING\b/.test(t)) return { cat: "rwy", sev: "red", head: "BRAKING ACTION NIL" };
  if (rwyClosed)
    return { cat: "rwy", sev: "red", head: cond ? "RUNWAY CLOSED (COND.)" : "RUNWAY CLOSED" };
  // Airport prior permission required
  if (/\b(AD|AP) (AP )?PPR\b|\bPPR (RQRD|REQUIRED)\b/.test(t)) return { cat: "rwy", sev: "orange", head: "AIRPORT PPR" };
  if (isTwy && CLOSED.test(t)) return { cat: "twy", sev: "orange", head: "TAXIWAY CLOSED" };
  // 2. Things that affect the whole area
  if (GPS_INT.test(t)) return { cat: "nav", sev: "orange", head: "GPS UNRELIABLE" };
  if (PARACHUTE.test(t)) return { cat: "other", sev: "orange", head: "PARACHUTE JUMPS" };
  if (AIRSPACE_KW.includes(kw) || /^AIRSPACE\b/.test(t)) return { cat: "other", sev: "orange", head: "AIRSPACE" };
  // 3. Procedures and obstacles
  if (OTHERKW.includes(kw) || /^(OBST|IAP|ODP|SID|STAR|CHART)\b/.test(t)) {
    if (["IAP", "ODP", "SID", "STAR", "VFP", "DVA"].includes(kw) && (PROC_OUT.test(t) || OUT.test(t) || CLOSED.test(t) || /\bPROHIBITED\b/.test(t))) return { cat: "other", sev: "orange", head: "PROCEDURE LIMITED" };
    // Obstacle light out: worth seeing within 5 nm ("(1.8NM W F21)"); farther ones are reference
    const od = num((t.match(/\((\d+(?:\.\d+)?)\s*NM\b/) || [])[1]);
    if (kw === "OBST" && LIGHTS.test(t) && OUT.test(t) && (od === null || od <= 5)) return { cat: "other", sev: "orange", head: "OBSTACLE UNLIT" };
    // Any obstacle (crane, tower ...) within 5 nm, or at an unknown distance, is worth seeing
    if (kw === "OBST" && (od === null || od <= 5)) return { cat: "other", sev: "orange", head: "OBSTACLE" };
    return { cat: "other", sev: "info" };
  }
  // 4. Outages and limits
  if (LIGHTS.test(t) && (OUT.test(t) || CLOSED.test(t))) return { cat: "lgt", sev: "orange" };   // incl. "EDGE LGT CLSD"
  if ((kw === "NAV" || NAVAIDS.test(t)) && OUT.test(t)) return { cat: "nav", sev: "orange" };
  if ((kw === "COM" || WXCOM.test(t)) && OUT.test(t)) return { cat: "nav", sev: "orange" };
  if (FUEL.test(t)) return { cat: "fuel", sev: OUT.test(t) || /\b(LTD|LIMITED|NO|OUT|EMPTY|CONTAMINATED|DELAYS?|SUSPENDED|SUSP|PPR)\b/.test(t) ? "orange" : "info" };
  if (isRwy) return { cat: "rwy", sev: "orange", head: RWY_LIMIT.test(t) || /\bLDA\b|\bOUT\b/.test(t) || OUT.test(t) ? "RUNWAY LIMITED" : "RUNWAY" };
  if (RWY_LIMIT_ANY.test(t)) return { cat: "rwy", sev: "orange", head: "RUNWAY LIMITED" };
  if (isTwy) return /\b(WIP|CONST|LTD|LIMITED|RSTD|RESTRICTED|WINGSPAN|WEIGHT|NOT AVBL|UNAVBL)\b/.test(t) || OUT.test(t) ? { cat: "twy", sev: "orange", head: "TAXIWAY LIMITED" } : { cat: "twy", sev: "info" };
  if (kw === "NAV") return { cat: "nav", sev: "info" };
  // Anything else closed, out, unavailable or prohibited is never just reference
  return { cat: "other", sev: OUT.test(t) || CLOSED.test(t) || /\b(PROHIBITED|RESTRICTED|NOT AUTH|PPR|UNAVBL|NOT AVBL)\b/.test(t) ? "orange" : "info" };
}

// Short plain-English text: "RWY 13/31 closed", "AWOS out of service"
const WORDS = [
  [/\bAUTOMATED WX BCST SYSTEM\b/g, "AWOS/ASOS"], [/\bCLSD\b/g, "closed"], [/\b(U\/S|OTS|OUT OF SERVICE|UNSVC)\b/g, "out of service"],
  [/\bUNAVBL\b|\bNOT AVBL\b/g, "not available"], [/\bUNSVC\b|\bUNSERVICEABLE\b/g, "unserviceable"], [/\bAVBL\b/g, "available"], [/\bBTN\b/g, "between"], [/\bAND\b/g, "and"], [/\bEXC\b/g, "except"],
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
    if (!n || typeof n !== "object") continue;
    const st = String(n.status ?? "").trim();                      // missing status: unverified, not "Active" 
    if (n.cancelledOrExpired === true || /^(cancel+ed|expired|inactive|deleted)$/i.test(st)) continue;
    const statusOdd = !/^active$/i.test(st);                       // missing or unknown status: kept, flagged
    const key = notamKey(n) + (n.notamNumber ? "" : JSON.stringify(n).slice(0, 80));
    if (seen.has(key)) continue;
    seen.add(key);
    const start = notamTime(n.startDate), end = notamTime(n.endDate);
    const endEst = /EST/i.test(String(n.endDate || ""));
    const badDates = statusOdd || !wellFormed(n) || !Number.isFinite(start) || Number.isNaN(end) || end <= start;   // unreadable, impossible, reversed or odd status
    if (!badDates) {
      if (end <= now && !endEst) continue;                        // over
      if (start > now + UPCOMING_HRS * 3600000) continue;         // too far ahead
    }
    const c = classify(n);
    // Active only at certain times inside its validity window (daily hours, weekdays, sunrise-sunset,
    // intermittent): not evaluated, so shown as "scheduled: verify active times"
    const body = `${n.traditionalMessageFrom4thWord || ""} ${n.traditionalMessage || ""}`.toUpperCase().replace(/\s*\d{10}-(\d{10}(EST)?|PERM)\s*/g, " ");
    const MONTHS = "JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC";
    const dated = new RegExp(`\\b(${MONTHS})\\s?\\d{1,2}\\b.*\\d{4}-\\d{4}|\\b\\d{4}-\\d{4}\\b.*\\b(${MONTHS})\\s?\\d{1,2}\\b`).test(body);
    const weekdays = /\b(MON|TUE|WED|THU|FRI|SAT|SUN)(\s*-\s*|,\s*|\s+)(MON|TUE|WED|THU|FRI|SAT|SUN)\b|\bEXC (SAT|SUN|WKEND|WEEKENDS|HOL)/.test(body);
    const daily = dated || weekdays || (/\b(DLY|DAILY|MON|TUE|WED|THU|FRI|SAT|SUN|WKDAYS|WEEKDAYS|WKEND|WEEKENDS|NIGHTS?|SR|SS|SR-SS|SS-SR|SR-SS|INTMT|INTERMITTENT|HOURS|HRS|HR)\b/.test(body) &&
      /\d{4}\s*-\s*\d{4}|\bSR\b|\bSS\b|INTMT|INTERMITTENT|WKDAYS|WEEKDAYS|WKEND|WEEKENDS|NIGHTS?/.test(body)) || /\bINTMT\b|\bINTERMITTENT\b/.test(body);
    items.push({ ...c, sev: badDates && c.sev === "info" ? "orange" : c.sev, text: plain(n) || `Unreadable NOTAM ${n.notamNumber || ""}: see briefing`.trim(), start: badDates ? now : start,
      end: badDates ? NaN : end, endEst, estPassed: !badDates && endEst && end <= now, badDates, daily,
      active: badDates || start <= now, unverified: statusOdd || !wellFormed(n), id: n.notamNumber, cached: n._cached ? num(n._cached) || true : false,
      cachedTiming: badDates && timingEligible(n._cachedTiming, now) ? { start: notamTime(n._cachedTiming.startDate), end: notamTime(n._cachedTiming.endDate),
        endEst: /EST/i.test(String(n._cachedTiming.endDate || "")), t: num(n._cachedTiming.t) } : null });
  }
  return items;
}

