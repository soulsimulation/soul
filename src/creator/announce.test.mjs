// souls#6475: a god announces a thing. `place ... --announce '<words>'` (and batch's) appends a notice, a calendar
// entry at the placed thing, to the same batch; `announce <id> '<words>'` puts one at a thing already there. On small
// fixtures: the words as souls-god reads them, and the batch each makes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENTRY, announceAt, requestOf, withAnnounce } from './souls-god.mjs';

const refusal = (f) => { try { f(); } catch (e) { return e; } assert.fail('not refused'); };
const NOW = 7_000_000_000, HOUR = 3_600_000_000;
const notice = (into, at, words, end = NOW + HOUR) => ({ op: 'place', name: 2, kind: ENTRY.kind, in: into, at, fields: { [ENTRY.start]: NOW, [ENTRY.end]: end, [ENTRY.words]: { words } } });
/** #8543: the notice's place link to the thing, under the name after the notice's. */
const tie = (notice, thing) => ({ op: 'link', name: notice + 1, type: 'eden:place', ends: [notice, thing], owner: 0, bare: true });

test('place --announce: one batch of two places, the notice in the thing\'s parent at its spot, from now for an hour', () => {
  const asked = requestOf(['place', 'eden:dance_floor', '--in', 'aa-1', '--at', '12,0,-4', '--announce', 'Dancing here tonight']);
  assert.deepEqual(asked.announce, { words: 'Dancing here tonight', minutes: 60 });
  assert.deepEqual(asked.req.ops, [{ op: 'place', kind: 'eden:dance_floor', in: 'aa-1', name: 1, at: [12000, 0, -4000] }], 'the flag is not the place\'s');
  assert.deepEqual(withAnnounce(asked.req.ops, { ...asked.announce, start: NOW }), [asked.req.ops[0], notice('aa-1', [12000, 0, -4000], 'Dancing here tonight'), tie(2, 1)]);
  const longer = requestOf(['place', 'eden:dance_floor', '--in', 'aa-1', '--at', '1,0,1', '--announce', 'Tea', '--for', '90']);
  assert.equal(withAnnounce(longer.req.ops, { ...longer.announce, start: NOW })[1].fields[ENTRY.end], NOW + 90 * 60_000_000);
  // check place ... --announce checks the same two
  assert.deepEqual(requestOf(['check', 'place', 'eden:bench', '--in', 'aa-1', '--at', '1,0,1', '--announce', 'Sit']).announce, { words: 'Sit', minutes: 60 });
});

test('batch --announce: the notice at the batch\'s first placed thing, under the next free name; a row\'s is at its first', () => {
  const asked = requestOf(['batch', '[{"op":"place","name":1,"kind":"eden:stage","in":"aa-1","at":[2,0,3]},{"op":"place","name":4,"kind":"eden:bench","in":"aa-1","at":[5,0,3]}]', '--announce', 'A play at dusk']);
  const ops = withAnnounce(asked.req.ops, { ...asked.announce, start: NOW });
  assert.equal(ops.length, 4);
  assert.deepEqual(ops[2], { ...notice('aa-1', [2000, 0, 3000], 'A play at dusk'), name: 5 });
  assert.deepEqual(ops[3], tie(5, 1), 'tied to the first placed thing');
  const row = requestOf(['place', 'eden:bench', '--in', 'aa-1', '--at', '0,0,0', '--row', '3', '--gap', '2', '--announce', 'Benches']);
  assert.deepEqual(withAnnounce(row.req.ops, { ...row.announce, start: NOW }).filter((o) => o.op === 'place').at(-1).at, [-2000, 0, 0]);
});

test('--announce is refused without words, with --for alone, with no place, and with no spot', () => {
  assert.equal(refusal(() => requestOf(['place', 'eden:bench', '--in', 'aa-1', '--at', '1,0,1', '--announce', ' '])).code, 'usage');
  assert.equal(refusal(() => requestOf(['place', 'eden:bench', '--in', 'aa-1', '--at', '1,0,1', '--for', '30'])).code, 'usage');
  assert.equal(refusal(() => requestOf(['place', 'eden:bench', '--in', 'aa-1', '--at', '1,0,1', '--announce', 'x', '--for', '0'])).code, 'usage');
  assert.equal(refusal(() => withAnnounce([{ op: 'set', node: 'aa-2', field: 28, value: 1 }], { words: 'x', minutes: 60, start: NOW })).code, 'usage');
  const e = refusal(() => withAnnounce([{ op: 'place', name: 1, kind: 'eden:cup', in: 'aa-2', slot: 1 }], { words: 'x', minutes: 60, start: NOW }));
  assert.equal(e.code, 'usage');
  assert.match(e.message, /--at/);
});

test('announce <id>: the notice in the thing\'s parent at its spot; a thing held in a slot gives its holder\'s', () => {
  assert.deepEqual(requestOf(['announce', 'aa-3', 'Dancing here tonight', '--for', '30']).announce, { node: 'aa-3', words: 'Dancing here tonight', minutes: 30 });
  assert.equal(refusal(() => requestOf(['announce', 'aa-3'])).code, 'usage');
  assert.equal(refusal(() => requestOf(['announce', 'aa-3', 'a', 'b'])).code, 'usage');
  const nodes = [
    { id: 'aa-0', kind: 'souls:place', parent: null },
    { id: 'aa-1', kind: 'eden:ground', parent: 'aa-0', at: [0, 0, 0] },
    { id: 'aa-3', kind: 'eden:dance_floor', parent: 'aa-1', at: [12000, 0, -4000] },
    { id: 'aa-4', kind: 'eden:table', parent: 'aa-1', at: [3000, 0, 3000] },
    { id: 'aa-5', kind: 'eden:cup', parent: 'aa-4' },
  ];
  assert.deepEqual(announceAt('aa-3', nodes), { into: 'aa-1', at: [12000, 0, -4000] });
  assert.deepEqual(announceAt('aa-5', nodes), { into: 'aa-1', at: [3000, 0, 3000] });
  assert.equal(refusal(() => announceAt('zz-9', nodes)).code, 'edit.node-missing');
  assert.equal(refusal(() => announceAt('aa-0', nodes)).code, 'announce.no-spot');
});
