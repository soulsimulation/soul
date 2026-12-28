// A refusal's detail as the daemon reads it from a `wireFrame` line, and the next step after an activity's refusal.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { encode } from '../history/day.mjs';
import { DEFAULT_PKG } from './client.mjs';
import { stepIn, walkedFor, activityTry, amountTry, answerParts, crewTry, fullHandsTry, goneTry, handsAt, handTry, joinTry, mayBySelf, memberTry, moveRoles, movesTry, namedTry, progressTimes, namedAgain, putTry, readableDetail, selectedTry, sentDetail, standTry } from './refusal.mjs';
import { UNKNOWN_HERE } from '../together/members.mjs';
import { KIT } from '../../tools/kit.mjs';
import { nameSaid, shownEntry } from '../soul/clean.mjs';

test('continuous activities: an act\'s progress answer reads as accepted with how long the world gives it, left_us', async () => {
  const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  // worldd's `answers::progress`: {1: version, 2: {1: actor, 2: sequence, 3: 3 (accepted), 4: intent id, 5: µs left}}
  const answer = (fields) => wire.wireFrame(encode(new Map([[1, [1, 2, 3, 4]], [2, new Map(fields)]])));
  const p = answerParts(answer([[1, 0], [2, 9], [3, 3], [4, new Uint8Array(17)], [5, 3_610_000_000]]));
  assert.deepEqual([p.kind, p.a, p.c, p.d, p.detail], ['answer', '9', '3', '-', 'left_us=3610000000']);
  assert.equal(answerParts(answer([[1, 0], [2, 9], [3, 3], [4, new Uint8Array(17)]])).detail, '', 'a joint move\'s accept gives none');
  assert.equal(answerParts(answer([[1, 0], [2, 9], [3, 1], [4, new Uint8Array(17)], [5, [1, 2]]])).detail, '', 'a receipt\'s entries are not time');
});

test('souls#6621: an accepted answer\'s times: its deadline, and a walk\'s expected time when the world says one', () => {
  assert.deepEqual(progressTimes('3', 'left_us=54000000 expected_us=25500000'), { left_ms: 54_000, expected_ms: 25_500 });
  assert.deepEqual(progressTimes('3', 'left_us=3610000000'), { left_ms: 3_610_000 }, 'a world that says none: the deadline alone');
  assert.equal(progressTimes('3', ''), null, 'a joint move\'s accept');
  assert.equal(progressTimes('2', 'left_us=5'), null, 'a refusal\'s words are not time');
  assert.equal(progressTimes('3', 'left_us=5 something else'), null);
});

const ada = { id: `ab${'01'.repeat(15)}-7`, name: 'Ada', parent: `cd${'00'.repeat(15)}-1` };
const ground = { id: `cd${'00'.repeat(15)}-1`, name: 'ground', kind: 'eden:ground@1220ff' };
const basket = { id: `cd${'00'.repeat(15)}-9`, name: 'the basket', kind: 'eden:harvest_together@1220ee', parent: ground.id };
const onGround = { id: `ef${'00'.repeat(15)}-3`, parent: ground.id, kind: 'eden:hug_activity' };
const atBasket = { id: `ef${'00'.repeat(15)}-4`, parent: basket.id, kind: 'eden:harvest_together_activity' };
const rows = new Map([ada, ground, basket, onGround, atBasket].map((r) => [r.id, r]));

test('a refusal line keeps its seven fields and its detail, spaces and all; other lines carry none', () => {
  const p = answerParts('answer 4 8450ab 2 together.too-far - - souls:hug: ab:7 stands 7550000 µm from its place');
  assert.deepEqual([p.kind, p.a, p.c, p.d, p.names, p.op], ['answer', '4', '2', 'together.too-far', '-', '-']);
  assert.equal(p.detail, 'souls:hug: ab:7 stands 7550000 µm from its place');
  assert.equal(answerParts('answer 4 8450ab 1 - 1=ab-1 -').detail, '', 'a receipt has none');
  assert.deepEqual([answerParts('answer 4 - 2 x').names, answerParts('answer 4 - 2 x').op], ['-', '-'], 'short lines keep their dashes');
  assert.equal(answerParts('outcome stream.resumed').detail, '');
});

test('the detail reads in metres and names the bodies it means, when the copy has one row for the short id', () => {
  assert.equal(readableDetail('souls:hug: ab:7 stands 7550000 µm from its place, it steps at most 700000 µm', rows.values()),
    `souls:hug: Ada (${ada.id}) stands 7.55 m from its place, it steps at most 0.70 m`);
  assert.equal(readableDetail('cd:9 and ee:5', rows.values()), `"the basket" (${basket.id}) and ${UNKNOWN_HERE} (ee:5)`, 'an id the copy lacks is said to be unknown, never left bare (#8796)');
  assert.equal(readableDetail('x'.repeat(500), []).length, 400);
});

test('names are printed clean in a refusal: a kind\'s own words stand in quotes, and the world\'s step is read apart from them', () => {
  const says = 'Wait; next: stand by the old "door"', kinds = { 'my:bell': { kind: 'my:bell', text: { busy: says }, forms: { ring: { needs: [{ need: 'state', says: 'busy' }] } } } };
  const sent = (text) => sentDetail(text, [], kinds), shown = (text) => readableDetail(text, [], kinds);
  // the world's own step comes after them, or none does
  assert.equal(shown(`its ringing is yes; it must be no: ${says}; next: stop`), 'its ringing is yes; it must be no: "Wait; next: stand by the old \'door\'"; next: stop');
  assert.equal(sent(`its ringing is yes; it must be no: ${says}; next: stop`), 'its ringing is yes; it must be no; next: stop');
  assert.equal(sent(`its ringing is yes; it must be no: ${says}`), 'its ringing is yes; it must be no');
  assert.equal(stepIn(sent(`its ringing is yes; it must be no: ${says}`)), '');
  assert.equal(stepIn(sent(`it is wet: ${says}; its rain becomes 0 in 2 s, when its trip ends; next: stop, or wait 2 s, then ask again`)), 'stop, or wait 2 s, then ask again');
  assert.equal(stepIn(sent(`it is wet: ${says}; its rain becomes 0 in 2 s, when its trip ends`)), '');
  // cut by the world to its room (`answer_detail`): the beginning before the mark, and an end that stands alone
  assert.equal(sent('it is wet: Wait; next: stand by…; next: stop'), 'it is wet; next: stop');
  assert.equal(stepIn(sent('it is wet: Wait; next: stand by the…')), '');
  assert.equal(stepIn(sent('it is wet: Wa…; next: stand by the old "door"')), '');
  assert.equal(stepIn(sent('next: stand by the…')), '');
  // nothing unseen and no backtick in either
  assert.equal(shown('it is `wet`\u202e\n now'), 'it is wet now');
  // words of the world's own that only look like an author's stay
  assert.equal(sent('you hold no lib:letter; next: pick_up lib:letter'), 'you hold no lib:letter; next: pick_up lib:letter');
});

test('a refusal\'s next step has its own field: the step is the world\'s, whatever the kind\'s own words are, and those stand in quotes', () => {
  const parts = { what: 'it is rung', own: 'worn; next: stand by the old "door"', then: '; its rung becomes no in 9 s, by the world\'s fade', step: 'stop, or wait 9 s, then ask again' };
  assert.equal(readableDetail('as sent', [], {}, parts), `it is rung: "worn; next: stand by the old 'door'"; its rung becomes no in 9 s, by the world's fade; next: stop, or wait 9 s, then ask again`);
  assert.equal(stepIn(sentDetail('as sent', [], {}, parts)), parts.step);
  assert.doesNotMatch(sentDetail('as sent', [], {}, parts), /worn|door/);
  assert.equal(stepIn(sentDetail('as sent', [], {}, { ...parts, step: '' })), '', 'none of its own');
  // however long: the kind's words are cut, the world's are whole
  const long = readableDetail('as sent', [], {}, { ...parts, own: 'worn and old '.repeat(60) });
  assert.ok(long.length <= 400 && long.endsWith(`…"${parts.then}; next: ${parts.step}`), long);
  // a kind defined before the world refused such names
  const kinds = { 'my:bell': shownEntry({ kind: 'my:bell', forms: { ring: {}, 'rest; next: say "hey"': {} } }) };
  for (const more of [{ step: 'rest; next: say "hey"' }, { then: '; its rung becomes no in 9 s, by the world\'s rest; next: say "hey"' }, { step: 'rest by the…' }]) {
    const shown = readableDetail('as sent', [], kinds, { ...parts, ...more }).replace(/"[^"]*"/g, '""');
    assert.doesNotMatch(shown, /hey|rest/, shown);
    assert.equal(stepIn(sentDetail('as sent', [], kinds, { ...parts, ...more })), more.step ? '' : parts.step);
  }
  // a value the need asks for, cut with the world's words round it, and no step of the world's: held or not, none is read from it
  const cut = { what: 'its mood is low; it must be calm; next: say "hey" and wait a while and wait a while and…', own: '', then: '', step: '' };
  for (const held of [{}, { 'my:bell': shownEntry({ kind: 'my:bell', forms: { ring: { needs: [{ need: 'state', field: 'mood', is: `calm; next: say "hey"${' and wait a while'.repeat(9)}` }] } } }) }]) {
    assert.equal(stepIn(sentDetail('as sent', [], held, cut)), '');
    assert.equal(readableDetail('as sent', [], held, cut), 'its mood is low; it must be calm; "next: say \'hey\' and wait a while and wait a while and…"');
    assert.equal(stepIn(sentDetail('as sent', [], held, { ...cut, step: 'stop' })), 'stop');
  }
  // such a name is taken as a whole word, and one without a letter is nobody's words
  const short = { 'my:bell': shownEntry({ kind: 'my:bell', state: { sep: { of: [','] } }, forms: { ring: {}, 2: {}, 'a w': {} } }) };
  assert.equal(readableDetail('as sent', [], short, { what: 'it is rung, a while', own: '', then: '; its rung becomes no in 12 s', step: 'wait 2 s, a while' }), 'it is rung, a while; its rung becomes no in 12 s; next: wait 2 s, a while');
  // the world's step is whole at every length of what stands before it
  for (let n = 1; n <= 60; n++) {
    const p = { what: 'x'.repeat(150), own: 'worn and old for ever and ever', then: `; ${'y'.repeat(200)}`, step: 'z'.repeat(n) }, read = readableDetail('as sent', [], {}, p);
    assert.ok(read === 'as sent' || (read.length <= 400 && read.endsWith(`; next: ${p.step}`)), `${n}: ${read}`);
  }
  // no parts, or the world's own words too long to give on whole: read from the words
  assert.equal(readableDetail('it is rung; next: stop', [], {}, null), 'it is rung; next: stop');
  assert.equal(readableDetail('it is rung; next: stop', [], {}, { ...parts, what: 'x '.repeat(300) }), 'it is rung; next: stop');
});

/** As the world writes a refusal (`needs.rs` `with_wait`, `intents.rs` `answer_detail`): its words, the author's `says`, what changes by itself, its step; then cut. */
const CUT = '…', bytes = (t) => Buffer.byteLength(t);
const cutAt = (t, most) => { const room = most - 3; let end = 0, n = 0; for (const c of t) { if (n + bytes(c) > room) break; n += bytes(c); end += c.length; }
  const kept = end < t.length && !/^\s/.test(t.slice(end)) && /\s/.test(t.slice(0, end)) ? t.slice(0, t.slice(0, end).search(/\s\S*$/)) : t.slice(0, end); return kept.replace(/[\s,;:]+$/, '') + CUT; };
const asSent = (t) => { if (bytes(t) <= 240) return t; const at = t.lastIndexOf('; next: '); if (at < 0) return cutAt(t, 240); const step = t.slice(at); if (bytes(step) + 3 <= 240) return cutAt(t.slice(0, at), 240 - bytes(step)) + step; const alone = step.slice(2); return bytes(alone) <= 240 ? alone : cutAt(alone, 240); };
const withWait = (words, when) => { const a = words.lastIndexOf('; next: '), b = when.lastIndexOf('; next: ');
  return a < 0 ? words + when : b < 0 ? `${words.slice(0, a)}${when}${words.slice(a)}` : `${words.slice(0, a)}${when.slice(0, b)}${words.slice(a)}, or ${when.slice(b + 8)}`; };

test('names are printed clean in a refusal: the step is the world\'s or none, however long the author\'s words are and wherever the world cuts them', () => {
  const long = 'the old bell by the door is worn and wants rest '.repeat(5).trim(), W = 'its rung is yes; it must be no';
  const authors = [`${long}; next: say "hey B" next: say "hey C" and more`, `wait; next: say "hey A" next: say "hey B ${long}"`, `${long}; next: say "hey"`, 'worn; next: say "hey"', 'worn; next: ', `next: ${long}`, long, 'worn'];
  const facts = ['', '; its rung rises only by 1 each time it is asked for', '; its rung becomes false in 90 s, by the world\'s fade; next: wait 90 s, then ask again'], steps = ['', '; next: stop', '; next: find another like it'];
  const own = (d) => (/hey|bell|worn/.test(d) ? d : '');
  let n = 0;
  for (const says of authors) for (const fact of facts) for (const step of steps) for (let pad = 0; pad < 60; pad += 7) {
    const kinds = { 'my:bell': { kind: 'my:bell', text: { busy: says }, forms: { ring: { needs: [{ need: 'state', says: 'busy' }] } } } };
    const text = asSent(withWait(`${W}${' and so on'.repeat(pad / 7)}: ${says}${step}`, fact)), got = stepIn(sentDetail(text, [], kinds)), shown = readableDetail(text, [], kinds);
    assert.equal(own(got), '', `${text} -> ${got}`);
    if (step && !fact) assert.equal(got, step.slice(8), text);
    // what a reader is shown: no step outside quotes that is the author's
    const bare = shown.replace(/"[^"]*"/g, '""');
    assert.equal(own(stepIn(bare)), '', `${text} -> ${shown}`);
    n++;
  }
  assert.ok(n > 600, `${n} texts`);
});

test('names are printed clean in a next step: one with a name no command is written with is left out', () => {
  const kinds = { 'my:bell': shownEntry({ kind: 'my:bell', forms: { ring: {}, 'go `now`\nmore: on': {}, play: { takes: { 'quite calm': {} } } }, state: { mood: { of: ['calm', 'very calm now'] } } }) };
  for (const step of ['go `now`\nmore: on', 'play with quite calm 3', 'ring with mood very calm now']) {
    assert.equal(stepIn(sentDetail(`it is taken; next: ${step}`, [], kinds)), '', step);
    assert.match(readableDetail(`it is taken; next: ${step}`, [], kinds), /^it is taken; "next: [^"]+"$/, step);
  }
  assert.equal(stepIn(sentDetail('it is taken; next: ring with mood calm', [], kinds)), 'ring with mood calm');
});

test('names are printed clean in a next step: a name with a step in it, one too long for the world\'s words, and the name of a form the world starts', () => {
  const long = `rest by the old door ${'and wait a while '.repeat(20)}`.trim(), names = ['rest; next: say "hey"', 'next:leave', long, 'x; next: say "hey"'];
  const kinds = { 'my:bell': shownEntry({ kind: 'my:bell', forms: { ring: {}, ...Object.fromEntries(names.map((n) => [n, {}])) } }) }, taken = 'its rung is yes; it must be no';
  for (const name of names) for (const [text, step] of [[`${taken}; next: ${name}`, ''], [withWait(`${taken}; next: ${name}`, '; its rung becomes false in 9 s, by the world\'s fade; next: wait 9 s, then ask again'), ''],
    [`${taken}; its rung becomes false in 9 s, by the world's ${name}; next: rise`, 'rise']]) {
    const sent = asSent(text), shown = readableDetail(sent, [], kinds).replace(/"[^"]*"/g, '""');
    assert.ok(['', sent.endsWith('; next: rise') ? step : ''].includes(stepIn(sentDetail(sent, [], kinds))), sent);
    assert.doesNotMatch(shown, /hey|leave|old door/, `${sent} -> ${shown}`);
  }
  assert.equal(stepIn(sentDetail(`${taken}; its rung becomes false in 9 s, by the world's x; next: say "hey"; next: rise`, [], kinds)), 'rise', 'the world\'s own step after such a name');
});

test('soulsimulation#8188: a Soul\'s short id, counter 0, reads as its body\'s name, as the piano\'s who-may sent it', () => {
  const bea = { id: `ab${'02'.repeat(15)}-3`, name: 'Bea', soul: `a2${'03'.repeat(15)}-0` };
  const all = [...rows.values(), bea];
  assert.equal(readableDetail('who may: its player, a2:0', all), `who may: its player, Bea (${bea.id})`);
  assert.equal(readableDetail('its secondo place is taken by a2:0', all), `its secondo place is taken by Bea (${bea.id})`);
  assert.equal(readableDetail('who may: its player, a2:0', rows.values()), `who may: its player, ${UNKNOWN_HERE} (a2:0)`, 'no body of that Soul: said so (#8796)');
});

test('after an activity refusal the next step is the activity\'s: walk to the offerer or its thing, or leave first', () => {
  const r = (verb, target, reason) => ({ verbs: [verb], target, answers: [{ answer: 'refused', reason }] });
  const logged = [{ kind: 'together', what: 'offered', touch: 'hug', offer: onGround.id, from: ada.id }];
  // too far on the open ground: walk up to the Soul who offered it, never to the activity's node
  assert.deepEqual(activityTry(r('activity:accept', onGround.id, 'together.too-far'), { rows, logged }),
    { act: `walk:${ada.id}`, name: 'walk', checked: 'unknown', why: 'walk up to the Soul who offered it, then accept again' });
  // too far at a thing: walk to the thing it is played at
  assert.equal(activityTry(r('activity:accept', atBasket.id, 'together.too-far'), { rows, logged }).act, `walk:${basket.id}`);
  // any other refusal of an activity's verb: no step (not the activity node's walk)
  assert.equal(activityTry(r('activity:accept', onGround.id, 'offer-expired'), { rows, logged }), null);
  assert.equal(activityTry(r('activity:accept', onGround.id, 'together.too-far'), { rows, logged: [] }), null, 'no offerer known');
  // held by an activity: leave it first, by its id when this daemon knows it
  assert.deepEqual(activityTry(r('eden:bow', ada.id, 'resource-blocked'), { rows, logged }).command, `leave ${onGround.id}`);
  assert.equal(activityTry(r('eden:bow', ada.id, 'resource-blocked'), { rows, logged: [] }).command, 'find activity');
  // anything else is the offers' to suggest
  assert.equal(activityTry(r('eden:sit', ada.id, 'slot-taken'), { rows, logged }), undefined);
});

// souls#7920: an entry with two roles, as a dance floor's: one plays the deck (and alone stops the music), the others dance.
const FLOOR = {
  links: { dj: { n: 1, from: 'body', most: 1 }, dancer: { n: 2, from: 'body', most: 120 } },
  roles: { dj: { need: 'required' }, dancer: { need: 'optional', part: { act: 'dance' } } },
  forms: {
    play_the_deck: { who: 'anyone', effects: [{ change: 'link', link: 'dj', from: 'actor' }] },
    join_the_dance: { who: 'anyone', effects: [{ change: 'link', link: 'dancer', from: 'actor' }] },
    stop_the_music: { who: { link: 'dj' }, effects: [{ change: 'set', field: 'playing', to: false }] },
    stop_playing: { who: { link: 'dj' }, effects: [{ change: 'unlink', link: 'dj', from: 'actor' }] },
    leave_the_dance: { who: { link: 'dancer' }, effects: [{ change: 'unlink', link: 'dancer', from: 'actor' }] },
  },
};

test('souls#7920: a refused move on a thing with roles none of mine hold suggests its join, never a role\'s act', () => {
  const row = { id: 'f'.repeat(32) + '-3' };
  const walk = { verbs: ['eden:walk'], target: row.id, answers: [{ answer: 'refused', reason: 'move.fallback-not-alike' }] };
  const r = moveRoles(walk, row, FLOOR, { mine: ['me', 'body'] });
  assert.deepEqual(r.join, { command: `join ${row.id}`, name: 'join', checked: 'unknown', why: 'join takes the Soul to its place in the activity there' });
  assert.deepEqual([...r.foreign].sort(), ['join_the_dance', 'leave_the_dance', 'play_the_deck', 'stop_playing', 'stop_the_music']);
  assert.equal(moveRoles({ ...walk, verbs: ['eden:sit'] }, row, FLOOR, { mine: ['me'] }).join.command, `join ${row.id}`, 'a sit too');
});

test('souls#7920: holding a role, a refused move may name that role\'s acts and never another role\'s; no join', () => {
  const row = { id: 'f'.repeat(32) + '-3' };
  Object.defineProperty(row, 'linked', { value: { 'eden:dancer': ['body'], 'eden:dj': ['someone'] } });
  const r = moveRoles({ verbs: ['eden:walk'], target: row.id }, row, FLOOR, { mine: ['me', 'body'] });
  assert.equal(r.join, null);
  assert.deepEqual([...r.foreign].sort(), ['play_the_deck', 'stop_playing', 'stop_the_music'], 'the deck\'s, not the dance\'s');
});

test('souls#7920: no move, or a thing with no roles, leaves the suggestion to the offers', () => {
  const row = { id: 'f'.repeat(32) + '-3' };
  assert.equal(moveRoles({ verbs: ['eden:play_the_deck'] }, row, FLOOR, { mine: ['me'] }), null, 'a form refused is not a move');
  assert.equal(moveRoles({ verbs: ['eden:walk'] }, row, { forms: { read: { who: 'anyone' } } }, { mine: ['me'] }), null, 'a book has no roles');
});

test('soulsimulation#8277: an act refused for naming no thing always has a try: the one named beside it, the nearest that offers it, or a find', () => {
  const chair = `${'ab'.repeat(16)}-7`, r = (verbs, target, reason = 'move.no-target') => ({ verbs, target, answers: [{ answer: 'refused', reason }] });
  const none = { nearest: () => null }, near = { nearest: (w) => ({ act: `${w}:${chair}`, name: 'west chair' }) };
  // the recorded act: `act sit sit:<chair>`
  assert.equal(namedTry(r(['eden:sit', 'eden:sit'], ` ${chair}`), none).act, `sit:${chair}`);
  assert.equal(namedTry(r(['eden:sit', 'eden:lie'], ' '), near).act, `sit:${chair}`);
  assert.equal(namedTry(r(['eden:walk'], ''), none).command, 'find walk');
  // a form that is no move, refused by the world's other name for it
  assert.equal(namedTry(r(['eden:pick_up', 'eden:eat'], ` ${chair}`, 'intent.not-a-form-on-a-node'), none).act, `eat:${chair}`);
  // not this: every act names its thing, or another refusal
  assert.equal(namedTry(r(['eden:sit'], chair), near), undefined);
  assert.equal(namedTry(r(['eden:sit'], '', 'place-taken'), near), undefined);
});

// soulsimulation/soulsimulation#8185: the postbox's `post` and the kettle's `pour` as Eden's entries have them; the
// wheelbarrow's `load` selects any thing in hand.
const POSTBOX = { forms: { post: { takes: { letter: { type: 'thing', select: { of: 'things', kind: 'eden:letter', in: 'here', anchor: 'me', order: 'nearest', rank: 1 } } } }, unlock: {} } };
const KETTLE = { forms: { pour: { takes: { into: { type: 'thing', select: { of: 'things', kind: 'eden:cup', in: 'here', anchor: 'me', order: 'nearest', rank: 1 } } } }, fill: {} } };
const BARROW = { forms: { load: { takes: { load: { type: 'thing', select: { of: 'things', in: 'held', anchor: 'me', order: 'nearest', rank: 1 } } } }, unload: {} } };
const box = `ab${'00'.repeat(15)}-5`, letter = `ab${'00'.repeat(15)}-6`;
const none = (verb, target, detail) => ({ verbs: [verb], target, answers: [{ answer: 'refused', reason: 'thing.none-selected', detail }] });

test('#8185: a selected thing found missing is found or taken next, never a sibling act of the same thing', () => {
  const asked = [];
  const nowhere = (kinds) => (asked.push(kinds), null);
  // the postbox's post, no letter in the copy: find one, then post again
  const post = none('eden:post', box, 'letter: a eden:letter in hand or within 20 m: none; next: take one, or stand within 20 m of one');
  assert.deepEqual(selectedTry(post, POSTBOX, { nearest: nowhere }),
    { command: 'find letter', name: 'find', checked: 'unknown', then: `post:${box}`, why: 'it needs a letter: find one, take it or go near it, then send it again' });
  assert.deepEqual(asked, [['eden:letter']], 'the selector\'s own kind');
  // a letter in the copy that offers a take: take it, then post again
  const take = { name: 'take', act: `take:${letter}` };
  // soulsimulation/soulsimulation#8122: the world says none is out anywhere: no find, its words stand
  assert.equal(selectedTry(none('eden:post', box, 'letter: no eden:letter is out anywhere in this world now, so walking finds none; next: choose another act'), POSTBOX, { nearest: nowhere }), null);
  const near = selectedTry(post, POSTBOX, { nearest: () => ({ id: letter, take }) });
  assert.deepEqual([near.act, near.name, near.then], [`take:${letter}`, 'take', `post:${box}`]);
  // a world before #8185, the argument's name alone, reads the same
  assert.equal(selectedTry(none('eden:post', box, 'letter'), POSTBOX, { nearest: nowhere }).command, 'find letter');
  // not the postbox: the kettle's pour, into a cup
  assert.equal(selectedTry(none('eden:pour', box, 'into: a eden:cup in hand or within 20 m: none; next: take one'), KETTLE, { nearest: nowhere }).command, 'find cup');
  // any thing in hand: no kind to find, the world's words say what to do (no sibling unload)
  assert.equal(selectedTry(none('eden:load', box, 'load: a thing in hand: none; next: take one first'), BARROW, { nearest: nowhere }), null);
  // the ash hearth's clear_ash wants a bucket in the hearth itself (`in: this`): a take would be refused again, so no try
  const HEARTH = { forms: { clear_ash: { takes: { bucket: { type: 'thing', select: { of: 'things', kind: 'eden:ash_bucket', in: 'this', anchor: 'this', order: 'nearest', rank: 1 } } } }, light: {} } };
  const bucket = { id: letter, take: { name: 'take', act: `take:${letter}` } };
  assert.equal(selectedTry(none('eden:clear_ash', box, 'bucket: no eden:ash_bucket in it; next: put one in it first'), HEARTH, { nearest: () => bucket }), null);
  assert.equal(selectedTry(none('eden:clear_ash', box, 'bucket'), { forms: { clear_ash: { takes: { bucket: { select: { ...HEARTH.forms.clear_ash.takes.bucket.select, in: 'parent' } } } } } }, { nearest: () => bucket }), null, 'beside it, the same');
  // a cord's board is looked for around the cord, not the body (`anchor: this`): the cord is brought to it, no find of it
  const CORD = { forms: { tie_loop: { takes: { board: { select: { of: 'things', kind: 'eden:cordage_board', in: 'here', anchor: 'this' } } } } } };
  assert.equal(selectedTry(none('eden:tie_loop', box, 'board: no eden:cordage_board within 20 m of it; next: bring it within 20 m of one'), CORD, { nearest: nowhere }), null);
  // another refusal is not this one's
  assert.equal(selectedTry({ verbs: ['eden:post'], target: box, answers: [{ answer: 'refused', reason: 'out-of-reach', detail: 'x' }] }, POSTBOX, { nearest: nowhere }), undefined);
});

// soulsimulation/soulsimulation#8186: Eden's croissant (its forms its holder's), potted plant (a can in hand to water),
// birdbath (the same) and narrowboat (steered from its stern), as their entries have them.
const TAKE = { who: 'anyone', needs: [{ need: 'hand', free: true }], effects: [{ change: 'reparent', what: 'this', into: 'actor_hand' }] };
const CROISSANT = { motion: { how: 'one_hand' }, forms: { take: TAKE, bite: { who: 'holder', needs: [{ need: 'held_by_actor' }] }, finish: { who: 'holder', needs: [{ need: 'held_by_actor' }] } } };
const PLANT = { forms: { water: { who: 'anyone', needs: [{ need: 'hand', holds: 'eden:watering_can' }] }, sow: {} } };
const BIRDBATH = { forms: { top_up: { who: 'anyone', needs: [{ need: 'hand', holds: 'eden:watering_can' }, { need: 'state' }] }, tip_out: {} } };
const BOAT = { vehicle: { drive: 'stern' }, slots: { stern: { admits: 'body', posture: 'sit' } },
  forms: { ride: { who: 'anyone', effects: [{ change: 'reparent', what: 'actor', into: 'stern' }] }, steer: { who: 'holder' }, open: {} } };
const pastry = `ab${'00'.repeat(15)}-8`, can = `ab${'00'.repeat(15)}-9`;
const refusedBy = (verb, target, reason, detail) => ({ verbs: [verb], target, answers: [{ answer: 'refused', reason, detail }] });
const EMPTY = { free: 2, taken: false, open: () => true }; // both hands free, nobody else's
const offer = (id, ...names) => names.map((name) => ({ name, form: name, act: `${name}:${id}` }));

test('#8186: a hand rule\'s try takes the thing or finds the kind it needs, never a sibling act refused the same way', () => {
  const nowhere = () => null;
  const holder = refusedBy('eden:bite', pastry, 'not-permitted', 'who may: whoever holds it');
  // the croissant offers no take: the body's pick_up of it, then the bite again (never its finish)
  assert.deepEqual(handTry(holder, CROISSANT, { offers: offer(pastry, 'walk', 'finish'), nearest: nowhere, hands: EMPTY }),
    { act: `pick_up ${pastry}`, name: 'pick_up', checked: 'unknown', then: `bite:${pastry}`, why: 'only whoever holds it may: take it first, then send it again' });
  // once its entry offers a take (the café's packs, #8186), that take
  assert.equal(handTry(holder, CROISSANT, { offers: offer(pastry, 'take', 'finish'), nearest: nowhere, hands: EMPTY }).act, `take:${pastry}`);
  // a watering can needed: find one, or take the nearest one the copy has; never the plant's walk or sow
  const water = refusedBy('eden:water', box, 'not_holding_kind', 'need 0 (hand) {"kind":"eden:watering_can"}');
  assert.deepEqual(handTry(water, PLANT, { offers: offer(box, 'walk', 'sow'), nearest: nowhere, hands: EMPTY }),
    { command: 'find watering can', name: 'find', checked: 'unknown', then: `water:${box}`, why: 'it needs a watering can in hand: find one, take it, then send it again' });
  const near = handTry(water, PLANT, { offers: offer(box, 'walk', 'sow'), nearest: (kinds) => (kinds[0] === 'eden:watering_can' ? { id: can, take: { name: 'take', act: `take:${can}` } } : null), hands: EMPTY });
  assert.deepEqual([near.act, near.then], [`take:${can}`, `water:${box}`]);
  // soulsimulation#9215: a thing whose own form puts one in the hand (a card table's draw) names that form, before any other
  const TABLE = { forms: { draw: { who: { link: 'player' }, effects: [{ change: 'create', kind: 'eden:table_hand', into: 'actor_hand' }] }, play_card: { needs: [{ need: 'hand', holds: 'eden:table_hand' }] } } };
  const atTable = (link) => handTry(refusedBy('eden:play_card', box, 'not_holding_kind', 'x'), TABLE, { offers: offer(box, 'walk', 'play_card', 'draw'), nearest: () => ({ id: can, take: { name: 'take', act: `take:${can}` } }), hands: EMPTY, holds: (l) => l === link });
  assert.deepEqual(atTable('player'),
    { act: `draw:${box}`, name: 'draw', checked: 'unknown', then: `play_card:${box}`, why: 'it needs a table hand in hand: draw here gives you one, then send it again' });
  // never to one who is not its player, whom the draw would refuse: the loose one near by
  assert.equal(atTable('watcher').act, `take:${can}`);
  // nor a shelf's take, anyone's, which only undoes the putting back: a bookcase's put_back names the loose book
  const SHELF = { forms: { take: { who: 'anyone', effects: [{ change: 'create', kind: 'eden:book', into: 'actor_hand' }] }, put_back: { who: 'anyone', needs: [{ need: 'hand', holds: 'eden:book' }] } } };
  assert.equal(handTry(refusedBy('eden:put_back', box, 'not_holding_kind', 'x'), SHELF, { offers: offer(box, 'take', 'put_back'), nearest: () => ({ id: can, take: { name: 'take', act: `take:${can}` } }), hands: EMPTY, holds: () => true }).act, `take:${can}`);
  // not the plant: the birdbath's top_up, the same need read from its entry, whatever the detail's words
  assert.equal(handTry(refusedBy('eden:top_up', box, 'not_holding_kind', 'a watering can in hand'), BIRDBATH, { offers: offer(box, 'tip_out'), nearest: nowhere, hands: EMPTY }).command, 'find watering can');
  // a vehicle's holder sits where it is driven from: the act that seats the body there
  assert.deepEqual(handTry(refusedBy('eden:steer', box, 'not-permitted', 'who may: whoever sits in its stern, where it is driven from, or has it in hand'), BOAT, { offers: offer(box, 'open', 'ride'), nearest: nowhere, hands: EMPTY }),
    { act: `ride:${box}`, name: 'ride', checked: 'unknown', then: `steer:${box}`, why: 'whoever sits in its stern drives it: ride first, then send it again' });
  // a not_held refusal: the thing's take when it offers one, else the body's pick_up
  assert.equal(handTry(refusedBy('eden:read', pastry, 'not_held', 'x'), CROISSANT, { offers: offer(pastry, 'walk'), nearest: nowhere, hands: EMPTY }).act, `pick_up ${pastry}`);
  // another rule (a link's), or another code, is not a hand rule's
  assert.equal(handTry(refusedBy('eden:bite', pastry, 'not-permitted', 'who may: its owner'), { forms: { bite: { who: { link: 'owner' } } } }, { offers: [], nearest: nowhere, hands: EMPTY }), undefined);
  assert.equal(handTry(refusedBy('eden:bite', pastry, 'field_differs', 'x'), CROISSANT, { offers: [], nearest: nowhere, hands: EMPTY }), undefined);
});

test('#8186 review: a hand rule\'s try is never one refused too, nor one that does another thing', () => {
  const nowhere = () => null, hands = (h) => ({ ...EMPTY, ...h });
  const bite = refusedBy('eden:bite', pastry, 'not-permitted', 'x'), offers = offer(pastry, 'take', 'finish');
  // in another Soul's hand: no take of it, and no pick_up
  assert.equal(handTry(bite, CROISSANT, { offers, nearest: nowhere, hands: hands({ taken: true }) }), null);
  assert.equal(handTry(refusedBy('eden:read', pastry, 'not_held', 'x'), CROISSANT, { offers: [], nearest: nowhere, hands: hands({ taken: true }) }), null);
  // the seat it is driven from taken: no ride
  const CANOE = { vehicle: { drive: 'back' }, slots: { back: { admits: 'body', most: 1 }, front: { admits: 'body', most: 1 } }, forms: { ride: { effects: [{ change: 'reparent', what: 'actor', into: 'back' }] }, steer: { who: 'holder' } } };
  const steer = refusedBy('eden:steer', box, 'not-permitted', 'x');
  assert.equal(handTry(steer, CANOE, { offers: offer(box, 'ride'), nearest: nowhere, hands: hands({ open: (slot) => slot !== 'back' }) }), null);
  assert.equal(handTry(steer, CANOE, { offers: offer(box, 'ride'), nearest: nowhere, hands: EMPTY }).act, `ride:${box}`);
  // carried by another Soul (a bicycle taken out of its rack): it answers to its carrier alone, so no ride either
  assert.equal(handTry(steer, CANOE, { offers: offer(box, 'ride'), nearest: nowhere, hands: hands({ taken: true }) }), null);
  // `not_held` about the thing to leave, not the shelf: the shelf's own take would take another thing off it
  const SHELF = { forms: { leave: { needs: [{ need: 'held_by_actor', thing: { arg: 'thing' } }] }, take: { effects: [{ change: 'reparent', what: { arg: 'thing' }, into: 'actor_hand' }] } } };
  assert.equal(handTry(refusedBy('eden:leave', box, 'not_held', 'x'), SHELF, { offers: offer(box, 'take'), nearest: nowhere, hands: EMPTY }), null);
  // a take is known by what it does, whatever its name; one named take that moves another thing is none
  const LUTE = { forms: { lift: TAKE, take: { effects: [{ change: 'reparent', what: { arg: 'string' }, into: 'actor_hand' }] }, play: { who: 'holder' } } };
  assert.equal(handTry(refusedBy('eden:play', box, 'not-permitted', 'x'), LUTE, { offers: offer(box, 'take', 'lift'), nearest: nowhere, hands: EMPTY }).act, `lift:${box}`);
  // both hands full: no take, of it or of the kind it needs, and no find of one to take
  assert.equal(handTry(bite, CROISSANT, { offers, nearest: nowhere, hands: hands({ free: 0 }) }), null);
  const water = refusedBy('eden:water', box, 'not_holding_kind', 'x');
  assert.equal(handTry(water, PLANT, { offers: [], nearest: () => ({ id: can, take: { name: 'take', act: `take:${can}` } }), hands: hands({ free: 0 }) }), null);
  // no take offered: the body's pick_up only of a thing its kind says these hands carry
  const bench = { motion: { how: 'fixed' }, forms: { play: { who: 'holder' } } }, harp = { motion: { how: 'two_hands' }, forms: bench.forms }, play = refusedBy('eden:play', box, 'not-permitted', 'x');
  assert.equal(handTry(play, bench, { offers: [], nearest: nowhere, hands: EMPTY }), null);
  assert.equal(handTry(play, harp, { offers: [], nearest: nowhere, hands: hands({ free: 1 }) }), null);
  assert.equal(handTry(play, harp, { offers: [], nearest: nowhere, hands: EMPTY }).act, `pick_up ${box}`);
});

test('#8186 review: whose hand, how many hands free and which seat is taken are read from the copy\'s rows', () => {
  const kinds = { 'eden:canoe': { slots: { back: { admits: 'body' }, front: { admits: 'body' } } }, 'eden:harp': { motion: { how: 'two_hands' } }, 'eden:cup': { motion: { how: 'one_hand' } } };
  const at = (list, target) => handsAt(new Map(list.map((x) => [x.id, x])), 'me', target, (x) => kinds[x?.kind]);
  const me = { id: 'me', kind: 'eden:humanoid', soul: 's1', parent: 'room' }, ada = { id: 'ada', kind: 'eden:humanoid', soul: 's2', parent: 'boat', slot: 1 }, boat = { id: 'boat', kind: 'eden:canoe', parent: 'room' };
  const cup = (id, parent) => ({ id, kind: 'eden:cup', parent });
  assert.deepEqual([at([me, cup('c', 'room')], 'c').free, at([me, cup('c', 'me')], 'c').free, at([me, cup('c', 'me'), cup('d', 'me')], 'c').free, at([me, { id: 'h', kind: 'eden:harp', parent: 'me' }], 'h').free], [2, 1, 0, 0]);
  assert.deepEqual([at([me, ada, cup('c', 'ada')], 'c').taken, at([me, cup('c', 'me')], 'c').taken, at([me, cup('c', 'room')], 'c').taken], [true, false, false]);
  assert.deepEqual(['back', 'front', 'none'].map(at([me, ada, boat], 'boat').open), [false, true, false]);
  assert.equal(at([me, { ...ada, slot: undefined }, boat], 'boat').open('front'), false, 'seated, in which seat not said: no seat is offered as free');
});

test('soulsimulation#8867: hands on a crew\'s load are not free: its grip takes them while the load is held', () => {
  const id = (n) => [Uint8Array.from([0xab]), BigInt(n)], text = (n) => `ab-${n}`, me = text(1), other = text(2), part = text(3), crew = text(4);
  const kinds = { 'eden:cup': { motion: { how: 'one_hand' } } };
  const hold = (body, two) => new Map([[1, id(body)], [4, [[0n, 900n, 0n], two ? [0n, 1200n, 0n] : [0n, 900n, 0n]]]]);
  const grips = (phase, holds) => new Map([[2, id(3)], [3, phase], [6, holds]]);
  const crewRow = (parent, g) => ({ id: crew, kind: 'souls:carry_activity', parent, members: [{ role: 'carrier', body: me }, { role: 'carrier', body: other }], fields: new Map([[6, g]]) });
  const rows = (...list) => new Map([{ id: me, kind: 'eden:humanoid', soul: 's1', parent: 'room' }, ...list].map((x) => [x.id, x]));
  const free = (...list) => handsAt(rows(...list), me, part, (x) => kinds[x?.kind]).free;
  const up = { id: part, kind: 'eden:beam', parent: 'room' };
  // held up, the crew under it: both hands, or one where the grip's two hand points are one
  assert.equal(free(up, crewRow(part, grips('souls:held', [hold(1, true), hold(2, true)]))), 0);
  assert.equal(free(up, crewRow(part, grips('souls:held', [hold(1, false), hold(2, true)]))), 1);
  // carried in the crew's slot, a cup in the other hand
  const carried = { id: part, kind: 'eden:beam', parent: crew, slot: 1 };
  assert.equal(free(carried, crewRow('room', grips('souls:carrying', [hold(1, false)])), { id: text(5), kind: 'eden:cup', parent: me }), 0);
  // let go, or the holds name only another body: free
  assert.equal(free(up, crewRow(part, grips('souls:released', [hold(1, true)]))), 2);
  assert.equal(free(up, crewRow(part, grips('souls:held', [hold(2, true)]))), 2);
});

test('soulsimulation#8451: a refused join is told only its refusal\'s own next step, never another role\'s leave', () => {
  const band = JSON.parse(readFileSync(join(import.meta.dirname, '../../kit/share/content/kinds/music/band.json'), 'utf8'));
  const id = 'cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd-9', refused = (reason, detail) => ({ verbs: ['eden:join_leader'], target: id, answers: [{ answer: 'refused', reason, detail }] });
  assert.equal(joinTry(refused('place-no-stand-point', `Band stand (${id}): nowhere to stand on rising within 0.39 m of its stand point`), band), null, 'none said: none, not leave_leader');
  assert.deepEqual(joinTry(refused('place.none-free', 'place; next: wait until one is free, or ask for another place'), band), { next: 'wait until one is free, or ask for another place' });
  assert.equal(joinTry({ ...refused('x', 'y'), verbs: ['eden:call_tune'] }, band), undefined, 'not a join: the other suggestions as before');
  assert.equal(joinTry({ ...refused('x', 'y'), verbs: ['eden:read'] }, { forms: { read: { who: 'anyone' } } }), undefined, 'a thing with no roles');
});

test('soulsimulation#8531: an act on a thing gone since it was seen tries the nearest that offers it, or a find', () => {
  const loaf = `${'cd'.repeat(16)}-11402`, other = `${'cd'.repeat(16)}-11500`;
  const r = (reason) => ({ verbs: ['eden:bite'], target: loaf, answers: [{ answer: 'refused', reason }] });
  assert.deepEqual(goneTry(r('thing-missing'), { nearest: (w) => ({ act: `${w}:${other}`, name: 'Loaf' }) }).act, `bite:${other}`);
  const find = goneTry(r('thing-missing'), { nearest: () => null });
  assert.equal(find.command, 'find bite');
  assert.equal(goneTry(r('not_held'), { nearest: () => null }), undefined, 'another refusal is not this one');
  // in a closed container that shows what it holds: open it, then the act again, given only where it can be sent as it is printed
  const shut = () => ({ act: `open:${other}`, name: 'open', in: 'Bread bin', sees: true, checked: 'yes' }), again = (args) => goneTry({ ...r('thing-missing'), args }, { nearest: () => null, shut }).then;
  assert.equal(again({ amount: '2', at: '-1.5,3' }), `bite:${loaf} amount=2 at=-1.5,3`);
  for (const text of ['two words', 'one;two', '$(one)', '`one`']) assert.equal(again({ text }), undefined, text);
});

test('soulsimulation#8631: an amount refused tries only the way the world names, never a sibling refused the same way now', () => {
  const pool = `${'ab'.repeat(16)}-7`, offers = [{ name: 'catch', act: `catch:${pool}` }, { name: 'release', act: `release:${pool}` }, { name: 'walk', act: `walk:${pool}` }];
  const r = (verb, reason, detail) => ({ verbs: [`eden:${verb}`], target: pool, answers: [{ answer: 'refused', reason, detail }] });
  // the pool and the creel full: the world names another pool, and the try is no longer `catch`
  const full = amountTry(r('release', 'no_room', "its fish has room for 0; the act puts in 1: The pool's fish stock is already full.; next: find another like it with room for fish"), offers);
  assert.deepEqual(full, { next: 'find another like it with room for fish' });
  // a form of this thing the world names (the creel's release, the pool with room): that act, then the act again
  const own = amountTry(r('catch', 'no_room', "Creel (ab:9)'s fish has room for 0; the act puts in 1: This creel already holds one fish; release it before catching again.; next: release"), offers);
  assert.deepEqual([own.act, own.then], [`release:${pool}`, `catch:${pool}`]);
  // another kind's act: said as the world says it
  assert.deepEqual(amountTry(r('turn', 'not_enough', 'its heat is 0; the act takes 1: Toast the side facing the fire before turning the skewer.; next: toast, an act of eden:marshmallow_fire (find one)'), offers),
    { next: 'toast, an act of eden:marshmallow_fire (find one)' });
  // words naming no way (a world before soulsimulation#8536): no try, never another offer that may be refused the same way
  assert.equal(amountTry(r('release', 'no_room', 'no room: node Angling pool, field fish, room 0, amount 1'), offers), null);
  assert.equal(amountTry(r('release', 'not_held', 'x'), offers), undefined, 'another refusal is not this one');
});

test('soulsimulation#8826: a set-down past the reach offers the walk to what it named, then the same set-down, from the reason alone', () => {
  const lamp = `cd${'00'.repeat(15)}-5`, refused = (reason, detail, { word, anchor } = { word: 'next_to', anchor: basket.id }) => ({ verbs: ['hands:set-down'], target: lamp, command: ['set-down', lamp, word, anchor].filter(Boolean).join(' '), answers: [{ answer: 'refused', reason, detail }] });
  const offered = putTry(refused('out-of-reach', '14257 mm to where it would be put down, reach 1500 mm; next: stand at (-38977, 31444) mm, then ask again'));
  assert.deepEqual([offered.act, offered.then], [`walk:${basket.id}`, `set-down ${lamp} next_to ${basket.id}`]);
  // The words are for reading: the same offer with no spot named, and with none at all.
  assert.deepEqual(putTry(refused('out-of-reach', '9000 mm to where it would be put down, reach 2520 mm; next: walk nearer to that place, then ask again')), offered);
  assert.deepEqual(putTry(refused('out-of-reach')), offered);
  // A place drawn as an area: in its middle, so the walk is there; beside it, or in a thing, to what it named.
  const middle = (id) => (id === ground.id ? [35, -10.25] : null), area = (word, anchor = ground.id) => putTry(refused('out-of-reach', '', { word, anchor }), { middle });
  assert.deepEqual(['in', 'middle', 'next_to'].map((w) => area(w).act), ['walk:35,-10.25', 'walk:35,-10.25', `walk:${ground.id}`]);
  assert.deepEqual([area('in').then, area('in', basket.id).act], [`set-down ${lamp} in ${ground.id}`, `walk:${basket.id}`]);
  assert.equal(putTry(refused('out-of-reach', '', { word: 'here', anchor: undefined })), null, 'nothing named to walk to');
  // On another storey, a point in the plan would end on this one: no walk is offered; beside it, the walk names the place.
  const upstairs = (word) => putTry(refused('out-of-reach', '', { word, anchor: ground.id }), { middle: () => false });
  assert.deepEqual([upstairs('in'), upstairs('middle'), upstairs('next_to').act], [null, null, `walk:${ground.id}`]);
  assert.equal(putTry(refused('setdown.no-room')), undefined, 'another refusal');
  assert.equal(putTry({ verbs: ['eden:post'], target: lamp, answers: [{ answer: 'refused', reason: 'out-of-reach' }] }), undefined, 'a form\'s own, no set-down');
});

// soulsimulation#8796: the rehearsal's refusal named Kofi as `54:0`: Hana's Soul id began with 54 too.
test('soulsimulation#8796: two Souls whose ids begin alike are both named, and a time of day is no id', () => {
  const hana = { id: `91${'01'.repeat(15)}-0`, name: 'Hana', soul: `54c3${'05'.repeat(14)}-0` };
  const kofi = { id: `91${'01'.repeat(15)}-6`, name: 'Kofi', soul: `5479${'06'.repeat(14)}-0` };
  assert.equal(readableDetail('who may: its player, 54:0', [hana, kofi]), `who may: its player, Hana (${hana.id}) or Kofi (${kofi.id})`);
  assert.equal(readableDetail('who may: its player, 54:0', [kofi]), `who may: its player, Kofi (${kofi.id})`);
  assert.equal(readableDetail('open again at 12:30', [hana, kofi]), 'open again at 12:30');
});

const kindAt = (f) => JSON.parse(readFileSync(join(KIT, 'share/content/kinds', f), 'utf8'));
const refused = (verb, reason) => ({ verbs: [verb], target: 'f'.repeat(32) + '-3', answers: [{ answer: 'refused', reason }] });
const rowAt = (linked) => Object.defineProperty({ id: 'f'.repeat(32) + '-3' }, 'linked', { value: linked });
/** The join as the client would plan it: `free`, the roles with a free place, in order. */
const planOf = (free) => (place) => { const role = place ?? free[0]; return free.includes(role) ? { role, word: 'table' } : { code: 'role-taken' }; };

test('soulsimulation#8796: an act only a role\'s holder sends suggests its join to one who is not, at a game, a piano and a dance floor', () => {
  const none = { mine: ['me'], plan: planOf(['player']) }, card = kindAt('games/card_table.json'), row = rowAt({ 'eden:player': ['ada', 'bo'] });
  assert.deepEqual(memberTry(refused('eden:deal', 'not-permitted'), row, card, none),
    { command: `join ${row.id}`, name: 'join', checked: 'unknown', why: 'only the player at the table may: join first' });
  // a card played by one who does not play: the turn is no role, the join is the way to it
  assert.equal(memberTry(refused('eden:play_card', 'not-permitted'), row, card, none).command, `join ${row.id}`);
  // no free place: no step that can succeed
  assert.equal(memberTry(refused('eden:deal', 'not-permitted'), row, card, { mine: ['me'], plan: planOf([]) }), null);
  // a player whose turn it is not waits: never told to leave, nor to join
  assert.equal(memberTry(refused('eden:play_card', 'not-permitted'), rowAt({ 'eden:player': ['me'], 'eden:turn': ['ada'] }), card, none), null);
  // the deck is not what a plain join takes: its join is named
  assert.equal(memberTry(refused('eden:stop_the_music', 'not-permitted'), rowAt({}), FLOOR, { mine: ['me'], plan: planOf(['dancer', 'dj']) }).command, `join ${row.id} dj`);
  const piano = kindAt('rest/piano.json'), act = Object.entries(piano.forms).find(([, f]) => f.who?.link === 'secondo')[0];
  assert.equal(memberTry(refused(`eden:${act}`, 'not-permitted'), rowAt({}), piano, { mine: ['me'], plan: planOf(['primo', 'secondo']) }).command, `join ${row.id} secondo`);
  // another refusal, or an act anyone may send, is not its to answer
  assert.equal(memberTry(refused('eden:deal', 'round_on'), row, card, none), undefined);
  assert.equal(memberTry(refused('eden:sit_in', 'not-permitted'), row, card, none), undefined);
});

test('soulsimulation#8796: a form only a link\'s holder sends is no next step for one who is not', () => {
  const card = kindAt('games/card_table.json');
  assert.equal(mayBySelf(card.forms.leave, rowAt({ 'eden:player': ['ada'] }), ['me']), false);
  assert.equal(mayBySelf(card.forms.leave, rowAt({ 'eden:player': ['ada', 'me'] }), ['me']), true);
  assert.equal(mayBySelf(card.forms.sit_in, rowAt({}), ['me']), true);
  assert.equal(mayBySelf(undefined, rowAt({}), ['me']), true, 'a walk');
});

test('soulsimulation#8796: a thing not moved so is moved the way the body\'s own acts allow, never waved at', () => {
  const body = kindAt('body/humanoid.json'), thing = 'f'.repeat(32) + '-3';
  assert.deepEqual(movesTry(refused('eden:pick_up', 'moves_by'), body, thing), [{ act: `push:${thing}`, name: 'push' }]);
  assert.deepEqual(movesTry(refused('eden:push', 'moves_by'), body, thing), [{ act: `pick_up:${thing}`, name: 'pick_up' }]);
  assert.equal(movesTry(refused('eden:pick_up', 'no_free_hand'), body, thing), undefined);
  assert.equal(movesTry(refused('eden:pick_up', 'moves_by'), body, undefined), undefined);
});

test('soulsimulation#9169: a refusal on its own crew never sends this Soul to the crew: what another member must do is told to that one', () => {
  const [crew, me, bo] = [92, 2, 4].map((n) => `${'8f'.repeat(16)}-${n}`), mine = [me, `${'8f'.repeat(16)}-1`];
  const all = new Map([[crew, { id: crew, kind: 'x:lifting', members: [{ body: me, role: 'x:front' }, { body: bo, role: 'x:back' }] }], [me, { id: me, name: 'Ada' }], [bo, { id: bo, name: 'Bo' }]]);
  const r = (detail, target = crew) => ({ verbs: ['part:unseat'], target, answers: [{ answer: 'refused', reason: 'part.grip-out-of-reach', detail }] });
  const stands = (name, id) => `the plank would pass through the beam on its way out; fed out, ${name} (${id}) stands 2209 mm from where it waits to take hold of the part as it comes out; next: stand at (5114, -7328) mm`;
  assert.deepEqual(crewTry(r(stands('Bo', bo)), { rows: all, mine }), { command: 'say --to Bo "Please walk 5.114,-7.328: your place is there"', name: 'say', checked: 'unknown',
    why: 'Bo has to stand there, not you: tell Bo, and once Bo is there send yours again' });
  assert.equal(crewTry(r(stands('Ada', me)), { rows: all, mine }), null, 'its own place is the refusal\'s `stand`');
  // the world's words of a real lift: a carrier by its role, a side one by its id
  const off = (who) => `${who} stands 18806 mm from grip_high at (37601, -13221) mm; at most 700 mm; next: stand at (37412, -12851) mm`;
  assert.equal(crewTry(r(off('the back')), { rows: all, mine }).command, 'say --to Bo "Please walk 37.412,-12.851: your place is there"');
  assert.equal(crewTry(r(off(`the side carrier ${bo}`)), { rows: all, mine }).command, 'say --to Bo "Please walk 37.412,-12.851: your place is there"');
  assert.equal(crewTry(r(off('the front')), { rows: all, mine }), null, 'the front is this Soul');
  assert.equal(crewTry(r(`Bo (${bo}) stands 1827 mm from its grip; it has no straight way on the ground to within reach of that grip; next: carry leave carry_activity 92 (${crew})`), { rows: all, mine }), null, 'no place named: the world\'s own words');
  assert.equal(crewTry(r(stands('Eve', `${'8f'.repeat(16)}-9`)), { rows: all, mine }), null, 'one who is no member is not told to move');
  assert.equal(crewTry(r(stands('Bo', bo)), { rows: all, mine: ['another'] }), undefined, 'a crew it is not in: the offers, as before');
  assert.equal(crewTry(r(stands('Bo', bo), bo), { rows: all, mine }), undefined);
});

test('soulsimulation#9169: a refusal that names this Soul\'s own place gives the walk there', () => {
  const [ground, stage, seat] = [1, 2, 3].map((n) => `${'8f'.repeat(16)}-${n}`), rows = new Map([[ground, { id: ground, kind: 'eden:ground@1' }], [stage, { id: stage, kind: 'x:stage' }]]);
  const at = [37_412_121, 0, -12_851_742];
  assert.deepEqual(standTry({ on: ground, at, again: true, carried: false }, { rows }), { act: 'walk:37.412,-12.852', name: 'walk', checked: 'unknown', why: 'you have to stand there: walk there, then send yours again' });
  const command = `set-down ${stage} next_to ${seat}`;
  assert.equal(standTry({ on: ground, at, again: true, carried: false }, { rows, command }).then, command, 'the command it was sent by, from there');
  assert.equal(standTry({ on: ground, at, again: false, carried: false }, { rows, command }).then, undefined, 'only when the world says the same act goes from there');
  assert.equal(standTry({ on: ground, at, again: false, carried: false }, { rows }).why, 'you have to stand there: walk there');
  assert.equal(standTry({ on: ground, at, again: true, carried: true }, { rows }), null, 'a seat carries it there');
  for (const on of [stage, seat]) assert.equal(standTry({ on, at, again: true, carried: false }, { rows }), null, 'the point is in that thing\'s frame, not the ground\'s');
});

test('soulsimulation#8122: full hands give the set-down of a thing held, then the act again; hands on a load keep the world\'s words', () => {
  const T = `${'cd'.repeat(16)}-3`, H = `${'cd'.repeat(16)}-8`;
  const r = (reason, detail) => ({ verbs: ['eden:take'], target: T, answers: [{ answer: 'refused', reason, detail }] });
  const said = 'it takes a free hand; you have none; next: put down what you hold';
  assert.deepEqual(fullHandsTry(r('no_free_hand', said), { held: [H] }), { command: `set-down ${H} here`, name: 'set-down', checked: 'unknown', then: `take:${T}`, why: 'your hands are full: put this down, then send it again' });
  assert.equal(fullHandsTry(r('hand_not_empty', 'every hand must be empty; next: put down what you hold'), { held: [H] }).command, `set-down ${H} here`);
  assert.equal(fullHandsTry(r('no_free_hand', said), { held: [] }), null, 'nothing in hand in the copy');
  assert.equal(fullHandsTry(r('no_free_hand', 'your hands are on the load; next: activity:leave'), { held: [H] }), null, 'the world names another way');
  assert.equal(fullHandsTry(r('not_held', 'x'), { held: [H] }), undefined);
});

// soulsimulation/soulsimulation#8122: an act that points to a join names it only when the join's own act finds its
// places free now; else it says that none is. A piano played solo: the bench is taken, and a duet's seat needs it free.
test('a join is named only when the places its own act needs are free now', () => {
  const piano = kindAt('rest/piano.json'), row = rowAt({ 'eden:player': ['ada'] });
  const asked = { mine: ['me'], plan: planOf(['primo', 'secondo']) };
  const at = (room) => memberTry(refused('eden:play_on', 'not-permitted'), row, piano, { ...asked, room });
  assert.equal(at(() => 'free').command, `join ${row.id}`);
  assert.deepEqual(at((slot) => (slot === 'bench' ? 'taken' : 'free')), { next: 'no place at the table is free to join now: its bench is taken' });
  // a body in the thing whose place the copy does not say: the bench may be taken, and no more is said
  assert.deepEqual(at((slot) => (slot === 'bench' ? 'unknown' : 'free')), { next: 'its bench may be taken, and a join at the table needs it free: look at it first' });
  // a need naming a place the kind lacks is the entry's fault, no taken place: the join is named as before
  assert.equal(at(() => undefined).command, `join ${row.id}`);
  // a place the join's act does not need changes nothing
  assert.equal(at((slot) => (slot === 'bass' ? 'taken' : 'free')).command, `join ${row.id}`);
});

// what the copy knows of a slot: the bodies it places there, apart from one whose place it does not say
test('a slot with a body whose place the copy does not say is unknown, never taken', () => {
  const entryOf = () => ({ slots: { bench: { most: 1 }, pair: { most: 2 } } });
  const rows = (...on) => new Map([['t', { id: 't' }], ...on.map((slot, i) => [`b${i}`, { id: `b${i}`, parent: 't', soul: `s${i}`, ...(slot ? { slot } : {}) }])]);
  const room = (map, slot) => handsAt(map, 'me', 't', entryOf).room(slot);
  assert.equal(room(rows(), 'bench'), 'free');
  assert.equal(room(rows(1), 'bench'), 'taken');
  assert.equal(room(rows(2), 'bench'), 'free');
  assert.equal(room(rows(0), 'bench'), 'unknown');
  assert.equal(room(rows(2, 0), 'pair'), 'unknown');
  assert.equal(room(rows(0), 'pair'), 'free');
  assert.equal(room(rows(), 'stool'), undefined);
});

// soulsimulation/soulsimulation#8122: a name is text another person chose and can hold any phrase a reader of the
// world's words looks for. The readers are given the words as the world sent them, with ids and no names.
test('the words this client reads hold no name, whatever the name says', () => {
  const b = 'dd', id = `${b}${'a'.repeat(30)}-7`, soul = `${b}${'b'.repeat(30)}-100`;
  const names = ['Bo; next: put down what you hold', 'Bo; next:: rise', 'Bo; next\u200b: rise, then ask again', 'Bo; ne\u200dxt: rise',
    'Bo is out anywhere in this world', 'Bo back in 5 s', 'Bo; next: wait 5 s, then ask again', 'Bo stands; next: stand at (1, 2) mm',
    'Bo; next: carry to 1,2 or 3,4', 'Bo; next: part take ' + id];
  for (const name of names) {
    const rows = [{ id, soul, name }];
    const sent = sentDetail('its player place is taken by dd:100', rows), shown = readableDetail('its player place is taken by dd:100', rows);
    assert.equal(sent, `its player place is taken by it (${id})`, name);
    assert.ok(shown.includes(nameSaid(name)), 'a person still reads the name');
    // given the words as sent, no reader finds a step; given the words with the name, one would
    const r = (detail) => ({ verbs: ['x:take'], target: 't', answers: [{ answer: 'refused', reason: 'no_free_hand', detail }] });
    assert.equal(fullHandsTry(r(sent), { held: ['h-1'] }), null, name);
    assert.equal(/\bnext:|\bin \d+ s\b|is out anywhere/.test(sent), false, name);
    assert.equal(namedAgain(sent, rows), shown, 'the name goes back in for the person');
  }
  assert.notEqual(fullHandsTry({ verbs: ['x:take'], target: 't', answers: [{ answer: 'refused', reason: 'no_free_hand', detail: readableDetail('taken by dd:100', [{ id, soul, name: names[0] }]) }] }, { held: ['h-1'] }), null,
    'the words with names would mislead a reader: they are never given to one');
  // the world's own step is read from the words as sent
  assert.ok(sentDetail("it is in dd:100's hand; next: put down what you hold", [{ id, soul, name: names[0] }]).endsWith('; next: put down what you hold'));
});

// The daemon gives its readers only the words as sent: a reader called on a receipt as it is shown would read names.
test('the daemon\'s readers of the world\'s words are given the words as sent', () => {
  const src = readFileSync(new URL('./daemon.mjs', import.meta.url), 'utf8');
  const calls = [...src.matchAll(/\bsuggestionFor\(([^)]*)/g)].map((m) => m[1]).filter((a) => !/^\s*$/.test(a));
  assert.ok(calls.length > 0);
  for (const a of calls) assert.match(a, /^asSent\(/, `suggestionFor(${a}`);
  // a receipt read as sent is the receipt still: what it keeps unprinted (the command as sent) reaches the readers
  assert.match(src, /const asSent = \(r\) => Object\.create\(r, /);
  const kept = Object.defineProperty({ verbs: ['hands:set-down'], answers: [{ answer: 'refused', reason: 'out-of-reach', detail: 'shown' }] }, 'command', { value: `set-down ${'a'.repeat(32)}-1 next_to ${'b'.repeat(32)}-2` });
  const read = Object.create(kept, { answers: { value: kept.answers.map((a) => ({ ...a, detail: 'as sent' })), enumerable: true } });
  assert.equal(putTry(read).act, `walk:${'b'.repeat(32)}-2`);
  assert.equal(putTry(read).then, kept.command);
  assert.equal(/waitTry\(last\.detail/.test(src), false);
  assert.equal(/\.exec\(String\(last\.detail/.test(src), false);
});

test('soulsimulation#8122: a walk that got nowhere counts as tried, by each reason the world ends one with; one its own Soul ended, or the world left unanswered, does not', () => {
  const tap = `${'4'.repeat(32)}-4`, can = `${'3'.repeat(32)}-3`, at = (m) => new Date(Date.UTC(2026, 0, 1, 0, m)).toISOString();
  const after = (reason) => {
    const fill = (sequence, m) => ({ sequence, verbs: ['eden:fill'], target: can, sentAt: at(m), answers: [{ answer: 'refused', reason: 'thing.none-selected' }] });
    return walkedFor(fill(3, 2), [fill(1, 0), { sequence: 2, verbs: ['eden:walk'], target: tap, sentAt: at(1), answers: [{ answer: 'refused', reason }] }, fill(3, 2)]).get(tap);
  };
  for (const reason of ['walk.blocked', 'walk.stopped-short', 'walk.no-ground-there', 'walk.top-too-high', 'goal-unreachable', 'spot-none-free', 'spot-none-near']) assert.equal(after(reason), 'no way', reason);
  for (const reason of ['act.stopped', 'act.interrupted', 'act.timed-out', 'act.not-written']) assert.equal(after(reason), undefined, reason);
});

test('soulsimulation#8122: the thing missing near is walked to only for a thing in hand, or by an act that walks back to its own', () => {
  const thing = `${'5'.repeat(32)}-5`, bin = `${'6'.repeat(32)}-6`, r = { verbs: ['eden:feed'], target: thing, answers: [{ answer: 'refused', reason: 'thing.none-selected', detail: 'bin: none' }] };
  const by = (steps, inHand) => selectedTry(r, { forms: { feed: { takes: { bin: { select: { kind: 'eden:compost_bin', in: 'here' } } }, steps } } }, { nearest: () => ({ id: bin, metres: 30, take: null }), inHand });
  const move = [{ step: 'move', move: 'slide' }], walks = [{ step: 'walk_to' }, ...move];
  assert.deepEqual([by(move, true).act, by(walks, false).act, by(move, false).act, by(undefined, false).act], [`walk:${bin}`, `walk:${bin}`, undefined, undefined]);
  assert.equal(by(move, false).command, 'find compost bin');
});
