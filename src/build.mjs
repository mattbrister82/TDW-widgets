#!/usr/bin/env node
// Builds the TDW widgets from src/ into scripts/. Run from the repository root:
//   node src/build.mjs           write scripts/
//   node src/build.mjs --check   change nothing; fail if any script differs from what src/ builds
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
// generated. Top-level names declared twice with const/let/class fail the build.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const SRC = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SRC);
const OUT = path.join(ROOT, "scripts");

// Generated scripts and their templates
export const WIDGETS = {
  "TDW Runway": "widgets/runway.js",
  "TDW TAF": "widgets/taf.js",
  "TDW Large": "widgets/large.js",
  "TDW Perf": "widgets/perf.js",
  "TDW Route": "widgets/route.js",
  "TDW NOTAM": "widgets/notam.js",
};
export const GENERATED_LINE = (tpl) =>
  `// Generated from src/${tpl} by src/build.mjs. Edit the files in src/, then run: node src/build.mjs\n`;

const DIRECTIVE = /^\/\/@(include|drop) (\{.*\})[ \t]*$/;

function read(rel) {
  const p = path.join(SRC, rel);
  if (!fs.existsSync(p)) throw new Error(`missing source: src/${rel}`);
  return fs.readFileSync(p, "utf8");
}

// Removes a top-level function or const (and the comment lines just above it), as build_notam.py did
function strip(src, name) {
  const lines = src.split("\n");
  const start = new RegExp(`^(async )?function ${name}\\(|^const ${name} = `);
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
  if (to === undefined) return text.slice(i);
  const j = text.indexOf(to, i);
  if (j < 0) throw new Error(`${where}: "to" text not found: ${to}`);
  return text.slice(i, j);
}

// Expands a template; drops are collected for the finished script
function expand(rel, drops, stack = []) {
  if (stack.includes(rel)) throw new Error(`include loop: ${[...stack, rel].join(" -> ")}`);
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
      if (!part.includes(a)) throw new Error(`src/${rel}: replace text not found in ${opt.file}: ${a}`);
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

export function build(name) {
  const tpl = WIDGETS[name];
  const drops = [];
  let code = expand(tpl, drops);
  for (const f of drops) {
    const re = new RegExp(`\\nfunction ${f}\\(\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, "g");
    if (!re.test(code)) throw new Error(`${name}: drop ${f}: not found`);
    code = code.replace(re, "\n");
  }
  if (/^\/\/@/m.test(code)) throw new Error(`${name}: a directive was left unexpanded`);
  const dup = duplicates(code);
  if (dup.length) throw new Error(`${name}: declared more than once: ${dup.join(", ")}`);
  return GENERATED_LINE(tpl) + code;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const check = process.argv.includes("--check");
  let bad = 0;
  for (const name of Object.keys(WIDGETS)) {
    let code;
    try { code = build(name); } catch (e) { console.error(`✗ ${e.message}`); bad++; continue; }
    const file = path.join(OUT, `${name}.js`);
    const cur = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    if (check) {
      if (cur !== code) { console.error(`✗ scripts/${name}.js differs from what src/ builds (edit src/ and run node src/build.mjs)`); bad++; }
      else console.log(`✓ ${name}`);
    } else if (cur !== code) { fs.writeFileSync(file, code); console.log(`wrote scripts/${name}.js (${code.split("\n").length} lines)`); }
    else console.log(`unchanged scripts/${name}.js`);
  }
  if (bad) process.exit(1);
}
