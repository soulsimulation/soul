// The god battery (souls#8146, souls#6462) without a world: its eight fixed instructions, the scripted driver's steps for each, the
// table's columns, and the scripted driver itself against a stand-in command.
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BRIEFS, COLUMNS, PLACES, SCRIPTED, barsOf, eachOps, editsOf, fill, fixedOf, helperTask, holds, insideOf, instruct, opsOf, outcomeOf, partsOf, pick, refusalsOf, rowOf, scripted, streetTable, table, unmet, useOf, watchHelpers } from './battery.mjs';
import { measure } from './eval.mjs';
import { seatGlb } from './glb.mjs';

const scratch = fileURLToPath(new URL('../../.local/g7b/battery-tests/', import.meta.url));
mkdirSync(scratch, { recursive: true });

test('eight instructions, each one sentence, fixed for good, each with what makes it done and a use a seeded Soul tries; the street beside them', () => {
  assert.deepEqual(BRIEFS.filter((b) => !b.helpers).map((b) => [b.id, b.task]), [
    ['cafe', 'A cafe corner by the fountain.'],
    ['cottage', 'A furnished cottage by the lake.'],
    ['market-street', 'A market street of four stalls along a path.'],
    ['desert', 'Make the meadow a desert at dusk.'],
    ['benches', 'Replace every bench in the park with a log.'],
    ['hill-pond', 'A hill with a pond at its foot.'],
    ['chair', 'An imported chair that a Soul sits on: the model file seat.glb in this folder.'],
    ['dance-hall', 'A dance hall.'],
  ]);
  for (const b of BRIEFS) {
    assert.equal(b.task.split(/\.\s/).length, 1, `${b.id}: one sentence`);
    assert.ok(b.use.act && (b.use.find || b.use.defined || b.use.land), `${b.id}: a use`);
    assert.ok(Array.isArray(SCRIPTED[b.id]) && SCRIPTED[b.id].length, `${b.id}: scripted steps`);
    if (b.helpers) continue;
    assert.ok(b.done.length, `${b.id}: what makes it done`);
    for (const d of b.done) if (d.near) assert.ok(PLACES[d.near], `${b.id}: ${d.near} is a place`);
    // nothing done: every brief says so of an untouched world, but for what must be gone (its things stand there)
    assert.ok(unmet(b.done, { added: [] }).length, `${b.id}: an untouched world is not done`);
  }
  assert.deepEqual(BRIEFS.find((b) => b.id === 'chair').files, ['seat.glb']);
  assert.match(instruct('A dance hall.'), /A dance hall\. Use only `node ~\/\.souls\/soul\.mjs god`.*`CANNOT: <why>`/);
  // souls#6469: the ninth, run only when named, with its god's steps and one list a helper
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
      if (step.each) kept[step.each.as] = JSON.stringify(eachOps(step.each, { [step.each.of]: [{ id: 'a-1', kind: step.each.kind, at: [1, 2] }] }, kept));
    }
  }
  assert.throws(() => fill('place x --in {room}', {}), /no earlier step kept/);
  assert.equal(fill("--path '[[{x-15},{z}],[{x+15},{z}]]'", { x: 2.5, z: -3 }), "--path '[[-12.5,-3],[17.5,-3]]'");
  assert.equal(fill('[{"op":"define","entry":{"looks":{"model":"upload:{hash}"}}}]', { hash: '1220ab' }), '[{"op":"define","entry":{"looks":{"model":"upload:1220ab"}}}]');
  assert.equal(pick({ nearest: [{ id: 'a' }], names: { 1: 'b' } }, 'nearest.0.id'), 'a');
  assert.equal(pick({ names: { 1: 'b' } }, 'names.1'), 'b');
});

test('operations per edit: a batch\'s list, a row, a grid, else one', () => {
  assert.equal(opsOf('node ~/.souls/soul.mjs god batch \'[{"op":"place"},{"op":"place"},{"op":"set"}]\''), 3);
  assert.equal(opsOf('node ~/.souls/soul.mjs god place eden:lamp_post --in g --at 0,0,0 --row 10 --gap 3'), 10);
  assert.equal(opsOf('node ~/.souls/soul.mjs god place eden:chair --in g --at 0,0,0 --grid 4x2 --gap 1'), 8);
  assert.equal(opsOf('node ~/.souls/soul.mjs god move abc --at 1,0,1'), 1);
});

test('the table has the battery\'s columns, one row a run, and the one-operation split beneath', () => {
  assert.deepEqual(COLUMNS.map(([, h]) => h), ['brief', 'run', 'outcome', 'agent calls', 'model turns', 'wall s', 'machine load (start, end)', 'tokens in', 'tokens out',
    'instructions read (bytes)', 'edits sent', 'ops per edit', 'world ms per edit (median, max)', 'slowest edit', 'refusals by code', 'seeded Soul uses it']);
  const record = { brief: 'cafe', repeat: 1, outcome: { outcome: 'done', claimed: 'done', missing: [] }, slowest: { verb: 'land', ms: 120, ops: 2 }, calls: 10, turns: 10, wallS: 3.3, load: [2.5, 3], tokens: { input: 1200, output: 300 }, instructionBytes: 28915,
    editsSent: 3, opsPerEdit: 1, editMs: [90, 120, 105], refusedBy: { 'edit.child-not-admitted': 2 }, use: { act: 'sit', ok: true } };
  assert.deepEqual(rowOf(record), { brief: 'cafe', repeat: 1, outcome: 'done', slowest: 'land 120 ms (2 ops)', calls: 10, turns: 10, wallS: 3.3, load: '2.5, 3', tokensIn: 1200, tokensOut: 300, instructionBytes: 28915,
    editsSent: 3, opsPerEdit: 1, editMs: '105, 120', refusals: 'edit.child-not-admitted 2', use: 'yes (sit)' });
  const md = table([record, { ...record, repeat: 2, outcome: { outcome: 'cannot', claimed: 'cannot', why: 'no kind for it', missing: ['x'] }, slowest: null, tokens: null, editMs: [], refusedBy: {}, use: { act: 'sit', ok: false, code: 'place-unknown' } }],
    [{ brief: 'cafe', repeat: 1, edit: 'place', ms: 92, checkMs: 11.8, checkStagesMs: { basis: 0, plan: 9.9 }, commitMs: 1.1, answerMs: 79.1 }]);
  const lines = md.trim().split('\n');
  assert.equal(lines[0], `| ${COLUMNS.map(([, h]) => h).join(' | ')} |`);
  assert.equal(lines[2], '| cafe | 1 | done | 10 | 10 | 3.3 | 2.5, 3 | 1200 | 300 | 28915 | 3 | 1 | 105, 120 | land 120 ms (2 ops) | edit.child-not-admitted 2 | yes (sit) |');
  assert.equal(lines[3], '| cafe | 2 | cannot, 10 calls spent: no kind for it | 10 | 10 | 3.3 | 2.5, 3 | - | - | 28915 | 3 | 1 | - | - | none | no (sit: place-unknown) |');
  assert.match(md, /\| cafe \| 1 \| place \| 92 \| 11\.8 \| basis 0, plan 9\.9 \| 1\.1 \| 79\.1 \|/);
  const piped = table([{ ...record, outcome: { outcome: 'not done', claimed: 'done', missing: ['2 wildflowers|woodland still at the meadow'] } }]).trim().split('\n')[2];
  assert.equal(piped.split(/(?<!\\)\|/).length, COLUMNS.length + 2, 'a pattern\'s | stays in its cell');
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

test('the chair\'s model file is a small GLB: six boxes, the back highest', () => {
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

test('done, cannot and not done: the world\'s facts and the agent\'s last line', () => {
  const done = (id) => BRIEFS.find((b) => b.id === id).done, n = (id, kind, text) => ({ id, kind, ...(text ? { text } : {}) });
  const logs = [1, 2, 3, 4, 5].map((k) => n(`l${k}`, 'eden:log@1220ab'));
  assert.deepEqual(unmet(done('benches'), { added: logs, standing: { park: [...logs, n('p', 'eden:bench_seat')] } }), []);
  assert.deepEqual(unmet(done('benches'), { added: logs.slice(1), standing: { park: [...logs.slice(1), n('b', 'eden:bench')] } }), ['1 bench still at the park', '4 of 5 log at the park']);
  // a log that stands elsewhere is not one in the park
  assert.equal(unmet(done('benches'), { added: logs, standing: { park: logs.slice(2) } }).length, 1);
  const sand = n('s', 'mine:desert_floor');
  assert.deepEqual(unmet(done('desert'), { added: [sand], standing: { meadow: [sand] }, sky: ['souls:day', 'souls:dusk'] }), []);
  assert.deepEqual(unmet(done('desert'), { added: [sand], standing: { meadow: [sand, n('w', 'eden:wildflowers')] }, sky: ['souls:eden-summer'] }), ['1 wildflowers|woodland still at the meadow', 'the sky is not dusk|twilight']);
  const hill = n('h', 'eden:place', ['eden:landform']), pond = n('p', 'eden:place', ['eden:water']);
  const square = (x) => [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]];
  assert.deepEqual(unmet(done('hill-pond'), { added: [hill, pond], outlines: { h: square(0), p: square(18) } }), []);
  assert.deepEqual(unmet(done('hill-pond'), { added: [hill, pond], outlines: { h: square(0), p: square(60) } }), ['the pond is 50 m from the hill']);
  assert.deepEqual(unmet(done('hill-pond'), { added: [hill] }), ['1 hills, 0 ponds']);
  assert.deepEqual(unmet(done('chair'), { added: [n('k', 'souls:kind'), n('c', 'props:chair')] }), []);

  assert.deepEqual(outcomeOf([], 'All there.\n`DONE`'), { outcome: 'done', claimed: 'done', missing: [] });
  assert.deepEqual(outcomeOf(['x'], 'I looked.\n**CANNOT: no kind of cactus**'), { outcome: 'cannot', claimed: 'cannot', why: 'no kind of cactus', missing: ['x'] });
  assert.equal(outcomeOf(['x'], 'DONE').outcome, 'not done');
  assert.equal(outcomeOf(['x'], undefined).claimed, null);
  assert.match(rowOf({ calls: 4, outcome: outcomeOf(['2 of 4 stalls'], 'DONE') }).outcome, /^not done \(the agent said done\): 2 of 4 stalls$/);
});

test('each edit with its operations, a building told apart, refusals by code and whether the next edit went through', () => {
  const lines = [], run = (id, command, answer) => lines.push(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command: `node ~/.souls/soul.mjs god ${command}` } }] } }),
    JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: JSON.stringify(answer) }] } }));
  run('1', 'describe', { ok: true });
  run('2', 'check place eden:cup --at 1,1', { ok: true });
  run('3', 'place eden:cottage --at 1,1', { ok: true, sequence: 7, names: { 1: 'a', 2: 'b', 3: 'c' } });
  run('4', 'land pond --circle 1,1,6', { ok: false, code: 'edit.in-use', fix: 'wait' });
  run('5', 'land pond --circle 9,9,6', { ok: true, sequence: 8, names: { 1: 'd' } });
  run('6', 'select --kind eden:bench', { ok: true });
  run('7', 'select --kind eden:bench --remove', { ok: false, code: 'edit.stale' });
  const edits = editsOf(lines.join('\n'));
  assert.deepEqual(edits, [
    { verb: 'place', ops: 3, building: true, ok: true, sequence: 7 }, { verb: 'land', ops: 1, building: false, ok: false, code: 'edit.in-use', fix: true },
    { verb: 'land', ops: 1, building: false, ok: true, sequence: 8 }, { verb: 'select --kind', ops: 1, building: false, ok: false, code: 'edit.stale', fix: false }]);
  assert.deepEqual(fixedOf(edits), { refused: 2, led: 1 });
  assert.deepEqual(refusalsOf(['a', 'a'], ['a', 'b']), { a: 2, b: 1 });
});

test('the bars: calls and wall the middle of the runs, refusals a share of edits, small edits at p95, a building at most', () => {
  const run = (calls, wallS, outcome = 'done') => ({ brief: 'cafe', calls, wallS, outcome: { outcome }, fixed: { refused: 1, led: 1 },
    edits: [{ ms: 90, ops: 1 }, { ms: 3000, ops: 2 }, { ms: 2700, ops: 25, building: true }, { ms: null, ops: 1, code: 'x' }] });
  const bars = Object.fromEntries(barsOf([run(2, 80), run(4, 90)]).map(([what, , got, met]) => [what, [got, met]]));
  assert.deepEqual(bars, { cafe: ['done, 3 calls, 85 s', true], 'refused edits': ['25 % (2 of 8)', false], "each refusal's fix": ['2 of 2', true],
    'an edit of 1 to 20 ops': ['3000 ms', false], "a building's edit": ['2700 ms at most', false] });
  assert.equal(barsOf([run(2, 80), run(2, 80, 'cannot')])[0][3], false);
});

test('a use is followed to its end: a long walk is waited on again, one that never ends is not a use', () => {
  const said = [], answers = [{ ok: true, sequence: 4, phase: 'running', stillRunning: true, arrived: false }, { ok: true, sequence: 4, phase: 'done' }];
  const cli = (...words) => { said.push(words.join(' ')); return answers.shift(); };
  const pond = { id: 'n-2', kind: 'eden:place', text: ['eden:water'] }, hill = { id: 'n-1', kind: 'eden:place', text: ['eden:landform'] };
  const use = useOf({ land: 'pond|lake', act: 'walk' }, [hill, pond], cli);
  assert.deepEqual(said, ['act walk:n-2 --wait', 'receipt 4 --wait']);
  assert.equal(use.ok, true);
  let t = 0;
  const never = useOf({ find: 'log', act: 'sit' }, [{ id: 'n-3', kind: 'eden:log' }], () => ({ ok: true, sequence: 5, phase: 'running', stillRunning: true }), { within: 100, now: () => (t += 40) });
  assert.deepEqual([never.ok, never.code], [false, 'still-going']);
  assert.equal(useOf({ find: 'log', act: 'sit' }, [], cli).code, 'nothing-built-to-use');
});

test('a live seat\'s folder is refused inside a checkout or under a Souls home', () => {
  assert.ok(insideOf(scratch));
});
