# god help gates
When: a gate that keeps people out.

`node ~/.souls/soul.mjs god define gate.json --place --at 3,4`; then `god own <id> <Soul>` (its id or its body's). The wall
is yours: `eden:garden_wall`, 3 m long; leave 2 m for the gate, overlap nothing. `doorway` is the
`bool` that says it is open. Locked, whoever may `unlock` it just walks in; others read `says`. Unlocked, all come in till
`lock` (or `god set <id> locked true`). Out, it opens for all.

```json
{"format":"souls-entry/1","owner":"thing","kind":"mine:gate",
 "state":{"open":{"n":28,"type":"bool","default":false,"audience":{"rule":"everyone"}},
 "locked":{"n":29,"type":"bool","default":true,"audience":{"rule":"everyone"}}},
 "links":{"owner":{"n":1,"from":"soul","most":1,"audience":{"rule":"everyone"}}},
 "geometry":{"bounds_mm":[2000,1800,200],"doorway":"open"},
 "points":{"latch":{"role":"contact","at_mm":[700,1000,60]}},
 "forms":{
 "open":{"who":"anyone","starts":"act",
 "needs":[{"need":"state","field":"open","is":false},{"need":"state","field":"locked","is":false,"says":"shut"}],
 "steps":[{"step":"move","move":"press","at":"latch"}],"effects":[{"change":"set","field":"open","to":true,"event":"opened"}]},
 "close":{"who":"anyone","starts":"act","needs":[{"need":"state","field":"open","is":true}],
 "steps":[{"step":"move","move":"press","at":"latch"}],"effects":[{"change":"set","field":"open","to":false,"event":"closed"}]},
 "unlock":{"who":{"link":"owner"},"starts":"act","needs":[{"need":"state","field":"locked","is":true}],
 "steps":[{"step":"move","move":"press","at":"latch"}],"effects":[{"change":"set","field":"locked","to":false,"event":"was_unlocked"}]},
 "lock":{"who":{"link":"owner"},"starts":"act","needs":[{"need":"state","field":"locked","is":false}],
 "steps":[{"step":"move","move":"press","at":"latch"}],"effects":[{"change":"set","field":"locked","to":true,"event":"was_locked"}]}},
 "looks":{"shape":{"palette":{"iron":"#3d3f42"},"shapes":[
 {"kind":"box","at":[-950,900,0],"size":[100,1800,100],"tint":"iron"},
 {"kind":"box","at":[950,900,0],"size":[100,1800,100],"tint":"iron"},
 {"kind":"box","at":[0,850,0],"size":[1780,1500,40],"tint":"iron","role":"door","pivot":[-890,850,0]}]},
 "table":[{"do":"rotate","part":"door","axis":"y","field":"open","at":{"true":-90000,"false":0},"over_us":900000}]},
 "text":{"card":"An iron gate: locked, for its owner alone.","shut":"Locked: only its owner has the key.","gate":"gate"},
 "card":{"text":"card","category":"gate"}}
```
