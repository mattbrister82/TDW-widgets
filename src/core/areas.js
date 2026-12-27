// Advisory areas (SIGMET, CWA, G-AIRMET polygons): parsing and point/segment tests. Aircraft- and
// widget-neutral. An area is { polys: [{ outer: [{lat, lon}], holes: [[{lat, lon}]] }] }.
// Read from: an AWC JSON "coords" list ([{lat, lon}], one ring); GeoJSON geometry (Polygon or
// MultiPolygon: [lon, lat] rings, the first of each polygon its outline, the rest holes); or WKT
// text (POLYGON / MULTIPOLYGON, "lon lat" pairs). Longitudes are unwrapped along each ring, so an
// area across the 180° line stays one shape. Anything that can't be read returns null (the caller
// counts it as unreadable: never skipped as if it weren't there). One point that can't be read (missing,
// null, not a number, or outside ±90 / ±180) makes the whole area unreadable: never an outline drawn
// without it, or with 0 in its place (ROUTE-002, Dec 2026: a null point had stopped the whole widget).
function areaRing(pts) {
  if (!Array.isArray(pts)) return null;
  const r = [];
  for (const p of pts) {
    const lat = p ? num(p.lat) : null, lon = p ? num(p.lon) : null;
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    let x = lon;
    if (r.length) { const prev = r[r.length - 1].lon; while (x - prev > 180) x -= 360; while (x - prev < -180) x += 360; }
    r.push({ lat, lon: x });
  }
  if (r.length > 1 && r[0].lat === r[r.length - 1].lat && r[0].lon === r[r.length - 1].lon) r.pop();   // closed: drop the repeat
  return new Set(r.map((p) => `${p.lat},${p.lon}`)).size >= 3 ? r : null;   // three different points at least
}
const lonLat = (a) => (Array.isArray(a) ? a.map((c) => (Array.isArray(c) && (c.length === 2 || c.length === 3) ? { lon: c[0], lat: c[1] } : { lon: NaN, lat: NaN })) : null);
function areaPolygon(rings) {
  if (!Array.isArray(rings) || !rings.length) return null;
  const rs = rings.map(areaRing);
  if (!rs[0] || rs.some((r) => !r)) return null;
  return { outer: rs[0], holes: rs.slice(1) };
}
// WKT: POLYGON ((x y, ...), (hole)) or MULTIPOLYGON (((...)), ((...))). The whole text must have that
// form, 2 numbers a point (3 with a height): a stray bracket, a missing comma or extra text had dropped
// corners without a word (review of #197, Dec 2026)
const WKT_RING = "\\( *[^ ,()]+ [^ ,()]+( [-+.0-9]+)? *(, *[^ ,()]+ [^ ,()]+( [-+.0-9]+)? *)*\\)";
const WKT_POLY = `\\( *${WKT_RING} *(, *${WKT_RING} *)*\\)`;
function wktPolys(text) {
  const t = String(text).trim().replace(/\s+/g, " ").toUpperCase();
  const multi = /^MULTIPOLYGON/.test(t);
  if (!multi && !/^POLYGON/.test(t)) return null;
  const body = t.replace(/^[A-Z ]+/, "");
  if (!new RegExp(multi ? `^\\( *${WKT_POLY} *(, *${WKT_POLY} *)*\\)$` : `^${WKT_POLY}$`).test(body)) return null;
  const polys = [];
  let depth = 0, ring = "", rings = [];
  for (const ch of body) {
    if (ch === "(") { depth++; ring = ""; continue; }
    if (ch === ")") {
      if (depth === (multi ? 3 : 2)) {
        const pts = ring.split(",").map((pr) => pr.trim().split(/\s+/)).map((a) => (a.length >= 2 ? { lon: a[0], lat: a[1] } : { lon: NaN, lat: NaN }));
        rings.push(pts);
      }
      if (depth === (multi ? 2 : 1)) { const pg = areaPolygon(rings.map((r) => r)); if (!pg) return null; polys.push(pg); rings = []; }
      depth--;
      continue;
    }
    if (depth === (multi ? 3 : 2)) ring += ch;
  }
  return depth === 0 && polys.length ? polys : null;
}
function areaOf(rec) {
  if (!rec || typeof rec !== "object") return null;
  let polys = null;
  if (Array.isArray(rec.coords)) { const pg = areaPolygon([rec.coords]); polys = pg ? [pg] : null; }
  else if (typeof rec.geometry === "string") polys = wktPolys(rec.geometry);
  else if (rec.geometry && typeof rec.geometry === "object") {
    const g = rec.geometry;
    if (g.type === "Polygon") { const pg = Array.isArray(g.coordinates) ? areaPolygon(g.coordinates.map(lonLat)) : null; polys = pg ? [pg] : null; }
    else if (g.type === "MultiPolygon" && Array.isArray(g.coordinates)) {
      polys = g.coordinates.map((pc) => (Array.isArray(pc) ? areaPolygon(pc.map(lonLat)) : null));
      if (!polys.length || polys.some((x) => !x)) polys = null;
    }
  }
  return polys && polys.length ? { polys } : null;
}
// The point's longitude moved by whole turns to sit near the ring (for areas across 180°)
function nearLon(lon, ring) {
  const c = ring[0].lon;
  let x = lon;
  while (x - c > 180) x -= 360;
  while (x - c < -180) x += 360;
  return x;
}
function inRing(p, ring) {
  const lon = nearLon(p.lon, ring);
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].lon, yi = ring[i].lat, xj = ring[j].lon, yj = ring[j].lat;
    if ((yi > p.lat) !== (yj > p.lat) && lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Inside any polygon's outline and in none of its holes
function inArea(p, area) {
  return area.polys.some((pg) => inRing(p, pg.outer) && !pg.holes.some((h) => inRing(p, h)));
}
// Does the straight segment a-b (short: a few nm, lat/lon treated as flat) cross any edge of the
// area? Catches a narrow area, or a corner, lying between two sample points.
function segCrossesArea(a, b, area) {
  const cross = (p, q, r) => (q.lon - p.lon) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lon - p.lon);
  for (const pg of area.polys) for (const ring of [pg.outer, ...pg.holes]) {
    const A = { lat: a.lat, lon: nearLon(a.lon, ring) }, B = { lat: b.lat, lon: nearLon(b.lon, ring) };
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const C = ring[j], D = ring[i];
      const d1 = cross(C, D, A), d2 = cross(C, D, B), d3 = cross(A, B, C), d4 = cross(A, B, D);
      if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return true;
    }
  }
  return false;
}
