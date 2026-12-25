set -euo pipefail; T="$RUNNER_TEMP/t"; cp -R .github/trial "$T"; git -c advice.detachedHead=false checkout -q "$RUNNER694"; git log -1 --format='runner %H'; uname -a | cut -c1-60; cat /proc/sys/kernel/pid_max 2>/dev/null || sysctl kern.maxproc
npm ci --no-audit --no-fund > /dev/null; node tools/kit.mjs fetch; node "$T/pids.mjs" "$PWD"
node tools/test.mjs tools/test-ends.test.mjs > "$RUNNER_TEMP/said" 2>&1 && echo "its own test: green" || echo "its own test: RED"; grep -nE '^(#|ℹ) (tests|pass|fail|skipped)|^not ok|✖|ended|AssertionError' "$RUNNER_TEMP/said" | head -20
