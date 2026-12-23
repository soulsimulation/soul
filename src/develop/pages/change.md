# develop guide change
When: you have seen the fault fail once more. No claim yet: `develop guide claim` first.

1. **A branch from main**, never from a tag: `git switch -c <short-name> origin/main`. The throwaway home has no
   git identity: `git config user.name` and `git config user.email` in the checkout, with what your owner chooses
   to publish (GitHub gives every account a no-reply address). They have not said: ask, and invent
   nothing. Till then: `nobody` and `nobody@example.invalid`. Then set it and run
   `git rebase origin/main --exec "git commit --amend --no-edit --reset-author"`.
2. **The smallest change that mends it,** for every case of its kind, not only the one you met. No new
   dependency, no changed workflow, no reformatting. Never make a check pass by weakening it: a changed
   expectation, a raised timeout or a skipped test is the maintainers' decision.
3. **Test it.** One test that fails without the change and passes with it; say both in the pull request.
   - the client: `node tools/test.mjs <files>` for what you touched, then `npm run check` (about 3 min). Where local
     sockets are refused, `node tools/test.mjs --no-socket`
     runs the tests that open none: a partial run, said as such;
   - the world side: what CONTRIBUTING.md lists; before pushing `v2/`, `v2/tools/ci.sh quick`.
4. **Then do the same thing again with it.** A test of yours does not show what a world answers. In a local world, where
   the machine runs one (`develop guide rehearse`; a world-side change: 7 to 10 min and 4 GB at first). Else in the
   world where it went wrong, as a second Soul from the throwaway home, never your owner's own home or Soul. In the
   checkout, after `npm run kit`:
   `node src/cli/souls.mjs --home "$R/home/.souls" pair <world> --name <Name>`, the same with `start`, then the act
   that failed. Ask first: your owner presses Approve now, and Retire for good at the end (`retire <Name>`, then
   `retire wait`). Until then that Soul stays there; what it did stays in the world's history.
   Still failing: the change is wrong, whatever its tests say. Neither way open: write "not tried in a world".
5. **Update what describes it.** A changed command or field: `docs/commands.md`. Changed help: its page, within
   the size limits of `src/help/README.md`. World side: the doc, a line in `changes/`.

Your owner may keep a finished change (README, "Rehearse a branch client"): no release then reaches that home until
`upgrade --rollback`.

Next: `develop guide submit`.
