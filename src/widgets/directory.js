// Airport Directory — offline airport data for the TDW widgets (Scriptable)
// Run this once in the Scriptable app (tap ▶︎), then again every few months.
// It downloads the free OurAirports database (ourairports.com: US airports with
// elevation, runways, surfaces, headings and displaced thresholds), keeps the US
// airports and saves them in small files in Scriptable's iCloud folder
// ("Airport Data" folder), so iPhone and iPad both get them. The TDW widgets look
// airports up there first and only go online for airports it doesn't have.
// Advisory only: OurAirports is not FAA-verified and not a navigation database.
//
// Safe updates: both files are checked completely (HTTP status, columns, complete records,
// counts, airports and runways matching) before anything is written; the new data goes into its
// own folder, every file is read back, and only then does "current.json" switch to it. The
// previous data is kept, so an interrupted or failed update never leaves the widgets without data.
// Layout and record format: src/core/airport-data.js.
//
// Not a widget: run it in the app. It takes 10–30 seconds.

const COUNTRIES = ["US"];          // add e.g. "CA", "MX", "BS" if you fly there
const TYPES = ["small_airport", "medium_airport", "large_airport"]; // no heliports / seaplane bases
const SOURCES = [
  "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/",
  "https://davidmegginson.github.io/ourairports-data/",
];
let NET_OK = () => true;           // used by the shared reader (no time limit here)

//@include {"file": "core/airport-data.js"}

//@include {"file": "core/airport-import.js"}

// One file, with its HTTP status and Last-Modified date. Throws on a failed request.
async function download(base, name) {
  const req = new Request(base + name);
  req.timeoutInterval = 120;
  const text = await req.loadString();
  const res = req.response || {};
  const status = num(res.statusCode);
  if (status !== null && status !== 200) throw new Error(`${name}: HTTP ${status}`);
  const h = res.headers || {};
  const modified = h["Last-Modified"] || h["last-modified"] || null;
  return { text, modified };
}

// Both files from the same source (so they belong together), first source that answers fully
async function downloadBoth() {
  const errors = [];
  for (const base of SOURCES) {
    try {
      const a = await download(base, "airports.csv");
      const r = await download(base, "runways.csv");
      return { base, a, r };
    } catch (e) { errors.push(`${base}: ${e.message || e}`); }
  }
  throw Object.assign(new Error(`Download failed: ${errors.join("; ")}`), { stage: "download" });
}

// Counts of the data in use (to catch a much smaller, broken download)
async function inUse(fm) {
  const s = (await airportDataSources(fm)).find((x) => x.meta);
  return s ? { airports: num(s.meta.airports), runways: s.schema === 2 ? num(s.meta.runways) : null } : {};
}

// Writes a generation, reads it back, then switches current.json to it. Returns the folder's size.
async function install(fm, built) {
  const base = fm.joinPath(fm.documentsDirectory(), AIRPORT_DATA_DIR);
  if (!fm.fileExists(base)) fm.createDirectory(base, true);
  const gen = built.manifest.gen, dir = fm.joinPath(base, `gen-${gen}`);
  let bytes = 0;
  try {
    if (fm.fileExists(dir)) fm.remove(dir);
    fm.createDirectory(dir, true);
    for (const [c, shard] of Object.entries(built.shards)) {
      const s = JSON.stringify(shard);
      bytes += s.length;
      fm.writeString(fm.joinPath(dir, `${c}.json`), s);
    }
    // Every file read back and complete before the manifest (which makes the folder usable)
    for (const [c, n] of Object.entries(built.manifest.files)) {
      const back = JSON.parse(fm.readString(fm.joinPath(dir, `${c}.json`)));
      if (Object.keys(back).length !== n) throw new Error(`${c}.json: ${Object.keys(back).length} of ${n} entries written`);
    }
    fm.writeString(fm.joinPath(dir, "manifest.json"), JSON.stringify(built.manifest));
    if (JSON.parse(fm.readString(fm.joinPath(dir, "manifest.json"))).gen !== gen) throw new Error("manifest not written");
  } catch (e) {
    try { if (fm.fileExists(dir)) fm.remove(dir); } catch (e2) { /* left for the next run to replace */ }
    throw Object.assign(new Error(`Couldn't save the new data (${e.message || e})`), { stage: "write" });
  }
  // Switch: the previous generation stays as the fallback
  const ptrPath = fm.joinPath(base, "current.json");
  const old = await dataJson(fm, ptrPath);
  const previous = old && genOk(old.gen) && old.gen !== gen ? old.gen : null;
  try {
    fm.writeString(ptrPath, JSON.stringify({ schema: AIRPORT_DATA_SCHEMA, gen, previous, switched: new Date().toISOString() }));
    if (JSON.parse(fm.readString(ptrPath)).gen !== gen) throw new Error("not confirmed");
  } catch (e) {
    throw Object.assign(new Error(`The new data was saved but the switch to it wasn't confirmed (${e.message || e})`), { stage: "switch" });
  }
  // Older generations removed only now; the schema 1 files stay for scripts not yet updated
  try {
    for (const n of fm.listContents(base)) {
      if (/^gen-/.test(n) && n !== `gen-${gen}` && n !== `gen-${previous}`) { try { fm.remove(fm.joinPath(base, n)); } catch (e) { /* next run */ } }
    }
  } catch (e) { /* next run */ }
  // The data folders much older versions used (one had this script's name and showed up as a
  // second "Airport Directory" in Scriptable)
  for (const oldName of ["Airport Directory", "TDW Airports"]) {
    const o = fm.joinPath(fm.documentsDirectory(), oldName);
    try { if (fm.fileExists(o) && fm.isDirectory(o)) fm.remove(o); } catch (e) { /* leave it */ }
  }
  return { bytes, previous };
}

async function run() {
  let fm, icloud = true;
  try { fm = FileManager.iCloud(); fm.documentsDirectory(); } catch (e) { fm = FileManager.local(); icloud = false; }
  const d = await downloadBoth();
  const now = Date.now();
  const gen = new Date(now).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const built = buildAirportData(d.a.text, d.r.text, {
    countries: COUNTRIES, types: TYPES, prev: await inUse(fm), gen, now,
    sourceUrl: d.base, sourceModified: { airports: d.a.modified, runways: d.r.modified },
  });
  if (!built.ok) throw Object.assign(new Error(`The download didn't pass the checks: ${built.problems.join("; ")}`), { stage: "validate" });
  const r = await install(fm, built);
  return { m: built.manifest, bytes: r.bytes, icloud };
}

const al = new Alert();
try {
  const { m, bytes, icloud } = await run();
  const rej = Object.values(m.validation.rejected).reduce((x, y) => x + y, 0);
  al.title = "Airport Directory updated";
  al.message = `${m.airports.toLocaleString("en-US")} airports, ${m.runways.toLocaleString("en-US")} runways (${(bytes / 1e6).toFixed(1)} MB) ` +
    `${icloud ? "to iCloud. Your other devices will get them too." : "on this device. Run this on your other devices as well."}` +
    `\n${rej ? `${rej.toLocaleString("en-US")} records or values not used (details in manifest.json). ` : ""}` +
    `${m.ambiguousCodes ? `${m.ambiguousCodes} codes shared by several airports: use the ICAO or FAA code for those. ` : ""}` +
    `\nSource: OurAirports, downloaded ${new Date(m.downloaded).toLocaleDateString()}. Not FAA-verified: advisory only.`;
} catch (e) {
  al.title = "Update failed";
  const intact = e.stage === "switch"
    ? "Both the new and the previous data are complete; the widgets use one or the other until this runs again."
    : "Nothing in use was changed: the widgets keep using the data they have.";
  al.message = `${e.message || e}\n${intact}${e.stage === "download" ? "\nCheck the internet connection and try again." : ""}`;
}
al.addAction("OK");
await al.present();
Script.complete();
