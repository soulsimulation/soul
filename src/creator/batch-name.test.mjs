// souls#8066: a batch whose place `name` is a word (the thing's name, as an agent new to batches writes it) is taken:
// the word is the place's title and it gets a number; a refusal over a place's name says what to write instead.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FIX, opsOf, withFix } from './souls-god.mjs';

const batch = (ops) => opsOf('batch', [JSON.stringify(ops)]);

test('a word as a place\'s name is its title and the place gets a number', () => {
  assert.deepEqual(batch([{ op: 'place', name: 'bench', kind: 'eden:bench', in: 'aa-0', at: [1, 0, 2] }]),
    [{ op: 'place', name: 1, kind: 'eden:bench', in: 'aa-0', at: [1000, 0, 2000], fields: { 4: { words: 'bench' } } }]);
});

test('a later op naming the word names that place; numbers already chosen are kept', () => {
  const ops = batch([
    { op: 'place', name: 1, kind: 'room', in: 'aa-0' },
    { op: 'place', name: 'table', kind: 'k', in: 1, title: 'long table' },
    { op: 'place', name: 'lamp', kind: 'l', in: 'table', joins: ['table', 'aa-9'] },
    { op: 'set', node: 'lamp', field: 3, value: 7 },
  ]);
  assert.deepEqual(ops.map((o) => [o.name, o.in, o.node, o.joins]), [[1, 'aa-0', undefined, undefined], [2, 1, undefined, undefined], [3, 2, undefined, [2, 'aa-9']], [undefined, undefined, 3, undefined]]);
  assert.deepEqual(ops[1].fields, { 4: { words: 'long table' } }, 'its own title wins over the word');
  assert.deepEqual(ops[2].fields, { 4: { words: 'lamp' } });
});

test('a place with no name, or a number in a string, gets a number', () => {
  assert.deepEqual(batch([{ op: 'place', kind: 'k', in: 'aa-0' }, { op: 'place', name: '1', kind: 'k', in: 'aa-0' }]).map((o) => o.name), [2, 1]);
  assert.deepEqual(batch([{ op: 'remove', node: 'aa-1' }]), [{ op: 'remove', node: 'aa-1' }], 'a batch without places is as written');
});

test('a refusal over a place\'s name says what name is and gives a batch that works', () => {
  const out = withFix({ ok: false, code: 'edit.batch', detail: 'a place\'s name is an integer' });
  assert.equal(out.fix, FIX['edit.batch-name']);
  assert.match(out.fix, /number you choose/);
  assert.match(out.fix, /"title"/);
  const shown = JSON.parse(out.fix.match(/god batch '(.*)'/)[1]);
  assert.deepEqual(batch(shown)[0].name, 1);
  assert.equal(withFix({ ok: false, code: 'edit.batch', detail: 'a field\'s plain string is a name' }).fix, FIX['edit.batch'], 'other batch refusals keep their fix');
});

test('the operations the help page shows are ones a batch takes as written', () => {
  const page = readFileSync(new URL('../../skills/creator/batches.md', import.meta.url), 'utf8');
  const shown = page.split('\n').filter((l) => /^\{"op"/.test(l)).map((l) => JSON.parse(l));
  assert.deepEqual(shown.map((o) => o.op), ['place', 'move', 'set', 'remove']);
  const [op] = batch(shown);
  assert.equal(op.name, 1, 'a number for its name');
  assert.match(page, /"title": "<words>"/);
  assert.ok(Buffer.byteLength(page) < 2500, 'help pages stay under 2,500 bytes');
});

test('soulsimulation#11027: too many operations: what the world says of its houses is kept, and the hint adds what a house counts', () => {
  const detail = 'eden:cottage brings 18 parts (floors, rooms, doors and their ways), which takes this batch over 1024 with its parts: its first 53 operations fit in one';
  const out = withFix({ ok: false, code: 'edit.too-many-operations', op: 53, detail });
  assert.equal(out.detail, detail);
  assert.match(out.fix, /at most 256 operations in one, and fewer when they place houses/);
  assert.match(out.fix, /if the world says how many fit, send that many first/);
});

test('a thing refused by one slot is answered about its slots, by a whole kind about kinds (soulsimulation/soulsimulation#11484)', () => {
  const no = (detail) => withFix({ ok: false, code: 'edit.child-not-admitted', detail }).fix;
  assert.equal(no('yuya:hot_pool (name 1) does not admit yuya:steam (name 2) (slot Some(7))'), FIX['edit.child-not-admitted-slot']);
  assert.equal(no('yuya:hot_pool (a-3) slot 7 does not admit yuya:steam (a-9)'), FIX['edit.child-not-admitted-slot'], 'as the tree says it');
  assert.match(FIX['edit.child-not-admitted-slot'], /describe <id [^>]*> lists its slots by number.*no --slot takes the first free one/, 'by its id: a kind\'s card gives them by name');
  assert.equal(no('eden:room (1) does not admit eden:hill (name 1) (slot None)'), FIX['edit.child-not-admitted']);
});
