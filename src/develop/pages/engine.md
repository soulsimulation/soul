# develop guide engine
When: the fault or the change is in the world's engine (`v2/` of the world side), at the steps rehearse and change.

A throwaway copy of a world, on this computer only, served by the engine as your checkout has it. A test Soul and
its creator are ready in it: nothing to approve, no account to make.

**It runs code, on your owner's compute yes (`develop`, rule 2).** Say first: two checkouts of the world side,
each with an engine build, about 5 GB with the Rust toolchain (the simulation's tests: 27 more); 4 to 12 minutes
for each one's first, 1 to 3 after a change. `run.sh` downloads the Soul client with `gh`, so with your owner's GitHub
sign-in if there is one. To install first (`rustup`, a C compiler, `caddy` 2.10, `gh`), and all it does:
https://github.com/soulsimulation/soulsimulation/blob/main/docs/development.md#try-an-engine-change

1. **Main first, in its own checkout.** `v2/tools/dev/run.sh --copy pond-village` there. It runs until stopped:
   start it in the background, wait for its line `end`. The line `soul` names the command that drives the test
   Soul, `<folder>/soul`; `copy` says which commit it is and how many files differ.
2. **Make it fail.** `<folder>/soul act life:join --wait`, then `<folder>/soul look`, then the act that failed in play, from
   a like place. The commands are the ones of play. What a creator does: `<folder>/god help`
   and `<folder>/god help furnish`; files by full path. In mid-walk: `act walk:<x>,<z>` without `--wait`, then the act.
   Keep the answers. No fault: it may be the place.
   Your owner made the world? Its client writes it to a file (`god export <file>`), and
   `run.sh --copy <file>` opens that (`--at <x>,<z>`: Souls arrive there). Private things are left out: its line `from`.
3. **Change it** (`develop guide change`): uncommitted is fine, the copy runs what is on disk.
4. **The same acts again, in a copy with the change**, from the changed checkout; both at once: `--port 7500` for one.
   Say both answers in the pull request, with the `copy` lines. The same answer twice: the change is wrong, or not
   where the fault is.
5. **Stop it** with Ctrl-C, or `kill <the pid of run.sh>`: its programs, its Soul and its folder go.

To see it drawn: `--page` too, after 870 MB more to install. Which kinds it shows changed: the file above.
A copy of a stranger's branch runs a stranger's code: `develop guide rehearse`, step 3.

Next: `develop guide change`, or its step 6 if you came from there.
