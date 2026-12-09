// The whole built Airport Directory script (scripts/Airport Directory.js) run as Scriptable would,
// with stand-ins: synthetic OurAirports files (no network), a temporary folder as iCloud, an Alert
// that records its message. Checks a full update, a re-run (previous generation kept), and that a
// truncated download changes nothing in use.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";

const SCRIPT = fs.readFileSync(new URL("../../scripts/Airport Directory.js", import.meta.url), "utf8");
const AP_HEAD = "id,ident,type,name,latitude_deg,longitude_deg,elevation_ft,continent,iso_country,iso_region,municipality,scheduled_service,icao_code,iata_code,gps_code,local_code,home_link,wikipedia_link,keywords";
const RW_HEAD = "id,airport_ref,airport_ident,length_ft,width_ft,surface,lighted,closed,le_ident,le_latitude_deg,le_longitude_deg,le_elevation_ft,le_heading_degT,le_displaced_threshold_ft,he_ident,he_latitude_deg,he_longitude_deg,he_elevation_ft,he_heading_degT,he_displaced_threshold_ft";
const ap = (id, c) => `1,${id},small_airport,"Field, ${id}",${c === "US" ? 34 : 50},-100,3000,NA,${c},X,X,no,,,,,,,`;
const rw = (id) => `1,1,${id},5000,75,ASPH,1,0,17,,,,172,,35,,,,352,`;
const AIRPORTS = `${AP_HEAD}\n${Array.from({ length: 41000 }, (_, i) => ap(`ZZ${i}`, "CA")).join("\n")}\n${Array.from({ length: 1500 }, (_, i) => ap(`K${i}`, "US")).join("\n")}\n`;
const RUNWAYS = `${RW_HEAD}\n${Array.from({ length: 26000 }, (_, i) => rw(`ZZ${i}`)).join("\n")}\n${Array.from({ length: 1500 }, (_, i) => rw(`K${i}`)).join("\n")}\n`;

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
    Request: class { constructor(u) { this.url = u; } async loadString() { this.response = { statusCode: 200, headers: { "Last-Modified": "Tue, 08 Dec 2026 06:00:00 GMT" } }; return files[this.url.split("/").pop()]; } },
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
  assert.match(r1.message, /Not FAA-verified: advisory only/);
  const p1 = JSON.parse(fs.readFileSync(path.join(base, "current.json"), "utf8"));
  const m1 = JSON.parse(fs.readFileSync(path.join(base, `gen-${p1.gen}`, "manifest.json"), "utf8"));
  assert.equal(m1.airports, 1500); assert.equal(m1.sourceModified.airports, "Tue, 08 Dec 2026 06:00:00 GMT");
  assert.equal(JSON.parse(fs.readFileSync(path.join(base, `gen-${p1.gen}`, "5.json"), "utf8")).K5[4], "K5");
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
