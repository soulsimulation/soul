# god help scenes
When: working places in one verb, saving your own, day at night, events.

- `node ~/.souls/soul.mjs god scene list`: working places (a cafe, a market stall, a town square) with footprints.
- `node ~/.souls/soul.mjs god scene place <name> --at x,z` or `--in <room or named place>` [`--yaw r`] puts one down,
  stocked: one `undo` takes it back, a furnished one (`cottage`) as many as its answer's `undo` says.
  On a slope each thing stands on the ground under it. Refused, nothing sent: `scene.no-room` and `scene.uneven` (`nearest` is an `--at` that would do), `scene.kind-missing`.
- `node ~/.souls/soul.mjs god scene place <name> --along <path id or '[[x,z],...]'> --count n [--side left|right|both]`:
  a street. n copies spread along the path, each facing it (`both`: n a side), in one call. Over 256 operations it
  goes as several edits, all checked first; the answer says how many (one `undo` each). A refusal names the `copy`.
  Streets: `market-stall`, `park-corner`, `picnic-lawn`; `town-square` stands alone.
- To build: `rack-bay` (a plan and its 13 parts, loose), `timber-shade` (a plan and 5). On flat, open
  ground: more than 2 cm uneven is refused `scene.uneven`. Place these scenes, not the plan's kind alone, which
  brings no parts.
- `node ~/.souls/soul.mjs god scene save <name> --around <id> [<id> ...] --what '<one line>'` saves those things, with
  what is on them, as your scene; `scene place` and `scene list` read yours first. `recommend` names a scene that fits.
- Too dark? `node ~/.souls/soul.mjs god time 14:00`: everybody who watches sees sky and light of 2 PM (`time 18:30`: a
  sunset); `time live`: the world's own hour. World time goes on. No palette lights the night (`help mood`).
- `node ~/.souls/soul.mjs god event <room or ground id> '<words>' --when HH:MM [--for <minutes>] [--at x,y,z]`: an
  event on the world's calendar there, by its notice board, for everyone; `whatson` lists it. HH:MM: its next, world
  time. With `--place <thing id>` it is tied to that thing (a party's table): when its time ends, the world ends what
  is held there, and its guests stand and are told why. A thing only: tied to a room or the ground, it ends nothing.
  `event <thing id> ...` for a thing a Soul joins (a table with seats, a dance floor) is the same as `--place` it.
- `node ~/.souls/soul.mjs god announce <id> '<words>'`, or `place ... --announce '<words>'`: the same at the thing,
  from now (`--for` too); with `place`, one edit.
