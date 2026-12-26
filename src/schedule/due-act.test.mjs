// A rule's act that is due while the Soul sits: up first, then the act; one that does not happen is told (`./due-act.mjs`).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { RISE_MOST_MS, TOLD_AGAIN_MS, dueActs, tellAgain } from './due-act.mjs';

const WALK = [{ verb: 'eden:walk' }], RISE = [{ verb: 'eden:rise' }];
/** A Soul that `sits` (the copy says so unless `unseen`), and what was sent, told and noted. */
function soul({ sits = false, unseen = false, marks = {} } = {}) {
  const s = { sits, marks, sequence: 10, sent: [], told: [], worked: [], replacedBy: 0, saves: 0, now: 5 };
  s.acts = dueActs({
    now: () => s.now, marks: () => s.marks, next: () => s.sequence + 1,
    send: (acts) => { if (s.fails) throw Object.assign(new Error(s.fails), { code: s.fails }); s.sequence++; s.sent.push(acts[0].verb); return { sequence: s.sequence }; },
    seated: () => (s.sits && !unseen ? RISE : null), rise: async () => (s.sits ? RISE : null),
    achieved: (a, reason) => a === 1 || reason === 'completed', replaced: (n) => s.replacedBy > n,
    went: () => {}, tell: (key, e, reason, detail) => s.told.push([key, e?.id ?? null, reason, detail]), worked: (key) => s.worked.push(key), save: () => { s.saves++; }, log: () => {},
  });
  s.due = (key = 'k') => s.acts.start({ key, id: `rule ${key}` }, { keep: WALK, listed: WALK, late: 0, at: 5 });
  s.answers = async (sequence, answer, reason, detail) => { s.acts.answered({ sequence, answer, reason, detail }); await new Promise((ok) => setImmediate(ok)); };
  return s;
}

test('standing: the act goes at once, and one that is done calls nobody', async () => {
  const s = soul();
  s.due();
  assert.deepEqual([s.sent, s.marks.k], [['eden:walk'], { at: 5, late: 0, sequence: 11 }]);
  await s.answers(11, 3);
  await s.answers(11, 4, 'completed');
  assert.deepEqual([s.told, s.worked, s.sent.length, s.marks.k.over], [[], ['k'], 1, 'done']);
});

test('sitting: it gets up, and the act goes once it stands; two acts due at once wait for one rise', async () => {
  const s = soul({ sits: true });
  s.due('a'); s.due('b');
  assert.deepEqual([s.sent, s.marks.a, s.marks.b], [['eden:rise'], { at: 5, late: 0, rising: 11 }, { at: 5, late: 0, rising: 11 }]);
  await s.answers(11, 3);
  assert.equal(s.sent.length, 1, 'getting up is under way');
  await s.answers(11, 4, 'completed');
  assert.deepEqual([s.sent, s.marks.a.sequence, s.marks.b.sequence, s.marks.a.rising], [['eden:rise', 'eden:walk', 'eden:walk'], 12, 13, undefined]);
  assert.deepEqual(s.told, []);
});

test('sitting, and the copy does not say so yet: the world refuses it as held, it gets up and goes once more, and no more than that', async () => {
  const s = soul({ sits: true, unseen: true });
  s.due();
  await s.answers(11, 2, 'resource-held');
  await s.answers(12, 4, 'completed');
  assert.deepEqual([s.sent, s.told], [['eden:walk', 'eden:rise', 'eden:walk'], []]);
  await s.answers(13, 2, 'resource-held', 'the body is held');
  assert.deepEqual([s.sent.length, s.told, s.marks.k.refused], [3, [['k', 'rule k', 'resource-held', 'the body is held']], 'resource-held']);
});

test('what does not happen is told once: refused by the world, a rise refused, one that could not be sent, held though it stands', async () => {
  const refused = soul();
  refused.due();
  await refused.answers(11, 2, 'no-way', 'there is no way there');
  await refused.answers(11, 2, 'no-way', 'there is no way there');
  assert.deepEqual(refused.told, [['k', 'rule k', 'no-way', 'there is no way there']]);
  const stuck = soul({ sits: true });
  stuck.due();
  await stuck.answers(11, 2, 'moving', 'the car moves');
  assert.deepEqual([stuck.told, stuck.sent], [[['k', 'rule k', 'moving', 'it could not get up first: the car moves']], ['eden:rise']]);
  assert.equal(stuck.marks.k.rising, undefined);
  const wrong = soul();
  wrong.fails = 'act-needs-an-id';
  wrong.due();
  assert.deepEqual([wrong.told, wrong.marks.k], [[['k', 'rule k', 'act-needs-an-id', undefined]], { at: 5, failed: 'act-needs-an-id' }]);
  const held = soul();
  held.due();
  await held.answers(11, 2, 'resource-held');
  assert.deepEqual([held.told.length, held.sent.length], [1, 1]);
});

test('a later move of its own that took its place calls nobody', async () => {
  const s = soul();
  s.due();
  s.replacedBy = 12;
  await s.answers(11, 4, 'replaced');
  assert.deepEqual([s.told, s.marks.k.refused], [[], undefined]);
});

test('started again: one that had only got up is due again; one sent is still told if the world refuses it', async () => {
  const s = soul({ marks: { up: { at: 1, late: 0, rising: 4 }, sent: { at: 1, late: 0, sequence: 5 }, done: { at: 1, missed: true } } });
  s.acts.resume();
  assert.deepEqual([Object.keys(s.marks), s.saves], [['sent', 'done'], 1]);
  await s.answers(5, 2, 'resource-held', 'the body is held');
  assert.deepEqual([s.told, s.sent], [[['sent', null, 'resource-held', 'the body is held']], []]);
});

test('a rise nobody answers is given up: its acts are told, and the next act gets up anew', async () => {
  const s = soul({ sits: true });
  s.due('a'); s.due('b');
  s.now += RISE_MOST_MS - 1;
  s.acts.tick();
  assert.deepEqual(s.told, [], 'it may still be answered');
  s.now += 1;
  s.acts.tick(); s.acts.tick();
  assert.deepEqual(s.told.map(([key, , reason]) => [key, reason]), [['a', 'rise-unanswered'], ['b', 'rise-unanswered']]);
  assert.deepEqual([s.marks.a.rising, s.marks.a.refused], [undefined, 'rise-unanswered']);
  s.due('c');
  assert.deepEqual([s.sent, s.marks.c.rising], [['eden:rise', 'eden:rise'], 12]);
  await s.answers(11, 4, 'completed');
  assert.equal(s.sent.length, 2, 'the late answer of the first moves nothing');
  await s.answers(12, 4, 'completed');
  assert.deepEqual([s.sent.at(-1), s.told.length], ['eden:walk', 2]);
});

test('a rule that repeats calls its agent once, then at most once a day and only if something changed', () => {
  const was = { reason: 'slot-taken', at: 0, setAt: 'x' }, ask = (o, w = was) => tellAgain(w, { reason: 'slot-taken', setAt: 'x', now: 1, ...o });
  assert.equal(ask({}, null), true);
  assert.deepEqual([ask({}), ask({ reason: 'no-way' }), ask({}, { ...was, worked: true })], [false, false, false], 'the same day');
  assert.deepEqual([ask({ now: TOLD_AGAIN_MS }), ask({ now: TOLD_AGAIN_MS, reason: 'no-way' }), ask({ now: TOLD_AGAIN_MS }, { ...was, worked: true })], [false, true, true]);
  assert.equal(ask({ setAt: 'y' }), true, 'another rule that has the old one\'s id');
});
