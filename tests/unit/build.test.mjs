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
  fs.writeFileSync(path.join(root, "scripts", "A.js"), text);
  fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ version: "2026-12-10 #102", scripts: ["A"] }));
  const r = JSON.parse(B.releaseJson(root));
  assert.deepEqual(r, { format: "tdw-release-1", version: "2026-12-10 #102", scripts: ["A"],
    files: { A: { path: "scripts/A.js", bytes: Buffer.byteLength(text), sha256: crypto.createHash("sha256").update(text).digest("hex") } } });
  assert.equal(B.releaseTag("2026-12-10 #102"), "scripts-2026-12-10-102");
  fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ version: "next", scripts: ["A"] }));
  assert.throws(() => B.releaseJson(root));                                   // not a release version
  fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ version: "2026-12-10 #102", scripts: ["A", "Missing"] }));
  assert.throws(() => B.releaseJson(root));                                   // a listed script that isn't there
  fs.rmSync(root, { recursive: true });
});
