# god help vary
When: after a storm, crooked, each its own colour.

Things that stand there, all changed in one edit, each a little differently; one `undo` takes all of it back.

| They say | You send, after `god select` |
|---|---|
| the street after a storm | `--in 'Old Street' --lean 12 --fall 0.15 --shift 0.4 --shade 0.6..0.9 --toward 1,0` |
| every house in another pastel | `--kind house --colors '#f4c2c2,#c2e0f4,#fdf1b8'` |
| everything on the square a bit crooked | `--in 'The Square' --lean 4 --turn 10` |

    node ~/.souls/soul.mjs god select --in 'Old Street' --lean 12 --fall 0.15 --toward 1,0

- Which ones, and the yes for over 20: as in `help many`. The words below go together in any mix.
- `--lean <degrees>`: out of the upright, up to 45; `0`: straight again. `--fall <0..1>`: that part of them lies on the
  ground. `--toward dx,dz`: both about that way, as in a wind (`1,0` is +x).
- `--turn <degrees>`, `--shift <metres>`: out of line, up to that much.
- `--colors '#..,#..' [--part p]`: each one of these. `--shade 0.6..1`: each that much darker.
- What the world has no room for falls another way, then leans, then stays; the others go on. `varied` counts what
  changed, and in `not_moved` what stays and why: buildings, doors, stairs, what holds other things, what lies flat,
  what somebody uses. `seats_fell`, `tops_not_level`: say so, they are not to be used as before.
- "A bit less": `undo`, then the same words with the answer's `seed` and smaller numbers. Another `--seed`: another
  picture.
- Loose litter: `place --scatter` (`help many`). Rain and a dark sky: `help grow`.
