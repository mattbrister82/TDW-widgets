// Sends the User-Agent aviationweather.gov asks for (AWC_AGENT, in core/airport.js). It answers a
// valid request with no data with HTTP 204 and no body (no TAF or recent METAR right now), and allows
// about 100 requests a minute (more: HTTP 429). Returns { list } (204: an empty list) or { fail: kind }.
async function awcList(url) {
  const req = new Request(url);
  req.timeoutInterval = NET_TIMEOUT();
  req.headers = { "User-Agent": AWC_AGENT, Accept: "application/json" };
  let body;
  try { body = await req.load(); } catch (e) { return { fail: /timed? ?out/i.test(String(e && e.message || e)) ? "timeout" : "net" }; }
  const st = num(req.response && req.response.statusCode);
  if (st === 204) return { list: [] };
  if (st === 429) return { fail: "rate" };
  if (st === null || st < 200 || st > 299) return { fail: "http", status: st };
  try {
    const data = JSON.parse(body && typeof body.toRawString === "function" ? body.toRawString() : "");
    return Array.isArray(data) ? { list: data } : { fail: "bad" };
  } catch (e) { return { fail: "bad" }; }   // empty or broken 200 reply: unreadable, never "no data"
}
// One request for an airport and its backup (owner, 13 Dec 2026): the first ask for this airport's
// METAR or TAF also asks for the backup ("ids=KTDW,KAMA"), and the answer is kept for this run, so
// asking for the backup later costs nothing. Each widget still picks out each station's own reports.
// A failed combined request isn't reused for the backup: it gets its own request when asked.
// fresh: a separate request now, never the kept one (a second try at the same time on a slow connection).
const AWC_RUN = {};
function awcStations(kind, id, backup, fresh = false) {
  const url = (ids) => `https://aviationweather.gov/api/data/${kind}?ids=${ids.join(",")}&format=json`;
  if (fresh) return awcList(url([id]));
  const k = (x) => `${kind}:${x}`;
  if (AWC_RUN[k(id)]) return AWC_RUN[k(id)];
  const ids = backup && backup !== id ? [id, backup] : [id];
  const p = awcList(url(ids));
  for (const x of ids) if (!AWC_RUN[k(x)]) AWC_RUN[k(x)] = p;
  p.then((r) => { if (r.fail) for (const x of ids) if (x !== id && AWC_RUN[k(x)] === p) delete AWC_RUN[k(x)]; });
  return p;
}
