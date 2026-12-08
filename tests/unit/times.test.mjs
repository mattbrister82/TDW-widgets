// Report times (src/core/obs-date.js) and when a TAF's forecast starts (tafStart, src/core/taf-display.js).
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore } from "./load-core.mjs";

const C = loadCore(["core/obs-date.js",
  { file: "core/taf-display.js", from: "// When the TAF's forecast starts", to: "// Timeline rows from the TAF" }],
  ["obsDate", "tafStart"], {});

test("obsDate: observation time (seconds) first, then the report time, else an invalid date", () => {
  assert.equal(C.obsDate({ obsTime: 1765000000, reportTime: "2025-01-01T00:00:00Z" }).getTime(), 1765000000000);
  assert.equal(C.obsDate({ reportTime: "2026-12-04T18:00:00Z" }).getTime(), Date.UTC(2026, 11, 4, 18));
  assert.ok(Number.isNaN(C.obsDate({}).getTime()));
});
test("tafStart: now for a TAF in effect, its start for one that hasn't begun", () => {
  assert.equal(C.tafStart({ validTimeFrom: 100 }, 500), 500);
  assert.equal(C.tafStart({ validTimeFrom: 900 }, 500), 900);
  assert.equal(C.tafStart({}, 500), 500);
});
