// TDW NOTAM (Stage 6): the aviationweather.gov User-Agent on its airport-position lookup, and
// withTimeout clearing its timer when the step finishes first.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore } from "./load-core.mjs";

const W = "widgets/notam.js";
let seen = [], timers = [];
class Request {
  constructor(url) { this.url = url; this.headers = {}; }
  async loadJSON() { seen.push(this); return [{ icaoId: "KQQQ", lat: 35.1, lon: -101.2 }]; }
}
const Timer = { schedule(ms, rep, fn) { const t = { ms, fired: false, cleared: false, h: setTimeout(() => { t.fired = true; fn(); }, ms),
  invalidate() { t.cleared = true; clearTimeout(t.h); } }; timers.push(t); return t; } };
const FileManager = { local: () => ({ documentsDirectory: () => "/d", joinPath: (a, b) => `${a}/${b}`, fileExists: () => false }),
  iCloud: () => { throw new Error("off"); } };
const C = loadCore([
  { file: W, from: "// ---------- Airport (the widget's Parameter field) ----------", to: "// ---------- Colors ----------" },
  { file: W, from: "const withTimeout = (p, s) => {", to: "// Preferred code for an airport" },
  { file: W, from: "// ---------- Airport position (NOTAM widget) ----------", to: "// ---------- Source status ----------" },
], ["loadPosition", "withTimeout"], { Request, Timer, FileManager, args: { widgetParameter: "" }, config: {} });

test("airport position lookup sends the aviationweather.gov User-Agent", async () => {
  const p = await C.loadPosition("KQQQ");
  assert.equal(p.src, "FAA airport feed");
  assert.match(seen[0].headers["User-Agent"], /^TDW-Widgets\//);
});
test("withTimeout: a step that finishes first clears its timer; a slow one times out", async () => {
  timers = [];
  assert.equal(await C.withTimeout(Promise.resolve(7), 5), 7);
  assert.equal(timers[0].cleared, true);
  await assert.rejects(C.withTimeout(new Promise(() => {}), 0.01), /timeout/);
  assert.equal(timers[1].fired, true);
});
