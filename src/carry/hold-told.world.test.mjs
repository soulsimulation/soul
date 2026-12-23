// soulsimulation/soulsimulation#9552 on a real local world: two Souls seat a rack frame in an empty bay, where it stands only while
// held, and the client of one goes. The other is told that its mate is gone and, by a world and a library that know the
// word, that the part stays up and there is nothing to send. With a kit from before the engine's change (2.48) nothing
// is said of the hold: no line and no error. soulsimulation/soulsimulation#9915: the client comes back, and the other is told
// that too; and two whose leaves wait for a third in their part's way are each told who it is. Those two are skipped by
// name with a kit that does not know their words.
// Run as hold.world.test.mjs is run (the kit's world programs, or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG
// naming a build). Fake minds; its own folder under the OS temp dir.

import { beenHere } from '../../test/been-here.mjs';
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, KINDS = join(root, 'kit/share/content/kinds'), SOULS = join(here, '../cli/souls.mjs');
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ...['carry', 'rack_upright', 'rack_beam', 'rack_bay'].map((n) => [`construction-${n}.json`, `construction/${n}.json`])];
const entryText = (from) => readFileSync(join(KINDS, from), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-9552-')), procs = [], daemons = [];

function run(path, args, ready, env = {}) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', ...env } });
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
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  beenHere(home, id);
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), entryText(from));
  return home;
}

/** The test world with an empty rack bay at (34, -20) m on its open ground, and the yard's first frame standing loose at
 *  (34, -14) m, as crew-far.world.test.mjs stands it. */
function seated(facts) {
  const frame = facts.things.find((t) => t.id === 'yard-frame-1'), bay = 'testworld-rack-bay@1';
  const slots = Object.entries(JSON.parse(entryText('construction/rack_bay.json')).slots)
    .map(([id, s], k) => ({ n: k + 1, id, kind: 'bay', at: s.at_mm ?? [0, 0, 0], yaw: 0, capacity: 1 }));
  facts.kinds.push({ ref: bay, hash: createHash('sha256').update(`souls/testworld/${bay}`).digest('hex'), name: 'mars:rack_bay', form: 'point' });
  facts.things.push({ id: 'site-bay', def: bay, ref: bay, parent: null, pose: [34_000, 0, -20_000, 0], scale_ppm: 1_000_000, name: 'site-bay', slots });
  delete frame.slot;
  Object.assign(frame, { parent: null, pose: [34_000, 0, -14_000, 0] });
  return facts;
}

/** A world of its own in `<dir>/<tag>` with a Soul for each of `names`: the first two seat the frame in the bay and both
 *  hold it there. `{ crew, bodies, souls }`, a Soul being its command line with what `wait` told it (`heard`). */
async function bothHold(tag, names) {
  const at = join(dir, tag);
  mkdirSync(at);
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', at]);
  const facts = join(at, 'testworld-s1-t0.facts.json');
  writeFileSync(facts, JSON.stringify(seated(JSON.parse(readFileSync(facts, 'utf8')))));
  const folder = join(at, 'world'), entries = join(at, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), entryText(from));
  await run(bin('worldd'), ['seed', '--facts', facts, '--dir', folder, '--souls', String(names.length), '--at', '34,-10', '--entries', entries]);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /, { WORLDD_GONE_AFTER_MS: '1500' });
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const souls = tokens.map((t, k) => {
    const id = `s_${t.split('.')[0].slice('soul-'.length)}`, home = homeFor(join(tag, names[k]), id, t, `ws://${m[1]}/v2/ws`), rt = runtimeOf(home, id), heard = [];
    daemons.push(rt);
    const cli = (...args) => {
      const r = spawnSync(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
      const last = r.stdout.trim().split('\n').at(-1);
      console.log(`${names[k]}$ souls ${args.join(' ')}\n${last.slice(0, 900)}`);
      return JSON.parse(last);
    };
    // everything `wait` hands over about its crew, kept: a line is handed over once
    const lines = async () => {
      const got = await request(rt.socket, { op: 'wait', seconds: 1 });
      JSON.stringify(got, (_, v) => { if (typeof v?.what === 'string') { heard.push(v); console.log(`${names[k]} told ${JSON.stringify(v)}`); } return v; });
    };
    return Object.assign(cli, { rt, lines, heard });
  });
  const [ada, bo] = souls;
  for (const s of souls) s('status');
  for (const s of souls) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  for (const s of souls) s('act', 'life:join');
  const bodies = [];
  for (const s of souls) bodies.push(await waitFor(() => s('status').body));
  const frame = ada('find', 'rack upright').found.find((f) => f.name === 'rack frame 1')?.id;
  const bay = ada('find', 'site-bay').found.find((f) => f.kind === 'mars:rack_bay')?.id;
  assert.ok(frame && bay, 'the frame and the bay');
  for (const [soul, end] of [[ada, 'left'], [bo, 'right']]) { const a = soul('carry', 'grip', frame, end); assert.equal(a.ok, true, JSON.stringify(a)); }
  const crew = /carry lift ([0-9a-f]{32}-\d+)/.exec(ada('carry', 'offer', bodies[1]).next)?.[1];
  // the offer is open to him once his client has it, a moment after the one who made it is answered
  const accepted = await waitFor(() => { const a = bo('carry', 'accept'); return a.code !== 'carry-no-offer' && a; });
  assert.equal(accepted.ok, true, JSON.stringify(accepted));
  await sleep(1000);
  // each step of the crew, a refusal's own next step followed as in crew-far.world.test.mjs
  const step = (...args) => {
    let got = ada(...args);
    for (let k = 0; !got.ok && k < 4; k++) {
      const mine = got.try?.act, other = /"Please (walk) ([-\d.,]+):/.exec(got.try?.command ?? '');
      assert.ok(mine || other, `a refused step gives its next: ${JSON.stringify(got)}`);
      assert.equal((mine ? ada('act', mine, '--wait') : bo('act', `${other[1]}:${other[2]}`, '--wait')).phase, 'done');
      got = ada(...args);
    }
    assert.equal(got.ok, true, JSON.stringify(got));
  };
  step('part', 'take', crew, frame);
  await sleep(1500);
  step('carry', 'to', crew, bay, 'upright_b');
  step('part', 'put', crew, bay, 'upright_b');
  await sleep(1000);
  return { crew, bodies, souls };
}

/** Why a case is skipped: `word` is not in the kit's program `file`, so no member hears it yet; else false. An event is
 *  looked for in the library, which hands a member those it knows; a reason inside one in the world, which writes it. */
const LIBRARY = join(PKG, 'replica_bg.wasm');
const lacks = (word, file) => !readFileSync(file).includes(word) && `with this kit no member hears ${word}: nothing is tested here`;

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('a Soul left holding a part alone, its mate gone, is told so, and that the part stays up where the kit has the word', { timeout: 300_000 }, async (t) => {
  const { crew, souls: [ada, bo] } = await bothHold('gone', ['ada', 'bo']);
  // the client of one goes (this world counts it gone after 1.5 s, not two minutes)
  const has = (what) => ada.heard.find((l) => l.what === what);
  await ada.lines();
  assert.equal(has('gone') ?? has('hold-kept'), undefined, 'both are there');
  await request(bo.rt.socket, { op: 'stop' });
  const knows = !lacks('souls:hold-kept', LIBRARY);
  await waitFor(async () => { await ada.lines(); return has('gone') && (!knows || has('hold-kept')); }, 40_000);
  for (let k = 0; k < 3; k++) await ada.lines();   // and nothing more after it
  const away = 'their client was away two minutes', said = (what) => ada.heard.filter((l) => l.what === what).map((l) => l.note);
  assert.deepEqual(said('gone'), [`body 2 was taken out of the carry: ${away}`]);
  assert.deepEqual(said('hold-kept'), knows ? [`the part your crew holds stays up: body 2 is gone: ${away}; you still hold it, and there is nothing to send`] : []);
  assert.equal(ada('status').connected, true, 'the client goes on');

  await t.test('its mate\'s client comes back: it reads that too, once', { skip: lacks('souls:member-back', bin('worldd')) }, async () => {
    const before = ada.heard.length;
    bo('status');
    await waitFor(async () => { await ada.lines(); return said('hold-kept').length > 1; }, 40_000);
    for (let k = 0; k < 3; k++) await ada.lines();
    assert.deepEqual(ada.heard.slice(before).map((l) => [l.what, l.activity, l.note]), [['hold-kept', crew, 'the part your crew holds stays up: body 2 is back, holds nothing yet and may join the crew again; you still hold it, and there is nothing to send']]);
  });
});

test('two leaves wait for a third Soul in the way of their part: each is told who and what to do, once; one is taken back, and the other is told again', { skip: lacks('souls:member-waiting', LIBRARY), timeout: 300_000 }, async () => {
  const { crew, bodies, souls: [ada, bo, cy] } = await bothHold('leaves', ['ada', 'bo', 'cy']);
  // Cy stands 1.5 m in front of the part, which the two lay down that way
  const walks = (s, to) => { const got = s('act', `walk:${to}`, '--wait'); assert.equal(got.phase, 'done', JSON.stringify(got)); };
  walks(cy, '34,-17.05');
  const lower = ada('part', 'lower', crew, '34,-14');
  assert.equal(lower.ok, true, JSON.stringify(lower));
  const [hers, his] = [ada, bo].map((s) => { const got = s('leave', crew); assert.equal(got.ok, true, JSON.stringify(got)); return got.sequence; });
  const both = async () => { await ada.lines(); await bo.lines(); }, waits = (s) => s.heard.filter((l) => l.what === 'leave-waits').map((l) => [l.activity, l.note, l.next]);
  const wait = [crew, `your leave waits: body ${bodies[2].split('-')[1]} (${bodies[2]}) stands in the way`,
    `ask them to step aside: \`say --to ${bodies[2]} "<words>"\`; your leave is kept and goes through once that clears; if it runs out of time first, leave again: \`leave ${crew}\``];
  await waitFor(async () => { await both(); return waits(ada).length && waits(bo).length; }, 40_000);
  // Cy stays: in these seconds the world gives the part up and stops it where it leans, for the same Soul in the way
  for (const until = Date.now() + 20_000; Date.now() < until;) await both();
  assert.deepEqual([waits(ada), waits(bo)], [[wait], [wait]], 'each once');

  const back = bo('stop', String(his));
  assert.equal(back.ok, true, JSON.stringify(back));
  await waitFor(async () => { await both(); return waits(ada).length > 1; }, 20_000);
  // what her line says to do can be done, and ends it
  const asked = ada('say', '--to', bodies[2], 'please step aside');
  assert.equal(asked.ok, true, JSON.stringify(asked));
  walks(cy, '38,-17.05');
  const left = ada('receipt', String(hers), '--wait');
  assert.equal(left.phase, 'done', JSON.stringify(left));
  await both();
  assert.deepEqual([waits(ada), waits(bo)], [[wait, wait], [wait]], 'she is told again what hers waits for, and he, who stays, nothing of a leave');
});
