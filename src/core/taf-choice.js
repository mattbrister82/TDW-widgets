// Which TAF is used, for TDW TAF and TDW Large (S204-F01, F02, F03; owner's decisions S204-D1 to D23, Dec 2026).
// One rule for every TAF of an airport, whether downloaded, "in effect now", saved or still to start:
// 1. Each record is first read as a usable TAF, cancelled (CNL), NIL, or unreadable. Only then filtered.
// 2. A cancellation or a NIL ends every TAF from that airport issued at or before it, and is kept 36 h.
// 3. The latest-issued TAF counts from its start. For a US National Weather Service TAF that's its issue
//    time, even before the first hour it's coded for (NWS Instruction 10-813, 4.10: "valid immediately");
//    for any other TAF, or one that can't be told, the coded start.
// 4. An older TAF never fills in after a newer one it overlapped, even once the newer one has ended (the
//    same rule as TDW Route's stationCat). One that starts when the newer one ends may follow it.
//    With the same issue time, a correction (COR) or the later time in the TAF's own text comes first (tafBeats).
// 5. Two that can't be put in order: the worse category for each hour, both TAFs' warnings, in amber.
// Chosen again after every wait, and once more just before drawing, always from what is saved then.

// Is this a US NWS TAF? From the airport code (US, its territories, and the Pacific islands NWS Guam
// forecasts for) and the TAF's own text: visibility in statute miles (P6SM), as 10-813 codes it. A US military
// TAF gives it in meters (9999), with QNH and 5/6 turbulence and icing groups (AFMAN 15-124), so isn't one.
// No text, or text that doesn't show it: not known, so not treated as one (held until its coded start)
function isNwsTaf(t) {
  const us = /^(K[A-Z0-9]{3}|P[AFGHKMOPTW][A-Z0-9]{2}|T[IJ][A-Z0-9]{2}|NSTU)$/;
  const raw = ` ${String(t.rawTAF || "").replace(/\s+/g, " ")} `;
  return us.test(String(t.icaoId || "").toUpperCase()) && /[ /]P?\d+SM /.test(raw) && !/ QNH\d{4}INS| \d{4} | [56]\d{5} /.test(raw);
}
// When a TAF starts to count (epoch s)
function tafCounts(t) {
  const iss = issuedAt(t) / 1000;
  return isNwsTaf(t) && Number.isFinite(iss) ? Math.min(t.validTimeFrom, iss) : t.validTimeFrom;
}
// "taf", "cnl", "nil" or "bad". CNL and NIL only in the TAF's own text, never in its remarks; NIL only where
// the forecast would be, unless there is no forecast at all
function tafKind(t) {
  const text = String(t.rawTAF || "").replace(/\s+/g, " ").split(/ RMK\b/)[0];
  if (saysCnl(text)) return "cnl";
  const read = tafReadable(t);
  if (/^ ?(TAF )?((AMD|COR) )*([A-Z][A-Z0-9]{3} )?(\d{6}Z )?(\d{4}\/\d{4} )?NIL\b/.test(text) || (!read && /\bNIL\b/.test(text))) return "nil";
  return read ? "taf" : "bad";
}

// The time in the TAF's own text (ms; "TAF COR KAMA 032352Z"), or NaN; and whether it's a correction. A corrected
// TAF keeps the original's header time, and has its own in its text (NWS Instruction 10-813, Appendix C3)
function tafText(t) {
  const m = String(t.rawTAF || "").replace(/\s+/g, " ").match(/^ ?((?:[A-Z][A-Z0-9]{2,3} )*)(\d\d)(\d\d)(\d\d)Z (.{0,12})/), iss = issuedAt(t);
  if (!m) return { time: NaN, cor: false, amd: false };
  const d = new Date(iss), has = (w) => w.test(`${m[1]}${m[5].split(/\d{4}\/\d{4}/)[0]}`);
  // The month isn't in the text: the one nearest the issue time. Over 30 h from it, or 1 h ahead of now: not believed
  const at = [-1, 0, 1].map((k) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, +m[2], +m[3], +m[4])).sort((a, b) => Math.abs(a - iss) - Math.abs(b - iss))[0];
  const ok = +m[2] >= 1 && +m[2] <= 31 && +m[3] < 24 && +m[4] < 60 && Math.abs(at - iss) <= 30 * 3600000 && at <= Date.now() + 3600000;
  return { time: ok ? at : NaN, cor: has(/\b(COR|CC[A-Z])\b/), amd: has(/\bAMD\b/) };
}
// Two records with the same issue time: does a come after b? By their text only: the later time in it; at the
// same time, or with a time that can't be read, the correction. One timed after a correction that isn't an amendment
// or a correction itself contradicts it: not settled. One without its text can't be compared either
function tafBeats(a, b) {
  if (!a.t.rawTAF || !b.t.rawTAF) return false;
  const x = tafText(a.t), y = tafText(b.t), known = Number.isFinite(x.time) && Number.isFinite(y.time);
  if (!known || x.time === y.time) return x.cor && !y.cor;
  return x.time > y.time && (x.cor || x.amd || !y.cor);
}
// The newer of two kept corrections, or of two kept unreadable records
const corLater = (a, b) => (!a ? b : !b || a.iss > b.iss || (a.iss === b.iss && !tafBeats(b, a)) ? a : b);

// Every record this run got, by station: { KAMA: [record] }. A nearby airport tried automatically: TAF_NEAR
const TAF_SEEN = {};
const TAF_NEAR = [];
function seeTafs(id, list) {
  const l = TAF_SEEN[id] || (TAF_SEEN[id] = []);
  for (const t of list) if (t && !l.includes(t)) l.push(t);
}
const tafEntry = (t, live) => {
  const kind = tafKind(t), iss = issuedAt(t);
  return { t, live, kind, iss, from: t.validTimeFrom, to: t.validTimeTo, start: kind === "taf" ? tafCounts(t) : null };
};
const tafCachePath = (fm) => fm.joinPath(fm.documentsDirectory(), CUSTOM ? `taf-${STATION}-cache.json` : "tdw-forecast-cache.json");
// The saved file as it is now: both TAFs, ended ones too (so an older one can't come back after them)
function savedEntries(fm, path) {
  const raw = readJson(fm, path);
  return [raw, raw && raw._nextSaved].map((s) => (s && typeof s === "object" && Array.isArray(s.fcsts) ? tafEntry(cleanGroups(s), false) : null))
    .filter((s) => s && s.kind === "taf" && tafSourceOk(s.t));
}

// ---------- What must not be forgotten about an airport's TAFs: taf-cancelled-KAMA.json ----------
// A file of its own (S204-D18): release #170 drops a field it doesn't know from the TAF file, and leaves this
// file alone. { id, end: { iss, kind }, bad: { issueTime, rawTAF }, ended: { iss, to }, cor: TAF, lost: ms }:
//   end: the newest cancellation or NIL · bad: a newer record nobody can read (its times, and the start of its text) · ended: the newest TAF, once over
//   cor: the newest corrected TAF, whole. #170 can save the original over it in the TAF file
//   lost: this file was found damaged then. What it held isn't known, so a TAF issued before that may be
//   cancelled: shown in amber, never as if nothing had happened. A damaged file is not the same as no file.
const markPath = (fm, id) => fm.joinPath(fm.documentsDirectory(), `taf-cancelled-${id}.json`);
const markText = (fm, id) => { try { const p = markPath(fm, id); return fm.fileExists(p) ? fm.readString(p) : null; } catch (e) { return undefined; } };
function readMark(text, id) {
  if (text === null) return {};
  const now = Date.now(), fresh = (ms) => ms > now - CNL_KEEP_MS, time = (v) => typeof v === "number" && Number.isFinite(v) && v <= now + 3600000;
  try {
    const m = JSON.parse(text);
    const good = m && m.id === id && (!m.end || (time(m.end.iss) && ["cnl", "nil"].includes(m.end.kind))) && (!m.bad || (typeof m.bad.rawTAF === "string" && time(Date.parse(m.bad.issueTime)))) &&
      (!m.ended || (time(m.ended.iss) && Number.isFinite(m.ended.to))) && (m.lost === undefined || time(m.lost));
    const cor = good && m.cor ? tafEntry(cleanGroups({ ...m.cor, _source: id }), false) : null;
    const corOk = !cor || (cor.kind === "taf" && time(cor.iss) && tafText(cor.t).cor && String(cor.t.icaoId).toUpperCase() === id);
    if (good && corOk) return { cor: cor && cor.to > now / 1000 ? cor : undefined, end: m.end && fresh(m.end.iss) ? { iss: m.end.iss, kind: m.end.kind } : undefined, bad: m.bad && fresh(Date.parse(m.bad.issueTime)) ? { iss: Date.parse(m.bad.issueTime), t: { issueTime: m.bad.issueTime, rawTAF: m.bad.rawTAF } } : undefined,
      ended: m.ended && fresh(m.ended.to * 1000) ? { iss: m.ended.iss, to: m.ended.to } : undefined, lost: fresh(m.lost) ? m.lost : undefined };
  } catch (e) { /* damaged: below */ }
  return { lost: now };
}
const laterOf = (a, b, k) => (!a ? b : !b || k(a) >= k(b) ? a : b);
// Read again just before saving, so what another widget saved meanwhile is kept: the newest of each. Scriptable
// has no file lock: this makes a lost save unlikely, not impossible. One that can't be read now isn't saved over
function saveMark(fm, id, add) {
  if (typeof RUN_DONE !== "undefined" && RUN_DONE) return;
  for (let i = 0; i < 4; i++) {
    const text = markText(fm, id);
    if (text === undefined) return;
    const was = readMark(text, id), m = { id, end: laterOf(was.end, add.end, (x) => x.iss), bad: (corLater(was.bad, add.bad) || {}).t, ended: laterOf(was.ended, add.ended, (x) => x.iss), cor: (corLater(was.cor, add.cor) || {}).t, lost: laterOf(was.lost, add.lost, (x) => x) };
    const next = JSON.stringify(m);
    if (next === text || (text === null && !m.end && !m.bad && !m.ended && !m.cor && !m.lost)) return;
    if (markText(fm, id) !== text) continue;
    writeJson(fm, markPath(fm, id), m);
    if (markText(fm, id) === next) return;
  }
}

// One airport's TAFs at nowS: { cur, next, at, clip, unsure, why, mark }
//   cur: the one that counts now · next, at: the one after it and when · clip: when a third one would follow
//   unsure: TAFs whose place in the order can't be told · why: [{ kind, ms or to }] what else to say
function tafState(fm, id, nowS, saved) {
  const text = markText(fm, id), mark = text === undefined ? { lost: Date.now() } : readMark(text, id);
  const live = (TAF_SEEN[id] || []).map((t) => tafEntry(t, true)), all = [...live, ...saved.filter((s) => s.t._source === id), ...(mark.cor ? [mark.cor] : [])];
  const ends = live.filter((e) => e.kind === "cnl" || e.kind === "nil");
  const noTime = ends.find((e) => !Number.isFinite(e.iss));               // for this run only, never saved
  const end = ends.filter((e) => Number.isFinite(e.iss)).reduce((a, e) => laterOf(a, { iss: e.iss, kind: e.kind }, (x) => x.iss), mark.end);
  // With a cancellation, only a TAF known to be issued after it is left
  const left = all.filter((e) => e.kind === "taf" && !noTime && (!end || e.iss > end.iss));
  const same = (a, b) => a.from === b.from && a.to === b.to && JSON.stringify(a.t.fcsts) === JSON.stringify(b.t.fcsts);
  const dated = [], unsure = [];
  const known = left.filter((x) => Number.isFinite(x.iss));
  // The same issue time: first what the text settles. Then a downloaded record replaces the saved copy, unless
  // that's a correction and the downloaded one isn't. Whatever is left can't be put in order
  const beaten = (e) => known.some((x) => x !== e && x.iss === e.iss && tafBeats(x, e));
  const first = known.filter((e) => !beaten(e)), isCor = (e) => tafText(e.t).cor;
  const kept = first.filter((e) => e.live || !first.some((x) => x.live && x.iss === e.iss && (same(x, e) || !isCor(e) || isCor(x))));
  for (const e of kept.sort((a, b) => b.iss - a.iss || isCor(b) - isCor(a) || b.live - a.live)) {
    const twin = dated.find((d) => d.iss === e.iss);
    if (!twin) dated.push(e);
    else if ((twin.live || e.live) && !same(twin, e) && e.to > nowS && !unsure.some((u) => same(u, e))) unsure.push(e);
  }
  // No issue time that can be compared: only a downloaded one counts here (a saved one: see pickTaf)
  for (const e of left.filter((x) => !Number.isFinite(x.iss) && x.live && x.to > nowS)) if (![...dated, ...unsure].some((d) => same(d, e))) unsure.push(e);
  // The newest TAF once over is remembered: what it replaced stays replaced
  if (mark.ended && (!end || mark.ended.iss > end.iss) && !dated.some((d) => d.iss === mark.ended.iss)) dated.push({ gone: true, iss: mark.ended.iss, from: mark.ended.to, to: mark.ended.to, start: -Infinity });
  dated.sort((a, b) => b.iss - a.iss);
  const ruling = (s) => dated.find((x, k) => !x.gone && s >= x.start && s < x.to && !dated.slice(0, k).some((n) => s >= n.start && x.from < n.to)) || null;
  let cur = ruling(nowS), next = null, at = null, clip = null;
  for (const s of [...new Set(dated.flatMap((x) => [x.start, x.to]))].filter((x) => x > nowS).sort((a, b) => a - b)) {
    const r = ruling(s);
    if (!r || r === cur) continue;
    if (!next) { next = r; at = s; } else if (r !== next) { clip = s; break; }
  }
  // Nothing to compare with: a single TAF with no readable issue time is just used
  if (!cur && !next && unsure.length) cur = unsure.shift();
  const top = dated[0], why = [], cor = dated.find((x) => !x.gone && x.to > nowS && isCor(x));
  // The latest downloaded one: a saved TAF that comes before it (a later issue, or its correction) is later
  const lastLive = known.filter((e) => e.live).reduce((a, e) => (!a || e.iss > a.iss || (e.iss === a.iss && tafBeats(e, a)) ? e : a), null);
  const pastLive = (x) => !x.live && !!lastLive && (x.iss > lastLive.iss || (x.iss === lastLive.iss && tafBeats(x, lastLive)));
  const bads = live.filter((e) => e.kind === "bad"), datedBad = bads.filter((e) => Number.isFinite(e.iss)).reduce((a, e) => corLater(a, { iss: e.iss, t: { issueTime: e.t.issueTime, rawTAF: String(e.t.rawTAF || "").replace(/\s+/g, " ").slice(0, 60) } }), mark.bad);
  // Newer than the one that counts now (another may wait for its start), else than the newest: a later issue, or (the
  // same issue) a correction or a later time in its text. Not once the same issue has come readable, as late or later
  const badLater = (x) => datedBad.iss > x.iss || (datedBad.iss === x.iss && !x.gone && (tafBeats(datedBad, x) || tafText(datedBad.t).time > tafText(x.t).time));
  const ref = cur && Number.isFinite(cur.iss) ? cur : top, unread = datedBad && datedBad.iss > (end ? end.iss : 0) && (!ref || badLater(ref)) && !known.some((x) => x.iss === datedBad.iss && !badLater(x));
  const bad = !noTime && ((bads.length && bads.some((e) => !Number.isFinite(e.iss))) || unread);
  const over = top && top.to <= nowS && top.to > nowS - CNL_KEEP_MS / 1000 ? top : null;
  if (noTime) why.push({ kind: noTime.kind });
  else if (end && !cur) why.push({ kind: end.kind, ms: end.iss });
  if (over && !cur && !noTime) why.push({ kind: "ended", to: over.to });
  if (bad) why.push({ kind: "bad" });
  if (mark.lost && (cur || next) && !((cur || next).iss > mark.lost)) why.push({ kind: "lost" });
  if (unsure.length) why.push({ kind: "unsure", n: 1 + unsure.length });
  return { id, cur, next, at, clip, unsure, why, pastLive, anyLive: live.some((e) => e.kind === "taf"), dated,
    mark: { end, bad: datedBad, ended: over ? { iss: over.iss, to: over.to } : undefined, cor, lost: text === undefined ? undefined : mark.lost } };
}

// What the widget says about it. label: the airport's short name
function tafWhyText(w, id) {
  const a = shortId(id), when = w.ms ? ` ${dayTimeText(w.ms / 1000)}` : "";
  if (w.kind === "cnl") return `${a} TAF cancelled${when || ", time unknown"}`;
  if (w.kind === "nil") return `${a} TAF is NIL${when || ", time unknown"}: no forecast issued`;
  // "no newer TAF" only when the service answered; else why it didn't
  if (w.kind === "ended") return `${a} TAF ended ${dayTimeText(w.to)}: ${ANSWERED[`taf:${id}`] ? "no newer TAF" : id === STATION ? missingWhy("taf") : "not received"}`;
  if (w.kind === "bad") return `newer ${a} TAF unreadable`;
  if (w.kind === "lost") return `${a} TAF may be cancelled: record damaged`;
  if (w.kind === "unsure") return `${w.n} ${a} TAFs disagree: newest unknown`;
  return "";
}
const WHY_SHORT = { cnl: "TAF cancelled", nil: "TAF NIL", ended: "TAF ended", unsure: "TAFs disagree", bad: "newer TAF unreadable", lost: "TAF may be cancelled" };

// TAFs whose order isn't known, drawn as one: weather.js gives the worse of them for each hour
function joinTafs(e, more) {
  if (!more.length) return { ...e.t };
  return { ...e.t, validTimeFrom: Math.min(e.from, ...more.map((x) => x.from)), validTimeTo: Math.max(e.to, ...more.map((x) => x.to)),
  _badGroups: [e, ...more].reduce((n, x) => n + (x.t._badGroups || 0), 0), _worst: [e.t, ...more.map((x) => x.t)] };
}

// The TAF to show at nowS, from everything downloaded this run and saved now; null: none.
// last: nothing more will be asked, so a saved copy is used if that is all there is.
// { taf, stale, amber, notes: [text], why: text when there's no TAF, short, waiting, keep: [entries to save], states }
function pickTaf(nowS, last = false) {
  const fm = FileManager.local(), saved = savedEntries(fm, tafCachePath(fm));
  const ids = [...new Set([STATION, BACKUP_TAF_STATION, ...TAF_NEAR, ...saved.filter((s) => s.t._fallback).map((s) => s.t._source)].filter(Boolean))];
  const states = ids.map((id) => tafState(fm, id, nowS, saved)), own = states[0];
  const others = states.slice(1);
  // Out (or its later issue saved), and still to start
  const due = (x) => x && x.next && (x.next.live || x.anyLive);
  let s = null, n = null, at = null, held = false;           // the station shown; another station's TAF taking over
  // This airport's: downloaded, or saved while the service sent an older one or one still to start, or
  // (no answer at all) saved and issued within 6 h
  const ownNow = own.cur && (own.anyLive || (!ANSWERED[`taf:${STATION}`] && Date.now() - own.cur.iss < 6 * 3600000));
  if (ownNow) s = own;
  else if (due(own)) {
    // Its new TAF hasn't started: the backup's meanwhile, downloaded or saved
    s = others.find((x) => x.cur) || own;
    if (s !== own) { n = own.next; at = own.at; }
  } else {
    s = others.find((x) => x.anyLive && x.cur) || null;
    if (!s && (s = others.find(due) || null) && own.cur) { n = s.next; at = s.at; s = own; held = true; }
  }
  const lastOnly = !s;
  if (!s && last) s = states.find((x) => x.cur) || states.find((x) => x.next) || null;
  const undated = !s && last ? saved.find((x) => !Number.isFinite(x.iss) && x.to > nowS && !states.some((y) => y.id === x.t._source && y.mark.end)) : null;
  if (undated) s = { ...states.find((x) => x.id === undated.t._source), cur: undated };
  // What to say: about the station shown, and about each one before it that has no TAF now
  const said = states.slice(0, s ? states.indexOf(states.find((x) => x.id === s.id)) + 1 : ids.length);
  const whys = said.flatMap((x) => x.why.map((w) => ({ ...w, id: x.id, text: tafWhyText(w, x.id) })));
  const out = { id: whys.length ? whys[0].id : null, states, notes: whys.map((w) => w.text), why: null, short: null, taf: null, stale: false, amber: whys.length > 0, waiting: null, keep: [] };
  if (whys.length) { out.short = WHY_SHORT[whys[0].kind] || null; if (!s) out.why = whys[0].text; }
  if (!s || (lastOnly && !last)) return last ? out : null;
  const e = s.cur || s.next;
  if (s.cur && !n && s.next) { n = s.next; at = s.at; }
  const taf = joinTafs(e, s.unsure);
  if (n) {
    taf._next = joinTafs(n, s.unsure.length && n.t._source === s.id ? s.unsure : []);
    taf._newFrom = at;
    if (n.t._source === e.t._source && n.iss < e.iss) taf._follows = true;      // an older one that starts when this one ends
    // Only two fit: a third one isn't shown, so the second stops where it would take over
    if (s.clip && n === s.next && s.clip < taf._next.validTimeTo) { taf._next.validTimeTo = s.clip; out.notes.push(`later TAF from ${dayTimeText(s.clip)} not shown`); }
  }
  const newLive = (x) => { const st = states.find((y) => y.id === x.t._source); return x.live || (st.anyLive && !st.pastLive(x)); };
  // Cached: a saved TAF with no download behind it, or a later issue than the one downloaded (TAF-003), or its correction
  const older = [e, n].filter(Boolean).some((x) => states.some((y) => y.id === x.t._source && y.pastLive(x)));
  if (older) taf._olderDl = true;
  out.stale = older || (!e.live && !held && !newLive(e) && !(n && newLive(n)));
  if (!e.live && !out.stale) taf._held = true;
  // Before the first hour it's coded for, but already the one that counts
  if (s.cur && taf.validTimeFrom > nowS) taf._issued = true;
  out.taf = taf;
  // Nothing in effect, or only a saved copy of it, while a downloaded one waits for its start: more can be asked
  const w = n && newLive(n) ? n : !s.cur && newLive(e) ? e : null;
  out.waiting = w && !(e !== w && e.live) ? { id: w.t._source, nws: isNwsTaf(w.t), none: e === w } : null;
  // Saved: the one shown and this airport's newest, never a TAF with no known place in the order
  const spare = own.dated.find((x) => !x.gone && x !== e && x.to > nowS && x.start > nowS && own.dated.indexOf(x) === 0);
  out.keep = [e, spare || n].filter((x) => x && Number.isFinite(x.iss));
  return out;
}
// Chosen, and saved as chosen. If another widget saved meanwhile, chosen again with that
function settleTaf(nowS) {
  const fm = FileManager.local(), path = tafCachePath(fm);
  const text = () => { try { return fm.fileExists(path) ? fm.readString(path) : null; } catch (e) { return undefined; } };
  let p = null;
  for (let i = 0; i < 3; i++) {
    const was = text();
    p = pickTaf(nowS, true);
    for (const s of p.states) saveMark(fm, s.id, s.mark);
    if (text() !== was) continue;
    if (p.keep.length) saveTafs(fm, path, p.keep[0].t, p.keep[1] ? p.keep[1].t : null);
    break;
  }
  return p;
}

// pre (optional): { taf } already downloaded for this airport this run (so it isn't asked twice).
// Asks only for what is still needed, chosen again after each answer; then settleTaf. Throws when there's none
async function fetchTaf(pre) {
  const secs = () => Date.now() / 1000;
  const ask = async (id) => { const t = await loadTaf(id); if (t) seeTafs(id, [t]); return t; };
  if (pre && "taf" in pre) { if (pre.taf) seeTafs(STATION, [pre.taf]); } else await ask(STATION);
  // The TAF in effect until a downloaded one starts (loadTafNow). Not for an NWS TAF: once issued it has
  // replaced the one before it
  const fillIn = async (p) => {
    if (!p || !p.waiting || p.waiting.nws || p.stale) return p;
    const t = await loadTafNow(p.waiting.id);
    if (t) { if (TAF_NEAR.includes(p.waiting.id)) t._fallback = true; seeTafs(p.waiting.id, [t]); }
    return pickTaf(secs());
  };
  let p = await fillIn(pickTaf(secs()));
  if ((!p || (p.waiting && p.waiting.none && p.waiting.id === STATION)) && BACKUP_TAF_STATION) {
    const bk = await ask(BACKUP_TAF_STATION);
    // An automatic TAF backup that answered with no usable TAF: forgotten, so the next run looks again
    if (!bk && ANSWERED[`taf:${BACKUP_TAF_STATION}`] && BACKUP_TAF_AUTO && AUTO_BACKUP.taf) {
      const fm = FileManager.local();
      try { if (fm.fileExists(AUTO_BACKUP.taf)) fm.remove(AUTO_BACKUP.taf); } catch (e) { /* next time */ }
    }
    const was = p;
    p = pickTaf(secs());
    if (!was) p = await fillIn(p);
  }
  // Neither has a usable TAF: try the next two nearest TAF airports within 60 nm.
  if (!p && SITE.lat !== null && SITE.lat !== undefined) {
    const tried = [STATION, BACKUP_TAF_STATION];
    const more = (await stationsNear({ lat: SITE.lat, lon: SITE.lon }, "taf"))
      .filter((x) => !tried.includes(x.id) && x.d <= 60).slice(0, 2);
    for (const x of more) if (!p) {
      const t = await ask(x.id);
      if (t) { t._fallback = true; TAF_NEAR.push(x.id); p = await fillIn(pickTaf(secs())); }
    }
  }
  const r = settleTaf(secs());
  if (!r.taf) throw new Error("No TAF");
  return r;
}
