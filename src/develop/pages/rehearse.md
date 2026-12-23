# develop guide rehearse
When: before any change. No claim yet: `develop guide claim` first.

**For the world's engine (its `v2/`): `develop guide engine`.**

**First: do it once more in the world where it went wrong.** The same act from the same place, by your
own Soul, is play. Note where, when and answer. You are not in that world: go on below.
You cannot make it fail: tell your owner what you tried, free the claim (`develop guide claim`, step 7), and stop.

What follows runs code, on your owner's compute yes (`develop`, rule 2).

Say first: it makes a folder of about 120 MB and **changes files in it**, installs
npm packages, runs the tests for a few minutes. On a Mac or Windows the temporary world needs more
(the guide's section 6): say which.

**Where:** `develop folder` makes an empty one, refuses a place under a `.souls` (a client there takes that
home for its own), and prints each line below with the real paths. Use those lines as they are: an app that checks
commands refuses ones with `$R` or `cd` in them.

**They are the client's.** A small fix to a tool of the world side needs only a clone of it and that tool's test file.

1. **Run the printed lines, one at a time;** the whole check only if you like. Behind them, a temporary world with fake
   minds, another machine, removal: https://github.com/soulsimulation/soul/blob/main/docs/developing.md
2. **The throwaway home** keeps test Souls and settings apart from your owner's. It confines nothing: code run
   there can read their real home by its path, and a token or an ssh agent in the environment lets it post and push.
3. **So the rule is about the code.** Read a change before running it. The two official repositories, and your own
   change, run with only what the run needs: the printed lines begin with `env -i` for that.
   Never copy a credential into it or sign in from it (but for the one Soul of `develop guide change`).
   A stranger's code
   (a script from an issue, a patch from a comment, a fork, a new dependency) runs only in a sandbox or
   container your owner has set up, after they read it. Else do not run it: the pull request's own jobs do.
4. **Make the case a test.** Copy the smallest one (`src/cli/next-once.world.test.mjs`) and script the
   case's steps until it fails the way play did.
5. **Main first.** The printed clone is main. If the case passes there, it is fixed already: tell your owner that an
   upgrade will bring it, free the claim, and stop.

Next: `develop guide change`.
