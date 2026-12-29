// soulsimulation/soulsimulation#11054: whoever asks for a pond, a lake, a river or a channel gets water in the ground, by
// whatever form of `place` they ask; one level per river, and what is refused says why and the way out.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { answer, rowOf } from '../catalog.mjs';
import { opsOf, requestOf } from '../souls-god.mjs';
import { landformOf } from './land.mjs';
import { courseOutline, waterOf } from './water.mjs';

const world = (...words) => requestOf(words).req.world;
const refusal = (f) => { try { f(); } catch (e) { return [e.code, e.message]; } return null; };
const area = (ring) => Math.abs(ring.reduce((s, [x, z], i) => { const [u, v] = ring[(i + 1) % ring.length]; return s + x * v - u * z; }, 0)) / 2;

test('place of a water kind is the land verb that digs it, at a point, along a line and over an area', () => {
  const pond = world('place', 'eden:pond', '--at', '10,-5', '--in', 'g-1');
  assert.deepEqual([pond.verb, pond.land, pond.title, pond.in], ['land', 'pond', 'pond', 'g-1']);
  const ring = JSON.parse(pond.area); assert.deepEqual([Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0]))], [4, 16]);
  assert.deepEqual(world('place', 'eden:river@1220ab', '--at', '0,1.5,10', '--size', '6x30'), { verb: 'land', land: 'river', kind: 'eden:river', title: 'river', path: '[[0,-5],[0,25]]', width: '6' });
  assert.deepEqual(world('place', 'river', '--path', '[[0,0],[20,0]]', '--width', '5', '--title', 'The Brook'), { verb: 'land', land: 'river', kind: 'eden:river', title: 'The Brook', path: '[[0,0],[20,0]]', width: '5' });
  assert.deepEqual(world('place', 'eden:channel', '--rect', '0,0,30,4'), { verb: 'land', land: 'channel', kind: 'eden:channel', title: 'channel', rect: '0,0,30,4' });
  assert.equal(requestOf(['check', 'place', 'eden:lake', '--circle', '0,0,30']).req.op, 'check');
  // a kind that is no water is placed as before
  assert.equal(waterOf(['eden:pine', '--at', '1,2']), null);
  assert.equal(waterOf(['town:pond', '--at', '1,2']), null);
  assert.equal(waterOf(['constructor', '--at', '1,2']), null);
  assert.deepEqual(world('land', 'hill', '--at', '0,0', '--title', 'Foo'), { verb: 'land', land: 'hill', at: '0,0', title: 'Foo' });
});

test('no form of place leaves a name where water was meant: the rest is refused with the command', () => {
  for (const words of [['--row', '3', '--at', '0,0'], ['--beside', 'g-4', '--at', '0,0'], [], ['--path', '[[0,0],[9,0]]'], ['--at', '0,0', '--circle', '0,0,4']]) {
    const [code, said] = refusal(() => requestOf(['place', 'eden:pond', ...words]));
    assert.equal(code, 'place.water', words.join(' ')); assert.match(said, /place eden:pond --at x,z --size 12x12/);
  }
  assert.equal(refusal(() => opsOf('batch', [JSON.stringify([{ op: 'place', name: 1, kind: 'eden:river', in: 'g-1' }])]))[0], 'place.water');
});

test('soulsimulation/soulsimulation#11240: a hill or a mountain asked for by its kind is raised ground, whatever form asks for it', () => {
  assert.deepEqual(world('place', 'eden:hill', '--at', '40,-5'), { verb: 'land', land: 'hill', at: '40,-5' });
  assert.deepEqual(world('place', '--in', 'g-1', 'mountain@1220ab', '--at', '0,3,10', '--height', '90', '--size', '300x200'), { verb: 'land', land: 'mountain', in: 'g-1', height: '90', radius: '150', at: '0,10' });
  assert.deepEqual(world('place', 'eden:hill', '--path', '[[0,0],[60,0]]', '--radius', '30'), { verb: 'land', land: 'hill', path: '[[0,0],[60,0]]', radius: '30' });
  assert.equal(requestOf(['check', 'place', 'eden:hill', '--at', '1,2']).req.op, 'check');
  // beside a thing, over an area, and with a name (#11609)
  assert.deepEqual(world('place', 'eden:hill', '--beside', 'g-4', '--title', 'Foo'), { verb: 'land', land: 'hill', title: 'Foo', near: 'g-4' });
  assert.deepEqual(world('place', 'eden:hill', '--rect', '0,0,30,20'), { verb: 'land', land: 'hill', rect: '0,0,30,20' });
  assert.deepEqual([world('place', 'eden:pond', '--near', 'g-4').size, world('place', 'eden:river', '--near', 'g-4', '--width', '5').size, world('place', 'eden:bridge', '--near', 'g-4').near], ['12x12', '40x5', 'g-4']);
  // what the request says is a landform the verb makes, with the verb's own sizes where none are named
  assert.deepEqual([landformOf('hill', world('place', 'eden:hill', '--at', '40,-5'), () => 0, 'l').landform].map(({ kind, c, r, h }) => [kind, c, r, h]), [['bump', [40, -5], 80, 25]]);
  assert.equal(waterOf(['town:hill', '--at', '1,2']), null);
  assert.equal(waterOf(['eden:pine', '--on', 'hill']), null, 'a thing on a hill');
  for (const words of [[], ['--row', '3', '--at', '0,0'], ['--beside', 'g-4', '--at', '0,0'], ['--at', 'here'], ['--at', '0,0', '--path', '[[0,0],[9,0]]'], ['--at', '0,0', '--size', '9x9', '--radius', '30']]) {
    const [code, said] = refusal(() => requestOf(['place', 'eden:hill', ...words])) ?? [];
    assert.equal(code, 'place.hill', words.join(' ')); assert.match(said, /radius m/);
  }
  const batch = (op) => refusal(() => opsOf('batch', [JSON.stringify([{ op: 'place', name: 1, kind: 'eden:mountain', in: 'g-1', ...op }])]));
  assert.equal(batch({})[0], 'place.hill');
  assert.equal(batch({ fields: { 12: [] } }), null, 'one that says it is solid over nothing stands in nobody\'s way');
});

test('a river is as wide as asked, round its bends, and one that cannot be is refused', () => {
  const straight = courseOutline([[0, 0], [20, 0]], 6);
  assert.deepEqual(straight, [[0, 3], [20, 3], [20, -3], [0, -3]]);
  const bent = courseOutline([[0, 0], [30, 0], [30, 30]], 6);
  assert.ok(bent.length >= 12 && Math.abs(area(bent) - 6 * 55) < 25, `${bent.length} points, ${area(bent)} m2`);
  assert.equal(courseOutline([[0, 0], [30, 0], [1, 1]], 6), null, 'it turns back on itself');
  assert.equal(courseOutline([[0, 0], [40, 0], [40, 20], [20, 20], [20, -20]], 6), null, 'it crosses itself');
});

test('a river has one level, under its lowest bank; a steep course is refused with the numbers', () => {
  const path = '[[0,0],[40,0]]', made = landformOf('river', { path }, (x) => 10 + x / 40, 'l');
  assert.deepEqual([made.water.level, made.landform.bed], [9.8, 8.6]);
  assert.deepEqual(refusal(() => landformOf('river', { path }, (x) => x / 10, 'l')), ['land.steep', 'the ground round this river goes from 0 to 4 m; a river has one level, so its banks may differ by 1.5 m at most']);
  assert.equal(refusal(() => landformOf('river', { path, level: '1' }, () => 0, 'l'))[0], 'land.over-bank');
  // a lake or a pond asked for by its kind keeps the same rule and says its size; `land lake` typed as such is as it was
  const lake = world('place', 'eden:lake', '--at', '0,0'), slope = (k) => (x) => x * k;
  const dug = landformOf('lake', lake, slope(0.02), 'l'); assert.deepEqual([dug.water.level, dug.says.split(',')[0]], [-0.8, 'a lake 60 by 60 m']);
  assert.deepEqual(refusal(() => landformOf('lake', lake, slope(0.05), 'l')), ['land.steep', 'the ground round this lake goes from -1.5 to 1.5 m; a lake has one level, so its banks may differ by 1.5 m at most']);
  assert.equal(landformOf('lake', { circle: '0,0,30' }, slope(0.05), 'l').water.level, -0.2);
  assert.match(landformOf('river', { path: '[[0,0],[40,0]]' }, () => 0, 'l').says, /^a river 40 m long and 6 m wide,/);
  assert.equal(refusal(() => landformOf('channel', { path: '[[0,0],[30,0],[1,1]]' }, () => 0, 'l'))[0], 'land.course');
});

test('find and recommend say how water is dug, and no example batch holds one', () => {
  const entry = (kind, card, synonyms) => ({ kind, owner: 'place', looks: {}, text: { card }, card: { text: 'card', category: 'water', synonyms } });
  const entries = [entry('eden:river', 'A river.', ['stream']), entry('eden:pine', 'A pine.', ['tree'])];
  assert.match(rowOf(entries[0]).dig, /god place eden:river --path/); assert.equal(rowOf(entries[1]).dig, undefined);
  assert.match(answer('find', ['stream', '--lines'], entries), /Dig it: .*place eden:river/);
  const r = answer('recommend', ['a river and a pine'], entries);
  assert.deepEqual([r.example.match(/place \S+/g), r.dig.length], [['place eden:pine'], 1]);
  assert.doesNotMatch(answer('recommend', ['a river', '--lines'], entries), /example, one edit/);
});

test('#11240: find and recommend say that a hill is raised, and never that it is water', () => {
  const entries = [{ kind: 'eden:hill', owner: 'place', looks: {}, text: { card: 'A hill.' }, card: { text: 'card', category: 'land', synonyms: [] } }];
  assert.match(answer('find', ['hill', '--lines'], entries), /Raise it: .*place eden:hill --at x,z --height m --radius m/);
  const said = answer('recommend', ['a hill', '--lines'], entries);
  assert.match(said, /a hill is raised ground, an edit of its own: .*place eden:hill/); assert.doesNotMatch(said, /water is dug|example, one edit/);
});
