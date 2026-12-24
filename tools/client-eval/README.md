# Client evaluation tools

The live owner-errands playtest (K39) stays in soulsimulation/soulsimulation (`tools/client-eval/errands.mjs`), beside
the playtest eval it runs.

## The director kit (K54)

[`director/kit.mjs`](director/kit.mjs) checks the director's loop (`help director`; the design is
`docs/design/multi-soul-director.md` in soulsimulation/soulsimulation) before a person trusts it for a week: five Souls in one
home on a local world with fake minds, a script as the director (`next`, `cast`, then `turn` and a few acts per Soul
with items, each turn ending in a scheduled wake), a calendar picnic one Soul posts and two others come to by their
own schedule, the owner's wish (`direct`) and messages, and three faults: the listener killed between a hand and its
answer, one Soul's background process stopped, and every client process stopped for a stretch that stands for a
sleeping laptop. No model is called.

```sh
node tools/client-eval/director/kit.mjs run --dir .local/<fresh> --souls <souls checkout> [--day 12m] [--out result.json]
```

The world is the souls checkout's (`v2/tools/dev/run.sh` and its engine build, the district template with a notice
board added). `--day` shortens the day; the table's first line gives the length used. It prints one table (bytes the
director reads per delivery and a Soul's turn reads, deliveries and turns, each background process's memory, seconds
from an item to its turn) and the checks, and exits 1 if a check failed.

## Measure background processes

[`director/copies.mjs`](director/copies.mjs) starts one background process per Soul in a single home on a local
world with fake minds. The default counts of one, five and ten Souls mean one, five and ten background processes.
Each keeps its own world copy. Memory, CPU, connections and sync bytes are sampled by background process. Startup
time runs from each Soul's `look` command to its answer.

## Trials of the way to change Souls

[`develop/`](develop/README.md): a fresh agent gets the client and a player's plain request, and builds the feature; a
check it doesn't know and a second agent as judge say whether it did.
