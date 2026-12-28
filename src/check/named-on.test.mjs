// soulsimulation/soulsimulation#11707: a thing named with its place. `take:prep-spoon on prep-table` put the bowl beside the spoon in the
// Soul's hand: the act went to what the search found for it on that table, not to what the words before the place name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { needsAnId, oneMatch } from './wrong-form.mjs';
import { exactlyNamed } from '../find/exact.mjs';
import { find, verbsOf } from '../find/find.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`;
const kinds = {
  'my:body': { forms: { pick_up: { takes: { thing: { type: 'thing' } }, needs: [{ need: 'moves', by: 'carry' }] } } },
  'my:spoon': { motion: { how: 'one_hand' } }, 'my:post': { motion: { how: 'fixed' } }, 'my:table': { motion: { how: 'fixed' } },
  'my:chair': { motion: { how: 'fixed' }, slots: { seat: { posture: 'sit', admits: 'body' } }, forms: { sit: {} } },
  'my:picnic_table': { motion: { how: 'fixed' } }, 'my:basket': { motion: { how: 'one_hand' }, forms: { take: {} } }, 'my:tray': { motion: { how: 'two_hands' } },
  'my:book_stack': { motion: { how: 'two_hands' }, forms: { take: {} } }, 'my:stand': { motion: { how: 'two_hands' }, forms: { take: {} } }, 'my:guitar': { motion: { how: 'two_hands' }, forms: { take: {} } },
  'my:two_by_four': { motion: { how: 'two_hands' }, forms: { take: {} } }, 'my:calendar_entry': { motion: { how: 'one_hand' }, forms: { take: {} } },
  'my:lamp': { motion: { how: 'one_hand' }, forms: { take: {} } },
  'my:hook': { motion: { how: 'fixed' }, forms: { hang: { takes: { thing: { type: 'thing' } } } } },
  'my:bowl': { motion: { how: 'one_hand' }, forms: { take: {} }, card: { text: 'card' }, text: { card: 'A bowl with four spoonfuls of stew.' } },
};
kinds['my:cup_of_coffee'] = { motion: { how: 'one_hand' }, forms: { take: {} } };
kinds['my:pie'] = { motion: { how: 'one_hand' }, forms: { take: {} } };
kinds['my:counter'] = { motion: { how: 'fixed' }, forms: { take: { who: 'anyone', starts: 'act', effects: [{ change: 'create', kind: 'my:cup_of_coffee', into: 'actor_hand' }] } } };
kinds['my:guitar_stand'] = { motion: { how: 'two_hands' }, forms: { take: {} }, card: { text: 'card' }, text: { card: 'A stand that holds a bass guitar on the stage.' } };
kinds['my:door'] = { motion: { how: 'fixed' }, forms: { open: {} } };
kinds['my:mug'] = { motion: { how: 'one_hand' }, forms: { take: {}, drink: {} } };
kinds['my:cup_of_coffee'].forms.drink = {};
kinds['my:sofa'] = { motion: { how: 'pushed_by_one' }, slots: { seat: { posture: 'sit', admits: 'body' } }, forms: { sit: {} } };
const ME = { id: id(1), soul: id(2), scale: 'soul', kind: 'my:body', name: 'Ada', parent: id(3) };
const thing = (n, name, kind, parent, more = {}) => ({ id: id(n), name, kind: `my:${kind}`, parent: id(parent), scale: 'thing', ...more });
/** A kitchen with a table, a bowl and a spoon on it, and `more`. `hold`: whether the spoon can be carried. */
function kitchen(more = [], { hold = true } = {}) {
  const list = [ME, { id: id(3), name: 'Kitchen', kind: 'my:room' }, thing(10, 'prep-table', 'table', 3), thing(20, 'greens-bowl', 'bowl', 10),
    // its kind goes by another entry here, as an older world's spoon does
    thing(30, 'prep-spoon', 'wood', 10, hold ? { entry: 'my:spoon' } : { entry: 'my:post' }), ...more];
  const rows = new Map(list.map((r) => [r.id, r]));
  for (const r of rows.values()) { r.path = []; for (let p = rows.get(r.parent); p; p = rows.get(p.parent)) r.path.unshift(p.name); }
  let asked = 0;
  const findOne = (words, verb) => (asked++, { ...find(rows, words, { kinds, verb, self: ME.soul }), exact: exactlyNamed(rows, words, { self: ME.soul, can: (r) => !verb || verbsOf(kinds[r.entry ?? r.kind]).includes(verb) }) });
  const ctx = { rows, kinds, me: ME, findOne, find: (w, v) => findOne(w, v).found, hands: { take: 'pick_up', grab: 'pick_up' }, extra: new Set(['walk', 'sit', 'take', 'grab']) };
  return { searches: () => asked, ctx, does: (words, verb = 'take') => oneMatch(verb, words, ctx)?.act ?? null, says: (words, verb = 'take', ready = []) => needsAnId(verb, words, ctx, ready) };
}

test('the thing the words name is taken from where they say it is, never what else is there', () => {
  const { does } = kitchen();
  for (const w of ['prep-spoon on prep-table', 'the prep spoon on the prep table', 'spoon from prep-table', 'prep-spoon near prep-table', 'prep-spoon in Kitchen',
    'prep-spoon on prep-table in Kitchen', `prep-spoon on prep-table (${id(10)})`, `prep-spoon on ${id(10)}`]) assert.equal(does(w), `take:${id(30)}`, w);
  assert.equal(does('prep-spoon on prep-table', 'grab'), `grab:${id(30)}`);
  for (const w of ['greens-bowl on prep-table', `greens-bowl on prep-table (${id(10)})`, 'greens-bowl']) assert.equal(does(w), `take:${id(20)}`, w);
});

test('one that cannot be taken is said so by its name, and the bowl beside it is not what to send', () => {
  const { does, says } = kitchen([], { hold: false });
  for (const w of ['prep-spoon on prep-table', 'spoon on prep-table', `prep-spoon on prep-table (${id(10)})`]) {
    assert.equal(does(w), null, w);
    const e = says(w, 'take', [{ id: id(20), name: 'greens-bowl' }]);
    assert.match(e.message, /^nothing was sent: prep-spoon offers no take/, w);
    assert.doesNotMatch(JSON.stringify([e.try, e.choices, e.message]), /greens-bowl/, w);
  }
});

test('an id said for the thing is that thing, on whichever of many tables of one name it is; one that is not here is no other', () => {
  const tables = Array.from({ length: 12 }, (_, k) => [thing(100 + k, 'prep-table', 'table', 3), thing(200 + k, 'prep-spoon', 'spoon', 100 + k)]).flat(), { does, says } = kitchen(tables);
  assert.equal(does(`prep-spoon (${id(207)}) on prep-table`), `take:${id(207)}`);
  assert.equal(does(`${id(207)} on prep-table`), `take:${id(207)}`);
  assert.equal(does(`prep-spoon on prep-table (${id(107)})`), `take:${id(207)}`);
  assert.equal(does(`prep-spoon (${id(999)}) on prep-table`), null);
  assert.match(says(`prep-spoon (${id(999)}) on prep-table`).message, /nothing here has the id/);
  assert.equal(does('prep-spoon on prep-table'), null, 'thirteen are');
  assert.match(says('prep-spoon on prep-table').message, /names 4 things, so nothing was sent; send one/);
});

test('of two that fit, the one there is meant; two there are a question, and one that is elsewhere is said to be', () => {
  const blue = kitchen([thing(11, 'dining-table', 'table', 3), thing(31, 'blue prep-spoon', 'spoon', 11)]);
  assert.equal(blue.does('spoon on prep-table'), `take:${id(30)}`);
  assert.equal(blue.does('spoon on dining-table'), `take:${id(31)}`);
  assert.equal(blue.does('blue spoon on prep-table'), null);
  assert.match(blue.says('blue spoon on prep-table').message, new RegExp(`"blue prep-spoon" is somewhere else .*if you mean that, take:${id(31)}`));
  const both = kitchen([thing(31, 'blue prep-spoon', 'spoon', 10)]);
  assert.equal(both.does('spoon on prep-table'), null);
  assert.equal(both.says('spoon on prep-table').choices.length, 2);
  assert.equal(both.does('prep-spoon on prep-table'), `take:${id(30)}`, 'its whole name');
});

test('a place is never the thing, also said with its id', () => {
  const w = `prep-spoon in greens-bowl (${id(20)})`;
  assert.equal(kitchen().does(w), null);
  assert.equal(kitchen([thing(31, 'tea-spoon', 'spoon', 20)]).does(`tea-spoon in greens-bowl (${id(20)})`), `take:${id(31)}`);
});

test('a whole name with such a word in it is that name, and words that name nothing are read as before', () => {
  assert.equal(kitchen([thing(31, 'spoon on prep-table', 'spoon', 3)]).does('spoon on prep-table'), `take:${id(31)}`);
  const { does } = kitchen();
  assert.equal(does('spoonfuls'), `take:${id(20)}`);
  assert.equal(does('spoonfuls on prep-table'), `take:${id(20)}`);
});

test('a seat by where it is: of several of its name there, the nearest', () => {
  const { does } = kitchen([thing(40, 'stool', 'chair', 3), thing(41, 'stool', 'chair', 10)]);
  assert.equal(does('stool on prep-table', 'sit'), `sit:${id(41)}`);
  assert.match(does('stool in Kitchen', 'sit'), /^sit:/);
});

test('the words may be a stranger\'s: a line of many places is read in a few searches, and sends nothing', () => {
  const { does, says, searches } = kitchen();
  assert.equal(does('prep-spoon on prep-table in Kitchen'), `take:${id(30)}`);
  for (const tail of [' on z', ' on prep-table', ' in Kitchen']) for (const n of [4, 5, 25, 400]) {
    const before = searches();
    assert.equal(does(`prep-spoon${tail.repeat(n)}`), n > 4 || tail === ' on z' ? null : `take:${id(30)}`, `${n}${tail}`);
    assert.ok(searches() - before <= 24, `${n}${tail}: ${searches() - before} searches`);
  }
  assert.match(says(`prep-spoon${' on z'.repeat(25)}`).message, /^nothing was sent: more than 4 places are named/);
  const before = searches();
  does(`z${' on z'.repeat(400)}`);
  assert.ok(searches() - before <= 24, `words that name nothing: ${searches() - before} searches`);
});

test('an act of the place, which takes the thing, is read as before: "hang the coat on the hook"', () => {
  const { does, says } = kitchen([thing(50, 'coat-hook', 'hook', 3), thing(51, 'coat', 'spoon', 1)]);
  assert.equal(does('coat on coat-hook', 'hang'), `hang:${id(50)}`);
  assert.doesNotMatch(says('coat on prep-spoon', 'hang').message, /coat-hook/);
  assert.equal(does('coat on coat-hook'), null, 'a take is of the thing: it is in the hand, not there');
});

test('a named place the search finds and the copy has no row of is a place, said with its id too', () => {
  const { ctx } = kitchen(), square = { id: id(60), name: 'Market Square', kind: 'my:area' }, by = ctx.findOne;
  ctx.findOne = (w, v) => (w.includes(id(60)) ? { found: [square], exact: [] } : by(w, v));
  for (const w of [`greens-bowl on Market Square (${id(60)})`, `Market Square (${id(60)}) on prep-table`]) assert.doesNotThrow(() => { if (!oneMatch('take', w, ctx)) needsAnId('take', w, ctx); }, w);
});

test('a thing that is gone, named with its table: nothing is sent, the reason says what is there; what the thing itself has in it still finds it', () => {
  const { ctx, does, says } = kitchen();
  ctx.rows.delete(id(30));
  for (const verb of ['take', 'grab']) for (const w of ['prep-spoon on prep-table', 'the spoon on the prep-table', 'prep-spoon from prep-table', `prep-spoon on prep-table (${id(10)})`, 'prep-spoon on prep-table in Kitchen']) {
    assert.equal(does(w, verb), null, `${verb}: ${w}`);
    const no = says(w, verb);
    assert.match(no.message, /^nothing was sent: nothing here is called "(?:prep-spoon|the spoon)[^"]*"; prep-table holds greens-bowl \(/, no.message);
    assert.equal(no.try, undefined);
  }
  for (const w of ['stew on prep-table', 'the greens on prep-table', 'bowl on prep-table', 'the bowl of stew on prep-table']) assert.equal(does(w), `take:${id(20)}`, w);
  assert.equal(does('the big greens-bowl on prep-table'), `take:${id(20)}`, 'its whole name and a word more, as before');
  assert.equal(does('the big bowl on prep-table'), null, 'refused as before');
  assert.match(says('the big bowl on prep-table').message, /prep-table holds greens-bowl \(/);
});

test('a word of the room it is in may be said with a thing\'s own; a word of the table alone does not make the bowl on it another bowl', () => {
  const { ctx, does } = kitchen([thing(40, 'chair 4', 'chair', 10), thing(41, 'spoon 7', 'spoon', 10)]);
  ctx.rows.delete(id(30));
  assert.equal(does('the kitchen chair by the table', 'sit'), `sit:${id(40)}`);
  assert.equal(does('the kitchen spoon on the table', 'grab'), `grab:${id(41)}`);
  assert.notEqual(does('the kitchen spoon on the table'), `take:${id(20)}`, 'never the bowl of "spoonfuls"');
  assert.equal(does('prep-bowl on prep-table'), null, 'the bowl there is the greens-bowl');
  assert.equal(does('kitchen fork on the table'), null, 'nothing of its own');
});

test('plain words may say what the place is, "the table lamp on the table"; a name in one word, or a word of the place\'s name alone, makes nothing else there the thing', () => {
  const lamp = (n) => thing(n, `lamp ${n}`, 'lamp', 10);
  const one = kitchen([lamp(50)]), two = kitchen([lamp(50), lamp(51)]), bare = kitchen([thing(52, 'Bowl', 'spoon', 10)]);
  for (const verb of ['take', 'grab']) assert.equal(one.does('the table lamp on the table', verb), `${verb}:${id(50)}`);
  assert.equal(one.does('the table lamp on the prep-table'), `take:${id(50)}`);
  assert.equal(two.does('the table lamp on the table'), null);
  assert.deepEqual(two.says('the table lamp on the table').choices?.map((c) => c.act), [`take:${id(50)}`, `take:${id(51)}`], 'two there: which one is asked');
  assert.equal(one.does('table-lamp on the table'), null, 'one word is a name');
  for (const w of ['prep-bowl on prep-table', 'the prep bowl on the prep table', 'kitchen-bowl on prep-table', 'stew-bowl on prep-table', 'the big prep-bowl on prep-table']) for (const { does } of [one, bare]) assert.equal(does(w), null, w);
  assert.equal(one.does('the kitchen bowl on the table'), `take:${id(20)}`, 'the bowl of the kitchen');
});

test('the picnic basket gone from the picnic table, a bread-basket there is not it; a basket with no name of its own is', () => {
  const at = (name) => kitchen([thing(50, 'picnic table', 'picnic_table', 3), thing(51, name, 'basket', 50)]);
  for (const verb of ['take', 'grab']) for (const w of ['the picnic basket on the picnic table', `the picnic basket on the picnic table (${id(50)})`]) {
    const { does, says } = at('bread-basket');
    assert.equal(does(w, verb), null, w);
    assert.match(says(w, verb).message, /^nothing was sent: nothing here is called "the picnic basket"; "picnic table" holds bread-basket \(/);
    assert.equal(at('basket 1').does(w, verb), `${verb}:${id(51)}`, w);
  }
  assert.equal(at('bread-basket').does('the table basket on the picnic table'), `take:${id(51)}`);
});

test('what is named after "on", "in" or "from" is where the thing is, never what is taken, though it can be carried: a book stack, a stage\'s stand, a tray', () => {
  // [the place, its kind, the thing on it, its kind, that thing said with a word of the place]
  for (const [place, kind, name, its, said] of [['book stack', 'book_stack', 'calendar entry 1', 'calendar_entry', 'the stack calendar entry'], ['stage-bass', 'stand', 'stage-bass-bass_guitar', 'guitar', 'the stage guitar'], ['serving-tray', 'tray', 'spoon 5', 'spoon', 'the tray spoon']]) {
    const more = [thing(50, place, kind, 10), thing(51, name, its, 50)];
    for (const rows of [more, [...more].reverse()]) for (const verb of ['take', 'grab']) {
      const { does } = kitchen(rows), P = `(${id(50)})`, is = `${verb}:${id(51)}`, itself = `${verb}:${id(50)}`;
      for (const w of [`${name} on ${place}`, `${name} on ${place} ${P}`, `${name} from ${id(50)}`, `${name} (${id(51)}) on ${place}`, `${name} (${id(51)}) on ${place} ${P}`, `${id(51)} on ${place}`, `${said} on the ${place}`, `${said} from the ${place} ${P}`]) assert.equal(does(w, verb), is, w);
      for (const w of [place, `the ${place} from the prep-table`, `${place} on prep-table (${id(10)})`, `${place} ${P} on prep-table`]) assert.equal(does(w, verb), itself, w);
      const gone = kitchen([more[0]]);
      for (const w of [`${name} on ${place}`, `${name} on ${place} ${P}`, `${said} on the ${place}`, `${name} (${id(51)}) on ${place}`, `it from the ${place}`]) {
        assert.equal(gone.does(w, verb), null, `gone: ${w}`);
        assert.doesNotMatch(JSON.stringify([gone.says(w, verb).try, gone.says(w, verb).choices]), new RegExp(`${verb}:${id(50)}`), w);
      }
    }
  }
  const { does } = kitchen([thing(50, 'serving-tray', 'tray', 10), thing(51, 'cup', 'spoon', 50), thing(52, 'cup', 'spoon', 50)]);
  assert.equal(does('the tray cup on the serving-tray'), null, 'two there: which one is asked');
  assert.equal(kitchen([thing(53, 'two by four 1', 'two_by_four', 10)]).does('the kitchen two by four on the prep-table'), `take:${id(53)}`, 'a name with such a word in it');
});

test('a thing that is gone, named alone: the bowl on the prep-table is no prep-spoon; words that may tell of the bowl still find it', () => {
  const { ctx, does, says } = kitchen(), there = kitchen();
  assert.equal(there.does('prep-spoon'), `take:${id(30)}`);
  assert.equal(there.does('the prep spoon', 'grab'), `grab:${id(30)}`);
  ctx.rows.delete(id(30));
  for (const verb of ['take', 'grab']) for (const w of ['prep-spoon', 'the prep-spoon', 'the prep spoon', 'prep-bowl']) {
    assert.equal(does(w, verb), null, `${verb}: ${w}`);
    assert.match(says(w, verb).message, /^nothing was sent: nothing here is called "[^"]+"; prep-table holds greens-bowl \(/);
  }
  for (const w of ['greens-bowl', 'greens', 'the prep bowl', 'prep-table bowl', 'the bowl of stew']) assert.equal(does(w), `take:${id(20)}`, w);
});

test('"a coffee from the counter" draws one there, though a cup of coffee stands elsewhere; a pie the counter does not give is never a coffee', () => {
  const cafe = [thing(50, 'cafe-counter-3', 'counter', 3), thing(51, 'cafe-cup-1', 'cup_of_coffee', 10), thing(52, 'cafe-pie-1', 'pie', 10)], { does, says } = kitchen(cafe);
  for (const w of ['a coffee from the cafe-counter-3', 'coffee from the counter', 'a cup of coffee from the cafe-counter-3', 'something to drink from the cafe-counter-3', `something to drink at the cafe-counter-3 (${id(50)})`, `a coffee from the cafe-counter-3 (${id(50)})`, `coffee from ${id(50)}`, 'cafe-counter-3']) assert.equal(does(w), `take:${id(50)}`, w);
  assert.equal(does('a coffee from the prep-table'), `take:${id(51)}`);
  assert.equal(does('the coffee on the cafe-counter-3'), `take:${id(50)}`);
  assert.equal(does('the cup on the cafe-counter-3'), null, 'a cup said to stand there is gone, or was never there');
  const no = says('the cup on the cafe-counter-3');
  assert.match(no.message, /cafe-cup-1 is somewhere else .*: if you mean that, take:[0-9a-f]{32}-51; cafe-counter-3 gives a "cup of coffee": take:[0-9a-f]{32}-50$/);
  assert.deepEqual(no.try.act, `take:${id(51)}`);
  for (const w of ['a pie from the cafe-counter-3', 'pie from the counter', `a pie from the cafe-counter-3 (${id(50)})`, 'cafe-pie-1 from the cafe-counter-3', 'cafe-cup-1 from the cafe-counter-3']) assert.equal(does(w), null, w);
  const { does: with3 } = kitchen([...cafe, thing(53, 'cafe-cup-3', 'cup_of_coffee', 50)]);
  assert.equal(with3('a coffee from the cafe-counter-3'), `take:${id(53)}`, 'one that stands there is that one');
  // the pie said by its name, eaten: nothing is drawn for it, whether another pie or a cup is anywhere or not
  for (const more of [cafe, cafe.slice(0, 1)]) for (const verb of ['take', 'grab']) for (const w of ['the cafe-pie-2 on the cafe-counter-3', 'cafe-pie-2 on cafe-counter-3', `cafe-pie-2 on cafe-counter-3 (${id(50)})`]) assert.equal(kitchen(more).does(w, verb), null, w);
  assert.equal(kitchen(cafe.slice(0, 1)).does('a coffee from the cafe-counter-3'), `take:${id(50)}`, 'no cup anywhere');
  assert.match(kitchen(cafe.slice(0, 1)).says('the cup on the cafe-counter-3').message, /nothing here is called "the cup"; cafe-counter-3 gives a "cup of coffee": take:/);
});

test('a thing whose name only begins the name said is not taken for it, but by its own kind; what is fixed is never gone', () => {
  const stand = thing(50, 'stage-bass', 'guitar_stand', 3), guitar = thing(51, 'stage-bass-bass_guitar', 'guitar', 50);
  for (const verb of ['take', 'grab']) {
    const gone = kitchen([stand]), there = kitchen([stand, guitar]);
    assert.equal(gone.does('stage-bass-bass_guitar', verb), null, 'the guitar gone: never its stand, though its description names a bass guitar');
    assert.match(gone.says('stage-bass-bass_guitar', verb).message, /^nothing was sent: nothing here is called "stage-bass-bass_guitar"/);
    assert.equal(there.does('stage-bass-bass_guitar', verb), `${verb}:${id(51)}`);
    for (const { does } of [gone, there]) for (const w of ['stage-bass', 'stage-bass-stand', 'stage-bass-guitar_stand']) assert.equal(does(w, verb), `${verb}:${id(50)}`, w);
  }
  const { does } = kitchen([thing(60, 'Old Mill', 'post', 3), thing(61, 'door 1', 'door', 60)]);
  const sofa = kitchen([thing(60, 'house-9', 'post', 3), thing(61, 'living-sofa', 'sofa', 60)]);
  for (const w of ['house-9-sofa', 'house-sofa in house-9']) assert.equal(sofa.does(w, 'sit'), `sit:${id(61)}`, w);
  for (const w of ['mill-door', 'the old-mill-door', 'mill-door on the Old Mill']) assert.equal(does(w, 'open'), `open:${id(61)}`, w);
});

test('of several so named at the place, the one the whole words say best is that one, as in 0.6.41; two alike are asked about', () => {
  const alike = kitchen([thing(50, 'mug 1', 'mug', 10), thing(51, 'mug 2', 'mug', 10)]), told = kitchen([thing(50, 'left', 'mug', 10), thing(51, 'mug-b', 'mug', 10)]);
  assert.equal(alike.does('mug on the prep-table', 'drink'), null);
  assert.equal(told.does('mug on the prep-table', 'drink'), `drink:${id(51)}`);
});

test('what a name ends on is what it is: "the guitar on the table" beside a guitar stand; an act only the stall has is the stall\'s, though an apple lies on it', () => {
  kinds['my:stall'] = { motion: { how: 'fixed' }, forms: { take_apple: { who: 'anyone', starts: 'act', effects: [{ change: 'create', kind: 'my:apple', into: 'actor_hand' }] } } };
  Object.assign(kinds, { 'my:apple': { motion: { how: 'one_hand' }, forms: { take: {} } }, 'my:guitar': { motion: { how: 'two_hands' }, forms: { take: {} } }, 'my:guitar_stand': { motion: { how: 'two_hands' }, forms: { take: {} } } });
  const music = [thing(50, 'red one', 'guitar', 10), thing(51, 'by the wall', 'guitar_stand', 10)];
  for (const more of [music, [...music].reverse()]) for (const verb of ['take', 'grab']) {
    const { does } = kitchen(more);
    assert.equal(does('the guitar on the prep-table', verb), `${verb}:${id(50)}`);
    assert.equal(does('the guitar stand on the prep-table', verb), `${verb}:${id(51)}`);
  }
  const { does } = kitchen([thing(60, 'stall-1', 'stall', 3), thing(61, 'apple 1', 'apple', 60)]);
  assert.equal(does('an apple from the stall', 'take_apple'), `take_apple:${id(60)}`);
  assert.equal(does('the apple on the stall'), `take:${id(61)}`);
});

test('a building\'s own name said before a thing that is in it: "the red rug in the Red Hall"; a name of one word is still the whole name', () => {
  const hall = [thing(70, 'Red Hall', 'hall', 3, { scale: 'building' }), thing(71, 'living-rug', 'rug', 70), thing(72, 'living-lamp', 'lamp', 70)];
  Object.assign(kinds, { 'my:rug': { motion: { how: 'two_hands' }, forms: {} }, 'my:lamp': { motion: { how: 'two_hands' }, forms: {} } });
  const far = thing(73, 'red-house-rug', 'rug', 3);
  for (const more of [hall, [...hall, far], [far, ...hall]]) {
    const { does } = kitchen(more);
    assert.equal(does('the red rug on the Red Hall', 'grab'), `grab:${id(71)}`);
    assert.equal(does('the red lamp in the Red Hall', 'grab'), `grab:${id(72)}`);
  }
  assert.equal(kitchen([far, ...hall]).does('red-rug on the Red Hall', 'grab'), null);
  const { does } = kitchen([thing(74, 'red shelf', 'table', 3), thing(75, 'blue-rug', 'rug', 74), far]);
  assert.equal(does('the red rug on the red shelf', 'grab'), null, 'a shelf is no building: its name before the thing is the thing\'s');
});

test('words that name nothing here, before what the place gives: "another coffee", "a hot coffee", "two coffees" are said by the last word', () => {
  const counter = Object.keys(kinds).find((k) => /counter/.test(k)).replace('my:', '');
  const { does, says } = kitchen([thing(80, 'long bar', counter, 3), thing(81, 'blue bowl', 'bowl', 3)]);
  for (const w of ['another cup of coffee', 'another coffee', 'a fresh cup of coffee', 'a hot coffee', 'two coffees']) for (const at of ['long bar', `long bar (${id(80)})`]) assert.equal(does(`${w} from the ${at}`), `take:${id(80)}`, w);
  for (const w of ['a hot cup on the long bar', 'long-coffee-2 on the long bar', 'a hot soup from the long bar', 'hot-coffee-spoon from the long bar']) assert.equal(does(w), null, w);
  assert.match(says('it from the long bar').message, /long bar" gives a "cup of coffee": take:/);
});

test('"something on the stall" names no thing, so it is answered as before: the act on what is there, never "nothing is called something"', () => {
  const { does, says } = kitchen([thing(90, 'market rack', 'table', 3), thing(91, 'apple 1', 'apple', 90)]);
  for (const w of ['something on the market rack', 'something at the market rack', 'anything on the market rack']) {
    const { message } = says(w);
    assert.match(message, /take:[0-9a-f]{32}-91 is another thing, apple 1/, w);
    assert.doesNotMatch(message, /nothing here is called/, w);
  }
  for (const w of ['market rack', 'the pear on the market rack', 'some pear on the market rack']) assert.equal(does(w), null, w);
  assert.match(says('some pear on the market rack').message, /nothing here is called "some pear"/);
});

test('"something to eat on the table" is what is there to eat; "something to drink from the counter" its coffee, though an apple lies on it', () => {
  // The world's own entries: its apple has no `eat`, only its description tells of eating.
  for (const f of ['food/apple', 'kitchen/cup_of_coffee', 'furniture/counter', 'furniture/table']) { const e = JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${f}.json`, import.meta.url), 'utf8')); kinds[e.kind] = e; }
  const own = (n, name, kind, on) => thing(n, name, kind, on, { kind: `eden:${kind}` });
  const list = [own(95, 'long-table', 'table', 3), own(96, 'my-apple', 'apple', 95), own(97, 'long-counter', 'counter', 3), own(98, 'red-apple', 'apple', 97)];
  for (const more of [list, [...list].reverse()]) {
    const { does } = kitchen(more);
    for (const w of ['something to eat on the long-table', 'something to eat at the long-table', 'anything to eat on the long-table']) assert.equal(does(w), `take:${id(96)}`, w);
    assert.equal(does('something to eat on the long-table', 'bite'), `bite:${id(96)}`);
    for (const w of ['something to drink from the long-counter', 'something to eat from the long-counter']) assert.equal(does(w), `take:${id(97)}`, w);
  }
  // The apple is elsewhere: it is not taken for something on this table.
  assert.equal(kitchen([list[0], own(96, 'my-apple', 'apple', 10)]).does('something to eat on the long-table'), null);
});

test('"a cup from the counter", several counters known: the one at hand is meant, else nothing is sent and the nearest are named', () => {
  for (const f of ['furniture/counter', 'kitchen/cup_of_coffee']) { const e = JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${f}.json`, import.meta.url), 'utf8')); kinds[e.kind] = e; }
  const far = { ...thing(70, 'House', 'room', 0), scale: 'building', parent: null };
  const list = [thing(71, 'cafe-counter', 'counter', 3, { kind: 'eden:counter' }), far, thing(72, 'house-counter', 'counter', 70, { kind: 'eden:counter' }), thing(73, 'house-carry-cup', 'mug', 72, { aliases: ['cup'] }),
    thing(74, 'house-table', 'table', 70), thing(75, 'red lamp', 'lamp', 74), thing(76, 'loaf', 'bowl', 74)];
  const at = (metres) => { const k = kitchen(list); k.ctx.metres = (r) => metres[Number(r.id.split('-')[1])]; return k; };
  const lost = at({}), cafe = at({ 71: 1.2, 72: 41, 73: 41, 10: 2, 74: 40, 75: 40 }), house = at({ 71: 41, 72: 1.2, 73: 1.3, 10: 42, 74: 2 }), street = at({ 71: 9, 72: 41, 73: 41.4, 10: 9, 74: 40, 75: 40 }), both = at({ 71: 1, 72: 2, 73: 2 });
  for (const w of ['a cup from the counter', 'cup from counter', 'the cup from the counter']) {
    assert.equal(cafe.does(w), `take:${id(71)}`, `in the cafe its counter draws one: ${w}`);
    assert.equal(house.does(w), `take:${id(73)}`, `in the house a cup stands there: ${w}`);
    for (const k of [lost, street, both]) assert.equal(k.does(w), null, w);
  }
  const no = street.says('a cup from the counter');
  assert.match(no.message, /^nothing was sent: 2 places here go by those words, the nearest: cafe-counter, 9 m; house-counter, 41 m\. Say which, or send take:[0-9a-f]{32}-71 \(cafe-counter, 9 m\) or take:[0-9a-f]{32}-72 \(house-counter, 41 m\)$/);
  assert.equal(no.try, undefined, 'none of them is the one to try');
  assert.deepEqual(no.choices.map((c) => c.act), [71, 72, 73].map((n) => `take:${id(n)}`));
  assert.doesNotMatch(lost.says('a cup from the counter').message, /nearest/, 'no distance is known');
  // The same of any thing and any place, on it, in it or from it.
  for (const w of ['the lamp on the table', 'a lamp from the table']) { assert.equal(street.does(w), null, w); assert.equal(house.does(w), `take:${id(75)}`, w); assert.equal(cafe.does(w), null, w); }
  // Its number or its own name says which place; a name that is only this thing's says which thing.
  for (const w of ['the lamp on the house-table', 'a cup from the house-counter', `a cup from the counter (${id(72)})`]) assert.match(String(street.does(w)), /^take:/, w);
  assert.equal(street.does('red lamp on the table'), `take:${id(75)}`);
});

test('a table called `table-a` is not all of "the table": of two in the room it is asked which', () => {
  const { does, says } = kitchen([thing(77, 'table-a', 'mug', 3), thing(79, 'round-table-1', 'mug', 3)]);
  assert.equal(does('the table in the Kitchen', 'drink'), null);
  assert.match(says('the table in the Kitchen', 'drink').message, /names 2 things, so nothing was sent/);
  assert.equal(does('table-a in the Kitchen', 'drink'), `drink:${id(77)}`);
});

test('of two rooms of one name the one the Soul is in is meant; "something to eat on the table" is asked about too, with a table at hand it is that one', () => {
  const second = { id: id(170), name: 'Kitchen', kind: 'my:room' }, lamp = (n, on) => thing(n, `lamp ${n}`, 'lamp', on);
  assert.equal(kitchen([second, lamp(171, 3)]).does('the lamp in the kitchen'), `take:${id(171)}`, 'the Soul is in it');
  assert.equal(kitchen([second, lamp(172, 170)]).does('the lamp in the kitchen'), null, 'the lamp is in the other');
  for (const f of ['food/apple', 'furniture/table']) { const e = JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${f}.json`, import.meta.url), 'utf8')); kinds[e.kind] = e; }
  const own = (n, name, kind, on) => thing(n, name, kind, on, { kind: `eden:${kind}` }), k = kitchen([own(173, 'low-table', 'table', 3), own(174, 'my-apple', 'apple', 173)]);
  assert.equal(k.does('something to eat on the table'), null);
  assert.match(k.says('something to eat on the table').message, /^nothing was sent: 2 places here go by those words: prep-table; low-table\. Say which, or send take:[0-9a-f]{32}-174 \(my-apple on low-table\)$/);
  k.ctx.metres = (r) => ({ [id(173)]: 1, [id(10)]: 8 })[r.id];
  assert.equal(k.does('something to eat on the table'), `take:${id(174)}`);
  k.ctx.metres = (r) => ({ [id(173)]: 8, [id(10)]: 1 })[r.id];
  assert.equal(k.does('something to eat on the table'), null, 'the apple is on the other table');
});

test('"at", "near" and "by" a counter or a table, several known: never what stands on another one than the one at hand; its act is said', () => {
  kinds['my:chair'] = { motion: { how: 'one_hand' }, slots: { seat: { posture: 'sit', admits: 'body' } }, forms: { sit: {}, take: {} } };
  const house = { ...thing(270, 'House', 'room', 0), scale: 'building', parent: null }, places = [house, thing(271, 'cafe-counter', 'hook', 3), thing(272, 'house-counter', 'hook', 270), thing(273, 'cafe-table', 'table', 3), thing(274, 'house-table', 'table', 270)];
  const NEARLY = ['at', 'near', 'by', 'next to', 'beside'], at = (metres, more) => { const k = kitchen([...places, ...more]); k.ctx.metres = (r) => metres[Number(r.id.split('-')[1])]; return k; };
  for (const [what, kind, verb] of [['cup', 'mug', 'take'], ['chair', 'chair', 'sit'], ['chair', 'chair', 'take'], ['lamp', 'lamp', 'take']]) for (const [place, here, there] of [['counter', 271, 272], ['table', 273, 274]]) {
    const on = (n, p) => thing(n, `${what} ${n}`, kind, p, { aliases: [what] }), cafe = { [here]: 1, [there]: 41, 10: 9 }, home = { [here]: 41, [there]: 1, 10: 42 }, street = { [here]: 9, [there]: 41, 10: 9 };
    for (const w of NEARLY) {
      const said = `the ${what} ${w} the ${place}`;
      for (const stand of [cafe, street, {}]) assert.equal(at(stand, [on(280, there)]).does(said, verb), null, `${verb} ${said}, on the other one`);
      assert.equal(at(home, [on(280, there)]).does(said, verb), `${verb}:${id(280)}`, `${verb} ${said}, on the one at hand`);
      assert.match(at(cafe, [on(280, there)]).says(said, verb).message, new RegExp(`^nothing was sent: .*${verb}:${id(280)}`), 'the answer has the act on it');
    }
  }
});

test('a thing by its whole name is that thing, though the stand it is on can be taken too and begins its name', () => {
  const guitar = (more = {}) => kitchen([thing(290, 'stage-bass', 'bass_stand', 3), ...(more.gone ? [] : [thing(291, 'stage-bass-bass_guitar', 'heavy_guitar', 290)])]);
  kinds['my:bass_stand'] = { motion: { how: 'two_hands' }, forms: { take: {} }, card: { text: 'card' }, text: { card: 'A stand that holds a bass guitar on the stage.' } };
  kinds['my:heavy_guitar'] = { motion: { how: 'two_hands' }, forms: { play: {} } }; // it has no `take` of its own: the hands take it
  for (const w of ['stage-bass-bass_guitar', 'the stage-bass-bass_guitar', 'stage-bass-bass_guitar on stage-bass']) {
    const { does, says } = guitar();
    if (does(w) === null) assert.doesNotMatch(says(w).message, /nothing here is called/, w);
    assert.equal(does(w), `take:${id(291)}`, w);
  }
  assert.equal(guitar().does('stage-bass'), `take:${id(290)}`);
  assert.equal(guitar({ gone: true }).does('stage-bass-bass_guitar'), null, 'gone, the stand is not taken for it');
});
