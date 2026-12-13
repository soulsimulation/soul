# The page's worker, as a fixture of the walk

`served/e2e/world.test.mjs` reads the world's public stream as the page does, with the page's own worker. The page
lives in soulsimulation/soulsimulation (`v2/web/src/`), so these eight files are copied from there, unchanged, at the commit
the pinned kit was built from (`kit/kit.json` `commit`, 1e93336b1). They are not the client and are never served.
When `kit.pin.json` moves to a kit built from a later souls commit, copy them again from that commit
(`git show <commit>:v2/web/src/<file>`) in the same pull request.
