// soulsimulation/soulsimulation#11608: a word with the same meaning as a command does what that command does, and the answer
// names it; a word that is none is answered with the one command that comes nearest; only a plain word for it takes a thing away.
//   node --test src/creator/meant.test.mjs
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { MANY_MOST } from './many-places.mjs';
import { asMeant, countMeant } from './meant.mjs';
import { painting } from './painted.mjs';
import { colourOf, colourSaid } from './said.mjs';
import { requestOf, VERBS } from './souls-god.mjs';
import { moveByOps } from './things.mjs';

const read = (said) => asMeant(said.split(' '), VERBS), plain = (said) => read(said).words.join(' ');
const no = (said, code, words) => assert.throws(() => requestOf(said.split(' ')), (e) => e.code === code && words.test(e.message), said);

test('another word for a command is that command, and the answer names it', () => {
  for (const [said, is] of [
    ['delete a-1', 'remove a-1'], ['copy a-1 --at 1,2', 'clone a-1 --at 1,2'], ['add eden:bench --at 1,2', 'place eden:bench --at 1,2'], ['spawn eden:bench --near a-1', 'place eden:bench --near a-1'], ['put a-1 --at 1,2', 'move a-1 --at 1,2'],
    ['create my:seat --like eden:bench', 'make --name my:seat --like eden:bench'], ['create event a-1 Party --when 20:00', 'event a-1 Party --when 20:00'], ['add lamp.glb --name my:lamp', 'adopt lamp.glb --name my:lamp'], ['create place Square --circle 0,0,5', 'name-place Square --circle 0,0,5'],
    ['rotate a-1 90', 'move a-1 --turn 90deg'], ['rotate a-1 a-2 90 degrees', 'move a-1 a-2 --turn 90deg'], ['rotate a-1 5', 'move a-1 --turn 5deg'], ['turn a-1 left', 'move a-1 --turn 90deg'], ['rotate a-1 90 clockwise', 'move a-1 --turn -90deg'],
    ['turn a-1 North', 'move a-1 --facing north'], ['rotate a-1 --yaw 1', 'move a-1 --yaw 1'], ['rotate a-1 --to 90', 'move a-1 --yaw 90'], ['turn a-1 on', 'set a-1 on true'], ['turn off a-1', 'set a-1 on false'], ['switch a-1 off', 'set a-1 on false'],
    ['rename a-1 The Old Oak', 'about a-1 --title The Old Oak'], ['about a-1 --name x', 'about a-1 --title x'], ['paint a-1 red', 'recolor a-1 #c0392b'], ['paint a-1 a-2 dark green', 'select --ids a-1,a-2 --recolor #294f29'], ['recolor a-1 seat=blue', 'recolor a-1 #2f6fb5 --part seat'],
    ['list', 'map'], ['list kinds', 'catalog'], ['list bench', 'select --kind bench'], ['show a-1', 'describe a-1'], ['info Kitchen', 'where Kitchen'], ['show eden:garden_bench', 'find garden bench'], ['screenshot a-1', 'look a-1'], ['grow 500m', 'expand 500'], ['enlarge 500', 'expand 500'],
    ['place k --at 1,2 --rotation 90 --color red', 'place k --at 1,2 --yaw 90 --colour red'], ['place k --at 1,2 --dry', 'check place k --at 1,2'], ['--creator c rotate a-1 90', '--creator c move a-1 --turn 90deg'],
    ['remove a-1 --force', 'remove a-1'], ['remove --kind bench', 'select --kind bench --remove'], ['select bench', 'select --kind bench'], ['set a-1 on=true', 'set a-1 on true'], ['set a-1 --state on=true', 'set a-1 on true'], ['set a-1 --on true', 'set a-1 on true'],
    ['select --kind k --move 1,2', 'select --kind k --by 1,2'],
    ['dig --at 1,2 --depth 2', 'land dig --at 1,2 --depth 2'], ['pond --near a-1', 'land pond --near a-1'], ['flatten --rect 0,0,9,9', 'land flatten --rect 0,0,9,9'], ['raise a-1 2', 'move a-1 --up 2'], ['lower a-1 --by 0.5m', 'move a-1 --up -0.5'],
  ]) assert.equal(plain(said), is, said);
  assert.equal(requestOf(['rotate', 'a-1', '90']).read_as, 'rotate as `move a-1 --turn 90deg`');
  assert.deepEqual(requestOf(['rotate', 'a-1', '90']).req.world, { verb: 'move', by: '0,0', turn: '1.570796', refs: ['a-1'] });
  // a command under its own name, and a title that sounds like one, stay letter for letter
  for (const same of ['place eden:bench --at 1,2 --title delete', 'remove a-1 --owned', 'build rewind barn --to shell --dry', 'import w.json --dry', 'move a-1 --by 1,2', 'set a-1 on true', 'about a-1 --title x', 'recolor a-1 #ff8800 --part seat', 'select --kind k --remove', 'undo --list']) assert.deepEqual([plain(same), read(same).said], [same, null], same);
});

test('what is no command names one, not all; an unclear word takes nothing away', () => {
  no('remvoe a-1', 'unknown-command', /^there is no command remvoe: `remove` comes nearest\. Nothing was sent$/);
  no('frobnicate a-1', 'unknown-command', /`help` says what there is/);
  no('clean a-1', 'unknown-command', /nothing was taken away: `remove <id>`/);
  no('reset', 'unknown-command', /`undo` takes back the last edit/);
  no('save', 'unknown-command', /every edit is in the world as soon as it is sent/);
  no('raise a-1', 'usage', /`?move a-1 --up <metres>/);
  no('shrink a-1 2', 'unknown-command', /`select --ids <id> --size 1\.5`.*`make --name my:<name>/);
  for (const [words, size] of [['scale a-1 2', '2'], ['resize a-1 to half', '0.5'], ['resize a-1 twice as big', '2'], ['scale a-1 0.8..1.3', '0.8..1.3']]) { const { verb, ids, size: got } = requestOf(words.split(' ')).req.world; assert.deepEqual([verb, ids, got], ['select', 'a-1', size], words); }
  no('place eden:bench --at 1,2 --scale 2', 'usage', /--size 1\.5/);
  no('place eden:oak_tree --at 1,0,1 --size 8', 'usage', /--size 1\.5.* takes both its sides: --size <w>x<d>/);
  for (const [land, size] of [['eden:pond', '8'], ['lake', '20m'], ['eden:hill', '30']]) assert.equal(requestOf(['place', land, '--at', '1,2', '--size', size]).req.world.verb, 'land', `${land}: one number is a size`);
  no('select bench --remove', 'usage', /--name 'bench' --remove those of that name\. Nothing changed/);
  no('rotate a-1', 'usage', /move <id> --turn 90deg/);
  // what stands is not made again by moving it, and a world is not made wider by a word for smaller
  for (const verb of ['add', 'create', 'new', 'spawn', 'insert']) no(`${verb} a-1 --at 1,2`, 'usage', /^a-1 stands there already: `clone a-1 --at 1,2` puts one more of it, `move a-1 --at x,z` moves this one\. Nothing was sent$/);
  for (const verb of ['shrink', 'scale', 'resize']) no(`${verb} 300`, 'unknown-command', /`expand <metres>` makes the world wider, and nothing makes it smaller/);
  no('place k --at 1,2 --count 300', 'usage', new RegExp(`^--count 300: ${MANY_MOST} is the most in one edit`));
  no('constructor a-1', 'unknown-command', /there is no command constructor/);
});

test('delete asks what remove asks: one, several, and more than twenty are counted first', () => {
  for (const verb of ['delete', 'remove']) {
    assert.deepEqual(requestOf([verb, 'a-1', 'a-2', 'a-1']).req, { op: 'edit', ops: [{ op: 'remove', node: 'a-1' }, { op: 'remove', node: 'a-2' }], taking: { owned: false, waits: false } }, verb);
    assert.equal(requestOf([verb, 'a-1', '--owned']).req.taking.owned, true);
    const many = Array.from({ length: 21 }, (_, k) => `a-${k}`);
    assert.deepEqual(requestOf([verb, ...many]).req.world, { verb: 'select', remove: true, ids: many.join(',') }, 'by select, which waits for a yes');
  }
});

test('--count without a path is so many round the spot, or over the area', () => {
  const many = (said) => countMeant(said.split(' ')).words.join(' ');
  assert.equal(many('place k --at 3,4 --count 5'), 'place k --scatter 5 --near 3,4 --radius 6');
  assert.equal(many('place k --near a-1 --count 5 --dist 9'), 'place k --scatter 5 --near a-1 --radius 9');
  assert.equal(many('check place k --in Square --count 12 --colour red'), 'check place k --in Square --colour red --scatter 12');
  assert.equal(many('place k --at 3,4 --count 1'), 'place k --at 3,4');
  for (const same of ['place k --along a-1 --count 5', 'clone a-1 --count 5', 'place k --at 1,2 --row 5 --gap 2', 'place k --at 1,2 --in a-1 --count 3', 'about a-1 --title --count']) assert.equal(many(same), same);
  assert.match(requestOf(['place', 'k', '--at', '3', '4', '--count', '5']).read_as, /each clear of the others; --row 5 --gap <m> stands them in a line$/);
});

test('a colour in plain words, and with a thing that is placed, in the same edit', () => {
  assert.deepEqual(['#F80', 'ff8800', 'rgb(255, 136, 0)', 'Red', 'dark green', 'light blue', 'reddish', '#12', 'rgb(300,0,0)', 'constructor'].map(colourOf), ['#ff8800', '#ff8800', '#ff8800', '#c0392b', '#294f29', '#8db0d6', null, null, null, null]);
  assert.deepEqual([colourSaid('#FF8800'), colourSaid('seat=red'), colourSaid('ff8800')], [{ text: '#FF8800' }, { text: 'seat=#c0392b', said: 'red as #c0392b' }, { text: 'ff8800' }]);
  const { req } = requestOf(['place', 'eden:bench', '--at', '1,2', '--colour', 'red', '--colour', 'seat=#112233']);
  assert.deepEqual(req.ops[0].colour, [[null, '#c0392b'], ['seat', '#112233']]);
  assert.deepEqual(requestOf(['place', 'eden:road', '--path', '0,0 9,0', '--colour', 'red']).req.world.colour, [[null, '#c0392b']]);
  assert.throws(() => requestOf(['place', 'eden:bench', '--at', '1,2', '--colour', 'reddish']), /a plain name \(red, dark green\)/);
  // the sets go after all the places, each on its own thing; a thing without a name gets one
  const place = (more) => ({ op: 'place', kind: 'eden:bench', at: [0, 0, 0], ...more }), whole = (rgb) => [['tint:whole', rgb]];
  assert.deepEqual(painting([place({ name: 4, colour: [[null, '#0000ff']] }), place({ colour: 'red' }), place({})], undefined, () => undefined).ops,
    [place({ name: 4 }), place({ name: 5 }), place({}), { op: 'set', node: 4, field: 145, value: whole(255) }, { op: 'set', node: 5, field: 145, value: whole(0xc0392b) }]);
  assert.equal(painting([place({}), place({})], [[null, '#0000ff']], () => undefined).ops.length, 4, 'one for all');
  assert.equal(painting(Array.from({ length: 1025 }, () => place({})), [[null, '#0000ff']], () => undefined).code, 'edit.too-many-operations');
  assert.match(painting([place({ colour: 'reddish' })], undefined, () => undefined).detail, /"reddish" is no colour/);
  assert.equal(painting([{ op: 'move', node: 'a-1' }], [[null, '#0000ff']], () => undefined).code, 'place.flag');
});

test('turned by so much from how it stands, and which way it faces then', () => {
  const Q = 2 ** 30, half = Math.round(Math.SQRT1_2 * 1e6);
  const put = (id, parent, w = 1e6, y = 0) => ({ id, parent, kind: 'eden:x', fields: {}, pose: { frame: null, at: [0, 0, 0], orientation: [w, 0, y, 0], support: { which: 1, node: 'g', height: 0 } } });
  const nodes = [put('r', null), put('g', 'r'), put('a', 'g', half, half), put('h', 'g', half, half), put('b', 'h')], turn = (id, deg) => moveByOps(nodes, [id], [0, 0], { turned: (deg * Math.PI) / 180, ground: 'g', lift: () => 0 });
  const a = turn('a', 90);
  assert.deepEqual([Math.abs(a.ops[0].orientation[0]) < 2000, Math.abs(a.ops[0].orientation[2]), a.says], [true, Q, 'turned 1 by 90 degrees: it faces north now'], 'it looked east');
  assert.equal(turn('b', -90).says, 'turned 1 by -90 degrees: it faces south now', 'in a house that is turned a quarter');
  assert.match(moveByOps(nodes, ['a', 'b'], [1, 0], { turned: Math.PI, ground: 'g', lift: () => 0 }).says, /, and turned by 180 degrees$/);
});

test('what a Soul or the recorder does is no command here: the answer says which one does it; a spot described is `where`', () => {
  const says = (w) => { try { asMeant(w, VERBS); return ''; } catch (e) { return e.message; } };
  assert.match(says(['act', 'sit:1a-2']), /`act <form>:<id>`, without `god`/);
  assert.match(says(['try', 'place']), /`check <an edit>`/);
  assert.match(says(['simulate', 'ring:1a-2']), /`try <act>:<id>`/);
  assert.deepEqual(asMeant(['try', 'ring:1a-2', '--then', 'lift:1a-2'], VERBS).words, ['try', 'ring:1a-2', '--then', 'lift:1a-2']);
  assert.match(says(['recordings']), /`recordings clip --ago/);
  assert.deepEqual(asMeant(['shoot', 'bench', '--out', 'f.png'], VERBS).words, ['look', 'bench', '--out', 'f.png']);
  assert.deepEqual(asMeant(['describe', '-5,-6.5'], VERBS).words, ['where', '-5,-6.5']);
  assert.deepEqual(asMeant(['describe', '1a2b-7'], VERBS).words, ['describe', '1a2b-7']);
});
