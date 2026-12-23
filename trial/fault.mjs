// Which answers end a Node process when the other side closes: a stand-in server, 60 requests a case.
import { createServer } from 'node:net';
let died = 0;
process.on('uncaughtException', (e) => { if (/this\.paused/.test(e.message)) died++; else console.log('other', e.code ?? e.message); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
console.log(`${process.version} undici ${process.versions.undici}`);
const CASES = process.env.CASES ?? 'all';
// how: `close` = connection: close and FIN with the last byte; `stop` = a kept connection the server ends with the last
// byte (a gateway stopping); `idle` = a kept connection ended 60 ms after the answer.
for (const how of ['close', 'stop', 'idle']) for (const size of [40, 60_000, 65_536, 200_000, 3_000_000]) {
  const row = [];
  for (const read of ['read', 'late', 'cancel', 'unread']) {
    const srv = createServer((s) => { s.on('error', () => {}); s.on('data', () => {
      s.write(`HTTP/1.1 ${read === 'read' ? 200 : 404} X\r\ncontent-length: ${size}\r\n${how === 'close' ? 'connection: close\r\n' : ''}\r\n`);
      s.write(Buffer.alloc(size, 97)); if (how === 'idle') setTimeout(() => s.end(), 60); else s.end();
    }); });
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    const url = `http://127.0.0.1:${srv.address().port}/`; died = 0; const held = [];
    for (let k = 0; k < 60; k++) {
      try {
        const r = await fetch(url, { headers: how === 'close' ? { connection: 'close' } : {}, signal: AbortSignal.timeout(300) }); held.push(r);
        if (read === 'read') await r.arrayBuffer(); else if (read === 'late') { await sleep(20); await r.arrayBuffer(); } else if (read === 'cancel') await r.body?.cancel();
        else await sleep(how === 'idle' ? 80 : 15);
        if (how === 'idle' && read !== 'unread') await sleep(70);
      } catch { /* the time ran out or the connection ended: the case is whether the process does */ }
    }
    await sleep(30); row.push(`${read} ${died}`); srv.close();
  }
  console.log(`${process.version} ${how} ${size}: of 60 died: ${row.join(', ')}`);
}
process.exit(0);
