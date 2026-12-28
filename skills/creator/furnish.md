# god help furnish
When: buildings, roads, placing beside, on, in rows.

- A building kind you place (`cottage`, `house`, `shop`, `hall`, `tower`, ...) comes with
  floors, rooms, doors and stairs in the same edit; `names` lists its parts after
  yours, one `undo` takes it all back. On open ground, at its height: a Soul where a
  wall or floor would go refuses it. Its rooms get furniture (`--bare`: none). `no_way_in`: uneven ground, use `fix`.
- `node ~/.souls/soul.mjs god furnish <building or room id> [--style <s>]` furnishes its rooms with recipes: its
  own style (one of 39), or `--style`. Each piece goes in free space, clear of
  doorways and stairs; one that does not fit is named. A double bed with no room gives way
  to `eden:bunk`, else `no bed fits` and why. What is there stays. `check furnish <id>` sends none.
- Where things go (metres, no browser): `where <x,z or name>` (room, areas, things near),
  `clear <x,z or name> --size WxD` (`blocked_by`), `free WxD --near <x,z or name>`
  (the nearest, its ground in words; `--most 5 --within 200`: several, off paths). A name with its place, edits too: `"wardrobe in Rosa's house"`, `"sofa near 12,40"`. Several fit:
  `name-ambiguous`, nothing sent; `choices`; `try`: your command with the first.
- `place <kind> --at x,z` stands on what lies there: a room's floor, a deck (pier, bridge; under it: x,y,z), the ground.
  By relation, as `move`: `--beside <id> [--dir n|ne|e|...] [--dist m]` (east; 1 m or clear of it;
  north is -z); `--on <id>` (first free slot, else its top) or `--in` alone (a slot); `--near <id> [--dist m]`, `--inside <building|room|place>`,
  `--against <id>` (a seat faces it; a room's id: its wall), `--between <id> <id>`; `--facing <id|n|e|s|w>` turns it.
- Many at once, all or none: `--along <path|id> --count <n> [--step m]`;
  `--in <id> --at x,y,z --row <n> --gap <m> [--along x|z]` (`names` west to east); `--grid <C>x<R> --gap <m>[,<m>]` (C along x, R along z, at
  most 64; `--facing` turns all). `check` first.
- Lines and areas on the open ground (metres): `--path '[[x,z],...]' [--width m]` (a road, hedge, wall);
  `--area '[[x,z],...]'`, `--rect cx,cz,w,d`, `--circle cx,cz,r` (a lawn, pitch, bed, or a named area: `eden:place`,
  `--field 15=<its kind>`). Also `--title`, `--alias`, `--use`.
- `node ~/.souls/soul.mjs god look`: all you just made, all sides; `god look <name, id or x,z[,wide]>
  [--from north] [--out f.png] [--now|--hour 21:00]`. By daylight; open the files.
- `look <name, id or x,z> --eyes`: as a person near it sees it, 1.6 m over the floor, indoors too; `--from x,z`: from right there.
