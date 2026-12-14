import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { COMMAND, construction, externalAgent, folder, measure, seatOf, task, TASK } from './eval.mjs';
import { assertMode } from '../lib/mode.mjs';

const scratch = fileURLToPath(new URL('../../.local/g7b/adapter-tests/', import.meta.url));
mkdirSync(scratch, { recursive: true });

test('creator setup stays in the run scratch: a home folder holding souls/ with the client, the guide and an unpaired home', () => {
  const dir = mkdtempSync(join(scratch, 'setup-'));
  try {
    const client = join(dir, 'built-soul.mjs');
    writeFileSync(client, '// the built client\n');
    const f = folder(dir, client);
    assert.equal(f.at, join(dir, 'agent'));
    assert.equal(f.souls, join(f.at, 'souls'));
    assert.equal(f.home, join(f.souls, '.souls'));
    assert.deepEqual(readdirSync(f.at), ['souls']);
    assert.deepEqual(readdirSync(f.souls).sort(), ['.souls', 'creator', 'creator.md', 'soul.mjs']);
    assert.equal(readFileSync(join(f.souls, 'soul.mjs'), 'utf8'), '// the built client\n');
    assert.deepEqual(readdirSync(f.home), ['kinds']);
    assertMode(f.at, 0o700);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('external driver publishes private paths, waits for completion, and retains its transcript for grading', async () => {
  const dir = mkdtempSync(join(scratch, 'driver-'));
  try {
    const pending = externalAgent(join(dir, 'agent'), dir, 1, { within: 1000, poll: 1 });
    const manifest = JSON.parse(readFileSync(join(dir, 'ready.json'), 'utf8'));
    assertMode(join(dir, 'ready.json'), 0o600);
    assert.equal(manifest.task, TASK);
    assert.equal(manifest.command, 'node ~/souls/soul.mjs god');
    assert.equal(manifest.environment.HOME, join(dir, 'agent'), 'the agent\'s home folder: ~/souls is its Souls folder');
    assert.equal(manifest.folder, join(dir, 'agent', 'souls'));
    assert.equal(manifest.home, join(manifest.folder, '.souls'));
    assert.equal(manifest.environment.SOULS_HOME, manifest.home, 'the run\'s own home is named, so none above the run is ever found');
    assert.ok(!JSON.stringify(manifest).includes('token'));
    const transcript = [
      { type: 'assistant', message: { content: [{ type: 'tool_use', input: { command: 'node ~/souls/soul.mjs god check place fixture --in root' } }] } },
      { type: 'result', result: 'built', num_turns: 1 },
    ].map(JSON.stringify).join('\n');
    writeFileSync(manifest.transcript, transcript);
    writeFileSync(manifest.complete, 'done\n');
    assert.equal(await pending, transcript);
    assert.equal(measure(transcript).checks, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the task names one brief and the one shape of the command', () => {
  assert.equal(COMMAND, 'node ~/souls/soul.mjs god');
  assert.match(TASK, /build this: A room with a door and a seat in it\. Use only `node ~\/souls\/soul\.mjs god`\./);
  assert.match(task('A dance hall for 20.'), /Read creator\.md in this folder: it is your only guide\. Then build this: A dance hall for 20\. Use only/);
});

test('measure counts calls, edits, checks, refusals and the bytes of instructions read', () => {
  const guide = 'x'.repeat(1000);
  const transcript = [
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'r', name: 'Read', input: { file_path: 'creator.md' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'r', content: guide }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'h', name: 'Bash', input: { command: 'node ~/souls/soul.mjs god' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'h', content: [{ type: 'text', text: 'y'.repeat(200) }] }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'p', name: 'Bash', input: { command: 'node ~/souls/soul.mjs god place eden:chair --in g' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'p', content: '{"ok":false,"code":"edit.child-not-admitted"}' }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'c', name: 'Bash', input: { command: 'node ~/souls/soul.mjs god check place eden:chair --in r' } }] } },
    { type: 'result', result: 'built', num_turns: 4, usage: { input_tokens: 10, output_tokens: 20 } },
  ].map(JSON.stringify).join('\n');
  const m = measure(transcript);
  assert.deepEqual({ calls: m.calls, commands: m.commands, edits: m.edits, checks: m.checks, refusedBy: m.refusedBy, instructionBytes: m.instructionBytes, turns: m.turns },
    { calls: 4, commands: 3, edits: 1, checks: 1, refusedBy: ['edit.child-not-admitted'], instructionBytes: 1200, turns: 4 });
  const shell = measure([{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 's', name: 'Bash', input: { command: 'ls -la; cat creator.md' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 's', content: guide }] } }, { type: 'result', permission_denials: [{}] }].map(JSON.stringify).join('\n'));
  assert.deepEqual([shell.instructionBytes, shell.denied], [1000, 1], 'the guide read in a shell counts too');
});

test('external driver stops at its bounded wait without claiming a completed trial', async () => {
  const dir = mkdtempSync(join(scratch, 'driver-timeout-'));
  try {
    await assert.rejects(externalAgent(join(dir, 'agent'), dir, 2, { within: 5, poll: 1 }), /timed out/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});


test('construction reports plain and pinned rooms with their directly built contents', () => {
  const nodes = [
    { id: 'old', kind: 'eden:room', parent: null },
    { id: 'plain', kind: 'eden:room', parent: 'old' },
    { id: 'door', kind: 'core:door', parent: 'plain' },
    { id: 'chair', kind: 'core:chair', parent: 'plain' },
    { id: 'pinned', kind: 'eden:room@1220abcd', parent: 'old' },
    { id: 'seat', kind: 'core:chair@1220efab', parent: 'pinned' },
    { id: 'other', kind: 'eden:bedroom', parent: 'old' },
  ];
  const result = construction(nodes, new Set(['old']));
  assert.deepEqual(result.rooms, [
    { id: 'plain', holds: ['core:door', 'core:chair'] },
    { id: 'pinned', holds: ['core:chair@1220efab'] },
  ]);
  assert.deepEqual(result.added.find((n) => n.id === 'chair').in, ['eden:room', 'eden:room']);
  assert.equal(result.added.length, 6, 'the pre-existing room is not counted');
});

test('a seat keeps the person\'s home folder for its sign-in, and every command it runs gets the run\'s', { skip: process.platform === 'win32' && 'no POSIX shell' }, () => {
  const at = mkdtempSync(join(scratch, "seat it's-"));
  try {
    const { env, envFile } = seatOf(at);
    assert.equal(env.HOME, process.env.HOME);
    assert.equal(env.CLAUDE_ENV_FILE, envFile);
    assert.equal(env.SOULS_HOME, join(at, 'souls', '.souls'), 'the run\'s even for a command that missed the file');
    assert.equal(env.ZDOTDIR, at);
    assert.deepEqual(Object.keys(env).filter((k) => /TOKEN|KEY|SECRET/.test(k)), [], 'no credential is passed on');
    // as Claude Code runs a command: the file read first, in the same shell
    const said = spawnSync('/bin/sh', ['-c', '. "$CLAUDE_ENV_FILE" && printf "%s\\n" "$HOME" ~ "$SOULS_HOME" "$(sh -c \'echo ~\')"'], { env, encoding: 'utf8' }).stdout.trim().split('\n');
    assert.deepEqual(said, [at, at, join(at, 'souls', '.souls'), at]);
  } finally { rmSync(at, { recursive: true, force: true }); }
});
