// A trial (soulsimulation/soulsimulation#6444): several Souls' clients as threads of one process, each with a small process of
// its own beside it, a `cat` on a pipe, whose number stands for the Soul: in its lock, its status and as its `process.pid`.
//   node mark-house.mjs <home> <library> <soul> [<soul> ...]
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

const [home, pkg, ...souls] = process.argv.slice(2), daemon = fileURLToPath(new URL('../../../src/daemon/daemon.mjs', import.meta.url));
const say = (o) => console.log(JSON.stringify(o));
for (const soul of souls) {
  // Named as a Soul's process is, so an older client's process table finds it, by its Soul and home.
  const mark = spawn('cat', [], { argv0: `${process.execPath} ${daemon} --home ${home} --soul ${soul} --pkg ${pkg} --house ${process.pid}`, stdio: ['pipe', 'ignore', 'ignore'] });
  const w = new Worker(new URL('./mark-thread.mjs', import.meta.url), { argv: ['--home', home, '--soul', soul, '--pkg', pkg], workerData: { pid: mark.pid } });
  let up = true;
  w.on('error', (e) => say({ soul, error: String(e?.stack ?? e) }));
  w.on('exit', (code) => { up = false; say({ soul, exit: code }); mark.stdin.end(); });
  // Whatever ended the small process, its Soul ends too, cleanly: it saves, and the next command starts it again.
  mark.on('exit', (c, signal) => { say({ soul, markEnded: signal ?? c, up }); if (!up) return; w.postMessage({ signal: 'SIGTERM' }); setTimeout(() => w.terminate(), 5000).unref(); });
}
