// soulsimulation/soulsimulation#4932 on a real local world: two Souls drive two things to one place by its name, get out,
// and drive on together. The kit's test world (`testworld`) with four driven things and three huts on its open ground,
// seeded with two Souls, served by `worldd serve` behind the real gateway; each Soul acts by its own commands, as its
// owner's agent does. Nobody thinks. Two cars, then two bicycles; six seconds apart in either order, at the same moment, and
// once the first stands there.
//
// It needs a world that takes how near a steer may end (`carrier:steer`'s parameter 2). `tools/test.mjs` runs the programs of
// the kit in `kit/`, whatever WORLDD names, so until the pinned kit has such a world it is set aside there (AWAY).

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { THERE_M } from './drive.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = join(root, 'src/cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Both are on foot again so long after the later drive's answer, and so long after the first got in, s. */
const OUT_S = 20, ALL_S = 180;
/** Name, kind, where (mm) and the box it is on the walkers' map, by its halves and height. */
const DRIVEN = [['red car', 'open_car', [20_000, 22_000], [850, 1850, 1400]], ['blue car', 'open_car', [23_200, 22_000], [850, 1850, 1400]],
  ['red bicycle', 'bicycle', [28_000, 22_000], [100, 850, 1000]], ['blue bicycle', 'bicycle', [28_900, 22_000], [100, 850, 1000]]];
const HUTS = [['the north hut', [40_000, -20_000], [1000, 1000, 2500]], ['the long hut', [70_000, -50_000], [1500, 1000, 2500]], ['the far hut', [25_000, -80_000], [800, 1200, 2500]]];

const dir = mkdtempSync(join(tmpdir(), 'souls-4932-'));
const procs = [], daemons = [], souls = [], told = []; // `told`: what the world said of its things, for a run that fails

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; told.push(...String(d).split('\n').filter((l) => /^worldd: /.test(l))); const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}

/** One command of Soul `who`, as an agent's shell runs it: its last line, and when it came back. */
function soul(who, ...args) {
  const p = spawn(process.execPath, [CLI, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: who.home, SOULS_REPLICA_PKG: PKG }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = ''; p.stdout.on('data', (d) => { out += d; });
  return new Promise((ok) => p.on('exit', () => { const last = out.trim().split('\n').at(-1); console.log(`${who.name} $ ${args.join(' ')}\n  ${last.slice(0, 300)}`); ok(JSON.parse(last)); }));
}
/** An act to its end: `{ done, words }`. A long one gives back before that and is waited on again. A drive ends `resolved`, whether
 *  it came there or not: its reason says which. */
async function act(who, word) {
  let r = await soul(who, 'act', word, '--wait');
  for (let k = 0; k < 6 && r.phase === 'running'; k++) r = await soul(who, 'receipt', String(r.sequence ?? r.receipt?.sequence), '--wait');
  const last = r.receipt?.answers?.at(-1) ?? r, words = `${r.phase} ${last.reason ?? r.code ?? ''}: ${last.detail ?? r.detail ?? ''}`;
  console.log(`${who.name}: ${word}: ${words}`);
  return { done: r.ok === true && (r.phase === 'done' || last.reason === 'completed'), words };
}

before(async () => {
  assert.equal((await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir])).code, 0);
  const path = join(dir, 'testworld-s1-t0.facts.json'), facts = JSON.parse(readFileSync(path, 'utf8'));
  for (const kind of ['open_car', 'bicycle']) {
    const ref = `core-${kind.replace('_', '-')}@1`;
    facts.kinds.push({ ref, hash: createHash('sha256').update(`souls/testworld/${ref}`).digest('hex'), name: `core:${kind}`, form: 'point' });
  }
  const put = (id, def, [x, z], [hx, hz, high]) => facts.things.push({ id: id.replaceAll(' ', '-'), def, ref: def, parent: null, pose: [x, 0, z, 0], world: [x, 0, z, 0], scale_ppm: 1_000_000, name: id, solids: [[0, 0, hx, hz, 0, 0, high, 0, 0]] });
  for (const [id, kind, at, box] of DRIVEN) put(id, `core-${kind.replace('_', '-')}@1`, at, box);
  for (const [id, at, box] of HUTS) put(id, 'testworld-box@1', at, box);
  writeFileSync(path, JSON.stringify(facts));
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  cpSync(join(root, 'kit/share/content/kinds'), entries, { recursive: true });
  const seeded = await run(bin('worldd'), ['seed', '--facts', path, '--dir', folder, '--souls', '2', '--at', '24,26', '--entries', entries]);
  assert.equal(seeded.code, 0, seeded.out);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  for (const [k, name] of ['Ada', 'Bo'].entries()) {
    const id = `s_${tokens[k].split('.')[0].slice('soul-'.length)}`, home = join(dir, name, '.souls');
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${m[1]}/v2/ws` } }, souls: { [id]: { name, world: 'local' } } }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token: tokens[k] } } } }), { mode: 0o600 });
    chmodSync(join(home, 'credentials.json'), 0o600);
    const who = { name, id, home }; souls.push(who); daemons.push(runtimeOf(home, id));
    await soul(who, 'status');
    for (let n = 0; ; n++) { const s = await request(daemons[k].socket, { op: 'status' }).catch(() => null); if (s?.connected && !s.syncing) break; assert.ok(n < 300, 'the Soul signs in'); await sleep(100); }
  }
});
after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const idOf = async (who, name) => { const r = (await soul(who, 'find', name, '--limit', '1')).found?.[0]; assert.equal(r?.name, name); return r.id; };

/** Both get in, drive to `hut` (`gap`: seconds between the two, or the first stands there already) and get out. */
async function trip(things, hut, first, gap) {
  const said = [], from = Date.now(), ids = await Promise.all(souls.map((who, k) => idOf(who, things[k])));
  const place = await idOf(souls[0], hut);
  for (const [k, r] of (await Promise.all(souls.map((who, k) => act(who, `ride:${ids[k]}`)))).entries()) if (!r.done) said.push(`${souls[k].name} does not get in: ${r.words}`);
  const drive = (k) => act(souls[k], `drive:${hut}`), one = drive(first);
  if (gap === 'parked') await one; else if (gap) await sleep(gap * 1000);
  const [a, b] = await Promise.all([one, drive(1 - first)]), drives = first ? [b, a] : [a, b], answered = Date.now();
  for (const [k, r] of drives.entries()) if (!r.done || !/ completed: at /.test(r.words)) said.push(`${souls[k].name}'s drive: ${r.words}`);
  // Each sits in its own, which stands within reach of the hut; its seats are within a metre of its middle.
  for (const [k, who] of souls.entries()) {
    const { seat } = await soul(who, 'look'), off = (await soul(who, 'inspect', place)).metres;
    console.log(`${who.name} sits in ${seat?.name}, ${off} m from ${hut}`);
    if (seat?.id !== ids[k]) said.push(`${who.name} sits in ${seat?.name}`);
    if (!(off <= THERE_M + 1)) said.push(`${things[k]} stands ${off} m from ${hut}`);
  }
  for (const [k, r] of (await Promise.all(souls.map((who) => act(who, 'rise')))).entries()) if (!r.done) said.push(`${souls[k].name} does not get out: ${r.words}`);
  for (const who of souls) if ((await soul(who, 'look')).seat) said.push(`${who.name} still sits`);
  const out = (Date.now() - answered) / 1000, all = (Date.now() - from) / 1000;
  console.log(`out ${out.toFixed(1)} s after the later drive ended, ${all.toFixed(1)} s in all`);
  if (out > OUT_S) said.push(`out only after ${out} s`);
  if (all > ALL_S) said.push(`${all} s in all`);
  return said.map((s) => `${hut}, ${souls[first].name} first, ${gap}: ${s}`);
}

for (const [what, things] of [['cars', ['red car', 'blue car']], ['bicycles', ['red bicycle', 'blue bicycle']]]) {
  test(`#4932: two Souls drive two ${what} to one place, get out, and drive on from there together`, { timeout: 900_000 }, async () => {
    const wrong = [];
    for (const [hut, first, gap] of [['the north hut', 0, 6], ['the long hut', 1, 6], ['the far hut', 0, 0], ['the north hut', 1, 'parked']]) wrong.push(...await trip(things, hut, first, gap));
    if (wrong.length) {
      console.log(told.join('\n'));
      for (const who of souls) for (const f of readdirSync(who.home, { recursive: true }).filter((n) => n.endsWith('.log'))) console.log(`${who.name} ${f}\n${readFileSync(join(who.home, f), 'utf8').split('\n').filter((l) => / drive \d/.test(l)).join('\n')}`);
    }
    assert.deepEqual(wrong, []);
  });
}

test('#4932: a drive to a point beside a thing ends on that point, also from right beside the thing', { timeout: 300_000 }, async () => {
  const [who] = souls, [x, z] = HUTS[2][1].map((v) => v / 1000), car = await idOf(who, 'red car');
  for (const word of [`ride:${car}`, 'drive:the far hut']) { const r = await act(who, word); assert.ok(r.done, r.words); }
  for (const [side, at] of [['7 m N', [x, z - 7]], ['9.5 m E', [x + 9.5, z]]]) {
    const r = await act(who, `drive:${side} of the far hut`), stood = /It stands at (-?[\d.]+),(-?[\d.]+)/.exec(r.words)?.slice(1).map(Number);
    assert.ok(r.done && r.words.includes(`at "${side} of 'the far hut'"`), r.words);
    assert.ok(stood && Math.hypot(stood[0] - at[0], stood[1] - at[1]) <= 0.5, `${r.words}: not ${at}`);
    // And as the world has it, by another way than the drive's own words.
    const { metres } = await soul(who, 'inspect', await idOf(who, 'the far hut')), { at_m } = await soul(who, 'look');
    assert.ok(Math.abs(metres - Number.parseFloat(side)) <= 1, `${metres} m from it, in its seat`);
    assert.ok(Math.hypot(at_m[0] - at[0], at_m[1] - at[1]) <= 1.5, `look says ${at_m}`);
  }
  assert.ok((await act(who, 'rise')).done);
});

test('a plan that gets in and drives on at once, by the place\'s id and to a point, is never stopped as not aboard', { timeout: 900_000 }, async () => {
  const [who] = souls, bike = await idOf(who, 'red bicycle'), hut = await idOf(who, 'the north hut'), wrong = [];
  for (let k = 0; k < 8; k++) {
    const set = await soul(who, 'plan', `act ride:${bike}`, `act drive:${k % 2 ? `${28 + k},${20 - k}` : hut}`, 'act rise');
    assert.ok(set.ok, JSON.stringify(set));
    let { plan } = set;
    for (let n = 0; plan?.status === 'running' && n < 180; n++) { await sleep(500); ({ plan } = await soul(who, 'plan')); }
    console.log(`plan ${k + 1}, to ${k % 2 ? 'a point' : 'an id'}: ${JSON.stringify(plan).slice(0, 600)}`);
    if (plan?.status !== 'done') { wrong.push(`${k + 1}: ${plan?.status} at step ${plan?.step}: ${plan?.reason}`); await soul(who, 'plan', 'stop'); await act(who, 'rise'); }
  }
  assert.deepEqual(wrong, []);
});
