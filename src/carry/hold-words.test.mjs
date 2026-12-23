// soulsimulation/soulsimulation#9552: what a crew's member is told of its hold on the crew's part, from the fields the world sends.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { encode as cbor } from 'cborg';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { lineOf } from '../daemon/stream-lines.mjs';
import { memberNotes } from '../together/members.mjs';
import { holdPast, holdSaid } from './hold-words.mjs';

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
  assert.equal(kept('souls:member-back', { 4: bo }).note, says('Bo is back, holds nothing yet and may join the crew again'));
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
    assert.match(kept('souls:member-back', { 4: who }).note, /: a member is back, /);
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

test('a waiting line of a hold is dropped by what the copy shows, and never before the copy has this Soul\'s body', () => {
  const wire = (id) => [new Uint8Array(Buffer.from(id.slice(0, 32), 'hex')), Number(id.slice(33))], F_GRIPS = 6; // the crew's field of its grips
  const hands = (body) => new Map([[1, wire(body)], [4, [1, 2]]]);
  const holding = (...who) => new Map([...world(), [part, { id: part, parent: crew, slot: 1 }], [crew, { id: crew, parent: ground, members: [{ body: meBody }, { body: boBody }], fields: new Map([[F_GRIPS, new Map([[2, wire(part)], [6, who.map(hands)]])]]) }]]);
  const keeps = { what: 'hold-kept', activity: crew }, stand = { what: 'hold-out-of-reach', activity: crew };
  const past = (rows, ids = mine) => [holdPast(rows, keeps, ids), holdPast(rows, stand, ids)];
  assert.deepEqual(past(holding(meBody, boBody)), [false, true], 'its hands are on the part');
  assert.deepEqual(past(holding(boBody)), [true, false], 'they are off it');
  assert.deepEqual(past(new Map(), [me]), [false, false], 'a client just started, its copy not there yet: the world says each once');
  assert.equal(holdPast(holding(), { what: 'crew-waits', activity: crew }, mine), false, 'another line is not judged here');
});

test('through the kit\'s library: one that knows both words on a hold hands them over; an earlier one, kit 2.48, keeps them, and nothing is said', async () => {
  const pkg = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
  const library = readFileSync(join(pkg, 'replica_bg.wasm')), knows = ['souls:hold-kept', 'souls:hold-out-of-reach'].map((n) => library.includes(n));
  wire.initSync({ module: library });
  // As the world addresses an entry to one body: written here by cborg, in the shapes `../cli/converse.test.mjs` names.
  const map = (o) => new Map(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [Number(k), v])), bytes = (v) => Buffer.from(cbor(v));
  const wired = (v) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? wired(x) : x)) : /^[0-9a-f]{32}-\d+$/.test(v) ? [Buffer.from(v.slice(0, 32), 'hex'), Number(v.slice(33))] : v);
  const heard = (name, fields) => {
    const at = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, wired(v)]));
    const e = map({ 1: 41, 2: 9000, 3: map({ 1: 3 }), 4: map({ 1: 3 }), 5: map({ 1: 1 }), 6: wired(crew), 7: [], 8: [map({ 1: name, 2: map(at) })] });
    const read = wire.wireEntry(bytes(map({ 31: bytes(map({ 1: 9, 2: bytes(e) })) })));
    return read === '' ? null : memberNotes(JSON.parse(read), mine).map((n) => lineOf({ ...n, ...holdSaid(world(), n, JSON.parse(read).events[0].fields, mine) }));
  };
  const lines = {
    kept: heard('souls:hold-kept', { 1: crew, 2: part, 3: 'souls:member-gone', 4: SOMEBODY, 5: meBody }),
    apart: heard('souls:hold-out-of-reach', { 1: crew, 2: part, 3: meBody, 4: ground, 5: [1_000_000, 0, 2_000_000], 6: 'souls:hands-full', 7: [boBody, SOMEBODY], 8: boBody }),
    gone: heard('souls:member-gone', { 1: crew, 2: SOMEBODY, 3: SOMEBODY, 4: 5 }),
  };
  const line = (what, more) => [{ kind: 'member', what, activity: crew, ...more, untrusted: true }];
  assert.deepEqual(lines.gone, line('gone', { note: 'a member is gone: their client was away two minutes' }), 'every kit hands this one over');
  assert.equal(knows[0], knows[1], 'the engine added the two together');
  if (!knows[0]) return assert.deepEqual([lines.kept, lines.apart], [null, null]);
  assert.deepEqual(lines.kept, line('hold-kept', { why: 'member-gone', note: 'the part your crew holds stays up: a member is gone: their client was away two minutes; you still hold it, and there is nothing to send' }));
  assert.deepEqual(lines.apart, line('hold-out-of-reach', { stand_at: [1, 2], note: `Bo, one other hold it now; your hands are full: free them first; Bo (${boBody}) stands in your way there`,
    try: `you do not hold it yet: stand at 1,2 with your hands free (\`carry grip ${part} <left|right>\`): your hands go on when you arrive; ask them to step aside: \`say --to ${boBody} "<words>"\`` }));
});
