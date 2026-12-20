// Generated from src/widgets/updater.js by src/build.mjs. Edit the files in src/, then run: node src/build.mjs
// Update TDW Widgets — installs the approved TDW widget release (Scriptable)
// Tap ▶︎ to update. It installs the newest approved release from GitHub
// (github.com/mattbrister82/TDW-widgets), keeping each script's icon and color. With iCloud on,
// your other devices get the scripts too. Only the scripts listed in the release are touched.
// Widgets pick up the new code at their next refresh; run a script once to see it now.
//
// Safe updates (docs/DEVELOPMENT.md, "Releases and Update TDW Widgets"):
// - Approved release: the newest "scripts-YYYY-MM-DD-N" tag, which GitHub puts on the commit where
//   the owner's merge changed manifest.json's version. Every file comes from that one commit, never
//   from the tip of main, so changes not yet released are never installed.
// - release.json (in that commit) lists each script's size and SHA-256. Every script is downloaded
//   and checked first; if any fails, nothing is replaced.
// - The installed set is copied to "TDW Update/previous" before anything is replaced, so "Undo last
//   update" can put it back. A journal ("TDW Update/state.json") lets an interrupted install be
//   finished, or undone, on the next run. A script still downloading from iCloud stops the update
//   (nothing changed) rather than leave a mix of versions.

const OWNER = "mattbrister82";
const REPO = "TDW-widgets";
const TAG_PREFIX = "scripts-";
const SELF = "Update TDW Widgets";
const WORK = "TDW Update";                 // in Scriptable's folder; not a script, so not listed as one
const LOCK_MINUTES = 5;                    // a lock not renewed for this long is abandoned
// Only these script names are ever written or removed: your own scripts (any other name) are never touched
const NAME_OK = /^(TDW [A-Za-z0-9][A-Za-z0-9 -]{0,40}|Airport Directory|Update TDW Widgets)$/;

// ---------- SHA-256 (no crypto in Scriptable) ----------
// Used by Airport Directory (the FAA data set) and Update TDW Widgets (each script of a release),
// both checked against the SHA-256 and byte count published with them. Unit-tested against Node's
// crypto (tests/unit/airport-faa.test.mjs).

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

// Scriptable keeps a script's icon and color in comment lines at the top of its file.
const META = /^\/\/ Variables used by Scriptable\.\n\/\/ These must be at the very top of the file\. Do not edit\.\n\/\/ [^\n]*\n/;
const metaOf = (code) => (String(code).match(META) || [""])[0];
const bodyOf = (code) => String(code).replace(META, "");
const hex64 = (s) => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);

// "scripts-2026-12-09-101" -> { tag, version: "2026-12-09 #101", n: 101 } or null
function parseTag(ref) {
  const m = /^(?:refs\/tags\/)?scripts-(\d{4}-\d{2}-\d{2})-(\d+)$/.exec(String(ref || ""));
  return m ? { tag: `${TAG_PREFIX}${m[1]}-${m[2]}`, version: `${m[1]} #${m[2]}`, n: Number(m[2]), date: m[1] } : null;
}
// The newest approved release from GitHub's tag list: highest release number (then date)
function pickRelease(refs) {
  if (!Array.isArray(refs)) return null;
  const list = refs.map((r) => {
    const t = r && parseTag(r.ref);
    const sha = r && r.object && r.object.type === "commit" && /^[0-9a-f]{40}$/.test(String(r.object.sha)) ? r.object.sha : null;
    return t && sha ? { ...t, sha } : null;
  }).filter(Boolean).sort((a, b) => b.n - a.n || (a.date < b.date ? 1 : -1));
  return list[0] || null;
}
// release.json checked: the tag's version, a script list, a size and SHA-256 for each
function checkRelease(rel, want) {
  if (!rel || rel.format !== "tdw-release-1" || !Array.isArray(rel.scripts) || !rel.files || typeof rel.files !== "object") return "release.json isn't readable";
  if (rel.version !== want.version) return `release.json says ${rel.version}, the tag ${want.version}`;
  if (!rel.scripts.length || !rel.scripts.includes(SELF)) return "release.json lists no scripts";
  // Names: TDW's own, each once (iCloud folders ignore case), no paths; files: exactly those scripts
  const seen = new Set();
  for (const n of rel.scripts) {
    if (typeof n !== "string" || !NAME_OK.test(n)) return `release.json: unexpected script name ${JSON.stringify(n)}`;
    if (seen.has(n.toLowerCase())) return `release.json: ${n} listed twice`;
    seen.add(n.toLowerCase());
  }
  const extra = Object.keys(rel.files).filter((k) => !rel.scripts.includes(k));
  if (extra.length) return `release.json: unexpected entries ${extra.map((k) => JSON.stringify(k)).join(", ")}`;
  for (const n of rel.scripts) {
    const f = rel.files[n];
    if (!f || f.path !== `scripts/${n}.js` || !Number.isInteger(f.bytes) || f.bytes < 500 || !hex64(f.sha256)) return `release.json: ${n} has no size or SHA-256`;
  }
  return null;
}
// A script's text matches its release entry (size in UTF-8 bytes and SHA-256)
const matches = (text, f) => typeof text === "string" && utf8Bytes(text) === f.bytes && sha256Hex(text) === f.sha256;

// One request; text, or an error naming what failed
async function getText(url, headers = {}) {
  const req = new Request(url);
  req.headers = { "User-Agent": "TDW-widgets Update", ...headers };
  req.timeoutInterval = 30;
  const text = await req.loadString();
  const status = req.response && req.response.statusCode;
  if (status !== 200) throw new Error(`HTTP ${status}`);
  return text;
}
// A file from the approved commit (raw link by commit: always that exact version), else the API
async function fileAt(sha, rel) {
  const enc = rel.split("/").map(encodeURIComponent).join("/");
  try { return await getText(`https://raw.githubusercontent.com/${OWNER}/${REPO}/${sha}/${enc}`); }
  catch (e) {
    return getText(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${enc}?ref=${sha}`, { Accept: "application/vnd.github.raw" });
  }
}

// ---------- Files ----------
function files() {
  let fm, icloud = true;
  try { fm = FileManager.iCloud(); fm.documentsDirectory(); } catch (e) { fm = FileManager.local(); icloud = false; }
  const dir = fm.documentsDirectory(), work = fm.joinPath(dir, WORK);
  const p = (...a) => a.reduce((x, y) => fm.joinPath(x, y));
  const ensure = (d) => { if (!fm.fileExists(d)) fm.createDirectory(d, true); };
  const readJ = (f) => { try { return fm.fileExists(f) ? JSON.parse(fm.readString(f)) : null; } catch (e) { return null; } };
  // A file that iCloud hasn't brought to this device yet is fetched; one that can't be is reported
  const ready = async (f) => {
    if (!fm.fileExists(f)) return true;
    if (icloud && fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(f) && !fm.isFileDownloaded(f)) {
      try { await fm.downloadFileFromiCloud(f); } catch (e) { return false; }
      return fm.isFileDownloaded(f);
    }
    return true;
  };
  return { fm, icloud, dir, work, p, ensure, readJ, ready, script: (n) => p(dir, `${n}.js`),
    writeJ: (f, o) => { fm.writeString(f, JSON.stringify(o)); if (JSON.stringify(JSON.parse(fm.readString(f))) !== JSON.stringify(o)) throw new Error(`${f} not written`); } };
}
const nothing = (msg, extra = {}) => Object.assign(new Error(msg), { nothing: true }, extra);   // no script changed
const partial = (msg) => Object.assign(new Error(msg), { partial: true });                       // some changed: msg says which

// The journal ("TDW Update/state.json"), read only once it's on this device
async function readState(F) {
  const f = F.p(F.work, "state.json");
  if (!(await F.ready(f))) throw nothing("The update record is still arriving from iCloud. Try again in a minute");
  return F.readJ(f);
}

// The installed scripts of a release: { name: { text, body } } ; missing ones absent. Throws (nothing
// changed) when one is still on its way from iCloud.
async function installed(F, names) {
  const out = {}, waiting = [];
  for (const n of names) {
    const f = F.script(n);
    if (!F.fm.fileExists(f)) continue;
    if (!(await F.ready(f))) { waiting.push(n); continue; }
    const text = F.fm.readString(f);
    out[n] = { text, body: bodyOf(text) };
  }
  if (waiting.length) throw nothing(`${waiting.join(", ")} still downloading from iCloud. Try again in a minute`);
  return out;
}

// Is the backup folder whole? true: info.json lists scripts and each is there with its SHA-256;
// false: missing or damaged; null: can't be told yet (a file still on its way from iCloud).
function backupWhole(F, dir) {
  const away = (f) => F.icloud && F.fm.fileExists(f) && F.fm.isFileStoredIniCloud && F.fm.isFileStoredIniCloud(f) && !F.fm.isFileDownloaded(f);
  const inf = F.p(dir, "info.json");
  if (away(inf)) return null;
  const info = F.readJ(inf);
  if (!info || !info.files || typeof info.files !== "object" || !Object.keys(info.files).length) return false;
  for (const [n, h] of Object.entries(info.files)) {
    const f = F.p(dir, `${n}.js`);
    if (!NAME_OK.test(n) || !F.fm.fileExists(f)) return false;
    if (away(f)) return null;
    try { if (sha256Hex(bodyOf(F.fm.readString(f))) !== h) return false; } catch (e) { return false; }
  }
  return true;
}
// A backup swap that was cut short (review of #153: the older backup was deleted before the new one
// was in place, so a failed move left no undo at all). The older backup waits in "previous-old" during
// the swap; found there on a later run, it is put back unless "previous" is whole (then the swap had
// finished and only the cleanup was missed).
// Returns what it found: "none" (nothing set aside), "kept" ("previous" is whole: the leftover was
// dropped), "restored" (the older backup put back), or "pending": "previous" can't be judged yet
// because iCloud is still bringing its files. Pending decides nothing and changes nothing (review of
// #155: the swap had gone on regardless and deleted the older backup, the only verified one).
// It changes the backup folders, so it is only ever called under the updater's lock (update and
// undo); reading the backup (readBackup, the "Undo last update" offer) never calls it.
function recoverBackup(F) {
  const prev = F.p(F.work, "previous"), old = F.p(F.work, "previous-old");
  if (!F.fm.fileExists(old)) return "none";
  const whole = backupWhole(F, prev);
  if (whole === null) return "pending";
  if (whole) { try { F.fm.remove(old); } catch (e) { /* next run */ } return "kept"; }
  if (F.fm.fileExists(prev)) F.fm.remove(prev);
  F.fm.move(old, prev);
  return "restored";
}
// Copies the installed set to "previous" (complete, checked). The older copy is set aside, not
// deleted, until the new one is in place and reads back whole; if that fails it is put back (or, if
// even that fails, by recoverBackup on the next run). info: its version and each script's SHA-256
// (body, without the icon lines); the scripts it lists are the whole previous installation (one the
// update adds isn't in it).
function saveBackup(F, inst, version) {
  const tmp = F.p(F.work, "previous-new"), prev = F.p(F.work, "previous"), old = F.p(F.work, "previous-old");
  // An earlier swap still undecided (iCloud): no new swap, and the backup set aside stays where it is
  if (recoverBackup(F) === "pending") throw new Error("the saved previous version is still arriving from iCloud: try again in a minute");
  if (F.fm.fileExists(tmp)) F.fm.remove(tmp);
  F.ensure(tmp);
  const info = { version, saved: new Date().toISOString(), files: {} };
  for (const [n, s] of Object.entries(inst)) {
    F.fm.writeString(F.p(tmp, `${n}.js`), s.text);
    if (F.fm.readString(F.p(tmp, `${n}.js`)) !== s.text) throw new Error(`backup of ${n} not written`);
    info.files[n] = sha256Hex(s.body);
  }
  F.writeJ(F.p(tmp, "info.json"), info);
  if (F.fm.fileExists(old)) F.fm.remove(old);          // only a leftover beside a whole "previous" can still be here
  const had = F.fm.fileExists(prev);
  if (had) F.fm.move(prev, old);
  try {
    F.fm.move(tmp, prev);
    // Read back where it now is: the list, and every script as saved
    if (JSON.stringify(F.readJ(F.p(prev, "info.json"))) !== JSON.stringify(info)) throw new Error("the new backup's list didn't read back");
    for (const [n, sc] of Object.entries(inst)) if (F.fm.readString(F.p(prev, `${n}.js`)) !== sc.text) throw new Error(`the new backup of ${n} didn't read back`);
  } catch (e) {
    try { if (F.fm.fileExists(prev)) F.fm.remove(prev); if (had) F.fm.move(old, prev); } catch (e2) { /* recoverBackup, next run */ }
    throw e;
  }
  if (had) { try { F.fm.remove(old); } catch (e) { /* next run */ } }
  return Object.keys(info.files);
}
// The backup, checked: { version, files: { name: text } } or null (missing, damaged, or not yet on
// this device)
async function readBackup(F) {
  const prev = F.p(F.work, "previous"), inf = F.p(prev, "info.json");
  if (!(await F.ready(inf))) return null;
  const info = F.readJ(inf);
  if (!info || !info.files || typeof info.files !== "object" || !Object.keys(info.files).length) return null;
  const files = {};
  for (const [n, h] of Object.entries(info.files)) {
    const f = F.p(prev, `${n}.js`);
    if (!NAME_OK.test(n) || !F.fm.fileExists(f) || !(await F.ready(f))) return null;
    const text = F.fm.readString(f);
    if (sha256Hex(bodyOf(text)) !== h) return null;
    files[n] = text;
  }
  return { version: info.version, files };
}

// One script written (icon lines of the installed copy kept) and read back
function writeOne(F, n, text) {
  const f = F.script(n);
  const old = F.fm.fileExists(f) ? F.fm.readString(f) : "";
  const code = metaOf(old) + bodyOf(text);
  F.fm.writeString(f, code);
  if (F.fm.readString(f) !== code) throw new Error(`${n} not written`);
}
// One script put back exactly as saved: its saved text, icon and color lines included (review, Dec 2026:
// a failed write can leave a file without its header, and the normal writer would copy that missing
// header). Read back and compared with the saved text.
function restoreOne(F, n, text) {
  const f = F.script(n);
  F.fm.writeString(f, text);
  if (F.fm.readString(f) !== text) throw new Error(`${n} not restored`);
}
// Writes scripts, the updater itself last; the lock renewed before each. On failure the error
// carries done: the scripts already (or perhaps half) written.
function writeScripts(F, bodies, beat) {
  const names = Object.keys(bodies).sort((a, b) => (a === SELF) - (b === SELF));
  const done = [];
  for (const n of names) {
    try {
      beat();
      done.push(n);                                    // counted before writing: a half-written file is put back too
      writeOne(F, n, bodies[n]);
    } catch (e) { throw Object.assign(e instanceof Error ? e : new Error(String(e)), { done }); }
  }
  return done;
}
// Puts scripts back as they were: each name from `before` ({name: full saved text}), written exactly as
// saved; a name not in it didn't exist before, so it's removed. Never stops at the first failure: { done, failed }.
function putBack(F, before, names, beat) {
  const done = [], failed = [];
  for (const n of names) {
    try {
      beat();
      if (Object.prototype.hasOwnProperty.call(before, n)) restoreOne(F, n, before[n]);
      else if (F.fm.fileExists(F.script(n))) {
        F.fm.remove(F.script(n));
        if (F.fm.fileExists(F.script(n))) throw new Error(`${n} not removed`);
      }
      done.push(n);
    } catch (e) { if (e && e.lost) throw e; failed.push(n); }
  }
  return { done, failed };
}

// Lock: one update (or undo) at a time. Renewed before every step, so a long update keeps it;
// one not renewed for LOCK_MINUTES is abandoned and can be taken. iCloud shares this folder, but
// delivers it late: two devices can still both take it (iCloud has no atomic lock). The journal,
// the checks of every script and the repair of a mixed set are what keep that safe.
async function takeLock(F) {
  const f = F.p(F.work, "lock.json"), ms = LOCK_MINUTES * 60000;
  if (!(await F.ready(f))) throw nothing("Couldn't check for another update (its lock is still arriving from iCloud). Try again shortly");
  if (F.fm.fileExists(f)) {
    const l = F.readJ(f);
    let last = l ? Math.max(Date.parse(l.started) || 0, Date.parse(l.beat) || 0) : NaN;
    if (!l) { try { last = F.fm.modificationDate(f).getTime(); } catch (e) { last = Date.now(); } }   // unreadable: by its file date
    if (Math.abs(Date.now() - last) < ms) throw nothing(`Another update or undo is running (on this or another device; started or last active under ${LOCK_MINUTES} minutes ago). Try again shortly`);
  }
  const me = { started: new Date().toISOString(), beat: new Date().toISOString(), id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
  F.writeJ(f, me);
  return {
    // Before every step: still ours (else another device took over: stop), then renewed
    beat() {
      const c = F.readJ(f);
      if (!c || c.id !== me.id) throw Object.assign(new Error("Another device took over this update"), { lost: true });
      me.beat = new Date().toISOString();
      F.writeJ(f, me);
    },
    release() { try { const c = F.readJ(f); if (c && c.id === me.id) F.fm.remove(f); } catch (e) { /* expires */ } },
  };
}

// ---------- Install ----------
// What the journal says was cut short, put right first (under the lock). Returns { note, stop } or null.
// - An install: finished from the checked copies in staging; else (not a repair) undone from the
//   backup, scripts it added removed; a repair is simply redone by this run; with neither copy, this
//   run installs the newest release over whatever is there.
// - An undo: finished from the backup; then this run stops (it doesn't reinstall what was undone).
async function recover(F, lock) {
  const sf = F.p(F.work, "state.json"), st = await readState(F);
  if (!st || (st.phase !== "installing" && st.phase !== "undoing")) return null;
  const b = await readBackup(F);
  if (st.phase === "undoing") {
    const names = [...(st.restore || []), ...(st.remove || [])].filter((n) => NAME_OK.test(n) && n !== SELF);
    if (!b) {
      F.writeJ(sf, { phase: "done", installed: null, at: new Date().toISOString(), canUndo: false });
      return { note: `An interrupted undo couldn't be finished (the saved version can't be read): installing the newest release instead.` };
    }
    const r = putBack(F, b.files, names, lock.beat);
    if (r.failed.length) throw partial(`An interrupted undo is still unfinished: ${r.failed.join(", ")} couldn't be put back (${r.done.length} of ${names.length} done). Run Update TDW Widgets again to finish it.`);
    F.writeJ(sf, { phase: "done", installed: b.version, undoneFrom: st.from || null, at: new Date().toISOString(), canUndo: false, scripts: Object.keys(b.files), added: [] });
    return { note: `An interrupted undo was finished: ${b.version} is back. Run Update TDW Widgets again for the newest release.`, stop: true };
  }
  // An install
  const stage = F.p(F.work, "staging"), bodies = {};
  const names = Array.isArray(st.names) ? st.names.filter((n) => NAME_OK.test(n)) : [];
  let whole = names.length > 0 && names.length === (st.names || []).length && st.files && typeof st.files === "object";
  for (const n of whole ? names : []) {
    const f = F.p(stage, `${n}.js`);
    const t = F.fm.fileExists(f) && (await F.ready(f)) ? F.fm.readString(f) : null;
    if (!t || !st.files[n] || !matches(t, st.files[n])) { whole = false; break; }
    bodies[n] = t;
  }
  if (whole) {
    try { writeScripts(F, bodies, lock.beat); }
    catch (e) { throw partial(`An interrupted update to ${st.to} is still unfinished (${e.message || e}). Run Update TDW Widgets again to finish it.`); }
    F.writeJ(sf, { phase: "done", installed: st.to, tag: st.tag, sha: st.sha, at: new Date().toISOString(), from: st.from,
      canUndo: st.repair ? !!st.canUndo : true, scripts: st.scripts || null, added: st.added || [] });
    return { note: `An interrupted update to ${st.to} was finished.` };
  }
  if (st.repair) {
    F.writeJ(sf, { phase: "done", installed: st.to, at: new Date().toISOString(), canUndo: !!st.canUndo, scripts: st.scripts || null, added: st.added || [] });
    return { note: `An interrupted repair of ${st.to} is being redone.` };
  }
  if (!b) {
    F.writeJ(sf, { phase: "done", installed: null, at: new Date().toISOString(), canUndo: false });
    return { note: `An interrupted update to ${st.to} couldn't be finished or undone from the saved copies: installing the newest release over it.` };
  }
  const r = putBack(F, b.files, names, lock.beat);
  if (r.failed.length) throw partial(`An interrupted update to ${st.to} couldn't be undone: ${r.failed.join(", ")} couldn't be put back. Run Update TDW Widgets again.`);
  F.writeJ(sf, { phase: "done", installed: b.version, at: new Date().toISOString(), restored: true, canUndo: false, scripts: Object.keys(b.files), added: [] });
  return { note: `An interrupted update to ${st.to} was undone: ${b.version} is back.` };
}

async function update(F, lock) {
  const notes = [];
  // A backup swap cut short on an earlier run is put right first, under the lock ("pending": iCloud
  // is still bringing it; left alone, and saveBackup below then refuses to start another swap)
  try { recoverBackup(F); } catch (e) { /* the backup is read as it stands */ }
  const r0 = await recover(F, lock);
  if (r0) notes.push(r0.note);
  if (r0 && r0.stop) return { stopped: true, notes };
  const sf = F.p(F.work, "state.json");
  const st = (await readState(F)) || {};
  // The approved release
  let rel;
  try {
    lock.beat();
    const refs = JSON.parse(await getText(`https://api.github.com/repos/${OWNER}/${REPO}/git/matching-refs/tags/${TAG_PREFIX}`, { Accept: "application/vnd.github+json" }));
    rel = pickRelease(refs);
  } catch (e) { if (e.lost) throw nothing(e.message); throw nothing(`Couldn't reach GitHub (${e.message || e})`, { net: true }); }
  if (!rel) throw nothing("No approved release found on GitHub");
  let manifest;
  try { lock.beat(); manifest = JSON.parse(await fileAt(rel.sha, "release.json")); } catch (e) { throw nothing(e.lost ? e.message : `release.json for ${rel.version} couldn't be read (${e.message || e})`); }
  const bad = checkRelease(manifest, rel);
  if (bad) throw nothing(`${bad}: not installed`);
  // What's installed now (a script still syncing from iCloud stops here, nothing changed)
  const inst = await installed(F, manifest.scripts);
  const differ = manifest.scripts.filter((n) => !inst[n] || !matches(inst[n].body, manifest.files[n]));
  const res = { version: rel.version, notes, updated: [], added: [], same: manifest.scripts.filter((n) => !differ.includes(n)), mixed: false };
  if (!differ.length) {
    if (st.installed !== rel.version || st.phase !== "done") F.writeJ(sf, { ...st, phase: "done", installed: rel.version, tag: rel.tag, sha: rel.sha, at: new Date().toISOString(), scripts: manifest.scripts });
    return res;
  }
  // Installed release says this version, yet some scripts differ: iCloud behind, or changed by hand
  res.mixed = st.installed === rel.version;
  // Every changed script downloaded and checked before anything is replaced
  const stage = F.p(F.work, "staging");
  const bodies = {}, failed = [];
  try {
    if (F.fm.fileExists(stage)) F.fm.remove(stage);
    F.ensure(stage);
    for (const n of differ) {
      try {
        lock.beat();
        const t = await fileAt(rel.sha, manifest.files[n].path);
        if (!matches(t, manifest.files[n])) throw new Error("size or SHA-256 doesn't match the release");
        F.fm.writeString(F.p(stage, `${n}.js`), t);
        if (!matches(F.fm.readString(F.p(stage, `${n}.js`)), manifest.files[n])) throw new Error("not saved whole");
        bodies[n] = t;
      } catch (e) { if (e.lost) throw e; failed.push(`${n} (${e.message || e})`); }
    }
  } catch (e) { throw nothing(e.lost ? e.message : `Couldn't prepare the update (${e.message || e})`); }
  if (failed.length) throw nothing(`Not all scripts of ${rel.version} could be downloaded and checked: ${failed.join("; ")}`);
  // The installed set kept whole first, then the journal, then the scripts. A repair keeps the
  // existing backup: it's the last whole version. "added": scripts the previous installation hadn't.
  let prevNames;
  try {
    lock.beat();
    const kept = res.mixed ? await readBackup(F) : null;
    prevNames = kept ? Object.keys(kept.files) : saveBackup(F, inst, st.installed || `the scripts before ${rel.version}`);
    F.writeJ(sf, { phase: "installing", to: rel.version, tag: rel.tag, sha: rel.sha, from: st.installed || null, names: differ,
      files: Object.fromEntries(differ.map((n) => [n, manifest.files[n]])), started: new Date().toISOString(),
      repair: res.mixed, canUndo: res.mixed ? !!st.canUndo : true, scripts: manifest.scripts,
      added: manifest.scripts.filter((n) => !prevNames.includes(n)) });
  } catch (e) { throw nothing(e.lost ? e.message : `Couldn't save the current scripts before updating (${e.message || e})`); }
  try { writeScripts(F, bodies, lock.beat); }
  catch (e) {
    const done = e.done || [];
    if (e.lost) throw partial(`Another device took over during the update (${done.length} of ${differ.length} scripts replaced). Its update finishes or undoes this one; until then the scripts may be mixed. Run Update TDW Widgets again later.`);
    // Put back exactly what was there (in memory); a script that wasn't there is removed again
    const before = Object.fromEntries(Object.entries(inst).map(([n, s]) => [n, s.text]));
    let r;
    try { r = putBack(F, before, done, lock.beat); } catch (e2) { r = { done: [], failed: done }; }
    if (r.failed.length) throw partial(`Writing the scripts failed (${e.message || e}) after ${done.length} of ${differ.length}, and ${r.failed.join(", ")} couldn't be put back: they may be the new version. Run Update TDW Widgets again: it finishes the update.`);
    try { F.writeJ(sf, { ...st, phase: "done", at: new Date().toISOString() }); }
    catch (e3) { throw partial(`Writing the scripts failed (${e.message || e}); the scripts were put back, but the update record wasn't. Run Update TDW Widgets again: it finishes the update.`); }
    throw nothing(`Writing the scripts failed (${e.message || e}); the ${done.length} already replaced ${done.length === 1 ? "was" : "were"} put back`);
  }
  F.writeJ(sf, { phase: "done", installed: rel.version, tag: rel.tag, sha: rel.sha, from: st.installed || null, at: new Date().toISOString(),
    canUndo: res.mixed ? !!st.canUndo : true, scripts: manifest.scripts, added: manifest.scripts.filter((n) => !prevNames.includes(n)) });
  try { F.fm.remove(stage); } catch (e) { /* next run */ }
  for (const n of differ) (inst[n] ? res.updated : res.added).push(n);
  return res;
}

// Undo: the saved previous set back (checked first), scripts the update added removed; the updater
// itself stays as it is. Journalled, so an interrupted undo is finished by the next run.
async function undo(F, lock) {
  const sf = F.p(F.work, "state.json"), st = await readState(F);
  if (!st || st.phase !== "done" || !st.canUndo) throw nothing("Nothing to undo (another update or undo may have run meanwhile)");
  try { recoverBackup(F); } catch (e) { /* the backup is read as it stands */ }
  const b = await readBackup(F);
  if (!b) throw nothing("No complete previous version saved");
  const keep = Object.keys(b.files).filter((n) => n !== SELF);
  const extra = (Array.isArray(st.added) ? st.added : []).filter((n) => NAME_OK.test(n) && n !== SELF && !keep.includes(n));
  const now = await installed(F, [...keep, ...extra]);
  const restore = keep.filter((n) => !now[n] || now[n].body !== bodyOf(b.files[n]));
  const remove = extra.filter((n) => now[n]);
  lock.beat();
  F.writeJ(sf, { phase: "undoing", to: b.version, from: st.installed || null, restore, remove, started: new Date().toISOString() });
  let r;
  try { r = putBack(F, b.files, [...restore, ...remove], lock.beat); }
  catch (e) { throw partial(`Another device took over during the undo. Run Update TDW Widgets again later: it finishes the undo.`); }
  if (r.failed.length) throw partial(`Undo stopped partway: ${r.failed.join(", ")} couldn't be put back (${r.done.length} of ${restore.length + remove.length} done). Run Update TDW Widgets again: it finishes the undo first.`);
  F.writeJ(sf, { phase: "done", installed: b.version, undoneFrom: st.installed || null, at: new Date().toISOString(), canUndo: false, scripts: Object.keys(b.files), added: [] });
  return { version: b.version, from: st.installed || null, restored: restore.length, removed: remove };
}

// "Undo last update" is offered after an update until it's used (and while the backup is whole)
async function undoable(F) {
  try {
    const st = await readState(F);
    return !!(st && st.phase === "done" && st.canUndo && (await readBackup(F)));
  } catch (e) { return false; }
}
// Runs fn under the lock (taken before anything else, released after)
async function locked(F, fn) {
  F.ensure(F.work);
  const lock = await takeLock(F);
  try { return await fn(lock); } finally { lock.release(); }
}
// The last line of a failure: what state the scripts are in
const after = (e) => e.nothing ? "Your scripts weren't changed." : e.partial ? "" :
  "Some scripts may have been replaced. Run Update TDW Widgets again: it checks every script and finishes or undoes the update.";

// ---------- Run ----------
const F = files();
const al = new Alert();
let canUndo = false;
try {
  const r = await locked(F, (lock) => update(F, lock));
  canUndo = await undoable(F);
  if (r.stopped) {
    al.title = "Undo finished";
    al.message = r.notes.join("\n");
  } else {
    al.title = r.mixed ? "TDW widgets repaired" : r.updated.length || r.added.length ? "TDW widgets updated" : "Already up to date";
    const lines = [...r.notes, `Version ${r.version}`];
    if (r.mixed) lines.push("Some scripts didn't match this version (iCloud still syncing, or changed): replaced.");
    if (r.updated.length) lines.push(`Updated: ${r.updated.join(", ")}`);
    if (r.added.length) lines.push(`New: ${r.added.join(", ")}`);
    if (r.updated.length || r.added.length) {
      lines.push("Every script was checked against the release before anything was replaced.");
      lines.push(F.icloud ? "Your other devices get these through iCloud (it may take a few minutes; until then they can show a mix)." : "iCloud is off for Scriptable: run this on your other devices too.");
    }
    al.message = lines.join("\n");
  }
} catch (e) {
  al.title = "Update failed";
  al.message = [e.message || String(e), after(e), e.net ? "Check the internet connection and try again." : ""].filter(Boolean).join("\n");
  canUndo = await undoable(F);
}
al.addAction("OK");
if (canUndo) al.addAction("Undo last update");
const choice = await al.present();
if (canUndo && choice === 1) {
  const a2 = new Alert();
  try {
    const u = await locked(F, (lock) => undo(F, lock));
    a2.title = "Last update undone";
    a2.message = `Back to ${u.version} (${u.restored} script${u.restored === 1 ? "" : "s"} restored${u.removed.length ? `; removed, new in the undone update: ${u.removed.join(", ")}` : ""}${u.from ? `; replacing ${u.from}` : ""}).\nRunning Update TDW Widgets again installs the newest release.`;
  } catch (e) {
    a2.title = "Undo failed";
    a2.message = [e.message || String(e), after(e)].filter(Boolean).join("\n");
  }
  a2.addAction("OK");
  await a2.present();
}
Script.complete();
