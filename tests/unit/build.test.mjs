// The build (src/build.mjs): every transformation it can't do exactly stops it with a clear error,
// and the generated scripts must parse. Uses its own small source folder (TDW_BUILD_SRC).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-build-"));
const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.writeFileSync(path.join(tmp, rel), text); };
process.env.TDW_BUILD_SRC = tmp;
const B = await import("../../src/build.mjs");
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const tpl = (name, text) => { put(`widgets/${name}.js`, text); return `widgets/${name}.js`; };

put("core/a.js", "// A\nfunction a() { return 1; }\nconst A1 = 1;\n// marker X\nconst A2 = 2;\n");
put("core/twice.js", "// M\nconst T1 = 1;\n// M\nconst T2 = 2;\n");
put("core/loop1.js", '//@include {"file": "core/loop2.js"}\n');
put("core/loop2.js", '//@include {"file": "core/loop1.js"}\n');

test("a template with a whole include and a slice builds and parses", () => {
  const out = B.buildTemplate(tpl("ok", '//@include {"file": "core/a.js", "from": "function a()", "to": "// marker X"}\nawait Promise.resolve(a());\n'));
  assert.match(out, /^\/\/ Generated from src\/widgets\/ok\.js/);
  assert.match(out, /function a\(\)/); assert.doesNotMatch(out, /A2/);
  assert.equal(B.parseError(out), null);     // top-level await is allowed, as in Scriptable
});
test("the same sources always build the same script", () => {
  const t = tpl("det", '//@include {"file": "core/a.js"}\n');
  assert.equal(B.buildTemplate(t), B.buildTemplate(t));
});

const fails = {
  "missing source file": ['//@include {"file": "core/none.js"}\n', /missing source: src\/core\/none\.js/],
  "include loop": ['//@include {"file": "core/loop1.js"}\n', /include loop/],
  "unreadable directive": ['//@include {file: core/a.js}\n', /unreadable directive/],
  "from text not found": ['//@include {"file": "core/a.js", "from": "nope", "to": "x"}\n', /"from" text not found/],
  "from text found twice": ['//@include {"file": "core/twice.js", "from": "// M", "to": "zzz"}\n', /"from" text found 2 times/],
  "to text not found": ['//@include {"file": "core/a.js", "from": "// A", "to": "nope"}\n', /"to" text not found/],
  "replace text not found": ['//@include {"file": "core/a.js", "replace": [["nope", "x"]]}\n', /replace text found 0 times/],
  "replace text found twice": ['//@include {"file": "core/twice.js", "replace": [["// M", "x"]]}\n', /replace text found 2 times/],
  "strip name not found": ['//@include {"file": "core/a.js", "strip": ["nope"]}\n', /strip: nope not found/],
  "drop not found": ['//@drop {"function": "nope"}\nconst x = 1;\n', /drop nope: found 0 times/],
  "a name declared twice": ['//@include {"file": "core/a.js"}\nfunction a() { return 2; }\n', /declared more than once: a/],
  "invalid JavaScript": ['//@include {"file": "core/a.js"}\nconst broken = {;\n', /isn't valid JavaScript/],
};
for (const [what, [text, why]] of Object.entries(fails)) {
  test(`fails clearly: ${what}`, () => {
    assert.throws(() => B.buildTemplate(tpl(what.replace(/\W+/g, "-"), text)), why);
  });
}
test("parseError reports the line of a syntax error in the script", () => {
  assert.match(B.parseError("const a = 1;\nconst b = ;\n"), /line 2/);
});

test("release.json: every listed script with its UTF-8 size and SHA-256; the tag name from the version", async () => {
  const crypto = await import("crypto");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-rel-"));
  fs.mkdirSync(path.join(root, "scripts"));
  const text = "// Ñandú ✈︎\n" + "x".repeat(600) + "\nScript.complete();\n";
  fs.writeFileSync(path.join(root, "scripts", "TDW A.js"), text);
  fs.writeFileSync(path.join(root, "scripts", "Update TDW Widgets.js"), text);
  fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ version: "2026-12-10 #102", scripts: ["TDW A", "Update TDW Widgets"] }));
  const r = JSON.parse(B.releaseJson(root));
  const f = { bytes: Buffer.byteLength(text), sha256: crypto.createHash("sha256").update(text).digest("hex") };
  assert.deepEqual(r, { format: "tdw-release-1", version: "2026-12-10 #102", scripts: ["TDW A", "Update TDW Widgets"],
    files: { "TDW A": { path: "scripts/TDW A.js", ...f }, "Update TDW Widgets": { path: "scripts/Update TDW Widgets.js", ...f } } });
  assert.equal(B.releaseTag("2026-12-10 #102"), "scripts-2026-12-10-102");
  fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ version: "next", scripts: ["TDW A", "Update TDW Widgets"] }));
  assert.throws(() => B.releaseJson(root));                                   // not a release version
  fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ version: "2026-12-10 #102", scripts: ["TDW A", "TDW Missing", "Update TDW Widgets"] }));
  assert.throws(() => B.releaseJson(root));                                   // a listed script that isn't there
  for (const scripts of [["A"], ["TDW A", "Update TDW Widgets", "tdw a"], ["TDW A", "TDW ../x", "Update TDW Widgets"], ["Daily Shots", "Update TDW Widgets"], ["TDW A"]]) {
    fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ version: "2026-12-10 #102", scripts }));
    assert.throws(() => B.releaseJson(root), /isn't one Update TDW Widgets installs|listed twice|must include Update TDW Widgets/, JSON.stringify(scripts));
  }
  // The build's rule and the updater's are the same expression
  const upd = fs.readFileSync(new URL("../../src/widgets/updater.js", import.meta.url), "utf8").match(/const NAME_OK = (\/.+\/);/)[1];
  assert.equal(upd, String(B.SCRIPT_NAME));
  fs.rmSync(root, { recursive: true });
});

test("UPDATE-001: manifest.json's removed list goes into release.json, checked; without one release.json is as before", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-rem-")), text = "x".repeat(600);
  fs.mkdirSync(path.join(root, "scripts")); for (const n of ["TDW A", "Update TDW Widgets"]) fs.writeFileSync(path.join(root, "scripts", `${n}.js`), text);
  const rel = (o) => { fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ version: "2026-12-10 #102", scripts: ["TDW A", "Update TDW Widgets"], ...o })); return JSON.parse(B.releaseJson(root)); };
  assert.deepEqual(rel({ removed: ["TDW Old"] }).removed, ["TDW Old"]); assert.equal("removed" in rel({}), false);
  for (const removed of ["TDW Old", null, ["TDW A"], ["tdw a"], ["Update TDW Widgets"], ["Daily Shots"], [5], ["TDW Old", "TDW OLD"]]) assert.throws(() => rel({ removed }), /removed/, JSON.stringify(removed));
  fs.rmSync(root, { recursive: true });
});

test("D4: a script ever released stays in manifest.json, listed or removed; the real one does", () => {
  const ever = ["TDW A", "TDW Old", "Update TDW Widgets"], ok = (m) => B.checkHistory(m, ever);
  ok({ scripts: ever }); ok({ scripts: ["TDW A", "Update TDW Widgets"], removed: ["TDW Old"] });
  assert.throws(() => ok({ scripts: ["TDW A", "Update TDW Widgets"] }), /TDW Old was released before/);
  assert.throws(() => ok({ scripts: [...ever, "TDW New"] }), /TDW New isn't in EVER_RELEASED/); assert.throws(() => ok({ scripts: ever, removed: ["TDW Typo"] }), /TDW Typo isn't in EVER_RELEASED/);
  B.checkHistory(JSON.parse(fs.readFileSync(new URL("../../manifest.json", import.meta.url), "utf8")));
});

// The build as a whole (node src/build.mjs) in a throwaway source folder and repository root
// (review, Dec 2026): nothing written unless every script and release.json check out, and WIDGETS
// and manifest.json must agree
test("whole build: a broken template writes nothing; a script left out of manifest.json is refused", async () => {
  const { spawnSync } = await import("child_process");
  const BUILD = new URL("../../src/build.mjs", import.meta.url).pathname;
  const src = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-wsrc-")), root = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-wroot-"));
  const names = Object.keys(B.WIDGETS).filter((n) => !(n in B.NOT_RELEASED));   // the released ones
  const putT = (name, body) => { const f = path.join(src, B.WIDGETS[name]); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  for (const n of Object.keys(B.WIDGETS)) putT(n, `const NAME = ${JSON.stringify(n)};\nScript.complete();\n`);
  fs.mkdirSync(path.join(root, "scripts"));
  const manifest = (scripts) => fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ version: "2026-12-12 #111", scripts }));
  manifest(names);
  const run = (...a) => spawnSync(process.execPath, [BUILD, ...a], { encoding: "utf8", env: { ...process.env, TDW_BUILD_SRC: src, TDW_BUILD_ROOT: root } });
  assert.equal(run().status, 0);
  assert.equal(run("--check").status, 0);
  const snapshot = () => Object.fromEntries([...fs.readdirSync(path.join(root, "scripts")).map((f) => [f, fs.readFileSync(path.join(root, "scripts", f), "utf8")]),
    ["release.json", fs.readFileSync(path.join(root, "release.json"), "utf8")]]);
  const before = snapshot();
  // A valid Runway edit and a broken Route include: Runway isn't rewritten, release.json unchanged
  putT("TDW Runway", "const NAME = \"TDW Runway\"; // edited\nScript.complete();\n");
  putT("TDW Route", '//@include {"file": "core/none.js"}\nScript.complete();\n');
  const r = run();
  assert.equal(r.status, 1); assert.match(r.stderr, /missing source: src\/core\/none\.js/); assert.match(r.stderr, /Nothing written/);
  assert.deepEqual(snapshot(), before);
  // Route fixed: both written, release.json with them
  putT("TDW Route", "const NAME = \"TDW Route\";\nScript.complete();\n");
  assert.equal(run().status, 0);
  assert.match(fs.readFileSync(path.join(root, "scripts", "TDW Runway.js"), "utf8"), /\/\/ edited/);
  assert.equal(run("--check").status, 0);
  // TDW TAF removed from manifest.json: build and --check both refuse, nothing written
  const before2 = snapshot();
  manifest(names.filter((n) => n !== "TDW TAF"));
  for (const a of [[], ["--check"]]) {
    const x = run(...a);
    assert.equal(x.status, 1, a.join(" ")); assert.match(x.stderr, /TDW TAF is built .* but not in manifest\.json's scripts/);
  }
  assert.deepEqual(snapshot(), before2);
  // A name in manifest.json that isn't built: refused
  manifest([...names, "TDW Sky"]);
  assert.match(run("--check").stderr, /manifest\.json lists TDW Sky, which isn't in WIDGETS/);
  fs.rmSync(src, { recursive: true }); fs.rmSync(root, { recursive: true });
});
test("registries: an intentional exclusion is listed once, with its reason", () => {
  const W = { "TDW A": "a.js", "TDW B": "b.js", "Update TDW Widgets": "u.js" };
  assert.doesNotThrow(() => B.checkRegistries(["TDW A", "Update TDW Widgets"], W, { "TDW B": "not ready" }));
  assert.throws(() => B.checkRegistries(["TDW A", "TDW B", "Update TDW Widgets"], W, { "TDW B": "not ready" }), /pick one/);
  assert.throws(() => B.checkRegistries(["TDW A", "Update TDW Widgets"], W, {}), /TDW B is built/);
  assert.throws(() => B.checkRegistries(["TDW A", "TDW B", "Update TDW Widgets"], W, { "TDW C": "x" }), /NOT_RELEASED lists TDW C/);
  // The real list: each unreleased script is built and says why (TDW Ranch, Dec 2026: new, not yet released)
  for (const [n, why] of Object.entries(B.NOT_RELEASED)) { assert.ok(n in B.WIDGETS, n); assert.ok(String(why).trim().length > 10, n); }
});

test("shared code a script never uses is left out; used code, headings and odd shapes stay", () => {
  put("core/shared.js", [
    "// ---------- Shared ----------",
    "// used: kept",
    "function used() { return 0; }",
    "// never used: goes, with this comment",
    "async function unused() {",
    "  return helper();",
    "}",
    "// only called by the unreferenced function: goes with it",
    "function helper() { return 2; }",
    "const NOT_USED = 3;   // a trailing comment, with 'quotes'",
    "const BLOCK = (() => {",
    "  return 4;",
    "})();",
    "let ODD = 5;",
    "const TABLE = [",
    "  1, 2,",
    "  3];",
  ].join("\n") + "\n");
  const code = B.buildTemplate(tpl("prune", '//@include {"file": "core/shared.js"}\nused();\n'));
  for (const gone of ["unused", "helper", "NOT_USED", "ODD", "never used", "only called by"]) assert.ok(!code.includes(gone), `${gone} removed`);
  assert.ok(code.includes("const BLOCK = (() => {"), "an IIFE runs code: kept (review, 13 Dec 2026)");
  assert.ok(code.includes("function used()") && code.includes("// used: kept"), "used code stays, with its comment");
  assert.ok(code.includes("// ---------- Shared ----------"), "a section heading stays");
  assert.ok(code.includes("const TABLE = ["), "a block whose end isn't plain stays");
  // Review (13 Dec 2026): a declaration whose initializer runs code (a call, an IIFE, "new") is never
  // removed, even unused; functions and plain literals are
  put("core/effects.js", ["const boot = initialize();", "const ONCE = (() => {", "  return 1;", "})();", "const OBJ = new Thing();",
    "const TPL = `a ${f()}`;", "const PLAIN = { a: 1, b: [2, 3] };", "const FN = (x) => x + 1;", "let N = 5;", ""].join("\n"));
  const fx = B.buildTemplate(tpl("prune3", '//@include {"file": "core/effects.js"}\n'));
  for (const kept of ["const boot = initialize();", "const ONCE = (() => {", "const OBJ = new Thing();", "const TPL ="]) assert.ok(fx.includes(kept), `${kept} kept`);
  for (const gone of ["PLAIN", "FN", "let N"]) assert.ok(!fx.includes(gone), `${gone} removed`);
  // Review of #124 (Dec 2026): an immediately invoked function expression is kept, and still runs
  put("core/invoked.js", ["const boot = function () { globalThis.RAN = (globalThis.RAN || 0) + 1; }();",
    "const boot2 = function () {", "  globalThis.RAN = (globalThis.RAN || 0) + 10;", "}();", "const FX = function () { return 1; };", ""].join("\n"));
  const inv = B.buildTemplate(tpl("prune4", '//@include {"file": "core/invoked.js"}\n'));
  assert.ok(inv.includes("const boot = function ()") && inv.includes("const boot2 = function ()"), "invoked function expressions kept");
  assert.ok(!inv.includes("const FX"), "a function expression that isn't invoked still goes");
  const ran = {}; new Function("globalThis", inv)(ran);
  assert.equal(ran.RAN, 11, "both initializers ran");
  // Review of #125 (Dec 2026): an assignment inside an array or object literal is kept, and runs
  put("core/assign.js", ["const ignored = [state.enabled = true];", "const IG2 = { a: (state.n = 3) };", "const IG3 = { n: state.k++ };",
    "const SAFE = { a: 1, b: [2, -3], c: null };", ""].join("\n"));
  const asg = B.buildTemplate(tpl("prune5", '//@include {"file": "core/assign.js"}\n'));
  for (const kept of ["const ignored = [state.enabled = true];", "const IG2", "const IG3"]) assert.ok(asg.includes(kept), `${kept} kept`);
  assert.ok(!asg.includes("const SAFE"), "a plain literal still goes");
  const st = { k: 0 }; new Function("state", asg)(st);
  assert.equal(st.enabled, true, "the assignment ran"); assert.equal(st.k, 1);
  // Review of #138 (finding 6): a name only mentioned in comments, or only as another object's
  // property (p.addLine), is unused; a spread or a template use is a use. Colors made from literals,
  // a named color, a string holding "(" and another variable's value are inert; a call hidden behind
  // " // " inside a string is never taken for a comment
  put("core/refs.js", [
    "// CMT_ONLY: said here, used nowhere",
    "const CMT_ONLY = 1;",
    "function addLine(w) { return w; }",
    "const SPREAD = [1, 2];",
    "const IN_TPL = 3;",
    "const TINT = new Color(\"#FFFFFF\", 0.22);",
    "const TINT2 = new Color(\"#FFD9A8\");",
    "const WH = Color.white();",
    "const TXT = { rate: \"service busy (rate limit)\" };",
    "const ROWS = [",
    "  { re: /TS/, code: \"TS\" },   // thunderstorm (incl. VCTS)",
    "];",
    "let ALIAS = SOMETHING;",
    "const SNEAKY = { a: \" // \", b: run() };",
    "const MADE = new Color(pick());",
    "",
  ].join("\n"));
  const rf = B.buildTemplate(tpl("prune6", '//@include {"file": "core/refs.js"}\np.addLine(1); use([...SPREAD]); use(`${IN_TPL}`);\n'));
  for (const gone of ["CMT_ONLY", "function addLine", "TINT", "TINT2", "const WH", "const TXT", "const ROWS", "let ALIAS"]) assert.ok(!rf.includes(gone), `${gone} removed`);
  for (const kept of ["const SPREAD", "const IN_TPL", "const SNEAKY", "const MADE"]) assert.ok(rf.includes(kept), `${kept} kept`);
  // Unused code in a widget's own files is never removed by the build (it's deleted in src/)
  put("widgets/own/part.js", "function MINE2() {}\n");
  const own = B.buildTemplate(tpl("prune2", '//@include {"file": "widgets/own/part.js"}\n'));
  assert.ok(own.includes("function MINE2() {}"), "a widget's own unused code is deleted in src/, not by the build");
});

// S4-F07 (review of #200): a name taken out of EVER_RELEASED and manifest.json together went unnoticed
test("S4-F07: the nine released scripts, written out here too, are in EVER_RELEASED and in manifest.json (or removed)", () => {
  // A script released later is added here as well; none is ever taken out
  const ever = ["TDW Runway", "TDW TAF", "TDW Large", "TDW Perf", "TDW Route", "TDW NOTAM", "TDW Ranch", "Airport Directory", "Update TDW Widgets"];
  const m = JSON.parse(fs.readFileSync(new URL("../../manifest.json", import.meta.url), "utf8")), r = JSON.parse(fs.readFileSync(new URL("../../release.json", import.meta.url), "utf8"));
  for (const n of ever) { assert.ok(B.EVER_RELEASED.includes(n), n); for (const l of [m, r]) assert.ok([...l.scripts, ...(l.removed || [])].includes(n), n); }
});
test("S4-F07: the build refuses to drop a name that the release.json already here has", () => {
  const j = (scripts, removed) => JSON.stringify({ scripts, ...(removed ? { removed } : {}) }), was = j(["TDW A", "TDW B"], ["TDW Old"]);
  B.checkKept(was, was); B.checkKept(was, j(["TDW A", "TDW New"], ["TDW Old", "TDW B"])); B.checkKept(null, was);
  assert.throws(() => B.checkKept(was, j(["TDW A"], ["TDW Old"])), /already names TDW B/); assert.throws(() => B.checkKept(was, j(["TDW A", "TDW B"])), /already names TDW Old/);
});
