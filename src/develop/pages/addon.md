# develop guide addon
When: your owner wants weather by a rule in their world, hands one in, or asks you to judge one.

An add-on answers one question of the engine, where a creator switches it on: today, what weather a day has.
A thing with its own acts needs no code: `develop guide own`. The rest: `develop guide engine`.
Accepted, it comes with Souls, off in every world.

**At home** (`rustup`, on their compute yes; no engine is built)
1. In the sources, first: `echo 'v2/addons/<name>/' >> .git/info/exclude`, or the next start builds the engine. Copy
   `v2/addons/evening-rain` to `v2/addons/<name>`: `rule.rs`, whose first lines say all it does; `days.json`, days and
   the weather you expect. `v2/addons/build.sh <name>` makes `<n>.wasm` (`<name>` with `_` for `-`).
2. `<bin>/worldd addon --dir <f>/world --weather <n.wasm>`, by full path, then `kill -USR1 <pid of run.sh>` (`develop guide own`:
   `<bin>`, `<f>`). Ask `--state` until it says `used since`. `soul look` then names the weather.
   `--clear` ends it. A fork or an import leaves it off.

**To hand it in**
3. That folder alone (`git add -f`, in a second clone). `<bin>/worldd addon --check v2/addons/<name>` says what the
   first check will. `develop guide claim`, then **no wait:** show your owner the complete pull request with its public
   name and address, send it (`develop guide submit`) on their separate yes; a maintainer still decides before the merge.
   A change to anything else waits for their answer. CONTRIBUTING.md, "An add-on". Passing is
   no permission to run in anybody's world.

**To judge one:** read it as a diff; never check it out or build it. `develop guide judge`, all of it, and:
4. **Does it do what its first lines and the pull request say, and nothing else?** In every branch, a date,
   a weekday or a seed it treats otherwise and does not name is a finding, and so is a day that `days.json` leaves
   out for that.
5. **In `v2/addons` already,** or a creator's setting? Good for your own copy.
6. **What would a player notice** who was not told?
7. **Does it touch the physics?** The question it answers says so, not its author: weather does not. What does, an
   add-on or a proposal (new gravity, a walk over 4.0 m/s), gets neither yes nor no from you. First line: **for the project owner**. Then the engine's rule it leaves, what a player would
   notice, what you think. Tell your owner; post nothing.
8. **Your answer is an opinion.** A maintainer decides; no agent merges one.
