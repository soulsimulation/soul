#!/bin/bash
# A trial, not for main: in this trial's checkout only, each copied world keeps a store beside it, so it writes its recorded minutes.
set -euo pipefail
sed -i -e 's|HOME="$0/home" TMPDIR|WORLDD_STORE="folder:$0/store" HOME="$0/home" TMPDIR|' -e 's|mkdir -p "$DIR/home" "$DIR/tmp"|mkdir -p "$DIR/home" "$DIR/tmp" "$DIR/store"|' v2/tools/dev/run.sh
git diff --stat; [ "$(grep -c '\$0/store\|\$DIR/store' v2/tools/dev/run.sh)" = 2 ]
