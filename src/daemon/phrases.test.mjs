// soulsimulation/soulsimulation#10850: acts said in plain words, over the kit's own kinds and the search the client uses.
// `act "put out the fire"` was a walk to the fire, answered done with the fire still lit: only the first word of a phrase was
// tried as an act. An act of several words is that act on the thing named; one nothing named offers is refused, never a walk.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { encode } from 'cborg';
import { rowsOf } from '../brief/copy.mjs';
import { askable, find } from '../find/find.mjs';
import { actsOf, bind } from './intents.mjs';

const KINDS = new URL('../../kit/share/content/kinds/', import.meta.url);
const kinds = Object.fromEntries(readdirSync(KINDS, { recursive: true }).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(f.replaceAll('\\', '/'), KINDS), 'utf8'))).filter((e) => e?.kind).map((e) => [e.kind, e]));
const id = (n) => `${Buffer.from('scope').toString('hex').padEnd(32, '0')}-${n}`, ref = (n) => [Buffer.from(id(n).slice(0, 32), 'hex'), n];
const called = (kind) => kind.replace(/^.*:/, '').replace(/_/g, ' ');

/** A world with this Soul's body and the things `of` (`{kind: metres}`, several as a list), 2 the first; `Ada`: another Soul's body; `names`: given names by number. Gives `say(words)`: what is sent. */
function world(of, { Ada = false, names = {} } = {}) {
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, x, soul) => put([[1, ref(n)], [2, kind], [3, ref(1)], [7, new Map([[2, [x * 1e6, 0, 0]]])], [9, soul ? [[1, new Map([[1, 'souls:body-of'], [2, [ref(n), ref(soul)]]])]] : []], [10, []]]);
  const things = Object.entries(of).flatMap(([kind, xs]) => [xs].flat().map((x) => [kind, x])).map(([kind, x], i) => node(i + 2, kind, x));
  const hall = put([[1, ref(1)], [2, 'eden:ground'], [9, []], [10, [node(900, 'eden:humanoid', 0, 901), ...(Ada ? [node(800, 'eden:humanoid', 4, 801)] : []), ...things]]]);
  const copy = { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, rows = rowsOf(copy);
  if (Ada) rows.get(id(800)).name = 'Ada';
  for (const [n, name] of Object.entries(names)) rows.get(id(n)).name = name;
  const search = (words, verb, self) => find(rows, words, { verb, kinds, self, metres: (r) => (r.pos ? r.pos[0] / 1e6 : undefined) });
  bind({ NS: 'eden', ME: id(901), heldKinds: () => kinds, copy, findRows: (w, v) => search(w, v).found ?? [], findOne: (w, v) => search(w, v, id(901)), readyChoices: () => [], unreachedNow: () => null, slidesNow: () => null });
  const name = (i) => (i === id(900) ? 'me' : i === id(800) ? rows.get(i).name : i ? called(rows.get(i).kind) : '');
  return (...words) => {
    try {
      const [c, ...more] = actsOf(words, { resolve: true });
      return [c.verb.replace(/^eden:/, ''), name(c.this), ...Object.values(c.args ?? {}).filter((v) => rows.has(v)).map(name), ...more.map((m) => `+${m.verb}`)].filter(Boolean).join(' ');
    } catch (e) { return e; }
  };
}

test('every act of several words in the kit, said in plain words, is that act on its thing: together, with the thing between its two words, and with hyphens', () => {
  let said = 0;
  for (const [kind, entry] of Object.entries(kinds)) {
    const acts = Object.entries(entry.forms ?? {}).filter(([f, form]) => f.includes('_') && askable(form)).map(([f]) => f), thing = called(kind);
    if (!acts.length || kind === 'eden:humanoid') continue;
    const say = world({ [kind]: 3 });
    for (const f of acts) {
      const w = f.split('_');
      for (const words of [`${w.join(' ')} the ${thing}`, `${w.join('-')} the ${thing}`, ...(w.length === 2 ? [`${w[0]} the ${thing} ${w[1]}`] : [])]) { assert.equal(say(words)?.message ?? say(words), `${f} ${thing}`, words); said++; }
    }
  }
  assert.ok(said > 1000, `${said} phrases`);
});

test('the own body\'s acts: with a thing they are done to it, or to another Soul; alone they are the body\'s; `look` and `wait` are no commands there', () => {
  const say = world({ 'eden:campfire': 3, 'eden:cup': 5, 'eden:table': 7 }, { Ada: true }), forms = Object.entries(kinds['eden:humanoid'].forms).filter(([f, form]) => f.includes('_') && askable(form));
  for (const [f, form] of forms) {
    const w = f.split('_').join(' '), takes = Object.values(form.takes ?? {}).filter((t) => !t.select);
    const moves = (form.needs ?? []).find((n) => n.need === 'moves');
    // what is carried or pushed, and nothing else: no fire, no Soul
    if (moves) { assert.equal(say(`${w} the ${moves.by === 'carry' ? 'cup' : 'table'}`), `${f} me ${moves.by === 'carry' ? 'cup' : 'table'}`); for (const x of ['the campfire', 'Ada']) assert.equal(say(`${w} ${x}`)?.code, 'act-not-offered', `${w} ${x}`); }
    else if (takes.length === 1 && takes[0].type === 'thing' && f !== 'go_to') { assert.equal(say(`${w} the campfire`), `${f} me campfire`); assert.equal(say(`${w} Ada`), `${f} me Ada`); }
    else if (f !== 'go_to') assert.equal(say(w), `${f} me`);
  }
  assert.equal(say('pick the cup up'), 'pick_up me cup'); assert.equal(say('sit down on the campfire'), 'sit campfire');
  assert.equal(say('go to the campfire'), 'walk campfire');
});

test('an act of the own body alone is never aimed at another Soul: refused with that act alone and the walk to them', () => {
  const say = world({ 'eden:campfire': 3 }, { Ada: true });
  for (const [words, f] of [['dance with Ada', 'dance'], ['sit down with Ada', 'sit_down'], ['dance:Ada', null]]) {
    const e = say(words); assert.ok(e instanceof Error, `${words}: ${e}`);
    assert.equal(e.choices?.at(-1).act ?? e.try?.act, `walk:${id(800)}`, words);
    if (f) { assert.match(e.message, new RegExp(`^nothing was sent: ${f} is done by your own body alone, not to Ada: send ${f}, or walk to them, walk:`)); assert.equal(e.try.act, f); }
  }
  assert.match(say('meet Ada').message, /^nothing was sent: there is no act meet toward Ada: walk to them, walk:/);
  for (const words of ['wave at Ada', 'wave to Ada', 'wave towards Ada']) assert.equal(say(words), 'wave_at me Ada', words);
  assert.equal(say('bow to Ada'), 'bow_to me Ada'); assert.equal(say('nod to Ada'), 'nod_at me Ada'); assert.equal(say('walk to Ada'), 'walk Ada'); assert.equal(say('Ada'), 'walk Ada');
});

test('a hand takes what is carried: no "take a look" of a Soul called so, and no Soul for a thing its last name fits', () => {
  const say = world({ 'eden:floor_lamp': 5, 'eden:cup': 7 }, { Ada: true, names: { 2: 'hall light', 800: 'Mark Light' } });
  for (const words of ['take a light', 'take a look', 'take Mark Light']) assert.ok(say(words) instanceof Error, `${words}: ${say(words)}`);
  assert.match(say('look at the light').message, /^look_at:the light names 2 things, so nothing was sent/);
  assert.equal(say('look at Mark'), 'look_at me Mark Light'); assert.equal(say('look at Mark Light'), 'look_at me Mark Light'); assert.equal(say('take a cup'), 'take cup'); assert.equal(say('grab a cup'), 'pick_up me cup');
  assert.equal(world({ 'eden:cup': 5, 'eden:campfire': 7 }, { names: { 2: 'red cup', 3: 'red cup' } })('pick up the red cup'), 'pick_up me cup');
});

test('an act said without quotes is one phrase; words that are acts by turns stay a list', () => {
  const say = world({ 'eden:campfire': 3, 'eden:television': 6 });
  for (const words of ['put out the fire', 'put the fire out', 'put_out the fire', 'add fuel to the fire']) assert.equal(say(...words.split(' ')), say(words), words);
  assert.equal(say('put', 'the', 'fire', 'out'), 'put_out campfire'); assert.equal(say('look', 'around'), 'look_around me');
  assert.equal(say('wave', 'clap'), 'wave me +eden:clap');
  // a last word that is an act too: part of the pond's name here, though eight tables go before it in a search; of no thing's name there
  const park = world({ 'eden:pond': 90, 'eden:picnic_table': [4, 5, 6, 7, 8, 9, 10, 11] }, { names: { 2: 'land-park-pond', ...Object.fromEntries([3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, `park table ${n}`])) } });
  assert.equal(park('walk', 'around', 'the', 'park'), 'walk_around pond');
  assert.equal(world({ 'eden:guitar': 4 })('take', 'the', 'guitar', 'play'), 'take guitar +eden:play');
  // "the" alone names nothing, though one thing here can be taken; and "sit on the swing" at one called "swings" is one act
  for (const words of [['take', 'the', 'toast'], ['take:the']]) assert.ok(world({ 'eden:guitar': 9 })(...words) instanceof Error, words.join(' | '));
  assert.equal(world({ 'eden:swings': 5 })('sit', 'on', 'the', 'swing'), 'sit swings');
});

test('one thing goes before several and the nearer before the farther; a small word after an act of one word makes it one phrase; what is called so is walked to', () => {
  // only hearths offer `sit_by`, and the camp fire is the one to sit at
  const camp = world({ 'eden:campfire': 6, 'eden:hearth': [40, 50] });
  for (const words of ['sit by the fire', 'sit at the campfire']) { assert.equal(camp(words), 'sit campfire', words); assert.equal(camp(...words.split(' ')), 'sit campfire', words); }
  assert.equal(world({ 'eden:campfire': 6, 'eden:hearth': 40 })('sit by the fire'), 'sit campfire');
  assert.equal(world({ 'eden:campfire': 60, 'eden:hearth': 4 })('sit by the fire'), 'sit_by hearth'); assert.equal(world({ 'eden:campfire': 6, 'eden:hearth': 40 })('sit by the hearth'), 'sit_by hearth');
  // the boiler of the locomotive (`light_fire`) is not what is meant, also with two fires to light
  const rail = world({ 'eden:campfire': 6, 'eden:locomotive': 80 });
  assert.equal(rail('light the fire'), 'light campfire'); assert.equal(rail('light', 'the', 'fire'), 'light campfire');
  for (const words of ['put out fire', 'put out the fire', 'light fire', 'light a fire']) for (const got of [rail(words), rail(...words.split(' '))]) assert.equal(got, `${words.startsWith('put') ? 'put_out' : 'light'} campfire`, words);
  assert.equal(world({ 'eden:cup': 6, 'eden:locomotive': 80 })('light fire'), 'light_fire locomotive');
  const two = world({ 'eden:campfire': 6, 'eden:hearth': 40, 'eden:locomotive': 80 });
  for (const e of [two('light the fire'), two('light fire'), two('light', 'the', 'fire')]) assert.match(e.message, /^light:(?:the )?fire names 2 things, so nothing was sent/);
  // a player called Fire takes no act from the fire, and is still the one walked and waved to
  const player = world({ 'eden:campfire': 6, 'eden:locomotive': 80 }, { Ada: true, names: { 2: 'Eden fire', 800: 'Fire' } }); // the fire has a name, as Eden's; without one `find` puts the locomotive's state `fire` first
  for (const [words, does] of [['light the fire', 'light campfire'], ['sit by the fire', 'sit campfire'], ['put out the fire', 'put_out campfire'], ['go to the fire', 'walk Fire'], ['wave to Fire', 'wave_at me Fire']])
    for (const got of [player(words), player(...words.split(' '))]) assert.equal(got?.message ?? got, does, words);
  // a house of that name has `go_to_room`
  const home = world({ 'eden:cabin': 9, 'eden:campfire': 6 }, { names: { 2: 'living-room' } });
  for (const words of ['go to the living room', 'walk to the living room']) { assert.equal(home(words)?.message ?? home(words), 'walk cabin', words); assert.equal(home(...words.split(' '))?.message ?? home(...words.split(' ')), 'walk cabin', words); }
});

test('an act nothing named offers is refused with what the thing does offer and the walk to it, and is never a walk answered done', () => {
  const say = world({ 'eden:campfire': 3, 'eden:television': 6, 'eden:sawhorse': 9, 'eden:cup': 12, 'eden:speaker': 15, 'eden:apple': 18, 'eden:crate': 21, 'eden:nursery_pot': 24 });
  const no = (words, code, text) => { const e = say(words); assert.equal(e?.code, code, `${words}: ${e?.message ?? e}`); assert.match(e.message, text, words); return e; };
  for (const words of ['douse the fire', 'extinguish the campfire', 'put the fire down', 'take off the campfire']) assert.deepEqual(no(words, 'act-not-offered', /^nothing was sent: campfire 2 offers no .*\(it offers walk, light, put_out, warm, add_fuel, sit\)/).choices.at(-1), { act: `walk:${id(2)}`, name: 'campfire 2' });
  no('turn off the television', 'act-not-offered', /offers no turn_off \(it offers walk, switch_on, switch_off/);
  // the speaker's card says "switch it on": that is no name of it, and it was walked to
  no('switch off the speaker', 'act-not-offered', /^nothing was sent: speaker 6 offers no switch_off/);
  // another act by the same first word, and another thing the words fit in part, are not what was said
  no('take off the nursery pot', 'act-not-offered', /offers no take_off \(it offers walk, take/); no('open the apple', 'act-not-offered', /^nothing was sent: apple 7 offers no open/);
  // words left over: named, with the act to send
  assert.equal(no('put out the fire please', 'act-needs-an-id', /campfire 2 offers put_out, and "the fire please" names it only in part: send put_out:/).try.act, `put_out:${id(2)}`);
  no('douse the volcano', 'act-needs-an-id', /nothing in the copy goes by those words/);
});

test('two that fit are named and none is sent; a name with an act\'s word in it, and a place, are walks as before', () => {
  assert.match(world({ 'eden:campfire': 3, 'eden:hearth': 6, 'eden:ash_hearth': 9 })('put out the hearth').message, /^put_out:the hearth names 2 things, so nothing was sent; send one: put_out:/);
  const say = world({ 'eden:pull_up_bar': 3, 'eden:campfire': 6, 'eden:climbing_frame': 12, 'eden:parasol': 15 });
  for (const [words, does] of [['pull up bar', 'walk pull up bar'], ['pull up the pull up bar', 'pull_up pull up bar'], ['campfire', 'walk campfire'], ['the campfire', 'walk campfire'], ['near the campfire', 'walk campfire'], ['walk to the campfire', 'walk campfire'],
    ['light the campfire', 'light campfire'], ['climb climbing frame', 'climb climbing frame'], ['open parasol', 'open parasol']]) assert.equal(say(words)?.message ?? say(words), does, words);
  assert.equal(world({ 'eden:wave_to_each_other': 3, 'eden:nod_to_each_other': 6 })('wave to each other'), 'walk wave to each other');
  // several of one name, which an act's word begins (`top_up`): the walks to them, as before
  assert.match(world({ 'eden:room': 3, 'eden:floor': 6, 'eden:watering_can': 9 }, { names: { 2: 'Top room', 3: 'Top room' } })('Top room').message, /^walk:Top room names 2 things, so nothing was sent/);
});
