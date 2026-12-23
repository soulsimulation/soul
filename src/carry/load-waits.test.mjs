// soulsimulation/soulsimulation#8109: a leave that waits for its crew's load to come down says what it waits for: as the
// world says it, and in the act's own answer when it ran out of time.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { lineOf } from '../daemon/stream-lines.mjs';
import { lateFor, loadWaitNote, loadWaitOf, loadWaitWords } from './load-waits.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, hex = (s) => Buffer.concat([Buffer.from([0x58, s.length]), Buffer.from(s)]).toString('hex');
const [me, meBody, boBody, hidden, crew, load, ground] = [1, 2, 4, 5, 6, 7, 9].map(id), mine = [me, meBody];
const world = (members = [meBody], under = crew) => new Map([
  [meBody, { id: meBody, name: 'Ada', soul: me, parent: ground }], [boBody, { id: boBody, name: 'Bo', parent: ground }],
  [crew, { id: crew, members: members.map((body) => ({ role: 'front', body, soul: body === meBody ? me : id(3) })) }], [load, { id: load, name: 'beam', parent: under }]]);
/** The world's word as the daemon gets it: its rule as bytes, its bodies as a list (null: `souls:somebody`). */
const cborId = (i) => `8250${'ab'.repeat(16)}0${i.split('-')[1]}`, SOMEBODY = `6e${Buffer.from('souls:somebody').toString('hex')}`;
const list = (bodies) => `8${bodies.length}${bodies.map((b) => (b ? cborId(b) : SOMEBODY)).join('')}`;
const said = (rule, bodies, more = {}) => loadWaitOf({ name: 'souls:set-down-waiting', fields: { 1: crew, 2: load, 3: hex(rule), 4: 'souls:partner-left', 5: list(bodies), ...more } });
const late = (w, rows = world(), last = { answer: 'refused', reason: 'act.timed-out' }) => lateFor({ target: crew, answers: [{ answer: 'accepted' }, last] }, new Map(w ? [[crew, w]] : []), rows, mine);
const again = `\`carry leave ${crew}\``;

test('somebody stands under the load: named with how to ask them, and only when this Soul\'s copy holds them', () => {
  const w = said('edit.would-bury', [boBody]);
  assert.deepEqual(w, { activity: crew, load, rule: 'edit.would-bury', bodies: [boBody] });
  assert.deepEqual(loadWaitWords(world(), w), { why: `Bo (${boBody}) stands where the load would come down`, next: `ask Bo to step aside: \`say --to ${boBody} "<words>"\`, then let go: ${again}` });
  assert.equal(late(w), `the load could not come down in time: Bo (${boBody}) stands where the load would come down. You are still in the crew; next: ask Bo to step aside: \`say --to ${boBody} "<words>"\`, then let go: ${again}`);
  const unseen = loadWaitWords(world(), said('edit.would-bury', [hidden]));
  assert.deepEqual(unseen, { why: 'somebody stands where the load would come down', next: `it comes down once they have moved on: let go again: ${again}` });
  // kept from a member, so the world itself says `souls:somebody`
  assert.deepEqual(said('edit.would-bury', [null]).bodies, [null]);
  assert.deepEqual(loadWaitWords(world(), said('edit.would-bury', [null])), unseen);
  const both = loadWaitWords(world(), said('edit.would-bury', [boBody, hidden]));
  assert.match(both.why, /^Bo \(\S+\) and somebody else stand where/);
  assert.ok(!JSON.stringify([unseen, both]).includes(hidden), 'no id of a body the copy does not hold');
});

test('the load would shut somebody in: said as that', () => {
  assert.equal(loadWaitWords(world(), said('edit.would-cut-off', [boBody])).why, `where the load would come down, it would shut Bo (${boBody}) in`);
});

test('no clear ground, or the world\'s own rule: said with what the crew can still do', () => {
  const w = said('carry.no-clear-ground', []);
  assert.deepEqual(loadWaitWords(world(), w), { why: 'no ground under the load or beside it is clear', next: `let go again: ${again}` });
  assert.equal(loadWaitWords(world([meBody, boBody]), w).next, `carry it on together to open ground: \`carry to ${crew} <x>,<z>\`, or let go again: ${again}`);
  assert.equal(loadWaitWords(world(), said('carry.unbalanced', [])).why, 'the load may not rest here (carry.unbalanced)');
  assert.match(loadWaitWords(world(), said('carry.no-clear-ground', [boBody])).why, /^Bo .* stands where the load would come down, and no ground beside it is clear$/);
});

test('a member is told once the world says it, as a line with its step', () => {
  const note = loadWaitNote(world(), said('edit.would-bury', [boBody])), line = lineOf(note, {});
  assert.equal(line.kind, 'member');
  assert.equal(line.what, 'load-waits');
  assert.match(line.note, /^the load stays up, and whoever holds it last cannot let go yet: Bo /);
  assert.match(line.try, /^ask Bo to step aside: /);
});

test('nothing is said of a load that goes down beside, one that is down, another crew\'s, or any other refusal', () => {
  assert.equal(said('edit.would-bury', [boBody], { 7: [500, 0] }), null, 'it goes down beside');
  assert.equal(loadWaitOf({ name: 'souls:carry-set-down', fields: { 1: crew } }), null);
  const w = said('edit.would-bury', [boBody]);
  assert.equal(late(w, world([meBody], ground)), null, 'the load is down');
  assert.equal(late(w, world([boBody])), null, 'not in the crew');
  assert.equal(late(null), null);
  assert.equal(late(w, world(), { answer: 'refused', reason: 'not-joined' }), null);
  assert.equal(late(w, world(), { answer: 'receipt' }), null);
});
