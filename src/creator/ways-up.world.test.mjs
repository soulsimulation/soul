// soulsimulation/soulsimulation#11722 on a real local world: a ship of one's own that Souls can do nothing with. `god check
// define` and `god define` say so in `use`, with the floor and the ladder for its deck. The rows are taken from the answer as
// they stand and put into the record; then nothing more is said, and the seeded Soul climbs up and stands on the deck, 3 m up.
// The ship as it was made has no floor to go to. Run as places.world.test.mjs is run (the kit's world programs, or WORLDD,
// GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-ways-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;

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
    await sleep(50);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let soulHome, godHome;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(resolve(v2, 'kit/share/content/kinds/body/humanoid.json')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`,
    '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gatewayUrl);
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' })).connected);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

// A hull whose fore deck is 3 m up and free, and a house on its rear half; nothing in it but its boxes.
const SHIP = { format: 'souls-entry/1', kind: 'ways:ship', owner: 'thing', text: { card: 'A ship.' },
  geometry: { bounds_mm: [9000, 6000, 4000], solids_mm: [[-2000, 0, 2500, 2000, 0, 0, 3000], [2500, 0, 2000, 2000, 0, 0, 6000]] },
  looks: { shape: { palette: { hull: '#1d3557' }, shapes: [{ kind: 'box', at: [-2000, 1500, 0], size: [5000, 3000, 4000], tint: 'hull' }, { kind: 'box', at: [2500, 3000, 0], size: [4000, 6000, 4000], tint: 'hull' }] } } };
const fileOf = (name, record) => { const f = join(dir, `${name}.json`); writeFileSync(f, JSON.stringify(record)); return f; };
const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };
/** The climb thing `id` offers the Soul to its own deck, sent and waited for; `top` m up, within `half` [x, z] m of `mid`.
 *  A body on a floor gives its place in the frame of the thing that holds the floor. */
async function climbs(id, bodyId, top, mid, half) {
  let seen; // the Soul's own copy of the thing and its kind comes a moment later
  const offer = await waitFor(() => { seen = cli(SOULS, soulHome, ['object', id]); return seen.offers?.find((o) => o.name.startsWith('climb to deck of ')); }, 20_000)
    .catch(() => assert.fail(`the climb is offered: ${JSON.stringify(seen)}`));
  const up = cli(SOULS, soulHome, ['act', offer.place, '--wait']), now = () => cli(GOD, godHome, ['describe', bodyId]);
  assert.equal(up.phase ?? up.final ?? up.result, 'done', JSON.stringify(up));
  const on = await waitFor(() => { const b = now(); return b.in?.some((p) => p.id === id) && Math.abs(b.at[1] - top) <= 0.02 ? b.at : null; }, 20_000)
    .catch(() => assert.fail(`the Soul is not on it, ${top} m up: ${JSON.stringify(now())}`));
  assert.ok(Math.abs(on[0] - mid[0]) <= half[0] && Math.abs(on[2] - mid[1]) <= half[1], `on the deck: ${on}`);
}
const floorsOf = (id) => cli(GOD, godHome, ['describe']).nodes.filter((n) => n.parent === id && /:floor$/.test(String(n.kind).split('@')[0]));

test('a ship nobody can board: told at check and at define, and with the rows it was told a Soul stands on its deck', async () => {
  const plain = fileOf('plain', SHIP), checked = cli(GOD, godHome, ['check', 'define', plain]), defined = cli(GOD, godHome, ['define', plain]);
  for (const a of [checked, defined]) {
    assert.equal(a.ok, true, JSON.stringify(a));
    assert.match(a.use?.say ?? '', /^Souls can walk up to it and nothing else\./, JSON.stringify(a));
  }
  const rows = JSON.parse(`{${defined.use.up.slice(defined.use.up.indexOf('"floors"'))}}`);
  assert.equal(rows.floors[0].top_mm, 3000, 'the free deck, not the house over it');
  const mended = cli(GOD, godHome, ['define', fileOf('boarded', { ...SHIP, kind: 'ways:boarded', geometry: { ...SHIP.geometry, ...rows } })]);
  assert.equal(mended.ok, true, JSON.stringify(mended));
  assert.equal(mended.use, undefined, 'nothing more is said');

  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const before = placed(cli(GOD, godHome, ['place', 'ways:ship', '--in', ground.id, '--at', '14,0,16'])), ship = placed(cli(GOD, godHome, ['place', 'ways:boarded', '--in', ground.id, '--at', '14,0,6']));
  assert.deepEqual(floorsOf(before), [], 'as made it has no floor to go to');
  assert.equal(floorsOf(ship).length, 2, 'the deck, and the ground at the ladder\'s foot');
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  const body = await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000), bodyId = typeof body === 'string' ? body : body.id;
  await climbs(ship, bodyId, 3, [-2, 0], [2.5, 2]);

  // `make` says it of a longer one, with the rows for that length; they go into the record it kept
  const longer = cli(GOD, godHome, ['make', '--name', 'ways:longer', '--like', 'ways:ship', '--width', '12.5']);
  assert.equal(longer.ok, true, JSON.stringify(longer));
  assert.match(longer.use?.say ?? '', /^Souls can walk up to it and nothing else\./, JSON.stringify(longer));
  const kept = JSON.parse(readFileSync(join(godHome, longer.saved), 'utf8')), own = JSON.parse(`{${longer.use.up.slice(longer.use.up.indexOf('"floors"'))}}`);
  const climbable = cli(GOD, godHome, ['check', 'define', fileOf('longer', { ...kept, kind: 'ways:longer_up', geometry: { ...kept.geometry, ...own } })]);
  assert.deepEqual([climbable.ok, climbable.use], [true, undefined], JSON.stringify(climbable));

  // a floor set back as far as a ladder still reaches, 659 mm behind the side it stands at: the world takes the Soul there too
  const back = { ...SHIP, kind: 'ways:stage', geometry: { bounds_mm: [4000, 2000, 5318], solids_mm: [[0, 0, 2000, 2000, 0, 0, 2000]] }, looks: { shape: { palette: { hull: '#1d3557' }, shapes: [{ kind: 'box', at: [0, 1000, 0], size: [4000, 2000, 4000], tint: 'hull' }] } } };
  const told = cli(GOD, godHome, ['check', 'define', fileOf('stage', back)]).use.up, add = JSON.parse(`{${told.slice(told.indexOf('"floors"'))}}`);
  assert.equal(cli(GOD, godHome, ['define', fileOf('stage-up', { ...back, geometry: { ...back.geometry, ...add } })]).ok, true);
  const stage = placed(cli(GOD, godHome, ['place', 'ways:stage', '--in', ground.id, '--at', '14,0,-6']));
  await climbs(stage, bodyId, 2, [0, 0], [2, 2]);

  // the highest floor told without a ladder is named as a place and stepped onto; one at two steps is told with a ladder, and climbed
  const low = (mm) => ({ ...SHIP, kind: `ways:low${mm}`, geometry: { bounds_mm: [4000, mm, 4000], solids_mm: [[0, 0, 2000, 2000, 0, 0, mm]] }, looks: { shape: { palette: { hull: '#1d3557' }, shapes: [{ kind: 'box', at: [0, mm / 2, 0], size: [4000, mm, 4000], tint: 'hull' }] } } });
  const built = (mm, x) => {
    const said = cli(GOD, godHome, ['check', 'define', fileOf(`low${mm}`, low(mm))]).use.up, floor = JSON.parse(`{${said.slice(said.indexOf('"floors"'))}}`);
    assert.deepEqual([floor.floors[0].top_mm, floor.ladders?.length], [mm, mm <= 430 ? undefined : 1], said);
    assert.equal(cli(GOD, godHome, ['define', fileOf(`low${mm}-up`, { ...low(mm), geometry: { ...low(mm).geometry, ...floor } })]).ok, true);
    const tried = [[x, -6], [x, 16], [x, -16], [24, x]].map((p) => () => cli(GOD, godHome, ['place', `ways:low${mm}`, '--in', ground.id, '--at', p.join(',')]));
    let put; for (const go of tried) if ((put = go()).ok) break;
    return placed(put);
  };
  const step = built(430, 4), seen = await waitFor(() => { const o = cli(SOULS, soulHome, ['object', step]); return o.places?.length ? o : null; }, 20_000);
  const onto = cli(SOULS, soulHome, ['act', seen.places[0].id, '--wait']), now = () => cli(GOD, godHome, ['describe', bodyId]);
  assert.equal(onto.phase ?? onto.final ?? onto.result, 'done', JSON.stringify(onto));
  await waitFor(() => { const b = now(); return b.in?.some((p) => p.id === step) && Math.abs(b.at[1] - 0.43) <= 0.005; }, 20_000).catch(() => assert.fail(`the Soul is not on it, 0.43 m up: ${JSON.stringify(now())}`));
  await climbs(built(440, -6), bodyId, 0.44, [0, 0], [2, 2]);
});
