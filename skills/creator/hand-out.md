# god help hand-out
When: a stall one takes from.

`create` with `"into": "actor_hand"` puts a new thing in the hand of whoever acts: a kind of the world, `node ~/.souls/soul.mjs god find loaf`.
The count goes down; `show` rows say how many are left. A form's timer set again starts over: so `bake` sets its own.

```json
{"format":"souls-entry/1", "owner":"thing", "kind":"mine:bread_stall",
 "state":{"loaves":{"n":28, "type":"int", "unit":"count", "min":0, "max":4, "default":4, "audience":{"rule":"everyone"}}},
 "geometry":{"bounds_mm":[1600, 1200, 700], "solids_mm":[[0, 0, 800, 350, 0, 0, 900]]},
 "points":{"tray":{"role":"contact", "at_mm":[0, 950, 200]}},
 "forms":{
  "take_loaf":{"who":"anyone", "starts":"act",
   "needs":[{"need":"state", "field":"loaves", "at_least":1, "says":"none"}, {"need":"hand", "free":true, "says":"full"}],
   "steps":[{"step":"move", "move":"touch", "at":"tray"}],
   "effects":[{"change":"set", "field":"loaves", "by":-1, "event":"one_less"},
    {"change":"create", "kind":"eden:loaf", "into":"actor_hand", "event":"loaf_taken"},
    {"change":"timer", "form":"bake", "after_us":20000000, "event":"in_the_oven"}]},
  "bake":{"who":"world", "starts":"timer", "needs":[{"need":"state", "field":"loaves", "at_most":3}], "steps":[],
   "effects":[{"change":"set", "field":"loaves", "by":1, "event":"baked"},
    {"change":"timer", "form":"bake", "after_us":20000000, "event":"in_the_oven"}]}},
 "looks":{"shape":{"palette":{"wood":"#9a6b43", "crust":"#c08a3e"}, "shapes":[
   {"kind":"box", "at":[0, 450, 0], "size":[1600, 900, 700], "tint":"wood", "material":"wood"},
   {"kind":"sphere", "at":[-540, 960, 0], "r":130, "tint":"crust", "role":"fill"},
   {"kind":"sphere", "at":[-180, 960, 0], "r":130, "tint":"crust", "role":"fill.2"},
   {"kind":"sphere", "at":[180, 960, 0], "r":130, "tint":"crust", "role":"fill.3"},
   {"kind":"sphere", "at":[540, 960, 0], "r":130, "tint":"crust", "role":"fill.4"}]},
  "table":[{"do":"show", "part":"fill", "field":"loaves", "range":[0, 1], "to":[0, 1]},
   {"do":"show", "part":"fill.2", "field":"loaves", "range":[1, 2], "to":[0, 1]},
   {"do":"show", "part":"fill.3", "field":"loaves", "range":[2, 3], "to":[0, 1]},
   {"do":"show", "part":"fill.4", "field":"loaves", "range":[3, 4], "to":[0, 1]}]},
 "text":{"card":"A bread stall: take a loaf.", "none":"No loaf left: the next is in the oven.", "full":"Your hands are full.", "food":"food"},
 "card":{"text":"card", "category":"food"}}
```
