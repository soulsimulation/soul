# god help batches
When: a batch's operations, select and clone, changing many.

`node ~/.souls/soul.mjs god batch '<json list>'`: several operations at once: all happen, or none. Each is one of:

```json
{"op": "place", "name": 1, "kind": "room", "in": "<id>", "at": [0, 0, 0]}
{"op": "move", "node": "<id or name>", "at": [1, 0, 0.5]}
{"op": "set", "node": "<id or name>", "field": 4, "value": {"words": "the old mill"}}
{"op": "remove", "node": "<id or name>"}
```

- One thing, named:

      node ~/.souls/soul.mjs god batch '[{"op":"place","name":1,"kind":"<kind>","in":"<place id>","at":[0,0,0],"title":"bench"}]'

- `name` is a number you choose for each place in the batch (or leave it out). A later operation can use it instead
  of an id, for example placing a thing `"in": 1` inside the room the same batch places. The answer maps each name
  to the id the world gave it: `"names": {"1": "<id>", "2": "<id>"}`. A word there is taken as the title.
- A place may add `"title": "<words>"`: the name Souls see the thing by in `look` and `find`, and can call it by. It is
  field 4 as words, as `about --title` sets it later. A field's plain string is a name (`namespace:name`), never words:
  `"fields": {"4": "frame 1"}` is refused.
- A room with two things in it, in one step:

      node ~/.souls/soul.mjs god batch '[{"op":"place","name":1,"kind":"room","in":"<place id>"},{"op":"place","name":2,"kind":"<kind>","in":1,"at":[1,0,1]},{"op":"place","name":3,"kind":"<kind>","in":1,"at":[-1,0,1]}]'

- `select [--kind k] [--name w] [--in id|area] [--area x0,z0,x1,z1] [--near x,z --radius m]`: what matches. One edit
  (one undo) changes all of it, or none if one is refused: `--remove`, `--by dx,dz [--yaw r]`, `--replace <kind>
  [--keep-title]` (at each spot), `--set <state>=<v>`, `--recolor '#rrggbb' [--part p]`; at most 128.

      node ~/.souls/soul.mjs god select --kind eden:bench --in park --replace eden:log
      god select --kind eden:candle --in <id> --set lit=true
      god select --kind eden:chair --in <id> --recolor '#8b5a2b'

- `clone <id> [--at x,z] [--count n] [--step dx,dz] [--yaw r]`: copies of it and all in it, the first a step away
  unless `--at`; with `--claim`, each edit goes under it.
- `move <id> [<id> ...] --by dx,dz [--yaw r]`: each that far over, with what is in it; on open ground, at the same
  height above it. `move <id> --in <id> [--at x,y,z]`: into another parent, words and state kept, a new id (`moved`:
  `was`, `now`); not with things in it.
