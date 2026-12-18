// Medium: one line per runway, both ends side by side (17 | 35, 05 | 23).
// Airports with more than two runways show the two best-aligned ones.
// BEST_CAUTION: set by the widget when the weather or headings aren't fully reliable (backup or
// cached weather, approximate headings): the best runway is then amber, not green.
let BEST_CAUTION = false;
// Calm wind (owner, 14 Dec 2026): the runways are still listed, none marked best (no star, no
// color), each saying "Calm" and "no pref" in place of its headwind and crosswind.
// The runway ends as a list for addGrid, every one marked calm
const calmList = () => SITE.runways.map((r, i) => ({ ...r, _i: i, hw: 0, hwRaw: 0, xw: 0, side: "", calm: true }));
// The runways (both ends, "17/35"), paved first, for the small widget
const calmPairs = () => {
  const out = [];
  for (let i = 0; i + 1 < SITE.runways.length; i += 2) out.push({ id: `${SITE.runways[i].id}/${SITE.runways[i + 1].id}`, surf: SITE.runways[i].surf, calm: true });
  return out.sort(pavedFirst);
};
// big: one pair of ends only (TDW Runway medium at a one-runway airport): taller boxes and larger
// text, filling the space that would otherwise sit empty (owner, 16 Dec 2026)
function addGrid(w, list, maxLines = 2, noBest = false, big = false) {
  const bySlot = {};
  list.forEach((r) => (bySlot[r._i] = r));     // by position, so same-named runways stay separate
  const bestI = noBest ? -1 : list[0]._i;
  const pairs = [];
  for (let i = 0; i + 1 < SITE.runways.length; i += 2) pairs.push([i, i + 1]);
  // More runways than lines: the best runway's pair always shows, then paved before
  // unpaved, then most headwind (unrounded).
  const rank = (pair) => Math.max(...pair.map((i) => bySlot[i].hwRaw));
  const hasBest = (pair) => pair.includes(bestI);
  const shown = pairs.length > maxLines
    ? [...pairs].sort((a, b) => hasBest(b) - hasBest(a) || pavedFirst(bySlot[a[0]], bySlot[b[0]]) || rank(b) - rank(a)).slice(0, maxLines)
    : pairs;
  shown.forEach((pair, i) => {
    if (i > 0) w.addSpacer(6);
    const line = w.addStack();
    line.layoutHorizontally();
    line.spacing = 8;
    for (const i of pair) addRow(line, bySlot[i], i === bestI, big && shown.length === 1);
  });
}

function addRow(w, rwy, best, big = false) {
  const row = w.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  row.setPadding(big ? 12 : 5, 8, big ? 12 : 5, 8);
  row.cornerRadius = 10;
  // Best wind alignment (not a runway approval): green ⭐ only when the inputs are reliable;
  // amber ⚠️ with backup/cached weather, approximate headings or a possible tailwind
  const tailRisk = rwy.hw < 0 || rwy.gtw > 0 || rwy.vtw > 0;
  const caution = best && (BEST_CAUTION || tailRisk || !!SITE.hdgApprox || !!SITE.recordOld || rwy.surf === "unknown");
  row.backgroundColor = best ? (caution ? C.cautionBg : C.bestBg) : C.rowBg;
  // "RP": right traffic published for this end (owner, 17 Dec 2026, option A); nothing when left or not known
  const name = row.addText((best ? `${rwyLabel(rwy)} ${caution ? "⚠️" : "⭐"}` : rwyLabel(rwy)) + (rwy.rp === true ? " RP" : ""));
  // Small widget, a long name ("35L/R", "17 🌱"): smaller text, so the whole name and its marker fit
  // (owner, 13 Dec 2026, option B: it had been cut to "35L/R…"); the medium and large are unchanged
  const fam = typeof config !== "undefined" ? (config.runsInWidget ? config.widgetFamily : (typeof PREVIEW_SIZE !== "undefined" ? PREVIEW_SIZE : "")) : "";
  const small = fam === "small", long = String(rwyLabel(rwy)).length > 3 || rwy.rp === true;
  name.font = Font.heavySystemFont(big ? 26 : small && long ? 15 : 20);
  name.textColor = C.white;
  name.lineLimit = 1;
  name.minimumScaleFactor = small ? 0.5 : 0.7;

  row.addSpacer();

  const col = row.addStack();
  col.layoutVertically();
  const sub = best ? (caution ? C.cautionText : C.bestText) : C.rowText;

  if (rwy.calm) {                              // calm: no headwind or crosswind to give, no preference
    for (const s of ["Calm", "no pref"]) {
      const r0 = col.addStack(); r0.addSpacer();
      const t0 = r0.addText(s); t0.font = Font.semiboldSystemFont(big ? 13 : 10); t0.textColor = C.rowText; t0.lineLimit = 1; t0.minimumScaleFactor = 0.7;
    }
    return;
  }
  const tail = rwy.hw < 0 || rwy.gtw || rwy.vtw;
  let hwLabel = rwy.hw >= 0 ? `HW ${rwy.hw}` : `TW ${Math.abs(rwy.hw)}`;
  // Gust tailwind: added after the sustained value (a headwind stays shown): "HW 3 · gust TW 5".
  // Always shown, SHOW_GUSTS or not: a tailwind is never hidden by a display setting
  if (rwy.gtw) hwLabel = rwy.hw < 0 ? `${hwLabel} G${rwy.gtw}` : `${hwLabel} · gust TW ${rwy.gtw}`;
  if (rwy.vtw) hwLabel += ` TW≤${rwy.vtw}`; // tailwind possible within the variable range
  const hwRow = col.addStack();
  hwRow.addSpacer();
  const hwT = hwRow.addText(hwLabel);
  hwT.font = Font.semiboldSystemFont(big ? 13 : 10);
  hwT.textColor = tail ? C.warn : sub;
  hwT.lineLimit = 1;
  hwT.minimumScaleFactor = 0.7;

  let xwLabel = rwy.xw === 0 ? "XW 0" : `XW ${rwy.xw}${rwy.side}`;
  // Gust crosswind: shown with SHOW_GUSTS, and always when it's 5 kt or more above the sustained one
  if (rwy.gxw && (SHOW_GUSTS || rwy.gxw - rwy.xw >= 5)) xwLabel = `XW ${rwy.xw}${rwy.side} G${rwy.gxw}`;
  if (rwy.vxw) xwLabel += ` ≤${rwy.vxw}`;    // up to this within the variable range
  const xwRow = col.addStack();
  xwRow.addSpacer();
  const xwT = xwRow.addText(xwLabel);
  xwT.font = Font.semiboldSystemFont(big ? 13 : 10);
  xwT.textColor = sub;
  xwT.lineLimit = 1;
  xwT.minimumScaleFactor = 0.7;
}
