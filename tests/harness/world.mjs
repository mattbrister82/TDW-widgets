// A made-up weather world for the widget tests: answers every request the TDW widgets make, offline.
// Everything is computed from the case's clock (now) and its options, so the same case always gets
// the same answers. None of this is real weather; it only has the shape of the real services'
// replies (aviationweather.gov, Open-Meteo, Iowa Mesonet, weather.gov, FAA NOTAM/TFR).
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NOTAM = JSON.parse(fs.readFileSync(path.join(HERE, "..", "fixtures", "notam-tdw.json"), "utf8"));

// Reporting stations: id, lat, lon, field elevation (ft). TDW, F21 and H81 have no weather of their own.
export const ST = [
  ["KAMA", 35.22, -101.71, 3606], ["KLBB", 33.66, -101.82, 3282], ["KDUX", 35.86, -102.01, 3705], ["KDHT", 36.02, -102.55, 3991],
  ["KCAO", 36.45, -103.15, 4970], ["KSPD", 37.28, -102.61, 4759], ["KLAA", 38.07, -102.69, 3706], ["KLHX", 38.05, -103.51, 4238],
  ["KTAD", 37.26, -104.34, 5762], ["KPUB", 38.29, -104.5, 4726], ["KCOS", 38.81, -104.7, 6187], ["KFLY", 38.95, -104.57, 6874],
  ["KAPA", 39.57, -104.85, 5885], ["KBKF", 39.7, -104.75, 5664], ["KGUY", 36.68, -101.51, 3123], ["KBGD", 35.7, -101.39, 3055],
  ["KRTN", 36.74, -104.5, 6352], ["KCSM", 35.34, -99.2, 1922], ["KOJA", 35.54, -98.67, 1605], ["KRQO", 35.47, -98.01, 1422],
  ["KOKC", 35.39, -97.6, 1295], ["KSNL", 35.36, -96.94, 1085], ["KPPA", 35.61, -100.99, 3245], ["KCDS", 34.43, -100.29, 1957],
  ["KCVN", 34.43, -103.08, 4216], ["KTCC", 35.18, -103.6, 4065], ["KLVS", 35.65, -105.14, 6877], ["KSAF", 35.62, -106.09, 6349],
];
const NO_TAF = ["KSNL", "KDHT"];                     // stations with a METAR but no TAF
const find = (id) => ST.find((s) => s[0] === id || s[0] === `K${id}`);

// Category by latitude, so a route crosses a few: VFR south, MVFR middle, IFR north (opts.allVfr: VFR)
const catOf = (la, o) => (o.allVfr ? "VFR" : la > 37.2 ? "IFR" : la > 35.4 ? "MVFR" : "VFR");

export function makeWorld(nowMs, o = {}) {
  const NOW = Math.floor(nowMs / 1000);
  const iso = (s) => new Date(s * 1000).toISOString().replace(".000Z", "Z");
  const wind = o.wind || { dir: 200, spd: 14, gst: o.gust ?? 24 };
  const metar = ([id, la, lo, el]) => {
    const c = catOf(la, o);
    const sky = c === "VFR" ? [{ cover: "FEW", base: 6000 }] : c === "MVFR" ? [{ cover: "OVC", base: 2500 }] : [{ cover: "OVC", base: 600 }];
    const vis = c === "IFR" ? "2" : "10+";
    const g = wind.gst ? `G${wind.gst}` : "";
    return { icaoId: id, lat: la, lon: lo, elev: Math.round(el / 3.28084), obsTime: NOW - 17 * 60, reportTime: iso(NOW - 17 * 60),
      temp: o.temp ?? 4, dewp: o.temp !== undefined ? Math.min(-3, o.temp) : -3, altim: 1019.6, wdir: wind.dir, wspd: wind.spd, wgst: wind.gst || null, visib: vis, clouds: sky,
      fltCat: c, wxString: c === "IFR" ? "BR" : null,
      rawOb: `${id} ${new Date((NOW - 1020) * 1000).toISOString().slice(8, 10)}0253Z AUTO ${String(wind.dir).padStart(3, "0")}${wind.spd}${g}KT ${vis === "2" ? "2SM BR" : "10SM"} ${sky.map((s) => `${s.cover}${String(s.base / 100).padStart(3, "0")}`).join(" ")} 04/M03 A3011 RMK AO2` };
  };
  // TAF: an opening group, a TEMPO, a PROB30 thunderstorm, an FM change with gusts and wind shear,
  // and a BECMG, all relative to the clock
  // TAF options (review of the repo, 16 Dec 2026: more TAF situations simulated):
  //   opts.tafLater: [ids]: that station's TAF starts in 2 h (a new TAF issued early, not in effect yet)
  //   opts.tafGap: the opening group ends at +6 h and the FM change starts at +9 h (no forecast between)
  //   opts.tafBad: one more group that can't be read (it ends before it starts)
  //   opts.noTaf: [ids]: stations with no TAF at all (besides NO_TAF)
  //   opts.tafEdit: { id: { issueMin, opening, shiftH, set } }: that station's TAF issued so many minutes
  //   later (less than 0: earlier), these fields in its opening group, its validity and groups moved so
  //   many hours, and these fields of the TAF itself (e.g. an unreadable issueTime)
  const taf = ([id, la, lo]) => {
    const later = o.tafLater === "all" || (o.tafLater || []).includes(id);   // "all": every station's
    const vf = Math.floor(NOW / 3600) * 3600 + (later ? 2 * 3600 : -2 * 3600), vt = vf + 30 * 3600, c = catOf(la, o);
    const base = c === "IFR" ? [{ cover: "OVC", base: 800 }] : c === "MVFR" ? [{ cover: "BKN", base: 2500 }] : [{ cover: "SCT", base: 8000 }];
    const t = (h) => vf + h * 3600;
    const issued = later ? NOW - 1200 : vf - 1200;     // out 20 min ago (an issue time over an hour ahead isn't believed)
    return { icaoId: id, lat: la, lon: lo, issueTime: iso(issued), bulletinTime: iso(issued), validTimeFrom: vf, validTimeTo: vt,
      rawTAF: `TAF ${id} 000000Z 0000/0006 20014G24KT P6SM SCT080 TEMPO 0004/0008 3SM -SHRA BKN015 PROB30 0008/0012 2SM TSRA BKN010CB FM001200 34018G30KT P6SM BKN040 WS020/36045KT BECMG 0018/0020 33010KT`,
      fcsts: [
        { timeFrom: t(0), timeTo: o.tafGap ? t(6) : t(12), fcstChange: null, wdir: 200, wspd: 14, wgst: 24, visib: c === "IFR" ? 2 : "6+", clouds: base },
        ...(o.tafGap ? [{ timeFrom: t(9), timeTo: t(12), fcstChange: "FM", wdir: 220, wspd: 12, visib: "6+", clouds: base }] : []),
        ...(o.tafBad ? [{ timeFrom: t(10), timeTo: t(9), fcstChange: "TEMPO", visib: 1, clouds: [{ cover: "OVC", base: 400 }] }] : []),
        { timeFrom: t(4), timeTo: t(8), fcstChange: "TEMPO", visib: 3, wxString: "-SHRA", clouds: [{ cover: "BKN", base: 1500 }] },
        { timeFrom: t(8), timeTo: t(12), fcstChange: "PROB", probability: 30, visib: 2, wxString: "TSRA", clouds: [{ cover: "BKN", base: 1000, type: "CB" }] },
        { timeFrom: t(12), timeTo: t(18), fcstChange: "FM", wdir: 340, wspd: 18, wgst: 30, visib: "6+", clouds: [{ cover: "BKN", base: 4000 }], wshearHgt: 20, wshearDir: 360, wshearSpd: 45 },
        { timeFrom: t(18), timeTo: vt, timeBec: t(20), fcstChange: "BECMG", wdir: 330, wspd: 10 },
      // opts.tafGustNow: 25 (with tafQuiet): the opening group's wind gusts to that
      // opts.tafQuiet: nothing to alert on (no TEMPO, PROB, gusts or wind shear), with an IFR period from +6 h
      ].filter(() => !o.tafQuiet).concat(o.tafQuiet ? [
        { timeFrom: t(0), timeTo: t(8), fcstChange: null, wdir: 200, wspd: 8, ...(o.tafGustNow ? { wspd: 14, wgst: o.tafGustNow } : {}), visib: "6+", clouds: base },
        { timeFrom: t(8), timeTo: vt, fcstChange: "FM", wdir: 180, wspd: 6, visib: 2, wxString: "BR", clouds: [{ cover: "OVC", base: 600 }] }] : []),
      ...(o.tafQuiet ? { rawTAF: `TAF ${id} 000000Z 0000/0006 20008KT P6SM SCT080 FM000800 18006KT 2SM BR OVC006` } : {}) };
  };
  const inBox = (b, la, lo) => la >= b[0] && la <= b[2] && lo >= b[1] && lo <= b[3];
  // opts.ridge: { lat, lon, nm, ft }: ground raised to ft within nm of that point (descent cases)
  const ridgeFt = (la, lo) => { const r = o.ridge; if (!r) return -Infinity; const d = Math.hypot((la - r.lat) * 60, (lo - r.lon) * 60 * Math.cos(r.lat * Math.PI / 180)); return d <= r.nm ? r.ft : -Infinity; };
  const terrainFt = (la, lo) => Math.max(ridgeFt(la, lo), terrainFt0(la, lo));
  const terrainFt0 = (la, lo) => (la < 34 ? 1700 + (la - 30) * 600 : la < 36 ? Math.max(1050, 3600 - (lo + 101.83) * 520) : 4100 + (la - 36) * 900 + Math.max(0, -104 - lo) * 1500);
  const Z = { 1000: 110, 975: 320, 950: 540, 925: 760, 900: 990, 850: 1460, 800: 1950, 700: 3010, 600: 4210, 500: 5570, 400: 7190, 300: 9160 };
  const model = (la, lo) => {
    const time = [], h = { time };
    for (let i = 0; i < 30; i++) time.push(Math.floor(NOW / 3600) * 3600 - 3600 + i * 3600);
    for (const [L, z] of Object.entries(Z)) {
      h[`temperature_${L}hPa`] = time.map(() => 18 - (6.5 * z) / 1000 - (la - 30) * 1.4 - (o.modelColder || 0));   // opts.modelColder: °C colder at every level
      h[`geopotential_height_${L}hPa`] = time.map(() => z);
      h[`cloud_cover_${L}hPa`] = time.map(() => (la > 33 && la < 37.5 && (L == 700 || L == 600) ? 85 : la > 36 && L == 500 ? 60 : 0));
      h[`wind_speed_${L}hPa`] = time.map(() => 10 + (1000 - L) / 15);
      h[`wind_direction_${L}hPa`] = time.map(() => 280);
    }
    h.freezing_level_height = time.map(() => Math.max(0, ((18 - (la - 30) * 1.4) / 6.5) * 1000));
    return { latitude: la, longitude: lo, hourly: h };
  };
  // G-AIRMET as the JSON feed gives it (checked against recorded answers and Navigraph's SDK types,
  // Dec 2026): coords lat/lon as text; base/top/fzlbase/fzltop text in hundreds of feet
  const poly = (a) => a.map(([lat, lon]) => ({ lat: String(lat), lon: String(lon) }));
  const vtime = (k) => new Date((Math.floor(NOW / 10800) * 10800 + k * 10800) * 1000).toISOString();
  const gair = {
    ice: [0, 1, 2, 3, 4].map((k) => ({ hazard: "ICE", validTime: vtime(k), forecast: String(k * 3), base: "FZL", top: "180", fzlbase: "SFC", fzltop: "120", coords: poly([[33.8, -104.5], [36.8, -104.5], [36.8, -101], [33.8, -101]]) })),
    "turb-hi": [0, 1, 2, 3, 4].map((k) => ({ hazard: "TURB-HI", validTime: vtime(k), forecast: String(k * 3), base: "170", top: "340", coords: poly([[37.5, -105.5], [39.8, -105.5], [39.8, -103.5], [37.5, -103.5]]) })),
    "turb-lo": [], ifr: [], mtn_obs: [],
  };
  const codeCat = (la) => (la > 37.2 ? [3, 4] : la > 35.4 ? [5, 5] : [7, 7]);
  // The Mesonet API (api/1/mos.json): every station named (station=...&station=...), the latest run
  // of each, as { schema, data: [rows] }. Field names as the API gave them on the owner's iPad (14 Dec
  // 2026); the time formats are made up (runtime "YYYY-MM-DD HH:MM", runtime_utc ISO with Z).
  const iem = (u) => {
    const q = new URL(u).searchParams, model = q.get("model"), data = [];
    for (const id of q.getAll("station")) {
      const st = find(id);
      if (!st || (o.noGuidance || []).includes(st[0])) continue;      // opts.noGuidance: [ids]: no LAMP or MOS for these
      const [c, v] = codeCat(st[1]), step = model === "LAV" ? 1 : 3, run = Math.floor((NOW - 2 * 3600) / 3600 / step) * step * 3600;
      const loc = (t) => new Date(t * 1000).toISOString().replace("T", " ").slice(0, 16), iso = (t) => new Date(t * 1000).toISOString().replace(".000Z", "Z");
      for (let k = 1; k <= (model === "LAV" ? 25 : 21); k++) data.push({ index: data.length, model, runtime: loc(run), ftime: loc(run + k * step * 3600), station: st[0], tmp: 40,
        cig: model === "GFS" ? Math.min(8, c + 1) : c, vis: v, obv: "N", ...(model === "LAV" ? { lp1: st[2] > -98.5 ? 35 : 5 } : {}),
        runtime_utc: iso(run), ftime_utc: iso(run + k * step * 3600) });
    }
    return JSON.stringify({ schema: { fields: [] }, data });
  };
  const nwsGrid = (la) => {
    const t0 = Math.floor(NOW / 3600) * 3600;
    return { properties: { skyCover: { values: Array.from({ length: 30 }, (_, k) => ({ validTime: new Date((t0 + k * 3600) * 1000).toISOString().replace(".000Z", "+00:00") + "/PT1H", value: la > 36 ? 95 : la > 33 ? 60 : 10 })) } } };
  };
  const airport = (s) => ({ icaoId: s[0], faaId: s[0].replace(/^K/, ""), lat: s[1], lon: s[2], elev: Math.round(s[3] / 3.28084), magdec: "7E",
    runways: s[0] === "KLBB" ? [{ id: "17R/35L", dimension: "11500x150", surface: "C" }, { id: "08/26", dimension: "8000x150", surface: "A" }, { id: "17L/35R", dimension: "2891x75", surface: "A" }]
      // opts.oneRunway: every other airport has one runway (two ends), as at a small field
      : o.oneRunway ? [{ id: "04/22", dimension: "13502x200", surface: "C" }]
      : [{ id: "04/22", dimension: "13502x200", surface: "C" }, { id: "13/31", dimension: "7901x150", surface: "A" }] });
  const pireps = [
    { lat: 35.5, lon: -99.2, fltLvl: 80, obsTime: NOW - 2400, icgInt1: "MOD", rawOb: "CSM UA /OV CSM/FL080/IC MOD RIME" },
    { lat: 38.4, lon: -104.4, fltLvl: 190, obsTime: NOW - 900, tbInt1: "LGT-MOD", rawOb: "PUB UA /FL190/TB LGT-MOD" },
  ];

  let elevN = 0;
  // Answer one request: { status, text } or null (no answer at all: the request fails)
  return function respond(url, body) {
    const json = (v) => ({ status: 200, text: JSON.stringify(v) });
    const u = new URL(url), q = u.searchParams, p = u.pathname;
    if (o.offline) return null;
    if (u.host === "aviationweather.gov") {
      const ids = (q.get("ids") || "").split(",").filter(Boolean);
      const bbox = q.get("bbox") ? q.get("bbox").split(",").map(Number) : null;
      const pick = (fn, skip = []) => {
        const list = bbox ? ST.filter((s) => inBox(bbox, s[1], s[2])) : ids.map(find).filter(Boolean);
        return list.filter((s) => !skip.includes(s[0])).map(fn);
      };
      const listOr204 = (a) => (a.length ? json(a) : { status: 204, text: "" });
      if (p.endsWith("/metar") && o.metarStatus) return { status: o.metarStatus, text: o.metarStatus === 204 ? "" : "{\"error\":\"x\"}" };
      // opts.newerIncomplete: each station also has a newer report (5 min old) with no temperature
      // opts.noDir: [ids]: that station's report is 5 min old with a stronger wind and no direction
      const noDir0 = (m) => ((o.noDir || []).includes(m.icaoId) ? { ...m, obsTime: NOW - 300, reportTime: iso(NOW - 300), wdir: null, wspd: 22, wgst: 34 } : m);
      // opts.noAltim: [ids]: that station's only report has no altimeter setting
      // opts.lifr: [ids]: that station's report is overcast at 200 ft with 3 SM (as EDC, 21 Dec 2026)
      const lifr0 = (m) => ((o.lifr || []).includes(m.icaoId) ? { ...m, clouds: [{ cover: "OVC", base: 200 }], visib: 3, fltCat: "LIFR" } : m);
      // opts.lowerOvc: [ids]: that station reports "ovc" 300 ft in lowercase, 10 SM, no reported category
      const lifr = (m) => lifr0((o.lowerOvc || []).includes(m.icaoId) ? { ...m, clouds: [{ cover: "ovc", base: 300 }], visib: 10, fltCat: null } : m);
      // opts.metarOld: [ids]: that station's report is 75 min old (over the hour the widgets flag)
      // opts.metarAge: { id: minutes }: that station's report is so many minutes old
      const age0 = (m) => { const a = (o.metarAge || {})[m.icaoId]; return a === undefined ? m : { ...m, obsTime: NOW - a * 60, reportTime: iso(NOW - a * 60) }; };
      const old0 = (m) => age0((o.metarOld || []).includes(m.icaoId) ? { ...m, obsTime: NOW - 75 * 60, reportTime: iso(NOW - 75 * 60) } : m);
      // opts.wx: { id: "-SN BR" }: that station reports this weather
      const wx0 = (m) => ((o.wx || {})[m.icaoId] ? { ...m, wxString: o.wx[m.icaoId] } : m);
      // opts.report: { id: { fields } }: those fields replace that station's report's own (e.g. no cloud
      // layers, a clear-sky code only in the raw text's remarks, another reported category)
      const report0 = (m) => ({ ...m, ...((o.report || {})[m.icaoId] || {}) });
      const noDir = (m) => report0(wx0(old0(lifr(noDir0((o.noAltim || []).includes(m.icaoId) ? { ...m, altim: null } : m)))));
      // opts.metarMore: [{ id, ageMin, ...fields }]: one more report from that station in the same answer, so old, with those fields
      const more = (m) => (o.metarMore || []).filter((e) => e.id === m.icaoId).map(({ id, ageMin, ...f }) => ({ ...m, obsTime: NOW - ageMin * 60, reportTime: iso(NOW - ageMin * 60), ...f }));
      if (p.endsWith("/metar")) return listOr204(pick(metar).map(noDir).flatMap((m) => (o.newerIncomplete
        ? [{ ...m, obsTime: NOW - 300, reportTime: iso(NOW - 300), temp: null }, m] : [m, ...more(m)])));
      const tafEdit = (t) => tafEdit1(t, (o.tafEdit || {})[t.icaoId]);
      const tafEdit1 = (t, e) => { return !e ? t : { ...t, issueTime: iso(Date.parse(t.issueTime) / 1000 + (e.issueMin || 0) * 60),
        validTimeFrom: t.validTimeFrom + (e.shiftH || 0) * 3600, validTimeTo: t.validTimeTo + (e.shiftH || 0) * 3600,
        fcsts: t.fcsts.map((f, i) => { const g = i ? { ...f } : { ...f, ...(e.opening || {}) };
          for (const k of ["timeFrom", "timeTo", "timeBec"]) if (g[k] !== undefined) g[k] += (e.shiftH || 0) * 3600; return g; }), ...(e.set || {}) }; };
      // opts.tafAdd: [{ id, first, ...an edit as in tafEdit }]: one more TAF for that station, after (first: before) its own
      const tafMore = (own) => (o.tafAdd || []).reduce((l, e) => { const t = own.find((x) => x.icaoId === e.id); if (!t) return l;
        const x = tafEdit1(t, e); return e.first ? [x, ...l] : [...l, x]; }, own.map(tafEdit));
      // opts.tafList / opts.tafNowList: { id: [records] }: exactly these records for that station (cancelled, NIL,
      // damaged ones ...), asked plainly / by valid time; stations not named there answer as usual
      if (p.endsWith("/taf")) {
        const l = /[?&]time=valid&date=/.test(url) ? o.tafNowList : o.tafList;
        if (l && ids.some((i) => l[i])) return listOr204(ids.flatMap((i) => l[i] || (l === o.tafList ? tafMore(pick(taf, [...NO_TAF, ...(o.noTaf || [])]).filter((t) => t.icaoId === i)) : [])));
      }
      // Asked by valid time with a date: the TAF in effect then (seen on the owner's iPad, 28 Dec 2026).
      // opts.tafNow: { id: an edit as in tafEdit }: that station has one; else none does (204)
      if (p.endsWith("/taf") && /[?&]time=valid&date=\d{8}_\d{4}$/.test(url)) return listOr204(pick(taf, NO_TAF).filter((t) => (o.tafNow || {})[t.icaoId]).map((t) => tafEdit1(t, o.tafNow[t.icaoId])));
      if (p.endsWith("/taf")) return listOr204(tafMore(pick(taf, [...NO_TAF, ...(o.noTaf || [])])));
      if (p.endsWith("/airport")) return json(ids.map(find).filter(Boolean).map(airport));
      // No hazard filter: every hazard's areas in one answer (as the real feed does: checked on the
      // owner's device, 13 Dec 2026, every hazard identical both ways)
      if (p.endsWith("/gairmet")) { const f = Number(q.get("fore") || 0) / 3, h = q.get("hazard");
        // opts.gairAdd: [record, ...]: more areas in every snapshot (null: a null record); opts.gairOnly: those alone
        return json([...(o.gairOnly ? [] : h ? gair[h] || [] : Object.values(gair).flat()).filter((g) => g.validTime === vtime(f)), ...(o.gairAdd || []).map((g) => g && { validTime: vtime(f), forecast: f * 3, ...g })]); }
      // opts.sigmets, opts.cwas: [record, ...]: in effect from an hour ago for 3 h unless they say otherwise
      const inEffect = (r) => r && { validTimeFrom: NOW - 3600, validTimeTo: NOW + 2 * 3600, ...r };
      if (p.endsWith("/airsigmet")) return json((o.sigmets || []).map(inEffect));
      if (p.endsWith("/cwa") && o.cwas) return json(o.cwas.map(inEffect));
      // No CWAs: HTTP 204, as aviationweather.gov answers a valid request with no data (a blank 200 is
      // not an answer: review of #125); opts.cwaBlank200 gives the blank 200
      if (p.endsWith("/cwa")) return o.cwaBlank200 ? { status: 200, text: " " } : { status: 204, text: "" };
      if (p.endsWith("/pirep")) return json(pireps);
      return null;
    }
    if (u.host === "api.open-meteo.com") {
      // opts.openMeteo429: every Open-Meteo request answered "limit reached", with its reason
      // (a string: that reason instead, e.g. the per-minute one)
      if (o.openMeteo429) return { status: 429, text: JSON.stringify({ error: true, reason: typeof o.openMeteo429 === "string" ? o.openMeteo429 : "Daily API request limit exceeded. Please try again tomorrow." }) };
      const la = (q.get("latitude") || "").split(",").map(Number), lo = (q.get("longitude") || "").split(",").map(Number);
      // opts.elevFailFrom: the n-th elevation request and later ones get no answer (1 = all of them;
      // 2 = all but the first, which is the route line: only the ±2 nm side samples are lost)
      if (p.startsWith("/v1/elevation") && o.elevFailFrom && ++elevN >= o.elevFailFrom) return null;
      if (p.startsWith("/v1/elevation")) return json({ elevation: la.map((a, i) => terrainFt(a, lo[i]) / 3.28084) });
      // opts.modelNoTemp: the model gives no temperatures at any level
      const mdl = (a, b) => { const m = model(a, b); if (o.modelNoTemp) for (const k of Object.keys(m.hourly)) if (/^temperature_/.test(k)) m.hourly[k] = m.hourly[k].map(() => null); return m; };
      if (p.startsWith("/v1/forecast")) return json(la.length > 1 ? la.map((a, i) => mdl(a, lo[i])) : mdl(la[0], lo[0]));
      return null;
    }
    // opts.mesonet429: every Mesonet request answered "too many requests"
    if (u.host === "mesonet.agron.iastate.edu") return o.mesonet429 ? { status: 429, text: "" }
      : p === "/api/1/mos.json" ? (q.getAll("station").length > 6
        // The real API takes at most 6 stations (owner's iPad, 16 Dec 2026: 7 answered HTTP 422)
        ? { status: 422, text: JSON.stringify({ detail: [{ type: "too_long", loc: ["query", "station"], msg: "List should have at most 6 items after validation" }] }) }
        : { status: 200, text: iem(url) }) : { status: 404, text: "" };   // the older service: no longer used
    if (u.host === "api.weather.gov") {
      // opts.nwsPointsFail: [ids]: the grid lookup for that station answers HTTP 500
      if (p.startsWith("/points/") && (o.nwsPointsFail || []).some((id) => { const s = find(id); return s && p === `/points/${s[1].toFixed(4)},${s[2].toFixed(4)}`; })) return { status: 500, text: "" };
      if (p.startsWith("/points/")) { const [la, lo] = p.split("/")[2].split(",").map(Number); return json({ properties: { forecastGridData: `https://api.weather.gov/gridpoints/AMA/${Math.round(la * 10)},${Math.round(-lo * 10)}` } }); }
      // opts.nwsLater: [ids]: that station's grid has sky cover only from +40 h (none at a short route's times)
      const [gx, gy] = p.split("/").pop().split(",").map(Number);
      if (p.startsWith("/gridpoints/") && (o.nwsLater || []).some((id) => { const s = find(id); return s && Math.round(s[1] * 10) === gx && Math.round(-s[2] * 10) === gy; })) {
        const t = Math.floor(NOW / 3600) * 3600 + 40 * 3600;
        return json({ properties: { skyCover: { values: [{ validTime: new Date(t * 1000).toISOString().replace(".000Z", "+00:00") + "/PT1H", value: 60 }] } } });
      }
      if (p.startsWith("/gridpoints/")) return json(nwsGrid(gx / 10));
      return null;
    }
    if (u.host === "notams.aim.faa.gov") {
      const id = decodeURIComponent(((body || "").match(/designatorsForLocation=([^&]+)/) || [])[1] || "");
      const v = NOTAM.notam[id];
      // opts.notamPage: this many NOTAMs a page (the FAA gives 30), by the offset asked for
      if (o.notamPage && v) { const at = Number(((body || "").match(/offset=(\d+)/) || [])[1] || 0), l = v.notamList.slice(at, at + o.notamPage);
        return json({ ...v, notamList: l, startRecordCount: at + 1, endRecordCount: at + l.length }); }
      // opts.notamMil: military-style wording (KCOS, 13 Dec 2026): the runway closure doesn't start with
      // "RWY", and a taxiway segment ends at a runway ("... AND RWY 17L/35R CLSD")
      if (o.notamMil && v) return json({ ...v, notamList: v.notamList.map((n) =>
        n.notamNumber === "12/001" ? { ...n, traditionalMessageFrom4thWord: "TRADEWIND MUNI: RWY 05/23 CLSD 2612031400-2612051800" }
        : n.notamNumber === "12/002" ? { ...n, traditionalMessageFrom4thWord: "TRADEWIND MUNI: MIL TAXIWAY BETWEEN TWY C AND RWY 17/35 CLSD" } : n) });
      // opts.notamAdd: [text, ...]: more NOTAMs for the airport, each an AIRSPACE notice with that text
      if (o.notamAdd && v) { const l = [...v.notamList, ...o.notamAdd.map((t, i) => ({ icaoId: id, facilityDesignator: id.replace(/^K/, ""), notamNumber: `12/9${i}`, keyword: "AIRSPACE",
        traditionalMessageFrom4thWord: t, startDate: "12/01/2026 1300", endDate: "12/24/2026 2100", status: "Active", cancelledOrExpired: false }))];
        return json({ ...v, notamList: l, totalNotamCount: l.length, endRecordCount: l.length }); }
      // opts.notamDrop: these NOTAM numbers left out (e.g. no lighting or fuel NOTAMs)
      if (o.notamDrop && v) { const l = v.notamList.filter((n) => !o.notamDrop.includes(n.notamNumber)); return json({ ...v, notamList: l, totalNotamCount: l.length, endRecordCount: l.length }); }
      return v ? json(v) : json({ notamList: [], totalNotamCount: 0 });
    }
    // WeatherLink v2 (TDW Ranch): made-up stations and readings, not real data. opts.wl: { status
    // (every request answered with it), ageMin (reading age), console ("wll": WeatherLink Live field
    // names; "vantage": WeatherLink IP / Vantage Connect names), rain (in/h now), noTemp }
    if (u.host === "api.weatherlink.com") {
      const w = o.wl || {};
      if (w.status) return { status: w.status, text: w.status === 401 ? "{\"code\":\"401\",\"message\":\"bad key\"}" : "" };
      if (p === "/v2/stations") return json({ stations: [
        { station_id: 101, station_id_uuid: "00000000-0000-0000-0000-000000000101", station_name: "Made-up Ranch", city: "Testville", region: "TX" },
        { station_id: 202, station_id_uuid: "00000000-0000-0000-0000-000000000202", station_name: "Second Place", city: "Elsewhere", region: "NM" }] });
      const m = p.match(/^\/v2\/current\/(\d+)$/);
      if (!m) return null;
      const id = Number(m[1]);
      if (![101, 202].includes(id)) return { status: 404, text: "" };
      const ts = NOW - (w.ageMin ?? 7) * 60;
      const t = w.noTemp ? null : (id === 101 ? 36.4 : 61.0);
      const iss = w.console === "vantage"
        ? { ts, temp_out: t, hum_out: 60, dew_point: 23.8, wind_speed: 3, wind_dir: 355, wind_gust_10_min: 9, wind_speed_10_min_avg: 2.6,
            rain_day_in: 0.12, rain_rate_in: w.rain || 0, rain_month_in: 1.04, rain_year_in: 18.6, bar: 30.12, bar_trend: -20, wind_chill: t === null ? null : t - 5, heat_index: t, uv: 0, solar_rad: 0, temp_in: 70.2, hum_in: 35 }
        : { ts, temp: t, hum: 60, dew_point: 23.8, thw_index: t === null ? null : t - 5.2, heat_index: t, wind_chill: t === null ? null : t - 5.2, wind_speed_last: 3, wind_dir_last: 355,
            wind_speed_avg_last_10_min: 2.6, wind_speed_hi_last_10_min: 9, rainfall_daily_in: 0.12, rainfall_last_24_hr_in: 0.2,
            rain_rate_last_in: w.rain || 0, rainfall_monthly_in: 1.04, rainfall_year_in: 18.6, solar_rad: 0, uv_index: 0 };
      const sensors = w.console === "vantage"
        ? [{ lsid: 1, sensor_type: 45, data_structure_type: 2, data: [iss] }]
        : [{ lsid: 1, sensor_type: 43, data_structure_type: 10, data: [iss] },
           // wl.oldBar: the barometer's record a day old (review of #124: shown "—" and named, never under the fresh time)
           { lsid: 2, sensor_type: 242, data_structure_type: 12, data: [{ ts: w.oldBar ? ts - 86400 : ts, bar_sea_level: 30.12, bar_trend: -0.031, bar_absolute: 26.4 }] },
           { lsid: 3, sensor_type: 243, data_structure_type: 12, data: [{ ts, temp_in: 70.2, hum_in: 35, dew_point_in: 41 }] }];
      return json({ station_id: id, sensors, generated_at: NOW });
    }
    if (u.host === "tfr.faa.gov") {
      // opts.tfr: { list, detail: { "6/4001": xml } }: this TFR list and these details in place of the fixture's.
      // No list: no answer to the list request. A TFR with no detail here: HTTP 404
      if (o.tfr) {
        if (p.includes("getTfrList")) return o.tfr.list ? json(o.tfr.list) : null;
        const x = (o.tfr.detail || {})[(p.match(/detail_(\d+)_(\d+)/) || []).slice(1).join("/")];
        return x ? { status: 200, text: x } : { status: 404, text: "" };
      }
      // opts.tfrUnmappedOnly: one TFR, listed in Texas, with no map area (it can't be placed)
      // opts.tfrUnmappedMixed: that one, a nationwide notice (state USA) and one listed in a far state (AZ)
      const un = (id, state) => ({ notam_id: id, type: "SECURITY", state, description: "x", mod_date: "12/04/2026 01:00:00" });
      if (o.tfrUnmappedMixed && p.includes("getTfrList")) return json([un("6/1207", "TX"), un("6/1208", "USA"), un("6/1205", "AZ")]);
      if (o.tfrUnmappedOnly && p.includes("getTfrList")) return json([un("6/1207", "TX")]);
      const seq = (p.match(/detail_\d+_(\d+)/) || [, "1207"])[1];
      if (o.tfrUnmappedOnly || o.tfrUnmappedMixed) return { status: 200, text: "<XNOTAM-Update><noSeqNo>" + seq + "</noSeqNo><dateIndexYear>2026</dateIndexYear><Group><Add><Not><TFRAreaGroup><aseTFRArea><AseUid><codeType>RAS</codeType><codeId>1</codeId></AseUid><valDistVerLower>0</valDistVerLower><uomDistVerLower>FT</uomDistVerLower><valDistVerUpper>1000</valDistVerUpper><uomDistVerUpper>FT</uomDistVerUpper><ScheduleGroup><dateEffective>2026-12-03T23:00:00</dateEffective><dateExpire>2026-12-06T02:00:00</dateExpire></ScheduleGroup></aseTFRArea></TFRAreaGroup></Not></Add></Group></XNOTAM-Update>" };
      if (p.includes("getTfrList")) return json(NOTAM.tfr_list);
      const id = (p.match(/detail_(\d+)_(\d+)/) || []).slice(1).join("/");
      return NOTAM.tfr_detail[id] ? { status: 200, text: NOTAM.tfr_detail[id] } : { status: 404, text: "" };
    }
    return null;
  };
}
