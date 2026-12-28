import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nameWords } from '../cli/command-names.mjs';
import { driveAct, driveWords, lineDriver } from './act.mjs';
import { gapToWay } from './spot.mjs';
import { THERE_M, drivenAt, drivenWords, driveKeeper, nearFor, nearerOf, rideWatch, roadsOf, standsBy, steerOf } from './drive.mjs';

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

test('a point beside a thing is the goal itself, as a walk goes to it, also where the car stands by the thing already', () => {
  // `saidPlace` and `pointSaid` as they read it, for a thing with no size: so far to that side of its middle.
  const beside = (words) => { const m = /^(\d+(?:\.\d+)?) m (N|S) of (?:the )?(.+)$/.exec(words); return m && { by: Number(m[1]), side: m[2], of: m[3] }; };
  const pointBeside = (p, row) => (row.kind === 'core:cliff' ? { code: 'place-off-floor', detail: 'off the edge' } : { point: [row.at[0] * 1e6, (row.at[1] + (p.side === 'N' ? -p.by : p.by)) * 1e6], place: `${p.by} m ${p.side} of "${row.name}" (${row.id})` });
  const w = Object.assign(world({ 11: 1 }, { at: [98, 31] }), { beside, pointBeside });
  const { goal } = driveAct('5.5 m N of the inn', w);
  assert.deepEqual(goal, { name: '5.5 m N of "The Inn"', at: [100, 24.5] }, 'no stop on the road before it, and no id: that point alone');
  assert.equal(nearFor(goal), undefined);
  assert.deepEqual(driveAct(`5.5 m N of ${id(2)}`, w).goal.at, [100, 24.5]);
  // Two metres off is another place than where it stands; the place it stands on is not.
  assert.deepEqual(driveAct('1 m S of the inn', w).goal.at, [100, 31]);
  w.rows.get(id(3)).at = [100, 31.2];
  assert.equal(refusal(() => driveAct('1 m S of the inn', w)).code, 'drive-there');
  // Beside another car is no word to get in; what is not here, or stands in two places, is said with the side kept.
  w.rows.set(id(4), { id: id(4), name: 'Blue Car', kind: 'eden:open_car', titled: true, at: [50, 10] });
  assert.deepEqual(driveAct('3 m S of blue car', w).goal.at, [50, 13]);
  assert.match(refusal(() => driveAct('3 m S of the moon', w)).message, /goes by "moon": .* drive:3 m S of the <its id>/);
  for (const [n, x] of [[25, -150], [26, 150]]) w.rows.set(id(n), { id: id(n), name: 'The Windmill', kind: 'core:mill', scale: 'building', titled: true, at: [x, 10] });
  const two = refusal(() => driveAct('4 m N of windmill', w));
  assert.deepEqual([two.code, two.choices.map((c) => c.act)], ['drive-which', [`drive:4 m N of ${id(25)}`, `drive:4 m N of ${id(26)}`]]);
  w.rows.set(id(27), { id: id(27), name: 'The Cliff', kind: 'core:cliff', titled: true, at: [0, 40] });
  assert.equal(refusal(() => driveAct('9 m N of the cliff', w)).code, 'place-off-floor');
  // Ahead of the Soul itself: no thing to look up.
  const mine = { beside: (words) => (words === '20 m ahead' ? { by: 20, side: 'front', of: 'me' } : null), pointBeside: (p, row) => { assert.equal(row, null); return { point: [120e6, 31e6], place: '20 m E of where you stood' }; } };
  assert.deepEqual(driveAct('20 m ahead', Object.assign(world({ 11: 1 }), mine)).goal, { name: '20 m E of where you stood', at: [120, 31] });
  assert.match(refusal(() => driveAct('20 m ahead', Object.assign(world(), mine))).try.command, /'act drive:20 m ahead'$/);
  // Who sits in nothing yet is told the whole of it.
  const on = Object.assign(world({}, { at: [98, 31] }), { beside, pointBeside });
  assert.match(refusal(() => driveAct('5.5 m N of the inn', on)).try.command, new RegExp(`'act drive:5.5 m N of the ${id(2)}'$`));
});

test('the end says where the car stands: its point, and its way from the place itself', () => {
  const at = (goal, spot, steer = null) => { const d = drive({ goal }); d.k.answered(1, 1, '-', ''); d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at: spot, steer }); d.tick(); return d.said.at(-1).slice(1); };
  const inn = driveAct('the inn', world({ 11: 1 })).goal;
  assert.deepEqual([inn.at, inn.place], [[100, 1.75], [100, 30]]);
  assert.deepEqual(at(inn, [100, 1.75]), ['completed', 'at "The Inn". It stands at 100,1.8, 28 m N of "The Inn". Next: act rise to get out, or act drive:<the next place>'], 'on the road before it');
  assert.match(at({ name: '12.5,-40', at: [12.5, -40] }, [12.5, -40])[1], /^at "12\.5,-40"\. It stands at 12\.5,-40\. Next/);
  assert.match(at(inn, [60, 1.75], { does: 'short' })[1], /^it stands 40 m short of "The Inn": .*\. It stands at 60,1\.8, 49 m NW of "The Inn"\. Next: act drive:/);
});

test('each way of not being the driver is refused with the next command', () => {
  const out = refusal(() => driveAct('the inn', world()));
  assert.equal(out.code, 'drive-not-aboard');
  assert.equal(out.try.command, `plan 'act ride:${id(3)}' 'act drive:${id(2)}'`);
  // soulsimulation/soulsimulation#11169: who sits in what is not driven, a chair on wheels, is told that; who sits in a boat, how it goes.
  const sits = (entry, seats = { 11: 1 }) => { const w = world(seats); w.rows.set(id(4), { id: id(4), name: 'Swivel', kind: 'yard:swivel', titled: true, at: [40, 0] }); w.rows.get(id(11)).parent = id(4); return Object.assign(w, { entryOf: (r) => (r.kind === 'yard:swivel' ? entry : r.kind === 'eden:open_car' ? CAR : null), wheelFree: () => true }); };
  const chair = refusal(() => driveAct('the inn', sits({ slots: { seat: {} }, forms: { sit: {} } })));
  assert.equal(chair.code, 'drive-not-aboard');
  assert.match(chair.message, /^you are in Swivel, which is not a thing one drives: rise, take the wheel of "Open Car", then drive$/);
  assert.equal(chair.try.command, `plan 'act rise' 'act ride:${id(3)}' 'act drive:${id(2)}'`);
  const none = sits({ slots: { seat: {} }, forms: { sit: {} } }); none.rows.delete(id(3));
  assert.equal(refusal(() => driveAct('the inn', none)).try.command, `plan 'act rise' 'act walk:${id(2)}'`);
  const boat = refusal(() => driveAct('12.5,-40', sits({ slots: { oars: {} }, vehicle: { drive: 'oars', ground: 'deep_water' } })));
  assert.match(boat.message, /^you are in Swivel, which goes over water/);
  assert.equal(boat.try.command, `act carrier:steer:${id(4)} x=13 z=-40`);
  const rider = refusal(() => driveAct('the inn', world({ 11: 2, 12: 1 })));
  assert.equal(rider.code, 'drive-passenger');
  assert.match(rider.message, /Bo drives "Open Car"/);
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

test('ways marked as roads are the roads; with none marked, the road and street kinds wide enough for two', () => {
  const { rows } = world();
  rows.set(id(5), { id: id(5), name: 'Footpath', line: [[0, 0], [0, 9000]], wide: 2500 });
  assert.deepEqual([...roadsOf(rows)].map((r) => r.id), [id(1)]);
  rows.set(id(6), { id: id(6), name: 'Lane', line: [[0, 0], [0, 9000]], wide: 4000, road: [2] });
  assert.deepEqual([...roadsOf(rows)].map((r) => r.id), [id(6)]);
  assert.equal(roadsOf(rows).marked, true);
  // soulsimulation#11391: a wide line is no road by its width; and where the world says of one way that it is none, no kind is one
  const wide = { line: [[0, 0], [0, 9000]], wide: 90000 };
  for (const [n, kind] of [[7, 'eden:river'], [8, 'eden:place'], [9, 'eden:mountain'], [10, 'my:road_sign'], [13, 'eden:railroad']]) rows.set(id(n), { id: id(n), kind, ...wide });
  rows.set(id(14), { id: id(14), kind: 'eden:street@2', ...wide });
  rows.delete(id(6));
  assert.deepEqual([...roadsOf(rows)].map((r) => r.id), [id(1), id(14)]);
  rows.get(id(14)).road = [];
  assert.deepEqual([[...roadsOf(rows)], roadsOf(rows).marked], [[], true]);
});

test('soulsimulation#11391: a region is driven to on a road through it or along its edge, else in it, never at a road or a river farther off', () => {
  const square = (x, z, h) => [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h]];
  const go = (ring, at, more = []) => { const w = world({ 11: 1 }, { at: [-190, 0] }); w.rows.set(id(30), { id: id(30), name: 'The Commons', kind: 'eden:area', at }); for (const r of more) w.rows.set(r.id, r); w.ringAt = (i) => (i === id(30) ? ring : null); return driveAct('the commons', w).goal; };
  assert.deepEqual(go(square(50, 100, 20), [50, 100]).at, [50, 100], '80 m from the road: in the region, not on the road');
  const by = go(square(50, 40, 34), [50, 40]).at;
  assert.ok(by[1] === 1.75 && Math.abs(by[0] - 50) <= 4, `along its edge: on the road, abreast of its middle: ${by}`);
  const river = { id: id(31), name: 'West River', kind: 'eden:river', line: [[-500000, 90000], [500000, 90000]], wide: 70000 };
  assert.deepEqual(go(square(50, 160, 30), [50, 160], [river]).at, [50, 160], 'no river is a road');
  // one arm of it reaches the road, though another road is nearer to its middle
  const arm = [[0, 60], [100, 60], [100, 120], [20, 120], [20, -10], [0, -10]];
  const near = { id: id(32), name: 'Back Road', kind: 'eden:road', line: [[-200000, 130000], [200000, 130000]], wide: 8000 };
  const through = go(arm, [55, 90], [near]).at;
  assert.ok(through[1] === 1.75 && through[0] >= 0 && through[0] <= 20, `on the road that runs into it: ${through}`);
  // a room has an outline too, but it lies in a house: stopped at on the road before it, as its house is
  const hall = world({ 11: 1 }, { at: [-190, 0] });
  hall.rows.set(id(33), { id: id(33), name: 'Dining Hall', kind: 'eden:room@1', at: [50, 16] });
  hall.ringAt = (i) => (i === id(33) ? square(50, 16, 4) : null);
  assert.deepEqual(driveAct(id(33), hall).goal, { name: 'Dining Hall', id: id(33), at: [50, 1.75], place: [50, 16] });
  // a middle that lies outside the outline (a bay): in the region all the same
  const bay = [[0, 100], [100, 100], [100, 200], [80, 200], [80, 120], [20, 120], [20, 200], [0, 200]], at = go(bay, [50, 150]).at;
  assert.ok(at[1] === 150 && ((at[0] > 0 && at[0] < 20) || (at[0] > 80 && at[0] < 100)), String(at));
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
function drive({ legs = (a, b) => [b], goal = { name: 'the inn', at: [100, 0] }, ...more } = {}) {
  let kept = null, t = 0, n = 1;
  const sent = [], nears = [], said = [], v = { moving: false, at: [0, 0], steer: null, endsInS: null };
  const braked = [], inIt = new Map(), logged = [];
  const k = driveKeeper({ brake: (car) => { braked.push(car); return 900 + braked.length; }, aboard: () => [...inIt].filter(([, is]) => is).map(([i]) => ({ id: i, name: i })), gotOut: (_, i) => inIt.get(i) === false, log: (l) => logged.push(l), kept: () => kept, keep: (d) => { kept = d; }, steer: (_, to, near) => { sent.push(to); nears.push(near); return ++n; }, look: () => v, legs, now: () => t, name: () => 'Bo',
    going: (s) => said.push([s, 'going']), ended: (s, e) => said.push([s, e.reason, e.detail]), ...more });
  k.begin({ sequence: 1, car: 'car', goal });
  return { k, v, sent, nears, said, braked, inIt, logged, tick: (ms = 1000) => { t += ms; k.look(); }, last: () => n };
}

test('a drive ends when the thing is put down at its goal, not when it sets off', () => {
  const d = drive();
  assert.equal(d.k.answered(1, 1, '-', ''), true);
  assert.deepEqual(d.said, [[1, 'going']]);
  d.tick(); assert.equal(d.said.length, 1, 'the copy may be behind the answer: standing is not yet put down');
  Object.assign(d.v, { moving: true, endsInS: 12 }); d.tick();
  Object.assign(d.v, { moving: false, at: [99, 0] }); d.tick();
  assert.equal(d.said[1][1], 'completed');
  assert.match(d.said[1][2], /^at "the inn"\./);
  assert.equal(d.k.current(), null);
});

test('soulsimulation#11391: a place without a road is driven to at a free spot, or refused at once with the nearest one', () => {
  const ring = [[40, 90], [60, 90], [60, 110], [40, 110]], w = world({ 11: 1 }, { at: [-190, 0] });
  w.rows.set(id(30), { id: id(30), name: 'The Kiosks', kind: 'eden:area', at: [50, 100] }); w.ringAt = (i) => (i === id(30) ? ring : null);
  let asked = null; w.spot = (o) => { asked = o; return { at: [48, 93] }; };
  assert.deepEqual(driveAct('the kiosks', w).goal, { name: 'The Kiosks', id: id(30), at: [48, 93], place: [50, 100], region: true });
  assert.deepEqual([asked.ring, asked.middle, asked.from], [ring, [50, 100], [-190, 0]]);
  w.spot = () => ({ none: true, at: [48, 80] });
  const no = refusal(() => driveAct('the kiosks', w));
  assert.equal(no.code, 'drive-no-room');
  assert.match(no.message, /nothing was sent: .*"The Kiosks".*the nearest is 48,80, 10 m from it: drive there and walk the rest/);
  assert.equal(no.try.act, 'drive:48,80');
  w.spot = () => ({ none: true, at: null });
  assert.match(refusal(() => driveAct('the kiosks', w)).message, /rise and walk there/);
});

const KIOSKS = { name: 'the kiosks', id: 'k', at: [100, 0], place: [105, 0], region: true };

test('no way found in time: once more to the edge of the place, and then said in plain words', () => {
  const edges = [], d = drive({ goal: KIOSKS, edge: (_, at) => { edges.push(at); return [90, 5]; } });
  d.k.answered(1, 2, 'no-way-in-time', 'none was found in time');
  assert.deepEqual([d.sent, d.said, edges], [[[90, 5]], [], [[0, 0]]]);
  d.k.answered(d.last(), 2, 'no-way-in-time', 'none was found in time');
  assert.equal(d.sent.length, 1, 'one more try, not two');
  assert.deepEqual(d.said[0].slice(0, 2), [1, 'no-way-in-time']);
  assert.match(d.said[0][2], /no way to "the kiosks", nor to its edge on this side, was found in time\. Ask for .*act drive:<place>, or act rise and walk there/);
  const none = drive({ goal: KIOSKS });
  none.k.answered(1, 2, 'no-way-in-time', 'none was found in time');
  assert.deepEqual([none.sent, none.said[0][1]], [[], 'no-way-in-time'], 'no spot at the edge: refused at the first answer');
});

test('a spot the world names far from the place is not driven to: the edge first, then it is said with the way to it', () => {
  const d = drive({ goal: KIOSKS, edge: () => [90, 5], gap: (_, [x]) => Math.max(0, 95 - x) });
  d.k.answered(1, 2, 'no-way-for-its-size', 'it can come to (60.0, 0.0) m, the nearest place a way was found to');
  assert.deepEqual([d.sent, d.said], [[[90, 5]], []]);
  d.k.answered(d.last(), 2, 'no-way-in-time', 'none was found in time');
  assert.equal(d.sent.length, 1);
  assert.match(d.said[0][2], /The nearest it can come to is 60,0, 35 m from it: act drive:60,0 and walk the rest, or act rise and walk there/);
  const by = drive({ goal: KIOSKS, edge: () => [90, 5], gap: (_, [x]) => Math.max(0, 95 - x) });
  by.k.answered(1, 2, 'no-way-for-its-size', 'it can come to (91.0, 0.0) m, the nearest place a way was found to');
  assert.deepEqual(by.sent, [[91, 0]], 'beside the place: as before');
});

test('a drive to a place with an outline is judged by the place, not by the spot in it', () => {
  const to = (at, gap, more = {}) => { const d = drive({ goal: KIOSKS, gap: () => gap }); d.k.answered(1, 1, '-', ''); Object.assign(d.k.current(), more); Object.assign(d.v, { moving: true, endsInS: 9 }); d.tick(); Object.assign(d.v, { moving: false, at }); d.tick(); return d.said.at(-1); };
  assert.equal(to([112, 0], 0)[1], 'completed', '12 m from the spot, but in the place');
  assert.match(to([92, 0], 3)[2], /^beside "the kiosks", 3 m from its edge, as near as it has room for/);
  assert.match(to([96, 0], 6)[2], /^beside "the kiosks", 6 m from its edge/, 'by the spot the drive chose');
  assert.deepEqual([to([70, 0], 25)[1], to([70, 0], 25, { near: true })[1]], ['stopped-short', 'stopped-short'], '25 m off is not there, whatever it was sent to');
  assert.match(to([70, 0], 25, { near: true })[2], /it stands 25 m short of "the kiosks", the nearest a way was found to from where it set off\. It stands at 70,0.*Next: act drive:k once more from here, or act rise and walk the rest/);
});

// The case Astra measured: from 62,12 the world named 61.6,34.2, outside the gardens and 25 m from the spot in them.
test('put down at the nearest spot the world named, outside the place, it has not arrived', () => {
  const garden = { name: 'the gardens', id: 'g', at: [53, 57.5], place: [53, 57.5], region: true };
  const gap = (_, [x, z]) => Math.hypot(Math.max(28 - x, 0, x - 78), Math.max(40 - z, 0, z - 75));
  const d = drive({ goal: garden, gap, edge: () => null });
  d.v.at = [62, 12];
  d.k.answered(1, 2, 'no-way-in-time', 'it can come to (61.6, 34.2) m, the nearest place a way was found to');
  assert.deepEqual(d.sent, [[61.6, 34.2]]);
  d.k.answered(d.last(), 1, '-', ''); d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at: [61.6, 34.2] }); d.tick();
  assert.equal(d.said.at(-1)[1], 'stopped-short');
  assert.match(d.said.at(-1)[2], /it stands 6 m short of "the gardens".*Next: act drive:g once more from here/);
  // the same for a second try at the edge, which is a spot of the drive's own
  const e = drive({ goal: garden, gap, edge: () => [26, 39] });
  e.k.answered(1, 2, 'no-way-in-time', ''); e.k.answered(e.last(), 1, '-', ''); e.v.moving = true; e.tick(); Object.assign(e.v, { moving: false, at: [24, 36] }); e.tick();
  assert.match(e.said.at(-1)[2], /^beside "the gardens", 6 m from its edge/);
});

test('a road is come to anywhere on it, and is gone on to by its point: its id, said on the road, is its farther end', () => {
  const w = world({ 11: 1 }, { at: [0, 60] }), { goal } = driveAct('main road', w), way = w.rows.get(id(1)), gap = (_, at) => gapToWay(way, at);
  assert.deepEqual([goal.at, goal.way], [[0, 0], 'on']);
  const put = (at) => { const d = drive({ goal, gap }); d.v.at = [0, 60]; d.k.answered(1, 2, 'place-taken', `it can come to (${at[0]}.0, ${at[1]}.0) m`); d.k.answered(d.last(), 1, '-', ''); d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at }); d.tick(); return d.said.at(-1); };
  assert.deepEqual(put([15, 2]).slice(1), ['completed', 'at "Main Road", as near as it has room for. It stands at 15,2. Next: act rise to get out, or act drive:<the next place>']);
  assert.match(put([15, 20])[2], /it stands 25 m short of "Main Road".*Next: act rise and walk the rest/);
  // Told on the road to go to it, its farther end is meant: standing on it is not that.
  w.rows.get(id(3)).at = [15, 2];
  const end = driveAct('main road', w).goal, e = drive({ goal: end, gap });
  assert.deepEqual([end.at[0], end.way], [-200, 'end']);
  e.k.answered(1, 1, '-', ''); e.v.moving = true; e.tick(); Object.assign(e.v, { moving: false, at: [-100, 2] }); e.tick();
  assert.match(e.said.at(-1)[2], /it stands 100 m short of "Main Road".*Next: act drive:-200,-?1\.75 to go on/);
});

test('cars parked before a house: the next one stops along the road and is there; far down the road it is not', () => {
  const goal = { name: 'the inn', id: 'i', at: [100, 0], place: [100, 14] };
  const put = (at, reason = 'place-taken') => { const d = drive({ goal }); d.k.answered(1, 2, reason, `if it can come to (${at[0]}.0, ${at[1]}.0) m`); d.k.answered(d.last(), 1, '-', ''); d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at }); d.tick(); return d.said.at(-1); };
  assert.match(put([88, 0])[2], /^at "the inn", as near as it has room for\. It stands at 88,0/);
  assert.equal(put([110, 8])[1], 'completed', 'beside the house, nearer to it than its stop');
  assert.deepEqual([put([70, 0])[1], put([70, 0], 'no-way-in-time')[1]], ['stopped-short', 'stopped-short']);
  assert.match(put([70, 0])[2], /Next: act rise and walk the rest, or act drive:<another place>$/, 'no room there: asked again it is refused again');
  assert.match(put([70, 0], 'no-way-in-time')[2], /Next: act drive:i once more from here/);
});

test('a house no road comes by: at its front the car is there, though its middle is farther than a stop may be', () => {
  const goal = { name: 'the inn', id: 'i', at: [100, 0], place: [100, 0] };
  const put = (at) => { const d = drive({ goal }); d.k.answered(1, 2, 'no-way-for-its-size', `if it can come to (${at[0]}, ${at[1].toFixed(1)}) m`); d.k.answered(d.last(), 1, '-', ''); d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at }); d.tick(); return d.said.at(-1); };
  assert.deepEqual(put([100, 6.5]).slice(1), ['completed', 'at "the inn", as near as it has room for. It stands at 100,6.5, 6.5 m S of "the inn". Next: act rise to get out, or act drive:<the next place>']);
  assert.match(put([100, 14])[2], /^it stands 14 m short of "the inn"/);
});

test('stopped short far from anything named, the point it stands at is said', () => {
  const heard = [], d = drive({ ended: (_, e) => heard.push(e) });
  d.k.answered(1, 1, '-', ''); d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at: [40, 0] }); d.tick();
  assert.deepEqual([heard[0].reason, heard[0].there], ['stopped-short', '40,0']);
});

test('where it stands is not known: it has not arrived, and no place is said for it', () => {
  const heard = [], d = drive({ ended: (_, e) => heard.push(e) });
  d.k.answered(1, 1, '-', ''); d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at: null }); d.tick();
  assert.deepEqual([heard[0].reason, heard[0].there], ['stopped-short', undefined]);
});

test('a car stopped in the place is in it: never 0 m short of it, whoever stopped it or got out', () => {
  const stopped = (act, gap = 0) => { const d = drive({ goal: KIOSKS, gap: () => gap }); d.inIt.set('Bo', true); d.k.answered(1, 1, '-', ''); Object.assign(d.v, { moving: true, endsInS: 9 }); d.tick(); act(d); Object.assign(d.v, { moving: false, at: [70, 0], steer: { does: 'short', who: null } }); d.tick(); return d.said.find(([s, w]) => s === 1 && w !== 'going'); };
  assert.match(stopped(() => {})[2], /^at "the kiosks"\. It stands at 70,0/);
  assert.match(stopped((d) => { d.inIt.set('Bo', false); d.tick(); })[2], /^at "the kiosks"/);
  assert.match(stopped((d) => { d.k.stops({ sequence: 50, car: 'car' }); d.k.answered(50, 1, '-', ''); })[2], /^at "the kiosks"/);
  assert.match(stopped(() => {}, 25)[2], /^it stands 25 m short of "the kiosks": a rider told it to stop/, 'outside it is as before');
});

test('the nearest spot the world names is said only where it is nearer than the car stands', () => {
  const d = drive({ goal: KIOSKS, gap: (_, [x]) => Math.max(0, 95 - x) });
  d.v.at = [60, 0];
  d.k.answered(1, 2, 'no-way-for-its-size', 'it can come to (60.4, 0.0) m, the nearest place a way was found to');
  assert.doesNotMatch(d.said[0][2] ?? '', /act drive:60/);
});

test('a car that has no room at the place, or no way wide enough to it, and stands as near as it can come is told so, never the world\'s own next command', () => {
  for (const why of ['it has no room at (100.0, 0.0) m; next: carrier:steer to the nearest place that has, if it can come to (91.8, 0.0) m', 'it can come to (91.8, 0.0) m, the nearest place a way was found to']) {
    const d = drive({}); d.v.at = [92, 0];
    d.k.answered(1, 2, 'no-way-for-its-size', why);
    assert.deepEqual(d.said, [[1, 'no-way-for-its-size', 'it can come no nearer to "the inn" than about where it stands, 8 m from it: act rise and walk the rest, or act drive:<another place>']], why);
  }
});

test('at a place with an outline the nearest spot is measured from the place, not from the point in it that was asked for', () => {
  const goal = { name: 'the lake', id: 'l', at: [60, 0], region: true }, gap = (_, p) => Math.max(0, 52 - p[0], p[0] - 148);
  const put = (at, near) => { const d = drive({ goal, gap }); d.v.at = at; const n = d.sent.length; d.k.answered(1, 2, 'no-way-for-its-size', `it has no room at (60.0, 0.0) m; next: carrier:steer to the nearest place that has, if it can come to (${near}.0, 0.0) m`); return { on: d.sent.length > n, said: d.said.at(-1)?.[2] }; };
  assert.deepEqual(put([32, 0], 100), { on: true, said: undefined }, 'in the place, farther along it: it drives there');
  assert.match(put([42, 0], 40).said, /^it can come no nearer to "the lake" than about where it stands, 10 m from it: act rise and walk/);
  assert.match(put([70, 0], 120).said, /^it stands at "the lake" already and can come no nearer to the spot it was sent to: act rise to get out, or/);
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

test('no room at the goal: it goes to the nearest place the world names, and says that it is not there', () => {
  const d = drive();
  d.k.answered(1, 2, 'no-way-for-its-size', 'it can come to (80.0, 0.0) m, the nearest place a way was found to');
  assert.deepEqual(d.sent, [[80, 0]]);
  d.k.answered(d.last(), 1, '-', '');
  d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at: [80, 0] }); d.tick();
  assert.equal(d.said.at(-1)[1], 'stopped-short');
  assert.match(d.said.at(-1)[2], /it stands 20 m short of "the inn", the nearest a way was found to.*Next: act rise and walk the rest, or act drive:<another place>/);
});

test('a place by its name is come to where there is room by it, a point in metres and the end of a leg are that point', () => {
  const inn = { name: 'the inn', id: id(2), at: [100, 0] }, far = 'more than 1200 m';
  assert.deepEqual([nearFor(inn), nearFor({ name: '100,0', at: [100, 0] })], [THERE_M, undefined]);
  for (const [goal, last] of [[inn, THERE_M], [{ name: '100,0', at: [100, 0] }, undefined]]) {
    const d = drive({ goal, legs: () => [[40, 0], [100, 0]] });
    d.k.answered(1, 2, 'out-of-bounds', far); d.k.answered(d.last(), 1, '-', '');
    Object.assign(d.v, { moving: true, endsInS: 7, steer: { does: 'goes' } }); d.tick();
    assert.deepEqual([d.sent, d.nears], [[[40, 0], [100, 0]], [undefined, last]], goal.name);
    // Asked again after a moment it is the same steer.
    d.k.answered(d.last(), 2, 'somebody-getting-on', 'wait'); Object.assign(d.v, { moving: false, at: [40, 0], steer: null }); d.tick(3000);
    assert.deepEqual([d.sent.at(-1), d.nears.at(-1)], [[100, 0], last]);
  }
  // Another stood nearer: it is there all the same, and says how far off it stands.
  const d = drive({ goal: inn });
  d.k.answered(1, 1, '-', ''); d.v.moving = true; d.tick(); Object.assign(d.v, { moving: false, at: [96, 0] }); d.tick();
  assert.deepEqual(d.said.at(-1).slice(0, 2), [1, 'completed']);
  assert.match(d.said.at(-1)[2], /^at "the inn", as near as it has room for\. It stands at 96,0, 4 m W of "the inn"\. Next: act rise/);
});

test('others came there first: it goes to the nearest place with room the world names, or the drive is refused as the world says it', () => {
  const inn = { name: 'the inn', id: id(2), at: [100, 0] }, d = drive({ goal: inn });
  d.k.answered(1, 2, 'place-taken', 'others come to stand there; next: carrier:steer to the nearest place farther off, if it can come to (90.0, 3.0) m');
  assert.deepEqual([d.sent, d.nears], [[[90, 3]], [THERE_M]], 'near that one too: another may be told the same');
  const e = drive({ goal: inn });
  e.k.answered(1, 2, 'place-taken', 'others come to stand there; next: carrier:steer to another place');
  assert.deepEqual([e.sent, e.said], [[], [[1, 'place-taken', 'others come to stand there; next: carrier:steer to another place']]]);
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
  assert.match(d.said.at(-1)[2], /40 m short of "the inn": Bo was in its way/);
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
  assert.deepEqual(d.said.at(-1), [9, 'no-way-for-its-size', 'no way there. It braked for that: once it stands, act drive:100,0 goes on to "the inn"']);
  Object.assign(d.v, { moving: false, at: [60, 0], steer: { does: 'short', who: null } }); d.tick();
  assert.equal(d.said.at(-1)[1], 'stopped-short');
  assert.match(d.said.at(-1)[2], /40 m short of "the inn": it braked for the way to "the pier", and there is none/);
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
  assert.match(drivenWords(on, { moving: false, by: 'by "The Inn"' }), /at the wheel of "Open Car", which stands by "The Inn": act drive:<place>/);
  assert.match(drivenWords(rider, { moving: true }), /Ada drives; to get out, ask for a stop or act carrier:stop:/);
  assert.equal(standsBy(w.rows, [100, 2], w.placeAt), 'on "Main Road", by "The Inn"');
  assert.equal(standsBy(w.rows, [0, 190], w.placeAt), null);
  assert.match(drivenWords({ ...rider, driver: null }, { moving: false }), /nobody sits at the wheel \(act ride:[^)]+ takes it\)/);
  for (const o of [on, rider]) assert.doesNotMatch(drivenWords(o, { moving: true, by: 'on Main Road' }), /your owner/);
});

/** A drive of three legs that stands at the end of its first, with Bo and Cy in it since it set off. */
function between() {
  const d = drive({ legs: () => [[40, 0], [70, 0], [100, 0]] });
  d.inIt.set('Bo', true); d.inIt.set('Cy', true);
  d.k.answered(1, 2, 'out-of-bounds', 'more than 1200 m'); d.k.answered(d.last(), 1, '-', '');
  Object.assign(d.v, { moving: true, endsInS: 30, steer: { does: 'goes' } }); d.tick();
  Object.assign(d.v, { moving: false, at: [40, 0], steer: null });
  return d;
}

test('who got out while it stood between two legs is not driven away from, and the driver is told who', () => {
  const d = between(); d.inIt.set('Bo', false); d.tick();
  assert.deepEqual(d.sent, [[40, 0]], 'the next leg is not sent');
  assert.deepEqual(d.said.at(-1).slice(0, 2), [1, 'stopped-short']);
  assert.match(d.said.at(-1)[2], /60 m short of "the inn": Bo got out on the way, so it did not go on\. It stands at 40,0, 60 m W of "the inn"\. Next: ask Bo by name to get in again, then act drive:100,0; or, if Bo stays here, act drive:100,0 now/);
  assert.equal(d.k.current(), null);
  // out while the world looks for the next leg's way: that steer is called back, and what is answered to it is nobody's news
  const e = between(); e.tick(); assert.equal(e.sent.length, 2);
  e.inIt.set('Bo', false); e.inIt.set('Cy', false); e.tick();
  assert.deepEqual([e.braked, e.said.at(-1)[1]], [['car'], 'stopped-short']);
  assert.match(e.said.at(-1)[2], /: Bo and Cy got out/);
  const told = e.said.length;
  assert.deepEqual([e.k.answered(e.last(), 2, 'steer-overtaken', ''), e.k.answered(901, 2, 'not-moving', ''), e.said.length], [true, true, told]);
  // out just as it set off again: it brakes, and the drive ends once it stands
  const f = between(); f.tick(); f.k.answered(f.last(), 1, '-', ''); f.inIt.set('Bo', false); Object.assign(f.v, { moving: true, endsInS: 9, steer: { does: 'goes' } }); f.tick();
  assert.deepEqual([f.braked, f.said.length], [['car'], 1]);
  Object.assign(f.v, { moving: false, at: [46, 0], steer: { does: 'short', who: null } }); f.tick();
  assert.match(f.said.at(-1)[2], /54 m short of "the inn": Bo got out/);
});

test('with everybody in it goes on by itself, and one who left the world holds nobody up', () => {
  const d = between(); d.inIt.delete('Cy'); d.tick();
  assert.deepEqual([d.sent.at(-1), d.said.length, d.braked.length], [[70, 0], 1, 0]);
  assert.ok(d.logged.some((l) => /stands between two legs/.test(l)));
});

test('a stop said while it stands between two legs ends the drive, though the world had nothing to stop', () => {
  const d = between();
  d.k.stops({ sequence: 50, car: 'car' });
  assert.equal(d.k.answered(50, 2, 'not-moving', 'it stands and stays'), true);
  assert.deepEqual(d.said.slice(1).map((s) => s.slice(0, 2)), [[1, 'stopped-short'], [50, 'completed']]);
  d.tick(); assert.deepEqual(d.sent, [[40, 0]], 'and it does not go on');
});

test('between two legs nobody is told that it stands: the driver reads that it goes on, a rider that it may', () => {
  const w = world({ 11: 1, 12: 2 }), on = drivenAt(w.rows, id(11), w), rider = drivenAt(w.rows, id(12), w);
  const mine = drivenWords(on, { moving: false, by: 'on Main Road', drive: { name: 'the inn' } });
  assert.match(mine, /driving to "the inn": it waits a moment for the way, now on Main Road, and drives on by itself\. To let somebody out here, act carrier:stop:\S+ first/);
  assert.doesNotMatch(mine, /stands/);
  const theirs = drivenWords(rider, { moving: false, by: 'on Main Road', fresh: true });
  assert.match(theirs, /came to stand just now on Main Road; Ada drives and may go on in a moment: stay in it/);
  assert.match(drivenWords(rider, { moving: false }), /which stands; Ada drives: act rise gets out/);
});

// The outing of 25 December (soulsimulation/soulsimulation#4932): the driver was thinking for some seconds, the car set off,
// and half a second later both riders were told to get out here.
test('a rider is told that it stands only while it does: the world is asked first, and one that has set off says nothing', async () => {
  const told = [], on = { car: 'car', wheel: false, moving: true, short: false, driver: 'Ada' };
  let world = () => true;
  const w = rideWatch({ ride: () => ({ ...on }), current: async () => world(), stands: (r) => told.push(r.driver) });
  await w.look(0);
  on.moving = false;
  for (const t of [1000, 6000, 12_900]) await w.look(t);
  assert.deepEqual(told, [], 'a stand between two legs is none');
  // it set off a moment ago, and the copy does not say so before it has asked
  world = () => { on.moving = true; return true; };
  await w.look(13_100);
  assert.deepEqual(told, [], 'it goes: nothing to get out of');
  on.moving = false; world = () => false;
  await w.look(20_000); await w.look(32_100);
  assert.deepEqual(told, [], 'the world was not heard');
  world = () => true;
  await w.look(32_600); await w.look(33_000);
  assert.deepEqual(told, ['Ada'], 'told once, as it stands');
  // stopped short: at once, and to nobody who got out while the world was asked
  on.moving = true; await w.look(40_000); Object.assign(on, { moving: false, short: true });
  await w.look(41_000); await w.look(43_600);
  assert.deepEqual(told, ['Ada', 'Ada']);
  on.moving = true; await w.look(50_000); on.moving = false; await w.look(51_000);
  world = () => { on.wheel = true; return true; };
  await w.look(53_600);
  assert.equal(told.length, 2, 'who took the wheel meanwhile is told nothing');
});

test('the next leg is given once the copy shows the one just taken, not by the end of the one before', () => {
  const d = drive({ legs: () => [[400, 0], [700, 0], [1000, 0]] });
  d.k.answered(1, 2, 'out-of-bounds', 'more than 1200 m'); d.k.answered(d.last(), 1, '-', '');
  Object.assign(d.v, { moving: true, endsInS: 8, steer: { does: 'goes', to: [400, 0] } }); d.tick();
  assert.deepEqual(d.sent.at(-1), [700, 0]);
  d.k.answered(d.last(), 1, '-', ''); d.v.endsInS = 6; d.tick();
  assert.equal(d.sent.length, 2, 'the copy still shows the way to 400: its end is not the end of this one');
  Object.assign(d.v, { endsInS: 39, steer: { does: 'goes', to: [700, 0] } }); d.tick(); assert.equal(d.sent.length, 2);
  d.v.endsInS = 8; d.tick(); assert.deepEqual(d.sent.at(-1), [1000, 0]);
});

test('who gets out at the place itself ends the drive as any', () => {
  const d = drive(); d.inIt.set('Bo', true); d.k.begin({ sequence: 1, car: 'car', goal: { name: 'the inn', at: [100, 0] } });
  d.k.answered(1, 1, '-', ''); d.v.moving = true; d.tick();
  Object.assign(d.v, { moving: false, at: [99, 0] }); d.inIt.set('Bo', false); d.tick();
  assert.deepEqual(d.said.at(-1).slice(0, 2), [1, 'completed']);
  assert.deepEqual(d.braked, []);
});

/** Under way on the first of three legs, near its end; the copy still says that it goes. */
function onLeg() {
  const d = drive({ legs: () => [[40, 0], [70, 0], [100, 0]] });
  d.k.answered(1, 2, 'out-of-bounds', 'more than 1200 m'); d.k.answered(d.last(), 1, '-', '');
  Object.assign(d.v, { moving: true, at: [30, 0], endsInS: 30, steer: { does: 'goes', to: [40, 0] } }); d.tick();
  d.v.endsInS = 7;
  return d;
}
const stands = (d) => { Object.assign(d.v, { moving: false, at: [38, 0], endsInS: null, steer: { does: 'short', who: null } }); for (let i = 0; i < 12; i++) d.tick(); };
const ends = (d) => d.said.filter((s) => s[1] !== 'going').map((s) => s.slice(0, 2));

test('a stop is never undone: a first steer that waits to be asked again is not', () => {
  const d = drive();
  d.k.answered(1, 2, 'somebody-getting-on', 'wait 2 s'); d.tick();
  d.k.stops({ sequence: 5, car: 'car' });
  assert.equal(d.k.answered(5, 2, 'not-moving', 'it stands and stays'), false);
  for (let i = 0; i < 12; i++) d.tick();
  assert.deepEqual([d.sent, d.said, d.k.current()], [[], [[1, 'stopped', 'you stopped it before it set off']], null]);
  // refused for the moment, or as too far for one steer, only after the stop was said: not asked again either
  for (const why of ['somebody-getting-on', 'out-of-bounds']) {
    const e = drive({ legs: () => [[40, 0], [100, 0]] });
    e.k.stops({ sequence: 5, car: 'car' }); e.k.answered(5, 2, 'not-moving', ''); e.k.answered(1, 2, why, ''); for (let i = 0; i < 12; i++) e.tick();
    assert.deepEqual([e.sent, ends(e)], [[], [[1, 'stopped']]], why);
  }
});

test('a stop is never undone: a rider\'s, while the next leg waits to be asked again', () => {
  const d = onLeg(); d.tick();
  assert.equal(d.sent.length, 2);
  d.k.answered(d.last(), 2, 'stopping', 'it is stopping'); d.v.steer = { does: 'stops', to: [40, 0] };
  for (let i = 0; i < 6; i++) d.tick();
  stands(d);
  assert.deepEqual([d.sent.length, ends(d)], [2, [[1, 'stopped-short']]]);
});

test('a stop is never undone: the driver\'s own, as the next leg is asked for or about to be', () => {
  for (const asked of [true, false]) {
    const d = onLeg(); if (asked) d.tick();
    d.k.stops({ sequence: 50, car: 'car' }); d.tick(200);
    if (asked) d.k.answered(d.last(), 2, 'stopping', '');
    d.k.answered(50, 1, '-', ''); d.v.steer = { does: 'stops', to: [40, 0] }; for (let i = 0; i < 6; i++) d.tick();
    stands(d);
    assert.deepEqual([d.sent.length, ends(d)], [asked ? 2 : 1, [[1, 'stopped-short'], [50, 'completed']]], `asked: ${asked}`);
  }
  // it came to the end of its leg just as it braked, so the world left no word of a stop on it
  const e = onLeg(); e.k.stops({ sequence: 50, car: 'car' }); e.k.answered(50, 1, '-', '');
  Object.assign(e.v, { moving: false, at: [40, 0], endsInS: null, steer: null }); for (let i = 0; i < 12; i++) e.tick();
  assert.deepEqual([e.sent.length, ends(e)], [1, [[1, 'stopped-short'], [50, 'completed']]]);
  // said at a stand between two legs, and a beat passes before the world answers
  const f = between(); f.k.stops({ sequence: 50, car: 'car' }); f.tick(); f.k.answered(50, 2, 'not-moving', ''); for (let i = 0; i < 12; i++) f.tick();
  assert.deepEqual([f.sent.length, ends(f)], [1, [[1, 'stopped-short'], [50, 'completed']]]);
});

test('a stop is never undone: another place that waits to be asked again is not driven to', () => {
  const d = drive();
  d.k.answered(1, 1, '-', ''); Object.assign(d.v, { moving: true, at: [30, 0], endsInS: 60, steer: { does: 'goes', to: [100, 0] } }); d.tick();
  d.k.begin({ sequence: 9, car: 'car', goal: { name: 'the pier', at: [0, 90] } }); d.k.answered(9, 2, 'way-search-off', 'not now'); d.tick();
  d.k.stops({ sequence: 50, car: 'car' }); d.k.answered(50, 1, '-', ''); d.v.steer = { does: 'stops', to: [100, 0] }; d.tick();
  stands(d);
  assert.deepEqual([d.sent, ends(d)], [[], [[9, 'stopped'], [1, 'stopped-short'], [50, 'completed']]]);
});

test('a stop is never undone: two places said before anything set off, neither is driven to', () => {
  // the first is farther than one steer reaches, so it is the client that asks for its first leg
  const two = () => {
    const d = drive({ legs: () => [[40, 0], [70, 0], [100, 0]] });
    d.k.answered(1, 2, 'out-of-bounds', 'more than 1200 m'); d.tick();
    d.k.begin({ sequence: 9, car: 'car', goal: { name: 'the pier', at: [0, 90] } }); d.k.answered(d.last(), 2, 'steer-overtaken', ''); d.tick();
    return d;
  };
  const d = two();
  d.k.stops({ sequence: 50, car: 'car' }); assert.equal(d.k.answered(50, 2, 'not-moving', ''), false); d.k.answered(9, 2, 'steer-overtaken', '');
  for (let i = 0; i < 12; i++) d.tick();
  assert.deepEqual([d.sent, d.said, d.k.current()], [[[40, 0]], [[9, 'stopped', 'you stopped it before it set off'], [1, 'stopped', 'you stopped it before it set off']], null]);
  // a rider said it: all the driver's client hears is that the world let go of the steer
  const e = two(); e.k.answered(9, 2, 'steer-overtaken', ''); for (let i = 0; i < 12; i++) e.tick();
  assert.deepEqual([e.sent, ends(e), e.k.current()], [[[40, 0]], [[9, 'stopped'], [1, 'stopped']], null]);
  assert.match(e.said[0][2], /^somebody in it stopped it/);
});

test('a stop is never undone: a rider\'s, while another place waits to be asked again', () => {
  const d = drive();
  d.k.answered(1, 1, '-', ''); Object.assign(d.v, { moving: true, at: [30, 0], endsInS: 60, steer: { does: 'goes', to: [100, 0] } }); d.tick();
  d.k.begin({ sequence: 9, car: 'car', goal: { name: 'the pier', at: [0, 90] } }); d.k.answered(9, 2, 'way-search-off', 'not now');
  d.v.steer = { does: 'stops', to: [100, 0], who: null }; for (let i = 0; i < 6; i++) d.tick();
  assert.deepEqual(d.sent, [], 'not asked again as it brakes');
  stands(d);
  assert.deepEqual([d.sent, ends(d)], [[], [[9, 'stopped'], [1, 'stopped-short']]]);
  // the copy is behind: it still shows the stand before the first drive set off, which stops nothing
  const e = drive(); Object.assign(e.v, { steer: { does: 'short', to: [5, 0], who: null } }); e.k.answered(1, 1, '-', '');
  e.k.begin({ sequence: 9, car: 'car', goal: { name: 'the pier', at: [0, 90] } }); e.k.answered(9, 2, 'way-search-off', 'not now'); for (let i = 0; i < 4; i++) e.tick();
  assert.deepEqual([e.sent, ends(e)], [[[0, 90]], []]);
});

test('a stop is never undone: a leg refused only after it was said is not asked for another way', () => {
  // the nearest place there is room for instead
  const d = onLeg(); d.tick(); d.k.stops({ sequence: 50, car: 'car' });
  d.k.answered(d.last(), 2, 'no-way-for-its-size', 'it can come to (60.0, 0.0) m, the nearest place a way was found to');
  assert.equal(d.sent.length, 2, 'no nearer place');
  d.k.answered(50, 1, '-', ''); stands(d);
  assert.deepEqual([d.sent.length, ends(d)], [2, [[1, 'stopped-short'], [50, 'completed']]]);
  // that nearest place itself, farther than one steer reaches: not by legs
  const e = drive({ legs: () => [[40, 0], [100, 0]] });
  e.k.answered(1, 2, 'out-of-bounds', 'more than 1200 m'); e.k.answered(e.last(), 1, '-', '');
  Object.assign(e.v, { moving: true, at: [30, 0], endsInS: 7, steer: { does: 'goes', to: [40, 0] } }); e.tick();
  e.k.answered(e.last(), 2, 'no-way-for-its-size', 'it can come to (90.0, 0.0) m, the nearest place a way was found to');
  assert.deepEqual(e.sent, [[40, 0], [100, 0], [90, 0]]);
  e.k.stops({ sequence: 50, car: 'car' }); e.k.answered(e.last(), 2, 'out-of-bounds', 'more than 1200 m');
  assert.equal(e.sent.length, 3, 'no legs');
  e.k.answered(50, 1, '-', ''); stands(e);
  assert.deepEqual([e.sent.length, ends(e)], [3, [[1, 'stopped-short'], [50, 'completed']]]);
});

test('a leg asked for again from a stand: standing in a copy that is behind its answer is not yet put down', () => {
  const d = drive({ legs: () => [[40, 0], [100, 0]] });
  d.k.answered(1, 2, 'out-of-bounds', 'more than 1200 m'); d.k.answered(d.last(), 1, '-', '');
  Object.assign(d.v, { moving: true, at: [30, 0], endsInS: 7, steer: { does: 'goes', to: [40, 0] } }); d.tick();
  d.k.answered(d.last(), 2, 'way-search-off', '');
  Object.assign(d.v, { moving: false, at: [40, 0], endsInS: null, steer: null }); for (let i = 0; i < 4; i++) d.tick();
  assert.deepEqual(d.sent, [[40, 0], [100, 0], [100, 0]]);
  d.k.answered(d.last(), 1, '-', ''); d.tick();
  assert.deepEqual(ends(d), [], 'the copy still shows the stand it set off from');
  Object.assign(d.v, { moving: true, at: [50, 0], endsInS: 7, steer: { does: 'goes', to: [100, 0] } }); d.tick();
  Object.assign(d.v, { moving: false, at: [100, 0], endsInS: null, steer: null }); d.tick();
  assert.deepEqual(ends(d), [[1, 'completed']]);
});

test('a next leg refused for the moment is asked for again once it stands, when nobody stopped it', () => {
  const d = onLeg(); d.tick(); d.k.answered(d.last(), 2, 'way-search-off', '');
  for (let i = 0; i < 6; i++) d.tick();
  assert.equal(d.sent.length, 2, 'not under way');
  Object.assign(d.v, { moving: false, at: [40, 0], endsInS: null, steer: null }); d.tick();
  assert.deepEqual(d.sent.slice(1), [[70, 0], [70, 0]]);
});

test('place names in suggested commands are quoted, and what goes on is named by its id', () => {
  const odd = 'Inn "x" $(a) $HOME `b`; c & d | e > f % g ! \\ h\nnext', safe = /^[\p{L}\p{N} .,'()-]*$/u;
  assert.match(nameWords(odd, id(2)), safe);
  assert.deepEqual([nameWords('Joe\'s Café'), nameWords('東京'), nameWords('"$`;\n', id(2))], ['Joe\'s Café', '東京', `(${id(2)})`]);
  const at = (seats, name = odd) => { const w = world(seats); Object.assign(w.rows.get(id(2)), { name }); return w; };
  const rider = refusal(() => driveAct(id(2), at({ 11: 2, 12: 1 }))).try.command, said = /^whisper \S+ "please drive to (.*)"$/.exec(rider);
  assert.match(said[1], safe); assert.ok(said[1].endsWith(`(${id(2)})`), rider);
  assert.equal(refusal(() => driveAct(id(2), at({ 11: 2, 12: 1 }, 'The Inn'))).try.command, `whisper ${id(12)} "please drive to The Inn"`);
  const none = at({ 11: 1 }); none.rows.get(id(2)).at = null;
  assert.equal(refusal(() => driveAct(id(2), none)).try.command, `inspect ${id(2)}`);
  assert.equal(refusal(() => driveAct(odd, world({ 11: 1 }))).try.command, 'context', 'not the words that just found nothing');
  const d = drive(); d.k.begin({ sequence: 1, car: 'car', goal: { name: odd, id: id(2), at: [100, 0] } });
  d.k.answered(1, 1, '-', ''); d.v.moving = true; d.tick(); stands(d);
  assert.ok(d.said.at(-1)[2].includes(`Next: act drive:${id(2)} to go on`), d.said.at(-1)[2]);
});

test('a point is read with a space after its comma, and in brackets', () => {
  for (const w of ['drive:12.5, -40', 'drive:(12.5,-40)', 'drive to 12.5 , -40']) assert.equal(driveWords(w), '12.5,-40', w);
});

test('where the world drives nothing on the ground, a drive is refused with the walk', () => {
  const w = { ...world(), drives: false }, out = refusal(() => driveAct('the inn', w));
  assert.deepEqual([out.code, out.try.act], ['drive-not-here', `walk:${id(2)}`]);
  assert.equal(refusal(() => driveAct('the inn', { ...world({ 11: 1 }), drives: false })).try.act, 'rise');
});

// soulsimulation/soulsimulation#10926: a bus goes from stop to stop while somebody sits at its wheel, and nowhere else.
test('drive:<the bus> takes its wheel; aboard it, a place is a stop to get off at', () => {
  const BUS = { slots: { seat_1: {}, seat_4: {} }, ride: { line: { driver: 'seat_4' } },
    forms: { board: { effects: [{ change: 'reparent', what: 'actor', into: { arg: 'seat' } }] }, take_the_wheel: { effects: [{ change: 'reparent', what: 'actor', into: 'seat_4' }] } } };
  const street = (seats, more = []) => {
    const w = world(), bus = { id: id(30), name: 'Round Bus', kind: 'eden:open_bus', titled: true, at: [0, 0] }, hex = (n) => Uint8Array.from(Buffer.from(`${'0'.repeat(31)}1`, 'hex').toString('hex').match(/../g).map((h) => parseInt(h, 16)));
    Object.defineProperty(bus, 'calls', { value: new Map([[1, [[0, [hex(31), 31]], [1, [hex(32), 32]]]], [3, 1], ...more]) });
    for (const r of [bus, { id: id(31), name: 'Camp Stop', at: [0, 5] }, { id: id(32), name: 'Beach Stop', at: [90, 25] }]) w.rows.set(r.id, r);
    for (const n of Object.keys(seats)) w.rows.get(id(Number(n))).parent = id(30);
    const { entryOf } = w;
    return Object.assign(w, { entryOf: (r) => (r.id === id(30) ? BUS : entryOf(r)), slotOf: (b) => seats[Number(b.split('-')[1])] ?? null });
  };
  const at = (seats, row = 30) => { const w = street(seats); return lineDriver(w.rows.get(id(row)), w)?.id ?? null; };
  assert.deepEqual([at({ 11: 2 }), at({ 11: 1 }), at({ 11: 2 }, 3), at({}, 31)], [id(11), null, null, null], 'who drives it; a car and a stop are no such thing');
  assert.deepEqual(driveAct(id(30), street({})), { word: `take_the_wheel:${id(30)}` });
  const up = { command: `plan 'act rise' 'act take_the_wheel:${id(30)}'` }, seated = refusal(() => driveAct(id(30), street({ 11: 1 })));
  assert.deepEqual([seated.code, seated.message, seated.try], ['drive-wheel-free', 'nobody drives "Round Bus", and you are in another seat: rise at a stop, then take the wheel', up], 'no step from seat to seat reaches the wheel');
  const taken = refusal(() => driveAct(id(30), street({ 12: 2 })));
  assert.deepEqual([taken.code, taken.message, taken.try.act], ['drive-passenger', 'Bo drives "Round Bus": get on as a passenger where it stops', `board:${id(30)}`]);
  const rides = refusal(() => driveAct(id(30), street({ 11: 1, 12: 2 })));
  assert.deepEqual([rides.message, rides.try], ['Bo drives "Round Bus", and you are aboard: it goes from stop to stop, rise at one to get off', { command: 'look' }], 'nobody aboard is told to get on');
  // Bo has the wheel and is away (key 8, the line says nobody drives it): at a stop (key 2) and under way, aboard and on the ground.
  for (const [more, stays] of [[[[2, 0], [8, 2]], 'stands at its stop'], [[[8, 2]], 'stays at its next stop']]) {
    const why = `Bo has the wheel of "Round Bus" and is away, so it ${stays} until they are back or leave it`;
    for (const seats of [{ 11: 1, 12: 2 }, { 12: 2 }]) { const r = refusal(() => driveAct(id(30), street(seats, more))); assert.deepEqual([r.message, r.try], [why, { command: 'look' }]); }
    for (const to of ['the inn', '88,20']) assert.equal(refusal(() => driveAct(to, street({ 11: 1, 12: 2 }, more))).message, `${why}: rise at that stop and walk from there`);
    assert.match(refusal(() => driveAct(id(30), street({ 11: 2 }, more))).message, /^you sit at the wheel of "Round Bus"/, 'the driver just back');
  }
  assert.match(refusal(() => driveAct(id(30), street({ 11: 2 }))).message, /^you sit at the wheel of "Round Bus", and it goes from stop to stop by itself/);
  const there = refusal(() => driveAct('the inn', street({ 11: 2 })));
  assert.deepEqual([there.code, there.message], ['drive-line', 'you sit at the wheel of "Round Bus", and it goes from stop to stop by itself while you do: rise at "Beach Stop", its stop nearest to "The Inn"']);
  assert.equal(there.try.command, 'look', 'where it goes and when, a command there is');
  assert.match(refusal(() => driveAct('88,20', street({ 11: 2 }))).message, /^you sit at the wheel of "Round Bus", .* rise at "Beach Stop", its stop nearest to /, 'a point is a place too');
  const by = Object.assign(street({ 11: 2 }), { beside: () => ({ by: 5, side: 'S', of: id(32) }), pointBeside: () => ({ point: [90e6, 30e6], place: `5 m S of "Beach Stop" (${id(32)})` }) });
  assert.match(refusal(() => driveAct(`5 m S of ${id(32)}`, by)).message, /rise at "Beach Stop", its stop nearest to "?5 m S of/, 'and so is a place beside a thing');
  assert.equal(refusal(() => driveAct('88,20', street({ 11: 1 }))).code, 'drive-wheel-free');
  const rider = refusal(() => driveAct('the inn', street({ 11: 1 })));
  assert.deepEqual([rider.code, rider.try], ['drive-wheel-free', up]);
  assert.match(refusal(() => driveAct('the inn', street({ 11: 1, 12: 2 }))).message, /^Bo drives "Round Bus", which goes from stop to stop: rise at "Beach Stop"/);
});

test('soulsimulation#11390: a steer that names a car goes in that car or in none, and never becomes getting into another', () => {
  const two = (seats) => { const w = world(seats); w.rows.set(id(6), { id: id(6), name: 'Open Car', kind: 'eden:open_car', titled: true, at: [40, 0] }); return w; };
  const on = two({ 11: 1 });
  assert.equal(driveAct('the inn', { ...on, car: id(3) }).car, id(3), 'the one it sits in');
  const other = refusal(() => driveAct(id(2), { ...on, car: id(6) }));
  assert.equal(other.code, 'drive-wrong-vehicle');
  for (const n of [3, 6]) assert.ok(other.message.includes(`"Open Car" (${id(n)})`), 'both, each by its id: they bear one name');
  assert.ok(other.message.length <= 330, String(other.message.length));
  assert.equal(other.try.command, `plan 'act rise' 'act ride:${id(6)}' 'act steer:${id(6)} toward=${id(2)}'`);
  assert.equal(refusal(() => driveAct('', { ...on, car: id(6) })).code, 'drive-wrong-vehicle', 'with no place too');
  assert.equal(refusal(() => driveAct('12,5', { ...on, car: id(6) })).code, 'drive-wrong-vehicle', 'and to a point');
  // in nothing: told to take the wheel of the one named, not of the nearest
  const out = refusal(() => driveAct('the inn', { ...two({}), car: id(6) }));
  assert.deepEqual([out.code, out.try.command], ['drive-wrong-vehicle', `plan 'act ride:${id(6)}' 'act steer:${id(6)} toward=the inn'`]);
  assert.match(out.message, /you sit in nothing you can drive/);
  // a name that would end the command's quotes is left out of it
  for (const said of ["Ada's inn", "x'; echo hi; echo 'y", 'a "b"']) assert.deepEqual(refusal(() => driveAct(said, { ...two({}), car: id(6) })).try, { act: `ride:${id(6)}` }, said);
  // the place is itself a car: driven to where it stands, never got into; one under way, or the car itself, is no place
  const there = driveAct(id(6), { ...on, car: id(3) });
  assert.deepEqual([there.word, there.car, there.goal.id], [undefined, id(3), id(6)]);
  on.rows.get(id(6)).moving = true;
  assert.equal(refusal(() => driveAct(id(6), { ...on, car: id(3) })).code, 'drive-where');
  assert.equal(refusal(() => driveAct(id(3), { ...world({ 11: 2 }), car: id(3) })).code, 'drive-where', 'from another seat of it too');
  on.rows.get(id(6)).moving = false;
  // whatever is missing, the step offered keeps the car named and the place, the place a car too: from another seat of it
  assert.equal(refusal(() => driveAct(id(6), { ...two({ 11: 2 }), car: id(3) })).try.command, `plan 'act ride:${id(3)}' 'act steer:${id(3)} toward=${id(6)}'`);
  assert.match(refusal(() => driveAct('the moon', { ...on, car: id(3) })).message, new RegExp(`then steer:${id(3)} toward=<its id>$`));
  assert.deepEqual(driveAct(id(6), on), { word: `ride:${id(6)}` }, '`drive:<car>`, which names no other, still gets in');
});

// soulsimulation/soulsimulation#11280: a bus with no stops was said to go "from stop to stop by itself" while it stood.
test('a bus that has no stops says so, and how it gets some', () => {
  const BUS = { slots: { seat_1: {}, seat_4: {} }, ride: { line: { driver: 'seat_4', calls_at: ['eden:tram_stop'] } }, forms: { take_the_wheel: { effects: [{ change: 'reparent', what: 'actor', into: 'seat_4' }] } } };
  const street = (seats, why) => {
    const w = world(), bus = { id: id(30), name: 'Round Bus', kind: 'eden:open_bus', titled: true, at: [0, 0] }, { entryOf } = w;
    if (why) Object.defineProperty(bus, 'calls', { value: new Map([[5, Buffer.from(why[0])], [6, Buffer.from(why[1])]]) });
    w.rows.set(bus.id, bus);
    for (const n of Object.keys(seats)) w.rows.get(id(Number(n))).parent = id(30);
    return Object.assign(w, { entryOf: (r) => (r.id === id(30) ? BUS : entryOf(r)), slotOf: (b) => seats[Number(b.split('-')[1])] ?? null });
  };
  const few = ['line-few-stops', '1 of the 3 stops here stand beside its way on the side of its door, within 5200 mm of its middle; a line needs two'];
  const mend = '; a creator gives it stops, two or more beside its road on the side of its door: god place eden:tram_stop --in <ground id> --at x,z';
  for (const to of ['the inn', '88,20', id(30)]) for (const seats of [{ 11: 2 }, { 11: 1 }, { 11: 1, 12: 2 }]) {
    const none = refusal(() => driveAct(to, street(seats)));
    assert.deepEqual([none.code, none.message, none.try], ['drive-no-line', `"Round Bus" stands and goes nowhere: it has no stops yet${mend}; rise to get off`, { act: 'rise' }]);
    assert.equal(refusal(() => driveAct(to, street(seats, few))).message, `"Round Bus" stands and goes nowhere: ${few[1]}${mend}; rise to get off`, "the world's own words");
  }
  const tight = refusal(() => driveAct('the inn', street({ 11: 2 }, ['line-bend-too-tight', 'its way turns too tightly'])));
  assert.equal(tight.message, '"Round Bus" stands and goes nowhere: its way turns too tightly; rise to get off', 'more stops do not mend that');
  const beside = refusal(() => driveAct(id(30), street({ 12: 2 })));
  assert.deepEqual([beside.message, beside.try], [`"Round Bus" stands and goes nowhere: it has no stops yet${mend}`, { command: 'look' }], 'on the ground, with somebody at its wheel');
  assert.deepEqual(driveAct(id(30), street({})), { word: `take_the_wheel:${id(30)}` }, 'its wheel can be taken all the same');
});
