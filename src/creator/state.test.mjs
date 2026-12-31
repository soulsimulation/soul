// souls#6464: state by name, containers stocked, and a thing moved to another parent (state.mjs), on small fixtures:
// the words as souls-god reads them, and the batch each makes on the copy with the home's kinds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIX, requestOf, withFix } from './souls-god.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { encode, hashOf } from '../sync/apply.mjs';
import { ownEntries } from './scenes.mjs';
import { movedThere, movesOne, placeGiven, plainMove, reparentOps, stateOps, withOwn, withoutEntry } from './state.mjs';

const entries = {
  'eden:candle': { format: 'souls-entry/1', kind: 'eden:candle', state: { lit: { n: 28, type: 'bool', default: false } } },
  'eden:postbox': {
    format: 'souls-entry/1', kind: 'eden:postbox',
    state: { locked: { n: 28, type: 'bool', default: true }, letters: { n: 29, type: 'int', min: 0, max: 200, default: 0 } },
    stock: { post: { kind: 'eden:letter', count: 'letters', take: 'collect' } },
  },
  'eden:table': { format: 'souls-entry/1', kind: 'eden:table', state: { clean: { n: 28, type: 'bool', default: true } } },
};
const opsOf = (words) => requestOf(words).req.ops;
const refusal = (f) => { try { f(); } catch (e) { return e; } assert.fail('not refused'); };

test('A1: place --state and set name a state field by the kind\'s name for it; numbers and --field still work', () => {
  assert.deepEqual(stateOps(opsOf(['place', 'eden:candle', '--in', 'aa-1', '--state', 'lit=true']), entries),
    [{ op: 'place', kind: 'eden:candle', in: 'aa-1', fields: { 28: true }, name: 1 }]);
  const kindOf = (id) => ({ 'aa-7': 'eden:candle@1220ab' })[id];
  assert.deepEqual(stateOps(opsOf(['set', 'aa-7', 'lit', 'false']), entries, kindOf), [{ op: 'set', node: 'aa-7', field: 28, value: false }]);
  assert.deepEqual(stateOps(opsOf(['set', 'aa-7', '28', 'true']), entries), [{ op: 'set', node: 'aa-7', field: 28, value: true }], 'a number needs no library');
  assert.deepEqual(stateOps(opsOf(['place', 'eden:candle', '--in', 'aa-1', '--field', '28=true', '--field', '15=eden:lawn']), {})[0].fields, { 15: 'eden:lawn', 28: true });
  assert.deepEqual(stateOps(opsOf(['place', 'eden:candle', '--in', 'aa-1', '--field', 'lit=true']), entries)[0].fields, { 28: true }, '--field takes a name too');
  // a later op of a batch names an earlier place by its "name": its kind is the batch's
  assert.deepEqual(stateOps([{ op: 'place', name: 1, kind: 'eden:candle', in: 'aa-1' }, { op: 'set', node: 1, field: 'lit', value: true }], entries)[1], { op: 'set', node: 1, field: 28, value: true });
});

test('A4: a name the kind does not give is state.unknown with its names; a home with no kinds is no-library', () => {
  const e = refusal(() => stateOps(opsOf(['place', 'eden:postbox', '--in', 'aa-1', '--state', 'lit=true']), entries));
  assert.equal(e.code, 'state.unknown');
  assert.deepEqual(e.names, ['locked', 'letters']);
  assert.match(e.message, /locked, letters/);
  assert.equal(refusal(() => stateOps(opsOf(['set', 'aa-7', 'lit', 'false']), {}, () => 'eden:candle')).code, 'no-library');
  assert.equal(refusal(() => stateOps(opsOf(['place', 'eden:lamp', '--in', 'aa-1', '--state', 'on=true']), entries)).code, 'state.unknown', 'a kind the home has no entry for');
  assert.equal(refusal(() => stateOps(opsOf(['set', 'zz-9', 'lit', 'false']), entries, () => undefined)).code, 'edit.node-missing');
});

// A campfire's and a sign's state as their entries give it; a plant's water and a sign's words keep a form of their own.
const valued = {
  'eden:campfire': { kind: 'eden:campfire', state: { lit: { n: 28, type: 'bool' }, fuel: { n: 29, type: 'int', min: 0, max: 6 } }, stock: { wood: { kind: 'eden:log', count: 'fuel' } } },
  'eden:sign': { kind: 'eden:sign', state: {
    side: { n: 28, type: 'enum', values: ['front', 'back'] }, passes: { n: 29, type: 'int', min: 0 }, height: { n: 30, type: 'int' }, since: { n: 31, type: 'duration' },
    text: { n: 32, type: 'text' }, damp: { n: 33, type: 'timed', min: 0, max: 9 },
  } },
};
const setAs = (kind) => (field, value) => stateOps(opsOf(['set', 'aa-7', field, value]), valued, () => `${kind}@1220ab`)[0];

test('soulsimulation/soulsimulation#9878: a state given by name takes only what its kind says: a wrong value is state.value with what it takes, whichever command gives it', () => {
  const fire = setAs('eden:campfire'), sign = setAs('eden:sign');
  for (const [set, field, value, says] of [
    [fire, 'lit', 'yes', 'true or false, not "yes"'], [fire, 'lit', 'on', 'true or false, not "on"'], [fire, 'lit', '2', 'true or false, not 2'],
    [fire, 'fuel', '99', 'a whole number, 0 to 6, not 99'], [fire, 'fuel', '2.5', 'a whole number, 0 to 6, not "2.5"'], [fire, 'fuel', '-3', 'a whole number, 0 to 6, not -3'], [fire, 'fuel', 'true', 'a whole number, 0 to 6, not true'],
    [sign, 'side', 'left', 'one of front, back, not "left"'], [sign, 'side', '1', 'one of front, back, not 1'], [sign, 'passes', '-1', 'a whole number, 0 or more, not -1'],
    [sign, 'height', 'tall', 'a whole number, not "tall"'], [sign, 'since', '-1', 'a whole number, 0 or more, not -1'],
  ]) {
    const e = refusal(() => set(field, value));
    assert.deepEqual([e.code, e.message.includes(`${field} is ${says}; nothing was sent`)], ['state.value', true], e.message);
  }
  assert.ok(FIX['state.value']);
  // a batch or a scene file gives text where a value is meant: the words show it as text
  assert.match(refusal(() => stateOps([{ op: 'set', node: 'aa-7', field: 'lit', value: 'true' }], valued, () => 'eden:campfire')).message, /lit is true or false, not "true"; /);
  assert.match(refusal(() => stateOps([{ op: 'set', node: 'aa-7', field: 'fuel', value: '3' }], valued, () => 'eden:campfire')).message, /fuel is a whole number, 0 to 6, not "3"; /);
  // place, a batch, a stock count and one thing of many say it too: the whole edit stops
  assert.equal(refusal(() => stateOps(opsOf(['place', 'eden:campfire', '--in', 'aa-1', '--state', 'lit=yes']), valued)).code, 'state.value');
  assert.equal(refusal(() => stateOps([{ op: 'set', node: 'aa-7', field: 'fuel', value: 2 }, { op: 'set', node: 'aa-7', field: 'fuel', value: { words: '2' } }], valued, () => 'eden:campfire')).code, 'state.value');
  assert.equal(refusal(() => stateOps([{ op: 'stock', node: 'aa-7', count: -3 }], valued, () => 'eden:campfire')).code, 'state.value');
});

test('soulsimulation/soulsimulation#9878: a state\'s own values still go: true, false, 1 and 0; a range\'s ends; an enum\'s value, also as the world keeps it; other types and fields by number as given', () => {
  const fire = setAs('eden:campfire'), sign = setAs('eden:sign');
  for (const [set, field, value, n, sent] of [
    [fire, 'lit', 'true', 28, true], [fire, 'lit', 'false', 28, false], [fire, 'lit', '1', 28, 1], [fire, 'lit', '0', 28, 0], [fire, 'fuel', '0', 29, 0], [fire, 'fuel', '6', 29, 6],
    [sign, 'side', 'back', 28, 'eden:back'], [sign, 'side', 'eden:back', 28, 'eden:back'], [sign, 'passes', '400', 29, 400], [sign, 'height', '-20', 30, -20], [sign, 'since', '0', 31, 0],
    [sign, 'text', 'souls:none', 32, 'souls:none'], [sign, 'damp', '40', 33, 40],
    [fire, '28', 'yes', 28, 'yes'], [fire, '29', '99', 29, 99],
  ]) assert.deepEqual(set(field, value), { op: 'set', node: 'aa-7', field: n, value: sent });
  assert.deepEqual(stateOps([{ op: 'set', node: 'aa-7', field: 'text', value: { words: 'Closed today' } }], valued, () => 'eden:sign')[0].value, { words: 'Closed today' });
  assert.deepEqual(stateOps([{ op: 'set', node: 'aa-7', field: 'text', value: 'Coffee, tea' }], valued, () => 'eden:sign')[0].value, { words: 'Coffee, tea' }, 'soulsimulation/soulsimulation#10091: plain words for a text are its words');
});

test('A2: place --stocked fills each count field the stock section names, to its max or n; stock <id> [n] does it to a thing there', () => {
  assert.deepEqual(stateOps(opsOf(['place', 'eden:postbox', '--in', 'aa-1', '--state', 'locked=false', '--stocked']), entries)[0].fields, { 28: false, 29: 200 });
  assert.deepEqual(stateOps(opsOf(['place', 'eden:postbox', '--stocked', '5', '--in', 'aa-1']), entries)[0], { op: 'place', kind: 'eden:postbox', in: 'aa-1', fields: { 29: 5 }, name: 1 });
  assert.deepEqual(stateOps(opsOf(['stock', 'aa-3']), entries, () => 'eden:postbox'), [{ op: 'set', node: 'aa-3', field: 29, value: 200 }]);
  assert.deepEqual(stateOps(opsOf(['stock', 'aa-3', '12']), entries, () => 'eden:postbox'), [{ op: 'set', node: 'aa-3', field: 29, value: 12 }]);
  // a row: each stocked
  assert.ok(stateOps(opsOf(['place', 'eden:postbox', '--in', 'aa-1', '--at', '0,0,0', '--row', '2', '--gap', '1', '--stocked']), entries).every((o) => o.fields[29] === 200));
  assert.equal(refusal(() => stateOps(opsOf(['place', 'eden:postbox', '--in', 'aa-1', '--stocked', '201']), entries)).code, 'usage');
});

test('A4: a kind with no stock section is place.no-stock, placed or there', () => {
  assert.equal(refusal(() => stateOps(opsOf(['place', 'eden:candle', '--in', 'aa-1', '--stocked']), entries)).code, 'place.no-stock');
  assert.equal(refusal(() => stateOps(opsOf(['stock', 'aa-7']), entries, () => 'eden:candle')).code, 'place.no-stock');
  assert.equal(refusal(() => stateOps(opsOf(['stock', 'aa-7']), {}, () => 'eden:candle')).code, 'no-library');
});

// The copy's export (genesis.mjs exportOf): a room with a table, its words by their records' ids; another room.
const world = {
  format: 'souls-world/1',
  nodes: [
    { id: 'aa-0', kind: 'souls:place', parent: null, fields: {} },
    { id: 'aa-1', kind: 'eden:room', parent: 'aa-0', fields: {} },
    { id: 'aa-2', kind: 'eden:room', parent: 'aa-0', fields: {} },
    { id: 'aa-3', kind: 'eden:table@1220ab', parent: 'aa-1', fields: {
      2: { hex: '00' }, 4: { map: [[21, { id: 'w1-1' }]] }, 101: { map: [[21, { id: 'w1-2' }]] }, 106: { map: [[21, { id: 'w1-3' }]] }, 28: 0, 143: 'owner:god',
    } },
    { id: 'aa-4', kind: 'eden:table', parent: 'aa-1', fields: {} },
    { id: 'aa-5', kind: 'eden:cup', parent: 'aa-4', fields: {} },
  ],
  words: { 'w1-1': 'oak table', 'w1-2': 'the big table', 'w1-3': 'Scratched, and a little wobbly.' },
};

test('A3: move --in is one batch: the thing removed and placed again in the new parent with its words, state and marks', () => {
  assert.deepEqual(opsOf(['move', 'aa-3', '--in', 'aa-2', '--at', '1,0,2']), [{ op: 'move', node: 'aa-3', in: 'aa-2', at: [1000, 0, 2000] }]);
  const { ops, not_carried } = reparentOps({ node: 'aa-3', into: 'aa-2', at: [1000, 0, 2000], yaw: 90000 }, world, entries);
  assert.deepEqual(ops, [
    { op: 'remove', node: 'aa-3' },
    { op: 'place', name: 1, kind: 'eden:table@1220ab', in: 'aa-2', at: [1000, 0, 2000], yaw: 90000, fields: {
      2: { hex: '00' }, 4: { words: 'oak table' }, 101: { words: 'the big table' }, 106: { words: 'Scratched, and a little wobbly.' }, 28: false, 143: 'owner:god',
    } },
  ], 'its kind, title, aliases, description, its state (a bool as one), its owner and where it came from');
  assert.deepEqual(not_carried, []);
  assert.throws(() => opsOf(['move', 'aa-3', '--in', 'aa-2', '--near', 'aa-4']), /no other relation/);
  // into a place of the new parent, by its number: a table with places takes a thing nowhere else (soulsimulation/soulsimulation#11484)
  const [into] = opsOf(['move', 'aa-5', '--in', 'aa-3', '--slot', '2']), [, put] = reparentOps({ ...into, into: into.in }, world, entries).ops;
  assert.deepEqual([into.slot, put.in, put.slot, 'at' in put], [2, 'aa-3', 2, false]);
  for (const bad of [['--slot', 'x'], ['--slot', '2', '--at', '1,0,2']]) assert.throws(() => opsOf(['move', 'aa-5', '--in', 'aa-3', ...bad]), /--at x,y,z \| --slot n/);
  assert.equal(refusal(() => reparentOps({ node: 'aa-3', into: 'aa-1' }, world, entries)).code, 'usage', 'its own parent: move --at');
  assert.equal(refusal(() => reparentOps({ node: 'aa-3', into: 'zz-9' }, world, entries)).code, 'edit.node-missing');
});

test('#11684: placed again, a thing keeps its colours, its size, its own boxes and where it came from; what cannot come along is named', () => {
  const own = { 1: { hex: 'aa' }, 3: { hex: 'bb' }, 12: [[0, 0, 500, 500, 0, 0, 700]], 13: [[1, 0, 700, 0, 0]], 23: 500_000, 145: [['tint:whole', 0xff0000]] }, row = (fields) => ({ ...world, nodes: [...world.nodes.filter((n) => n.id !== 'aa-3'), { ...world.nodes[3], fields }] });
  const again = (w, more = {}) => reparentOps({ node: 'aa-3', into: 'aa-2', at: [0, 0, 0], ...more }, w, entries);
  assert.deepEqual(again(row(own)).ops[1].fields, own);
  assert.deepEqual([again(row(own)).not_carried, again(row(own)).tied], [[], false]);
  assert.deepEqual(again(row({ ...own, 113: [1], 161: [2] })).not_carried, [113], 'the walk the world leads it on stays behind; where a crew once found it is not missed');
  assert.equal(again(row(own), { as: 'eden:chair' }).ops[1].fields, undefined, 'another kind in its place has its own');
  const joint = { ...row(own), nodes: [...row(own).nodes, { id: 'aa-9', kind: 'eden:frame', parent: 'aa-1', fields: {}, links: [{ id: 'l-1', type: 'eden:joint@1', ends: ['aa-9', 'aa-3'], owner: 0 }] }] };
  assert.equal(again(joint).tied, true);
  const beside = (more) => ({ ...row(own), nodes: [...row(own).nodes, { id: 'aa-9', kind: 'eden:cup', parent: 'aa-1', fields: {}, ...more }] }), on = (node) => ({ pose: { at: [0, 0, 0], support: { which: 1, node } } });
  assert.deepEqual([{ fields: { 82: { id: 'aa-3' } } }, on('aa-3'), { fields: { 6: [[1, { map: [[2, { id: 'aa-3' }]] }]] } }, { fields: { 82: { id: 'aa-4' } } }, on('aa-1')].map((x) => again(beside(x)).tied), [true, true, true, false, false],
    'a notice held at it, and what rests on it, name it by its id');
  const to = opsOf(['move', 'aa-3', '--at', '1,2']);
  assert.deepEqual([{ op: 'edit', ops: to }, { op: 'check', world: { verb: 'move', refs: ['aa-3'] } }, { op: 'edit', ops: opsOf(['move', 'aa-3', '--in', 'aa-2', '--at', '1,2']) }, { op: 'edit', world: { verb: 'move', refs: ['aa-3', 'aa-4'] } }, { op: 'edit', ops: [...to, ...to] }, { op: 'undo' }].map(movesOne), [true, true, false, false, false, false]);
});

test('a lone move in a batch goes where it says: in its own parent it stays the same thing, in another it is placed at the µm, slot, turn and support given', () => {
  const um = [13_750_000, -550_000, 169_500_000], orientation = [2 ** 30, 0, 0, 0], support = { which: 1, node: 'aa-1', height: 0 };
  const own = { op: 'move', node: 'aa-3', in: 'aa-1', atUm: um, orientation, support };
  assert.deepEqual(plainMove(own, 'aa-1'), { op: 'move', node: 'aa-3', atUm: um, orientation, support }, 'in its own parent: the same move without `in`');
  assert.deepEqual(plainMove({ op: 'move', node: 'aa-3', in: 'aa-1', yaw: 90000 }, 'aa-1'), { op: 'move', node: 'aa-3', yaw: 90000 }, 'a turn alone');
  assert.equal(plainMove({ ...own, in: 'aa-2' }, 'aa-1'), null, 'another parent');
  assert.equal(plainMove({ op: 'move', node: 'aa-3', in: 'aa-1' }, 'aa-1'), null, 'no place named: a free spot is chosen, as before');
  assert.equal(plainMove(own, undefined), null, 'a thing the copy does not have');
  assert.deepEqual([{ at: [0, 0, 0] }, { atUm: um }, { slot: 0 }, { yaw: 1 }, {}].map(placeGiven), [true, true, true, false, false]);
  const { ops } = reparentOps({ ...own, in: 'aa-2', into: 'aa-2', support: { ...support, node: 'aa-2' } }, world, entries);
  assert.deepEqual({ ...ops[1], fields: undefined }, { op: 'place', name: 1, kind: 'eden:table@1220ab', in: 'aa-2', atUm: um, support: { ...support, node: 'aa-2' }, orientation, fields: undefined });
  assert.equal(reparentOps({ node: 'aa-3', into: 'aa-2', slot: 2 }, world, entries).ops[1].slot, 2);
});

test('soulsimulation/soulsimulation#9791: move --in keeps the way the thing faces: out of a turned room, off a turned table\'s slot, tilted, and into a turned one', () => {
  const Q = 2 ** 30, at = ['0', '0', '0'], yaw = (deg) => [Math.cos((deg * Math.PI) / 360), 0, Math.sin((deg * Math.PI) / 360), 0].map((c) => String(Math.round(c * Q)));
  const node = (id, parent, pose, fields = {}) => ({ id, kind: 'eden:cup', parent, fields, pose: { at, ...pose } });
  const file = { nodes: [
    { id: 'g-1', kind: 'eden:ground', parent: null, fields: {} },
    node('r-1', 'g-1', { orientation: yaw(90) }), node('r-2', 'g-1', { orientation: yaw(0) }), node('r-3', 'g-1', { orientation: yaw(30) }),
    node('c-1', 'r-1', { orientation: yaw(20) }), node('c-2', 'r-2', { orientation: yaw(0) }),
    node('t-1', 'r-1', { orientation: yaw(0) }, { 13: [[1, 300, 750, 0, 45000]] }), node('c-3', 't-1', { orientation: yaw(0), slot: 1 }),
    node('c-4', 'r-2', { orientation: [Math.round(Math.SQRT1_2 * Q), Math.round(Math.SQRT1_2 * Q), 0, 0].map(String) }),
  ] };
  const turned = (id, into, more = {}) => reparentOps({ node: id, into, at: [0, 0, 0], ...more }, file).ops[1];
  const near = (o, want, why) => { assert.ok(o.orientation?.every(Number.isInteger), `${why}: ${JSON.stringify(o)}`); o.orientation.forEach((c, k) => assert.ok(Math.abs(c - Number(want[k])) <= 4, `${why}: ${o.orientation} for ${want}`)); };
  near(turned('c-1', 'r-2'), yaw(110), 'a room turned a quarter, and its own');
  near(turned('c-1', 'r-3'), yaw(80), 'into a room turned too');
  near(turned('c-3', 'r-2'), yaw(135), 'its slot\'s turn with it');
  near(turned('c-4', 'g-1'), file.nodes.at(-1).pose.orientation, 'lying on its back');
  assert.equal(turned('c-2', 'g-1').orientation, undefined, 'one that is not turned is sent as before');
  // a rack frame: the world lays one placed upright on its side, its top along its turn's +x, and keeps a lying one as it is sent
  const grip = (y) => ({ role: 'grip', at_mm: [0, y, 0] });
  const entries = { 'eden:frame': { kind: 'eden:frame', geometry: { bounds_mm: [1219, 2438, 76] }, points: { foot: { at_mm: [0, 0, 0] }, a: grip(319), b: grip(2307) }, state: { hold_crew: {} } } };
  const c = Math.cos(Math.PI / 9) / 2, s = Math.sin(Math.PI / 9) / 2; // turned 40 degrees, then laid down (sim's `Load::resting`)
  const lying = { ...node('f-1', 'r-1', { orientation: [c + s, -c - s, s - c, s - c].map((v) => String(Math.round(v * Q))) }), kind: 'eden:frame' };
  const frame = (n, into) => reparentOps({ node: n.id, into, at: [0, 0, 0] }, { nodes: [...file.nodes, n] }, entries).ops[1];
  near(frame(lying, 'r-2'), yaw(130), 'its top points as it did, and the world lays it down');
  near(frame({ ...lying, pose: { at, orientation: yaw(40) } }, 'r-2'), yaw(130), 'one that stands');
  assert.deepEqual([turned('c-1', 'r-2', { yaw: 0 }).yaw, turned('c-1', 'r-2', { yaw: 0 }).orientation], [0, undefined], 'a turn given is the turn');
});

test('A4: a thing with things in it is move.has-contents, naming them', () => {
  const e = refusal(() => reparentOps({ node: 'aa-4', into: 'aa-2' }, world, entries));
  assert.equal(e.code, 'move.has-contents');
  assert.deepEqual(e.holds, ['aa-5']);
  assert.match(e.message, /aa-5 \(eden:cup\)/);
});

test('soulsimulation/soulsimulation#11484: a state named of a kind the home\'s files lack, as one made a minute ago, is told apart, so the world\'s own are read', () => {
  const entries = { 'eden:lamp': { kind: 'eden:lamp', state: { lit: { n: 28, type: 'bool' } } } };
  const place = (kind, fields) => [{ op: 'place', name: 1, kind, fields }];
  assert.equal(withoutEntry(place('mine:watch', { wound: true }), entries), true);
  assert.equal(withoutEntry(place('mine:watch', { 28: true }), entries), false, 'a number needs none');
  assert.equal(withoutEntry(place('eden:lamp', { lit: true }), entries), false);
  assert.equal(withoutEntry([{ op: 'set', node: 'a-1', field: 'wound', value: true }], entries, () => 'mine:watch@1220'), true);
  assert.equal(withoutEntry([...place('mine:watch', {}), { op: 'set', node: 1, field: 'wound', value: true }], entries), true);
  assert.equal(withoutEntry(place('mine:watch', { wound: true }), {}), false, 'no files at all is no-library');
});

test('a kind of one\'s own defined again: its states are those of the newest record, by its plain name, and of the revision asked for by its hash', async () => {
  // three revisions as a copy holds them, and the rows `describe` is made of
  const held = new Map(), scope = Uint8Array.from(Buffer.alloc(16, 0x2b)), hex = (b) => Buffer.from(b).toString('hex'), full = { 5: `mine:watch@1220${'a1'.repeat(32)}`, 9: `mine:watch@1220${'b2'.repeat(32)}`, 12: `mine:watch@1220${'c3'.repeat(32)}` };
  const states = { 5: { clock: { n: 28, type: 'bool' } }, 9: { train: { n: 28, type: 'bool' } }, 12: { clock: { n: 29, type: 'bool' }, beats: { n: 30, type: 'int', min: 0, max: 9 } } };
  const put = (m) => { const b = encode(m), h = hashOf(m, b); held.set(hex(h), b); return h; };
  const kids = Object.keys(full).map((n) => put(new Map([[1, [scope, Number(n)]], [2, 'souls:kind'], [3, [scope, 1]], [10, []]])));
  const root = hex(put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, kids]]))), copy = { roots: () => JSON.stringify({ 0: root }), record: (h) => held.get(h) };
  const ask = async (r) => (r.op === 'describe' ? { ok: true, nodes: [...rowsOf(copy).values()].map((n) => ({ id: n.id, kind: n.kind })) }
    : { ok: true, fields: { 1: full[r.node.split('-')[1]], 2: Buffer.from(JSON.stringify({ kind: 'mine:watch', state: states[r.node.split('-')[1]] })).toString('hex') } });
  const own = await ownEntries(ask);
  assert.deepEqual(own.map(([k]) => k), [full[12], full[9], full[5]], 'the newest first');
  const turned = async (r) => { const d = await ask(r); return d.nodes ? { ...d, nodes: d.nodes.reverse() } : d; };
  assert.deepEqual((await ownEntries(turned)).map(([k]) => k), own.map(([k]) => k), 'whichever way round the copy lists them');
  const home = { 'mine:watch': { kind: 'mine:watch', state: states[5] } }, place = (kind, fields) => [{ op: 'place', name: 1, kind, fields }];
  const sent = (ops, kindOf) => stateOps(ops, withOwn(home, new Map(own), ops, kindOf), kindOf);
  assert.equal(withoutEntry(place('mine:watch', { beats: 7 }), home), true, 'the home holds an older record');
  assert.deepEqual(sent(place('mine:watch', { beats: 7 }))[0].fields, { 30: 7 });
  assert.deepEqual(sent(place(full[9], { train: true }))[0].fields, { 28: true });
  assert.deepEqual(sent(place('mine:watch@b2b2b2b2', { train: true }))[0].fields, { 28: true });
  assert.equal(sent([{ op: 'set', node: 'a-1', field: 'train', value: true }], () => 'mine:watch@b2b2b2b2')[0].field, 28);
  assert.throws(() => sent(place('mine:watch', { train: true })), /its state: clock, beats/);
});

test('state.unknown says what does it, by what was named', () => {
  const entries = { 'eden:lamp': { kind: 'eden:lamp', state: { lit: { n: 28, type: 'bool' } } }, 'eden:rock': { kind: 'eden:rock' } };
  const fix = (kind, field) => { try { return stateOps([{ op: 'set', node: 'a-1', field, value: 'x' }], entries, () => kind); } catch (e) { return withFix({ ok: false, code: e.code, detail: e.message }).fix; } };
  for (const [kind, field, way] of [['eden:lamp', 'title', /about <id> --title/], ['eden:lamp', 'yaw', /move <id> --yaw/], ['eden:lamp', 'colour', /recolor <id>/], ['eden:rock', 'open', /no state to set/], ['1f212e34', 'beats', /find <words>/], ['eden:lamp', 'open', /name a state field/]]) assert.match(fix(kind, field), way, `${kind} ${field}`);
});

test('soulsimulation/soulsimulation#11654: a move into what is at its point keeps --through, by --at and by --by, down to the thing placed there', () => {
  const S = '4d'.repeat(16), t = (n) => `${S}-${n}`, pose = { at: [0, 0, 0], orientation: [2 ** 30, 0, 0, 0] };
  const nodes = [{ id: t(2), kind: 'eden:ground', parent: null }, { id: t(3), kind: 'eden:bench', parent: t(2), pose }, { id: t(5), kind: 'eden:house', parent: t(2), pose }], there = { in: t(5), node: t(3), spot: [1000, 0, 2000] };
  for (const [words, through] of [[['--at', '3,0,4', '--through'], true], [['--by', '1,0', '--through'], true], [['--at', '3,0,4'], undefined], [['--by', '1,0'], undefined]]) {
    const { req } = requestOf(['move', t(3), ...words]); assert.equal(movesOne(req), true, words.join(' '));
    const mv = movedThere(req, there); assert.equal(mv.through, through, words.join(' '));
    assert.deepEqual(reparentOps({ ...mv, into: mv.in }, { nodes }).ops.map((o) => [o.op, o.through]), [['remove', undefined], ['place', through]], words.join(' '));
  }
});
