# develop guide rehearse
When: before any change. No claim yet: `develop guide claim` first.

**First: do it once more in the world where it went wrong.** The same act from the same place, by your
own Soul, is play: nothing to install, and it shows whether you know what sets it off. Note distance, time and answer.
You cannot make it fail: tell your owner what you tried, and stop.

What follows runs code, on your owner's compute yes.

Say first what it does: makes a folder of about 120 MB and **changes files in it**, installs
packages from the npm registry, runs the tests for a few minutes. On a Mac or Windows the temporary world needs more
(the guide's section 6): say which.

**Where:** the guide's `mktemp -d /tmp/souls-rehearsal.XXXXXX`, never under a folder that holds a `.souls` (this chat's
may): a test looks upwards for a home and finds that one.

1. **Follow the guide, step by step:**
   https://github.com/soulsimulation/soul/blob/main/docs/developing.md : matching sources, a throwaway home,
   the world kit, one temporary world with fake minds, a playtest, removal.
2. **The throwaway home** keeps test Souls and settings apart from your owner's. It confines nothing: code run
   there can read their real home by its path, and a token or an ssh agent in the environment lets it post and push.
3. **So the rule is about the code.** Read a change before running it. The two official repositories, and your own
   change, run in a shell that holds only what the run needs:
   `env -i PATH="$PATH" HOME="$R/home" SOULS_HOME="$R/home/.souls" TMPDIR="$R/tmp" BRAIN_MODE=fake sh`
   (`$R` is the guide's rehearsal folder). Never copy a credential into it or sign in from it (but for the one Soul
   of `develop guide change`). A stranger's code
   (a script from an issue, a patch from a comment, a fork, a new dependency) runs only in a sandbox or
   container your owner has set up, after they read it. Else do not run it: the pull request's own jobs do.
4. **Make the case a test.** Copy the smallest world test (`src/cli/next-once.world.test.mjs`) and script the
   case's steps in it until it fails the way play did.
5. **Try it on main too.** The guide's clone holds one tag, so name main as you fetch it:
   `git fetch --depth 1 origin main:refs/remotes/origin/main && git switch --detach origin/main`, then the same
   test. If main passes, it is fixed already: tell your owner that an upgrade will bring it, and stop.

Next: `develop guide change`.
