// FAA airport data, stage 2: the checked FAA data (tdw-nasr-1, from convert.mjs) -> the airport data
// set the phone will download (schema 3), with the owner's rules of 9 Dec 2026 applied. Runs in the
// "FAA airport data" GitHub job, never on the phone.
//
//   node tools/nasr/schema3.mjs <nasr-airports.json> <output folder> [--previous <manifest.json>]
//
// Writes airport-data.json (the set) and airport-data-manifest.json (what it is: cycle, counts,
// size, SHA-256 of airport-data.json), and adds to report.md. With --previous (the last published
// manifest), refuses a set with 5% fewer airports, runways or ends than it, or an older cycle, and one whose
// last published manifest is missing or can't be read. Airport codes are checked after this, by gate.mjs.
//
// The rules (decided by the owner, 9 Dec 2026):
// 1. Data that contradicts itself: the shorter distance is used, and the end is marked "fix".
//    TORA never longer than the runway; LDA never longer than the runway less the displaced
//    threshold; TORA never longer than TODA. TODA and ASDA may be longer than the runway
//    (clearway, stopway: AIM 4-3-6), so they aren't cut to it.
// 2. No declared distances published: TORA = TODA = ASDA = the runway length, LDA = the length less
//    any displaced threshold (AIM 4-3-6, as quoted in FAA InFO 26004). Marked "len". Published only
//    in part: the missing ones by the same rule, marked "part".
// 3. A blank displaced threshold is none (0): in the first real data only 7 of 29,532 ends gave 0,
//    so blank is how the FAA writes "none".
// 4. Runways named by compass direction (N/S, NE/SW ...): kept with the FAA's true heading, else the
//    bearing between the end positions; with neither, kept without a heading (hdg null, source
//    "none"), so a reader can list the runway but never use it in a wind comparison. The direction
//    in the name is never used as a heading.
// 5. Published as a GitHub release by the job (see nasr-airports.yml).
//
// Schema 3 (airport-data.json):
//   built: when the data takes effect, 0901Z on the cycle's date (before Dec 2026: when the job ran)
//   { schema: 3, source: "faa-nasr", cycle, effective, built, counts,
//     records: { <FAA id>: record },          each airport once, under its FAA id
//     aliases: { <ICAO id>: <FAA id> | { amb: [FAA ids] } } }
//   A reader looks a code up in records first (an FAA id always wins), then in aliases. An ICAO id
//   two airports claim is { amb: [...] }, never an arbitrary pick; one that is also another
//   airport's FAA id is left out of aliases (counted in counts.aliasesShadowed).
//   record: [lat, lon, elev ft|null, runways, ident, magVarEast|null, name, state]
//   runway (indices 0-13 as schema 2, then the FAA additions):
//     0,1   end ids ("17", "35"; "N", "S" for compass names)
//     2,3   true headings (null = not known)
//     4     length ft
//     5,6   landing distance (= LDA after the rules)
//     7,8   end elevations (null = not given)
//     9     surface: null = paved, else "grass" | "dirt" | "gravel" | "unknown" (never assumed paved)
//     10    1 = heading from the runway number (MAGNETIC, approximate), else 0
//     11,12 displaced thresholds (rule 3: blank = 0)
//     13    heading source: "faa" (published true alignment), "recip" (one published, the other
//           its reciprocal), "coords" (bearing between the end positions), "number" (runway number
//           x 10, magnetic), "none" (compass-named runway with nothing to go on)
//     14,15 declared distances per end: [TORA, TODA, ASDA, LDA] after the rules
//     16,17 where they come from: "pub" (published), "part" (part published, rest by rule 2),
//           "len" (none published: rule 2), "fix" (published but contradictory: rule 1 applied)
//     18    the FAA surface code as given
//     19,20 traffic pattern per end: 1 right, 0 left, null not known (RIGHT_HAND_TRAFFIC_PAT_FLAG)
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { dirPairOk } from "./convert.mjs";

export const SCHEMA = 3;
// Traffic pattern for one end: 1 right, 0 left, null not known (no end, or no flag in the file)
const tp = (e) => (e && e.rp === true ? 1 : e && e.rp === false ? 0 : null);
const DROP_LIMIT = 0.05;   // 5% fewer airports, runways or ends than the last published set: refused

const bearing = (a, b) => {
  const r = Math.PI / 180, y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return Math.round(((Math.atan2(y, x) / r) + 360) % 360);
};
const posOk = (e) => e && e.lat !== null && e.lon !== null;
const numbered = (id) => /^(0?[1-9]|[12]\d|3[0-6])[LRC]?$/.test(id);

// Headings for a runway's two ends: [h0, h1, source, approx]
export function headings(rw, e0, e1) {
  const t0 = e0 ? e0.hdgT : null, t1 = e1 ? e1.hdgT : null;
  if (t0 !== null && t1 !== null) return [t0, t1, "faa", 0];
  if (t0 !== null || t1 !== null) {
    const h = t0 !== null ? t0 : t1, rcp = (h + 180) % 360;
    return t0 !== null ? [t0, rcp, "recip", 0] : [rcp, t1, "recip", 0];
  }
  if (posOk(e0) && posOk(e1) && (e0.lat !== e1.lat || e0.lon !== e1.lon)) {
    const h = bearing(e0, e1);
    return [h, (h + 180) % 360, "coords", 0];
  }
  const [a, b] = rw.id.split("/");
  if (numbered(a) && numbered(b)) return [parseInt(a, 10) * 10, parseInt(b, 10) * 10, "number", 1];
  return [null, null, "none", 0];                       // compass name, nothing to go on (rule 4)
}

// Declared distances for one end after rules 1-3: { d: [tora, toda, asda, lda], src, dthr }
export function declared(len, e) {
  const dthr = e && e.dthr !== null ? e.dthr : 0;       // rule 3
  const p = e ? [e.tora, e.toda, e.asda, e.lda] : [null, null, null, null];
  const given = p.filter((v) => v !== null).length;
  const byRule = [len, len, len, Math.max(0, len - dthr)];   // rule 2 (AIM 4-3-6)
  let [tora, toda, asda, lda] = p.map((v, i) => (v === null ? byRule[i] : v));
  let src = given === 0 ? "len" : given === 4 ? "pub" : "part";
  // Rule 1: never longer than the data itself allows; the shorter value is used
  const before = [tora, toda, asda, lda].join();
  tora = Math.min(tora, len, toda);
  lda = Math.min(lda, Math.max(0, len - dthr));
  if ([tora, toda, asda, lda].join() !== before) {
    // Stricter rule (owner, 9 Dec 2026, the X10 case): figures that contradict each other are all
    // suspect, so no distance of that end is longer than the runway (TODA and ASDA included)
    src = "fix";
    toda = Math.min(toda, len); asda = Math.min(asda, len); tora = Math.min(tora, toda);
  }
  return { d: [tora, toda, asda, lda], src, dthr };
}

// The ICAO ids of the airports as aliases: an FAA id always wins; two airports with one ICAO id: ambiguous. Also
// used by the gate, from the FAA's own identifiers
export function aliasesFor(airports) {
  const claims = new Map();                             // code -> [{rank, ident}]
  const claim = (code, rank, ident) => {
    if (!/^[A-Z0-9]{3,4}$/.test(code || "")) return;
    const l = claims.get(code) || []; l.push({ rank, ident }); claims.set(code, l);
  };
  for (const [ident, a] of Object.entries(airports)) { claim(ident, 1, ident); if (a.icao && a.icao !== ident) claim(a.icao, 2, ident); }
  const aliases = {};
  let amb = 0, shadowed = 0;
  for (const [code, l] of claims) {
    if (Object.prototype.hasOwnProperty.call(airports, code)) { if (l.some((x) => x.rank === 2 && x.ident !== code)) shadowed++; continue; }
    const ids = [...new Set(l.map((x) => x.ident))];
    if (ids.length === 1) aliases[code] = ids[0];
    else { aliases[code] = { amb: ids.sort() }; amb++; }
  }
  return { aliases, amb, shadowed };
}

export function buildSchema3(nasr, opts = {}) {
  const problems = [], notes = [];
  if (!nasr || nasr.format !== "tdw-nasr-1" || !nasr.airports || typeof nasr.airports !== "object") {
    return { ok: false, problems: ["input is not tdw-nasr-1 data"] };
  }
  const recs = {};
  const tally = { airports: 0, runways: 0, ends: 0, src: { pub: 0, part: 0, len: 0, fix: 0 }, hdg: {}, compass: 0, compassNoHdg: 0 };
  for (const [ident, a] of Object.entries(nasr.airports)) {
    const rwys = [];
    for (const rw of a.runways || []) {
      const [id0, id1] = rw.id.split("/");
      if (!(numbered(id0) && numbered(id1)) && !dirPairOk(id0, id1)) { problems.push(`${ident} ${rw.id}: runway name not allowed in schema 3`); continue; }
      const e0 = (rw.ends || []).find((e) => e.id === id0), e1 = (rw.ends || []).find((e) => e.id === id1);
      const [h0, h1, hsrc, approx] = headings(rw, e0, e1);
      const d0 = declared(rw.len, e0), d1 = declared(rw.len, e1);
      rwys.push([id0, id1, h0, h1, rw.len, d0.d[3], d1.d[3], e0 ? e0.elev : null, e1 ? e1.elev : null, rw.surf, approx,
        d0.dthr, d1.dthr, hsrc, d0.d, d1.d, d0.src, d1.src, rw.surface, tp(e0), tp(e1)]);
      tally.runways++; tally.ends += 2;
      tally.src[d0.src]++; tally.src[d1.src]++;
      tally.hdg[hsrc] = (tally.hdg[hsrc] || 0) + 1;
      if (!numbered(id0)) { tally.compass++; if (hsrc === "none") tally.compassNoHdg++; }
    }
    recs[ident] = [a.lat, a.lon, a.elev, rwys, ident, a.magVar, a.name, a.state];
    tally.airports++;
  }
  const { aliases, amb, shadowed } = aliasesFor(nasr.airports);
  if (amb) notes.push(`${amb} ICAO id(s) claimed by more than one airport: stored as ambiguous`);
  if (shadowed) notes.push(`${shadowed} ICAO id(s) that are also another airport's FAA id: left out (the FAA id wins)`);
  const records = recs;
  const counts = { airports: tally.airports, runways: tally.runways, ends: tally.ends, aliases: Object.keys(aliases).length, ambiguous: amb, aliasesShadowed: shadowed };
  // Against the last published set: no big drop, no going back to an older cycle
  const prev = opts.previous;
  if (prev && prev.schema === SCHEMA && prev.counts) {
    for (const k of ["airports", "runways", "ends"]) {
      if (prev.counts[k] && counts[k] < prev.counts[k] * (1 - DROP_LIMIT)) problems.push(`${k}: ${counts[k]} vs ${prev.counts[k]} in the last published set (over ${DROP_LIMIT * 100}% fewer)`);
    }
    if (prev.cycle && nasr.cycle && nasr.cycle < prev.cycle) problems.push(`cycle ${nasr.cycle} is older than the last published ${prev.cycle}`);
  } else if (opts.previousGiven) problems.push("the last published manifest is missing or can't be read: nothing to compare with");
  const set = { schema: SCHEMA, source: "faa-nasr", cycle: nasr.cycle, effective: nasr.effective, built: nasr.built, counts, records, aliases };
  return { ok: problems.length === 0, problems, notes, set, tally };
}

export function manifestFor(set, text) {
  return { schema: SCHEMA, source: set.source, cycle: set.cycle, effective: set.effective, built: set.built,
    file: "airport-data.json", bytes: Buffer.byteLength(text), sha256: crypto.createHash("sha256").update(text).digest("hex"),
    counts: set.counts, rules: "owner 9 Dec 2026: conflicts shortest; AIM 4-3-6 when not published; blank threshold = none; compass runways by true heading" };
}

function reportMd(r, man) {
  const t = r.tally || {};
  const L = ["", `# Airport data set (schema 3): ${r.ok ? "built" : "REFUSED"}`, ""];
  if (r.problems.length) L.push("## Problems (set not written)", ...r.problems.slice(0, 50).map((x) => `- ${x}`), "");
  if (r.notes.length) L.push(...r.notes.map((x) => `- ${x}`), "");
  if (r.set) L.push(`- Airports ${r.set.counts.airports}, runways ${r.set.counts.runways}, ends ${r.set.counts.ends}, ICAO aliases ${r.set.counts.aliases}`);
  if (t.src) L.push(`- Declared distances by end: published ${t.src.pub} · part published ${t.src.part} · runway length (AIM 4-3-6) ${t.src.len} · shortened for conflicts ${t.src.fix}`);
  if (t.hdg) L.push(`- Headings by runway: ${Object.entries(t.hdg).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
  if (t.compass !== undefined) L.push(`- Compass-named runways: ${t.compass} (${t.compassNoHdg} without any heading)`);
  if (man) L.push(`- airport-data.json: ${(man.bytes / 1e6).toFixed(2)} MB · SHA-256 \`${man.sha256}\``);
  return L.join("\n") + "\n";
}

function main(argv) {
  const pos = argv.filter((a, i) => !a.startsWith("--") && argv[i - 1] !== "--previous");
  const [inFile, outDir] = pos;
  const pi = argv.indexOf("--previous"), prevFile = pi >= 0 ? argv[pi + 1] : null;
  if (!inFile || !outDir) { console.error("usage: schema3.mjs <nasr-airports.json> <output folder> [--previous <manifest.json>]"); return 2; }
  let nasr = null, previous = null;
  try { nasr = JSON.parse(fs.readFileSync(inFile, "utf8")); } catch (e) { console.error(`can't read ${inFile}: ${e.message}`); return 1; }
  if (prevFile && fs.existsSync(prevFile)) { try { previous = JSON.parse(fs.readFileSync(prevFile, "utf8")); } catch (e) { previous = null; } }
  const r = buildSchema3(nasr, { previous, previousGiven: !!prevFile });
  fs.mkdirSync(outDir, { recursive: true });
  let man = null;
  if (r.ok) {
    const text = JSON.stringify(r.set);
    man = manifestFor(r.set, text);
    fs.writeFileSync(path.join(outDir, "airport-data.json"), text);
    fs.writeFileSync(path.join(outDir, "airport-data-manifest.json"), JSON.stringify(man, null, 1));
  }
  const md = reportMd(r, man);
  fs.appendFileSync(path.join(outDir, "report.md"), md);
  console.log(md);
  return r.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) process.exitCode = main(process.argv.slice(2));
