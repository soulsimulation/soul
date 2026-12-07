// The names runner's scoring and counts (souls#6445). The runner itself needs a built engine and a served world; this
// checks only what it counts, and that the set is whole: forty queries a world, ten a group, each with its answers.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { counts, GROUPS, judge, nameOf, score, SET } from './run.mjs';

test('right is the first row: by id, or by kind where any of a kind will do', () => {
  const q = { accept: [{ id: 'w-1', name: 'Bench' }], acceptKinds: ['eden:sink'] };
  assert.deepEqual(judge(q, [{ id: 'w-1', kind: 'eden:bench' }]), { right: true, rank: 1 });
  assert.deepEqual(judge(q, [{ id: 'w-2', kind: 'eden:bench' }, { id: 'w-1', kind: 'eden:bench' }]), { right: false, rank: 2 });
  assert.deepEqual(judge(q, [{ id: 'w-3', kind: 'eden:sink@2' }]), { right: true, rank: 1 });
  assert.deepEqual(judge(q, []), { right: false, rank: null });
  assert.deepEqual(judge({ accept: 'none' }, []), { right: true, rank: 0 });
});

test('a name is a title, a template slug, or its kind and counter', () => {
  assert.equal(nameOf({ id: 's-7', kind: 'eden:bench', name: 'bench 7' }), 'counter');
  assert.equal(nameOf({ id: 's-7', kind: 'eden:mars_tier_4@1', name: 'mars_tier_4 7' }), 'counter');
  assert.equal(nameOf({ id: 's-8', kind: 'eden:fridge', name: 'kitchen-fridge' }), 'slug');
  assert.equal(nameOf({ id: 's-9', kind: 'eden:hall', name: 'Eden Café' }), 'title');
});

test('counts: scales, unnamed buildings, names shared in one place, bytes of words', () => {
  const up = [{ id: 'r-1' }];
  const c = counts([
    { id: 'w-1', kind: 'eden:hall', scale: 'building', name: 'Eden Library', aliases: ['library'], what: 'Books.' },
    { id: 'w-2', kind: 'eden:hall', scale: 'building', name: 'int-clinic' },
    { id: 'w-3', kind: 'eden:room', scale: 'place', name: 'Reading' },
    { id: 'w-4', kind: 'eden:bookcase', scale: 'thing', name: 'shelf-1', up },
    { id: 'w-5', kind: 'eden:bookcase', scale: 'thing', name: 'shelf-2', up },
    { id: 'w-6', kind: 'eden:lamp', scale: 'thing', name: 'lamp 6', up },
    { id: 'w-7', kind: 'eden:floor' },
  ]);
  assert.deepEqual(c.byScale.building, { rows: 2, title: 1, slug: 1, counter: 0 });
  assert.deepEqual(c.byScale.thing, { rows: 3, title: 0, slug: 2, counter: 1 });
  assert.equal(c.unnamedBuildings, 1);
  assert.deepEqual(c.shared, { groups: 1, rows: 2 });
  assert.deepEqual(c.bytes, { titles: 19, aliases: 8, descriptions: 6, uses: 0, total: 33 });
});

test('score: hits per group and the times', () => {
  const r = (group, right, ms) => ({ q: { group }, outcome: { right }, ms });
  const s = score([r('name', true, 1), r('use', false, 3), r('place', true, 2)]);
  assert.equal(s.hits, 2);
  assert.deepEqual(s.group.use, { hits: 0, of: 1 });
  assert.deepEqual(s.ms, { median: 2, p95: 3 });
});

test('the set: forty queries a world, ten a group, each with what is right', () => {
  for (const world of Object.keys(SET.worlds)) {
    const qs = SET.queries.filter((q) => q.world === world);
    assert.equal(qs.length, 40, world);
    for (const g of GROUPS) assert.equal(qs.filter((q) => q.group === g).length, 10, `${world} ${g}`);
    for (const q of qs) {
      assert.ok(q.accept === 'none' || q.accept.length + (q.acceptKinds?.length ?? 0) > 0, q.id);
      assert.ok(q.accept === 'none' || q.accept.length <= 5, q.id);
    }
  }
  assert.equal(new Set(SET.queries.map((q) => q.id)).size, SET.queries.length);
});
