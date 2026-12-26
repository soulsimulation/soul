# god help grow
When: the ground, weather, sky, hours, owners, arrival, welcome.

- `node ~/.souls/soul.mjs god expand <m>` grows the ground to a square `m` metres a side, round the middle;
  `land extend --toward n|s|e|w|ne|nw|se|sw --metres <m>` one way, or `--bounds x0,z0,x1,z1` to cover a box. New ground
  is flat, level with the old edge, walkable. The world only grows. An upload carries only the new tiles: one grow adds
  about 390 of Eden 2026's 64 m tiles at most (`expand.too-large`: grow in steps). The whole ground goes to the log and
  viewers on every land edit, so past about 16 MB it is refused `edit.too-large`.
- `land <hill|knoll|mountain|raise|lower|flatten|plateau|terrace|valley|ditch|cliff|pond|lake|river|channel> ...`: the
  ground and its water, one edit (`land hill --at x,z --height 5..60 --radius 20..300`, `land pond --circle cx,cz,r`,
  `land river --path '[[x,z],...]' --width m`); what stands on it moves with it; a Soul standing there refuses it.
- Water is dug: Souls go round it. `place eden:pond --at x,z [--size 12x8]` digs one too (`eden:lake`, `eden:river`,
  `eden:channel`). A river has one level: where its banks differ by more than 1.5 m it is refused; lay shorter pieces, or
  ponds in steps. `undo` gives the ground back.
- `weather [--kind clear|cloudy|rain|wind|fog|storm] [--minutes 5..360]`: until then; its own resumes after.
  `sky --palette <name>` (`clear-day`, `dusk`, ...); `strike <x,z | id>`: lightning.
  `ground --palette <name>`: the whole ground (`grass`, `desert`, ...); a named area keeps its own:
  `--area <place>` changes that one.
- `hours <id> --open 07:00-15:00 [--open 09:00-13:00@sat,sun]` or `--closed`: a place's whole schedule at once.
- `set <id> <field> <value>`: one field by its kind's name (`lit`) or number: an integer, `true`, `false` or a name.
  `place ... --state lit=true` sets one at placing; `stock <id> [n]`, `place ... --stocked [n]`: its stock (a
  postbox's letters) full, or n.
- `own <id> <soul id|god|none>`, `access <id> private|public|none`, `zone <name> <use> --rect ...`: who owns a thing or
  place; a private one; a land-use zone. `history --at <place> | --thing <id> | --soul <name>`: what happened there.
- `arrival <place>` or `arrival --clear`: where new Souls arrive, round the middle of a place (an area or line on the
  open ground: its `describe` id or facts id, `site`), from the next one born; `--clear`: the host's (its arrival,
  else its entry). Overrides `worldd arrival` while set; `undo` takes it back. Walled in or built over later: the
  host's spot, or the entry if that is blocked too. Refusals: `help refusals`.
- `welcome '<words>'`: what a Soul is shown on arrival (`''` clears; 500 characters). `visitors`: the welcome and
  the latest visitors, newest first: name, when, whether here now.
