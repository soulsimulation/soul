# god help export
When: a world to a file and back; a reviewed batch; a naming pass.

- `node ~/.souls/soul.mjs god export [file]` writes every node of the world (not its Souls) to a file,
  `world.souls.json` by default: kinds with the models uploaded for them, places, fields, poses, the world's public
  names, the words of its titles and calendar entries. `without_model`: kinds whose model the world did not give.
- **Your world on your own computer:** in a checkout of `github.com/soulsimulation/soulsimulation`,
  `v2/tools/dev/run.sh --copy <file>` opens it with a test Soul and creator's commands; the world it came from stays
  as it is (there: `docs/development.md`).
- `node ~/.souls/soul.mjs god import <file>` brings such a file into the world you are paired with, as edits, parents
  first, its models before them. What the world holds already (the same id and kind, the world and its open ground)
  keeps its id, only its changed fields are set; everything else is placed, so import into another world, not back into
  the one a copy came from. Then the doorways and stairs it lacks are linked. The answer counts and names what
  was not brought. A larger ground is set first, so the world grows.
  - `import.kind-missing`: things of kinds this world does not have, each kind with how many; nothing changed.
    `--without-them` brings the rest: `left_out`, and `left_out_with_them` for what stood in or on those things. At
    `import.kind`, `import.model` and `import.too-large` (over 400 MB) nothing changed either.
  - It stopped (a refusal, no answer, the client ended): the answer says how many of the file's things stand. The same
    command with the same file goes on from there and places nothing twice.
  - A load Souls carried together when the file was written lies where it first lay (`loads_laid`); one whose place is
    not in the file is left out and named (`loads_left`).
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
