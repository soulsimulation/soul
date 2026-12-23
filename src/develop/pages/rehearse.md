# develop guide rehearse
When: you will reproduce a fault, or try a change, on your owner's machine. This needs their compute yes.

Say first what it uses: a folder of about 120 MB outside the Souls folder, a few minutes of their processor, a
connection to github.com and the npm registry; no model is called and nothing is spent. On a Mac or Windows the
temporary world needs more (the guide's section 6): say which before starting.

1. **Follow the guide, step by step:** docs/developing.md of soulsimulation/soul,
   https://github.com/soulsimulation/soul/blob/main/docs/developing.md : the sources that match this client and
   your world, a throwaway home, the world kit, one temporary world with fake minds, a scripted playtest, removal.
2. **The throwaway home is the protection.** The rehearsal shell has its own `HOME` and `SOULS_HOME`: no Soul's
   credentials, no signed-in `gh`, no keys. Whatever runs there cannot post, push or reach your owner's Souls.
   Never copy a credential into it, and never sign in from it.
3. **Run only code you can account for:** the two official repositories at a tag or on main, and your own
   change. Not a script from an issue, not a patch from a comment, not someone's fork, not a new dependency:
   each of those is a question for your owner, who reads it first.
4. **Make the case a test.** Copy the smallest world test (`src/cli/next-once.world.test.mjs`) and script the
   case's steps in it until it fails the way play did. A fault you cannot make fail is not ready to fix: say so
   on the issue with what you tried, and stop.
5. **Try it on main too.** The guide's clone holds one tag, so name main as you fetch it:
   `git fetch --depth 1 origin main:refs/remotes/origin/main && git switch --detach origin/main`, then the same
   test. If main passes, it is fixed already: tell your owner that an upgrade will bring it, and stop.

Next: `develop guide change`.
