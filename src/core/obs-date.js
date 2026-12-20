function obsDate(m) {
  if (m.obsTime) return new Date(m.obsTime * 1000);
  if (m.reportTime) return new Date(m.reportTime);
  return new Date(NaN); // no time: never shown as "now"
}

// The newer incomplete report beside a saved one, in a few words: "newer 9:53 PM: dir missing,
// 25G35 kt" (its wind shown when it's stronger than the saved report's: a known worse wind isn't hidden)
// label: the first word ("newer" beside a saved report; the airport's name beside a backup's report)
function newerText(newer, used, label = "newer") {
  if (!newer) return "";
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const w = windCheck(newer), u = windCheck(used);
  const what = w.none ? "wind missing" : w.bad ? "wind invalid" : "dir missing";
  const peak = (x) => (x.none || x.bad ? 0 : Math.max(x.spd, x.gst || 0));
  const stronger = !w.none && !w.bad && peak(w) > peak(u) ? `, ${w.spd}${w.gst ? `G${w.gst}` : ""} kt` : "";
  return `${label} ${df.string(obsDate(newer))}: ${what}${stronger}`;
}
