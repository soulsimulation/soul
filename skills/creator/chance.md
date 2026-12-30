# god help chance
When: an outcome nobody chose: a well, dice.

`draw`, an effect of an act or a timer: one of `outcomes`, each as often as its `weight` says. In a reaction (`help by-itself`)
start a `timer` that draws. `node ~/.souls/soul.mjs god set <id> answer music` shows an outcome.
Whoever wishes is told only that it was done: they see the answer, or read it with `inspect <id>`.

```json
{"format":"souls-entry/1", "owner":"thing", "kind":"mine:well",
 "state":{"answer":{"n":28, "type":"enum", "values":["still", "glow", "music"], "default":"still", "audience":{"rule":"everyone"}},
  "wishes":{"n":29, "type":"int", "unit":"count", "min":0, "max":1000000, "default":0, "audience":{"rule":"everyone"}}},
 "geometry":{"bounds_mm":[1400, 900, 1400], "solids_mm":[[0, 0, 700, 700, 0, 0, 900]]},
 "points":{"rim":{"role":"contact", "at_mm":[0, 900, 600]}},
 "forms":{
  "wish":{"who":"anyone", "starts":"act",
   "needs":[{"need":"state", "field":"answer", "is":"still", "says":"wait"}],
   "steps":[{"step":"move", "move":"touch", "at":"rim"}],
   "effects":[{"change":"set", "field":"wishes", "by":1, "event":"wished"},
    {"change":"draw", "outcomes":[
     {"name":"nothing", "weight":5, "event":"stayed_still", "set":[{"field":"answer", "to":"still"}]},
     {"name":"a_glow", "weight":4, "event":"glowed", "set":[{"field":"answer", "to":"glow"}]},
     {"name":"music", "weight":1, "event":"sang", "set":[{"field":"answer", "to":"music"}]}]},
    {"change":"timer", "form":"calms", "after_us":8000000, "event":"will_calm"}]},
  "calms":{"who":"world", "starts":"timer", "needs":[], "steps":[],
   "effects":[{"change":"set", "field":"answer", "to":"still", "event":"calmed"}]}},
 "looks":{"shape":{"palette":{"stone":"#8b8578", "water":"#4fb7c9"}, "shapes":[
   {"kind":"lathe", "at":[0, 0, 0], "profile":[[520, 0], [700, 0], [700, 900], [520, 900], [520, 0]], "tint":"stone", "material":"stone"},
   {"kind":"cyl", "at":[0, 600, 0], "r":520, "h":40, "tint":"water", "role":"light", "glow":1000}]},
  "table":[{"do":"glow", "part":"light", "field":"answer", "at":{"still":50, "glow":1000, "music":600}, "over_us":600000},
   {"do":"sound", "sound":"chime", "field":"answer", "at":{"still":0, "glow":0, "music":800}, "reach_mm":12000}]},
 "text":{"card":"A wishing well: lay a hand on its rim and wish.", "wait":"It is still answering somebody.", "art":"art"},
 "card":{"text":"card", "category":"art"}}
```
