// The snapshot runner (tests/run.mjs) itself: a run that fails must fail the tests and must never
// become a snapshot, in compare or --update mode. Uses its own small cases and scripts in a temp folder.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const RUN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "run.mjs");
const SCRIPTS = {
  Good: `const w = new ListWidget(); w.addText("hello"); Script.setWidget(w); Script.complete();`,
  Crash: `throw new Error("boom");`,
  Exit: `process.exit(3);`,
  Garbage: `process.stdout.write("not a case record\\n"); process.exit(0);`,
  NoWidget: `Script.complete();`,
  Hang: `setInterval(() => {}, 1000); await new Promise(() => {});`,
  // Output much larger than a pipe's buffer, and a timer left pending: the record must arrive whole
  // and the harness must still exit (review, Dec 2026: output lost when exiting straight after write)
  Big: `const w = new ListWidget(); for (let i = 0; i < 4000; i++) w.addText("line " + i + " " + "x".repeat(40)); Script.setWidget(w); setTimeout(() => {}, 600000); Script.complete();`,
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-runner-"));
const dirs = { scripts: path.join(tmp, "scripts"), snaps: path.join(tmp, "snapshots") };
fs.mkdirSync(dirs.scripts); fs.mkdirSync(dirs.snaps);
for (const [n, code] of Object.entries(SCRIPTS)) fs.writeFileSync(path.join(dirs.scripts, `${n}.js`), code);
const cases = Object.keys(SCRIPTS).map((n) => ({ name: n.toLowerCase(), widget: n, family: "small", param: "", now: "2026-12-04T02:00:30Z" }));
cases.push({ name: "missing", widget: "NoSuchScript", family: "small", param: "", now: "2026-12-04T02:00:30Z" });
fs.writeFileSync(path.join(tmp, "cases.mjs"), `export const CASES = ${JSON.stringify(cases)};`);
const run = (...args) => spawnSync(process.execPath, [RUN, ...args], { encoding: "utf8",
  env: { ...process.env, TDW_TEST_CASES: path.join(tmp, "cases.mjs"), TDW_TEST_SCRIPTS: dirs.scripts,
    TDW_TEST_SNAPSHOTS: dirs.snaps, TDW_TEST_TIMEOUT_MS: "2000" } });
const snap = (n) => path.join(dirs.snaps, `${n}.txt`);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("a working case: no snapshot fails; --update saves it; then it matches", () => {
  assert.equal(run("good").status, 1);
  assert.equal(run("--update", "good").status, 0);
  assert.match(fs.readFileSync(snap("good"), "utf8"), /^case good: Good/);
  assert.equal(run("good").status, 0);
});

const failures = { crash: /widget script crashed/, exit: /harness exited with 3/, garbage: /isn't a complete case record/,
  nowidget: /set no widget/, hang: /timed out/, missing: /script not found/ };
for (const [name, why] of Object.entries(failures)) {
  test(`${name}: fails, and --update neither saves nor replaces a snapshot`, () => {
    const r = run(name);
    assert.equal(r.status, 1); assert.match(r.stdout, why);
    const u = run("--update", name);
    assert.equal(u.status, 1); assert.match(u.stdout, /snapshot not saved/);
    assert.equal(fs.existsSync(snap(name)), false);
    fs.writeFileSync(snap(name), "old snapshot\n");                // an existing snapshot stays as it was
    assert.equal(run("--update", name).status, 1);
    assert.equal(fs.readFileSync(snap(name), "utf8"), "old snapshot\n");
    fs.rmSync(snap(name));
  });
}

test("a filter that matches no case is an error", () => {
  const r = run("no-such-case");
  assert.equal(r.status, 1); assert.match(r.stderr, /No case name contains/);
});

test("a large record with a timer left pending arrives whole, and the harness still exits", () => {
  assert.equal(run("--update", "big").status, 0);
  const t = fs.readFileSync(snap("big"), "utf8");
  assert.match(t, /line 3999 x{40}/);
  assert.equal(run("big").status, 0);
});
