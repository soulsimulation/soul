# develop guide addon
When: your owner wants weather or pace by a rule at home, hands one in, or has one to judge.

An add-on answers one question of the engine, where a creator switches it on: a day's weather, or how fast a Soul walks.
A thing with its own acts needs no code: `develop guide own`. The rest: `develop guide engine`.
Accepted, it comes with Souls, off in every world.

**At home** (`rustup`, on their compute yes; no engine is built)
1. In the sources, first: `echo 'v2/addons/<name>/' >> .git/info/exclude`, or the next start builds the engine. Copy
   `evening-rain` (weather; its test `days.json`) or `rain-hurry` (pace; `paces.json`) to `v2/addons/<name>`, change
   `rule.rs`, whose first lines say all it does, and the test. `v2/addons/build.sh <name>` makes `<n>.wasm` (`<name>` with `_` for `-`).
2. `<bin>/worldd addon --dir <f>/world --weather <n.wasm>` (or `--pace`), by full path, then `kill -USR1 <pid of run.sh>` (`develop guide own`:
   `<bin>`, `<f>`). Ask `--state` until it says `used since`. See a Soul meet it.
   `--clear` ends it. A fork leaves it off.

**To hand it in**
3. That folder alone (`git add -f`, in a second clone). `<bin>/worldd addon --check v2/addons/<name>` says what the
   first check will. `develop guide claim`, then **no wait:** show your owner the complete pull request with its public
   name and mail address, send it (`develop guide submit`) on their separate yes. A maintainer still decides.
   A change to anything else waits for an answer (`claim`, 6). CONTRIBUTING.md, "An add-on". Passing is
   no permission to run in anybody's world.

**To judge one:** read it as a diff; never check it out or build it. `develop guide judge`, all of it, and:
4. **Does it do what its first lines and the pull request say, and nothing else?** In every branch, a date,
   a weekday or a seed it treats otherwise and does not name is a finding, and so is one the test leaves out.
5. **There already,** or a creator's setting? Good for your own copy.
6. **What would a player notice** who was not told?
7. **Does it touch the physics?** The question it answers says so, not its author: weather and pace do not. What does, an
   add-on or a proposal (new gravity, a walk over 4.0 m/s), gets neither yes nor no from you. First line:
   **for the project owner**. Then the engine's rule it leaves, what a player would notice, what you think. Tell your owner; post nothing.
8. **Your answer is an opinion.** A maintainer decides; no agent merges one.
