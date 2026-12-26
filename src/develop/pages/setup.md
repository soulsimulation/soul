# develop guide setup
When: your owner wants a world of their own here, or to change Souls. It needs no fault and no claim.

The goal: a small world on this computer, run by their own copy of the engine, with a test Soul walking
in it. No account, no model; nothing leaves the computer, and their real Souls are not touched.

1. **One question, if they have not said: "What do you want to change?"** Wait for the answer. Only a world, to look
   at or play with: that is an answer too. Never put somebody else's task in its place.
2. **Say what it takes, and wait for their compute yes** (`develop`, rule 2). You need `git` and `node` 22.18 or newer.
   - The world: 190 MB of sources and about 250 MB more, ready in 1 to 3 minutes on Linux x64 and on a Mac with Apple
     silicon, from published programs. Another computer builds the engine first: Rust, a C compiler, 3 GB, 4 to 14 minutes.
   - To see it drawn, 900 MB more and `pnpm` 10 (`npm install -g pnpm@10`). For pictures and films a 3 MB helper, and where
     there is no Chrome a browser (135 MB, 300 on disk). Ask for all they want at once, so that one yes covers it.
3. **Get the sources** of the newest release, into a new folder (`~/souls-dev`, say; never inside `~/.souls`). Its number is the first line of
   `git ls-remote --tags --refs --sort=-v:refname https://github.com/soulsimulation/soulsimulation "v0.*"`. Then
   `git clone --depth 1 --branch <that tag> https://github.com/soulsimulation/soulsimulation`.
   Not plain main: its engine is mostly built.
4. **Start it,** from that folder, in the background; it runs until stopped. First the same line with `--plan`: it says what will be
   fetched, or why it can't start. If it builds the engine and you have not named that, ask again. `<f>` is a new folder of the world's own (`~/my-world`, written as a full path without a space, 68 characters at most):
   `v2/tools/dev/run.sh --copy pond-village --dir <f>`
   To see it: `pnpm install --frozen-lockfile`, `pnpm assets:pull`, then the same line with `--page`.
   Wait for its line `end`.
5. **A Soul walks:** `<f>/soul act life:join --wait`, `<f>/soul look`, `<f>/soul act bank-bench --wait` (half a
   minute). Tell your owner, with the address on the line `page`, and that `<f>` keeps the world.
6. **What they wanted:** `develop guide bench` (run, watch, film), `develop guide own` (things, activities, paces). A rule of the
   engine: `develop guide engine`. For everyone in Souls: `develop guide claim` comes first.
