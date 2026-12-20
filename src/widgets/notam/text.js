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

