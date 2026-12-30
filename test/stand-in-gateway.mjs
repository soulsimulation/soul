// A stand-in gateway for a test of the real client process: no world program, the records and frames are the test's own.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { decode } from '../src/brief/copy.mjs';
import { encode } from '../src/history/day.mjs';

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b));

/**
 * A gateway for one client, on a free port (returned): it signs the client in and answers its syncs from `roots.now`
 * (`{ version, root, records }`). `roots.away` refuses it, `roots.cut()` drops it. A frame of the client's that is no
 * sync (its intents, its subscription) is kept in `roots.sent`, when that is a list; `roots.push(bytes)` sends it one.
 * `roots.signedIn`, when set, is called once it is signed in, before any of its syncs is answered.
 * `roots.resumes`, when true, resumes its stream (`stream.resumed`) and grants its subscriptions at once; `roots.refuses`
 * is how many of its next syncs are refused (`Infinity`: every one). `roots.dialled` holds when each of its
 * sockets came (ms), `roots.refused` when each sync was refused, and `roots.synced` the last socket (1, 2, ...) with a sync answered.
 * `roots.outcome`, when set, is how it answers a sign-in (`token.refused`); `roots.archived`, when true, has its plain
 * address say that the world is archived.
 * `roots.slow`, when set, is how many ms each of its compares waits for its answer.
 * `roots.tell(object)` sends it a text frame, and its own text frames are kept in `roots.told`, when that is a list.
 */
export async function gateway(t, wire, roots) {
  const held = new Set();
  const server = createServer((_req, res) => { res.statusCode = roots.archived ? 410 : 404; res.end(roots.archived ? '{"refused":"world-archived"}' : ''); });
  server.on('upgrade', (req, socket) => {
    if (roots.away) return socket.destroy();
    const dial = (roots.dialled ??= []).push(performance.now());
    roots.cut = () => { for (const s of held) s.destroy(); };
    held.add(socket);
    socket.on('close', () => held.delete(socket)); socket.on('error', () => {});
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const send = (bytes) => {
      const n = bytes.length, head = n < 126 ? Buffer.from([0x82, n]) : n < 65536 ? Buffer.from([0x82, 126, n >> 8, n & 255]) : null;
      assert.ok(head, 'a frame of this small world');
      socket.write(Buffer.concat([head, bytes]));
    };
    roots.push = send;
    roots.tell = (o) => { const text = Buffer.from(JSON.stringify(o)), n = text.length; socket.write(Buffer.concat([n < 126 ? Buffer.from([0x81, n]) : Buffer.from([0x81, 126, n >> 8, n & 255]), text])); };
    let step = 0, data = Buffer.alloc(0);
    const frame = (bytes) => {
      if (step++ === 0) return send(Buffer.from(wire.wireHello()));
      if (step === 2) { send(encode(new Map([[4, roots.outcome ?? (roots.resumes ? 'stream.resumed' : 'stream.snapshot')], ...(roots.tells ? [[5, roots.tells]] : [])]))); return roots.signedIn?.(); }
      const m = decode(bytes), n = m.get(20);
      if (n === undefined) {
        roots.sent?.push(bytes);
        if (roots.resumes && m.has(30)) send(encode(new Map([[31, encode(new Map([[1, 5], [2, new Map([[1, 2]])]]))]])));
        return;
      }
      if (roots.refuses > 0) { roots.refuses--; (roots.refused ??= []).push(performance.now()); return send(encode(new Map([[20, n], [24, 'agent.slow-down']]))); }
      roots.synced = dial;
      const w = roots.now;
      if (m.has(22)) return send(encode(new Map([[20, n], [22, m.get(22).map((h) => w.records.get(Buffer.from(h).toString('hex')) ?? new Uint8Array())]])));
      const compared = encode(new Map([[1, [new Uint8Array(16), [SCOPE, 1], 1, w.version]], [20, n], [21, [w.root]], [25, [[SCOPE, 1]]]]));
      if (roots.slow) setTimeout(() => { if (held.has(socket)) send(compared); }, roots.slow); else send(compared);
    };
    socket.on('data', (chunk) => {
      data = Buffer.concat([data, chunk]);
      while (data.length >= 6) {
        let n = data[1] & 127, at = 2;
        assert.ok(n < 127, 'a frame of this small world');
        if (n === 126) { if (data.length < 8) return; n = data.readUInt16BE(2); at = 4; }
        if (data.length < at + 4 + n) return;
        const op = data[0] & 15, mask = data.subarray(at, at + 4), bytes = Buffer.from(data.subarray(at + 4, at + 4 + n).map((b, k) => b ^ mask[k & 3]));
        data = data.subarray(at + 4 + n);
        if (op === 2) frame(bytes); else if (op === 1) roots.told?.push(JSON.parse(bytes.toString('utf8'))); else if (op === 8) socket.end(); else if (op === 9) socket.write(Buffer.from([0x8a, 0]));
      }
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => { for (const s of held) s.destroy(); server.close(); });
  return server.address().port;
}
