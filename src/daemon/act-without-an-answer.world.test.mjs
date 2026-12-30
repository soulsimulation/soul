// #851 on a real local world: the world is killed in the middle of a payment and started again from its folder, as a crash
// and its restart are. Whatever moment it comes at, what the Soul is told of the act is what the purse says: "done" when
// three coins are gone, "not done" when none are, and "not known, look" is allowed for both. A Soul that pays again only
// when it is told nothing was done has never paid twice. Then only the line is cut, while a walk goes on.
// WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG name a build. Fake minds; its own folder under the OS temp dir.
import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { TEST_HOME } from '../../test/home.mjs';
import { runtimeOf } from '../home/home.mjs';
import { DEFAULT_PKG, request } from './client.mjs';
import { ready } from '../../test/there.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n), PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs'), GOD = join(here, '../creator/souls-god.mjs');
/** After the payment is sent, ms: on its way, begun, and about done. */
const KILLED_AFTER = [0, 60, 150, 300, 600, 1200];
const COINS = (n) => ({ coins: { n: 28, type: 'int', unit: 'count', default: n, min: 0, audience: { rule: 'everyone' } } });
const LOOKS = (shape) => ({ looks: { shape: { palette: { wood: '#8a6a48' }, shapes: [{ ...shape, tint: 'wood' }] } } });
/** A purse carried in the hand, and a stall that takes three coins out of it. */
const PURSE = { format: 'souls-entry/1', kind: 'town:purse', owner: 'thing', state: COINS(100), geometry: { bounds_mm: [100, 100, 100] }, motion: { how: 'one_hand' }, loose: { ever: true },
  ...LOOKS({ kind: 'sphere', at: [0, 50, 0], r: 50 }), text: { card: 'A purse of coins.' }, card: { text: 'card' } };
const STALL = { format: 'souls-entry/1', kind: 'town:stall', owner: 'thing', state: COINS(50), geometry: { bounds_mm: [1200, 900, 600] }, points: { front: { role: 'stand', at_mm: [0, 0, 700] } },
  forms: { buy: { who: 'anyone', starts: 'act', steps: [{ step: 'walk_to', point: 'front' }],
    takes: { purse: { type: 'thing', select: { of: 'things', kind: 'town:purse', in: 'held', anchor: 'me', order: 'nearest', rank: 1 } } }, needs: [{ need: 'enough', says: 'short' }],
    effects: [{ change: 'transfer', field: 'coins', from: { arg: 'purse' }, into: 'this', amount: 3, event: 'paid' }] } },
  ...LOOKS({ kind: 'box', at: [0, 450, 0], size: [1200, 900, 600] }), text: { card: 'Pay 3 coins.', short: 'too few coins' }, card: { text: 'card' } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('the world killed in the middle of a payment: the Soul is told what the purse says, and never pays twice; a line cut in the middle of a walk: she is told she arrived', { timeout: 600_000 }, async (t) => {
  for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first`);
  const dir = mkdtempSync(join(tmpdir(), 'souls-851-')), procs = [], runtimes = [];
  t.after(async () => {
    for (const rt of runtimes) await request(rt.socket, { op: 'stop' }).catch(() => {});
    await stopThenRemove(procs, dir);
  });
  const env = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' };
  const run = (path, args, ready) => new Promise((ok, fail) => {
    const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env });
    procs.push(p);
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (c === 0 && !ready ? ok({ p }) : fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`))));
  });
  const until = async (what, f, ms = 40_000) => {
    let last;
    for (const end = Date.now() + ms; ;) {
      try { last = await f(); if (last) return last; } catch (e) { last = e; }
      assert.ok(Date.now() < end, `${what}: ${last instanceof Error ? last.message : JSON.stringify(last)}`);
      await sleep(100);
    }
  };

  // a small world with one Soul and its creator
  const folder = join(dir, 'world'), entries = join(dir, 'entries'), creator = `${randomBytes(16).toString('hex')}-1`;
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  mkdirSync(entries);
  const body = resolve(root, 'kit/share/content/kinds/body/humanoid.json');
  copyFileSync(body, join(entries, 'body-humanoid.json'));
  await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0], godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  const serve = async () => (await run(bin('worldd'), ['serve', '--dir', folder], /listening /)).p;
  let world = await serve();
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  // the Soul's and the creator's line to the gateway, which can be cut and opened again
  const lines = new Set(), [ip, port] = m[1].split(':'), wire = createServer((near) => {
    const far = createConnection(Number(port), ip);
    for (const [a, b] of [[near, far], [far, near]]) { lines.add(a); a.pipe(b); a.on('error', () => {}); a.on('close', () => { lines.delete(a); b.destroy(); }); }
  });
  await new Promise((ok) => wire.listen(0, '127.0.0.1', ok));
  t.after(() => { for (const l of lines) l.destroy(); wire.close(); });
  const homeOf = (name, id, token) => {
    const home = join(dir, name, '.souls');
    mkdirSync(join(home, 'kinds'), { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://127.0.0.1:${wire.address().port}/v2/ws` } }, ...(name === 'soul' ? { souls: { [id]: { name: 'Wren', world: 'local' } } } : {}) }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
    copyFileSync(body, join(home, 'kinds', 'body-humanoid.json'));
    runtimes.push(runtimeOf(home, id));
    return (path) => (...args) => new Promise((ok) => execFile(process.execPath, [path, ...args], { env: { ...env, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG } }, (_, stdout, stderr) => {
      try { ok(JSON.parse(stdout.trim().split('\n').at(-1))); } catch { ok({ ok: false, unread: `${stdout}${stderr}`.slice(-600) }); }
    }));
  };
  const soul = homeOf('soul', `s_${soulToken.split('.')[0].slice('soul-'.length)}`, soulToken)(SOULS), god = homeOf('god', `c_${creator}`, godToken)(GOD);
  const good = (a) => { assert.equal(a.ok, true, JSON.stringify(a)); return a; };
  const up = () => Promise.all(runtimes.map((rt) => ready(rt)));
  await soul('status');
  await god('status');
  await up();

  // the purse holds enough for every payment, one made twice as well
  const ground = (await god('describe')).nodes.find((n) => /:ground$/.test(n.kind)).id;
  for (const entry of [PURSE, STALL]) {
    const f = join(dir, `${entry.kind.replace(':', '-')}.json`);
    writeFileSync(f, JSON.stringify(entry));
    good(await god('define', f));
  }
  const placed = async (kind, at) => Object.values(good(await god('place', kind, '--in', ground, '--at', at)).names)[0];
  good(await soul('act', 'life:join'));
  await until('a body', async () => (await soul('status')).body);
  const own = await placed('town:purse', '9,0,15'), shop = await placed('town:stall', '10,0,16');
  /** The purse's coins as the Soul's copy has them; an answer without any is shown whole when the wait runs out. */
  const coins = async () => {
    const seen = [await soul('look'), await soul('inspect', own, '--fresh')];
    assert.ok(!seen[1].stale, 'read before the world said');
    assert.equal(typeof seen[1].state?.coins, 'number', JSON.stringify(seen).slice(0, 3000));
    return seen[1].state.coins;
  };
  // its coins are written with the first payment: until then the copy has the thing, and no state of it
  await until('the purse is seen', async () => (await soul('inspect', own)).ok);
  good(await soul('act', 'pick_up', own, '--wait'));
  assert.equal((await soul('act', `buy:${shop}`, '--wait')).phase, 'done', 'paid once with nothing in the way: she stands at the stall now');
  let has = await until('the first payment', async () => (await coins()) === 97 && 97);

  const seen = [];
  for (const after of KILLED_AFTER) {
    const sent = soul('act', `buy:${shop}`, '--wait');
    await sleep(after);
    const gone = new Promise((ok) => world.once('exit', ok));
    world.kill('SIGKILL');
    await gone;
    await sleep(500);
    world = await serve();
    let told = await sent;
    await up();
    // told "not known yet, ask": she asks, and does not pay again
    if (told.phase === 'not-known' && told.try?.command?.startsWith('receipt ')) told = await soul(...told.try.command.split(' '), '--wait');
    await sleep(2000); // anything still under way in the world has its time
    const now = await until('the purse is read', async () => (await coins()) ?? null), paid = (has - now) / 3;
    seen.push({ after, phase: told.phase, code: told.code, detail: told.detail, paid });
    const line = JSON.stringify(seen.at(-1));
    console.log(line);
    assert.ok(paid === 0 || paid === 1, `one payment takes three coins or none: ${line}`);
    if (told.phase === 'done') assert.equal(paid, 1, `said to be done: ${line}`);
    else if (told.phase === 'refused') assert.equal(paid, 0, `said not to be done: ${line}`);
    else assert.equal(told.phase, 'not-known', line);
    has = now;
  }
  // and the world takes the next payment as before
  assert.equal((await soul('act', `buy:${shop}`, '--wait')).phase, 'done');
  await until('the last payment', async () => (await coins()) === has - 3);

  // a walk goes on in the world while the line is cut: it is waited for, and never said to be unknown
  const far = await placed('town:stall', '10,0,-24');
  for (const cutAfter of [1500, 4000, 0]) {
    const goal = cutAfter === 4000 ? shop : far, state = () => request(runtimes[0].socket, { op: 'status', peek: true }), before = (await state()).sequence, walk = soul('act', `walk:${goal}`, '--wait');
    // cut once the world has it, and last (0) as it is sent: that one may never have come there, and is then truly not done
    const n = await until('the walk is sent', async () => { const s = (await state()).sequence; return s !== before && s; });
    if (cutAfter) await until('the walk is under way', async () => (await request(runtimes[0].socket, { op: 'receipt', sequence: n, quiet: true })).receipt?.answers?.some((a) => a.answer === 'accepted'));
    await sleep(cutAfter);
    for (const l of lines) l.destroy();
    const told = await walk, line = JSON.stringify({ cutAfter, phase: told.phase, code: told.code, detail: told.detail, metres: told.metres });
    console.log(line);
    const metres = (await soul('inspect', goal)).metres;
    if (cutAfter || told.phase !== 'refused') { assert.equal(told.phase, 'done', line); assert.ok(metres < 3, `she stands there: ${line}`); }
    else assert.deepEqual([told.code, metres > 30], ['act.not-done', true], `she never set out: ${line} ${metres} m`);
  }
});
