# god help shuts
When: a portcullis, a lid, a drawbridge.

`while`: walk boxes (`[x, z, half wide, half deep, turn, from y, to y]`) or `floors` there only in one state. What always
stands is beside it, `[]` for nothing. Draw the same move in `table`. Not with `doorway` (`help gates`).

```json
{"format": "souls-entry/1", "owner": "thing", "kind": "mine:portcullis",
 "state": {"shut": {"n": 28, "type": "bool", "default": false, "audience": {"rule": "everyone"}}},
 "points": {"by_winch": {"role": "stand", "at_mm": [700, 0, -1400], "yaw_mdeg": 90000},
  "winch": {"role": "contact", "at_mm": [1300, 1000, -1400]}},
 "geometry": {"bounds_mm": [4000, 5200, 3000],
  "solids_mm": [[-1800, 0, 200, 200, 0, 0, 3000], [1800, 0, 200, 200, 0, 0, 3000]],
  "while": [{"field": "shut", "is": ["true"], "solids_mm": [[0, 0, 1600, 60, 0, 0, 2600]]}]},
 "forms": {
  "lower": {"who": "anyone", "starts": "act", "needs": [{"need": "state", "field": "shut", "is": false}],
   "steps": [{"step": "walk_to", "point": "by_winch"}, {"step": "move", "move": "press", "at": "winch"}],
   "effects": [{"change": "set", "field": "shut", "to": true, "event": "lowered"}]},
  "raise": {"who": "anyone", "starts": "act", "needs": [{"need": "state", "field": "shut", "is": true}],
   "steps": [{"step": "walk_to", "point": "by_winch"}, {"step": "move", "move": "press", "at": "winch"}],
   "effects": [{"change": "set", "field": "shut", "to": false, "event": "raised"}]}},
 "looks": {"shape": {"palette": {"stone": "#8b8578", "iron": "#3d3f42"}, "shapes": [
   {"kind": "box", "at": [-1800, 1500, 0], "size": [400, 3000, 400], "tint": "stone"},
   {"kind": "box", "at": [1800, 1500, 0], "size": [400, 3000, 400], "tint": "stone"},
   {"kind": "box", "at": [0, 1300, 0], "size": [3200, 2600, 120], "tint": "iron", "role": "slide"}]},
  "table": [{"do": "slide", "part": "slide", "axis": "y", "field": "shut", "at": {"true": 0, "false": 2600}, "over_us": 1500000}]},
 "text": {"card": "A castle's gate: raise it or lower it at the winch.", "gate": "gate"},
 "card": {"text": "card", "category": "gate"}}
```

- Its winch is at the back: turn that side inwards (`--yaw`), or anybody outside raises it. `walk_to` it first, as here.
- It shuts only when each Soul inside can open it again, never on one under it. Nobody inside: `set <id> shut false`.
