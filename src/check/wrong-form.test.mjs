// K49 (#6191): a likely but wrong act form is refused on this machine with what was wrong and a `try` from the copy
// (`wrong-form.mjs`). Pure: no daemon, no world.
//   node --test v2/client/src/check/wrong-form.test.mjs

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bodyChoices, answerOf, CODES, isActWord, missingColon, nearestOf, needsAnId, noSuchAct, notOffered, oneMatch, phraseAct } from './wrong-form.mjs';
import { joinOfAct } from '../together/join.mjs';

const kind = (path) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${path}.json`, import.meta.url), 'utf8'));
const kinds = { 'eden:humanoid': kind('body/humanoid'), 'eden:practice_mat': kind('camp/practice_mat'), 'eden:guitar_stool': kind('music/guitar_stool'), 'eden:kettle': kind('kitchen/kettle') };
const id = (n) => `${'ab'.repeat(16)}-${n}`;
const me = { id: id(1), name: 'Oriel', kind: 'eden:humanoid', soul: id(100) };
const mat = { id: id(2), name: 'practice mat 2', kind: 'eden:practice_mat' };
const stool = { id: id(3), name: 'guitar stool 3', kind: 'eden:guitar_stool' };
const kettle = { id: id(4), name: 'kettle', kind: 'eden:kettle' };
const pond = { id: id(5), name: 'pond', kind: 'eden:pond' };
const rows = new Map([me, mat, stool, kettle, pond].map((r) => [r.id, r]));
/** `find` as the daemon gives it: the rows whose name holds every word (or, with a verb, whose kind offers it),
 *  this Soul's own body first, as `find "somewhere to sit"` can answer. */
function find(words, verb) {
  const ws = String(words).toLowerCase().split(/\s+/).filter((w) => w && !['the', 'near', 'by'].includes(w));
  return [...rows.values()].filter((r) => (verb ? Object.hasOwn(kinds[r.kind]?.forms ?? {}, verb) || (verb === 'sit' && r === stool) : true)
    && (verb && !ws.length ? true : ws.some((w) => r.name.includes(w))));
}
const ctx = { rows, kinds, me, find, extra: new Set(['walk', 'sit', 'lie', 'rise', 'take', 'pick']) };

test('an act word is a move, a hand word, or a form of a kind held here; a place name is not', () => {
  for (const w of ['walk', 'sit', 'take', 'unroll', 'roll-up', 'switch_on']) assert.equal(isActWord(w, ctx), true, w);
  for (const w of ['pond', 'kitchen', 'life']) assert.equal(isActWord(w, ctx), false, w);
});

test('walk:pond: a name where an id goes is refused with the found thing\'s id as its try', () => {
  const e = needsAnId('walk', 'pond', ctx);
  assert.equal(e.code, 'act-needs-an-id');
  assert.deepEqual(e.try, { act: `walk:${pond.id}`, name: 'pond', checked: 'unknown' });
  assert.match(e.message, /^walk:pond is not an act: walk takes an id after the colon, not the words "pond": try walk:ab.*-5 \(pond\)$/);
  // The answer keeps the world's refusal of the same act, sent, and adds the help on top
  const a = answerOf(e);
  assert.deepEqual([a.ok, a.answer, a.phase, a.reason, a.code, a.wrong, a.sent], [false, 2, 'refused', 'intent.not-a-form-on-a-node', 'intent.not-a-form-on-a-node', 'act-needs-an-id', false]);
  assert.deepEqual(a.try, e.try);
  assert.match(needsAnId('walk', '', ctx).message, /^walk: is not an act: walk takes an id after the colon, and none came after it/);
});

test('words in one act (sit:the stool near the mat): the things that offer the act first, never the Soul\'s own body', () => {
  const e = needsAnId('sit', 'the guitar stool', { ...ctx, find: (w, v) => [me, ...find(w, v)] });
  assert.equal(e.try.act, `sit:${stool.id}`);
  assert.ok(!JSON.stringify(e).includes(me.id), 'the asker\'s body is no seat to try');
});

test('nothing found: refused with no try, and the detail says to look', () => {
  const e = needsAnId('walk', 'lighthouse', ctx);
  assert.equal(e.try, undefined);
  assert.match(e.message, /nothing in the copy goes by those words; look/);
});

test('a missing colon: walk <id> and walk pond each say the one-word form and try it; a ranked list of words is not one', () => {
  const byId = missingColon('walk', [pond.id], ctx);
  assert.equal(byId.code, 'act-missing-colon');
  assert.deepEqual(byId.try, { act: `walk:${pond.id}`, name: 'pond', checked: 'unknown' });
  const byName = missingColon('sit', ['guitar', 'stool'], ctx);
  assert.equal(byName.try.act, `sit:${stool.id}`);
  assert.match(byName.message, /^sit and its thing are one word, sit:<id>, with an id, not "guitar stool": try sit:/);
  assert.equal(missingColon('dance', ['unroll'], ctx), null, 'unroll is a fallback act, not a thing');
  assert.equal(missingColon('dance', ['for=60'], ctx), null);
  assert.equal(missingColon('walk', [], ctx), null);
});

test('an act the thing does not offer: the nearest thing that does is the try, then the thing\'s own offers', () => {
  const e = notOffered('switch_on', mat.id, ctx);
  assert.equal(e.code, 'act-not-offered');
  assert.deepEqual(e.try, { act: `switch_on:${kettle.id}`, name: 'kettle', checked: 'unknown' });
  assert.ok(e.choices.some((c) => c.act === `unroll:${mat.id}`), JSON.stringify(e.choices));
  assert.match(e.message, /^"practice mat 2" offers no switch_on \(it offers walk, .*unroll.*\): try switch_on:/);
  // soulsimulation#9749: nothing here does it: what the thing offers is named, and none of it is the try
  const alone = notOffered('juggle', mat.id, ctx);
  assert.equal(alone.try, undefined);
  assert.match(alone.message, /^"practice mat 2" offers no juggle \(it offers walk, .*unroll[^)]*\)$/);
});

// souls#8884: a thing's own nearest act before another thing's. The lamp is the library's floor lamp under the act words
// of other kinds (`turn_on`, `turn_off`), as a new kind may have them.
// The kettle here has a switch_on and no switch_off, whatever the library's kettle offers (soulsimulation/soulsimulation#10208).
const kettleKind = kind('kitchen/kettle'), { switch_off: _none, ...kettleForms } = kettleKind.forms;
const floorLamp = kind('lights/floor_lamp'), { switch_on, switch_off, ...dims } = floorLamp.forms;
const home = { 'eden:reading_lamp': { ...floorLamp, forms: { ...dims, turn_on: switch_on, turn_off: switch_off } }, 'eden:radio': kind('music/radio'),
  'eden:washbasin': kind('washing/washbasin'), 'eden:campfire': kind('camp/campfire'), 'eden:kettle': { ...kettleKind, forms: kettleForms }, 'eden:chest': kind('storage/chest'),
  'eden:locomotive': kind('vehicles/locomotive'), 'eden:bread_loaf': kind('kitchen/bread_loaf'), 'eden:mosaic_board': kind('art/mosaic_board'), 'eden:lectern': kind('lectern/lectern'), 'eden:podium': kind('signage/podium'), 'eden:golf_flag': kind('signage/golf_flag'), 'eden:humanoid': kind('body/humanoid') };
const inHome = (...things) => {
  const all = things.map(([k, name], i) => ({ id: id(30 + i), name, kind: `eden:${k}` })), r = new Map(all.map((x) => [x.id, x]));
  return { all, ctx: { ...ctx, rows: r, kinds: home, find: (_, verb) => all.filter((x) => !verb || Object.hasOwn(home[x.kind].forms, verb)) } };
};

test('souls#8884: a lamp with turn_off, asked switch_off: its own turn_off first, then the radio\'s switch_off, said to be another thing\'s', () => {
  const { all: [lamp, radio], ctx: c } = inHome(['reading_lamp', 'lamp'], ['radio', 'radio']);
  for (const [asked, own] of [['switch_off', 'turn_off'], ['switch-off', 'turn_off'], ['switch_on', 'turn_on']]) {
    const e = notOffered(asked, lamp.id, c);
    assert.deepEqual(e.try, { act: `${own}:${lamp.id}`, name: 'lamp', checked: 'unknown' }, asked);
    assert.deepEqual(e.choices[1], { act: `${asked}:${radio.id}`, name: 'radio' }, asked);
    assert.ok(answerOf(e).detail.endsWith(`: try ${own}:${lamp.id} (lamp); or ${asked}:${radio.id} (another thing, radio)`), e.message);
  }
});

test('souls#8884: not a lamp: a campfire asked put_out_fire, a basin asked switch_off: the thing\'s own near act first', () => {
  const { all: [fire, basin, radio], ctx: c } = inHome(['campfire', 'fire'], ['washbasin', 'basin'], ['radio', 'radio']);
  assert.equal(notOffered('put_out_fire', fire.id, c).try.act, `put_out:${fire.id}`);
  const e = notOffered('switch_off', basin.id, c);
  assert.deepEqual([e.try.act, e.choices[1].act], [`turn_off:${basin.id}`, `switch_off:${radio.id}`]);
});

test('souls#8884: no near act of its own: the other thing that offers it, said to be another thing; an opposite act is not near', () => {
  const { all: [chest, kettle, radio], ctx: c } = inHome(['chest', 'chest'], ['kettle', 'kettle'], ['radio', 'radio']);
  const e = notOffered('switch_off', chest.id, c);
  assert.equal(e.try.act, `switch_off:${radio.id}`);
  assert.ok(e.choices.slice(1).every((x) => x.act.endsWith(`:${chest.id}`)), JSON.stringify(e.choices));
  assert.ok(e.message.endsWith(`: try switch_off:${radio.id} (another thing, radio)`), e.message);
  // the kettle's one like word is switch_on: it would heat what the Soul wants off
  assert.ok(home['eden:kettle'].forms.switch_on && !home['eden:kettle'].forms.switch_off);
  assert.equal(notOffered('switch_off', kettle.id, c).try.act, `switch_off:${radio.id}`);
});

test('souls#8884: an act alike in a word only is not near: it sets nothing the way the act asked does, so the other thing comes first', () => {
  const { all: [loaf, board, lectern, radio, podium], ctx: c } = inHome(['bread_loaf', 'loaf'], ['mosaic_board', 'mosaic'], ['lectern', 'lectern'], ['radio', 'radio'], ['podium', 'podium']);
  for (const [asked, thing, alike, other] of [['switch_off', loaf, 'tear_off', radio], ['switch_on', board, 'put_on', radio], ['switch_off', board, 'take_off', radio], ['step_up', lectern, 'step_down', podium]]) {
    const e = notOffered(asked, thing.id, c);
    assert.equal(e.try.act, `${asked}:${other.id}`, `${asked} on the ${thing.name}`);
    assert.ok(e.choices.slice(1).some((x) => x.act === `${alike}:${thing.id}`), `${alike} is still named: ${JSON.stringify(e.choices)}`);
  }
  // an act no kind here goes by has no near act: the thing's own acts, as its entry has them
  assert.deepEqual(notOffered('shut_off', radio.id, c).choices.map((x) => x.act.split(':')[0]), Object.keys(home['eden:radio'].forms).slice(0, 4));
});

test('souls#8884: a fire asked put_back: the golf flag that offers it comes first, not the fire\'s put_out, alike in its first word only', () => {
  const { all: [fire, flag], ctx: c } = inHome(['campfire', 'fire'], ['golf_flag', 'flag']);
  const e = notOffered('put_back', fire.id, c);
  assert.deepEqual(e.try, { act: `put_back:${flag.id}`, name: 'flag', checked: 'unknown' });
  assert.ok(e.message.endsWith(`: try put_back:${flag.id} (another thing, flag)`), e.message);
});

// soulsimulation/soulsimulation#12049: `stop:<canoe>` was answered with "try stop:<piano>": whoever did so stopped somebody's music, and not the boat.
test('soulsimulation/soulsimulation#12049: stop, steer or land of a boat or a balloon: its own act for whoever rides in it, how to get in first, and no piano', () => {
  const own = { ...home, ...Object.fromEntries([['canoe', 'vehicles/canoe'], ['balloon', 'rides/balloon'], ['piano', 'rest/piano']].map(([k, f]) => [`eden:${k}`, kind(f)])) };
  const things = ['canoe', 'balloon', 'piano'].map((k, i) => ({ id: id(60 + i), name: k, kind: `eden:${k}`, ...(k === 'piano' ? {} : { moving: true }) })), [canoe, balloon, piano] = things;
  const all = new Map([me, ...things].map((r) => [r.id, r])), at = (m) => ({ ...ctx, me: m, rows: all, kinds: own, find: (_, verb) => [...all.values()].filter((x) => !verb || Object.hasOwn(own[x.kind]?.forms ?? {}, verb)) });
  assert.ok(own['eden:piano'].forms.stop && own['eden:canoe'].forms.steer && !own['eden:balloon'].forms.steer);
  for (const [form, boat, act, rest] of [['stop', canoe, 'carrier:stop', ''], ['land', canoe, 'carrier:land', ' [x=<m> z=<m>]'], ['stop', balloon, 'carrier:stop', ''], ['steer', balloon, 'carrier:steer', ' x=<m> z=<m>']]) {
    const e = notOffered(form, boat.id, at(me));
    assert.equal(e.message, `to ${form} ${boat.name} is for whoever rides in it: ${act}:${boat.id}${rest}; to get in first, ride:${boat.id}`);
    assert.deepEqual([e.code, e.try.act, e.choices.map((c) => c.act)], ['act-not-offered', `ride:${boat.id}`, [`ride:${boat.id}`, `${act}:${boat.id}${rest}`]]);
    assert.ok(!JSON.stringify(answerOf(e)).includes(piano.id), 'no other thing is named');
    const aboard = notOffered(form, boat.id, at({ ...me, parent: boat.id }));
    assert.deepEqual([aboard.try.act, aboard.choices], [`${act}:${boat.id}${rest}`, undefined], 'aboard: the act itself');
  }
  // one that stands still says when the act is there
  all.set(canoe.id, { ...canoe, moving: false });
  assert.match(notOffered('stop', canoe.id, at(me)).message, /rides in it, once it goes: carrier:stop:/);
  // the piano, asked to stop, is the piano; a train on its line has no such act for anyone aboard, and no piano stands in for it
  const train = { id: id(70), name: 'train', kind: 'eden:locomotive' };
  all.set(train.id, train);
  const e = notOffered('stop', train.id, at(me));
  assert.ok(!JSON.stringify(answerOf(e)).includes(piano.id), e.message);
});

// souls#7325: a thing `to_join` lists (one with roles) is joined by the `join` command, not by `act join:<id>`: the
// refusal's try is that command, never one of the thing's other offers (a chess table's `sit`).
test('join or leave as an act on a thing with roles: the try is the join or leave command, as to_join gives it', () => {
  const table = { id: id(11), name: 'chess table 11', kind: 'eden:chess_table' };
  const c = { ...ctx, rows: new Map([...rows, [table.id, table]]), kinds: { ...kinds, 'eden:chess_table': kind('games/chess_table') } };
  const e = notOffered('join', table.id, c);
  assert.equal(e.code, 'act-not-offered');
  assert.deepEqual(e.try, { command: `join ${table.id}`, name: 'chess table 11' });
  assert.deepEqual(e.choices.map((x) => x.command).slice(1), ['white', 'black'].map((r) => `join ${table.id} ${r}`));
  assert.match(e.message, /not an act: .* joined by the join command/);
  assert.deepEqual(notOffered('leave', table.id, c).try, { command: `leave ${table.id}`, name: 'chess table 11' });
  assert.equal(notOffered('join', mat.id, ctx).try?.command, undefined, 'a thing with no roles: not the command');
});

test('the codes are the three wrong forms, each a refusal by name', () => {
  assert.deepEqual(CODES, ['act-needs-an-id', 'act-missing-colon', 'act-not-offered']);
});

// souls#6429: `<verb>:<words>` is sent when `find` on the copy gives exactly one best match. `findOne` stands in for the
// daemon's: `find`'s whole answer, its rows as the find command gives them (with `metres` when placed).
const ada = { id: id(6), name: 'Ada', kind: 'eden:humanoid', soul: id(101), metres: 7 };
const answers = {
  library: { found: [{ id: id(7), name: 'library', kind: 'eden:building', metres: 40, in: 'Eden' }] },
  bench: { found: [{ id: id(8), name: 'bench', metres: 5 }, { id: id(9), name: 'bench', metres: 9 }], tied: 2 },
  'free bench': { found: [{ id: id(8), name: 'bench', metres: 5 }], unmatched: ['free'] },
  libary: { found: [{ id: id(7), name: 'library', metres: 40 }], read: ['libary as library'] },
  ada: { found: [ada] },
  'the sky': { found: [{ id: id(10), name: 'the sky' }] },
};
/** `find` with a verb keeps the rows whose kind offers it: here only the stool, for sit. */
const findOne = (words, verb) => {
  const a = answers[String(words).toLowerCase()] ?? { found: [] };
  return verb ? { ...a, found: a.found.filter((r) => verb === 'sit' && r.id === stool.id) } : a;
};
const named = { ...ctx, findOne, find: (w, v) => findOne(w, v).found };

test('souls#6429: one best match is the act, and the answer says what was meant', () => {
  const one = oneMatch('walk', 'library', named);
  assert.deepEqual(one, { act: `walk:${id(7)}`, resolved: { words: 'library', id: id(7), name: 'library', metres: 40, in: 'Eden' } });
  const typo = oneMatch('walk', 'libary', named);
  assert.equal(typo.act, `walk:${id(7)}`, 'a forgiven typo is sent');
  assert.deepEqual(typo.resolved.read, ['libary as library'], 'and says how it was read');
});

test('souls#6429: never a guess: two at the top, a word dropped, nothing found, or a row with no place', () => {
  assert.equal(oneMatch('walk', 'bench', named), null, 'tied');
  assert.equal(oneMatch('walk', 'free bench', named), null, 'unmatched');
  assert.equal(oneMatch('walk', 'lighthouse', named), null, 'nothing');
  assert.equal(oneMatch('walk', 'the sky', named), null, 'a walk goes to a placed row');
  assert.equal(oneMatch('walk', '', named), null);
  // the refusal that stands names the tied rows as its choices
  const e = needsAnId('walk', 'bench', named);
  assert.deepEqual([e.code, e.choices.map((c) => c.act)], ['act-needs-an-id', [`walk:${id(8)}`, `walk:${id(9)}`]]);
});

test('souls#6429: a verb other than walk takes a row that offers it; this Soul\'s own body is never the match', () => {
  answers.stool = { found: [{ ...stool, metres: 2 }] };
  assert.equal(oneMatch('sit', 'stool', named).act, `sit:${stool.id}`);
  assert.equal(oneMatch('sit', 'library', named), null, 'a library offers no sit');
  answers.oriel = { found: [{ ...me, metres: 0 }] };
  assert.equal(oneMatch('walk', 'oriel', named), null);
});

test('souls#6429: a Soul\'s name walks to them; sit on a Soul is refused, and its try is the walk', () => {
  assert.deepEqual(oneMatch('walk', 'Ada', named), { act: `walk:${ada.id}`, resolved: { words: 'Ada', id: ada.id, name: 'Ada', metres: 7 } });
  assert.equal(oneMatch('sit', 'Ada', named), null);
  const e = needsAnId('sit', 'Ada', named);
  assert.deepEqual(e.try, { act: `walk:${ada.id}`, name: 'Ada', checked: 'unknown' });
});

test('a gesture at a Soul by name is refused with the gesture that is made at somebody, not with a walk', () => {
  const at = { takes: { toward: { type: 'thing' } } }, forms = { ...named.kinds['eden:humanoid']?.forms, wave: {}, wave_at: at, bow: {}, bow_to: at, clap: {} };
  const own = { ...named, me, kinds: { ...named.kinds, 'eden:humanoid': { ...named.kinds['eden:humanoid'], forms } } };
  assert.equal(needsAnId('wave', 'Ada', own).try.act, `wave_at:${ada.id}`);
  assert.equal(needsAnId('bow', 'Ada', own).try.act, `bow_to:${ada.id}`);
  assert.equal(bodyChoices('wave', 'Ada', own)[0].act, `wave_at:${ada.id}`, 'as the daemon asks it');
  assert.equal(bodyChoices('clap', 'Ada', own), null);
  assert.equal(needsAnId('clap', 'Ada', own).try.act, `walk:${ada.id}`, 'nothing of the kind is made at somebody');
});

// souls#7288: `walk:windmill` on Eden, as find answered it: two windmills fit "windmill" equally, in two places
const mill = { id: id(11), name: 'eden-windmill', metres: 91, in: 'meadow, place-eden-east' };
const farmMill = { id: id(12), name: 'region-farm-hamlet-windmill', metres: 141, in: 'land-farm-wheat, place-region-farm-hamlet' };
answers.windmill = { found: [mill, farmMill, { id: id(13), name: 'walk-cliff-village-windmill-west' }], tied: 2 };
answers['rack beam'] = { found: [{ id: id(14), name: 'rack beam 1', metres: 3, in: 'rack frame 2, hall' }, { id: id(15), name: 'rack beam 2', metres: 5, in: 'rack frame 2, hall' }], tied: 2 };
answers['west lake'] = { found: [{ id: id(16), name: 'land-west-lake', in: 'commons' }, { id: id(17), name: 'land-west-lake', in: 'willows' }], tied: 2 };
answers.mill = { found: [mill, { ...farmMill, metres: 91 }], tied: 2 };
answers.cinema = { found: [], near: [{ id: id(18), name: 'village-amphitheatre' }, { id: id(19), name: 'cine-shed' }], unmatched: ['cinema'] };
answers['practice mat'] = { found: [mat] };

test('souls#7288: one match: of things the words fit equally, each somewhere else, the nearest is the one meant', () => {
  assert.equal(nearestOf(answers.windmill), mill);
  // a typo read as the name ties more rows, some with no distance (a region by that name): passed over
  answers.windmil = { found: [mill, farmMill, { id: id(20), name: 'region-cliff-village-windmill-west', in: 'ground 1' }], tied: 3, read: ['windmil as windmill'] };
  assert.equal(oneMatch('walk', 'windmil', named).act, `walk:${mill.id}`);
  // only a walk: another verb never takes one of several
  assert.equal(oneMatch('sit', 'windmill', { ...named, findOne: () => answers.windmill }), null);
  assert.deepEqual(oneMatch('walk', 'windmill', named), { act: `walk:${mill.id}`, resolved: { words: 'windmill', id: mill.id, name: 'eden-windmill', metres: 91, in: mill.in } });
});

test('souls#7288: several matches: in one place, as near, or one with no distance: refused, each candidate and its id in one line', () => {
  for (const w of ['rack beam', 'west lake', 'mill', 'bench']) assert.equal(oneMatch('walk', w, named), null, w);
  // the candidates are resolve's rows (`readyChoices`), each named as the act on its id
  const ready = answers['rack beam'].found.map(({ id: i, name, metres }) => ({ id: i, name, metres }));
  const e = needsAnId('walk', 'rack beam', named, ready);
  assert.equal(e.message, `walk:rack beam names 2 things, so nothing was sent; send one: walk:${id(14)} ("rack beam 1", 3 m); walk:${id(15)} ("rack beam 2", 5 m)`);
  assert.ok(!e.message.includes('\n'));
  assert.deepEqual(e.try, { act: `walk:${id(14)}`, name: 'rack beam 1', checked: 'unknown' });
});

test('souls#7288: no match: refused with the names nearest the words', () => {
  assert.equal(oneMatch('walk', 'cinema', named), null);
  const e = needsAnId('walk', 'cinema', named);
  assert.equal(e.try, undefined);
  assert.match(e.message, /nothing in the copy goes by those words; nearest names: village-amphitheatre, cine-shed; look/);
});

test('souls#7288: a word no act goes by, on a thing\'s name (music:practice mat): refused as that thing\'s missing act', () => {
  const e = noSuchAct('music', 'practice mat', named);
  assert.equal(e.code, 'act-not-offered');
  assert.match(e.message, /^"practice mat 2" offers no music \(it offers walk, .*unroll/);
  assert.notEqual(answerOf(e).code, 'intent.not-a-form-on-a-node');
  assert.equal(noSuchAct('fly', 'cinema', named), null, 'words that name nothing go to the world as they are');
});

test('act join:<name> with two things of that name: none is taken, each is named with its id; the one alone is joined by its command', () => {
  const deck = (n, metres) => ({ id: id(n), name: 'deck', kind: 'eden:deck', metres, in: `yard ${n}` }), of = (...found) => ({ ...named, rows: new Map(found.map((r) => [r.id, r])), kinds: { 'eden:deck': { roles: { builder: {} }, forms: {} } }, findOne: () => ({ found, ...(found.length > 1 ? { tied: found.length } : {}) }) });
  const e = noSuchAct('join', 'deck', of(deck(30, 4), deck(31, 9)));
  assert.equal(e.code, 'act-needs-an-id');
  assert.equal(e.message, `join:deck names 2 things, so nothing was sent; send one: join ${id(30)} (deck, 4 m); join ${id(31)} (deck, 9 m)`);
  assert.equal(e.try, undefined);
  assert.deepEqual(e.choices.map((c) => c.command), [`join ${id(30)}`, `join ${id(31)}`]);
  assert.equal(joinOfAct({ op: 'act', acts: ['join:deck'] }, { ...answerOf(e), sent: false }), null, 'the client runs no join of its own');
  assert.notEqual(noSuchAct('join', 'deck', of(deck(30, 4))).code, 'act-needs-an-id');
});

test('soulsimulation#10337: "take the blue cup" is that act on the cup, not a walk to it; a thing with the word in its name, and a word nothing there offers, are names as before', () => {
  const cup = { id: id(20), name: 'blue cup', kind: 'eden:cup', metres: 28 }, other = { id: id(21), name: 'white cup', kind: 'eden:cup', metres: 31 };
  const floor = { id: id(22), name: 'dance floor', kind: 'eden:floor', metres: 5 };
  const cups = { rows, me, extra: new Set(['walk', 'sit']), kinds: { 'eden:cup': { forms: { take: {}, sip: {} } }, 'eden:floor': { forms: { dance: {} } } } };
  cups.findOne = (words, verb) => {
    const ws = String(words).toLowerCase().split(/\s+/), found = [cup, other, floor].filter((r) => r.name.split(' ').some((n) => ws.includes(n)) && (!verb || Object.hasOwn(cups.kinds[r.kind].forms, verb)));
    const best = found.filter((r) => r.name.split(' ').every((n) => ws.includes(n)));
    return best.length ? { found: best } : { found, ...(found.length > 1 ? { tied: found.length } : {}) };
  };
  cups.find = (w, v) => cups.findOne(w, v).found;
  assert.equal(phraseAct('take the blue cup', cups), 'take:the blue cup');
  assert.equal(phraseAct('Take a cup', cups), 'take:a cup', 'several: the refusal then names each as a take');
  assert.deepEqual(needsAnId('take', 'a cup', cups).choices.map((c) => c.act), [`take:${cup.id}`, `take:${other.id}`]);
  for (const name of ['dance floor', 'blue cup', 'sip', 'take the pond', 'walk to the blue cup', 'dance the blue cup']) assert.equal(phraseAct(name, cups), null, name);
});
