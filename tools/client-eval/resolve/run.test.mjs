// souls#7175: the resolve set's file and its scoring, with no world.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { SET, judge, measures } from './run.mjs';

test('the set: at least 50 Eden phrases over things, parts, contents, places, uses, people, ambiguous and none', () => {
  assert.ok(SET.phrases.length >= 50, `${SET.phrases.length} phrases`);
  const classes = new Set(SET.phrases.map((p) => p.class));
  for (const c of ['contents', 'thing', 'part', 'place', 'use', 'ambiguous', 'none', 'soul']) assert.ok(classes.has(c), c);
  assert.equal(new Set(SET.phrases.map((p) => p.id)).size, SET.phrases.length, 'ids are unique');
  assert.equal(new Set(SET.phrases.map((p) => p.q)).size, SET.phrases.length, 'words are unique');
  for (const p of SET.phrases) {
    assert.ok(['one', 'several', 'none'].includes(p.expect), p.id);
    assert.equal(p.expect === 'none', p.accept.length === 0, `${p.id}: none has no answer, the rest have one`);
    for (const a of p.accept) assert.ok(a.soul || a.activity || a.id?.startsWith(`${SET.world.scope}-`), `${p.id}: ${JSON.stringify(a)}`);
  }
});

test('scored: right in one call, right at one, right in three, several wanted, none', () => {
  const one = { expect: 'one', accept: [{ id: 'a' }, { id: 'b' }] };
  assert.deepEqual(judge(one, ['a', 'x']), { one: true, top1: true, top3: true });
  assert.deepEqual(judge(one, ['a', 'x'], null), { one: false, top1: true, top3: true }, 'its first command refused (tied, a word dropped)');
  assert.deepEqual(judge(one, ['x', 'y', 'b']), { one: false, top1: false, top3: true });
  assert.deepEqual(judge(one, []), { one: false, top1: false, top3: false });
  const several = { expect: 'several', want: 2, accept: [{ id: 'a' }, { id: 'b' }] };
  assert.deepEqual(judge(several, ['a', 'x', 'y']), { one: true, top1: true, top3: false });
  assert.deepEqual(judge({ expect: 'none', accept: [] }, []), { one: true, top1: true, top3: true });
  const m = measures([{ outcome: { one: true, top1: true, top3: true }, ms: 4, calls: 2 }, { outcome: { one: false, top1: false, top3: true }, ms: 8, calls: 1 }]);
  assert.deepEqual(m, { n: 2, one: 1, top1: 1, top3: 2, medianMs: 6, calls: 1.5 });
});
