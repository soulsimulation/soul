// souls#6454: `names check`, the naming convention held against a pass (a file's rows) and the world (names.mjs);
// `help names` printed by both commands. Examples from the two batches the issue names: Mars's about batch
// (`worlds/patches/mars-about-20261205`) and Eden's (`eden-2026-about-20261205`), on fixture rows.
import { TEST_HOME } from '../../test/home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkRows, resolvedRows, todoRows, TODO_BYTES } from './names.mjs';
import { requestOf, VERBS } from './souls-god.mjs';
import { pageOf, pageText } from '../help/pages.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const row = (id, name, kind, parent, more = {}) => ({ id, name, kind, parent, titled: !/^[a-z_]+ \d+$/.test(name), ...more });
/** A Mars lounge: Mimos (a building), its South Lounge (a room), a coffee table with a cup on it; Freeside with a
 *  mattress; a building nobody named, with a lamp in it; Eden's sea on the open ground. */
const world = () => new Map([
  row('w-1', 'Mars', 'eden:world', null, { scale: 'region' }),
  row('g-1', 'ground 1', 'eden:ground', 'w-1', { scale: 'region' }),
  row('b-1', 'Mimos', 'eden:building', 'g-1', { scale: 'building' }),
  row('r-1', 'South Lounge', 'eden:room', 'b-1', { scale: 'place' }),
  row('t-1', 'coffee table', 'eden:coffee_table', 'r-1', { scale: 'thing' }),
  row('c-1', 'cup 7', 'eden:cup', 't-1', { scale: 'thing', titled: false }),
  row('c-2', 'cup 8', 'eden:cup', 't-1', { scale: 'thing', titled: false }),
  row('b-2', 'Freeside', 'eden:building', 'g-1', { scale: 'building' }),
  row('m-1', 'mattress 3', 'eden:mattress', 'b-2', { scale: 'thing', titled: false }),
  row('b-3', 'house 4', 'eden:building', 'g-1', { scale: 'building', titled: false }),
  row('l-1', 'lamp 5', 'eden:lamp', 'b-3', { scale: 'thing', titled: false }),
  row('s-1', 'land-southern-sea', 'eden:area', 'g-1', { scale: 'region' }),
].map((r) => [r.id, r]));
const kinds = { 'eden:bench': { forms: { sit: {} }, card: { category: 'seat', synonyms: ['seat'] } } };
const rulesOf = (said, id) => said.breaks.filter((b) => b.id === id).map((b) => `${b.rule}:${b.error ? 'error' : 'advice'}`).sort();

test('Mars: "Coffee Table Ceramic Cup" is advised on its case and refused for repeating the table; "Freeside Mattress 2" advised on its digit; an import name among the aliases is not a break', () => {
  const said = checkRows(world(), kinds, [
    { i: 0, id: 'c-1', import: 'coffee-table-ceramic-cup', title: 'Coffee Table Ceramic Cup', aliases: ['coffee-table-ceramic-cup'] },
    { i: 1, id: 'm-1', import: 'freeside-mattress-2', title: 'Freeside Mattress 2', aliases: ['freeside-mattress-2'] },
  ]);
  assert.deepEqual(rulesOf(said, 'c-1'), ['1:advice', '2:error']);
  assert.match(said.breaks.find((b) => b.id === 'c-1' && b.rule === 2).error, /"coffee table" \(t-1\)/);
  // Freeside Mattress 2 repeats Freeside, its building, as well
  assert.deepEqual(rulesOf(said, 'm-1'), ['1:advice', '1:advice', '2:error']);
  assert.ok(said.breaks.some((b) => b.id === 'm-1' && /number/.test(b.advice)));
  assert.ok(!said.breaks.some((b) => b.rule === 4), 'the import name is not counted');
  assert.equal(said.ok, false);
  assert.equal(said.bytes, 'Coffee Table Ceramic Cup'.length + 'Freeside Mattress 2'.length, 'the import name adds no bytes');
  // The batch titles the table "Mimos Coffee Table" too: its own words, past Mimos, are what the cup repeats
  const both = checkRows(world(), kinds, [{ i: 0, id: 't-1', title: 'Mimos Coffee Table' }, { i: 1, id: 'c-1', title: 'Coffee Table Ceramic Cup' }]);
  assert.match(both.breaks.find((b) => b.id === 't-1' && b.rule === 2).error, /"Mimos" \(b-1\)/);
  assert.match(both.breaks.find((b) => b.id === 'c-1' && b.rule === 2).error, /"Mimos Coffee Table" \(t-1\)/);
  assert.ok(!checkRows(world(), kinds, [{ i: 0, id: 'c-1', title: 'table cup' }]).breaks.some((b) => b.rule === 2), 'a word of a level is not the level');
});

test('two things labelled alike in one place are refused with both ids; a 151-byte node with its bytes', () => {
  const said = checkRows(world(), kinds, [{ i: 0, id: 'c-1', title: 'blue cup' }, { i: 1, id: 'c-2', title: 'Blue cup' }]);
  const alike = said.breaks.filter((b) => b.rule === 7);
  assert.equal(alike.length, 1);
  assert.deepEqual(alike[0].ids.sort(), ['c-1', 'c-2']);
  const words = { i: 0, id: 't-1', title: 'coffee table', aliases: ['low table', 'sofa table'], uses: ['put down a cup'], what: 'x'.repeat(151 - 12 - 9 - 10 - 14) };
  const big = checkRows(world(), kinds, [{ ...words, long: true }]);
  assert.ok(!big.breaks.some((b) => b.rule === 'bytes'), 'with "long": true, up to 400');
  const over = checkRows(world(), kinds, [words]).breaks.find((b) => b.rule === 'bytes');
  assert.equal(over.bytes, 151);
  assert.match(over.error, /151 bytes/);
});

test('Eden: the sea\'s other names are good ones; a place in title case is not advised', () => {
  const said = checkRows(world(), kinds, [{ i: 0, id: 's-1', import: 'land-southern-sea', title: 'Southern Sea', aliases: ['sea', 'ocean', 'coastal water', 'land-southern-sea'],
    what: 'The open water beyond the harbour and resort beaches, stretching across Eden\'s southern edge.' }]);
  assert.deepEqual(said.breaks, []);
  assert.equal(said.ok, true);
});

test('the rules a pass is held to: an unnamed building, other names, uses, descriptions, a label\'s length', () => {
  const rows = world();
  rows.set('n-1', row('n-1', 'bench 9', 'eden:bench', 'r-1', { scale: 'thing', titled: false }));
  const said = checkRows(rows, kinds, [
    { i: 0, id: 'l-1', title: 'reading lamp' },
    { i: 1, id: 'n-1', title: 'window bench', aliases: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'bench'], uses: ['sit', 'Watch Ships', 'wait for the evening bus', 'read', 'rest'], what: 'y'.repeat(241) },
    { i: 2, id: 'r-1', title: 'south lounge with the big red sofas' },
  ]);
  const of = (id) => said.breaks.filter((b) => b.id === id && b.error).map((b) => b.error);
  assert.match(of('l-1').join(), /house 4|b-3, a building with no name/);
  const bench = of('n-1').join('\n');
  for (const w of [/at most 6 other names: 8/, /"bench" is the kind's own name/, /at most 4 uses in a pass: 5/, /"Watch Ships": a use is lower case/,
    /"wait for the evening bus": a use is 1 to 4 words/, /"sit" only repeats what its kind says/, /at most 240 bytes: 241/, /only for a place/]) assert.match(bench, w);
  assert.ok(!/"read" only repeats/.test(bench), 'a use the kind does not say is kept');
  assert.match(of('r-1').join(), /1 to 4 words/);
  assert.ok(said.breaks.some((b) => b.id === 'r-1' && /title case/.test(b.advice ?? '')));
  // the kind alone, where another of its kind stands, is advice
  const two = checkRows(world(), kinds, [{ i: 0, id: 'c-1', title: 'cup' }]);
  assert.deepEqual(rulesOf(two, 'c-1'), ['1:advice']);
  // a new thing a place op adds, inside a room the same file names
  const placed = checkRows(world(), kinds, [{ i: 0, id: 'r-1', title: 'Tea Room' }, { i: 1, kind: 'eden:cup', parent: 'r-1', import: 'tea-cup', aliases: ['tea-cup'], title: 'tea room cup' }]);
  assert.match(placed.breaks.find((b) => b.id === 'op 1').error, /"Tea Room"/);
});

test('with no file: the named rows of the world, rules 1, 2 and 7 only, and its totals; a template slug is no label', () => {
  const rows = world();
  rows.set('x-1', row('x-1', 'Lamp 2', 'eden:lamp', 'b-3', { scale: 'thing', what: 'z'.repeat(300) }));
  rows.set('x-2', row('x-2', 'Mimos', 'eden:building', 'g-1', { scale: 'building' }));
  const said = checkRows(rows, kinds);
  assert.deepEqual(said.breaks.map((b) => b.rule).sort(), [1, 1, 2, 7]);
  assert.deepEqual(said.breaks.find((b) => b.rule === 7).ids.sort(), ['b-1', 'x-2']);
  assert.ok(!said.breaks.some((b) => b.rule === 6), 'older descriptions are not breaks');
  assert.equal(said.counts.rows, rows.size);
  assert.equal(said.counts.named, 7);
  assert.equal(said.counts.slugs, 1);
  assert.ok(said.bytes > 300);
});

test('a file\'s about and place ops as rows, as apply-batch --dry-run resolves them', () => {
  const batch = { ops: [
    { op: 'about', node: 'Mimos/coffee-table-ceramic-cup', title: 'cup', aliases: ['coffee-table-ceramic-cup'] },
    { op: 'about', node: 'nowhere', title: 'x' },
    { op: 'place', name: 'tea-cup', kind: 'eden:cup', in: 'Mimos/coffee-table', at: [0, 1, 0], title: 'tea cup', uses: ['drink tea'] },
    { op: 'place', name: 'saucer', kind: 'eden:saucer', in: 'tea-cup', at: [0, 0, 0] },
    { op: 'move', node: 'a', from: [0, 0, 0], at: [1, 0, 0] },
  ] };
  const plan = [
    { i: 0, status: 'ready', id: 'c-1', ops: [] }, { i: 1, status: 'unresolved', detail: 'nothing here is named nowhere', ops: [] },
    { i: 2, status: 'ready', ops: [{ op: 'place', in: 't-1' }] }, { i: 3, status: 'ready', ops: [{ op: 'place', in: { entry: 2 } }] }, { i: 4, status: 'ready', id: 'a', ops: [] },
  ];
  const { rows, unresolved } = resolvedRows(batch, plan);
  assert.deepEqual(rows, [
    { i: 0, id: 'c-1', import: 'coffee-table-ceramic-cup', title: 'cup', aliases: ['coffee-table-ceramic-cup'] },
    { i: 2, kind: 'eden:cup', parent: 't-1', import: 'tea-cup', title: 'tea cup', uses: ['drink tea'], aliases: ['tea-cup'] },
    { i: 3, kind: 'eden:saucer', parent: 'op 2', import: 'saucer', aliases: ['saucer'] },
  ]);
  assert.deepEqual(unresolved, [{ i: 1, node: 'nowhere', status: 'unresolved', detail: 'nothing here is named nowhere' }]);
  assert.deepEqual(checkRows(world(), kinds, rows).breaks.filter((b) => b.error), []);
});

// souls#6904: rule 9, a title that replaces a name keeps the old name's words among its other names
test('rule 9: a new title that drops words of the old name is advised with each word, also one kept only in its description; kept as other names, or a level above, it is not', () => {
  const rows = world();
  rows.set('r-2', row('r-2', 'Mimos hall (raised: notice board, coat hooks, study table)', 'eden:room', 'b-1', { scale: 'place' }));
  rows.set('k-1', row('k-1', 'kitchen-fridge-2', 'eden:fridge', 'r-1', { scale: 'thing' }));
  const dropped = checkRows(rows, kinds, [{ i: 0, id: 'r-2', title: 'Entrance Hall' }]);
  const nine = dropped.breaks.filter((b) => b.rule === 9);
  assert.equal(nine.length, 1);
  assert.match(nine[0].advice, /loses raised, notice, board, coat, hooks, study, table/);
  assert.ok(!/mimos/.test(nine[0].advice.split('loses')[1]), 'its building\'s name is a level above, not a dropped word');
  assert.equal(dropped.ok, true, 'advice, not an error');
  const kept = checkRows(rows, kinds, [{ i: 0, id: 'r-2', title: 'Entrance Hall', aliases: ['notice board', 'coat hooks', 'raised study table'] }]);
  assert.deepEqual(kept.breaks.filter((b) => b.rule === 9), []);
  // a description is read last by find: words kept only there are still advised
  const described = checkRows(rows, kinds, [{ i: 0, id: 'r-2', title: 'Entrance Hall', aliases: ['notice board', 'coat hooks'], what: 'Raised, with a study table.' }]);
  assert.match(described.breaks.find((b) => b.rule === 9).advice, /loses raised, study, table: keep each that names something with no row of its own among its other names/);
  // an import name kept among the other names keeps its words; its number and the kind's own name are not words lost
  assert.deepEqual(checkRows(rows, kinds, [{ i: 0, id: 'k-1', import: 'kitchen-fridge-2', title: 'tall fridge', aliases: ['kitchen-fridge-2'] }]).breaks.filter((b) => b.rule === 9), []);
  assert.match(checkRows(rows, kinds, [{ i: 0, id: 'k-1', title: 'tall fridge' }]).breaks.find((b) => b.rule === 9).advice, /loses kitchen$|loses kitchen:/);
  // a name nobody gave (a kind and a counter) has no words to keep
  assert.deepEqual(checkRows(world(), kinds, [{ i: 0, id: 'c-1', title: 'tea cup' }]).breaks.filter((b) => b.rule === 9), []);
});

test('help names says the two rules of souls#6904', () => {
  const page = pageText('names');
  assert.match(page, /common words for it/);
  assert.match(page, /a title that replaces a name keeps every word of the old name that names something with no row of its own among its other names/);
  assert.match(page, /"merge": true/);
  assert.match(page, /changed-since/);
});

test('the creator command takes help [<topic>] and names check [<file>]', () => {
  assert.ok(VERBS.includes('help') && VERBS.includes('names'));
  assert.deepEqual(requestOf(['help', 'names']), { help: 'names' });
  assert.deepEqual(requestOf(['help']), { help: null });
  assert.equal(requestOf(['names', 'check']).names.file, null);
  assert.match(requestOf(['names', 'check', 'batch.json']).names.file, /batch\.json$/);
  assert.throws(() => requestOf(['names']), /names check/);
});

// souls#6453: names todo on the same rows, placed (pos in µm, the world's frame; north is -z)
const ONE = 2 ** 30, I = [ONE, 0, 0, 0];
function placed() {
  const rows = world(), at = { 'b-1': [0, 0, 0], 'r-1': [0, 0, 0], 't-1': [2e6, 0, 0], 'c-1': [0, 500000, 0], 'c-2': [100000, 500000, 0], 'b-2': [50e6, 0, 0],
    'm-1': [1e6, 0, 0], 'b-3': [0, 0, 80e6], 'l-1': [0, 0, 0] };
  for (const [id, pos] of Object.entries(at)) Object.assign(rows.get(id), { pos, rot: I });
  rows.set('n-1', row('n-1', 'bench 9', 'eden:bench', 'r-1', { scale: 'thing', titled: false, pos: [0, 0, -3e6], rot: I }));
  rows.set('n-2', row('n-2', 'lounge-bench-2', 'eden:bench', 'r-1', { scale: 'thing', pos: [0, 0, 3e6], rot: I }));
  rows.set('p-1', row('p-1', 'red sofa', 'eden:sofa', 'r-1', { scale: 'thing', pos: [-2e6, 0, 0], rot: I }));
  rows.set('p-2', row('p-2', 'Red Sofa', 'eden:sofa', 'r-1', { scale: 'thing', pos: [-4e6, 0, 0], rot: I }));
  rows.set('k-1', row('k-1', 'kiosk 3', 'eden:place', 'g-1', { scale: 'region', pos: [9e6, 0, 0], rot: I }));
  // a room in the house nobody named, and a footpath: floors under it, no room, so a thing
  rows.set('r-3', row('r-3', 'room 6', 'eden:room', 'b-3', { scale: 'place', pos: [0, 0, 0], rot: I }));
  rows.set('f-1', row('f-1', 'footpath 2', 'eden:footpath', 'g-1', { scale: 'building', titled: false, pos: [20e6, 0, 0], rot: I }));
  // what each is in, nearest first, the named levels only (`rowsOf`'s `up`)
  for (const r of rows.values()) {
    r.up = [];
    for (let p = rows.get(r.parent); p; p = rows.get(p.parent)) if (p.titled) r.up.push({ id: p.id, name: p.name, scale: p.scale, by: 'tree' });
  }
  return rows;
}
const KINDS = {
  'eden:bench': { forms: { sit: {} }, card: { text: 'card' }, text: { card: 'A long bench for sitting on, with a back to lean on and room for three.' } },
  'eden:mattress': { slots: { 0: { posture: 'lie' } } },
  'eden:sofa': { slots: { 0: { posture: 'sit' } }, card: { text: 'card' }, text: { card: 'A soft seat.' } },
  'eden:cup': { forms: { drink: {} } },
  'eden:footpath': { forms: { wander: {} } },
};

test('names todo: buildings, rooms and places first, then usable things by kind and counter, then alike labels, then things with no use; each line at most 120 bytes', () => {
  const said = todoRows(placed(), KINDS);
  assert.equal(said.ok, true);
  const ids = said.rows.map((r) => r.op.id);
  // 1: the nameless building, its room, the nameless place; 2: nameless usable things, those in a building with rooms
  // first (the benches and cups), by path, then the footpath and the mattress (Freeside has no room); the lamp (no
  // entry) is not listed; 3: the sofas labelled alike in one room; 4: none left (both sofas are 3)
  assert.deepEqual(ids, ['b-3', 'r-3', 'k-1', 'n-1', 'c-1', 'c-2', 'n-2', 'f-1', 'm-1', 'p-1', 'p-2']);
  assert.deepEqual(said.byTier, { 1: 3, 2: 6, 3: 2, 4: 0 });
  for (const { line } of said.rows) assert.ok(Buffer.byteLength(line) <= TODO_BYTES, line);
  const bench = said.rows.find((r) => r.op.id === 'n-1').line;
  // over 120 bytes, its card goes first; the two nearest named things, not the levels it is in: the table 3.6 m to its
  // south-east, the sofa 3.6 m south-west
  assert.equal(bench, 'n-1 bench in Mars / Mimos / South Lounge / bench 9; near coffee table 3.6m se, red sofa 3.6m sw; does sit');
  assert.match(said.rows.find((r) => r.op.id === 'p-1').line, /^p-1 sofa "A soft seat\." in Mars \/ Mimos \/ South Lounge \/ red sofa; near /);
  // an op to fill in: id, kind, where it stands (m), its import name when it has one
  assert.deepEqual(said.rows.find((r) => r.op.id === 'n-2').op, { op: 'about', id: 'n-2', kind: 'eden:bench', at: [0, 0, 3], node: 'lounge-bench-2' });
  assert.deepEqual(said.rows.find((r) => r.op.id === 'n-1').op, { op: 'about', id: 'n-1', kind: 'eden:bench', at: [0, 0, -3] });
  // a sofa named on its own is a thing with no use whose kind has no form: 4
  const one = placed();
  one.get('p-2').name = 'window sofa';
  assert.deepEqual(todoRows(one, KINDS).rows.filter((r) => /^p-/.test(r.op.id)).map((r) => r.op.id), ['p-1', 'p-2']);
  assert.deepEqual(todoRows(one, KINDS).byTier, { 1: 3, 2: 6, 3: 0, 4: 2 });
  one.get('p-1').uses = ['nap'];
  assert.deepEqual(todoRows(one, KINDS).byTier[4], 1);
});

test('names todo --in, --scale and --limit; a long line is cut to 120 bytes', () => {
  const rows = placed();
  assert.deepEqual(todoRows(rows, KINDS, { in: 'South Lounge' }).rows.map((r) => r.op.id), ['n-1', 'c-1', 'c-2', 'n-2', 'p-1', 'p-2']);
  assert.deepEqual(todoRows(rows, KINDS, { in: 'b-2' }).rows.map((r) => r.op.id), ['m-1']);
  assert.deepEqual(todoRows(rows, KINDS, { scale: 'building' }).rows.map((r) => r.op.id), ['b-3']);
  const two = todoRows(rows, KINDS, { limit: 2 });
  assert.deepEqual([two.rows.length, two.of], [2, 11]);
  assert.equal(todoRows(rows, KINDS, { in: 'Nowhere' }).code, 'names.in-unknown');
  assert.equal(todoRows(rows, KINDS, { limit: 1001 }).code, 'names.limit');
  rows.get('r-1').name = 'A Lounge Whose Name Runs On And On Past Any Sensible Length For A Room In A Building';
  rows.get('b-1').name = 'Mimos Tower Of The Long Names';
  for (const { line } of todoRows(rows, KINDS).rows) assert.ok(Buffer.byteLength(line) <= TODO_BYTES, `${Buffer.byteLength(line)}: ${line}`);
});

test('the creator command takes names todo with its flags', () => {
  assert.deepEqual(requestOf(['names', 'todo']).names, { todo: true });
  const r = requestOf(['names', 'todo', '--in', 'Mimos', '--scale', 'thing', '--limit', '50', '--json', '--out', 'todo.json']).names;
  assert.deepEqual({ ...r, out: r.out.endsWith('todo.json') }, { todo: true, in: 'Mimos', scale: 'thing', limit: 50, json: true, out: true });
  assert.throws(() => requestOf(['names', 'todo', '--limit', '1001']), /1 to 1000/);
  assert.throws(() => requestOf(['names', 'todo', '--scale', 'room']), /--scale/);
  assert.throws(() => requestOf(['names', 'todo', '--in']), /names todo/);
});

test('help names prints the page, under 2,500 bytes, from the Soul command and the creator command alike', () => {
  assert.equal(pageOf('names'), 'names');
  const page = pageText('names');
  assert.ok(Buffer.byteLength(page) <= 2500, `${Buffer.byteLength(page)} bytes`);
  const env = { ...process.env, HOME: TEST_HOME, SOULS_COMMAND: 'node ~/souls/soul.mjs', SOULS_HOME: join(here, 'no-home-here') };
  for (const cli of ['../cli/souls.mjs', './souls-god.mjs']) {
    const r = spawnSync(process.execPath, [join(here, cli), 'help', 'names'], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, page, cli);
  }
});
