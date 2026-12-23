# develop guide change
When: the fault fails in a test of yours on main. Still inside the rehearsal folder and its throwaway home.

1. **A branch from main**, never from a tag: `git switch -c <short-name> origin/main`. The throwaway home has no
   git identity: `git config user.name` and `git config user.email` in the checkout, with what your owner chooses
   to publish (GitHub gives every account a no-reply address). They have not said: ask, and invent
   nothing, which may be a real person's. Till then: `nobody` and `nobody@example.invalid`. Then set it and run
   `git rebase origin/main --exec "git commit --amend --no-edit --reset-author"`.
2. **The smallest change that makes your test pass.** Fix the cause for every case of its kind, not only the one
   you met; leave everything else as it is. No new dependency, no changed workflow, no reformatting.
3. **Never make a check pass by weakening it.** A changed expectation, a raised timeout, a skipped test or a
   moved baseline is the maintainers' decision, the reason said in the pull request.
4. **Prove it both ways.** Your test fails without the change and passes with it; say both in the pull request.
   Then the repository's check:
   - the client: the tests of what you touched, by name (`node tools/test.mjs <files>`), then its whole check
     (`npm run check`, about 3 min). A guard keeps each test out of your owner's home (its limits:
     `docs/developing.md`). Where local sockets are refused, `node tools/test.mjs --no-socket`
     runs the tests that open none: a partial run, said as such. Leaving a sandbox is your owner's call;
   - the world side: the checks CONTRIBUTING.md lists for what you touched; before pushing a `v2/` change,
     `v2/tools/ci.sh quick`. A first local world took 7 to 10 min and 4 GB, its tests far more
     (`docs/developing.md`): your owner's compute yes names that.
5. **Update what describes it.** A changed command or field: `docs/commands.md`. Changed help: its page, within
   the size limits of `src/help/README.md`. On the world side, the doc that describes the behaviour, and a line
   in `changes/` if a player would notice.
6. **Keeping it for yourselves.** If it will not be sent, or while it waits, your owner may run their own client:
   the client README's "Rehearse a branch client" installs a branch build into a home. It changes that home
   alone, until the next `upgrade`, and no world. A world-side change cannot be kept this way.

Next: `develop guide submit`.
