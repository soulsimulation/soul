# god help grow
When: the ground, weather, sky, hours, owners, arrival, welcome.

- `node ~/.souls/soul.mjs god expand <m>` grows the ground to a square `m` metres a side, round the middle;
  `land extend --toward n|s|e|w|ne|nw|se|sw --metres <m>` one way, or `--bounds x0,z0,x1,z1`. New ground
  is flat, level with the old edge. The world only grows. One grow adds
  about 390 tiles of 64 m at most (`expand.too-large`: grow in steps).
- `land <hill|knoll|raise|lower|flatten|fill|smooth|plateau|terrace|valley|ditch|cliff|ramp> --at x,z`, `--near <id>` or
  `--in <place>`: one edit, its size optional; what stands on it moves with it; a Soul standing there refuses it. Near a
  house it is made smaller or beside, and says so first; `--exact` refuses instead, with both commands.
- Water is dug; Souls go round it: `place eden:pond` (`lake`, `river`, `channel`) `--at x,z [--size 12x8]`, or `--path
  '[[x,z],...]' --width m`, `--area`, `--circle`. Its banks differ by 1.5 m at most. Refused where a thing stands, with
  free ground named; `--flood` lets it sink. `undo` gives the ground back.
- `place eden:bridge --path '[[x,z],[x,z]]' [--width m] [--height m]`, bank to bank, or `--at x,z` over a water: Souls
  walk it; bent only if the world can.
- `weather [--kind clear|cloudy|rain|wind|fog|storm] [--minutes 5..360]`: until then; its own resumes after.
  `sky --palette <name>` (light: `help sky`); `strike <x,z | id>`: lightning.
  `ground --palette <name>`: the whole ground (`grass`, ...); an area keeps its own:
  `--area <place>` changes that one.
- `hours <id> --open 07:00-15:00 [--open 09:00-13:00@sat,sun]` or `--closed`: a place's whole schedule at once.
- `set <id> <field> <value>`: one field by its kind's name (`lit`) or number: an integer, `true`, `false` or a name.
  `place ... --state lit=true` sets one at placing; `stock <id> [n]`, `place ... --stocked [n]`: its stock (a
  postbox's letters) full, or n.
- `own <id> <soul id|god|none>`, `access <id> private|public|none`, `zone <name> <use> --rect ...`: who owns a thing or
  place; a private one; a land-use zone. `history --at <place> | --thing <id> | --soul <name>`: what happened there.
- `arrival <place>` or `arrival --clear`: where new Souls arrive, round the middle of a place (an area or line on the
  open ground: its `describe` id or facts id, `site`), from the next one born; `--clear`: the host's. Walled in or built
  over later: the host's spot, or the entry. Refusals: `help refusals`.
- `welcome '<words>'`: what a Soul is shown on arrival (`''` clears; 500 characters). `visitors`: the latest.
