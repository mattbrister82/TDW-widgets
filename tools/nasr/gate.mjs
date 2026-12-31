// The last check before FAA airport data is published (S204-F04, owner's S204-D9 and D21, Dec 2026): does every
// airport code still open the right airport? Runs in the "FAA airport data" GitHub job, never on the phone, and
// runs twice: when the set is built, and again in the publish job on the very files being published.
//
//   node tools/nasr/gate.mjs <out folder> <folder of the last published set> <approvals folder> [--publish]
//                            [--source <sha256>] [--data <sha256>] [--report <sha256>]
//
// Reads, from the out folder: nasr-airports.json (each airport's own FAA identifiers: ARPT_ID and ICAO_ID),
// airport-data.json with its manifest (the set to publish) and apt.zip.sha256 (the FAA download). From the other
// folder: the last published airport-data.json with its manifest, complete and matching, or nothing passes.
// --source, --data, --report: what the first job found; anything else now stops it.
//
// Writes codes-report.json, the approval report: the same input always gives the same bytes, so its SHA-256
// can be approved. Adds a plain-words summary to report.md. Results:
//   pass      nothing changed that needs a look
//   held      an airport's code changed, or a code now opens another airport than in the last published set:
//             published only with an approval in tools/nasr/approvals/<cycle>.json that names this exact cycle,
//             FAA download, approval report and built file (all four)
//   refused   the widgets would open the wrong airport or none; any airport's ICAO code can't be read, is claimed
//             by two or more airports or is another airport's FAA code; a file is missing, damaged or doesn't
//             match; or another check failed. No approval changes that
// Exit code: 0 pass, or held on a run that isn't publishing; 1 otherwise.
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { stationCode, disp, checkFaaSet } from "./convert.mjs";
import { SCHEMA, aliasesFor } from "./schema3.mjs";

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const hex64 = (h) => typeof h === "string" && /^[0-9a-f]{64}$/.test(h);
const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export const MOVED_NM = 2;   // the same FAA code this far from where it was: another airport (as core/airport-faa.js)
const nm = (a, b) => { const r = Math.PI / 180, h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2; return 3440.065 * 2 * Math.asin(Math.sqrt(Math.min(1, h))); };

// A set and its manifest, as text: { set, sha256 } or { why }. The set must be exactly what the manifest says
export function readSet(text, manText, name) {
  if (typeof text !== "string" || !text || typeof manText !== "string" || !manText) return { why: `${name}: airport-data.json or its manifest is missing` };
  let m, set;
  try { m = JSON.parse(manText); } catch (e) { return { why: `${name}: the manifest can't be read` }; }
  if (!isObj(m) || m.schema !== SCHEMA || m.file !== "airport-data.json" || !hex64(m.sha256) || !isObj(m.counts) || !/^\d{4}-\d{2}-\d{2}$/.test(String(m.cycle))) return { why: `${name}: not a schema ${SCHEMA} manifest` };
  if (Buffer.byteLength(text) !== m.bytes || sha(text) !== m.sha256) return { why: `${name}: airport-data.json doesn't match its manifest (size or SHA-256)` };
  try { set = JSON.parse(text); } catch (e) { return { why: `${name}: airport-data.json can't be read` }; }
  if (!isObj(set) || set.schema !== SCHEMA || set.cycle !== m.cycle || String(set.effective).replace(/\//g, "-") !== m.cycle || !isObj(set.records) || !isObj(set.aliases)) return { why: `${name}: not a schema ${SCHEMA} set of cycle ${m.cycle}` };
  const recs = Object.entries(set.records);
  if (!recs.length || recs.length !== m.counts.airports || Object.keys(set.aliases).length !== m.counts.aliases) return { why: `${name}: the number of airports or codes isn't the manifest's` };
  if (recs.some(([id, r]) => !Array.isArray(r) || r[4] !== id || !Number.isFinite(r[0]) || !Number.isFinite(r[1]))) return { why: `${name}: a damaged airport record` };
  return { set, sha256: m.sha256, cycle: m.cycle };
}
// What a code opens in a set, as the phone reads it: an FAA id first, then an ICAO id. null: nothing;
// "A or B": claimed by several
export const opens = (set, code) => (own(set.records, code) ? code : !own(set.aliases, code) ? null : typeof set.aliases[code] === "string" ? set.aliases[code] : `${(set.aliases[code].amb || []).join(" or ")}`);

// codeFor: the widgets' own rule for a typed 3-letter code. Everything compared; nothing decided by hand
export function compareCodes({ nasr, now, prev, codeFor = stationCode }) {
  const refused = [], held = [], added = [], removed = [];
  const A = nasr.airports, N = now.set, P = prev.set;
  // The set against the FAA's own identifiers (built again here, from ARPT_ID and ICAO_ID)
  const ids = Object.keys(A).sort(), want = aliasesFor(A).aliases;
  if (ids.length !== Object.keys(N.records).length || ids.some((id) => !own(N.records, id))) refused.push({ code: "", why: "the set's airports aren't the FAA file's" });
  for (const k of [...new Set([...Object.keys(want), ...Object.keys(N.aliases)])].sort()) if (JSON.stringify(want[k]) !== JSON.stringify(N.aliases[k])) refused.push({ code: k, why: `the set has ${JSON.stringify(N.aliases[k] ?? null)}, the FAA file ${JSON.stringify(want[k] ?? null)}` });
  // Every airport's ICAO code, whatever its FAA code looks like (B-V01, Dec 2026: only 3-letter ones had been checked,
  // so an approval could release these): readable, its own alone, and not another airport's FAA code
  const icaoGood = (x) => typeof x === "string" && /^[A-Z0-9]{4}$/.test(x), by = new Map(), count = { given: 0, unreadable: 0, duplicate: 0, shadowed: 0 };
  for (const id of ids) if (icaoGood(A[id].icao)) by.set(A[id].icao, [...(by.get(A[id].icao) || []), id]);
  for (const id of ids) {
    const icao = A[id].icao, bad = A[id].icaoBad || (icao && !icaoGood(icao) ? icao : null);
    if (icao || bad) count.given++;
    if (bad) { count.unreadable++; refused.push({ code: id, why: `the FAA's ICAO code "${bad}" can't be read` }); }
    if (!icaoGood(icao)) continue;
    if (by.get(icao).length > 1) refused.push({ code: id, why: `ICAO code ${icao} is claimed by ${by.get(icao).join(" and ")}` });
    if (icao !== id && own(A, icao)) { count.shadowed++; refused.push({ code: id, why: `its ICAO code ${icao} is the FAA code of another airport` }); }
  }
  count.duplicate = [...by.values()].filter((l) => l.length > 1).length;
  // The widgets' own rule for a typed 3-letter code
  let three = 0;
  for (const id of ids) {
    // Route shows KT82 as T82 because no FAA id of 4 characters starts with K (core/airport-codes.js)
    if (disp(id) !== id) refused.push({ code: id, why: `the widgets would show it as ${disp(id)}` });
    if (!/^[A-Z]{3}$/.test(id)) continue;
    three++;
    const icao = A[id].icao || null, code = codeFor(id), at = opens(N, code);
    if (A[id].icaoBad) continue;   // refused above
    if (code !== (icao || id)) refused.push({ code: id, why: `the widgets look for ${code}${at && at !== id ? `, which is ${at}` : ""}; the FAA has ${icao || "no ICAO code"}` });
    else if (at !== id) refused.push({ code: id, why: `${code} opens ${at || "nothing"}` });
  }
  // Against the last published set
  const icaoOf = (set) => { const m = {}; for (const [k, v] of Object.entries(set.aliases)) for (const id of typeof v === "string" ? [v] : v.amb || []) m[id] = k; return m; };
  const pi = icaoOf(P), ni = icaoOf(N);
  for (const id of ids) {
    if (!own(N.records, id)) continue;
    if (!own(P.records, id)) { added.push(`${id}${ni[id] ? ` (${ni[id]})` : ""}`); continue; }
    if ((pi[id] || null) !== (ni[id] || null)) held.push({ code: id, why: `ICAO code was ${pi[id] || "none"}, now ${ni[id] || "none"}` });
    const d = nm(P.records[id], N.records[id]);
    if (d > MOVED_NM) held.push({ code: id, why: `now ${Math.round(d)} nm from where it was: the code may be another airport's` });
  }
  for (const id of Object.keys(P.records).sort()) if (!own(N.records, id)) removed.push(id);
  for (const k of [...new Set([...Object.keys(P.records), ...Object.keys(P.aliases)])].sort()) {
    const a = opens(P, k), b = opens(N, k);
    if (a !== b && b !== null) held.push({ code: k, why: `opened ${a}, would now open ${b}` });
  }
  // Two or more reasons for one code: together
  const merge = (l) => { const m = new Map(); for (const x of l) m.set(x.code, m.has(x.code) ? `${m.get(x.code)}; ${x.why}` : x.why); return [...m].map(([code, why]) => ({ code, why })).sort((x, y) => (x.code < y.code ? -1 : 1)); };
  return { refused: merge(refused), held: merge(held), added, removed, checked: { airports: ids.length, threeLetter: three, icao: count, published: Object.keys(P.records).length } };
}

// An approval, or why it doesn't fit. All four must be exactly these
export function approvalFits(a, want) {
  if (!isObj(a)) return "the approval file can't be read";
  const off = ["cycle", "source", "report", "data"].filter((k) => a[k] !== want[k]);
  return off.length ? `the approval doesn't match: ${off.map((k) => ({ cycle: "cycle", source: "FAA download", report: "approval report", data: "built file" })[k]).join(", ")}` : null;
}

// files: the texts (undefined: missing). opts.phone false: leave out the phone's check (small made-up sets in tests).
// Returns { status, report (text), sha: {...}, lines (markdown), why }
export function runGate(files, opts = {}) {
  const stop = [], fail = (w) => { stop.push(w); return null; };
  let nasr = null, approval;
  try { nasr = JSON.parse(files.nasr); } catch (e) { /* below */ }
  if (!nasr || nasr.format !== "tdw-nasr-1" || !isObj(nasr.airports)) fail("the FAA identifiers (nasr-airports.json) are missing or can't be read");
  const source = String(files.source || "").trim().split(/\s+/)[0];
  if (!hex64(source)) fail("the FAA download's SHA-256 is missing");
  const now = readSet(files.data, files.manifest, "the new set"), prev = readSet(files.prevData, files.prevManifest, "the last published set");
  for (const s of [now, prev]) if (s.why) fail(s.why);
  if (!now.why && nasr && nasr.cycle !== now.cycle) fail(`the FAA file is cycle ${nasr.cycle}, the set ${now.cycle}`);
  if (!now.why && !prev.why && prev.cycle > now.cycle) fail(`cycle ${now.cycle} is older than the last published ${prev.cycle}`);
  if (!now.why && opts.data && opts.data !== now.sha256) fail("the built file isn't the one the first job checked");
  // The phone's own check of a download (core/airport-faa.js), so nothing it would refuse is published
  if (!now.why && opts.phone !== false) { const p = checkFaaSet(files.data, JSON.parse(files.manifest), prev.why ? null : prev.cycle, `airport-data-${now.cycle}`); if (!p.ok) for (const w of p.problems) fail(`the phone would refuse it: ${w}`); }
  if (opts.source && opts.source !== source) fail("the FAA download isn't the one the first job checked");
  if (stop.length) return { status: "refused", why: stop, report: null, lines: summary("refused", { why: stop }) };
  const c = compareCodes({ nasr, now, prev, codeFor: opts.codeFor });
  const report = `${JSON.stringify({ format: "tdw-codes-1", cycle: now.cycle, source, data: now.sha256, previous: { cycle: prev.cycle, data: prev.sha256 }, ...c }, null, 1)}\n`;
  const want = { cycle: now.cycle, source, report: sha(report), data: now.sha256 };
  if (opts.report && opts.report !== want.report) { const why = ["the approval report isn't the one the first job made"]; return { status: "refused", why, report, want, lines: summary("refused", { why, c }) }; }
  if (c.refused.length) return { status: "refused", report, want, c, lines: summary("refused", { c, want, approval: files.approval }) };
  if (!c.held.length) return { status: "pass", report, want, c, lines: summary("pass", { c, want }) };
  try { approval = files.approval === undefined ? undefined : JSON.parse(files.approval); } catch (e) { approval = null; }
  const no = approval === undefined ? "there is no approval" : approvalFits(approval, want);
  return { status: no ? "held" : "approved", no, report, want, c, lines: summary(no ? "held" : "approved", { c, want, no, given: approval !== undefined }) };
}

// The job summary, in plain words
function summary(status, { why = [], c = null, want = null, no = null, given = false, approval }) {
  const list = (l) => [...l.slice(0, 60).map((x) => `- **${x.code || "All"}**: ${x.why}`), ...(l.length > 60 ? [`- ... and ${l.length - 60} more, in codes-report.json`] : [])];
  const L = ["", `# Airport codes: ${{ pass: "OK", held: "HELD, waiting for you", approved: "held, and approved by the owner", refused: "REFUSED" }[status]}`, ""];
  if (status === "held") L.push("**Nothing was published.** Airport codes changed since the last published set. Your phone keeps the airport data it has.", "", "**What is held, and why:**", "", ...list(c.held), "",
    "**What you have to do:**", "", "1. Send Claude the link to this page. Claude checks each change above against another FAA source and tells you what it found.",
    "2. If you agree, say so. Claude puts the approval below in a pull request, and you merge it.", "3. Run this job again with \"publish\" on. It publishes only if everything is exactly as it is now.", "",
    `If you don't agree, do nothing: this set stays unpublished.${given ? ` There is an approval, but it can't be used: ${no}.` : ""}`, "",
    `The approval, for \`tools/nasr/approvals/${want.cycle}.json\`:`, "", "```json", JSON.stringify(want, null, 1), "```");
  if (status === "approved") L.push("The owner approved exactly this set (cycle, FAA download, approval report and built file all match). Changes approved:", "", ...list(c.held));
  if (status === "refused") L.push("**Nothing was published, and an approval can't change that.** Your phone keeps the airport data it has.", "", "**Why:**", "", ...why.map((w) => `- ${w}`), ...(c ? list(c.refused) : []), "",
    "**What you have to do:** send Claude the link to this page. Either the FAA's file has a problem, or the widgets' list of codes needs an update first.", ...(approval !== undefined ? ["", "There is an approval for this cycle. It isn't used: these problems can't be approved."] : []));
  if (c) L.push("", `Checked: ${c.checked.threeLetter} three-letter airports of ${c.checked.airports}, each against the FAA's own ICAO code.`,
    `ICAO codes of all airports: ${c.checked.icao.given} given; ${c.checked.icao.unreadable} unreadable, ${c.checked.icao.duplicate} claimed by two or more airports, ${c.checked.icao.shadowed} that are another airport's FAA code.`,
    `New airports (for information): ${c.added.length ? `${c.added.length}: ${c.added.slice(0, 40).join(", ")}${c.added.length > 40 ? ", ..." : ""}` : "none"}. No longer listed: ${c.removed.length ? `${c.removed.length}: ${c.removed.slice(0, 40).join(", ")}${c.removed.length > 40 ? ", ..." : ""}` : "none"}.`);
  if (want) L.push("", `Cycle ${want.cycle} · FAA download \`${want.source}\` · approval report \`${want.report}\` · built file \`${want.data}\``);
  return L;
}

function main(argv) {
  const pos = [], o = {};
  for (let i = 0; i < argv.length; i++) { if (argv[i] === "--publish") o.publish = true; else if (["--source", "--data", "--report"].includes(argv[i])) { o[argv[i].slice(2)] = argv[++i] || "missing"; } else pos.push(argv[i]); }
  const [out, prev, approvals] = pos;
  if (!out || !prev || !approvals) { console.error("usage: gate.mjs <out folder> <last published folder> <approvals folder> [--publish] [--source h] [--data h] [--report h]"); return 2; }
  const rd = (...p) => { try { return fs.readFileSync(path.join(...p), "utf8"); } catch (e) { return undefined; } };
  const data = rd(out, "airport-data.json"), manifest = rd(out, "airport-data-manifest.json");
  let cycle = ""; try { cycle = String(JSON.parse(manifest).cycle); } catch (e) { /* refused below */ }
  const af = path.join(approvals, `${/^\d{4}-\d{2}-\d{2}$/.test(cycle) ? cycle : "none"}.json`);
  const g = runGate({ nasr: rd(out, "nasr-airports.json"), data, manifest, source: rd(out, "apt.zip.sha256"), prevData: rd(prev, "airport-data.json"), prevManifest: rd(prev, "airport-data-manifest.json"),
    approval: fs.existsSync(af) ? rd(af) ?? "" : undefined }, o);
  // In the publish job the first job's report must be the very same bytes
  if (o.report && g.report && rd(out, "codes-report.json") !== g.report) { g.status = "refused"; g.lines = summary("refused", { why: ["codes-report.json isn't the report of these files"] }); }
  if (g.report && !o.report) fs.writeFileSync(path.join(out, "codes-report.json"), g.report);
  const md = `${g.lines.join("\n")}\n`;
  if (!o.report) fs.appendFileSync(path.join(out, "report.md"), md);
  console.log(md);
  const ok = g.status === "pass" || g.status === "approved";
  if (process.env.GITHUB_STEP_SUMMARY && o.report && !ok) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `status=${g.status}\nsource=${(g.want || {}).source || ""}\ndata=${(g.want || {}).data || ""}\nreport=${(g.want || {}).report || ""}\n`);
  if (g.status === "held") console.log(`::${o.publish ? "error" : "warning"}::Airport codes changed: held for the owner. See the job summary.`);
  if (g.status === "refused") console.log("::error::Airport codes: refused. See the job summary.");
  return ok || (g.status === "held" && !o.publish) ? 0 : 1;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) process.exitCode = main(process.argv.slice(2));
