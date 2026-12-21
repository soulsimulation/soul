// soulsimulation/soulsimulation#9143: a client started again while its Soul waits in line still knows the line: it says
// the Soul's place, and takes the place when it is offered. The real client process, with the kit's replica library and
// a stand-in gateway: a card table with four players, and this Soul the second in line.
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
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { encode } from '../history/day.mjs';
import { runtimeOf } from '../home/home.mjs';

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1'), at = (n) => [SCOPE, n], id = (n) => `${'2b'.repeat(16)}-${n}`;
const TABLE = 2, ME = 4, MY_SOUL = 90, PLAYERS = [5, 6, 7, 8], ORDER = 300;
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;

/** The room at `version`: the table with those of `players` linked to it and in its seats, this Soul beside it. */
function room(version, players) {
  const records = new Map();
  const put = (n, kind, parent, { fields = [], children = [], links = [], slot, x = 0, z = 0 } = {}) => {
    const bytes = encode(new Map([[1, at(n)], [2, kind], ...(parent ? [[3, at(parent)]] : []), ...(slot ? [[4, slot]] : []), [5, new Map([[1, 1]])], [6, new Map(fields)], [7, new Map([[2, [x, 0, z]]])],
      ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const body = (n, o) => put(n, 'souls:body', o.parent, { ...o, links: [[1, new Map([[1, 'souls:body-of'], [2, [at(n), at(n + 86)]]])]] });
  const seated = players.map((n, k) => body(n, { parent: TABLE, slot: k + 1 }));
  const linked = players.map((n) => [n, new Map([[1, 'eden:player'], [2, [at(TABLE), at(n)]]])]);
  const away = PLAYERS.filter((n) => !players.includes(n)).map((n) => body(n, { parent: 1, x: 9_000_000 }));
  // the world's clock: its time is the real one (fields 66 to 68)
  const root = put(1, 'eden:ground', null, { fields: [[66, 0], [67, 0], [68, [1, 1]]],
    children: [put(TABLE, 'eden:card_table', 1, { children: seated, links: linked, z: 2_000_000 }), body(ME, { parent: 1 }), ...away] });
  return { version, root: Uint8Array.from(root), records };
}

/** An entry on this Soul's body that changes nothing and says `name` with `fields`, as a view item's frame. */
const entry = (sequence, name, fields) => encode(new Map([[31, encode(new Map([[1, 1], [2, new Map([[1, sequence], [2, sequence * 1000], [3, new Map([[1, 3]])], [4, new Map([[1, 1], [2, at(MY_SOUL)]])],
  [5, new Map([[1, 1]])], [6, at(ME)], [7, []], [8, [new Map([[1, name], [2, new Map(fields)]])]]])]]))]]));

test('a client started again in the middle of a line says its place, and takes the place when it is offered', async (t) => {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const roots = { now: room(1, PLAYERS), sent: [] }, port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), '9143-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, 'kinds', 'card_table.json'), readFileSync(fileURLToPath(new URL('../../kit/share/content/kinds/games/card_table.json', import.meta.url))));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://127.0.0.1:${port}/`, gateway: `ws://127.0.0.1:${port}/` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${'2b'.repeat(16)}-${MY_SOUL}.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  let child, gone;
  const start = () => {
    const out = openSync(rt.log, 'a', 0o600);
    child = spawn(process.execPath, [fileURLToPath(new URL('../daemon/daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake' } });
    closeSync(out); gone = new Promise((ok) => child.on('exit', ok));
  };
  const ask = (req) => request(rt.socket, req, 15_000);
  t.after(async () => { await ask({ op: 'stop' }).catch(() => child.kill()); await gone; await removeDir(root); });
  const until = async (what, f) => {
    for (const end = Date.now() + 30_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${readFileSync(rt.log, 'utf8').slice(-1500)}`);
      await new Promise((ok) => setTimeout(ok, 50));
    }
  };
  const sent = (verb, not) => roots.sent.filter((b) => b.includes(verb) && !(not && b.includes(not)));
  const told = async () => (await ask({ op: 'events', since: 0 })).events.filter((e) => e.kind === 'line');
  const seen = () => until('the full table in its copy', async () => (await ask({ op: 'join', step: 'plan', activity: id(TABLE), place: 'player', wait: true })).line);

  start();
  await seen();
  const asked = ask({ op: 'join', step: 'line', activity: id(TABLE), role: 'player' });
  await until('the order sent', () => sent('souls:queue').length === 1);
  roots.push(entry(40, 'souls:order', [[1, at(ORDER)], [2, 'souls:queue'], [3, at(TABLE)]]));
  roots.push(entry(41, 'souls:order-place', [[1, at(ORDER)], [2, 2]]));
  const answer = await asked;
  assert.deepEqual([answer.ok, answer.place], [true, 2], JSON.stringify(answer));

  // the client is stopped and started again while the Soul waits
  await ask({ op: 'stop' }); await gone;
  start();
  const again = await until('its place said', async () => { const e = await told(); return e.length ? e : null; });
  assert.deepEqual(again.map((e) => [e.what, e.thing, e.place, e.role, e.again, e.off_s]), [['place', id(TABLE), 2, 'player', true, undefined]]);

  // off for longer than an offer lasts, it does not say that the Soul is still in line: the world's last word came a minute ago
  await ask({ op: 'stop' }); await gone;
  const state = JSON.parse(readFileSync(rt.state, 'utf8'));
  writeFileSync(rt.state, JSON.stringify({ ...state, heardAt: state.heardAt - 60_000 }), { mode: 0o600 });
  start();
  const [late] = await until('its place then', async () => { const e = await told(); return e.length ? e : null; });
  assert.deepEqual([late.what, late.place, late.off_s >= 60 && late.off_s < 120], ['place', 2, true], JSON.stringify(late));
  await seen();

  // a player leaves: this Soul is the head, and is offered the place
  roots.now = room(60, PLAYERS.slice(1));
  roots.push(entry(61, 'souls:order-place', [[1, at(ORDER)], [2, 1]]));
  roots.push(entry(62, 'souls:order-take', [[1, at(ORDER)], [2, at(TABLE)], [3, 'eden:sit_in'], [5, 99_000_000]]));
  await until('its join sent', () => sent(':sit_in', 'souls:queue').length > 0);
  assert.equal(sent(':sit_in', 'souls:queue').length, 1, 'once');
  assert.equal(sent('souls:queue').length, 1, 'and it asked for the line once');
  assert.deepEqual((await told()).map((e) => [e.what, e.place]).slice(0, 2), [['place', 2], ['place', 1]]);
});
