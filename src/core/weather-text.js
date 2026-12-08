function ceilText(p) {
  // Sky not reported: don't claim SKC
  if (p.ceil === null && !skyKnown(p)) return "—";
  if (p.ceil === null) {
    const few = layers(p).find((c) => c && num(c.base) !== null);
    if (few) return `${few.cover}${String(Math.round(num(few.base) / 100)).padStart(3, "0")}`;
    return "SKC";
  }
  // The ceiling layer itself (heights compared as numbers); VV only when the ceiling is the vertical visibility
  const layer = layers(p).find((c) => c && ["BKN", "OVC", "OVX", "VV"].includes(c.cover) && num(c.base) === p.ceil);
  const cover = layer ? layer.cover : num(p.vertVis) === p.ceil ? "VV" : "BKN";
  return `${cover}${String(Math.round(p.ceil / 100)).padStart(3, "0")}`;
}

// q: ">" or "<" as reported (see visQual): kept, e.g. "<1/2", ">6"
function visText(v, q = "") {
  if (v === null) return "—";
  // The stated value back (without VIS_EPS), with its ">" / "<"
  const stated = (x) => Math.round(x * 10000) / 10000;
  if (q === "<") return `<${visText(stated(v + VIS_EPS))}`;
  if (q === ">" && stated(v - VIS_EPS) < 6) return `>${visText(stated(v - VIS_EPS))}`;
  if (v > 6) return "6+";
  if (v > 0 && v < 0.25) return "<1/4";
  if (Number.isInteger(v)) return String(v);
  // Show fractions the way a TAF writes them: 1/4, 1/2, 3/4, 1 1/2 ...
  const whole = Math.floor(v);
  const q4 = Math.round((v - whole) * 4) / 4;
  const frac = Math.abs(v - whole - q4) < 0.02 ? { 0.25: "1/4", 0.5: "1/2", 0.75: "3/4" }[q4] : null;   // exact quarters only
  if (frac) return whole ? `${whole} ${frac}` : frac;
  return String(Math.round(v * 100) / 100);
}

function windText(p) {
  const spd = num(p && p.wspd);
  if (p && p.windBad) return "?";                     // reported but invalid
  if (spd === null || spd < 0) return "—";          // not reported: never "Calm"
  const gst = num(p.wgst) ?? 0;
  if (spd === 0 && gst === 0) return "Calm";
  const d = num(p.wdir);
  // VRB only when reported; "~" after the direction = worked out for a BECMG change in progress
  // (VRB~: the direction swings; 180~: the speed or gust is the worse of before and after)
  const est = p.wdirEst || p.windEst ? "~" : "";
  const dir = (p.wdir === "VRB" ? "VRB" : d === null || d < 0 || d > 360 ? "---" : String(d).padStart(3, "0")) + est;
  return `${dir}@${spd}${gst > 0 ? "G" + gst : ""}`;
}

// "6 PM" if today, else "Mon 6 PM"
function dayTimeText(epoch) {
  const d = new Date(epoch * 1000);
  if (d.toDateString() === new Date().toDateString()) return timeText(epoch);
  const df = new DateFormatter();
  df.dateFormat = "EEE";
  return `${df.string(d)} ${timeText(epoch)}`;
}

function timeText(epoch) {
  const d = new Date(epoch * 1000);
  const df = new DateFormatter();
  df.dateFormat = d.getMinutes() ? "h:mm a" : "h a";
  return df.string(d);
}

// True between sunrise and sunset (sun's center above -0.833°, the standard
// sunrise/sunset definition). Accurate to a minute or two, plenty for an icon.
function sunIsUp(date, lat, lon) {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5; // days since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) * 15 * rad;
  const ha = gmst + lon * rad - ra;
  const alt = Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha));
  return alt / rad > -0.833;
}

function headerIcon(cat) {
  // Sun position: this airport's, else (icon only) the TAF station's, else TDW's
  // Each position used only whole (both numbers valid, in range, not 0,0): never one airport's latitude
  // with another's longitude
  const alt = typeof ICON_POS !== "undefined" && ICON_POS && posValid(ICON_POS.lat, ICON_POS.lon) ? ICON_POS : TDW;
  const pos = posValid(SITE.lat, SITE.lon) ? SITE : alt;
  const lat = num(pos.lat), lon = num(pos.lon);
  if (!sunIsUp(new Date(), lat, lon) && NIGHT_ICON[cat]) return NIGHT_ICON[cat];
  return ICON[cat];
}
