// Update TDW Widgets — installs the latest TDW widget scripts (Scriptable)
// Tap ▶︎ to update. It downloads the newest versions from GitHub
// (github.com/mattbrister82/TDW-widgets) and saves them over the old ones in
// Scriptable, keeping each script's icon and color. With iCloud on, your other
// devices get them too. Only the scripts listed in the repository are touched.
// Widgets pick up the new code at their next refresh; run a script once to see it now.

const OWNER = "mattbrister82";
const REPO = "TDW-widgets";
const BRANCH = "main";

// One file from the repository, always the newest (the API isn't cached like raw links).
async function fetchText(path) {
  const enc = path.split("/").map(encodeURIComponent).join("/");
  const tries = [
    { url: `https://api.github.com/repos/${OWNER}/${REPO}/contents/${enc}?ref=${BRANCH}`,
      headers: { Accept: "application/vnd.github.raw", "User-Agent": "Scriptable" } },
    { url: `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${enc}?t=${Date.now()}`, headers: {} },
  ];
  let lastErr = null;
  for (const t of tries) {
    try {
      const req = new Request(t.url);
      req.headers = t.headers;
      req.timeoutInterval = 30;
      const text = await req.loadString();
      const status = req.response && req.response.statusCode;
      if (status === 200 && text) return text;
      lastErr = new Error(`${path}: HTTP ${status}`);
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error(`couldn't download ${path}`);
}

// Scriptable keeps a script's icon and color in comment lines at the top of its file.
const META = /^\/\/ Variables used by Scriptable\.\n\/\/ These must be at the very top of the file\. Do not edit\.\n\/\/ [^\n]*\n/;

async function update() {
  const manifest = JSON.parse(await fetchText("manifest.json"));
  let fm, icloud = true;
  try { fm = FileManager.iCloud(); fm.documentsDirectory(); } catch (e) { fm = FileManager.local(); icloud = false; }
  const dir = fm.documentsDirectory();
  const updated = [], same = [], added = [], failed = [];
  for (const name of manifest.scripts) {
    try {
      let code = await fetchText(`scripts/${name}.js`);
      if (code.length < 500 || !/Script\.complete\(\)/.test(code)) throw new Error("download looks incomplete");
      const path = fm.joinPath(dir, `${name}.js`);
      let old = null;
      if (fm.fileExists(path)) {
        if (icloud && !fm.isFileDownloaded(path)) await fm.downloadFileFromiCloud(path);
        old = fm.readString(path);
        const meta = (old.match(META) || [""])[0];
        code = meta + code.replace(META, "");
      }
      if (old === code) { same.push(name); continue; }
      fm.writeString(path, code);
      (old === null ? added : updated).push(name);
    } catch (e) {
      failed.push(`${name} (${e.message || e})`);
    }
  }
  return { version: manifest.version, updated, same, added, failed, icloud };
}

const al = new Alert();
try {
  const r = await update();
  al.title = r.failed.length ? "Update partly done" : r.updated.length || r.added.length ? "TDW widgets updated" : "Already up to date";
  const lines = [`Version ${r.version}`];
  if (r.updated.length) lines.push(`Updated: ${r.updated.join(", ")}`);
  if (r.added.length) lines.push(`New: ${r.added.join(", ")}`);
  if (r.same.length) lines.push(`No change: ${r.same.join(", ")}`);
  if (r.failed.length) lines.push(`Not updated (kept as is): ${r.failed.join("; ")}`);
  if (r.updated.length || r.added.length) {
    lines.push(r.icloud ? "Your other devices get these through iCloud." : "iCloud is off for Scriptable: run this on your other devices too.");
  }
  al.message = lines.join("\n");
} catch (e) {
  al.title = "Update failed";
  al.message = `${e.message || e}\nCheck the internet connection and try again. Your scripts weren't changed.`;
}
al.addAction("OK");
await al.present();
Script.complete();
