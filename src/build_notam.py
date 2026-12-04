# TDW NOTAM = notam-header.js + airport-block.js (minus what this widget never uses) + notam-body.js
import re
STRIP = ["reportAgeMin", "usableAge", "windRange", "rangeText", "rangeWorst", "rwyLabel", "pavedFirst", "windNote",
         "fillBackup", "nearestWith", "useMetarElevation", "ELEV_OVERRIDE_FT", "resolveNearest",
         "loadSite", "applyKnown", "applyRecord", "mergeParallels", "runwaysFrom", "surfaceKind", "groundElevFt", "AVOID_UNPAVED"]
def strip(src, name):
    lines = src.split("\n")
    for i, l in enumerate(lines):
        if re.match(rf"^(async )?function {name}\(|^const {name} = ", l):
            j = i
            if not (l.rstrip().endswith(";") and l.count("{") == l.count("}")):
                j = i + 1
                while not re.match(r"^\}(\)\(\))?;?\s*$", lines[j]): j += 1
            k = i
            while k > 0 and lines[k - 1].startswith("//"): k -= 1   # its comment
            del lines[k:j + 1]
            return "\n".join(lines)
    raise SystemExit(f"not found: {name}")
block = open("airport-block.js").read()
for n in STRIP: block = strip(block, n)
block = block.replace("// ---------- Airport (the widget's Parameter field) ----------",
  "// ---------- Airport (the widget's Parameter field) ----------\n// Shared with the other TDW widgets, minus the weather/wind/elevation parts this widget doesn't use.", 1)
open("TDW NOTAM.js", "w").write(open("notam-header.js").read() + "\n" + block + open("notam-body.js").read())
print("built; stripped", len(STRIP))
