# god help builds-and-helpers
When: steps, held edits.

- `build start <name> --steps a,b,c [--brief '<words>']`: a build session on its first step; until `build done`, each
  edit carries its name and step. One at a time. `build step <step>`: the next; `build show [<name>]`: each step done,
  open or waiting, edits sent and refused; `build done [<name>]` closes it.
- Without a session: `<edit verb> ... --build <name> --step <name>`. `undo --build <name>` undoes the build while its
  steps are the newest edits, the page's too (`on_top`: a newer one); `build rewind <build> --to <step>
  [--dry]` undoes its edits after that (`--dry`: list). `undo 3` takes back your last three, not
  your owner's; `redo 3` brings them back; `check undo ...` tells what would go. `check` tries `adopt`, `own`, `event` and `import` too.
- `build claim <part> --area x0,z0,x1,z1 --helper [--ttl <minutes>]`: a claim, and a helper seat in your
  home named `--creator c_<id>`: edits inside only until it lapses (120 min); guards mistakes only. No `import`.
- The creator of several worlds adds `--world <key>` to a command.
- How parts rest: a part that stands only seated or held (a rack frame), placed loose, lies flat, front up, its top
  along the parent's +x (`--facing` or a yaw turns it); a beam, a 2x4, a sheet lie as drawn. A frame stands in a
  stand's or a bay's slot. Rows and 2x2 grids that clear: 2.4 m frames `--along z --gap 1.6` or
  `--grid 2x2 --gap 2.8,1.6` (2.44 by 1.22 m), 12 ft frames `--along z --gap 1.6` or `--gap 4,1.6` (3.66 by 1.22 m), beams `--gap 0.5`
  or `--gap 0.5,3.1` (0.05 by 2.74 m), 2x4s `--along z --gap 0.3` or `--gap 2.2,0.3` (1.83 by 0.04 m), sheets
  `--along z --gap 1.5` or `--gap 2.2,1.5` (1.83 by 1.22 m); side by side, never stacked.
- A house on a slope: `place`, `move`, `clone`, `batch`, `scene place` put level ground under it and before its doors in the same
  edit (at most 1.5 m cut or raised, never under a road, water or a thing); `land` in the answer says how much, or what is
  in the way (then `no_way_in` has the nearest good place). One `undo` takes back both. `--keep-land` leaves the land.
- A Soul in the way: `place`, `move`, `remove`, `batch`, `land`, `expand`, `furnish`, `select`, `define` ... `--when-clear
  [--within <min>]` holds the edit until it moves (10 min, at most 60); answers `held` and who. `held`: what is held; `held cancel <n>`
  drops one; `held --done`: what went or was dropped, with its answer.
