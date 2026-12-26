# god help export
When: a world to a file; a reviewed batch; a naming pass.

- `node ~/.souls/soul.mjs god export [file]` writes every node of the world (not its Souls) to a file,
  `world.souls.json` by default: kinds with the models uploaded for them, places, fields, poses, the world's public
  names, the words of its titles and calendar entries. `without_model`: kinds whose model the world did not give.
  `weather_rule`: this world's weather comes from a rule of its creator, which no file holds, and how a copy gets it.
- **Your world on your own computer:** in a checkout of `github.com/soulsimulation/soulsimulation`,
  `v2/tools/dev/run.sh --copy <file>` opens it with a test Soul and creator's commands; the world it came from stays
  as it is (there: `docs/development.md`).
- `help import`: such a file into the world you are paired with.
- `node ~/.souls/soul.mjs god apply-batch <file> [--dry-run]` applies a reviewed `souls-named-batch/1` file naming
  things by template name (`<thing>` or `<building>/<thing>`). A name matching nothing or several, or a thing moved
  since, is skipped, never guessed; the rest go as checked edits, a line per op, then the counts. `--dry-run` first;
  a second run sends nothing. A ground without its tiles takes them from `--terrain <file>`.

## A naming pass

1. `node ~/.souls/soul.mjs god names todo [--in <building>] [--limit n]`: what lacks names, most useful first.
2. `node ~/.souls/soul.mjs god names todo --in <building> --json --out pass.json`: an `about` op a row; fill in
   `title`, `aliases`, `uses` (`help names`); `"merge": true` adds to a node's own.
3. `node ~/.souls/soul.mjs god names check pass.json`, `node ~/.souls/soul.mjs god apply-batch pass.json --dry-run`, then
   for real. An op finds its node by `id`, else its `kind` within 5 cm of `at`.
4. `node ~/.souls/soul.mjs god search <words>`: what a Soul's `find` finds for them, each with its `path`, read from
   your copy; `node ~/.souls/soul.mjs god who`: the Souls, where each is and what it is on or holds.
