// The god speed battery (souls#6462) without a world: its five fixed briefs, the scripted driver's steps for each, the
// table's columns, and the scripted driver itself against a stand-in command.
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BRIEFS, COLUMNS, SCRIPTED, fill, opsOf, pick, rowOf, scripted, table } from './battery.mjs';
import { measure } from './eval.mjs';
import { seatGlb } from './glb.mjs';

const scratch = fileURLToPath(new URL('../../.local/g7b/battery-tests/', import.meta.url));
mkdirSync(scratch, { recursive: true });

test('five briefs, each one sentence, fixed for good, each with a use a seeded Soul tries', () => {
  assert.deepEqual(BRIEFS.map((b) => [b.id, b.task]), [
    ['cafe', 'A cafe corner with drinks.'],
    ['dance-hall', 'A dance hall for 20.'],
    ['cottage', 'A furnished cottage with a named garden.'],
    ['lamp-posts', 'A row of ten lamp posts along a path.'],
    ['model-seat', 'The model file seat.glb in this folder, imported and placed as a seat.'],
  ]);
  for (const b of BRIEFS) {
    assert.equal(b.task.split(/\.\s/).length, 1, `${b.id}: one sentence`);
    assert.ok(b.use.act && (b.use.find || b.use.defined), `${b.id}: a use`);
    assert.ok(Array.isArray(SCRIPTED[b.id]) && SCRIPTED[b.id].length, `${b.id}: scripted steps`);
  }
  assert.deepEqual(BRIEFS.find((b) => b.id === 'model-seat').files, ['seat.glb']);
});

test('every scripted step fills only from what an earlier step kept', () => {
  for (const b of BRIEFS) {
    const kept = {};
    for (const step of [...SCRIPTED.open, ...SCRIPTED[b.id]]) {
      if (step.run) assert.doesNotThrow(() => fill(step.run, new Proxy(kept, { has: (t, k) => k in t })), `${b.id}: ${step.run.slice(0, 60)}`);
      for (const name of Object.keys(step.keep ?? {})) kept[name] = 1;
    }
  }
  assert.throws(() => fill('place x --in {room}', {}), /no earlier step kept/);
  assert.equal(fill("--path '[[{x-15},{z}],[{x+15},{z}]]'", { x: 2.5, z: -3 }), "--path '[[-12.5,-3],[17.5,-3]]'");
  assert.equal(fill('[{"op":"define","entry":{"looks":{"model":"upload:{hash}"}}}]', { hash: '1220ab' }), '[{"op":"define","entry":{"looks":{"model":"upload:1220ab"}}}]');
  assert.equal(pick({ nearest: [{ id: 'a' }], names: { 1: 'b' } }, 'nearest.0.id'), 'a');
  assert.equal(pick({ names: { 1: 'b' } }, 'names.1'), 'b');
});

test('operations per edit: a batch\'s list, a row, a grid, else one', () => {
  assert.equal(opsOf('node ~/souls/soul.mjs god batch \'[{"op":"place"},{"op":"place"},{"op":"set"}]\''), 3);
  assert.equal(opsOf('node ~/souls/soul.mjs god place eden:lamp_post --in g --at 0,0,0 --row 10 --gap 3'), 10);
  assert.equal(opsOf('node ~/souls/soul.mjs god place eden:chair --in g --at 0,0,0 --grid 4x2 --gap 1'), 8);
  assert.equal(opsOf('node ~/souls/soul.mjs god move abc --at 1,0,1'), 1);
});

test('the table has the battery\'s columns, one row a run, and the one-operation split beneath', () => {
  assert.deepEqual(COLUMNS.map(([, h]) => h), ['brief', 'run', 'agent calls', 'model turns', 'wall s', 'tokens in', 'tokens out',
    'instructions read (bytes)', 'edits sent', 'ops per edit', 'world ms per edit (median, max)', 'refusals by code', 'seeded Soul can use it']);
  const record = { brief: 'cafe', repeat: 1, calls: 10, turns: 10, wallS: 3.3, tokens: { input: 1200, output: 300 }, instructionBytes: 28915,
    editsSent: 3, opsPerEdit: 1, editMs: [90, 120, 105], refusedBy: { 'edit.child-not-admitted': 2 }, use: { act: 'sit', ok: true } };
  assert.deepEqual(rowOf(record), { brief: 'cafe', repeat: 1, calls: 10, turns: 10, wallS: 3.3, tokensIn: 1200, tokensOut: 300, instructionBytes: 28915,
    editsSent: 3, opsPerEdit: 1, editMs: '105, 120', refusals: 'edit.child-not-admitted 2', use: 'yes (sit)' });
  const md = table([record, { ...record, repeat: 2, tokens: null, editMs: [], refusedBy: {}, use: { act: 'sit', ok: false, code: 'place-unknown' } }],
    [{ brief: 'cafe', repeat: 1, edit: 'place', ms: 92, checkMs: 11.8, checkStagesMs: { basis: 0, plan: 9.9 }, commitMs: 1.1, answerMs: 79.1 }]);
  const lines = md.trim().split('\n');
  assert.equal(lines[0], `| ${COLUMNS.map(([, h]) => h).join(' | ')} |`);
  assert.equal(lines[2], '| cafe | 1 | 10 | 10 | 3.3 | 1200 | 300 | 28915 | 3 | 1 | 105, 120 | edit.child-not-admitted 2 | yes (sit) |');
  assert.equal(lines[3], '| cafe | 2 | 10 | 10 | 3.3 | - | - | 28915 | 3 | 1 | - | none | no (sit: place-unknown) |');
  assert.match(md, /\| cafe \| 1 \| place \| 92 \| 11\.8 \| basis 0, plan 9\.9 \| 1\.1 \| 79\.1 \|/);
});

test('the scripted driver runs its steps as the agent would and leaves the agent\'s transcript', async () => {
  const dir = mkdtempSync(join(scratch, 'scripted-'));
  try {
    const folder = join(dir, 'souls');
    mkdirSync(folder);
    writeFileSync(join(folder, 'creator.md'), 'the guide');
    // a stand-in for the client: answers each verb with one JSON line, as the god command does
    writeFileSync(join(dir, 'god.mjs'), "const [verb, ...rest] = process.argv.slice(2);\n"
      + "console.log(JSON.stringify(verb === 'place' ? { ok: true, names: { 1: `id-${rest.join('-')}` } } : { ok: true, at: [4, 5] }));\n");
    const manifest = { folder, command: `node ${JSON.stringify(join(dir, 'god.mjs'))}`, environment: { PATH: process.env.PATH },
      transcript: join(dir, 'transcript.jsonl'), complete: join(dir, 'complete') };
    await scripted(manifest, [{ read: 'creator.md' }, { run: 'free 2x2 --near 0,0', keep: { x: 'at.0', z: 'at.1' } }, { run: 'place eden:chair --at {x},0,{z+1}', keep: { chair: 'names.1' } }, { run: 'move {chair} --at 1,0,1' }]);
    assert.equal(readFileSync(manifest.complete, 'utf8'), 'done\n');
    const text = readFileSync(manifest.transcript, 'utf8');
    const commands = text.trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.type === 'assistant').map((l) => l.message.content[0].input.command ?? l.message.content[0].input.file_path);
    assert.deepEqual(commands.map((c) => c.replace(manifest.command, 'god')), ['creator.md', 'god free 2x2 --near 0,0', 'god place eden:chair --at 4,0,6', 'god move id-eden:chair---at-4,0,6 --at 1,0,1']);
    const m = measure(text);
    assert.equal(m.calls, 4);
    assert.equal(m.instructionBytes, Buffer.byteLength('the guide'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the fifth brief\'s model file is a small GLB: six boxes, the back highest', () => {
  const b = seatGlb();
  assert.equal(b.toString('ascii', 0, 4), 'glTF');
  assert.equal(b.readUInt32LE(4), 2);
  assert.equal(b.readUInt32LE(8), b.length);
  const json = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
  assert.equal(json.accessors[0].count, 6 * 8);
  assert.ok(Math.abs(json.accessors[0].max[1] - 0.95) < 1e-6, 'the back is the highest part');
  assert.ok(b.length < 3e6);
});
