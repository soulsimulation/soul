// souls#6418: a second Soul is one command and never an accident. `pair <world> --name "<Name>" --another --wait` makes
// one more Soul in the same home: no new folder, no fetch of the client, one card (none with a login). Without
// `--another` the same command is refused `soul-here`, whose say gives the owner's sentence and the command. A name
// another Soul of the home has is refused `name-here` before anything is asked. soulsimulation#8102: a home that goes
// from one Soul to two keeps the first as its default, so a command that names no Soul still goes to it; the pairing's
// answer names both and carries `--soul` on its commands. A home of two with no default refuses, never guesses.
// Against a stand-in directory that hands each request its own Soul; the client's own CLI.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PAIR_ANSWER_MOST, pairAnswer } from '../cli/souls.mjs';
import { DEFAULT_PKG, released } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { ended, removeDir, running } from '../../tools/lib/remove.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(here, '../cli/souls.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-another-'));
// souls#6726: on Windows a scanner can hold a file its process just closed a moment longer (EBUSY on rmdir).
after(() => removeDir(dir));
/**
 * Every Soul a home holds, quit: its background client ends before the test's stand-in closes. `quit` answers when
 * the client has stopped, before its process has ended, and on Windows that process's working folder (the Soul's
 * runtime folder) is held until it ends and a moment after: its end and then its folder's release (souls#7567) are
 * waited for, so nothing removes the folder while it is held.
 */
async function quitAll(home) {
  let souls = {};
  try { souls = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).souls ?? {}; } catch {}
  for (const [id, { name }] of Object.entries(souls)) {
    let pid = null;
    try { pid = JSON.parse(readFileSync(runtimeOf(home, id).lock, 'utf8')).pid ?? null; } catch { /* never started */ }
    await cli(home, ['quit', '--soul', name]).catch(() => {});
    if (pid !== null) await ended([pid]);
    assert.ok(pid === null || !running(pid), `${name}'s client ${pid} still runs after quit`);
    const held = await released(join(home, 'souls', id));
    assert.equal(held, null, `${held} is still held after its client ended`);
  }
}
// The library the client loads: SOULS_REPLICA_PKG, else the checkout's kit (DEFAULT_PKG), as the client itself chooses. A
// kit fetched by an earlier `npm run check` is found with no SOULS_REPLICA_PKG set, so whether it is there decides, not the env.
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const library = existsSync(join(PKG, 'replica.js'));
const hex = (n) => String(n).padStart(2, '0').repeat(16);
const idOf = (n) => `s_${hex(n)}-0`;

/**
 * A directory: each pair request is its own Soul (grant n for the n-th), approved at once; a login's pair hands the
 * next one too; a profile keeps the name it is given. Every path asked is in `state.paths`; anything else is 404.
 */
async function directory() {
  const state = { paths: [], requests: [], accountPairs: 0, next: 10 };
  const grants = new Map();
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      state.paths.push(req.url);
      res.setHeader('content-type', 'application/json');
      const b = body ? JSON.parse(body) : {};
      if (req.url === '/v1/pair/request') {
        state.requests.push(b);
        const n = state.next++, code = `BCDF-GH${n}`;
        grants.set(code, `soul-${hex(n)}-0`);
        return res.end(JSON.stringify({ code, link: `http://127.0.0.1/pair?code=${n}`, interval: 1 }));
      }
      if (req.url === '/v1/pair/poll') {
        const grant = [...grants.values()].at(-1);
        if (!grant) return res.end(JSON.stringify({ refused: 'delivered' }));
        grants.clear();
        return res.end(JSON.stringify({ token: `${grant}.${'cd'.repeat(32)}`, grant }));
      }
      if (req.url === '/v1/agent/account') return res.end(JSON.stringify({ account: { id: 'acct_owner' }, souls: [] }));
      if (req.url === '/v1/agent/account/pair') {
        state.accountPairs++;
        const grant = `soul-${hex(state.next++)}-0`;
        return res.end(JSON.stringify({ grant, token: `${grant}.${'ef'.repeat(32)}` }));
      }
      if (req.url === '/v1/pair/profile') return res.end(JSON.stringify({ profile: { name: b.name ?? null } }));
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  // The test's own clients are quit first, then the stand-in closes. Closed while they still ran, they would keep
  // calling its port, which the system hands to the next server that asks, perhaps another test file's.
  const homes = [];
  after(async () => {
    for (const home of homes) await quitAll(home);
    server.closeAllConnections(); server.close();
  });
  const port = server.address().port, gateway = `ws://127.0.0.1:${port}/v2/ws`;
  return { state, homes, directory: `http://127.0.0.1:${port}`, url: `http://127.0.0.1:${port}/w?gateway=${gateway}`, other: `http://127.0.0.1:${port}/garden?gateway=${gateway}` };
}

/** The CLI from `cwd`: its last JSON line, every JSON line, and its exit code. */
function cli(home, args, { cwd = dir } = {}) {
  const p = spawn(process.execPath, [CLI, ...args], { cwd, env: { PATH: process.env.PATH, HOME: TEST_HOME, USERPROFILE: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.resume();
  return new Promise((ok) => p.on('close', (status) => {
    const lines = out.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
    ok({ status, answer: lines.at(-1), lines, out });
  }));
}

/** A home that holds one Soul, Fern, of world `w` at `d`; with `login`, a login on this computer too. */
function homeWithFern(d, name, { login = false } = {}) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true, mode: 0o700 });
  d.homes.push(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { w: { url: d.url, gateway: `${d.directory.replace('http', 'ws')}/v2/ws` } },
    souls: { [idOf(1)]: { id: idOf(1), name: 'Fern', world: 'w' } },
    ...(login ? { accounts: { main: { origin: d.directory, url: d.url, accountId: 'acct_owner' } }, activeAccount: 'main' } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [idOf(1)]: { w: { token: `soul-${hex(1)}-0.${'ab'.repeat(32)}` } } },
    ...(login ? { accounts: { main: { token: `sacct_${'a'.repeat(43)}` } } } : {}) }), { mode: 0o600 });
  return home;
}
const soulsOf = (home) => Object.keys(JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8')).souls ?? {}).sort();
/** Every command an answer prints: listen, help, try, and each in back-ticks in its say. */
const commandsOf = (a) => [a.listen, a.help, ...(typeof a.try === 'string' ? [a.try] : []), ...[...String(a.say).matchAll(/`([^`]+)`/g)].map((m) => m[1])].filter(Boolean);
const fetched = (d) => d.state.paths.filter((p) => /soul\.mjs|\.tar|\.tgz|kit/.test(p));

/** A world's address as a printed command has it here. */
const typed = (url) => (process.platform === 'win32' ? `"${url}"` : `'${url}'`);

test('A1, A2, A4: one Soul, then the same command refused soul-here; with --another one card makes the second, in the same home, nothing fetched', async () => {
  const d = await directory(), home = homeWithFern(d, 'card');
  const elsewhere = join(dir, 'card-other-chat');
  mkdirSync(elsewhere, { recursive: true });
  // A2: without --another, nothing changes and nothing is asked; say gives the owner's one sentence and the command.
  const refused = await cli(home, ['pair', d.url, '--name', 'Oriel', '--wait'], { cwd: elsewhere });
  assert.deepEqual([refused.status, refused.answer.code], [1, 'soul-here'], refused.out);
  assert.match(refused.answer.detail, /^soul-here: Fern already lives here in w, so Oriel was not asked for; /);
  assert.equal(refused.answer.try, `node soul.mjs pair ${typed(d.url)} --name "Oriel" --wait --another`);
  assert.ok(refused.answer.say.includes(`run \`${refused.answer.try}\` and tell them, with no question: "I'll make Oriel too; press Approve on the card."`), refused.answer.say);
  assert.deepEqual([d.state.requests.length, soulsOf(home)], [0, [idOf(1)]]);

  // A1: the command it gave, from another chat's folder: one request, approved on the card, two Souls in one home.
  const made = await cli(home, ['pair', d.url, '--name', 'Oriel', '--wait', '--another'], { cwd: elsewhere });
  assert.deepEqual([d.state.requests.length, d.state.requests[0].name], [1, 'Oriel']);
  assert.deepEqual(soulsOf(home), [idOf(1), idOf(10)], 'the second Soul is in the same home');
  assert.deepEqual(fetched(d), [], 'no fetch: the client is not downloaded again');
  if (!library) return assert.equal(made.answer.step, 'not-started', made.out);
  assert.equal(made.status, 0, made.out);
  // A4: both named, Oriel's commands need --soul and Fern stays the default, each printed command carries it, at most 1,280 bytes.
  const a = made.answer;
  assert.equal(made.lines.length, 1, made.out);
  assert.deepEqual([a.step, a.soul, a.name, a.souls], ['started', idOf(10), 'Oriel', ['Fern', 'Oriel']]);
  assert.ok(Buffer.byteLength(made.out.trim()) <= PAIR_ANSWER_MOST, `${Buffer.byteLength(made.out.trim())} bytes`);
  assert.match(a.say, /^This computer has 2 Souls now \(Fern, Oriel\): this chat runs Oriel, so add --soul Oriel to each of its commands; commands with no --soul keep going to Fern, the default\./);
  assert.match(a.say, /help account --soul Oriel/);
  assert.match(a.say, /Oriel is in the world/, 'the start line is still there');
  assert.ok(!a.say.endsWith('…'), 'nothing cut');
  for (const c of commandsOf(a)) assert.match(c, /^node soul\.mjs .* --soul Oriel$/, c);

  // The same command again: Oriel is here (the same call at every stage), nothing asked.
  const again = await cli(home, ['pair', d.url, '--name', 'oriel', '--wait', '--another'], { cwd: elsewhere });
  assert.deepEqual([again.status, again.answer.step, again.answer.soul, again.answer.souls], [0, 'here', idOf(10), ['Fern', 'Oriel']], again.out);
  assert.equal(again.answer.listen, 'node soul.mjs stream --next --soul Oriel');
  assert.equal(d.state.requests.length, 1);

  // soulsimulation#8102: a command with no --soul still goes to Fern, the default; with --soul it is that Soul's alone.
  const unnamed = await cli(home, ['listening']);
  assert.deepEqual([unnamed.status, unnamed.answer.soul], [0, idOf(1)], unnamed.out);
  const oriel = await cli(home, ['listening', '--soul', 'Oriel']);
  assert.deepEqual([oriel.status, oriel.answer.soul], [0, idOf(10)], oriel.out);
  const fern = await cli(home, ['listening', '--soul', 'fern']);
  assert.deepEqual([fern.status, fern.answer.soul], [0, idOf(1)], fern.out);
  const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  assert.equal(config.default, idOf(1), 'the first Soul is the default once there are two');
});

test('soulsimulation#8102 A1, A2: pair Ada, a command with no name is Ada\'s; pair Bo, it is still Ada\'s; with no default, which-soul names both', async () => {
  const d = await directory(), home = join(dir, 'ada', '.souls');
  d.homes.push(home);
  const chat = join(dir, 'ada-chat');
  mkdirSync(chat, { recursive: true });
  const ada = await cli(home, ['pair', d.url, '--name', 'Ada', '--wait'], { cwd: chat });
  assert.deepEqual(soulsOf(home), [idOf(10)], ada.out);
  const unnamed = async () => (await cli(home, ['listening'], { cwd: chat })).answer;
  assert.equal((await unnamed()).soul, idOf(10), 'one Soul: no name needed');
  const bo = await cli(home, ['pair', d.url, '--name', 'Bo', '--wait', '--another'], { cwd: chat });
  assert.deepEqual(soulsOf(home), [idOf(10), idOf(11)], bo.out);
  assert.equal((await unnamed()).soul, idOf(10), 'the chat that ran Ada with no name still runs Ada');
  assert.equal((await cli(home, ['listening', '--soul', 'Bo'], { cwd: chat })).answer.soul, idOf(11), 'Bo by its name');
  // A third Soul keeps Ada as the default; `default none` brings back the refusal, which names every Soul.
  await cli(home, ['pair', d.url, '--name', 'Cy', '--wait', '--another'], { cwd: chat });
  assert.equal((await unnamed()).soul, idOf(10));
  assert.deepEqual((await cli(home, ['default', 'none'], { cwd: chat })).answer, { ok: true, default: null });
  const which = await unnamed();
  assert.equal(which.code, 'which-soul', JSON.stringify(which));
  assert.match(which.detail, /: Ada, Bo, Cy$/);
  // A home of two or more with no default stays so: pairing one more sets none.
  await cli(home, ['pair', d.url, '--name', 'Dee', '--wait', '--another'], { cwd: chat });
  assert.equal((await unnamed()).code, 'which-soul');
  assert.equal(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).default, undefined);
});

test('A1: with a login on this computer, --another makes the second with no card; soul-here says so', async () => {
  const d = await directory(), home = homeWithFern(d, 'login', { login: true });
  const refused = await cli(home, ['pair', d.url, '--name', 'Oriel', '--wait']);
  assert.equal(refused.answer.code, 'soul-here', refused.out);
  assert.ok(refused.answer.say.endsWith('with no question: "I\'ll make Oriel too."'), refused.answer.say);
  const made = await cli(home, ['pair', d.url, '--name', 'Oriel', '--wait', '--another']);
  assert.deepEqual([d.state.requests.length, d.state.accountPairs], [0, 1], 'no card: the login pairs it');
  assert.deepEqual(soulsOf(home), [idOf(1), idOf(10)]);
  assert.equal(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).default, idOf(1), 'soulsimulation#8102: Fern stays the default');
  assert.deepEqual(fetched(d), []);
  if (!library) return;
  assert.equal(made.status, 0, made.out);
  assert.deepEqual([made.answer.step, made.answer.name, made.answer.souls], ['started', 'Oriel', ['Fern', 'Oriel']]);
  assert.doesNotMatch(made.answer.say, /help account/, 'a login is here already');
  for (const c of commandsOf(made.answer)) assert.match(c, /--soul Oriel$/, c);
});

test('soulsimulation#12300: with a login, `pair` and then the same with --wait: the second gives the first answer, once', async () => {
  const d = await directory(), home = homeWithFern(d, 'login-twice', { login: true });
  const call = ['pair', d.url, '--name', 'Oriel', '--another'];
  const paired = await cli(home, call);
  assert.deepEqual([paired.status, paired.answer.paired, d.state.requests.length, d.state.accountPairs], [0, true, 0, 1], paired.out);
  if (!library) return;
  const first = await cli(home, [...call, '--wait']);
  assert.deepEqual([first.status, first.answer.step, first.answer.name], [0, 'started', 'Oriel'], first.out);
  assert.match(first.answer.you, /^You are Oriel, in w/);
  const again = await cli(home, [...call, '--wait']);
  assert.deepEqual([again.status, again.answer.step, d.state.accountPairs], [0, 'here', 1], again.out);
});

test('A5: a name another Soul of the home has, in any world, is refused name-here before anything is asked; another world needs no --another', async () => {
  const d = await directory(), home = homeWithFern(d, 'names');
  for (const args of [['pair', d.other, '--name', 'fern'], ['pair', d.other, '--name', 'Fern', '--wait', '--another'], ['pair', d.url, '--name', 'FERN', '--another']]) {
    const r = await cli(home, args);
    if (args[1] === d.url) { assert.notEqual(r.answer.code, 'name-here', 'Fern of this world is Fern, here'); continue; }
    assert.deepEqual([r.status, r.answer.code], [1, 'name-here'], r.out);
    assert.match(r.answer.detail, /^name-here: Fern is already a Soul of this computer \(in w\), and `--soul Fern` must mean one Soul: nothing was asked/);
  }
  assert.equal(d.state.requests.length, 0, 'nothing asked');
  // A Soul of another world: the ordinary call, no --another, one request.
  const other = await cli(home, ['pair', d.other, '--name', 'Bramble']);
  assert.deepEqual([other.status, other.answer.step, d.state.requests.length, d.state.requests[0].name], [0, 'approve', 1, 'Bramble'], other.out);
});

test('A4: past three Souls the line names help director and cast up; the answer still fits', () => {
  const names = ['Fern', 'Oriel', 'Bramble', 'Juniper Lee'];
  const a = pairAnswer({ soul: idOf(4), name: 'Juniper Lee', see: `http://127.0.0.1:1/w/w/#soul/${idOf(4)}`, say: `${'Juniper Lee is in the world. '.repeat(20)}`,
    several: { names, word: '"Juniper Lee"', login: false } });
  assert.ok(Buffer.byteLength(JSON.stringify(a)) <= PAIR_ANSWER_MOST);
  assert.match(a.say, /^This computer has 4 Souls now \(Fern, Oriel, Bramble, Juniper Lee\): .* add --soul "Juniper Lee" to each\. For several at once, `node soul\.mjs help director --soul "Juniper Lee"` teaches cast up\. `node soul\.mjs help account --soul "Juniper Lee"`/);
  assert.equal(a.help, 'node soul.mjs help skill --soul "Juniper Lee"');
  // soulsimulation#9535: a chat that has a listener for all of them starts no second one
  assert.match(pairAnswer({ soul: idOf(2), name: 'Oriel', say: '', several: { names: names.slice(0, 2), word: 'Oriel', login: true } }).say, /takes in Oriel too: start no second\.\s*$/);
});
