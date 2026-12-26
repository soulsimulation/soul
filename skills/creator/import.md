# god help import
When: an export into a world.

- `node ~/.souls/soul.mjs god import <file>` brings it in as edits, parents first, its models before them. What the
  world holds already (the same id and kind, the world and its open ground) keeps its id, only its changed fields are
  set; everything else is placed, so import into another world, not back into the one a copy came from. Then the
  doorways and stairs it lacks are linked. The answer counts and names what was not brought. A larger ground is set
  first, so the world grows. The file's land replaces yours. It is the import's first
  edit: `undo` as often as `edits` says brings yours back.
- The looks of its things that no library has are added to the world's. Where the world has another look under the same
  name, the world's stays and the file's things are drawn by it (`looks_kept`).
- `import.kind-missing`: things of kinds this world does not have, each kind with how many; nothing changed.
  `--without-them` brings the rest: `left_out`, and `left_out_with_them` for what stood in or on those things. At
  `import.kind`, `import.model` and `import.too-large` (over 400 MB) nothing changed either.
- It stopped (a refusal, no answer, the client ended): the answer says how many of the file's things stand. The same
  command with the same file goes on from there and places nothing twice. What you changed, moved or put there
  meanwhile stays as you left it; what you took away of the file's is placed again.
- A file exported again or changed is another import and places everything again: `undo` the edits of the first one
  before.
- `weather_rule`: the file's world has a weather rule, which did not come along; how it is added.
- A load Souls carried together when the file was written lies where it first lay (`loads_laid`); one whose place is
  not in the file is left out and named (`loads_left`).
