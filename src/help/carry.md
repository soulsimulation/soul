# help carry
When: a load needs two or more.

Points are metres, x east and z south. Walk to your end first, then offer; wait for each step's answer before the next, and read its `next`.

- `carry open <load> --to <bay id> <slot>`: walk to the load's front and open a crew for it there, its goal that slot: anyone near joins it (`look` lists it under `to_join`, with the `join` that takes a place); you lead it.
- `carry grip <thing id> front|back [--from <m>]`: walk to that end of a load (a beam: onto it, inside its ends; seated, beside it outside its bay). If the thing moved while you walked (a part being set in), you walk on to it (`moved`).
- `carry grip <frame> left|right`: stand beside a standing part to hold it. Where its entry says its holders stand (`crew.hold_mm`), there, as the world takes and holds it: seated, outside what it is seated in; on the ground, on the side the entry says. Otherwise, seated: wide of it and outside what it is seated in, clear of the beams and their carriers (`--from <m>`: how far along it, `--out <m>`: how far out; each leaves the other as it is).
- `carry offer <name or body id> [...]`: a crew, you in front; the answer names the crew. `carry offer anyone`: every Soul within 20 m (five at most, nearest first).
- `carry accept|decline <crew id>`: join the crew you were offered (a `stream` line shows it), or not. `carry accept [<name>]`: that Soul's offer, or with no name the newest.
- `carry lift <crew id> <load id>`: lift a loose load together.
- `carry to <crew id> <x,z | thing id> [<slot>]`: walk so the load gets there (its middle, or a bay's slot). The front's walks the whole crew, each keeping its place, and turns it square into a slot.
- `carry set-down <crew id>`: put the lifted load down where it is.
- `carry leave <crew id>`: let go (always taken). `carry list`: the crews you can see.
- A carrier who walks elsewhere or leaves can break the carry off, and the load is set down (`set-down` on a `stream` line, `why`).
- A heavy load takes a crew: a pallet of crates two, a generator four, a timber bundle four to six; fewer are refused `carry-crew-too-small`.

See also: `help parts`, `help build`
