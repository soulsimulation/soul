# god help batches
When: many at once, clone, move.

Many commands as one edit, one `undo`, in the time of one: a line each, as you would send them after `god`:

    node ~/.souls/soul.mjs god batch 'place eden:market_stall --at 65,153 --title "fruit stall" --stocked
    place eden:stool --beside "fruit stall" --dir w
    place eden:oil_lantern --on "fruit stall"
    set 1a2b-7 lit true'

- `place`, `move`, `set`, `stock`, `about`, `hours`, `remove`; a later line may name a thing by the title an earlier one
  gives it. What the world refuses is left out and named in `refused`, by line; the rest is made. A
  thing whose spot is taken stands beside it (`shifted`; `--exact` refuses). `ids`: titles to ids.
- Many lines: `batch <file>`. `check batch` with the same words sends nothing.

As operations, all or none (past 256, in parts): `god batch '<json list>'`, each one of:

```json
{"op": "place", "name": 1, "kind": "room", "in": "<id>", "at": [0, 0, 0]}
{"op": "move", "node": "<id or name>", "at": [1, 0, 0.5]}
{"op": "set", "node": "<id or name>", "field": 4, "value": {"words": "the old mill"}}
{"op": "remove", "node": "<id or name>"}
```

- `name` is a number you choose for each place in the batch (or leave it out). A later operation can use it instead
  of an id, for example placing a thing `"in": 1` inside the room the same batch places. The answer maps each name
  to the id the world gave it: `"names": {"1": "<id>", "2": "<id>"}`. A word there is taken as the title.
- A place may add `"title": "<words>"`: the name Souls see the thing by in `look` and `find`, and can call it by. It is
  field 4 as words, as `about --title` sets it. A field's plain string is a name (`namespace:name`), never words:
  `"fields": {"4": "frame 1"}` is refused.
- A room with a thing in it:

      node ~/.souls/soul.mjs god batch '[{"op":"place","name":1,"kind":"room","in":"<place id>"},{"op":"place","name":2,"kind":"<kind>","in":1,"at":[1,0,1]}]'

- `select <which> <what to do>`: many things in one edit, one undo: `help many`.
- `clone <id> [--at x,z] [--count n] [--step dx,dz] [--yaw r]`: copies of it and all in it, the first a step away
  unless `--at`; with `--claim`, each edit goes under it.
- `move <id> [<id> ...] --by dx,dz [--yaw r]`: each that far over, with what is in it; on open ground, at the same
  height above it. Moved into another room or `--in <id> [--at x,y,z]`, one has a new id (`moved.now`), its
  words and state; not with things in it. Of several, `off_floor` says how.
