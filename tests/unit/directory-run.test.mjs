// The whole built Airport Directory script (scripts/Airport Directory.js) run as Scriptable would,
// with stand-ins: synthetic OurAirports files and a synthetic FAA release (no network), a temporary
// folder as iCloud, an Alert that records its message. Checks a full update, a re-run (previous
// generation kept), that a truncated or damaged download changes nothing in use, and the FAA merge.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";

const SCRIPT = fs.readFileSync(new URL("../../scripts/Airport Directory.js", import.meta.url), "utf8");
const AP_HEAD = "id,ident,type,name,latitude_deg,longitude_deg,elevation_ft,continent,iso_country,iso_region,municipality,scheduled_service,icao_code,iata_code,gps_code,local_code,home_link,wikipedia_link,keywords";
const RW_HEAD = "id,airport_ref,airport_ident,length_ft,width_ft,surface,lighted,closed,le_ident,le_latitude_deg,le_longitude_deg,le_elevation_ft,le_heading_degT,le_displaced_threshold_ft,he_ident,he_latitude_deg,he_longitude_deg,he_elevation_ft,he_heading_degT,he_displaced_threshold_ft";
const ap = (id, c) => `1,${id},small_airport,"Field, ${id}",${c === "US" ? 34 : 50},-100,3000,NA,${c},X,X,no,,,,,,,`;
const rw = (id) => `1,1,${id},5000,75,ASPH,1,0,17,,,,172,,35,,,,352,`;
const AIRPORTS = `${AP_HEAD}\n${Array.from({ length: 41000 }, (_, i) => ap(`ZZ${i}`, "CA")).join("\n")}\n${Array.from({ length: 1500 }, (_, i) => ap(`K${i}`, "US")).join("\n")}\n`;
const RUNWAYS = `${RW_HEAD}\n${Array.from({ length: 26000 }, (_, i) => rw(`ZZ${i}`)).join("\n")}\n${Array.from({ length: 1500 }, (_, i) => rw(`K${i}`)).join("\n")}\n`;

// Synthetic FAA set (schema 3, as tools/nasr/schema3.mjs writes): 12,000 airports F0..F11999 with two
// runways each, plus "100" at the OurAirports K100's position (so K100 gets the FAA record) and "X10"
// with an X10-like conflict (TODA 3750 on a 3449 ft runway, marked "fix").
const frw = (len, d = [len, len, len, len], src = "len") => ["17", "35", 172, 352, len, len, len, null, null, null, 1, null, null, "number", d, d, src, src, "ASPH"];
function faaRelease(cycle = "2026-11-26") {
  const records = Object.fromEntries(Array.from({ length: 12000 }, (_, i) => [`F${i}`, [40, -100 + i / 1000, 1000, [frw(5000), frw(3000)], `F${i}`, 8, "Field", "TX"]]));
  records["100"] = [34, -100, 3000, [frw(5000)], "100", 8, "Five", "TX"];
  records.X10 = [35, -101, 3500, [frw(3449, [3449, 3750, 3449, 3449], "fix")], "X10", null, "Ten", "TX"];
  const aliases = { KF1: "F1", KX10: "X10" };
  const set = { schema: 3, source: "faa-nasr", cycle, effective: cycle, built: "2026-12-08T00:00:00Z",
    counts: { airports: 12002, runways: 24002, ends: 24004, aliases: 2, ambiguous: 0, aliasesShadowed: 0 }, records, aliases };
  const text = JSON.stringify(set);
  const manifest = { schema: 3, source: "faa-nasr", cycle, effective: cycle, built: set.built, file: "airport-data.json",
    bytes: Buffer.byteLength(text), sha256: crypto.createHash("sha256").update(text).digest("hex"), counts: set.counts };
  const tag = `airport-data-${cycle}`, base = `https://github.com/x/releases/download/${tag}/`;
  const releases = [{ tag_name: tag, draft: false, prerelease: false,
    assets: [{ name: "airport-data.json", browser_download_url: base + "airport-data.json" }, { name: "airport-data-manifest.json", browser_download_url: base + "airport-data-manifest.json" }] }];
  return { "releases?per_page=30": JSON.stringify(releases), "airport-data.json": text, "airport-data-manifest.json": JSON.stringify(manifest) };
}

async function runOnce(root, files, now) {
  const fsm = {
    documentsDirectory: () => root, joinPath: (a, b) => path.join(a, b), fileExists: (p) => fs.existsSync(p),
    isDirectory: (p) => fs.existsSync(p) && fs.statSync(p).isDirectory(), readString: (p) => fs.readFileSync(p, "utf8"),
    writeString: (p, t) => fs.writeFileSync(p, t), createDirectory: (p) => fs.mkdirSync(p, { recursive: true }),
    remove: (p) => fs.rmSync(p, { recursive: true, force: true }), listContents: (p) => fs.readdirSync(p),
    isFileStoredIniCloud: () => false, isFileDownloaded: () => true, downloadFileFromiCloud: async () => {},
  };
  let message = null, title = null;
  const G = {
    FileManager: { iCloud: () => fsm, local: () => fsm },
    Request: class { constructor(u) { this.url = u; } async loadString() {
      const t = files[this.url] ?? files[this.url.split("/").pop()];
      this.response = { statusCode: t === undefined ? 404 : 200, headers: { "Last-Modified": "Tue, 08 Dec 2026 06:00:00 GMT" } };
      return t === undefined ? "Not Found" : t; } },
    Alert: class { addAction() {} async present() { title = this.title; message = this.message; } },
    Script: { complete() {} },
    Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } },
  };
  await new (Object.getPrototypeOf(async function () {}).constructor)(...Object.keys(G), SCRIPT)(...Object.values(G));
  return { title, message };
}

test("Airport Directory: full update, re-run keeps the previous generation, a truncated download changes nothing", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-dir-"));
  const base = path.join(root, "Airport Data");
  const r1 = await runOnce(root, { "airports.csv": AIRPORTS, "runways.csv": RUNWAYS }, Date.UTC(2026, 11, 1));
  assert.equal(r1.title, "Airport Directory updated", r1.message);
  assert.match(r1.message, /1,500 airports, 1,500 runways/);
  assert.match(r1.message, /FAA data not added: FAA data: no published FAA data set found|FAA data not added: FAA data: HTTP 404/);   // no release yet
  assert.match(r1.message, /not FAA-verified/); assert.match(r1.message, /Advisory only/);
  const p1 = JSON.parse(fs.readFileSync(path.join(base, "current.json"), "utf8"));
  const m1 = JSON.parse(fs.readFileSync(path.join(base, `gen-${p1.gen}`, "manifest.json"), "utf8"));
  assert.equal(m1.schema, 3); assert.equal(m1.airports, 1500); assert.equal(m1.sources.oa.sourceModified.airports, "Tue, 08 Dec 2026 06:00:00 GMT");
  assert.equal(m1.sources.faa, null); assert.match(m1.sources.faaError, /FAA data/);
  const k5 = JSON.parse(fs.readFileSync(path.join(base, `gen-${p1.gen}`, "5.json"), "utf8")).K5;
  assert.equal(k5[4], "K5"); assert.equal(k5[6], "oa");
  // Re-run: a new generation, the first kept as previous
  const r2 = await runOnce(root, { "airports.csv": AIRPORTS, "runways.csv": RUNWAYS }, Date.UTC(2026, 11, 8));
  assert.equal(r2.title, "Airport Directory updated");
  const p2 = JSON.parse(fs.readFileSync(path.join(base, "current.json"), "utf8"));
  assert.notEqual(p2.gen, p1.gen); assert.equal(p2.previous, p1.gen);
  // Truncated runways file: refused before anything is written
  const r3 = await runOnce(root, { "airports.csv": AIRPORTS, "runways.csv": RUNWAYS.slice(0, RUNWAYS.length - 25) }, Date.UTC(2026, 11, 9));
  assert.equal(r3.title, "Update failed");
  assert.match(r3.message, /incomplete download/); assert.match(r3.message, /Nothing in use was changed/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(base, "current.json"), "utf8")), p2);
  assert.deepEqual(fs.readdirSync(base).filter((n) => n.startsWith("gen-")).sort(), [`gen-${p1.gen}`, `gen-${p2.gen}`]);
  // A much smaller (but well-formed) download: refused, the data in use kept
  const small = `${AP_HEAD}\n${Array.from({ length: 41000 }, (_, i) => ap(`ZZ${i}`, "CA")).join("\n")}\n${Array.from({ length: 1100 }, (_, i) => ap(`K${i}`, "US")).join("\n")}\n`;
  const r4 = await runOnce(root, { "airports.csv": small, "runways.csv": RUNWAYS }, Date.UTC(2026, 11, 10));
  assert.equal(r4.title, "Update failed"); assert.match(r4.message, /only 1100 airports \(the data in use has 1500\)/);
  fs.rmSync(root, { recursive: true, force: true });
});

test("Airport Directory with FAA data: merged with OurAirports, checked against its manifest, never downgraded", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-dir-"));
  const base = path.join(root, "Airport Data");
  const OA = { "airports.csv": AIRPORTS, "runways.csv": RUNWAYS };
  const shard = (gen, c) => JSON.parse(fs.readFileSync(path.join(base, `gen-${gen}`, `${c}.json`), "utf8"));
  // Both sources
  const r1 = await runOnce(root, { ...OA, ...faaRelease() }, Date.UTC(2026, 11, 9));
  assert.equal(r1.title, "Airport Directory updated", r1.message);
  assert.match(r1.message, /FAA data: cycle 2026-11-26, 12,002 airports, 24,002 runways \(checked against its SHA-256\)/);
  assert.match(r1.message, /OurAirports: 1,499 airports the FAA data doesn't have/);
  const p1 = JSON.parse(fs.readFileSync(path.join(base, "current.json"), "utf8"));
  const m1 = JSON.parse(fs.readFileSync(path.join(base, `gen-${p1.gen}`, "manifest.json"), "utf8"));
  assert.equal(p1.schema, 3); assert.equal(m1.sources.faa.cycle, "2026-11-26"); assert.equal(m1.sources.oa.matchedToFaa, 1);
  assert.equal(m1.airports, 12002 + 1499);
  // FAA ids and ICAO aliases; the OurAirports K100 is the FAA's "100" (same position): the FAA record
  assert.deepEqual(shard(p1.gen, "1").KF1, shard(p1.gen, "1").F1);
  assert.equal(shard(p1.gen, "0").K100[6], "faa"); assert.equal(shard(p1.gen, "0").K100[4], "100");
  assert.equal(shard(p1.gen, "0").X10[7], "2026-11-26");
  assert.equal(shard(p1.gen, "4").K4[6], "oa");
  // FAA release gone (network trouble): OurAirports alone would downgrade the data in use: refused
  const r2 = await runOnce(root, OA, Date.UTC(2026, 11, 10));
  assert.equal(r2.title, "Update failed"); assert.match(r2.message, /would replace the FAA data in use/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(base, "current.json"), "utf8")), p1);
  // A damaged set (one byte changed, same length): the SHA-256 check refuses it
  const bad = faaRelease();
  bad["airport-data.json"] = bad["airport-data.json"].replace('"Five"', '"Fivf"');
  const r3 = await runOnce(root, { ...OA, ...bad }, Date.UTC(2026, 11, 11));
  assert.equal(r3.title, "Update failed"); assert.match(r3.message, /SHA-256 doesn't match/);
  // An older cycle than the one in use: refused
  const r4 = await runOnce(root, { ...OA, ...faaRelease("2026-10-29") }, Date.UTC(2026, 11, 12));
  assert.equal(r4.title, "Update failed"); assert.match(r4.message, /older than the one in use/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(base, "current.json"), "utf8")), p1);
  fs.rmSync(root, { recursive: true, force: true });
});

test("Airport Directory: an FAA cycle published early is not used before 0901Z on its date, and is reported", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-dir-"));
  const base = path.join(root, "Airport Data");
  // Both cycles published, files addressed by their full download links
  const two = {};
  const list = [];
  for (const c of ["2026-11-26", "2026-12-24"]) {
    const f = faaRelease(c), rel = JSON.parse(f["releases?per_page=30"])[0];
    list.push(rel);
    for (const a of rel.assets) two[a.browser_download_url] = f[a.name];
  }
  const files = { ...two, "releases?per_page=30": JSON.stringify(list), "airports.csv": AIRPORTS, "runways.csv": RUNWAYS };
  const cycleInUse = () => {
    const p = JSON.parse(fs.readFileSync(path.join(base, "current.json"), "utf8"));
    return JSON.parse(fs.readFileSync(path.join(base, `gen-${p.gen}`, "manifest.json"), "utf8")).sources.faa.cycle;
  };
  const r1 = await runOnce(root, files, Date.UTC(2026, 11, 20));
  assert.equal(r1.title, "Airport Directory updated", r1.message);
  assert.equal(cycleInUse(), "2026-11-26");
  assert.match(r1.message, /Next FAA cycle 2026-12-24 is published but not in effect until 0901Z on 2026-12-24/);
  const r2 = await runOnce(root, files, Date.UTC(2026, 11, 24, 9, 1));
  assert.equal(r2.title, "Airport Directory updated", r2.message);
  assert.equal(cycleInUse(), "2026-12-24");
  assert.doesNotMatch(r2.message, /Next FAA cycle/);
  // Only a future cycle published and none in use: OurAirports installed, FAA reported as not yet in effect
  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-dir-"));
  const f3 = faaRelease("2026-12-24");
  const r3 = await runOnce(root2, { ...f3, "airports.csv": AIRPORTS, "runways.csv": RUNWAYS }, Date.UTC(2026, 11, 20));
  assert.equal(r3.title, "Airport Directory updated", r3.message);
  assert.match(r3.message, /FAA data not added: FAA data: no FAA data set in effect yet \(cycle 2026-12-24 takes effect at 0901Z on 2026-12-24\)/);
  // Another update in progress (lock): nothing changed
  fs.writeFileSync(path.join(root2, "Airport Data", "update-lock.json"), JSON.stringify({ started: new Date(Date.UTC(2026, 11, 20, 0, 5)).toISOString(), id: "x" }));
  const before = fs.readFileSync(path.join(root2, "Airport Data", "current.json"), "utf8");
  const r4 = await runOnce(root2, { ...f3, "airports.csv": AIRPORTS, "runways.csv": RUNWAYS }, Date.UTC(2026, 11, 20, 0, 10));
  assert.equal(r4.title, "Update failed"); assert.match(r4.message, /Another update is running \(on this or another device; started or last active under 10 minutes ago\)/);
  assert.match(r4.message, /Nothing in use was changed/);
  assert.equal(fs.readFileSync(path.join(root2, "Airport Data", "current.json"), "utf8"), before);
  fs.rmSync(root, { recursive: true }); fs.rmSync(root2, { recursive: true });
});

// ---------- Step 5 of the audit corrections (27 Dec 2026) ----------
test("DIR-003 (D8): a new FAA set with one damaged airport: refused, the data in use unchanged, the message says why", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-dir-")), base = path.join(root, "Airport Data"), OA = { "airports.csv": AIRPORTS, "runways.csv": RUNWAYS };
  await runOnce(root, { ...OA, ...faaRelease() }, Date.UTC(2026, 11, 9)); const all = () => Object.fromEntries(fs.readdirSync(base, { recursive: true }).filter((f) => fs.statSync(path.join(base, f)).isFile()).map((f) => [f, fs.readFileSync(path.join(base, f), "utf8")])), was = all();
  const bad = faaRelease("2026-12-24"), set = JSON.parse(bad["airport-data.json"]); set.records.F5[0] = 999; const t = JSON.stringify(set), man = JSON.parse(bad["airport-data-manifest.json"]);
  bad["airport-data.json"] = t; bad["airport-data-manifest.json"] = JSON.stringify({ ...man, bytes: Buffer.byteLength(t), sha256: crypto.createHash("sha256").update(t).digest("hex") });
  const r = await runOnce(root, { ...OA, ...bad }, Date.UTC(2026, 11, 26)); assert.equal(r.title, "Update failed"); assert.match(r.message, /1 damaged record \(F5: position\)/); assert.match(r.message, /Nothing in use was changed/); assert.deepEqual(all(), was);
  const ok = await runOnce(root, { ...OA, ...faaRelease("2026-12-24") }, Date.UTC(2026, 11, 26)); assert.equal(ok.title, "Airport Directory updated", ok.message);
  // Every file's SHA-256 is in the manifest, for the widgets
  const p = JSON.parse(fs.readFileSync(path.join(base, "current.json"), "utf8")), m = JSON.parse(fs.readFileSync(path.join(base, `gen-${p.gen}`, "manifest.json"), "utf8"));
  assert.deepEqual(Object.keys(m.sha256).sort(), [...Object.keys(m.files), "index"].sort()); for (const [c, h] of Object.entries(m.sha256)) assert.equal(crypto.createHash("sha256").update(fs.readFileSync(path.join(base, `gen-${p.gen}`, `${c}.json`))).digest("hex"), h, c);
  fs.rmSync(root, { recursive: true, force: true });
});

test("S5-F04 (D8): an ambiguous code naming an airport that isn't there, in a set with the right SHA-256: refused, every installed file as it was", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tdw-dir-")), base = path.join(root, "Airport Data"), OA = { "airports.csv": AIRPORTS, "runways.csv": RUNWAYS };
  await runOnce(root, { ...OA, ...faaRelease() }, Date.UTC(2026, 11, 9)); const all = () => Object.fromEntries(fs.readdirSync(base, { recursive: true }).filter((f) => fs.statSync(path.join(base, f)).isFile()).map((f) => [f, fs.readFileSync(path.join(base, f), "utf8")])), was = all();
  const bad = faaRelease("2026-12-24"), set = JSON.parse(bad["airport-data.json"]), k = Object.keys(set.aliases)[0]; delete set.aliases[k]; set.aliases.KQQ = { amb: ["F1", "NOPE"] }; const t = JSON.stringify(set), man = JSON.parse(bad["airport-data-manifest.json"]);
  bad["airport-data.json"] = t; bad["airport-data-manifest.json"] = JSON.stringify({ ...man, bytes: Buffer.byteLength(t), sha256: crypto.createHash("sha256").update(t).digest("hex") });
  const r = await runOnce(root, { ...OA, ...bad }, Date.UTC(2026, 11, 26)); assert.equal(r.title, "Update failed"); assert.match(r.message, /1 damaged record \(KQQ/); assert.deepEqual(all(), was); fs.rmSync(root, { recursive: true });
});
