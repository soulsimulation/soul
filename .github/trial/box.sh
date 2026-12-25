# a home kept on a volume; its first container is killed while a client changes config.json, a second one is started on it
set -uo pipefail; N=$1; B=$2; W="$RUNNER_TEMP/box"; mkdir -p "$W"
cat > "$W/hold.mjs" <<'E'
import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module'; const [src, home, name, slow] = process.argv.slice(2), w = fs.writeFileSync;
fs.writeFileSync = (p, ...r) => { if (slow && /config\.json\.\d+\.tmp$/.test(String(p))) { fs.writeSync(1, 'slow ' + process.pid + '\n'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60_000); } return w(p, ...r); }; syncBuiltinESMExports();
const { openHome } = await import(src + '/src/soul/home.mjs'), t = performance.now(); try { openHome(home).ensureWorld('https://' + name + '.example'); console.log(name, 'kept after', Math.round(performance.now() - t), 'ms'); } catch (e) { console.log(name, 'refused', e.code, String(e.message).slice(0, 110), 'after', Math.round(performance.now() - t), 'ms'); }
E
for img in node:22-slim node:22-alpine node:22; do docker pull -q $img > /dev/null; for v in "before $B" "new $N"; do set -- $v; H="$W/h-$1-${img//[:.]/-}"; mkdir -p "$H/.souls"; echo '{"worlds":{},"souls":{}}' > "$H/.souls/config.json"; chmod -R 777 "$H"
  R="-v $W:/box -v $2:/src:ro -v $H:/h -e HOME=/h"
  docker run -d --name c1 $R $img sh -c 'sleep 1 & node /box/hold.mjs /src /h/.souls first slow & wait' > /dev/null; for i in $(seq 40); do docker logs c1 2>&1 | grep -q slow && break; sleep 0.5; done; P=$(docker logs c1 2>&1 | head -1); docker kill c1 > /dev/null; docker rm c1 > /dev/null
  sleep 6; echo "  $img, $1: killed '$P', lock left: $(ls -A "$H/.souls" | grep -c '^\.lock$')"; docker run --rm $R $img sh -c 'for i in 1 2 3 4 5 6 7 8 9 10 11 12; do sleep 100 & done; sleep 3; node /box/hold.mjs /src /h/.souls a; node /box/hold.mjs /src /h/.souls b' 2>&1 | sed 's/^/    /'
done; done

echo "== one container that stays (its first program is tail, as many are kept open): the client in it is killed, then two more are run in it"
for img in node:22-slim node:22; do for v in "before $B" "new $N"; do set -- $v; H="$W/t-$1-${img//[:.]/-}"; mkdir -p "$H/.souls"; echo '{"worlds":{},"souls":{}}' > "$H/.souls/config.json"; chmod -R 777 "$H"
  docker run -d --name c2 -v "$W:/box" -v "$2:/src:ro" -v "$H:/h" -e HOME=/h $img tail -f /dev/null > /dev/null
  docker exec c2 sh -c 'node /box/hold.mjs /src /h/.souls first slow > /tmp/o 2>&1 &' ; for i in $(seq 40); do docker exec c2 grep -q slow /tmp/o && break; sleep 0.5; done; P=$(docker exec c2 sh -c 'cut -d" " -f2 /tmp/o'); docker exec c2 sh -c "kill -9 $P"; sleep 4
  echo "  $img, $1: killed $P, now $(docker exec c2 sh -c "grep State /proc/$P/status" | tr '\t' ' ')"; for n in a b; do docker exec c2 node /box/hold.mjs /src /h/.souls $n 2>&1 | sed 's/^/    /'; done; docker rm -f c2 > /dev/null
done; done
