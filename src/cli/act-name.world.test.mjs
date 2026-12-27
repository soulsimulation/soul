// souls#6429 on a real local world, fake minds: an act that names its thing (`walk:the hall`, `walk:<a Soul's name>`,
// a bare name) is sent when `find` on the copy gives exactly one best match, and the answer says what was meant
// (`resolved`); names two things share are refused with the choices and send nothing; a copy that cannot be brought
// current is not searched. N2's test world with its rack parts (`testworld --things 6`), seeded with two Souls (`worldd
// seed`), served behind the real gateway. WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG name the kit's (`node
// tools/test.mjs` sets them). Its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = join(here, 'souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: the kit first (npm run kit)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-6429-'));
const procs = [], seats = [];
let gateway = null;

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
/** A seat: its home, Soul and `cli(...words)` → the last answer line. */
function seat(name, token, url) {
  const soul = `s_${token.split('.')[0].slice('soul-'.length)}`, home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: url } }, souls: { [soul]: { name, world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  const cli = (...args) => {
    const r = spawnSync(process.execPath, [CLI, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
    const last = r.stdout.trim().split('\n').at(-1);
    console.log(`$ ${name}: souls ${args.join(' ')}\n${String(last).slice(0, 700)}`);
    return JSON.parse(last);
  };
  const s = { name, soul, home, cli, rt: runtimeOf(home, soul) };
  seats.push(s);
  return s;
}

let wren, otto;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '6', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(root, 'kit/share/content/kinds/body/humanoid.json')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t6.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const g = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  gateway = g.p;
  const url = `ws://${g.m[1]}/v2/ws`;
  wren = seat('Wren', tokens[0], url);
  otto = seat('Otto', tokens[1], url);
  for (const s of [wren, otto]) {
    s.cli('status');
    await waitFor(async () => { const st = await request(s.rt.socket, { op: 'status' }).catch(() => null); return st?.connected && !st.syncing; });
    assert.equal(s.cli('act', 'life:join').ok, true);
    await waitFor(() => s.cli('status').body);
  }
  // each sees the other in its copy
  await waitFor(() => (wren.cli('find', 'Otto').found ?? []).some((r) => r.soul !== undefined), 20_000);
});

after(async () => {
  if (gateway?.exitCode === null) gateway.kill('SIGCONT');
  for (const s of seats) await request(s.rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('souls#6429: a name in an act is sent when the copy holds exactly one match; never a guess', { timeout: 240_000 }, async () => {
  // A1: one best match: sent, done, and the answer says what was meant
  const stand = wren.cli('find', 'frame stand');
  assert.equal(stand.tied, undefined, JSON.stringify(stand));
  const walked = wren.cli('act', 'walk:frame stand', '--wait');
  assert.deepEqual([walked.ok, walked.sent, walked.phase], [true, true, 'done'], JSON.stringify(walked));
  assert.deepEqual([walked.resolved.id, walked.resolved.name, walked.resolved.words], [stand.found[0].id, stand.found[0].name, 'frame stand'], JSON.stringify(walked.resolved));

  // the hall is two rows by one name (the building and its room): never a guess
  const hall = wren.cli('act', 'walk:the hall');
  assert.deepEqual([hall.ok, hall.wrong, hall.sent], [false, 'act-needs-an-id', false], JSON.stringify(hall));
  // soulsimulation/soulsimulation#11396: by the name just as it is shown, the nearest of the two, and the answer names the other
  const shown = hall.choices[0].name, asked = wren.cli('can', `walk:${shown}`), exact = wren.cli('act', `walk:${shown}`, '--wait');
  assert.deepEqual([exact.ok, exact.phase, exact.resolved?.name], [true, 'done', shown], JSON.stringify(exact));
  assert.match(exact.resolved.same_name, /^2 things here go by this name: this is the nearest, .* m away; else [0-9a-f]{32}-\d+/);
  assert.deepEqual([asked.ok, asked.resolved?.name], [true, shown], JSON.stringify(asked));
  assert.notEqual(asked.can, 'no', JSON.stringify(asked));
  assert.equal(wren.cli('inspect', shown).resolved?.name, shown);
  // and a point is asked about as it is walked to
  assert.notEqual(wren.cli('can', 'walk:5,5').can, 'no');
  // A2: a name several things share: refused with the choices, nothing sent
  const tied = wren.cli('act', 'walk:rack beam', '--wait');
  assert.deepEqual([tied.ok, tied.wrong, tied.sent], [false, 'act-needs-an-id', false], JSON.stringify(tied));
  assert.ok(tied.choices.length >= 2 && tied.choices.every((c) => /^rack beam \d$/.test(c.name)), JSON.stringify(tied.choices));

  // A bare name walks there
  const bare = wren.cli('act', 'rack frame 2', '--wait');
  assert.deepEqual([bare.ok, bare.phase, bare.resolved?.name], [true, 'done', 'rack frame 2'], JSON.stringify(bare));

  // souls#7288: a name of several words not quoted comes as several words, and is one name (up to a word that is an
  // act's, as `stand` is)
  const split = wren.cli('act', 'walk:rack', 'frame', '2', '--wait');
  assert.deepEqual([split.ok, split.phase, split.resolved?.words, split.resolved?.id], [true, 'done', 'rack frame 2', bare.resolved?.id], JSON.stringify(split));
  // no match: refused, nothing sent
  const none = wren.cli('act', 'walk:lighthouse');
  assert.deepEqual([none.ok, none.wrong, none.sent, none.try], [false, 'act-needs-an-id', false, undefined], JSON.stringify(none));
  // a word no act goes by, on a thing's name: refused as that thing's missing act, never sent to the world
  const music = wren.cli('act', 'music:frame stand');
  assert.deepEqual([music.ok, music.wrong, music.sent], [false, 'act-not-offered', false], JSON.stringify(music));
  assert.match(music.detail, /offers no music \(it offers walk/, JSON.stringify(music));
  // souls#7903: one of this client's commands sent through act (`act wait`) is refused by name with the command as its
  // try, never read as a thing's name and walked to (a party guest walked out to a chess table)
  const waited = wren.cli('act', 'wait', '--wait');
  assert.deepEqual([waited.ok, waited.code, waited.try?.command, waited.sent], [false, 'act-is-a-command', 'wait', undefined], JSON.stringify(waited));
  const [held, by] = ['a'.repeat(32) + '-1', 'b'.repeat(32) + '-2'], laid = wren.cli('act', 'set-down', held, 'on', by, '--wait');
  assert.deepEqual([laid.ok, laid.code, laid.try?.command], [false, 'act-is-a-command', `set-down ${held} on ${by} --wait`], JSON.stringify(laid));

  // A3: another Soul's name: walked to, beside them
  const met = wren.cli('act', 'walk:Otto', '--wait');
  assert.deepEqual([met.ok, met.phase, met.resolved?.name], [true, 'done', 'Otto'], JSON.stringify(met));
  const apart = (wren.cli('find', 'Otto').found ?? []).find((r) => r.soul !== undefined)?.metres;
  assert.ok(apart !== undefined && apart <= 2, `${apart} m from Otto`);
  // sit on a Soul is not sent: its try is the walk
  const sat = wren.cli('act', 'sit:Otto');
  assert.deepEqual([sat.ok, sat.sent], [false, false], JSON.stringify(sat));
  assert.match(sat.try?.act ?? '', /^walk:/, JSON.stringify(sat));

  // A copy that cannot be brought current is not searched: the gateway held still, the refusal stands
  gateway.kill('SIGSTOP');
  try {
    await sleep(2500); // past the copy's last confirm (CURRENT_MS, 1 s): only a refresh, which cannot answer, makes it current
    const stale = wren.cli('act', 'walk:frame stand');
    assert.deepEqual([stale.ok, stale.sent, stale.wrong], [false, false, 'act-needs-an-id'], JSON.stringify(stale));
    assert.match(stale.detail, /not current/);
  } finally { gateway.kill('SIGCONT'); }
});

test('souls#6651: a plan step names its thing as act does: each step read alone, a quoted name keeps its spaces, a tie handed back', { timeout: 240_000 }, async () => {
  const planEnd = () => waitFor(() => { const p = wren.cli('plan').plan; return p && p.status !== 'running' ? p : null; }, 60_000);
  const stand = wren.cli('find', 'frame stand').found[0];
  const quoted = wren.cli('plan', "act 'walk:frame stand'", "act 'walk:rack frame 2'");
  assert.equal(quoted.ok, true, JSON.stringify(quoted));
  const done = await planEnd();
  assert.equal(done.status, 'done', JSON.stringify(done));
  assert.deepEqual(done.done.map((d) => [d.resolved?.id, d.resolved?.name]), [[stand.id, stand.name], [done.done[1].resolved.id, 'rack frame 2']], JSON.stringify(done.done));

  // a name several things share: the step is handed back with the choices, nothing sent; the step before it ran
  const tied = wren.cli('plan', "act 'walk:frame stand'", "act 'walk:rack beam'");
  assert.equal(tied.ok, true, JSON.stringify(tied));
  const back = await planEnd();
  assert.deepEqual([back.status, back.what, back.step, back.reason], ['paused', 'refused', 2, 'act-needs-an-id'], JSON.stringify(back));
  assert.ok(back.choices.length >= 2 && back.choices.every((c) => /^rack beam \d$/.test(c.name)), JSON.stringify(back.choices));
  wren.cli('plan', 'stop');
});
