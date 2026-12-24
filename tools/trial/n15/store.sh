#!/bin/bash
# A trial, not for main: in this trial's checkout only, a copied world whose folder has a `store` keeps its recorded minutes there. The
# script makes that folder once everything is placed, and restarts the world server.
set -euo pipefail
sed -i -e 's#exec env -i PATH=#exec env -i $([ ! -d "$0/store" ] || echo "WORLDD_STORE=folder:$0/store") PATH=#' v2/tools/dev/run.sh
grep -n 'WORLDD_STORE=folder' v2/tools/dev/run.sh; bash -n v2/tools/dev/run.sh
