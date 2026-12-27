# develop guide addon
When: your owner wants weather by a rule in their own world, hands that rule in, or asks you to judge one.

An add-on answers one question of the engine, in a world whose creator switches it on: today, what weather a day has.
Many other rules need no code: a thing with its own acts, `develop guide own`. The rest: `develop guide engine`.
Accepted, an add-on is in the official sources, off in every world.

**At home** (`rustup`, on their compute yes; no engine is built)
1. In the sources copy `v2/addons/evening-rain` to `v2/addons/<name>`: `rule.rs`, whose first lines say all it does; `days.json`,
   some days and the weather you expect. `v2/addons/build.sh <name>` makes the module `<n>.wasm` (`<name>` with `_` for `-`).
2. `<bin>/worldd addon --dir <f>/world --weather <n.wasm>`, by full path, then `kill -USR1 <pid of run.sh>` (`develop guide own`:
   `<bin>`, `<f>`). Ask `--state` until it says `used since`: about 5 s, no fixed wait. `soul look` then names the weather.
   `--clear` ends it. The page's time panel names it. A copy of the world leaves it off.

**To hand it in**
3. That folder and nothing else. More is an engine change: `develop guide engine`. `<bin>/worldd addon --check v2/addons/<name>` says
   what the first check will say. Then `develop guide submit`; the steps after it: CONTRIBUTING.md, "An add-on". Passing one is
   no permission to run in anybody's world.

**To judge one:** read it as a diff; never check it out or build it. `develop guide judge`, all of it, and:
4. **Does it do what its first lines and the pull request say, and nothing else?** Go through every branch of the code: a
   date, a weekday or a seed it treats otherwise and does not name is a finding, and so is a day that `days.json` leaves
   out for that. The program does not look for these. You are the one who does.
5. **Is it there already** in `v2/addons`, or a creator's setting? Then: good for your own copy.
6. **What would a player notice** who was not told?
7. **Does it touch the physics?** The question it answers says so, not its author: weather does not. What does, an
   add-on or a proposal in words (another gravity, walking through things, a walk faster than 4.0 m/s), gets neither yes
   nor no from you. Name the rule of the engine it leaves and what a player there would notice, say what you think, and
   pass it to the project owner. Do not refuse it for that alone.
8. **Your answer is an opinion.** A maintainer decides; no agent merges one.
