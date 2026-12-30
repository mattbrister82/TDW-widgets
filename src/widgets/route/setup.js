// ---------- Parameter ----------
// "T82 MTJ 14000", "KTDW KAPA FL150 +2H", "TDW SAF 11500 22:30", "TDW LBB 9500 7:30PM"
// Two airport codes (from, to), an altitude (feet MSL, or FL), and optionally a departure time:
// "+2H" / "+90M" from now, or a clock time (the phone's time zone; tomorrow if already past).
const ROUTE_PARAM = (() => {
  const toks = ROUTE_TOKENS || [];
  let alt = null, fl = false, dep = null, bad = null, ifr = null, power = null, fuel = null, res = null;
  const codes = [], dup = [];       // alt: { ft, fl } while reading (feet MSL and a flight level differ: ROUTE-003)
  // The same option twice with different values is refused (never a silent pick); IFR with VFR,
  // two altitudes and two departure times too
  const pick = (name, cur, v) => { if (cur !== null && JSON.stringify(cur) !== JSON.stringify(v)) dup.push(name); return v; };
  for (const t of toks) {
    let m;
    if ((m = t.match(/^(\d{1,3})%$/))) {
      if (!CRUISE[Number(m[1])]) bad = `power "${t}" (55%, 65%, 75% or 85%)`; else power = pick("power", power, Number(m[1]));
    }
    else if ((m = t.match(/^FUEL(\d{1,3}(?:\.\d)?)$/))) fuel = pick("FUEL", fuel, Number(m[1]));
    else if ((m = t.match(/^RES(\d{1,3})$/))) res = pick("RES", res, Number(m[1]));
    else if (t === "IFR") ifr = pick("IFR/VFR", ifr, true);    // cruising altitudes by the IFR rule (91.179); default VFR
    else if (t === "VFR") ifr = pick("IFR/VFR", ifr, false);
    else if ((m = t.match(/^\+(\d{1,2}(?:\.\d)?)H$/))) dep = pick("departure time", dep, { rel: Number(m[1]) * 60 });
    else if ((m = t.match(/^\+(\d{1,4})M$/))) dep = pick("departure time", dep, { rel: Number(m[1]) });
    else if ((m = t.match(/^(\d{1,2}):(\d{2})(AM|PM)?$/)) || (m = t.match(/^(\d{1,2})()(AM|PM)$/))) {
      let h = Number(m[1]), mi = Number(m[2] || 0);
      // 12-hour clock: 1 to 12 with AM/PM (13PM, 0AM refused); 24-hour: 0 to 23
      if (m[3] && (h < 1 || h > 12)) bad = `time "${t}" (1 to 12 with AM/PM)`;
      else {
        if (m[3] === "PM" && h < 12) h += 12;
        if (m[3] === "AM" && h === 12) h = 0;
        if (h > 23 || mi > 59) bad = `time "${t}"`; else dep = pick("departure time", dep, { h, mi });
      }
    }
    // Flight levels: FL010 to FL250 in 500 ft steps (FL095, FL150 ...); a pressure altitude
    else if ((m = t.match(/^FL(\d{2,3})$/))) {
      const v = Number(m[1]);
      if (v < 10 || v % 5) bad = `flight level "${t}"`; else { alt = pick("altitude", alt, { ft: v * 100, fl: true }); }
    }
    // Plain altitudes are feet MSL (altimeter setting) and stop at 17,999: from 18,000 up, a flight level
    else if (/^\d{3,5}$/.test(t)) {
      const v = Number(t);
      if (v >= 18000) bad = `altitude ${t}: at 18,000 and above use a flight level (e.g. FL${Math.round(v / 100)})`;
      else alt = pick("altitude", alt, { ft: v, fl: false });
    }
    else if (/^(?=.*[A-Z])[A-Z0-9]{3,4}$/.test(t)) codes.push(stationCode(t));
    else bad = `"${t}"`;
  }
  if (bad) return { err: `not understood: ${bad}` };
  if (alt) { fl = alt.fl; alt = alt.ft; }
  if (dup.includes("IFR/VFR")) return { err: "IFR and VFR both given: choose one" };
  if (dup.length) return { err: `${[...new Set(dup)].join(", ")} given twice with different values` };
  if (fuel !== null && !(fuel > 0 && fuel <= USABLE_GAL)) return { err: `FUEL must be 1 to ${USABLE_GAL} usable gal` };
  if (res !== null && res > 240) return { err: "RES must be 0 to 240 minutes" };
  // Two airports, or up to 4 waypoints between them (airport codes), e.g. "TDW CDS SNL 9500"
  if (codes.length < 2) return { err: "needs two airports, e.g. \"T82 MTJ 14000\"" };
  if (codes.length > 6) return { err: "at most 4 waypoints between the airports" };
  if (codes.some((c, i) => i && c === codes[i - 1])) return { err: `${disp(codes.find((c, i) => i && c === codes[i - 1]))} is listed twice in a row` };
  if (alt !== null && (alt < 1000 || alt > MAX_PA_FT)) return { err: "altitude must be 1,000 ft to FL250 (AFM limit)" };
  const now = Date.now();
  let depMs = now;
  if (dep && dep.rel !== undefined) depMs = now + dep.rel * 60000;
  else if (dep) {
    const d = new Date(); d.setHours(dep.h, dep.mi, 0, 0);
    if (d.getTime() < now - 15 * 60000) d.setDate(d.getDate() + 1);   // already past: tomorrow
    depMs = d.getTime();
  }
  // A clock time is the phone's time zone; a time the clock change skips (e.g. 2:30 AM when clocks
  // go forward) is refused. A time that happens twice (clocks go back) is the first one.
  if (dep && dep.rel === undefined) {
    const d = new Date(depMs);
    if (d.getHours() !== dep.h || d.getMinutes() !== dep.mi) return { err: "that clock time doesn't exist that day (clock change)" };
  }
  if (depMs > now + MAX_AHEAD_H * 3600000) return { err: `departure more than ${MAX_AHEAD_H} h ahead` };
  return { from: codes[0], to: codes[codes.length - 1], codes, alt: alt ?? DEFAULT_ALT_FT, altAssumed: alt === null, fl, depMs, depGiven: !!dep, ifr: ifr === true,
    power: power ?? DEFAULT_POWER, fuel, res: res ?? DEFAULT_RESERVE_MIN, resGiven: res !== null };
})();

// ---------- Time budget ----------
const RUN_BUDGET_S = 24;
const T_START = Date.now();
//@include {"file": "core/run-budget.js"}
//@include {"file": "core/with-timeout.js"}
let RUN_DONE = false;

// ---------- Geometry ----------
const RAD = Math.PI / 180;
// Point a fraction f of the way along the great circle from a to b
function gcPoint(a, b, f) {
  const φ1 = a.lat * RAD, λ1 = a.lon * RAD, φ2 = b.lat * RAD, λ2 = b.lon * RAD;
  const d = 2 * Math.asin(Math.sqrt(Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2));
  if (d < 1e-9) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
  const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
  const z = A * Math.sin(φ1) + B * Math.sin(φ2);
  return { lat: Math.atan2(z, Math.sqrt(x * x + y * y)) / RAD, lon: Math.atan2(y, x) / RAD };
}
// True course from a to b (degrees)
function course(a, b) {
  const φ1 = a.lat * RAD, φ2 = b.lat * RAD, Δλ = (b.lon - a.lon) * RAD;
  const y = Math.sin(Δλ) * Math.cos(φ2), x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
// Cruising altitude for the direction of flight, by magnetic course (000-179 "eastbound", 180-359
// "westbound"), judged per leg:
// - VFR, 14 CFR 91.159(a): in level cruise more than 3,000 ft AGL: eastbound odd thousands + 500
//   (3,500, 5,500 ...), westbound even thousands + 500 (4,500, 6,500 ...). Not at 18,000 and above
//   (Class A is IFR only, 91.135).
// - IFR ("IFR" in the parameter), 14 CFR 91.179(b): in uncontrolled airspace (in controlled airspace
//   ATC assigns the altitude): below 18,000 eastbound odd thousands, westbound even thousands; from
//   18,000 to below FL290 eastbound odd flight levels (FL190, FL210 ...), westbound even (FL180 ...).
// Variation: the airport records at the leg's ends (built-in or FAA feed), allowed ±ALT_VAR_MARGIN
// for the change along the leg; none known: ±ALT_VAR_UNKNOWN (any lower-48 value), so a course that
// close to 000° or 180° isn't judged ("check"). Not checked: minimum IFR altitudes (91.177), ATC
// assignments, the course actually flown. aglMax: highest cruise height above the terrain (null =
// unknown: the VFR rule is taken to apply). Returns null when there's nothing to say; need: the
// direction every leg clearly has ("odd"/"even"), else null.
const ALT_VAR_MARGIN = 5, ALT_VAR_UNKNOWN = 20;
function altRuleCheck(alt, legs, aglMax, ifr = false) {
  const r = { text: null, need: null };
  // Magnetic course along each leg, not just at its start: the great-circle course at the start,
  // 1/4, 1/2, 3/4 and the end, each with the variation there (straight-line between the two
  // airports' variations; one known: that one, with a wider margin; none known: never taken as 0,
  // only a direction more than 20° from 000/180 is judged). A leg whose course crosses 000/180 on
  // the way can't be judged as one direction.
  const res = legs.filter((l) => l.d >= 1 && posOk(l.a.lat, l.a.lon) && posOk(l.b.lat, l.b.lon)).map((l) => {
    const va = Number.isFinite(l.a.magVarEast) ? l.a.magVarEast : null, vb = Number.isFinite(l.b.magVarEast) ? l.b.magVarEast : null;
    const both = va !== null && vb !== null, one = va !== null || vb !== null;
    const margin = both ? ALT_VAR_MARGIN : one ? ALT_VAR_MARGIN + Math.abs((va ?? vb)) / 2 + 3 : ALT_VAR_UNKNOWN;
    const samples = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const p = gcPoint(l.a, l.b, Math.min(f, 0.999)), q = gcPoint(l.a, l.b, Math.min(f, 0.999) + 0.001);
      const v = both ? va + (vb - va) * f : one ? (va ?? vb) : 0;
      return (((course(p, q) - v) % 360) + 360) % 360;
    });
    const edgeOf = (mc) => Math.min(mc, Math.abs(mc - 180), 360 - mc);         // degrees from 000/180
    const needs = new Set(samples.map((mc) => (mc < 180 ? "odd" : "even")));
    const mc = samples[2];
    return { l, mc, need: mc < 180 ? "odd" : "even", sure: needs.size === 1 && Math.min(...samples.map(edgeOf)) > margin, varKnown: both };
  });
  if (!res.length) return null;
  const needs = [...new Set(res.filter((x) => x.sure).map((x) => x.need))];
  if (needs.length === 1 && res.every((x) => x.sure)) r.need = needs[0];
  const tag = ifr ? "IFR alt (91.179, uncontrolled airspace)" : "VFR alt (91.159)";   // IFR: ATC assigns in controlled
  if (!ifr && alt >= 18000) { r.text = "VFR not allowed at 18,000 and above (Class A, 91.135): add IFR"; return r; }
  if (!ifr && aglMax !== null && aglMax <= 3000) return r.need ? r : null;   // VFR rule doesn't apply this low
  // Offset in a 2,000 ft cycle: VFR odd 1,500 / even 500; IFR odd 1,000 / even 0
  const off = (need) => (ifr ? (need === "odd" ? 1000 : 0) : need === "odd" ? 1500 : 500);
  const has = ["odd", "even"].find((n) => alt % 2000 === off(n)) || null;
  const opts = (need) => { const lo = Math.floor((alt - off(need)) / 2000) * 2000 + off(need);
    return [lo, lo + 2000].filter((a) => a >= 3000 && a <= (ifr ? 25000 : 17500) && a !== alt).map(ftText).join(" or "); };
  const rule = (need) => (ifr ? `${need} ${alt >= 17000 ? "thousands / flight levels" : "thousands"}` : `${need} thousands + 500`);
  const mag = (x) => `${x.varKnown ? "" : "~"}${String(Math.round(x.mc) % 360).padStart(3, "0")}° mag${x.varKnown ? "" : " est."}`;
  const dirTxt = (x) => `${x.need === "odd" ? "eastbound" : "westbound"} (${mag(x)})`;
  const legName = (x) => (res.length > 1 ? `${disp(x.l.a.id)}→${disp(x.l.b.id)} ` : "");
  const wrong = res.filter((x) => x.sure && has !== x.need);
  if (wrong.length) {
    const x = wrong[0];
    r.text = `${tag}: ${legName(x)}${dirTxt(x)} → ${rule(x.need)}${opts(x.need) ? `: ${opts(x.need)}` : ""}` +
      (wrong.length > 1 ? ` · +${wrong.length - 1} more leg` : "") + (needs.length > 1 ? " · legs differ: one altitude can't fit all" : "");
  } else if (res.some((x) => !x.sure)) {
    const x = res.find((y) => !y.sure);
    r.text = `${tag}: ${legName(x)}course ${mag(x)} is near 000°/180°: check your magnetic course`;
  }
  return r.text ? r : r.need ? r : null;
}
// Areas (polygons, holes, MultiPolygons, the 180° line): core/areas.js
// Station name as shown (disp: KSJT -> SJT, KT82 -> T82): core/airport-codes.js
const posOk = (la, lo) => num(la) !== null && num(lo) !== null && Math.abs(num(la)) <= 90 && Math.abs(num(lo)) <= 180 && !(num(la) === 0 && num(lo) === 0);

// ---------- Airports ----------
// Position and elevation: built-in records, your Airport Directory data, else the FAA airport feed
async function airportInfo(id) {
  const k = KNOWN_AIRPORTS[id];
  // src: where position and elevation came from (built-in, FAA directory with its cycle,
  // OurAirports, AWC feed); updated: when the directory data was saved (old data is said)
  if (k && posOk(k.lat, k.lon)) return { id, lat: k.lat, lon: k.lon, elevFt: num(k.elevFt), magVarEast: num(k.magVarEast), src: "built-in" };
  for (const key of new Set([id, shortId(id)])) {
    const off = await loadOffline(key);
    // Magnetic variation: the FAA directory's (OurAirports has none: unknown, never 0)
    if (off && posOk(off.lat, off.lon)) return { id, lat: off.lat, lon: off.lon, elevFt: off.elevFt, magVarEast: off.faaMagVarEast ?? null,
      src: off.source === "faa" ? `FAA${off.faaCycle ? ` ${off.faaCycle}` : ""}` : "OurAirports", updated: Number.isFinite(off.updated) ? off.updated : null,
      faaOld: off.source === "faa" && dataIsOld(off) ? (Number.isFinite(faaEffectiveMs(off.faaCycle)) ? off.faaCycle : "undated") : null };
  }
  // FAA airport feed, saved for a year (an airport doesn't move), so it works offline too
  return withCache(`apt-${id}`, id, 24 * 365, async () => {
    const data = await getJSON(`https://aviationweather.gov/api/data/airport?ids=${encodeURIComponent(id)}&format=json`);
    const a = Array.isArray(data) ? data.find((r) => namesAirport(r, id)) : null;
    if (!a || !posOk(a.lat, a.lon)) return null;
    const e = num(a.elev);
    // Variation ("6E", "10W", "-4"): kept only when it reads cleanly, else unknown (never 0)
    const md = String(a.magdec ?? "").trim().match(/^([+-]?\d+(?:\.\d+)?)\s*([EW])?$/i);
    const mv = md && Math.abs(Number(md[1])) <= 30 ? ((md[2] || "").toUpperCase() === "W" ? -Math.abs(Number(md[1])) : (md[2] || "").toUpperCase() === "E" ? Math.abs(Number(md[1])) : Number(md[1])) : null;
    return { id, lat: num(a.lat), lon: num(a.lon), elevFt: e !== null && e > -460 && e < 4600 ? Math.round(e * 3.28084) : null, magVarEast: mv, src: "AWC", names: { icaoId: a.icaoId, faaId: a.faaId, id: a.id } };
    // names: the codes the feed gave. A copy saved before they were kept (Dec 2026) can't show which airport it
    // is: refused for a wrong K code (KOME had been saved with Nome's position), as good as before otherwise
  }, (r) => !!r && posOk(r.lat, r.lon) && (r.names ? namesAirport(r.names, id) : !wrongK(id)), 24 * 365).finally(() => { delete SOURCES[`apt-${id}`]; });   // reused: no request each refresh
}

