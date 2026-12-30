# Owner's approvals of held airport data

A set that `tools/nasr/gate.mjs` holds (an airport's code changed, or a code now opens another airport) is
published only with a file here, `<cycle>.json`:

```json
{ "cycle": "YYYY-MM-DD", "source": "<SHA-256 of the FAA download>", "report": "<SHA-256 of codes-report.json>", "data": "<SHA-256 of airport-data.json>" }
```

The job summary of the held run gives the exact text. All four must match, when the set is built and again on the
files being published. Added only after the owner has said yes to the changes listed there, in a pull request the
owner approves. It never releases a set that was refused: a code that opens the wrong airport or none, a wrong
mapping, an ICAO code that can't be read, is claimed twice or is another airport's FAA code, damaged data or a failed check.
