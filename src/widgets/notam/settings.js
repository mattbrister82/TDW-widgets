// ---------- Settings ----------
const REFRESH_MINUTES = 30;
const UPCOMING_HRS = 24;        // NOTAMs and TFRs starting within this many hours are shown (marked with their start)
const TFR_RADIUS_NM = 50;       // TFRs whose edge is within this distance
const TFR_NEAR_NM = 5;          // ...within this (or over the airport): red
const EDGE_NM = 1;              // margin on both limits: distances use a flat-map estimate (good to well
                                // under 1 nm within 50 nm), so a TFR edge near a limit counts as inside
const MAX_CACHE_HOURS = 12;     // offline: use saved NOTAMs up to this old (marked "Cached")
const TFR_CACHE_HOURS = 6;      // offline: use the saved TFR list up to this old (marked "Cached")
const MAX_NOTAM_PAGES = 30;     // NOTAM Search returns 30 per page: 900 NOTAMs; more = marked incomplete
const TFR_PARALLEL = 6;         // TFR detail downloads at a time
const RUN_BUDGET_S = 24;         // whole run: airport, NOTAM pages and TFR details stop starting new requests after this
                                // (Scriptable ends widget runs at about 30 s); what's missing is marked partial
const T_START = Date.now();
//@include {"file": "core/run-budget.js"}
// Request timeout: at most 10 s, never past the run budget. iOS counts it from the last data received, so an
// answer that trickles in can take far longer (owner's iPhone, 1 Jan 2027: 10 s with 3 s allowed). Each NOTAM
// and TFR download is therefore also waited for only until the run's time is nearly up: withTimeout(...,
// remainingS() - 1). An answer after that is never used or saved
const timeoutS = () => Math.max(2, Math.min(10, remainingS() - 1));
const CACHE_SCHEMA = 2;         // saved NOTAM files from another version are ignored
const PREVIEW_SIZE = "large";   // size shown when run inside the Scriptable app
const NOTAM_URL = "https://notams.aim.faa.gov/notamSearch/search";
// getTfrList: same TFRs as exportTfrList, plus mod_date ("12/04/2026 02:41:00", UTC: matches the
// file's own dateIssued in real data), used to tell when a saved TFR file is out of date
const TFR_LIST_URL = "https://tfr.faa.gov/tfrapi/getTfrList";
const TFR_DETAIL_URL = (id) => `https://tfr.faa.gov/download/detail_${id.replace("/", "_")}.xml`;

// Categories, in priority order. Within the same severity, earlier categories come first.
const CATS = {
  rwy:   { label: "Runway",     big: "RUNWAY",     order: 0 },
  twy:   { label: "Taxiway",    big: "TAXIWAY",    order: 1 },
  lgt:   { label: "Lighting",   big: "LIGHTING",   order: 2 },
  fuel:  { label: "Fuel",       big: "FUEL",       order: 3 },
  nav:   { label: "Nav, weather and radio", big: "NAV/WX/COM", order: 4 },
  tfr:   { label: "TFR",        big: "TFR",        order: 5 },
  other: { label: "Other",      big: "NOTAM",      order: 6 },
};
const SEV = { red: 2, orange: 1, info: 0 };

