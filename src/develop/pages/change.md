# develop guide change
When: you saw the fault fail once more. No claim yet: `develop guide claim` first.

No clone, install or test run without your owner's compute yes (`develop`, rule 2). Lines: `develop folder`.

1. **The claim, then a branch from main**, then the first edit. The commits need a name and a mail address
   your owner chooses to publish (GitHub has a no-reply one). Ask, and invent nothing; till then `nobody` and
   `nobody@example.invalid`, then set it and run in the checkout
   `git rebase origin/main --exec "git commit --amend --no-edit --reset-author"`.
2. **Is someone changing these files?** `develop known --file <path>...` (`--world`: the world
   side's). If so, tell your owner.
3. **The smallest change that mends it,** for every case of its kind. No new dependency, workflow change or
   reformatting. A changed expectation, a raised timeout or a skipped test: maintainers decide.
   Before you change what a tool prints, look for what reads it. A second fault on the way: name it in the
   pull request or its own issue, and leave it.
4. **Test it.** One test that fails without the change and passes with it; say both.
   - the client: `tools/test.mjs <files>` for what you touched. The pull request's jobs run the whole
     check; here if you like (3 to 5 min; `ps` refused: `docs/developing.md`). No local sockets:
     `node tools/test.mjs --no-socket`, a partial run;
   - the world side: what CONTRIBUTING.md lists; before pushing `v2/`, `v2/tools/ci.sh quick`.
5. **Then do the same thing again with it.** In a local world, if it runs here (`develop guide
   rehearse`; the engine: `develop guide engine`). Or in a world your owner made (ask: "Did you make this world?"), as a
   second Soul from the throwaway home, never their own home or Soul: the printed lines `pair <world> --name <Name>`
   and `start`, then the act that failed. Ask first: your owner presses Approve now, and Retire for good at the end
   (`retire <Name>`, then `retire wait`). What it did stays in the world's history.
   Still failing: the change is wrong. Neither: write "not tried in a world".
   **A try that surprised you counts as tried:** tell your owner, and the pull request, what you ran and got.
6. **Update what describes it.** Client: `docs/commands.md`, help's page. World side: the doc; a line in `changes/`
   if players will notice. If not (a tool, a test), write "needs `no-changelog`" in the pull request: a maintainer
   sets it.

Next: `develop guide submit`.
