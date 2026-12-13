// soulsimulation/soulsimulation#6434: Claude Code's arm of the kit, the parts that need no sign-in: the standing orders for
// recipes A and B, the chat's command line, and reading a stream into the kit's turns (the world run with Claude
// Code's own model is `kit.mjs run --harness claude-code.mjs`, with SEAT_CONFIG_DIR).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chatArgs, clientLines, MONITOR_MS, noticesOf, orders, reader } from './claude-code.mjs';

const client = 'node soul.mjs';

test('B\'s orders: next in the background, served, started again as the last step; 4 and 1 end it', () => {
  const o = orders(client, 's_w', 'B');
  assert.ok(o.includes('node soul.mjs next --soul s_w'));
  assert.match(o, /background command/);
  assert.match(o, /last step of every turn/);
  assert.match(o, /Exit 4 or 1: never start it again/);
  assert.ok(o.includes('ack <id> "<a short reply>" --close done --soul s_w'));
  assert.doesNotMatch(o, /stream|Monitor/);
});

test('A\'s orders: stream under Monitor at its longest watch, started again on expiry, never after an end of its own', () => {
  const o = orders(client, 's_w', 'A');
  assert.ok(o.includes('node soul.mjs stream --soul s_w'));
  assert.match(o, /Monitor tool/);
  assert.ok(o.includes(`timeout_ms ${MONITOR_MS}`));
  assert.match(o, /When the monitor expires, start it again at once/);
  assert.match(o, /never start it again/);
  assert.doesNotMatch(o, / next /);
});

test('the chat: headless stream mode, the cheapest model, the licence by flag for this chat only', () => {
  const b = chatArgs({ client, soul: 's_w' });
  assert.deepEqual(b.slice(0, 5), ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json']);
  assert.equal(b[b.indexOf('--model') + 1], 'haiku');
  assert.equal(b[b.indexOf('--setting-sources') + 1], 'project');
  assert.equal(b[b.indexOf('--allowedTools') + 1], 'Bash(node soul.mjs *)');
  assert.ok(!b.includes('Monitor'));
  assert.ok(!b.some((a) => /dangerously|bypassPermissions|--settings$/.test(a)));
  assert.ok(chatArgs({ client, soul: 's_w', recipe: 'A' }).includes('Monitor'));
  assert.deepEqual(chatArgs({ client, soul: 's_w', session: 'abc' }).slice(-2), ['--resume', 'abc']);
  // souls#7210: KIT_PLUGIN=1 loads the Souls plugin for this run only, by the app's own flag
  const p = chatArgs({ client, soul: 's_w', plugin: '/seat/plugin' });
  assert.equal(p[p.indexOf('--plugin-dir') + 1], '/seat/plugin');
  assert.ok(!b.includes('--plugin-dir'));
});

test('only the client\'s own JSON lines are taken from a text', () => {
  assert.deepEqual(clientLines('x\n{"kind":"mail","id":"m1","text":"hi"}\n{"ok":true}\nnot json {"kind":1}'), [{ kind: 'mail', id: 'm1', text: 'hi' }]);
});

// A recorded shape of the stream (Claude Code 2.1.337, 9 Dec 2026, souls#7209): the kit's ask, the listener started; a notice wakes the chat; it reads the task's
// output, closes the message, starts the listener again; the owner's stop ends it with 4.
const at = (s) => s * 1000;
const stream = [
  [0, { type: 'system', subtype: 'init', session_id: 'sess-1' }],
  [1, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'node soul.mjs next --soul s_w', run_in_background: true } }] } }],
  [2, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'Command running in background with ID: b1.' }] } }],
  [3, { type: 'result', subtype: 'success', total_cost_usd: 0.002, permission_denials: [] }],
  [40, { type: 'system', subtype: 'task_notification', task_id: 'b1', tool_use_id: 't1', status: 'completed', output_file: '/tmp/b1.output', summary: 'Background command "Start Soul listener in background" completed (exit code 0)' }],
  [42, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't2', name: 'Read', input: { file_path: '/tmp/b1.output' } }] } }],
  [43, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't2', content: '1\t{"kind":"mail","id":"m1","text":"hello"}\n2\t' }] } }],
  [44, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't3', name: 'Bash', input: { command: 'node soul.mjs ack m1 "hi" --close done --soul s_w' } }] } }],
  [45, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't3', content: '{"ok":true}', is_error: false }] } }],
  [46, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't4', name: 'Bash', input: { command: 'node soul.mjs next --soul s_w', run_in_background: true } }] } }],
  [47, { type: 'result', subtype: 'success', total_cost_usd: 0.006, permission_denials: [{ tool_name: 'Read' }] }],
  [90, { type: 'system', subtype: 'task_notification', task_id: 'b2', tool_use_id: 't4', status: 'failed', output_file: '/tmp/b2.output', summary: 'Background command "Restart Soul listener in background" failed with exit code 4' }],
];

test('a recorded stream reads into turns: woken at the notice, the message\'s lines, its close, the listener\'s end', () => {
  const turns = [], hands = [], stops = [];
  const r = reader(turns);
  r.onHand = (t) => hands.push(t.at);
  r.onStop = (c) => stops.push(c);
  for (const [s, m] of stream) r.read(m, at(s));
  assert.equal(r.session, 'sess-1');
  assert.equal(r.modelTurns, 2);
  assert.equal(turns[0].at, at(1));
  assert.deepEqual(turns[0].lines, []);
  assert.equal(turns[1].at, at(40), 'a turn starts when the notice that woke it came');
  assert.deepEqual(turns[1].lines.map((l) => l.id), ['m1']);
  assert.deepEqual(turns[1].closed, ['m1']);
  assert.deepEqual(hands, [at(40)]);
  assert.deepEqual(stops, [4]);
  assert.equal(r.denials, 1);
  assert.ok(Math.abs(r.cost - 0.006) < 1e-9);
});

test('a monitor\'s event lines in a notice are the turn\'s lines; a failed ack closes nothing', () => {
  const turns = [];
  const r = reader(turns);
  r.read({ type: 'user', message: { content: '<task-notification>{"kind":"mail","id":"m2","text":"x"}</task-notification>' } }, 10);
  r.read({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'node soul.mjs ack m2 "y" --close done --soul s_w' } }] } }, 12);
  r.read({ type: 'user', message: { content: [{ type: 'text', text: '{"kind":"mail","id":"m2","text":"x"}' }, { type: 'tool_result', tool_use_id: 'a', content: 'refused', is_error: true }] } }, 13);
  assert.equal(turns[0].at, 10);
  assert.deepEqual(turns[0].lines.map((l) => l.id), ['m2']);
  assert.deepEqual(turns[0].closed, []);
});

test('a monitor\'s event, which the headless stream does not write, is read from the chat\'s transcript (souls#7209)', async () => {
  const config = mkdtempSync(join(tmpdir(), 'cc-notices-'));
  try {
    mkdirSync(join(config, 'projects', '-seat'), { recursive: true });
    const file = join(config, 'projects', '-seat', 'sess-1.jsonl');
    const notice = (id) => JSON.stringify({ type: 'user', message: { role: 'user', content: `<task-notification>\n<task-id>b1</task-id>\n<summary>Monitor event: "mail stream"</summary>\n<event>{"v":1,"kind":"mail","id":"${id}","text":"hi"}</event>\n</task-notification>` } }) + '\n';
    writeFileSync(file, notice('m_old'));
    const turns = [], r = reader(turns), got = [];
    const stop = noticesOf(config, () => 'sess-1', (m, at) => { got.push(m); r.read(m, at); }, { every: 5, resumed: true });
    await new Promise((ok) => setTimeout(ok, 30));
    appendFileSync(file, JSON.stringify({ type: 'assistant', message: { content: [] } }) + '\n' + notice('m_new'));
    await new Promise((ok) => setTimeout(ok, 30));
    stop();
    assert.equal(got.length, 1, 'only the notice written after a resumed chat started');
    r.read({ type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }] } }, 50);
    assert.deepEqual(turns[0].lines.map((l) => l.id), ['m_new']);
  } finally { rmSync(config, { recursive: true, force: true }); }
});
