// Loads src/core files (includes expanded) into a fresh sandbox, the way they run inside a widget,
// and returns the named functions. setSite() replaces the widget's SITE (the current airport).
import vm from "vm";
import { expandFile } from "../../src/build.mjs";

export function loadCore(files, names) {
  const src = files.map((f) => expandFile(f)).join("\n") +
    `\n;({ ${names.join(", ")}, setSite: (s) => { SITE = s; } })`;
  const ctx = vm.createContext({ console, Date, Math, JSON });
  return vm.runInContext(src, ctx, { filename: files.join("+") });
}
