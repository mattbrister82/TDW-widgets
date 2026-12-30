// ---------- FAA airport data (Airport Directory) ----------
// The FAA's airport data (NASR), converted by this repo's GitHub job (tools/nasr/) and published as
// a GitHub release "airport-data-<cycle>": airport-data.json (the set, schema 3) and
// airport-data-manifest.json (cycle, byte count, SHA-256, counts). Airport Directory downloads both,
// checks the set completely against its manifest, and merges it with OurAirports:
//   - every FAA airport is stored under its FAA id, and under its ICAO id (the set's aliases)
//   - an OurAirports code is kept only when the FAA data doesn't have it; an OurAirports airport the
//     FAA data has (same code, or its K-code's FAA id, within 2 nm) gets the FAA record
//   - non-US and FAA-missing airports stay OurAirports records, marked "oa"
// Either source alone is still installed (the other's failure is recorded); neither: nothing changes.
// Needs core/airport-data.js (num, latLonOk, faaEffectiveMs, SHA-256) and core/airport-import.js (feetBetween, rwyIdsOk).

const FAA_SET_SCHEMA = 3;
const FAA_MIN = { airports: 11500, runways: 13300 };   // as tools/nasr/convert.mjs
const FAA_MATCH_FT = 2 * 6076;                         // OurAirports and FAA positions: within 2 nm

// "2026/11/26" (the FAA's EFF_DATE) or "2026-11-26" -> "2026-11-26"; else null
const faaDate = (s) => { const m = /^(\d{4})[-/](\d{2})[-/](\d{2})$/.exec(String(s || "").trim()); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };

// Every "airport-data-YYYY-MM-DD" release from a GitHub releases list with both files attached
// (drafts and pre-releases never), newest cycle first.
function faaReleases(list) {
  if (!Array.isArray(list)) return [];
  const ok = list.filter((r) => r && !r.draft && !r.prerelease && /^airport-data-\d{4}-\d{2}-\d{2}$/.test(String(r.tag_name || "")))
    .map((r) => {
      const a = (n) => (Array.isArray(r.assets) ? r.assets : []).find((x) => x && x.name === n);
      const set = a("airport-data.json"), man = a("airport-data-manifest.json");
      return set && man && set.browser_download_url && man.browser_download_url
        ? { tag: r.tag_name, cycle: r.tag_name.slice(13), setUrl: set.browser_download_url, manifestUrl: man.browser_download_url } : null;
    }).filter((r) => r && Number.isFinite(faaEffectiveMs(r.cycle))).sort((x, y) => (x.cycle < y.cycle ? 1 : x.cycle > y.cycle ? -1 : 0));
  return ok;
}
// The newest release in effect at now (ms): a cycle published early is never used before 0901Z on
// its date. null when none is. Also: { pending } — the newest cycle not yet in effect, if any.
function pickFaaRelease(list, now) {
  const all = faaReleases(list);
  const t = Number.isFinite(now) ? now : Date.now();
  const inForce = all.filter((r) => faaEffectiveMs(r.cycle) <= t);
  const later = all.filter((r) => !(faaEffectiveMs(r.cycle) <= t));
  const pick = inForce[0] || null;
  return { release: pick, pending: later.length ? later[0].cycle : null };
}

// What is damaged in one FAA record, or null. Damage is what can't be true of any airport (a type, a range,
// a name). Not damage, since the real FAA data has it: an unknown elevation or variation, no runways,
// distances that contradict each other (D7: faaDeclared), a heading pair that isn't opposite (three
// Canadian runways in the 24 Dec 2026 set: the reader leaves those runways out, and the widgets say so).
function faaRecordBad(id, r) {
  const n = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi, orNull = (v, lo, hi) => v === null || n(v, lo, hi);
  if (!/^[A-Z0-9]{2,7}$/.test(id) || !Array.isArray(r) || r[4] !== id) return "id";
  if (!n(r[0], -90, 90) || !n(r[1], -180, 180) || !latLonOk(r[0], r[1])) return "position";
  if (!orNull(r[2], -1500, 15000)) return "elevation";
  if (!orNull(r[5], -180, 180)) return "variation";
  if (!Array.isArray(r[3])) return "runways";
  for (const w of r[3]) {
    if (!Array.isArray(w) || w.length < 19 || !(rwyIdsOk(w[0], w[1]) || compassPairOk(w[0], w[1]))) return "runway names";
    const at = ` of ${w[0]}/${w[1]}`;
    // Both headings, unless there's nothing to go on; from the runway number: marked approximate
    if (!["faa", "recip", "coords", "number", "none"].includes(w[13]) || ![2, 3].every((k) => (w[13] === "none" ? w[k] === null : n(w[k], 0, 360))) || w[10] !== (w[13] === "number" ? 1 : 0)) return `heading${at}`;
    if (!n(w[4], 1, 30000)) return `length${at}`;
    if (![5, 6].every((k) => n(w[k], 0, 60000)) || ![11, 12].every((k) => orNull(w[k], 0, 30000)) || ![14, 15].every((k) => Array.isArray(w[k]) && w[k].length === 4 && w[k].every((v) => n(v, 0, 60000))) ||
      ![16, 17].every((k) => ["pub", "part", "len", "fix"].includes(w[k])) || w[5] !== w[14][3] || w[6] !== w[15][3]) return `distances${at}`;
    if (!orNull(w[7], -1500, 15000) || !orNull(w[8], -1500, 15000)) return `end elevation${at}`;
    if (![null, "grass", "dirt", "gravel", "unknown", "water"].includes(w[9]) || typeof w[18] !== "string") return `surface${at}`;
    if (![19, 20].every((k) => w[k] === undefined || w[k] === null || w[k] === 0 || w[k] === 1)) return `pattern${at}`;
  }
  return null;
}
// An alias (an ICAO code): the FAA id of an airport in the set, or {amb: [ids]}, two or more different ones.
// The converter never writes one that is itself an FAA id
function faaAliasBad(k, v, records) {
  const there = (id) => typeof id === "string" && Object.prototype.hasOwnProperty.call(records, id);
  if (!/^[A-Z0-9]{2,7}$/.test(k) || there(k)) return "alias";
  if (typeof v === "string") return there(v) ? null : "names no airport";
  if (!v || !Array.isArray(v.amb) || v.amb.length < 2) return "alias";
  return !v.amb.every(there) ? "names no airport" : new Set(v.amb).size < v.amb.length ? "alias" : null;
}
// Checks the downloaded set completely against its manifest. Returns {ok, problems, set}.
// prevCycle: the FAA cycle in use (an older set is refused, the same one is fine). tag: the release
// it came from ("airport-data-<cycle>"); the tag, the manifest and the set must name one cycle, and
// the FAA's effective date in it must be that cycle's date. now (ms): a set not yet in effect is refused.
function checkFaaSet(text, manifest, prevCycle, tag, now) {
  const problems = [];
  const m = manifest && typeof manifest === "object" ? manifest : null;
  if (!m || m.schema !== FAA_SET_SCHEMA || m.file !== "airport-data.json") return { ok: false, problems: ["FAA manifest missing or not schema 3"] };
  if (typeof text !== "string" || !text) return { ok: false, problems: ["FAA set: empty download"] };
  if (num(m.bytes) !== utf8Bytes(text)) problems.push(`FAA set: ${utf8Bytes(text)} bytes, manifest says ${m.bytes} (incomplete download)`);
  if (!/^[0-9a-f]{64}$/.test(String(m.sha256 || "")) || sha256Hex(text) !== m.sha256) problems.push("FAA set: SHA-256 doesn't match the manifest");
  if (problems.length) return { ok: false, problems };
  let set;
  try { set = JSON.parse(text); } catch (e) { return { ok: false, problems: ["FAA set: not valid JSON"] }; }
  if (!set || set.schema !== FAA_SET_SCHEMA || set.source !== "faa-nasr" || set.cycle !== m.cycle || !/^\d{4}-\d{2}-\d{2}$/.test(String(set.cycle))
    || !set.records || typeof set.records !== "object" || !set.aliases || typeof set.aliases !== "object") return { ok: false, problems: ["FAA set: not a schema 3 FAA set, or not the manifest's cycle"] };
  const recs = Object.values(set.records);
  const runways = recs.reduce((n, r) => n + (Array.isArray(r) && Array.isArray(r[3]) ? r[3].length : 0), 0);
  const c = m.counts || {};
  if (recs.length !== num(c.airports)) problems.push(`FAA set: ${recs.length} airports, manifest says ${c.airports}`);
  if (runways !== num(c.runways)) problems.push(`FAA set: ${runways} runways, manifest says ${c.runways}`);
  if (Object.keys(set.aliases).length !== num(c.aliases)) problems.push(`FAA set: ${Object.keys(set.aliases).length} aliases, manifest says ${c.aliases}`);
  if (recs.length < FAA_MIN.airports || runways < FAA_MIN.runways) problems.push(`FAA set: only ${recs.length} airports, ${runways} runways`);
  // One damaged record: the whole set is refused (D8, 26 Dec 2026), so it's never installed with a hole
  const bad = [];
  for (const [id, r] of Object.entries(set.records)) { const w = faaRecordBad(id, r); if (w) bad.push(`${id}: ${w}`); }
  for (const [k, v] of Object.entries(set.aliases)) { const w = faaAliasBad(k, v, set.records); if (w) bad.push(`${k}: ${w}`); }
  if (bad.length) problems.push(`FAA set: ${bad.length} damaged record${bad.length === 1 ? "" : "s"} (${bad.slice(0, 5).join(", ")}${bad.length > 5 ? ", …" : ""})`);
  if (!Number.isFinite(faaEffectiveMs(set.cycle))) problems.push(`FAA set: ${set.cycle} isn't a real date`);
  if (prevCycle && set.cycle < prevCycle) problems.push(`FAA set ${set.cycle} is older than the one in use (${prevCycle})`);
  if (tag !== undefined && tag !== `airport-data-${set.cycle}`) problems.push(`FAA set: release ${tag} holds cycle ${set.cycle}`);
  if (faaDate(set.effective) !== set.cycle || (m.effective !== undefined && faaDate(m.effective) !== set.cycle)) problems.push(`FAA set: effective date ${set.effective} isn't cycle ${set.cycle}`);
  if (now !== undefined && !(faaEffectiveMs(set.cycle) <= now)) problems.push(`FAA set ${set.cycle} isn't in effect yet (from 0901Z on ${set.cycle})`);
  return { ok: problems.length === 0, problems, set };
}

// Merges OurAirports shards (buildAirportData; or null) and an FAA set (checkFaaSet; or null) into
// phone shards. FAA record: [lat, lon, elev, runways, FAA id, magVarEast|null, "faa", cycle];
// OurAirports record: [lat, lon, elev, runways, ident, null, "oa"]; ambiguous: {amb: [...]}.
function mergeAirportData(oaShards, faaSet) {
  const out = {};
  const put = (k, rec) => { (out[k.slice(-1)] = out[k.slice(-1)] || {})[k] = rec; };
  const faaRec = {}, stats = { faaAirports: 0, faaRunways: 0, oaAirports: 0, oaRunways: 0, oaMatched: 0, ambiguous: 0 };
  if (faaSet) {
    for (const [id, r] of Object.entries(faaSet.records)) {
      if (!Array.isArray(r) || !latLonOk(num(r[0]), num(r[1])) || !Array.isArray(r[3])) continue;
      faaRec[id] = [r[0], r[1], r[2], r[3], id, num(r[5]), "faa", faaSet.cycle];
      put(id, faaRec[id]); stats.faaAirports++; stats.faaRunways += r[3].length;
    }
    for (const [k, v] of Object.entries(faaSet.aliases)) {
      if (faaRec[k]) continue;                                  // an FAA id wins over an alias
      if (typeof v === "string" && faaRec[v]) put(k, faaRec[v]);
      else if (v && Array.isArray(v.amb)) { put(k, { amb: v.amb.map(String) }); stats.ambiguous++; }
    }
  }
  const has = (k) => !!(out[k.slice(-1)] && out[k.slice(-1)][k]);
  const near = (rec, f) => feetBetween(num(rec[0]), num(rec[1]), num(f[0]), num(f[1])) <= FAA_MATCH_FT;
  const oaIdents = new Set();
  for (const shard of Object.values(oaShards || {})) {
    for (const [k, rec] of Object.entries(shard)) {
      if (has(k)) continue;                                     // the FAA data has this code
      if (!Array.isArray(rec)) { put(k, rec); if (rec && rec.amb) stats.ambiguous++; continue; }
      if (wrongK(k)) continue;                                  // KMYK: not that airport's code (MYK is found as MYK)
      // The same airport in the FAA data: its K-code's FAA id, or its OurAirports ident
      const ident = String(rec[4] || "");
      const cand = [faaPart(k), ident, faaPart(ident)]
        .filter((c) => c && faaRec[c] && near(rec, faaRec[c]));
      if (cand.length) { put(k, faaRec[cand[0]]); stats.oaMatched++; continue; }
      put(k, [rec[0], rec[1], rec[2], rec[3], rec[4], null, "oa"]);
      if (!oaIdents.has(ident)) { oaIdents.add(ident); stats.oaAirports++; stats.oaRunways += Array.isArray(rec[3]) ? rec[3].length : 0; }
    }
  }
  return { shards: out, stats };
}
