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

// Is a generation (readGen) whole: every file as saved (its SHA-256; before Dec 2026: its entry count)?
// null: not all of it is on this device
async function genWhole(fm, src) {
  if (src === undefined) return null;
  if (!src) return false;
  for (const [c, n] of Object.entries(src.meta.files)) {
    const p = fm.joinPath(src.dir, `${c}.json`);
    if (fm.fileExists(p) && !(await dataFileReady(fm, p))) return null;
    try { if (Object.keys(JSON.parse(await shardText(fm, src, c))).length !== n) return false; } catch (e) { return false; }
  }
  return true;
}

// Writes a generation, reads it back, then switches current.json to it, unless another update
// switched it meanwhile (startGen: current.json's generation when this run began). Returns the size.
async function install(fm, built, startGen, beat = () => {}) {
  const base = fm.joinPath(fm.documentsDirectory(), AIRPORT_DATA_DIR);
  if (!fm.fileExists(base)) fm.createDirectory(base, true);
  const gen = built.manifest.gen, dir = fm.joinPath(base, `gen-${gen}`);
  let bytes = 0;
  // Written and read back: exactly the same text, not only as many entries (DIR-001, Dec 2026: an elevation
  // changed on its way to the file was installed). Returns its SHA-256, kept in the manifest: the widgets
  // compare it at every read, so a file damaged later isn't used either
  const save = (name, s) => {
    const p = fm.joinPath(dir, `${name}.json`);
    fm.writeString(p, s);
    if (fm.readString(p) !== s) throw new Error(`${name}.json didn't read back as written`);
    return sha256Hex(s);
  };
  const sums = {};
  let sealSum = null;
  try {
    if (fm.fileExists(dir)) fm.remove(dir);
    fm.createDirectory(dir, true);
    for (const [c, shard] of Object.entries(built.shards)) {
      const s = JSON.stringify(shard);
      bytes += s.length;
      sums[c] = save(c, s);
    }
    // Every file listed is there and complete before the manifest (which makes the folder usable)
    for (const [c, n] of Object.entries(built.manifest.files)) {
      const back = built.shards[c] || {};
      if (!sums[c] || Object.keys(back).length !== n) throw new Error(`${c}.json: ${Object.keys(back).length} of ${n} entries written`);
    }
    // The airport position index for NEAREST, built from these shards and tied to this generation
    // (review of #126, Dec 2026). Optional: if it can't be written, the widgets build it as before.
    try {
      const seen = new Map();
      for (const shard of Object.values(built.shards)) indexAdd(seen, shard);
      sums.index = save("index", JSON.stringify({ v: AIRPORT_INDEX_V, gen, a: indexOf(seen) }));
    } catch (e) { try { fm.remove(fm.joinPath(dir, "index.json")); } catch (e2) { /* the widgets build it */ } }
    sealSum = save("manifest", JSON.stringify({ ...built.manifest, sha256: sums, integrity: 1 }));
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
  // The fallback: the data just replaced, unless it's damaged and the one before it is whole (then that
  // one is kept). With no readable pointer: what was known to be in use
  const good = await readPointer(fm, base), place = dataPlace(fm), used = usedGens(place);
  const before = (good ? [good.gen, good.previous] : (await airportDataSources(fm)).map((s) => s.gen)).filter((g) => genOk(g) && g !== gen);
  const at = (g) => readGen(fm, base, g, good, used.find((u) => u.gen === g));
  let previous = before[0] || null;
  if (before[1] && (await genWhole(fm, await at(before[0]))) === false && (await genWhole(fm, await at(before[1])))) previous = before[1];
  // What current.json says of it: new data or older, with its manifest's SHA-256. Only once it has passed the
  // check (readGen); else it's named without one, and not used where nothing can confirm it
  const prev = previous ? await at(previous) : null, named = prev ? { [prev.gen]: prev.manifest } : {};
  const text = (p) => { try { return fm.fileExists(p) ? fm.readString(p) : null; } catch (e) { return null; } }, was = text(ptrPath);
  try {
    const s = JSON.stringify({ schema: AIRPORT_DATA_SCHEMA, gen, previous, switched: new Date().toISOString(), integrity: 1,
      manifests: { [gen]: sealSum, ...(prev && prev.sealed ? named : {}) }, older: prev && !prev.sealed ? named : {} });
    fm.writeString(ptrPath, s);
    if (fm.readString(ptrPath) !== s) throw new Error("not confirmed");
  } catch (e) {
    // The old pointer put back; then nothing has changed, and the new folder goes
    let back = false;
    try { if (text(ptrPath) !== was) { if (was === null) fm.remove(ptrPath); else fm.writeString(ptrPath, was); } back = text(ptrPath) === was; } catch (e2) { back = text(ptrPath) === was; }
    if (back) {
      try { fm.remove(dir); } catch (e2) { /* removed later */ }
      throw Object.assign(new Error(`Couldn't switch to the new data (${e.message || e})`), { stage: "write" });
    }
    throw Object.assign(new Error(`The new data was saved but the switch to it wasn't confirmed (${e.message || e})`), { stage: "switch" });
  }
  usedGens(place, [{ gen, manifest: sealSum, sealed: true }]);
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

