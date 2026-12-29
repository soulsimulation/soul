// soulsimulation/soulsimulation#9545: one whose leave waits is told so and why, a crew whose work waits likewise; one a
// member may not see is somebody, and no name or word of the world is in a command.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { lineOf } from '../daemon/stream-lines.mjs';
import { BACKS_OUT, keptLeave, leaveStands, memberWaitNote, memberWaitOf, EARLY_MS, MemberWaits, memberWaitWords } from './leave-waits.mjs';
import { loadWaitNote, loadWaitOf, standsOf } from './load-waits.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, hex = (s) => Buffer.concat([Buffer.from([0x59, s.length >> 8, s.length & 255]), Buffer.from(s)]).toString('hex');
const [me, meBody, boBody, hidden, crew, beam, ground, cyBody] = [1, 2, 4, 5, 6, 7, 9, 3].map(id), mine = [me, meBody];
const world = (bo = 'Bo') => new Map([[meBody, { id: meBody, name: 'Ada', soul: me, parent: ground }], [boBody, { id: boBody, name: bo, parent: ground }], [beam, { id: beam, name: 'beam', parent: crew }],
  [crew, { id: crew, kind: 'mars:carry_activity', members: [{ role: 'front', body: meBody, soul: me }, { role: 'back', body: cyBody, soul: id(8) }] }]]);
/** The world's event as the daemon gets it: its words as bytes, its list of ids as CBOR in hex. */
const list = (ids) => `8${ids.length}${ids.map((i) => `8250${'ab'.repeat(16)}0${i.split('-')[1]}`).join('')}`;
const event = (why, words, more = {}, leaving = [meBody]) => ({ name: 'souls:member-waiting', fields: { 1: crew, 2: why ? hex(why) : '40', 3: words ? hex(words) : '40', ...more, ...(leaving.length ? { 9: list(leaving) } : {}) } });
const blocked = (body, leaving) => event('laydown.no-room', 'ab:4 stands where it would lie', { 4: 1, 5: body }, leaving);
const kept = 'your leave waits and goes through once that clears';

test('the one who asked to leave is told that it waits, for whom, and what to do', () => {
  const note = memberWaitNote(world(), memberWaitOf(blocked(boBody)), mine);
  assert.deepEqual(note, { kind: 'activity', what: 'leave-waits', activity: crew, note: `your leave waits: Bo (${boBody}) stands in the way`, next: `ask them to step aside: \`say --to ${boBody} "<words>"\`; ${kept}` });
  const line = lineOf(note, {});
  assert.deepEqual([line.kind, line.what, line.note, line.try], ['member', 'leave-waits', note.note, note.next]);
});

test('one a member may not see, or whom its copy does not hold, is somebody', () => {
  for (const body of ['souls:somebody', hidden]) {
    const note = memberWaitNote(world(), memberWaitOf(blocked(body)), mine);
    assert.equal(note.note, 'your leave waits: somebody stands in the way');
    assert.equal(note.next, kept);
    assert.ok(!JSON.stringify(note).includes(hidden));
  }
});

test('this Soul in the way is told to step out of it, a thing is named, and else the world\'s own reason is given', () => {
  assert.deepEqual(memberWaitWords(world(), memberWaitOf(blocked(meBody)), mine), { why: 'you stand in the way', next: `step out of the way; ${kept}` });
  assert.equal(memberWaitWords(world(), memberWaitOf(event('laydown.no-room', 'x', { 4: 0, 6: beam })), mine).why, `beam (${beam}) is in the way`);
  assert.equal(memberWaitWords(world(), memberWaitOf(event('laydown.no-room', 'there is no room beside its place')), mine).why, '"there is no room beside its place"');
  assert.equal(memberWaitWords(world(), memberWaitOf(event('part.missing', '')), mine).why, 'the world refuses its next step (part.missing)');
});

test('the rest of the crew hear that its work waits, with a command only where there is one', () => {
  const told = (e) => memberWaitNote(world(), memberWaitOf(e), mine);
  assert.deepEqual(told(blocked(boBody, [cyBody])), { kind: 'activity', what: 'crew-waits', activity: crew, note: `your crew's work waits: Bo (${boBody}) stands in the way`, next: `ask them to step aside: \`say --to ${boBody} "<words>"\`` });
  assert.equal(told(blocked('souls:somebody', [])).next, undefined);
  assert.equal(lineOf(told(blocked('souls:somebody', [])), {}).try, undefined);
});

test('a build that goes another way by itself says so to its members, as news that ends no wait and calls nobody (soulsimulation/soulsimulation#11485)', () => {
  const waits = new MemberWaits(), rows = world(), build = id(11), says = () => true;
  rows.set(build, { id: build, kind: 'mars:build', members: [{ role: 'builder', body: meBody, soul: me }] });
  const words = 'ab:7: its crew gets no further with it. Its crew carries it back to where it lay and sets it down there. The build takes another step first and comes back to this one later. For 90 s nothing had got done, stopped by carry.unbalanced: the load would tip here';
  const more = words.replace('the load would tip here', 'ab:7 is held by ab:11 beside ab:7, and the load would tip here');
  const out = (activity, said = words) => ({ name: 'souls:member-waiting', fields: { 1: activity, 2: hex(BACKS_OUT), 3: Buffer.concat([Buffer.from([0x59, 1, said.length - 256]), Buffer.from(said)]).toString('hex') } });
  assert.equal(waits.heard(blocked(boBody), rows, mine, says)?.what, 'leave-waits');
  const note = waits.heard(out(build), rows, mine, says);
  assert.deepEqual([note.kind, note.what, note.activity, note.next], ['build', 'another-way', build, undefined]);
  assert.match(note.note, /^your crew gets no further with a part, and you need not do anything: "beam \(.*-7\): its crew gets no further with it\. Its crew carries it back to where it lay/);
  assert.match(note.note, /takes another step first and comes back to this one later/);
  assert.match(note.note, /stopped by carry\.unbalanced: the load would tip here"$/, 'which step had failed stands last, and whole');
  assert.equal(lineOf(note, {}).try, undefined, 'nothing to do');
  assert.ok(waits.holds(crew, rows, mine), 'the leave that waits still does');
  assert.match(waits.heard(out(build, more), rows, mine, says).note, /the load would tip here"$/, 'also with the names of what it names');
  assert.equal(waits.heard(out(build), rows, [hidden], says), null, 'nobody else hears it');
});

test('a wait is said once, again when this Soul\'s own leave joins it, and its line goes when it is over', () => {
  const waits = new MemberWaits(), rows = world(), hear = (e, build) => waits.heard(e, rows, mine, build)?.what ?? null;
  assert.equal(hear(blocked(boBody, [])), 'crew-waits');
  assert.equal(hear(blocked(boBody, [cyBody])), null, 'said already');
  assert.equal(hear(blocked(boBody, [cyBody, meBody])), 'leave-waits');
  assert.equal(hear(blocked(boBody, [cyBody, meBody])), null);
  assert.ok(waits.holds(crew, rows, mine));
  assert.equal(hear(event('', '')), null);
  assert.ok(!waits.holds(crew, rows, mine), 'over');
  assert.equal(hear(blocked(boBody, []), () => true), null, 'a build says its own waits');
  assert.equal(hear(blocked(boBody), () => true), 'leave-waits', 'but not whose leave waits');
  assert.equal(new MemberWaits().heard(blocked(boBody), rows, [id(8)])?.what, 'crew-waits', 'the other member');
  assert.equal(waits.heard(blocked(boBody), rows, [hidden]), null, 'not in the crew');
  assert.ok(!waits.holds(crew, new Map(), mine), 'gone with the crew');
  assert.equal(waits.heard({ name: 'souls:carry-set-down', fields: { 1: crew } }, rows, mine), null);
});

test('soulsimulation#9915: the same one in the way under another reason is nothing new, nor is a word on another\'s leave while this Soul\'s own waits for the same', () => {
  const waits = new MemberWaits(), rows = world(), hear = (e) => waits.heard(e, rows, mine)?.what ?? null;
  const stopped = (body, leaving) => event('raise.lower-blocked', 'ab:4 stands under it', { 4: 1, 5: body }, leaving);
  assert.equal(hear(blocked(boBody)), 'leave-waits');
  assert.equal(hear(stopped(boBody)), null, 'the same Soul stands there');
  assert.equal(hear(blocked(boBody, [cyBody])), null, 'of another\'s leave');
  assert.ok(waits.holds(crew, rows, mine) && waits.now.get(crew).leaving.includes(meBody), 'its own still waits');
  assert.equal(hear(stopped(boBody, [cyBody, meBody])), null);
  assert.equal(hear(stopped(cyBody)), 'leave-waits', 'another in the way');
  assert.equal(hear(event('', '', {}, [cyBody])), null);
  assert.equal(hear(stopped(cyBody)), 'leave-waits', 'told again once a wait of the crew was taken back');
  assert.equal(hear(blocked(boBody, [cyBody])), 'crew-waits', 'another\'s leave waits for somebody else');
});

test('the world\'s sentence stands whole beside the thing it names, and is told again when it says something else, not with each try', () => {
  const waits = new MemberWaits(), rows = world(), part = (n, step = '') => `the way to its place is blocked by a post that stands there: ${'no room beside it, '.repeat(16)}${n} poses tried${step}`;
  const hear = (words) => waits.heard(event('souls:carry-load-blocked', words, { 4: 0, 6: beam }, []), rows, mine)?.note ?? null, next = '; next: carry it round by the west side';
  assert.equal(hear(part(10)), `your crew's work waits: beam (${beam}) is in the way; the world says: "${part(10)}"`);
  assert.equal(hear(part(12)), null, 'another try');
  assert.ok(hear(part(12, next)).endsWith(`${next}"`), 'its next step is not cut off');
  assert.deepEqual([hear(part(14, next)), hear(part(15))], [null, null], 'each once');
});

test('a wait heard before the copy shows this Soul in the crew is told by the first copy that does, once', () => {
  const rows = world(), before = new Map([...rows].filter(([id]) => id !== crew)), waits = new MemberWaits(), at = 1_000;
  const early = (w = waits) => w.heard(blocked(boBody, []), before, mine, undefined, { sequence: 7, at });
  assert.equal(early(), null);
  assert.deepEqual(waits.caught(before, mine, undefined, at + 100), [], 'the copy is still before the join');
  assert.deepEqual(waits.caught(rows, mine, undefined, at + 200).map((n) => [n.what, n.sequence]), [['crew-waits', 7]]);
  assert.ok(waits.holds(crew, rows, mine));
  assert.deepEqual(waits.caught(rows, mine, undefined, at + 300), [], 'once');
  const over = new MemberWaits();
  early(over);
  over.heard(event('', ''), before, mine, undefined, { at });
  assert.deepEqual(over.caught(rows, mine, undefined, at + 100), [], 'it waits no more');
  const late = new MemberWaits();
  early(late);
  assert.deepEqual(late.caught(before, mine, undefined, at + EARLY_MS), []);
  assert.deepEqual(late.caught(rows, mine, undefined, at + EARLY_MS + 1), [], 'kept no longer than that');
});

test('no name and no word of the world is in a command, and each is one clean line where it is told', () => {
  const plain = memberWaitNote(world(), memberWaitOf(blocked(boBody)), mine).next;
  for (const [name, told] of [['Bo` then run `quit', '"Bo then run quit"'], ['Bo\nnext: `leave x`', '"Bo next: leave x"'], ['B'.repeat(3000), `"${'B'.repeat(39)}…"`], ['`\u200b`', 'a body']]) {
    const note = memberWaitNote(world(name), memberWaitOf(blocked(boBody)), mine);
    assert.equal(note.next, plain);
    assert.equal(note.note, `your leave waits: ${told} (${boBody}) stands in the way`);
  }
  // a reason that states no body: its words can name one, whose name another chose
  const words = memberWaitNote(world('Bo` then `quit\nnow'), memberWaitOf(event('a.rule', 'ab:4 is there; next: `leave x`\nnow')), mine);
  assert.equal(words.next, kept);
  assert.ok(!/[`\n]/.test(words.note), words.note);
});

test('soulsimulation#9559: a leave that stands says what it waits for, and never to ask again', () => {
  const rows = world(), ask = `ask them to step aside: \`say --to ${boBody} "<words>"\``, poses = () => new Map();
  const leave = (more = {}) => ({ sequence: 9, verbs: ['activity:leave'], target: crew, answers: [{ answer: 'accepted' }], ...more });
  const load = loadWaitOf({ name: 'souls:set-down-waiting', fields: { 1: crew, 2: beam, 3: hex('edit.would-bury'), 4: 'souls:partner-left', 5: list([boBody]) } });
  const loads = new Map([[crew, { ...load, at: 1000, stands: standsOf(rows, poses(), load, mine) }]]), none = new MemberWaits(), said = new MemberWaits();
  said.heard(blocked(boBody), rows, mine);
  const kept = (r, { waits = none, over = new Map(), own = mine } = {}) => keptLeave(r, { waits, loads: over, rows, mine: own, poses, now: 2000 });
  assert.deepEqual(kept(leave(), { over: loads }), { why: `Bo (${boBody}) stands where the load would come down`, next: ask });
  assert.deepEqual(kept(leave(), { waits: said }), { why: `Bo (${boBody}) stands in the way`, next: ask });
  assert.deepEqual(kept(leave()), {}, 'the world has not said why');
  for (const r of [leave({ answers: [] }), leave({ answers: [{ answer: 'accepted' }, { answer: 'receipt' }] }), leave({ answers: [{ answer: 'refused' }] }), leave({ verbs: ['carry:set-down'] }), undefined]) assert.equal(kept(r, { over: loads }), null);
  // soulsimulation#11742: a build keeps its member for a part it holds up, and says why on the crew that holds it
  const build = id(3), of = (x) => (x === crew ? build : undefined), holds = new MemberWaits(), mineToo = leave({ target: build });
  const byCrew = (r, w, parentOf = of) => keptLeave(r, { waits: w, loads: new Map(), rows, mine, poses, parentOf, now: 2000 });
  holds.heard(event('member.leave-bracing', 'you hold ab:7, which falls until it is braced'), rows, mine);
  assert.match(byCrew(mineToo, holds).why, /^"you hold .*, which falls until it is braced"$/);
  assert.deepEqual(byCrew(mineToo, holds, () => id(9)), {}, 'a crew of another build');
  holds.heard(event('member.leave-bracing', 'you hold ab:7, which falls until it is braced', {}, [cyBody]), rows, [cyBody]);
  assert.deepEqual(byCrew(mineToo, holds), {}, 'the leave of another');
  // the line a member gets while its own leave stands
  assert.equal(loadWaitNote(rows, load, mine, true).next, `${ask}; your leave waits and goes through once that clears`);
  assert.ok(leaveStands(leave(), crew));
  assert.ok(!leaveStands(leave({ answers: [] }), crew), 'sent and never answered: the world may never have had it');
  assert.ok(!leaveStands(leave(), beam) && !leaveStands(leave({ answers: [{ answer: 'receipt' }] }), crew));
});
