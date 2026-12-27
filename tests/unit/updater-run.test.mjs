// The whole built Update TDW Widgets script (scripts/Update TDW Widgets.js) run as Scriptable would,
// with stand-ins: a fake GitHub (release tags, files by commit), a temporary folder as Scriptable's
// iCloud folder, and Alerts that record what they show and tap a chosen button. Checks: a first
// install; an update that keeps icons and colors and a complete previous version; already up to
// date; a bad download or a release that doesn't check out changes nothing; a failed write puts the
// previous scripts back; an install cut short is finished on the next run; undo; repair of a mixed
// set; a script still on its way from iCloud; another device's update in progress; the newest tag.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";

const SCRIPT = fs.readFileSync(new URL("../../scripts/Update TDW Widgets.js", import.meta.url), "utf8");
const NAMES = ["TDW Runway", "TDW Perf", "Airport Directory", "Update TDW Widgets"];
const META = (c) => `// Variables used by Scriptable.\n// These must be at the very top of the file. Do not edit.\n// icon-color: ${c}; icon-glyph: plane;\n`;
const sha = (t) => crypto.createHash("sha256").update(t).digest("hex");
const body = (name, v) => `// ${name} ${v}\n${"// filler line to make the script long enough\n".repeat(15)}const V = "${v}";\nScript.complete();\n`;

// A release on the fake GitHub: tag -> commit, files at that commit (release.json included)
function release(n, { tamper = null, version = null, scripts = NAMES, patch = null } = {}) {
  const v = `2026-12-${String(n % 28 + 1).padStart(2, "0")} #${n}`;
  const commit = sha(`commit ${n}`).slice(0, 40);
  const files = {};
  for (const s of scripts) files[`scripts/${s}.js`] = body(s, v);
  const rel = { format: "tdw-release-1", version: version || v, scripts, files: Object.fromEntries(scripts.map((s) =>
    [s, { path: `scripts/${s}.js`, bytes: Buffer.byteLength(files[`scripts/${s}.js`]), sha256: sha(files[`scripts/${s}.js`]) }])) };
  files["release.json"] = JSON.stringify(patch ? patch(rel) : rel);
  if (tamper) files[`scripts/${tamper}.js`] += "// changed after the release\n";
  return { n, v, commit, tag: `scripts-${v.replace(" #", "-")}`, files };
}

// One run. gh: { releases: [...], missing: [paths] }. opts: tap (button index on the first alert),
// failWrite(path, count) -> true to throw, cloudOnly: Set of paths not yet downloaded (and failing)
async function run(root, gh, opts = {}) {
  let writes = 0;
  const fsm = {
    documentsDirectory: () => root, joinPath: (a, b) => path.join(a, b), fileExists: (p) => fs.existsSync(p),
    isDirectory: (p) => fs.existsSync(p) && fs.statSync(p).isDirectory(), readString: (p) => fs.readFileSync(p, "utf8"),
    writeString: (p, t) => { writes++; if (opts.failWrite && opts.failWrite(p, writes)) throw new Error("disk error"); fs.writeFileSync(p, t); if (opts.afterWrite) opts.afterWrite(p); },
    _rm: null,
    createDirectory: (p) => fs.mkdirSync(p, { recursive: true }),
    remove: (p) => { if (opts.failRemove && opts.failRemove(p)) throw new Error("can't remove"); fs.rmSync(p, { recursive: true, force: true }); },
    move: (a, b) => { if (opts.failMove && opts.failMove(a, b)) throw new Error("can't move"); fs.renameSync(a, b); }, listContents: (p) => fs.readdirSync(p), modificationDate: (p) => fs.statSync(p).mtime,
    isFileStoredIniCloud: (p) => !!(opts.cloudOnly && opts.cloudOnly.has(p)), isFileDownloaded: (p) => !(opts.cloudOnly && opts.cloudOnly.has(p)),
    downloadFileFromiCloud: async (p) => { if (opts.cloudOnly && opts.cloudOnly.has(p)) throw new Error("offline"); },
  };
  const alerts = [], asked = alerts.asked = [];
  const G = {
    FileManager: { iCloud: () => fsm, local: () => fsm },
    Request: class { constructor(u) { this.url = u; } async loadString() {
      let t;
      const m = /git\/matching-refs\/tags\/scripts-$/.test(this.url);
      if (m) t = gh.down ? undefined : JSON.stringify((gh.releases || []).map((r) => ({ ref: `refs/tags/${r.tag}`, object: { sha: r.commit, type: "commit" } })));
      else {
        const raw = /^https:\/\/raw\.githubusercontent\.com\/mattbrister82\/TDW-widgets\/([0-9a-f]{40})\/(.+)$/.exec(this.url);
        const api = /^https:\/\/api\.github\.com\/repos\/mattbrister82\/TDW-widgets\/contents\/(.+)\?ref=([0-9a-f]{40})$/.exec(this.url);
        const [c, p] = raw ? [raw[1], raw[2]] : api ? [api[2], api[1]] : [null, null];
        const r = [...(gh.releases || []), ...(gh.commits || [])].find((x) => x.commit === c);   // commits: withdrawn releases, still there by commit
        const f = p && decodeURIComponent(p);
        t = r && !(gh.missing || []).includes(f) ? r.files[f] : undefined;
      }
      this.response = { statusCode: t === undefined ? 404 : 200 };
      return t === undefined ? "Not Found" : t;
    } },
    // The question before changed copies are replaced (policy D1, the only alert with a red button) goes in
    // alerts.asked. Answered "Replace" unless opts.confirm says otherwise: "cancel", or a function
    Alert: class { constructor() { this.actions = []; } addAction(a) { this.actions.push(a); }
      addCancelAction(a) { this.cancel = a; } addDestructiveAction(a) { this.red = a; this.actions.push(a); }
      async presentAlert() { asked.push({ title: this.title, message: this.message, cancel: this.cancel, go: this.red }); const c = opts.confirm; return c === undefined ? 0 : c === "cancel" ? -1 : c(); }
      async present() { alerts.push({ title: this.title, message: this.message, actions: this.actions }); return alerts.length === 1 ? (opts.tap || 0) : 0; } },
    Script: { complete() {} },
  };
  await new (Object.getPrototypeOf(async function () {}).constructor)(...Object.keys(G), SCRIPT)(...Object.values(G));
  return alerts;
}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "tdw-upd-"));
const read = (root, n) => fs.readFileSync(path.join(root, `${n}.js`), "utf8");
const state = (root) => JSON.parse(fs.readFileSync(path.join(root, "TDW Update", "state.json"), "utf8"));
const installedAt = (root, r) => NAMES.every((n) => read(root, n).endsWith(r.files[`scripts/${n}.js`]));

test("first install: every script checked, then installed; already up to date next time", async () => {
  const root = tmp(), r1 = release(101);
  let a = await run(root, { releases: [r1] });
  assert.equal(a[0].title, "TDW widgets updated", a[0].message);
  assert.match(a[0].message, /Version 2026-12-18 #101/); assert.match(a[0].message, /New: TDW Runway, TDW Perf, Airport Directory, Update TDW Widgets/);
  assert.ok(installedAt(root, r1)); assert.equal(state(root).installed, r1.v);
  a = await run(root, { releases: [r1] });
  assert.equal(a[0].title, "Already up to date"); assert.deepEqual(a[0].actions, ["OK"]);
  fs.rmSync(root, { recursive: true });
});

test("first run of a new updater whose scripts are already this release (installed by the old updater): up to date", async () => {
  const root = tmp(), r1 = release(101);
  for (const n of NAMES) fs.writeFileSync(path.join(root, `${n}.js`), META("deep-blue") + r1.files[`scripts/${n}.js`]);
  assert.equal(fs.existsSync(path.join(root, "TDW Update")), false);
  const a = await run(root, { releases: [r1] });
  assert.equal(a[0].title, "Already up to date", a[0].message); assert.deepEqual(a[0].actions, ["OK"]);
  assert.equal(state(root).installed, r1.v);
  for (const n of NAMES) assert.equal(read(root, n), META("deep-blue") + r1.files[`scripts/${n}.js`]);
  fs.rmSync(root, { recursive: true });
});

test("update: icons and colors kept, a complete previous version saved, undo offered", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  for (const n of NAMES) fs.writeFileSync(path.join(root, `${n}.js`), META("deep-blue") + read(root, n));   // Scriptable adds icons
  const a = await run(root, { releases: [r1, r2] });
  assert.equal(a[0].title, "TDW widgets updated"); assert.match(a[0].message, /Updated: TDW Runway, TDW Perf, Airport Directory, Update TDW Widgets/);
  assert.deepEqual(a[0].actions, ["OK", "Undo last update"]);
  for (const n of NAMES) assert.equal(read(root, n), META("deep-blue") + r2.files[`scripts/${n}.js`]);
  const prev = path.join(root, "TDW Update", "previous");
  for (const n of NAMES) assert.equal(fs.readFileSync(path.join(prev, `${n}.js`), "utf8"), META("deep-blue") + r1.files[`scripts/${n}.js`]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(prev, "info.json"), "utf8")).version, r1.v);
  assert.equal(fs.existsSync(path.join(root, "TDW Update", "staging")), false);
  fs.rmSync(root, { recursive: true });
});

test("a download that doesn't match release.json, or fails, changes nothing", async () => {
  const root = tmp(), r1 = release(101);
  await run(root, { releases: [r1] });
  const before = NAMES.map((n) => read(root, n));
  let a = await run(root, { releases: [r1, release(102, { tamper: "TDW Perf" })] });
  assert.equal(a[0].title, "Update failed"); assert.match(a[0].message, /TDW Perf \(size or SHA-256 doesn't match the release\)/);
  assert.match(a[0].message, /Your scripts weren't changed/);
  assert.deepEqual(NAMES.map((n) => read(root, n)), before);
  a = await run(root, { releases: [r1, release(102)], missing: ["scripts/Airport Directory.js"] });
  assert.equal(a[0].title, "Update failed"); assert.match(a[0].message, /Airport Directory \(HTTP 404\)/);
  assert.deepEqual(NAMES.map((n) => read(root, n)), before); assert.equal(state(root).installed, r1.v);
  fs.rmSync(root, { recursive: true });
});

test("a release that doesn't check out is refused: version differs from its tag, no release.json, no tag", async () => {
  const root = tmp();
  let a = await run(root, { releases: [release(102, { version: "2026-12-20 #99" })] });
  assert.equal(a[0].title, "Update failed"); assert.match(a[0].message, /release.json says 2026-12-20 #99, the tag 2026-12-19 #102/);
  a = await run(root, { releases: [release(102)], missing: ["release.json"] });
  assert.match(a[0].message, /release.json for 2026-12-19 #102 couldn't be read/);
  a = await run(root, { releases: [] });
  assert.match(a[0].message, /No approved release found/);
  a = await run(root, { down: true });
  assert.match(a[0].message, /Couldn't reach GitHub/); assert.match(a[0].message, /Check the internet connection/);
  assert.deepEqual(fs.readdirSync(root).filter((f) => f.endsWith(".js")), []);
  fs.rmSync(root, { recursive: true });
});

test("a write that fails partway: the scripts already written are put back", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  // Writes to the scripts themselves: the 2nd one fails
  let n = 0;
  const a = await run(root, { releases: [r1, r2] }, { failWrite: (p) => path.dirname(p) === root && p.endsWith(".js") && ++n === 2 });
  assert.equal(a[0].title, "Update failed"); assert.match(a[0].message, /the 2 already replaced were put back\nYour scripts weren't changed/);
  assert.ok(installedAt(root, r1)); assert.equal(state(root).installed, r1.v);
  fs.rmSync(root, { recursive: true });
});

test("an install cut short (the app closed): finished from the checked copies on the next run", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  // Every script write after the first fails, the putting back too: as if the app stopped there
  let n = 0;
  await run(root, { releases: [r1, r2] }, { failWrite: (p) => path.dirname(p) === root && p.endsWith(".js") && ++n >= 2 });
  assert.equal(state(root).phase, "installing");
  assert.ok(!installedAt(root, r1) && !installedAt(root, r2));          // a mix, for now
  const a = await run(root, { releases: [r1, r2] });
  assert.match(a[0].message, /An interrupted update to 2026-12-19 #102 was finished/);
  assert.ok(installedAt(root, r2)); assert.equal(state(root).installed, r2.v);
  fs.rmSync(root, { recursive: true });
});

test("cut short with the checked copies gone: the previous version is put back", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  let n = 0;
  await run(root, { releases: [r1, r2] }, { failWrite: (p) => path.dirname(p) === root && p.endsWith(".js") && ++n >= 2 });
  fs.rmSync(path.join(root, "TDW Update", "staging"), { recursive: true });
  const a = await run(root, { releases: [r1] });                         // release 102 withdrawn meanwhile
  assert.match(a[0].message, /An interrupted update to 2026-12-19 #102 was undone: 2026-12-18 #101 is back/);
  assert.ok(installedAt(root, r1));
  fs.rmSync(root, { recursive: true });
});

test("undo last update: the previous scripts back (the updater itself kept), then the newest again", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  await run(root, { releases: [r1, r2] });
  let a = await run(root, { releases: [r1, r2] }, { tap: 1 });         // "Already up to date", then Undo
  assert.deepEqual(a[0].actions, ["OK", "Undo last update"]);
  assert.equal(a[1].title, "Last update undone"); assert.match(a[1].message, /Back to 2026-12-18 #101 \(3 scripts restored; replacing 2026-12-19 #102\)/);
  for (const n of NAMES.filter((x) => x !== "Update TDW Widgets")) assert.equal(read(root, n), r1.files[`scripts/${n}.js`]);
  assert.equal(read(root, "Update TDW Widgets"), r2.files["scripts/Update TDW Widgets.js"]);
  assert.equal(state(root).installed, r1.v);
  a = await run(root, { releases: [r1, r2] });
  assert.equal(a[0].title, "TDW widgets updated"); assert.ok(installedAt(root, r2));
  fs.rmSync(root, { recursive: true });
});

test("mixed set (iCloud behind or a script changed): repaired, the last whole backup kept", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  await run(root, { releases: [r1, r2] });
  fs.writeFileSync(path.join(root, "TDW Perf.js"), r1.files["scripts/TDW Perf.js"]);
  const a = await run(root, { releases: [r1, r2] });
  assert.equal(a[0].title, "TDW widgets repaired"); assert.match(a[0].message, /Updated: TDW Perf/);
  assert.ok(installedAt(root, r2));
  const info = JSON.parse(fs.readFileSync(path.join(root, "TDW Update", "previous", "info.json"), "utf8"));
  assert.equal(info.version, r1.v);                                     // not replaced by the mixed set
  fs.rmSync(root, { recursive: true });
});

test("a script still on its way from iCloud, or another update in progress: nothing changed", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  let a = await run(root, { releases: [r1, r2] }, { cloudOnly: new Set([path.join(root, "TDW Perf.js")]) });
  assert.equal(a[0].title, "Update failed"); assert.match(a[0].message, /TDW Perf still downloading from iCloud/);
  assert.ok(installedAt(root, r1));
  fs.writeFileSync(path.join(root, "TDW Update", "lock.json"), JSON.stringify({ started: new Date().toISOString(), id: "other" }));
  a = await run(root, { releases: [r1, r2] });
  assert.match(a[0].message, /Another update or undo is running/); assert.ok(installedAt(root, r1));
  fs.writeFileSync(path.join(root, "TDW Update", "lock.json"), JSON.stringify({ started: new Date(Date.now() - 600000).toISOString(), id: "old" }));
  a = await run(root, { releases: [r1, r2] });                          // a stale lock (10 min) doesn't block
  assert.equal(a[0].title, "TDW widgets updated");
  assert.equal(fs.existsSync(path.join(root, "TDW Update", "lock.json")), false);
  fs.rmSync(root, { recursive: true });
});

test("the newest release by release number, whatever order GitHub lists the tags in", async () => {
  const root = tmp(), r9 = release(99), r101 = release(101), r100 = release(100);
  const a = await run(root, { releases: [r9, r101, r100] });
  assert.match(a[0].message, /Version 2026-12-18 #101/); assert.ok(installedAt(root, r101));
  fs.rmSync(root, { recursive: true });
});

test("the real release.json matches the real scripts (as the updater checks them)", () => {
  const rel = JSON.parse(fs.readFileSync(new URL("../../release.json", import.meta.url), "utf8"));
  const man = JSON.parse(fs.readFileSync(new URL("../../manifest.json", import.meta.url), "utf8"));
  assert.equal(rel.version, man.version); assert.deepEqual(rel.scripts, man.scripts);
  for (const n of rel.scripts) {
    const t = fs.readFileSync(new URL(`../../${rel.files[n].path}`, import.meta.url));
    assert.equal(t.length, rel.files[n].bytes, n); assert.equal(sha(t), rel.files[n].sha256, n);
  }
});

// ---------- Final reliability review (release after #103) ----------
const NEW = [...NAMES.slice(0, 3), "TDW Sky", "Update TDW Widgets"];      // a release that adds a script
const lockFile = (root) => path.join(root, "TDW Update", "lock.json");
const exists = (root, n) => fs.existsSync(path.join(root, `${n}.js`));

test("undo removes a script the undone update added (it wasn't in the previous installation)", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102, { scripts: NEW });
  await run(root, { releases: [r1] });
  fs.writeFileSync(path.join(root, "Daily Shots.js"), "// the owner's own script\n");
  let a = await run(root, { releases: [r1, r2] });
  assert.match(a[0].message, /New: TDW Sky/);
  a = await run(root, { releases: [r1, r2] }, { tap: 1 });
  assert.match(a[1].message, /removed, new in the undone update: TDW Sky/);
  assert.equal(exists(root, "TDW Sky"), false);
  assert.ok(exists(root, "Airport Directory"));                                // in the previous installation: kept
  assert.equal(read(root, "Daily Shots"), "// the owner's own script\n");          // never touched
  fs.rmSync(root, { recursive: true });
});

test("a failed write rolls back exactly: a script the update added is removed again", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102, { scripts: NEW });
  await run(root, { releases: [r1] });
  // Every script written, TDW Sky included, then the last (the updater itself) fails once; its put-back works
  let tries = 0;
  const a = await run(root, { releases: [r1, r2] }, { failWrite: (p) => p === path.join(root, "Update TDW Widgets.js") && ++tries === 1 && exists(root, "TDW Sky") });
  assert.equal(tries, 2, "the failing write happened, then its put-back");
  assert.equal(a[0].title, "Update failed", a[0].message); assert.match(a[0].message, /Your scripts weren't changed/);
  assert.equal(exists(root, "TDW Sky"), false); assert.ok(installedAt(root, r1));
  fs.rmSync(root, { recursive: true });
});

test("a failed write whose put-back also fails says which scripts may be new, and the next run finishes", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  let n = 0;
  const a = await run(root, { releases: [r1, r2] }, { failWrite: (p) => path.dirname(p) === root && p.endsWith(".js") && ++n >= 2 });
  assert.equal(a[0].title, "Update failed");
  assert.match(a[0].message, /couldn't be put back: they may be the new version/);
  assert.doesNotMatch(a[0].message, /weren't changed/);
  assert.equal(state(root).phase, "installing");
  const b = await run(root, { releases: [r1, r2] });
  assert.match(b[0].message, /An interrupted update to 2026-12-19 #102 was finished/); assert.ok(installedAt(root, r2));
  fs.rmSync(root, { recursive: true });
});

test("the lock comes first: an unfinished install is not touched while another device's update runs", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  let n = 0;
  await run(root, { releases: [r1, r2] }, { failWrite: (p) => path.dirname(p) === root && p.endsWith(".js") && ++n >= 2 });
  const mixed = NAMES.map((x) => read(root, x));
  fs.writeFileSync(lockFile(root), JSON.stringify({ started: new Date().toISOString(), beat: new Date().toISOString(), id: "ipad" }));
  const a = await run(root, { releases: [r1, r2] });
  assert.match(a[0].message, /Another update or undo is running/);
  assert.deepEqual(NAMES.map((x) => read(root, x)), mixed); assert.equal(state(root).phase, "installing");
  assert.ok(fs.existsSync(lockFile(root)));                                     // someone else's lock stays
  fs.rmSync(root, { recursive: true });
});

test("the lock is renewed while working: old start, recent activity still counts as running; unreadable by file date", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  fs.writeFileSync(lockFile(root), JSON.stringify({ started: new Date(Date.now() - 3600000).toISOString(), beat: new Date().toISOString(), id: "ipad" }));
  let a = await run(root, { releases: [r1, r2] });
  assert.match(a[0].message, /Another update or undo is running/);
  fs.writeFileSync(lockFile(root), "{\"started\":");                            // half-synced: its file is new
  a = await run(root, { releases: [r1, r2] });
  assert.match(a[0].message, /Another update or undo is running/);
  const old = new Date(Date.now() - 600000);
  fs.utimesSync(lockFile(root), old, old);                                      // and 10 minutes old: abandoned
  a = await run(root, { releases: [r1, r2] });
  assert.equal(a[0].title, "TDW widgets updated");
  // Our own lock was renewed during the run (beat written after the start) and released at the end
  const beats = [];
  await run(root, { releases: [r1, r2, release(103)] }, { afterWrite: (p) => { if (p === lockFile(root)) beats.push(JSON.parse(fs.readFileSync(p, "utf8")).beat); } });
  assert.ok(beats.length >= 5, `lock renewed ${beats.length} times`);
  assert.equal(fs.existsSync(lockFile(root)), false);
  fs.rmSync(root, { recursive: true });
});

test("another device takes the lock mid-install: this run stops at once, says so, and leaves the journal for it", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  let n = 0;
  const a = await run(root, { releases: [r1, r2] }, { afterWrite: (p) => {
    if (path.dirname(p) === root && p.endsWith(".js") && ++n === 2) fs.writeFileSync(lockFile(root), JSON.stringify({ started: new Date().toISOString(), beat: new Date().toISOString(), id: "ipad" }));
  } });
  assert.equal(a[0].title, "Update failed");
  assert.match(a[0].message, /Another device took over during the update \(2 of 4 scripts replaced\)/);
  assert.doesNotMatch(a[0].message, /weren't changed/);
  assert.equal(state(root).phase, "installing");
  assert.equal(JSON.parse(fs.readFileSync(lockFile(root), "utf8")).id, "ipad");    // not removed: it isn't ours
  // That device (or this one later) finishes it
  fs.rmSync(lockFile(root));
  const b = await run(root, { releases: [r1, r2] });
  assert.match(b[0].message, /was finished/); assert.ok(installedAt(root, r2));
  fs.rmSync(root, { recursive: true });
});

test("an interrupted undo is journalled, reported as partial, and finished by the next run (which then stops)", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102, { scripts: NEW });
  await run(root, { releases: [r1] });
  await run(root, { releases: [r1, r2] });
  const a = await run(root, { releases: [r1, r2] }, { tap: 1, failRemove: (p) => p === path.join(root, "TDW Sky.js") });
  assert.equal(a[1].title, "Undo failed");
  assert.match(a[1].message, /Undo stopped partway: TDW Sky couldn't be put back \(3 of 4 done\)/);
  assert.doesNotMatch(a[1].message, /weren't changed/);
  assert.equal(state(root).phase, "undoing");
  const b = await run(root, { releases: [r1, r2] });
  assert.equal(b[0].title, "Undo finished"); assert.match(b[0].message, /An interrupted undo was finished: 2026-12-18 #101 is back/);
  assert.equal(exists(root, "TDW Sky"), false);
  for (const n of NAMES.filter((x) => x !== "Update TDW Widgets")) assert.equal(read(root, n), r1.files[`scripts/${n}.js`]);
  assert.equal(state(root).installed, r1.v);
  const c = await run(root, { releases: [r1, r2] });                          // only now the newest again
  assert.equal(c[0].title, "TDW widgets updated");
  fs.rmSync(root, { recursive: true });
});

test("iCloud: the update record or the lock not yet on this device stops the run with nothing changed", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  let a = await run(root, { releases: [r1, r2] }, { cloudOnly: new Set([path.join(root, "TDW Update", "state.json")]) });
  assert.match(a[0].message, /update record is still arriving from iCloud/); assert.match(a[0].message, /weren't changed/);
  fs.writeFileSync(lockFile(root), "{}");
  a = await run(root, { releases: [r1, r2] }, { cloudOnly: new Set([lockFile(root)]) });
  assert.match(a[0].message, /its lock is still arriving from iCloud/);
  assert.ok(installedAt(root, r1));
  fs.rmSync(root, { recursive: true });
});

test("release.json refused: duplicate, case-duplicate, unexpected or unsafe names and paths, extra entries", async () => {
  const cases = [
    [{ patch: (r) => ({ ...r, scripts: [...r.scripts, "TDW Runway"] }) }, /TDW Runway listed twice/],
    [{ scripts: [...NAMES, "tdw runway"] }, /unexpected script name "tdw runway"/],
    [{ scripts: [...NAMES, "TDW RUNWAY"] }, /TDW RUNWAY listed twice/],
    [{ scripts: [...NAMES, "Daily Shots"] }, /unexpected script name "Daily Shots"/],
    [{ scripts: [...NAMES, "TDW ../../etc"] }, /unexpected script name/],
    [{ patch: (r) => ({ ...r, files: { ...r.files, "TDW Runway": { ...r.files["TDW Runway"], path: "scripts/../TDW Runway.js" } } }) }, /TDW Runway has no size or SHA-256/],
    [{ patch: (r) => ({ ...r, files: { ...r.files, "Daily Shots": r.files["TDW Perf"] } }) }, /unexpected entries "Daily Shots"/],
  ];
  for (const [o, re] of cases) {
    const root = tmp();
    fs.writeFileSync(path.join(root, "Daily Shots.js"), "// mine\n");
    const a = await run(root, { releases: [release(102, o)] });
    assert.equal(a[0].title, "Update failed", JSON.stringify(o.scripts)); assert.match(a[0].message, re);
    assert.deepEqual(fs.readdirSync(root).filter((f) => f.endsWith(".js")), ["Daily Shots.js"]);
    fs.rmSync(root, { recursive: true });
  }
});

// Review finding (Dec 2026): a failed write that truncated a script's header (icon and color lines)
// was rolled back with the normal writer, which copied the missing header from the damaged file
test("a failed write that cut off a script's header: rollback restores the saved text, icon and color included", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r1] });
  for (const n of NAMES) fs.writeFileSync(path.join(root, `${n}.js`), META("deep-green") + read(root, n));
  // The 2nd script write leaves a half-written file with no header, then fails
  let n = 0;
  const a = await run(root, { releases: [r1, r2] }, { failWrite: (p) => {
    if (!(path.dirname(p) === root && p.endsWith(".js")) || ++n !== 2) return false;
    fs.writeFileSync(p, "// half-written body, header gone\n");
    return true;
  } });
  assert.equal(a[0].title, "Update failed", a[0].message); assert.match(a[0].message, /Your scripts weren't changed/);
  for (const k of NAMES) assert.equal(read(root, k), META("deep-green") + r1.files[`scripts/${k}.js`], k);
  fs.rmSync(root, { recursive: true });
});

// Review of #153: the older backup was deleted before the new one was moved into place, so a move
// that failed left no undo backup at all. It is now set aside during the swap and put back.
test("a backup swap that fails keeps the older backup: nothing changed, and undo still works", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102), r3 = release(103);
  const W = path.join(root, "TDW Update"), prev = path.join(W, "previous");
  await run(root, { releases: [r1] });
  await run(root, { releases: [r1, r2] });                             // backup: #101
  const before = Object.fromEntries(fs.readdirSync(prev).map((n) => [n, fs.readFileSync(path.join(prev, n), "utf8")]));
  // The new backup can't be moved into place
  let a = await run(root, { releases: [r1, r2, r3] }, { failMove: (x, y) => path.basename(x) === "previous-new" && y === prev });
  assert.equal(a[0].title, "Update failed"); assert.match(a[0].message, /Couldn't save the current scripts before updating \(can't move\)/);
  assert.match(a[0].message, /Your scripts weren't changed/);
  assert.ok(installedAt(root, r2));
  assert.deepEqual(Object.fromEntries(fs.readdirSync(prev).map((n) => [n, fs.readFileSync(path.join(prev, n), "utf8")])), before);
  assert.equal(fs.existsSync(path.join(W, "previous-old")), false);
  a = await run(root, { releases: [r1, r2] }, { tap: 1 });             // the older backup is still a working undo
  assert.equal(a[1].title, "Last update undone"); assert.match(a[1].message, /Back to 2026-12-18 #101/);
  for (const n of NAMES.filter((x) => x !== "Update TDW Widgets")) assert.equal(read(root, n), r1.files[`scripts/${n}.js`]);
  fs.rmSync(root, { recursive: true });
});

test("a backup swap cut short with the older backup still set aside: the next run puts it back", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102), r3 = release(103);
  const W = path.join(root, "TDW Update"), prev = path.join(W, "previous"), old = path.join(W, "previous-old");
  await run(root, { releases: [r1] });
  await run(root, { releases: [r1, r2] });
  // Neither the new backup nor the older one can be moved to "previous" (as if the app closed mid-swap)
  let a = await run(root, { releases: [r1, r2, r3] }, { failMove: (x, y) => y === prev });
  assert.equal(a[0].title, "Update failed"); assert.ok(installedAt(root, r2));
  assert.equal(fs.existsSync(prev), false); assert.equal(JSON.parse(fs.readFileSync(path.join(old, "info.json"), "utf8")).version, r1.v);
  // Next run: undo is offered again and goes back to #101
  a = await run(root, { releases: [r1, r2] }, { tap: 1 });
  assert.deepEqual(a[0].actions, ["OK", "Undo last update"]);
  assert.equal(a[1].title, "Last update undone"); assert.match(a[1].message, /Back to 2026-12-18 #101/);
  assert.equal(fs.existsSync(old), false);
  fs.rmSync(root, { recursive: true });
});

test("a backup swap cut short: the next update puts the older backup back first, then replaces it", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102), r3 = release(103);
  const W = path.join(root, "TDW Update"), prev = path.join(W, "previous"), old = path.join(W, "previous-old");
  await run(root, { releases: [r1] });
  await run(root, { releases: [r1, r2] });
  await run(root, { releases: [r1, r2, r3] }, { failMove: (x, y) => y === prev });
  assert.equal(fs.existsSync(prev), false);
  const a = await run(root, { releases: [r1, r2, r3] });
  assert.equal(a[0].title, "TDW widgets updated"); assert.ok(installedAt(root, r3));
  assert.equal(JSON.parse(fs.readFileSync(path.join(prev, "info.json"), "utf8")).version, r2.v);
  assert.equal(fs.existsSync(old), false); assert.equal(fs.existsSync(path.join(W, "previous-new")), false);
  // A leftover "previous-old" beside a whole "previous" (only the cleanup was missed) is dropped, never restored
  fs.cpSync(prev, old, { recursive: true });
  fs.writeFileSync(path.join(old, "info.json"), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(old, "info.json"), "utf8")), version: "stale" }));
  const b = await run(root, { releases: [r1, r2, r3] });
  assert.deepEqual(b[0].actions, ["OK", "Undo last update"]);
  assert.equal(fs.existsSync(old), false); assert.equal(JSON.parse(fs.readFileSync(path.join(prev, "info.json"), "utf8")).version, r2.v);
  fs.rmSync(root, { recursive: true });
});

// Review of #155: with the older backup set aside ("previous-old") and the replacement ("previous")
// still arriving from iCloud, recovery was put off, but the swap went on and deleted the older
// backup: with the next move failing, no verified backup was left. Pending sync now stops the swap.
test("backup swap while the replacement is still arriving from iCloud: stopped, the older backup kept; recovered later", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102), r3 = release(103);
  const W = path.join(root, "TDW Update"), prev = path.join(W, "previous"), old = path.join(W, "previous-old");
  await run(root, { releases: [r1] });
  await run(root, { releases: [r1, r2] });                             // "previous": #101, verified
  // A swap cut short: #101 set aside, a replacement in "previous" whose list hasn't arrived yet
  fs.renameSync(prev, old);
  fs.cpSync(old, prev, { recursive: true });
  const snap = (d) => Object.fromEntries(fs.readdirSync(d).sort().map((n) => [n, fs.readFileSync(path.join(d, n), "utf8")]));
  const oldBefore = snap(old), prevBefore = snap(prev);
  const cloudOnly = new Set([path.join(prev, "info.json")]);
  // An update while it's pending, and the move would fail too: nothing is swapped, nothing deleted
  let a = await run(root, { releases: [r1, r2, r3] }, { cloudOnly, failMove: (x, y) => y === prev });
  assert.equal(a[0].title, "Update failed");
  assert.match(a[0].message, /Couldn't save the current scripts before updating \(the saved previous version is still arriving from iCloud: try again in a minute\)/);
  assert.match(a[0].message, /Your scripts weren't changed/);
  assert.ok(installedAt(root, r2));
  assert.deepEqual(snap(old), oldBefore, "the older backup untouched");
  assert.deepEqual(snap(prev), prevBefore, "the replacement untouched");
  assert.equal(fs.existsSync(path.join(W, "previous-new")), false);
  // The same without a failing move: still stopped (pending is the reason, not the move)
  a = await run(root, { releases: [r1, r2, r3] }, { cloudOnly });
  assert.equal(a[0].title, "Update failed"); assert.deepEqual(snap(old), oldBefore);
  // Later the replacement has arrived, and it is damaged: the older backup is put back and undo works
  fs.writeFileSync(path.join(prev, "info.json"), "{ not json");
  a = await run(root, { releases: [r1, r2] }, { tap: 1 });
  assert.deepEqual(a[0].actions, ["OK", "Undo last update"]);
  assert.equal(a[1].title, "Last update undone"); assert.match(a[1].message, /Back to 2026-12-18 #101/);
  assert.equal(fs.existsSync(old), false);
  assert.deepEqual(snap(prev), oldBefore);
  fs.rmSync(root, { recursive: true });
});

test("backup swap pending, then the replacement arrives whole: it is kept and the next update goes through", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102), r3 = release(103);
  const W = path.join(root, "TDW Update"), prev = path.join(W, "previous"), old = path.join(W, "previous-old");
  await run(root, { releases: [r1] });
  await run(root, { releases: [r1, r2] });
  fs.renameSync(prev, old);
  fs.cpSync(old, prev, { recursive: true });
  let a = await run(root, { releases: [r1, r2, r3] }, { cloudOnly: new Set([path.join(prev, "info.json")]) });
  assert.equal(a[0].title, "Update failed"); assert.equal(fs.existsSync(old), true);
  a = await run(root, { releases: [r1, r2, r3] });                    // arrived, whole
  assert.equal(a[0].title, "TDW widgets updated"); assert.ok(installedAt(root, r3));
  assert.equal(JSON.parse(fs.readFileSync(path.join(prev, "info.json"), "utf8")).version, r2.v);
  assert.equal(fs.existsSync(old), false);
  fs.rmSync(root, { recursive: true });
});

// The same review: looking at the backup (the "Undo last update" offer) changed the backup folders
// after the update lock had been released. Looking is now read-only; only update and undo, under the
// lock, put a set-aside backup back.
test("the backup is only ever changed under the lock: a run that can't take the lock leaves a cut-short swap alone", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102);
  const W = path.join(root, "TDW Update"), prev = path.join(W, "previous"), old = path.join(W, "previous-old");
  await run(root, { releases: [r1] });
  await run(root, { releases: [r1, r2] });
  fs.renameSync(prev, old);                                            // cut short: only "previous-old"
  fs.writeFileSync(lockFile(root), JSON.stringify({ started: new Date().toISOString(), beat: new Date().toISOString(), id: "other-device" }));
  let a = await run(root, { releases: [r1, r2] });
  assert.equal(a[0].title, "Update failed"); assert.match(a[0].message, /Another update or undo is running/);
  assert.deepEqual(a[0].actions, ["OK"]);                              // no undo offered from a backup not put back
  assert.equal(fs.existsSync(prev), false); assert.equal(fs.existsSync(old), true);
  // With the lock free again, the run puts it back and offers undo
  fs.rmSync(lockFile(root));
  a = await run(root, { releases: [r1, r2] });
  assert.deepEqual(a[0].actions, ["OK", "Undo last update"]);
  assert.equal(fs.existsSync(prev), true); assert.equal(fs.existsSync(old), false);
  fs.rmSync(root, { recursive: true });
});

// ---------- Audit Step 4 (Dec 2026): UPDATE-001, UPDATE-002 ----------
// "protection": already right on 1bbc116. The rest fail there.
const U = (root) => path.join(root, "TDW Update"), JOURNAL = (root) => path.join(U(root), "state.json"), PREV = (root) => path.join(U(root), "previous");
const dirText = (d) => (fs.existsSync(d) ? Object.fromEntries(fs.readdirSync(d).sort().map((n) => [n, fs.readFileSync(path.join(d, n), "utf8")])) : null);
const scripts = (root) => Object.fromEntries(fs.readdirSync(root).filter((f) => f.endsWith(".js")).sort().map((f) => [f, fs.readFileSync(path.join(root, f), "utf8")]));
const isWhole = (root, r, names = NAMES) => names.every((n) => exists(root, n) && read(root, n).endsWith(r.files[`scripts/${n}.js`]));
const backupIs = (root, r) => { const d = dirText(PREV(root)); return !!d && !!d["info.json"] && JSON.parse(d["info.json"]).version === r.v && r === [r].find((x) => Object.keys(JSON.parse(d["info.json"]).files).every((n) => d[`${n}.js`] && d[`${n}.js`].endsWith(x.files[`scripts/${n}.js`]))); };
const isScript = (root) => (p) => path.dirname(p) === root && p.endsWith(".js");
// #100 installed, updated to #101 (backup: #100), then the update to #102 cut short after `k` scripts
async function cutShort(k = 2, o2 = {}) {
  const root = tmp(), r0 = release(100), r1 = release(101), r2 = release(102, o2);
  await run(root, { releases: [r0] }); await run(root, { releases: [r0, r1] });
  let n = 0; await run(root, { releases: [r0, r1, r2] }, { failWrite: (p) => isScript(root)(p) && ++n > k });
  assert.equal(state(root).phase, "installing"); assert.ok(!isWhole(root, r1) && !isWhole(root, r2)); assert.ok(backupIs(root, r1));
  return { root, r0, r1, r2, all: [r0, r1, r2] };
}
const JOURNALS = { "cut off": (t) => t.slice(0, t.length / 2), "empty": () => "", "not JSON": () => "{ not json", "null": () => "null", "a list": () => "[]", "no phase": (t) => JSON.stringify({ ...JSON.parse(t), phase: undefined }), "unknown phase": (t) => JSON.stringify({ ...JSON.parse(t), phase: "busy" }),
  "no script list": (t) => JSON.stringify({ ...JSON.parse(t), names: undefined }), "empty script list": (t) => JSON.stringify({ ...JSON.parse(t), names: [] }), "a script missing from the list": (t) => { const s = JSON.parse(t); return JSON.stringify({ ...s, names: s.names.slice(1) }); },
  "an unexpected name": (t) => { const s = JSON.parse(t); return JSON.stringify({ ...s, names: [...s.names, "Daily Shots"] }); }, "no hashes": (t) => JSON.stringify({ ...JSON.parse(t), files: undefined }), "a hash missing": (t) => { const s = JSON.parse(t); delete s.files[s.names[0]]; return JSON.stringify(s); },
  "a damaged hash": (t) => { const s = JSON.parse(t); s.files[s.names[0]].sha256 = "xyz"; return JSON.stringify(s); }, "version and tag differ": (t) => JSON.stringify({ ...JSON.parse(t), to: "2026-12-01 #77" }) };

test("UPDATE-002: a damaged update record: the good backup is never touched, and the next run ends with one whole release", async () => {
  for (const [why, damage] of Object.entries(JOURNALS)) for (const stage of [true, false]) {
    const { root, r1, r2, all } = await cutShort(), was = dirText(PREV(root));
    fs.writeFileSync(JOURNAL(root), damage(fs.readFileSync(JOURNAL(root), "utf8")));
    if (!stage) fs.rmSync(path.join(U(root), "staging"), { recursive: true });
    // Offline: nothing can be checked, so nothing changes and nothing is called restored
    const s = scripts(root), off = await run(root, { down: true });
    assert.deepEqual(scripts(root), s, `${why}: scripts, offline`); assert.deepEqual(dirText(PREV(root)), was, `${why}: backup, offline`);
    assert.equal(off[0].title, "Update failed"); assert.doesNotMatch(off[0].message, /is back|was finished|was undone/, why);
    assert.match(off[0].message, /may be a mix of versions/, `${why}: said`);
    const a = await run(root, { releases: all });
    assert.ok(isWhole(root, r2), `${why}: ${a[0].message}`); assert.deepEqual(dirText(PREV(root)), was, `${why}: backup byte for byte`);
    assert.doesNotMatch(a[0].message, /is back/); assert.deepEqual(a[0].actions, ["OK", "Undo last update"], why);
    const u = await run(root, { releases: all }, { tap: 1 });
    assert.equal(u[1].title, "Last update undone", why); assert.ok(isWhole(root, r1, NAMES.slice(0, 3)), `${why}: undo goes back to whole #101`);
    fs.rmSync(root, { recursive: true });
  }
});
test("UPDATE-002: damaged record, then a newer release: the backup is still the last whole one, not the mix", async () => {
  const { root, r1, all } = await cutShort(), r3 = release(103), was = dirText(PREV(root));
  fs.writeFileSync(JOURNAL(root), "{ not json");
  const a = await run(root, { releases: [...all, r3] });
  assert.ok(isWhole(root, r3), a[0].message); assert.deepEqual(dirText(PREV(root)), was); assert.ok(backupIs(root, r1));
  fs.rmSync(root, { recursive: true });
});
test("UPDATE-002: a record that is gone while a backup is there: the backup is kept too; a real first install is as before", async () => {
  const { root, r2, all } = await cutShort(), was = dirText(PREV(root)); fs.rmSync(JOURNAL(root));
  await run(root, { releases: all }); assert.ok(isWhole(root, r2)); assert.deepEqual(dirText(PREV(root)), was);
  fs.rmSync(root, { recursive: true });
});
test("UPDATE-002: the record says #101, but a script is another version (iCloud, or by hand): updating to #102 keeps the whole backup", async () => {
  const root = tmp(), r0 = release(100), r1 = release(101), r2 = release(102);
  await run(root, { releases: [r0] }); await run(root, { releases: [r0, r1] });
  const was = dirText(PREV(root)); fs.writeFileSync(path.join(root, "TDW Perf.js"), r0.files["scripts/TDW Perf.js"]);
  const a = await run(root, { releases: [r0, r1, r2] });
  assert.ok(isWhole(root, r2)); assert.deepEqual(dirText(PREV(root)), was, a[0].message); assert.match(a[0].message, /saved previous version is still 2026-12-17 #100/);
  const u = await run(root, { releases: [r0, r1, r2] }, { tap: 1 }); assert.match(u[1].message, /Back to 2026-12-17 #100/); assert.ok(isWhole(root, r0, NAMES.slice(0, 3)));
  fs.rmSync(root, { recursive: true });
});
test("UPDATE-002: a record from the #167 updater (no hashes of the whole release) is checked against its release on GitHub", async () => {
  for (const mixed of [false, true]) {
    const root = tmp(), r0 = release(100), r1 = release(101), r2 = release(102), all = [r0, r1, r2];
    await run(root, { releases: [r0] }); await run(root, { releases: [r0, r1] });
    const s = state(root); delete s.hashes; fs.writeFileSync(JOURNAL(root), JSON.stringify(s));
    if (mixed) fs.writeFileSync(path.join(root, "TDW Perf.js"), r0.files["scripts/TDW Perf.js"]);
    await run(root, { releases: all }); assert.ok(isWhole(root, r2)); assert.ok(backupIs(root, mixed ? r0 : r1), `mixed: ${mixed}`);
    fs.rmSync(root, { recursive: true });
  }
});
test("UPDATE-002: undone from the backup: \"is back\" only when every script of it matches; else the record stays and it says which", async () => {
  // Cut short after 2 of 4, the checked copies gone, and a script the record doesn't name damaged meanwhile
  const root = tmp(), r1 = release(101), r2 = release(102, { patch: null });
  r2.files["scripts/TDW Runway.js"] = r1.files["scripts/TDW Runway.js"];               // TDW Runway is the same in both
  const rel = JSON.parse(r2.files["release.json"]); rel.files["TDW Runway"] = JSON.parse(r1.files["release.json"]).files["TDW Runway"]; r2.files["release.json"] = JSON.stringify(rel);
  await run(root, { releases: [r1] });
  let n = 0; await run(root, { releases: [r1, r2] }, { failWrite: (p) => isScript(root)(p) && ++n > 1 });
  assert.equal(state(root).phase, "installing"); assert.ok(!state(root).names.includes("TDW Runway"));
  fs.rmSync(path.join(U(root), "staging"), { recursive: true }); fs.writeFileSync(path.join(root, "TDW Runway.js"), "// damaged\n");
  let a = await run(root, { down: true }, { failWrite: (p) => p === path.join(root, "TDW Runway.js") });
  assert.doesNotMatch(a[0].message, /is back/); assert.match(a[0].message, /TDW Runway/); assert.equal(state(root).phase, "installing");
  a = await run(root, { down: true }); assert.match(a[0].message, /was undone: 2026-12-18 #101 is back/); assert.ok(isWhole(root, r1));
  fs.rmSync(root, { recursive: true });
});
test("UPDATE-002: an undo record that is damaged, or doesn't fit the backup: nothing called undone, the backup untouched", async () => {
  for (const [why, damage] of Object.entries({ "cut off": (t) => t.slice(0, 40), "no list": (s) => JSON.stringify({ ...JSON.parse(s), restore: undefined }), "not a list": (s) => JSON.stringify({ ...JSON.parse(s), restore: "TDW Perf" }), "another version": (s) => JSON.stringify({ ...JSON.parse(s), to: "2026-12-01 #77" }), "a script the backup hasn't": (s) => JSON.stringify({ ...JSON.parse(s), restore: ["TDW Moon"] }) })) {
    const root = tmp(), r1 = release(101), r2 = release(102), all = [r1, r2];
    await run(root, { releases: [r1] }); await run(root, { releases: all });
    let n = 0; await run(root, { releases: all }, { tap: 1, failWrite: (p) => isScript(root)(p) && ++n > 1 });
    assert.equal(state(root).phase, "undoing"); const was = dirText(PREV(root)); fs.writeFileSync(JOURNAL(root), damage(fs.readFileSync(JOURNAL(root), "utf8")));
    const a = await run(root, { releases: all });
    assert.doesNotMatch(a[0].message, /is back/, why); assert.ok(isWhole(root, r2), why); assert.deepEqual(dirText(PREV(root)), was, why);
    fs.rmSync(root, { recursive: true });
  }
});
test("UPDATE-002: the backup still arriving from iCloud is never replaced, and an interrupted update waits for it", async () => {
  const root = tmp(), r0 = release(100), r1 = release(101), r2 = release(102), all = [r0, r1, r2];
  await run(root, { releases: [r0] }); await run(root, { releases: [r0, r1] });
  const was = dirText(PREV(root)), cloudOnly = new Set([path.join(PREV(root), "TDW Perf.js")]);
  const a = await run(root, { releases: all }, { cloudOnly });
  assert.equal(a[0].title, "Update failed", a[0].message); assert.match(a[0].message, /still arriving from iCloud/); assert.ok(isWhole(root, r1)); assert.deepEqual(dirText(PREV(root)), was);
  fs.rmSync(root, { recursive: true });
  const c = await cutShort(); fs.rmSync(path.join(U(c.root), "staging"), { recursive: true });
  const b = await run(c.root, { releases: c.all }, { cloudOnly: new Set([path.join(PREV(c.root), "info.json")]) });
  assert.match(b[0].message, /still arriving from iCloud/); assert.equal(state(c.root).phase, "installing");
  fs.rmSync(c.root, { recursive: true });
});
test("UPDATE-002: killed at every single file step, with a half-written file, and with the record then damaged: always one whole release after, and never a mixed backup", async () => {
  // Every write, move and delete of the update from #101 to #102: the app dies in that step
  for (const damage of [false, true]) for (let k = 1; ; k++) {
    const root = tmp(), r0 = release(100), r1 = release(101), r2 = release(102), all = [r0, r1, r2];
    await run(root, { releases: [r0] }); await run(root, { releases: [r0, r1] });
    let n = 0; const step = () => ++n >= k;
    await run(root, { releases: all }, { failWrite: (p) => { if (!step()) return false; if (n === k) fs.writeFileSync(p, "// half"); return true; }, failMove: step, failRemove: step });
    const died = n >= k, lock = path.join(U(root), "lock.json"); fs.rmSync(lock, { force: true });     // the lock runs out
    if (died && damage && fs.existsSync(JOURNAL(root))) fs.writeFileSync(JOURNAL(root), "{ not");
    const a = await run(root, { releases: all }), info = JSON.parse(fs.readFileSync(path.join(PREV(root), "info.json"), "utf8"));
    assert.ok(isWhole(root, r2), `step ${k}: ${a[0].message}`);
    assert.ok(backupIs(root, r0) || backupIs(root, r1), `step ${k}, damaged ${damage}: backup says ${info.version}`);
    fs.rmSync(root, { recursive: true });
    if (!died) { assert.ok(k > 20, `${k} steps`); break; }
  }
});
test("UPDATE-002: killed at every step of an undo: the next runs end with a whole release", async () => {
  for (let k = 1; ; k++) {
    const root = tmp(), r1 = release(101), r2 = release(102), all = [r1, r2];
    await run(root, { releases: [r1] }); await run(root, { releases: all });
    let n = 0, on = false; const step = () => on && ++n >= k;
    await run(root, { releases: all }, { tap: 1, afterWrite: (p) => { if (p === JOURNAL(root)) on = true; }, failWrite: (p) => { if (p === JOURNAL(root)) on = true; if (!step()) return false; if (n === k) fs.writeFileSync(p, "// half"); return true; }, failRemove: step });
    const died = n >= k; fs.rmSync(path.join(U(root), "lock.json"), { force: true });
    await run(root, { releases: all }); await run(root, { releases: all });
    assert.ok(isWhole(root, r2), `step ${k}`); assert.ok(backupIs(root, r1), `step ${k}: backup`);
    fs.rmSync(root, { recursive: true }); if (!died) break;
  }
});

test("UPDATE-001: a release that leaves out an installed script without saying so is refused before anything is written", async () => {
  const root = tmp(), r1 = release(101), few = release(102, { scripts: ["Update TDW Widgets"] });
  await run(root, { releases: [r1] }); const s = scripts(root), j = fs.readFileSync(JOURNAL(root), "utf8"), p = dirText(PREV(root));
  const a = await run(root, { releases: [r1, few] });
  assert.equal(a[0].title, "Update failed"); assert.match(a[0].message, /2026-12-19 #102 leaves out TDW Runway, TDW Perf, Airport Directory, and doesn't say that they were removed: not installed/); assert.match(a[0].message, /weren't changed/);
  assert.deepEqual(scripts(root), s); assert.equal(fs.readFileSync(JOURNAL(root), "utf8"), j); assert.deepEqual(dirText(PREV(root)), p);
  fs.rmSync(root, { recursive: true });
});
test("UPDATE-001: the same with a damaged or missing record: known from the backup, else from the release before", async () => {
  for (const how of ["backup", "tags"]) for (const text of ["{ not", null]) {
    const root = tmp(), r0 = release(100), r1 = release(101), few = release(102, { scripts: NAMES.slice(1) });
    await run(root, { releases: [r0] }); if (how === "backup") await run(root, { releases: [r0, r1] });
    if (text === null) fs.rmSync(JOURNAL(root)); else fs.writeFileSync(JOURNAL(root), text);
    const s = scripts(root), a = await run(root, { releases: [r0, r1, few] });
    assert.match(a[0].message, /leaves out TDW Runway, and doesn't say that it was removed/, `${how} ${text}`); assert.deepEqual(scripts(root), s);
    fs.rmSync(root, { recursive: true });
  }
});
test("UPDATE-001: a declared removal installs; the script is left where it is, and undo still works", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102, { scripts: NAMES.filter((n) => n !== "TDW Perf"), patch: (r) => ({ ...r, removed: ["TDW Perf"] }) });
  await run(root, { releases: [r1] });
  const a = await run(root, { releases: [r1, r2] });
  assert.equal(a[0].title, "TDW widgets updated", a[0].message); assert.match(a[0].message, /No longer in the release: TDW Perf \(left as it is/);
  assert.equal(read(root, "TDW Perf"), r1.files["scripts/TDW Perf.js"]); assert.ok(backupIs(root, r1));
  const u = await run(root, { releases: [r1, r2] }, { tap: 1 }); assert.equal(u[1].title, "Last update undone"); assert.ok(isWhole(root, r1, NAMES.slice(0, 3)));
  fs.rmSync(root, { recursive: true });
});
test("UPDATE-001: a removal list that doesn't check out is refused: not a list, listed and removed, the updater, an odd name, twice", async () => {
  for (const removed of ["TDW Perf", ["TDW Runway"], ["Update TDW Widgets"], ["Daily Shots"], ["TDW Perf", "tdw perf"], ["TDW Perf", "TDW Perf"], [5], null]) {
    const root = tmp(), r1 = release(101), r2 = release(102, { scripts: NAMES.filter((n) => n !== "TDW Perf"), patch: (r) => ({ ...r, removed }) });
    await run(root, { releases: [r1] }); const s = scripts(root), a = await run(root, { releases: [r1, r2] });
    assert.equal(a[0].title, "Update failed", JSON.stringify(removed)); assert.match(a[0].message, /removed/); assert.deepEqual(scripts(root), s);
    fs.rmSync(root, { recursive: true });
  }
});
test("UPDATE-001 protection: a release that adds a script, and going up several releases at once, install as before", async () => {
  const root = tmp(), r1 = release(101), r3 = release(103, { scripts: NEW });
  await run(root, { releases: [r1] }); const a = await run(root, { releases: [r1, release(102), r3] });
  assert.match(a[0].message, /New: TDW Sky/); assert.ok(isWhole(root, r3, NEW)); fs.rmSync(root, { recursive: true });
});
test("UPDATE-002: a set that never checked out isn't called whole later: after an undo to it, a whole backup is still not replaced by it", async () => {
  // Scripts copied by hand (a mix), then #101 installed over them, undone, and #102
  const root = tmp(), r0 = release(100), r1 = release(101), r2 = release(102);
  for (const n of NAMES) fs.writeFileSync(path.join(root, `${n}.js`), (n === "TDW Perf" ? r0 : r1).files[`scripts/${n}.js`]);
  await run(root, { releases: [r1] }); const info = () => JSON.parse(dirText(PREV(root))["info.json"]);
  assert.equal(info().checked, false); assert.match(info().version, /^the scripts before/);
  await run(root, { releases: [r1] }, { tap: 1 }); assert.equal(read(root, "TDW Perf"), r0.files["scripts/TDW Perf.js"]);
  await run(root, { releases: [r1, r2] }); assert.ok(isWhole(root, r2)); assert.equal(info().checked, false);
  await run(root, { releases: [r1, r2, release(103)] }); assert.equal(info().version, r2.v); assert.equal(info().checked, true);   // a whole one replaces it
  fs.rmSync(root, { recursive: true });
});
test("UPDATE-002: a failed update with a failed put-back, then the record damaged: the whole backup still works", async () => {
  const { root, r1, r2, all } = await cutShort(3), was = dirText(PREV(root)); fs.writeFileSync(JOURNAL(root), "");
  // Again a failing disk: every script write fails
  await run(root, { releases: all }, { failWrite: isScript(root) }); assert.deepEqual(dirText(PREV(root)), was); assert.ok(!isWhole(root, r2));
  fs.writeFileSync(JOURNAL(root), "{"); await run(root, { releases: all }); assert.ok(isWhole(root, r2)); assert.deepEqual(dirText(PREV(root)), was); assert.ok(backupIs(root, r1));
  fs.rmSync(root, { recursive: true });
});
test("UPDATE-002 protection: a changed file in the backup is never called a version that is back", async () => {
  const { root, r2, all } = await cutShort(); fs.rmSync(path.join(U(root), "staging"), { recursive: true });
  fs.appendFileSync(path.join(PREV(root), "TDW Perf.js"), "// changed\n");
  const a = await run(root, { releases: all }); assert.doesNotMatch(a[0].message, /is back/); assert.ok(isWhole(root, r2)); fs.rmSync(root, { recursive: true });
});
test("UPDATE-001 protection: a bad release withdrawn (its tag deleted): going back to the one before works, though it hasn't the script the bad one added", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102, { scripts: NEW });
  await run(root, { releases: [r1] }); await run(root, { releases: [r1, r2] });
  const a = await run(root, { releases: [r1] });
  assert.equal(a[0].title, "TDW widgets updated", a[0].message); assert.ok(isWhole(root, r1)); assert.ok(exists(root, "TDW Sky"));
  fs.rmSync(root, { recursive: true });
});
test("UPDATE-002: an update cut short by the #167 updater (its record has no hashes of the whole release) is continued (finished once online), or undone", async () => {
  for (const stage of [true, false]) {
    const { root, r1, r2, all } = await cutShort(); const s = state(root); delete s.hashes; fs.writeFileSync(JOURNAL(root), JSON.stringify(s));
    if (!stage) fs.rmSync(path.join(U(root), "staging"), { recursive: true });
    const a = await run(root, { down: true });
    assert.match(a[0].message, stage ? /was continued, but its record/ : /was undone: 2026-12-18 #101 is back/); assert.ok(isWhole(root, stage ? r2 : r1)); assert.equal(state(root).phase, stage ? "installing" : "done");
    await run(root, { releases: all }); assert.ok(isWhole(root, r2)); assert.ok(backupIs(root, r1)); fs.rmSync(root, { recursive: true });
  }
});

// ---------- Review of #200 (27 Dec 2026): S4-F01 to S4-F04 ----------
// "protection": right on f6523f0 too. The rest fail there.
// A record changed field by field and sealed again, as if it had been written that way (a seal only
// catches accidental damage; the fields must hold on their own)
const reseal = (s) => { const { seal, ...o } = s; return JSON.stringify({ ...o, seal: sha(JSON.stringify(o)) }); };
const editState = (root, f) => { const s = state(root); fs.writeFileSync(JOURNAL(root), reseal(f(s) || s)); };
const legacy = (root) => { const s = state(root); delete s.hashes; delete s.seal; fs.writeFileSync(JOURNAL(root), JSON.stringify(s)); };
const twoUp = async () => { const root = tmp(), r0 = release(100), r1 = release(101), r2 = release(102); await run(root, { releases: [r0] }); await run(root, { releases: [r0, r1] }); return { root, r0, r1, r2, all: [r0, r1, r2] }; };
const info = (root) => JSON.parse(dirText(PREV(root))["info.json"]);
const pick = (o, ks) => Object.fromEntries(Object.entries(o).filter(([k]) => ks.includes(k)));

test("S4-F01: a record of a finished install that proves nothing: a mix isn't taken for a whole release, the good backup stays", async () => {
  const ED = {
    "empty script list and hashes": (s) => ({ ...s, scripts: [], hashes: {} }), "empty hashes": (s) => ({ ...s, hashes: {} }), "empty script list": (s) => ({ ...s, scripts: [] }), "no script list": (s) => ({ ...s, scripts: null }), "no hashes": (s) => ({ ...s, hashes: null }), "neither": (s) => ({ ...s, scripts: null, hashes: null }),
    "short, but matching each other": (s) => ({ ...s, scripts: ["TDW Runway", "Update TDW Widgets"], hashes: pick(s.hashes, ["TDW Runway", "Update TDW Widgets"]) }), "without the updater": (s) => ({ ...s, scripts: ["TDW Runway"], hashes: pick(s.hashes, ["TDW Runway"]) }),
    "tag of another version": (s) => ({ ...s, tag: "scripts-2026-12-17-100" }), "commit of another release": (s) => ({ ...s, sha: release(100).commit }), "commit unreadable": (s) => ({ ...s, sha: "x" }), "version of another release": (s) => ({ ...s, installed: "2026-12-17 #100" }), "version unreadable": (s) => ({ ...s, installed: 5 }) };
  for (const [why, ed] of Object.entries(ED)) for (const old of [false, true]) {
    const { root, r0, r2, all } = await twoUp(), was = dirText(PREV(root));
    fs.writeFileSync(path.join(root, "TDW Perf.js"), r0.files["scripts/TDW Perf.js"]);                  // a mix: #101 with one script of #100
    if (old) { const s = ed(state(root)); delete s.hashes; delete s.seal; fs.writeFileSync(JOURNAL(root), JSON.stringify(s)); } else editState(root, ed);
    const a = await run(root, { releases: all });
    assert.ok(isWhole(root, r2), `${why}: ${a[0].message}`); assert.deepEqual(dirText(PREV(root)), was, `${why}, older record: ${old}`);
    fs.rmSync(root, { recursive: true });
  }
});
test("S4-F01: an install record whose parts contradict each other is not acted on", async () => {
  const ED = {
    "staged hash differs from the release's": (s) => { s.hashes[s.names[0]] = "0".repeat(64); }, "script list short": (s) => { s.scripts = s.scripts.slice(1); }, "hashes short": (s) => { delete s.hashes[s.scripts[0]]; }, "no script list": (s) => { s.scripts = null; }, "empty lists": (s) => { s.scripts = []; s.hashes = {}; },
    "short, but matching each other, a changed script left out": (s) => { const n = s.names.slice(1); s.names = n; s.files = pick(s.files, n); s.scripts = ["TDW Runway"]; s.hashes = pick(s.hashes, ["TDW Runway"]); }, "added script not in the release": (s) => { s.added = ["TDW Moon"]; }, "commit unreadable": (s) => { s.sha = "x"; } };
  for (const [why, ed] of Object.entries(ED)) {
    const { root, r1, r2, all } = await cutShort(), was = dirText(PREV(root)); editState(root, (s) => { ed(s); return s; });
    const a = await run(root, { down: true });
    assert.notEqual(state(root).phase, "done", why); assert.doesNotMatch(a[0].message, /was finished|is back/, why); assert.match(a[0].message, /may be a mix/, why);
    await run(root, { releases: all }); assert.ok(isWhole(root, r2), why); assert.deepEqual(dirText(PREV(root)), was, why); assert.ok(backupIs(root, r1));
    fs.rmSync(root, { recursive: true });
  }
});
test("S4-F01: a record changed by accident into something that still reads well is recognised (its seal)", async () => {
  const { root, all } = await cutShort(), s = state(root); s.names = s.names.slice(1); s.files = pick(s.files, s.names); fs.writeFileSync(JOURNAL(root), JSON.stringify(s));
  const a = await run(root, { down: true }); assert.match(a[0].message, /record was damaged/); assert.notEqual(state(root).phase, "done");
  await run(root, { releases: all }); fs.rmSync(root, { recursive: true });
});
test("S4-F01: an undo record with an impossible list is not acted on", async () => {
  const ED = { "the updater in it": (s) => { s.restore = [...s.restore, "Update TDW Widgets"]; }, "restored and removed": (s) => { s.remove = [s.restore[0]]; }, "removes a script the backup has": (s) => { s.remove = ["TDW Runway"]; s.restore = []; }, "twice": (s) => { s.restore = [s.restore[0], s.restore[0]]; }, "no version": (s) => { s.to = ""; } };
  for (const [why, ed] of Object.entries(ED)) {
    const { root, r1, r2 } = await twoUp(), all = [release(100), r1, r2]; await run(root, { releases: all });
    let n = 0; await run(root, { releases: all }, { tap: 1, failWrite: (p) => isScript(root)(p) && ++n > 1 }); assert.equal(state(root).phase, "undoing");
    const was = dirText(PREV(root)), s0 = scripts(root); editState(root, (s) => { ed(s); return s; });
    const a = await run(root, { down: true }); assert.doesNotMatch(a[0].message, /is back/, why); assert.notEqual(state(root).phase, "done", why); assert.deepEqual(scripts(root), s0, why); assert.deepEqual(dirText(PREV(root)), was, why);
    fs.rmSync(root, { recursive: true });
  }
});
test("S4-F01 protection: older records (no hashes, no seal) still work: finished install, whole set saved", async () => {
  const { root, r1, r2, all } = await twoUp(); legacy(root);
  await run(root, { releases: all }); assert.ok(isWhole(root, r2)); assert.ok(backupIs(root, r1)); fs.rmSync(root, { recursive: true });
});

const SKY = [...NAMES.slice(0, 3), "TDW Sky", "Update TDW Widgets"];
test("S4-F02: A, then B with a new script; the record lost; C leaves that script out: refused before anything is replaced", async () => {
  for (const text of [null, "{ not json", "legacy-short"]) for (const skipped of [false, true]) {
    const root = tmp(), A = release(100), B = release(101, { scripts: SKY }), X = release(102), C = release(103), all = [A, B, ...(skipped ? [X] : []), C];
    await run(root, { releases: [A] }); await run(root, { releases: [A, B] }); assert.ok(backupIs(root, A));
    if (text === null) fs.rmSync(JOURNAL(root)); else if (text === "legacy-short") { const s = state(root); delete s.hashes; delete s.seal; s.scripts = NAMES; fs.writeFileSync(JOURNAL(root), JSON.stringify(s)); } else fs.writeFileSync(JOURNAL(root), text);
    const s = scripts(root), was = dirText(PREV(root)), a = await run(root, { releases: all });
    assert.equal(a[0].title, "Update failed", `${text}, a release skipped: ${skipped}: ${a[0].message}`); assert.match(a[0].message, /leaves out TDW Sky, and doesn't say that it was removed/);
    assert.deepEqual(scripts(root), s); assert.deepEqual(dirText(PREV(root)), was);
    fs.rmSync(root, { recursive: true });
  }
});
test("S4-F02: the same with that release's list not to be had: refused as not checkable, never let through", async () => {
  const root = tmp(), A = release(100), B = release(101, { scripts: SKY }), C = release(103);
  await run(root, { releases: [A] }); await run(root, { releases: [A, B] }); fs.rmSync(JOURNAL(root)); delete B.files["release.json"];
  const s = scripts(root), a = await run(root, { releases: [A, B, C] });
  assert.equal(a[0].title, "Update failed", a[0].message); assert.match(a[0].message, /TDW Sky/); assert.match(a[0].message, /couldn't be (read|checked)/); assert.deepEqual(scripts(root), s);
  fs.rmSync(root, { recursive: true });
});
test("S4-F02: the same with the backup damaged or gone too", async () => {
  for (const how of ["gone", "damaged"]) {
    const root = tmp(), A = release(100), B = release(101, { scripts: SKY }), X = release(102), C = release(103);
    await run(root, { releases: [A] }); await run(root, { releases: [A, B] }); fs.rmSync(JOURNAL(root));
    if (how === "gone") fs.rmSync(PREV(root), { recursive: true }); else fs.rmSync(path.join(PREV(root), "TDW Perf.js"));
    const s = scripts(root), a = await run(root, { releases: [A, B, X, C] }); assert.match(a[0].message, /leaves out TDW Sky/, how); assert.deepEqual(scripts(root), s); fs.rmSync(root, { recursive: true });
  }
});
test("S4-F02 protection: removed on purpose, or your own script with a TDW name: installs with the record lost too", async () => {
  const root = tmp(), A = release(100), B = release(101, { scripts: SKY }), C = release(103, { patch: (r) => ({ ...r, removed: ["TDW Sky"] }) });
  await run(root, { releases: [A] }); await run(root, { releases: [A, B] }); fs.rmSync(JOURNAL(root)); fs.writeFileSync(path.join(root, "TDW My Test.js"), "// mine\n");
  const a = await run(root, { releases: [A, B, C] }); assert.ok(isWhole(root, C), a[0].message); assert.ok(exists(root, "TDW Sky")); assert.equal(read(root, "TDW My Test"), "// mine\n");
  fs.rmSync(root, { recursive: true });
});

test("S4-F03: an interrupted update whose other scripts aren't right, and no internet: never recorded as finished", async () => {
  for (const repair of [false, true]) for (const old of [false, true]) for (const [how, harm] of Object.entries({ missing: (f) => fs.rmSync(f), damaged: (f) => fs.writeFileSync(f, "// damaged\n"), "of another release": (f, r0) => fs.writeFileSync(f, r0.files["scripts/TDW Runway.js"]) })) {
    // TDW Runway is outside the change list: the same in #101 and #102; or (repair) right when the repair began
    const root = tmp(), r0 = release(100), r1 = release(101), r2 = release(102), rel = JSON.parse(r2.files["release.json"]), all = [r0, r1, r2];
    r2.files["scripts/TDW Runway.js"] = r1.files["scripts/TDW Runway.js"]; rel.files["TDW Runway"] = JSON.parse(r1.files["release.json"]).files["TDW Runway"]; r2.files["release.json"] = JSON.stringify(rel);
    await run(root, { releases: [r0] }); await run(root, { releases: [r0, r1] });
    if (repair) { await run(root, { releases: all }); for (const x of ["TDW Perf", "Airport Directory"]) fs.writeFileSync(path.join(root, `${x}.js`), r1.files[`scripts/${x}.js`]); }
    let n = 0; await run(root, { releases: all }, { failWrite: (p) => isScript(root)(p) && ++n > 1 });
    assert.equal(state(root).phase, "installing"); assert.ok(!state(root).names.includes("TDW Runway")); assert.equal(!!state(root).repair, repair);
    if (old) legacy(root); harm(path.join(root, "TDW Runway.js"), r0); const was = dirText(PREV(root)), why = `${how}, repair ${repair}, older record ${old}`;
    for (let k = 0; k < 2; k++) {                                       // twice: it stays unresolved
      const a = await run(root, { down: true }); assert.notEqual(state(root).phase, "done", why); assert.doesNotMatch(a[0].message, /was finished|is back/, why); assert.match(a[0].message, /interrupted (update|repair)/, why);
    }
    const a = await run(root, { releases: all }); assert.ok(isWhole(root, r2), `${why}: ${a[0].message}`); assert.equal(state(root).phase, "done"); assert.equal(state(root).installed, r2.v); assert.deepEqual(dirText(PREV(root)), was, why);
    fs.rmSync(root, { recursive: true });
  }
});
test("S4-F03: closed at every file step, then no internet: \"done\" is only ever recorded for scripts that are that release", async () => {
  for (let k = 1; ; k++) {
    const { root, r1, r2, all } = await twoUp(); let n = 0; const step = () => ++n >= k;
    await run(root, { releases: all }, { failWrite: (p) => { if (!step()) return false; if (n === k) fs.writeFileSync(p, "// half"); return true; }, failMove: step, failRemove: step });
    const died = n >= k; fs.rmSync(path.join(U(root), "lock.json"), { force: true });
    const a = await run(root, { down: true }), s = (() => { try { return state(root); } catch (e) { return {}; } })();
    if (s.phase === "done") assert.ok(isWhole(root, s.installed === r2.v ? r2 : r1), `step ${k}: says ${s.installed}: ${a[0].message}`); else assert.match(a[0].message, /interrupted|damaged|mix/, `step ${k}: unresolved, and said`);
    await run(root, { releases: all }); assert.ok(isWhole(root, r2), `step ${k}`); fs.rmSync(root, { recursive: true }); if (!died) break;
  }
});
test("S4-F03: a record that can't be used stays unresolved when the next update fails and is put back", async () => {
  const { root, all } = await cutShort(); fs.writeFileSync(JOURNAL(root), "{ not json");
  let n = 0; await run(root, { releases: all }, { failWrite: (p) => isScript(root)(p) && ++n === 1 });           // one write fails, put back
  assert.notEqual(state(root).phase, "done"); const a = await run(root, { down: true }); assert.match(a[0].message, /may be a mix/);
  fs.rmSync(root, { recursive: true });
});

test("S4-F04: undo says that the updater stays newer, and so does the record", async () => {
  const { root, r1, r2, all } = await twoUp(); await run(root, { releases: all });
  const a = await run(root, { releases: all }, { tap: 1 }); assert.equal(a[1].title, "Last update undone");
  assert.match(a[1].message, /Update TDW Widgets itself stays at 2026-12-19 #102/);
  const s = state(root); assert.equal(s.installed, r1.v); assert.deepEqual(s.updater, { version: r2.v, sha256: sha(r2.files["scripts/Update TDW Widgets.js"]) }); assert.equal(s.hashes["Update TDW Widgets"], s.updater.sha256);
  // The next update: the #101 backup stays (this set isn't a whole #101), byte for byte
  const was = dirText(PREV(root)), r3 = release(103); await run(root, { releases: [...all, r3] }); assert.ok(isWhole(root, r3)); assert.deepEqual(dirText(PREV(root)), was); assert.equal(state(root).updater, undefined);
  fs.rmSync(root, { recursive: true });
});
test("S4-F04: an interrupted undo finished later, offline: the same said and recorded, the backup untouched", async () => {
  const { root, r1, r2, all } = await twoUp(); await run(root, { releases: all }); const was = dirText(PREV(root));
  let n = 0; await run(root, { releases: all }, { tap: 1, failWrite: (p) => isScript(root)(p) && ++n > 1 });
  const a = await run(root, { down: true }); assert.match(a[0].message, /is back/); assert.match(a[0].message, /Update TDW Widgets itself stays at 2026-12-19 #102/); assert.equal(state(root).updater.version, r2.v);
  assert.ok(isWhole(root, r1, NAMES.slice(0, 3))); assert.deepEqual(dirText(PREV(root)), was); fs.rmSync(root, { recursive: true });
});
test("Backup evidence: a mix saved by an older updater under a release's name is never called that release", async () => {
  // As #167 could leave it: files match their own list, labelled #101, one script is #100's
  const { root, r0, r1, r2, all } = await twoUp(); await run(root, { releases: all });
  const i = info(root); delete i.checked; const f = r0.files["scripts/TDW Perf.js"]; fs.writeFileSync(path.join(PREV(root), "TDW Perf.js"), f); i.files["TDW Perf"] = sha(f); fs.writeFileSync(path.join(PREV(root), "info.json"), JSON.stringify(i));
  const a = await run(root, { releases: all }, { tap: 1 }); assert.equal(a[1].title, "Last update undone");
  assert.match(a[1].message, /wasn't checked against that release/); assert.doesNotMatch(a[1].message, /^Back to 2026-12-18 #101 \(/);
  assert.equal(info(root).checked, undefined, "not marked as checked"); assert.equal(state(root).confirmed, false); void r1; void r2; fs.rmSync(root, { recursive: true });
});
test("Backup evidence: \"checked\" only when the set was compared with the release's own list on GitHub", async () => {
  const { root, r1, all } = await twoUp(); await run(root, { releases: all }); assert.equal(info(root).checked, true); assert.equal(info(root).version, r1.v); fs.rmSync(root, { recursive: true });
  const b = await twoUp(), was = dirText(PREV(b.root)); delete b.r1.files["release.json"];
  const s = scripts(b.root), a = await run(b.root, { releases: b.all }); assert.match(a[0].message, /Couldn't check that 2026-12-19 #102 is complete/); assert.deepEqual(scripts(b.root), s);   // S4-F05: refused
  assert.deepEqual(dirText(PREV(b.root)), was, "not to be had: the saved version stays"); fs.rmSync(b.root, { recursive: true });
});
test("S4-F01: 160 records damaged at random (cut, changed, or a piece missing): never a false \"done\", never a lost backup", async () => {
  let seed = 11; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const A = await cutShort(), B = await twoUp(); fs.writeFileSync(path.join(B.root, "TDW Perf.js"), B.r0.files["scripts/TDW Perf.js"]);   // cut short; finished, then a script changed
  for (let k = 0; k < 160; k++) {
    const x = k % 2 ? A : B, root = tmp(); fs.cpSync(x.root, root, { recursive: true });
    let t = fs.readFileSync(JOURNAL(root), "utf8"); const i = rnd(t.length), j = i + 1 + rnd(40), how = k % 3;
    t = how === 0 ? t.slice(0, i) : how === 1 ? t.slice(0, i) + "0123456789abcdef\"{}[],"[rnd(22)] + t.slice(i + 1) : t.slice(0, i) + t.slice(j);
    fs.writeFileSync(JOURNAL(root), t); const was = dirText(PREV(root)), why = `${k}: ${t.slice(Math.max(0, i - 30), i + 30)}`;
    await run(root, { down: true }); let s = {}; try { s = state(root); } catch (e) { /* still damaged */ }
    if (x === A && s.phase === "done") assert.ok(isWhole(root, x.r2) || isWhole(root, x.r1), why);
    const a = await run(root, { releases: x.all }); assert.ok(isWhole(root, x.r2), `${why}: ${a[0].message}`); assert.deepEqual(dirText(PREV(root)), was, why);
    fs.rmSync(root, { recursive: true });
  }
  for (const x of [A, B]) fs.rmSync(x.root, { recursive: true });
});

// ---------- Final directive on #200 (27 Dec 2026): S4-F05 and policies D1 to D5 ----------
// "protection": right on af22d34 too. The rest fail there.
// #100, then #101 which adds TDW Sky; #101's list on GitHub can't be read; #103 leaves TDW Sky out
const shortOf = (s) => ({ ...s, scripts: NAMES, hashes: pick(s.hashes, NAMES) });
async function f05(ed, { old = false, skip = false, unread = true, C = {}, dropFile = false } = {}) {
  const root = tmp(), A = release(100), B = release(101, { scripts: SKY }), X = release(102), c = release(103, C), all = [A, B, ...(skip ? [X] : []), c];
  await run(root, { releases: [A] }); await run(root, { releases: [A, B] });
  if (ed) { if (old) { const s = ed(state(root)); delete s.hashes; delete s.seal; fs.writeFileSync(JOURNAL(root), JSON.stringify(s)); } else editState(root, ed); }
  if (unread) delete B.files["release.json"]; if (dropFile) fs.rmSync(path.join(root, "TDW Sky.js"));
  const s = scripts(root), was = dirText(PREV(root)), j = fs.readFileSync(JOURNAL(root), "utf8"), a = await run(root, { releases: all });
  return { root, a, A, B, C: c, same: () => { assert.deepEqual(scripts(root), s); assert.deepEqual(dirText(PREV(root)), was); assert.equal(fs.readFileSync(JOURNAL(root), "utf8"), j); } };
}
test("S4-F05: a short record with a valid checksum, and the installed release's list not to be had: the release that leaves the script out is refused", async () => {
  for (const old of [false, true]) for (const skip of [false, true]) for (const dropFile of [false, true]) {
    const r = await f05(shortOf, { old, skip, dropFile }), why = `older record ${old}, a release skipped ${skip}, its file gone ${dropFile}: ${r.a[0].message}`;
    assert.equal(r.a[0].title, "Update failed", why); assert.match(r.a[0].message, /Couldn't check that 2026-12-20 #103 is complete/, why); assert.match(r.a[0].message, /2026-12-18 #101/, why); assert.match(r.a[0].message, /weren't changed/); r.same();
    fs.rmSync(r.root, { recursive: true });
  }
});
test("S4-F05: the record's commit isn't the tag's: the tag's list is still what is required, and an unreadable one means refused", async () => {
  for (const unread of [false, true]) for (const skip of [false, true]) {
    const r = await f05((s) => ({ ...shortOf(s), sha: release(77).commit }), { unread, skip }); assert.equal(r.a[0].title, "Update failed", r.a[0].message);
    assert.match(r.a[0].message, unread ? /Couldn't check/ : /leaves out TDW Sky/); r.same(); fs.rmSync(r.root, { recursive: true });
  }
});
test("S4-F05: an unresolved update to the release that added the script: refused too", async () => {
  for (const unread of [false, true]) for (const skip of [false, true]) {
    const root = tmp(), A = release(100), B = release(101, { scripts: SKY }), C = release(103), all = [A, B, ...(skip ? [release(102)] : []), C];
    await run(root, { releases: [A] }); let n = 0; await run(root, { releases: [A, B] }, { failWrite: (p) => isScript(root)(p) && ++n > 2 }); assert.equal(state(root).phase, "installing");
    // Its checked copies and its backup are gone, and so is the new script's file: only the record names it
    fs.rmSync(path.join(U(root), "staging"), { recursive: true }); fs.rmSync(PREV(root), { recursive: true }); fs.rmSync(path.join(root, "TDW Sky.js"), { force: true });
    if (unread) delete B.files["release.json"]; const s = scripts(root), a = await run(root, { releases: all });
    assert.equal(a[0].title, "Update failed", `${unread} ${skip} ${a[0].message}`); assert.match(a[0].message, unread ? /Couldn't check/ : /leaves out TDW Sky/); assert.deepEqual(scripts(root), s); assert.equal(state(root).phase, "installing");
    fs.rmSync(root, { recursive: true });
  }
});
test("S4-F05 protection: a sound record and a readable list; and a declared removal: refused, and installed", async () => {
  let r = await f05(shortOf, { unread: false }); assert.match(r.a[0].message, /leaves out TDW Sky/); r.same(); fs.rmSync(r.root, { recursive: true });
  r = await f05(null, { unread: false, C: { patch: (x) => ({ ...x, removed: ["TDW Sky"] }) } }); assert.ok(isWhole(r.root, r.C), r.a[0].message); assert.ok(exists(r.root, "TDW Sky")); fs.rmSync(r.root, { recursive: true });
});
test("S4-F05: an installed release that was withdrawn is read by its commit: the fixed release after it installs, or is refused when it leaves a script out", async () => {
  for (const drops of [false, true]) {
    const root = tmp(), A = release(100), B = release(101, { scripts: SKY }), C = release(103, { scripts: drops ? NAMES : SKY });
    await run(root, { releases: [A] }); await run(root, { releases: [A, B] }); editState(root, shortOf);
    const a = await run(root, { releases: [A, C], commits: [B] });
    if (drops) assert.match(a[0].message, /leaves out TDW Sky/); else assert.ok(isWhole(root, C, SKY), a[0].message);
    fs.rmSync(root, { recursive: true });
  }
});

test("D1: a script changed by hand is named when its copy isn't saved; after an undo the updater isn't", async () => {
  const { root, r1, r2, all } = await twoUp(); fs.appendFileSync(path.join(root, "TDW Perf.js"), "// mine\n"); const was = dirText(PREV(root));
  let a = await run(root, { releases: all }); assert.match(a[0].message, /Changed on this device and not saved before being replaced: TDW Perf\./); assert.deepEqual(dirText(PREV(root)), was);
  fs.appendFileSync(path.join(root, "TDW Runway.js"), "// mine\n"); a = await run(root, { releases: all });                     // the same version, repaired
  assert.match(a[0].message, /not saved before being replaced: TDW Runway\./); assert.ok(isWhole(root, r2)); fs.rmSync(root, { recursive: true }); void r1;
  const b = await twoUp(); await run(b.root, { releases: b.all }); await run(b.root, { releases: b.all }, { tap: 1 });
  a = await run(b.root, { releases: b.all }); assert.doesNotMatch(a[0].message, /not saved/); fs.rmSync(b.root, { recursive: true });
});
test("D3: a script removed on purpose is said to be no longer updated, on every run while it is there, and the record keeps it apart", async () => {
  const removed = ["TDW Perf"], less = NAMES.filter((n) => n !== "TDW Perf"), o = { scripts: less, patch: (r) => ({ ...r, removed }) }, root = tmp(), r1 = release(101), r2 = release(102, o), r3 = release(103, o);
  await run(root, { releases: [r1] });
  for (const rel of [[r1, r2], [r1, r2], [r1, r2, r3]]) { const a = await run(root, { releases: rel }); assert.match(a[0].message, /No longer in the release: TDW Perf \(left as it is, not updated any more/, a[0].title); assert.deepEqual(state(root).retained, removed); assert.ok(!state(root).scripts.includes("TDW Perf")); }
  assert.equal(read(root, "TDW Perf"), r1.files["scripts/TDW Perf.js"]);
  fs.rmSync(path.join(root, "TDW Perf.js")); const a = await run(root, { releases: [r1, r2, r3] }); assert.doesNotMatch(a[0].message, /No longer/); fs.rmSync(root, { recursive: true });
});
test("D4 protection: a device that skips the release that removed a script: installs when the newer one still names it, else refused", async () => {
  for (const keeps of [true, false]) {
    const less = NAMES.filter((n) => n !== "TDW Perf"), rm = (r) => ({ ...r, removed: ["TDW Perf"] }), root = tmp(), r1 = release(101), r2 = release(102, { scripts: less, patch: rm }), r3 = release(103, { scripts: less, patch: keeps ? rm : null });
    await run(root, { releases: [r1] }); const a = await run(root, { releases: [r1, r2, r3] });
    if (keeps) assert.ok(isWhole(root, r3, less), a[0].message); else assert.match(a[0].message, /leaves out TDW Perf/); fs.rmSync(root, { recursive: true });
  }
});
test("D5: going back after a release was withdrawn: said, checked like any other, and no undo to the same version is offered", async () => {
  const root = tmp(), r0 = release(100), r1 = release(101), r2 = release(102, { scripts: SKY }); await run(root, { releases: [r0] }); await run(root, { releases: [r0, r1] }); await run(root, { releases: [r0, r1, r2] });
  const was = dirText(PREV(root)), a = await run(root, { releases: [r0, r1] });
  assert.ok(isWhole(root, r1), a[0].message); assert.match(a[0].message, /Went back from 2026-12-19 #102 to 2026-12-18 #101: 2026-12-19 #102 is no longer an approved release/); assert.match(a[0].message, /No longer in the release: TDW Sky/); assert.deepEqual(a[0].actions, ["OK"]);
  assert.equal(state(root).installed, r1.v); assert.deepEqual(dirText(PREV(root)), was); assert.ok(exists(root, "TDW Sky"));
  assert.doesNotMatch((await run(root, { releases: [r0, r1] }))[0].message, /Went back/); fs.rmSync(root, { recursive: true });
});
test("D5: an older release that is itself incomplete, or can't be checked, isn't an acceptable way back", async () => {
  // #101 leaves out TDW Perf, which #100 had; or #100's list can't be read
  for (const how of ["incomplete", "unread", "hash"]) {
    const root = tmp(), r0 = release(100), few = release(101, how === "incomplete" ? { scripts: NAMES.filter((n) => n !== "TDW Perf") } : how === "hash" ? { tamper: "TDW Perf" } : {}), r2 = release(102);
    await run(root, { releases: [r2] }); if (how === "unread") delete r0.files["release.json"]; const s = scripts(root), a = await run(root, { releases: [r0, few] });
    assert.equal(a[0].title, "Update failed", `${how}: ${a[0].message}`); assert.match(a[0].message, how === "incomplete" ? /leaves out TDW Perf/ : how === "unread" ? /Couldn't check/ : /doesn't match the release/); assert.deepEqual(scripts(root), s, how); fs.rmSync(root, { recursive: true });
  }
});
test("D5: going back is protected like an update: closed at every file step, always one whole release after, the backup never a mix", async () => {
  for (let k = 1; ; k++) {
    const { root, r0, r1, r2, all } = await twoUp(); await run(root, { releases: all }); let n = 0; const step = () => ++n >= k;
    await run(root, { releases: [r0, r1] }, { failWrite: (p) => { if (!step()) return false; if (n === k) fs.writeFileSync(p, "// half"); return true; }, failMove: step, failRemove: step });
    const died = n >= k; fs.rmSync(path.join(U(root), "lock.json"), { force: true });
    const a = await run(root, { releases: [r0, r1] }); assert.ok(isWhole(root, r1), `step ${k}: ${a[0].message}`); assert.ok(backupIs(root, r1) || backupIs(root, r2), `step ${k}`);
    fs.rmSync(root, { recursive: true }); if (!died) break;
  }
});

// ---------- Final follow-up on #200 (27 Dec 2026): S4-F06 to S4-F08 ----------
// "protection": right on ae87124 too. The rest fail there.
test("S4-F06: a script only a withdrawn release had stays, and is said on every run until it is deleted by hand", async () => {
  for (const how of ["again", "undo", "newer"]) {
    const root = tmp(), r0 = release(100), r1 = release(101), r2 = release(102, { scripts: SKY }), r3 = release(103), base = [r0, r1];
    await run(root, { releases: [r0] }); await run(root, { releases: base }); await run(root, { releases: [...base, r2] });
    await run(root, { releases: base }); const sky = read(root, "TDW Sky"); assert.ok(isWhole(root, r1));
    if (how !== "again") await run(root, { releases: [...base, r3] }); if (how === "undo") await run(root, { releases: [...base, r3] }, { tap: 1 });
    const now = how === "newer" ? [...base, r3] : how === "undo" ? base : base;
    for (let k = 0; k < 3; k++) {
      const a = await run(root, { releases: now }), why = `${how}, run ${k}: ${a[0].message}`; assert.match(a[0].message, /No longer in the release: TDW Sky \(left as it is, not updated any more/, why);
      assert.equal(read(root, "TDW Sky"), sky, why); assert.deepEqual(state(root).retained, ["TDW Sky"], why); assert.ok(!state(root).scripts.includes("TDW Sky"), why); assert.ok(!Object.keys(state(root).hashes).includes("TDW Sky"));
    }
    fs.rmSync(path.join(root, "TDW Sky.js")); const a = await run(root, { releases: now }); assert.doesNotMatch(a[0].message, /TDW Sky/); assert.deepEqual(state(root).retained, []);
    fs.rmSync(root, { recursive: true });
  }
});
test("S4-F06: kept by a finished interrupted update, and dropped once a release has the script again", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102, { scripts: SKY }), r3 = release(103), r4 = release(104, { scripts: SKY });
  await run(root, { releases: [r1] }); await run(root, { releases: [r1, r2] }); await run(root, { releases: [r1] });
  let n = 0; await run(root, { releases: [r1, r3] }, { failWrite: (p) => isScript(root)(p) && ++n > 1 }); assert.equal(state(root).phase, "installing");
  await run(root, { down: true }); assert.equal(state(root).phase, "done"); assert.deepEqual(state(root).retained, ["TDW Sky"]);
  const a = await run(root, { releases: [r1, r3, r4] }); assert.ok(isWhole(root, r4, SKY), a[0].message); assert.doesNotMatch(a[0].message, /No longer/); assert.deepEqual(state(root).retained, []);
  fs.rmSync(root, { recursive: true });
});
test("S4-F08: going back to a release that lacks a script of several releases ago, which nothing here names any more: refused; an unreadable old list too", async () => {
  for (const how of ["missing", "unread", "removed", "unread, removed"]) {
    const root = tmp(), r97 = release(97, { scripts: SKY }), r98 = release(98), r99 = release(99), r100 = release(100), un = how.startsWith("unread"), rm = how.endsWith("removed");
    const r101 = release(101, rm ? { patch: (r) => ({ ...r, removed: ["TDW Sky"] }) } : {}), r102 = release(102), old = [r97, r98, r99, r100, r101];
    await run(root, { releases: [r102] }); if (un) delete r98.files["release.json"];
    const s = scripts(root), a = await run(root, { releases: un && !rm ? [r98, r99, r100, r101] : old });
    if (how === "removed") assert.ok(isWhole(root, r101), a[0].message);
    else { assert.equal(a[0].title, "Update failed", `${how}: ${a[0].message}`); assert.match(a[0].message, un ? /Couldn't check that 2026-12-18 #101 is complete: release\.json for 2026-12-15 #98/ : /leaves out TDW Sky/, how); assert.deepEqual(scripts(root), s); }
    fs.rmSync(root, { recursive: true });
  }
});

// ---------- Policy D1, amended (owner, 27 Dec 2026): asked before a changed copy is replaced unsaved ----------
const edit = (root, n, t = "// mine\n") => fs.appendFileSync(path.join(root, `${n}.js`), t);
const all4 = (root) => ({ s: scripts(root), b: dirText(PREV(root)), j: fs.existsSync(JOURNAL(root)) ? fs.readFileSync(JOURNAL(root), "utf8") : null });
test("D1: one or more changed scripts: asked first, by name, cancel the safe choice; cancelled or dismissed: nothing changed", async () => {
  for (const names of [["TDW Perf"], ["TDW Perf", "TDW Runway", "Airport Directory"]]) for (const confirm of ["cancel", () => undefined, () => null, () => 1, () => { throw new Error("can't show"); }]) {
    const { root, all } = await twoUp(); names.forEach((n) => edit(root, n)); const was = all4(root), a = await run(root, { releases: all }, { confirm });
    assert.equal(a.asked.length, 1); const q = a.asked[0]; assert.equal(q.title, "Locally Modified Scripts"); assert.equal(q.cancel, "Cancel Update"); assert.equal(q.go, "Replace and Continue");
    for (const n of NAMES) assert.equal(q.message.includes(n), names.includes(n), n);
    assert.match(q.message, /have been modified on this device/); assert.match(q.message, /cannot be included in your verified previous-release backup/); assert.match(q.message, /Your verified backup will remain protected/);
    assert.equal(a[0].title, "Update cancelled"); assert.match(a[0].message, /weren't changed/); assert.deepEqual(all4(root), was); fs.rmSync(root, { recursive: true });
  }
});
test("D1: confirmed: replaced, named after, the verified backup byte for byte as it was; undo goes back to it", async () => {
  const { root, r0, r2, all } = await twoUp(); edit(root, "TDW Perf"); edit(root, "TDW Runway"); const was = dirText(PREV(root)), a = await run(root, { releases: all });
  assert.equal(a.asked.length, 1); assert.ok(isWhole(root, r2)); assert.deepEqual(dirText(PREV(root)), was); assert.match(a[0].message, /not saved before being replaced: TDW Runway, TDW Perf\./);
  const u = await run(root, { releases: all }, { tap: 1 }); assert.equal(u.asked.length, 0); assert.ok(isWhole(root, r0, NAMES.slice(0, 3))); fs.rmSync(root, { recursive: true });
});
test("D1: never asked without need: a normal update, a copy that is in the backup, a changed copy that is saved, up to date, after an undo, going back, older records", async () => {
  let x = await twoUp(); let a = await run(x.root, { releases: x.all }); assert.equal(a.asked.length, 0); a = await run(x.root, { releases: x.all }); assert.equal(a.asked.length, 0);
  a = await run(x.root, { releases: x.all }, { tap: 1 }); assert.equal(a.asked.length, 0); a = await run(x.root, { releases: x.all }); assert.equal(a.asked.length, 0); assert.ok(isWhole(x.root, x.r2));
  a = await run(x.root, { releases: [x.r0, x.r1] }); assert.equal(a.asked.length, 0, "going back"); fs.rmSync(x.root, { recursive: true });
  x = await twoUp(); fs.writeFileSync(path.join(x.root, "TDW Perf.js"), x.r0.files["scripts/TDW Perf.js"]); a = await run(x.root, { releases: x.all }); assert.equal(a.asked.length, 0, "in the backup"); fs.rmSync(x.root, { recursive: true });
  x = await twoUp(); legacy(x.root); a = await run(x.root, { releases: x.all }); assert.equal(a.asked.length, 0, "older record"); fs.rmSync(x.root, { recursive: true });
  const root = tmp(), r1 = release(101), r2 = release(102); await run(root, { releases: [r1] }); edit(root, "TDW Perf"); a = await run(root, { releases: [r1, r2] }); assert.equal(a.asked.length, 0, "no backup yet: saved");
  assert.match(dirText(PREV(root))["TDW Perf.js"], /mine/); fs.rmSync(root, { recursive: true });
  x = await twoUp(); fs.writeFileSync(path.join(x.root, "TDW Perf.js"), META("red") + read(x.root, "TDW Perf")); a = await run(x.root, { releases: x.all }); assert.equal(a.asked.length, 0, "only its icon"); fs.rmSync(x.root, { recursive: true });
});
test("D1: a repair of the same version asks too, and a file of yours with a new script's name is asked about when it can't be saved", async () => {
  let x = await twoUp(); edit(x.root, "TDW Perf"); let was = all4(x.root), a = await run(x.root, { releases: [x.r0, x.r1] }, { confirm: "cancel" }); assert.equal(a.asked.length, 1); assert.deepEqual(all4(x.root), was); fs.rmSync(x.root, { recursive: true });
  const own = "// my own sky\n", r2 = release(102, { scripts: SKY });
  x = await twoUp(); fs.writeFileSync(path.join(x.root, "TDW Sky.js"), own); edit(x.root, "TDW Perf"); was = all4(x.root); a = await run(x.root, { releases: [x.r0, x.r1, r2] }, { confirm: "cancel" });
  assert.match(a.asked[0].message, /TDW Perf\nTDW Sky|TDW Sky\nTDW Perf/); assert.deepEqual(all4(x.root), was); fs.rmSync(x.root, { recursive: true });
  // Beside a whole release it is saved with that release: no question. Undo brings it back, not as part of
  // that release: a later release without it isn't refused, and it is left alone
  x = await twoUp(); fs.writeFileSync(path.join(x.root, "TDW Sky.js"), own); a = await run(x.root, { releases: [x.r0, x.r1, r2] }); assert.equal(a.asked.length, 0); assert.deepEqual(info(x.root).extra, ["TDW Sky"]); assert.equal(info(x.root).checked, true);
  await run(x.root, { releases: [x.r0, x.r1, r2] }, { tap: 1 }); assert.equal(read(x.root, "TDW Sky"), own); assert.ok(!state(x.root).scripts.includes("TDW Sky"));
  const r3 = release(103); a = await run(x.root, { releases: [x.r0, x.r1, r3] }); assert.ok(isWhole(x.root, r3), a[0].message); assert.equal(read(x.root, "TDW Sky"), own); fs.rmSync(x.root, { recursive: true });
});
test("D1: damaged or missing record: published copies are recognised from the releases' lists; others are said to be unconfirmed, never unmodified", async () => {
  for (const text of ["{ not", null]) for (const changed of [false, true]) {
    const { root, all } = await twoUp(); if (text === null) fs.rmSync(JOURNAL(root)); else fs.writeFileSync(JOURNAL(root), text); if (changed) edit(root, "TDW Perf");
    const was = all4(root), a = await run(root, { releases: all }, { confirm: "cancel" });
    if (!changed) assert.equal(a.asked.length, 0, a[0].message);
    else { assert.equal(a.asked[0].title, "Scripts Not Confirmed"); assert.match(a.asked[0].message, /couldn't be confirmed as published copies.*may have been modified/s); assert.match(a.asked[0].message, /TDW Perf/); assert.doesNotMatch(a.asked[0].message, /TDW Runway/); assert.deepEqual(all4(root), was); }
    fs.rmSync(root, { recursive: true });
  }
});
test("D1: the installed release's list can't be read: refused as before, without a question; a list missing with the record damaged: unconfirmed", async () => {
  let x = await twoUp(); edit(x.root, "TDW Perf"); delete x.r1.files["release.json"]; let was = all4(x.root), a = await run(x.root, { releases: x.all });
  assert.equal(a.asked.length, 0); assert.match(a[0].message, /Couldn't check/); assert.deepEqual(all4(x.root), was); fs.rmSync(x.root, { recursive: true });
  // #101's list unreadable, but not the release just before; the record damaged: nothing says what #101's scripts are
  x = await twoUp(); fs.writeFileSync(JOURNAL(x.root), "{"); delete x.r1.files["release.json"]; was = all4(x.root); a = await run(x.root, { releases: [...x.all, release(103)] }, { confirm: "cancel" });
  assert.equal(a.asked[0].title, "Scripts Not Confirmed"); for (const n of NAMES) assert.ok(a.asked[0].message.includes(n)); assert.deepEqual(all4(x.root), was); fs.rmSync(x.root, { recursive: true });
});
test("D1: a file that changes while the question is open, or while downloading: nothing replaced, nothing saved over", async () => {
  for (const how of ["the asked one", "another one", "a new file", "deleted"]) {
    const { root, all } = await twoUp(); edit(root, "TDW Perf"); let was;
    const rel = how === "a new file" ? [...all, release(103, { scripts: SKY })] : all;
    const a = await run(root, { releases: rel }, { confirm: () => { if (how === "deleted") fs.rmSync(path.join(root, "TDW Runway.js")); else if (how === "a new file") fs.writeFileSync(path.join(root, "TDW Sky.js"), "// new\n"); else edit(root, how === "another one" ? "TDW Runway" : "TDW Perf", "// later\n"); was = all4(root); return 0; } });
    assert.equal(a[0].title, "Update failed", how); assert.match(a[0].message, /changed (in the meantime|while)/); assert.deepEqual(all4(root), was, how); fs.rmSync(root, { recursive: true });
  }
  const { root, all } = await twoUp(); let on = false, was = null;                      // no question; edited during the downloads
  const a = await run(root, { releases: all }, { afterWrite: (p) => { if (/staging/.test(p) && !on) { on = true; edit(root, "TDW Perf"); was = all4(root); } } }); assert.match(a[0].message, /TDW Perf changed/); assert.deepEqual(all4(root), was); fs.rmSync(root, { recursive: true });
});
test("D1: another device takes over while the question is open: this run stops, nothing changed", async () => {
  const { root, all } = await twoUp(); edit(root, "TDW Perf"); const was = all4(root);
  const a = await run(root, { releases: all }, { confirm: () => { fs.writeFileSync(lockFile(root), JSON.stringify({ started: new Date().toISOString(), beat: new Date().toISOString(), id: "ipad" })); return 0; } });
  assert.match(a[0].message, /Another device took over/); assert.deepEqual(all4(root), was); fs.rmSync(root, { recursive: true });
});
test("D1: confirmed, then cut short: the next run finishes without asking again; an edit made in between is asked about first", async () => {
  for (const [stage, later] of [[true, false], [true, true], [false, false], [false, true]]) {
    const { root, r0, r2, all } = await twoUp(); edit(root, "TDW Perf"); const was = dirText(PREV(root)); let n = 0;
    await run(root, { releases: all }, { failWrite: (p) => isScript(root)(p) && ++n > 1 }); assert.equal(state(root).phase, "installing"); if (!stage) fs.rmSync(path.join(U(root), "staging"), { recursive: true });
    if (later) edit(root, "Airport Directory", "// later\n"); const s = all4(root), why = `copies ${stage}, edited ${later}`;
    if (later) { const a = await run(root, { down: true }, { confirm: "cancel" }); assert.equal(a.asked.length, 1, why); assert.match(a.asked[0].message, /Airport Directory/); assert.doesNotMatch(a.asked[0].message, /TDW Perf/); assert.equal(a[0].title, "Update cancelled"); assert.deepEqual(all4(root), s, why); }
    const a = await run(root, { down: true }); assert.equal(a.asked.length, later ? 1 : 0, why); assert.ok(isWhole(root, stage ? r2 : r0), `${why}: ${a[0].message}`); assert.deepEqual(dirText(PREV(root)), was, why);
    await run(root, { releases: all }); assert.ok(isWhole(root, r2));
    const at = (d) => ({ ...d, "info.json": { ...JSON.parse(d["info.json"]), saved: "" } }); assert.deepEqual(at(dirText(PREV(root))), at(was), why); fs.rmSync(root, { recursive: true });   // (the same set can be saved again, with a new time)
  }
});
test("S4-F06, D3: a kept script is never saved, put back or changed: edited after the update, undo leaves the edit", async () => {
  const root = tmp(), r1 = release(101), r2 = release(102, { scripts: SKY }), r3 = release(103); await run(root, { releases: [r1] }); await run(root, { releases: [r1, r2] }); await run(root, { releases: [r1] });
  await run(root, { releases: [r1, r3] }); assert.ok(!info(root).files["TDW Sky"]); edit(root, "TDW Sky"); const sky = read(root, "TDW Sky");
  const a = await run(root, { releases: [r1, r3] }, { tap: 1 }); assert.equal(a.asked.length, 0); assert.equal(a[1].title, "Last update undone"); assert.equal(read(root, "TDW Sky"), sky); assert.deepEqual(state(root).retained, ["TDW Sky"]);
  const b = await run(root, { releases: [r1, r3] }); assert.ok(isWhole(root, r3), b[0].message); assert.match(b[0].message, /No longer in the release: TDW Sky/); fs.rmSync(root, { recursive: true });
});
test("D1: an interrupted undo is finished without asking; a copy changed in between is asked about first", async () => {
  for (const later of [false, true]) {
    const { root, r1, all } = await twoUp(); await run(root, { releases: all }); let n = 0, on = false;
    await run(root, { releases: all }, { get tap() { on = true; return 1; }, failWrite: (p) => on && isScript(root)(p) && ++n > 1 }); assert.equal(state(root).phase, "undoing");
    if (later) { edit(root, "Airport Directory"); const was = all4(root), c = await run(root, { down: true }, { confirm: "cancel" }); assert.match(c.asked[0].message, /Airport Directory/); assert.equal(c.asked[0].message.split("\n\n")[1], "Airport Directory"); assert.match(c[0].message, /undo is still unfinished/); assert.deepEqual(all4(root), was); }
    const a = await run(root, { down: true }); assert.equal(a.asked.length, later ? 1 : 0); assert.ok(isWhole(root, r1, NAMES.slice(0, 3)), a[0].message); fs.rmSync(root, { recursive: true });
  }
});
test("D1: a normal run, start to finish, over several releases: never a question", async () => {
  const root = tmp(), rs = [97, 98, 99, 100, 101].map((n) => release(n)); let q = 0;
  for (let i = 1; i <= 5; i++) q += (await run(root, { releases: rs.slice(0, i) })).asked.length; q += (await run(root, { releases: rs }, { tap: 1 })).asked.length; q += (await run(root, { releases: rs })).asked.length;
  assert.equal(q, 0); assert.ok(isWhole(root, rs[4])); fs.rmSync(root, { recursive: true });
});
test("D1: a skipped release and a damaged record: the installed copies are looked up in older lists, down to the saved version", async () => {
  const { root, r0, r1 } = await twoUp(), r2 = release(102), r3 = release(103); fs.writeFileSync(JOURNAL(root), "{");
  let a = await run(root, { releases: [r0, r1, r2, r3] }); assert.equal(a.asked.length, 0, a[0].message); assert.ok(isWhole(root, r3)); fs.rmSync(root, { recursive: true });
});
test("D1: a script cut off while it was written isn't taken for a change of yours", async () => {
  const { root, r2, all } = await twoUp(); let n = 0;
  await run(root, { releases: all }, { failWrite: (p) => { if (!isScript(root)(p) || ++n < 2) return false; if (n === 2) fs.writeFileSync(p, r2.files[`scripts/${path.basename(p)}`].slice(0, 200)); return true; } });
  const a = await run(root, { releases: all }); assert.equal(a.asked.length, 0); assert.ok(isWhole(root, r2)); fs.rmSync(root, { recursive: true });
});
test("D1: undo asks before it replaces a script changed since the update; cancelled: nothing changed", async () => {
  // Changed while the first alert is open: the update has just checked everything
  for (const go of [false, true]) {
    const { root, r1, all } = await twoUp(); await run(root, { releases: all }); let was;
    const a = await run(root, { releases: all }, { get tap() { edit(root, "TDW Perf"); was = all4(root); return 1; }, confirm: go ? undefined : "cancel" });
    assert.equal(a.asked.length, 1); assert.equal(a.asked[0].cancel, "Cancel Undo"); assert.match(a.asked[0].message, /TDW Perf/);
    if (go) { assert.equal(a[1].title, "Last update undone"); assert.ok(isWhole(root, r1, NAMES.slice(0, 3))); } else { assert.equal(a[1].title, "Undo cancelled"); assert.deepEqual(all4(root), was); }
    fs.rmSync(root, { recursive: true });
  }
});
test("D1: closed at every file step of an update or an undo, the script then written really cut off: finished without a question", async () => {
  // (The older tests above put "// half" there: that isn't the start of the new script, so it is asked about, like an edit)
  for (const undo of [false, true]) for (let k = 1; ; k++) {
    const { root, r1, r2, all } = await twoUp(); if (undo) await run(root, { releases: all });
    let n = 0, on = !undo; const step = () => on && ++n >= k, next = undo ? r1 : r2;
    await run(root, { releases: all }, { get tap() { on = true; return undo ? 1 : 0; }, failWrite: (p) => { if (!step()) return false; if (n === k && isScript(root)(p)) fs.writeFileSync(p, next.files[`scripts/${path.basename(p)}`].slice(0, 300)); return true; }, failMove: step, failRemove: step });
    const died = n >= k; fs.rmSync(path.join(U(root), "lock.json"), { force: true });
    for (let i = 0; i < 2; i++) { const a = await run(root, { releases: all }); assert.equal(a.asked.length, 0, `${undo ? "undo" : "update"}, step ${k}: ${a.asked[0] && a.asked[0].message}`); }
    assert.ok(isWhole(root, r2), `step ${k}`); fs.rmSync(root, { recursive: true }); if (!died) { assert.ok(k > (undo ? 5 : 20), `${k} steps`); break; }
  }
});
