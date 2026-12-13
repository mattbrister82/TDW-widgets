// ---------- Run from the Scriptable app ----------
// No Parameter there: the script asks for the route (your last one filled in), so you can check
// it without the widget
const ROUTE_TOKENS = await (async () => {
  if (PARAM_TOKENS.length || (typeof config !== "undefined" && config.runsInWidget) || typeof Alert === "undefined") return PARAM_TOKENS;
  const fm = FileManager.local(), path = fm.joinPath(fm.documentsDirectory(), "route-last-param.txt");
  let last = "";
  try { if (fm.fileExists(path)) last = fm.readString(path).trim(); } catch (e) { /* none yet */ }
  const a = new Alert();
  a.title = "TDW Route";
  a.message = "From, [waypoints,] to, altitude, optionally a departure time and IFR\n(e.g. TDW SNL 9500, TDW CDS SNL 9500, TDW SAF 11500 +2H or TDW SNL 9000 IFR)\nOptions: 55%, 65%, 85% power (75% default); FUEL80 = usable gal at start; RES60 = reserve minutes (45 default)";
  a.addTextField("TDW SNL 10500", last);
  a.addAction("Show");
  a.addCancelAction("Cancel");
  if ((await a.presentAlert()) === -1) return null;                    // cancelled: nothing shown
  const v = a.textFieldValue(0).trim();
  try { if (v) fm.writeString(path, v); } catch (e) { /* not saved */ }
  return v.toUpperCase().split(/[\s,]+/).filter(Boolean);
})();

