// #5890, souls#7208: parity of the tool server's tools with the commands. Each tool call is answered by the server's
// one process (./door.mjs) and the command it names is run for real (`node souls.mjs ...`), in one home, with an away
// turn's ids in the environment, against a stand-in daemon that answers every request with the request itself: the
// same request, and the same answer, or the parity fails. And the time from the call to the request on the socket,
// the tool server against the command line.
import { TEST_HOME } from '../../test/home.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { readFileSync } from 'node:fs';
import { LOCAL_TOOLS, TOOL_FORM, answer, argvFor, instructionsOf, runCommand, runningCore, serveLocal } from './local.mjs';
import { runFast } from './door.mjs';
import { build } from '../../served/build.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const CLI = fileURLToPath(new URL('../cli/souls.mjs', import.meta.url));
const root = fileURLToPath(new URL('../../.local/5890/', import.meta.url)); mkdirSync(root, { recursive: true });
const SOUL = 's_mcp1';
const dir = mkdtempSync(join(root, 'mcp-')), home = join(dir, '.souls');
const env = { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_AWAY_TURN_ID: 'turn-1', SOULS_AWAY_GENERATION: 'gen-1' };
let server, asked = [], seenAt = [];

before(async () => {
  mkdirSync(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1:1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'ab'.repeat(16)}-2.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  mkdirSync(join(home, 'souls', SOUL, 'memory'), { recursive: true });
  writeFileSync(join(home, 'souls', SOUL, 'memory', 'schedule.md'), '# Schedule\n\n- s1 · 2099-01-01T00:00:00Z · wake check the garden · set 2026-01-01T00:00:00Z\n');
  // the stand-in daemon: each request, answered with itself (a snapshot as an empty one, so away status reads it)
  server = createServer((c) => {
    let buf = '';
    c.on('data', (d) => {
      buf += d; const k = buf.indexOf('\n'); if (k < 0) return;
      // soulsimulation/soulsimulation#8391: each request's own name (`asked`) is new each time; the rest is compared
      // soulsimulation/soulsimulation#11913: so is a hand-out's (`hand`), which the command line alone gives, with a `told` after
      // its print: it can see its output cut. The tool server's answer is a line of its one pipe: no name, handed as it is sent.
      const { asked: _name, hand, ...req } = JSON.parse(buf.slice(0, k)); if (!(hand && req.op === 'told')) asked.push(req); seenAt.push(performance.now());
      c.end(JSON.stringify(req.do === 'snapshot' ? { ok: true, ownerPresent: false, pending: [] } : { ok: true, got: req }) + '\n');
    });
  });
  await new Promise((ok) => atSocket(runtimeOf(home, SOUL).socket, (p) => server.listen(p, ok)));
});
after(async () => { server?.close(); await removeDir(dir); });

/** The answer and the daemon requests of one run: the command line, or the tool server's one process. */
async function ran(argv) { asked = []; const a = await runCommand(CLI, argv, env); return { a, asked }; }
async function fast(argv) { asked = []; const r = await runFast(argv, { home, env, slow: (w) => runCommand(CLI, w, env) }); return { a: r.answer, fast: r.fast, asked }; }
async function viaTool(name, args) {
  const r = await answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, async (argv) => (await fast(argv)).a);
  assert.equal(r.error, undefined, JSON.stringify(r.error));
  return { ...r, asked };
}
// soulsimulation/soulsimulation#8101: each of `pending`'s offers is made once per home, so the second of two runs
// carries the next one (or none): the offers are left out of the comparison.
const OFFER_KEYS = new Set(['news', 'listening', 'offer', 'skill', 'skillOffer', 'startup']);
const strip = (v) => JSON.parse(JSON.stringify(v, (k, x) => (OFFER_KEYS.has(k) ? undefined : x)));

const CASES = [
  ['soul_act', { acts: ['wave', 'walk:pier'], for: 'm1' }, ['act', 'wave', 'walk:pier', '--for', 'm1']],
  ['soul_find', { words: 'the bench', limit: 3 }, ['find', 'the', 'bench', '--limit', '3']],
  ['soul_look', { fresh: true }, ['look', '--fresh']],
  ['soul_say', { words: 'hello there', to: 'Bo' }, ['say', '--to', 'Bo', 'hello there']],
  ['soul_plan', { steps: ['act walk:cafe', 'wait 5m'], ends: '2h' }, ['plan', 'act walk:cafe', 'wait 5m', '--ends', '2h']],
  ['soul', { words: ['pending'] }, ['pending']],
  ['soul', { words: ['ack', 'm1', 'on my way', '--close', 'done'], soul: SOUL }, ['ack', 'm1', 'on my way', '--close', 'done', '--soul', SOUL]],
  ['soul', { words: ['away', 'confirm', 'w-1', '--outcome', 'checked the garden', '--receipt', '7'] }, ['away', 'confirm', 'w-1', '--outcome', 'checked the garden', '--receipt', '7']],
  ['soul', { words: ['away', 'status'] }, ['away', 'status']],
  ['soul', { words: ['schedule', 'list'] }, ['schedule', 'list']],
  ['soul', { words: ['wake', 'add', 'idle', '30'] }, ['wake', 'add', 'idle', '30']],
  ['soul', { words: ['rule'] }, ['rule']],
  ['soul', { words: ['rule', 'add', 'idle 30', 'wake', 'a quiet spell'] }, ['rule', 'add', 'idle 30', 'wake', 'a quiet spell']],
  ['soul_plan', { steps: ['act walk:cafe', 'act wave'], skip_refused: true }, ['plan', 'act walk:cafe', 'act wave', '--refused', 'skip']],
];

test('each tool is its command: the same words, the same daemon requests (with the turn\'s ids), the same answer', async () => {
  // souls#7174: a plan serving the owner's message names it, as `plan --for <id>`.
  assert.deepEqual(argvFor('soul_plan', { steps: ['act wave'], for: 'm1' }).argv, ['plan', 'act wave', '--for', 'm1']);
  for (const [name, args, words] of CASES) {
    assert.deepEqual(argvFor(name, args).argv, words, name);
    const thin = await ran(words);
    assert.notEqual(thin.a.code, 'command-no-answer', `${name}: the command answered`);
    const r = await viaTool(name, args), tool = JSON.parse(r.result.content[0].text);
    assert.deepEqual(strip(tool), strip(thin.a), `${name} ${words[0]}: the same answer`);
    assert.deepEqual(r.asked, thin.asked, `${name} ${words[0]}: the same requests`);
  }
  // the turn's ids reach the daemon on a confirm, as the command line sends them
  const confirm = (await fast(CASES[7][2])).asked.find((q) => q.do === 'confirm');
  assert.deepEqual([confirm.turnId, confirm.generation, confirm.wakeIds, confirm.outcome, confirm.receipt], ['turn-1', 'gen-1', ['w-1'], 'checked the garden', 7]);
  // the typed tools and the daemon's own requests are answered in this process; schedule's file is read here too
  for (const words of [['act', 'wave'], ['look'], ['find', 'x'], ['say', 'hi'], ['plan', 'act wave'], ['help', 'time'], ['schedule', 'list'], ['pending']]) assert.equal((await fast(words)).fast, true, words[0]);
  assert.equal((await fast(['schedule', 'list'])).a.entries[0].wake, 'check the garden');
  assert.equal((await fast(['status'])).fast, false, 'status adds the home\'s client versions: the command line answers it');
});

test('souls#7215: a moved command answers `moved`, its `rule` form, by the command line (a flag first too) and by the tool server', async () => {
  const { MOVED } = await import('../cli/rule.mjs');
  for (const argv of [['schedule', 'list'], ['--soul', SOUL, 'schedule', 'list']]) assert.equal((await ran(argv)).a.moved, MOVED.schedule, argv.join(' '));
  assert.equal((await fast(['schedule', 'list'])).a.moved, MOVED.schedule);
  assert.equal((await fast(['wake'])).a.moved, MOVED.wake);
  assert.equal((await fast(['look'])).a.moved, undefined);
});

test('the eight tools; arguments that could become options or another home are refused', async () => {
  const listed = (await answer({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, null)).result.tools;
  assert.deepEqual(listed.map((t) => t.name), ['soul_act', 'soul_find', 'soul_look', 'soul_next', 'soul_say', 'soul_plan', 'soul_help', 'soul']);
  for (const t of listed) assert.ok(Buffer.byteLength(t.description) < 300, `${t.name}: ${Buffer.byteLength(t.description)} bytes`);
  assert.equal(LOCAL_TOOLS.every((t) => 'soul' in t.input), true);
  assert.deepEqual(argvFor('soul_next', {}).argv, ['next', '--within', '55s'], 'next waits at most 55 s');
  assert.deepEqual(argvFor('soul_next', { now: true }).argv, ['next', '--now']);
  assert.deepEqual(argvFor('soul_help', { topic: 'harness codex' }).argv, ['help', 'harness', 'codex']);
  for (const [name, args] of [['soul', { words: ['look', '--home', '/elsewhere'] }], ['soul', { words: ['mcp'] }], ['soul', { words: ['stream'] }], ['soul', { words: ['next'] }],
    ['soul_act', { acts: ['--home'] }], ['soul_look', { soul: '--home' }], ['soul_next', { seconds: 120 }], ['soul_say', { words: 'a\nb' }], ['soul_find', { extra: 1 }], ['eden_nope', {}]]) {
    assert.ok(argvFor(name, args).refused, `${name} ${JSON.stringify(args)}`);
  }
  const bad = await answer({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'soul', arguments: { words: ['mcp'] } } }, null);
  assert.equal(bad.error.code, -32602);
  assert.equal(await answer({ jsonrpc: '2.0', method: 'notifications/initialized' }, null), null);
});

test('the instructions are the core with its command line in the tool form, and nothing else changed', async () => {
  const core = readFileSync(fileURLToPath(new URL('../../skill/SKILL.md', import.meta.url)), 'utf8');
  assert.equal(runningCore(), core);
  const said = instructionsOf(core);
  const cut = (t) => t.replace(/^---\n[\s\S]*?\n---\n+/, '').replace(/\n## Commands\n[\s\S]*?(?=\n## )/, '\n## Commands\n');
  assert.equal(cut(said), cut(core), 'every other line of the core, byte for byte');
  assert.ok(said.includes(TOOL_FORM) && !said.includes('node ~/.souls/soul.mjs <command>'), 'the command line is the tool form');
  // each command the core teaches in code has its tool: a typed one, or `soul` by its words
  const init = await answer({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, null, { instructions: said });
  assert.equal(init.result.instructions, said);
  assert.ok(Buffer.byteLength(said) < 3600, `${Buffer.byteLength(said)} bytes`);
});

test('stdio: one JSON-RPC message per line in, one answer per line out; a waiting call holds no other up', async () => {
  const input = new PassThrough(), output = new PassThrough(); let out = '';
  output.on('data', (d) => { out += d; });
  const done = serveLocal({ script: CLI, input, output, instructions: 'core', run: async (argv) => (argv[0] === 'next' ? new Promise((ok) => setTimeout(() => ok({ ok: true, argv }), 300)) : { ok: true, argv }) });
  input.end([JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }),
    JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), 'not json',
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'soul_next', arguments: {} } }),
    JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'soul', arguments: { words: ['rule', 'remove', 's1'] } } })].join('\n') + '\n');
  await done;
  const lines = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => l.id).sort(), [1, 2, 3, null].sort());
  assert.deepEqual(lines.map((l) => l.id).slice(-1), [2], 'the waiting next answered last');
  assert.equal(lines.find((l) => l.id === 1).result.instructions, 'core');
  assert.equal(lines.find((l) => l.id === null).error.code, -32700);
  assert.deepEqual(JSON.parse(lines.find((l) => l.id === 3).result.content[0].text).argv, ['rule', 'remove', 's1']);
});

test('souls#7208: from the call to the request on the socket, the tool server against the command line (ten trials each)', async () => {
  const marks = async (go) => {
    const ms = [];
    for (let k = 0; k < 10; k++) { seenAt = []; const t0 = performance.now(); await go(); ms.push(seenAt[0] - t0); }
    const s = [...ms].sort((a, b) => a - b);
    return { median: (s[4] + s[5]) / 2, worst: s[9] };
  };
  const words = ['act', 'wave'];
  const door = await marks(() => viaTool('soul_act', { acts: ['wave'] }));
  const line = await marks(() => runCommand(CLI, words, env));
  console.log(`command to sent, ms (stand-in daemon): tool server median ${door.median.toFixed(1)} worst ${door.worst.toFixed(1)}; command line median ${line.median.toFixed(1)} worst ${line.worst.toFixed(1)}`);
  assert.ok(door.median < line.median, 'the tool server is faster than the command line');
});

test('souls#7208: `soul.mjs mcp` itself serves: one process answers the instructions and a tool call over the socket', async () => {
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [CLI, 'mcp'], { env, stdio: ['pipe', 'pipe', 'ignore'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  asked = [];
  child.stdin.end([JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'soul_act', arguments: { acts: ['wave'] } } })].join('\n') + '\n');
  const code = await new Promise((ok) => child.on('exit', ok));
  const lines = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(code, 0, 'it ends when its input ends');
  assert.match(lines.find((l) => l.id === 1).result.instructions, /^# Souls\n/);
  assert.deepEqual(JSON.parse(lines.find((l) => l.id === 2).result.content[0].text).got, { op: 'act', acts: ['wave'], endLine: true, away: { turnId: 'turn-1', generation: 'gen-1' } });
  assert.deepEqual(asked.map((q) => q.op), ['act'], 'one request on the socket, no command started');
});

test('souls#7208: an installed client (a home\'s bin/eden.mjs and bin/skill.md, no packaged skill) starts the chat with the home\'s core', async () => {
  const { spawn } = await import('node:child_process');
  const { copyFileSync } = await import('node:fs');
  const at = join(dir, 'installed'), served = join(at, 'served'), own = join(at, '.souls');
  build({ out: served, version: '2.7.0' });
  mkdirSync(join(own, 'bin'), { recursive: true });
  for (const f of ['eden.mjs', 'skill.md']) copyFileSync(join(served, f), join(own, 'bin', f));
  const child = spawn(process.execPath, [join(own, 'bin', 'eden.mjs'), 'mcp'], { cwd: at, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: own }, stdio: ['pipe', 'pipe', 'ignore'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stdin.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
  assert.equal(await new Promise((ok) => child.on('exit', ok)), 0);
  const said = JSON.parse(out.trim().split('\n')[0]).result.instructions;
  assert.equal(said, instructionsOf(readFileSync(join(own, 'bin', 'skill.md'), 'utf8')), 'the home\'s core, in the tool form');
  assert.match(said, /^# Souls\n/);
});
