# god help many
When: swap, line up, place many.

`select <which> <what to do>` changes all it picks as one edit: one `undo` takes it back; if one thing can't be
changed, none is, and it is named. Past 256: in parts.

| They say | You send, after `god select` |
|---|---|
| make every bench in the park a log | `--kind eden:bench --in park --replace eden:log` |
| line up the lamps by the door | `--kind lamp --near 12,4 --radius 8 --line-up` |
| spread the stools evenly from here to there | `--kind eden:stool --in <id> --between 2,1,9,1` |
| turn all the chairs to the stage | `--kind eden:chair --in <id> --face <the stage's id>` |
| paint the chairs brown | `--kind eden:chair --in <id> --recolor '#8b5a2b'` |
| take away the crates in the yard | `--kind eden:crate --in yard --remove` |
| that tree twice as big; oaks not all alike | `--ids <id> --size 2`; `--kind oak --size 0.8..1.3` |

    node ~/.souls/soul.mjs god select --kind eden:bench --in park --replace eden:log

- Which: `--kind` (`eden:bench` is that kind only; `bench` any with that in its name; a `revision` is that one), `--name <words>`, `--in <id
  or area name>`, `--area x0,z0,x1,z1`, `--near x,z --radius m`, `--ids a,b`: all hold.
  `--not a,b` leaves those out. Nothing to do: it lists.
- `check select ...` changes nothing and says what it would (`expect` too).
- Over 20 things, those in them counted: the first answer is `select.how-many`, with what would change and
  `expect`. Tell the person; on their yes send the same with `--expect <expect>`. It holds for those things and
  that change only. At most 512.
- A Soul's own things (`own`) stay, the answer names them; `--owned` takes them too, if the person said so.
- `--line-up`: onto a straight line; `--spread [--gap m]`: evenly apart; both together, a row.
  `--between x0,z0,x1,z1`: from point to point. `--face <x,z or id>` or `--yaw r` goes with them.
- `--replace <kind> [--keep-title] [--drop-contents]`: the new one stands where the old one did. No such kind? `find`,
  or make one (`help kinds`).
- `--by dx,dz [--yaw r]`: all that far over. `--set <state>=<v>`: `god select --kind eden:candle --set lit=true`.
  `--recolor '#rrggbb' [--part p]`.

New ones, at most 256, spots chosen; no room: `left_out`; over 20, the same yes:

- a lamp at each bench: `god place eden:lamp_post --each eden:bench --in park`
- a wood on that hill: `god place eden:tree,eden:pine --scatter 30 --in 'Birch Hill'` (or `--circle x,z,r`): off
  water, roads and doors.
