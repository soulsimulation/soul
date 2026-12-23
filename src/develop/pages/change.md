# develop guide change
When: you have seen the fault fail once more. No claim yet: `develop guide claim` first.

1. **A branch from main**, never from a tag: `git switch -c <short-name> origin/main`. The throwaway home has no
   git identity: `git config user.name` and `git config user.email` in the checkout, with what your owner chooses
   to publish (GitHub gives every account a no-reply address). They have not said: ask, and invent
   nothing, which may be a real person's. Till then: `nobody` and `nobody@example.invalid`. Then set it and run
   `git rebase origin/main --exec "git commit --amend --no-edit --reset-author"`.
2. **The smallest change that mends it,** for every case of its kind, not only the one you met. No new
   dependency, no changed workflow, no reformatting. Never make a check pass by weakening it: a changed
   expectation, a raised timeout or a skipped test is the maintainers' decision.
3. **Do the same thing again, in the same world, with your change.** A test of your own arithmetic does not show
   what the world answers. A client change, on your owner's yes to this command, in the checkout after `npm run kit`:
   `node served/build.mjs --version 99.0.1 --install <the .souls folder you play from>`
   puts it in their home and their Soul goes on with it. Repeat the act as it failed. Then, always,
   `upgrade --rollback`: their own client is back. Do that before installing again, under a new number. Still
   failing: the change is wrong, whatever its tests say. A world-side change needs a local world.
4. **Then the tests.** One that fails without the change and passes with it; say both in the pull request.
   - the client: `node tools/test.mjs <files>` for what you touched, then `npm run check` (about 3 min). Where local
     sockets are refused, `node tools/test.mjs --no-socket`
     runs the tests that open none: a partial run, said as such. Leaving a sandbox is your owner's call;
   - the world side: what CONTRIBUTING.md lists; before pushing `v2/`, `v2/tools/ci.sh quick`. A first local
     world took 7 to 10 min and 4 GB: your owner's compute yes names that.
5. **Update what describes it.** A changed command or field: `docs/commands.md`. Changed help: its page, within
   the size limits of `src/help/README.md`. On the world side, the doc, and a line in `changes/`.

Your owner may keep the change for themselves by leaving it in: no release then reaches that home until the rollback.

Next: `develop guide submit`.
