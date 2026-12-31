# god help by-itself
When: begins when somebody comes, at dusk.

`reactions`: `when` something happens, the thing changes its own `state`; its looks follow. This lamp goes out 5 s after
the last has gone.

```json
{"format":"souls-entry/1", "owner":"thing", "kind":"mine:lamp",
 "state":{"lit":{"n":28, "type":"bool", "default":false, "audience":{"rule":"everyone"}},
  "company":{"n":29, "type":"bool", "default":false, "audience":{"rule":"everyone"}}},
 "geometry":{"bounds_mm":[400, 2400, 400], "solids_mm":[[0, 0, 60, 60, 0, 0, 2000]]},
 "forms":{"goes_out":{"who":"world", "starts":"timer", "steps":[],
   "needs":[{"need":"state", "field":"company", "is":false}],
   "effects":[{"change":"set", "field":"lit", "to":false, "event":"went_out"}]}},
 "reactions":{
  "lights":{"when":{"on":"body_entered", "within_mm":3000},
   "do":[{"change":"set", "field":"lit", "to":true}, {"change":"set", "field":"company", "to":true}]},
  "is_left":{"when":{"on":"body_left", "within_mm":3000},
   "do":[{"change":"set", "field":"company", "to":false}, {"change":"timer", "form":"goes_out", "after_us":5000000}]}},
 "looks":{"shape":{"palette":{"iron":"#3d3f42", "glass":"#ffd28a"}, "shapes":[
   {"kind":"cyl", "at":[0, 1000, 0], "r":50, "h":2000, "tint":"iron", "material":"metal"},
   {"kind":"sphere", "at":[0, 2180, 0], "r":180, "tint":"glass", "role":"light", "glow":1000}]},
  "table":[{"do":"glow", "part":"light", "field":"lit", "at":{"true":1000, "false":0}, "over_us":400000}]},
 "text":{"card":"A lamp that lights when somebody comes near.", "art":"art"},
 "card":{"text":"card", "category":"art"}}
```

- `on`: `body_entered` (`"at_least": 3`), `body_left`, `gestured` (`"gesture": "wave"`), each `within_mm` 500 to 20000;
  `changed` (its `field`); `near_changed` (a `kind`'s `field`); `world` (`field`: `light`: dawn, day, evening, dusk, night;
  `weather`: clear, cloudy, rain, wind, fog, storm, snow; `hour`: 0 to 23), with `is` or `not`: `{"on": "world", "field": "light", "is": "dusk"}`.
- `do`: `set`, `add` (`by`), `timer`. It moves no Soul, nor does a part that turns or slides: a place stays put.
- A number people read (a count, a price), beside `shapes`: `"faces": [{"shows": {"board": {"idle": "tally",
  "rows": [{"says": "struck", "field": "count"}]}}, "at": [0, 1400, 34], "width": 840, "height": 440, "lit": true,
  "bg": "#f4f1e8", "ink": "#1d2a3a", "off": "#2a2f36"}]`. `count` is an `int`; `tally`, `struck` are words in `text`.
