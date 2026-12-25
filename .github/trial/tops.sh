set -euo pipefail; T="$RUNNER_TEMP/t"; cp -R .github/trial "$T"; git -c advice.detachedHead=false checkout -q "$MERGE"; git log -1 --format='merge %H'
npm ci --no-audit --no-fund > /dev/null; node tools/kit.mjs fetch
F=$(grep -rl 'a model uploaded and defined with --tops' src --include='*.test.mjs' | head -1); echo "file $F"
for how in frozen frozen frozen as-it-is as-it-is as-it-is; do
  git checkout -q -- src; [ $how = frozen ] && python3 "$T/freeze.py"
  if node tools/test.mjs "$F" > "$RUNNER_TEMP/said" 2>&1; then echo "$how: green"; else echo "$how: RED"; grep -nE -A45 '^not ok|^ *not ok|✖' "$RUNNER_TEMP/said" | cut -c1-500 | head -90; fi
done
