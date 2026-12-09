// souls#7173: the dashboard's Log page. Its server answers only with the page's capability, only on the loopback address
// and only to its own origin; the owner's agent session file is read only once named, and its turns sit beside the
// Soul's timeline by time. The fixture is a small made-up Claude Code transcript, never a real one.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { agentTrace, readAgentTrace, tracePath } from './agent-trace.mjs';
import { startDashboard } from './dashboard.mjs';
import { homeLog, soulRows } from './log-data.mjs';

const FIXTURE = fileURLToPath(new URL('../../test/fixtures/claude-code-session.jsonl', import.meta.url));

async function page(t, { read = async () => ({ ok: true, rows: [] }) } = {}) {
  const named = [];
  const trace = { set: (p) => { named.push(p); return { ok: true, name: 'session.jsonl', turns: 0 }; } };
  const p = await startDashboard({ read: async () => ({}), cancel: async () => ({}), log: { read, trace } });
  t.after(() => { p.server.close(); p.server.closeAllConnections(); });
  const u = new URL(p.url), origin = u.origin, token = u.hash.slice(1);
  const call = (path, { body, key = token, from = origin } = {}) => fetch(new URL(path, origin), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(key ? { 'x-souls-dashboard': key } : {}), ...(from ? { origin: from } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { p, u, token, named, call };
}

test('the Log page is served on the loopback address only, behind its capability, with its own address', async (t) => {
  const { p, u, token, call } = await page(t, { read: async () => ({ ok: true, rows: [{ kind: 'command' }] }) });
  assert.equal(p.server.address().address, '127.0.0.1', 'bound to the loopback address');
  assert.equal(u.hostname, '127.0.0.1');
  assert.equal(p.log, `${u.origin}/log#${token}`, 'the Log page has its own address, the capability in its fragment');
  assert.match(token, /^[a-f0-9]{64}$/);
  // Another interface of this machine reaches nothing (when it has one).
  const lan = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal);
  if (lan) {
    const reached = await new Promise((ok) => { const s = connect(p.server.address().port, lan.address); s.once('connect', () => { s.destroy(); ok(true); }); s.once('error', () => ok(false)); });
    assert.equal(reached, false, 'nothing listens on another interface');
  }
  const answer = async (r) => [r.status, (await r.json()).code];
  assert.deepEqual(await answer(await call('/api/log', { key: null })), [403, 'dashboard-capability']);
  assert.deepEqual(await answer(await call('/api/log', { key: 'f'.repeat(64) })), [403, 'dashboard-capability']);
  assert.deepEqual(await answer(await call('/api/log', { from: 'https://elsewhere.example' })), [403, 'local-only']);
  // A page of another name that resolves here (rebinding) is refused by its Host (fetch cannot set one: node:http does).
  const rebound = await new Promise((ok, fail) => {
    const r = request({ host: '127.0.0.1', port: p.server.address().port, path: '/api/log', headers: { host: `elsewhere.example:${p.server.address().port}`, 'x-souls-dashboard': token } }, (res) => { let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => ok([res.statusCode, JSON.parse(b).code])); });
    r.on('error', fail); r.end();
  });
  assert.deepEqual(rebound, [403, 'local-only'], 'a rebound name is refused');
  const ok = await call('/api/log');
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, rows: [{ kind: 'command' }] });
  // The page itself carries no data: its script and style sheet, under the same policy.
  for (const [path, type] of [['/log', 'text/html'], ['/log-app.mjs', 'text/javascript'], ['/log.css', 'text/css']]) {
    const r = await call(path, { key: null });
    assert.equal(r.status, 200, path);
    assert.match(r.headers.get('content-type'), new RegExp(type));
    assert.match(r.headers.get('content-security-policy'), /^default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'/);
  }
});

test('naming a session file takes the capability, the page\'s own origin and JSON; nothing else names one', async (t) => {
  const { named, call } = await page(t);
  const answer = async (r) => [r.status, (await r.json()).code];
  assert.deepEqual(await answer(await call('/api/trace', { body: { path: '/x/session.jsonl' }, key: 'f'.repeat(64) })), [403, 'dashboard-capability']);
  assert.deepEqual(await answer(await call('/api/trace', { body: { path: '/x/session.jsonl' }, from: null })), [403, 'same-origin-json-required']);
  assert.deepEqual(await answer(await call('/api/trace', { body: { path: '/x/session.jsonl' }, from: 'https://elsewhere.example' })), [403, 'local-only']);
  assert.deepEqual(await answer(await call('/api/trace', { body: { path: 7 } })), [400, 'path-required']);
  assert.deepEqual(named, []);
  assert.equal((await call('/api/trace', { body: { path: '/x/session.jsonl' } })).status, 200);
  assert.equal((await call('/api/trace', { body: { path: null } })).status, 200);
  assert.deepEqual(named, ['/x/session.jsonl', null]);
});

test('a Claude Code session file reads as its turns: words, tool calls and results; the rest is skipped', () => {
  const got = readAgentTrace(FIXTURE);
  assert.equal(got.ok, true);
  assert.equal(got.name, 'claude-code-session.jsonl', 'its file name only');
  assert.deepEqual(got.turns.map((r) => [new Date(r.at).toISOString().slice(11, 19), r.role, r.kind, r.tool ?? null, r.text]), [
    ['10:00:00', 'user', 'text', null, 'Take Mira to the bandstand and say hello.'],
    ['10:00:02', 'assistant', 'text', null, 'I will find the bandstand first.'],
    ['10:00:02', 'assistant', 'tool', 'Bash', 'node soul.mjs find bandstand'],
    ['10:00:03', 'user', 'result', null, '{"ok":true,"found":[{"id":"e_7","name":"bandstand"}]}'],
    ['10:00:05', 'assistant', 'tool', 'Bash', 'node soul.mjs act walk:e_7 --wait'],
    ['10:00:09', 'user', 'result', null, 'refused: path-blocked'],
    ['10:00:11', 'assistant', 'text', null, 'The way was blocked; I will try again.'],
  ]);
  assert.equal(got.turns[5].error, true);
  assert.equal(got.skipped, 3, 'the summary, the line that is not JSON and the system note');
  assert.equal(readAgentTrace(join(tmpdir(), 'no-such-session-7173.jsonl')).code, 'trace-unreadable');
  assert.equal(readAgentTrace(tmpdir()).code, 'trace-not-a-file');
});

test('no file is read before the owner names one; a relative path is refused; forgetting reads nothing again', () => {
  const a = agentTrace();
  assert.equal(a.read(), null);
  assert.equal(tracePath('session.jsonl'), null);
  assert.equal(a.set('session.jsonl').code, 'trace-path');
  assert.equal(a.read(), null);
  assert.deepEqual(a.set(FIXTURE), { ok: true, name: 'claude-code-session.jsonl', turns: 7 });
  assert.equal(a.read().turns.length, 7);
  assert.deepEqual(a.set(null), { ok: true, cleared: true });
  assert.equal(a.read(), null);
});

test('souls#7210: with no file named, the session file the plugin\'s hook was handed; a named file wins, forgetting ends both', () => {
  let handed = null;
  const a = agentTrace(null, { handed: () => handed });
  assert.equal(a.read(), null, 'no hook has run');
  handed = FIXTURE;
  assert.deepEqual([a.read().from, a.read().turns.length], ['plugin', 7]);
  handed = join(tmpdir(), 'no-such-session.jsonl');
  assert.equal(a.read().code, 'trace-unreadable', 'a newer chat\'s file, read as it is');
  a.set(FIXTURE);
  assert.equal(a.read().from, 'named');
  a.set(null);
  assert.equal(a.read(), null);
});

test('a Soul\'s timeline: commands with what was asked and how long, acts and receipts, and each lane of what reached it', () => {
  const t0 = Date.parse('2026-12-01T10:00:00Z');
  const live = {
    startedAt: new Date(t0).toISOString(),
    commands: [{ n: 1, at: t0 + 2500, op: 'find', ms: 41, bytes: 220, ask: '{"words":"bandstand"}', said: '{"ok":true,"found":[]}' }],
    events: [
      { n: 1, at: t0 + 1000, kind: 'mail', line: { kind: 'mail', id: 'm1', text: 'Go say hello' } },
      { n: 2, at: t0 + 6000, kind: 'heard', name: 'Bo', line: { kind: 'called', from: 'e_9', words: 'Mira, over here!', whisper: false, untrusted: true } },
      { n: 3, at: t0 + 7000, kind: 'answer', line: null, detail: '{"sequence":1}' },
      { n: 4, at: t0 + 8000, kind: 'reconnected', line: { kind: 'daemon', what: 'reconnected', gap_ms: 900 } },
    ],
  };
  const trace = [
    { t: t0 - 60_000, k: 'cmd', op: 'look', bytes: 800, ms: 12 }, // before this client started: from the file
    { t: t0 + 2500, k: 'cmd', op: 'find', bytes: 220, ms: 41 }, // the same command the client keeps: shown once
    { t: t0 + 5000, k: 'send', seq: 1, ranked: 1, verbs: ['souls:walk'] },
    { t: t0 + 7000, k: 'answer', seq: 1, cause: 'refused-never', achieved: false, code: 'path-blocked' },
  ];
  const rows = soulRows('s_mira', live, trace);
  assert.deepEqual(rows.map((r) => [r.at - t0, r.kind, r.title]), [
    [-60_000, 'command', 'look'], [1000, 'mail', "owner's message m1"], [2500, 'command', 'find'], [5000, 'act', 'sent 1'],
    [6000, 'called', 'called by Bo'], [7000, 'receipt', 'answer to 1'], [8000, 'daemon', 'client reconnected'],
  ]);
  const find = rows.find((r) => r.title === 'find');
  assert.deepEqual([find.ms, find.text, find.said], [41, '{"words":"bandstand"}', '{"ok":true,"found":[]}']);
  assert.equal(rows.find((r) => r.kind === 'called').untrusted, true, 'world words are marked as the speaker\'s');
  assert.equal(rows.find((r) => r.kind === 'receipt').code, 'path-blocked');
  // A stopped client: every command from its trace file.
  assert.deepEqual(soulRows('s_mira', null, trace).filter((r) => r.kind === 'command').map((r) => r.title), ['look', 'find']);
});

test('the whole read interleaves the agent\'s turns with the Soul\'s rows by time, and asks the client with `log` only', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-7173-'));
  mkdirSync(join(home, 'souls', 's_mira', 'runtime'), { recursive: true });
  writeFileSync(join(home, 'souls', 's_mira', 'runtime', 'trace.jsonl'), `${JSON.stringify({ t: Date.parse('2026-12-01T10:00:04Z'), k: 'send', seq: 1, ranked: 1, verbs: ['souls:walk'] })}\n`);
  const asked = [];
  const ask = async (soul, req) => { asked.push(req.op === 'status' ? `${req.op}${req.peek ? ' peek' : ''}` : req.op); if (req.op === 'log') return { ok: true, soul, startedAt: '2026-12-01T09:00:00Z', connected: true, commands: [], events: [], copy: { nodes: 12 } }; throw new Error('not running'); };
  const agent = agentTrace(FIXTURE);
  const got = await homeLog(home, [{ id: 's_mira', name: 'Mira', world: 'eden' }], { agent, ask });
  assert.deepEqual(got.souls.map((s) => [s.id, s.running, s.copy.nodes]), [['s_mira', true, 12]]);
  assert.deepEqual(got.rows.map((r) => `${new Date(r.at).toISOString().slice(14, 19)} ${r.kind} ${r.title}`), [
    '00:00 agent agent was told', '00:02 agent agent said', '00:02 agent agent ran Bash', '00:03 agent tool result',
    '00:04 act sent 1', '00:05 agent agent ran Bash', '00:09 agent tool result · error', '00:11 agent agent said',
  ]);
  assert.deepEqual(got.agent, { name: 'claude-code-session.jsonl', from: 'named', turns: 7, lines: 9, skipped: 3, cut: false, dropped: 0 });
  assert.ok(asked.includes('log'));
  assert.ok(!asked.includes('status'), `every status read peeks: ${asked}`);
});
