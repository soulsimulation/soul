// soulsimulation/soulsimulation#8109: a leave that waits for its crew's load to come down says what it waits for: as the
// world says it, and in the act's own answer when it ran out of time.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { lineOf } from '../daemon/stream-lines.mjs';
import { inLoadsWay, lateFor, loadWaitNote, loadWaitOf, loadWaitWords, standsOf, stillInLoadsWay, WAIT_FRESH_MS } from './load-waits.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, hex = (s) => Buffer.concat([Buffer.from([0x58, s.length]), Buffer.from(s)]).toString('hex');
const [me, meBody, boBody, hidden, crew, load, ground] = [1, 2, 4, 5, 6, 7, 9].map(id), mine = [me, meBody];
const world = (members = [meBody], under = crew) => new Map([
  [meBody, { id: meBody, name: 'Ada', soul: me, parent: ground }], [boBody, { id: boBody, name: 'Bo', parent: ground }],
  [crew, { id: crew, members: members.map((body) => ({ role: 'front', body, soul: body === meBody ? me : id(3) })) }], [load, { id: load, name: 'beam', parent: under }]]);
/** The world's word as the daemon gets it: its rule as bytes, its bodies as a list (null: `souls:somebody`). */
const cborId = (i) => `8250${'ab'.repeat(16)}0${i.split('-')[1]}`, SOMEBODY = `6e${Buffer.from('souls:somebody').toString('hex')}`;
const list = (bodies) => `8${bodies.length}${bodies.map((b) => (b ? cborId(b) : SOMEBODY)).join('')}`;
const said = (rule, bodies, more = {}) => loadWaitOf({ name: 'souls:set-down-waiting', fields: { 1: crew, 2: load, 3: hex(rule), 4: 'souls:partner-left', 5: list(bodies), ...more } });
/** Where they stand, mm: the crew's Soul, Bo; and an act's late answer, `ago` ms after the world said wait `w` with all where `then` has them. */
const at = (own = [0, 0], bo = [1000, 0]) => new Map([[meBody, { at: [own[0], 0, own[1]] }], [boBody, { at: [bo[0], 0, bo[1]] }]]);
const late = (w, rows = world(), { last = { answer: 'refused', reason: 'act.timed-out' }, verbs = ['activity:leave'], ago = 1000, now = at() } = {}) => lateFor({ target: crew, verbs, answers: [{ answer: 'accepted' }, last] },
  new Map(w ? [[crew, { ...w, at: 5000 - ago, stands: standsOf(world(), at(), w, mine) }]] : []), rows, mine, () => now, 5000);
const again = `\`carry leave ${crew}\``;

test('somebody stands under the load: named with how to ask them, and only when this Soul\'s copy holds them', () => {
  const w = said('edit.would-bury', [boBody]);
  assert.deepEqual(w, { activity: crew, load, rule: 'edit.would-bury', bodies: [boBody] });
  assert.deepEqual(loadWaitWords(world(), w), { why: `Bo (${boBody}) stands where the load would come down`, next: `ask them to step aside: \`say --to ${boBody} "<words>"\`; then let go: ${again}` });
  assert.equal(late(w), `the load could not come down in time: Bo (${boBody}) stands where the load would come down. You are still in the crew; next: ask them to step aside: \`say --to ${boBody} "<words>"\`; then let go: ${again}`);
  const unseen = loadWaitWords(world(), said('edit.would-bury', [hidden]));
  assert.deepEqual(unseen, { why: 'somebody stands where the load would come down', next: `it comes down once they have moved on: let go again: ${again}` });
  // kept from a member, so the world itself says `souls:somebody`
  assert.deepEqual(said('edit.would-bury', [null]).bodies, [null]);
  assert.deepEqual(loadWaitWords(world(), said('edit.would-bury', [null])), unseen);
  assert.deepEqual(loadWaitWords(world(), said('edit.would-bury', [])), unseen, 'the rule with nobody named');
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
  assert.match(line.try, /^ask them to step aside: /);
});

test('soulsimulation#10083: one who let go and stands in the way is told once, with a walk that takes it clear', () => {
  // Ada has let go: Bo alone is in the crew, and the world names Ada's body
  const rows = world([boBody]), w = said('carry.no-clear-ground', [meBody]), told = new Map();
  const places = new Map([[meBody, [3_000_000, 0, 4_000_000]], [load, [3_000_000, 900_000, 2_700_000]]]), at = (x) => places.get(x) ?? null;
  const note = inLoadsWay(rows, at, w, mine, told), line = lineOf(note, {});
  assert.deepEqual([line.kind, line.what, line.activity], ['member', 'in-loads-way', crew]);
  assert.equal(line.note, `you stand where beam (${load}) has to come down: whoever holds it last cannot let go until you have moved`);
  assert.equal(line.try, 'step clear of it: `walk 3,6`', 'straight away from the load, 2 m on');
  assert.equal(inLoadsWay(rows, at, w, mine, told), null, 'said once while it stands there');
  assert.ok(stillInLoadsWay(rows, at, told.get(crew)));
  places.set(meBody, [3_000_000, 0, 4_600_000]);
  assert.ok(stillInLoadsWay(rows, at, told.get(crew)), 'half a metre on: the line stays, as the world says it once');
  assert.equal(inLoadsWay(rows, at, w, mine, told), null);
  places.set(meBody, [3_000_000, 0, 5_950_000]);
  assert.ok(!stillInLoadsWay(rows, at, told.get(crew)), 'as far as it was told to go: the line is taken back');
  assert.equal(inLoadsWay(rows, at, w, mine, told).next, 'step clear of it: `walk 3,8`', 'named there again: told anew');
  assert.ok(!stillInLoadsWay(world([boBody], ground), at, told.get(crew)), 'the load is down');
  // a load the copy has nowhere near, or a body with no place: no walk is made up
  places.set(load, [90_000_000, 0, 0]);
  assert.equal(inLoadsWay(rows, at, w, mine, new Map()).next, 'step clear of it');
  assert.equal(inLoadsWay(rows, () => null, w, mine, new Map()).next, 'step clear of it');
  assert.match(inLoadsWay(rows, at, said('edit.would-cut-off', [meBody]), mine, new Map()).note, /^you would be shut in where beam /);
});

test('soulsimulation#10083: a member, one not named, and one whose load is down are told nothing of the kind', () => {
  const at = () => [0, 0, 0], none = (rows, bodies) => assert.equal(inLoadsWay(rows, at, said('edit.would-bury', bodies), mine, new Map()), null);
  none(world([meBody]), [meBody]);
  none(world([boBody]), [hidden]);
  none(world([boBody]), [null]);
  none(world([boBody], ground), [meBody]);
});

test('nothing is said of a load that goes down beside, one that is down, another crew\'s, or any other refusal', () => {
  assert.equal(said('edit.would-bury', [boBody], { 2: null }), null, 'it names no load');
  assert.equal(said('edit.would-bury', [boBody], { 7: [500, 0] }), null, 'it goes down beside');
  assert.equal(loadWaitOf({ name: 'souls:carry-set-down', fields: { 1: crew } }), null);
  const w = said('edit.would-bury', [boBody]);
  assert.equal(late(w, world([meBody], ground)), null, 'the load is down');
  assert.equal(late(w, world([boBody])), null, 'not in the crew');
  assert.equal(late(null), null);
  assert.equal(late(w, world(), { last: { answer: 'refused', reason: 'not-joined' } }), null);
  assert.equal(late(w, world(), { last: { answer: 'receipt' } }), null);
});

test('a wait is why only while it lasts: never a later time-out of something else', () => {
  const w = said('edit.would-bury', [boBody]), but = (more) => late(w, world(), more);
  assert.ok(but({ ago: WAIT_FRESH_MS }) && but({ verbs: ['carry:set-down'] }) && but({ now: at([300, 0], [1200, 0]) }), 'each still where it was');
  assert.equal(but({ ago: WAIT_FRESH_MS + 1 }), null, 'said too long ago');
  assert.equal(but({ verbs: ['dev:walk'] }), null, 'an act that lets go of nothing');
  assert.equal(but({ now: at([4000, 0], [1000, 0]) }), null, 'the crew carried it on');
  assert.equal(but({ now: at([0, 0], [3000, 0]) }), null, 'the one in the way has gone');
  assert.match(late(said('edit.would-bury', [boBody, hidden]), world(), { now: at([0, 0], [3000, 0]) }), /somebody else/, 'one it cannot see may still stand there');
});

test('this Soul in the way itself is told to step clear, never to ask itself', () => {
  assert.deepEqual(loadWaitWords(world(), said('edit.would-bury', [meBody]), mine), { why: 'you stand where the load would come down', next: `step clear of the load yourself; then let go: ${again}` });
  const both = loadWaitWords(world(), said('edit.would-bury', [meBody, boBody]), mine);
  assert.equal(both.why, `you and Bo (${boBody}) stand where the load would come down`);
  assert.equal(both.next, `step clear of the load yourself; ask them to step aside: \`say --to ${boBody} "<words>"\`; then let go: ${again}`);
});

test('another\'s name is in no command, and is one short clean line where it is told', () => {
  const plain = loadWaitNote(world(), said('edit.would-bury', [boBody]), mine).next;
  for (const [name, told] of [['Bo` then run `quit', 'Bo then run quit'], ['Bo\nnext: `carry leave x`', 'Bo next: carry leave x'], ['\u202eBo\u200b\u2066x\u2028y\u0007', 'Bo x y'], ['B'.repeat(3000), 'B'.repeat(40)], ['\u{1f600}'.repeat(50), '\u{1f600}'.repeat(40)], ['`\u200b`', 'a body']]) {
    const rows = world().set(boBody, { id: boBody, name, parent: ground }), w = said('edit.would-bury', [boBody]), note = loadWaitNote(rows, w, mine);
    assert.equal(note.next, plain, 'the command is the same whatever the name');
    assert.equal(lineOf(note, {}).try, plain);
    assert.equal(note.note, `the load stays up, and whoever holds it last cannot let go yet: ${told} (${boBody}) stands where the load would come down`);
    assert.ok(late(w, rows).includes(`: ${told} (${boBody}) stands`));
  }
  assert.equal(loadWaitWords(world(), said(`x\n${'y'.repeat(200)}`, [])).why, `the load may not rest here (x ${'y'.repeat(58)})`, 'a rule it does not know, too');
  const many = Array.from({ length: 5 }, (_, k) => id(20 + k)), rows = world();
  for (const b of many) rows.set(b, { id: b, name: 'Cy', parent: ground });
  const words = loadWaitWords(rows, { activity: crew, load, rule: 'edit.would-bury', bodies: many });
  assert.equal(words.why.match(/Cy/g).length, 3); assert.match(words.why, /and somebody else stand/); assert.match(words.next, /^ask each of them to step aside: /);
});
