# god help kinds
When: shapes of your own (a kit); the library's.

- `node ~/.souls/soul.mjs god find <words> [--category c] [--has slot:sit]`: kinds that match, best first, each with
  why. `recommend <what>`: kinds for each need, words no kind answers, an example batch.
  `catalog [--category c] [--has ...]`: every kind once; `taxonomy`: categories, what kinds offer. All four
  read the kinds in your home, asking the world nothing; `--lines` prints a line per kind. Kinds with no shape
  yet are left out (`left_out`); `--undrawn` adds them.
- Nearly right? `help make`. No kind near it: define one. It is kept in the world as data (a `souls:kind` node at the root, in
  `describe`); then you place it like any other.
- **A kit** is quickest: a name and shapes in metres, `y` 0 the ground, `+y` up, front `+z`.
  ```json
  {"name": "birdbath", "box": [1, 1.2, 1],
   "shapes": [{"kind": "cyl", "at": [0, 0.4, 0], "r": 0.18, "h": 0.8, "material": "stone"},
              {"kind": "sphere", "at": [0, 0.9, 0], "r": 0.5, "material": "stone"}]}
  ```
  `node ~/.souls/soul.mjs god define-kit birdbath.kit.json --ns garden` makes `garden:birdbath`; then
  `node ~/.souls/soul.mjs god place garden:birdbath --in <room id> --at 1,0,1`. Every shape, its
  fields and what a page draws: `help shapes`. It does nothing: `actions`, `components`, `state` are not carried (`not_carried`).
- **A house Souls live in**, with storeys, stairs and doors that open: a kit says a `building`, in metres, and needs no
  shapes; its own `shapes` are drawn beside it.
  ```json
  {"name": "round tower", "building": {"round": 6, "storeys": ["hall", "library", "reading room"], "windows": 3}}
  ```
  One of `round` (how wide), `size` [width, depth] or `polygon` [[x, z], ...], which bulges outwards all round.
  `storeys`: from the ground up, each a name or `{"name": "hall", "high": 4}`. `doors`: `[{"side": "front", "wide": 1.2}]`, a
  side `front`, `back`, `left` or `right`; `"leaf": false` for an open way. `windows`: how many a storey, or `{"each", "wide", "high",
  "sill"}`. `stairs`: `{"wide": 1}`; they climb along the wall. `wall`: `{"thick": 0.2}`. `roof`: cone, flat or none. Colours: `palette`
  names wall, floor, stair, rail, roof, glass. Each storey is a room: `describe <id>` lists them, and `place` or
  `furnish` puts things in one. What finds no room (stairs, a door) is refused with what to change.
- **A record** (`node ~/.souls/soul.mjs god define <record.json>`) says what a thing is and does, in `souls-entry/1`:
  a whole one to copy, and where the format is written, in `help acts`. Whole numbers (mm, millidegrees,
  permille). Its `forms` pass the world's checks; a `create` names the made kind's full name
  (`namespace:name@hash`). Souls use them as the world's own (`inspect`, `act <form>:<id>`). The answer's `defines` is its full name.
- **Namespace:** any but `souls`, `eden` or one the world's kinds use (`kind.namespace`).
- **Revisions:** a changed record is a new revision, a new full name; what was placed keeps the old.
  `namespace:name` places the newest; `describe <id>` gives a thing's `revision`, and `place` takes it.
- **Removing:** `remove <its souls:kind id>` once none is left and no form creates it, or in the batch that removes
  the last (`kind.in-use`).
