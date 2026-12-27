#!/usr/bin/env node
// Builds the TDW widgets from src/ into scripts/. Run from the repository root:
//   node src/build.mjs           write scripts/
//   node src/build.mjs --check   change nothing; fail if any script differs from what src/ builds,
//                                or release.json doesn't match the scripts and manifest.json
//
// release.json (written by the build, checked by --check): the version from manifest.json and, for
// every script Update TDW Widgets installs, its size in bytes and SHA-256. The updater installs a
// release only when every downloaded script matches it (docs/DEVELOPMENT.md, "Releases").
//
// Each widget has a template in src/widgets/. A template is plain JavaScript plus directive lines:
//   //@include {"file": "core/airport.js"}
//       the whole file (itself expanded first), in place of the directive line and its line break
//   //@include {"file": "widgets/taf.js", "from": "<text>", "to": "<text>"}
//       part of another file (expanded first): from the first "from" up to (not including) the
//       next "to" after it
//   options: "strip": ["name", ...]  remove these top-level functions/consts and the comment
//                                     lines just above each (as TDW NOTAM needs)
//            "replace": [["old", "new"], ...]  first occurrence of each, after stripping
//   //@drop {"function": "widgetSize"}
//       remove that zero-argument top-level function everywhere in the finished script
// The output is deterministic (no dates or random values) and starts with one line saying it was
// generated.
//
// The build stops with an error, and writes nothing for that widget, when a transformation can't
// be done exactly: a missing source file or include loop; a "from" text found zero or more than
// one time; a "to" text not found after it; a "replace" text not found exactly once; a "strip" or
// "drop" name not found exactly once; a directive left over; a top-level name declared twice
// (function, const, let, var or class); or a generated script that doesn't parse as JavaScript.
// The parse check compiles each script as the body of an async function, the way Scriptable runs
// it (top-level await allowed), with Node's engine (V8). Scriptable runs JavaScriptCore, which can
// differ on very new syntax, so a phone check is still the final word. It checks syntax only:
// a name used but never defined is found by the snapshot tests (tests/run.mjs), not here.
// --check also builds every widget twice (the output must be identical).
//
// Nothing is written unless everything checks out: every script is built and checked in memory,
// WIDGETS is compared with manifest.json (every built script is released, or listed in NOT_RELEASED
// with a reason), and release.json is worked out from the new scripts; only then are the scripts
// and release.json written. A broken template leaves scripts/ and release.json as they were.

import fs from "fs";
import path from "path";
import vm from "vm";
import crypto from "crypto";
import { fileURLToPath } from "url";

// TDW_BUILD_SRC, TDW_BUILD_ROOT: another source folder and repository root (the build's own tests only)
const SRC = process.env.TDW_BUILD_SRC || path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.TDW_BUILD_ROOT || path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// Generated scripts and their templates
export const WIDGETS = {
  "TDW Runway": "widgets/runway.js",
  "TDW TAF": "widgets/taf.js",
  "TDW Large": "widgets/large.js",
  "TDW Perf": "widgets/perf.js",
  "TDW Route": "widgets/route.js",
  "TDW NOTAM": "widgets/notam.js",
  "Airport Directory": "widgets/directory.js",
  "Update TDW Widgets": "widgets/updater.js",
  "TDW Ranch": "widgets/ranch.js",
};
// Built but deliberately not installed by Update TDW Widgets: name -> reason. Every other name in
// WIDGETS must be in manifest.json's scripts, and every name there must be in WIDGETS, so a script
// can't drop out of a release (or be released without being built) by accident.
export const NOT_RELEASED = {};
export function checkRegistries(scripts, widgets = WIDGETS, notReleased = NOT_RELEASED) {
  const errs = [];
  const listed = new Set(Array.isArray(scripts) ? scripts : []);
  for (const n of Object.keys(widgets)) {
    if (listed.has(n) && n in notReleased) errs.push(`${n} is in manifest.json and in NOT_RELEASED (src/build.mjs): pick one`);
    else if (!listed.has(n) && !(n in notReleased)) errs.push(`${n} is built (WIDGETS in src/build.mjs) but not in manifest.json's scripts, and not listed in NOT_RELEASED`);
  }
  for (const n of listed) if (!(n in widgets)) errs.push(`manifest.json lists ${n}, which isn't in WIDGETS (src/build.mjs)`);
  for (const n of Object.keys(notReleased)) if (!(n in widgets)) errs.push(`NOT_RELEASED lists ${n}, which isn't in WIDGETS`);
  if (errs.length) throw new Error(errs.join("; "));
}
export const GENERATED_LINE = (tpl) =>
  `// Generated from src/${tpl} by src/build.mjs. Edit the files in src/, then run: node src/build.mjs\n`;

const DIRECTIVE = /^\/\/@(include|drop) (\{.*\})[ \t]*$/;

// How many times text occurs in s (non-overlapping)
const count = (s, t) => (t ? s.split(t).length - 1 : 0);

function read(rel) {
  const p = path.join(SRC, rel);
  if (!fs.existsSync(p)) throw new Error(`missing source: src/${rel}`);
  return fs.readFileSync(p, "utf8");
}

// Removes a top-level function or const (and the comment lines just above it), as build_notam.py did
function strip(src, name) {
  const lines = src.split("\n");
  const start = new RegExp(`^(async )?function ${name}\\(|^const ${name} = `);
  const n = lines.filter((l) => start.test(l)).length;
  if (n > 1) throw new Error(`strip: ${name} found ${n} times`);
  for (let i = 0; i < lines.length; i++) {
    if (!start.test(lines[i])) continue;
    const l = lines[i];
    let j = i;
    if (!(l.trimEnd().endsWith(";") && (l.match(/\{/g) || []).length === (l.match(/\}/g) || []).length)) {
      j = i + 1;
      while (j < lines.length && !/^\}(\)\(\))?;?\s*$/.test(lines[j])) j++;
      if (j >= lines.length) throw new Error(`strip ${name}: no end found`);
    }
    let k = i;
    while (k > 0 && lines[k - 1].startsWith("//")) k--;
    lines.splice(k, j + 1 - k);
    return lines.join("\n");
  }
  throw new Error(`strip: ${name} not found`);
}

function slice(text, from, to, where) {
  const i = text.indexOf(from);
  if (i < 0) throw new Error(`${where}: "from" text not found: ${from}`);
  const n = count(text, from);
  if (n > 1) throw new Error(`${where}: "from" text found ${n} times (must be once): ${from}`);
  if (to === undefined) return text.slice(i);
  const j = text.indexOf(to, i);
  if (j < 0) throw new Error(`${where}: "to" text not found: ${to}`);
  return text.slice(i, j);
}

// Expands a template; drops are collected for the finished script
let EXPANDED = null;   // the source files that went into the script being built
function expand(rel, drops, stack = []) {
  if (stack.includes(rel)) throw new Error(`include loop: ${[...stack, rel].join(" -> ")}`);
  if (EXPANDED) EXPANDED.add(rel);
  const text = read(rel);
  let out = "";
  let pos = 0;
  const re = /^.*$/gm;
  for (let m; (m = re.exec(text)); ) {
    if (m[0] === "" && m.index === text.length) break;
    const d = m[0].match(DIRECTIVE);
    const lineEnd = m.index + m[0].length;
    if (!d) { if (re.lastIndex === m.index) re.lastIndex++; continue; }
    let opt;
    try { opt = JSON.parse(d[2]); } catch (e) { throw new Error(`src/${rel}: unreadable directive: ${m[0]}`); }
    out += text.slice(pos, m.index);
    pos = text[lineEnd] === "\n" ? lineEnd + 1 : lineEnd;          // the directive's line break goes too
    re.lastIndex = pos;
    if (d[1] === "drop") { drops.push(opt.function); continue; }
    let part = expand(opt.file, drops, [...stack, rel]);
    if (opt.from !== undefined) part = slice(part, opt.from, opt.to, `src/${rel} including ${opt.file}`);
    for (const n of opt.strip || []) part = strip(part, n);
    for (const [a, b] of opt.replace || []) {
      const n = count(part, a);
      if (n !== 1) throw new Error(`src/${rel}: replace text found ${n} times in ${opt.file} (must be once): ${a}`);
      part = part.replace(a, () => b);
    }
    out += part;
  }
  return out + text.slice(pos);
}

// Top-level names declared more than once (const/let/class twice is an error in JavaScript; a
// function declared twice silently keeps the last one, so that is refused too)
function duplicates(code) {
  const seen = new Map(), dup = [];
  const re = /^(?:async\s+)?(?:function\s*\*?\s*([A-Za-z_$][\w$]*)|(?:const|let|var|class)\s+([A-Za-z_$][\w$]*))/gm;
  for (let m; (m = re.exec(code)); ) {
    const n = m[1] || m[2];
    if (seen.has(n)) dup.push(n); else seen.set(n, true);
  }
  return [...new Set(dup)];
}

// One source file with its includes expanded (for the unit tests, which load core files directly)
export function expandFile(rel) {
  const drops = [];
  const code = expand(rel, drops);
  if (drops.length) throw new Error(`${rel}: //@drop is only for widget templates`);
  return code;
}

// Shared code a script never uses is left out of it (owner, 13 Dec 2026): a top-level function,
// const or one-line let declared in src/core/ (and not in the widget's own files that went into
// this script) whose name appears nowhere else in the script.
// Repeated, so code used only by removed code goes too. The comment lines just above it go with it,
// but never a section heading ("// ----------"). Only blocks whose end is certain are removed: one
// line ending in ";" (a trailing comment allowed), or a block opened at the end of its first line
// and closed by the next line that starts at column 0 ("}", "]", "})", "})()", each with or without
// ";"); a one-line function. Anything else stays. Widget files' own unused code is not removed here: it's deleted in src/.
// The result is then checked like any script (duplicates, syntax) and by the snapshot tests.
// Only declarations whose removal can't skip code that runs (review, 13 Dec 2026: "const boot =
// initialize()" would have dropped the call): a function declaration; a const/let set to a function
// (arrow or function expression), a plain literal, or an object/array literal with no call or "new"
// anywhere in it. Anything else (a call, an IIFE, "new ...") is never removed.
const DECL = /^(?:async )?function (\w+)\(|^(?:const|let) (\w+) = /;
const namesIn = (rels) => {
  const out = new Set();
  for (const rel of rels) for (const l of read(rel).split("\n")) { const m = l.match(DECL); if (m) out.add(m[1] || m[2]); }
  return out;
};
// The names a script may lose: declared in a core file that went into it, and in none of its own
// widget files
function sharedOnly(files) {
  const own = namesIn([...files].filter((f) => !f.startsWith("core/")));
  return new Set([...namesIn([...files].filter((f) => f.startsWith("core/")))].filter((n) => !own.has(n)));
}
function blockEnd(lines, i) {
  const l = lines[i].replace(/;\s+\/\/.*$/, ";");                            // trailing comment
  const balanced = (l.match(/[{([]/g) || []).length === (l.match(/[})\]]/g) || []).length;
  if (balanced && (l.trimEnd().endsWith(";") || /^(async )?function .*\}\s*$/.test(l))) return i;   // one line
  if (/^let /.test(l) || !/[{[(]\s*$/.test(l)) return -1;                     // not a plain block: left alone
  for (let j = i + 1; j < lines.length; j++) {
    if (/^\S/.test(lines[j])) return /^(\}|\]|\}\)|\}\)\(\));?\s*$/.test(lines[j]) ? j : -1;   // the first line back at column 0
  }
  return -1;
}
// Text that can't run (review of #138, finding 6), taken out before the checks below: the contents of
// plain strings ("..." and '...'), a comment after code (" // ...", only when the quotes before it are
// balanced, so "a // b" inside a string is never taken for one), and a Scriptable color made from
// literals (new Color("#FFD9A8") or new Color("#FFFFFF", 0.22)) or a named one (Color.white()): no code
// of ours runs, nothing changes
function inertText(init) {
  return init.split("\n").map((l) => {
    const c = l.search(/\s\/\/\s/);
    if (c >= 0) { const before = l.slice(0, c); if ([/"/g, /'/g, /`/g].every((q) => ((before.match(q) || []).length % 2) === 0)) l = before; }
    return l;
  }).join("\n")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""').replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/\bnew Color\(\s*""\s*(?:,\s*-?\d+(?:\.\d+)?\s*)?\)/g, "0").replace(/\bColor\.(?:white|black|clear)\(\)/g, "0");
}
function noSideEffects(lines, i, j) {
  const first = lines[i];
  if (/^(?:async )?function \w+\(/.test(first)) return true;
  const m = first.match(/^(?:const|let) \w+ = (.*)$/);
  if (!m) return false;
  const init = inertText([m[1], ...lines.slice(i + 1, j + 1)].join("\n").replace(/;\s+\/\/.*$/gm, ";")).trim();
  // An arrow function: not run here (an arrow can't be invoked without wrapping it in parentheses,
  // which the pattern doesn't match)
  if (/^(?:async\s*)?(?:\([^()]*\)|\w+)\s*=>/.test(init)) return true;
  // Another variable's value, read (let BACKUP_TAF_STATION = BACKUP_STATION;): nothing runs
  if (/^[A-Za-z_$][\w$]*;?$/.test(init) && !/^(?:await|yield|this|arguments)$/.test(init.replace(/;$/, ""))) return true;
  // A function expression: only when nothing follows its closing brace (review of #124, Dec 2026:
  // "function () { ... }();" runs it, and had been removed)
  if (/^(?:async\s+)?function\b/.test(init)) return /\}\s*;?$/.test(init);
  // A literal (number, string, boolean, null, regex) or an object/array literal: no call, no "new",
  // no template expression anywhere in it
  if (/[(]|\bnew\b|\$\{/.test(init)) return false;
  // ...and no assignment, increment, delete, await or yield inside it (review of #125, Dec 2026:
  // "const ignored = [state.enabled = true];" sets state.enabled, and had been removed). "=>", "==",
  // "!=", "<=" and ">=" aren't assignments; an "=" inside a string makes it kept too (the safe side).
  if (/=/.test(init.replace(/=>|[=!]==?|[<>]=/g, "")) || /\+\+|--|\b(?:delete|await|yield)\b/.test(init)) return false;
  return /^(?:-?\d|["'`]|true\b|false\b|null\b|\/|\{|\[)/.test(init);
}
export function pruneUnused(code, shared) {
  const removed = [];
  for (let again = true; again; ) {
    again = false;
    const lines = code.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(DECL), n = m && (m[1] || m[2]);
      if (!n || !shared.has(n)) continue;
      // Used anywhere else? Comment lines don't count (a name only mentioned in a comment is unused), nor
      // does a property of the same name (p.addLine is Path's own method, never the shared addLine);
      // a spread (...NAME) is a use
      const re = new RegExp(`(?<![\\w$])(?<!(?:^|[^.])\\.)${n.replace(/\$/g, "\\$")}\\b`, "g");
      if (lines.filter((l) => !/^\s*\/\//.test(l)).reduce((a, l) => a + (l.match(re) || []).length, 0) !== 1) continue;
      const j = blockEnd(lines, i);
      if (j < 0 || !noSideEffects(lines, i, j)) continue;
      let k = i;
      while (k > 0 && lines[k - 1].startsWith("//") && !lines[k - 1].startsWith("// ----------")) k--;
      lines.splice(k, j + 1 - k);
      code = lines.join("\n");
      removed.push(n);
      again = true;
      break;
    }
  }
  return { code, removed };
}

// Syntax check: the script compiled (not run) as the body of an async function, as Scriptable runs it
export function parseError(code) {
  try { new vm.Script(`(async function () {\n${code}\n})`, { filename: "widget.js" }); return null; }
  catch (e) {
    const at = /widget\.js:(\d+)/.exec(String(e.stack || ""));
    return `${e.message}${at ? ` (line ${Number(at[1]) - 1})` : ""}`;
  }
}

export function build(name) {
  const tpl = WIDGETS[name];
  if (!tpl) throw new Error(`no widget named ${name}`);
  return buildTemplate(tpl, name);
}

export function buildTemplate(tpl, name = tpl) {
  const drops = [];
  EXPANDED = new Set();
  let code;
  try { code = expand(tpl, drops); } finally { var files = EXPANDED; EXPANDED = null; }
  for (const f of drops) {
    const re = new RegExp(`\\nfunction ${f}\\(\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, "g");
    const n = (code.match(re) || []).length;
    if (n !== 1) throw new Error(`${name}: drop ${f}: found ${n} times (must be once)`);
    code = code.replace(re, "\n");
  }
  if (/^\/\/@/m.test(code)) throw new Error(`${name}: a directive was left unexpanded`);
  code = pruneUnused(code, sharedOnly(files)).code;
  const dup = duplicates(code);
  if (dup.length) throw new Error(`${name}: declared more than once: ${dup.join(", ")}`);
  const out = GENERATED_LINE(tpl) + code;
  const err = parseError(out);
  if (err) throw new Error(`${name}: the generated script isn't valid JavaScript: ${err}`);
  return out;
}

// release.json for the scripts in dir (default scripts/) and manifest.json: deterministic text.
// texts (optional): { name: script text } used instead of the files (the build's new scripts, before
// any is written)
export const SCRIPT_NAME = /^(TDW [A-Za-z0-9][A-Za-z0-9 -]{0,40}|Airport Directory|Update TDW Widgets)$/;
export function releaseJson(root = ROOT, texts = null) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  if (!/^\d{4}-\d{2}-\d{2} #\d+$/.test(String(manifest.version))) throw new Error(`manifest.json: version "${manifest.version}" isn't "YYYY-MM-DD #N"`);
  // The names Update TDW Widgets accepts (NAME_OK in src/widgets/updater.js): TDW's own, each once
  // (iCloud folders ignore case), and it must be there itself
  if (!Array.isArray(manifest.scripts) || !manifest.scripts.includes("Update TDW Widgets")) throw new Error("manifest.json: scripts must include Update TDW Widgets");
  const seen = new Set();
  for (const name of manifest.scripts) {
    if (typeof name !== "string" || !SCRIPT_NAME.test(name)) throw new Error(`manifest.json: script name ${JSON.stringify(name)} isn't one Update TDW Widgets installs ("TDW ...", "Airport Directory", "Update TDW Widgets")`);
    if (seen.has(name.toLowerCase())) throw new Error(`manifest.json: ${name} listed twice`);
    seen.add(name.toLowerCase());
  }
  // removed (optional): scripts of earlier releases left out on purpose. Without it, Update TDW Widgets
  // refuses a release that leaves out an installed script (UPDATE-001). A name stays in it for good: a
  // device can skip releases.
  if (manifest.removed !== undefined) {
    const names = new Set();
    if (!Array.isArray(manifest.removed)) throw new Error("manifest.json: removed must be a list");
    for (const name of manifest.removed) {
      if (typeof name !== "string" || !SCRIPT_NAME.test(name) || name === "Update TDW Widgets") throw new Error(`manifest.json: removed has ${JSON.stringify(name)}, not a script that can be removed`);
      if (names.has(name.toLowerCase())) throw new Error(`manifest.json: ${name} removed twice`);
      if (seen.has(name.toLowerCase())) throw new Error(`manifest.json: ${name} is both in scripts and in removed`);
      names.add(name.toLowerCase());
    }
  }
  const files = {};
  for (const name of manifest.scripts) {
    const p = path.join(root, "scripts", `${name}.js`);
    let buf;
    if (texts && Object.prototype.hasOwnProperty.call(texts, name)) buf = Buffer.from(texts[name], "utf8");
    else if (!fs.existsSync(p)) throw new Error(`manifest.json lists ${name}, but scripts/${name}.js is missing`);
    else buf = fs.readFileSync(p);
    files[name] = { path: `scripts/${name}.js`, bytes: buf.length, sha256: crypto.createHash("sha256").update(buf).digest("hex") };
  }
  return JSON.stringify({ format: "tdw-release-1", version: manifest.version, scripts: manifest.scripts, ...(manifest.removed ? { removed: manifest.removed } : {}), files }, null, 2) + "\n";
}
// Every script ever released (from the 66 releases #102 to #167, checked 27 Dec 2026). Each must be in
// manifest.json's scripts, or in its removed list for good (policy D4: devices can skip releases). A new
// script is added here when it is first released; a name never comes out.
export const EVER_RELEASED = ["TDW Runway", "TDW TAF", "TDW Large", "TDW Perf", "TDW Route", "TDW NOTAM", "TDW Ranch", "Airport Directory", "Update TDW Widgets"];
// The same against the release.json already here, before it is overwritten (S4-F07, review of #200: a name
// taken out of EVER_RELEASED and manifest.json together went unnoticed). before: its text, or null
export function checkKept(before, after) {
  let old; try { old = JSON.parse(before); } catch (e) { return; }              // none, or a merge conflict: the pinned test still holds
  const names = (m) => [...(m && Array.isArray(m.scripts) ? m.scripts : []), ...(m && Array.isArray(m.removed) ? m.removed : [])], now = names(JSON.parse(after));
  const lost = names(old).filter((n) => !now.includes(n));
  if (lost.length) throw new Error(`release.json already names ${lost.join(", ")}: keep ${lost.length === 1 ? "it" : "them"} in manifest.json's scripts, or in "removed" (never released? restore release.json from main first)`);
}
export function checkHistory(manifest, ever = EVER_RELEASED) {
  const removed = manifest.removed || [], errs = [];
  for (const n of ever) if (!manifest.scripts.includes(n) && !removed.includes(n)) errs.push(`${n} was released before: keep it in manifest.json's scripts, or name it in "removed"`);
  for (const n of [...manifest.scripts, ...removed]) if (!ever.includes(n)) errs.push(`${n} isn't in EVER_RELEASED (src/build.mjs): add it there`);
  if (errs.length) throw new Error(errs.join("; "));
}
// "2026-12-09 #101" -> "scripts-2026-12-09-101": the tag the release workflow puts on that commit
export const releaseTag = (version) => `scripts-${String(version).replace(" #", "-")}`;

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const check = process.argv.includes("--check");
  const OUT = path.join(ROOT, "scripts");
  let bad = 0;
  // 1. Every script built and checked in memory; nothing written yet
  const built = {};
  for (const name of Object.keys(WIDGETS)) {
    try { built[name] = build(name); } catch (e) { console.error(`✗ ${e.message}`); bad++; continue; }
    if (check && build(name) !== built[name]) { console.error(`✗ ${name}: two builds differ (the build isn't deterministic)`); bad++; }
  }
  // 2. The registries agree, and release.json worked out from the new scripts
  let rel;
  if (!bad) {
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
      checkRegistries(manifest.scripts);
      checkHistory(manifest);
      rel = releaseJson(ROOT, built);
      const was = path.join(ROOT, "release.json");
      if (fs.existsSync(was)) checkKept(fs.readFileSync(was, "utf8"), rel);
    } catch (e) { console.error(`✗ release: ${e.message}`); bad++; }
  }
  if (bad) {
    console.error(check ? "Check failed." : "Nothing written: scripts/ and release.json are as they were.");
    process.exit(1);
  }
  // 3. Compared (--check) or written: the scripts, then release.json last
  const rp = path.join(ROOT, "release.json");
  const cur = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);
  for (const [name, code] of Object.entries(built)) {
    const file = path.join(OUT, `${name}.js`);
    if (check) {
      if (cur(file) !== code) { console.error(`✗ scripts/${name}.js differs from what src/ builds (edit src/ and run node src/build.mjs)`); bad++; }
      else console.log(`✓ ${name}`);
    } else if (cur(file) !== code) { fs.writeFileSync(file, code); console.log(`wrote scripts/${name}.js (${code.split("\n").length} lines)`); }
    else console.log(`unchanged scripts/${name}.js`);
  }
  if (check) {
    if (cur(rp) !== rel) { console.error("✗ release.json doesn't match the scripts and manifest.json (run node src/build.mjs)"); bad++; }
    else console.log("✓ release.json");
  } else if (cur(rp) !== rel) { fs.writeFileSync(rp, rel); console.log("wrote release.json"); }
  else console.log("unchanged release.json");
  if (bad) process.exit(1);
}
