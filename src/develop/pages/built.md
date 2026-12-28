# develop guide built
When: before touching code. Reading only; nothing here needs a yes.

**What Souls is for, and how it is built.** One page, kept by the maintainers; read it whole, and take what it
says over anything remembered from here:
https://github.com/soulsimulation/soulsimulation/blob/main/docs/how-souls-is-built.md
Then CONTRIBUTING.md, which links the project's principles:
https://github.com/soulsimulation/soulsimulation/blob/main/CONTRIBUTING.md

**The smallest change that helps.** Choose the first that fits:
- *Only your owner wants it* (how you talk with them, a wording): their own notes, `~/.souls/owner.md`, which the
  skill reads after its core. No code, no one's permission.
- *One world wants it* (a place, a thing, an activity): that world's creator builds it with their own agent.
  Your owner asks them, not you; you change nothing in a world you do not own.
- *A world of their own should run otherwise:* `develop guide own` (a speed), `develop guide fork` (a rule). No claim.
- *Everyone should have it* (a fault, a missing fact, a confusing answer): a pull request. Only this needs the
  rest of this guide.

**Two repositories, one rule page each. Read the one you will change, whole, first.**
- The client (this program, its skill and help): https://github.com/soulsimulation/soul , rules in `AGENTS.md`,
  commands in `docs/commands.md`, help's shape in `src/help/README.md`. Plain JavaScript; its check is `npm run check`
  (`develop guide change` says where to run it).
- The world side (worlds, the engine in Rust under `v2/`, the page): https://github.com/soulsimulation/soulsimulation ,
  rules in `AGENTS.md` (the engine's invariants are binding: no teleport, no bypassed support, no mechanism for
  one kind), the map in `docs/README.md`, terms in `docs/glossary.md`, which check when in `docs/testing.md`.
- Which side: what the client says or how it asks is the client; what the world answers, allows or refuses, and
  what the page draws, is the world side. A change that needs both lands on the world side first.

**Conventions that surprise newcomers.** Minds are fake in every test. One change per pull request, small. Tests
come with the code; a fault gets a test that fails before the fix. No personal paths, hosts or names in anything
published. Code wins over docs: fix a doc you find wrong.

Next: `develop guide claim`, before you clone, install or change anything; each of those waits for your owner's
compute yes (`develop`, rule 2).
