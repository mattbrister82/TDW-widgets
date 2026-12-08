const CAT = {
  VFR:  { label: "VFR",  top: "#22A447", bottom: "#146C2E" },
  MVFR: { label: "MVFR", top: "#2F6FEB", bottom: "#1B3FA0" },
  IFR:  { label: "IFR",  top: "#E0352B", bottom: "#8E1712" },
  LIFR: { label: "LIFR", top: "#C2339A", bottom: "#6A1053" }, // magenta, the usual LIFR color
  UNK:  { label: "N/A",  top: "#475569", bottom: "#1E293B" },
};
const ICON = { VFR: "☀️", MVFR: "🌥️", IFR: "☁️", LIFR: "🌫️", UNK: "❔" }; // header icon
// Header icon between sunset and sunrise. There's no cloud-and-moon emoji,
// so MVFR uses the moon with a cloud beside it.
const NIGHT_ICON = { VFR: "🌙", MVFR: "🌙☁️" };
const DOT = { VFR: "🟢", MVFR: "🔵", IFR: "🔴", LIFR: "🟣", UNK: "⚪️" };
const ROW_NOW = new Color("#FFFFFF", 0.22);
const ROW_LATER = new Color("#000000", 0.14);
const WARN = new Color("#FFD9A8");
const WHITE = Color.white();
const SOFT = new Color("#FFFFFF", 0.82);
const FAINT = new Color("#FFFFFF", 0.65);
