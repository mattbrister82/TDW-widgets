// Runs one widget script in a stand-in for Scriptable and prints what it produced, as plain text.
//   node tests/harness/run-one.mjs <script.js> <case name>
// The stand-in records the widget (every text, its font and color, every stack and image) and every
// drawing call, instead of drawing. A fixed clock, the made-up weather in world.mjs and an empty
// folder for saved files make each run repeatable. Not tested this way: real layout, fonts, memory
// limits, iCloud, location services and real network timing.
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { pathToFileURL } from "url";
import { makeWorld } from "./world.mjs";
// TDW_TEST_CASES: another cases file (used only by the runner's own tests)
const { CASES } = await import(process.env.TDW_TEST_CASES ? pathToFileURL(process.env.TDW_TEST_CASES).href : "../cases.mjs");

const [, , scriptFile, caseName] = process.argv;
const C = CASES.find((c) => c.name === caseName);
if (!C) { console.error(`no case named ${caseName}`); process.exit(2); }

// ---------- Time zone: one zone for the whole run ----------
// The script's own local-time code (getHours, toDateString, "today" and midnight logic) and the
// DateFormatter stand-in below use the same zone: the case's (C.tz), America/Chicago by default, as on
// the owner's devices. (Review of #151, Dec 2026: the formatter was Central while local-time code ran
// in UTC, so day changes were tested at UTC midnight.) Set before any Date is made.
const TZ = C.tz || "America/Chicago";
process.env.TZ = TZ;

// ---------- Clock: starts at the case's time and runs at normal speed ----------
// C.gapMin: minutes the clock moves on between runs (see C.runs)
const RealDate = Date, t0 = RealDate.now(), base = RealDate.parse(C.now);
let skip = 0;
// C.fixedClock: the clock stands still during a run, for limits tested to the second
// C.speed: the clock, the timers and the waiting for answers all run this many times faster (a 24 s run in 3 s)
const SPEED = C.speed || 1;
const ran = () => (C.fixedClock ? 0 : (RealDate.now() - t0) * SPEED);
const alerts = [];   // alerts shown in an in-app run (C.app)
class FakeDate extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(base + skip + ran()); }
  static now() { return base + skip + ran(); }
}
globalThis.Date = FakeDate;

// ---------- Recording ----------
const log = [], requests = [], unanswered = [], drawings = [], trickling = new Set();
// Service rules (docs/DEVELOPMENT.md, "Service limits"): a run that breaks one gets a line in its
// output, so a snapshot can't match until it's fixed. Checked: aviationweather.gov and weather.gov
// requests carry the shared User-Agent (AWC_AGENT); at most 100 aviationweather.gov requests a run;
// Open-Meteo calls a run, weighed as Open-Meteo counts them, within its 600 a minute. (The Mesonet's
// 6-station limit is answered with HTTP 422 by the simulated service itself: world.mjs.)
const broken = new Set();
const svc = { awc: 0, om: 0 };
const omCalls = (url) => { const q = new URL(url).searchParams, n = (k) => String(q.get(k) || "").split(",").filter(Boolean).length;
  return (n("latitude") || 1) * Math.max(1, n("hourly") / 10) * Math.max(1, (Number(q.get("forecast_hours")) || 0) / 24 / 14); };
function checkRules(url, headers) {
  const host = new URL(url).host, ua = String((headers && (headers["User-Agent"] || headers["user-agent"])) || "");
  if ((host === "aviationweather.gov" || host === "api.weather.gov") && !/^TDW-Widgets\/\d/.test(ua))
    broken.add(`${host}: request without the shared User-Agent (AWC_AGENT)${ua ? `: "${ua}"` : ""}`);
  if (host === "aviationweather.gov" && ++svc.awc > 100) broken.add("aviationweather.gov: more than 100 requests in one run (limit about 100 a minute)");
  if (host === "api.open-meteo.com" && (svc.om += omCalls(url)) > 600) broken.add("api.open-meteo.com: more than 600 calls in one run (limit 600 a minute)");
}
const r2 = (v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v);
const colorText = (c) => (c && c.hex ? `${c.hex}${c.alpha !== undefined && c.alpha !== 1 ? `@${r2(c.alpha)}` : ""}` : c && c.gradient ? `gradient(${c.colors.map(colorText).join(",")})` : String(c));
const fontText = (f) => (f ? `${f.name} ${f.size}` : "");
class Element {
  constructor(kind, props = {}) { this.kind = kind; this.props = props; this.children = []; this.calls = []; }
  addStack() { return this.push(new Element("stack")); }
  addText(t) { return this.push(new Element("text", { text: String(t) })); }
  addDate(d) { return this.push(new Element("date", { date: d })); }
  addSpacer(n) { return this.push(new Element("spacer", { length: n })); }
  addImage(img) { return this.push(new Element("image", { image: img })); }
  push(e) { this.children.push(e); return e; }
}
// Any other method (layoutVertically, centerAlignContent, setPadding, presentLarge ...) is recorded
const recorder = (e) => new Proxy(e, {
  get(t, k) {
    if (k in t || typeof k === "symbol") { const v = t[k]; return typeof v === "function" ? (...a) => { const r = v.apply(t, a); return r instanceof Element ? recorder(r) : r; } : v; }
    if (k === "then") return undefined;
    return (...a) => { t.calls.push(`${String(k)}(${a.map((x) => JSON.stringify(r2(x))).join(",")})`); };
  },
  set(t, k, v) { t.props[k] = v; return true; },
});
function dump(e, depth = 0, out = []) {
  const pad = "  ".repeat(depth), p = e.props, extra = [];
  if (p.font) extra.push(fontText(p.font));
  if (p.textColor) extra.push(colorText(p.textColor));
  if (p.lineLimit) extra.push(`lines ${p.lineLimit}`);
  if (p.backgroundColor) extra.push(`bg ${colorText(p.backgroundColor)}`);
  if (p.backgroundGradient) extra.push(`bg ${colorText(p.backgroundGradient)}`);
  if (p.size) extra.push(`size ${r2(p.size.w)}x${r2(p.size.h)}`);
  if (p.imageSize) extra.push(`size ${r2(p.imageSize.w)}x${r2(p.imageSize.h)}`);
  if (p.url) extra.push(`url ${p.url}`);
  if (p.refreshAfterDate) extra.push(`refresh +${Math.round((p.refreshAfterDate - Date.now()) / 60000)} min`);
  if (e.calls.length) extra.push(e.calls.join(" "));
  const x = extra.length ? `  {${extra.join("; ")}}` : "";
  if (e.kind === "text") out.push(`${pad}"${p.text}"${x}`);
  else if (e.kind === "spacer") out.push(`${pad}<spacer${p.length !== undefined ? ` ${p.length}` : ""}>`);
  else if (e.kind === "date") out.push(`${pad}<date ${Math.round((Date.now() - p.date) / 60000)} min ago>${x}`);
  else if (e.kind === "image") out.push(`${pad}<image ${p.image && p.image.drawing !== undefined ? `drawing ${p.image.drawing}` : "?"}>${x}`);
  else out.push(`${pad}[${e.kind}]${x}`);
  for (const c of e.children) dump(c, depth + 1, out);
  return out;
}

// ---------- Scriptable globals ----------
class Color { constructor(hex, alpha = 1) { this.hex = String(hex).replace(/^#?/, "#").toUpperCase(); this.alpha = alpha; } }
for (const [n, h] of Object.entries({ white: "#FFFFFF", black: "#000000", red: "#FF0000", green: "#00FF00", blue: "#0000FF", gray: "#808080", orange: "#FFA500", yellow: "#FFFF00", clear: "#000000" }))
  Color[n] = () => new Color(h, n === "clear" ? 0 : 1);
Color.dynamic = (a) => a;
const font = (name) => (size) => ({ name, size });
const Font = new Proxy({}, { get: (t, k) => font(String(k)) });
class LinearGradient { constructor() { this.gradient = true; this.colors = []; this.locations = []; } }
class Point { constructor(x, y) { this.x = x; this.y = y; } }
// As Scriptable's: Size has width and height, Rect x, y, width, height (and min/max). w and h are
// kept for the snapshot records (review, Dec 2026: widths read by the scripts were undefined here)
class Size { constructor(w, h) { this.w = w; this.h = h; } get width() { return this.w; } get height() { return this.h; } }
class Rect {
  constructor(x, y, w, h) { this.x = x; this.y = y; this.w = w; this.h = h; }
  get width() { return this.w; } get height() { return this.h; }
  get minX() { return this.x; } get minY() { return this.y; } get maxX() { return this.x + this.w; } get maxY() { return this.y + this.h; }
  get size() { return new Size(this.w, this.h); } get origin() { return new Point(this.x, this.y); }
}
class Path { constructor() { this.ops = []; } move(p) { this.ops.push(["m", r2(p.x), r2(p.y)]); } addLine(p) { this.ops.push(["l", r2(p.x), r2(p.y)]); } closeSubpath() { this.ops.push(["c"]); } }
class DrawContext {
  constructor() { this.ops = []; this.texts = []; }
  getImage() {
    const s = JSON.stringify(this.ops);
    const id = `#${drawings.length + 1}: ${this.ops.length} calls, sha1 ${crypto.createHash("sha1").update(s).digest("hex").slice(0, 12)}`;
    drawings.push({ id, texts: this.texts });
    if (process.env.TDW_TEST_DRAWINGS) fs.writeFileSync(process.env.TDW_TEST_DRAWINGS, s);   // every drawing call of the last drawing (tests of where things are drawn)
    return { drawing: id };
  }
}
const ser = (a) => (a instanceof Path ? a.ops : a instanceof Color ? colorText(a) : a && typeof a === "object" && "x" in a ? [r2(a.x), r2(a.y), r2(a.w), r2(a.h)] : a && a.size !== undefined && a.name ? fontText(a) : r2(a));
const DC = new Proxy(DrawContext, { construct(T) {
  const dc = new T();
  return new Proxy(dc, {
    get(t, k) {
      if (k in t) return t[k];
      return (...a) => { t.ops.push([String(k), ...a.map(ser)]); if (/^drawText/.test(String(k))) t.texts.push(String(a[0])); };
    },
    set(t, k, v) { t.ops.push([`=${String(k)}`, ser(v)]); return true; },
  });
} });

// DateFormatter: the patterns the widgets use, in the case's time zone (America/Chicago by default)
class DateFormatter {
  set dateFormat(f) { this.f = f; } get dateFormat() { return this.f; }
  useShortTimeStyle() { this.f = "h:mm a"; } useNoDateStyle() {} useShortDateStyle() { this.f = "M/d/yy"; }
  string(d) {
    const part = (opts) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, ...opts }).formatToParts(d);
    const get = (opts, type) => (part(opts).find((x) => x.type === type) || {}).value;
    const map = {
      yyyy: () => get({ year: "numeric" }, "year"), yy: () => get({ year: "2-digit" }, "year"),
      MMM: () => get({ month: "short" }, "month"), M: () => get({ month: "numeric" }, "month"),
      d: () => get({ day: "numeric" }, "day"), EEE: () => get({ weekday: "short" }, "weekday"),
      h: () => get({ hour: "numeric", hour12: true }, "hour"), HH: () => get({ hour: "2-digit", hourCycle: "h23" }, "hour"),
      mm: () => get({ minute: "2-digit" }, "minute").padStart(2, "0"), a: () => get({ hour: "numeric", hour12: true }, "dayPeriod"),
      zzz: () => get({ timeZoneName: "short" }, "timeZoneName"),
    };
    return String(this.f || "h:mm a").replace(/yyyy|yy|MMM|M|d|EEE|HH|h|mm|a|zzz/g, (t) => map[t]());
  }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-test-"));
for (const [rel, text] of Object.entries(C.files || {})) { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
const fileManager = (root) => ({
  documentsDirectory: () => root, cacheDirectory: () => root, libraryDirectory: () => root,
  joinPath: (a, b) => path.join(a, b), fileExists: (p) => fs.existsSync(p), isDirectory: (p) => fs.existsSync(p) && fs.statSync(p).isDirectory(),
  readString: (p) => fs.readFileSync(p, "utf8"), writeString: (p, t) => fs.writeFileSync(p, t),
  createDirectory: (p) => fs.mkdirSync(p, { recursive: true }), remove: (p) => fs.rmSync(p, { recursive: true, force: true }),
  listContents: (p) => fs.readdirSync(p), modificationDate: (p) => new Date(fs.statSync(p).mtimeMs - t0 + base),
  // C.slowShards: the airport data's shard files ("Airport Data/gen-*/X.json") are in iCloud but not on
  // the device, and downloading them takes 30 s (iOS still fetching them on a slow connection)
  isFileStoredIniCloud: (p) => !!C.slowShards && /Airport Data\/gen-[^/]+\/[A-Z0-9]\.json$/.test(p),
  isFileDownloaded: (p) => !(C.slowShards && /Airport Data\/gen-[^/]+\/[A-Z0-9]\.json$/.test(p)),
  downloadFileFromiCloud: async () => { if (C.slowShards) await new Promise((r) => setTimeout(r, 30000)); },
});
let respond = makeWorld(base, C.world || {});
class Request {
  constructor(url) { this.url = url; this.method = "GET"; this.headers = {}; this.timeoutInterval = 60; this.response = null; }
  async _get() {
    requests.push(`${this.method} ${this.url}`);
    checkRules(this.url, this.headers);
    // C.slowHosts: { host: ms } answers from these hosts take this long (e.g. a slow Mesonet)
    const slow = C.slowHosts && Object.entries(C.slowHosts).find(([h]) => this.url.includes(`//${h}/`));
    // C.stuckUrls: [text]: a request whose URL contains one of these never answers (the widget's time runs out)
    const stuck = (C.stuckUrls || []).some((u) => this.url.includes(u));
    if (stuck && !C.timeouts) await new Promise(() => {});
    // C.slowUrls: [[text, ms]]: a request whose URL contains the text takes this long
    const slowUrl = (C.slowUrls || []).find(([u]) => this.url.includes(u));
    // C.writeOn: { text, files, afterMs }: another widget saves these files while a request with that text is awaited
    if (C.writeOn && this.url.includes(C.writeOn.text)) { const { files, afterMs = 0 } = C.writeOn; C.writeOn = null;
      const put = () => { for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(tmp, f), t); }; if (afterMs) setTimeout(put, afterMs); else put(); }
    // C.trickleUrls: [[text, ms, fails]]: the answer arrives a little at a time and is complete after this long (or,
    // with "fails", breaks off then). iOS's own timeout never ends it. The text is looked for in the URL and the body
    const drip = (C.trickleUrls || []).find(([u]) => `${this.url} ${this.body || ""}`.includes(u));
    if (drip) { const p = new Promise((r) => setTimeout(r, drip[1] / SPEED)); trickling.add(p); await p; trickling.delete(p); if (drip[2]) throw new Error("The network connection was lost."); }
    // C.timeouts: iOS gives up on a request after its timeoutInterval, as Scriptable says it does; without this
    // option a slow request is always waited for, and a stuck one for ever
    const wait = stuck ? Infinity : slowUrl ? slowUrl[1] : slow ? slow[1] : C.delayMs || 5, limit = C.timeouts ? this.timeoutInterval * 1000 : Infinity;
    await new Promise((r) => setTimeout(r, Math.min(wait, limit) / SPEED));
    if (wait > limit) throw new Error("The request timed out.");
    const a = respond(this.url, this.body);
    if (!a) { unanswered.push(this.url); throw new Error("The Internet connection appears to be offline."); }
    this.response = { statusCode: a.status, headers: {} };
    return a.text;
  }
  async loadString() { return this._get(); }
  async loadJSON() { return JSON.parse(await this._get()); }
  async load() { const t = await this._get(); return { toRawString: () => t, getBytes: () => [...Buffer.from(t)] }; }
}
let shown = null;
const G = {
  ListWidget: class { constructor() { return recorder(new Element("widget")); } },
  Color, Font, LinearGradient, Point, Size, Rect, Path, DrawContext: DC, DateFormatter, Request,
  FileManager: { local: () => fileManager(tmp), iCloud: () => { if (!C.icloud) throw new Error("iCloud is off"); return fileManager(path.join(tmp, "icloud")); } },
  Location: { setAccuracyToThreeKilometers() {}, setAccuracyToHundredMeters() {}, async current() { if (!C.location) throw new Error(C.locationError || "Location services are off"); return { latitude: C.location[0], longitude: C.location[1], horizontalAccuracy: 50 }; } },
  Timer: { schedule(ms, repeats, fn) { const h = (repeats ? setInterval : setTimeout)(fn, ms / SPEED); return { invalidate() { clearTimeout(h); clearInterval(h); } }; } },
  Device: { screenSize: () => new Size(430, 932), isPad: () => false, isPhone: () => true, locale: () => "en_US" },
  // C.keychain: Keychain items present before the run (e.g. a WeatherLink key for TDW Ranch)
  Keychain: { _k: { ...(C.keychain || {}) }, contains(k) { return k in this._k; }, get(k) { if (!(k in this._k)) throw new Error("not in Keychain"); return this._k[k]; }, set(k, v) { this._k[k] = String(v); }, remove(k) { delete this._k[k]; } },
  // C.alerts (with C.app, a run in the Scriptable app): the answers given, in order: { pick (button
  // index, -1 cancel), fields (text typed), thinkS (seconds spent before answering: the clock moves on) }.
  // Every alert shown goes in the output; with no answers left, Cancel.
  Alert: class {
    constructor() { this.actions = []; this.f = []; }
    addTextField() {} addSecureTextField() {} addAction(x) { this.actions.push(x); } addCancelAction() {}
    async presentAlert() { const a = (C.alerts || []).shift() || { pick: -1 }; skip += (a.thinkS || 0) * 1000; this.f = a.fields || [];
      alerts.push(`${this.title} → ${a.pick < 0 ? "Cancel" : this.actions[a.pick]}${this.message && /Not saved|Stations/.test(this.title) ? ` (${this.message})` : ""}`); return a.pick; }
    async presentSheet() { return this.presentAlert(); } async present() { return this.presentAlert(); }
    textFieldValue(i) { return this.f[i] ?? ""; }
  },
  args: { widgetParameter: C.param ?? null }, config: C.app ? { runsInWidget: false, widgetFamily: null, runsInApp: true } : { runsInWidget: true, widgetFamily: C.family, runsInApp: false },
  Script: { setWidget(w) { shown = w; }, complete() {} },
  console: { log: (...a) => log.push(a.join(" ")), error: (...a) => log.push(a.join(" ")), warn: (...a) => log.push(a.join(" ")) },
};
Object.assign(globalThis, G);

let code = fs.readFileSync(scriptFile, "utf8");
// knownPatch: test-only JavaScript run just after the built-in airport records are defined (e.g. to
// give KAPA a runway with declared distances). Never part of a widget; fails loudly if the anchor moves.
if (C.knownPatch) {
  const anchor = "\nconst AVOID_UNPAVED = true;";
  if (!code.includes(anchor)) throw new Error("knownPatch: anchor not found in the script");
  code = code.replace(anchor, `\n${C.knownPatch}${anchor}`);
}
let crash = null, tookS = null;
// C.runs: run the script this many times on the same saved files (e.g. a refresh that reuses saved
// data); only the last run is recorded
for (let run = 1; run <= (C.runs || 1); run++) {
  // C.editSaved: { file, find, put }: before the later runs, in saved files whose path has "file" in it, the
  // first match of the pattern "find" replaced (a damaged saved copy)
  if (run > 1 && C.editSaved) { const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const f of walk(tmp).filter((x) => path.basename(x).includes(C.editSaved.file))) { const t = fs.readFileSync(f, "utf8"), u = t.replace(new RegExp(C.editSaved.find), C.editSaved.put); if (u === t) throw new Error("editSaved: nothing replaced"); fs.writeFileSync(f, u); } }
  // C.worldSecondRun: the weather options change for the later runs (e.g. the connection lost)
  if (run > 1 && C.worldSecondRun) respond = makeWorld(base, { ...(C.world || {}), ...C.worldSecondRun });
  if (run > 1) { skip += (C.gapMin || 0) * 60000; requests.length = 0; drawings.length = 0; log.length = 0; unanswered.length = 0; shown = null; crash = null; broken.clear(); svc.awc = 0; svc.om = 0; }
  const from = FakeDate.now();
  try { await new (Object.getPrototypeOf(async function () {}).constructor)("console", code)(G.console); tookS = (FakeDate.now() - from) / 1000; }
  catch (e) { crash = String(e && e.stack || e).split("\n").slice(0, 3).join(" | "); }
}

// C.late: stay until every answer still trickling in has arrived, then say whether any of them changed the
// finished widget, the saved files or the log. (One that fails with nobody listening ends this process: Node's rule.)
let late = null;
if (C.late) {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])).sort();
  const now = () => ({ widget: shown ? dump(shown).join("\n") : "none", files: JSON.stringify(walk(tmp).map((f) => [f, fs.readFileSync(f, "utf8"), fs.statSync(f).mtimeMs])), log: log.join("\n") });
  const was = now(), n = trickling.size;
  await Promise.allSettled([...trickling]); await new Promise((r) => setTimeout(r, 100));
  const is = now();
  late = `late answers: ${n}; ${Object.keys(was).map((k) => `${k} ${was[k] === is[k] ? "same" : "CHANGED"}`).join(", ")}`;
}

const out = [`case ${C.name}: ${C.widget}, ${C.family}, Parameter ${JSON.stringify(C.param ?? "")}, at ${C.now}`];
if (crash) out.push(`CRASH ${crash}`);
out.push(...(shown ? dump(shown) : ["(no widget set)"]));
for (const d of drawings) out.push(`drawing ${d.id}`, ...d.texts.map((t) => `  text "${t}"`));
const norm = (u) => u.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ/g, "<time>");   // times in a URL drift by seconds
if (C.app) out.push("alerts:", ...alerts.map((x) => `  ${x}`), "keychain:", ...Object.keys(G.Keychain._k).sort().map((k) => `  ${k}`), "files:", ...fs.readdirSync(tmp).filter((f) => f === "tdw-ranch-station.json").map((f) => `  ${f} ${fs.readFileSync(path.join(tmp, f), "utf8")}`),
  // App runs (setup): how many requests in all, repeats included (review of #125: a repeated station list)
  `request count: ${requests.length}`);
out.push("requests:", ...[...new Set(requests.map(norm))].sort().map((r) => `  ${r}`));
// C.savedTaf: name of a saved TAF file: the station and issue time of the TAF in it, and of the next one
if (C.savedTaf) { const f = path.join(tmp, C.savedTaf), t = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null, one = (x) => (x ? `${x._source} ${x.issueTime}` : "none");
  out.push(`saved TAF: ${one(t)}; next: ${one(t && t._nextSaved)}`); }
// C.showFiles: [name]: the contents of these saved files after the run ("none" when there isn't one)
for (const n of C.showFiles || []) { const f = path.join(tmp, n); out.push(`file ${n}: ${fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "none"}`); }
// C.showTime: how long the last run took on the run's own clock
if (C.showTime) out.push(`run time: ${tookS === null ? "none" : tookS.toFixed(1)} s`);
if (late) out.push(late);
if (unanswered.length) out.push("unanswered:", ...[...new Set(unanswered.map(norm))].sort().map((r) => `  ${r}`));
if (broken.size) out.push("service rules broken:", ...[...broken].sort().map((r) => `  ${r}`));
fs.rmSync(tmp, { recursive: true, force: true });
// Exit only once the output has been handed to the pipe (review, Dec 2026: on Node 24 an exit straight
// after write could lose it); exiting still drops any timers the script left pending
process.stdout.write(out.join("\n") + "\n", () => process.exit(0));
