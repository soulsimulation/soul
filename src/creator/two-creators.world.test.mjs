// Two clients of the creator of one real local world, on two computers, change what the world holds whole at the same
// moment: the words for its kinds, its zones, its claims, its plans, the colours of one thing, a thing moved into another
// parent while the other names it. Each such command reads the whole, puts its own entry in and writes the whole back. An
// ok must mean that one's own entry is in what the world holds, and nobody's entry may go. Two that change the very same
// entry: one stands, the other is told so. The rounds here are few; LOST_ROUNDS=50 is the trial.
// Run as kind-words.world.test.mjs beside it.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url)), v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, KINDS = process.env.SOULS_KINDS ?? resolve(v2, 'kit/share/content/kinds');
const GOD = join(here, 'souls-god.mjs'), ROUNDS = Number(process.env.LOST_ROUNDS ?? 4), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-two-creators-')), procs = [], gods = [];
const env = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' };
function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
/** A command of the creator `g`, run beside whatever else runs. */
const god = (g, ...args) => new Promise((ok, fail) => {
  const p = spawn(process.execPath, [GOD, ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, SOULS_HOME: g.home, SOULS_REPLICA_PKG: PKG } });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  p.on('exit', () => { try { ok(JSON.parse(out.trim().split('\n').at(-1))); } catch { fail(new Error(`${args.join(' ')}: ${out.slice(-600)} ${err.slice(-600)}`)); } });
});
/** Both copies brought to where the world is now: an earlier client answers the world's fields from the copy it has. */
const current = async () => { for (const g of gods) for (const end = Date.now() + 30_000; ;) { const d = await request(g.rt.socket, { op: 'describe' }, 15_000); if (d.ok && !d.stale && !(d.age > 500)) break; assert.ok(Date.now() < end, `a copy stays behind: ${d.age}`); await sleep(100); } };
const both = (a, b) => Promise.all([god(gods[0], ...a), god(gods[1], ...b)]);
/** What `read` says of the world as both clients have it: once their copies are the same and neither's is behind. */
async function agreed(...words) {
  await sleep(300); // the world answers a sync from a copy it seals every 250 ms
  await current();
  for (const end = Date.now() + 30_000; ;) {
    const [a, b] = await both(words, words), of = ({ at: _, age, changed, stale, gap, ...x }) => JSON.stringify(x);
    if (!a.stale && !b.stale && of(a) === of(b)) return a;
    assert.ok(Date.now() < end, `the two clients differ: ${of(a)} / ${of(b)}`);
    await sleep(100);
  }
}
const fieldsOf = async (node) => { await sleep(300); await current(); for (const end = Date.now() + 30_000; ;) { const [a, b] = await Promise.all(gods.map((g) => request(g.rt.socket, { op: 'fields', fresh: true, ...(node ? { node } : {}) }, 15_000))), k = (x) => JSON.stringify([x.fields, x.words]); if (a.ok && !a.stale && !b.stale && k(a) === k(b)) return a; assert.ok(Date.now() < end, `the two clients differ: ${k(a)} / ${k(b)}`); await sleep(100); } };

let ground;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries'), id = `${randomBytes(16).toString('hex')}-1`;
  mkdirSync(entries);
  for (const from of ['body/humanoid.json', 'seating/bench.json', 'seating/chair.json', 'furniture/table.json']) cpSync(join(KINDS, from), join(entries, from.replace('/', '-')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', id]);
  assert.equal(seeded.code, 0, seeded.out);
  const token = `creator-${id}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${id} ${createHash('sha256').update(token).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  for (const k of [0, 1]) {
    const home = join(dir, `god${k}`, '.souls'), soul = `c_${id}`;
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${m[1]}/v2/ws` } } }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token } } } }), { mode: 0o600 });
    chmodSync(join(home, 'credentials.json'), 0o600);
    gods.push({ home, rt: runtimeOf(home, soul) });
  }
  for (const g of gods) for (const end = Date.now() + 60_000; ;) { // both signed in, with the world's copy and its kinds
    await god(g, 'status');
    const d = await god(g, 'describe');
    if (d.ok && !d.stale && d.nodes?.some((n) => /:ground$/.test(n.kind)) && (await god(g, 'search', 'bench')).ok) { ground = d.nodes.find((n) => /:ground$/.test(n.kind)).id; break; }
    assert.ok(Date.now() < end, JSON.stringify(d).slice(0, 600));
    await sleep(200);
  }
});
after(async () => {
  for (const g of gods) await request(g.rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

/** `rounds` times both make an entry of their own at once: how many answers said ok, and whose ok entry is not there. */
async function count(what, pair, there) {
  const lost = [], refused = [];
  let ok = 0;
  for (let n = 0; n < ROUNDS; n++) {
    const said = await pair(n), held = await there(n);
    for (const [k, a] of said.entries()) { if (a.ok) { ok++; if (!held[k]) lost.push(`round ${n + 1}, creator ${k + 1}`); } else refused.push(a.code); }
  }
  console.log(JSON.stringify({ what, rounds: ROUNDS, said_ok: ok, lost: lost.length, refused }));
  assert.deepEqual(lost, [], `${what}: ok was said of an entry that is not there`);
  assert.deepEqual(refused, [], `${what}: each has an entry of its own, so neither is in the other's way`);
}

const WORDED = ['eden:bench', 'eden:chair'];
test('kind words: two kinds named at once, both are named', { timeout: 1_800_000 }, () => count('kind-words',
  (n) => both(['kind-words', WORDED[0], '--alias', `pew${n}`], ['kind-words', WORDED[1], '--alias', `stool${n}`]),
  async (n) => { const text = (await fieldsOf()).words?.['110'] ?? ''; return [`eden:bench = pew${n}`, `eden:chair = stool${n}`].map((l) => text.split('\n').includes(l)); }));

const ring = (x) => ['--rect', `${x},0,2,2`];
test('zones: two drawn at once, both stand', { timeout: 1_800_000 }, () => count('zone',
  (n) => both(['zone', `a${n}`, 'park', ...ring(0)], ['zone', `b${n}`, 'park', ...ring(6)]),
  async (n) => { const z = (await agreed('layers')).zones.map((x) => x.name); return [z.includes(`a${n}`), z.includes(`b${n}`)]; }));

const claimed = async () => (await agreed('build', 'claims')).claims.map((c) => c.id), area = (n, z) => `${n * 3 - 60},${z},${n * 3 - 58},${z + 2}`;
/** Every claim but `but` given back, one after the other: a world holds eight at most. */
const cleared = async (but) => { for (const end = Date.now() + 60_000; ;) { const left = (await claimed()).filter((id) => id !== but); if (!left.length) return; assert.ok(Date.now() < end, left.join()); await god(gods[0], 'build', 'release', left[0]); } };
test('a long list of zones and of plans: each new one stands beside all the earlier ones', { timeout: 600_000 }, async () => {
  const had = (await agreed('layers')).zones.length, plan = join(dir, 'plan.json');
  writeFileSync(plan, JSON.stringify({ title: 'Row of houses', plots: Array.from({ length: 12 }, (_, k) => ({ id: `plot-${k}`, at: [k * 3 - 20, 30], size: [2, 2], use: 'house' })) }));
  for (let n = 0; n < 40; n++) assert.equal((await god(gods[0], 'zone', `long${n}`, 'park', ...ring(n % 10))).ok, true);
  assert.equal((await agreed('layers')).zones.length, had + 40);
  for (let n = 0; n < 6; n++) assert.equal((await god(gods[0], 'build', 'district', `row${n}`, '--file', plan)).ok, true);
  assert.deepEqual((await agreed('build', 'district')).districts.map((d) => d.id).sort(), Array.from({ length: 6 }, (_, n) => `row${n}`));
});

test('claims: two made at once, both stand', { timeout: 1_800_000 }, () => {
  let made;
  return count('claim', async (n) => (made = await both(['build', 'claim', `left${n}`, '--area', area(n, 0)], ['build', 'claim', `right${n}`, '--area', area(n, 40)])),
    async () => { const l = await claimed(); await cleared(); return made.map((a) => l.includes(a.claim?.id)); });
});

test('claims: two given back at once, both are gone and nobody else\'s is', { timeout: 1_800_000 }, async () => {
  await cleared();
  const stays = (await god(gods[0], 'build', 'claim', 'stays', '--area', area(0, 80))).claim.id;
  let two;
  await count('release', async (n) => {
    two = [];
    for (const [k, z] of [0, 40].entries()) { two.push((await god(gods[k], 'build', 'claim', `part${k}`, '--area', area(n, z))).claim.id); await claimed(); }
    return both(['build', 'release', two[0]], ['build', 'release', two[1]]);
  }, async () => { const l = await claimed(); assert.ok(l.includes(stays), 'the third claim'); await cleared(stays); return two.map((id) => !l.includes(id)); });
});

test('colours: two parts of one table coloured at once, both have their colour', { timeout: 1_800_000 }, async () => {
  const table = Object.values((await god(gods[0], 'place', 'eden:table', '--in', ground, '--at', '-8,-8')).names)[0];
  await fieldsOf(table);
  const hex = (n, k) => `#${(0x100000 + n * 16 + k).toString(16)}`;
  await count('recolor', (n) => both(['recolor', table, hex(n, 1), '--part', 'top'], ['recolor', table, hex(n, 2), '--part', 'legs']),
    async (n) => { const rows = Object.fromEntries((await fieldsOf(table)).fields['145'] ?? []); return [rows['part:top'] === parseInt(hex(n, 1).slice(1), 16), rows['part:legs'] === parseInt(hex(n, 2).slice(1), 16)]; });
});

test('a thing moved into another parent while the other gives it a name: the name goes with it, or its giver is told', { timeout: 1_800_000 }, async () => {
  const lost = [];
  let named = 0, refused = 0;
  for (let n = 0; n < ROUNDS; n++) {
    const [table, chair] = await Promise.all([god(gods[0], 'place', 'eden:table', '--in', ground, '--at', `${-20 - n * 3},-20`), god(gods[1], 'place', 'eden:chair', '--in', ground, '--at', `${-20 - n * 3},-24`)]).then((a) => a.map((x) => Object.values(x.names)[0]));
    await fieldsOf(table); await fieldsOf(chair);
    const [m, t] = await both(['move', chair, '--in', table, '--at', '0,0'], ['about', chair, '--title', `Chair ${n}`]);
    if (!t.ok || !m.ok) refused++;
    if (!t.ok) continue;
    named++;
    const now = m.moved?.now ?? chair, d = await agreed('describe');
    if (d.nodes.find((x) => x.id === now)?.name !== `Chair ${n}`) lost.push(`round ${n + 1}: ${JSON.stringify([m.moved, m.code])}`);
  }
  console.log(JSON.stringify({ what: 'move into another parent and a title', rounds: ROUNDS, said_ok: named, lost: lost.length, refused }));
  assert.deepEqual(lost, [], 'the title was said to be given, and the thing has none');
});

test('the same entry changed by both at once: one stands, and whoever is not told ok is told whose does', { timeout: 1_800_000 }, async () => {
  const USES = ['civic', 'park', 'commercial', 'farm'];
  let told = 0;
  for (let n = 0; n < ROUNDS; n++) {
    const said = await both(['zone', 'square', USES[n % 2], ...ring(n)], ['zone', 'square', USES[2 + n % 2], ...ring(n)]);
    const now = (await agreed('layers')).zones.filter((z) => z.name === 'square');
    assert.equal(now.length, 1);
    assert.ok([USES[n % 2], USES[2 + n % 2]].includes(now[0].use), JSON.stringify(now));
    for (const a of said.filter((x) => !x.ok)) { told++; assert.equal(a.code, 'edit.changed-meanwhile', JSON.stringify(a)); assert.match(a.detail, /^another client of this world's creator changed the zone square a moment before: it is now (civic|park|commercial|farm), round .*\. That stands, and yours was not sent$/); assert.match(a.fix, / god zone square /); }
    assert.ok(said.some((a) => a.ok), 'one of the two is in');
  }
  console.log(JSON.stringify({ what: 'the same zone', rounds: ROUNDS, told }));
});
