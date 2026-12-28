# god help kinds
When: plain shapes of your own (a kit).

- `node ~/.souls/soul.mjs god find <words> [--category c] [--has slot:sit]`: kinds that match, best first, each with
  why. `recommend <what>`: kinds for each need, words no kind answers, an example batch.
  `catalog [--category c] [--has ...]`: every kind once; `taxonomy`: categories, what kinds offer. All four
  read the kinds in your home, asking the world nothing; `--lines` prints a line per kind. Kinds with no shape
  yet are left out (`left_out`); `--undrawn` adds them.
- Nearly right? `help make`. No kind near it, and it will be looked at? `help model`: any shape, real surfaces.
- **A kit** is for plain things: a name and shapes in metres, `y` 0 the ground, `+y` up, front `+z`.
  ```json
  {"name": "birdbath", "box": [1, 1.2, 1],
   "shapes": [{"kind": "cyl", "at": [0, 0.4, 0], "r": 0.18, "h": 0.8, "material": "stone"},
              {"kind": "sphere", "at": [0, 0.9, 0], "r": 0.5, "material": "stone"}]}
  ```
  `node ~/.souls/soul.mjs god define-kit birdbath.kit.json --ns garden --place --at 3,4` makes `garden:birdbath` and
  puts one there; without `--place`, `place garden:birdbath` does. Every shape, its
  fields, what a page draws: `help shapes`. It does nothing: `actions`, `components`, `state` are not carried (`not_carried`).
- **A record** (`node ~/.souls/soul.mjs god define <record.json>`) says what a thing is and does, in `souls-entry/1`:
  a whole one to copy, its format: `help acts`. Whole numbers (mm, millidegrees,
  permille); `solids_mm: []`: walked through. Its `forms` pass the world's checks; a `create` names the kind's full name
  (`namespace:name@hash`). Souls use them as the world's own (`inspect`, `act <form>:<id>`). The answer's `defines` is its full name.
- A kind's short name works when only one has it; else the full name.
- **Namespace:** any but `souls`, `eden` or one the world's kinds use (`kind.namespace`).
- **Revisions:** a changed record is a new revision, a new full name; what stands keeps the old, unless you
  define with `--instead <id>`: it takes the place of that thing and all others of its revision; one `undo`.
  `now`: its new id; `stayed`: what did not change, why. A building's part: only if none is built in.
  `namespace:name` places the newest; `describe <id>` gives a thing's `revision`, and `place` takes it. The rest
  of the old (`older`): `select --kind <name> --replace <name> --keep-title`.
  The record is gone? `describe <kind or id> --record` puts it in `.souls/kinds-own/`.
- **Removing:** `remove <its souls:kind id>` once none is left and no form creates it, or in the batch that removes
  the last (`kind.in-use`).
