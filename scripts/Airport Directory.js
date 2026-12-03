// Airport Directory — offline airport data for the TDW widgets (Scriptable)
// Run this once in the Scriptable app (tap ▶︎), then again every few months.
// It downloads the free OurAirports database (ourairports.com: US airports with
// elevation, runways, surfaces, headings and displaced thresholds), keeps the US
// airports and saves them in small files in Scriptable's iCloud folder
// ("Airport Data" folder), so iPhone and iPad both get them. The four TDW widgets look
// airports up there first and only go online for airports it doesn't have.
//
// Not a widget: run it in the app. It takes 10–30 seconds.

const COUNTRIES = ["US"];          // add e.g. "CA", "MX", "BS" if you fly there
const TYPES = ["small_airport", "medium_airport", "large_airport"]; // no heliports / seaplane bases
const SOURCES = [
  "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/",
  "https://davidmegginson.github.io/ourairports-data/",
];

// Surface -> null (paved) or "grass" / "dirt" / "gravel" / "water" / "unknown"
// (blank or unrecognized: never assumed paved). Partly unpaved (e.g. "ASPH-TURF") = unpaved.
function surfaceKind(s) {
  const u = String(s || "").toUpperCase().trim();
  if (/WATER/.test(u) || u === "W") return "water";
  if (/DIRT|SOIL|SAND|CLAY|CALICHE|EARTH/.test(u) || u === "D") return "dirt";
  if (/GVL|GRVL|GRAVEL|(^|[^A-Z])GRE([^A-Z]|$)/.test(u) || u === "G") return "gravel"; // GRE = OurAirports gravel
  if (/TURF|TORF|GRS|GRAS|SOD/.test(u) || u === "T") return "grass";
  // Paved only when one of its parts is a known asphalt or concrete code (whole parts,
  // e.g. "ASPH-G", "CONC-TRTD", "ASPH/ CONC"). Anything else, including blank, PER
  // (permanent, type unknown), BIT, MAC, and TRTD/COP/COM on their own, is "unknown":
  // never assumed paved.
  const PAVED = ["A", "C", "ASP", "ASPH", "ASPHALT", "ASHPHALT", "CON", "CONC", "CONCRETE", "PEM", "PAVED", "TARMAC"];
  if (u.split(/[^A-Z]+/).some((part) => PAVED.includes(part))) return null;
  return "unknown";
}

// Reads a CSV text, calling onRow(fields) for each row (handles quotes and
// commas or line breaks inside quotes).
function parseCsv(text, onRow) {
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      onRow(row); row = [];
    } else field += c;
  }
  if (field || row.length) { row.push(field); onRow(row); }
}

async function download(name) {
  let lastErr = null;
  for (const base of SOURCES) {
    try {
      const req = new Request(base + name);
      req.timeoutInterval = 120;
      const t = await req.loadString();
      if (t && t.length > 1000 && t.startsWith('"id"')) return t;
      lastErr = new Error(`unexpected reply from ${base}`);
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error(`couldn't download ${name}`);
}

const num = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);

// True bearing from point a to point b, degrees.
function bearing(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * r) * Math.cos(lat2 * r);
  const x = Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lon2 - lon1) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}

// "17L" -> 17. null if not a numbered runway end.
const endNum = (id) => { const m = String(id || "").trim().match(/^(\d{1,2})[LRC]?$/); return m ? Number(m[1]) : null; };

async function build() {
  // Airports
  const airports = {}; // ident -> { lat, lon, elev, keys, rwys }
  let header = null;
  parseCsv(await download("airports.csv"), (f) => {
    if (!header) { header = Object.fromEntries(f.map((h, i) => [h, i])); return; }
    if (!COUNTRIES.includes(f[header.iso_country]) || !TYPES.includes(f[header.type])) return;
    const lat = num(f[header.latitude_deg]), lon = num(f[header.longitude_deg]);
    if (lat === null || lon === null) return;
    const keys = new Set([f[header.ident], f[header.gps_code], f[header.local_code], f[header.icao_code]]
      .map((k) => String(k || "").toUpperCase().trim()).filter((k) => /^[A-Z0-9]{2,7}$/.test(k)));
    airports[f[header.ident]] = { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4,
      elev: num(f[header.elevation_ft]), keys: [...keys], rwys: [] };
  });

  // Runways
  header = null;
  parseCsv(await download("runways.csv"), (f) => {
    if (!header) { header = Object.fromEntries(f.map((h, i) => [h, i])); return; }
    const ap = airports[f[header.airport_ident]];
    if (!ap || f[header.closed] === "1") return;
    const surf = surfaceKind(f[header.surface]);
    if (surf === "water") return;
    const le = String(f[header.le_ident] || "").trim(), he = String(f[header.he_ident] || "").trim();
    const nl = endNum(le), nh = endNum(he);
    const len = num(f[header.length_ft]);
    if (nl === null || nh === null || !len) return;
    // True headings: from the data, else from the end coordinates, else runway number x 10 (magnetic, approx)
    let hl = num(f[header.le_heading_degT]), hh = num(f[header.he_heading_degT]);
    const la1 = num(f[header.le_latitude_deg]), lo1 = num(f[header.le_longitude_deg]);
    const la2 = num(f[header.he_latitude_deg]), lo2 = num(f[header.he_longitude_deg]);
    let approx = 0;
    if (hl === null && la1 !== null && lo1 !== null && la2 !== null && lo2 !== null) hl = bearing(la1, lo1, la2, lo2);
    if (hl === null) { hl = nl * 10; approx = 1; }
    if (hh === null) hh = approx ? nh * 10 : (hl + 180) % 360;
    const dl = num(f[header.le_displaced_threshold_ft]) || 0, dh = num(f[header.he_displaced_threshold_ft]) || 0;
    // [ids, true headings, length, landing distances (minus displaced threshold), end elevations, surface, approx]
    ap.rwys.push([le, he, Math.round(hl), Math.round(hh), Math.round(len),
      Math.round(len - dl), Math.round(len - dh), r1(num(f[header.le_elevation_ft])), r1(num(f[header.he_elevation_ft])),
      surf, approx]);
  });

  // Save: one file per last character of the airport code (so a widget reads only ~1/36 of it)
  const shards = {};
  let count = 0;
  for (const ap of Object.values(airports)) {
    if (ap.elev === null && !ap.rwys.length) continue;
    count++;
    const rec = [ap.lat, ap.lon, ap.elev, ap.rwys];
    for (const k of ap.keys) (shards[k.slice(-1)] = shards[k.slice(-1)] || {})[k] = rec;
  }
  let fm, icloud = true;
  try { fm = FileManager.iCloud(); fm.documentsDirectory(); } catch (e) { fm = FileManager.local(); icloud = false; }
  const dir = fm.joinPath(fm.documentsDirectory(), "Airport Data");
  if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
  let bytes = 0;
  for (const [k, v] of Object.entries(shards)) {
    const s = JSON.stringify(v);
    bytes += s.length;
    fm.writeString(fm.joinPath(dir, `${k}.json`), s);
  }
  fm.writeString(fm.joinPath(dir, "info.json"), JSON.stringify({ updated: new Date().toISOString(), airports: count, countries: COUNTRIES }));
  // Remove the data folders older versions used: one had the same name as this
  // script and showed up as a second "Airport Directory" in Scriptable.
  for (const oldName of ["Airport Directory", "TDW Airports"]) {
    const old = fm.joinPath(fm.documentsDirectory(), oldName);
    try { if (fm.fileExists(old) && fm.isDirectory(old)) fm.remove(old); } catch (e) { /* leave it */ }
  }
  return { count, bytes, icloud };
}

const al = new Alert();
try {
  const r = await build();
  al.title = "Airport Directory updated";
  al.message = `${r.count.toLocaleString("en-US")} airports saved (${(r.bytes / 1e6).toFixed(1)} MB) ` +
    `${r.icloud ? "to iCloud. Your other devices will get them too." : "on this device. Run this on your other devices as well."}`;
} catch (e) {
  al.title = "Update failed";
  al.message = `${e.message || e}\nCheck the internet connection and try again. The widgets keep using the previous data.`;
}
al.addAction("OK");
await al.present();
Script.complete();
