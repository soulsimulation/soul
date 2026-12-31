// soulsimulation/soulsimulation#9877: a flag with nothing after it was left out of the command and the rest was sent:
// `select --kind eden:bench --in --remove` would have removed every bench in the world.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { VERBS, requestOf } from './souls-god.mjs';
import { selectOf, selectRefusal } from './things.mjs';

const refused = (words, says = /./) => assert.throws(() => requestOf(words), (e) => e.code === 'usage' && says.test(e.message) && e.message.length <= 200, words.join(' '));
const CHANGES = [['--remove'], ['--by', '1,0'], ['--replace', 'eden:log'], ['--set', 'lit=true'], ['--recolor', '#8b5a2b']];

test('select: a filter with no value, no filter at all, or a radius with no point changes nothing', () => {
  for (const change of CHANGES) {
    for (const f of ['--kind', '--name', '--in', '--area', '--near']) {
      refused(['select', f, ...change], new RegExp(`^${f} has no value`));
      refused(['select', f, '', ...change], new RegExp(`^${f} has no value`));
      refused(['select', '--kind', 'eden:bench', ...change, f]);
    }
    refused(['select', '--kind', 'eden:bench', '--in', ...change], /^--in has no value/);
    refused(['select', ...change], /needs a filter.*--in <the world's id>/);
    refused(['check', 'select', ...change], /needs a filter/);
    refused(['select', '--kind', 'eden:bench', '--radius', '5', ...change], /--near/);
  }
  refused(['select', '--kind', 'eden:bench', '--radius', '5']);
});

test('select: a list needs no filter, and every form the guide teaches is sent as it was', () => {
  const world = (words) => requestOf(['select', ...words]).req.world;
  assert.deepEqual(world([]), { verb: 'select' });
  assert.deepEqual(world(['--kind', 'eden:bench', '--in', 'park', '--replace', 'eden:log']), { verb: 'select', replace: 'eden:log', kind: 'eden:bench', in: 'park' });
  assert.deepEqual(world(['--near', '-3,4', '--radius', '5', '--by', '-1,0']), { verb: 'select', near: '-3,4', radius: '5', by: '-1,0' });
  assert.deepEqual(world(['--area', '-4,-4,4,4', '--remove']), { verb: 'select', remove: true, area: '-4,-4,4,4' });
  // everything, said on purpose: what is under the world's own id
  assert.deepEqual(world(['--in', 'w', '--remove']), { verb: 'select', remove: true, in: 'w' });
  const pose = { at: [0, 0, 0], orientation: [1 << 30, 0, 0, 0] };
  const nodes = [{ id: 'w', kind: 'eden:world@1', parent: null, fields: {} }, { id: 'g', kind: 'eden:ground@1', parent: 'w', fields: { 25: [] } }, ...['a', 'b'].map((id) => ({ id, kind: 'eden:bench@1', parent: 'g', pose, fields: {} }))];
  assert.deepEqual(selectOf(nodes, { in: 'w' }).map((r) => r.id), ['a', 'b']);
});

test('selectRefusal, which the daemon asks too: a change with a lost filter from an older command', () => {
  for (const w of [{ remove: true }, { by: '1,0' }, { set: { lit: true } }, { in: '', remove: true }, { kind: 'eden:bench', in: ' ', remove: true }, { kind: 'eden:bench', radius: '5', remove: true }, { near: null, recolor: '#8b5a2b' }]) assert.ok(selectRefusal(w), JSON.stringify(w));
  for (const w of [{}, { kind: 'eden:bench' }, { in: 'w', remove: true }, { near: '0,0', radius: '5', by: '1,0' }, { remove: false }]) assert.equal(selectRefusal(w), null, JSON.stringify(w));
});

/** Commands as the guide writes them: each flag's value is taken away, and then made empty. */
const RIGHT = [
  ['place', 'eden:bench', '--in', 'g', '--at', '1,2', '--slot', '0', '--title', '-- a bench --', '--alias', 'seat', '--use', 'sit', '--field', '3=1', '--state', 'lit=true'],
  ['place', 'eden:bench', '--in', 'g', '--at', '1,2', '--row', '3', '--gap', '1', '--along', 'z'], ['place', 'eden:bench', '--in', 'g', '--at', '1,2', '--grid', '2x2', '--gap', '1'],
  ['place', 'eden:post', '--in', 'g', '--at', '1,2', '--joins', 'a:1'], ['place', 'eden:bench', '--on', 'a:1'], ['place', 'eden:bench', '--in', 'g', '--at', '1,2', '--announce', 'new bench', '--for', '30'],
  ['place', 'eden:bench', '--beside', 'a:1', '--dir', 'n', '--dist', '2', '--facing', 's'], ['place', 'eden:bench', '--near', 'a:1'], ['place', 'eden:bench', '--inside', 'a:1'], ['place', 'eden:bench', '--against', 'a:1'],
  ['place', 'eden:bench', '--along', 'a:1', '--count', '3'], ['place', 'eden:path', '--path', '[[0,0],[1,1]]', '--width', '2', '--in', 'g'], ['place', 'eden:floor', '--at', '1,0,1', '--size', '4x4'],
  ['move', 'a:1', '--at', '-1,2', '--slot', '1'], ['move', 'a:1', '--in', 'b:1'], ['move', 'a:1', '--by', '-1,2', '--yaw', '1.5'], ['move', 'a:1', '--facing', 'n', '--when-clear', '--within', '5'],
  ['clone', 'a:1', '--at', '1,2', '--count', '2', '--step', '1,0', '--yaw', '1'], ['remove', 'a:1', '--claim', 'k1', '--creator', 'c_x'], ['remove', 'a:1', '--build', 'shed', '--step', 'roof'], ['undo', '--build', 'shed'],
  ['about', 'a:1', '--title', 'mill', '--alias', 'the mill', '--use', 'rest', '--what', 'an old mill'], ['about', 'a:1', '--set', '{"title":"mill"}'], ['hours', 'a:1', '--open', '09:00-17:00'], ['kind-words', 'eden:bench', '--alias', 'pew'],
  ['name-place', 'yard', '--around', 'a:1', '--pad', '1', '--alias', 'court', '--use', 'rest', '--what', 'a yard'], ['name-place', 'yard', '--rect', '0,0,4,4', '--in', 'b:1', '--level', '1'], ['name-place', 'yard', '--here', 'Ada', '--size', '2,2'],
  ['label', 'screen', '--at', '1,0,1', '--in', 'f:1', '--yaw', '1', '--box', '1,1,1', '--ahead', '2', '--as', 'eden:television'], ['label', 'arm', '--on', 'a:1'],
  ['build', 'claim', 'yard', '--area', '0,0,4,4', '--helper', '--ttl', '30'], ['build', 'claim', 'yard', '--district', 'd1', '--plots', 'p1'], ['build', 'rewind', 'shed', '--to', 'roof'], ['build', 'start', 'shed', '--steps', 'a,b', '--brief', 'a shed'],
  ['event', 'g', 'a dance', '--when', '19:00', '--for', '30', '--at', '1,0,1', '--place', 'a:1'], ['announce', 'a:1', 'new', '--for', '30'], ['zone', 'green', 'park', '--rect', '0,0,4,4'], ['adopt', 'chair.glb', '--name', 'mine:chair', '--like', 'eden:chair', '--place', '--at', '1,2'],
  ['model', 'dragon_statue'],
  ['make', '--name', 'mine:long_bench', '--like', 'eden:bench', '--width', '3', '--height', '1', '--depth', '0.6', '--seats', '4', '--colour', 'wood=#aa5500', '--without', 'arms', '--with', 'eden:lantern@0,1,0', '--alias', 'long seat', '--card', 'A long bench.', '--place', '--near', 'a:1'],
  ['make', '--name', 'mine:red_bench', '--like', 'a:1', '--color', '#aa0000', '--place', '--at', '1,2'], ['make', '--name', 'mine:red_bench', '--like', 'a:1', '--instead', 'a:1'],
  ['pack', 'save', 'corner', '--kind', 'mine:chair', '--what', 'a chair'], ['pack', 'add', 'corner', '--at', '1,2', '--yaw', '1', '--again', '--yes', '1234abcd'], ['pack', 'add', 'corner', '--in', 'g'],
  ['scene', 'place', 'camp', '--at', '1,2', '--yaw', '1'], ['scene', 'place', 'camp', '--along', 'a:1', '--count', '2', '--side', 'left'], ['weather', '--kind', 'rain', '--minutes', '5'], ['land', 'hill', '--at', '1,2', '--radius', '5', '--height', '3'],
];
const SWITCH = new Set(['--when-clear', '--helper', '--place', '--without-them', '--with-land', '--over-mine', '--again', '--yes']); // take no value (event's --place does)
const EMPTY = new Set(['about --what']); // '' clears a description

test('every creator command: a flag with nothing after it, or an empty value, is refused and nothing is sent; with its values it is sent', () => {
  let held = 0;
  for (const words of RIGHT) {
    assert.doesNotThrow(() => requestOf(words), words.join(' '));
    words.forEach((flag, k) => {
      if (!/^--[a-z]/.test(flag) || (SWITCH.has(flag) && words[0] !== 'event')) return;
      refused(words.toSpliced(k + 1, 1));
      if (!EMPTY.has(`${words[0]} ${flag}`)) refused(words.with(k + 1, ''));
      held++;
    });
  }
  assert.ok(held > 90, `${held} flags`);
  assert.equal(requestOf(['about', 'a:1', '--what', '']).req.ops[0].value, false, 'an empty description clears it, as before');
});

/** The changing commands RIGHT leaves out, or gives in one form only. */
const MORE = [
  ['remove', 'a:1'], ['undo'], ['redo'], ['try', 'ring:a:1', 'hard=yes', '--then', 'open:a:1', '--again', '2'], ['stop'], ['quit'], ['move', 'a:1', '--at', '1,2'], ['place', 'eden:bench', '--in', 'g', '--stocked', '2'], ['set', 'a:1', 'lit', 'true'], ['stock', 'a:1', '2'], ['recolor', 'a:1', '#8b5a2b'],
  ['batch', '[{"op":"remove","node":"a:1"}]'], ['select', '--kind', 'eden:bench', '--remove'], ['strike', '1,2'], ['time', '12:00'], ['time', '--pause'], ['sky', '--sun', '12'], ['ground', '--palette', 'sand'], ['arrival', 'a:1'], ['arrival', '--clear'],
  ['expand', '300'], ['furnish', 'a:1', '--style', 'plain'], ['own', 'a:1', 'god', '--private'], ['access', 'a:1', 'public'], ['build', 'release', 'k1'], ['build', 'district', 'd1', '--file', 'plan.json'], ['build', 'rewind', 'shed', '--to', 'roof', '--dry'],
  ['reshape', 'yard', '--rect', '0,0,4,4'], ['held', 'cancel', '1'], ['import', 'w.json'], ['import', 'w.json', '--without-them'], ['import', 'w.json', '--with-land', '--over-mine'], ['import', 'w.json', '--dry'], ['upload', 'x.png'], ['uploads', 'remove', `1220${'a'.repeat(64)}`], ['apply-batch', 'x.json'], ['pair', 'https://world.example', '--force'], ['define', 'x.json'], ['define-kit', 'x.json'], ['define-activity', 'x.json'],
];
const NO_FILE = new Set(['define', 'define-kit', 'define-activity']); // the file is read here, so only the refusal is asked
const READS = ['catalog', 'clear', 'describe', 'export', 'find', 'free', 'help', 'history', 'layers', 'listen', 'look', 'map', 'names', 'pending', 'prayers', 'recommend', 'search', 'start', 'status', 'taxonomy', 'trace', 'visitors', 'where', 'who', 'zone-suggest', 'check', 'secret']; // `secret` is off
const WORDS = ['ack', 'announce', 'answer', 'customs', 'welcome']; // their last words are said as they are

test('#9873: every creator command that changes something refuses a word or a flag it does not know, and nothing is sent', () => {
  const seen = new Set(), refused = (words) => assert.throws(() => requestOf(words), { code: 'usage' }, words.join(' '));
  for (const words of [...RIGHT, ...MORE]) {
    seen.add(words[0]);
    if (WORDS.includes(words[0])) continue;
    if (!NO_FILE.has(words[0])) assert.doesNotThrow(() => requestOf(words), words.join(' '));
    refused([...words, '--stray']);
    refused([words[0], '--stray', ...words.slice(1)]);
    // `move --by` takes any number of ids, `time` an hour beside its switch
    if (!(words[0] === 'move' && words.includes('--by')) && !(words[0] === 'time' && words[1].startsWith('--'))) refused([...words, 'stray']);
  }
  assert.deepEqual(VERBS.filter((v) => !seen.has(v) && !READS.includes(v) && !WORDS.includes(v)), [], 'a new command: put it in the table');
});

test('#9873: the refusal names the word and the form', () => {
  refused(['remove', 'a:1', 'b:1'], /^b:1: not a word it knows.*select <filter> --remove/);
  refused(['move', 'a:1', 'b:1', '--at', '1,2'], /move <id> <id> --by/);
  refused(['move', 'a:1', '--by', '1,0', '--spin', '2'], /^--spin: /);
});

test('#9873: --yaw beside a relation says what turns a thing; with a spot, or alone, it is the way a moved thing faces (#11607)', () => {
  const says = /^--yaw: .*nothing was sent\. `--facing <id\|n\|e\|s\|w>` turns it/;
  refused(['place', 'eden:bench', '--near', 'a:1', '--yaw', '1.5'], /^--yaw goes with --at, --in, --on or --beside; --near chooses a spot .* say --facing/);
  assert.equal(requestOf(['place', 'eden:bench', '--in', 'g', '--at', '1,2', '--yaw', '90']).req.ops[0].yaw, 90_000, 'a new thing at a spot faces as it is said');
  refused(['move', 'a:1', '--near', 'a:2', '--yaw', '1.5'], /a relation turns the thing by --facing/);
  refused(['move', 'a:1', '--at', '1,2', '--facing', 'n', '--yaw', '1.5'], /--facing or --yaw, not both/);
  assert.deepEqual(requestOf(['move', 'a:1', '--at', '1,2', '--yaw', '90']).req.ops, [{ op: 'move', node: 'a:1', at: [1000, 0, 2000], on_ground: true, yaw: 90_000 }]);
  assert.deepEqual(requestOf(['move', 'a:1', '--in', 'g', '--yaw', '-90']).req.ops, [{ op: 'move', node: 'a:1', in: 'g', yaw: 270_000 }]);
  assert.deepEqual(requestOf(['move', 'a:1', '--yaw', '1.5']).req.world, { verb: 'move', by: '0,0', yaw: '1.5', refs: ['a:1'] });
  assert.equal(requestOf(['place', 'eden:bench', '--in', 'g', '--at', '1,2', '--facing', 'n']).relation.facing, 'n');
  assert.equal(requestOf(['move', 'a:1', '--facing', 'n']).relation.facing, 'n');
  assert.deepEqual(requestOf(['move', 'a:1', '--by', '0,0', '--yaw', '1.5']).req.world, { verb: 'move', by: '0,0', yaw: '1.5', refs: ['a:1'] });
});
