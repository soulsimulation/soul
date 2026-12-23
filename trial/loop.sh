#!/usr/bin/env bash
# Four worlds at a time, for 15 minutes: starts the seeded Souls and stops at the first test.
K=$PWD/kit; export SOULS_REPLICA_PKG=$K/lib
P=$(dirname "$(find "$K" -name worldd -type f | head -1)"); export WORLDD=$P/worldd GATEWAYD=$P/gatewayd TESTWORLD=$P/testworld
export HOME=$(mktemp -d)
node --test --test-name-pattern='^A4:' src/creator/scenes.world.test.mjs > /tmp/first 2>&1 || { cut -c1-400 /tmp/first | tail -60; exit 1; }
red=0; all=0; end=$((SECONDS + 900))
while [ $SECONDS -lt $end ]; do
  pids=()
  for k in 1 2 3 4; do node --test --test-name-pattern='^A4:' --test-reporter=tap src/creator/scenes.world.test.mjs > "/tmp/o$k" 2>&1 & pids+=($!); done
  for k in 1 2 3 4; do all=$((all+1)); if ! wait "${pids[$((k-1))]}"; then red=$((red+1)); if [ $red -le 6 ]; then grep -n "not ok\|error:\|LOG " "/tmp/o$k" | cut -c1-700 | head -60; fi; fi; done
done
echo "RESULT red $red of $all"
[ $red = 0 ]
