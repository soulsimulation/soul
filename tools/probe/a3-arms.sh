# a3-arms.sh <old|new|slow2|slow3> <minutes>: one form of the A3 test, again and again (repeat.mjs: at most 20 times)
set -e
T=src/memory/commands.test.mjs
case "$1" in
  old) git fetch -q --depth 1 origin main && git show FETCH_HEAD:$T > src/memory/arm.test.mjs ;;
  new) cp $T src/memory/arm.test.mjs ;;
  slow*) n=${1#slow}; sed -e "s#^import { ALIASES, rememberIn, searchIn, soulDirOf } from './memory.mjs';#import { ALIASES, rememberIn, searchIn as realSearch, soulDirOf } from './memory.mjs'; const searchIn = (...a) => { for (let k = 1; k < $n; k++) realSearch(...a); return realSearch(...a); };#" $T > src/memory/arm.test.mjs; grep -q realSearch src/memory/arm.test.mjs ;;
esac
node tools/probe/repeat.mjs "$2" A3 src/memory/arm.test.mjs
