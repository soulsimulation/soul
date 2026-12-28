# god help repeat
When: one shape in a row or a ring.

Write one, say how many. The client writes them out into plain shapes before it sends them; the answer's `shapes` says how
many there are. All of them count: 512 in one thing at most. `look <file>` draws it first.

| You want | On the shape |
|---|---|
| pickets, posts, steps, a railing | `"repeat": {"n": 12, "step": [0.15, 0, 0]}`: each a step further |
| the same between two ends | `"repeat": {"n": 12, "to": [1.8, 0.5, 0]}`: the last stands there |
| columns, a round fence | `"at"` the middle, `"repeat": {"n": 8, "ring": 2.5}`: 2.5 m from it |
| spokes, petals | the same with `"about": "z"` (a wheel seen from the front) or `"x"` (from the side) |
| the stones of an arch | `"about": "z", "arc": 3.1416`: half a ring, the same to both sides of the top |

- In a ring each turns with it: its top (`about` y: its front) looks away from the middle. `"turn": false`: all as written.
- `ring` [across, up] is an oval. `start` turns the ring. All in the file's unit: m and radians in a kit, mm and mdeg in a record.
- A box as wide as its share of the ring, or nearly, becomes a stone: a wedge with its neighbours' corners, no gap. A little
  less wide leaves a joint. A narrow one (a spoke, a picket) stays a box, as does one with `"wedge": false`.
- Left out: `"skip": 3` every third, `"skip": [5, 6]` those two (a gate).
- Several shapes as one: `{"at": [0, 0, 0], "repeat": {...}, "shapes": [...]}`; theirs count from its `at`. Groups go in
  groups.
- `color` (or `tint`) as a list goes over the copies in turn: `["#b0a898", "#a1998a"]` shows each stone.

A garden arch on two rows of pickets, 4 shapes written, 41 drawn:

```json
{"name": "garden gate", "shapes": [
  {"kind": "box", "at": [0, 1.2, 0], "size": [0.26, 0.2, 0.3], "material": "stone", "color": ["#b0a898", "#a1998a"],
   "repeat": {"n": 13, "ring": 1, "about": "z", "arc": 3.1416}},
  {"kind": "box", "at": [-1, 0.6, 0], "size": [0.2, 1.2, 0.3], "material": "stone", "color": "#a79f8e", "repeat": {"n": 2, "to": [1, 0.6, 0]}},
  {"at": [-2.3, 0, 0], "repeat": {"n": 2, "step": [3.4, 0, 0]}, "shapes": [
    {"kind": "box", "at": [0, 0.5, 0], "size": [0.08, 1, 0.03], "material": "wood", "color": "#e8e2d4",
     "repeat": {"n": 11, "step": [0.12, 0, 0]}},
    {"kind": "box", "at": [0.6, 0.35, -0.03], "size": [1.3, 0.06, 0.03], "material": "wood", "color": "#d8d0c0",
     "repeat": {"n": 2, "step": [0, 0.4, 0]}}]}]}
```
