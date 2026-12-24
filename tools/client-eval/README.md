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

The long run is the same kind of world for hours: ten Souls, a scripted owner who writes now and then, and a scripted
conductor that uses the published commands only and keeps nothing but the notes the pages keep. In 24 hours its chat is
ended once and a new one takes over from the notes, the world restarts once, one Soul's client is killed, and a night
passes in which nobody writes. It counts, from the world's and the Souls' own records, the owner's messages lost or
answered twice, waking hours in which a Soul began nothing, the time from a direction to the act, and memory and
processor time for each Soul.

```sh
node tools/client-eval/director/long.mjs run --dir .local/<fresh> --souls <souls checkout> [--hours 24]
node tools/client-eval/director/long.mjs stop --dir .local/<the same>
```

With `--sends` the owner sends each Soul somewhere every 10 to 20 minutes and nothing else happens: no question, no night,
no fault. The report then says how long each Soul stood after it arrived until its next turn, and which turns had nothing
to do.

It runs in the foreground and stops what it started when it ends or is stopped. `hours.log` in the folder gets a line an
hour, `pids.json` holds every process, `report.md` the result. It exits 1 if a message was lost or answered twice, or a
Soul stood still for a waking hour. A Soul that is awake, has an open plan and begins nothing for 15 minutes (`--stands`)
is written down with the cause its own records show, and the run goes on; `standing --dir …` asks the same at any moment.
If the machine sleeps, `hours.log` and the head of the report say from when to when, and the waking hours it touched are not
counted. If it restarts, `hours.log` has no `ENDED` line and `report` says the run broke off. The run ends itself when its
folder holds more than 950 MB (`--most-mb`). In all three cases it is not reported as a whole run, and it exits 1.
No model is called; its count of tokens is an estimate from bytes, and says so.

## Measure background processes

[`director/copies.mjs`](director/copies.mjs) starts one background process per Soul in a single home on a local
world with fake minds. The default counts of one, five and ten Souls mean one, five and ten background processes.
Each keeps its own world copy. Memory, CPU, connections and sync bytes are sampled by background process. Startup
time runs from each Soul's `look` command to its answer.

## Trials of the way to change Souls

[`develop/`](develop/README.md): a fresh agent gets the client and a player's plain request, and builds the feature; a
check it doesn't know and a second agent as judge say whether it did.
