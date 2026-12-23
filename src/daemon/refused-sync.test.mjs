// A refused sync counts as a failed try. A stream that resumes is current at its sign-in, before its copy was compared;
// when the gateway then refused each sync, the count of tries began again at every sign-in and the client dialled every
// 100 ms or so for as long as that lasted. The count now goes back to 0 only once the copy is whole. A real client
// process, a stand-in gateway, which says when each socket came. A wait is never held to be short by the clock of a busy
// machine: a count that did not go back would make it seconds long after a few rounds.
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
/** Rounds after which a count that never went back would wait at least 0.9 * WAIT_MOST, and what is far under that, ms. */
const ROUNDS = 7, SOON = 2000;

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
  /** Connected on its latest socket, and a sync answered on that socket has made the copy whole. */
  const whole = () => until('whole again', async () => {
    const dial = roots.dialled?.length, s = await request(rt.socket, { op: 'status' }, 15_000);
    return dial > 0 && roots.synced === dial && roots.dialled.length === dial && s.connected && !s.syncing;
  });
  /** From `f()`, which costs the client its socket, until its next one, ms; the copy is whole again after it. */
  const back = async (f) => {
    const n = roots.dialled.length, from = performance.now();
    f();
    await until('the next socket', () => roots.dialled.length > n);
    await whole();
    return roots.dialled[n] - from;
  };
  await whole();
  roots.resumes = true;
  return { roots, until, whole, back, log };
}

test('a gateway that refuses every sync is tried after longer and longer waits, up to the usual 5 s, though it resumes the stream each time', async (t) => {
  const { roots, until, whole, back, log } = await client(t);
  roots.refuses = Infinity;
  const first = roots.dialled.length; // the next socket is the first whose sync is refused
  roots.cut();
  await until('seven refused syncs', () => roots.refused?.length >= ROUNDS);
  assert.equal(roots.dialled.length, first + ROUNDS, 'one sync on each socket');
  // The drop itself waited WAIT_FIRST; each refusal after it is one more failed try
  for (let k = 0; k < ROUNDS - 1; k++) {
    const waited = roots.dialled[first + k + 1] - roots.refused[k], bound = Math.min(WAIT_MOST, WAIT_FIRST * 2 ** (k + 1));
    assert.ok(waited >= bound * 0.9 - 2 && waited <= bound * 1.1 + SOON, `after refusal ${k + 1} it waited ${Math.round(waited)} ms, its bound ${bound} ms`);
  }
  assert.match(log(), /signed in: stream\.resumed/);
  // Taken again, the copy is whole on the next socket, and the count begins anew
  roots.refuses = 0;
  await until('the next socket', () => roots.dialled.length > first + ROUNDS);
  await whole();
  const waited = await back(() => roots.cut());
  assert.ok(waited < SOON, `a drop after a whole copy waited ${Math.round(waited)} ms`);
});

test('a plain dropped line is tried again at once however often it drops, and so is one refused sync, when the copy was whole between', async (t) => {
  const { roots, back } = await client(t);
  for (let k = 0; k < ROUNDS; k++) {
    const waited = await back(() => roots.cut());
    assert.ok(waited < SOON, `drop ${k + 1} waited ${Math.round(waited)} ms`);
  }
  // Connected, its copy whole: the stream says it missed something, and the compare that follows is refused, once
  for (let k = 0; k < ROUNDS; k++) {
    const waited = await back(() => { roots.refuses = 1; roots.push(encode(new Map([[31, encode(new Map([[1, 8]]))]]))); });
    assert.equal(roots.refused.length, k + 1);
    assert.ok(waited < SOON, `refused sync ${k + 1} waited ${Math.round(waited)} ms`);
  }
});
