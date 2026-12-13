// ---------- Airport position (NOTAM widget) ----------
// Only the airport's position is needed (to measure TFR distances). From, in order: the exact
// records in KNOWN_AIRPORTS, your Airport Directory data, or the FAA airport feed, whose record
// must name this airport. Anything unproven: no position (TFRs then show as unavailable).
const posOk = (la, lo) => la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0);
async function loadPosition(id) {
  const k = KNOWN_AIRPORTS[id];
  if (k && posOk(num(k.lat), num(k.lon))) return { lat: num(k.lat), lon: num(k.lon), src: "known" };
  const off = await loadOffline(id);
  if (off && posOk(num(off.lat), num(off.lon))) return { lat: num(off.lat), lon: num(off.lon), src: "Airport Directory" };
  if (remainingS() < 6) return null;
  try {
    const req = new Request(`https://aviationweather.gov/api/data/airport?ids=${encodeURIComponent(id)}&format=json`);
    req.timeoutInterval = timeoutS();
    req.headers = { "User-Agent": AWC_AGENT, Accept: "application/json" };
    const data = await req.loadJSON();
    const a = Array.isArray(data) && data.length === 1 ? data[0] : null;
    const rid = a && String(a.icaoId || a.id || a.faaId || "").toUpperCase();
    // The record must name the airport asked for; no name, no position
    if (!a || !rid || ![id, shortId(id), id.replace(/^K/, "")].includes(rid)) return null;
    const la = num(a.lat), lo = num(a.lon);
    return posOk(la, lo) ? { lat: la, lon: lo, src: "FAA airport feed" } : null;
  } catch (e) { return null; }
}

