// soulsimulation/soulsimulation#11178: two worlds of one home, one on each of two releases. Whichever signed in last, each is judged by its
// own entries: a Soul's act, a state field by its name, a place by relation and an import. No world program: the entries
// come over HTTP as a gateway serves them, a Soul's client is the real process, a creator's edits end at a stand-in.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gateway } from '../../test/stand-in-gateway.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { placeAdopted, resolve } from '../creator/souls-god.mjs';
import { kindsIn } from '../check/state.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { encode } from '../history/day.mjs';
import { refreshEntries } from '../pair/pair.mjs';
import { runtimeOf } from './home.mjs';
import { kindsDir } from './kinds-dir.mjs';

const HEX = '2b'.repeat(16), SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1'), PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const id = (n) => `${HEX}-${n}`, at = (n) => [SCOPE, n], map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
const M = 1_000_000, GROUND = 2, STOVE = 3, BENCH = 4, ME = 5;

// The stove of the newer release cooks only with food in its pot, its bench is narrower, stands Souls on the other side
// and keeps `wet` in another field.
const kitchen = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/kitchen/stove.json', import.meta.url), 'utf8'));
const bench = (width, n, x) => ({ format: 'souls-entry/1', kind: 'eden:bench', owner: 'thing', geometry: { bounds_mm: [width, 900, 600] }, state: { wet: { n, type: 'bool', default: false } }, points: { front: { role: 'stand', at_mm: [x, 0, 0] } }, forms: {} });
const cook = { ...kitchen.forms.cook, needs: [{ need: 'state', field: 'filled', is: true, says: 'pot_has_food' }, ...kitchen.forms.cook.needs] };
const ENTRIES = {
  older: [kitchen, bench(1800, 28, -600)],
  newer: [{ ...kitchen, state: { ...kitchen.state, filled: { n: 60, type: 'bool', default: false, audience: { rule: 'everyone' } } }, forms: { ...kitchen.forms, cook } }, bench(400, 31, 600)],
};
const WORLDS = Object.keys(ENTRIES), entry = (world, kind) => ENTRIES[world].find((e) => e.kind === kind);

/** The copy both worlds send: a lit stove, a bench, this Soul's body before the stove. */
function village() {
  const records = new Map();
  const put = (n, kind, parent, { children = [], links = [], fields = {}, xz } = {}) => {
    const bytes = encode(new Map([[1, at(n)], [2, kind], ...(parent ? [[3, at(parent)]] : []), [5, map({ 1: 1 })], [6, map(fields)],
      ...(xz ? [[7, map({ 1: [at(parent)], 2: [xz[0] * M, 0, xz[1] * M], 3: [1 << 30, 0, 0, 0], 4: map({ 1: 1, 2: at(parent), 3: 0 }) })]] : []), ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const ground = put(GROUND, 'eden:ground', 1, { children: [put(STOVE, 'eden:stove', GROUND, { fields: { 28: 1 }, xz: [0, 0] }), put(BENCH, 'eden:bench', GROUND, { xz: [5, 5] }),
    put(ME, 'souls:body', GROUND, { links: [map({ 1: 'souls:body-of', 2: [at(ME), at(90)] })], xz: [0, 0.7] })] });
  const root = put(1, 'souls:place', null, { children: [ground] });
  return { version: 1, root: Uint8Array.from(root), records };
}

let dir, home, server, port;
const signIn = (world) => refreshEntries({ home, world, gateway: `ws://127.0.0.1:${port}/${world}/v2/ws`, token: 't' });
before(async () => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), '11178-')));
  home = join(dir, '.souls');
  server = createServer((req, res) => res.end(JSON.stringify(ENTRIES[req.url.split('/')[1]] ?? [])));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  port = server.address().port;
  mkdirSync(join(home, 'kinds'), { recursive: true });
});
after(async () => { server.close(); await removeDir(dir); });

/** `f(world)` for both worlds, after each of them was the last to sign in. */
async function each(f) {
  for (const last of WORLDS) {
    for (const world of [WORLDS.find((w) => w !== last), last]) await signIn(world);
    for (const world of WORLDS) await f(world, `${world}, when ${last} signed in last`);
  }
}

test('a Soul\'s act is judged by its own world\'s entry', async (t) => {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const at_ = await gateway(t, wire, { now: village() }), souls = Object.fromEntries(WORLDS.map((w) => [w, `s_${w}`]));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: Object.fromEntries(WORLDS.map((w) => [w, { url: `http://127.0.0.1:${at_}/`, gateway: `ws://127.0.0.1:${at_}/v2/ws` }])),
    souls: Object.fromEntries(WORLDS.map((w) => [souls[w], { name: w, world: w }])) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(WORLDS.map((w) => [souls[w], { [w]: { token: `soul-${HEX}-90.${'cd'.repeat(32)}` } }])) }), { mode: 0o600 });
  for (const w of WORLDS) await signIn(w);
  const clients = {};
  for (const world of WORLDS) {
    const rt = runtimeOf(home, souls[world]);
    mkdirSync(dirname(rt.state), { recursive: true });
    const out = openSync(rt.log, 'a', 0o600);
    const child = spawn(process.execPath, [fileURLToPath(new URL('../daemon/daemon.mjs', import.meta.url)), '--home', home, '--soul', souls[world], '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, HOME: dir } });
    closeSync(out);
    const gone = new Promise((ok) => child.on('exit', ok)), ask = (op, o = {}) => request(rt.socket, { op, ...o }, 15_000);
    t.after(async () => { await ask('stop').catch(() => child.kill()); await gone; });
    for (const end = Date.now() + 20_000; ;) {
      const s = await ask('status').catch(() => null);
      if (s?.connected && !s.syncing) break;
      assert.ok(child.exitCode === null && Date.now() < end, readFileSync(rt.log, 'utf8').slice(-1200));
      await new Promise((ok) => setTimeout(ok, 50));
    }
    clients[world] = ask;
  }
  await each(async (world, when) => {
    const said = await clients[world]('can', { acts: [`cook:${id(STOVE)}`] });
    assert.deepEqual([said.can === 'no', said.says], world === 'newer' ? [true, 'pot_has_food'] : [false, undefined], `${when}: ${JSON.stringify(said)}`);
  });
});

test('a creator\'s field by its name and an import are read by their own world\'s entry', async () => {
  const records = new Map();
  const make = (n, kind, up, xz, kids = []) => {
    const b = encode(new Map([[1, at(n)], [2, kind], ...(up ? [[3, at(up)]] : []), ...(xz ? [[7, map({ 1: [at(up)], 2: [xz[0] * M, 0, xz[1] * M], 3: [1 << 30, 0, 0, 0], 4: map({ 1: 1, 2: at(up), 3: 0 }) })]] : []), [10, kids]]));
    const h = createHash('sha256').update(b).digest('hex');
    records.set(h, b);
    return Uint8Array.from(Buffer.from(h, 'hex'));
  };
  const PINS = ['souls:place', 'eden:ground', 'eden:bench'].map((k, n) => `${k}@1220${String(n).repeat(64)}`);
  const root = Buffer.from(make(1, PINS[0], 0, null, [make(GROUND, PINS[1], 1, null, [make(BENCH, PINS[2], GROUND, [5, 5])])])).toString('hex');
  // the world's own file, its bench pushed 0.7 m since: within the older release's bench, beside the newer's
  const file = join(dir, 'w.json'), pose = (x, z) => ({ frame: id(GROUND), at: [x * M, 0, z * M], orientation: [1 << 30, 0, 0, 0], support: { which: 1, node: id(GROUND), height: 0 } });
  writeFileSync(file, JSON.stringify({ format: 'souls-world/1', nodes: [{ id: id(1), kind: PINS[0], parent: null, fields: {} }, { id: id(GROUND), kind: PINS[1], parent: id(1), fields: {} }, { id: id(BENCH), kind: PINS[2], parent: id(GROUND), fields: {}, pose: pose(5.7, 5) }] }));
  const clients = {}, sent = {};
  for (const world of WORLDS) {
    writeFileSync(join(home, 'kinds', `${world}.kinds`), 'x');
    const { bind, creatorOp } = await import(`../daemon/ops-creator.mjs?${world}`), editsWaiting = new Map();
    bind({
      ageAfter: async () => ({}), answer: creatorOp, closing: (a) => a, copy: { roots: () => JSON.stringify({ local: root }), record: (h) => records.get(h) ?? null }, creatorTrace: { add() {} }, editsWaiting, heldKinds: () => kindsIn(kindsDir(home, world)), home,
      INTENT_MOST: 1 << 20, note() {}, queued: [], save() {}, scope: SCOPE, seat: { world, grant: { actor: 'creator', counter: 1 } }, state: { sequence: 0, unanswered: [] }, unhex: () => new Uint8Array(),
      send: (_bytes, sequence) => queueMicrotask(() => editsWaiting.get(sequence)({ kind: 'answer', sequence, answer: 1 })),
      wire: { editCheck: () => '{"ok":true}', editKinds: () => JSON.stringify(Object.fromEntries(PINS.map((k) => [k, {}]))), definedKinds: () => '{}', definitionKind: () => `souls:kind@1220${'e'.repeat(64)}`, wireEdit: (...a) => { sent[world] = JSON.parse(a.at(-1)); return new Uint8Array(8); } },
      daemon: { copyVersion: '00', signedIn: true },
    });
    clients[world] = creatorOp;
  }
  await each(async (world, when) => {
    const set = await clients[world]({ op: 'edit', world: { verb: 'select', kind: 'eden:bench', set: { wet: true } } });
    assert.equal(set.ok, true, JSON.stringify(set));
    assert.deepEqual(sent[world].map((o) => [o.op, o.node, o.field]), [['set', id(BENCH), world === 'newer' ? 31 : 28]], when);
    const came = await clients[world]({ op: 'import-look', file });
    assert.deepEqual([came.ok, came.placed], [true, world === 'newer' ? 1 : 0], `${when}: ${JSON.stringify(came)}`);
  });
});

test('a place by relation is found by its own world\'s entries', async () => {
  const nodes = [{ id: id(1), kind: 'souls:place', parent: null }, { id: id(GROUND), kind: 'eden:ground', parent: id(1), at: [0, 0, 0] }, { id: id(BENCH), kind: 'eden:bench', parent: id(GROUND), at: [5000, 0, 5000], yaw: 0 }];
  // the copy's plan, as the creator's client gives it (`space`): µm, and what stands of a thing in mm
  const SPACE = nodes.map(({ at: a, yaw: _, ...n }) => ({ ...n, ...(a ? { pos: a.map((v) => v * 1000) } : {}), ...(n.id === id(BENCH) ? { solids: [[0, 0, 200, 300, 0, 0, 900]] } : {}) }));
  const record = { format: 'souls-entry/1', kind: 'mine:pot', owner: 'thing', geometry: { bounds_mm: [300, 400, 300] } };
  const creators = Object.fromEntries(WORLDS.map((w, i) => [w, `c_${HEX}-${i + 1}`]));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(WORLDS.map((w) => [creators[w], { [w]: { token: 't' } }])) }), { mode: 0o600 });
  const spot = (world) => {
    const sent = [];
    const ask = async (r) => { if (r.op === 'describe') return { ok: true, nodes, kinds: {} }; if (r.op === 'space') return { ok: true, nodes: SPACE }; sent.push(r); return { ok: true }; };
    return placeAdopted('mine:pot', record, { near: id(BENCH) }, ask, home, creators[world]).then((a) => { assert.equal(a.ok, true, JSON.stringify(a)); return sent[0].ops[0].at; });
  };
  const own = Object.fromEntries(WORLDS.map((w) => [w, resolve({ ops: [{ op: 'place', name: 1, kind: 'mine:pot' }] }, { near: id(BENCH) }, { ok: true, nodes, kinds: {}, space: SPACE, entries: { 'eden:bench': entry(w, 'eden:bench'), 'mine:pot': record } }).ops[0].at]));
  assert.notDeepEqual(own.older, own.newer, 'the two releases give two spots');
  await each(async (world, when) => assert.deepEqual(await spot(world), own[world], when));
});
