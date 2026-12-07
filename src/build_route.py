import re
taf=open("TDW TAF.js").read(); block=open("airport-block.js").read(); body=open("route-body.js").read()
def between(s,a,b): i=s.index(a); j=s.index(b,i); return s[i:j]
head="""// TDW Route — large Home Screen widget for Scriptable: weather along your route
// Parameter: FROM [WAYPOINTS] TO ALTITUDE [departure], e.g. "T82 MTJ 14000", "TDW CDS SNL 9500",
// "TDW SAF FL150 +2H", "TDW LBB 9500 7:30PM" (up to 4 waypoint airports; straight legs between).
// Run in the Scriptable app, it asks for the route instead.
// Shows a cross-section of the route (terrain, your estimated climb/cruise/descent, model clouds,
// estimated icing, the freezing level, G-AIRMET icing/turbulence boxes, SIGMETs, CWAs, mountain
// obscuration, PIREPs of icing and turbulence), a surface strip from TAFs at your passing time,
// rows for current METARs and LAMP / GFS MOS / NWS forecasts (LAMP thunderstorm chance as ⚡),
// winds aloft with time en route, the fastest altitude by the model's winds, and the hazards.
// Data: Open-Meteo weather model (clouds, temperatures, winds by pressure level; 90 m terrain),
// aviationweather.gov G-AIRMETs, SIGMETs, CWAs, PIREPs, METARs and TAFs; LAMP and GFS MOS from the
// Iowa Environmental Mesonet; sky cover from the weather.gov forecast grid. Times are the phone's.
// The icing shown from the model is a rough estimate (cloud at 0 to -16 °C), NOT the FAA icing
// forecast (CIP/FIP); turbulence comes only from G-AIRMETs, SIGMETs, CWAs and PIREPs (no GTG).
// The climb/cruise/descent speeds and rates are planning estimates set below (not POH-verified);
// ground speed uses the wind triangle with the model's winds in every phase.
// Terrain is the 90 m elevation model sampled every ~2.5 nm on the route line: no obstacles and
// nothing off the line, so it never establishes terrain or obstacle clearance.
// The altitude comparison is by the model's winds only: not a recommendation, and not a check of
// weather, terrain or the cruising-altitude rules for each leg.
// ADVISORY ONLY: not a briefing. Get a full weather briefing before flight.

"""
tafColors=between(taf,"// ---------- Colors ----------","// ---------- Data ----------")
tafData=between(taf,"// ---------- Data ----------","function buildWidget(taf, stale, obs) {")
out=head+block+"\n"+tafColors+tafData+body
out=re.sub(r"\nfunction widgetSize\(\) \{\n.*?\n\}\n", "\n", out, flags=re.S)
open("TDW Route.js","w").write(out)
print(len(out.splitlines()),"lines", len(out),"bytes")
