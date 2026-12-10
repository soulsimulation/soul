// souls#7210: the Claude Code plugin's three hooks (hooks.mjs). What each gives the chat is built from a Soul's running
// client's answers (a stand-in here, as each of them is shaped); the command itself runs against a stand-in client on
// the Soul's own socket, in a new temporary home. No world, no model.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { setListening } from '../daemon/stream-lines.mjs';
import { soulDirOf } from '../memory/memory.mjs';
import { PROMPT_MOST, SESSION_FILE, START_MOST, STOPS_FILE, STOPS_MOST, hookAnswer, keptSession, stopCounts } from './hooks.mjs';

const CLI = fileURLToPath(new URL('../cli/souls.mjs', import.meta.url));
const A = `s_${'ab'.repeat(16)}-1`, B = `s_${'ab'.repeat(16)}-2`;
const MSG = { id: 'm-1', text: 'come back to the square', at: '2026-12-09T09:00:00Z' };
const OWNER = { messages: [MSG], try: 'serve it before anything else: act <act> --for m-1, or ack m-1 "<reply>" --close done|failed' };

/** A stand-in for each Soul's running client: `answers[soul][op]` (a function of the request, or a value); a Soul with none is not running. */
function asker(answers) {
  const asked = [];
  const ask = async (soul, req) => {
    asked.push([soul, req.op, req.list === true]);
    const a = answers[soul]?.[req.list ? 'pending-list' : req.op];
    return typeof a === 'function' ? a(req) : a ?? null;
  };
  return { ask, asked };
}
const souls = (listening = 'yes') => [{ id: A, name: 'Juniper', listening }];

test('souls#7210: nothing waits, nothing is said, and nothing is taken: 0 bytes from every hook', async () => {
  const { ask, asked } = asker({ [A]: { pending: { ok: true, due: false, mail: 0 }, status: { ok: true, waiting: { items: 0, wakes: 0 } } } });
  for (const event of ['start', 'prompt', 'stop']) assert.equal(await hookAnswer(event, { souls: souls(), ask }), null, event);
  // only the checks were asked: no listing, no turn (each would take what it hands)
  assert.deepEqual(asked.filter(([, op, list]) => list || op === 'turn'), []);
  // no Soul running, or none paired and listening: nothing either
  assert.equal(await hookAnswer('start', { souls: souls(), ask: async () => null }), null);
  assert.equal(await hookAnswer('stop', { souls: [], ask }), null);
});

test('souls#7210: a chat starts holding what waits: the pending read, the listening question once, any update notice', async () => {
  const listing = { ok: true, connected: true, open: [MSG], events: [], brief: { room: 'the square' }, next: 'serve each open message' };
  const { ask } = asker({ [A]: { pending: { ok: true, connected: true, due: true, mail: 1 }, 'pending-list': listing } });
  const notice = { kind: 'update', from: '0.5.0', to: '0.6.0', say: 'The client moved from 0.5.0 to 0.6.0 by itself.' };
  const got = await hookAnswer('start', { souls: souls(null), ask, notice });
  assert.match(got.context, /^Souls, as this chat starts/);
  assert.match(got.context, /come back to the square/);
  assert.match(got.context, /"offer":"May I keep a live listener running/, 'listening not asked yet: the question rides along');
  assert.match(got.context, /moved from 0\.5\.0 to 0\.6\.0/);
  // A large read gives up its brief first, then is cut: never over the app's limit.
  const big = asker({ [A]: { pending: { ok: true, connected: true, due: true, mail: 1 }, 'pending-list': { ...listing, brief: { room: 'x'.repeat(20_000) } } } });
  const cut = await hookAnswer('start', { souls: souls(), ask: big.ask });
  assert.ok(cut.context.length <= START_MOST && cut.context.includes('come back to the square'), `${cut.context.length} characters`);
  for (const l of cut.context.split('\n').slice(1).filter((x) => x.startsWith('{'))) JSON.parse(l); // whole lines only
  // Souls' reads too large even without their briefs: whole reads are left out, and the chat is told
  const huge = asker({ [A]: { pending: { ok: true, connected: true, due: true, mail: 1 }, 'pending-list': { ...listing, events: ['e'.repeat(12_000)] } } });
  const two = [{ id: A, name: 'Juniper', listening: 'yes' }, { id: A, name: 'Juniper again', listening: 'yes' }];
  const left = await hookAnswer('start', { souls: two, ask: huge.ask });
  assert.ok(left.context.length <= START_MOST, `${left.context.length}`);
  assert.match(left.context, /\(2 more: Souls' reads cut; their open messages are in `pending`\)$/);
});

test('souls#7210: the owner\'s prompt carries their unserved words and the lines kept since the last turn, at most 1,500 bytes', async () => {
  const { ask, asked } = asker({ [A]: { status: { ok: true, owner: OWNER, waiting: { items: 0, wakes: 0 } } } });
  const got = await hookAnswer('prompt', { souls: souls(null), ask });
  assert.match(got.context, /"soul":"Juniper","kind":"mail","id":"m-1","text":"come back to the square"/);
  assert.deepEqual(asked.map(([, op]) => op), ['status'], 'words alone: one read, no `turn`');
  // lines kept for a listener: handed by the client's turn read, and taken
  const kept = asker({ [A]: { status: { ok: true, connected: true, waiting: { items: 1, wakes: 1 }, recovered: { at: 'x' } }, turn: { ok: true, open: [], items: [{ kind: 'heard', text: 'Oriel: hello' }], wakes: [{ kind: 'wake', rule: 'noon' }], brief: { heard: ['Oriel: hello there'] }, changed: { reflexes: ['r1'] } } } });
  const lines = await hookAnswer('prompt', { souls: souls(), ask: kept.ask });
  assert.match(lines.context, /Oriel: hello/);
  assert.match(lines.context, /"rule":"noon"/);
  assert.deepEqual(kept.asked.map(([, op]) => op), ['status', 'turn']);
  // what the reads handed once is said, not lost: what was heard, a reflex that fired, a restart recovered
  for (const said of ['Oriel: hello there', '"reflexes":["r1"]', '"recovered"']) assert.ok(lines.context.includes(said), said);
  const empty = asker({ [A]: { status: { ok: true, connected: true, waiting: { items: 1, wakes: 0 } }, turn: { ok: true, items: [{ kind: 'heard', text: 'x' }], changed: { names: [] } } } });
  assert.doesNotMatch((await hookAnswer('prompt', { souls: souls(), ask: empty.ask })).context, /"changed"/, 'an empty change says nothing');
  // a client not signed in is never sent `turn` (its answer could come after the hook is gone, its lines taken)
  const off = asker({ [A]: { status: { ok: true, connected: false, waiting: { items: 1, wakes: 0 } }, turn: { ok: true, items: [{ kind: 'heard' }] } } });
  assert.equal(await hookAnswer('prompt', { souls: souls(), ask: off.ask }), null);
  assert.deepEqual(off.asked.map(([, op]) => op), ['status']);
  // nor with too little of the hook's time left: the clock has run out by the second read
  let clock = 0;
  const late = asker({ [A]: { status: () => { clock = 5000; return { ok: true, connected: true, waiting: { items: 1, wakes: 0 } }; }, turn: { ok: true, items: [] } } });
  await hookAnswer('prompt', { souls: souls(), ask: late.ask, now: () => clock, budgetMs: 6000 });
  assert.deepEqual(late.asked.map(([, op]) => op), ['status']);
  // many words: cut to the limit, the rest counted
  const many = { messages: Array.from({ length: 40 }, (_, k) => ({ id: `m-${k}`, text: `message ${k} `.repeat(8), at: MSG.at })) };
  const full = await hookAnswer('prompt', { souls: souls(), ask: asker({ [A]: { status: { ok: true, owner: many, waiting: {} } } }).ask });
  assert.ok(Buffer.byteLength(full.context) <= PROMPT_MOST, `${Buffer.byteLength(full.context)} bytes`);
  assert.match(full.context, /\(\d+ more: `pending`\)$/);
});

test('souls#7210: a turn does not end while an owner\'s message is unserved and listening is yes; twice for one message, then it is let go', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'hooks-7210-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const stops = stopCounts(home);
  const { ask } = asker({ [A]: { pending: { ok: true, connected: true, due: true, mail: 1 }, status: { ok: true, owner: OWNER } } });
  const first = await hookAnswer('stop', { souls: souls(), ask, stops });
  assert.match(first.block, /^Your owner's message is not served yet\. Juniper: "come back to the square" \(message m-1\)\. serve it before anything else: act <act> --for m-1/);
  assert.ok((await hookAnswer('stop', { souls: souls(), ask, stops })).block, 'a second time');
  assert.equal(await hookAnswer('stop', { souls: souls(), ask, stops }), null, `after ${STOPS_MOST}, let go`);
  assert.equal(JSON.parse(readFileSync(join(soulDirOf(home, A), STOPS_FILE), 'utf8'))['m-1'], STOPS_MOST, 'counted in the Soul\'s folder');
  // silent when listening is not yes, or automation is paused; served messages (no `owner`) keep nothing going
  assert.equal(await hookAnswer('stop', { souls: souls(null), ask, stops: stopCounts(join(home, 'x')) }), null);
  assert.equal(await hookAnswer('stop', { souls: souls(), ask, paused: true, stops: stopCounts(join(home, 'y')) }), null);
  const served = asker({ [A]: { pending: { ok: true, connected: true, due: true, mail: 1 }, status: { ok: true } } });
  assert.equal(await hookAnswer('stop', { souls: souls(), ask: served.ask, stops: stopCounts(join(home, 'z')) }), null);
});

/** A home with Soul A paired, and a stand-in for its running client on its socket. */
async function homeWithClient(t, answers) {
  const dir = mkdtempSync(join(tmpdir(), 'hooks-7210-')), home = join(dir, '.souls');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ souls: { [A]: { name: 'Juniper', world: 'eden' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [A]: { eden: { token: `soul-${A.slice(2)}.${'cd'.repeat(32)}` } }, [B]: {} } }), { mode: 0o600 });
  const server = createServer((c) => {
    let buf = '';
    c.on('data', (d) => {
      buf += d;
      const k = buf.indexOf('\n'); if (k < 0) return;
      const req = JSON.parse(buf.slice(0, k)), key = req.list ? 'pending-list' : String(req.op);
      const a = Object.hasOwn(answers, key) ? answers[key] : undefined;
      c.end(JSON.stringify((typeof a === 'function' ? a(req) : a) ?? { ok: false, code: 'unknown' }) + '\n');
    });
  });
  await new Promise((ok) => atSocket(runtimeOf(home, A).socket, (p) => server.listen(p, ok)));
  t.after(() => server.close());
  return { dir, home };
}
/** `hook <event>` as the app runs it: its JSON on stdin. */
function runHook(event, { home, stdin = '', cwd }) {
  return new Promise((ok) => {
    const child = spawn(process.execPath, [CLI, 'hook', event], { cwd, env: { ...process.env, HOME: TEST_HOME, SOULS_HOME: home, BRAIN_MODE: 'fake' } });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => ok({ code, out, err }));
    child.stdin.end(stdin);
  });
}

test('souls#7210: `hook stop` and `hook prompt` answer in the app\'s own form; the session file is kept for the dashboard', async (t) => {
  const { dir, home } = await homeWithClient(t, { pending: { ok: true, connected: true, due: true, mail: 1 }, status: { ok: true, owner: OWNER, waiting: { items: 0, wakes: 0 } } });
  const transcript = join(dir, 'chat.jsonl');
  const stdin = JSON.stringify({ session_id: 'c1', transcript_path: transcript, cwd: dir, hook_event_name: 'Stop', stop_hook_active: false });
  // listening not asked: the turn may end
  const quiet = await runHook('stop', { home, stdin, cwd: dir });
  assert.deepEqual([quiet.code, quiet.out, quiet.err], [0, '', '']);
  setListening(soulDirOf(home, A), 'yes');
  const stop = await runHook('stop', { home, stdin, cwd: dir });
  assert.equal(stop.code, 0, stop.err);
  const said = JSON.parse(stop.out);
  assert.equal(said.decision, 'block');
  assert.match(said.reason, /come back to the square/);
  assert.equal(keptSession(home), transcript, 'the dashboard\'s agent trace reads the file the hook was handed');
  const prompt = await runHook('prompt', { home, stdin: JSON.stringify({ transcript_path: transcript, prompt: 'hi' }), cwd: dir });
  const ctx = JSON.parse(prompt.out).hookSpecificOutput;
  assert.equal(ctx.hookEventName, 'UserPromptSubmit');
  assert.match(ctx.additionalContext, /come back to the square/);
  // listening no: every hook is silent
  setListening(soulDirOf(home, A), 'no');
  for (const event of ['start', 'prompt', 'stop']) assert.deepEqual(await runHook(event, { home, stdin, cwd: dir }), { code: 0, out: '', err: '' }, event);
});

test('souls#7257: a reflex notice from a turn the stop hook lets end is served once, at the next prompt', async (t) => {
  // The stand-in hands a fired reflex once, as the client does: in the next answer to the agent (not a `peek`, nor a
  // `keep`, which take nothing handed once).
  let notice = { reflexes: [{ rule: 'r-1', fired: 1 }] };
  const status = (req) => {
    const hands = req.peek !== true && req.keep !== true && notice;
    const out = { ok: true, connected: true, owner: OWNER, waiting: { items: 0, wakes: 0 }, ...(hands ? { changed: notice } : {}) };
    if (hands) notice = null;
    return out;
  };
  const { dir, home } = await homeWithClient(t, { pending: { ok: true, connected: true, due: true, mail: 1 }, status });
  setListening(soulDirOf(home, A), 'yes');
  // the owner's message has kept the turn going as often as it may: this turn ends
  mkdirSync(soulDirOf(home, A), { recursive: true });
  writeFileSync(join(soulDirOf(home, A), STOPS_FILE), JSON.stringify({ [MSG.id]: STOPS_MOST }));
  const stdin = JSON.stringify({ transcript_path: join(dir, 'chat.jsonl') });
  assert.deepEqual(await runHook('stop', { home, stdin, cwd: dir }), { code: 0, out: '', err: '' }, 'the turn is let end');
  const first = await runHook('prompt', { home, stdin, cwd: dir });
  assert.match(JSON.parse(first.out).hookSpecificOutput.additionalContext, /"reflexes":\[\{"rule":"r-1"/, 'served at the next prompt');
  const again = await runHook('prompt', { home, stdin, cwd: dir });
  assert.doesNotMatch(JSON.parse(again.out).hookSpecificOutput.additionalContext, /r-1/, 'once');
});

test('souls#7210: no Soul paired, a stand-in that is not the app\'s JSON: nothing said, exit 0', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hooks-7210-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const event of ['start', 'prompt', 'stop', 'other']) {
    assert.deepEqual(await runHook(event, { home: join(dir, '.souls'), stdin: 'not json', cwd: dir }), { code: 0, out: '', err: '' }, event);
  }
  assert.equal(existsSync(join(dir, '.souls', SESSION_FILE)), false);
  // the plugin's own command line with a client missing or older than `hook`: tools/plugin.test.mjs
});

test('souls#7211: a Codex chat file is never the trace; the last Claude Code chat stays named', async (t) => {
  const { tmpdir } = await import('node:os');
  const { keepSession, appOfSession } = await import('./hooks.mjs');
  const home = mkdtempSync(join(tmpdir(), 'souls-session-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const claude = join(home, '.claude', 'projects', 'p', 'c1.jsonl');
  const codex = join(home, '.codex', 'sessions', '2026', '12', '09', 'rollout-2026-12-09T03-00-00-a1.jsonl');
  assert.equal(appOfSession(codex, 'other'), 'codex', 'by its path, whatever the environment says');
  assert.equal(appOfSession(claude, 'claude-code'), 'claude-code');
  keepSession(home, { transcript_path: claude }, 0, 'claude-code');
  keepSession(home, { transcript_path: codex }, 1, 'other');
  assert.equal(keptSession(home), claude, 'the Codex chat leaves the Claude Code one named');
  writeFileSync(join(home, SESSION_FILE), JSON.stringify({ file: codex, app: 'codex', at: 'x' }) + '\n');
  assert.equal(keptSession(home), null, 'a Codex file kept by an older client is not read');
});
