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
const LOCK_MINUTES = 5;                    // another device's update started this recently: wait

//@include {"file": "core/sha256.js"}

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
  if (waiting.length) throw Object.assign(new Error(`${waiting.join(", ")} still downloading from iCloud. Try again in a minute`), { nothing: true });
  return out;
}

// Copies the installed set to "previous" (complete, checked), replacing the older copy only once the
// new one is whole. info: its version and each script's SHA-256 (body, without the icon lines).
function saveBackup(F, inst, version) {
  const tmp = F.p(F.work, "previous-new"), prev = F.p(F.work, "previous");
  if (F.fm.fileExists(tmp)) F.fm.remove(tmp);
  F.ensure(tmp);
  const info = { version, saved: new Date().toISOString(), files: {} };
  for (const [n, s] of Object.entries(inst)) {
    F.fm.writeString(F.p(tmp, `${n}.js`), s.text);
    if (F.fm.readString(F.p(tmp, `${n}.js`)) !== s.text) throw new Error(`backup of ${n} not written`);
    info.files[n] = sha256Hex(s.body);
  }
  F.writeJ(F.p(tmp, "info.json"), info);
  if (F.fm.fileExists(prev)) F.fm.remove(prev);
  F.fm.move(tmp, prev);
}
// The backup, checked: { version, files: { name: text } } or null
function readBackup(F) {
  const prev = F.p(F.work, "previous"), info = F.readJ(F.p(prev, "info.json"));
  if (!info || !info.files || typeof info.files !== "object" || !Object.keys(info.files).length) return null;
  const files = {};
  for (const [n, h] of Object.entries(info.files)) {
    const f = F.p(prev, `${n}.js`);
    if (!F.fm.fileExists(f)) return null;
    const text = F.fm.readString(f);
    if (sha256Hex(bodyOf(text)) !== h) return null;
    files[n] = text;
  }
  return { version: info.version, files };
}

// Writes scripts (icon lines of the installed copy kept), each read back. The updater itself last.
function writeScripts(F, bodies) {
  const names = Object.keys(bodies).sort((a, b) => (a === SELF) - (b === SELF));
  const done = [];
  for (const n of names) {
    const f = F.script(n);
    try {
      const old = F.fm.fileExists(f) ? F.fm.readString(f) : "";
      const code = metaOf(old) + bodyOf(bodies[n]);
      done.push(n);                                    // counted before writing: a half-written file is put back too
      F.fm.writeString(f, code);
      if (F.fm.readString(f) !== code) throw new Error(`${n} not written`);
    } catch (e) { throw Object.assign(e instanceof Error ? e : new Error(String(e)), { done }); }
  }
  return done;
}

// Lock: one update at a time across devices (iCloud shares this folder)
function takeLock(F) {
  const f = F.p(F.work, "lock.json"), l = F.readJ(f);
  const age = l ? Date.now() - Date.parse(l.started) : NaN;
  if (l && age >= 0 && age < LOCK_MINUTES * 60000) throw Object.assign(new Error("Another update started less than 5 minutes ago (on this or another device). Try again shortly"), { nothing: true });
  const me = { started: new Date().toISOString(), id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
  F.writeJ(f, me);
  return () => { try { const c = F.readJ(f); if (c && c.id === me.id) F.fm.remove(f); } catch (e) { /* stale lock expires */ } };
}

// ---------- Install ----------
// An install the journal says was cut short: finished from the checked staging copies, else the
// scripts already written are put back from the backup. Returns a line for the alert, or null.
function recover(F) {
  const sf = F.p(F.work, "state.json"), st = F.readJ(sf);
  if (!st || st.phase !== "installing") return null;
  const stage = F.p(F.work, "staging"), bodies = {};
  let whole = Array.isArray(st.names) && st.names.length > 0 && st.files;
  for (const n of whole ? st.names : []) {
    const f = F.p(stage, `${n}.js`);
    const t = F.fm.fileExists(f) ? F.fm.readString(f) : null;
    if (!t || !matches(t, st.files[n])) { whole = false; break; }
    bodies[n] = t;
  }
  if (whole) {
    writeScripts(F, bodies);
    F.writeJ(sf, { phase: "done", installed: st.to, tag: st.tag, sha: st.sha, at: new Date().toISOString(), from: st.from, canUndo: true });
    return `An interrupted update to ${st.to} was finished.`;
  }
  const b = readBackup(F);
  if (!b) {
    F.writeJ(sf, { ...st, phase: "broken" });
    return `An interrupted update to ${st.to} couldn't be finished or undone: run Update again.`;
  }
  writeScripts(F, Object.fromEntries(Object.entries(b.files).filter(([n]) => (st.names || []).includes(n))));
  F.writeJ(sf, { phase: "done", installed: b.version, at: new Date().toISOString(), restored: true });
  return `An interrupted update to ${st.to} was undone: ${b.version} is back.`;
}

async function update(F) {
  const notes = [];
  F.ensure(F.work);                        // first run: the folder doesn't exist yet, even with nothing to replace
  const r0 = recover(F);
  if (r0) notes.push(r0);
  const st = F.readJ(F.p(F.work, "state.json")) || {};
  // The approved release
  let rel;
  try {
    const refs = JSON.parse(await getText(`https://api.github.com/repos/${OWNER}/${REPO}/git/matching-refs/tags/${TAG_PREFIX}`, { Accept: "application/vnd.github+json" }));
    rel = pickRelease(refs);
  } catch (e) { throw Object.assign(new Error(`Couldn't reach GitHub (${e.message || e})`), { nothing: true, net: true }); }
  if (!rel) throw Object.assign(new Error("No approved release found on GitHub"), { nothing: true });
  let manifest;
  try { manifest = JSON.parse(await fileAt(rel.sha, "release.json")); } catch (e) { throw Object.assign(new Error(`release.json for ${rel.version} couldn't be read (${e.message || e})`), { nothing: true }); }
  const bad = checkRelease(manifest, rel);
  if (bad) throw Object.assign(new Error(`${bad}: not installed`), { nothing: true });
  // What's installed now (a script still syncing from iCloud stops here, nothing changed)
  const inst = await installed(F, manifest.scripts);
  const differ = manifest.scripts.filter((n) => !inst[n] || !matches(inst[n].body, manifest.files[n]));
  const res = { version: rel.version, notes, updated: [], added: [], same: manifest.scripts.filter((n) => !differ.includes(n)), mixed: false };
  if (!differ.length) {
    if (st.installed !== rel.version) F.writeJ(F.p(F.work, "state.json"), { ...st, phase: "done", installed: rel.version, tag: rel.tag, sha: rel.sha, at: new Date().toISOString() });
    return res;
  }
  // Installed release says this version, yet some scripts differ: iCloud behind, or changed by hand
  res.mixed = st.installed === rel.version;
  // Every changed script downloaded and checked before anything is replaced
  const unlock = takeLock(F);
  try {
    const stage = F.p(F.work, "staging");
    if (F.fm.fileExists(stage)) F.fm.remove(stage);
    F.ensure(stage);
    const bodies = {}, failed = [];
    for (const n of differ) {
      try {
        const t = await fileAt(rel.sha, manifest.files[n].path);
        if (!matches(t, manifest.files[n])) throw new Error("size or SHA-256 doesn't match the release");
        F.fm.writeString(F.p(stage, `${n}.js`), t);
        if (!matches(F.fm.readString(F.p(stage, `${n}.js`)), manifest.files[n])) throw new Error("not saved whole");
        bodies[n] = t;
      } catch (e) { failed.push(`${n} (${e.message || e})`); }
    }
    if (failed.length) throw Object.assign(new Error(`Not all scripts of ${rel.version} could be downloaded and checked: ${failed.join("; ")}`), { nothing: true });
    // The installed set kept whole first, then the journal, then the scripts. A repair (this release
    // already installed, some scripts behind) keeps the existing backup: it's the last whole version
    if (!(res.mixed && readBackup(F))) saveBackup(F, inst, st.installed || `the scripts before ${rel.version}`);
    const sf = F.p(F.work, "state.json");
    F.writeJ(sf, { phase: "installing", to: rel.version, tag: rel.tag, sha: rel.sha, from: st.installed || null, names: differ,
      files: Object.fromEntries(differ.map((n) => [n, manifest.files[n]])), started: new Date().toISOString() });
    try { writeScripts(F, bodies); }
    catch (e) {
      // Put back what was written; the journal stays, so a later run finishes the job if this fails too
      const b = readBackup(F);
      const back = b ? Object.fromEntries((e.done || []).map((n) => [n, b.files[n] ?? null]).filter(([, t]) => t !== null)) : {};
      writeScripts(F, back);
      F.writeJ(sf, { phase: "done", installed: st.installed || null, at: new Date().toISOString(), restored: true });
      throw Object.assign(new Error(`Writing the scripts failed (${e.message || e}); the previous scripts were put back`), { nothing: true });
    }
    F.writeJ(sf, { phase: "done", installed: rel.version, tag: rel.tag, sha: rel.sha, from: st.installed || null, at: new Date().toISOString(),
      canUndo: res.mixed ? !!st.canUndo : true });
    try { F.fm.remove(stage); } catch (e) { /* next run */ }
    for (const n of differ) (inst[n] ? res.updated : res.added).push(n);
    return res;
  } finally { unlock(); }
}

// Undo: the saved previous set back (checked first); the updater itself stays as it is
async function undo(F) {
  const b = readBackup(F);
  if (!b) throw Object.assign(new Error("No complete previous version saved"), { nothing: true });
  const names = Object.keys(b.files).filter((n) => n !== SELF);
  const now = await installed(F, names);
  const unlock = takeLock(F);
  try {
    const back = Object.fromEntries(names.filter((n) => !now[n] || now[n].text !== b.files[n]).map((n) => [n, b.files[n]]));
    writeScripts(F, back);
    const st = F.readJ(F.p(F.work, "state.json")) || {};
    F.writeJ(F.p(F.work, "state.json"), { phase: "done", installed: b.version, undoneFrom: st.installed || null, at: new Date().toISOString(), canUndo: false });
    return { version: b.version, from: st.installed || null, count: Object.keys(back).length };
  } finally { unlock(); }
}

// "Undo last update" is offered after an update until it's used (and while the backup is whole)
function undoable(F) {
  const st = F.readJ(F.p(F.work, "state.json"));
  return !!(st && st.phase === "done" && st.canUndo && readBackup(F));
}

// ---------- Run ----------
const F = files();
const al = new Alert();
let canUndo = false;
try {
  const r = await update(F);
  canUndo = undoable(F);
  al.title = r.mixed ? "TDW widgets repaired" : r.updated.length || r.added.length ? "TDW widgets updated" : "Already up to date";
  const lines = [...r.notes, `Version ${r.version}`];
  if (r.mixed) lines.push("Some scripts didn't match this version (iCloud still syncing, or changed): replaced.");
  if (r.updated.length) lines.push(`Updated: ${r.updated.join(", ")}`);
  if (r.added.length) lines.push(`New: ${r.added.join(", ")}`);
  if (r.updated.length || r.added.length) {
    lines.push("Every script was checked against the release before anything was replaced.");
    lines.push(F.icloud ? "Your other devices get these through iCloud." : "iCloud is off for Scriptable: run this on your other devices too.");
  }
  al.message = lines.join("\n");
} catch (e) {
  al.title = "Update failed";
  al.message = `${e.message || e}\n${e.nothing ? "Your scripts weren't changed." : "Run Update TDW Widgets again."}${e.net ? "\nCheck the internet connection and try again." : ""}`;
  canUndo = undoable(F);
}
al.addAction("OK");
if (canUndo) al.addAction("Undo last update");
const choice = await al.present();
if (canUndo && choice === 1) {
  const a2 = new Alert();
  try {
    const u = await undo(F);
    a2.title = "Last update undone";
    a2.message = `Back to ${u.version} (${u.count} script${u.count === 1 ? "" : "s"} restored${u.from ? `, replacing ${u.from}` : ""}).\nRunning Update TDW Widgets again installs the newest release.`;
  } catch (e) {
    a2.title = "Undo failed";
    a2.message = `${e.message || e}\nYour scripts weren't changed.`;
  }
  a2.addAction("OK");
  await a2.present();
}
Script.complete();
