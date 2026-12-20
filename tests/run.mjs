// Runs every case in tests/cases.mjs and compares each widget's output with its saved snapshot.
//   node tests/run.mjs                 compare with tests/snapshots/ (fails on any difference)
//   node tests/run.mjs --update        save the current output as the new snapshots
//   node tests/run.mjs --ref <git ref> run the scripts from that commit instead (e.g. main), to compare
//   node tests/run.mjs <name filter>   only cases whose name contains the text
// A snapshot difference is not automatically wrong: it shows exactly what changed, to be explained
// as intended or fixed.
// A run that fails is never a snapshot, with or without --update: the harness exiting with an error
// or being stopped after the time limit, output that isn't a complete case record, a widget script
// that crashed, or no widget set. Any of these, or a filter matching no case, ends with exit code 1.
// For the runner's own tests only: TDW_TEST_CASES (cases file), TDW_TEST_SCRIPTS (scripts folder),
// TDW_TEST_SNAPSHOTS (snapshots folder), TDW_TEST_TIMEOUT_MS (time limit per case, default 60 s).
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync, spawn } from "child_process";
import { fileURLToPath, pathToFileURL } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const ENV = process.env;
const { CASES } = await import(ENV.TDW_TEST_CASES ? pathToFileURL(ENV.TDW_TEST_CASES).href : "./cases.mjs");
const SNAP = ENV.TDW_TEST_SNAPSHOTS || path.join(HERE, "snapshots");
const TIMEOUT_MS = Number(ENV.TDW_TEST_TIMEOUT_MS) || 60000;
const argv = process.argv.slice(2);
const update = argv.includes("--update");
const ri = argv.indexOf("--ref"), ref = ri >= 0 ? argv[ri + 1] : null;
const filter = argv.filter((a, i) => !a.startsWith("--") && !(ri >= 0 && i === ri + 1))[0];

// Scripts to run: the working copy's scripts/, or those at a git ref (copied to a temp folder)
let dir = ENV.TDW_TEST_SCRIPTS || path.join(ROOT, "scripts");
if (ref) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-ref-"));
  for (const w of new Set(CASES.map((c) => c.widget)))
    fs.writeFileSync(path.join(dir, `${w}.js`), execFileSync("git", ["show", `${ref}:scripts/${w}.js`], { cwd: ROOT, maxBuffer: 1 << 26 }));
}

// { out } for a complete run, or { fail: why, detail } for any run that failed
const runOne = (c) => new Promise((resolve) => {
  const script = path.join(dir, `${c.widget}.js`);
  if (!fs.existsSync(script)) return resolve({ fail: `script not found: ${script}`, detail: "" });
  const p = spawn(process.execPath, [path.join(HERE, "harness", "run-one.mjs"), script, c.name],
    { env: { ...process.env, TZ: c.tz || "America/Chicago" } });   // run-one.mjs sets the same zone itself
  let out = "", err = "", timedOut = false;
  p.stdout.on("data", (d) => (out += d));
  p.stderr.on("data", (d) => (err += d));
  const kill = setTimeout(() => { timedOut = true; p.kill("SIGKILL"); }, TIMEOUT_MS);
  p.on("error", (e) => { clearTimeout(kill); resolve({ fail: `harness didn't start: ${e.message}`, detail: "" }); });
  p.on("close", (code, signal) => {
    clearTimeout(kill);
    const detail = `${err}${out}`.trim().split("\n").slice(0, 8).join("\n");
    if (timedOut) return resolve({ fail: `timed out after ${TIMEOUT_MS / 1000} s`, detail });
    if (code !== 0) return resolve({ fail: `harness exited with ${code ?? signal}`, detail });
    // A complete record: the case header first, the request list, nothing after the last line
    const lines = out.split("\n");
    if (!lines[0].startsWith(`case ${c.name}: `) || !lines.includes("requests:") || !out.endsWith("\n"))
      return resolve({ fail: "output isn't a complete case record", detail });
    const crash = lines.find((l) => l.startsWith("CRASH "));
    if (crash) return resolve({ fail: "the widget script crashed", detail: crash });
    // An in-app run (c.app, e.g. TDW Ranch setup) sets no widget; its alerts are the record
    if (!c.app && lines.includes("(no widget set)")) return resolve({ fail: "the script set no widget", detail: "" });
    resolve({ out });
  });
});

const list = CASES.filter((c) => !filter || c.name.includes(filter));
if (!list.length) {
  console.error(filter ? `No case name contains "${filter}".` : "No cases to run.");
  process.exit(1);
}
const results = new Array(list.length);
let next = 0;
await Promise.all(Array.from({ length: Math.min(4, os.cpus().length || 2) }, async () => {
  while (next < list.length) { const i = next++; results[i] = await runOne(list[i]); }
}));

fs.mkdirSync(SNAP, { recursive: true });
let changed = 0, failed = 0;
list.forEach((c, i) => {
  const file = path.join(SNAP, `${c.name}.txt`), r = results[i];
  if (r.fail) {
    failed++;
    console.log(`✗ ${c.name}: FAILED (${r.fail})${update ? " · snapshot not saved" : ""}`);
    if (r.detail) console.log(r.detail.split("\n").map((l) => `   ${l}`).join("\n"));
    return;
  }
  const got = r.out;
  const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  if (update) { if (old !== got) { fs.writeFileSync(file, got); console.log(`saved ${c.name}`); } return; }
  if (old === got) { console.log(`✓ ${c.name}`); return; }
  changed++;
  console.log(`✗ ${c.name}${old === null ? " (no snapshot yet)" : ""}`);
  if (old !== null) {
    const a = old.split("\n"), b = got.split("\n");
    let shown = 0;
    for (let k = 0; k < Math.max(a.length, b.length) && shown < 12; k++)
      if (a[k] !== b[k]) { console.log(`   line ${k + 1}\n     was: ${a[k] ?? "(none)"}\n     now: ${b[k] ?? "(none)"}`); shown++; }
  }
});
if (ref) fs.rmSync(dir, { recursive: true, force: true });
if (failed) console.log(`\n${failed} of ${list.length} cases FAILED to run${update ? " (their snapshots were not changed)" : ""}`);
if (!update) console.log(changed ? `\n${changed} of ${list.length} cases differ from their snapshots` : failed ? "" : `\nall ${list.length} cases match their snapshots`);
process.exit(changed || failed ? 1 : 0);
