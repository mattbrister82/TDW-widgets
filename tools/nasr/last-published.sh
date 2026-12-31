#!/usr/bin/env bash
# The last published airport data set, both files, into a folder (for tools/nasr/gate.mjs and schema3.mjs).
#   last-published.sh <folder>       needs gh, GH_TOKEN and GITHUB_REPOSITORY
# Stops with an error when the list, the release or either file can't be had: without the last published set
# nothing can be compared, so nothing may be published (S204, B-R03). The gate checks what was downloaded.
set -euo pipefail
dir="$1"
rm -rf "$dir"; mkdir -p "$dir"
if ! tag=$(gh release list --repo "$GITHUB_REPOSITORY" --limit 100 --json tagName,isDraft,isPrerelease \
  --jq '[.[] | select((.isDraft or .isPrerelease) | not) | .tagName | select(test("^airport-data-[0-9]{4}-[0-9]{2}-[0-9]{2}$"))] | sort | last // ""'); then
  echo "::error::The list of published airport data couldn't be read. Nothing is published. Try the job again later."; exit 1
fi
if [ -z "$tag" ]; then echo "::error::No published airport data was found to compare with. Nothing is published."; exit 1; fi
echo "last published: $tag"
if ! gh release download "$tag" --repo "$GITHUB_REPOSITORY" --pattern airport-data.json --pattern airport-data-manifest.json --dir "$dir"; then
  echo "::error::$tag couldn't be downloaded. Nothing is published. Try the job again later."; exit 1
fi
for f in airport-data.json airport-data-manifest.json; do
  if [ ! -s "$dir/$f" ]; then echo "::error::$tag has no $f. Nothing is published."; exit 1; fi
done
cycle=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).cycle' "$dir/airport-data-manifest.json")
if [ "airport-data-$cycle" != "$tag" ]; then echo "::error::$tag holds cycle $cycle. Nothing is published."; exit 1; fi
