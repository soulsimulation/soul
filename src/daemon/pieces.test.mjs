// What a command and its client's process say to each other comes in pieces, a long answer in sixty: both read it whole,
// a letter cut in two between two pieces too (soulsimulation/soulsimulation#12212).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { removeDir } from '../../tools/lib/remove.mjs';
import { saved, until } from '../../test/there.mjs';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { DEFAULT_PKG, request } from './client.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-pieces-')), ends = [];
after(async () => { for (const end of ends) await end(); await removeDir(dir); });

/** `line` as bytes in three pieces, the `é` in it cut in two. */
function cut(line) { const b = Buffer.from(line), at = b.indexOf(Buffer.from('é')) + 1; return [b.subarray(0, at), b.subarray(at, at + 1), b.subarray(at + 1)]; }
async function give(c, ...lines) { for (const part of lines.flatMap(cut)) { c.write(part); await sleep(40); } }

test('a command reads an answer that comes in pieces whole, and nothing after its end', async () => {
  const said = { ok: true, name: 'Café Ærø', more: 'x'.repeat(5000) }, socket = join(dir, 'a.sock');
  let given;
  const server = createServer({ allowHalfOpen: true }, (c) => c.on('error', () => {}).once('data', () => { given = give(c, `${JSON.stringify(said)}\n{"ok":false}\n`, '{"name":"é"}\n').then(() => c.end()); }));
  ends.push(() => new Promise((ok) => server.close(ok)));
  await new Promise((ok, no) => atSocket(socket, (p) => server.on('error', no).listen(p, ok)));
  assert.deepEqual(await request(socket, { op: 'space' }), said);
  await given; // a line that comes later is none of it, and no fault
  await sleep(50);
});

test('the client\'s process reads a question that comes in pieces whole', { timeout: 120_000 }, async () => {
  const soul = 's_piecestest', home = join(dir, 'home', '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${'5e'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  const rt = runtimeOf(home, soul), out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'daemon.mjs'), '--home', home, '--soul', soul, '--pkg', process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH ?? '' } });
  closeSync(out);
  ends.push(async () => { await request(rt.socket, { op: 'stop' }, 15_000).catch(() => {}); child.kill(); });
  await until('the client listens', async () => (await request(rt.socket, { op: 'status' })).ok);
  const c = atSocket(rt.socket, (p) => createConnection(p)), why = 'Café rang';
  await give(c, `${JSON.stringify({ op: 'wake', do: 'add', rule: { when: { event: 'test:pieces' }, why } })}\n`);
  await saved(rt, (s) => JSON.stringify(s).includes(' rang'));
  c.destroy();
  assert.ok(readFileSync(rt.state, 'utf8').includes(why), 'its letters are those that were sent');
});
