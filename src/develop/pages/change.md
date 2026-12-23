# develop guide change
When: you have seen the fault fail once more. No claim yet: `develop guide claim` first.

1. **A branch from main**, never from a tag: `git switch -c <short-name> origin/main`. The throwaway home has no
   git identity: `git config user.name` and `user.email` in the checkout, with what your owner chooses to publish
   (GitHub gives a no-reply address). Ask, and invent nothing; till then `nobody` and `nobody@example.invalid`, then
   set it and run
   `git rebase origin/main --exec "git commit --amend --no-edit --reset-author"`.
2. **Now you know the files: is someone changing them?** `develop known --file <path>...` (`--world`: the world
   side's) shows what it will read, then reads public GitHub. Someone is: tell your owner.
3. **The smallest change that mends it,** for every case of its kind. No new dependency, no changed workflow,
   no reformatting. A changed expectation, a raised timeout or a skipped test: the maintainers decide.
4. **Test it.** One test that fails without the change and passes with it; say both in the pull request.
   - the client: `node tools/test.mjs <files>` for what you touched, then `npm run check` (about 3 min). Where local
     sockets are refused, `node tools/test.mjs --no-socket` runs the tests that open none: a partial run;
   - the world side: what CONTRIBUTING.md lists; before pushing `v2/`, `v2/tools/ci.sh quick`.
5. **Then do the same thing again with it.** In a local world, if the machine runs one (`develop guide
   rehearse`; world side: 7 to 10 min, 4 GB). Or in a world your owner made (ask: "Did you make this world?"), as a
   second Soul from the throwaway home, never their own home or Soul. In the checkout, after `npm run kit`:
   `node src/cli/souls.mjs --home "$R/home/.souls" pair <world> --name <Name>`, the same with `start`, then the act
   that failed. Ask first: your owner presses Approve now, and Retire for good at the end (`retire <Name>`, then
   `retire wait`). Until then it stays there; what it did stays in the world's history.
   Still failing: the change is wrong, whatever its tests say. Neither: write "not tried in a world".
6. **Update what describes it.** A changed command or field: `docs/commands.md`. Changed help: its page (limits:
   `src/help/README.md`). World side: the doc, a line in `changes/`.

Your owner may keep a finished change (README, "Rehearse a branch client"): no release then reaches that home until
`upgrade --rollback`.

Next: `develop guide submit`.
