// A refused sync counts as a failed try. A stream that resumes is current at its sign-in, before its copy was compared;
// when the gateway then refused each sync, the count of tries began again at every sign-in and the client dialled every
// 100 ms or so for as long as that lasted. The count now goes back to 0 only once the copy is whole. A real client
// process, a stand-in gateway; the waits are the client's own, as its log says them.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gateway } from '../../test/stand-in-gateway.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { encode } from '../history/day.mjs';
import { runtimeOf } from '../home/home.mjs';
import { DEFAULT_PKG, request } from './client.mjs';
import { WAIT_FIRST, WAIT_MOST } from './reconnect.mjs';

const HEX = '2b'.repeat(16), SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1');
const map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v])), id = (n) => [SCOPE, n];
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
/** The longest wait after a first drop: its bound, spread by a tenth. */
const AT_ONCE = WAIT_FIRST * 1.1;

/** The least world: a ground and this Soul's body. */
function world() {
  const records = new Map();
  const put = (n, kind, parent, children = [], links = []) => {
    const bytes = encode(new Map([[1, id(n)], [2, kind], ...(parent ? [[3, id(parent)]] : []), [5, map({ 1: 1 })], [6, new Map()], [7, map({ 2: [n * 1_000_000, 0, 0] })], ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  return { version: 1, root: Uint8Array.from(put(1, 'eden:ground', null, [put(4, 'souls:body', 1, [], [[1, map({ 1: 'souls:body-of', 2: [id(4), id(90)] })]])])), records };
}

/** A client of Wren's whose copy is whole, and whose gateway resumes its stream from here on. */
async function client(t) {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const roots = { now: world() }, port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'refused-sync-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  const url = `127.0.0.1:${port}/`;
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://${url}`, gateway: `ws://${url}` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${HEX}-90.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  const out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake' } });
  closeSync(out);
  const gone = new Promise((ok) => child.on('exit', ok));
  t.after(async () => { await request(rt.socket, { op: 'stop' }, 15_000).catch(() => child.kill()); await gone; await removeDir(root); });
  const log = () => readFileSync(rt.log, 'utf8');
  const until = async (what, f) => {
    for (const end = Date.now() + 30_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${log().slice(-1500)}`);
      await new Promise((ok) => setTimeout(ok, 10));
    }
  };
  /** The waits before each new socket so far, ms. */
  const waits = () => [...log().matchAll(/socket closed .*; again in (\d+) ms/g)].map((m) => Number(m[1]));
  /** Connected on its `dials`th socket, and that socket's sync has made the copy whole. */
  const whole = (dials) => until(`whole on socket ${dials}`, async () => {
    const s = await request(rt.socket, { op: 'status' }, 15_000);
    return roots.dials === dials && s.connected && !s.syncing && (dials === 1 || s.follows > seen) && ((seen = s.follows), true);
  });
  let seen = 0;
  await whole(1);
  roots.resumes = true;
  return { roots, until, waits, whole, log };
}

test('a gateway that refuses every sync is tried after longer and longer waits, up to the usual 5 s, though it resumes the stream each time', async (t) => {
  const c = await client(t);
  c.roots.refuses = Infinity;
  c.roots.cut();
  // the drop, then six refused syncs: 0.1, 0.2, 0.4, 0.8, 1.6, 3.2 s, then the usual most
  const waits = await c.until('seven waits', () => c.waits().length >= 7 && c.waits());
  for (const [k, w] of waits.slice(0, 7).entries()) {
    const bound = Math.min(WAIT_MOST, WAIT_FIRST * 2 ** k);
    assert.ok(w >= bound * 0.9 - 1 && w <= bound * 1.1 + 1, `wait ${k + 1} is ${w} ms, its bound ${bound} ms (${waits.join(', ')})`);
  }
  assert.ok(c.log().match(/signed in: stream\.resumed/g).length >= 6, 'each try resumed the stream');
  assert.ok(c.log().match(/sync refused; reconnecting/g).length >= 6, 'and its sync was refused');
  // Taken again, the copy is whole on the next socket, and the count begins anew
  c.roots.refuses = 0;
  await c.whole(c.roots.dials + 1);
  const before = c.waits().length;
  c.roots.cut();
  assert.ok(await c.until('the next wait', () => c.waits()[before]) <= AT_ONCE, `a drop after a whole copy is tried at once: ${c.waits().join(', ')}`);
});

test('one refused sync is tried again at once, and so is a plain dropped line, each time', async (t) => {
  const c = await client(t);
  for (let k = 0; k < 3; k++) {
    c.roots.cut();
    await c.whole(k + 2);
    assert.equal(c.waits().length, k + 1);
    assert.ok(c.waits()[k] <= AT_ONCE, `drop ${k + 1} waited ${c.waits()[k]} ms`);
  }
  // Connected, its copy whole: the stream says it missed something, and the compare that follows is refused once
  c.roots.refuses = 1;
  c.roots.push(encode(new Map([[31, encode(new Map([[1, 8]]))]])));
  await c.whole(5);
  assert.equal(c.log().match(/sync refused; reconnecting/g).length, 1);
  assert.equal(c.waits().length, 4, c.waits().join(', '));
  assert.ok(c.waits()[3] <= AT_ONCE, `after one refused sync it waited ${c.waits()[3]} ms`);
});
