# god help many
When: swap, line up, place many, storm, crooked, each another colour.

`select <which> <what to do>` changes everything it picks as one edit: one `undo` takes all of it back, and if one
thing can't be changed, none is, and the answer names it (`thing`, `detail`).

| They say | You send, after `god select` |
|---|---|
| make every bench in the park a log | `--kind eden:bench --in park --replace eden:log` |
| line up the lamps by the door | `--kind lamp --near 12,4 --radius 8 --line-up` |
| spread the stools evenly from here to there | `--kind eden:stool --in <id> --between 2,1,9,1` |
| turn all the chairs to the stage | `--kind eden:chair --in <id> --face <the stage's id>` |
| paint the chairs brown | `--kind eden:chair --in <id> --recolor '#8b5a2b'` |
| the street after a storm | `--in 'Old Street' --lean 12 --fall 0.15 --shift 0.4 --shade 0.6..0.9 --toward 1,0` |
| every house in another pastel | `--kind house --colors '#f4c2c2,#c2e0f4,#fdf1b8'` |
| take away the crates in the yard | `--kind eden:crate --in yard --remove` |

    node ~/.souls/soul.mjs god select --kind eden:bench --in park --replace eden:log

- Which: `--kind` (`eden:bench` is that kind only; `bench` any kind with that in its name), `--name <words>`, `--in <id
  or area name>`, `--area x0,z0,x1,z1`, `--near x,z --radius m`, `--ids a,b`; together, all of them hold.
  `--not a,b` leaves those out. With nothing to do, it lists.
- `check select ...` with the same words changes nothing, and says what it would (`expect` too).
- Over 20 things, those in them counted: the first answer is `select.how-many`, with what would change and
  `expect`. Tell the person; on their yes send the same words with `--expect <expect>`. It holds for those things and
  that change only. At most 128.
- A Soul's own things (`own`) stay, and the answer names them; `--owned` takes them too, when the person
  said so.
- `--line-up`: onto the straight line that fits them; `--spread [--gap m]`: evenly apart; both together, a row.
  `--between x0,z0,x1,z1`: a row from one point to the other. `--face <x,z or id>` or `--yaw r` goes with them.
- `--replace <kind> [--keep-title] [--drop-contents]`: the new one stands where the old one did. No such kind? `find`,
  or make one (`help kinds`).
- `--by dx,dz [--yaw r]`: all of them that far over. `--set <state>=<v>`: `god select --kind eden:candle --set lit=true`.
  `--recolor '#rrggbb' [--part p]`.

Each a little differently, in one edit (they go together):

- `--lean <degrees>`: out of the upright, `0` straight again; `--fall <0..1>`: that part of them lies on the ground;
  `--toward dx,dz`: about that way, as in a wind. `--turn <degrees>`, `--shift <metres>`: out of line.
- `--colors '#..,#..' [--part p]`: each one of these. `--shade 0.6..1`: darker.
- "A bit less": `undo`, then the same words with the answer's `seed` and smaller numbers; another `--seed`: another
  picture. `varied` counts what changed and what was not moved: buildings, doors, stairs, what holds other things or
  is in use. Loose litter is `--scatter`, below; rain and a dark sky are `help grow`.

New ones, at most 64, each spot chosen; over 20, the same yes first:

- a lamp at each bench: `god place eden:lamp_post --each eden:bench --in park`
- a wood on that hill: `god place eden:tree,eden:pine --scatter 30 --in 'Birch Hill'` (or `--circle x,z,r`): off
  water, roads and doors, room to walk.
