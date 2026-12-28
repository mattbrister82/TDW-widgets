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

// The TAF in effect now, from the weather service (owner, 27 Dec 2026). Once a new TAF is out, the plain answer
// has only that one, up to about 40 minutes before it starts; asked by valid time with a date, the service
// gives the one in effect, amendments included (seen on the owner's iPad, 28 Dec 2026 0536Z: KAMA's of 0435Z).
// null: no answer in time, or none in effect (then the saved TAF, as before)
async function loadTafNow(id) {
  if (!id || !NET_OK() || remainingS() < 9) return null;
  const at = new Date().toISOString().replace(/^(\d+)-(\d+)-(\d+)T(\d+):(\d+).*$/, "$1$2$3_$4$5"), nowS = Date.now() / 1000;
  const r = await withTimeout(awcList(`https://aviationweather.gov/api/data/taf?ids=${id}&format=json&time=valid&date=${at}`), Math.max(1, Math.min(6, remainingS() - 6))).catch(() => ({}));
  const t = (r.list || []).filter((x) => x && typeof x === "object" && String(x.icaoId || "").toUpperCase() === id).map(cleanGroups)
    .filter((x) => tafUsable(x) && x.validTimeFrom <= nowS && Number.isFinite(issuedAt(x))).sort((a, b) => issuedAt(b) - issuedAt(a))[0];
  if (t) t._source = id;
  return t || null;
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
  // The download is older than a TAF already saved from the same station (a lagging server, TAF-003):
  // the saved one is used in its place, marked as cached
  const dl = taf, newer = taf ? newerSaved(fm, cache, taf) : null;
  if (newer) taf = newer;
  const older = (t) => { if (newer) t._olderDl = true; return { taf: t, stale: !!newer }; };
  if (taf) {
    // A newly issued TAF can start up to an hour from now. Until it does, keep
    // the one in effect (saved last time, from this airport or its TAF backup;
    // the widget shows which) rather than show the new one's first period as now.
    const nowS = Date.now() / 1000;
    let prev = taf.validTimeFrom && taf.validTimeFrom > nowS ? readJson(fm, cache) : null;
    // The older download in effect meanwhile, unless the saved one in effect is a later issue still
    if (newer && dl.validTimeFrom <= nowS && !(prev && prev._source === dl._source && num(prev.validTimeFrom) <= nowS && num(prev.validTimeTo) > nowS &&
        Date.parse(prev.issueTime) > Date.parse(dl.issueTime))) prev = taf.validTimeFrom > nowS ? dl : null;
    // The one in effect, asked for: before a saved one, which an amendment this device never downloaded may
    // have replaced. A saved one from the same station issued later still is kept
    const live = !newer && taf.validTimeFrom > nowS ? await loadTafNow(taf._source) : null;
    const saved = live && savedTafs(fm, cache).some((s) => s._source === live._source && s.validTimeFrom <= nowS && issuedAt(s) > issuedAt(live));
    if (live && !saved) {
      if (taf._fallback) live._fallback = true;
      live._newFrom = taf.validTimeFrom;
      live._next = taf;
      saveTafs(fm, cache, live, taf);
      return { taf: live, stale: false };
    }
    if (prev) {
      cleanGroups(prev);
      if (tafUsable(prev) && tafSourceOk(prev) && prev.validTimeFrom <= nowS) {
        // The saved TAF still in effect is shown until the new one starts, marked as saved
        // (_held); the new one (_next) takes over the timeline and warnings from its start
        prev._newFrom = taf.validTimeFrom;
        prev._next = taf;
        prev._held = true;
        saveTafs(fm, cache, prev, taf);
        return older(prev);
      }
    }
    // No saved TAF in effect: the TAF backup's, if it's in effect now, until this one starts
    if (taf.validTimeFrom > nowS && taf._source === STATION && BACKUP_TAF_STATION) {
      const bk = await loadTaf(BACKUP_TAF_STATION);
      if (bk && num(bk.validTimeFrom) <= nowS) {
        bk._newFrom = taf.validTimeFrom;
        bk._next = taf;
        saveTafs(fm, cache, bk, taf);        // the in-effect one and the new one, kept for next time
        return older(bk);
      }
    }
    saveTafs(fm, cache, taf, null);
    return older(taf);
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
// A TAF's issue time (ms), or NaN when it can't be compared: unreadable, or more than 1 h ahead of the
// clock (an impossible future date would otherwise pass for the newest until it expired)
const issuedAt = (t) => { const ms = Date.parse(t.issueTime); return ms <= Date.now() + 3600000 ? ms : NaN; };
// The saved TAFs (in effect, and still to start) that could themselves be shown: from a station this
// airport uses, not expired, with an issue time that can be compared
function savedTafs(fm, path) {
  const raw = readJson(fm, path);
  return [raw, raw && raw._nextSaved].map((s) => (s && typeof s === "object" ? cleanGroups(s) : null))
    .filter((s) => s && tafUsable(s) && tafSourceOk(s) && Number.isFinite(issuedAt(s)));
}
// The newest saved TAF that is a later issue than this one from the same station, or null
function newerSaved(fm, path, taf) {
  return savedTafs(fm, path).filter((s) => s._source === taf._source && issuedAt(s) > issuedAt(taf)).sort((a, b) => issuedAt(b) - issuedAt(a))[0] || null;
}
// Saved: the TAF in effect, and (next) a newer one that hasn't started yet, each checked first. Not
// after the run has finished (a late answer never overwrites what a newer run saved), and never in
// place of a later issue from the same station that is still valid (TAF-003).
function saveTafs(fm, path, cur, next) {
  if (typeof RUN_DONE !== "undefined" && RUN_DONE) return;
  const plain = (t) => { const { _next, _newFrom, _held, _nextSaved, _groups, _olderDl, ...rest } = t; return rest; };
  const ok = (t) => t && String(t.icaoId || "").toUpperCase() === t._source && tafUsable(t) && Number.isFinite(Date.parse(t.issueTime));
  if (!ok(cur)) return;
  // Only what would really be saved is compared: a next TAF refused here can't stand in for a newer saved
  // one, nor can one with an impossible issue time, or one still to start for the newest in effect
  const nxt = next && ok(next) && next.validTimeFrom > cur.validTimeFrom ? next : null, set = nxt ? [cur, nxt] : [cur], nowS = Date.now() / 1000;
  const have = savedTafs(fm, path);
  const lost = have.some((s) => set.some((t) => t._source === s._source) &&
    !set.some((t) => t._source === s._source && issuedAt(t) >= issuedAt(s) && (s.validTimeFrom > nowS || t.validTimeFrom <= nowS)));
  if (lost) return;
  // Only another station's TAF (the backup's) came in: this airport's own, saved and still to start, is
  // kept behind it (owner, 26 Dec 2026), so it's there from its start if the airport's still doesn't answer
  const own = nxt || cur._source === STATION ? null : have.find((s) => s._source === STATION && s.validTimeFrom > nowS && s.validTimeFrom > cur.validTimeFrom);
  writeJson(fm, path, { ...plain(cur), _nextSaved: nxt || own ? plain(nxt || own) : undefined });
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
  const o = { clouds: metarClouds(m), visib: m.visib, vertVis: m.vertVis,
    ...groupWind(m), wx: m.wxString, source: m._source };
  o.skyClear = metarClear(m);
  o.sky = skyKnown(o);
  o.ceil = ceilingOf(o);
  o.vis = parseVis(o.visib);
  o.time = m.obsTime ? new Date(m.obsTime * 1000) : (m.reportTime ? new Date(m.reportTime) : null);
  o.visQ = visQual(o.visib);
  o.lat = num(m.lat); o.lon = num(m.lon);
  o.cat = obsCategory(o, m.fltCat) || "UNK";
  const incomplete = !(o.vis !== null && o.sky), given = String(m.fltCat || "").toUpperCase();
  // The report's own category is worse than the one worked out from its ceiling and visibility: it's the
  // one shown, and said to be the report's (owner, 26 Dec 2026)
  const worse = o.cat !== "UNK" && o.cat === given && RANK[given] > RANK[category(o.ceil, o.vis, o.sky)];
  // Category from the report's own flight category (worse, or ceiling or visibility missing), not worked out
  o.catGiven = worse || (incomplete && o.cat !== "UNK" && o.cat === given);
  // The reported category named on the widget ("rptd IFR"): the worse one shown; or VFR when the ceiling or
  // visibility is missing: not confirmed, so the widget shows N/A (never green) with "rptd VFR" beside it
  o.rptdCat = worse ? given : incomplete && o.cat === "UNK" && given === "VFR" ? "VFR" : null;
  // Kept even when the category can't be worked out, if it has wind or weather (e.g. TS) or a reported
  // category: the warnings still come from it
  const useful = o.cat !== "UNK" || !!o.rptdCat || num(o.wspd) !== null || !!o.wx;
  return useful ? o : null;
}

//@include {"file": "core/sky.js"}
