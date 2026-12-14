// aviationweather.gov requests (src/core/net.js) and how the METAR/TAF loaders use the answers.
// The service answers "no data" with HTTP 204 and an empty body, and "too many requests" with 429
// (as the code's comments describe); every other failure must be told apart from "no data".
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore, fixedDate, DateFormatter, Color } from "./load-core.mjs";

const NOW = Date.UTC(2026, 11, 4, 18) / 1000;
let reply = null, seen = [];
class Request {
  constructor(url) { this.url = url; this.headers = {}; this.response = null; }
  async load() {
    seen.push(this);
    if (reply.throws) throw new Error(reply.throws);
    this.response = { statusCode: reply.status };
    return { toRawString: () => reply.body ?? "" };
  }
}
const C = loadCore([
  "core/airport.js",
  "widgets/taf/settings.js", "core/taf-colors.js",   // TDW TAF's settings and colors
  "core/weather-data.js", "core/weather.js",
], ["awcList", "loadTaf", "loadMetar", "ANSWERED", "WX_FAIL"], { Request, Date: fixedDate(NOW * 1000), DateFormatter, Color });
const plain = (o) => JSON.parse(JSON.stringify(o));
const ask = async (r) => { reply = r; seen = []; return plain(await C.awcList("https://aviationweather.gov/api/data/metar?ids=KAMA&format=json")); };

test("sends the User-Agent aviationweather.gov asks for", async () => {
  await ask({ status: 200, body: "[]" });
  assert.match(seen[0].headers["User-Agent"], /TDW-Widgets/);
});
test("204: an answer with nothing in it (an empty list), not a failure", async () => {
  assert.deepEqual(await ask({ status: 204, body: "" }), { list: [] });
});
test("429: rate limited", async () => { assert.deepEqual(await ask({ status: 429 }), { fail: "rate" }); });
test("500: a service error", async () => { assert.deepEqual(await ask({ status: 500 }), { fail: "http", status: 500 }); });
test("timeout and no connection are told apart", async () => {
  assert.deepEqual(await ask({ throws: "The request timed out." }), { fail: "timeout" });
  assert.deepEqual(await ask({ throws: "The Internet connection appears to be offline." }), { fail: "net" });
});
test("an empty or broken 200 answer is unreadable, never \"no data\"", async () => {
  assert.deepEqual(await ask({ status: 200, body: "" }), { fail: "bad" });
  assert.deepEqual(await ask({ status: 200, body: "{not json" }), { fail: "bad" });
  assert.deepEqual(await ask({ status: 200, body: "{\"a\":1}" }), { fail: "bad" });
});

test("METAR: only the station asked for counts; its newest recent report", async () => {
  reply = { status: 200, body: JSON.stringify([
    { icaoId: "KLBB", obsTime: NOW - 300 },
    { icaoId: "KAMA", obsTime: NOW - 3000 },
    { icaoId: "KAMA", obsTime: NOW - 600 },
    { icaoId: "KAMA", obsTime: NOW - 6 * 3600 },   // too old
  ]) };
  const m = plain(await C.loadMetar("KAMA"));
  assert.equal(m.icaoId, "KAMA"); assert.equal(m.obsTime, NOW - 600); assert.equal(m._source, "KAMA");
});
test("METAR: 204 = answered, nothing there; a failure is recorded with its reason", async () => {
  reply = { status: 204 };
  assert.equal(await C.loadMetar("KTDW"), null);
  assert.equal(C.ANSWERED["metar:KTDW"], true);
  reply = { status: 429 };
  assert.equal(await C.loadMetar("KXYZ"), null);
  assert.equal(C.ANSWERED["metar:KXYZ"], undefined); assert.equal(C.WX_FAIL["metar:KXYZ"], "rate");
});
test("TAF: another station's TAF in the answer is never used", async () => {
  reply = { status: 200, body: JSON.stringify([{ icaoId: "KLBB", validTimeFrom: NOW - 3600, validTimeTo: NOW + 20 * 3600,
    fcsts: [{ timeFrom: NOW - 3600, timeTo: NOW + 20 * 3600 }] }]) };
  assert.equal(await C.loadTaf("KAMA"), null);
});

test("an airport and its backup in one request; a failed one isn't reused for the backup", async () => {
  // Its own sandbox: a fresh per-run memory of requests (AWC_RUN)
  let n = 0, fail = false;
  class R {
    constructor(url) { this.url = url; this.headers = {}; this.response = null; }
    async load() {
      n++; this.seenUrl = this.url;
      if (fail) throw new Error("The request timed out.");
      this.response = { statusCode: 200 };
      const ids = new URL(this.url).searchParams.get("ids").split(",");
      return { toRawString: () => JSON.stringify(ids.map((id) => ({ icaoId: id, obsTime: NOW - 600, wspd: 5, wdir: 170, visib: "10+", clouds: [] }))) };
    }
  }
  const urls = [];
  class Logged extends R { async load() { urls.push(this.url); return super.load(); } }
  const load = () => loadCore(["core/airport.js", "widgets/taf/settings.js", "core/taf-colors.js", "core/weather-data.js", "core/weather.js"],
    ["loadMetar", "ANSWERED"], { Request: Logged, Date: fixedDate(NOW * 1000), DateFormatter, Color });
  // KTDW with backup KAMA (the default): one request for both, and the backup's report is its own
  const W = load();
  const own = await W.loadMetar("KTDW"), bk = await W.loadMetar("KAMA");
  assert.equal(n, 1);
  assert.match(urls[0], /ids=KTDW,KAMA&/);
  assert.equal(own.icaoId, "KTDW"); assert.equal(own._source, "KTDW");
  assert.equal(bk.icaoId, "KAMA"); assert.equal(bk._source, "KAMA");
  assert.ok(W.ANSWERED["metar:KAMA"]);
  // fresh: a separate request for the backup alone
  await W.loadMetar("KAMA", true);
  assert.equal(n, 2); assert.match(urls[1], /ids=KAMA&/);
  // The combined request failed: the backup gets its own request, never the failure
  n = 0; urls.length = 0; fail = true;
  const F = load();
  assert.equal(await F.loadMetar("KTDW"), null);
  fail = false;
  const b2 = await F.loadMetar("KAMA");
  assert.equal(n, 2); assert.match(urls[1], /ids=KAMA&/);
  assert.equal(b2 && b2.icaoId, "KAMA");
});

test("shared fresh reports: used only for the same kind and station, under 5 min old, never from the future", async () => {
  // One device: two widgets share Scriptable's folder (a stand-in FileManager on a Map)
  const files = new Map();
  const fm = { documentsDirectory: () => "/docs", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => files.has(p) || p === "/docs/TDW Shared Weather",
    createDirectory: () => {}, readString: (p) => files.get(p), writeString: (p, t) => files.set(p, t), remove: (p) => files.delete(p) };
  const FileManager = { local: () => fm, iCloud: () => { throw new Error("off"); } };
  let n = 0, t = NOW * 1000;
  class Rq {
    constructor(url) { this.url = url; this.headers = {}; this.response = null; }
    async load() {
      n++; this.response = { statusCode: 200 };
      const ids = new URL(this.url).searchParams.get("ids").split(",");
      return { toRawString: () => JSON.stringify(ids.map((id) => ({ icaoId: id, obsTime: NOW - 600, wspd: 5, wdir: 170, visib: "10+", clouds: [] }))) };
    }
  }
  const widget = () => loadCore(["core/airport.js", "widgets/taf/settings.js", "core/taf-colors.js", "core/weather-data.js", "core/weather.js"],
    ["loadMetar"], { Request: Rq, FileManager, Date: fixedDate(t), DateFormatter, Color });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  // The first widget downloads and saves; a second one a minute later uses the copy
  await widget().loadMetar("KTDW"); await flush();
  assert.equal(n, 1);
  assert.ok(files.has("/docs/TDW Shared Weather/metar-KTDW.json") && files.has("/docs/TDW Shared Weather/metar-KAMA.json"));
  t += 60000;
  const second = widget();
  const m = await second.loadMetar("KTDW"), b = await second.loadMetar("KAMA");
  assert.equal(n, 1, "no request: both from the shared copies");
  assert.equal(m.icaoId, "KTDW"); assert.equal(b.icaoId, "KAMA");
  // 6 minutes after the save: too old, downloaded again
  t += 5 * 60000;
  await widget().loadMetar("KTDW"); await flush();
  assert.equal(n, 2);
  // A copy holding another station's report, a copy from the future, or another kind: never used
  const put = (kind, id, obj) => files.set(`/docs/TDW Shared Weather/${kind}-${id}.json`, JSON.stringify(obj));
  put("metar", "KTDW", { v: 2, kind: "metar", id: "KTDW", t, list: [{ icaoId: "KAMA", obsTime: NOW - 600 }] });
  await widget().loadMetar("KTDW"); await flush();
  assert.equal(n, 3, "wrong station inside: downloaded");
  put("metar", "KTDW", { v: 2, kind: "metar", id: "KTDW", t: t + 120000, list: [] });
  await widget().loadMetar("KTDW"); await flush();
  assert.equal(n, 4, "saved in the future: downloaded");
  put("metar", "KTDW", { v: 1, kind: "taf", id: "KTDW", t, list: [] });
  await widget().loadMetar("KTDW"); await flush();
  assert.equal(n, 5, "another kind: downloaded");
});

// Review (13 Dec 2026): a slower request finishing late replaced a newer shared report with an older one
test("shared reports: an answer that finishes late never replaces a newer report", async () => {
  const files = new Map();
  const fm = { documentsDirectory: () => "/docs", joinPath: (a, b) => `${a}/${b}`, fileExists: (p) => files.has(p) || p === "/docs/TDW Shared Weather",
    createDirectory: () => {}, readString: (p) => files.get(p), writeString: (p, t) => files.set(p, t), remove: (p) => files.delete(p) };
  const FileManager = { local: () => fm, iCloud: () => { throw new Error("off"); } };
  // Each request waits until the test releases it with the reports it should answer
  const pending = [];
  class Rq {
    constructor(url) { this.url = url; this.headers = {}; this.response = null; }
    load() { return new Promise((res) => pending.push((reports) => { this.response = { statusCode: 200 }; res({ toRawString: () => JSON.stringify(reports) }); })); }
  }
  let t = NOW * 1000;
  const widget = () => loadCore(["core/airport.js", "widgets/taf/settings.js", "core/taf-colors.js", "core/weather-data.js", "core/weather.js"],
    ["loadMetar"], { Request: Rq, FileManager, Date: fixedDate(t), DateFormatter, Color });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const rep = (id, ageS) => ({ icaoId: id, obsTime: NOW - ageS, wspd: 5, wdir: 170, visib: "10+", clouds: [] });
  const saved = () => JSON.parse(files.get("/docs/TDW Shared Weather/metar-KTDW.json"));
  // Widget A asks first (slow); widget B asks 10 s later and answers first with a newer report
  const A = widget().loadMetar("KTDW"); await flush();
  t += 10000;
  const B = widget().loadMetar("KTDW"); await flush();
  assert.equal(pending.length, 2);
  pending[1]([rep("KTDW", 300), rep("KAMA", 300)]); await B; await flush();
  assert.equal(saved().list[0].obsTime, NOW - 300);
  // A's older report arrives late: the newer copy is kept
  pending[0]([rep("KTDW", 1500), rep("KAMA", 1500)]); await A; await flush();
  assert.equal(saved().list[0].obsTime, NOW - 300, "newer report kept");
  assert.equal(JSON.parse(files.get("/docs/TDW Shared Weather/metar-KAMA.json")).list[0].obsTime, NOW - 300);
  // Within 5 minutes another widget uses that copy: no request
  t += 60000;
  await widget().loadMetar("KTDW"); await flush();
  assert.equal(pending.length, 2, "copy under 5 min old used");
  // Later (copy expired): the same report from a later request replaces it, its age now from that request
  t += 6 * 60000;
  const C = widget().loadMetar("KTDW"); await flush();
  pending[2]([rep("KTDW", 300), rep("KAMA", 300)]); await C; await flush();
  assert.equal(saved().t, t);
  // A newer report replaces it
  t += 6 * 60000;
  const D = widget().loadMetar("KTDW"); await flush();
  pending[3]([rep("KTDW", 60), rep("KAMA", 60)]); await D; await flush();
  assert.equal(saved().list[0].obsTime, NOW - 60);
});
