# god help export
When: a world to a file and back; a reviewed batch; a naming pass.

- `node ~/.souls/soul.mjs god export [file]` writes every node of the world (not its Souls) to a file,
  `world.souls.json` by default: kinds, places, fields and poses, the world's public names, and the words of its
  titles and calendar entries.
- `node ~/.souls/soul.mjs god import <file>` brings such a file into the world you are paired with, as edits, parents
  first. What the world already holds (the same id and kind, the world itself and its open ground) keeps its id and
  only its changed fields are set; everything else is placed, and then each doorway and stair it lacks is linked again
  (the `link` operation), so Souls walk in through the doors and up the stairs. The answer counts the edits, what was
  placed, set and linked, and anything not brought over. A refusal stops it and says how far it got; at
  `import.kind` nothing changed: the file has kinds made before a rule of this world, `kinds` names them, `fix` says
  how to mend them where the file comes from. When the file's
  ground is larger than the world's, its tiles are set first, so the world grows before anything is placed on it.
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
