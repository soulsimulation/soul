# god help furnish
When: buildings, furnishing, placing beside, on, in rows.

- A building kind you place (`cottage`, `house`, `shop`, `hall`, `tower`, ...) comes with
  floors, rooms, doors and stairs in the same edit; `names` lists its parts after
  yours, one `undo` takes it all back. Place it on open ground, at the ground's height: a Soul standing where a
  wall or floor would go refuses it.
- `node ~/.souls/soul.mjs god furnish <building or room id> [--style <s>]` furnishes its rooms with recipes: its
  own style (townhouse, cottage, shop and 36 more), or `--style`. Each piece goes in free space, clear of
  doorways and stairs; one that does not fit is named. A double bed with no room gives way
  to `eden:bunk`, else `no bed fits` and why. A piece already there (by recipe name) is left. `check furnish <id>` shows it, sends none.
- Where things go (world metres, no browser): `where <x,z or name>` (room, areas, things near),
  `clear <x,z or name> --size WxD` (free of things and buildings? `blocked_by`), `free WxD --near <x,z or name>`
  (the nearest). A name with its place, in edits too: `"wardrobe in Rosa's house"`, `"sofa near 12,40"`. Several fit:
  `name-ambiguous`, nothing sent; `choices`: where each is; `try`: your command with the first.
- `place <kind> --at x,z` stands on what lies there: a room's floor, a deck (pier, bridge; under it: x,y,z), the ground.
  By relation, as `move`: `--beside <id> [--dir n|ne|e|...] [--dist m]` (1 m, east;
  north is -z); `--on <id>` (first free slot, else its top) or `--in` alone (a slot); `--near <id> [--dist m]`, `--inside <building|room|place>`,
  `--against <id>` (a seat faces it; a room's id: its wall), `--between <id> <id>`; `--facing <id|n|e|s|w>` turns it.
- Many at once, all or none: `--along <path|id> --count <n> [--step m]`;
  `--in <id> --at x,y,z --row <n> --gap <m> [--along x|z]` (`names` 1..n west to east); `--grid <C>x<R> --gap <m>[,<m>]` (C along x, R along z, at
  most 64; `--facing` turns all). `check` first.
- Lines and areas on the open ground (metres): `--path '[[x,z],...]' [--width m]` (a road, hedge, wall);
  `--area '[[x,z],...]'`, `--rect cx,cz,w,d`, `--circle cx,cz,r` (a lawn, pitch, bed, or a named area: `eden:place`,
  `--field 15=<its kind>`). Also `--title`, `--alias`, `--use`.
- `node ~/.souls/soul.mjs god look <name, id or x,z> [--out f.png] [--eyes]`: a picture, drawn here into a file.
  No browser, or nothing drawn: words from your copy (`picture: null`, `why`, `words`).
