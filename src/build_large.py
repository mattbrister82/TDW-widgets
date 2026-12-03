
taf=open("TDW TAF.js").read(); rwy=open("TDW Runway.js").read(); tail=open("large-tail.js").read()
block=open("airport-block.js").read()
def between(s,a,b): i=s.index(a); j=s.index(b,i); return s[i:j]
head="""// TDW Large — large Home Screen widget for Scriptable (iPad or iPhone)
// One view of an airport: current conditions, runway headwind / crosswind,
// density altitude, and the TAF timeline with warnings.
// Built from the same code as TDW Runway and TDW TAF, so it behaves the same.
// Tradewind (KTDW, backup KAMA) by default; any airport via the Parameter field.

"""+block+"""
// ---------- Settings ----------
const LARGE_REFRESH_MINUTES = 10;
const LARGE_ROWS = 5;            // TAF timeline rows
const OBS_MAX_AGE_MINUTES = 90;  // older METARs count as "not reporting"
const MAX_CACHE_HOURS = 3;       // when offline, don't use a saved METAR older than this
const FOG_SPREAD_C = 3;          // temp/dewpoint spread at or below this shows in orange
const SHOW_GUSTS = true;
const DA_ALERT_FT = 6000;
const TEMPO_LOOKAHEAD_HRS = 12;
const WIND_CHANGE_KT = 10;
const WIND_DIR_CHANGE_DEG = 60;   // timeline row when the wind swings this much...
const WIND_DIR_MIN_KT = 8;         // ...and both winds are at least this strong
const METAR_OLD_MINUTES = 60;      // METAR age shows in orange past this
const GUST_ALERT_KT = 20;
const GUST_LOOKAHEAD_HRS = 24;

"""
tafColors=between(taf,"// ---------- Colors ----------","// ---------- Data ----------")
rwyColors=between(rwy,"const C = {","// ---------- Data ----------")
tafData=between(taf,"// ---------- Data ----------","function buildWidget(taf, stale, obs) {")
rwyFns=between(rwy,"function normalize(deg) {","function windText(m) {")+between(rwy,"function densityAltitude(m) {","// ---------- Widget ----------")
grid=between(rwy,"// Medium: one line per runway","function buildWidget(metar, stale) {")
out=head+tafColors+"// Runway colors\n"+rwyColors+tafData+"// ---------- Runways ----------\n"+rwyFns+grid+tail
import re as _re
out=_re.sub(r"\nfunction widgetSize\(\) \{\n.*?\n\}\n", "\n", out, flags=_re.S)  # unused in Large (PREVIEW_SIZE is TAF-only)
open("TDW Large.js","w").write(out)
print(len(out.splitlines()),"lines")
