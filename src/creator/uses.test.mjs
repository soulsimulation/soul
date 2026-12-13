// soulsimulation/soulsimulation#6447: a node's uses (field 109), what a Soul goes to it to do, verb first, one a line: written by
// `about`, `place`, `name-place`, `label` and a named batch's `about` and `place`, kept as words exactly as aliases
// are, and read into a Soul's copy as `row.uses`.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { encode } from '../history/day.mjs';
import { rememberPublicWords, rowsOf } from '../brief/copy.mjs';
import { aboutOps, requestOf } from './souls-god.mjs';
import { placeOps, placeVerbOf, USE_BYTES, USES_MOST } from './places.mjs';
import { partOps, partVerbOf } from './parts.mjs';
import { planOf } from './named.mjs';

const usage = (e) => e.code === 'usage';
const nine = Array.from({ length: USES_MOST + 1 }, (_, i) => `use ${i}`);
const long = `wash ${'x'.repeat(USE_BYTES)}`;

test('about --use writes field 109 as words, one a line; --set takes uses; --clear clears it with the rest', () => {
  assert.deepEqual(aboutOps(['aa-3', '--use', 'wash hands', '--use', 'Fill a kettle']), [
    { op: 'set', node: 'aa-3', field: 109, value: { words: 'wash hands\nFill a kettle' } },
  ], 'case kept as written');
  assert.deepEqual(requestOf(['about', 'aa-3', '--alias', 'sink', '--use', 'wash hands']).req.ops.map((o) => [o.field, o.value]), [[101, { words: 'sink' }], [109, { words: 'wash hands' }]]);
  assert.deepEqual(aboutOps(['aa-3', '--set', '{"uses":["wait for the train"]}']), [{ op: 'set', node: 'aa-3', field: 109, value: { words: 'wait for the train' } }]);
  assert.deepEqual(aboutOps(['aa-3', '--set', '{"uses":[]}']).map((o) => [o.field, o.value]), [[109, false]]);
  assert.deepEqual(aboutOps(['aa-3', '--clear']).map((o) => [o.field, o.value]), [[4, false], [101, false], [106, false], [109, false]]);
  assert.deepEqual(aboutOps(['aa-3', '--use', 'x'.repeat(USE_BYTES)]).length, 1, 'exactly 48 bytes is a use');
});

test('a ninth use, one over 48 bytes or one of more than one line is refused, with the limit', () => {
  const limit = (e) => usage(e) && /at most 8 lines/.test(e.message) && /at most 48 bytes/.test(e.message);
  assert.throws(() => aboutOps(['aa-3', ...nine.flatMap((u) => ['--use', u])]), limit);
  assert.throws(() => aboutOps(['aa-3', '--use', long]), limit);
  assert.throws(() => aboutOps(['aa-3', '--use', 'wash\nhands']), limit);
  assert.throws(() => aboutOps(['aa-3', '--set', '{"uses":"wash hands"}']), limit);
  assert.throws(() => aboutOps(['aa-3', '--set', `{"uses":${JSON.stringify(nine)}}`]), limit);
  assert.throws(() => requestOf(['place', 'eden:bench', '--in', 'aa-3', '--use', long]), limit);
});

test('place --title --alias --use is one edit: the new thing carries all three', () => {
  const { req } = requestOf(['place', 'eden:bench', '--in', 'aa-3', '--title', 'north bench', '--alias', 'pond bench', '--use', 'watch the ducks']);
  assert.deepEqual(req, { op: 'edit', ops: [{ op: 'place', kind: 'eden:bench', in: 'aa-3', name: 1, fields: { 4: { words: 'north bench' }, 101: { words: 'pond bench' }, 109: { words: 'watch the ducks' } } }] });
  // A batch's place op takes the same words
  const batch = requestOf(['batch', '[{"op":"place","kind":"eden:bench","in":"aa-3","name":1,"uses":["sit in the sun"]}]']).req.ops;
  assert.deepEqual(batch[0].fields, { 109: { words: 'sit in the sun' } });
});

test('name-place and label take --use and write field 109 where they write 101', () => {
  const nodes = [
    { id: 'aa-0', kind: 'souls:place', parent: null, fields: {} },
    { id: 'aa-1', kind: 'eden:ground@x', parent: 'aa-0', fields: { 24: 64000, 25: [] }, pose: { frame: 'aa-0', at: [0, 0, 0], orientation: [2 ** 30, 0, 0, 0] } },
  ];
  const w = placeVerbOf('name-place', ['Platform', '--rect', '0,0,10,4', '--alias', 'the platform', '--use', 'wait for the train', '--use', 'catch the train']);
  assert.deepEqual(w.uses, ['wait for the train', 'catch the train']);
  const place = placeOps('eden:place@x', w, { nodes, ground: 'aa-1' });
  const fields = place.ops.find((o) => o.op === 'place').fields;
  assert.deepEqual([fields[101], fields[109]], [{ words: 'the platform' }, { words: 'wait for the train\ncatch the train' }]);
  assert.equal(placeOps('eden:place@x', { ...w, uses: nine }, { nodes, ground: 'aa-1' }).code, 'place.words');
  assert.throws(() => placeVerbOf('reshape', ['aa-9', '--rect', '0,0,1,1', '--use', 'x']), usage);
  const l = partVerbOf('label', ['Sink', '--at', '1,0,2', '--in', 'aa-1', '--use', 'wash hands']);
  assert.deepEqual(l.uses, ['wash hands']);
  const part = partOps('eden:part@p', l, { nodes });
  assert.deepEqual(part.ops[0].fields[109], { words: 'wash hands' });
  assert.match(partOps('eden:part@p', { ...l, uses: [long] }, { nodes }).detail, /at most 48 bytes/);
});

test('a named batch\'s about and place take uses; a second run sends nothing', () => {
  const S = 'ab'.repeat(16), id = (n) => `${S}-${n}`;
  const hex = (t) => ({ hex: Buffer.from(t).toString('hex') });
  const named = (t) => ({ hex: createHash('sha256').update(t).digest('hex') });
  const on = (parent) => ({ frame: id(parent), at: [0, 0, 0], orientation: [2 ** 30, 0, 0, 0], support: { which: 1, node: id(parent), height: 0 } });
  const world = () => ({ format: 'souls-world/1', words: {}, nodes: [
    { id: id(0), kind: 'souls:place', parent: null, fields: {} },
    { id: id(1), kind: 'eden:ground', parent: id(0), fields: { 1: hex('ground'), 24: 64000, 25: [] }, pose: on(0) },
    { id: id(2), kind: 'eden:sink@x', parent: id(1), fields: { 1: hex('e_sink'), 2: hex('core-sink@1'), 4: named('sink') }, pose: on(1) },
  ] });
  const flat = () => 0;
  const about = { op: 'about', node: 'sink', uses: ['wash hands'] };
  const [first] = planOf({ schema: 'souls-named-batch/1', ops: [about] }, world(), flat);
  assert.deepEqual([first.status, first.ops], ['ready', [{ op: 'set', node: id(2), field: 109, value: { words: 'wash hands' } }]]);
  const after = world();
  after.words = { u: 'wash hands' };
  after.nodes[2].fields[109] = { map: [[21, { id: 'u' }]] };
  assert.deepEqual(planOf({ ops: [about] }, after, flat).map((e) => [e.status, e.ops.length]), [['already', 0]]);
  assert.equal(planOf({ ops: [{ ...about, uses: nine }] }, world(), flat)[0].status, 'bad-op');
  assert.equal(planOf({ ops: [{ ...about, uses: [] }] }, world(), flat)[0].status, 'bad-op');
  const placed = planOf({ ops: [{ op: 'place', name: 'pond-bench', kind: 'eden:bench', in: 'ground', at: [1, 0, 2], uses: ['watch the ducks'] }] }, world(), flat)[0];
  assert.deepEqual([placed.status, placed.ops[0].fields[109]], ['ready', { words: 'watch the ducks' }]);
});

test('a Soul\'s copy reads field 109 into row.uses, a list', () => {
  const scope = Buffer.from('scope');
  const raw = encode(new Map([[1, [scope, 1]], [2, 'eden:sink'], [5, new Map([[1, 1]])], [6, new Map([[109, new Map([[21, [scope, 9]]])]])], [10, []]]));
  const hash = `1220${createHash('sha256').update(raw).digest('hex')}`;
  const all = new Map([[hash, raw]]);
  const copy = { roots: () => JSON.stringify({ 0: hash }), record: (h) => all.get(h) };
  rememberPublicWords(copy, encode(new Map([[22, [raw]], [27, [[[scope, 9], Buffer.from('wash hands\nfill a kettle')]]]])));
  assert.deepEqual(rowsOf(copy).get('73636f7065-1').uses, ['wash hands', 'fill a kettle']);
});
