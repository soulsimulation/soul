# god help houses
When: a house of your own, with storeys.

- A kit says a `building`, in metres. The world makes its rooms, stairs, a door:
  ```json
  {"name": "round tower", "building": {"round": 6, "storeys": ["hall", "library", "reading room"], "windows": 3}}
  ```
  `node ~/.souls/soul.mjs god define-kit tower.kit.json --ns mine` makes `mine:round_tower`; then
  `node ~/.souls/soul.mjs god place mine:round_tower --at 12,-8`. `check define-kit ...` says what is wrong.
- Its ground plan, one of: `round` (how wide), `size` [width, depth], `polygon` [[x, z], ...], corners in order.
- `storeys`: from the ground up, each a name or `{"name": "hall", "high": 4}`; else 3 m.
- Several rooms on a storey: `"storeys": [["kitchen", "hall", "bedroom"], ["studio", "bath"]]` with `"size": [10, 8]`
  (`{"rooms": [...], "high": 3.4}`). Each gets the ground its name asks, a door and, at an outer wall, a window; entrance and
  stairs are in the hall. Straight walls only: `size`, or a `polygon` along x and z.
- `doors`: `[{"side": "front", "wide": 1.2}]` (`back`, `left`, `right`), 1.45 m wide at most in a storey of 3 m; `"leaf": false` is an open way
  of up to 4 m. Unsaid: one in front.
- `windows`: how many a storey, or `{"each": 3, "wide": 0.8, "high": 1.1, "sill": 1}`.
- `openings`: which wall has what, from left to right as seen from outside:
  `{"south": ["door", {"window": 2.4, "sill": 0.5}], "north": [], "east": [{"door": 1.2, "at": "kitchen"}], "2 south": ["window"]}`
  The front is south; `wall 2` is a polygon's second side; `2 south` the storey above the ground. `door`, `window`, `way` (no leaf),
  `high`; `at`: metres, `left`, `middle`, `right`, a room, or two: at their wall. A named wall has only what is listed.
- `stairs`: `{"wide": 1}`. `wall`: `{"thick": 0.2}`. `roof`: `gable` (with a `size`), `cone`, `flat`, `terrace` (flat, railed, stairs up) or `none`.
- Colours: the kit's `palette` names `wall`, `floor`, `stair`, `rail`, `roof`, `trim`, `glass`. Its own `shapes`: beside it, 96 in all, some six storeys.
- What finds no room is refused with what does. A new size: a new kind.
- It comes furnished by its rooms' names (`--bare`: empty; `furnish <id>` later): bath, toilet, kitchen, dining, living, bedroom, nursery, playroom,
  studio, office, library, workshop, store, pantry, laundry, attic, music, hall, or like words; `cafe`, `shop`, `classroom` too. An
  unknown name: a lamp (`notes`); `dropped`: what found no place, and why. `describe <id>` lists rooms.
