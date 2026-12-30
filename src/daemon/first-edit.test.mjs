// soulsimulation/soulsimulation#11484: a creator's command that comes before the client has its copy of the world waits for the copy, and
// where none comes says so: no edit is refused for a reason of its own, and no world reads as empty. A real client process and the
// real command (the kit's replica library, no world program) and a small gateway.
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
import { noCopyWords } from './age.mjs';
import { DEFAULT_PKG, request } from './client.mjs';

const HEX = '2b'.repeat(16), SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1'), PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const id = (n) => `${HEX}-${n}`, at = (n) => [SCOPE, n], map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
const kind = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/construction/rack_beam.json', import.meta.url), 'utf8'));
const ground = (version, things) => {
  const records = new Map();
  const put = (n, name, parent, children = []) => {
    const bytes = encode(new Map([[1, at(n)], [2, name], ...(parent ? [[3, at(parent)]] : []), [5, map({ 1: 1 })], [6, new Map()], [7, map({ 2: [n * 1_000_000, 0, 0] })], [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const root = put(1, 'eden:ground', null, Array.from({ length: things }, (_, i) => put(2 + i, kind.kind, 1)));
  return { version, root: Uint8Array.from(root), records };
};
const OPS = { edit: { ops: [{ op: 'place', name: 1, kind: kind.kind, at: [3000, 0, 3000] }] }, check: { ops: [{ op: 'remove', node: id(2) }] }, undo: {}, redo: {}, describe: {}, space: {}, fields: { node: id(2) }, names: {}, who: {}, belongs: { of: { op: 'edit', ops: [] } } };

test('a first command waits for the copy, at most five seconds, and says why when none comes', { timeout: 120_000 }, async (t) => {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const roots = { now: ground(1, 1) }, port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'first-edit-'))), home = join(root, '.souls'), seat = `c_${HEX}-90`, rt = runtimeOf(home, seat);
  for (const d of [join(home, 'kinds'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, 'kinds', 'rack_beam.json'), JSON.stringify(kind));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://127.0.0.1:${port}/`, gateway: `ws://127.0.0.1:${port}/v2/ws` } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [seat]: { local: { token: `creator-${HEX}-90.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  const env = { PATH: process.env.PATH, HOME: root, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake', SOULS_ARCHIVED_ASK_MS: '300' };
  let child, gone = Promise.resolve();
  const ask = (op, o = {}) => request(rt.socket, { op, ...o }, 20_000);
  const up = async () => { for (const end = Date.now() + 15_000; ;) { try { return await ask('status'); } catch (e) { if (Date.now() > end) throw e; await new Promise((ok) => setTimeout(ok, 20)); } } };
  const start = async () => {
    const out = openSync(rt.log, 'a', 0o600);
    child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', seat, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env });
    closeSync(out); gone = new Promise((ok) => child.on('exit', ok));
    return up();
  };
  const stop = async () => { await ask('stop').catch(() => child?.kill()); await gone; };
  t.after(async () => { await stop(); await removeDir(root); });
  const timed = async (f) => { const from = performance.now(), a = await f(); return [a, performance.now() - from]; };
  /** The command as it is typed: its last line. */
  const god = (...words) => new Promise((ok) => {
    const p = spawn(process.execPath, [fileURLToPath(new URL('../creator/souls-god.mjs', import.meta.url)), ...words], { env, stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    p.stdout.on('data', (d) => { text += d; });
    p.on('close', () => ok(JSON.parse(text.trim().split('\n').at(-1))));
  });

  // The world answers no sign-in: every command that goes by the copy says that there is none, and why, and nothing is sent.
  roots.away = true;
  await start();
  const none = await Promise.all(Object.entries(OPS).map(async ([op, o]) => [op, ...await timed(() => ask(op, o))]));
  for (const [op, a, ms] of none) {
    assert.deepEqual([a.ok, a.code, a.sent, a.detail], [false, 'edit.no-copy', false, 'no copy of the world yet: the world has not answered since this client started'], `${op}: ${JSON.stringify(a).slice(0, 300)}`);
    assert.ok(ms > 3000, `${op} waited: ${Math.round(ms)} ms`);
  }
  const typed = await Promise.all([['place', kind.kind, '--at', '3,3'], ['place', kind.kind, '--near', id(2)], ['move', id(2), '--at', '4,4'], ['remove', id(2)], ['batch', JSON.stringify(OPS.check.ops)], ['undo'], ['describe']].map(async (w) => [w[0], await god(...w)]));
  for (const [verb, a] of typed) {
    assert.deepEqual([a.ok, a.code, a.detail], [false, 'edit.no-copy', 'no copy of the world yet: the world has not answered since this client started'], `${verb}: ${JSON.stringify(a)}`);
    assert.match(a.fix, /^nothing was sent: run the same command again in a few seconds/, verb);
  }

  // It answers a second after the command came: the command goes on as if it had come later.
  await stop();
  await start();
  roots.sent = [];
  setTimeout(() => { roots.away = false; }, 1000);
  const placed = god('place', kind.kind, '--at', '3,3'), seen = await ask('describe');
  assert.deepEqual([seen.ok, seen.nodes?.map((n) => n.id)], [true, [id(1), id(2)]], JSON.stringify(seen).slice(0, 300));
  for (const end = Date.now() + 15_000; !roots.sent.some((b) => Buffer.from(b).includes(kind.kind)) && Date.now() < end;) await new Promise((ok) => setTimeout(ok, 20));
  assert.ok(roots.sent.some((b) => Buffer.from(b).includes(kind.kind)), 'the edit went to the world');

  // Started again with a copy of its own, while somebody else built: the first command goes by the world as it is now.
  await stop();
  await placed.catch(() => null);
  roots.now = ground(2, 3);
  await start();
  const fresh = await ask('fields', { node: id(4) });
  assert.deepEqual([fresh.ok, fresh.id], [true, id(4)], JSON.stringify(fresh));

  // With that copy and no world only the start's first moment is waited for, and the copy serves, its age said.
  await stop();
  roots.away = true;
  await start();
  const [old, first] = await timed(() => ask('fields', { node: id(4) })), [again, next] = await timed(() => ask('fields', { node: id(4) }));
  assert.deepEqual([old.ok, old.stale, again.ok, again.stale], [true, true, true, true], JSON.stringify([old, again]));
  assert.ok(first < 4000 && next < 1000, `${Math.round(first)} ms, then ${Math.round(next)} ms`);
});

test('without a copy, what helps is said by the reason', () => {
  assert.deepEqual(noCopyWords('not-connected', true), { detail: 'no copy of the world yet: it is still arriving' });
  assert.deepEqual(noCopyWords('not-connected', false), { detail: 'no copy of the world yet: the world has not answered since this client started' });
  const refused = noCopyWords('token-refused', false);
  assert.match(refused.detail, /^no copy of the world yet: the world refused this client's login/);
  assert.equal(refused.fix, 'nothing was sent. Asking again does not help; `god status` says more.');
  assert.match(noCopyWords('client-too-old', false).fix, /`upgrade`/);
});
