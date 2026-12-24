# develop guide setup
When: your owner wants to change Souls, or says "set me up". It needs no fault and no claim.

The goal: a small world of their own on this computer, run by their own copy of the engine, with a test Soul walking
in it. No account, no model; nothing leaves the computer, and their real Souls are not touched.

1. **One question, if they have not said: "What do you want to change?"** Wait for the answer. Souls may do it already
   (`help acts`), or it needs no code (`develop guide built`): say so. Never put somebody else's task in its place.
2. **Say what it takes, and wait for their compute yes** (`develop`, rule 2). Look, install nothing: `git`,
   `node`, `caddy` 2.10; for a build `rustup` and a C compiler. Tell them what is missing, and:
   - a first world: on Linux x64 under a minute, from published programs (100 MB); on a small Mac about 15 minutes,
     since the engine is built here (3 GB with Rust and its packages); each measured once;
   - each change to the engine: a build here, 5 to 12 minutes, on Linux those 3 GB too.
   Your app refuses one of these? Say which, and stop there: the sources alone are not a world.
3. **Get the sources** in a new folder, outside any that holds a `.souls` (34 MB to download, 175 MB on disk):
   `git clone --depth 1 https://github.com/soulsimulation/soulsimulation`
4. **Start the world** from there, in the background, and wait for its line `end`:
   `v2/tools/dev/run.sh --copy pond-village`; without a build: `docs/development.md` there, "A first copy without
   a build". Its line `soul` names `<folder>/soul`. Run `<folder>/soul act life:join --wait`, `<folder>/soul look`,
   `<folder>/soul act bank-bench --wait`: it walks there. Tell your owner that it did.
5. **Is it there at all?** `docs/how-souls-is-built.md` there says where to look. A number may be there that only tests
   use: then their small wish is a larger change. Say so, and ask again.
6. **Change it** on a branch, stop the world, start it again, do the same acts; tell them both answers, and what you
   did not see (how it looks). Where a body is: `<folder>/god describe <body>`, its name from `<folder>/soul status`. Faults: `<folder>/logs`.
   A thing (`content/kinds`): `pnpm install --frozen-lockfile` (700 MB), then `node tools/entry/prove.mjs <file>`.
7. **It is theirs, and may stay here.** For everyone in Souls: `develop guide claim` comes first.

More of a copy: `develop guide engine`. A change in the client: `develop folder`.
