// soulsimulation/soulsimulation#8826 on a real local world: a Soul 14 m from a chair puts the candle it holds next to it.
// A world that puts things down only within reach refuses; the refusal's next step, followed as it stands, ends with the
// candle put down, and `set-down --wait` does the same with one walk and one put. A world from before that rule puts it
// down at once, as before, and nothing walks. Which of the two this world is, its first answer says. With a key the
// whole command is one put, however often it is sent; seated, the Soul rises for the walk. Run as places.world.test.mjs
// is run (the kit's world programs, or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds;
// its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { current, ready, someAtOnce, whole as withReceipt } from '../../test/there.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, KINDS = join(root, 'kit/share/content/kinds');
const SOULS = join(here, 'souls.mjs'), GOD = join(here, '../creator/souls-god.mjs');
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['lights-candle.json', 'lights/candle.json'], ['seating-chair.json', 'seating/chair.json'], ['furniture-long_table.json', 'furniture/long_table.json']];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-8826-')), procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready || c ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out: ${f}`);
    await sleep(100);
  }
}
const cli = (path, home, args) => current(args, () => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 700)}`);
  return JSON.parse(last);
});
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(join(KINDS, from)));
  return home;
}

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('a set-down 14 m away: its refusal\'s next step, followed, puts the thing down; --wait walks once and puts once', { timeout: 300_000 }, async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(join(KINDS, from)));
  await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '30,-10', '--entries', entries, '--creator', creator]);
  const token = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0], godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const url = `ws://${m[1]}/v2/ws`, id = `s_${token.split('.')[0].slice('soul-'.length)}`;
  const soulHome = homeFor('a', id, token, url), godHome = homeFor('god', `c_${creator}`, godToken, url);
  daemons.push(runtimeOf(soulHome, id), runtimeOf(godHome, `c_${creator}`));
  const soul = (...args) => cli(SOULS, soulHome, args), god = (...args) => cli(GOD, godHome, args);
  soul('status');
  god('status');
  for (const rt of daemons) await ready(rt);
  soul('act', 'life:join');
  await waitFor(() => soul('status').body);
  const ground = god('describe').nodes.find((n) => /:ground$/.test(n.kind)).id, made = (o) => { assert.equal(o.ok, true, JSON.stringify(o)); return Object.values(o.names)[0]; };
  const chair = made(god('place', 'eden:chair', '--in', ground, '--at', '35,0,-10')), candle = made(god('place', 'eden:candle', '--in', ground, '--at', '31.5,0,-10'));
  const seat = made(god('place', 'eden:chair', '--in', ground, '--at', '37,0,-24'));
  await waitFor(() => { const o = soul('object', candle); return o.ok === true; });
  const spot = god('name-place', 'Spot', '--rect', '35,-2,4,4').place.id;
  // What is in its hands, as `look` says it: the things, or the word `nothing`.
  const held = () => { const { holding } = soul('look', '--fresh'); assert.ok(holding === 'nothing' || Array.isArray(holding), JSON.stringify(holding)); return holding !== 'nothing' && holding.some((h) => h.id === candle); };
  const takeFar = () => {
    if (!held()) { soul('act', `walk:${candle}`, '--wait'); const took = soul('act', 'pick_up', candle, '--wait'); assert.equal(took.phase, 'done', JSON.stringify(took)); }
    const went = soul('act', 'walk:35,-24', 'gait=run', '--wait');
    assert.equal(went.phase, 'done', JSON.stringify(went));
    assert.equal(held(), true, 'in its hand, 14 m away');
  };

  // Sent with no --wait, then its receipt: what a Soul reads.
  takeFar();
  const first = soul('receipt', String(soul('set-down', candle, 'next_to', chair).sequence), '--wait'), reach = first.reason === 'out-of-reach';
  if (reach) {
    // to the point the world names to stand at (its answer's field 9), or to the thing where it names none
    assert.deepEqual([first.ok, first.try.then], [false, `set-down ${candle} next_to ${chair}`], JSON.stringify(first.try));
    assert.match(first.try.act, first.stand ?? first.receipt?.stand ? /^walk:-?[\d.]+,-?[\d.]+$/ : new RegExp(`^walk:${chair}$`));
    assert.equal(soul('act', first.try.act, '--wait').phase, 'done');
    const put = soul(...first.try.then.split(' '), '--wait');
    assert.deepEqual([put.ok, put.phase, put.walked], [true, 'done', undefined], JSON.stringify(put));
  } else assert.deepEqual([first.ok, first.phase, first.try], [true, 'done', undefined], JSON.stringify(first));

  // The whole act asked for at once.
  takeFar();
  const whole = soul('set-down', candle, 'next_to', chair, '--wait');
  assert.deepEqual([whole.ok, whole.phase, whole.verb], [true, 'done', 'hands:set-down'], JSON.stringify(whole));
  // Where a --wait set-down walked: a world that names a place to stand (the answer's field 9,
  // soulsimulation/soulsimulation#8948) is walked to at that point on its node (stand-there, #428); a world without the
  // field, through its offer, to the thing (or, for an area, its middle).
  const stood = (w) => w?.to === ground && Array.isArray(w.at) && w.at.length === 3;
  if (reach) assert.ok(whole.walked?.to === chair || stood(whole.walked), `one walk where the world asks for it: ${JSON.stringify(whole.walked)}`);
  else assert.equal(whole.walked, undefined, 'none where the world does not ask for one');
  // In a place drawn as an area: its middle, where the walk goes too, since one to the place ends at its edge.
  takeFar();
  const area = soul('set-down', candle, 'in', spot, '--wait');
  assert.deepEqual([area.ok, area.phase], [true, 'done'], JSON.stringify(area));
  if (reach) assert.ok(stood(area.walked) || /^3[3-7](\.\d+)?,-[0-4](\.\d+)?$/.test(area.walked?.to ?? ''), JSON.stringify(area.walked));
  if (reach) assert.equal(whole.sequence - first.sequence > 0 && whole.walked.sequence < whole.sequence, true);

  // soulsimulation#11826: the same as a step of a plan, both by name, from as far: it walks once, puts it down, and says what comes next
  takeFar();
  assert.equal(soul('plan', 'set-down candle in Spot', 'say "there it stands"').ok, true);
  await waitFor(() => { const { plan } = soul('plan'); assert.notEqual(plan.status, 'paused', JSON.stringify(plan)); return plan.status === 'done'; });
  assert.equal(held(), false, 'put down by its plan');
  // with nothing in its hands, a set-down alone says so
  assert.match(soul('set-down').detail, /nothing in your hands/);

  // With a key, from afar: put down once; the same command again sends nothing, also with the thing back in the hand.
  takeFar();
  const keyed = ['set-down', candle, 'next_to', chair, '--wait', '--key', 'k1'], once = soul(...keyed);
  assert.deepEqual([once.ok, once.phase, held()], [true, 'done', false], JSON.stringify(once));
  takeFar();
  const again = soul(...keyed);
  assert.deepEqual([again.ok, again.phase, again.sequence, again.repeat, held()], [true, 'done', once.sequence, true, true], JSON.stringify(again));
  // Seated 14 m away: it rises for the walk, and puts the thing down.
  const sat = soul('act', `sit:${seat}`, '--wait');
  assert.equal(sat.phase, 'done', JSON.stringify(sat));
  const risen = soul('set-down', candle, 'next_to', chair, '--wait');
  assert.deepEqual([risen.ok, risen.phase, held()], [true, 'done', false], JSON.stringify(risen));
  assert.deepEqual([Boolean(risen.rose), reach ? risen.walked?.to === chair || stood(risen.walked) : risen.walked], reach ? [true, true] : [false, undefined], JSON.stringify(risen));

  // On a long table: a word it does not take is refused and the candle stays in the hand; the way that refusal gives ends at the end walked
  // to; and each answer says where on the top the candle stands, as the world has it.
  const table = made(god('place', 'eden:long_table', '--in', ground, '--at', '35,0,-34'));
  await waitFor(() => soul('object', table).ok === true);
  takeFar();
  for (const more of [['x=1', 'z=0'], ['east', 'end']]) {
    const no = soul('set-down', candle, 'on', table, ...more, '--wait');
    assert.deepEqual([no.ok, no.code, held()], [false, 'unknown-word', true], JSON.stringify(no));
    assert.match(no.detail, /nothing was sent.*first walk to that end, as in walk 1 m E of <thing id>/);
  }
  const all = [], setDown = (...words) => { const a = withReceipt(() => soul('set-down', candle, ...words, '--wait'), (x) => x.receipt?.rests, (n) => soul('receipt', String(n))); all.push(a); return a; };
  const RESTS = /^on .+ \((\S+)\), (?:in its middle|(\d\.\d\d) m (\w+) of its middle), (\d\.\d\d) m from its (\w+) end$/;
  for (const side of ['E', 'W']) {
    if (!held()) { soul('act', `walk:${candle}`, '--wait'); assert.equal(soul('act', 'pick_up', candle, '--wait').phase, 'done'); }
    assert.equal(soul('walk', '1', 'm', side, 'of', table, '--wait').phase, 'done');
    const put = setDown('on', table), rests = put.receipt.rests, [, on, off, way, left, end] = RESTS.exec(rests ?? '') ?? [];
    assert.deepEqual([put.ok, held(), on, way, end], [true, false, table, side, side], JSON.stringify(put));
    assert.ok(Number(off) > 0.69 && Number(left) < 0.69, `in the last quarter of the top: ${rests}`);
    // the creator's own view of the world has it there too, metres in the table's frame (the table's middle is its origin, to a centimetre)
    const seen = god('describe', candle);
    assert.equal(seen.in[0].id, table);
    assert.ok(Math.sign(seen.at[0]) === (side === 'E' ? 1 : -1) && Math.abs(Math.hypot(seen.at[0], seen.at[2]) - Number(off)) < 0.02, `${rests}: ${seen.at}`);
    assert.equal(soul('receipt', String(put.sequence)).receipt.rests, rests);
    if (!put.late) assert.equal(put.rests, rests, 'on the waited row too');
  }
  // From its long side the middle is in reach, and the answer says that it is there.
  soul('act', `walk:${candle}`, '--wait');
  assert.equal(soul('act', 'pick_up', candle, '--wait').phase, 'done');
  assert.equal(soul('walk', '1', 'm', 'N', 'of', table, '--wait').phase, 'done');
  const mid = setDown('on', table).receipt;
  assert.match(mid.rests ?? '', RESTS, JSON.stringify(mid));
  assert.ok(Number(RESTS.exec(mid.rests)[4]) > 1, mid.rests);
  someAtOnce(all);
  // On the ground it is on no top: nothing is said of one.
  soul('act', 'pick_up', candle, '--wait');
  const down = soul('set-down', candle, 'here', '--wait');
  assert.deepEqual([down.ok, down.rests], [true, undefined], JSON.stringify(down));
});
