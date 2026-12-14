// ANSWERED["taf:KAMA"] / ["metar:KAMA"]: the weather service replied for that station this run, so
// "nothing usable" is real (not a timeout, no connection or no time left to ask)
const ANSWERED = {};
// WX_FAIL["taf:KAMA"] / ["metar:KAMA"]: why a request got no answer this run: "rate" (too many
// requests, HTTP 429), "http" (another server error), "bad" (unreadable reply), "timeout", "net"
const WX_FAIL = {};
//@include {"file": "core/net.js"}
// Only TAFs that name the station asked for count; of those, the newest usable one. Requests
// follow the run's time budget (NET_OK / NET_TIMEOUT, set by the widget).
async function loadTaf(id) {
  if (!id || !NET_OK()) return null;
  try {
    const r = await awcStations("taf", id, id === STATION ? BACKUP_TAF_STATION : null);
    if (r.fail) { WX_FAIL[`taf:${id}`] = r.fail; return null; }
    const data = r.list;
    ANSWERED[`taf:${id}`] = true;
    const mine = data.filter((t) => t && typeof t === "object" && String(t.icaoId || "").toUpperCase() === id)
      .map(cleanGroups).filter(tafUsable)
      .sort((a, b) => (Date.parse(b.issueTime) || 0) - (Date.parse(a.issueTime) || 0));
    if (!mine.length) return null;
    mine[0]._source = id;
    return mine[0];
  } catch (e) {
    return null;
  }
}

// Forecast groups checked: a start time; an end after the start (when given); both within the
// TAF's validity (1 h leeway). Malformed groups are dropped and counted (taf._badGroups), never
// guessed at.
function cleanGroups(taf) {
  if (!taf || !Array.isArray(taf.fcsts)) return taf;
  const vf = num(taf.validTimeFrom), vt = num(taf.validTimeTo);
  const ok = (p) => {
    if (!p || typeof p !== "object") return false;
    const f = num(p.timeFrom), to = p.timeTo === null || p.timeTo === undefined ? null : num(p.timeTo);
    if (f === null || (p.timeTo !== null && p.timeTo !== undefined && to === null)) return false;
    if (to !== null && to <= f) return false;
    // Change types as the feed writes them (FM, BECMG, TEMPO, PROB; PROB30/PROB40 accepted too)
    if (chg(p) && !/^(FM|BECMG|TEMPO|PROB(30|40)?)$/.test(chg(p))) return false;
    if (p.probability !== null && p.probability !== undefined && p.probability !== 0 && ![30, 40].includes(num(p.probability))) return false;
    if (isTemp(p) && to === null) return false;                       // TEMPO/PROB without an end time
    if (vf !== null && vt !== null && (f < vf - 3600 || f > vt + 3600 || (to !== null && to > vt + 3600))) return false;
    return true;
  };
  // Times as plain numbers from here on (the checks above accept numeric text)
  const good = taf.fcsts.filter(ok).map((p) => ({ ...p, fcstChange: chg(p) || null, timeFrom: num(p.timeFrom),
    timeTo: p.timeTo === null || p.timeTo === undefined ? null : num(p.timeTo),
    timeBec: p.timeBec === null || p.timeBec === undefined ? null : num(p.timeBec) }));
  if (vf !== null) taf.validTimeFrom = vf;
  if (vt !== null) taf.validTimeTo = vt;
  // A dropped main-forecast group with a readable start: from then on the forecast is unknown until
  // the next good main group (never the earlier group carried on through it)
  const badStarts = taf.fcsts.filter((p) => !ok(p) && p && typeof p === "object" && !isTemp(p) && num(p.timeFrom) !== null).map((p) => num(p.timeFrom));
  taf._badStarts = [...(Array.isArray(taf._badStarts) ? taf._badStarts : []), ...badStarts];
  taf._badGroups = taf.fcsts.length - good.length + (num(taf._badGroups) || 0);
  taf.fcsts = good;
  delete taf._groups;                    // raw-text groups are always worked out again from rawTAF
  if (taf.issueTime !== undefined && !Number.isFinite(Date.parse(taf.issueTime))) taf._badIssue = true;
  return taf;
}

// A TAF the widget can use: start and end times (epoch seconds), not expired, and at
// least one main forecast group with a start time. Used for live and saved TAFs alike.
function tafUsable(taf) {
  const ok = (v) => Number.isFinite(num(v));
  return !!taf && ok(taf.validTimeFrom) && ok(taf.validTimeTo) && num(taf.validTimeFrom) < num(taf.validTimeTo) &&
    num(taf.validTimeTo) > Date.now() / 1000 &&
    Array.isArray(taf.fcsts) && taf.fcsts.some((p) => isBase(p) && ok(p.timeFrom));
}
// A saved TAF must come from this airport, its TAF backup, or (_fallback) one of the
// nearby TAF airports tried automatically, still within 60 nm of this airport.
function tafSourceOk(t) {
  if (!t || String(t.icaoId || "").toUpperCase() !== t._source) return false;   // the saved TAF must be that station's
  if ([STATION, BACKUP_TAF_STATION].includes(t._source)) return true;
  if (!t._fallback || SITE.lat === null || SITE.lat === undefined || num(t.lat) === null || num(t.lon) === null) return false;
  return distNm({ lat: SITE.lat, lon: SITE.lon }, { lat: num(t.lat), lon: num(t.lon) }) <= 60;
}

// pre (optional): { taf } already downloaded for this airport this run (so it isn't asked twice)
async function fetchTaf(pre) {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(),
    CUSTOM ? `taf-${STATION}-cache.json` : "tdw-forecast-cache.json");
  let taf = pre && "taf" in pre ? pre.taf : await loadTaf(STATION);
  // No answer at all from the weather service for this airport (not "no TAF"): its own saved TAF,
  // if in effect and issued within 6 h, before another airport's
  if (!taf && !ANSWERED[`taf:${STATION}`]) {
    const c = cachedTaf();
    if (c && c.taf._source === STATION && Date.now() - Date.parse(c.taf.issueTime) < 6 * 3600000 && c.taf.validTimeFrom <= Date.now() / 1000) return c;
  }
  if (!taf && BACKUP_TAF_STATION) {
    taf = await loadTaf(BACKUP_TAF_STATION);
    // An automatic TAF backup that answered with no usable TAF: forgotten, so the next run looks again
    if (!taf && ANSWERED[`taf:${BACKUP_TAF_STATION}`] && BACKUP_TAF_AUTO && AUTO_BACKUP.taf) {
      try { if (fm.fileExists(AUTO_BACKUP.taf)) fm.remove(AUTO_BACKUP.taf); } catch (e) { /* next time */ }
    }
  }
  // Neither has a usable TAF: try the next two nearest TAF airports within 60 nm.
  if (!taf && SITE.lat !== null && SITE.lat !== undefined) {
    const tried = [STATION, BACKUP_TAF_STATION];
    const more = (await stationsNear({ lat: SITE.lat, lon: SITE.lon }, "taf"))
      .filter((x) => !tried.includes(x.id) && x.d <= 60).slice(0, 2);
    for (const x of more) if (!taf) taf = await loadTaf(x.id);
    if (taf) taf._fallback = true;
  }
  if (taf) {
    // A newly issued TAF can start up to an hour from now. Until it does, keep
    // the one in effect (saved last time, from this airport or its TAF backup;
    // the widget shows which) rather than show the new one's first period as now.
    const nowS = Date.now() / 1000;
    const prev = taf.validTimeFrom && taf.validTimeFrom > nowS ? readJson(fm, cache) : null;
    if (prev) {
      cleanGroups(prev);
      if (tafUsable(prev) && tafSourceOk(prev) && prev.validTimeFrom <= nowS) {
        // The saved TAF still in effect is shown until the new one starts, marked as saved
        // (_held); the new one (_next) takes over the timeline and warnings from its start
        prev._newFrom = taf.validTimeFrom;
        prev._next = taf;
        prev._held = true;
        saveTafs(fm, cache, prev, taf);
        return { taf: prev, stale: false };
      }
    }
    // No saved TAF in effect: the TAF backup's, if it's in effect now, until this one starts
    if (taf.validTimeFrom > nowS && taf._source === STATION && BACKUP_TAF_STATION) {
      const bk = await loadTaf(BACKUP_TAF_STATION);
      if (bk && num(bk.validTimeFrom) <= nowS) {
        bk._newFrom = taf.validTimeFrom;
        bk._next = taf;
        saveTafs(fm, cache, bk, taf);        // the in-effect one and the new one, kept for next time
        return { taf: bk, stale: false };
      }
    }
    saveTafs(fm, cache, taf, null);
    return { taf, stale: false };
  }
  const c = cachedTaf();
  if (c) return c;
  throw new Error("No TAF");
}
// The saved TAF (this airport's, its TAF backup's or a nearby one tried automatically), if still usable
function cachedTaf() {
  try {
    const fm = FileManager.local();
    const raw = readJson(fm, fm.joinPath(fm.documentsDirectory(), CUSTOM ? `taf-${STATION}-cache.json` : "tdw-forecast-cache.json"));
    const okTaf = (t) => { const c = t && cleanGroups(t); return c && tafUsable(c) && tafSourceOk(c) ? c : null; };
    const nxt = raw && okTaf(raw._nextSaved);
    const cur = okTaf(raw);
    const nowS = Date.now() / 1000;
    // The newer saved TAF once it has started (even with no connection), else the one in effect
    // with the newer one taking over at its start
    if (nxt && nxt.validTimeFrom <= nowS) return { taf: nxt, stale: true };
    if (cur && nxt) { cur._newFrom = nxt.validTimeFrom; cur._next = nxt; }
    return cur ? { taf: cur, stale: true } : null;
  } catch (e) { return null; }
}
// Saved: the TAF in effect, and (next) a newer one that hasn't started yet, each checked first. Not
// after the run has finished (a late answer never overwrites what a newer run saved).
function saveTafs(fm, path, cur, next) {
  if (typeof RUN_DONE !== "undefined" && RUN_DONE) return;
  const plain = (t) => { const { _next, _newFrom, _held, _nextSaved, _groups, ...rest } = t; return rest; };
  const ok = (t) => t && String(t.icaoId || "").toUpperCase() === t._source && tafUsable(t) && Number.isFinite(Date.parse(t.issueTime));
  if (!ok(cur)) return;
  writeJson(fm, path, { ...plain(cur), _nextSaved: next && ok(next) && next.validTimeFrom > cur.validTimeFrom ? plain(next) : undefined });
}

// Latest METAR (the airport, else its backup), or null if neither has a recent report.
// fresh: a separate request, not the one shared with this airport (a second try at the same time)
async function loadMetar(id, fresh = false) {
  if (!id || !NET_OK()) return null;
  try {
    const r = await awcStations("metar", id, id === STATION ? BACKUP_STATION : null, fresh);
    if (r.fail) { WX_FAIL[`metar:${id}`] = r.fail; return null; }
    const data = r.list;
    ANSWERED[`metar:${id}`] = true;
    // This station's reports only (no time, bad time or too old: not used); the newest
    const mine = data.filter((m) => m && typeof m === "object" && String(m.icaoId || "").toUpperCase() === id && usableAge(m, OBS_MAX_AGE_MINUTES))
      .sort((a, b) => reportAgeMin(a) - reportAgeMin(b));
    if (!mine.length) return null;
    mine[0]._source = id;
    return mine[0];
  } catch (e) {
    return null;
  }
}

// Why this airport's TAF or METAR is missing: null when the weather service answered (none
// available), else a short reason the request failed
const FAIL_TEXT = { rate: "service busy (rate limit)", http: "service error", bad: "unreadable reply", timeout: "timed out", net: "no connection" };
function missingWhy(kind) {
  if (ANSWERED[`${kind}:${STATION}`]) return null;
  const f = WX_FAIL[`${kind}:${STATION}`];
  return f ? FAIL_TEXT[f] : remainingS() <= 4 ? "out of time" : "not received";
}

// pre (optional): { m } this airport's METAR, already downloaded this run
async function fetchObs(pre) {
  const own = pre && "m" in pre ? pre.m : await loadMetar(STATION);
  const o1 = own ? obsOf(own) : null;
  // This airport's report gives no category (sky and visibility missing): the backup's is used,
  // and this airport's own weather (e.g. TS) still warns
  if (o1 && o1.cat !== "UNK") return o1;
  const bk = BACKUP_STATION ? await loadMetar(BACKUP_STATION) : null;
  const o2 = bk ? obsOf(bk) : null;
  if (o2 && o2.cat !== "UNK") {
    if (o1) { o2.ownWx = o1.wx || ""; o2.ownWind = o1; o2.ownIncomplete = true; }   // kept apart, never merged
    return o2;
  }
  return o1 || o2;
}
// METAR -> the observation the widget shows (clouds and wind checked like forecast groups)
function obsOf(m) {
  const o = { clouds: cloudsOf(m), visib: m.visib, vertVis: m.vertVis,
    ...groupWind(m), wx: m.wxString, source: m._source };
  o.skyClear = metarClear(m);
  o.sky = skyKnown(o);
  o.ceil = ceilingOf(o);
  o.vis = parseVis(o.visib);
  o.time = m.obsTime ? new Date(m.obsTime * 1000) : (m.reportTime ? new Date(m.reportTime) : null);
  o.visQ = visQual(o.visib);
  o.lat = num(m.lat); o.lon = num(m.lon);
  o.cat = obsCategory(o, m.fltCat) || "UNK";
  const incomplete = !(o.vis !== null && o.sky);
  // Category from the report's own flight category (ceiling or visibility missing), not worked out
  o.catGiven = incomplete && o.cat !== "UNK" && o.cat === String(m.fltCat || "").toUpperCase();
  // The report says VFR but its ceiling or visibility is missing: not confirmed, so the widget shows N/A
  // (never green) with "rptd VFR" beside it
  o.rptdCat = incomplete && o.cat === "UNK" && String(m.fltCat || "").toUpperCase() === "VFR" ? "VFR" : null;
  // Kept even when the category can't be worked out, if it has wind or weather (e.g. TS) or a reported
  // category: the warnings still come from it
  const useful = o.cat !== "UNK" || !!o.rptdCat || num(o.wspd) !== null || !!o.wx;
  return useful ? o : null;
}

// Flight category of an observation. With a visibility, from ceiling and visibility
// (no cloud layers = no ceiling). Without one, the worse of the category the report
// itself gives and what the ceiling alone allows, so a missing value never looks better.
// Missing sky or visibility: the worse of the report's own category and what the known
// part shows, but only as a restriction (MVFR or worse). VFR needs both ceiling and visibility
// known: a report's own "VFR" with either missing is unconfirmed (null, shown as N/A).
// null = nothing usable.
function obsCategory(o, fltCat) {
  const own = category(o.ceil, o.vis, o.sky);
  if (o.vis !== null && o.sky) return own;
  const f = String(fltCat || "").toUpperCase();
  const given = ["MVFR", "IFR", "LIFR"].includes(f) ? f : null;   // a reported restriction stands
  const cat = given && RANK[given] > RANK[own] ? given : own;
  return cat === "UNK" || cat === "VFR" ? null : cat;
}

// METAR reported a clear sky. The feed gives no cloud layers then, with the clear code
// in "cover" (CLR, SKC ...); the raw report is checked too.
const CLEAR_SKY = /\b(SKC|CLR|NSC|NCD|CAVOK)\b/;
const metarClear = (m) => CLEAR_SKY.test(String((m && m.cover) || "").toUpperCase()) || CLEAR_SKY.test(String((m && m.rawOb) || ""));

// The sky is known: cloud layers (an SKC/CLR entry counts), vertical visibility, or a
// reported clear sky. An empty layer list alone means "not stated", never "clear".
// Cloud cover codes the widget recognizes; anything else makes the sky unknown
const COVERS = ["SKC", "CLR", "NSC", "NCD", "CAVOK", "FEW", "SCT", "BKN", "OVC", "OVX", "VV"];
// Cloud layers as a list (anything else: none; skyKnown treats it as unknown)
const layers = (p) => (p && Array.isArray(p.clouds) ? p.clouds : []);
function skyKnown(p) {
  if (!p) return false;
  if (p.clouds !== null && p.clouds !== undefined && !Array.isArray(p.clouds)) return false;   // malformed: unknown
  // An unrecognized cover code, or a layer height that isn't a number of 0 ft or more: unknown
  if (layers(p).some((c) => !c || !COVERS.includes(String(c.cover || "").toUpperCase()) ||
      (c.base !== null && c.base !== undefined && (num(c.base) === null || num(c.base) < 0)))) return false;
  if (p.vertVis !== null && p.vertVis !== undefined && (num(p.vertVis) === null || num(p.vertVis) < 0)) return false;
  // A ceiling layer with no height (e.g. OVC/// from an automated station): the
  // ceiling could be anywhere, so the sky isn't fully known (a lower known layer
  // still counts as a restriction).
  if (layers(p).some((c) => c && ["BKN", "OVC", "OVX", "VV"].includes(c.cover) && num(c.base) === null)) return false;
  if (layers(p).some((c) => c && c.cover)) return true;
  if (num(p.vertVis) !== null) return true;
  return p.skyClear === true;
}
