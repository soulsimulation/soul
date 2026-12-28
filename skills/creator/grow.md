# god help grow
When: ground, water, weather, sky, hours, owners, arrival, customs.

- `node ~/.souls/soul.mjs god expand <m>` grows the ground to a square `m` metres a side, round the middle;
  `land extend --toward n|s|e|w|ne|nw|se|sw --metres <m>` one way, or `--bounds x0,z0,x1,z1`. New ground
  is level with the old edge. The world only grows, about 390 tiles of 64 m at once (`expand.too-large`: in steps).
- `land <hill|knoll|mountain|raise|lower|flatten|fill|smooth|plateau|terrace|valley|ditch|cliff|ramp> --at x,z`,
  `--near <id>` or `--in <place>`: one edit, its size optional (or `place eden:hill --at x,z --height 5..60
  --radius 20..300`); what stands on it moves with it; a Soul on it refuses it.
- Water is dug, Souls go round: `place eden:pond` (`lake`, `river`, `channel`) `--at x,z [--size 12x8]`, or `--path
  '[[x,z],...]' --width m`, `--area`, `--circle`. Banks differ 1.5 m at most. Refused where a thing stands (free
  ground is named); `--flood` lets it sink. `undo` takes it back.
- `place eden:bridge --path '[[x,z],[x,z]]' [--width m] [--height m]`, bank to bank, or `--at x,z` over a water: Souls
  walk it; bent if the world can.
- `weather [--kind clear|cloudy|rain|wind|fog|storm] [--minutes 5..360]`: until then its own waits. Alone: what it is.
  `sky --palette <name>` (`help sky`); `strike <x,z | id>`: lightning.
  `ground --palette <name>`: the whole ground (`grass`, ...) but areas with their own: `--area <place>`.
- `hours <id> --open 07:00-15:00 [--open 09:00-13:00@sat,sun]` or `--closed`: a place's whole schedule.
- `set <id> <field> <value>`: one field by its kind's name (`lit`) or number: an integer, `true`, `false` or a name.
  `place ... --state lit=true` sets one at placing; `stock <id> [n]`, `place ... --stocked [n]`: its stock
  (letters) full, or n.
- `own <id> <soul id|god|none>`, `access <id> private|public|none`, `zone <name> <use> --rect ...`: who owns a thing or
  place; a private one; a land-use zone. `history --at <place> | --thing <id> | --soul <name>`: what happened there.
- `arrival <place>` or `arrival --clear`: where new Souls arrive, round the middle of a place (an area or line on the
  open ground: its `describe` id or facts id, `site`), from the next birth; `--clear`: the host's. Built over
  later: the host's spot, or the entry (`help refusals`).
- `customs '<words>'` (400 bytes; `--clear`; one text with the world's `about --what`): how things are done here;
  each Soul's `look` tells it, to keep or not. `welcome '<words>'` (500 characters): once, at pairing. `visitors`: who.
