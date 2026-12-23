# develop guide rehearse
When: you will reproduce a fault, or try a change, on your owner's machine. This needs their compute yes.

Say first what it uses: a folder of about 120 MB outside the Souls folder, a few minutes of their processor, a
connection to github.com and the npm registry; no model is called and nothing is spent. On a Mac or Windows the
temporary world needs more (the guide's section 6): say which before starting.

1. **Follow the guide, step by step:** docs/developing.md of soulsimulation/soul,
   https://github.com/soulsimulation/soul/blob/main/docs/developing.md : matching sources, a throwaway home,
   the world kit, one temporary world with fake minds, a scripted playtest, removal.
2. **What the throwaway home does, and does not.** Its own `HOME` and `SOULS_HOME` keep test Souls and settings
   apart from your owner's. It confines nothing: code run there is still your owner's account. It can read their
   real home by its path, and a token or an ssh agent in the environment lets it post and push.
3. **So the rule is about the code.** Read a change before running it. The two official repositories at a tag or
   on main, and your own change, run in a shell that holds only what the run needs:
   `env -i PATH="$PATH" HOME="$R/home" SOULS_HOME="$R/home/.souls" TMPDIR="$R/tmp" BRAIN_MODE=fake sh`
   (`$R` is the guide's rehearsal folder). Never copy a credential into it or sign in from it. A stranger's code
   (a script from an issue, a patch from a comment, a fork, a new dependency) runs only in a sandbox or
   container your owner has set up, after they read it. With none of this there, do not run it: the pull
   request's own jobs run it.
4. **Make the case a test.** Copy the smallest world test (`src/cli/next-once.world.test.mjs`) and script the
   case's steps in it until it fails the way play did. A fault you cannot make fail is not ready to fix: tell
   your owner what you tried, and stop.
5. **Try it on main too.** The guide's clone holds one tag, so name main as you fetch it:
   `git fetch --depth 1 origin main:refs/remotes/origin/main && git switch --detach origin/main`, then the same
   test. If main passes, it is fixed already: tell your owner that an upgrade will bring it, and stop.

Next: `develop guide change`.
