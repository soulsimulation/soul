# stall-ends.sh: the fault stall.test.mjs met, put in: a daemon that ends silently before it listens; today's test, then this branch's
set -e
T=src/daemon/stall.test.mjs; cp $T .stall-new; cp src/daemon/daemon.mjs .daemon-kept
node -e "const fs=require('fs'),p='src/daemon/daemon.mjs';const s=fs.readFileSync(p,'utf8'),a='atSocket(rt.socket, (path) => server.listen(';if(!s.includes(a))throw 1;fs.writeFileSync(p,s.replace(a,'if (process.argv.includes(\"--soul\")) process.kill(process.pid, \"SIGKILL\");\n'+a))"
git fetch -q --depth 1 origin main
for v in old new; do echo "ARM stall-ends $v"; if [ $v = old ]; then git show FETCH_HEAD:$T > $T; else cp .stall-new $T; fi; node --test --test-name-pattern="8523" $T 2>&1 | grep -E "duration_ms|error:|ended as it started|within 60 s|^. (pass|fail)|^# (pass|fail)" | head -12 || true; done
cp .stall-new $T; cp .daemon-kept src/daemon/daemon.mjs; rm -f .stall-new .daemon-kept
