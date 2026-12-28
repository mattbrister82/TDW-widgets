// ---------- Runway details ----------
// Exact runway data lives in KNOWN_AIRPORTS (shared airport code above), so all
// four widgets use the same headings, variation and elevation.
// Airports not saved there come from the offline airport data (Airport Directory
// script), which has the same details (true headings, displaced thresholds,
// end elevations when known), else from the online airport feed (approximate).

// One entry per runway END: id, hdg, TORA, TODA, LDA, slope % in the direction of travel (+ uphill),
// paved, slopeKnown. Declared distances (optional tora/toda arrays in a record, like lda) are used
// when published; none of the built-in airports publishes any (FAA Chart Supplement, checked Dec
// 2026), so, as AIM 4-3-6 says, TORA = TODA = runway length and LDA = length less a displaced
// threshold. Ground roll and the 50 ft takeoff distance are both compared with TORA (PERF-002: TODA is
// read, checked and shown, never counted), landing with LDA. ASDA isn't used: the AFM has no accelerate-stop data.
// Declared distances are never repaired: a TODA shorter than TORA, or any declared value that is
// missing from its pair, zero, negative, not a finite number or out of range, makes that runway's
// ends invalid (distErr, shown as a declared-distance error and listed in the footer). A record
// with no tora/toda at all is the normal case above (TORA = TODA = length).
function runwayEnds() {
  const ends = [];
  const add = (r) => {
    for (const k of [0, 1]) {
      const e0 = r.elev[k], e1 = r.elev[1 - k];
      // Slope only from two real end elevations, and only when believable (under 3%)
      const known = e0 !== null && e1 !== null && Math.abs(((e1 - e0) / r.len) * 100) < 3;
      const nl = NIGHT && r.nightLen ? r.nightLen : Infinity; // night limit, when asked for
      const tora0 = Array.isArray(r.tora) ? r.tora[k] : r.len;
      const toda0 = Array.isArray(r.toda) ? r.toda[k] : tora0;        // none declared: TODA = TORA
      const distErr = r.distErr || (toda0 < tora0 ? "TODA shorter than TORA" : null);
      const tora = distErr ? NaN : Math.min(tora0, nl), toda = distErr ? NaN : Math.min(toda0, nl);
      ends.push({ id: r.ids[k], hdg: r.hdg[k], tora, toda, lda: Math.min(r.lda[k], nl), nightLimited: nl < Infinity,
        declared: Array.isArray(r.tora) || Array.isArray(r.toda), distErr,
        // Airport Directory data: no displaced threshold given, so LDA = length is an assumption
        ldaUnknown: !!(Array.isArray(r.ldaUnknown) && r.ldaUnknown[k]),
        slope: known ? ((e1 - e0) / r.len) * 100 : 0, slopeKnown: known, paved: r.paved,
        surf: r.paved ? null : (r.surf || "unknown"),          // never assumed grass or paved
        obsTO: !!(r.obsTO && r.obsTO[k]), obsNote: (r.obsNote && r.obsNote[k]) || null, hdgApprox: !!r.hdgApprox,
        // FAA data (Airport Directory): where this end's distances come from (pub/part/len/fix)
        declSrc: Array.isArray(r.declSrc) ? r.declSrc[k] : null,
        // Right traffic published for this end (FAA); false when left or not known
        rp: Array.isArray(r.rp) && r.rp[k] === true });
    }
  };
  if (SITE.known) {
    // Only well-formed runways (reciprocal ends, headings, a real length and landing distances);
    // magnetic-only headings are not evaluated (listed in the footer)
    const lenOk = (v) => num(v) !== null && num(v) >= 500 && num(v) <= 20000;
    const pairOk = (a, max) => a === undefined || (Array.isArray(a) && a.length === 2 && a.every((v) => lenOk(v) && (max === null || num(v) <= max)));
    // One left out for its length or landing distance is counted: the footer says so (PERF-013). Declared
    // distances that aren't a list are an error of that runway, never of the widget (PERF-010)
    const list = (Array.isArray(SITE.known.runways) ? SITE.known.runways : []).filter((r) => !(r && (r.hdgMag || r.noHdg)));
    const nums = (a) => (Array.isArray(a) ? a.map(num) : undefined);
    const usable = list.filter((r) => rwyRecordOk(r) && lenOk(r.len) && Array.isArray(r.lda) && r.lda.length === 2 && r.lda.every((v) => lenOk(v) && num(v) <= num(r.len)));
    if (usable.length < list.length) SITE.rwyPartial = true;
    usable.forEach((r) => add({ ...r, len: num(r.len), lda: r.lda.map(num), tora: nums(r.tora), toda: nums(r.toda),
        distErr: r.distErr || (pairOk(r.tora, num(r.len)) && pairOk(r.toda, null) ? null : "declared distances invalid"),
        elev: Array.isArray(r.elev) ? r.elev.map((v) => (num(v) !== null && num(v) > -1500 && num(v) < 15000 ? num(v) : null)) : [null, null] }));
    return ends;
  }
  // Online feed: a malformed record (null, not an object) is counted and skipped; the valid runways
  // are kept and the footer says some records were unusable (as the shared reader does)
  const raw = SITE.raw && SITE.raw.runways;
  if (raw !== undefined && raw !== null && !Array.isArray(raw)) SITE.rwyPartial = true;
  for (const r of Array.isArray(raw) ? raw : []) {
    if (!r || typeof r !== "object") { SITE.rwyPartial = true; continue; }
    const parts = String(r.id || "").split("/").map((p) => p.trim());
    const m = parts.map((p) => p.match(/^(\d{1,2})[LRC]?$/));
    const len = num((String(r.dimension || "").match(/(\d{3,5})\s*x/i) || [])[1]);
    // No usable length: said, unless it isn't a runway for this airplane anyway (closed, water, a helipad)
    if (parts.length === 2 && m[0] && m[1] && (!len || len < 500 || len > 20000) && !/WATER/i.test(String(r.surface || "")) && String(r.surface || "").trim().toUpperCase() !== "W" &&
        !(r.closed === true || r.closed === 1 || /^(1|Y|YES|TRUE)$/i.test(String(r.closed || "")))) SITE.rwyPartial = true;
    if (parts.length !== 2 || !m[0] || !m[1] || !len || len < 500 || len > 20000 || m.some((x) => +x[1] < 1 || +x[1] > 36)) continue;
    // Reciprocal ends only: numbers 18 apart, L with R, C with C
    const sd = parts.map((q) => (q.match(/[LRC]$/) || [""])[0]);
    if (Math.abs(+m[0][1] - +m[1][1]) !== 18 || ({ L: "R", R: "L", C: "C", "": "" })[sd[0]] !== sd[1]) continue;
    if (r.closed === true || r.closed === 1 || /^(1|Y|YES|TRUE)$/i.test(String(r.closed || "")) ||
        /CLOSED/i.test(String(r.id || ""))) continue;        // closed runways never count
    const surf = String(r.surface || "").toUpperCase().trim();
    if (/WATER/.test(surf) || surf === "W") continue;
    const kind = surfaceKind(surf), paved = !kind;
    add({ ids: parts, hdg: [Number(m[0][1]) * 10, Number(m[1][1]) * 10], len, lda: [len, len],
      elev: [null, null], paved, surf: kind });
  }
  return ends;
}

// Runway name with a surface mark: "26 🌱" for grass, "26 dirt" / "26 gravel".
// Paved runways get no mark.
function rwyName(e) {
  return e.paved ? e.id : rwyLabel({ id: e.id, surf: e.surf || "grass" });
}
// The same with "RP" when right traffic is published for the end (owner, 17 Dec 2026, option A): the
// best card's title and the "Other ends" rows; sentences keep the plain name
const rwyTagged = (e) => rwyName(e) + (e.rp ? " RP" : "");
// Surface notes. Unknown, dirt and gravel surfaces have no POH data and never get numbers.
const surfNote = (e) => (e.paved ? (WET ? " · wet: dry data only" : "") : e.noData ? ` · ${e.surf === "unknown" ? "surface unknown" : e.surf}: no POH data`
  : WET ? " · wet grass" : ` · ${e.surf}`);

