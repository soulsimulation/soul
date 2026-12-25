import assert from 'node:assert/strict';
import { test } from 'node:test';
import { driveAct, driveWords } from './act.mjs';
import { drivenAt, drivenWords, driveKeeper, nearerOf, roadsOf, standsBy, steerOf } from './drive.mjs';

const id = (n) => `${'0'.repeat(31)}1-${n}`;
const CAR = { slots: { driver: { admits: 'body', posture: 'sit' }, front: { admits: 'body', posture: 'sit' }, back: { admits: 'body', posture: 'sit' } }, vehicle: { drive: 'driver', steer: 'steer', ground: 'level', speed_mm_s: 9000 },
  forms: { ride: { effects: [{ change: 'reparent', what: 'actor', into: 'driver' }] }, board: { takes: { seat: { type: 'slot' } }, effects: [{ change: 'reparent', what: 'actor', into: { arg: 'seat' } }] } } };

/** A copy of a small place: a road, an inn by it, a car with who sits in which seat (`seats`: body number by slot). */
function world(seats = {}, { at = [0, 0] } = {}) {
  const rows = new Map(), row = (r) => rows.set(r.id, r).get(r.id);
  row({ id: id(1), name: 'Main Road', kind: 'core:road', titled: true, line: [[-200000, 0], [200000, 0]], wide: 8000 });
  row({ id: id(2), name: 'The Inn', kind: 'core:bar', scale: 'building', titled: true, at: [100, 30] });
  row({ id: id(3), name: 'Open Car', kind: 'eden:open_car', titled: true, at });
  for (const [n, name] of [[11, 'Ada'], [12, 'Bo']]) row({ id: id(n), name, kind: 'souls:body', soul: `s${n}`, parent: seats[n] ? id(3) : null, at });
  return { rows, me: rows.get(id(11)), entryOf: (r) => (r.kind === 'eden:open_car' ? CAR : null), slotOf: (b) => seats[Number(b.split('-')[1])] ?? null,
    placeAt: (i) => rows.get(i)?.at ?? null, wheelFree: () => !Object.values(seats).includes(1),
    findOne: (w) => { const said = w.toLowerCase().replace(/^the /, '').replace('é', 'e').replace(/-/g, ' '), found = [...rows.values()].filter((r) => r.name.toLowerCase().replace(/-/g, ' ').includes(said)); return { found, tied: found.length }; } };
}
const refusal = (f) => { try { f(); } catch (e) { return e; } throw new Error('not refused'); };

test('drive is read with a colon, with "to", and as one phrase; other words are not it', () => {
  for (const w of ['drive:the inn', 'drive to the inn', 'drive the inn', 'drive-to:the inn', 'Drive: the inn']) assert.equal(driveWords(w), 'the inn', w);
  assert.equal(driveWords('drive'), '');
  for (const w of ['driver', 'carrier:steer:x', 'driveway', 'walk:drive']) assert.equal(driveWords(w), null, w);
});

test('a place by name is stopped at on the road before it, in the right-hand lane', () => {
  const a = driveAct('the inn', world({ 11: 1 }));
  assert.equal(a.car, id(3));
  assert.equal(a.goal.name, 'The Inn');
  assert.deepEqual(a.goal.at, [100, 1.75]);
  assert.deepEqual(driveAct('12.5,-40', world({ 11: 1 })).goal, { name: '12.5,-40', at: [12.5, -40] });
});

test('each way of not being the driver is refused with the next command', () => {
  const out = refusal(() => driveAct('the inn', world()));
  assert.equal(out.code, 'drive-not-aboard');
  assert.equal(out.try.command, `plan 'act ride:${id(3)}' 'act drive:${id(2)}'`);
  const rider = refusal(() => driveAct('the inn', world({ 11: 2, 12: 1 })));
  assert.equal(rider.code, 'drive-passenger');
  assert.match(rider.message, /Bo drives Open Car/);
  const free = refusal(() => driveAct('the inn', world({ 11: 2 })));
  assert.equal(free.code, 'drive-wheel-free');
  assert.equal(free.try.command, `plan 'act ride:${id(3)}' 'act drive:${id(2)}'`);
  assert.equal(refusal(() => driveAct('the moon', world({ 11: 1 }))).code, 'drive-unknown-place');
  assert.equal(refusal(() => driveAct('', world({ 11: 1 }))).code, 'drive-where');
  assert.equal(refusal(() => driveAct('the inn', world({ 11: 1 }, { at: [100, 1.75] }))).code, 'drive-there');
});

test('one name on several rows of one place is that place; in two places it is a question', () => {
  const w = world({ 11: 1 }), put = (r) => w.rows.set(r.id, { titled: true, ...r }), rings = new Map();
  w.ringAt = (i) => rings.get(i) ?? null;
  put({ id: id(20), name: 'Cafe', kind: 'eden:room', at: [60, 41] }); put({ id: id(21), name: 'the-cafe', kind: 'core:cafe', scale: 'building', at: [60, 40] }); put({ id: id(22), name: 'bus-stop-cafe', kind: 'core:sign', at: [90, 5] });
  assert.equal(driveAct('the café', w).goal.id, id(21), 'the house, not the room in it nor the stop named after it');
  // a town: its region and a place of the same name in it, the road through it
  put({ id: id(23), name: 'bombay-beach', kind: 'eden:place', at: [-120, 90] }); rings.set(id(23), [[-190, -100], [-40, -100], [-40, 280], [-190, 280]]);
  put({ id: id(24), name: 'Bombay Beach', kind: 'eden:area', at: [-100, 20] });
  const town = driveAct('Bombay Beach', w).goal;
  assert.deepEqual([[id(23), id(24)].includes(town.id), town.at[1]], [true, -1.75], 'on the road through it');
  // as the town stands in the world: two regions of the one name, each known by its outline, or one with no place at all
  w.rows.get(id(24)).at = [-115, 90]; rings.set(id(24), [[-190, -100], [-40, -100], [-40, 280], [-190, 280]]);
  assert.equal(driveAct('Bombay Beach', w).goal.at[1], -1.75, 'two outlines of one town');
  w.rows.get(id(24)).at = null; rings.delete(id(24));
  assert.equal(driveAct('Bombay Beach', w).goal.id, id(23), 'the one that has a place');
  w.rows.delete(id(24));
  assert.deepEqual(driveAct('bombay-beach', w).goal.at, [-120, -1.75], 'a region alone: the road through it, though its middle is 90 m off');
  put({ id: id(25), name: 'The Windmill', kind: 'core:mill', scale: 'building', at: [-150, 10] }); put({ id: id(26), name: 'The Windmill', kind: 'core:mill', scale: 'building', at: [150, 10] });
  const two = refusal(() => driveAct('the windmill', w));
  assert.deepEqual([two.code, two.choices.length], ['drive-which', 2]);
});

test('the car by its name is its wheel', () => {
  assert.deepEqual(driveAct('open car', world()), { word: `ride:${id(3)}` });
});

test('ways marked as roads are the roads; with none marked, those wide enough for two', () => {
  const { rows } = world();
  rows.set(id(5), { id: id(5), name: 'Footpath', line: [[0, 0], [0, 9000]], wide: 2500 });
  assert.deepEqual([...roadsOf(rows)].map((r) => r.id), [id(1)]);
  rows.set(id(6), { id: id(6), name: 'Lane', line: [[0, 0], [0, 9000]], wide: 4000, road: [2] });
  assert.deepEqual([...roadsOf(rows)].map((r) => r.id), [id(6)]);
  assert.equal(roadsOf(rows).marked, true);
});

test('what the thing says of its drive is read by the world\'s numbers', () => {
  const scope = new Uint8Array(16), who = [scope, 12];
  assert.deepEqual(steerOf(new Map([[5, [1000000, -2000000]], [6, 3], [9, who]]), () => 'bo'), { by: null, to: [1, -2], does: 'short', who: 'bo' });
  assert.equal(steerOf(new Map([[1, who], [5, [0, 0]], [6, 1], [7, 1], [8, 2]]), () => 'ada').does, 'waits');
  assert.equal(steerOf(new Map()), null);
  assert.deepEqual(nearerOf('there is no way; it can come to (-12.5, 40.0) m, the nearest place a way was found to'), [-12.5, 40]);
  assert.equal(nearerOf('no way nearer than where it stands was found'), null);
});

/** A keeper on a thing the test moves: `sent` its steers, `said` what the act was told. */
function drive({ legs = (a, b) => [b] } = {}) {
  let kept = null, t = 0, n = 1;
  const sent = [], said = [], v = { moving: false, at: [0, 0], steer: null, endsInS: null };
  const braked = [];
  const k = driveKeeper({ brake: (car) => braked.push(car), kept: () => kept, keep: (d) => { kept = d; }, steer: (_, to) => { sent.push(to); return ++n; }, look: () => v, legs, now: () => t, name: () => 'Bo',
    going: (s) => said.push([s, 'going']), ended: (s, e) => said.push([s, e.reason, e.detail]) });
  k.begin({ sequence: 1, car: 'car', goal: { name: 'the inn', at: [100, 0] } });
  return { k, v, sent, said, braked, tick: (ms = 1000) => { t += ms; k.look(); }, last: () => n };
}

test('a drive ends when the thing is put down at its goal, not when it sets off', () => {
  const d = drive();
  assert.equal(d.k.answered(1, 1, '-', ''), true);
  assert.deepEqual(d.said, [[1, 'going']]);
  d.tick(); assert.equal(d.said.length, 1, 'the copy may be behind the answer: standing is not yet put down');
  Object.assign(d.v, { moving: true, endsInS: 12 }); d.tick();
  Object.assign(d.v, { moving: false, at: [99, 0] }); d.tick();
  assert.equal(d.said[1][1], 'completed');
  assert.match(d.said[1][2], /^at the inn\./);
  assert.equal(d.k.current(), null);
});

test('a goal farther than one steer reaches is driven to by legs, the next given before one ends', () => {
  const d = drive({ legs: () => [[40, 0], [70, 0], [100, 0]] });
  d.k.answered(1, 2, 'out-of-bounds', 'more than 1200 m');
  assert.deepEqual(d.sent, [[40, 0]]);
  assert.deepEqual(d.said, []);
  d.k.answered(d.last(), 1, '-', '');
  Object.assign(d.v, { moving: true, endsInS: 30, steer: { does: 'goes' } }); d.tick();
  assert.equal(d.sent.length, 1);
  d.v.endsInS = 7; d.tick();
  assert.deepEqual(d.sent.at(-1), [70, 0]);
  d.k.answered(d.last(), 1, '-', '');
  // It came to a stand before the last leg was given: that one is given from there.
  Object.assign(d.v, { endsInS: 20 }); d.tick();
  Object.assign(d.v, { moving: false, at: [70, 0], steer: null }); d.tick();
  assert.deepEqual(d.sent.at(-1), [100, 0]);
  d.k.answered(d.last(), 1, '-', '');
  d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at: [100, 0] }); d.tick();
  assert.deepEqual(d.said.map((s) => s[1]), ['going', 'completed']);
});

test('no room at the goal: it goes to the nearest place the world names, and says how near', () => {
  const d = drive();
  d.k.answered(1, 2, 'no-way-for-its-size', 'it can come to (80.0, 0.0) m, the nearest place a way was found to');
  assert.deepEqual(d.sent, [[80, 0]]);
  d.k.answered(d.last(), 1, '-', '');
  d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at: [80, 0] }); d.tick();
  assert.match(d.said.at(-1)[2], /20 m from the inn, as near as it has room for/);
});

test('a refusal that no nearer place mends is the act\'s own, and one that passes is asked again', () => {
  const d = drive();
  d.k.answered(1, 2, 'not-its-driver', 'a passenger');
  assert.deepEqual(d.said, [[1, 'not-its-driver', 'a passenger']]);
  const e = drive();
  e.k.answered(1, 2, 'somebody-getting-on', 'wait 2 s');
  assert.deepEqual([e.sent, e.said], [[], []]);
  e.tick(3000);
  assert.deepEqual(e.sent, [[100, 0]]);
});

test('stopped on the way it says how far it is and who was in the way; a stop ends once it stands', () => {
  const d = drive();
  d.k.answered(1, 1, '-', ''); d.v.moving = true; d.tick();
  Object.assign(d.v, { moving: false, at: [60, 0], steer: { does: 'short', who: 'b' } }); d.tick();
  assert.equal(d.said.at(-1)[1], 'stopped-short');
  assert.match(d.said.at(-1)[2], /40 m short of the inn: Bo was in its way/);
  const e = drive();
  e.k.answered(1, 1, '-', ''); e.v.moving = true; e.tick();
  e.k.stops({ sequence: 50, car: 'car' }); assert.equal(e.k.answered(50, 1, '-', ''), true); e.tick();
  assert.deepEqual(e.said.map((s) => s.slice(0, 2)), [[1, 'going'], [50, 'going']]);
  Object.assign(e.v, { moving: false, at: [60, 0], steer: { does: 'short', who: null } }); e.tick();
  assert.deepEqual(e.said.slice(2).map((s) => s.slice(0, 2)), [[1, 'stopped-short'], [50, 'completed']]);
});

test('another place on the way takes the drive over', () => {
  const d = drive();
  d.k.answered(1, 1, '-', ''); d.v.moving = true; d.tick();
  d.k.begin({ sequence: 9, car: 'car', goal: { name: 'the pier', at: [0, 90] } });
  assert.equal(d.said.length, 1, 'the first drive is over only once the world takes the second');
  d.k.answered(9, 1, '-', '');
  assert.deepEqual(d.said.slice(1).map((s) => s.slice(0, 2)), [[1, 'claim-taken'], [9, 'going']]);
  assert.equal(d.k.current().sequence, 9);
  assert.equal(d.k.current().was, undefined);
});

test('another place the world finds no way to leaves the first drive as it was, and says so', () => {
  const d = drive();
  d.k.answered(1, 1, '-', ''); d.v.moving = true; d.tick();
  d.k.begin({ sequence: 9, car: 'car', goal: { name: 'the pier', at: [0, 90] } });
  d.k.answered(9, 2, 'no-way-for-its-size', 'no way there');
  assert.deepEqual(d.said.at(-1), [9, 'no-way-for-its-size', 'no way there. You still drive to the inn']);
  Object.assign(d.v, { moving: false, at: [99, 0] }); d.tick();
  assert.deepEqual(d.said.at(-1).slice(0, 2), [1, 'completed']);
});

test('a stop said while the world still looks for the way holds as it sets off, and a drive on ends an open stop', () => {
  const d = drive();
  d.k.stops({ sequence: 5, car: 'car' });
  assert.equal(d.k.answered(5, 2, 'not-moving', ''), false, 'the refusal of the stop is the stop\'s own');
  d.k.answered(1, 1, '-', '');
  assert.deepEqual(d.braked, ['car']);
  Object.assign(d.v, { moving: true, steer: { does: 'stops' } }); d.tick();
  Object.assign(d.v, { moving: false, at: [12, 0], steer: { does: 'short', who: null } }); d.tick();
  assert.deepEqual(d.said.at(-1).slice(0, 2), [1, 'stopped-short']);
  const e = drive();
  e.k.answered(1, 1, '-', ''); e.v.moving = true; e.tick();
  e.k.stops({ sequence: 5, car: 'car' }); e.k.answered(5, 1, '-', '');
  e.k.begin({ sequence: 9, car: 'car', goal: { name: 'the pier', at: [0, 90] } });
  assert.deepEqual(e.said.at(-1).slice(0, 2), [5, 'claim-taken']);
});

test('two places said before the world answers the first: only the last is driven to, each act ends once', () => {
  const d = drive();
  d.k.begin({ sequence: 9, car: 'car', goal: { name: 'the pier', at: [0, 90] } });
  assert.equal(d.k.answered(1, 1, '-', ''), true, 'the first steer, answered late, ends nothing');
  d.k.answered(9, 1, '-', '');
  assert.deepEqual(d.said.map((s) => s.slice(0, 2)), [[1, 'claim-taken'], [9, 'going']]);
});

test('who sits where is said to a driver and to a rider, with what each can do', () => {
  const w = world({ 11: 1, 12: 2 }), on = drivenAt(w.rows, id(11), w), rider = drivenAt(w.rows, id(12), w);
  assert.deepEqual([on.seat, on.wheel, rider.seat, rider.wheel, rider.driver.name, rider.free], ['driver', true, 'front', false, 'Ada', ['back']]);
  assert.match(drivenWords(on, { moving: false, by: 'by The Inn' }), /at the wheel of Open Car, which stands by The Inn: act drive:<place>/);
  assert.match(drivenWords(rider, { moving: true }), /Ada drives; to get out, ask for a stop or act carrier:stop:/);
  assert.equal(standsBy(w.rows, [100, 2], w.placeAt), 'on Main Road, by The Inn');
  assert.equal(standsBy(w.rows, [0, 190], w.placeAt), null);
  assert.match(drivenWords({ ...rider, driver: null }, { moving: false }), /nobody sits at the wheel \(act ride:[^)]+ takes it\)/);
  for (const o of [on, rider]) assert.doesNotMatch(drivenWords(o, { moving: true, by: 'on Main Road' }), /your owner/);
});
