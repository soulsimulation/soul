# Creator eval and the god battery

Two harnesses for how a god's agent works, on a local Eden behind a real gateway and directory:

- `eval.mjs`: one brief (a room with a door and a seat), its pairing, the agent's turns, tokens, commands, refusals,
  and whether the creator token leaks.
- `battery.mjs`: the god battery (soulsimulation/soulsimulation#8146, first #6462): how fast a fresh agent reshapes a
  world. Eight instructions, fixed for good in `briefs.json`, two repeats each, each on its own Eden: the number a task
  that makes reshaping faster is measured against.

Both give the agent the client in the one shape a person's agent has it: its home folder is the run's, holding
`.souls/soul.mjs` (the client as `served/build.mjs` builds it), the guide `.souls/creator.md`, and is the paired home
itself. The agent starts in `.souls/` and types only `node ~/.souls/soul.mjs god <verb>`.

## Running the battery

Needs a soulsimulation/soulsimulation build for this machine (the kit's programs are Linux builds) and Eden's facts:

```
# in a soulsimulation/soulsimulation checkout
node v2/tools/dev/engine-build.mjs                 # prints bin and pkg: the shared release build
node v2/tools/import-eden/export/export.ts --out <facts.json>

# here
WORLDD=<bin>/worldd GATEWAYD=<bin>/gatewayd DIRECTORYD=<bin>/directoryd \
  node tools/creator-eval/battery.mjs --facts <facts.json> --out .local/battery --scripted
```

- `--scripted`: no model. Each brief's fixed commands (`scripted.json`) are run as an agent runs them, through the
  same hand-over `--external-driver` uses. This proves the harness and gives the world's own times; agent calls,
  turns and tokens are the script's, not a model's.
- Without it, the builder is a live model (`claude -p`, `--model sonnet`, at most `--max-turns 40`) through a
  signed-in seat named by `SEAT_CONFIG_DIR`. Run it only on the owner's word: it spends the seat's quota. The world
  budget rule (minds) is not touched; the world's minds stay fake.
  - `--out` must be a folder outside every checkout, with no `.souls` above it (refused otherwise), and a short path
    (a unix socket's path is at most 104 bytes). The seat's program keeps the person's home
    folder, where its sign-in is; in every command it runs, `~`, `HOME` and `SOULS_HOME` are the run's.
  - The seat's sign-in is checked first; a seat that does nothing stops the battery. Each run stops at `--run-usd`
    (2), and no run starts that could pass `--budget-usd` (20); what was not run is listed.
  - The seat runs in `--safe-mode`: none of its owner's instructions, memory, skills, hooks or servers. It may read
    and write files in its own folder only (a kit, an activity).
- `--external-driver`: another worker answers each run's `ready.json` (as `eval.mjs`).
- `--briefs cafe,cottage` and `--repeats n` narrow a run while developing; a reported table is all eight, two repeats.

Each run keeps its transcript, the world's, gateway's and directory's logs and `result.json` in
`<out>/<brief>-<n>/`; after every run the battery writes `<out>/battery.json` (every record) and `<out>/battery.md`
(the table, the bars and the one-operation split).
Measure on a quiet machine.

## The street: helpers against one builder (soulsimulation/soulsimulation#6469)

A ninth brief, `street` ("A street of four furnished cottages along one path."), marked `helpers: 3`, runs only when
named (`--briefs street`), each repeat in two arms on worlds of their own:

- `alone`: one agent builds all four cottages and the path.
- `helpers`: the god is told it has three helpers. Each time its home gains a helper seat (`build claim <part> --area
  ... --helper` answered, `helpers.json`), the harness starts that helper's session from the same Souls folder, its
  commands ending `--creator <its seat>`; the god builds the fourth. Wall time runs from the god's start to the last
  session's end.

`--scripted` runs `street`, `street-god` and `street-helpers` from `scripted.json`. The alone arm lays the path and
places the `cottage` scene along it, four copies furnished, in one call (soulsimulation/soulsimulation#8149). The
helpers arm claims three plots of 14 by 18 m side by side, the god's fourth beside them; each helper draws its path to
the shared edge first, which the world refuses, then just inside it. `--arms alone` runs one arm (one world and two
clients, as a laptop allows). Writes `<out>/street.json` and `<out>/street.md`: both arms' rows, each session's start
and wall time, helpers' refusals outside their claim, whether each claim holds one cottage, and the speed-up (the alone
arm's mean wall time over the helpers arm's, with both token totals when the builders are live).

## What it records

Per brief and repeat: the outcome, agent calls, model turns, wall seconds (the agent's, from start to its last word) with the machine's load at start and end,
tokens in (input with cache reads and writes) and out, bytes of instructions read (files read, and what the bare command
or `help` printed), edits sent (rows of `god trace` sent to the world), operations per edit, the world's time per edit
(`ms` in `god trace`: from send to answer, as the daemon measures it) and the slowest edit, refusals by code, and
whether the world's seeded Soul uses the result (the brief's `use`, such as `sit`, `take_apple`, `walk`, on the first
thing built of that kind, through the Soul client, followed to its end however far it walks).

The outcome is `done` when the world meets every condition of the brief's `done` (what was added, and where; what must be
gone; the sky) and the agent did not say it could not; `cannot`, with the agent's reason and the calls it spent, when its last line is
`CANNOT: <why>`; else `not done`, with what is missing. The conditions are a floor, not taste: read the transcript, and
look, before saying a result is good.

The bars (#8146) are read from the same records: each instruction done in at most 3 agent calls and 90 s (the middle of
its runs); refusals at most 5 % of edits, each with a next edit that went through; an edit of 1 to 20 operations
answered within 300 ms at p95; a building's edit within 1 s.

Then three one-operation edits of the harness's own (place, move, remove a cup) are split into check (the world's
edit checker by stage: `edit_check.last_us` of the world's `health.json`), commit (the clock's commit phase, at most
its longest so far) and answer (the rest: the wait for the next tick, at most 50 ms, and the way back through the
gateway to the daemon). A check over 200 ms is named by its stage.

## Reporting a before and after

A task that claims to make building faster (place by relation, state by name, scenes, adopt, the short guide)
reports both sides the same way:

1. Run the battery on main (before) and on the task's branch (after), the same facts file and engine build, the
   same machine, quiet, all eight briefs, `--repeats 2`. Live runs only on the owner's word; otherwise `--scripted`,
   and say the agent columns are the script's.
2. Post both `battery.md` tables on the task's issue, with these columns: outcome, agent calls, model turns, wall s, tokens
   in, tokens out, instructions read (bytes), edits sent, ops per edit, world ms per edit, slowest edit, refusals by code,
   seeded Soul uses it. Name the column the task meant to move, its mean over the two repeats before and after, and any
   column that got worse.
3. A brief whose seeded Soul can no longer use the result is a regression, whatever the times.

The briefs never change: a new brief is a new battery, not an edit of this one.
