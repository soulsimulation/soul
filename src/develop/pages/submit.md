# develop guide submit
When: the change is proven and your owner wants to send it. The issue has no claim from their account yet: that
comes first (`develop guide claim`). Everything here is publishing: their yes, to exactly what leaves, each time.

1. **Tried in which world, or why not?** Settle it before you write (`develop guide change`, step 5).
2. **Gather what leaves, as files:** the pull request's title and body, `git diff origin/main...HEAD`, and
   `git log --format=fuller origin/main..HEAD` (the commits carry the name and mail address you set).
3. **The body says three things:** the issue (`soulsimulation/soulsimulation#<n>`), what changed in one line, and
   how it was checked: the same act before and after, in which world, and the tests. Say what you did not run, what you
   tried that surprised you, and that an agent wrote it; claim no review your owner did not make, and keep
   their name out unless they want it.
4. **Check them:** `develop outgoing <file>`, run where your owner's home is found, with every file named. It
   reads every line and names each private detail by line (a token, a mail address, a home path) and
   your owner's words from a kept case. Fix and run it again until it finds nothing and has read everything, or
   your owner, shown a finding, says it may go. Show them its `cannot` list: what it does not see is yours to read.
5. **Show your owner** the files and the three commands below. Only on their yes, from **their own shell**, in
   the checkout. Not the rehearsal's: it is not a wall (a keychain helper or an ssh key on disk can still sign
   in from it), so never push or post from it:
   `gh repo fork soulsimulation/soul --remote` (public, under their account; once),
   `git push -u <their fork> <branch>`,
   `gh pr create --repo soulsimulation/soul --title "<title>" --body-file <file>`.
   For the world side, the same with `soulsimulation/soulsimulation`. No `gh`: they do the three in a browser.
6. **What happens next is not yours.** From a fork, a maintainer lets the checks run: in the client's repository
   until your first change has merged, on the world side at every push. No check needs a secret of yours. A conflict with main is yours: merge main
   into your branch. A maintainer reads it; no one may be asked to skip a step.
7. **After each push,** check what left again: a new commit is a new text.

Next: `develop mine --user <their GitHub name>` shows where it stands; `develop guide review` when someone answers.
