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

/** A world with this Soul's body and one thing of each of `of` (`{kind: metres}`), 2 the first; `Ada`: another Soul's body; `names`: given names by number. Gives `say(words)`: what is sent. */
function world(of, { Ada = false, names = {} } = {}) {
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, x, soul) => put([[1, ref(n)], [2, kind], [3, ref(1)], [7, new Map([[2, [x * 1e6, 0, 0]]])], [9, soul ? [[1, new Map([[1, 'souls:body-of'], [2, [ref(n), ref(soul)]]])]] : []], [10, []]]);
  const things = Object.entries(of).map(([kind, x], i) => node(i + 2, kind, x));
  const hall = put([[1, ref(1)], [2, 'eden:ground'], [9, []], [10, [node(900, 'eden:humanoid', 0, 901), ...(Ada ? [node(800, 'eden:humanoid', 4, 801)] : []), ...things]]]);
  const copy = { roots: () => JSON.stringify({ 0: hall.toString('hex') }), record: (h) => held.get(h) }, rows = rowsOf(copy);
  if (Ada) rows.get(id(800)).name = 'Ada';
  for (const [n, name] of Object.entries(names)) rows.get(id(n)).name = name;
  const search = (words, verb, self) => find(rows, words, { verb, kinds, self, metres: (r) => (r.pos ? r.pos[0] / 1e6 : undefined) });
  bind({ NS: 'eden', ME: id(901), heldKinds: () => kinds, copy, findRows: (w, v) => search(w, v).found ?? [], findOne: (w, v) => search(w, v, id(901)), readyChoices: () => [], unreachedNow: () => null, slidesNow: () => null });
  const name = (i) => (i === id(900) ? 'me' : i === id(800) ? 'Ada' : i ? called(rows.get(i).kind) : '');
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
  const say = world({ 'eden:campfire': 3, 'eden:cup': 5 }, { Ada: true }), forms = Object.entries(kinds['eden:humanoid'].forms).filter(([f, form]) => f.includes('_') && askable(form));
  for (const [f, form] of forms) {
    const w = f.split('_').join(' '), takes = Object.values(form.takes ?? {}).filter((t) => !t.select);
    if (takes.length === 1 && takes[0].type === 'thing' && f !== 'go_to') { assert.equal(say(`${w} the campfire`), `${f} me campfire`); assert.equal(say(`${w} Ada`), `${f} me Ada`); }
    else if (f !== 'go_to') assert.equal(say(w), `${f} me`);
  }
  assert.equal(say('pick the cup up'), 'pick_up me cup'); assert.equal(say('sit down on the campfire'), 'sit campfire');
  assert.equal(say('go to the campfire'), 'walk campfire');
});

test('an act said without quotes is one phrase; words that are acts by turns stay a list', () => {
  const say = world({ 'eden:campfire': 3, 'eden:television': 6 });
  for (const words of ['put out the fire', 'put the fire out', 'put_out the fire', 'add fuel to the fire']) assert.equal(say(...words.split(' ')), say(words), words);
  assert.equal(say('put', 'the', 'fire', 'out'), 'put_out campfire'); assert.equal(say('look', 'around'), 'look_around me');
  assert.equal(say('wave', 'clap'), 'wave me +eden:clap');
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
  // several of one name, which an act's word begins (`top_up`): the walks to them, as before
  assert.match(world({ 'eden:room': 3, 'eden:floor': 6, 'eden:watering_can': 9 }, { names: { 2: 'Top room', 3: 'Top room' } })('Top room').message, /^walk:Top room names 2 things, so nothing was sent/);
});
