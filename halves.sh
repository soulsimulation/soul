#!/usr/bin/env bash
# Trial: which file ends the program of repeat.test / first-read.test. $1: whole | before | after. Node runs named files in
# alphabetical order, as the red jobs did, so a part is cut at its victim: the files before it, or those after it.
set -u
half=$1; end=$((SECONDS + 1000)); k=0
beside() { while [ ! -e "$RUNNER_TEMP/stop" ]; do for v in repeat first-read; do node tools/test.mjs --no-world src/daemon/$v.test.mjs > beside.txt 2>&1 || { echo "RED BESIDE pass $k $v"; grep -aE "^not ok|code: '|error:" beside.txt | head -5; }; n=$((${n:-0}+1)); echo $n > "$RUNNER_TEMP/beside-count"; done; done; }
pass() { # part, victim
  k=$((k+1)); export WHOLOG="$RUNNER_TEMP/who/$k.txt"; : > "$WHOLOG"
  node tools/test.mjs --no-world --part=$1/3 --list | sed -n 's/^run   //p' | LC_ALL=C sort > all.txt
  case $half in whole) cp all.txt set.txt;; before) awk -v v="src/daemon/$2.test.mjs" '$0<v' all.txt > set.txt;; after) awk -v v="src/daemon/$2.test.mjs" '$0>v' all.txt > set.txt;; esac
  rm -f "$RUNNER_TEMP/stop" "$RUNNER_TEMP/beside-count"; loop=none
  if [ "$half" != whole ] || [ $k -gt 2 ]; then beside & loop=$!; fi
  t=$SECONDS; node tools/test.mjs --no-world $(cat set.txt) > out.txt 2>&1; c=$?
  touch "$RUNNER_TEMP/stop"; [ $loop = none ] || wait $loop
  echo "PASS $k part $1 $half: $(wc -l < set.txt) files, exit $c, $((SECONDS - t)) s, victims beside it: $(cat "$RUNNER_TEMP/beside-count" 2>/dev/null || echo 0)"
  grep -aE "^not ok|code: '|ended with code" out.txt | head -12
  node who.mjs "$WHOLOG" | cut -c1-600 | head -120
}
mkdir -p "$RUNNER_TEMP/who"
while [ $SECONDS -lt $end ]; do pass 1 repeat; [ $SECONDS -lt $end ] && pass 2 first-read; done
exit 0
