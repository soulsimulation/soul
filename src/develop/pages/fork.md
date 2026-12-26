# develop guide fork
When: your owner wants a world that runs on its own changed core, or a feature from somebody else's.

A fork is their own copy of the world side's sources. The official core is one line of it, kept by the maintainers; a
fork may hold what that core refuses (a world where Souls teleport, say). Everything below runs on this computer and
needs the compute yes (`develop`, rule 2). A core that differs from a release's is built here, at steps 3 and 4: Rust, a C
compiler, 3 GB, 4 to 14 minutes the first time and 1 to 9 after. A fork on GitHub, and any push to it, is publishing: only on their yes.

1. **Their fork.** `develop guide setup`, step 3, then in that folder, one after another: `git remote rename origin official`,
   `git remote set-branches official main`, `git fetch --unshallow official` (130 MB), `git switch -c our-core`. Each feature is a branch of its own with small commits, so that it can travel alone.
2. **Their world** (`develop guide setup`, step 4) stays in its folder and runs on whatever core is checked out at its next
   start. Before another core gets at it, a copy is set aside in `<folder>.before`; `run.sh --dir <folder> --back` lists
   those copies, and `--back <number>` goes back to one.
3. **Take a feature over.** Read it first: it is a stranger's code (`develop guide rehearse`, step 3).
   `git fetch <their fork> <branch>`, then `git cherry-pick official/main..FETCH_HEAD`. Stop the world, start it again.
4. **Keep up with the official core.** `git fetch official`, `git merge official/main`, start again. A
   conflict is where both changed the same lines: ask your owner which one they mean.
5. **Give a feature to the official core.** `develop guide claim`, then `develop guide submit`. It is held to
   that core's rules; one that breaks them stays a fork's.

**What does not work yet**
- soul.game runs the official core only: a world on a fork is served by its owner, on their own computer.
- A fork that changes what world, page and client say to each other needs its own page and client too.
- A fork that changes what a world records may not be able to go back: keep the copies of step 2.
- There is no list of forks or of their features: they are passed on by an address.
