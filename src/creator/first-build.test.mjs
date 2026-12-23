// soulsimulation/soulsimulation#10091: the first build a new creator is told to make is one command that works as it is
// printed. The kit's own library in a home of the test's, a stand-in for the creator's client; on a real local world,
// scenes.world.test.mjs. Run as `node tools/test.mjs src/creator/first-build.test.mjs`.

import '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ARRIVAL_CLEAR_M, firstBuildOf } from './first-build.mjs';
import { firstBuild, GOD_ANSWER_MOST, godAnswer, godPairWait } from './pair-wait.mjs';
import { copySpace, overlap, PROBE_MOST } from './space.mjs';

const KINDS = resolve(dirname(fileURLToPath(import.meta.url)), '../../kit/share/content/kinds');
const root = mkdtempSync(join(tmpdir(), 'souls-first-build-'));
after(() => rmSync(root, { recursive: true, force: true }));
const home = join(root, '.souls');
mkdirSync(join(home, 'kinds'), { recursive: true });
for (const d of readdirSync(KINDS, { withFileTypes: true }).filter((x) => x.isDirectory())) {
  for (const f of readdirSync(join(KINDS, d.name)).filter((x) => x.endsWith('.json'))) cpSync(join(KINDS, d.name, f), join(home, 'kinds', `${d.name}-${f}`));
}

const um = (x, z) => [x * 1e6, 0, z * 1e6];
const bench = (id, x, z) => ({ id, name: id, kind: 'eden:bench@x', parent: 's-0', pos: um(x, z), solids: [[0, 0, 1000, 500, 0, 0, 450]] });
const world = (...things) => [{ id: 'w-0', name: 'the world', kind: 'souls:place@x', parent: null }, { id: 's-0', name: 'ground 0', kind: 'eden:ground@x', parent: 'w-0' }, ...things];
/** The creator's client, stood in: its copy, where Souls arrive (mm), and the world's answer to each check. */
const askOf = (nodes, { arrives = [5000, 5000], takes = () => ({ ok: true }) } = {}) => {
  const checks = [], asks = [];
  return { checks, asks, ask: async (r) => {
    asks.push(r);
    if (r.op === 'space') return { ok: true, nodes };
    if (r.op === 'fields') return { ok: true, id: 'w-0', fields: arrives ? { 93: arrives } : {} };
    assert.deepEqual([r.op, r.check], ['edit', true], 'nothing is written: every edit is a check');
    checks.push(r.ops);
    // the world's own rule: a check keeps no words, so it takes none
    if (r.ops.some((o) => Object.values(o.fields ?? {}).some((v) => v?.words !== undefined))) return { ok: false, code: 'edit.check-has-words' };
    return takes(r.ops, checks.length);
  } };
};
const box = ([x, z], [w, d]) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
const spotIn = (command) => /^node soul\.mjs god scene place camp-fire --at (-?[\d.]+),(-?[\d.]+)$/.exec(command)?.slice(1).map(Number);

test('a fresh world: the whole command of the scene that fits, near where Souls arrive and clear of it, checked by the world', async () => {
  const c = askOf(world()), { command, what } = await firstBuildOf({ home, world: 'w1', ask: c.ask }), at = spotIn(command);
  assert.ok(at, command);
  assert.equal(what, 'the scene camp-fire');
  assert.ok(Math.abs(at[0] - 5) >= 4 + ARRIVAL_CLEAR_M || Math.abs(at[1] - 5) >= 4 + ARRIVAL_CLEAR_M, `${at} leaves 5,5 clear`);
  assert.ok(Math.hypot(at[0] - 5, at[1] - 5) <= 9, `${at} is near 5,5`);
  assert.equal(c.checks.length, 1);
  assert.ok(c.checks[0].some((o) => /marshmallow_fire/.test(o.kind)) && c.checks[0].every((o) => o.op === 'place'), 'the very things were checked');
});

test('things round the arrival: the spot is free of each; one the world refuses is passed over, and a few refusals end the search', async () => {
  const things = [bench('b-1', 5, 11), bench('b-2', 11, 5), bench('b-3', 5, -1), bench('b-4', -1, 5)], nodes = world(...things);
  const at = spotIn((await firstBuildOf({ home, world: 'w1', ask: askOf(nodes).ask })).command), space = copySpace(nodes);
  for (const b of things) assert.ok(!overlap(box(at, [8, 8]), box(space.planOf(b.id).centre, [2, 1])), `${at} is clear of ${b.id}`);
  const second = askOf(nodes, { takes: (_ops, n) => (n === 1 ? { ok: false, code: 'edit.overlaps-thing' } : { ok: true }) });
  const next = spotIn((await firstBuildOf({ home, world: 'w1', ask: second.ask })).command);
  assert.notDeepEqual(next, at);
  assert.equal(second.checks.length, 2);
  const never = askOf(nodes, { takes: () => ({ ok: false, code: 'edit.would-bury' }) });
  assert.equal(await firstBuildOf({ home, world: 'w1', ask: never.ask }), null);
  assert.equal(never.checks.length, 2 * PROBE_MOST, 'the scene, then the batch');
});

test('no scene fits: the batch carries the ground\'s id and a spot for each thing, apart, and the answer stays whole', async () => {
  const c = askOf(world(bench('b-1', 5, 9))), { command, what } = await firstBuildOf({ home, world: 'w1', ask: c.ask, scenes: [] });
  const ops = JSON.parse(/^node soul\.mjs god batch '(.*)'$/.exec(command)[1]);
  assert.ok(ops.length >= 1 && ops.every((o) => o.op === 'place' && o.in === 's-0' && o.at.length === 3 && o.at.every(Number.isFinite) && o.on_ground === true), command);
  assert.equal(new Set(ops.map((o) => String(o.at))).size, ops.length);
  assert.deepEqual(c.checks.at(-1).map((o) => o.at), ops.map((o) => o.at.map((v) => Math.round(v * 1000))), 'what was checked is what is printed');
  const say = firstBuild([5, 5]).say, a = godAnswer({ step: 'connected', connected: true, world: 'w1', next: command, say: `It places ${what}. ${say}` });
  assert.ok(Buffer.byteLength(JSON.stringify(a)) <= GOD_ANSWER_MOST);
  assert.equal(a.next, command);
});

test('a copy that comes a moment later is waited for; none in time, or a world with no open ground, gives no command', async () => {
  let n = 0, clock = 0;
  const late = askOf(world()), time = { now: () => clock, sleep: async (ms) => { clock += ms; } };
  const ask = async (r) => (r.op === 'space' && n++ < 3 ? { ok: false, code: 'edit.no-copy' } : late.ask(r));
  assert.ok(spotIn((await firstBuildOf({ home, world: 'w1', ask, ...time })).command));
  assert.equal(clock, 1500);
  assert.equal(await firstBuildOf({ home, world: 'w1', ask: async () => { throw new Error('no answer'); }, ...time }), null);
  assert.equal(await firstBuildOf({ home, world: 'w1', ask: askOf([{ id: 'w-0', kind: 'souls:place@x', parent: null }]).ask }), null);
});

test('in a home that is the creator of several worlds each command says which, and the answer stays whole', async () => {
  const id = `c_${'ab'.repeat(16)}-4`, grant = `creator-${'ab'.repeat(16)}-4`, url = (w) => `https://worlds.test/${w}`;
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: Object.fromEntries(['eden', 'mars'].map((w) => [w, { url: url(w) }])) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { eden: { token: `${grant}.made-up` } }, [`${id}-in-mars`]: { mars: { token: `${grant}.made-up` } } } }), { mode: 0o600 });
  writeFileSync(join(home, 'pairing.log'), `${JSON.stringify({ ok: true, soul: `${id}-in-mars` })}\n`); // mars was just approved
  const c = askOf(world());
  const a = await godPairWait({ home, url: url('mars'), grant, ask: async (_id, r) => (r.op === 'status' ? { ok: true, connected: true } : r.op === 'pending' ? { ok: true, mail: 0 } : c.ask(r)) });
  assert.match(a.next, /^node soul\.mjs god scene place camp-fire --at -?[\d.]+,-?[\d.]+ --world mars$/);
  assert.match(a.say, /god look <id> --out <file> --world mars`.* add `--world mars` to a command for this one\.$/, `nothing is cut: ${a.say}`);
  assert.ok(Buffer.byteLength(JSON.stringify(a)) <= GOD_ANSWER_MOST, `${Buffer.byteLength(JSON.stringify(a))} bytes`);
  const batch = await firstBuildOf({ home, world: 'mars', which: ' --world mars', ask: askOf(world()).ask, scenes: [] });
  assert.match(batch.command, /^node soul\.mjs god batch '.*' --world mars$/);
});
