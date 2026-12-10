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
// Needs core/airport-data.js (num, latLonOk) and core/airport-import.js (feetBetween).

const FAA_SET_SCHEMA = 3;
const FAA_MIN = { airports: 11500, runways: 13300 };   // as tools/nasr/convert.mjs
const FAA_MATCH_FT = 2 * 6076;                         // OurAirports and FAA positions: within 2 nm

// SHA-256 of a string's UTF-8 bytes, as lowercase hex (no crypto in Scriptable)
function sha256Hex(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const d = str.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
    }
    if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;           // a lone surrogate, as UTF-8 encoders do
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  const n = bytes.length, total = Math.ceil((n + 9) / 64) * 64;
  const m = new Uint8Array(total);
  m.set(bytes); m[n] = 0x80;
  const bits = n * 8;
  for (let i = 0; i < 8; i++) m[total - 1 - i] = Math.floor(bits / 2 ** (8 * i)) & 255;
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const W = new Uint32Array(64);
  const rotr = (x, r) => (x >>> r) | (x << (32 - r));
  for (let o = 0; o < total; o += 64) {
    for (let t = 0; t < 16; t++) W[t] = (m[o + 4 * t] << 24) | (m[o + 4 * t + 1] << 16) | (m[o + 4 * t + 2] << 8) | m[o + 4 * t + 3];
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

// UTF-8 byte count of a string (the manifest's "bytes")
function utf8Bytes(str) {
  let n = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) n += 1; else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length && str.charCodeAt(i + 1) >= 0xdc00 && str.charCodeAt(i + 1) <= 0xdfff) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

// The newest "airport-data-YYYY-MM-DD" release from a GitHub releases list (newest cycle first,
// drafts and pre-releases never), with both files attached; or null.
function pickFaaRelease(list) {
  if (!Array.isArray(list)) return null;
  const ok = list.filter((r) => r && !r.draft && !r.prerelease && /^airport-data-\d{4}-\d{2}-\d{2}$/.test(String(r.tag_name || "")))
    .map((r) => {
      const a = (n) => (Array.isArray(r.assets) ? r.assets : []).find((x) => x && x.name === n);
      const set = a("airport-data.json"), man = a("airport-data-manifest.json");
      return set && man && set.browser_download_url && man.browser_download_url
        ? { tag: r.tag_name, cycle: r.tag_name.slice(13), setUrl: set.browser_download_url, manifestUrl: man.browser_download_url } : null;
    }).filter(Boolean).sort((x, y) => (x.cycle < y.cycle ? 1 : x.cycle > y.cycle ? -1 : 0));
  return ok[0] || null;
}

// Checks the downloaded set completely against its manifest. Returns {ok, problems, set}.
// prevCycle: the FAA cycle in use (an older set is refused, the same one is fine).
function checkFaaSet(text, manifest, prevCycle) {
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
  if (prevCycle && set.cycle < prevCycle) problems.push(`FAA set ${set.cycle} is older than the one in use (${prevCycle})`);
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
      // The same airport in the FAA data: its K-code's FAA id, or its OurAirports ident
      const ident = String(rec[4] || "");
      const cand = [k.length === 4 && k[0] === "K" ? k.slice(1) : null, ident, ident.length === 4 && ident[0] === "K" ? ident.slice(1) : null]
        .filter((c) => c && faaRec[c] && near(rec, faaRec[c]));
      if (cand.length) { put(k, faaRec[cand[0]]); stats.oaMatched++; continue; }
      put(k, [rec[0], rec[1], rec[2], rec[3], rec[4], null, "oa"]);
      if (!oaIdents.has(ident)) { oaIdents.add(ident); stats.oaAirports++; stats.oaRunways += Array.isArray(rec[3]) ? rec[3].length : 0; }
    }
  }
  return { shards: out, stats };
}
