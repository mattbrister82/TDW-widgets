// ---------- Drawing ----------
// Width (pt) to show the chart at: the large widget's width less 24 pt padding. Scriptable doesn't
// report a widget's size, so it's taken from the screen (Apple's large widget sizes): phones 336 on
// the biggest, 312 on 6.1-inch, 300 smaller. iPads by their shorter side (orientation doesn't
// matter): 12.9/13-inch 379 pt widget -> 355; 11-inch and Air 342 -> 318; 10.2-inch 320 -> 296;
// smaller and mini 305 -> 281.
function chartWidth(sw, sh, pad) {
  if (!pad) return sw >= 428 ? 336 : sw >= 390 ? 312 : 300;
  const s = Math.min(sw, sh);
  return s >= 1024 ? 355 : s >= 820 ? 318 : s >= 810 ? 296 : 281;
}
const CW = 680, CH = 427;                        // canvas (shown at about half size)
const SX0 = 46, SX1 = CW - 8, SY0 = 26, SY1 = 268; // cross-section box
const STRIP_Y = 278, STRIP_H = 30;
function dashedLine(dc, x0, y0, x1, y1, on = 7, off = 5) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (!len) return;
  const p = new Path();
  for (let s = 0; s < len; s += on + off) {
    const e = Math.min(len, s + on);
    p.move(new Point(x0 + ((x1 - x0) * s) / len, y0 + ((y1 - y0) * s) / len));
    p.addLine(new Point(x0 + ((x1 - x0) * e) / len, y0 + ((y1 - y0) * e) / len));
  }
  dc.addPath(p); dc.strokePath();
}
// Wind barb at (x, y): staff toward where the wind comes from (north up, true), a full barb per
// 10 kt, half per 5, a pennant per 50
function windBarb(dc, x, y, dir, spd, color, len = 22) {
  if (!(spd >= 2.5)) { dc.setStrokeColor(color); dc.setLineWidth(1.3); dc.strokeEllipse(new Rect(x - 3, y - 3, 6, 6)); return; }   // calm
  const a = (dir * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), px = -dy, py = dx;
  const x2 = x + dx * len, y2 = y + dy * len;
  const st = new Path(); st.move(new Point(x, y)); st.addLine(new Point(x2, y2));
  let n = Math.round(spd / 5), pos = 0;
  const flags = new Path();
  while (n >= 10) { const bx = x2 - dx * pos, by = y2 - dy * pos;
    flags.move(new Point(bx, by)); flags.addLine(new Point(bx + px * 10 - dx * 3, by + py * 10 - dy * 3)); flags.addLine(new Point(bx - dx * 7, by - dy * 7)); flags.closeSubpath(); pos += 9; n -= 10; }
  while (n >= 2) { const bx = x2 - dx * pos, by = y2 - dy * pos; st.move(new Point(bx, by)); st.addLine(new Point(bx + px * 10 + dx * 3, by + py * 10 + dy * 3)); pos += 5; n -= 2; }
  if (n === 1) { const bx = x2 - dx * (pos || 5), by = y2 - dy * (pos || 5); st.move(new Point(bx, by)); st.addLine(new Point(bx + px * 6 + dx * 2, by + py * 6 + dy * 2)); }
  dc.addPath(st); dc.setStrokeColor(new Color("#0B1220", 0.85)); dc.setLineWidth(4); dc.strokePath();   // dark edge: readable over clouds
  dc.addPath(st); dc.setStrokeColor(color); dc.setLineWidth(2); dc.strokePath();
  if (pos && Math.round(spd / 5) >= 10) { dc.addPath(flags); dc.setFillColor(color); dc.fillPath(); }
}
function dashedRect(dc, x, y, w, h, color, width = 2) {
  dc.setStrokeColor(new Color(color, 0.95)); dc.setLineWidth(width);
  dashedLine(dc, x, y, x + w, y); dashedLine(dc, x + w, y, x + w, y + h); dashedLine(dc, x + w, y + h, x, y + h); dashedLine(dc, x, y + h, x, y);
}
// back: a dark backing behind a left-aligned label, so a wind barb or cloud under it doesn't run
// through the text (owner, 19 Dec 2026). Its width is estimated from the text (a drawing can't
// measure text): about 0.58 of the font size for each character.
function label(dc, str, x, y, size, color, align = "left", w = 200, back = false) {
  if (back && align === "left") { dc.setFillColor(new Color("#0B1220", 0.85)); dc.fillRect(new Rect(x - 3, y, Math.min(w, Math.round(str.length * size * 0.58) + 6), size + 5)); }
  dc.setFont(Font.semiboldSystemFont(size)); dc.setTextColor(color);
  if (align === "center") { dc.setTextAlignedCenter(); dc.drawTextInRect(str, new Rect(x - w / 2, y, w, size + 6)); }
  else if (align === "right") { dc.setTextAlignedRight(); dc.drawTextInRect(str, new Rect(x - w, y, w, size + 6)); }
  else { dc.setTextAlignedLeft(); dc.drawTextInRect(str, new Rect(x, y, w, size + 6)); }
}
// Why a guidance row (lamp, mos, nws) has no data at any station, or "" when some station has it.
// LAMP and MOS are asked for every strip station; a station they don't cover stays dark.
function emptyGuideWhy(k, stations) {
  if (stations.some((st) => st.guide && st.guide[k])) return "";
  if (!stations.some((st) => !st.none)) return "";
  const states = Object.keys(SOURCES).filter((n) => n.startsWith(k + "-") || n === k).map((n) => SOURCES[n]);
  const busy = k !== "nws" && typeof IEM_LIMIT !== "undefined" && IEM_LIMIT;
  return busy ? `not loaded · Mesonet busy until ${clockText(IEM_LIMIT.until)}`
    : states.includes("time") ? "not loaded · out of time"
    : states.includes("failed") || !states.length ? "not loaded"
    : "none for these stations at your passing times";       // answered, but nothing at those times
}
// Why one guidance cell (lamp, mos, nws) is empty, in a word: "late" (no answer before the widget's
// time ran out), "failed" (the request failed), "none" (answered: nothing for this station at your
// passing time). "" for a station with no weather at all (the TAF strip says "no wx").
function guideCellWhy(k, st, sources) {
  if (!st || st.none) return "";
  const s = sources[k === "nws" ? `nws-${st.id}` : `${k}-${st.via || st.id}`];
  return s === "time" ? "late" : s === "failed" ? "failed" : "none";
}
// ---------- Labels of the hazard boxes (S204-F05, Dec 2026) ----------
// Where each box's label goes, so that none is printed over another (the owner's iPad had "TURB" over "ICE"),
// over your route line, the altitude, 0°C and "Mtn obscn" labels, or a PIREP. In order (S204-D10, D19, D28):
//   in the box's top left corner, as always; if that's taken, a row lower or further right in the box
//   turbulence in a short box: "TURB HI", else "TURB" with "HI" under it, else "HI"; else "HI" beside the box,
//     only where no other box is; LO the same way
//   a hazard wholly above the chart: "↑TURB FL240" (its base) in a row of its own under the chart's top edge, the
//     other labels a row lower. It never costs a hazard on the chart its label
//   no place: no label; its line under the chart comes first among hazards of equal rank (S204-D11: fitRows)
// The boxes take their turns in one fixed order (labelOrder), never the order the FAA lists them in (B-V02).
// boxes: [{ h, kind, base, top (feet; top null: not given), name, hl: "HI" | "LO" | null, x0, x1, y0, y1, above:
//   base in feet or null, hit }], one for each stretch; hit: at your altitude, labelled first. area: { x0, x1, y0, y1 }. blocked(x, y, w, h): something there.
// Returns [{ text, x, y, box }]. Text widths are estimated (a drawing can't measure text): LABEL_EM a character.
const LABEL_SIZE = 14, LABEL_ROW = 17, LABEL_H = 19, LABEL_EM = 0.65;
const labelW = (t) => t.length * LABEL_SIZE * LABEL_EM;
// At your altitude first; then ice, turbulence high, turbulence low, SIGMETs, CWAs (these two by hazard name); within
// a kind the lower base, the lower top (none given: last), further left. Only for the labels: not a ranking
const LABEL_KINDS = ["ICE", "TURB-HI", "TURB-LO", "SIG-", "CWA"];
const labelOrder = (a, b) => {
  const key = (x) => [x.hit ? 0 : 1, LABEL_KINDS.findIndex((k) => x.kind.startsWith(k)), x.kind, x.base, x.top ?? Infinity, x.x0, x.x1], p = key(a), q = key(b);
  for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] < q[i] ? -1 : 1;
  return 0;
};
function placeHazardLabels(boxes, area, blocked) {
  const sorted = [...boxes].sort(labelOrder), on = sorted.filter((b) => b.above === null), over = sorted.filter((b) => b.above !== null);
  const run = (first, last) => {
    const put = [];
    const free = (x, y, w) => x >= area.x0 + 2 && x + w <= area.x1 && y + LABEL_ROW <= area.y1 && !blocked(x, y, w, LABEL_ROW) && !put.some((p) => x < p.x + labelW(p.text) + 5 && x + w + 5 > p.x && y < p.y + LABEL_ROW && y + LABEL_ROW > p.y);
    const top = (b) => { const t = `↑${b.name} ${ftText(b.above)}`, w = labelW(t), x = Math.max(area.x0 + 4, Math.min(b.x0 + 4, area.x1 - w));
      for (let r = 0; r < 3; r++) if (free(x, area.y0 + 2 + r * LABEL_ROW, w)) return put.push({ text: t, x, y: area.y0 + 2 + r * LABEL_ROW, box: b }); };
    const inside = (b) => {
      const room = b.x1 - b.x0 - 8, forms = b.hl ? [[`${b.name} ${b.hl}`], [b.name, b.hl], [b.hl]].filter((f) => Math.max(...f.map(labelW)) <= room) : room > 32 ? [[b.name]] : [];
      for (const f of forms) {
        const w = Math.max(...f.map(labelW)), end = b.hl ? b.x1 - w - 2 : b.x1 - 32;
        const fits = (r) => b.y0 + 2 + (r + f.length) * LABEL_ROW <= b.y1 + 1;
        // Rows down first, then further right. The first row may reach below a very low box, as it always has
        for (let x = Math.max(area.x0 + 2, Math.min(b.x0 + 4, area.x1 - w)); x <= Math.max(b.x0 + 4, end); x += 6) {
          for (let r = 0; fits(r) || (r === 0 && f.length === 1); r++) {
            if (f.every((t, i) => free(x, b.y0 + 2 + (r + i) * LABEL_ROW, labelW(t)))) return f.forEach((text, i) => put.push({ text, x, y: b.y0 + 2 + (r + i) * LABEL_ROW, box: b }));
          }
        }
      }
      if (!b.hl) return;
      const w = labelW(b.hl), y = b.y0 + 2;
      for (const x of [b.x1 + 6, b.x0 - w - 6]) {
        if (free(x, y, w) && !boxes.some((o) => o !== b && o.above === null && x < o.x1 + 3 && x + w > o.x0 - 3 && y < o.y1 && y + LABEL_ROW > o.y0)) return put.push({ text: b.hl, x, y, box: b });
      }
    };
    first.forEach(top); on.forEach(inside); last.forEach(top);
    return put;
  };
  const got = (l) => new Set(l.map((p) => p.box)), alone = got(run([], []));
  // The labels above the chart go first, unless one of them costs a box on the chart its label: then after
  for (let n = over.length; ; n--) {
    const l = run(over.slice(0, n), over.slice(n)), g = got(l);
    if (!n || [...alone].every((b) => g.has(b))) return l;
  }
}
function drawRoute(ctx) {
  const { D, prof, fine, mpts, model, terrain, hazards, topFt, stations, frz } = ctx;
  const dc = new DrawContext();
  dc.size = new Size(CW, CH); dc.opaque = false; dc.respectScreenScale = true;
  const X = (s) => SX0 + ((SX1 - SX0) * s) / D;
  const Y = (ft) => SY1 - ((SY1 - SY0) * Math.max(0, Math.min(topFt, ft))) / topFt;
  // Grid and altitude labels
  for (let a = 0; a <= topFt; a += topFt > 20000 ? 10000 : 5000) {
    dc.setFillColor(R.grid); dc.fillRect(new Rect(SX0, Y(a), SX1 - SX0, 1));
    label(dc, a === 0 ? "SFC" : a >= 18000 ? `FL${a / 100}` : `${a / 1000}k`, 2, Math.max(SY0 + 1, Y(a) - 9), a >= 18000 ? 14 : 15, R.faint, "left", 60);   // room for "FL200" (cut to "FL20" on the owner's iPad, 27 Dec 2026)
  }
  // Model clouds (gray) and estimated icing (blue), per model point and level band
  const colW = (SX1 - SX0) / mpts.length;
  mpts.forEach((p, j) => {
    const m = modelAt(model || [], j, p.ms, 0, p.ground ?? null);   // air levels only (none under the terrain)
    if (!m) return;
    const lv = m.levels;
    lv.forEach((L, k) => {
      if (L.c === null || L.c < 20) return;
      const lo = k === 0 ? L.z - 400 : (lv[k - 1].z + L.z) / 2, hi = k === lv.length - 1 ? L.z + 1500 : (L.z + lv[k + 1].z) / 2;
      const x = Math.max(SX0, X(p.s) - colW / 2), w = Math.min(SX1, X(p.s) + colW / 2) - x;
      const icy = L.c >= ICE_CLOUD_PCT && L.t !== null && L.t >= ICE_T_MIN_C && L.t <= ICE_T_MAX_C;
      dc.setFillColor(new Color(icy ? R.ice : R.cloud, (icy ? 0.30 : 0.10) + (L.c / 100) * (icy ? 0.35 : 0.30)));
      dc.fillRect(new Rect(x, Y(hi), w, Math.max(1, Y(lo) - Y(hi))));
    });
  });
  // Freezing level (0 °C)
  const fz = frz.filter((f) => f.ft !== null);
  if (fz.length > 1) {
    dc.setStrokeColor(R.frz); dc.setLineWidth(2);
    for (let i = 1; i < fz.length; i++) dashedLine(dc, X(fz[i - 1].s), Y(fz[i - 1].ft), X(fz[i].s), Y(fz[i].ft), 5, 4);
  }
  // Hazard areas with altitudes (G-AIRMET ice/turbulence, SIGMETs)
  const step = D / (fine.length - 1);
  const runs = (idx) => { const r = []; let a = null, b = null; for (const i of idx) { if (a === null) { a = b = i; } else if (i === b + 1) b = i; else { r.push([a, b]); a = b = i; } } if (a !== null) r.push([a, b]); return r; };
  const boxes = [];
  for (const h of hazards) {
    const cwa = h.kind.startsWith("CWA");
    if (!["ICE", "TURB-HI", "TURB-LO"].includes(h.kind) && !h.kind.startsWith("SIG-") && !cwa) continue;
    const color = h.kind === "ICE" ? R.ice : h.kind.startsWith("SIG-") ? R.sigmet : cwa ? R.cwa : R.turb;
    for (const [a, b] of runs(h.idx)) {
      const s0 = Math.max(0, a * step - step / 2), s1 = Math.min(D, b * step + step / 2);
      const baseFt = Math.min(...h.idx.map((i) => hzBase(h, fine[i].frzFt)));
      const topH = h.top ?? topFt;
      dashedRect(dc, X(s0), Y(topH), X(s1) - X(s0), Y(baseFt) - Y(topH), color, h.kind.startsWith("SIG-") || cwa ? 3 : 2);
      const hl = h.kind.startsWith("TURB-") ? h.kind.slice(5) : null;
      boxes.push({ h, kind: h.kind, base: baseFt, top: h.top ?? null, color, hl, name: h.kind === "ICE" ? "ICE" : hl ? "TURB" : h.kind.startsWith("SIG-") ? h.label.replace(" SIGMET", "") : h.label,
        x0: X(s0), x1: X(s1), y0: Y(topH), y1: Y(baseFt), above: baseFt >= topFt ? baseFt : null, hit: atAltitude(h, fine).length > 0 });
    }
  }
  // Terrain
  const tp = new Path();
  tp.move(new Point(X(0), Y(0)));
  fine.forEach((p) => tp.addLine(new Point(X(p.s), Y(p.ground ?? p.groundNear ?? 0))));
  tp.addLine(new Point(X(D), Y(0))); tp.closeSubpath();
  dc.addPath(tp); dc.setFillColor(new Color("#8B5E34", 0.9)); dc.fillPath();
  const keep = [];   // [x, y, w, h]: what no hazard label may cover
  // Mountain obscuration: hatched band above the terrain where the AIRMET applies
  for (const h of hazards.filter((x) => x.kind === "MT_OBSC")) {
    dc.setStrokeColor(new Color(R.obsc, 0.85)); dc.setLineWidth(1.5);
    const every = Math.max(1, Math.round(fine.length / 80));      // same hatch spacing on any route length
    for (const i of h.idx.filter((i) => i % every === 0)) {
      const x = X(fine[i].s), g = fine[i].ground ?? fine[i].groundNear ?? 0;
      for (let k = 0; k < 3; k++) dashedLine(dc, x - 4, Y(g + 600 + k * 900), x + 4, Y(g + 1300 + k * 900), 20, 0);
    }
    const mid = fine[h.idx[Math.floor(h.idx.length / 2)]];
    if (mid) { const at = [X(mid.s) - 30, Y((terrain && terrain[h.idx[0]]) || 0) - 64]; label(dc, "Mtn obscn", ...at, 13, new Color(R.obsc)); keep.push([at[0] - 3, at[1], 82, 19]); }
  }
  // Winds aloft: barbs every 3,000 ft (5,000 on tall pictures) at every other model point, at the
  // time you'd pass it, so other altitudes can be compared at a glance
  if (model) {
    const stepFt = topFt > 20000 ? 5000 : 3000, barbCol = new Color("#E2E8F0", 0.95);
    mpts.forEach((p, j) => {
      if (j % 2 === 0 || j === mpts.length - 1) return;
      const fi = fine.reduce((a, b, i) => (Math.abs(b.s - p.s) < Math.abs(fine[a].s - p.s) ? i : a), 0);
      const g = terrain && terrain[fi] !== null ? terrain[fi] : 0;
      for (let a = stepFt; a < topFt; a += stepFt) {
        if (a < g + 800) continue;
        const m = modelAt(model, j, p.ms, a, terrain && terrain[fi] !== null ? terrain[fi] : null);
        if (m && m.wind) windBarb(dc, X(p.s), Y(a), m.wind.dir, m.wind.spd, barbCol);
      }
    });
  }
  // The hazard boxes' labels: over the barbs, on a dark backing (S204-D29), and before everything the backing must
  // not cover: your route line with its wind band, the altitude, 0°C and the PIREPs (drawn below)
  const halfBand = (h) => (h === null || h === undefined ? 0 : Math.min(14, Math.abs(h) * 0.3) + 1);
  const crossesRoute = (x, y, w, ht) => { for (let i = 1; i < fine.length; i++) { const a = fine[i - 1], b = fine[i], xa = X(a.s), xb = X(b.s); if (xb < x || xa > x + w) continue;
    const m = Math.max(4, halfBand(a.hw), halfBand(b.hw)) + 1, ya = Y(a.alt), yb = Y(b.alt), at = (v) => ya + ((yb - ya) * (Math.max(xa, Math.min(xb, v)) - xa)) / Math.max(1e-6, xb - xa), p = at(x), q = at(x + w);
    if (Math.min(p, q) - m < y + ht && Math.max(p, q) + m > y) return true; } return false; };
  const frzAt = fz.length > 1 ? fz[Math.floor(fz.length / 2)] : null, topText = `${Math.round(prof.top).toLocaleString("en-US")} ft${prof.capped ? " (peak)" : ""}`;
  if (frzAt) keep.push([X(frzAt.s) + 1, Y(frzAt.ft) - 18, 32, 19]);
  keep.push([X(D / 2) - 63, Y(prof.top) - 22, topText.length * 15 * LABEL_EM + 6, 20]);
  for (const r of ctx.pireps || []) if (r.ice > 0 || r.turb > 0) keep.push([X(r.s) - 14, Y(r.ft) - 10, 28, 20]);
  const labels = placeHazardLabels(boxes, { x0: SX0, x1: SX1, y0: SY0, y1: SY1 }, (x, y, w, ht) => crossesRoute(x - 3, y, w + 6, ht + 2) || keep.some((k) => x - 3 < k[0] + k[2] && x + w + 3 > k[0] && y < k[1] + k[3] && y + ht + 2 > k[1]));
  for (const l of labels) label(dc, l.text, l.x, l.y, LABEL_SIZE, new Color(l.box.color), "left", 200, true);
  // Hazards drawn as boxes with no label on any stretch: their lines come first among equals (S204-D11)
  const named = new Set(labels.map((l) => l.box.h));
  ctx.unlabelled = new Set(boxes.map((b) => b.h).filter((h) => !named.has(h)));
  // Headwind band around your route line: red = headwind, green = tailwind, width = strength
  for (let i = 1; i < fine.length; i++) {
    const a = fine[i - 1], b = fine[i];
    if (a.hw === null || b.hw === null) continue;
    const h = (a.hw + b.hw) / 2, wd = Math.min(14, Math.abs(h) * 0.3) + 1;
    const q = new Path();
    q.move(new Point(X(a.s), Y(a.alt) - wd)); q.addLine(new Point(X(b.s), Y(b.alt) - wd));
    q.addLine(new Point(X(b.s), Y(b.alt) + wd)); q.addLine(new Point(X(a.s), Y(a.alt) + wd)); q.closeSubpath();
    dc.addPath(q); dc.setFillColor(new Color(h >= 0 ? "#E24B4A" : "#22A447", 0.5)); dc.fillPath();
  }
  // Route (your climb, cruise and descent) with dots at the stations
  const rp = new Path();
  fine.forEach((p, i) => (i ? rp.addLine(new Point(X(p.s), Y(p.alt))) : rp.move(new Point(X(p.s), Y(p.alt)))));
  dc.addPath(rp); dc.setStrokeColor(new Color("#0B1220", 0.9)); dc.setLineWidth(5); dc.strokePath();   // dark edge: visible over clouds
  dc.addPath(rp); dc.setStrokeColor(R.route); dc.setLineWidth(3); dc.strokePath();
  // The labels last, each on a dark backing (drawn after the barbs and the route, so nothing crosses them)
  if (frzAt) label(dc, "0°C", X(frzAt.s) + 4, Y(frzAt.ft) - 18, 14, R.frz, "left", 200, true);
  label(dc, topText, X(D / 2) - 60, Y(prof.top) - 22, 15, R.white, "left", 160, true);
  // PIREPs: icing = blue dot, turbulence = yellow triangle; moderate or worse larger, white edge
  for (const r of ctx.pireps || []) {
    const x = X(r.s), y = Y(r.ft);
    if (r.ice > 0) {
      const big = r.ice >= 2, rad = big ? 7 : 5, xi = r.turb > 0 ? x - 5 : x;
      dc.setFillColor(new Color(R.ice, big ? 1 : 0.75)); dc.fillEllipse(new Rect(xi - rad, y - rad, rad * 2, rad * 2));
      if (big) { dc.setStrokeColor(R.white); dc.setLineWidth(1.5); dc.strokeEllipse(new Rect(xi - rad, y - rad, rad * 2, rad * 2)); }
    }
    if (r.turb > 0) {
      const big = r.turb >= 2, a = big ? 8 : 6, xt = r.ice > 0 ? x + 5 : x;
      const tri = new Path();
      tri.move(new Point(xt, y - a)); tri.addLine(new Point(xt + a, y + a * 0.8)); tri.addLine(new Point(xt - a, y + a * 0.8)); tri.closeSubpath();
      dc.addPath(tri); dc.setFillColor(new Color(R.turb, big ? 1 : 0.75)); dc.fillPath();
      if (big) { dc.addPath(tri); dc.setStrokeColor(R.white); dc.setLineWidth(1.5); dc.strokePath(); }
    }
  }
  // Stations along the top, ticks on the route
  let lastX = -99;
  for (const st of stations) {
    const x = X(st.s);
    dc.setFillColor(new Color("#FFFFFF", 0.25)); dc.fillRect(new Rect(x, SY0, 1, SY1 - SY0));
    // End airports aligned inward so they're never cut off at the edges
    const al = st.s === 0 ? "left" : st.s >= D ? "right" : "center";
    if (x - lastX > 44 || st.end || st.wp) { label(dc, disp(st.id), al === "left" ? x - 4 : al === "right" ? x + 4 : x, 2, 14, st.end || st.wp ? R.white : R.label, al, 70); lastX = x; }
  }
  // Surface category strip (TAF at your passing time; METAR near now); TEMPO worse: lower third
  for (let k = 0; k < stations.length; k++) {
    const st = stations[k];
    const x0 = k === 0 ? SX0 : (X(stations[k - 1].s) + X(st.s)) / 2;
    const x1 = k === stations.length - 1 ? SX1 : (X(st.s) + X(stations[k + 1].s)) / 2;
    dc.setFillColor(new Color(CATCOL[st.cat.cat] || CATCOL.UNK)); dc.fillRect(new Rect(x0 + 1, STRIP_Y, x1 - x0 - 2, STRIP_H));
    if (st.cat.tempo) { dc.setFillColor(new Color(CATCOL[st.cat.tempo])); dc.fillRect(new Rect(x0 + 1, STRIP_Y + STRIP_H * 0.62, x1 - x0 - 2, STRIP_H * 0.38)); }
    const txt = st.cat.cat === "UNK" ? (st.none ? "no wx" : st.m && !st.taf && !st.tafBad ? "no TAF" : "N/A") : `${st.cat.cat}${st.via ? ` ${disp(st.via)}` : ""}`;
    if (x1 - x0 > 52) label(dc, txt, (x0 + x1) / 2, STRIP_Y + 5, txt.length > 7 ? 12 : 14, R.white, "center", x1 - x0);
  }
  // IFR AIRMET: purple line under the strip
  for (const h of hazards.filter((x) => x.kind === "IFR")) {
    dc.setFillColor(new Color(CATCOL.LIFR));
    for (const [a, b] of runs(h.idx)) dc.fillRect(new Rect(X(Math.max(0, a * step - step / 2)), STRIP_Y + STRIP_H + 3, X(Math.min(D, b * step + step / 2)) - X(Math.max(0, a * step - step / 2)), 5));
  }
  label(dc, "TAF", 2, STRIP_Y + 6, 14, R.faint, "left", 42);
  // Guidance rows: LAMP, GFS MOS, NWS at each station's passing time (dark = no data)
  const ROWS = [["METAR", "metar"], ["LAMP", "lamp"], ["MOS", "mos"], ["NWS", "nws"]];   // METAR: now, not at your passing time
  ROWS.forEach(([name, k], r) => {
    const y = STRIP_Y + STRIP_H + 12 + r * 15;
    label(dc, name, 2, y - 2, 12, R.faint, "left", 42);
    const rowWhy = k !== "metar" && emptyGuideWhy(k, stations);       // the whole row empty: said once, below
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i], g = st.guide && st.guide[k];
      const x0 = i === 0 ? SX0 : (X(stations[i - 1].s) + X(st.s)) / 2;
      const blank = !g && !rowWhy && k !== "metar" ? guideCellWhy(k, st, SOURCES) : "";
      const x1 = i === stations.length - 1 ? SX1 : (X(st.s) + X(stations[i + 1].s)) / 2;
      const col = !g ? new Color(CATCOL.UNK, 0.45) : g.sky ? new Color("#94A3B8", 0.15 + (g.pct / 100) * 0.5) : new Color(CATCOL[g.cat] || CATCOL.UNK, g.cat === "UNK" ? 0.45 : 1);
      dc.setFillColor(col); dc.fillRect(new Rect(x0 + 1, y, x1 - x0 - 2, 11));
      if (g && g.sky && x1 - x0 > 40) label(dc, g.sky, (x0 + x1) / 2, y - 2, 11, R.white, "center", x1 - x0);
      // An empty cell says why when that's known (review of #155; owner, 20 Dec 2026), as the TAF
      // strip says "no TAF": never read as a quiet forecast
      if (blank && x1 - x0 > 40) label(dc, blank, (x0 + x1) / 2, y - 2, 11, blank === "none" ? R.label : R.warn, "center", x1 - x0);
      if (k === "lamp" && g && g.lp >= 20 && x1 - x0 > 16) label(dc, x1 - x0 > 50 ? `⚡${g.lp}%` : "⚡", (x0 + x1) / 2, y - 2, 11, R.white, "center", x1 - x0);
    }
    // A guidance row with nothing in it says why, in the row itself (review, 14 Dec 2026): an empty row
    // is never read as a quiet forecast
    if (rowWhy) label(dc, rowWhy, (SX0 + SX1) / 2, y - 2, 11, R.warn, "center", SX1 - SX0);
  });
  // Times: departure, arrival
  label(dc, ctx.depText, SX0, STRIP_Y + STRIP_H + 73, 15, R.label, "left", 260);
  label(dc, ctx.arrText, SX1, STRIP_Y + STRIP_H + 73, 15, R.label, "right", 300);
  return dc.getImage();
}

// ---------- Text ----------
const clockText = (ms) => { const df = new DateFormatter(); df.dateFormat = new Date(ms).toDateString() === new Date().toDateString() ? "h:mm a" : "EEE h:mm a"; return df.string(new Date(ms)); };
const zone = (ms = Date.now()) => { const df = new DateFormatter(); df.dateFormat = "zzz"; return df.string(new Date(ms)); };   // CST/CDT at that time
const hm = (min) => { if (!Number.isFinite(min) || min < 0) return "?"; const m = Math.round(min); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
const ftText = (ft) => (ft === null || ft === undefined ? "?" : ft >= 18000 ? `FL${Math.round(ft / 100)}` : `${Math.round(ft / 100) * 100}`.replace(/\B(?=(\d{3})+(?!\d))/g, ","));

function rtxt(stack, str, size, weight, color, lines = 1) {
  const t = stack.addText(str);
  t.font = weight === "mono" ? Font.regularMonospacedSystemFont(size) : weight === "bold" ? Font.boldSystemFont(size) : weight === "semi" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color; t.lineLimit = lines; t.minimumScaleFactor = 0.7;
  return t;
}

// PIREP lines, one for icing and one for turbulence. A report near your altitude (within
// PIREP_NEAR_FT of the planned altitude where it was made, or of the cruise altitude) takes the line, the worst of those first
// (owner, 19 Dec 2026: a LGT-MOD report at FL380 had taken the line on a 10,500 ft flight, because
// the worst report anywhere came first). Reports at other altitudes are never dropped unsaid: they
// are counted; with none near, the line says so and names the worst; a worse one elsewhere than the
// near one gets a line of its own.
// Short (owner, 19 Dec 2026, on the phone: about 58 characters fit a row at full size, and the first
// wording, over 80, was shrunk and still cut off). With none near: the count and the worst only (no
// place or age: the chart's marker shows where).
const PIREP_NEAR_FT = 3000;
const pirepAlt = (ft) => (ft >= 18000 ? ftText(ft) : `${ftText(ft)} ft`);
function pirepLines(pl, fine, stations, nowMs) {
  const out = [];
  const nearSt = (sv) => stations.reduce((x, y) => (!x || Math.abs(y.s - sv) < Math.abs(x.s - sv) ? y : x), null);
  // Near: within PIREP_NEAR_FT of your altitude where the report was made, or of your cruise altitude
  // (owner, 21 Dec 2026: moderate icing reported 1,000 ft above a 12,500 ft cruise read "not near
  // your alt", because at that spot the descent was down to about 6,000 ft)
  const cruise = Math.max(...fine.map((p) => p.alt).filter(Number.isFinite));
  const off = (r) => Math.min(Math.abs(r.ft - fine[r.i].alt), Number.isFinite(cruise) ? Math.abs(r.ft - cruise) : Infinity);
  for (const k of ["ice", "turb"]) {
    const rs = pl.filter((r) => r[k] >= 1);
    if (!rs.length) continue;
    const K = k === "ice" ? "ICE" : "TURB";
    const worst = (list) => list.reduce((x, y) => (y[k] > x[k] || (y[k] === x[k] && off(y) < off(x)) ? y : x));
    const near = rs.filter((r) => off(r) <= PIREP_NEAR_FT), far = rs.filter((r) => off(r) > PIREP_NEAR_FT);
    // "near CDS · 40m ago" (each only when known)
    const where = (r) => { const st = nearSt(r.s), ago = r.ms ? Math.max(0, Math.round((nowMs - r.ms) / 60000)) : null;
      return `${st ? ` near ${disp(st.id)}` : ""}${ago !== null ? ` · ${ageShort(ago)} ago` : ""}`; };
    const sevOf1 = (r) => SEV_TEXT[r[k]] || "";
    if (!near.length) {
      const r = worst(far);
      out.push({ rank: 12 + r[k] * 5, sev: "info", text: rs.length > 1 ? `🛩️ ${rs.length} ${K} PIREPs, none near your alt · worst ${sevOf1(r)} ${pirepAlt(r.ft)}`
        : `🛩️ 1 ${K} PIREP, not near your alt · ${sevOf1(r)} ${pirepAlt(r.ft)}` });
      continue;
    }
    const r = worst(near), others = rs.length - 1, wf = far.length ? worst(far) : null;
    const more = !others ? "" : far.length === others ? ` · +${others} other alt${others > 1 ? "s" : ""}` : ` · +${others} more`;
    out.push({ rank: 22 + r[k] * 5, sev: r[k] >= 2 ? "warn" : "info", text: `🛩️ PIREP ${sevOf1(r)} ${K} ${pirepAlt(r.ft)}${where(r)}${more}` });
    // A worse report at another altitude: named on its own line, never hidden behind the near one
    if (wf && wf[k] > r[k]) out.push({ rank: 12 + wf[k] * 5, sev: "info", text: `🛩️ Also ${sevOf1(wf)} ${K} ${pirepAlt(wf.ft)}${where(wf)}` });
  }
  return out;
}
// The points where a hazard is at the altitude you'd be flying there
const atAltitude = (h, fine) => h.idx.filter((i) => {
  const a = fine[i].alt, base = hzBase(h, fine[i].frzFt), top = h.top ?? 99999;
  return h.kind === "IFR" || h.kind === "MT_OBSC" ? a - (fine[i].ground ?? 0) < 3000 : a >= base - 500 && a <= top + 500;
});
// Hazard lines, worst first: at your altitude, then near it, then elsewhere along the route
function hazardLines(ctx) {
  const { hazards, fine, D } = ctx;
  const step = D / (fine.length - 1);
  const out = [];
  for (const h of hazards) {
    const nm = Math.round(h.idx.length * step);
    const hit = atAltitude(h, fine);
    const band = h.kind === "IFR" ? "surface" : h.kind === "MT_OBSC" ? "terrain" :
      `${h.base === "FZL" ? "FZL" : h.base === 0 ? "SFC" : ftText(h.base)}–${h.top ? ftText(h.top) : "?"}`;
    const rank = (h.kind.startsWith("SIG-") || h.kind.startsWith("CWA") ? 30 : h.kind === "ICE" ? 20 : h.kind.startsWith("TURB") ? 15 : 10) + (hit.length ? 10 : 0);
    out.push({ rank, sev: hit.length ? "warn" : "info", unlabelled: !!(ctx.unlabelled && ctx.unlabelled.has(h)),
      text: `${h.kind.startsWith("SIG-") ? "⚡️" : h.kind.startsWith("CWA") ? "📢" : h.kind === "ICE" ? "🧊" : h.kind.startsWith("TURB") ? "〰️" : h.kind === "IFR" ? "☁️" : "⛰️"} ` +
        `${h.label}${h.src === "G-AIRMET" ? " AIRMET" : ""} ${band} · ${nm} nm${hit.length && !["IFR", "MT_OBSC"].includes(h.kind) ? " · at your altitude" : hit.length ? " · on your climb/descent" : ""}` });
  }
  // What couldn't be checked (always listed, so "nothing found" is never read as "all clear"). In order of
  // what matters most, in few words (owner, 27 Dec 2026, option A): a phone may cut off the end
  const cv = ctx.coverage || {};
  const gaps = [], pct = (n) => `${Math.max(1, Math.round((n / fine.length) * 100))}%`, many = (n, one) => `${n} ${one}${n > 1 ? "s" : ""}`;
  // Advisories missing, incomplete or unreadable. Records that couldn't be read are counted, never
  // skipped as if they weren't there
  const ur = hazards.unread || {};
  if (!cv.gair) gaps.push(cv.gairUnread && cv.gairUnread.length ? `G-AIRMET ${cv.gairUnread.join(", ")} partly unreadable (readable areas shown)` : "G-AIRMETs unavailable");
  else if (cv.gairShort) gaps.push(`G-AIRMETs end ${clockText(cv.gairEnd)}`);
  if (!cv.sig) gaps.push("SIGMETs unavailable");
  if (!cv.cwa) gaps.push("CWAs unavailable");
  if (cv.cwa && ur.cwa) gaps.push(`${many(ur.cwa, "CWA")} unreadable`);
  if (cv.sig && ur.sig) gaps.push(`${many(ur.sig, "SIGMET")} unreadable`);
  if (cv.gair && ur.gair) gaps.push(`${many(ur.gair, "G-AIRMET area")} unreadable`);
  if (hazards.altBad) gaps.push(`${many(hazards.altBad, "advisory altitude")} unreadable (shown from SFC)`);
  if (cv.gair && hazards.gairUncovered && !cv.gairShort) gaps.push(`G-AIRMETs miss ${Math.round((hazards.gairUncovered / fine.length) * 100)}% of the route times`);
  // Terrain: points on the route line, and samples TERRAIN_CORRIDOR_NM each side of it (the corridor)
  if (cv.terrMissing || cv.corridorMissing) gaps.push(`terrain unknown: ${[cv.terrMissing ? `${cv.terrMissing}/${fine.length} points` : "", cv.corridorMissing ? many(cv.corridorMissing, "corridor sample") : ""].filter(Boolean).join(", ")}`);
  if (cv.terrNoTemp) gaps.push(`terrain: no cold correction${cv.terrNoTemp < fine.length - (cv.terrMissing || 0) ? ` at ${pct(cv.terrNoTemp)}` : ""}`);
  if (cv.terrSpacing > FINE_SPACING_NM * 1.05) gaps.push(`terrain every ${cv.terrSpacing.toFixed(1)} nm`);
  // Icing
  if (!cv.model) gaps.push("no model data (clouds, icing est., winds)");
  else if (cv.iceUnknownNm && !cv.modelGap) gaps.push(`icing unknown ${cv.iceUnknownNm} nm`);
  if (!cv.pirep) gaps.push("PIREPs unavailable");
  else if (cv.pirepUnread) gaps.push("PIREPs couldn't be read");
  else if (cv.pirepUnreadHz) gaps.push(`${many(cv.pirepUnreadHz, "icing/turb PIREP")} unreadable (no position or altitude)`);
  // Only those in effect now: none is issued yet for later on the route
  if (cv.sig && cv.sigShort) gaps.push("SIGMETs: now only");
  if (cv.cwa && cv.cwaShort) gaps.push("CWAs: now only");
  if (cv.lampNoTs) gaps.push("no LAMP thunderstorm chance");
  else if (cv.lampTsBad) gaps.push("LAMP thunderstorm chance unreadable at some hours");
  if (cv.elevEst && cv.elevEst.length) gaps.push(`${cv.elevEst.join(", ")} elevation est. (terrain model)`);
  if (cv.apOld && cv.apOld.length) gaps.push(`airport data over a year old: ${cv.apOld.join(", ")}`);
  if (cv.apFaaOld && cv.apFaaOld.length) gaps.push(`FAA airport data old: ${cv.apFaaOld.join(", ")}`);
  // Model values: missing, partly missing, or estimated (outside its hours / ground unknown)
  const mdl = cv.model ? [cv.modelGap ? `missing ${pct(cv.modelGap)}` : "", cv.modelPartial ? `partial ${pct(cv.modelPartial)}` : "", cv.modelEst ? `est. ${pct(cv.modelEst)}` : ""].filter(Boolean) : [];
  if (mdl.length) gaps.push(`model ${mdl.join(", ")}`);
  ctx.gaps = gaps;                      // shown on the bottom line (never pushed out by hazards)
  out.push(...pirepLines(ctx.pireps || [], fine, ctx.stations || [], Date.now()));
  const nearSt = (sv) => (ctx.stations || []).reduce((a, b) => (!a || Math.abs(b.s - sv) < Math.abs(a.s - sv) ? b : a), null);
  // LAMP thunderstorm chance (20% or more) at a station, at your passing time
  const ts = (ctx.stations || []).filter((st) => st.guide && st.guide.lamp && st.guide.lamp.lp >= 20);
  if (ts.length) {
    const t = ts.reduce((a, b) => (b.guide.lamp.lp > a.guide.lamp.lp ? b : a));
    out.push({ rank: 26, sev: "warn", text: `⚡ LAMP thunderstorm ${t.guide.lamp.lp}% near ${disp(t.id)}${ts.length > 1 ? ` (+${ts.length - 1} more)` : ""}` });
  }
  // Estimated profile close to (or below) the sampled terrain
  const tw = ctx.terrWarn;
  if (tw) { const st = nearSt(tw.p.s);
    out.push({ rank: 50, sev: "warn", text: `⛰️ ${tw.c < 0 ? `${ftText(-tw.c)} ft BELOW` : `Only ${ftText(tw.c)} ft above`} terrain${st ? ` near ${disp(st.id)}` : ""} (est. ±${TERRAIN_CORRIDOR_NM} nm, excl. obstacles)` }); }
  // Descent held high over terrain, then steeper than DESCENT_MAX_FPM to reach the field: said
  // (not when the profile is already below the terrain somewhere: that warning says what matters)
  const steep = tw && tw.c < 0 ? null : ctx.descSteep;
  // Short, so it fits one line at the terrain lines' larger size (owner, 13 Dec 2026, option B)
  if (steep) out.push({ rank: 52, sev: "warn", text: `⛰️ Descent into ${disp(ctx.destId)} ~${ftText(Math.round(steep / 50) * 50)} fpm (held ${ftText(DESCENT_CLEAR_FT)} ft above terrain)` });
  // More than one freezing level in the model (a warm layer aloft): freezing rain or drizzle possible
  const mf = fine.filter((p) => p.multiFrz);
  if (mf.length) { const st = nearSt(mf[0].s); out.push({ rank: 19, sev: "warn", text: `🌡️ Model: warm layer aloft with cloud${st ? ` near ${disp(st.id)}` : ""}: freezing rain/drizzle possible` }); }
  // Model icing estimate along your flight path (a rough rule: cloud at ICE_T_MIN_C to ICE_T_MAX_C). Short
  // (owner, 23 Dec 2026): on a full widget the long wording was cut off, and with it the count of hidden lines
  const iceNm = Math.round(fine.filter((p) => p.iceEst).length * step);
  if (iceNm) out.push({ rank: 18, sev: "warn", text: `🧊 Model icing est. ${iceNm} nm on path (not CIP/FIP)` });
  return out.sort((a, b) => b.rank - a.rank);
}

// The rows left for the lines under the chart: ROUTE_ROWS less the "Not checked" line (2 when shown)
// and the source-problems line. That line is drawn with up to two lines, so a text longer than one
// row (ROUTE_FOOT_CHARS at its 9 pt) is given two (review of #155: it was always given one, and a
// long provider warning on a crowded route took a row the budget hadn't set aside).
function rowBudget(gapsShown, problems) {
  const p = !problems ? 0 : [...String(problems)].length > ROUTE_FOOT_CHARS ? 2 : 1;
  return ROUTE_ROWS - (gapsShown ? 2 : 0) - p;
}
// The lines in the order they get a row: the highest priorities first; among hazards of the same priority and the
// same rank, one with no label on the chart (S204-D11); else the order added. The order on screen doesn't change
const claimOrder = (items) => items.map((x, i) => [x, i]).sort(([a, i], [b, j]) => b.pri - a.pri ||
  (a.hz && b.hz && a.rank !== undefined && a.rank === b.rank ? (b.unlabelled ? 1 : 0) - (a.unlabelled ? 1 : 0) : 0) || i - j).map(([x]) => x);
// The lines that fit the rows, in that order, one row each (a line drawn with two counts as one: see buildRoute)
function fitRows(items, rows) {
  return new Set(claimOrder(items).slice(0, Math.max(0, rows)));
}
// Rows for each line shown, in screen order: 1, or 2 for a hazard line longer than a row
// (ROUTE_ROW_CHARS) while free rows remain. free: rows of the budget not used (0 when a line is hidden).
function rowsFor2(shownItems, free) {
  let spare = Math.max(0, free);
  return shownItems.map((x) => (x.hz && x.len > ROUTE_ROW_CHARS && spare > 0 ? (spare--, 2) : 1));
}

// The oxygen line (14 CFR 91.211(a), by cabin pressure altitude), or null. The rule's three parts:
// (1) above 12,500 up to and including 14,000: the crew uses oxygen for the part of the flight at
//     those altitudes of more than 30 minutes; (2) above 14,000: the crew uses it the entire time;
// (3) above 15,000: each occupant is provided with it. Each part that applies is said (review of
// #160: time above 14,000 had hidden part 1, and part 1's 30 minutes had counted the time above 14,000
// too). ox: o2Exposure(); clock(ms): a time as text.
function o2Line(ox, clock) {
  if (!ox || !(ox.a125.min > 0)) return null;
  const band = Math.max(0, ox.a125.min - ox.a14.min);              // 12,500 to 14,000 only
  const parts = [];
  if (ox.a14.min > 0) parts.push(`>14,000 ${clock(ox.a14.first)}, ${Math.ceil(ox.a14.min)} min: crew O2 throughout`);
  if (band > 30) parts.push(`${ox.a14.min > 0 ? "12,500–14,000" : `>12,500 ${clock(ox.a125.first)},`} ${Math.ceil(band)} min: crew O2 after 30 min`);
  if (ox.a15.min > 0) parts.push(">15,000: O2 for each occupant");
  if (parts.length) return { pri: 84, warn: true, text: `🫁 Cabin ${parts.join(" · ")} (91.211)` };
  return { pri: 30, warn: false, text: `🫁 Cabin >12,500 ${Math.floor(band)} min (crew O2 after 30 min, 91.211)` };
}

// Which lines are shown, and where the hidden hazards are counted: on the last hazard line shown; with
// none, or a terrain line (its "excl. obstacles" would be pushed off the end), on the bottom line. budget:
// the rows free with or without a bottom line. When that line is there only for the count, it is one short
// row: a line ranked below an advisory at your altitude (HZ_PRI) gives way to it. When every line shown
// ranks above that (oxygen, fuel, limits, terrain), none does: the row comes from the slack ROUTE_ROWS
// leaves (review of #198, Dec 2026: two rows had been set aside, and the oxygen warning was hidden)
const HZ_PRI = 80;
function placeLines(items, gaps, budget) {
  let gapsShown = gaps, shown = fitRows(items, budget(gapsShown));
  const hid = (hz) => items.filter((x) => !shown.has(x) && !!x.hz === hz).length;
  if (!gapsShown && hid(false)) { gapsShown = true; shown = fitRows(items, budget(true)); }
  const lastHz = [...items].reverse().find((x) => x.hz && shown.has(x)), own = !!lastHz && !lastHz.terr;
  if (!gapsShown && hid(true) && !own) {
    const low = claimOrder(items).filter((x) => shown.has(x)).pop();
    if (low.pri < HZ_PRI) shown.delete(low);
  }
  return { shown, gapsShown, hz: hid(true), other: hid(false), lastHz, onHz: own ? hid(true) : 0 };
}
// Hidden hazards counted at the start of a hazard line, after its icon: never the part cut off
function withHidden(text, n) {
  return n ? text.replace(/^(\S+ )/, `$1(+${n} hazard${n > 1 ? "s" : ""}) `) : text;
}
// The line under the hazards: what is hidden first (hazards apart from other lines), then what wasn't checked
function bottomLine(hz, other, gaps) {
  const hid = [hz ? `${hz} hazard${hz > 1 ? "s" : ""}` : "", other ? `${other} other line${other > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
  const l = [hid ? `${hid} hidden` : "", gaps.length ? `Not checked: ${gaps.join(" · ")}` : ""].filter(Boolean).join(" · ");
  return l ? `⚠️ ${l}` : "";
}
function buildRoute(ctx) {
  const w = new ListWidget();
  const g = new LinearGradient(); g.colors = [R.bg1, R.bg2]; g.locations = [0, 1];
  w.backgroundGradient = g;
  w.setPadding(12, 12, 14, 12);   // bottom 14: the bottom line as far from the edge as in Perf, NOTAM, Large
  w.refreshAfterDate = new Date(Date.now() + ROUTE_REFRESH_MINUTES * 60000);
  w.url = `https://aviationweather.gov/gfa/`;
  const P = ROUTE_PARAM;
  // Header: route, altitude, departure, time en route
  const h = w.addStack(); h.centerAlignContent();
  rtxt(h, `✈️ ${P.codes.map(disp).join(" → ")}`, 14, "bold", R.white);   // an icon like the other large widgets (owner, 17 Dec 2026)
  const altTxt = P.fl && !ctx.prof.capped ? `FL${Math.round(P.alt / 100)}` : `${ftText(ctx.prof.top)} ft`;
  rtxt(h, `  ${altTxt}${P.ifr ? " IFR" : ""}${P.altAssumed ? " (assumed)" : ctx.prof.capped ? " (peak: short route)" : ""} · ${Math.round(ctx.D)} nm `, 11, "", P.altAssumed || ctx.prof.capped ? R.warn : R.label);
  h.addSpacer();
  // No ETE when part of the route can't be flown against the wind (never a made-up time)
  // Times that didn't settle between passes are marked approximate (~)
  rtxt(h, ctx.wstat && ctx.wstat.noProgress ? "ETE ?" : `ETE ${ctx.approx ? "~" : ""}${hm(ctx.eteMin)}${ctx.wstat && ctx.wstat.noWind ? "*" : ""}`, 11, "semi", ctx.wstat && (ctx.wstat.noProgress || ctx.wstat.noWind) || ctx.approx ? R.warn : R.text);
  w.addSpacer(2);
  const img = drawRoute(ctx);
  const ss = typeof Device !== "undefined" && Device.screenSize ? Device.screenSize() : null;
  const pad = typeof Device !== "undefined" && Device.isPad && Device.isPad();
  const iw = chartWidth(ss ? ss.width : 390, ss ? ss.height : 844, pad);
  const wi = w.addImage(img);
  wi.imageSize = new Size(iw, (iw * CH) / CW);
  w.addSpacer(3);
  // The lines under the chart compete for a fixed space (about 8 rows on a phone; "Not checked"
  // takes 2 when shown). Each gets a priority; the most important are shown, in this order on
  // screen, and what didn't fit is counted ("+N hazards", "N other lines hidden"), so a critical
  // warning (AFM limits, fuel, below-terrain, no ETE) is never pushed out by lower-priority lines.
  const items = [];   // { pri, hz?, draw(extra) }
  // Each line counts as one row. Three (fuel, AFM limits, the cruising-altitude rule) are drawn with
  // up to two lines and still count as one: ROUTE_ROWS leaves about a row of slack for that on a
  // phone, and counting them as two hid the altitude-rule warning on ordinary routes (tried in the
  // review of #155, not kept).
  const add = (pri, draw, hz = false, len = 0, terr = false, l = {}) => items.push({ pri, draw, hz, len, terr, rank: l.rank, unlabelled: l.unlabelled });
  const add2 = (pri, text, color) => add(pri, () => rtxt(w, text, 10, "semi", color, 2));
  // Winds and temperatures at cruise
  // At cruise; a route too short to level off: around its peak
  const hasCruise = ctx.fine.some((p) => p.phase === "cruise");
  const cr = ctx.fine.filter((p) => (hasCruise ? p.phase === "cruise" : p.alt >= ctx.prof.top - 500) && p.hw !== null);
  if (cr.length) {
    // Temperatures: only those known (an unknown one is never 0 °C)
    const ts = cr.map((p) => p.oat).filter((v) => v !== null && Number.isFinite(v));
    const avg = cr.reduce((s, p) => s + p.hw, 0) / cr.length, max = Math.max(...cr.map((p) => p.hw)), minT = ts.length ? Math.min(...ts) : null, maxT = ts.length ? Math.max(...ts) : null;
    const fz = ctx.frz.filter((f) => f.ft !== null).map((f) => f.ft);
    add(90, () => rtxt(w, `${P.fl && !ctx.prof.capped ? `FL${Math.round(P.alt / 100)}` : ftText(ctx.prof.top)}: ${avg >= 0 ? "HW" : "TW"} ${Math.abs(Math.round(avg))} kt avg${max >= 5 && max - avg >= 5 ? `, HW max ${Math.round(max)}` : ""} · OAT ${minT === null ? "?" : `${Math.round(minT)}/${Math.round(maxT)}°C`}${fz.length ? ` · 0°C ${ftText(Math.min(...fz))}–${ftText(Math.max(...fz))}` : ""}`,
      10, "semi", max >= 30 ? R.warn : R.text));
  } else add(90, () => rtxt(w, "Winds aloft unavailable: ETE without wind", 10, "semi", R.warn));
  const ws = ctx.wstat;
  if (ws && ws.noProgress) add(98, () => rtxt(w, `⚠️ Wind at or above airspeed on ${Math.round((ws.noProgress / ws.segs) * 100)}% of the route: no ETE`, 10, "semi", R.warn));
  else if (ws && ws.noWind && ctx.model) add(70, () => rtxt(w, `* No model winds on ${Math.round((ws.noWind / ws.segs) * 100)}% of the route: no-wind time used there`, 9, "", R.warn));
  else if (ws && ws.slow) add(85, () => rtxt(w, `⚠️ Ground speed under ${FP_SLOW_KT} kt on ${Math.max(1, Math.round((ws.slow / ws.segs) * 100))}% of the route`, 10, "semi", R.warn));
  // Fuel (AFM climb and cruise, descent estimate; from the same profile as the times). Owner's
  // choice: the total only; what's left, and warnings, only when they say something. Without FUEL,
  // compared with full tanks (said). The reserve is the personal one chosen (RES, 45 min default),
  // at the chosen power's flow: not a finding of 14 CFR 91.151/91.167 fuel compliance (alternate,
  // conditions and actual fuel aren't known here).
  const fu = ctx.fuel, cf = ctx.cruiseFlags || {};
  // AFM cruise table: gray cells or outside the table are said, never shown as sure numbers
  const afmNote = cf.gray ? " · AFM: may not be achievable (hot)" : cf.tempOut ? " · temp outside AFM table" : cf.altOut ? " · alt outside AFM table" : "";
  const pw = `${P.power}% (${fu ? fu.gph : CRUISE[P.power].gph} gph)`;
  if (fu && fu.assumedFull) add2(95, `⛽ ~${Math.ceil(fu.total)} gal${fu.est ? "*" : ""} at ${pw}` +
    (fu.short ? ` · MORE THAN ${USABLE_GAL} USABLE` : fu.underRes ? ` · under ${fu.resMin} min reserve even from full tanks` : "") + afmNote,
    fu.short ? R.red : fu.underRes || afmNote ? R.warn : R.text);
  else if (fu) add2(95, `⛽ ~${Math.ceil(fu.total)} of ${fu.start} gal${fu.est ? "*" : ""} at ${pw} · lands ~${Math.max(0, Math.floor(fu.land))}` +
    (fu.short ? " · NOT ENOUGH FUEL" : fu.underRes ? ` · under ${fu.resMin} min reserve` : "") + afmNote,
    fu.short ? R.red : fu.underRes || afmNote ? R.warn : R.text);
  else add(95, () => rtxt(w, "⛽ Fuel: can't compute (wind ≥ airspeed in part)", 10, "semi", R.warn));
  // AFM limitations (Section 2)
  if (ctx.limits && ctx.limits.length) add2(100, `⚠️ ${ctx.limits.join(" · ")}`, R.red);
  // Cruising altitude rule (VFR 91.159 / IFR 91.179): only when the altitude doesn't fit the direction, or can't be judged
  if (ctx.vfr && ctx.vfr.text) add2(60, `⚠️ ${ctx.vfr.text}`, R.warn);
  // Oxygen (14 CFR 91.211), by cabin pressure altitude (= pressure altitude here: unpressurized).
  // Crew must USE oxygen; above 15,000 each occupant must be PROVIDED with it. Minutes compared
  // unrounded; shown rounded up when over 30.
  const ol = o2Line(ctx.o2, clockText);
  if (ol) add(ol.pri, () => rtxt(w, ol.text, 10, "semi", ol.warn ? R.warn : R.text, 2));
  // Best altitude from the model's winds
  // Wind-only time comparison (not a recommendation); what the faster altitude passes through
  const b = ctx.best;
  if (b && b.skipped) add(35, () => rtxt(w, `⏱ Altitude comparison skipped: ${b.skipped}`, 10, "", R.label));
  else if (b && b.none) add(40, () => rtxt(w, `⏱ Wind only: ${ftText(b.lo)}–${ftText(b.hi)} not compared: ${b.none}`, 10, "", R.warn));
  else if (b) {
    const save = Math.round(b.mine.min - b.fast.min);
    const notes = [...b.fast.hz, ...(b.fast.ice ? [`model icing est. ${b.fast.ice} nm`] : []), ...(b.fast.o2.a14.min > 0 ? ["O2 required"] : b.fast.o2.a125.min > 30 ? ["crew O2 >30 min"] : b.fast.o2.a125.min > 0 ? ["O2 if >30 min"] : [])];
    // "Nothing found there" only when the advisories and the icing estimate covered it all
    // Incomplete coverage is said beside what was found too (ROUTE-005, Dec 2026: only the advisory was),
    // and first, so it is never the part cut off; that line may take two
    const full = b.hzComplete && !b.fast.incomplete;
    const found = notes.length ? ` · ${full ? "" : "coverage incomplete there · "}${notes.join(", ")}` : full ? " · no advisories or icing est. found there" : " · advisory/icing coverage incomplete there";
    if (save >= 3) add(40, () => rtxt(w, `⏱ Wind only: ${ftText(b.fast.alt)} ft ${save} min faster${found}`, 10, "semi", b.fast.hz.length || b.fast.ice > b.mine.ice || !full ? R.warn : R.text, notes.length && !full ? 2 : 1));
    else add(35, () => rtxt(w, `⏱ Wind only: no altitude ${ftText(b.lo)}–${ftText(b.hi)} saves 3 min or more`, 10, "", R.label));
  }
  // Hazards, worst first: below/near terrain (92), at your altitude (80), elsewhere (45)
  const lines = hazardLines(ctx);
  if (!lines.length) add(50, () => rtxt(w, ctx.gaps && ctx.gaps.length ? "Nothing found in the sources that loaded (see Not checked): not an all-clear"
    : "None found: G-AIRMETs, SIGMETs, CWAs, PIREPs, model icing est. Not an all-clear.", 10, "", R.label));
  // Terrain and descent lines (rank 50+): a size larger, so they stand out from the rest (owner,
  // 13 Dec 2026, option B)
  lines.forEach((l) => add(l.rank >= 50 ? 92 : l.sev === "warn" ? HZ_PRI : 45, (more, rows) => rtxt(w, withHidden(l.text, more), l.rank >= 50 ? 11 : 10, "semi", l.sev === "warn" ? R.warn : R.text, rows || 1), true, [...l.text].length, l.rank >= 50, l));
  // Source problems (saved copies, missing sources, a provider's limit) get their own line above the
  // data credit (owner, 13 Dec 2026, option B), so the row budget leaves room for it
  const iemNote = IEM_LIMIT ? `⚠️ Mesonet busy (too many requests): LAMP/MOS asked again after ${clockText(IEM_LIMIT.until)}. ` : "";
  const omNote = OM_LIMIT ? `⚠️ Open-Meteo limit reached${omKind(OM_LIMIT.reason) ? ` (${omKind(OM_LIMIT.reason)})` : ""}: asked again after ${clockText(OM_LIMIT.until)}. ` : "";
  const srcNote = sourceNote(SOURCES, SOURCE_AGE, SOURCE_WHY);
  const problems = `${omNote}${iemNote}${srcNote}`.trim();
  // Fit: the highest priorities first (the order lines were added breaks ties), drawn in screen order
  const budget = (gaps) => rowBudget(gaps, problems);
  const { shown, gapsShown, hz: hidHz, other: hidOther, lastHz, onHz } = placeLines(items, !!(ctx.gaps && ctx.gaps.length), budget);
  // A long hazard line may take a second row while rows are free (owner, 19 Dec 2026: a long PIREP
  // line was shrunk to fit one row and still cut off, with three rows empty under it). Rows are
  // free only when every line is shown; each second row comes out of what is left of the budget.
  const vis = items.filter((x) => shown.has(x));
  const rows = rowsFor2(vis, hidHz + hidOther ? 0 : budget(gapsShown) - vis.length);
  vis.forEach((x, i) => x.draw(x === lastHz ? onHz : 0, rows[i]));
  // What wasn't checked comes straight under the lines it qualifies (review of #155; owner, 20 Dec
  // 2026: it had sat at the bottom, a blank band away from "Nothing found in the sources that
  // loaded"). Its two rows are still set aside in the budget, so hazards never push it out; the
  // source problems and the advisory stay at the bottom.
  const bottom = bottomLine(hidHz - onHz, hidOther, ctx.gaps || []);
  if (bottom) rtxt(w, bottom, 9, "semi", R.warn, 2);
  w.addSpacer();
  // The performance assumptions, always said: AFM cruise table weight (the descent estimate isn't
  // named here any more: owner, 17 Dec 2026), and the
  // pressure altitude when no altimeter setting was found. Open-Meteo and Mesonet limits, and sources
  // that didn't load or came from an old saved copy, are said in amber (above). The source list and
  // the reuse explanation (saved copies used while still current) were dropped (owner, 16 Dec 2026)
  if (problems) rtxt(w, problems, 9, "semi", R.warn, 2);
  // "Not a briefing" first, so it's never the part cut off. Centered, 9 pt grey, like the other large
  // widgets' bottom lines (owner, 16 Dec 2026)
  w.addSpacer(4);   // the same distance from the bottom edge in the four large widgets (14 pt) and 4 pt clear of the line above (owner, 21 Dec 2026)
  const adv = w.addStack();
  adv.addSpacer();
  const at = rtxt(adv, `Not a briefing · ${zone()} · SR22T AFM est. (ice-free, cruise 3,400 lb${ctx.paSrc ? "" : ", PA≈alt"})`, 9, "", R.label, 2);
  at.centerAlignText();
  adv.addSpacer();
  return w;
}

function routeError(msg) {
  const w = new ListWidget();
  w.backgroundColor = R.bg1;
  rtxt(w, "✈️ TDW Route", 13, "bold", R.label);
  w.addSpacer(8);
  rtxt(w, `⚠️ ${msg}`, 12, "", R.warn, 4);
  w.addSpacer();
  rtxt(w, "Parameter: FROM [VIA ...] TO ALTITUDE [time] [IFR] [55%/65%/85%] [FUEL80] [RES60], e.g. \"T82 MTJ 14000\", \"TDW CDS SNL 9500\" or \"TDW SNL 9000 IFR 65% FUEL70\"", 9, "", R.label, 3);
  rtxt(w, "Advisory only · Get a full briefing", 9, "", R.faint);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60000);
  return w;
}

// Footer warning for sources that weren't live: "" when all were. A source can be split by area
// (several MOS or TAF requests): partly saved copy, partly missing, said once.
// "reused" (a recent saved guidance run or airport position, by design) isn't a warning; the data
// credit says guidance runs are reused. ages: name -> ms; the oldest saved copy is said.
// why: name -> the reason a download failed (said after the source that didn't load, when known)
function sourceNote(sources, ages = {}, why = {}) {
  const src = Object.entries(sources).filter(([, v]) => v !== "live" && v !== "reused");
  const NAMES = { stations: "METAR/TAF", cwa: "CWA", pirep: "PIREP", gairmet: "G-AIRMET", sigmet: "SIGMET", metar: "METAR", taf: "TAF", terrain: "terrain", model: "model", lamp: "LAMP", mos: "GFS MOS", nws: "NWS" };
  const grp = (st) => [...new Set(src.filter(([, v]) => v === st).map(([k]) => NAMES[k.replace(/-.*$/, "")] || k))];
  const cached = grp("cached"), failed = grp("failed"), both = cached.filter((n) => failed.includes(n)), time = grp("time").filter((n) => !failed.includes(n));
  const onlyC = cached.filter((n) => !both.includes(n));
  // Each source that didn't load, with why when known: "model (timed out)"
  const whyOf = (n) => [...new Set(src.filter(([k, v]) => v === "failed" && (NAMES[k.replace(/-.*$/, "")] || k) === n).map(([k]) => why[k]).filter(Boolean))].join(", ");
  // "part of the strip" beside METAR and TAF, the sources it is about (it had come after the last source
  // listed: "METAR (timed out), PIREP (part of the strip)"); said once when both failed the same way
  const failedOnly = failed.filter((n) => !both.includes(n)), strip = failedOnly.filter((n) => n === "TAF" || n === "METAR");
  const oneStrip = strip.length > 1 && strip.every((n) => whyOf(n) === whyOf(strip[0]));
  const onlyF = failedOnly.filter((n) => !(oneStrip && n === strip[1])).map((n) => {
    const notes = [whyOf(n), strip.includes(n) ? "part of the strip" : ""].filter(Boolean).join(", ");
    return `${oneStrip && n === strip[0] ? strip.join(", ") : n}${notes ? ` (${notes})` : ""}`;
  });
  const oldest = Math.max(0, ...src.filter(([, v]) => v === "cached").map(([k]) => Number(ages[k]) || 0));
  const ageTxt = oldest >= 3600000 ? ` (up to ${Math.round(oldest / 3600000)} h old)` : oldest >= 60000 ? ` (up to ${Math.round(oldest / 60000)} min old)` : "";
  return src.length ? `⚠️ ${[onlyC.length ? `saved copy${ageTxt}: ${onlyC.join(", ")}` : "",
    both.length ? `${both.join(", ")}: part saved copy, part didn't load` : "",
    onlyF.length ? `didn't load: ${onlyF.join(", ")}` : "", time.length ? `out of time: ${time.join(", ")} (part of the strip)` : ""].filter(Boolean).join(" · ")}. ` : "";
}

