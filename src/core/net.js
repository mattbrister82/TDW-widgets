// AviationWeather.gov asks for a custom User-Agent (so it isn't filtered as unknown traffic). It answers a
// valid request with no data with HTTP 204 and no body (no TAF or recent METAR right now), and allows
// about 100 requests a minute (more: HTTP 429). Returns { list } (204: an empty list) or { fail: kind }.
const AWC_AGENT = "TDW-Widgets/1.0 (Scriptable iOS widget; github.com/mattbrister82/TDW-widgets)";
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
