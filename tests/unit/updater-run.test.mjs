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
function release(n, { tamper = null, version = null, scripts = NAMES } = {}) {
  const v = `2026-12-${String(n % 28 + 1).padStart(2, "0")} #${n}`;
  const commit = sha(`commit ${n}`).slice(0, 40);
  const files = {};
  for (const s of scripts) files[`scripts/${s}.js`] = body(s, v);
  const rel = { format: "tdw-release-1", version: version || v, scripts, files: Object.fromEntries(scripts.map((s) =>
    [s, { path: `scripts/${s}.js`, bytes: Buffer.byteLength(files[`scripts/${s}.js`]), sha256: sha(files[`scripts/${s}.js`]) }])) };
  files["release.json"] = JSON.stringify(rel);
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
    writeString: (p, t) => { writes++; if (opts.failWrite && opts.failWrite(p, writes)) throw new Error("disk error"); fs.writeFileSync(p, t); },
    createDirectory: (p) => fs.mkdirSync(p, { recursive: true }), remove: (p) => fs.rmSync(p, { recursive: true, force: true }),
    move: (a, b) => fs.renameSync(a, b), listContents: (p) => fs.readdirSync(p),
    isFileStoredIniCloud: (p) => !!(opts.cloudOnly && opts.cloudOnly.has(p)), isFileDownloaded: (p) => !(opts.cloudOnly && opts.cloudOnly.has(p)),
    downloadFileFromiCloud: async (p) => { if (opts.cloudOnly && opts.cloudOnly.has(p)) throw new Error("offline"); },
  };
  const alerts = [];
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
        const r = (gh.releases || []).find((x) => x.commit === c);
        const f = p && decodeURIComponent(p);
        t = r && !(gh.missing || []).includes(f) ? r.files[f] : undefined;
      }
      this.response = { statusCode: t === undefined ? 404 : 200 };
      return t === undefined ? "Not Found" : t;
    } },
    Alert: class { constructor() { this.actions = []; } addAction(a) { this.actions.push(a); }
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
  assert.equal(a[0].title, "Update failed"); assert.match(a[0].message, /previous scripts were put back/);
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
  assert.equal(a[1].title, "Last update undone"); assert.match(a[1].message, /Back to 2026-12-18 #101 \(3 scripts restored, replacing 2026-12-19 #102\)/);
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
  assert.match(a[0].message, /Another update started less than 5 minutes ago/); assert.ok(installedAt(root, r1));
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
