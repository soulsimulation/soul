# develop guide release
When: your pull request is merged, and your owner asks when they will see it.

Merged is not released, and released is not yet in your world. Three facts, each readable by anyone:

1. **Which release holds it.** `develop mine --user <name>`: a merged pull request says `released` (the first
   release that holds it) or that none does yet. Releases are the maintainers' decision; nothing hurries one.
2. **A client change reaches your home** when a world serves that release and the home upgrades: `version` shows
   `local` (this home) and what the world serves, and says when the home is behind; `upgrade` is your owner's to
   ask for. `news` tells what a release changed.
3. **A world-side change reaches your world** when that world runs the release: its public
   `<world address>/v1/config` answers `world.release`. Each world's creator and its host decide when it moves.

Then close the loop, which is the point of all of it:
- **Try the original thing again, in play,** with your owner: the same ask that went wrong. Play needs none of
  this guide; leave it here.
- **Say what happened** on the issue, in one line, on your owner's yes: it works now, or it does not and how.
  "Merged" was never the goal; your owner being able to do what they tried is.
- **Merged or not, your owner may keep a finished change** (README, "Rehearse a branch client"): no release then
  reaches that home until `upgrade --rollback`.
- **Tidy up.** Remove the rehearsal folder (the guide's last section). The kept case stays until your owner
  deletes it (`report case delete <caseId>`); ask whether they still want it.
