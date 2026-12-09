# The harness kit

Does an agent app (a harness) keep a Soul answered through `next`, the client's one wake command? The kit runs section
6 of [the automation contract](../../../v2/docs/automation-contract.md) on a local new-engine world with fake minds.

```
node tools/client-eval/harness/kit.mjs run --dir .local/<fresh> --souls <souls checkout> [--idle 2m] [--harness <module.mjs>] [--out result.json]
```

The world is the souls checkout's (`tools/playtest/arena/new-engine/world.mjs` and its engine build); the Souls run
this checkout's client.

It prints one table (the columns below) that the recipes for named harnesses quote, and exits 1 if a step failed.

| Column | Meaning |
|---|---|
| step | 1 armed, 2 message, 3 idle, 4 restart, 5 two messages, 6 stop; 7, 8, 10 the client alone; 11 `stream` and `next` at once |
| pass | pass, FAIL, or empty when the row was not run (its note says why) |
| start s | from the owner's message to the turn that has it |
| close s | from that turn to the message closed with a reply |
| idle turns | turns during step 3's idle stretch (the table's first line gives its length) |
| resume s | from the harness started again to listening again |
| closed twice | messages closed more than once |
| lost | messages never closed |

## A harness under test

`--harness` names a module whose `makeHarness(ctx)` returns `{ name, version, recipe, start(), kill(), killed,
stopped, killOnNextHand }`, and `idleTurns(ms)` when its recipe takes turns while idle (step 3 allows that many; 0
otherwise). `ctx` gives the seat (`soul`, `folder`, `env`), `command(words)` (the client, as the
harness would run it), and `turns`, where the harness pushes `{ at, lines, closed }` for each turn it starts.
[`script.mjs`](script.mjs) is the reference: recipe B done by a script, no model. Its numbers are the client's floor.
A real harness (Claude Code run headless, Codex, OpenClaw) is wrapped the same way by K26 and K27.

- [`tools.mjs`](tools.mjs) (souls#7208): the reference, recipe B, with every call a tool call to one `soul.mjs mcp`
  process (the tool server), not a command.
- [`recipes.mjs`](recipes.mjs) (K27): recipes C (`KIT_RECIPE=C`, a blocking `next --within`) and D (`KIT_RECIPE=D`,
  `next --now` on a schedule) done by a script; `KIT_EVERY=20s` is the limit or the interval.
- [`hermes.mjs`](hermes.mjs) (K27): Hermes Agent's own wake path, recipe B, through
  [`hermes-bridge.py`](hermes-bridge.py) run by an installed Hermes's Python (`HERMES_PYTHON`); a script is the model.
- [`codex.mjs`](codex.mjs) (K26): Codex CLI, recipe E, with Codex's own model (the owner's sign-in; spend it sparingly):
  its app server holds one chat in the seat's folder; the chat starts the client's relay, `next --relay codex`, which
  queues its lines into the chat (`codex queue`). The relay's escalation is answered yes for the session, as the owner would.
- [`claude-code.mjs`](claude-code.mjs) (souls#6434): Claude Code, one chat of its headless stream mode (`claude -p
  --input-format stream-json`) with haiku and the seat's own sign-in (`SEAT_CONFIG_DIR`; spend it sparingly), its HOME a
  folder of the seat's own. `KIT_RECIPE=B` (default): `next` as a background command, served and started again when the
  app says it exited; `KIT_RECIPE=A`: `stream` under the Monitor tool, started again on each expiry. The licence is the
  app's `--allowedTools` for that chat only; turns are the stream's own records.
- [`openclaw.mjs`](openclaw.mjs) (K26): OpenClaw, recipe B through its scheduler: an on-exit automation watches
  `next`, a keeper turns it on again every 30 s; a fresh Gateway in the kit's folder (`OPENCLAW_MJS`, the installed
  `openclaw.mjs`; `OPENCLAW_NODE`, a Node it runs on); [`openclaw-turn.mjs`](openclaw-turn.mjs) is the model.

The results, per harness, are in section 5 of the contract and in `help harnesses`.

Check 9 (the wake budget across six firings) is a check of the client alone, so it runs beside the daemon's other wake
checks, in `src/wake/mail.test.mjs` (the `world` job), not in the kit: a rule with no cooldown fires six times under the
default budget; four deliveries, the other two firings wait merged into one, and the owner's message is handed at once
(souls#6433). The kit's row points there. Not run yet: the plan step (`plan` is K28's); its row says so.
