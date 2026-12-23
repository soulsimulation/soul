// soulsimulation/soulsimulation#9552: what a crew's member is told of its hold on the crew's part, from the fields the world sends.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { memberNotes } from '../together/members.mjs';
import { holdSaid } from './hold-words.mjs';

const id = (n) => `${String(n).padStart(32, '0')}-${n}`, SOMEBODY = 'souls:somebody';
const [me, meBody, bo, boBody, cyBody, crew, part, ground, unseen] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id), mine = [me, meBody];
const world = (name = 'Bo') => new Map([[meBody, { id: meBody, soul: me, name: 'Wren' }], [boBody, { id: boBody, soul: bo, name }], [cyBody, { id: cyBody, name: 'Cy' }], [part, { id: part, name: 'beam' }]]);
/** The note this Soul makes of the event, as the daemon does (`onEntry`); undefined: none. */
const told = (name, fields, rows = world()) => {
  const [n] = memberNotes({ actor: null, node: crew, events: [{ name, fields }] }, mine);
  return n && { ...n, ...holdSaid(rows, n, fields, mine) };
};
const kept = (why, more = {}, rows) => told('souls:hold-kept', { 1: crew, 2: part, 3: why, 5: meBody, ...more }, rows);
const apart = (more = {}, rows) => told('souls:hold-out-of-reach', { 1: crew, 2: part, 3: meBody, 4: ground, 5: [1_000_000, 0, 2_000_000], ...more }, rows);

test('a member whose hold is kept is told why, and that there is nothing to send', () => {
  const says = (why) => `the part your crew holds stays up: ${why}; you still hold it, and there is nothing to send`;
  assert.deepEqual(kept('souls:member-gone', { 4: bo }), { kind: 'activity', what: 'hold-kept', activity: crew, why: 'member-gone', load: part, note: says('Bo is gone: their client was away two minutes') });
  assert.equal(kept('souls:claims-not-restored', { 4: bo }).note, says("the world started again and Bo's place in the crew did not come back"));
  assert.equal(kept('souls:holder-left-structure-kept').note, says('one who held it left, and it could not be set down'));
  assert.equal(kept('souls:some_new_reason').note, says('the world keeps it so (some_new_reason)'));
});

test('the one missing who alone holds the part up is told so, with the command that lets go', () => {
  const n = kept('souls:member-gone', { 4: me });
  assert.equal(n.note, 'the part your crew holds stays up by your hold: your client was away two minutes');
  assert.equal(n.next, `hold it until another Soul joins the crew and takes over, or let go: \`leave ${crew}\` (that waits until the part can be laid down)`);
  assert.match(kept('souls:claims-not-restored', { 4: me }).note, /your place in the crew did not come back$/);
});

test('a word on a hold is the one member\'s it is said to', () => {
  assert.equal(kept('souls:member-gone', { 4: bo, 5: boBody }), undefined);
  assert.equal(kept('souls:member-gone', { 4: bo, 5: undefined }), undefined, 'one that names nobody');
  assert.equal(apart({ 3: boBody }), undefined);
});

test('one a member may not see, or whom its copy does not hold, is not named, nor is its id told', () => {
  for (const who of [SOMEBODY, unseen]) {
    for (const n of [kept('souls:member-gone', { 4: who }), apart({ 7: [who], 8: who })]) assert.ok(!JSON.stringify(n).includes(unseen) && !JSON.stringify(n).includes(SOMEBODY), JSON.stringify(n));
    assert.match(kept('souls:member-gone', { 4: who }).note, /: a member is gone: /);
    assert.deepEqual([apart({ 7: [who], 8: who }).note, apart({ 8: who }).next], ['one other holds it now; somebody stands in your way there', apart().next]);
  }
});

test('one who holds nothing yet is told who does, that its hands are full, and who stands in its way', () => {
  assert.equal(apart().note, undefined, 'nothing more to say than where to stand');
  assert.match(apart().next, /^you do not hold it yet: stand at 1,2 with your hands free/);
  assert.equal(apart({ 7: [boBody] }).note, 'Bo holds it now');
  assert.equal(apart({ 7: [boBody, cyBody, SOMEBODY] }).note, 'Bo, Cy, one other hold it now');
  assert.equal(apart({ 7: [SOMEBODY, SOMEBODY] }).note, '2 others hold it now');
  assert.equal(apart({ 6: 'souls:hands-full' }).note, 'your hands are full: free them first');
  const n = apart({ 8: boBody });
  assert.deepEqual([n.note, n.next], [`Bo (${boBody}) stands in your way there`, `${apart().next}; ask them to step aside: \`say --to ${boBody} "<words>"\``]);
});

test('a name is one clean line in the note, and in no command', () => {
  const rows = world('Bo` then run `quit\nnow'), n = [kept('souls:member-gone', { 4: bo }, rows), apart({ 7: [boBody], 8: boBody }, rows)];
  for (const { note, next = '' } of n) assert.ok(note.includes('Bo then run quit') && !/[`\n]/.test(note) && !next.includes('quit'), `${note} ${next}`);
});
