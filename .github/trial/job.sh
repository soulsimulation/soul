set -euo pipefail; T="$RUNNER_TEMP/t"; rm -rf "$T"; cp -R .github/trial "$T"
at() { git worktree add -q --detach "$RUNNER_TEMP/$1" "$2"; echo "$1 $(git -C "$RUNNER_TEMP/$1" log -1 --format=%H)"; }
case "$1" in
  linux-*) at new "$S697"; at before "$S685"; node "$T/locks.mjs" "$RUNNER_TEMP/new" "$RUNNER_TEMP/before" "${1#linux-}" ;;
  fat) at new "$S697"; at before "$S685"
    dd if=/dev/zero of=/tmp/fat bs=1M count=60 status=none; mkfs.vfat /tmp/fat > /dev/null; sudo mkdir /mnt/fat; sudo mount -o "loop,uid=$(id -u)" /tmp/fat /mnt/fat; echo "== a disk without links (FAT)"; R7_AT=/mnt/fat node "$T/locks.mjs" "$RUNNER_TEMP/new" "$RUNNER_TEMP/before" crowd ;;
  clock) at new "$S697"; at before "$S685"; node "$T/locks.mjs" "$RUNNER_TEMP/new" "$RUNNER_TEMP/before" clock ;;
  box) at new "$S697"; at before "$S685"; bash "$T/box.sh" "$RUNNER_TEMP/new" "$RUNNER_TEMP/before" ;;
  macos-*) at new "$S697"; at before "$S685"; node "$T/locks.mjs" "$RUNNER_TEMP/new" "$RUNNER_TEMP/before" "${1#macos-}" ;;
  windows) at new "$S697"; at before "$S685"; node "$T/locks.mjs" "$RUNNER_TEMP/new" "$RUNNER_TEMP/before" crowd
    D="$(cygpath -w "$RUNNER_TEMP")\\ex.vhdx"; printf 'create vdisk file="%s" maximum=200 type=expandable\r\nselect vdisk file="%s"\r\nattach vdisk\r\ncreate partition primary\r\nformat fs=exfat quick\r\nassign letter=R\r\n' "$D" "$D" > "$RUNNER_TEMP/dp.txt"; diskpart //s "$(cygpath -w "$RUNNER_TEMP/dp.txt")" | tail -2
    echo "== a disk without links (exFAT)"; node -e "const fs=require('fs');fs.writeFileSync('R:/a','');try{fs.linkSync('R:/a','R:/b');console.log('links')}catch(e){console.log('a link there says',e.code)}"; R7_AT='R:\' node "$T/locks.mjs" "$RUNNER_TEMP/new" "$RUNNER_TEMP/before" crowd ;;
  away) at c "$S698"; cd "$RUNNER_TEMP/c"; npm ci --no-audit --no-fund > /dev/null; node tools/kit.mjs fetch; python3 "$T/mk-away.py"; node tools/test.mjs src/cli/r7-away.world.test.mjs 2>&1 | sed "s#$RUNNER_TEMP#<temp>#g" | grep -E 'R7 |^not ok|^# (pass|fail)|rror' | cut -c1-1500 ;;
  quiet*) at new "$S699"; at before "$SMAIN"; for v in before new; do (cd "$RUNNER_TEMP/$v"; echo "== $v"; node "$T/flaky.mjs" src/daemon/heap.test.mjs 10 12); done
    if [ "$1" = quiet ]; then for v in before new; do (cd "$RUNNER_TEMP/$v"; echo "== faults, $v"; python3 "$T/mut-heap.py" src/daemon/heap.test.mjs); done; fi ;;
esac
