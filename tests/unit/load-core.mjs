// Loads src/core files (includes expanded) into a fresh sandbox, the way they run inside a widget,
// and returns the named functions. setSite() replaces the widget's SITE (the current airport).
//   parts: file names under src/ ("core/wind.js"), or { file, from, to } for part of a file (e.g. a
//          widget's settings section, so tests use the same constants the widget does; no "to": to
//          the end of the file); raw: true
//          reads the file as it is (a section with no includes, from a template that uses //@drop)
//   globals: extra sandbox globals (Scriptable stand-ins such as Request, a fixed clock ...)
//   stubs: globals set after the code has loaded, replacing functions the loaded files define
//          (e.g. a download function, when the test is about what's done with its answer)
import vm from "vm";
import fs from "fs";
import { expandFile } from "../../src/build.mjs";

export function loadCore(parts, names, globals = {}, stubs = {}) {
  const src = parts.map((p) => {
    if (typeof p === "string") return expandFile(p);
    const t = p.raw ? fs.readFileSync(new URL(`../../src/${p.file}`, import.meta.url), "utf8") : expandFile(p.file), i = t.indexOf(p.from), j = p.to === undefined ? t.length : t.indexOf(p.to, i);
    if (i < 0 || j < 0) throw new Error(`${p.file}: section not found`);
    return t.slice(i, j);
  }).join("\n") + `\n;({ ${names.join(", ")}, setSite: (s) => { SITE = s; } })`;
  const ctx = vm.createContext({ console, Date, Math, JSON, ...globals });
  const out = vm.runInContext(src, ctx, { filename: "core" });
  Object.assign(ctx, stubs);
  return out;
}

// A clock fixed at `ms` (new Date() and Date.now()), for code that compares with "now"
export function fixedDate(ms) {
  return class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(ms); }
    static now() { return ms; }
  };
}
// DateFormatter stand-in: UTC, the patterns the widgets use
export class DateFormatter {
  set dateFormat(f) { this.f = f; }
  useShortTimeStyle() { this.f = "h:mm a"; }
  string(d) {
    const h = d.getUTCHours(), m = d.getUTCMinutes(), h12 = h % 12 || 12, ap = h < 12 ? "AM" : "PM";
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()];
    return String(this.f || "h:mm a").replace(/EEE|zzz|h|mm|a/g, (t) => ({ EEE: day, zzz: "UTC", h: h12, mm: String(m).padStart(2, "0"), a: ap })[t]);
  }
}
export class Color { constructor(hex, a = 1) { this.hex = hex; this.alpha = a; } static white() { return new Color("#FFFFFF"); } }
