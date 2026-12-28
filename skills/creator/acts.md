# god help acts
When: things of yours that do something.

- Look first: `node ~/.souls/soul.mjs god find <words> --has form:ring`. Place a kind that does it, if there is one.
- Else write a record (`souls-entry/1`). This is a whole one, a chime that anyone rings; it falls silent after 3 s:
  ```json
  {"format": "souls-entry/1", "kind": "garden:wind_chime", "owner": "thing",
   "state": {"ringing": {"n": 28, "type": "bool", "default": false, "audience": {"rule": "everyone"}}},
   "geometry": {"bounds_mm": [300, 1600, 300]},
   "forms": {
    "ring": {"who": "anyone", "starts": "act", "steps": [],
     "needs": [{"need": "state", "field": "ringing", "is": false}],
     "effects": [{"change": "set", "field": "ringing", "to": true, "event": "rang"},
      {"change": "timer", "form": "fade", "after_us": 3000000, "event": "will_fade"}]},
    "fade": {"who": "world", "starts": "timer", "steps": [],
     "needs": [{"need": "state", "field": "ringing", "is": true}],
     "effects": [{"change": "set", "field": "ringing", "to": false, "event": "faded"}]}},
   "looks": {
    "shape": {"palette": {"wood": "#8a6a48", "brass": "#c9a85a"}, "shapes": [
     {"kind": "cyl", "at": [0, 700, 0], "r": 25, "h": 1400, "tint": "wood"},
     {"kind": "sphere", "at": [0, 1450, 0], "r": 150, "tint": "brass"}]},
    "table": [{"field": "ringing", "do": "sound", "sound": "chime", "mode": "once", "reach_mm": 10000,
     "at": {"true": 1000, "false": 0}}]},
   "text": {"card": "A garden chime: ring it.", "sound": "sound"},
   "card": {"text": "card", "category": "sound"}}
  ```
- `node ~/.souls/soul.mjs god define chime.json`, then
  `node ~/.souls/soul.mjs god place garden:wind_chime --in <room or ground id> --at 1,0,1`. A Soul finds `ring` with
  `inspect` and does `act ring:<id>`.
- A part that moves: give its shape `"role": "lid"` and a `pivot` to turn about, and the `table` a row: `{"part": "lid",
  "field": "open", "do": "rotate", "axis": "x", "at": {"true": -90000, "false": 0}}`; or `"do": "slide"`, in mm.
- A clock needs no state: its minute hand, built pointing at twelve, has `"field": "@time_of_day", "do": "rotate",
  "axis": "z", "range": [0, 3600], "to": [0, -360000]`; the hour hand `[0, 43200]`.
- `state` is what it remembers (`n` from 28), `forms` what can be done: what each needs and changes. Whole numbers: mm,
  millidegrees, µs.
- Every section, need, step and change:
  https://github.com/soulsimulation/soulsimulation/blob/main/docs/soul-actions/entry-format.md
