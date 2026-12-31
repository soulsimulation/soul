// soulsimulation/soulsimulation#11607: a place, a turn, a side, a length or an hour is read however it is written, by every god
// command; a word in its one form stays letter for letter, and a name or an id is left alone.
//   node --test src/creator/said.test.mjs
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { encode } from '../history/day.mjs';
import { hourOf, metresOf, minutesOf, pointOf, saidPlainly, sideOf, turnOf } from './said.mjs';
import { requestOf } from './souls-god.mjs';
import { SKY, weatherOps, worldOps } from './world.mjs';

const words = (...w) => saidPlainly(w).words.join(' ');

test('a point, in each way one writes it', () => {
  for (const said of ['3,-4', '(3, -4)', '[3,-4]', '3 -4', '3m,-4m', '3 m, -4 m', 'x=3 z=-4', 'z: -4, x: 3', '{x:3,z:-4}', '+3,-4.0']) assert.deepEqual(pointOf(said), { x: 3, z: -4 }, said);
  assert.deepEqual(pointOf('3,1.5,-4'), { x: 3, y: 1.5, z: -4 });
  assert.deepEqual(pointOf('x=3 y=1.5 z=-4'), { x: 3, y: 1.5, z: -4 }, 'a height only where one was written');
  for (const none of ['', '3', '3,', 'a,b', '4d4d4d-12', 'lamp 3', '3,4,5,6', 'x=3 y=4', '12:30', undefined, '3,4 lamp']) assert.equal(pointOf(none), null, String(none));
});

test('a turn: radians up to one whole turn, degrees with their sign or beyond it, and that is said', () => {
  assert.deepEqual([turnOf('1.5708').mdeg, turnOf('1.5708').said], [90000, undefined]);
  assert.deepEqual([turnOf('90').mdeg, /read as degrees/.test(turnOf('90').said)], [90000, true]);
  assert.deepEqual([turnOf('90deg').said, turnOf('-90°').mdeg, turnOf('450').mdeg, turnOf('5deg').mdeg, turnOf('3 rad').said], [undefined, -90000, 90000, 5000, undefined]);
  for (const none of ['north', '', '90,0', undefined]) assert.equal(turnOf(none), null);
});

test('sides, lengths, minutes and hours', () => {
  assert.deepEqual(['n', 'North', 'NE', 'north-east', 'south west', 'northwards', 'up', 'constructor'].map(sideOf), ['n', 'n', 'ne', 'ne', 'sw', 'n', null, null]);
  assert.deepEqual(['3', '3m', '3 metres', '180cm', '10 ft', '3 4', 'z'].map(metresOf), [3, 3, 3, 1.8, 3.048, null, null]);
  assert.deepEqual(['90', '90min', '2h', '1h30', '1.5 hours', '2 days', 'soon'].map(minutesOf), [90, 90, 120, 90, 90, 2880, null]);
  assert.deepEqual(['7:15', '07:15', '8pm', '2:30 pm', '12am', '14h30', 'noon', '14', '13pm', '24:00', '7:75'].map((t) => hourOf(t)), ['07:15', '07:15', '20:00', '14:30', '00:00', '14:30', '12:00', null, null, null, null]);
  assert.equal(hourOf('14', { alone: true }), '14:00');
});

test('the words of a command: the flag says what its value is, and nothing else is touched', () => {
  for (const [said, plain] of [
    ['place k --at (3, 4)', 'place k --at 3,4'], ['place k --at 3 4 --title x', 'place k --at 3,4 --title x'], ['place k --at=-3m,4m', 'place k --at -3,4'], ['place k 3,4', 'place k --at 3,4'], ['place k 3 4', 'place k --at 3,4'],
    ['place k --at 1,2 --facing North', 'place k --at 1,2 --facing n'], ['place k --near 5 6 --dist 2m', 'place k --near 5,6 --dist 2'], ['place k --path 0,0 10,0 10,8 --width 3 m', 'place k --path [[0,0],[10,0],[10,8]] --width 3'],
    ['move a 3,4', 'move a --at 3,4'], ['move a --to 3,4', 'move a --at 3,4'], ['move a --by 1 0', 'move a --by 1,0'], ['move a --yaw 1.5', 'move a --yaw 1.5 --by 0,0'], ['move a b --yaw 1.5', 'move a b --yaw 1.5 --by 0,0'], ['move a --up 1m', 'move a --by 0,1,0'], ['check move a (3,4)', 'check move a --at 3,4'],
    ['strike 3 4', 'strike 3,4'], ['where -- -112,38', 'where -112,38'], ['where --at 1,2', 'where 1,2'], ['clear 0 0 --size 3 x 4', 'clear 0,0 --size 3x4'], ['--creator c where 0 0', '--creator c where 0,0'],
    ['free 10 10 --near 0 0', 'free 10x10 --near 0,0'], ['free 10m x 10m 0,0', 'free 10x10 --near 0,0'], ['free 10x10 --near lamp', 'free 10x10 --near lamp'], ['clear 0,0 10x10', 'clear 0,0 --size 10x10'], ['where big oak', 'where big oak'], ['time --at 18:00', 'time 18:00'], ['build claim p --area 0 0 9 9', 'build claim p --area 0,0,9,9'],
    ['event g x --when 8 pm --for 2 hours', 'event g x --when 20:00 --for 120'], ['hours a --open 9-17 --open 10am-2pm@sat,sun', 'hours a --open 09:00-17:00 --open 10:00-14:00@sat,sun'],
    ['select --kind k --facing east', 'select --kind k --yaw 1.570796 --by 0,0'], ['select --kind k --facing 5,6', 'select --kind k --face 5,6'],
  ]) assert.equal(words(...said.split(' ')), plain, said);
  for (const same of [['place', 'k', '--at', '1.50,2', '--yaw', '1.5707963267948966'], ['move', '1', '2', '--by', '1,0'], ['place', 'k', '--near', 'lamp', '3'], ['about', 'a', '--title', '3 4'], ['history', '--at', 'kitchen'], ['place', 'k', '--along', 'x', '--row', '3'],
    ['hours', 'a', '--open', '9-5'], ['hours', 'a', '--open', '22:00-02:00'], ['build', 'claim', 'p', '--area', '0,0,9,9'], ['adopt', 'a.glb', '--up', 'z'], ['place', 'k', '--path', '[[0,0],[1,2]]'], ['batch', '[{"op":"place","at":[3,4]}]'], ['place', 'k', '--beside', '4d-1', '--facing', '4d-2'], ['place', 'k', '--build', 'b', '--step', 'walls'],
    ['look', 'a', '--out', 'x.png', '--size', '1280x720'], ['event', 'g', 'x', '--when', '123us'], ['move', 'a', '3', '--by', '1,1']]) assert.deepEqual(saidPlainly(same).words, same);
  assert.deepEqual(saidPlainly(['where', 'big', 'oak', '--page', 'x']).words, ['where', 'big oak', '--page', 'x'], 'a name of two words');
  assert.match(requestOf(['move', 'a', '--at', '3,4', '--yaw', '90']).read_as, /^--yaw 90 read as degrees/);
  assert.equal(requestOf(['move', 'a', '--at', '3,4', '--yaw', '90deg']).read_as, undefined);
});

/** A copy of a world that holds only its own node, its ground and a place on it, as `wire.Copy` answers. */
function copyOf(fields, ground = {}) {
  const records = new Map(), put = (m) => { const b = encode(m), h = createHash('sha256').update(b).digest('hex'); records.set(h, b); return Uint8Array.from(Buffer.from(h, 'hex')); };
  const id = (n) => [new Uint8Array(16).fill(0xab), n], f = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
  const square = put(new Map([[1, id(3)], [2, 'eden:place@1220cc'], [3, id(2)], [6, f({ 1: Buffer.from('square'), 11: [[0, 0], [4000, 0], [4000, 2000]] })]]));
  const open = put(new Map([[1, id(2)], [2, 'eden:ground@1220bb'], [3, id(1)], [6, f({ 24: 24_000, 25: [], ...ground })], [10, [square]]]));
  const root = put(new Map([[1, id(1)], [2, 'souls:place@1220aa'], [6, f({ 60: 86_400, 61: 0, 62: [[0, 0], [7_200_000_000, 3_600_000_000]], ...fields })], [10, [open]]]));
  return { roots: () => JSON.stringify({ local: Buffer.from(root).toString('hex') }), record: (h) => records.get(h) ?? null };
}

test('select --size: how many times as large, in the words people use', () => {
  const size = (...w) => { const { words } = saidPlainly(['select', '--ids', 'a-1', '--size', ...w]); return words.slice(4).join(' '); };
  for (const [said, want] of [['1.5', '1.5'], ['1.5..1.5', '1.5..1.5'], ['0.6..0.8', '0.6..0.8'], ['1.5x', '1.5'], ['twice', '2'], ['twice as big', '2'], ['double', '2'], ['half', '0.5'], ['half as big', '0.5'],
    ['half its size', '0.5'], ['150%', '1.5'], ['50 %', '0.5'], ['1.5 times', '1.5'], ['3 times as large', '3'], ['1.2 to 1.5', '1.2..1.5'], ['80% to 120%', '0.8..1.2'], ['80% to 1.2', '0.8..1.2'], ['80 to 120%', '0.8..1.2'], ['50% bigger', '1.5'], ['20% smaller', '0.8'], ['3 times bigger', '3'], ['twice the size', '2'], ['twice as small', '0.5'], ['4 times as small', '0.25'], ['1.2 to 1.5 as small', '1.2 to 1.5 as small'], ['half the size again', 'half the size again'], ['huge', 'huge']]) {
    assert.equal(size(...said.split(' ')), want, said); // each word an argument of its own
    assert.equal(size(said), want, `'${said}'`); // one argument
  }
  assert.equal(size('half as big again'), 'half as big again', 'left as it is, and refused: nobody knows which');
  assert.equal(size('half', 'as', 'big', 'again').endsWith('again'), true);
  assert.deepEqual(saidPlainly(['select', '--ids', 'a-1', '--size', 'twice', 'as', 'big', '--seed', '4']).words, ['select', '--ids', 'a-1', '--size', '2', '--seed', '4']);
  assert.deepEqual(saidPlainly(['check', 'select', '--ids', 'a-1', '--size', '1.5']).words, ['check', 'select', '--ids', 'a-1', '--size', '1.5']);
});

test('a size: both sides, or one number for both', () => {
  const size = (...w) => requestOf(['land', 'lake', '--at', '1,2', '--size', ...w]).req.world.size;
  assert.deepEqual([size('20x10'), size('20m', 'x', '10m'), size('20', 'by', '10'), size('20'), size('20m'), size('20', 'm')], ['20x10', '20x10', '20x10', '20x20', '20x20', '20x20']);
});

test('how it is now: sky, ground, time and arrival alone send nothing', () => {
  const now = 10 * 3_600_000_000, copy = copyOf({ 75: 'souls:rain', 76: 90, 77: 60, 78: 30, 65: now + 600_000_000, 89: 'souls:clear-day', 91: 14 * 3_600_000_000 }, { 103: 'souls:sand' });
  const as = (verb, c = copy) => { const w = worldOps(c, { verb }, now); assert.deepEqual([w.now, w.ops], [true, undefined], verb); return w; };
  assert.deepEqual([as('sky').palette, as('ground').palette], ['clear-day', 'sand']);
  assert.deepEqual([as('time').hour, as('time').shown], ['11:00', '14:00'], 'the zone\'s offset in force counts');
  assert.match(as('time', copyOf({ 91: 'souls:live' })).says, /^it is 11:00 in the world; the sky is shown at that hour\./);
  assert.match(as('arrival').says, /^new Souls arrive where the world's host put them\. Another: arrival <place>, one of square$/);
  assert.match(as('arrival', copyOf({ 92: [new Uint8Array(16).fill(0xab), 3] })).says, /^new Souls arrive at square \(2, 1 m\)/);
  assert.deepEqual([as('sky', copyOf({})).palette, as('ground', copyOf({})).palette], [null, null]);
  // an hour asked of the sky is the hour: sunset by the sun of the world's own day, here a first of January
  const sunset = worldOps(copy, { verb: 'sky', palette: 'sunset' }, now);
  assert.deepEqual(sunset.ops.map((o) => [o.field, o.value]), [[SKY.HOUR, (17 * 60 + 39) * 60_000_000]]);
  assert.match(sunset.says, /^sunset is an hour: the sky is shown at 17:39, the sun low/);
  for (const [hour, us] of [['noon', 12], ['14', 14], ['2:30 pm', 14.5], ['night', 22]]) assert.equal(worldOps(copy, { verb: 'time', hour }, now).ops[0].value, us * 3_600_000_000, hour);
  assert.equal(worldOps(copy, { verb: 'time', hour: 'soon' }, now).code, 'time.form');
});

test('the acts on many things take a turn, a shift and colours as they are written elsewhere', () => {
  const words = (...w) => saidPlainly(['select', '--kind', 'chair', ...w]).words.slice(3);
  assert.deepEqual(words('--turn', '30'), ['--turn', '30'], 'degrees already');
  assert.deepEqual([words('--turn', '30deg'), words('--turn', '0.5rad')], [['--turn', '30'], ['--turn', '28.648']]);
  assert.deepEqual(words('--shift', '50', 'cm'), ['--shift', '0.5']);
  assert.match(words('--colors', 'red, blue')[1], /^#[0-9a-f]{6},#[0-9a-f]{6}$/);
});

test('weather in plain words', () => {
  const world = { id: 'w', fields: new Map() }, sets = (a) => { const w = weatherOps(world, a, 0); return w.ops?.map((o) => o.value) ?? w.code; };
  assert.deepEqual(sets({ kind: 'rain' }), ['souls:rain', 90, 60, 30, 3_600_000_000]);
  assert.deepEqual(sets({ kind: 'sunny', minutes: '2h' }), ['souls:clear', 10, 0, 10, 7_200_000_000]);
  assert.deepEqual([sets({ kind: 'rain', rain: '80%' })[2], sets({ rain: '80' })[2], sets({ rain: 'heavy' })[2], sets({ rain: '0.8' })[2], sets({ rain: '1' })[2]], [80, 80, 90, 80, 100]);
  assert.deepEqual([sets({ rain: '1.5' }), sets({ rain: '300%' }), sets({ kind: 'hail' })], ['weather.level', 'weather.level', 'weather.kind-unknown']);
  assert.deepEqual(requestOf(['weather', 'rain', '--minutes', '30']).req.world, { verb: 'weather', kind: 'rain', minutes: '30' });
  assert.deepEqual(requestOf(['time', '2:30', 'pm']).req.world, { verb: 'time', hour: '2:30 pm' });
  assert.deepEqual([requestOf(['ground', 'sand']).req.world.palette, requestOf(['sky', 'sunset']).req.world.palette, requestOf(['arrival']).req.world], ['sand', 'sunset', { verb: 'arrival' }]);
});
