// ---------- Source status ----------
// Times on the widget are the phone's local time; the zone is shown with the update time.
function clock(ms, zone = false) {
  const df = new DateFormatter();
  df.dateFormat = zone ? "h:mm a zzz" : "h:mm a";
  return df.string(new Date(ms));
}
const ageText = (ms) => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); 
  // Hours and minutes (owner, 19 Dec 2026): it had been rounded to the nearest hour (2 h 29 min read "2 h old")
  return m < 60 ? `${m} min old` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""} old`; };
// "NOTAMs 8:05 PM", "NOTAMs cached 2 h old", "NOTAMs partial (60 of 135)", "TFRs partial (3 unread,
// 1 unmapped)", "TFRs cached 2 h old, partial (...)", "NOTAMs unavailable"
// short: the saved-details note in fewer words (the large widget's one-line status, 14 Dec 2026)
function srcText(name, s, short = false) {
  if (s.state === "unavailable") return `${name} UNAVAILABLE`;
  let when = s.state === "cached" || s.cached ? `CACHED ${ageText(s.t)}` : `CURRENT ${clock(s.t)}`;
  // TFR list downloaded now, but some area details from saved files: say how old the oldest is
  if (name === "TFRs" && s.savedUsed && s.oldest) when += short ? ` (${s.savedUsed} details saved, ≤${ageText(s.oldest)})` : ` (list; ${s.savedUsed} details saved, up to ${ageText(s.oldest)})`;
  if (s.state !== "incomplete") return `${name} ${when}`;
  if (name === "NOTAMs") return `${name} PARTIAL (${s.got} of ${s.total ?? "?"}) ${clock(s.t)}${s.cachedN ? ` + ${s.cachedN} CACHED ${ageText(s.cachedT)}` : ""}`;
  const bits = [s.missing ? `${s.missing} unread` : "", s.badArea ? `${s.badArea} unreadable area` : ""].filter(Boolean);
  return `${name} ${s.cached ? `CACHED ${ageText(s.t)}, ` : ""}PARTIAL (${bits.join(", ")})${s.cached ? "" : ` ${clock(s.t)}`}`;
}
// TFRs that can't be placed on a map: "12 nationwide · 2 unmapped TFRs: check briefing"
function tfrNotes(ctx, short = false) {
  const s = ctx.tfr, b = [];
  if (s.unmapped) b.push(`${s.unmapped} unmapped`);
  if (s.national) b.push(`${s.national} nationwide`);
  if (s.far) b.push(`${s.far} far by state center`);
  return b.length ? `${short ? "TFRs not mapped" : "TFRs without a map area"}: ${short ? b.join(" · ").replace(" far by state center", " far") : b.join(" · ")} (check briefing)` : "";
}
const srcOk = (s) => s.state === "current" && !s.cached;
function sourcesLine(ctx) {
  return `${srcText("NOTAMs", ctx.notam)} · times ${clock(Date.now(), true).split(" ").pop()}`;
}
// Green needs both sources complete AND every TFR placed: nationwide or unmapped notices left over
// mean the area check isn't complete, so no green
// (nationwide and far-away notices are listed in the footer but don't hold back green: your choice)
const tfrCovered = (ctx) => srcOk(ctx.tfr) && !ctx.tfr.unmapped;
// ...and no airport fallback (saved location, weather-airport substitute, timed-out search, TDW)
const allOk = (ctx) => srcOk(ctx.notam) && tfrCovered(ctx) && !ctx.ap.fallback;
const ADVISORY = "Advisory only · airport area, not a route · full briefing required";

