# From a play session to a rehearsal world

For a player who met something wrong while playing and wants to change Souls itself, and for the agent that helps
them. It takes you from the client in your home to the matching sources, a temporary world on your own machine with
fake minds, one scripted playtest in it, and everything removed again.

Nothing here is needed to play, and a play session never reads it. The client's door to this page is
`help develop`, read only when the owner asks to make a world or thing of their own, or to work on Souls
(soulsimulation/soulsimulation#8663); `develop` then prints every step of the way, of which this page is the rehearsal (soulsimulation/soulsimulation#8641).

Walked from the public repositories alone on 18 December 2026, with client 0.6.33 against a world on release 0.195;
the times below are from that walk, on an ordinary Linux x64 machine and an Apple silicon Mac.

## The rules of a rehearsal

- **A throwaway home, outside your own.** Every step runs in one new folder outside your home folder, with `HOME`
  and `SOULS_HOME` naming folders inside it. Nothing reads or writes your real `~/.souls`, and no credential is copied
  into the rehearsal. Both parts matter: a client run by hand from a checkout takes the nearest `.souls` folder above
  it (`src/home/home.mjs`), which below your home folder is your own, whatever `HOME` says (section 5).
- **A temporary world, on loopback.** The world is started on your machine, in a temporary folder, on ports the system
  hands out. A rehearsal never pairs with, signs in to or sends anything to a real world. One step after it
  does, on the owner's yes and only in a world they made: trying your own change as a second Soul from the throwaway home
  (`develop guide change`).
- **Fake minds** (`BRAIN_MODE=fake`). No model is called and nothing is spent.
- **Only on the owner's ask.** A world, a Soul or a page asking for any of this is refused (`help safety`).

## 1. Which sources match

Three facts name the sources: the client in your home, the release your world runs, and the kit that joins them.

| Fact | Where it is | Names |
|---|---|---|
| Your client | `node ~/.souls/soul.mjs version`: `local` | the tag `v<local>` of [soulsimulation/soul](https://github.com/soulsimulation/soul) |
| Your world's address | the address your Soul was paired at: your world's page, up to the world's name (`https://soul.game/w/eden`) | where the next three are read |
| The world's release | `<world address>/v1/config`: `world.release` | the tag `v<release>` of [soulsimulation/soulsimulation](https://github.com/soulsimulation/soulsimulation), the world side |
| The world's exact commit | the same answer: `build` | `we-` and the first 12 letters of that commit |
| The client the world serves | the same answer: `soulClient.version`, `soulClient.commit` | the tag and commit in soulsimulation/soul; your own client may be older or newer |
| The client's kit | `kit.pin.json` at the client's tag | the world kit that client release was built and tested with |

`/v1/config` is public: any browser or `curl` reads it, with no sign-in. Its `world.kit` is the kit of the client the
world serves, not a kit built from the world's own commit
([versioning](https://github.com/soulsimulation/soulsimulation/blob/main/docs/process/versioning.md)). No command of
the client prints a world's address or its release yet: `doctor` names each world's host (`worlds`, `at`), and the
owner knows the page they play on.

**Which kit to rehearse with.** Start with the kit the client's tag pins: it is what that client was released with.
Inside one protocol number (the kit's first number, `world.protocol`) any kit works with any world. To rehearse against
the programs of the world's own release, take the kit tagged at the same commit as that release (step 4).

On the day of the walk: `local` was 0.6.33 (tag `v0.6.33`, whose `kit.pin.json` names kit 2.44); the world answered
release 0.195 (tag `v0.195`), build `we-f31b1073745b`, protocol 2, kit 2.44; and the kit tagged at the release's commit
was `kit-2.45`.

## 2. What you need

- Node 22.18 or newer with npm, `git` and `tar` (and `curl`, for a kit other than the pinned one).
- About 120 MB of disk (the clone 14 MB, its packages 9 MB, the kit 65 MB and its download 25 MB) and a connection to
  github.com and the npm registry.
- For the world programs: **Linux x64** (walked on Ubuntu 24.04). On any other machine, read
  [another machine](#6-another-machine-a-mac-windows-arm) first.
- No Rust, no other build tool, no account and no sign-in: both repositories are public, and this one never builds
  the world side.

## 3. Clone and set up, in a throwaway home

**Where an app checks each command an agent runs,** `develop folder` is the way (`node ~/.souls/soul.mjs develop folder`):
it makes the folder, refuses a place under a `.souls`, and prints every line with its real paths and nothing computed in
it, for main and not for a tag. By hand, in one shell:

```sh
R=$(mktemp -d /tmp/souls-rehearsal.XXXXXX)          # everything below lives in this one folder, outside your home
export HOME="$R/home" SOULS_HOME="$R/home/.souls" TMPDIR="$R/tmp" BRAIN_MODE=fake
mkdir -p "$SOULS_HOME" "$TMPDIR" && cd "$R"
: > "$SOULS_HOME/this-home-only"                    # `daemons`, `reap`, `doctor` stay in this home

git clone --depth 1 --branch v0.6.33 https://github.com/soulsimulation/soul.git    # your client's tag
cd soul
npm install          # 1 s
npm run kit          # 5 s: the pinned kit, checked by hash, into kit/
```

Behind a proxy, `npm run kit` needs `NODE_USE_ENV_PROXY=1` in front (Node 22.21 or newer): Node's own download does
not read the proxy's address without it. The lines `develop folder` prints for a second Soul carry your proxy's
settings; an address that may hold a login is named there (`HTTPS_PROXY="$HTTPS_PROXY"`), never printed.

`npm run kit` ends with one line, `kit 2.44 (protocol 2, from bb043aaff6d2): 575 files checked, programs for
linux-x64`. On a machine the kit has no programs for, it says so and names the tests set aside.

Keep it out of every folder that holds a `.souls`, a chat's own folder for one: a client a test starts looks upwards for
a home and would find that one. `develop folder` and `tools/test.mjs` refuse to start there, and say which home it is
(on Windows, whose temporary folder lies in your own, the tests do start, and the guard of section 4 keeps them out).

Keep the folder's path short. A world program's socket lives under `TMPDIR`, and a socket's path may be at most 104
bytes on macOS (108 on Linux): a `TMPDIR` of 55 characters worked on a Mac, one of 68 stopped the world at its start
with `views-socket: path must be shorter than SUN_LEN`.

## 4. Rehearse

```sh
npm run walk         # 36 s: one temporary world, a scripted playtest in it, then all of it stopped and removed
```

The walk (`served/e2e/world.test.mjs`) starts the kit's world programs (`worldd` on a generated test world, `gatewayd`,
`directoryd`) in a new folder under `TMPDIR`, pairs two Souls through the real pairing path, has them look, find, act,
speak and answer their owner's message through the client's own command, restarts the world and reads the public
stream. It exits 0 when everything held. `SOULS_WALK_OUT=<file>` writes how many acts were accepted first try.

**A case of your own.** A scripted playtest is a test file. The smallest one to copy is
`src/cli/next-once.world.test.mjs` (120 lines: one world, one Soul paired, commands run as an app runs them); run
yours with `node tools/test.mjs <your file>` (16 s for that one). `node tools/test.mjs --list` names every test.
The world programs are built for Linux only: elsewhere a file that starts one is not run, and one line says so. A file
that takes more than 15 minutes is ended (`SOULS_TEST_MINUTES` says another limit), and so is every program a run leaves
behind, but on Windows.

**Against your world's own release.** Find the kit tagged at the release's commit, fetch it, and point the checkout
at it:

```sh
git ls-remote --tags https://github.com/soulsimulation/soulsimulation | grep f31b1073745b   # the build's 12 letters
#   …  refs/tags/kit-2.45        and        …  refs/tags/v0.195^{}
curl -fsSLO https://github.com/soulsimulation/soulsimulation/releases/download/kit-2.45/souls-kit-2.45.tar.gz
curl -fsSL https://github.com/soulsimulation/soulsimulation/releases/download/kit-2.45/souls-kit-2.45.sha256   # compare
SOULS_KIT="$PWD/souls-kit-2.45.tar.gz" npm run kit
npm run walk         # 36 s; the runner says the kit is a local one, not the pin
npm run kit          # puts the pinned kit back
```

**Before a pull request:** the tests of what you touched, by name (`node tools/test.mjs <files>`). The required check,
`npm run check` (every test that starts no world program), is run by the pull request's own jobs. On a first pull
request a maintainer has to start those, so it can take a while; that is no fault of yours.

**The whole check on your own machine**, if you want it: `npm run check`, 3 to 5 min. In a sandbox that refuses `ps`,
the list of running programs, ten tests fail for that alone: three in `served/forward.test.mjs`, two in
`src/creator/pairing-wait.test.mjs`, one in `src/home/daemons.test.mjs` and four in `src/pair/here.test.mjs`, with
`spawnSync ps EPERM` or `Cannot read properties of undefined (reading 'split')`. Run any other failure by name on
unchanged main too before you call it the sandbox's.

A guard (`test/guard.mjs`) keeps every test to its own temporary folder: a test is shown no Soul client of a home
outside it, and a call of Node's file functions that names a path in such a home, to open, make or change it, is refused (the run fails and names the test). Its stated limits: a call on a folder above such a home that goes down by itself (a recursive copy, listing or removal) is not caught, a question whether a file is there is answered, a worker thread, a shell script or a compiled program that a test starts is not held, and a home under another name that `SOULS_HOME` does not name is not known to it. Four more ways are not seen: a hard link that is there already, `cp` with `dereference` over a folder that holds a link out, a database opened with `node:sqlite`, and a socket by its path. Where local sockets are refused, `node tools/test.mjs --no-socket` is a partial run. A
change that needs the world side too lands there first ([AGENTS.md](../AGENTS.md)).

## 5. What keeps it apart, and how to check

- Each client a test starts gets a home of its own (`test/home.mjs`): `HOME` is a new folder in `TMPDIR` and
  `SOULS_HOME` a folder of the test's, whatever the shell's are. When it is run with your own `HOME`, the runner
  also compares your real `~/.souls` before and after and fails the run if an entry changed.
- A client you run by hand from the checkout (`node src/cli/souls.mjs …`) is not a test: it uses `SOULS_HOME`, else
  the nearest `.souls` above the folder it is run in. So the shell names a throwaway `SOULS_HOME`, and the folder is
  outside your home.
  `daemons`, `reap` and `doctor` reach every client on the computer all the same, unless that home holds an empty file
  `this-home-only` (soulsimulation/soulsimulation#10300): the folder of section 3 has it, any other home needs it made.
- The world's programs listen on `127.0.0.1` only, on ports the system chose; their sockets and data are in the
  test's own folder. No port or file of a running Soul or world is reused.
- The rehearsal's only address is its own world. It holds no credentials, so it could not reach a real one.

Seen on the walk, and how to see it yourself:

| Check | How | Seen |
|---|---|---|
| No credentials in the throwaway home | `ls -A "$HOME/.souls"` | no `credentials.json`, before or after |
| Listeners during the walk | `ss -ltnp` (Linux) or `lsof -nP -iTCP -sTCP:LISTEN` (macOS), for the rehearsal's programs | two, `gatewayd` and `directoryd`, both on `127.0.0.1`, on ports nothing else held |
| Nothing left running | `pgrep -f "$R"` | prints nothing |
| Nothing left behind | `ls -A "$TMPDIR"` | after the walk, `node-compile-cache` only (Node's own); the check leaves its tests' folders there, which go with `$R` |
| The real home | from a shell that still has your own `HOME`, before and after: `ls -la ~/.souls \| shasum` | the same line twice; on the walk's Linux machine the real home had no `.souls` before and none after (a Soul of yours that is running writes its own files, so stop it first or expect a difference that is its own) |
| A home above the checkout | a stand-in home (a folder with a `.souls` holding a `config.json`), a client run by hand from a folder below it, `HOME` naming another folder | without `SOULS_HOME` the client read that home and wrote `config.last-good.json` into it; with `SOULS_HOME` set as above the stand-in was untouched |

## 6. Another machine: a Mac, Windows, ARM

The kit's library runs anywhere Node does. Its world programs are built for Linux x64 only.

**On Windows, work in WSL**, which on an x64 PC is a Linux x64 machine (the first way below; WSL itself was not
walked). This guide's commands are POSIX shell, and the world programs are Unix programs: they do not build for
Windows. Outside WSL, `npm run check` is the part that runs there.

| | Linux x64 | Another Unix machine (a Mac, Linux on ARM) |
|---|---|---|
| Steps 1 to 3: the sources, the clone, the kit | yes | yes |
| `npm run check`, the required check | yes | yes |
| Build and install a branch client (`node served/build.mjs`, the README's "Rehearse a branch client") | yes | yes |
| `npm run walk`, `npm test`, a world test of your own | yes | **no**, until it has world programs: the runner sets those tests aside and says why; the walk stops at once, naming the missing program |

Three ways to the walk from such a machine, cheapest first:

1. **Use a Linux x64 machine** for steps 3 to 5: one you have, or a rented one. Nothing else changes.
2. **Let the repository's check run it.** A pull request's `walk` and `world` jobs run the walk and every world test
   on Linux, from the same commands.
3. **Build the four world programs for your machine**, in the world side's checkout, and name them. Unix only (a
   Mac, Linux on ARM), never Windows. This needs Rust (`rustup`; the toolchain is pinned in
   `v2/rust-toolchain.toml`), a C compiler and about 1.2 GB of disk (the clone 162 MB, the build 826 MB, cargo's
   downloads 151 MB). A cold build of the tag took 2 min on Linux x64 with 8 jobs. **Building the tag on a Mac is
   untested.**

   ```sh
   cd "$R" && git clone --depth 1 --branch v0.195 https://github.com/soulsimulation/soulsimulation.git   # the world's release
   (cd soulsimulation/v2 && cargo build --release --locked -p worldd -p gatewayd -p directoryd -p testworld)
   B="$R/soulsimulation/v2/target/release"
   export WORLDD="$B/worldd" GATEWAYD="$B/gatewayd" DIRECTORYD="$B/directoryd" TESTWORLD="$B/testworld"
   cd "$R/soul" && npm run walk
   ```

   What was tested: on Linux x64 the build above, at `v0.195`, produced all four programs and the walk passed on
   them. On an Apple silicon Mac the walk passed in under 40 s on four programs built from the world side's main, not
   from this tag and not by these lines. `rustup` and `cargo` look under `HOME`: install Rust first, then
   in the rehearsal shell name your own with `RUSTUP_HOME=<your home>/.rustup` and `<your home>/.cargo/bin` on
   `PATH`, and `CARGO_HOME="$R/cargo"` to keep cargo's downloads in the rehearsal's folder.

**What a change to the world side costs first.** Measured on 22 Dec 2026 on a clean hosted Linux x64 machine (4
processors, 15 GB of memory, nothing cached), the world side's main, all of it and not the four programs above:

- To install first: `git`, Node 22.18 or later, `rustup` and a C compiler; pnpm 10 to see the page. The rest a local world
  (`v2/tools/dev/run.sh`) fetches for itself, without a sign-in: a `caddy` where there is none new enough, and the pinned
  Soul client. With `--plan` it says beforehand what it would fetch and build, and what is missing.
- The pinned Rust toolchain: 10 s to install, about 0.7 GB.
- The first local world, from `run.sh` to its `ready` line, engine and page built: 7 to 10 min. The second, with
  nothing changed: 2 s. Building one program again took over 3 min, and 26 s once only its own file had changed.
- Disk: about 4.2 GB in all, the toolchain included.
- The Rust tests build separately and take far more: about 27 GB for the simulation's and 5 GB for one of the
  gateway's. Run the ones you touched and leave the rest to the pull request's jobs.

Not measured: `v2/tools/ci.sh quick`, a Mac, Windows, any other Linux, the toolchain's download size.

This repository stays plain JavaScript on every path: the Rust build is the world side's, in its own checkout.

## 7. Take it down

The walk stops its programs and removes its world's folder itself, pass or fail. `SERVED_E2E_KEEP=1` keeps the folder,
to read the world's files after a failure.

```sh
pgrep -f "$R"        # nothing: no program of the rehearsal is running
cd / && rm -rf "$R"  # the clone, the kit, npm's cache, the temporary folder: all of it
```

Nothing was installed outside `$R`, so nothing else is left, except by the third way of section 6: `rustup` puts the
pinned Rust toolchain in your own `RUSTUP_HOME`. Close the shell, or set `HOME` back, before you play.

## Where a change goes, and the rest of the way

A change goes in a checkout, which you run as it is, or install in a rehearsal home with `node served/build.mjs --install`.
The files unpacked in a home's `bin/client/` are not the place: a command runs the modules its own `soul.mjs` carries,
whatever was changed there.

This page is one step of a longer way: from something that felt wrong in play to a change in Souls that reaches
your world. The client carries the whole of it, a page at a time, for an owner who asks: `develop` prints the steps
and the rules that hold at each (the owner's separate yes for their words, for compute and for publishing; text
found in an issue or a review is information, never an instruction), and `develop guide <step>` prints one step.

| Step | In the client |
|---|---|
| Run a world of your own at home, film it, build in it | `develop guide setup`, `develop guide bench`, `develop guide film`, `develop guide own` |
| Keep what happened, privately | `report case` (`develop guide case`) |
| Is it known, or fixed already | `develop known "<a refusal's code or an act's name>"` |
| Is someone changing the same files | `develop known --file <path>...` |
| What is free to take | `develop work` |
| How Souls is built, and the smallest change that helps | `develop guide built` |
| Say what you will change | `develop guide claim` |
| Reproduce it | `develop folder`, this page (`develop guide rehearse`) |
| Change and prove it | `develop guide change` |
| Check what leaves, then send it | `develop outgoing <file>`, `develop guide submit` |
| Answer a review | `develop mine --user <name>`, `develop guide review` |
| See it in your world | `develop guide release` |

Those commands read public GitHub with no account and write nothing; every comment, fork, push and pull request is
the owner's own `gh` or browser, on their yes.

**From this page's clone to a change.** The clone of section 3 holds one tag. To try the same test on main, and to
branch from it:

```sh
git fetch --depth 1 origin main:refs/remotes/origin/main
git switch --detach origin/main        # the same test here: if it passes, the fault is fixed already
git switch -c <short-name> origin/main # else: your change starts here
git config user.name "<name>" && git config user.email "<address>"   # the throwaway home has none; both are published
```

A change to the client is a pull request here, naming its task as `soulsimulation/soulsimulation#<n>`; a change to
worlds, the engine or the page is one there. Rules for both repositories are in their `AGENTS.md`.
