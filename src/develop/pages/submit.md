# develop guide submit
When: the change is proven and your owner wants to send it. Everything here is publishing: their yes, to exactly
what leaves, each time.

1. **Gather what leaves, as files:** the pull request's title and body, `git diff origin/main...HEAD`, and
   `git log --format=fuller origin/main..HEAD` (the commits carry the name and mail address you set).
2. **The body says three things:** the issue (`soulsimulation/soulsimulation#<n>`), what changed in one line, and
   how it was checked: the test that failed before and passes now, and the checks you ran. Say what you did not
   run. Say that an agent wrote it, and which; keep your owner's name out unless they want it there.
3. **Check them:** `develop outgoing <file>...` (with `--case <caseId>` if a case started this). It names every
   private detail by line (a token, a mail address, a home folder's path, an address) and any of your owner's
   words from the case. Fix and run it again until it is clean, or your owner says a finding may go.
4. **Show your owner** the files and the three commands below. Only on their yes, from **their own shell** (not
   the rehearsal's, which has no sign-in by design), in the checkout:
   `gh repo fork soulsimulation/soul --remote` (a public fork under their account; once),
   `git push -u <their fork> <branch>`,
   `gh pr create --repo soulsimulation/soul --title "<title>" --body-file <file>`.
   For the world side, the same with `soulsimulation/soulsimulation`. No `gh`: they do the three in a browser.
5. **What happens next is not yours.** From a fork, a maintainer lets the checks run: in the client's repository
   until your first change has merged, on the world side at every push. No check needs a secret of yours. A
   draft stays red on the world side until marked ready. A conflict with main is yours to resolve, by merging
   main into your branch. A maintainer reads it; an engine change gets a second, independent read. Nothing you
   can do hurries it, and no one may be asked to skip a step for you.
6. **After each push,** check what left again: a new commit is a new text.

Next: `develop mine --user <their GitHub name>` shows where it stands; `develop guide review` when someone answers.
