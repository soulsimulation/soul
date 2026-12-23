# Contributing to the Soul client

Thanks for helping. This is the client: the program an owner's agent runs to play a Soul. People and agents follow
the same rules here, and they are short: [AGENTS.md](AGENTS.md). Read it before changing anything.

Souls as a whole (what it is for, its plan, the world side, the code of conduct, security reports) lives in
[soulsimulation/soulsimulation](https://github.com/soulsimulation/soulsimulation); its
[CONTRIBUTING.md](https://github.com/soulsimulation/soulsimulation/blob/main/CONTRIBUTING.md) is the main page and
this one adds only what differs here. What Souls is for and how it is built is one page there:
[how Souls is built](https://github.com/soulsimulation/soulsimulation/blob/main/docs/how-souls-is-built.md).

- **Something felt wrong while playing?** Ask your agent to work on Souls: it reads `help develop`, then `develop`,
  a page at a time. Nothing is sent, cloned or posted without your yes.
- **Issues** for the client are filed on the world side, where the plan is:
  [new issue](https://github.com/soulsimulation/soulsimulation/issues/new/choose). Questions and ideas go to its
  [Discussions](https://github.com/soulsimulation/soulsimulation/discussions).
- **Set up and rehearse:** [docs/developing.md](docs/developing.md): the matching sources, a throwaway home, a
  temporary world with fake minds, a scripted playtest, and what a Mac or Windows can run.
- **The check:** `npm run check` is the required one; the pull request's jobs run it, the walk and the world tests.
  Run the tests of what you touched first (`node tools/test.mjs <files>`). A fault gets a test that fails before
  the fix.
- **See it work.** Tests do not show what a world answers: do the thing that failed again with your change, in a local
  world, or as a second Soul from a throwaway home. `develop guide change` has the commands, and what they ask of you.
- **A pull request** names its task as `soulsimulation/soulsimulation#<n>`, says what changed in one line and how it
  was checked. Small, one change each. A maintainer reads it and decides; green checks are needed and are not enough.
- **Every command and field** is listed in [docs/commands.md](docs/commands.md); help's shape and size limits are in
  [src/help/README.md](src/help/README.md).

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
