// ---------- Ordering and text ----------
function sortItems(items) {
  // Red before orange before reference; within each, active before upcoming, then category order
  const ap = (i) => (String(i.head || "").startsWith("AIRPORT CLOSED") ? 1 : 0);   // conditional ones too
  return items.sort((a, b) => SEV[b.sev] - SEV[a.sev] || (b.active - a.active) || ap(b) - ap(a) || CATS[a.cat].order - CATS[b.cat].order ||
    (a.d ?? 0) - (b.d ?? 0) || a.start - b.start);
}

// "6 PM", "Fri 6 PM", "Dec 18"
function whenText(ms) {
  const d = new Date(ms), now = new Date();
  const df = new DateFormatter();
  df.dateFormat = d.getMinutes() ? "h:mm a" : "h a";
  const time = df.string(d);
  if (d.toDateString() === now.toDateString()) return time;
  if (Math.abs(ms - now.getTime()) < 6 * 86400000) { df.dateFormat = "EEE"; return `${df.string(d)} ${time}`; }
  df.dateFormat = d.getFullYear() === now.getFullYear() ? "MMM d" : "MMM d, yyyy";
  return df.string(d);
}
// "until Fri 6 PM", "until ~Fri 6 PM" (estimated end), "permanent", "starts Mon 8 AM"
function timeText(it) {
  if (it.unverified) return "unverified record: see NOTAM";
  if (it.badDates && it.cachedTiming) {
    // The live dates are unreadable: the last readable timing, from the saved copy, said as cached
    const ct = it.cachedTiming, age = Number.isFinite(ct.t) ? ` ${ageText(ct.t)}` : "";
    const when = ct.start > Date.now() ? `starts ${whenText(ct.start)}` : ct.end === Infinity ? "permanent (PERM)" : `until ${ct.endEst ? "~" : ""}${whenText(ct.end)}`;
    return `dates unclear now · cached${age}: ${when}`;
  }
  if (it.badDates) return "dates unclear: see NOTAM";
  if (it.estPassed) return "est. end passed, still listed";
  if (!it.active) return `starts ${whenText(it.start)}`;
  if (it.daily) return "scheduled: verify active times";
  if (it.end === Infinity) return it.cat === "tfr" ? "end time unknown" : "permanent (PERM)";
  if (!Number.isFinite(it.end)) return "end time unknown";
  return `until ${it.endEst ? "~" : ""}${whenText(it.end)}`;
}
// An airspace notice's plain fields, when its text has exactly this shape (review of #155; owner, 20
// Dec 2026): "<what> WI AN AREA DEFINED AS <r>NM RADIUS OF <point> (<d>NM <dir> <ref>) <lower>-<upper>
// [schedule]". { what, where, alt, sched } or null: anything else is shown in the FAA's own words.
// Works on the text as the widget shows it (WI -> within, DLY -> daily, FT -> ft).
function airspaceFields(text) {
  const m = String(text || "").match(/^([A-Z][A-Z /-]{1,40}?) (?:WI|within) AN? AREA DEFINED AS (\d*\.?\d+) ?NM RADIUS OF \S+ \((\d*\.?\d+) ?NM ([NSEW]{1,3}) ([A-Z0-9]{3,4})\) (SFC|\d{1,5} ?(?:FT|ft)(?: (?:AGL|MSL))?)-(\d{1,5} ?(?:FT|ft)(?: (?:AGL|MSL))?|FL\d{3}|UNL)(?: (\S.*))?$/);
  if (!m) return null;
  const alt = (a) => a.replace(/(\d) ?(?:FT|ft)/, "$1 ft").replace(/\d{4,5}(?= ft)/, (n) => Number(n).toLocaleString("en-US"));
  const n = (v) => String(Number(v));
  const rest = (m[8] || "").trim();
  // "daily 1300-2100", "MON-FRI 1200-2359", "SAT SUN 1400-2000": NOTAM times are UTC, said so ("Z");
  // the days in plain case. Any other schedule text as written.
  const D = "MON|TUE|WED|THU|FRI|SAT|SUN";
  const sm = rest.match(new RegExp(`^(daily|DLY|(?:${D})(?:[- ,](?:${D}))*) (\\d{4})-(\\d{4})$`));
  const day = (x) => x.charAt(0) + x.slice(1).toLowerCase();
  const sched = !sm ? rest : `${/^(daily|DLY)$/.test(sm[1]) ? "daily" : sm[1].replace(new RegExp(D, "g"), day).replace(/-/g, "–").replace(/[ ,]+/g, ", ")} ${sm[2]}–${sm[3]}Z`;
  return { what: m[1].trim(), where: `${n(m[3])} NM ${m[4]} of ${m[5]} · ${n(m[2])} NM radius`, alt: `${alt(m[6])}–${alt(m[7])}`, sched };
}
// A limited procedure's text without its filler (owner, 19 Dec 2026): "IAP TULSA INTL, TULSA, OK.
// VOR/DME RWY 8, AMDT 4B... PROCEDURE NA." -> "VOR/DME RWY 8 (AMDT 4B): procedure NA". Only the exact
// shapes below are changed: the airport, city and state after IAP or ODP (this airport's own
// procedures: the widget's title names it), and "<procedure>, <amendment>... PROCEDURE NA." Anything
// else is shown as the FAA wrote it.
function procText(it) {
  const t = String((it && it.text) || "");
  if (!it || !/^PROCEDURE/.test(String(it.head || ""))) return t;
  const m = t.match(/^(?:IAP|ODP) [A-Z0-9 .'\/-]+, [A-Z .'-]+, [A-Z]{2}\.\s+(\S.*)$/);
  if (!m) return t;
  const p = m[1].match(/^([^.]+?), ((?:AMDT|ORIG)[ -]?[A-Z0-9-]*)\.\.\. PROCEDURE NA\.$/);
  return p ? `${p[1]} (${p[2]}): procedure NA` : m[1];
}
// Very short tag for the small widget's "+" line: "TWY K", "AWOS", "TFR 24 nm"
function shortTag(it) {
  if (it.cat === "tfr") return `${it.head === "UAS TFR" ? "UAS TFR" : "TFR"} ${it.d === 0 ? "here" : it.d < 1 ? "<1 nm" : `${Math.round(it.d)} nm`}`;
  if (it.cat === "other" && it.head) return titleCase(it.head.replace(/ \(COND\.\)$/, ""));   // "Obstacle", "Parachute Jumps"
  const m = it.text.match(/^(RWY|TWY) ([A-Z0-9/]+)/);
  if (m) return `${m[1]} ${m[2]}`;
  const k = it.text.match(/\b(AWOS\/ASOS|AWOS|ASOS|ATIS|CTAF|UNICOM|TWR|APCH|RCO|VOR|ILS|LOC|GS|DME|NDB|GPS)\b/);
  if (k) return k[1];
  return it.text.split(/[ ,.]/).slice(0, 2).join(" ");
}

