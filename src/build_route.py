import re
taf=open("TDW TAF.js").read(); block=open("airport-block.js").read(); body=open("route-body.js").read()
def between(s,a,b): i=s.index(a); j=s.index(b,i); return s[i:j]
head="""// TDW Route — large Home Screen widget for Scriptable: weather along a direct route
// Parameter: FROM TO ALTITUDE [departure], e.g. "T82 MTJ 14000", "TDW SAF FL150 +2H", "TDW LBB 9500 7:30PM".
// Shows a cross-section of the route (terrain, your estimated climb/cruise/descent, model clouds,
// estimated icing, the freezing level, G-AIRMET icing/turbulence boxes, SIGMETs, mountain
// obscuration), a surface flight-category strip from TAFs at your passing time (METARs near now),
// winds aloft with time en route, and the hazards along the way.
// Data: Open-Meteo weather model (clouds, temperatures, winds by pressure level; 90 m terrain),
// aviationweather.gov G-AIRMETs, SIGMETs, METARs and TAFs. Times are the phone's.
// The icing shown from the model is a rough estimate (cloud at 0 to -16 °C), NOT the FAA icing
// forecast (CIP/FIP); turbulence comes only from G-AIRMETs and SIGMETs (no GTG).
// The route is a straight line between the airports; the profile uses rough SR22T numbers.
// ADVISORY ONLY: not a briefing. Get a full weather briefing before flight.

"""
tafColors=between(taf,"// ---------- Colors ----------","// ---------- Data ----------")
tafData=between(taf,"// ---------- Data ----------","function buildWidget(taf, stale, obs) {")
out=head+block+"\n"+tafColors+tafData+body
out=re.sub(r"\nfunction widgetSize\(\) \{\n.*?\n\}\n", "\n", out, flags=re.S)
open("TDW Route.js","w").write(out)
print(len(out.splitlines()),"lines", len(out),"bytes")
