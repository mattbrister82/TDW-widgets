// One update at a time: a lock in the data folder, renewed at each stage, abandoned when not renewed
// for UPDATE_LOCK_MIN. iCloud delivers it late, so two devices can still both run: the re-check of
// current.json before switching (install) is what keeps their data from mixing.
const UPDATE_LOCK_MIN = 10;
const KEEP_NEW_GEN_MS = 3600000;            // a generation under an hour old is never removed (another device's)
function takeUpdateLock(fm) {
  const base = fm.joinPath(fm.documentsDirectory(), AIRPORT_DATA_DIR);
  if (!fm.fileExists(base)) fm.createDirectory(base, true);
  const f = fm.joinPath(base, "update-lock.json");
  const busy = (m) => Object.assign(new Error(m), { stage: "busy" });
  if (fm.fileExists(f) && fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(f) && !fm.isFileDownloaded(f)) {
    throw busy("Couldn't check for another update (its lock is still arriving from iCloud). Try again shortly");
  }
  let l = null;
  try { l = fm.fileExists(f) ? JSON.parse(fm.readString(f)) : null; } catch (e) { l = null; }
  let last = l ? Math.max(Date.parse(l.started) || 0, Date.parse(l.beat) || 0) : NaN;
  if (!l && fm.fileExists(f)) { try { last = fm.modificationDate(f).getTime(); } catch (e) { last = Date.now(); } }   // unreadable: by its file date
  if (Math.abs(Date.now() - last) < UPDATE_LOCK_MIN * 60000) {
    throw busy(`Another update is running (on this or another device; started or last active under ${UPDATE_LOCK_MIN} minutes ago). Try again later`);
  }
  const me = { started: new Date().toISOString(), beat: new Date().toISOString(), id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
  fm.writeString(f, JSON.stringify(me));
  return {
    // Still ours (else another device took over: stop, nothing switched), then renewed
    beat() {
      let c = null;
      try { c = JSON.parse(fm.readString(f)); } catch (e) { c = null; }
      if (!c || c.id !== me.id) throw Object.assign(new Error("Another device took over the update"), { stage: "busy" });
      me.beat = new Date().toISOString();
      fm.writeString(f, JSON.stringify(me));
    },
    release() { try { const c = JSON.parse(fm.readString(f)); if (c && c.id === me.id) fm.remove(f); } catch (e) { /* expires */ } },
  };
}
// A generation's time from its name ("20261209T220000Z" or, from now on, "20261209T220000123Z"); NaN if unreadable
function genTime(g) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})?Z$/.exec(String(g || ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +(m[7] || 0)) : NaN;
}

// Writes a generation, reads it back, then switches current.json to it, unless another update
// switched it meanwhile (startGen: current.json's generation when this run began). Returns the size.
async function install(fm, built, startGen, beat = () => {}) {
  const base = fm.joinPath(fm.documentsDirectory(), AIRPORT_DATA_DIR);
  if (!fm.fileExists(base)) fm.createDirectory(base, true);
  const gen = built.manifest.gen, dir = fm.joinPath(base, `gen-${gen}`);
  let bytes = 0;
  try {
    if (fm.fileExists(dir)) fm.remove(dir);
    fm.createDirectory(dir, true);
    for (const [c, shard] of Object.entries(built.shards)) {
      const s = JSON.stringify(shard);
      bytes += s.length;
      fm.writeString(fm.joinPath(dir, `${c}.json`), s);
    }
    // Every file read back and complete before the manifest (which makes the folder usable)
    for (const [c, n] of Object.entries(built.manifest.files)) {
      const back = JSON.parse(fm.readString(fm.joinPath(dir, `${c}.json`)));
      if (Object.keys(back).length !== n) throw new Error(`${c}.json: ${Object.keys(back).length} of ${n} entries written`);
    }
    // The airport position index for NEAREST, built from these shards and tied to this generation
    // (review of #126, Dec 2026). Optional: if it can't be written, the widgets build it as before.
    try {
      const seen = new Map();
      for (const shard of Object.values(built.shards)) indexAdd(seen, shard);
      const ix = JSON.stringify({ v: AIRPORT_INDEX_V, gen, a: indexOf(seen) });
      fm.writeString(fm.joinPath(dir, "index.json"), ix);
      if (JSON.parse(fm.readString(fm.joinPath(dir, "index.json"))).gen !== gen) fm.remove(fm.joinPath(dir, "index.json"));
    } catch (e) { try { fm.remove(fm.joinPath(dir, "index.json")); } catch (e2) { /* the widgets build it */ } }
    fm.writeString(fm.joinPath(dir, "manifest.json"), JSON.stringify(built.manifest));
    if (JSON.parse(fm.readString(fm.joinPath(dir, "manifest.json"))).gen !== gen) throw new Error("manifest not written");
  } catch (e) {
    try { if (fm.fileExists(dir)) fm.remove(dir); } catch (e2) { /* left for the next run to replace */ }
    throw Object.assign(new Error(`Couldn't save the new data (${e.message || e})`), { stage: "write" });
  }
  // Switch: the previous generation stays as the fallback
  const ptrPath = fm.joinPath(base, "current.json");
  try { beat(); } catch (e) { try { fm.remove(dir); } catch (e2) { /* removed later */ } throw e; }
  const old = await dataJson(fm, ptrPath);
  if ((old && genOk(old.gen) ? old.gen : null) !== (startGen || null)) {
    try { fm.remove(dir); } catch (e) { /* removed later */ }
    throw Object.assign(new Error("Another update finished while this one was running: its data is kept"), { stage: "conflict" });
  }
  const previous = old && genOk(old.gen) && old.gen !== gen ? old.gen : null;
  try {
    fm.writeString(ptrPath, JSON.stringify({ schema: AIRPORT_DATA_SCHEMA, gen, previous, switched: new Date().toISOString() }));
    if (JSON.parse(fm.readString(ptrPath)).gen !== gen) throw new Error("not confirmed");
  } catch (e) {
    throw Object.assign(new Error(`The new data was saved but the switch to it wasn't confirmed (${e.message || e})`), { stage: "switch" });
  }
  // Older generations removed only now; the schema 1 files stay for scripts not yet updated
  try {
    for (const n of fm.listContents(base)) {
      const t = genTime(n.slice(4));
      if (/^gen-/.test(n) && n !== `gen-${gen}` && n !== `gen-${previous}` && Number.isFinite(t) && Date.now() - t > KEEP_NEW_GEN_MS) { try { fm.remove(fm.joinPath(base, n)); } catch (e) { /* next run */ } }
    }
  } catch (e) { /* next run */ }
  // The data folders much older versions used (one had this script's name and showed up as a
  // second "Airport Directory" in Scriptable)
  for (const oldName of ["Airport Directory", "TDW Airports"]) {
    const o = fm.joinPath(fm.documentsDirectory(), oldName);
    try { if (fm.fileExists(o) && fm.isDirectory(o)) fm.remove(o); } catch (e) { /* leave it */ }
  }
  return { bytes, previous };
}

