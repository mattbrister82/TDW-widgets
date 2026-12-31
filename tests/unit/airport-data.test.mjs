// Airport Directory data (src/core/airport-data.js, airport-import.js, the reader in airport.js and
// the install in widgets/directory.js): import validation, record format, identifier collisions,
// headings, surfaces, displaced thresholds, versioned install and recovery, reading old and new
// data, partial iCloud sync. Synthetic CSV and an in-memory file system: no network, no real data.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore } from "./load-core.mjs";
// Values from the sandbox compared as plain data (deepEqual is strict about the realm)
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m);

// ---- Synthetic OurAirports files ----
const AP_HEAD = "id,ident,type,name,latitude_deg,longitude_deg,elevation_ft,continent,iso_country,iso_region,municipality,scheduled_service,icao_code,iata_code,gps_code,local_code,home_link,wikipedia_link,keywords";
const RW_HEAD = "id,airport_ref,airport_ident,length_ft,width_ft,surface,lighted,closed,le_ident,le_latitude_deg,le_longitude_deg,le_elevation_ft,le_heading_degT,le_displaced_threshold_ft,he_ident,he_latitude_deg,he_longitude_deg,he_elevation_ft,he_heading_degT,he_displaced_threshold_ft";
const apRow = (o) => [1, o.ident, o.type || "small_airport", `"${o.name || "Test, Field"}"`, o.lat ?? 35, o.lon ?? -100, o.elev ?? 3000, "NA", o.country || "US", "US-TX", "X", "no",
  o.icao ?? "", "", o.gps ?? "", o.local ?? "", "", "", ""].join(",");
const rwRow = (o) => [1, 1, o.ap, o.len ?? 5000, 75, o.surf ?? "ASPH", 1, o.closed ?? 0, o.le ?? "17", o.lela ?? "", o.lelo ?? "", o.lee ?? "", o.leh ?? "", o.led ?? "",
  o.he ?? "35", o.hela ?? "", o.helo ?? "", o.hee ?? "", o.heh ?? "", o.hed ?? ""].join(",");
// Filler: whole-world-sized files (the importer refuses partial ones): non-US airports with a runway each
const FILL_AP = Array.from({ length: 41000 }, (_, i) => apRow({ ident: `ZZ${i}`, country: "CA", lat: 50, lon: -100 })).join("\n");
const FILL_RW = Array.from({ length: 26000 }, (_, i) => rwRow({ ap: `ZZ${i}` })).join("\n");
// 1,200 plain US airports (the importer also wants a believable US count)
const US_AP = Array.from({ length: 1200 }, (_, i) => apRow({ ident: `US${i}`, lat: 30 + i / 100, lon: -100 })).join("\n");
const US_RW = Array.from({ length: 1200 }, (_, i) => rwRow({ ap: `US${i}` })).join("\n");
const files = (aps, rws) => [
  `${AP_HEAD}\n${FILL_AP}\n${US_AP}\n${aps.map(apRow).join("\n")}\n`,
  `${RW_HEAD}\n${FILL_RW}\n${US_RW}\n${rws.map(rwRow).join("\n")}\n`];

const I = loadCore(["core/airport-codes.js", "core/airport-data.js", "core/airport-import.js"], ["buildAirportData", "parseCsvStrict", "surfaceKind"],
  { NET_OK: () => true });
const OPTS = { countries: ["US"], types: ["small_airport", "medium_airport", "large_airport"], gen: "20261208T230000Z", now: Date.UTC(2026, 11, 8, 23) };
const build = (aps, rws, extra = {}) => I.buildAirportData(...files(aps, rws), { ...OPTS, ...extra });
const rec = (b, code) => (b.shards[code.slice(-1)] || {})[code];

test("valid airport and runway: schema 2 record, true headings, published and unknown displaced thresholds", () => {
  const b = build([{ ident: "KABC", gps: "KABC", local: "ABC", lat: 35.5, lon: -101.5, elev: 3600 }],
    [{ ap: "KABC", len: 6000, leh: "172.4", heh: "352.4", led: "300", hed: "", lee: "3600.5", hee: "3590" }]);
  assert.equal(b.ok, true, b.problems.join("; "));
  const r = rec(b, "KABC");
  same(r.slice(0, 3), [35.5, -101.5, 3600]); assert.equal(r[4], "KABC");
  const w = r[3][0];
  same(w.slice(0, 7), ["17", "35", 172.4, 352.4, 6000, 5700, 6000]);   // heading precision kept
  assert.equal(w[9], null); assert.equal(w[10], 0);
  assert.equal(w[11], 300); assert.equal(w[12], null);                           // blank threshold: unknown, not 0
  assert.equal(w[13], "data");
  assert.equal(rec(b, "ABC")[4], "KABC");                                        // local code finds the same airport
  assert.equal(b.manifest.schema, 2); assert.equal(b.manifest.gen, OPTS.gen);
  assert.match(b.manifest.source, /not FAA-verified/);
});

test("download checks: truncated, damaged, missing columns, BOM, too few records, mismatched files, big drop", () => {
  const [a, r] = files([], []);
  assert.equal(I.buildAirportData(a.slice(0, a.length - 40), r, OPTS).ok, false);           // cut mid-record
  assert.ok(I.buildAirportData(a + '1,"open', r, OPTS).problems.some((p) => /quoted field/.test(p)));
  assert.ok(I.buildAirportData(a.replace("latitude_deg", "lat"), r, OPTS).problems.some((p) => /missing columns latitude_deg/.test(p)));
  const bom = I.buildAirportData("\uFEFF" + a, r, OPTS); assert.equal(bom.ok, true, bom.problems.join("; "));   // byte order mark
  assert.ok(I.buildAirportData(`${AP_HEAD}\n${US_AP}\n`, r, OPTS).problems.some((p) => /only 1200 records/.test(p)));
  const r2 = r.replace(/,ZZ(\d+),/g, ",QQ$1,");                                              // runways name unknown airports
  assert.ok(I.buildAirportData(a, r2, OPTS).problems.some((p) => /don't match/.test(p)));
  assert.ok(build([], [], { prev: { airports: 5000 } }).problems.some((p) => /only 1200 airports \(the data in use has 5000\)/.test(p)));
  const p = I.parseCsvStrict('a,b\n"x ""q"", y",2\n');
  same(p.rows[0], ['x "q", y', "2"]);                                            // quotes and escapes
});

test("invalid coordinates, elevations and runway values are rejected or left unknown, and logged", () => {
  const b = build([{ ident: "KBAD", lat: 95, lon: -100 }, { ident: "KZER", lat: 0, lon: 0 }, { ident: "KELV", elev: 99999 }, { ident: "KRWY" }],
    [{ ap: "KELV" }, { ap: "KRWY", len: 0 }, { ap: "KRWY", le: "18", he: "35" }, { ap: "KRWY", le: "09", he: "27", led: "-5", hed: "9000", len: 4000, lee: "70000" }]);
  assert.equal(b.ok, true);
  assert.equal(rec(b, "KBAD") ?? null, null); assert.equal(rec(b, "KZER") ?? null, null);
  assert.equal(rec(b, "KELV")[2], null);
  const w = rec(b, "KRWY")[3];
  assert.equal(w.length, 1);                                                                 // zero length, 18/35: rejected
  assert.equal(w[0][11], null); assert.equal(w[0][12], null); assert.equal(w[0][7], null);  // -5, 9000 >= length, 70000 ft
  const rj = b.manifest.validation.rejected;
  for (const k of ["airport: invalid coordinates", "airport: invalid elevation (left unknown)", "runway: missing, zero, negative or impossible length",
    "runway: invalid or non-reciprocal identifiers", "runway: invalid displaced threshold (left unknown)", "runway: invalid end elevation (left unknown)"]) assert.ok(rj[k] >= 1, k);
});

test("identifier collisions: ident outranks other codes; a tie is ambiguous, never a pick", () => {
  const b = build([{ ident: "KONE", local: "XYZ" }, { ident: "XYZ", lat: 40 }, { ident: "KTWO", gps: "TX99" }, { ident: "KTRE", gps: "TX99" }],
    [{ ap: "KONE" }, { ap: "XYZ" }, { ap: "KTWO" }, { ap: "KTRE" }]);
  assert.equal(rec(b, "XYZ")[4], "XYZ");                      // the airport whose ident it is
  same(rec(b, "TX99"), { amb: ["KTRE", "KTWO"] }); // two GPS codes the same
  assert.equal(b.manifest.ambiguousCodes, 1);
  const d = build([{ ident: "KDUP" }, { ident: "KDUP", lat: 41 }], [{ ap: "KDUP" }]);
  assert.equal(rec(d, "KDUP") ?? null, null);                 // contradictory duplicate idents: neither
});

test("headings: published, reciprocal of one, end coordinates, runway number (magnetic, approx); bad pairs not used", () => {
  const b = build([{ ident: "KH1" }, { ident: "KH2" }, { ident: "KH3" }, { ident: "KH4" }, { ident: "KH5" }], [
    { ap: "KH1", heh: "353" },                                                          // only one end published
    { ap: "KH2", leh: "170", heh: "300" },                                              // not reciprocal
    { ap: "KH3", lela: "35", lelo: "-100", hela: "35.0137", helo: "-100", len: 5000 },  // ends 5,000 ft apart, due north
    { ap: "KH4", lela: "35", lelo: "-100", hela: "35", helo: "-100" },                  // coincident ends
    { ap: "KH5", le: "1", he: "19" }]);
  const h = (c) => rec(b, c)[3][0];
  same([h("KH1")[2], h("KH1")[3], h("KH1")[13]], [173, 353, "recip"]);
  same([h("KH2")[2], h("KH2")[13], h("KH2")[10]], [170, "number", 1]);  // dropped, no coords: number
  assert.ok(Math.abs(h("KH3")[2] - 0) < 0.5 || Math.abs(h("KH3")[2] - 360) < 0.5); assert.equal(h("KH3")[13], "coords");
  assert.equal(h("KH4")[13], "number");
  same(h("KH5").slice(0, 2), ["01", "19"]);                               // "1" padded
});

test("surfaces: recognized paved only; unknown and mixed never paved; water, closed runways and closed airports left out", () => {
  const S = I.surfaceKind;
  assert.equal(S("ASPH"), null); assert.equal(S("CONC-TRTD"), null); assert.equal(S("ASPH-G"), null);
  assert.equal(S("ASPH-TURF"), "grass"); assert.equal(S("CONC-GRVL"), "gravel"); assert.equal(S("ASPH-DIRT"), "dirt");
  assert.equal(S(""), "unknown"); assert.equal(S("PER"), "unknown"); assert.equal(S("BIT"), "unknown"); assert.equal(S("XYZ"), "unknown");
  assert.equal(S("WATER"), "water");
  // Compound codes: paved only when every part is known (owner: TRTD combinations and PEM paved)
  for (const c of ["ASPH-CONC", "ASPH-TRTD", "PEM", "ASPH-E", "CONC-F", "ASPHALT/CONCRETE"]) assert.equal(S(c), null, c);
  for (const c of ["Concrete Rooftop", "CON-ROOF", "MET/CON", "CON/MET", "STEEL-CONC", "OLD ASP", "Demo'd asphalt", "concrete blocks",
    "ASPH-L", "ASPH-PSP", "CONC-ICE", "TRTD", "TRTD-ASPH", "G-ASPH", "OIL&CHIP-T", "PSP"]) assert.equal(S(c), "unknown", c);
  const b = build([{ ident: "KS1" }, { ident: "KS2", type: "closed" }],
    [{ ap: "KS1", surf: "TURF-DIRT" }, { ap: "KS1", le: "09", he: "27", surf: "WATER" }, { ap: "KS1", le: "04", he: "22", closed: 1 }, { ap: "KS2" }]);
  assert.equal(rec(b, "KS1")[3].length, 1); assert.equal(rec(b, "KS1")[3][0][9], "dirt");
  assert.equal(rec(b, "KS2") ?? null, null);
});

test("duplicate runway records: identical kept once, contradictory dropped", () => {
  const b = build([{ ident: "KD1" }, { ident: "KD2" }], [{ ap: "KD1" }, { ap: "KD1" }, { ap: "KD2", len: 5000 }, { ap: "KD2", len: 6000 }]);
  assert.equal(rec(b, "KD1")[3].length, 1);
  assert.equal(rec(b, "KD2")[3].length, 0);
});

test("duplicate runway records compared whole: same length but another surface, threshold or elevation is a contradiction", () => {
  const b = build([{ ident: "KD3" }, { ident: "KD4" }, { ident: "KD5" }],
    [{ ap: "KD3", surf: "ASPH" }, { ap: "KD3", surf: "TURF" }, { ap: "KD4", led: "" }, { ap: "KD4", led: 500 }, { ap: "KD5", lee: 3000 }, { ap: "KD5", lee: 3100 }]);
  for (const id of ["KD3", "KD4", "KD5"]) assert.equal(rec(b, id)[3].length, 0, id);
});

// ---- Reader and install, on an in-memory file system ----
function memFS({ icloudPending = [], failWrite = null } = {}) {
  const files = new Map(), dirs = new Set(["/docs"]);
  let writes = 0;
  return {
    files, dirs,
    documentsDirectory: () => "/docs", joinPath: (a, b) => `${a}/${b}`,
    fileExists: (p) => files.has(p) || dirs.has(p), isDirectory: (p) => dirs.has(p),
    readString: (p) => { if (!files.has(p)) throw new Error("no file"); return files.get(p); },
    writeString: (p, t) => { writes++; if (failWrite && failWrite(p, writes)) throw new Error("disk full"); files.set(p, t); },
    createDirectory: (p) => dirs.add(p),
    remove: (p) => { dirs.delete(p); for (const k of [...files.keys()]) if (k === p || k.startsWith(p + "/")) files.delete(k); for (const d of [...dirs]) if (d.startsWith(p + "/")) dirs.delete(d); },
    listContents: (p) => [...new Set([...files.keys(), ...dirs].filter((k) => k.startsWith(p + "/")).map((k) => k.slice(p.length + 1).split("/")[0]))],
    isFileStoredIniCloud: () => icloudPending.length > 0, isFileDownloaded: (p) => !icloudPending.some((x) => p.endsWith(x)),
    downloadFileFromiCloud: async () => { throw new Error("offline"); },
  };
}
const put = (fm, path, obj) => { const parts = path.split("/"); for (let i = 2; i < parts.length; i++) fm.dirs.add(parts.slice(0, i).join("/")); fm.files.set(path, typeof obj === "string" ? obj : JSON.stringify(obj)); };
const RW = (lda1 = 4800) => [["17", "35", 172, 352, 5000, lda1, 5000, 3600, 3590, null, 0, lda1 === 5000 ? null : 5000 - lda1, null, "data"]];
const gen = (fm, g, recs, extra = {}) => {
  const shards = {};
  for (const [k, r] of Object.entries(recs)) (shards[k.slice(-1)] = shards[k.slice(-1)] || {})[k] = r;
  for (const [c, s] of Object.entries(shards)) put(fm, `/docs/Airport Data/gen-${g}/${c}.json`, s);
  put(fm, `/docs/Airport Data/gen-${g}/manifest.json`, { schema: 2, gen: g, downloaded: "2026-12-01T00:00:00Z", airports: 1,
    files: Object.fromEntries(Object.entries(shards).map(([c, s]) => [c, Object.keys(s).length])), ...extra });
};
function reader(fm, netOk = true) {
  return loadCore(["core/airport.js"], ["loadOffline", "OFFLINE_AMBIGUOUS"],
    { FileManager: { iCloud: () => fm, local: () => memFS() }, args: { widgetParameter: "" }, Request: class {}, Date });
}
const R = (fm) => { const r = reader(fm); return { look: (id) => r.loadOffline(id), amb: r.OFFLINE_AMBIGUOUS }; };

test("reader: current generation, with LDA flagged unknown when no threshold was given", async () => {
  const fm = memFS();
  gen(fm, "20261201T000000Z", { KAAA: [35, -100, 3000, RW(4800), "KAAA"], KBBB: [36, -100, 3000, RW(5000), "KBBB"] });
  put(fm, "/docs/Airport Data/current.json", { schema: 2, gen: "20261201T000000Z", previous: null });
  const r = R(fm);
  const a = await r.look("KAAA"), b = await r.look("KBBB");
  assert.equal(a.gen, "20261201T000000Z"); assert.equal(a.schema, 2); assert.equal(a.ident, "KAAA");
  same(a.runways[0].ldaUnknown, [false, true]);   // 17: 200 ft published; 35: not given
  same(b.runways[0].ldaUnknown, [true, true]);
  assert.equal(a.updated, Date.parse("2026-12-01T00:00:00Z"));
});

test("reader: partial sync, damaged file or missing pointer fall back to a complete generation; never to older data for a removed airport", async () => {
  const fm = memFS({ icloudPending: ["gen-20261208T000000Z/A.json"] });
  gen(fm, "20261201T000000Z", { KAAA: [35, -100, 3000, RW(), "KAAA"], KOLD: [37, -100, 3000, RW(), "KOLD"] });
  gen(fm, "20261208T000000Z", { KAAA: [35.1, -100, 3000, RW(), "KAAA"], KBBB: [36, -100, 3000, RW(), "KBBB"] });
  put(fm, "/docs/Airport Data/current.json", { schema: 2, gen: "20261208T000000Z", previous: "20261201T000000Z" });
  let r = R(fm);
  // A.json of the new generation not downloaded yet (and no time to): the previous generation's
  assert.equal((await r.look("KAAA")).lat, 35);
  assert.equal((await r.look("KBBB")).lat, 36);               // B.json synced: the new generation
  assert.equal(await r.look("KOLD"), null);                   // gone from the new, complete data: not brought back
  // Damaged file in the new generation: the previous one
  const fm2 = memFS();
  gen(fm2, "20261201T000000Z", { KAAA: [35, -100, 3000, RW(), "KAAA"] });
  gen(fm2, "20261208T000000Z", { KAAA: [35.1, -100, 3000, RW(), "KAAA"] });
  fm2.files.set("/docs/Airport Data/gen-20261208T000000Z/A.json", '{"KAAA": [35.1, -1');
  put(fm2, "/docs/Airport Data/current.json", { schema: 2, gen: "20261208T000000Z", previous: "20261201T000000Z" });
  assert.equal((await R(fm2).look("KAAA")).lat, 35);
  // Pointer damaged: the generations it named before, as this device saw them (Step 5, 27 Dec 2026: was the
  // newest folders by name, which could be one never switched to; the device now has to have read it once)
  const local = memFS(); await look(fm2, "KZZA", local);
  fm2.files.set("/docs/Airport Data/current.json", "{");
  fm2.files.set("/docs/Airport Data/gen-20261208T000000Z/A.json", JSON.stringify({ KAAA: [35.1, -100, 3000, RW(), "KAAA"] }));
  assert.equal((await look(fm2, "KAAA", local)).lat, 35.1);
});

test("reader: schema 1 data still read (and preferred over nothing); ambiguous codes return no airport", async () => {
  const fm = memFS();
  put(fm, "/docs/Airport Data/A.json", { KAAA: [35, -100, 3000, [["17", "35", 172, 352, 5000, 4800, 5000, 3600, 3590, null, 0]]] });
  put(fm, "/docs/Airport Data/info.json", { updated: "2026-06-01T00:00:00Z", airports: 1 });
  const a = await R(fm).look("KAAA");
  assert.equal(a.schema, 1); same(a.runways[0].ldaUnknown, [false, true]);
  // Schema 2 written next to it: read first; the schema 1 files stay
  gen(fm, "20261208T000000Z", { KAAA: [35.2, -100, 3000, RW(), "KAAA"], TX99: { amb: ["KTRE", "KTWO"] } });
  put(fm, "/docs/Airport Data/current.json", { schema: 2, gen: "20261208T000000Z", previous: null });
  const r = R(fm);
  assert.equal((await r.look("KAAA")).lat, 35.2);
  assert.equal(await r.look("TX99"), null);
  same([...r.amb.TX99], ["KTRE", "KTWO"]);
});

// ---- Install (widgets/directory.js) ----
const D = (fm) => loadCore(["core/airport-codes.js", "core/airport-data.js", "core/airport-import.js",
  "widgets/directory/install.js"], ["install", "takeUpdateLock", "genTime"], { NET_OK: () => true });
const built = (g) => ({ shards: { A: { KAAA: [35, -100, 3000, RW(), "KAAA"] }, B: { KBBB: [36, -100, 3000, RW(), "KBBB"] } },
  manifest: { schema: 2, gen: g, files: { A: 1, B: 1 }, airports: 2 } });

test("install: new generation written and checked before the switch; previous kept, older removed, schema 1 untouched", async () => {
  const fm = memFS();
  put(fm, "/docs/Airport Data/A.json", { KAAA: [35, -100, 3000, []] });             // schema 1 files
  const inst = D(fm).install;
  await inst(fm, built("20261201T000000Z"), null);
  await inst(fm, built("20261205T000000Z"), "20261201T000000Z");
  await inst(fm, built("20261208T000000Z"), "20261205T000000Z");
  const ptr = JSON.parse(fm.files.get("/docs/Airport Data/current.json"));
  assert.equal(ptr.gen, "20261208T000000Z"); assert.equal(ptr.previous, "20261205T000000Z");
  assert.ok(fm.files.has("/docs/Airport Data/gen-20261205T000000Z/A.json"));
  assert.ok(!fm.dirs.has("/docs/Airport Data/gen-20261201T000000Z"));
  assert.ok(fm.files.has("/docs/Airport Data/A.json"));
  assert.equal((await R(fm).look("KBBB")).gen, "20261208T000000Z");
});

test("install: another device's update switched first: its data kept, this copy dropped, nothing mixed", async () => {
  const fm = memFS();
  const inst = D(fm).install;
  await inst(fm, built("20261201T000000Z"), null);
  await inst(fm, built("20261208T000000000Z"), "20261201T000000Z");            // the other device (ms in the name)
  await assert.rejects(inst(fm, built("20261208T000000001Z"), "20261201T000000Z"), (e) => e.stage === "conflict");
  const ptr = JSON.parse(fm.files.get("/docs/Airport Data/current.json"));
  assert.equal(ptr.gen, "20261208T000000000Z"); assert.equal(ptr.previous, "20261201T000000Z");
  assert.ok(!fm.dirs.has("/docs/Airport Data/gen-20261208T000000001Z"));
});

test("install: a generation under an hour old is never removed (another device may be writing it)", async () => {
  const fm = memFS();
  const inst = D(fm).install;
  const g = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, "$1Z");
  const t = Date.now();
  await inst(fm, built("20261101T000000Z"), null);
  await inst(fm, built("20261105T000000Z"), "20261101T000000Z");
  fm.dirs.add(`/docs/Airport Data/gen-${g(t - 60000)}`);                        // someone's half-written folder, 1 min old
  fm.dirs.add(`/docs/Airport Data/gen-${g(t - 2 * 3600000)}`);                  // an abandoned one, 2 h old
  await inst(fm, built("20261108T000000Z"), "20261105T000000Z");
  assert.ok(fm.dirs.has(`/docs/Airport Data/gen-${g(t - 60000)}`));
  assert.ok(!fm.dirs.has(`/docs/Airport Data/gen-${g(t - 2 * 3600000)}`));
  assert.ok(!fm.dirs.has("/docs/Airport Data/gen-20261101T000000Z"));
  assert.equal(D(fm).genTime("20261208T220000123Z"), Date.UTC(2026, 11, 8, 22, 0, 0, 123));
  assert.equal(D(fm).genTime("20261208T220000Z"), Date.UTC(2026, 11, 8, 22));
  assert.ok(Number.isNaN(D(fm).genTime("junk")));
});

test("update lock: a second update within 10 minutes is refused; a stale lock is not", async () => {
  const fm = memFS();
  const lock = D(fm).takeUpdateLock(fm);
  assert.throws(() => D(fm).takeUpdateLock(fm), (e) => e.stage === "busy");
  lock.release();
  D(fm).takeUpdateLock(fm).release();
  fm.files.set("/docs/Airport Data/update-lock.json", JSON.stringify({ started: new Date(Date.now() - 11 * 60000).toISOString(), id: "old" }));
  D(fm).takeUpdateLock(fm).release();
  assert.ok(!fm.files.has("/docs/Airport Data/update-lock.json"));
});

test("update lock: renewed while working (an old start with recent activity still blocks); another device taking it stops the switch", async () => {
  const fm = memFS();
  const L = "/docs/Airport Data/update-lock.json";
  fm.files.set(L, JSON.stringify({ started: new Date(Date.now() - 3600000).toISOString(), beat: new Date().toISOString(), id: "ipad" }));
  assert.throws(() => D(fm).takeUpdateLock(fm), (e) => e.stage === "busy");
  fm.files.delete(L);
  const lock = D(fm).takeUpdateLock(fm);
  const t0 = JSON.parse(fm.files.get(L)).beat;
  await new Promise((r) => setTimeout(r, 5));
  lock.beat();
  assert.ok(JSON.parse(fm.files.get(L)).beat > t0);
  // Another device's lock arrives: the install doesn't switch, its new folder is dropped
  await D(fm).install(fm, built("20261201T000000Z"), null, lock.beat);
  fm.files.set(L, JSON.stringify({ started: new Date().toISOString(), beat: new Date().toISOString(), id: "ipad" }));
  await assert.rejects(D(fm).install(fm, built("20261208T000000000Z"), "20261201T000000Z", lock.beat), (e) => e.stage === "busy");
  assert.equal(JSON.parse(fm.files.get("/docs/Airport Data/current.json")).gen, "20261201T000000Z");
  assert.ok(!fm.dirs.has("/docs/Airport Data/gen-20261208T000000000Z"));
  lock.release();
  assert.ok(fm.files.has(L));                                                   // not ours: kept
});

test("install: a failed write leaves the data in use untouched and says so", async () => {
  const fm = memFS();
  await D(fm).install(fm, built("20261201T000000Z"));
  const failing = memFS({ failWrite: (p) => p.endsWith("gen-20261208T000000Z/B.json") });
  for (const [k, v] of fm.files) failing.files.set(k, v); for (const d of fm.dirs) failing.dirs.add(d);
  await assert.rejects(D(failing).install(failing, built("20261208T000000Z"), "20261201T000000Z"), (e) => e.stage === "write");
  assert.equal(JSON.parse(failing.files.get("/docs/Airport Data/current.json")).gen, "20261201T000000Z");
  assert.ok(!failing.dirs.has("/docs/Airport Data/gen-20261208T000000Z"));          // partial copy removed
  assert.equal((await R(failing).look("KAAA")).gen, "20261201T000000Z");
});

// Local copies (owner, 10 Dec 2026): an airport read from the iCloud data is saved on the device, so
// a later run doesn't wait for iOS to download its file again; replaced when the data's current
// generation (readable without a download) is a different one.
test("reader: local copy used while iCloud's file isn't downloaded; a newer generation replaces it", async () => {
  const icloud = memFS(), local = memFS();
  gen(icloud, "20261201T000000Z", { KAAA: [35, -100, 3000, RW(), "KAAA"] });
  put(icloud, "/docs/Airport Data/current.json", { schema: 2, gen: "20261201T000000Z", previous: null });
  const mk = (ic) => loadCore(["core/airport.js"], ["loadOffline"],
    { FileManager: { iCloud: () => ic, local: () => local }, args: { widgetParameter: "" }, Request: class {}, Date }).loadOffline;
  assert.equal((await mk(icloud)("KAAA")).lat, 35);                        // read from iCloud, copy saved
  assert.ok([...local.files.keys()].some((k) => k.endsWith("airport-copies/KAAA.json")));
  // The same data, its A.json evicted by iOS and no download possible (and current.json too): the copy
  const evicted = memFS({ icloudPending: ["A.json", "current.json"] });
  for (const [k, v] of icloud.files) evicted.files.set(k, v);
  for (const d of icloud.dirs) evicted.dirs.add(d);
  const fromCopy = await mk(evicted)("KAAA");
  assert.equal(fromCopy.lat, 35);
  assert.equal(fromCopy.gen, "20261201T000000Z");
  // Without the copy, the same situation finds nothing
  const bare = loadCore(["core/airport.js"], ["loadOffline"],
    { FileManager: { iCloud: () => evicted, local: () => memFS() }, args: { widgetParameter: "" }, Request: class {}, Date }).loadOffline;
  assert.equal(await bare("KAAA"), null);
  // A newer generation, its current.json on the device: the copy isn't used, the new record is read and saved
  gen(icloud, "20261208T000000Z", { KAAA: [35.1, -100, 3000, RW(), "KAAA"] });
  put(icloud, "/docs/Airport Data/current.json", { schema: 2, gen: "20261208T000000Z", previous: "20261201T000000Z" });
  assert.equal((await mk(icloud)("KAAA")).lat, 35.1);
  assert.equal(JSON.parse(local.files.get([...local.files.keys()].find((k) => k.endsWith("airport-copies/KAAA.json")))).gen, "20261208T000000Z");
});

// Review of #126 (Dec 2026): the first NEAREST after an update opened and parsed every shard during a
// widget refresh. Airport Directory now writes the position index with each generation; the widgets
// use it (no shard read), and still build it themselves when it's missing (older installs) or not for
// this generation
test("position index: written at install, used by the widgets, rebuilt when missing or for another generation", async () => {
  const ix = (fm, local = memFS()) => loadCore(["core/airport.js"], ["airportIndex"],
    { FileManager: { iCloud: () => fm, local: () => local }, args: { widgetParameter: "" }, Request: class {}, Date }, { remainingS: () => 20 });
  const fm = memFS();
  await D(fm).install(fm, built("20261201T000000Z"));
  const gi = JSON.parse(fm.files.get("/docs/Airport Data/gen-20261201T000000Z/index.json"));
  assert.equal(gi.gen, "20261201T000000Z");
  same(gi.a.map((e) => [...e]).sort(), [["KAAA", 35, -100], ["KBBB", 36, -100]]);
  // Used without opening a shard
  const reads = []; const rs = fm.readString; fm.readString = (p) => { reads.push(p); return rs(p); };
  same((await ix(fm).airportIndex()).map((e) => [...e]).sort(), [["KAAA", 35, -100], ["KBBB", 36, -100]]);
  assert.ok(!reads.some((p) => /\/[A-Z0-9]\.json$/.test(p)), "no shard read");
  // Missing (an install by an older Airport Directory): built from the shards, as before
  fm.files.delete("/docs/Airport Data/gen-20261201T000000Z/index.json"); reads.length = 0;
  same((await ix(fm).airportIndex()).map((e) => [...e]).sort(), [["KAAA", 35, -100], ["KBBB", 36, -100]]);
  assert.ok(reads.some((p) => p.endsWith("/A.json")), "shards read when there's no index");
  // An index for another generation is never used
  put(fm, "/docs/Airport Data/gen-20261201T000000Z/index.json", { v: 2, gen: "20261101T000000Z", a: [["KZZZ", 1, 1], ["KYYY", 2, 2]] });
  same((await ix(fm).airportIndex()).map((e) => e[0]).sort(), ["KAAA", "KBBB"]);
});

// ---------- Step 5 of the audit corrections (27 Dec 2026): DIR-001, and which generation may be used ----------
// "protection": right before the corrections too. The rest fail there.
const BASE = "/docs/Airport Data", at = (g, f) => `${BASE}/gen-${g}/${f}`, G1 = "20261201T000000Z", G2 = "20261208T000000Z", G3 = "20261215T000000Z";
const look = (fm, id = "KAAA", local = memFS()) => loadCore(["core/airport.js"], ["loadOffline"], { FileManager: { iCloud: () => fm, local: () => local }, args: { widgetParameter: "" }, Request: class {}, Date }).loadOffline(id);
const setElev = (g, elev) => { const b = built(g); b.shards.A.KAAA[2] = elev; return b; };
const snap = (fm, g) => [...fm.files].filter(([k]) => k.startsWith(`${BASE}/gen-${g}/`) || k.endsWith("/current.json"));
test("DIR-001: a file changed while it was saved, still good JSON with the same number of entries: refused, the data in use as it was", async () => {
  for (const [file, from, to] of [["A.json", "3000", "9000"], ["B.json", "4800", "5800"], ["B.json", "KBBB", "KBBC"], ["manifest.json", '"airports":2', '"airports":3']]) {
    const fm = memFS(); await D(fm).install(fm, built(G1), null); const was = snap(fm, G1), w = fm.writeString;
    fm.writeString = (p, t) => w(p, p.endsWith(`gen-${G2}/${file}`) ? t.replace(from, to) : t);
    await assert.rejects(D(fm).install(fm, built(G2), G1), (e) => e.stage === "write", `${file} ${to}`);
    assert.deepEqual(snap(fm, G1), was, file); assert.ok(!fm.dirs.has(`${BASE}/gen-${G2}`)); assert.equal((await look(fm)).elevFt, 3000);
  }
});
test("DIR-001: a file that changes after the install is never used: the previous data, or none, instead; the position index too", async () => {
  const fm = memFS(); await D(fm).install(fm, setElev(G1, 3000), null); await D(fm).install(fm, setElev(G2, 3100), G1);
  assert.equal((await look(fm)).elevFt, 3100);
  const good = fm.files.get(at(G2, "A.json")); fm.files.set(at(G2, "A.json"), good.replace("3100", "9100")); assert.equal((await look(fm)).elevFt, 3000);
  fm.files.set(at(G2, "A.json"), good.replace('"KAAA":', '"KAAB":')); assert.equal((await look(fm)).elevFt, 3000, "its code damaged: not 'no such airport'");
  fm.files.set(at(G1, "A.json"), fm.files.get(at(G1, "A.json")).replace("3000", "9000")); assert.equal(await look(fm), null, "both damaged: none");
  assert.equal((await look(fm, "KBBB")).gen, G2, "the other files stay in use");
  const ix = () => loadCore(["core/airport.js"], ["airportIndex"], { FileManager: { iCloud: () => fm, local: () => memFS() }, args: { widgetParameter: "" }, Request: class {}, Date }, { remainingS: () => 20 }).airportIndex();
  fm.files.set(at(G2, "A.json"), good); fm.files.set(at(G2, "index.json"), fm.files.get(at(G2, "index.json")).replace("35,", "55,")); same((await ix()).map((e) => [...e]).sort(), [["KAAA", 35, -100], ["KBBB", 36, -100]]);
});
test("DIR-001, protection: data installed by an older Airport Directory (no SHA-256 in its manifest) is still read", async () => {
  const fm = memFS(); gen(fm, G1, { KAAA: [35, -100, 3000, RW(), "KAAA"] }); put(fm, `${BASE}/current.json`, { schema: 2, gen: G1, previous: null }); assert.equal((await look(fm)).lat, 35);
});
test("a damaged or missing pointer: only data this device has seen in use, never a folder that was never switched to", async () => {
  for (const bad of ["{", null, '{"gen":5}']) {
    const fm = memFS(), local = memFS(); await D(fm).install(fm, setElev(G1, 3000), null); await D(fm).install(fm, setElev(G2, 3100), G1);
    // A complete folder of an update that stopped before the switch
    const other = memFS(); await D(other).install(other, setElev(G3, 5000), null); for (const [k, v] of other.files) if (k.includes(G3)) fm.files.set(k, v); fm.dirs.add(`${BASE}/gen-${G3}`);
    const lose = () => (bad === null ? fm.files.delete(`${BASE}/current.json`) : fm.files.set(`${BASE}/current.json`, bad));
    const ptr = fm.files.get(`${BASE}/current.json`); lose(); assert.equal(await look(fm, "KAAA", memFS()), null, `${bad}: never seen on this device`);
    fm.files.set(`${BASE}/current.json`, ptr); assert.equal((await look(fm, "KBBB", local)).gen, G2); lose(); assert.equal((await look(fm, "KAAA", local)).elevFt, 3100, String(bad));
    // Its file damaged too: this device's own copy of the airport, then the previous data
    fm.files.set(at(G2, "A.json"), "{"); assert.equal((await look(fm, "KAAA", local)).elevFt, 3100); const c = [...local.files.keys()].find((k) => /KAAA/.test(k));
    local.files.set(c, local.files.get(c).replace("3100", "9100")); assert.equal((await look(fm, "KAAA", local)).elevFt, 3000, "a copy that changed since isn't used either");
  }
});
test("a pointer that can't be written: the old one is put back, the new folder dropped, nothing in use changed", async () => {
  const fm = memFS(); await D(fm).install(fm, built(G1), null); const was = snap(fm, G1), w = fm.writeString; let n = 0;
  fm.writeString = (p, t) => (p.endsWith("/current.json") && !n++ ? w(p, t.slice(0, 20)) : w(p, t));
  await assert.rejects(D(fm).install(fm, built(G2), G1), (e) => e.stage === "write"); assert.deepEqual(snap(fm, G1), was); assert.ok(!fm.dirs.has(`${BASE}/gen-${G2}`));
  fm.writeString = (p, t) => { if (p.endsWith("/current.json")) { w(p, "{"); throw new Error("disk full"); } w(p, t); };
  await assert.rejects(D(fm).install(fm, built(G2), G1), (e) => e.stage === "switch");      // couldn't be put back either: said
  assert.ok(fm.files.has(at(G1, "A.json")) && fm.files.has(at(G2, "A.json")));
});
test("the previous data kept beside a new install is a whole one: not the damaged one just replaced", async () => {
  const fm = memFS(); await D(fm).install(fm, setElev(G1, 3000), null); await D(fm).install(fm, setElev(G2, 3100), G1); fm.files.set(at(G2, "B.json"), fm.files.get(at(G2, "B.json")).replace("36", "46"));
  await D(fm).install(fm, setElev(G3, 3200), G2); assert.equal(JSON.parse(fm.files.get(`${BASE}/current.json`)).previous, G1); assert.ok(fm.files.has(at(G1, "A.json")) && !fm.files.has(at(G2, "A.json")));
  const ok = memFS(); await D(ok).install(ok, built(G1), null); await D(ok).install(ok, built(G2), G1); await D(ok).install(ok, built(G3), G2); assert.equal(JSON.parse(ok.files.get(`${BASE}/current.json`)).previous, G2);
});

// ---------- Step 5 review follow-up (27 Dec 2026): S5-F01, S5-F02 ----------
// Two storage places with their own folder, as on a phone; off: iCloud turned off
const cloudFS = () => { const fm = memFS(), re = (p) => p.replace(/^\/icloud/, "/docs"); fm.documentsDirectory = () => "/icloud";
  for (const k of ["fileExists", "isDirectory", "readString", "remove", "listContents", "createDirectory", "isFileDownloaded"]) { const f = fm[k]; fm[k] = (p) => f(re(p)); } const w = fm.writeString; fm.writeString = (p, t) => w(re(p), t); return fm; };
const FMS = (cloud, local) => ({ iCloud: () => { if (!cloud) throw new Error("iCloud off"); return cloud; }, local: () => local });
const put2 = (cloud, local, fm, b, start) => loadCore(["core/airport-codes.js", "core/airport-data.js", "core/airport-import.js", "widgets/directory/install.js"], ["install"], { NET_OK: () => true, FileManager: FMS(cloud, local) }).install(fm, b, start);
const see = (cloud, local, id = "KAAA") => loadCore(["core/airport.js"], ["loadOffline"], { FileManager: FMS(cloud, local), args: { widgetParameter: "" }, Request: class {}, Date }).loadOffline(id);
const noCopies = (fm) => { for (const k of [...fm.files.keys()]) if (/airport-copies|KAAA/.test(k)) fm.files.delete(k); };
const edit = (fm, path, f) => { const j = JSON.parse(fm.files.get(path)); fm.files.set(path, JSON.stringify(f(j) || j)); };
const PTR = `${BASE}/current.json`, hexOf = async (t) => (await import("node:crypto")).createHash("sha256").update(t).digest("hex");
test("S5-F01: new data whose SHA-256 list is missing, malformed, incomplete or rewritten: never read as older data", async () => {
  const cut = (k) => (m) => { delete m[k]; }, set = (v) => (m) => { m.sha256 = v; };
  for (const [what, f] of [["removed", cut("sha256")], ["null", set(null)], ["empty text", set("")], ["false", set(false)], ["0", set(0)], ["a list", set([])], ["text", set("abc")], ["{}", set({})],
    ["one file's missing", (m) => { delete m.sha256.B; }], ["not hex", (m) => { m.sha256.B = "zz"; }], ["null inside", (m) => { m.sha256.A = null; }], ["marker and list removed", (m) => { delete m.sha256; delete m.integrity; }],
    ["rewritten to fit the changed file", async (m, t) => { m.sha256.A = await hexOf(t); }]]) for (const seen of [true, false]) {
    const fm = memFS(), local = memFS(); await put2(fm, local, fm, setElev(G1, 3000), null); await put2(fm, local, fm, setElev(G2, 3100), G1);
    const t = fm.files.get(at(G2, "A.json")).replace("3100", "9100"), mp = at(G2, "manifest.json"), m = JSON.parse(fm.files.get(mp)); await f(m, t); fm.files.set(at(G2, "A.json"), t); fm.files.set(mp, JSON.stringify(m));
    noCopies(local); assert.equal((await see(fm, seen ? local : memFS())).elevFt, 3000, `${what}, ${seen ? "seen before" : "new device"}`);
  }
});
test("S5-F01: the pointer's own record of the manifest: missing, malformed or for another file: that generation isn't trusted", async () => {
  for (const [what, f] of [["wrong", (p) => { p.manifests[G2] = "0".repeat(64); }], ["not hex", (p) => { p.manifests[G2] = "x"; }], ["null", (p) => { p.manifests[G2] = null; }], ["this one's missing", (p) => { delete p.manifests[G2]; }], ["not a list", (p) => { p.manifests = "x"; }], ["removed", (p) => { delete p.manifests; }]]) {
    const fm = memFS(), local = memFS(); await put2(fm, local, fm, setElev(G1, 3000), null); await put2(fm, local, fm, setElev(G2, 3100), G1); edit(fm, PTR, f);
    fm.files.set(at(G2, "A.json"), fm.files.get(at(G2, "A.json")).replace("3100", "9100")); edit(fm, at(G2, "manifest.json"), (m) => { delete m.sha256; delete m.integrity; });
    const a = await see(fm, local), b = await see(fm, memFS()); assert.equal(a.elevFt, 3000, what); assert.ok(b === null || b.elevFt === 3000, `${what}, new device`);
  }
});
test("S5-F01, protection: real older data stays readable: beside new data, after the update, and when an older Airport Directory switches back", async () => {
  const fm = memFS(), local = memFS(); gen(fm, G1, { KAAA: [35, -100, 3000, RW(), "KAAA"], KBBB: [36, -100, 3000, RW(), "KBBB"] }); put(fm, PTR, { schema: 2, gen: G1, previous: null });
  assert.equal((await see(fm, local)).elevFt, 3000); await put2(fm, local, fm, setElev(G2, 3100), G1); assert.equal((await see(fm, local)).elevFt, 3100);
  fm.files.set(at(G2, "A.json"), "{"); noCopies(local); assert.equal((await see(fm, local)).elevFt, 3000, "the older generation is still the fallback");
  const g2 = memFS(), l2 = memFS(); await put2(g2, l2, g2, setElev(G2, 3100), null); gen(g2, G3, { KAAA: [35, -100, 3200, RW(), "KAAA"] }); put(g2, PTR, { schema: 2, gen: G3, previous: G2 });
  assert.equal((await see(g2, l2)).elevFt, 3200, "an older script's own update"); g2.files.set(at(G3, "A.json"), "{"); noCopies(l2); assert.equal((await see(g2, l2)).elevFt, 3100);
});
test("S5-F02: what was in use in one storage place never authorizes the other's folder, same name or not", async () => {
  const stray = async (to, g) => { const o = memFS(); await put2(null, o, o, setElev(g, 5000), null); for (const [k, v] of o.files) if (k.includes("/gen-")) to.files.set(k, v); for (const d of [BASE, `${BASE}/gen-${g}`]) to.dirs.add(d); };
  for (const ptr of [null, "{", '{"gen":5}']) {
    // In use in iCloud; the device has a folder with the same name from an update that never switched; then iCloud is turned off
    let c = cloudFS(), l = memFS(); await put2(c, l, c, setElev(G3, 3000), null); assert.equal((await see(c, l, "KBBB")).elevFt === undefined, false); await stray(l, G3); if (ptr) l.files.set(PTR, ptr); noCopies(l);
    assert.equal(await see(null, l), null, `local, pointer ${ptr}`); assert.equal((await see(c, l)).elevFt, 3000, "iCloud on again");
    // The other way round
    c = cloudFS(); l = memFS(); await put2(null, l, l, setElev(G3, 3000), null); await see(null, l, "KBBB"); await stray(c, G3); if (ptr) c.files.set(PTR, ptr); noCopies(l);
    assert.equal((await see(c, l)).elevFt, 3000, `iCloud, pointer ${ptr}`);
  }
});
test("S5-F02: a damaged pointer: a folder of the same name with other contents isn't the one that was in use; the right one still is", async () => {
  const fm = memFS(), local = memFS(); await put2(fm, local, fm, setElev(G2, 3000), null); await see(fm, local, "KBBB"); fm.files.set(PTR, "{"); noCopies(local); assert.equal((await see(fm, local)).elevFt, 3000);
  const o = memFS(); await put2(o, memFS(), o, setElev(G2, 5000), null); for (const [k, v] of o.files) if (k.includes("/gen-")) fm.files.set(k, v); noCopies(local); assert.equal(await see(fm, local), null);
  // The same for older data (no SHA-256 list): the manifest it had is remembered too
  const old = memFS(), l2 = memFS(); gen(old, G1, { KAAA: [35, -100, 3000, RW(), "KAAA"] }); put(old, PTR, { schema: 2, gen: G1, previous: null }); await see(old, l2, "KBBB"); old.files.set(PTR, "{"); assert.equal((await see(old, l2)).elevFt, 3000);
  noCopies(l2); edit(old, at(G1, "manifest.json"), (m) => { m.airports = 7; }); assert.equal(await see(old, l2), null);
});
test("S5-F02: an update interrupted at any step, then a damaged pointer: only the data that was in use", async () => {
  for (let stop = 1; stop <= 6; stop++) {
    const fm = memFS(), local = memFS(); await put2(fm, local, fm, setElev(G1, 3000), null); const w = fm.writeString, rm = fm.remove; let n = 0;
    fm.writeString = (p, t) => { if (p.startsWith("/docs/Airport Data/") && ++n >= stop) { throw new Error("stopped"); } w(p, t); }; fm.remove = () => { throw new Error("stopped"); };   // the app was closed: nothing cleaned up
    await assert.rejects(put2(fm, local, fm, setElev(G2, 5000), G1).then(() => { if (n < stop) throw new Error("finished"); })); fm.writeString = w; fm.remove = rm;
    if (JSON.parse(fm.files.get(PTR)).gen !== G1) continue; fm.files.set(PTR, "{"); noCopies(local); assert.equal((await see(fm, local)).elevFt, 3000, `stopped at write ${stop}`); assert.equal(await see(fm, memFS()), null);
  }
});

// ---------- Step 5 closing verification (27 Dec 2026): S5-F05, S5-F06 ----------
const strip = (m) => { delete m.sha256; delete m.integrity; };
const twoGens = async () => { const fm = memFS(), local = memFS(); await put2(fm, local, fm, setElev(G1, 3000), null); await put2(fm, local, fm, setElev(G2, 3100), G1); return [fm, local]; };
const GONE = { "its file missing": (fm, g) => fm.files.delete(at(g, "A.json")), "its file damaged": (fm, g) => fm.files.set(at(g, "A.json"), "{"), "its manifest missing": (fm, g) => fm.files.delete(at(g, "manifest.json")), "its folder gone": (fm, g) => fm.remove(`${BASE}/gen-${g}`) };
test("S5-F05: the previous generation, its manifest's SHA-256 gone from current.json, on a device that never saw it: never read as older data", async () => {
  for (const [how, gone] of Object.entries(GONE)) for (const [what, f] of [["marks removed", strip], ["list fits the changed file", async (m, t) => { m.sha256.A = await hexOf(t); }], ["list null", (m) => { m.sha256 = null; }]])
    for (const [entry, p] of [["missing", (j) => { delete j.manifests[G1]; }], ["null", (j) => { j.manifests[G1] = null; }], ["not hex", (j) => { j.manifests[G1] = "x"; }]]) {
      const [fm, local] = await twoGens(), t = fm.files.get(at(G1, "A.json")).replace("3000", "9000"), m = JSON.parse(fm.files.get(at(G1, "manifest.json"))); await f(m, t);
      fm.files.set(at(G1, "A.json"), t); fm.files.set(at(G1, "manifest.json"), JSON.stringify(m)); edit(fm, PTR, p); const why = `${how}, ${what}, entry ${entry}`;
      assert.equal((await see(fm, memFS())).elevFt, 3100, `the current one stays in use: ${why}`);
      gone(fm, G2); assert.equal(await see(fm, memFS()), null, why); noCopies(local); assert.equal(await see(fm, local), null, `seen before: ${why}`);
    }
});
test("S5-F05: only that SHA-256 is gone and the previous data is whole: used where the device remembers it, not where nothing can confirm it", async () => {
  const [fm, local] = await twoGens(); edit(fm, PTR, (j) => { delete j.manifests[G1]; }); GONE["its file missing"](fm, G2); noCopies(local);
  assert.equal((await see(fm, local)).elevFt, 3000); assert.equal(await see(fm, memFS()), null);
  const [ok] = await twoGens(); GONE["its file missing"](ok, G2); assert.equal((await see(ok, memFS())).elevFt, 3000, "with it: used on any device");
});
test("S5-F05: real older data as the previous generation: named as such in current.json, still the fallback on any device; without that, refused", async () => {
  const make = async () => { const fm = memFS(); gen(fm, G1, { KAAA: [35, -100, 3000, RW(), "KAAA"], KBBB: [36, -100, 3000, RW(), "KBBB"] }); put(fm, PTR, { schema: 2, gen: G1, previous: null }); await put2(fm, memFS(), fm, setElev(G2, 3100), G1); return fm; };
  for (const gone of Object.values(GONE)) { const fm = await make(); gone(fm, G2); assert.equal((await see(fm, memFS())).elevFt, 3000); }
  for (const f of [(j) => { delete j.older; }, (j) => { j.older = "x"; }, (j) => { j.older[G1] = "x"; }, (j) => { j.older[G1] = "0".repeat(64); }]) { const fm = await make(); edit(fm, PTR, f); assert.equal((await see(fm, memFS())).elevFt, 3100); GONE["its file missing"](fm, G2); assert.equal(await see(fm, memFS()), null, String(f)); }
  const fm = await make(); edit(fm, at(G1, "manifest.json"), (m) => { m.airports = 9; }); GONE["its file missing"](fm, G2); assert.equal(await see(fm, memFS()), null, "its manifest changed since");
  // Older data still named by an older script's current.json: no marks anywhere, read as before
  const o = memFS(); for (const g of [G1, G2]) gen(o, g, { KAAA: [35, -100, g === G1 ? 3000 : 3100, RW(), "KAAA"] }); put(o, PTR, { schema: 2, gen: G2, previous: G1 }); GONE["its file missing"](o, G2); assert.equal((await see(o, memFS())).elevFt, 3000);
});
const IDX = "/docs/notam-airport-index.json", spots = async (cloud, local) => { const a = await loadCore(["core/airport.js"], ["airportIndex"], { FileManager: FMS(cloud, local), args: { widgetParameter: "" }, Request: class {}, Date }, { remainingS: () => 20 }).airportIndex(); return a && [...a].map((e) => [...e]).sort(); };
const RIGHT = [["KAAA", 35, -100], ["KBBB", 36, -100]];
test("S5-F06: the saved position list for NEAREST: changed, or its SHA-256 missing or wrong: built again from checked data, never used", async () => {
  for (const [what, f] of [["a coordinate", (j) => { j.a[0][1] = 45; }], ["two swapped", (j) => { [j.a[0][1], j.a[1][1]] = [j.a[1][1], j.a[0][1]]; }], ["a code", (j) => { j.a[0][0] = "KZZZ"; }], ["one dropped", (j) => { j.a.pop(); }], ["changed, SHA-256 removed", (j) => { delete j.sum; j.a[0][1] = 45; }], ["changed, SHA-256 null", (j) => { j.sum = null; j.a[0][1] = 45; }], ["changed, SHA-256 empty", (j) => { j.sum = ""; j.a[0][1] = 45; }],
    ["changed, SHA-256 of the list alone", async (j) => { j.a[0][1] = 45; j.sum = await hexOf(JSON.stringify(j.a)); }]]) {
    const [fm, local] = await twoGens(); same(await spots(fm, local), RIGHT); const good = local.files.get(IDX), j = JSON.parse(good); await f(j); local.files.set(IDX, JSON.stringify(j));
    same(await spots(fm, local), RIGHT, what); assert.equal(local.files.get(IDX), good, `${what}: saved again`);
  }
  // A list saved by an older widget (no SHA-256): built again once
  const [fm, local] = await twoGens(); local.files.set(IDX, JSON.stringify({ v: 2, updated: G2, a: [["KAAA", 45, -100], ["KBBB", 36, -100]] })); same(await spots(fm, local), RIGHT);
});
test("S5-F06: offline: a good list works without the airport files; a changed one is rebuilt from what's on the device, or not used at all", async () => {
  const cut = (fm, files) => { fm.isFileStoredIniCloud = () => true; fm.isFileDownloaded = (p) => !files.some((x) => p.endsWith(x)); }, spoil = (local) => edit(local, IDX, (j) => { j.a[0][1] = 45; }), S = ["/A.json", "/B.json"];
  let [fm, local] = await twoGens(); await spots(fm, local); cut(fm, [...S, "/index.json"]); same(await spots(fm, local), RIGHT, "good list, files not on the device");
  spoil(local); assert.equal(await spots(fm, local), null, "changed list, nothing to rebuild from: none, not a wrong one");
  [fm, local] = await twoGens(); await spots(fm, local); cut(fm, S); spoil(local); same(await spots(fm, local), RIGHT, "from the generation's own list");
  [fm, local] = await twoGens(); await spots(fm, local); cut(fm, ["/index.json"]); spoil(local); same(await spots(fm, local), RIGHT, "from the airport files");
  [fm, local] = await twoGens(); await spots(fm, local); fm.files.set(at(G2, "index.json"), fm.files.get(at(G2, "index.json")).replace("35,", "55,")); fm.files.set(at(G2, "B.json"), "{"); spoil(local); same(await spots(fm, local), RIGHT, "the newer data damaged too: from the previous generation");
});
test("S5-F06: a list made from one storage place isn't used for the other's data of the same name", async () => {
  const c = cloudFS(), l = memFS(), b = built(G3); b.shards.A.KAAA[0] = 45; await put2(c, l, c, b, null); same((await spots(c, l))[0], ["KAAA", 45, -100]);
  await put2(null, l, l, built(G3), null); same(await spots(null, l), RIGHT);
});
test("S5-F05: this device's own copy of an airport: its SHA-256 removed with a changed value: not used", async () => {
  const [fm, local] = await twoGens(); await see(fm, local); const k = [...local.files.keys()].find((x) => /KAAA/.test(x)); assert.ok(k);
  for (const f of [(j) => { delete j.sum; }, (j) => { j.sum = null; }, () => {}]) { edit(local, k, (j) => { j.rec[2] = 9100; f(j); }); assert.equal((await see(fm, local)).elevFt, 3100); }
});
test("S5-F05: a new install never vouches for a previous generation that's already damaged", async () => {
  for (const f of [strip, (m) => { m.sha256 = null; }, (m) => { m.sha256.A = "0".repeat(64); }]) {
    const fm = memFS(); await put2(fm, memFS(), fm, setElev(G2, 3100), null); fm.files.set(at(G2, "A.json"), fm.files.get(at(G2, "A.json")).replace("3100", "9100")); edit(fm, at(G2, "manifest.json"), f);
    await put2(fm, memFS(), fm, setElev(G3, 3200), G2); const p = JSON.parse(fm.files.get(PTR)); assert.ok(!(G2 in p.manifests) && !(G2 in p.older)); assert.equal((await see(fm, memFS())).elevFt, 3200);
    GONE["its file missing"](fm, G3); assert.equal(await see(fm, memFS()), null);
  }
});
