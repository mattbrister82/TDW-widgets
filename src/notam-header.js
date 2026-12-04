// TDW NOTAM — airport NOTAM widget for Scriptable (small, medium or large)
// Shows the NOTAMs that matter most, in this order: runway closures, taxiway closures,
// lighting outages, fuel, navaid, weather-station and radio outages, and TFRs within 50 nm. NOTAMs active now or
// starting within 24 hours are shown.
// Small: the most important one. Medium: the top three. Large: one box per category.
//
// NOTAMs come from the FAA NOTAM Search site (notams.aim.faa.gov), TFRs from tfr.faa.gov.
// NOTAM Search has no official app interface; if the FAA changes it, this widget shows the
// last complete saved NOTAMs (marked "cached") or says NOTAMs are unavailable. It never
// shows an all-clear unless both NOTAMs and TFRs were read completely just now.
// Times are the phone's local time. "NEAREST" picks the nearest airport in your Airport
// Directory data. Checks the airport area only; not a route briefing.
// ADVISORY ONLY. Always get a full briefing before flight.

