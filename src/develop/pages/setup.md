# develop guide setup
When: your owner wants to change Souls, or says "set me up". It needs no fault and no claim.

The goal is a small world of their own on this computer, run by their own copy of the engine, with a test Soul walking
in it. No account, no model; nothing leaves the computer, and their real Souls are not touched.

1. **One question, if they have not said: "What do you want to change?"** Wait for the answer. Souls may do it already
   (`help acts`), or it needs no code (`develop guide built`): say so. Never put somebody else's task in its place.
2. **Say what it takes, and wait for their compute yes** (`develop`, rule 2). Look, install nothing: `git`,
   `node`, `caddy` 2.10; for a build `rustup` and a C compiler. Tell them what is missing, and:
   - Linux x64: under a minute to the first world, from published programs (100 MB); measured once;
   - a Mac: the engine is built here first, about 15 minutes on a small Mac, 3 GB; measured once;
   - a change to the engine builds it here anywhere, minutes each time;
   - it uses the temporary folder and ports of this computer only, and cleans up when stopped.
   Your app refuses one of these? Say which, and stop there: the sources alone are not a world.
3. **Get the sources** in a new folder, outside any that holds a `.souls`:
   `git clone --depth 1 https://github.com/soulsimulation/soulsimulation` (34 MB to download, 175 MB on disk;
   `develop guide fork` needs the whole history: `git fetch --unshallow`).
4. **Start the world** from that folder, in the background, and wait for its line `end`:
   `v2/tools/dev/run.sh --copy pond-village`; without a build:
   https://github.com/soulsimulation/soulsimulation/blob/main/docs/development.md#a-first-copy-without-a-build
   Its line `soul` names `<folder>/soul`. Run `<folder>/soul act life:join --wait`, `<folder>/soul look`, then
   `<folder>/soul act bank-bench --wait`: it walks there. Tell your owner that it did.
5. **Change what they asked for,** on a branch. Where it goes:
   https://github.com/soulsimulation/soulsimulation/blob/main/docs/how-souls-is-built.md
   A thing (`content/kinds`): `pnpm install --frozen-lockfile` once (700 MB), then `node tools/entry/prove.mjs <its file>`.
   Stop the world, start it again, do the same acts, and tell them both answers.
6. **It is theirs, and may stay here.** For everyone in Souls: `develop guide claim` comes first.

More of a copy: `develop guide engine`. A change in the client: `develop folder`.
