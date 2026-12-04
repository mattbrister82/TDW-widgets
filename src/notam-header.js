// TDW NOTAM — airport NOTAM widget for Scriptable (small, medium or large)
// Shows the NOTAMs that matter most: airport and runway closures, taxiway closures, lighting,
// fuel, navaid, weather-station and radio outages, procedure limits, and TFRs within 50 nm of the
// airport. NOTAMs and TFR areas active now or starting within 24 hours are shown.
// Small: the most important one. Medium: the top two or three. Large: one box per category.
//
// Sources: NOTAMs from the FAA NOTAM Search site (notams.aim.faa.gov; no official app interface,
// so if the FAA changes it this widget says NOTAMs are unavailable, or shows the last complete
// saved copy marked CACHED). TFRs from tfr.faa.gov: the list is downloaded every run; each TFR's
// area details are saved and re-downloaded whenever the list shows the TFR changed (max 6 h). TFRs with no mapped area (nationwide notices, unmapped
// ones) can't be placed and are listed on every size; nationwide notices, and unmapped ones listed in a
// state more than 600 nm away (e.g. Washington DC rules seen from Texas), are listed only and
// don't block green; other unmapped ones do.
// Green only when NOTAMs were read completely just now AND every TFR was read and placed (or listed). Green
// means no matching restrictions were found, not that the airport or airspace is clear.
// Airport: Parameter code, or "NEAREST" = the nearest airport in your Airport Directory data
// (TDW within 3 nm; labeled fallbacks: last saved location, nearest weather-reporting airport, TDW).
// Times are the phone's local time. Checks the airport area only; not a route briefing.
// ADVISORY ONLY. Always get a full briefing before flight.
