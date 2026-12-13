// The FAA's 28-day NASR cycle: which cycle is in effect on a date, and its APT CSV download.
// Anchor: the cycle effective 26 Nov 2026 (FAA NASR subscription page, checked 9 Dec 2026); every
// cycle is 28 days after the one before. The download address is the one the subscription page
// links to (nfdc.faa.gov .../28DaySub/extra/<dd_Mon_yyyy>_APT_CSV.zip).
//
//   node tools/nasr/cycle.mjs [YYYY-MM-DD]   prints cycle=..., name=..., url=..., next=... (GitHub job
//   outputs; next = the cycle after it, named when there's nothing new to publish)
// With a date: that exact cycle date (refused if it isn't one). Without: the cycle in effect today.
import path from "path";
import { fileURLToPath } from "url";

const ANCHOR = Date.UTC(2026, 10, 26);           // 26 Nov 2026
const DAY = 86400000, CYCLE = 28 * DAY;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The cycle in effect at ms (UTC): the latest cycle date on or before it
export function cycleFor(ms) {
  return ANCHOR + Math.floor((ms - ANCHOR) / CYCLE) * CYCLE;
}
// "2026-12-24" -> ms, only for a real cycle date; else null
export function parseCycle(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "").trim());
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(t);
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return (t - ANCHOR) % CYCLE === 0 ? t : null;
}
// The cycle date after cycle t, as YYYY-MM-DD
export const nextCycle = (t) => new Date(t + CYCLE).toISOString().slice(0, 10);
export function cycleInfo(t) {
  const d = new Date(t);
  const iso = d.toISOString().slice(0, 10);
  const name = `${String(d.getUTCDate()).padStart(2, "0")}_${MON[d.getUTCMonth()]}_${d.getUTCFullYear()}`;
  return { cycle: iso, name, url: `https://nfdc.faa.gov/webContent/28DaySub/extra/${name}_APT_CSV.zip` };
}

function main(argv) {
  const arg = (argv[0] || "").trim();
  const t = arg ? parseCycle(arg) : cycleFor(Date.now());
  if (t === null) { console.error(`Not a NASR cycle date: "${arg}" (cycles are 28 days apart from 2026-11-26)`); return 1; }
  const c = cycleInfo(t);
  for (const [k, v] of Object.entries({ ...c, next: nextCycle(t) })) console.log(`${k}=${v}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) process.exitCode = main(process.argv.slice(2));
