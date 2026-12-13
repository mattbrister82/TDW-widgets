// ---------- Settings ----------
const REFRESH_MINUTES = 30;
const OBS_MAX_AGE_MINUTES = 90; // older METARs aren't used for "now"
const METAR_OLD_MINUTES = 60;   // METAR age shows in orange past this
// Warn about TEMPO/PROB groups starting within this many hours.
// 0 = only warn while one is in effect right now.
const TEMPO_LOOKAHEAD_HRS = 12;
// Size shown when you run the script inside the Scriptable app: "small" or "medium".
// On the Home Screen the widget picks its layout from the size you chose.
const PREVIEW_SIZE = "small";
const MEDIUM_ROWS = 5; // timeline rows in the medium widget (one goes to the advisory line)
// Wind: the medium timeline also starts a new row when the wind or gust changes
// by this many knots, or gusts begin. Gusts at or above GUST_ALERT_KT show in
// orange, and the bottom line warns about them (when there's no TEMPO warning).
const WIND_CHANGE_KT = 10;
// ...or when the wind direction swings this many degrees (both winds at least WIND_DIR_MIN_KT).
const WIND_DIR_CHANGE_DEG = 60;
const WIND_DIR_MIN_KT = 8;
const GUST_ALERT_KT = 20;
const GUST_LOOKAHEAD_HRS = 24;

