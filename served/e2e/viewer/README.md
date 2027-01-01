# The page's worker, as a fixture of the walk

`served/e2e/world.test.mjs` reads the world's public stream as the page does, with the page's own worker. The page
lives in soulsimulation/soulsimulation, so these eight files are copied from there, unchanged, at commit 1e93336b1
(`git show 1e93336b1:v2/web/src/<file>`). They are not the client and are never served.
When a kit's world changes what a viewer must read, this walk fails: take the change over then, in the pull request that
moves `kit.pin.json`. The page's reader now is `apps/web/src/v2-engine/source/` there.
