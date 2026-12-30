# god help make
When: a kind in another size or colour.

- `node ~/.souls/soul.mjs god describe <kind>` before you place or change one: `size_m`, `parts` with their colours,
  how many Souls it seats, what it holds, `top_m` (how high its top is), what its `state` takes, what Souls do with it.
- Another colour is enough? `recolor <id> '#rrggbb' [--part <part>]`: no kind needed.
- `node ~/.souls/soul.mjs god make --name mine:long_bench --like eden:bench --width 3 --seats 4 --place --at 2,3` makes a
  kind of your own from one that exists and places it. Souls use it as they use the first.
  - `--like <kind or id>`: a thing's id brings its colours too.
  - `--width`, `--height`, `--depth`: metres. Legs and boards keep their thickness; one left out stays.
  - `--seats <n>`: that many places in its row (a bench, a sofa), if they fit.
  - `--colour '#2f6fb5'`: the whole; `--colour wood=#2f6fb5`: a part, as often as you need.
  - `--without <part>`: leaves it out. `--with eden:oil_lantern@0,0.75,0[,90]`: adds how another kind looks, at x,y,z from its
    middle, turned by degrees. It is only a look: that lantern does not light by itself.
  - `--card '<what it is>'`, `--alias '<other name>'`: how Souls find it. Give both.
  - `--place --at x,z` or `--place --near <id>`; or `--instead <id>`: where that thing stands, which goes, in one edit.
- The answer: `like` (what it began from), `size_m`, `parts`, `seats`, `left_out` (what only the first can do). Look at it once: `look <id>`.
- Not sure yet? `check make ...` says the size and parts, or what the world would refuse, and makes nothing. What carries
  people (a balloon, a carousel), drives or has storeys is placed as the library has it.
- Things that belong together (a table and its chairs) are things of their own: a `batch`, or a `scene`.
