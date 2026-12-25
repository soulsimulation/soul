set -euo pipefail; T="$RUNNER_TEMP/t"; cp -R .github/trial "$T"; git -c advice.detachedHead=false checkout -q "$MERGE"; git log -1 --format='merge %H'
npm ci --no-audit --no-fund > /dev/null; node tools/kit.mjs fetch; python3 "$T/freeze.py"; git diff --stat
FILES=$(git ls-files 'src/creator/*.world.test.mjs' src/brief/inside.world.test.mjs src/mcp/resolve.world.test.mjs src/daemon/applied.world.test.mjs src/daemon/own-link.world.test.mjs | grep -v clean-names || true)
node tools/test.mjs $FILES > "$RUNNER_TEMP/said" 2>&1 && echo "the creator's tests on frozen nodes: green" || echo "the creator's tests on frozen nodes: RED"
grep -nE '^# (tests|pass|fail)|^not ok|R7:|not extensible|read only|Cannot (assign|add|delete)' "$RUNNER_TEMP/said" | head -40; git checkout -q -- src
echo "== soul #694, #693 on the merge"; git -c user.name=trial -c user.email=trial@example.invalid merge -q --no-edit "$RUNNER694" 4dc2524f286086f15abba638a5f8a01df3bef9f0 2>&1 | tail -3 || true
git diff --name-only --diff-filter=U; node tools/test.mjs tools/test-ends.test.mjs tools/test-sockets.test.mjs src/soul/clean.test.mjs src/daemon/ops-creator.test.mjs > "$RUNNER_TEMP/said" 2>&1 && echo green || echo RED; grep -nE '^# (tests|pass|fail)|^not ok|ended' "$RUNNER_TEMP/said" | head -20
