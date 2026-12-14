// A refusal's detail as the daemon reads it from a `wireFrame` line, and the next step after an activity's refusal.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { encode } from '../history/day.mjs';
import { DEFAULT_PKG } from './client.mjs';
import { activityTry, answerParts, moveRoles, namedTry, progressTimes, readableDetail, selectedTry } from './refusal.mjs';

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
  assert.equal(readableDetail('cd:9 and ee:5', rows.values()), `the basket (${basket.id}) and ee:5`, 'an id the copy lacks stays as it is');
  assert.equal(readableDetail('x'.repeat(500), []).length, 400);
});

test('soulsimulation#8188: a Soul\'s short id, counter 0, reads as its body\'s name, as the piano\'s who-may sent it', () => {
  const bea = { id: `ab${'02'.repeat(15)}-3`, name: 'Bea', soul: `a2${'03'.repeat(15)}-0` };
  const all = [...rows.values(), bea];
  assert.equal(readableDetail('who may: its player, a2:0', all), `who may: its player, Bea (${bea.id})`);
  assert.equal(readableDetail('its secondo place is taken by a2:0', all), `its secondo place is taken by Bea (${bea.id})`);
  assert.equal(readableDetail('who may: its player, a2:0', rows.values()), 'who may: its player, a2:0', 'no body of that Soul: kept');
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
  // another refusal is not this one's
  assert.equal(selectedTry({ verbs: ['eden:post'], target: box, answers: [{ answer: 'refused', reason: 'out-of-reach', detail: 'x' }] }, POSTBOX, { nearest: nowhere }), undefined);
});
