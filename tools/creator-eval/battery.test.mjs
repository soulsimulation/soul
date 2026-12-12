// The god speed battery (souls#6462) without a world: its five fixed briefs, the scripted driver's steps for each, the
// table's columns, and the scripted driver itself against a stand-in command.
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BRIEFS, COLUMNS, SCRIPTED, fill, helperTask, holds, opsOf, partsOf, pick, rowOf, scripted, streetTable, table, watchHelpers } from './battery.mjs';
import { measure } from './eval.mjs';
import { seatGlb } from './glb.mjs';

const scratch = fileURLToPath(new URL('../../.local/g7b/battery-tests/', import.meta.url));
mkdirSync(scratch, { recursive: true });

test('five briefs, each one sentence, fixed for good, each with a use a seeded Soul tries; the street beside them', () => {
  assert.deepEqual(BRIEFS.filter((b) => !b.helpers).map((b) => [b.id, b.task]), [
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
  // souls#6469: the sixth, run only when named, with its god's steps and one list a helper
  const street = BRIEFS.find((b) => b.id === 'street');
  assert.equal(street.helpers, 3);
  assert.equal(SCRIPTED['street-helpers'].length, street.helpers);
  assert.equal(SCRIPTED['street-god'].filter((s) => /^build claim .* --helper$/.test(s.run ?? '')).length, street.helpers);
});

test('the street\'s steps fill from what was kept, a helper\'s from its god\'s', () => {
  const run = (steps, kept) => { for (const step of steps) { if (step.run) assert.doesNotThrow(() => fill(step.run, new Proxy(kept, { has: (t, k) => k in t })), step.run); for (const n of Object.keys(step.keep ?? {})) kept[n] = 1; } return kept; };
  const god = run([...SCRIPTED.open, ...SCRIPTED['street-god']], {});
  for (const steps of SCRIPTED['street-helpers']) run(steps, { ...god });
  // the claims abut: one plot's far edge is the next one's near edge
  const areas = SCRIPTED['street-god'].filter((s) => /^build claim/.test(s.run ?? '')).map((s) => fill(/--area (\S+)/.exec(s.run)[1], { x: 0, z: 0 }).split(',').map(Number));
  assert.deepEqual(areas, [[-28, -9, -14, 9], [-14, -9, 0, 9], [0, -9, 14, 9]]);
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
    const manifest = { folder, command: `node ${JSON.stringify(join(dir, 'god.mjs'))}`, environment: process.env,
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

test('helpers start as the god\'s home gains their seats, once each, in order, and stop waits for them all', async () => {
  const home = mkdtempSync(join(scratch, 'helpers-'));
  try {
    const started = [];
    let release;
    const gate = new Promise((r) => { release = r; });
    const watch = watchHelpers(home, (seat, claim, k) => { started.push([seat, claim, k]); return gate; }, { every: 10 });
    const seat = (n) => `c_${String(n).repeat(32)}-1`;
    writeFileSync(join(home, 'helpers.json'), JSON.stringify({ [seat(1)]: { claim: 'c:k1', expires_at: '2026-01-01T02:00:00Z' } }));
    await new Promise((r) => setTimeout(r, 50));
    writeFileSync(join(home, 'helpers.json'), JSON.stringify({ [seat(1)]: { claim: 'c:k1', expires_at: '2026-01-01T02:00:00Z' },
      [seat(3)]: { claim: 'c:k3', expires_at: '2026-01-01T02:00:02Z' }, [seat(2)]: { claim: 'c:k2', expires_at: '2026-01-01T02:00:01Z' } }));
    let done = false;
    const stopped = watch.stop().then(() => { done = true; });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(done, false, 'stop waits for the started sessions');
    release();
    await stopped;
    assert.deepEqual(started, [[seat(1), 'c:k1', 0], [seat(2), 'c:k2', 1], [seat(3), 'c:k3', 2]]);
    assert.deepEqual(watch.seats(), [seat(1), seat(2), seat(3)]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('a claim holds its near edges, not its far ones; four cottages meet when each claim holds one', () => {
  assert.equal(holds([0, 0, 14, 18], [0, 0, 0]), true);
  assert.equal(holds([0, 0, 14, 18], [14, 0, 5]), false);
  const claims = [{ id: 'c:k1', area: [-28, -9, -14, 9] }, { id: 'c:k2', area: [-14, -9, 0, 9] }, { id: 'c:k3', area: [0, -9, 14, 9] }];
  const cottage = (x) => ({ id: `n${x}`, kind: 'eden:cottage@1', at: [x, 0, -2] });
  const room = { id: 'r', kind: 'eden:room', parent: 'n-21', at: [0, 0, 0] }, chair = { id: 'ch', kind: 'eden:chair@2', parent: 'r', at: [1, 0, 1] };
  assert.deepEqual(partsOf([cottage(-21), cottage(-7), cottage(7), cottage(21), room, chair, { id: 'p', kind: 'eden:footpath', at: [0, 0, 0] }], claims),
    { cottages: 4, furnished: 1, perClaim: [{ claim: 'c:k1', cottages: 1 }, { claim: 'c:k2', cottages: 1 }, { claim: 'c:k3', cottages: 1 }], met: true });
  assert.equal(partsOf([cottage(-21), cottage(-20), cottage(7), cottage(21)], claims).met, false);
  assert.match(helperTask('c_ab-1', 'c:k1', [-28, -9, -14, 9]), /--creator c_ab-1`.*/);
});

test('the street table: both arms, each session beneath, and the speed-up with both wall times', () => {
  const session = (who, wallS, refusedBy = {}) => ({ who, claim: who === 'god' ? null : 'c:k', startS: 1, wallS, calls: 5, editsSent: 3, refusedBy });
  const rec = (arm, repeat, wallS, sessions) => ({ brief: 'street', arm, repeat, wallS, calls: 10, tokens: null, editsSent: 9, editMs: [100, 300], refusedBy: { 'edit.outside-claim': arm === 'helpers' ? 3 : 0 },
    use: { act: 'sit', ok: true }, sessions, parts: { cottages: 4, furnished: 4, perClaim: [], met: true } });
  const md = streetTable([rec('alone', 1, 120, [session('god', 120)]), rec('helpers', 1, 60, [session('god', 40), session('helper-1', 50, { 'edit.outside-claim': 1 })]),
    rec('alone', 2, 100, [session('god', 100)]), rec('helpers', 2, 50, [session('god', 40)])]);
  assert.match(md, /\| helpers \| 1 \| 60 \| 10 \| - \| - \| 9 \| 300, 300|\| helpers \| 1 \| 60 \|/);
  assert.match(md, /helper-1 edit\.outside-claim 1/);
  assert.match(md, /\| helpers \| 1 \| helper-1 \| 1 \| 50 \| 5 \| 3 \| edit\.outside-claim 1 \|/);
  assert.match(md, /Speed-up: 2x \(mean wall 110 s alone, 55 s with helpers; tokens not measured \(no model\)\)/);
});

test('the scripted driver keeps into the object it is given and ends every command with the suffix', async () => {
  const dir = mkdtempSync(join(scratch, 'suffix-'));
  try {
    const folder = join(dir, 'souls');
    mkdirSync(folder);
    writeFileSync(join(dir, 'god.mjs'), 'console.log(JSON.stringify({ ok: true, words: process.argv.slice(2) }));\n');
    const manifest = { folder, command: `node ${JSON.stringify(join(dir, 'god.mjs'))}`, environment: process.env, transcript: join(dir, 't.jsonl'), complete: join(dir, 'complete') };
    const kept = { x: 3 };
    await scripted(manifest, [{ run: 'place a --at {x+1}', keep: { last: 'words.4' } }], { kept, suffix: ' --creator c_x-1' });
    assert.equal(kept.last, '--creator');
    assert.match(readFileSync(manifest.transcript, 'utf8'), /place a --at 4 --creator c_x-1/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
