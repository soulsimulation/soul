// A bare pipe server and its clients, none of the client's own code: does an answered request ever close with no answer?
import { createServer, createConnection } from 'node:net';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const name = process.platform === 'win32' ? '\\\\.\\pipe\\micro-' + (process.argv[3] ?? process.pid) : '/tmp/micro-' + (process.argv[3] ?? process.pid);
if (process.argv[2] === 'serve') {
  let n = 0;
  const s = createServer((c) => { n++; let b = ''; c.on('error', () => {}); c.on('data', (d) => { b += d; if (b.includes('\n')) { const w = Number(b); if (w) setTimeout(() => c.write('{"ok":true}\n'), w); else c.write('{"ok":true}\n'); } }); });
  s.listen(name, () => process.send('up'));
  process.on('message', () => { process.send({ n }); setTimeout(() => process.exit(0), 50); });
} else {
  const server = fork(fileURLToPath(import.meta.url), ['serve', String(process.pid)]); await new Promise((ok) => server.once('message', ok));
  const counts = {}, one = (beside, wait) => new Promise((ok) => {
    const c = createConnection(name); let b = '', done = false; const end = (w) => { if (done) return; done = true; const k = `${beside} at once, answer after ${wait} ms: ${w}`; counts[k] = (counts[k] ?? 0) + 1; ok(); };
    c.on('connect', () => c.write(wait + '\n')); c.on('data', (d) => { b += d; if (b.includes('\n')) { c.end(); end('answered'); } }); c.on('error', (e) => end(e.code)); c.on('close', () => end('CLOSED UNANSWERED')); setTimeout(() => end('no answer in 20 s'), 20_000).unref();
  });
  const until = Date.now() + Number(process.argv[2]) * 1000;
  while (Date.now() < until) for (const beside of [1, 2, 8]) for (const wait of [0, 5]) await Promise.all(Array.from({ length: beside }, () => one(beside, wait)));
  for (const [k, v] of Object.entries(counts)) console.log('MICRO', k, v);
  server.send('end');
}
