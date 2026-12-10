// Airport Directory — offline airport data for the TDW widgets (Scriptable)
// Run this once in the Scriptable app (tap ▶︎), then again every few months.
// It downloads the FAA's airport data (NASR: US airports with runways, declared distances,
// displaced thresholds and magnetic variation), as converted and published by this repo's GitHub
// job every 28-day cycle, and the free OurAirports database (ourairports.com), which fills in
// airports the FAA data doesn't have. Both are saved in small files in Scriptable's iCloud folder
// ("Airport Data" folder), so iPhone and iPad both get them. The TDW widgets look airports up
// there first and only go online for airports it doesn't have.
// Advisory only: not a certified navigation database; check official sources and NOTAMs.
//
// Safe updates: the FAA set is checked against its manifest (size, SHA-256, counts, cycle); the
// OurAirports files are checked completely (HTTP status, columns, complete records,
// counts, airports and runways matching) before anything is written; the new data goes into its
// own folder, every file is read back, and only then does "current.json" switch to it. The
// previous data is kept, so an interrupted or failed update never leaves the widgets without data.
// One source failing: the other is installed alone only when the data in use doesn't have the failed
// one (a first run); otherwise nothing changes, so FAA data is never replaced by OurAirports alone.
// Layout and record format: src/core/airport-data.js.
//
// Not a widget: run it in the app. It takes 10–30 seconds.

const COUNTRIES = ["US"];          // add e.g. "CA", "MX", "BS" if you fly there
const TYPES = ["small_airport", "medium_airport", "large_airport"]; // no heliports / seaplane bases
const SOURCES = [
  "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/",
  "https://davidmegginson.github.io/ourairports-data/",
];
const FAA_RELEASES = "https://api.github.com/repos/mattbrister82/TDW-widgets/releases?per_page=30";
let NET_OK = () => true;           // used by the shared reader (no time limit here)

//@include {"file": "core/airport-data.js"}

//@include {"file": "core/airport-import.js"}

//@include {"file": "core/airport-faa.js"}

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

// The FAA set: newest release, its manifest, then the set, checked. Throws with stage "faa".
async function downloadFaa(prevCycle) {
  const get = async (url, json) => {
    const req = new Request(url);
    req.timeoutInterval = 120;
    req.headers = { "User-Agent": "TDW-widgets Airport Directory", Accept: json ? "application/vnd.github+json" : "*/*" };
    const text = await req.loadString();
    const status = num((req.response || {}).statusCode);
    if (status !== null && status !== 200) throw new Error(`HTTP ${status}`);
    return text;
  };
  try {
    const rel = pickFaaRelease(JSON.parse(await get(FAA_RELEASES, true)));
    if (!rel) throw new Error("no published FAA data set found");
    const manifest = JSON.parse(await get(rel.manifestUrl, false));
    const text = await get(rel.setUrl, false);
    const c = checkFaaSet(text, manifest, prevCycle);
    if (!c.ok) throw new Error(c.problems.join("; "));
    return { set: c.set, manifest, tag: rel.tag };
  } catch (e) { throw Object.assign(new Error(`FAA data: ${e.message || e}`), { stage: "faa" }); }
}

// The data in use: OurAirports counts (to catch a much smaller, broken download), FAA cycle
async function inUse(fm) {
  const s = (await airportDataSources(fm)).find((x) => x.meta);
  if (!s) return { oa: {}, faa: null, hasOa: false };
  if (s.schema === 3) {
    const src = s.meta.sources || {};
    return { oa: src.oa ? { airports: num(src.oa.airports), runways: num(src.oa.runways) } : {}, hasOa: !!src.oa,
      faa: src.faa || null };
  }
  return { oa: { airports: num(s.meta.airports), runways: s.schema === 2 ? num(s.meta.runways) : null }, faa: null, hasOa: true };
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
  const now = Date.now();
  const gen = new Date(now).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const cur = await inUse(fm);
  // OurAirports
  let oa = null, oaErr = null;
  try {
    const d = await downloadBoth();
    const built = buildAirportData(d.a.text, d.r.text, {
      countries: COUNTRIES, types: TYPES, prev: cur.oa, gen, now,
      sourceUrl: d.base, sourceModified: { airports: d.a.modified, runways: d.r.modified },
    });
    if (!built.ok) throw new Error(`OurAirports didn't pass the checks: ${built.problems.join("; ")}`);
    oa = built;
  } catch (e) { oaErr = e.message || String(e); }
  // FAA
  let faa = null, faaErr = null;
  try { faa = await downloadFaa(cur.faa && cur.faa.cycle); } catch (e) { faaErr = e.message || String(e); }
  if (!oa && !faa) throw Object.assign(new Error(`${faaErr}\n${oaErr}`), { stage: "download" });
  // One failed: only when the data in use doesn't have that source either (never a downgrade)
  if (!faa && cur.faa) throw Object.assign(new Error(`${faaErr}\n(OurAirports alone would replace the FAA data in use: not installed)`), { stage: "validate" });
  if (!oa && cur.hasOa) throw Object.assign(new Error(`${oaErr}\n(FAA data alone would drop the OurAirports airports in use: not installed)`), { stage: "validate" });
  const merged = mergeAirportData(oa && oa.shards, faa && faa.set);
  const st = merged.stats;
  const manifest = {
    schema: AIRPORT_DATA_SCHEMA, gen, downloaded: new Date(now).toISOString(),
    source: [faa ? `FAA NASR ${faa.set.cycle} (via ${faa.tag})` : null, oa ? "OurAirports (ourairports.com, public domain): not FAA-verified" : null].filter(Boolean).join(" + "),
    sources: {
      faa: faa ? { cycle: faa.set.cycle, effective: faa.set.effective, built: faa.set.built, release: faa.tag, sha256: faa.manifest.sha256,
        airports: st.faaAirports, runways: st.faaRunways } : null,
      oa: oa ? { sourceUrl: oa.manifest.sourceUrl, sourceModified: oa.manifest.sourceModified, airports: oa.manifest.airports, runways: oa.manifest.runways,
        kept: st.oaAirports, matchedToFaa: st.oaMatched, validation: oa.manifest.validation, rejectedSample: oa.manifest.rejectedSample } : null,
      faaError: faaErr, oaError: oaErr,
    },
    countries: COUNTRIES, types: TYPES,
    airports: st.faaAirports + st.oaAirports, runways: st.faaRunways + st.oaRunways, ambiguousCodes: st.ambiguous,
    files: Object.fromEntries(Object.entries(merged.shards).map(([c, x]) => [c, Object.keys(x).length])),
  };
  const r = await install(fm, { shards: merged.shards, manifest });
  return { m: manifest, oa, faa, bytes: r.bytes, icloud };
}

const al = new Alert();
try {
  const { m, oa, faa, bytes, icloud } = await run();
  const f = (n) => Number(n).toLocaleString("en-US");
  const s = m.sources;
  const rej = oa ? Object.values(oa.manifest.validation.rejected).reduce((x, y) => x + y, 0) : 0;
  al.title = "Airport Directory updated";
  al.message = `${f(m.airports)} airports, ${f(m.runways)} runways (${(bytes / 1e6).toFixed(1)} MB) ` +
    `${icloud ? "to iCloud. Your other devices will get them too." : "on this device. Run this on your other devices as well."}` +
    (s.faa ? `\nFAA data: cycle ${s.faa.cycle}, ${f(s.faa.airports)} airports, ${f(s.faa.runways)} runways (checked against its SHA-256).` : `\nFAA data not added: ${s.faaError}`) +
    (s.oa ? `\nOurAirports: ${f(s.oa.kept)} airports the FAA data doesn't have` + `, downloaded ${new Date(m.downloaded).toLocaleDateString()} (not FAA-verified).`
      : `\nOurAirports not added: ${s.oaError}`) +
    `\n${rej ? `${f(rej)} OurAirports records or values not used (details in manifest.json). ` : ""}` +
    `${m.ambiguousCodes ? `${m.ambiguousCodes} codes shared by several airports: use the ICAO or FAA code for those. ` : ""}` +
    `\nAdvisory only: not a navigation database.`;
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
