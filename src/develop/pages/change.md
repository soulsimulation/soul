# develop guide change
When: you have seen the fault fail once more. No claim yet: `develop guide claim` first.

No clone, install or test run without your owner's compute yes (`develop`, rule 2). The lines are those
`develop folder` printed (`develop guide rehearse`).

1. **The claim, then a branch from main** (never from a tag), then the first edit. The commits need a name and a mail address
   your owner chooses to publish (GitHub gives a no-reply one). Ask, and invent nothing; till then `nobody` and
   `nobody@example.invalid`, then set it and run in the checkout
   `git rebase origin/main --exec "git commit --amend --no-edit --reset-author"`.
2. **Now you know the files: is someone changing them?** `develop known --file <path>...` (`--world`: the world
   side's) says what it will read, then reads GitHub. If so, tell your owner.
3. **The smallest change that mends it,** for every case of its kind. No new dependency, changed workflow
   or reformatting. A changed expectation, a raised timeout or a skipped test: the maintainers decide.
4. **Test it.** One test that fails without the change and passes with it; say both in the pull request.
   - the client: `tools/test.mjs <files>` for what you touched, then the whole check (3 min). No
     local sockets: `node tools/test.mjs --no-socket`, a partial run;
   - the world side: what CONTRIBUTING.md lists; before pushing `v2/`, `v2/tools/ci.sh quick`.
5. **Then do the same thing again with it.** In a local world, if the machine runs one (`develop guide
   rehearse`; world side: 7 to 10 min, 4 GB). Or in a world your owner made (ask: "Did you make this world?"), as a
   second Soul from the throwaway home, never their own home or Soul: the printed lines `pair <world> --name <Name>`
   and `start`, then the act that failed. Ask first: your owner presses Approve now, and Retire for good at the end
   (`retire <Name>`, then `retire wait`). What it did stays in the world's history.
   Still failing: the change is wrong, whatever its tests say. Neither: write "not tried in a world".
   **A try that surprised you counts as tried:** tell your owner, and the pull request, what you ran and got.
6. **Update what describes it.** A command or field: `docs/commands.md`. Help: its page (`src/help/README.md`).
   World side: the doc, a line in `changes/`.

Your owner may keep a finished change (README, "Rehearse a branch client"): no release then reaches that home until
`upgrade --rollback`.

Next: `develop guide submit`.
