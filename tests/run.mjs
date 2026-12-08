// Runs every case in tests/cases.mjs and compares each widget's output with its saved snapshot.
//   node tests/run.mjs                 compare with tests/snapshots/ (fails on any difference)
//   node tests/run.mjs --update        save the current output as the new snapshots
//   node tests/run.mjs --ref <git ref> run the scripts from that commit instead (e.g. main), to compare
//   node tests/run.mjs <name filter>   only cases whose name contains the text
// A snapshot difference is not automatically wrong: it shows exactly what changed, to be explained
// as intended or fixed.
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync, spawn } from "child_process";
import { fileURLToPath } from "url";
import { CASES } from "./cases.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const SNAP = path.join(HERE, "snapshots");
const argv = process.argv.slice(2);
const update = argv.includes("--update");
const ri = argv.indexOf("--ref"), ref = ri >= 0 ? argv[ri + 1] : null;
const filter = argv.filter((a, i) => !a.startsWith("--") && !(ri >= 0 && i === ri + 1))[0];

// Scripts to run: the working copy's scripts/, or those at a git ref (copied to a temp folder)
let dir = path.join(ROOT, "scripts");
if (ref) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-ref-"));
  for (const w of new Set(CASES.map((c) => c.widget)))
    fs.writeFileSync(path.join(dir, `${w}.js`), execFileSync("git", ["show", `${ref}:scripts/${w}.js`], { cwd: ROOT, maxBuffer: 1 << 26 }));
}

const runOne = (c) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(HERE, "harness", "run-one.mjs"), path.join(dir, `${c.widget}.js`), c.name],
    { env: { ...process.env, TZ: "UTC" } });
  let out = "", err = "";
  p.stdout.on("data", (d) => (out += d));
  p.stderr.on("data", (d) => (err += d));
  const kill = setTimeout(() => p.kill(), 60000);
  p.on("close", (code) => { clearTimeout(kill); resolve(code === 0 ? out : `HARNESS FAILED (${code})\n${err}${out}`); });
});

const list = CASES.filter((c) => !filter || c.name.includes(filter));
const results = new Array(list.length);
let next = 0;
await Promise.all(Array.from({ length: Math.min(4, os.cpus().length || 2) }, async () => {
  while (next < list.length) { const i = next++; results[i] = await runOne(list[i]); }
}));

fs.mkdirSync(SNAP, { recursive: true });
let changed = 0;
list.forEach((c, i) => {
  const file = path.join(SNAP, `${c.name}.txt`), got = results[i];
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
if (!update) console.log(changed ? `\n${changed} of ${list.length} cases differ from their snapshots` : `\nall ${list.length} cases match their snapshots`);
process.exit(changed ? 1 : 0);
