// Packs (soulsimulation/soulsimulation#10890) between two real local worlds of different beginnings, each with a creator of its own and
// two Souls, served by `worldd serve` behind the real gateway with its uploads on; both creators' logins are in one home, as a
// person's who made both. In the first: a chair from a model of the creator's, a bench for a teller and a listener, a birdbath of
// plain shapes painted red, and a small place with all three. Saved in one file and added in the second: the same things in the
// same places of it, with the same models, colours and names; a Soul sits on the chair, two take part at the bench. Then: the second
// adding sends nothing, one undo takes all of it back, a pack with one bad part changes nothing and names it, a helper's
// login and a Soul's own thing are refused. Run as adopt.world.test.mjs is run. Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { homePacks, packArgs, runPack } from './pack.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { boxesGlb } from '../../test/boxes-glb.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const ASSETS_CHECK = process.env.ASSETS_CHECK ?? join(dirname(bin('gatewayd')), 'assets-check');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const KINDS = process.env.SOULS_KINDS ?? join(root, 'kit/share/content/kinds');
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const CHAIR = [[-0.22, 0, -0.2, 0.22, 0.45, 0.22], [-0.22, 0.45, -0.22, 0.22, 0.9, -0.18]];
const BENCH = { format: 'souls-activity/1', kind: 'mine:story_bench', card: 'One tells a story; one listens.', category: 'talk', synonyms: ['story'], geometry: { bounds_mm: [2400, 900, 2400] },
  roles: {
    teller: { need: 'required', most: 1, places: { in: 'this', slots: { at_the_front: { at_mm: [0, 0, -900] } } } },
    listener: { need: 'optional', most: 1, places: { in: 'this', slots: { at_the_side: { at_mm: [900, 0, 0] } } } },
  } };
const BATH = { name: 'birdbath', box: [1, 1.2, 1], shapes: [{ kind: 'cyl', at: [0, 0.4, 0], r: 0.18, h: 0.8, material: 'stone' }, { kind: 'sphere', at: [0, 0.9, 0], r: 0.5, material: 'stone' }] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld'), ASSETS_CHECK]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-10890-'));
const procs = [], daemons = [];

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error('timed out');
    await sleep(100);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 1500)}${r.stderr ? `\nstderr: ${r.stderr.slice(0, 500)}` : ''}`);
  return JSON.parse(last);
};
/** Every entry of the library, as `<family>-<file>`. */
const entries = () => readdirSync(KINDS, { withFileTypes: true }).filter((d) => d.isDirectory())
  .flatMap((d) => readdirSync(join(KINDS, d.name)).filter((f) => f.endsWith('.json')).map((f) => [`${d.name}-${f}`, join(KINDS, d.name, f)]));
/** A home whose logins are `seats`: `{ <seat id>: { world, token, gateway } }`. */
function homeFor(name, seats) {
  const home = join(dir, name, '.souls'), all = Object.entries(seats);
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: Object.fromEntries(all.map(([, s]) => [s.world, { url: `http://127.0.0.1/w/${s.world}`, gateway: s.gateway }])),
    souls: Object.fromEntries(all.filter(([id]) => id.startsWith('s_')).map(([id, s]) => [id, { name: `Wren ${name}`, world: s.world }])) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(all.map(([id, s]) => [id, { [s.world]: { token: s.token } }])) }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of entries()) cpSync(from, join(home, 'kinds', to));
  return home;
}

const worlds = {};
async function worldOf(name, seed, given = null) {
  const base = join(dir, name), lib = join(base, 'lib'), creator = `${randomBytes(16).toString('hex')}-1`, folder = join(base, 'world');
  mkdirSync(lib, { recursive: true });
  const made = await run(bin('testworld'), ['--seed', String(seed), '--things', '0', '--out', base]);
  assert.equal(made.code, 0, made.out);
  for (const [to, from] of entries()) cpSync(from, join(lib, to));
  const facts = readdirSync(base).find((f) => f.endsWith('.facts.json'));
  if (given) writeFileSync(join(base, facts), JSON.stringify({ ...JSON.parse(readFileSync(join(base, facts), 'utf8')), ...given }));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(base, facts), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', lib, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const token = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(token).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`,
    '--entries', join(folder, 'entries'), '--uploads', join(base, 'uploads'), '--assets-check', ASSETS_CHECK], /listening (\S+)\n/);
  const gateway = `ws://${m[1]}/v2/ws`, souls = [];
  for (const [k, t] of readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n').entries()) {
    const id = `s_${t.split('.')[0].slice('soul-'.length)}`, home = homeFor(`${name}-soul-${k + 1}`, { [id]: { world: name, token: t, gateway } });
    souls.push({ home, id });
    daemons.push(runtimeOf(home, id));
    cli(SOULS, home, ['status']);
  }
  worlds[name] = { name, creator, seat: `c_${creator}`, token, gateway, souls };
}

/** What a world opened from a creator's file (`god export`) starts with, as the engine's `v2/tools/dev/export-file.mjs` writes it: the
 *  file's nodes, their words as the SHA-256 of each, and the words beside them. Two things a creator named, one the template did. */
function opened() {
  const names = {}, w = (t) => { const hex = createHash('sha256').update(t).digest('hex'); names[hex] = t; return { hex }; }, id = (k) => `${'ab'.repeat(16)}-${k}`, full = (k) => `${k}@${`1220${'0'.repeat(64)}`}`;
  const at = (k, kind, x, fields) => ({ id: id(k), kind: full(kind), parent: id(1), fields, pose: { frame: id(1), at: [x * 1e6, 0, 6e6], orientation: [2 ** 30, 0, 0, 0], support: { which: 1, node: id(1), height: 0 } } });
  const nodes = [{ id: id(0), kind: full('souls:place'), parent: null, fields: {} }, { id: id(1), kind: full('eden:ground'), parent: id(0), fields: { 1: { hex: Buffer.from('ground').toString('hex') } } },
    at(2, 'eden:bench', 6, { 4: w('Mia\u2019s garden 1') }), at(3, 'eden:bench', 9, { 4: w('Mia\u2019s garden 2'), 101: w('the old seat'), 106: w('She sat here every evening.') }), at(4, 'eden:chair', 12, { 4: w('hall-chair-2') })];
  return { nodes, names };
}

let godHome;
const god = (world, ...words) => cli(GOD, godHome, [...words, '--world', world]);
const groundOf = (world) => god(world, 'describe').nodes.find((n) => /:ground$/.test(n.kind)).id;
before(async () => {
  await Promise.all([worldOf('north', 1), worldOf('south', 2), worldOf('opened', 3, opened())]);
  godHome = homeFor('god', Object.fromEntries(Object.values(worlds).map((w) => [w.seat, { world: w.name, token: w.token, gateway: w.gateway }])));
  for (const w of Object.values(worlds)) {
    daemons.push(runtimeOf(godHome, w.seat));
    god(w.name, 'status');
    for (const s of w.souls) {
      const rt = runtimeOf(s.home, s.id);
      await waitFor(async () => { const a = await request(rt.socket, { op: 'status' }); return a.connected && !a.syncing; });
      assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
      const b = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
      s.body = typeof b === 'string' ? b : b.id;
    }
    await waitFor(async () => (await request(runtimeOf(godHome, w.seat).socket, { op: 'status' })).connected);
  }
});
after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const askOf = (world, home = godHome, seat = worlds[world].seat) => (req, ms = 60_000) => request(runtimeOf(home, seat).socket, req, ms);
const packIn = (world, ...words) => god(world, 'pack', ...words);
const placed = {}; // in the north
/** `pack add`, read first: with the mark the preview gives. */
const addIn = (world, ...words) => { const seen = god(world, 'pack', 'add', ...words); return seen.mark ? god(world, 'pack', 'add', ...words, '--yes', seen.mark) : seen; };
/** The things of the creator's in `world`, by kind: what each says of itself. */
const mineIn = (world) => god(world, 'describe').nodes.filter((n) => /^(mine|garden):/.test(n.kind));

test('the first world: a chair from a model, a bench for two, a red birdbath, and a Soul on the chair', async () => {
  const ground = groundOf('north'), model = join(dir, 'chair.glb'), bench = join(dir, 'story_bench.json'), bath = join(dir, 'birdbath.kit.json');
  writeFileSync(model, boxesGlb(CHAIR));
  writeFileSync(bench, JSON.stringify(BENCH));
  writeFileSync(bath, JSON.stringify(BATH));
  const chair = god('north', 'adopt', model, '--name', 'mine:chair', '--like', 'eden:chair', '--alias', 'reading chair', '--place', '--at', '12,12');
  assert.equal(chair.ok, true, JSON.stringify(chair));
  placed.chair = Object.values(chair.placed.names)[0], placed.hash = chair.hash;
  assert.equal(god('north', 'define-activity', bench).ok, true);
  assert.equal(god('north', 'define-kit', bath, '--ns', 'garden').ok, true);
  placed.bench = god('north', 'place', 'mine:story_bench', '--in', ground, '--at', '15,0,12', '--title', 'The story bench').names['1'];
  // half as large again: a size is said in the edit that places the thing (soulsimulation/soul#710)
  const bathed = await askOf('north')({ op: 'edit', ops: [{ op: 'place', name: 1, kind: 'garden:birdbath', in: ground, at: [12000, 0, 15000], fields: { 1: { hex: Buffer.from('e_00000001').toString('hex') } } }, { op: 'set', node: 1, field: 23, value: 1_500_000 }] });
  assert.equal(bathed.ok, true, JSON.stringify(bathed));
  placed.bath = bathed.names['1'];
  // and a bench of the library at that size
  const large = await askOf('north')({ op: 'edit', ops: [{ op: 'place', name: 1, kind: 'eden:bench', in: ground, at: [15500, 0, 15500], fields: { 1: { hex: Buffer.from('e_00000002').toString('hex') } } }, { op: 'set', node: 1, field: 23, value: 1_500_000 }] });
  assert.equal(large.ok, true, JSON.stringify(large));
  placed.large = large.names['1'];
  assert.equal(god('north', 'recolor', placed.bath, '#cc2211').ok, true);
  assert.equal(god('north', 'about', placed.bath, '--alias', 'the red bowl').ok, true);
  assert.equal(god('north', 'kind-words', 'garden:birdbath', '--alias', 'bird pool').ok, true);
});

/** What one thing is, for the same thing in another world: its kind by its full name, its fields but the mark of where it was put, its spot. */
async function whatIs(world, id) {
  const d = god(world, 'describe'), n = d.nodes.find((x) => x.id === id), f = await askOf(world)({ op: 'fields', node: id }), full = Object.keys(d.kinds).filter((k) => k.startsWith(`${n.kind}@`));
  const { 101: _, ...words } = f.words ?? {}, { 101: __, 4: ___, 106: ____, 109: _____, 1: mark, 143: owner, 144: access, ...fields } = f.fields;
  return { full, yaw: n.yaw ?? 0, words, aliases: (f.words?.[101] ?? '').split('\n').filter((l) => l && !/^scene-/.test(l)), fields };
}
/** Where `id` stands from `from`, metres. */
const fromTo = (world, from, id) => { const d = god(world, 'describe').nodes, at = (x) => d.find((n) => n.id === x).at; return at(id).map((v, i) => Math.round((v - at(from)[i]) * 1000) / 1000); };

test('saved in one file: three kinds, one model, the place; a helper and a Soul cannot, and what is a Soul\'s own stays', async () => {
  const said = await packIn('north', 'save', 'story-corner', '--around', placed.chair, placed.bench, placed.bath, placed.large, '--what', 'A corner for stories, with a red birdbath');
  assert.equal(said.ok, true, JSON.stringify(said));
  assert.deepEqual(said.kinds.map((k) => k.kind).sort(), ['garden:birdbath', 'mine:chair', 'mine:story_bench']);
  assert.equal(said.models, 1);
  assert.equal(said.without_size?.length, 1, 'the birdbath\'s size is not kept, and that is said');
  assert.equal(said.things, 4);
  const file = JSON.parse(readFileSync(said.file, 'utf8'));
  assert.deepEqual(file.words, { 'garden:birdbath': ['bird pool'] });
  assert.equal(file.models[0].hash, placed.hash);
  const s = worlds.north.souls[0], no = await runPack(packArgs(['save', 'x', '--around', placed.chair, '--what', 'x']), askOf('north', s.home, s.id), { mine: join(dir, 'none'), gateway: worlds.north.gateway });
  assert.equal(no.code, 'pack.not-the-creator', JSON.stringify(no));
  assert.ok(!existsSync(join(dir, 'none')));
  assert.equal(god('north', 'own', placed.bath, s.id.slice(2), '--private').ok, true);
  assert.equal((await packIn('north', 'save', 'bath', '--around', placed.bath, '--what', 'x')).code, 'pack.not-yours');
  assert.equal(god('north', 'undo').ok, true);
  const claim = god('north', 'build', 'claim', 'corner', '--area', '10,10,18,18', '--helper'), helper = claim.helper?.creator;
  assert.equal(claim.ok, true, JSON.stringify(claim));
  const from = god('north', 'status', '--creator', helper);
  daemons.push(runtimeOf(godHome, helper));
  await waitFor(async () => (await request(runtimeOf(godHome, helper).socket, { op: 'status' })).connected);
  const not = await runPack(packArgs(['save', 'x', '--around', placed.chair, '--what', 'x']), askOf('north', godHome, helper), { mine: join(dir, 'none'), gateway: worlds.north.gateway });
  assert.equal(not.code, 'pack.not-the-creator', JSON.stringify([not, from.code]));
  assert.equal(god('north', 'pack', 'save', 'x', '--around', placed.chair, '--what', 'x', '--creator', helper).code, 'pack.not-the-creator');
  assert.equal(god('north', 'build', 'release', claim.claim.id).ok, true);
});

let there; // the things in the south, by their names in the pack
const before2 = {};
test('in the second world: said first and nothing changed; then one edit, the same things as in the first', async () => {
  before2.nodes = god('south', 'describe').nodes.filter((n) => n.kind !== 'souls:body').map((n) => n.id).sort();
  const first = await packIn('south', 'add', 'story-corner', '--at', '14,14');
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.changed, false);
  assert.equal(first.would.models, 1);
  for (const w of ['The story bench', 'the red bowl', 'bird pool', 'reading chair']) assert.ok(first.texts.quoted.some((t) => t.text === `“${w}”`), `${w}: ${JSON.stringify(first.texts)}`);
  assert.deepEqual(god('south', 'describe').nodes.filter((n) => n.kind !== 'souls:body').map((n) => n.id).sort(), before2.nodes);
  assert.equal((await askOf('south')({ op: 'uploads' })).files, 0, 'no model was sent');
  // a model that is not the one its kind names: refused as the file is read
  const other = JSON.parse(readFileSync(join(homePacks(godHome), 'story-corner.pack.json'), 'utf8')), file = join(dir, 'other-model.pack.json');
  other.models[0].base64 = boxesGlb([[-0.3, 0, -0.3, 0.3, 0.6, 0.3]]).toString('base64');
  writeFileSync(file, JSON.stringify(other));
  const no = await addIn('south', file, '--at', '14,14');
  assert.deepEqual([no.code, no.part], ['pack.model', '"mine:chair"'], JSON.stringify(no));
  assert.deepEqual(god('south', 'describe').nodes.filter((n) => n.kind !== 'souls:body').map((n) => n.id).sort(), before2.nodes);
  assert.equal((await askOf('south')({ op: 'uploads' })).files, 0);
  const said = await addIn('south', 'story-corner', '--at', '14,14');
  assert.equal(said.ok, true, JSON.stringify(said));
  there = said.ids;
  assert.deepEqual(said.uploaded, [placed.hash], 'the same model under the same hash');
  for (const [name, id] of [['chair-1', placed.chair], ['story_bench-1', placed.bench], ['birdbath-1', placed.bath], ['bench-1', placed.large]]) {
    const [a, b] = [await whatIs('north', id), await whatIs('south', there[name])];
    console.log(name, JSON.stringify(a), JSON.stringify(b));
    // a thing of an own kind goes over at its kind's own size: at another the page draws it from the library (scenes.mjs)
    if (name === 'bench-1') assert.equal(b.fields[23], 1_500_000, 'the library\'s keeps it'); else delete a.fields[23];
    assert.deepEqual(b, a, name);
    const [p, q] = [fromTo('north', placed.chair, id), fromTo('south', there['chair-1'], there[name])];
    assert.ok(p.every((v, i) => i === 1 || Math.abs(v - q[i]) <= 0.002), `${name}: ${p} there, ${q} here`);
  }
  const model = (w) => fetch(`${worlds[w].gateway.replace('ws', 'http').replace('/v2/ws', '')}/v2/uploads/${placed.hash}`).then((r) => r.arrayBuffer()).then((b) => createHash('sha256').update(Buffer.from(b)).digest('hex'));
  assert.equal(await model('south'), await model('north'), 'byte for byte');
});

const done = (a) => assert.equal(a.phase ?? a.final ?? a.result, 'done', JSON.stringify(a));
const inside = (world, body, id) => waitFor(() => JSON.stringify(god(world, 'describe', body).in ?? '').includes(id), 20_000);
test('there a Soul sits on the chair, and two take part at the bench, a teller and a listener', async () => {
  const [one, two] = worlds.south.souls;
  const chair = there['chair-1'], bench = there['story_bench-1'];
  const sat = cli(SOULS, one.home, ['act', `sit:${chair}`, '--wait']);
  assert.notEqual(sat.ok, false, JSON.stringify(sat));
  await inside('south', one.body, chair);
  done(cli(SOULS, one.home, ['act', `join_teller:${bench}`, '--wait']));
  done(cli(SOULS, two.home, ['act', `join_listener:${bench}`, '--wait']));
  await inside('south', one.body, bench);
  await inside('south', two.body, bench);
  for (const [s, role] of [[one, 'teller'], [two, 'listener']]) done(cli(SOULS, s.home, ['act', `leave_${role}:${bench}`, '--wait']));
});

const withoutSouls = () => god('south', 'describe').nodes.filter((n) => !/^souls:body$|_activity$/.test(n.kind)).map((n) => n.id).sort();
test('the second adding sends nothing; one undo takes all of it back; it comes again without its model', async () => {
  const was = withoutSouls(), again = await addIn('south', 'story-corner', '--at', '30,30');
  assert.equal(again.ok, true, JSON.stringify(again));
  assert.equal(again.changed, false);
  assert.equal(again.things.length, 4);
  assert.deepEqual(withoutSouls(), was);
  assert.equal(god('south', 'undo').ok, true);
  assert.deepEqual(mineIn('south'), []);
  assert.ok(!withoutSouls().some((id) => Object.values(there).includes(id)), 'none of its things is left');
  assert.ok(!Object.keys(god('south', 'describe').kinds).some((k) => /^(garden:|mine:(chair|story_bench)@)/.test(k)), 'no kind of it is left');
  const third = await addIn('south', 'story-corner', '--at', '14,14');
  assert.equal(third.ok, true, JSON.stringify(third));
  assert.equal(third.models, 0, 'its model was still there');
  assert.equal(god('south', 'undo').ok, true);
});

test('a pack with one bad part changes nothing and names the part', async () => {
  const good = JSON.parse(readFileSync(join(homePacks(godHome), 'story-corner.pack.json'), 'utf8')), was = withoutSouls(), hex = (t) => Buffer.from(t).toString('hex');
  const before = (await askOf('south')({ op: 'uploads' })).files;
  const bad = async (name, change) => {
    const p = JSON.parse(JSON.stringify(good)), file = join(dir, `${name}.pack.json`);
    p.name = p.scene.name = name;
    change(p);
    writeFileSync(file, JSON.stringify(p));
    const said = await addIn('south', file, '--at', '14,14');
    assert.equal(said.ok, false, JSON.stringify(said));
    assert.deepEqual(withoutSouls(), was, 'nothing changed');
    assert.equal((await askOf('south')({ op: 'uploads' })).files, before, 'no file is left there');
    return said;
  };
  const bath = (change) => (p) => { const d = p.kinds.find((k) => k.fields[1].startsWith('garden:birdbath')), r = JSON.parse(Buffer.from(d.fields[2].hex, 'hex')); change(r); d.fields[2].hex = hex(JSON.stringify(r)); };
  // a record the world does not take
  const record = await bad('bad-record', bath((r) => { r.format = 'souls-entry/9'; }));
  assert.deepEqual([record.code, record.part], ['pack.refused', 'the kind "garden:birdbath"'], JSON.stringify(record));
  // one it would take, that is not the one saved
  const other = await bad('changed-record', bath((r) => { r.geometry.parts[0].h = 900; }));
  assert.deepEqual([other.code, other.part], ['pack.format', 'the kind "garden:birdbath"'], JSON.stringify(other));
  const thing = await bad('bad-thing', (p) => { p.scene.ops.find((o) => o.name === 'birdbath-1').kind = 'eden:no_such_thing'; });
  assert.equal(thing.code, 'pack.kind-left-out');
  const code = await bad('code', (p) => { p.script = 'x'; });
  assert.equal(code.code, 'pack.format');
});

test('from a world opened from a file: the titles come along, each counted in the next world, and what stays behind is said with its reason', async () => {
  const stands = god('opened', 'describe').nodes.filter((n) => /^eden:(bench|chair)$/.test(n.kind)), named = (nodes) => nodes.map((n) => n.name).filter((n) => /Mia/.test(n ?? '')).sort();
  assert.equal(stands.length, 3, JSON.stringify(stands));
  assert.equal(named(stands).length, 2);
  const said = await packIn('opened', 'save', 'garden', '--around', ...stands.map((n) => n.id), '--what', 'Two benches and a chair');
  assert.equal(said.ok, true, JSON.stringify(said));
  assert.equal(said.things, 3);
  assert.deepEqual(said.left_out.map((l) => [l.what.split(',')[0], l.things.length]).sort(), [['its description', 1], ['its other names', 1], ['its template name', 1]], JSON.stringify(said.left_out));
  assert.ok(said.left_out.every((l) => l.why));
  assert.equal(said.say, 'Saved 3 things. Left behind: the other names of 1; the description of 1; the template name of 1. `left_out` says why.');
  assert.equal(Object.keys(said)[1], 'say', 'the first thing read');
  const was = god('south', 'describe').nodes.length, added = await addIn('south', 'garden', '--at', '30,30');
  assert.equal(added.ok, true, JSON.stringify(added));
  const now = god('south', 'describe').nodes;
  assert.equal(now.length, was + 3, 'as many as were saved');
  assert.deepEqual(named(now), named(stands), 'under the same titles');
  assert.equal(god('south', 'undo').ok, true);
});

test('list: what another world of theirs has, by a word for it', async () => {
  const said = await packIn('south', 'list', 'story');
  assert.deepEqual(said.packs.map((p) => p.pack), ['story-corner']);
  assert.deepEqual(said.worlds.find((w) => w.world === 'north').kinds.map((k) => [k.kind, k.one]), [['mine:story_bench', placed.bench]]);
});

// soulsimulation/soulsimulation#11296: another kind of the same plain name.
test('a chair comes in beside another mine:chair: told first, what stands stays as it is, and each has a name that places it', async () => {
  const low = join(dir, 'low.glb'), wide = join(dir, 'wide.glb'), kindOf = (world, id) => god(world, 'describe').nodes.find((n) => n.id === id)?.revision, place = (...w) => god('south', 'place', ...w);
  writeFileSync(low, boxesGlb([[-0.3, 0, -0.3, 0.3, 0.4, 0.3]]));
  writeFileSync(wide, boxesGlb([[-0.8, 0, -0.3, 0.8, 0.45, 0.3]]));
  const first = god('south', 'adopt', low, '--name', 'mine:chair', '--place', '--at', '20,20'), theirs = Object.values(first.placed.names)[0], was = await whatIs('south', theirs), kind = kindOf('south', theirs);
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.same_name, undefined, 'the first of its name');
  const seen = await packIn('south', 'add', 'story-corner', '--at', '14,14'), [line, more] = seen.would.same_name;
  assert.equal(more, undefined, 'the bench and the birdbath are new here');
  assert.match(line, /^tell the creator: this world has another mine:chair already, and what stands of it keeps its own look and use; with the new one in, the plain name means the new one, and `place` takes the older one as mine:chair@[0-9a-f]{8,}$/);
  assert.equal(line.split(' ').at(-1), kind, 'the longer name is the one describe says');
  const said = await addIn('south', 'story-corner', '--at', '14,14');
  assert.equal(said.ok, true, JSON.stringify(said));
  assert.deepEqual(said.same_name, seen.would.same_name);
  const { full, ...stands } = await whatIs('south', theirs), { full: one, ...before } = was;
  assert.deepEqual(stands, before);
  assert.deepEqual([kindOf('south', theirs), full.length, one.length], [kind, 2, 1], 'theirs is what it was, beside the new one');
  const ground = groundOf('south'), came = kindOf('south', said.ids['chair-1']);
  assert.notEqual(came, kind);
  assert.equal(kindOf('south', place('mine:chair', '--in', ground, '--at', '24,0,20').names['1']), came, 'the plain name means the new one');
  assert.equal(kindOf('south', place(kind, '--in', ground, '--at', '28,0,20').names['1']), kind, 'the longer name takes the older one');
  const third = god('south', 'adopt', wide, '--name', 'mine:chair');
  assert.equal(third.ok, true, JSON.stringify(third));
  assert.match(third.same_name[0], /this world has 2 other kinds called mine:chair already/);
  for (const k of [kind, came]) assert.ok(third.same_name[0].includes(k), `${k}: ${third.same_name[0]}`);
});

test('two of one name in one pack: in the next world the plain name means the same one', async () => {
  const wide = join(dir, 'wide.glb'), next = god('north', 'adopt', wide, '--name', 'mine:chair', '--place', '--at', '20,20'), newer = Object.values(next.placed.names)[0];
  assert.equal(next.ok, true, JSON.stringify(next));
  assert.equal(next.same_name?.length, 1);
  const saved = await packIn('north', 'save', 'two-chairs', '--around', newer, placed.chair, '--what', 'Two chairs of one name');
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.equal(saved.kinds.length, 2);
  const said = await addIn('opened', 'two-chairs', '--at', '40,40');
  assert.equal(said.ok, true, JSON.stringify(said));
  assert.equal(said.same_name, undefined, 'the world had none of that name');
  const means = (world) => god(world, 'check', 'place', 'mine:chair', '--in', groundOf(world), '--at', '50,0,50').revisions?.['mine:chair'];
  assert.ok(means('north'));
  assert.equal(means('opened'), means('north'));
});
