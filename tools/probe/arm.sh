# arm.sh <old|new> <minutes> <pattern or -> <file>: today's test file (origin/main's, with today's client) or this branch's, again and again
set -e
if [ "$1" = old ]; then git fetch -q --depth 1 origin main; git show FETCH_HEAD:"$4" > "$4"; echo "ARM old $4"; else echo "ARM new $4"; fi
node tools/probe/repeat.mjs "$2" "$3" "$4"
