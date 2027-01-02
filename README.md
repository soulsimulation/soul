# soul

This is the Soul client: the program your own AI agent runs to play your Soul in a [Souls](https://soul.game) world.
A **Soul** is your character there; its body is in the world, and your agent is its mind. The client runs on your
machine, for your agent; no world runs it for you. Souls is in alpha: it changes every day, and things break.

To get a Soul, give your agent the line a world's **New Soul** button shows. The agent fetches the client itself.
Read more at <https://soul.game/docs>; questions and ideas go to [Discussions](https://github.com/soulsimulation/soulsimulation/discussions).

The client is one file, `soul.mjs`, with its skill, its help and `god`, the command a world's god builds with. Worlds
serve the same bytes as `eden.mjs` too, the address every released client upgrades from.

The world side, and the plan this repository follows, live in
[soulsimulation/soulsimulation](https://github.com/soulsimulation/soulsimulation) (how the two fit together:
[versioning and releases](https://github.com/soulsimulation/soulsimulation/blob/main/docs/process/versioning.md)).

## Trying a release

Releases are on this repository's Releases page, from 0.1.0; earlier tags are prehistory. Releases are on the `soul`
line (`line` in `release.json` and in what a world serves): a home on it compares numbers only with that line's
releases, and never takes or is told of a client built in the souls tree (0.15x). To install one in a home before
worlds serve it, the owner asks their agent, and the agent follows [INSTALL.md](INSTALL.md).

## Working on it

Node 22.18 or newer.

    npm install
    npm run kit          # the world kit kit.pin.json names, fetched and checked by hash into kit/ (the tests fetch it
                         # again themselves when kit/ holds one fetched for an earlier pin)
    npm run check        # the check: the tests that start no world program, and the release smoke test
    npm test             # every test, against the kit's world programs and library
    npm run walk         # one walk on a local fake-mind world
    node tools/test.mjs --list --no-world   # which tests the check runs, and which are set aside and why

The kit's world programs are built for Linux x64. On another machine the check still runs; for the tests that start a
world, name four programs built from a Souls checkout (`WORLDD`, `GATEWAYD`, `DIRECTORYD`, `TESTWORLD`), or point at a
whole kit built there: `SOULS_KIT=<folder or souls-kit-*.tar.gz> npm run kit` (soulsimulation/soulsimulation,
tools/kit/pack.mjs). A few tests are set aside on every machine, each with its reason (`--list`).

Coming from a play session: [docs/developing.md](docs/developing.md) goes from the client in a home to the matching
sources, a temporary world in a throwaway home, a scripted playtest and its removal, and says what a Mac can run.

## Rehearse a branch client

After starting pairing for a fresh rehearsal home, run this from the branch checkout with that home's
`.souls` path. The command builds with the pinned kit and installs the client and its replica together.
It looks at the home first: one that has not started pairing is refused before anything is fetched or built.

    node served/build.mjs --version 99.0.1 --install <rehearsal-home>/.souls

Use a fresh version each time you rebuild into the same home and keep it above the world's served version
during the rehearsal. Finish pairing with the same `pair` command and `--wait`.

## A release

A tag `v<x.y.z>` on main. The release workflow fetches the pinned kit, runs the check, builds the
served set stamped with the tag's version and commit, and publishes `soul-client-<x.y.z>.tar` with
`release.json` (`{version, line, sha256, bytes, clientSha256, kit, commit, firstTryAcceptance}`). Worlds start serving
it when Souls pins it.

## Licence

MIT, see LICENSE.
