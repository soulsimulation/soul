// A bare word given to `act` resolves to the one act the copy offers by it (`bare.mjs`). Pure: no daemon.
//   node --test v2/client/src/check/bare.test.mjs

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bareAct } from './bare.mjs';

const kind = (path) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${path}.json`, import.meta.url), 'utf8'));
const kinds = { 'eden:humanoid': kind('body/humanoid'), 'eden:practice_mat': kind('camp/practice_mat'), 'eden:guitar_stool': kind('music/guitar_stool') };
const id = (n) => `${'ab'.repeat(16)}-${n}`;
const me = { id: id(1), name: 'Oriel', kind: 'eden:humanoid', soul: id(100) };
const rowsOf = (...rs) => new Map([me, ...rs].map((r) => [r.id, r]));
const mat = { id: id(2), name: 'practice mat 2', kind: 'eden:practice_mat' };
const stool = (n) => ({ id: id(n), name: `guitar stool ${n}`, kind: 'eden:guitar_stool' });
const ask = (w, rows = rowsOf(mat, stool(3)), opts = {}) => bareAct(w, { rows, kinds, me, ns: 'eden', ...opts });
const refused = (f) => { try { f(); } catch (e) { return e; } assert.fail('not refused'); };

test('rise is the world\'s own move: eden:rise, with no thing', () => {
  assert.deepEqual(ask('rise'), { verb: 'eden:rise' });
  assert.deepEqual(ask('rise', rowsOf(), { me: null }), { verb: 'eden:rise' }, 'even before the copy holds the body');
});

test('a word one thing here offers is that thing\'s act, hyphens read as the form\'s underscores', () => {
  assert.deepEqual(ask('unroll'), { words: [`unroll:${mat.id}`] });
  assert.deepEqual(ask('roll-up'), { words: [`roll_up:${mat.id}`] });
  assert.deepEqual(ask('sit'), { words: [`sit:${stool(3).id}`] }, 'a seat\'s sit, the world picking the slot');
  assert.deepEqual(ask('play'), { words: [`play:${stool(3).id}`] });
});

test('souls#7290: a word several things offer goes to the world with no thing, for the nearest that offers it', () => {
  assert.deepEqual(ask('play', rowsOf(mat, stool(4), stool(3))), { verb: 'eden:play' });
  assert.deepEqual(ask('sit', rowsOf(mat, stool(4), stool(3))), { verb: 'eden:sit' });
  const e = refused(() => ask('walk', rowsOf(mat, stool(4))));
  assert.equal(e.code, 'act-word-ambiguous', 'a walk, which every thing offers, is not left to the world');
  assert.equal(e.choices.length, 2);
});

test('a word nothing here offers is refused naming the nearest offers', () => {
  const e = refused(() => ask('unrol'));
  assert.equal(e.code, 'act-word-unknown');
  assert.equal(e.did_you_mean[0], 'unroll');
  assert.match(e.message, /^nothing here offers unrol; nearest: unroll/);
});

test('soulsimulation#11934: a slip of the pen names the act it was meant to be, and a word near nothing names none', () => {
  const e = refused(() => ask('wvae'));
  assert.equal(e.did_you_mean[0], 'wave');
  assert.match(e.message, /^nothing here offers wvae; nearest: wave/);
  for (const w of ['wash', 'kiss', 'give']) assert.equal(refused(() => ask(w)).did_you_mean, undefined, `${w} is a word of its own, no slip of push, rise or dive`);
  assert.match(refused(() => ask('siwm')).message, /^no Soul can swim here yet/, 'a slip of a word of the table');
  const none = refused(() => ask('jog'));
  assert.equal(none.did_you_mean, undefined);
  assert.match(none.message, /^no Soul can do that here yet: nothing here offers jog/);
});

test('soulsimulation#11934: laugh is answered by its sense, with acts of the body that asks', () => {
  for (const w of ['laugh', 'laughing']) {
    const e = refused(() => ask(w));
    assert.deepEqual(e.did_you_mean, ['cheer', 'wave', 'clap']);
    assert.equal(e.message, 'no Soul can laugh here yet; what comes closest: act cheer, act wave, act clap');
  }
  const quiet = { ...kinds, 'eden:humanoid': { ...kinds['eden:humanoid'], forms: { clap: kinds['eden:humanoid'].forms.clap } } };
  assert.deepEqual(refused(() => ask('laugh', rowsOf(mat), { kinds: quiet })).did_you_mean, ['clap'], 'never an act not offered here');
});

test('soulsimulation#11934: swim names the nearest boat and the nearest water, each only where there is one', () => {
  const all = { ...kinds, 'eden:rowing_boat': kind('vehicles/rowing_boat') };
  const boat = (n) => ({ id: id(n), name: `rowing boat ${n}`, kind: 'eden:rowing_boat' }), lake = { id: id(8), name: 'the lake', kind: 'eden:place', water: true };
  const metresNow = () => (r) => ({ [id(6)]: 40, [id(7)]: 14, [id(8)]: 9 })[r.id];
  const e = refused(() => ask('swim', rowsOf(mat, boat(6), boat(7), lake), { kinds: all, metresNow }));
  assert.deepEqual(e.did_you_mean, [`sit:${id(7)}`, `walk:${id(8)}`]);
  assert.match(e.message, /^no Soul can swim here yet; what comes closest: act sit:\S+ \("rowing boat 7", 14 m away\), act walk:\S+ \("the lake", 9 m away\)$/);
  const dry = refused(() => ask('swim'));
  assert.deepEqual([dry.message, dry.did_you_mean], ['no Soul can swim here yet', undefined]);
});

test('soulsimulation#11934: eat and drink name the nearest thing that offers it, how far it is and the command', () => {
  const all = { ...kinds, 'eden:apple': kind('food/apple'), 'eden:cup': kind('kitchen/cup') };
  const apple = (n, more = {}) => ({ id: id(n), name: `apple ${n}`, kind: 'eden:apple', ...more }), cup = (water) => ({ id: id(5), name: 'cup', kind: 'eden:cup', fields: new Map([[28, water]]) });
  const metresNow = () => (r) => ({ [id(3)]: 6, [id(4)]: 2.5, [id(5)]: 3, [id(6)]: 0.4 })[r.id];
  const of = (w, ...rs) => refused(() => ask(w, rowsOf(mat, ...rs), { kinds: all, metresNow }));
  const eat = of('eat', apple(3), apple(4), cup(200));
  assert.deepEqual(eat.did_you_mean, [`bite:${id(4)}`]);
  assert.equal(eat.message, `nothing here goes by eat; the nearest that offers it is apple 4, 2.5 m away; next: act take:${id(4)}, then act bite:${id(4)}`);
  assert.match(of('eat', apple(4, { parent: me.id })).message, new RegExp(`next: act bite:${id(4)}$`), 'one in hand is not taken again');
  assert.deepEqual(of('eat', apple(3), apple(4, { fields: new Map([[28, 4n]]) })).did_you_mean, [`bite:${id(3)}`], 'an eaten one is passed over');
  const them = { id: id(9), name: 'Ash', kind: 'eden:humanoid', soul: id(101) };
  assert.deepEqual(of('eat', them, apple(3), apple(6, { parent: them.id })).did_you_mean, [`bite:${id(3)}`], 'and one in another\'s hand');
  assert.deepEqual(of('drink', cup(200)).did_you_mean, [`sip:${id(5)}`]);
  const empty = of('drink', cup(0));
  assert.equal(empty.did_you_mean, undefined, 'an empty cup is no drink');
  assert.match(empty.message, new RegExp(`^nothing here goes by drink; the nearest that offers it is cup, 3 m away, and not as it is now: .*water.*; next: inspect ${id(5)}$`));
  assert.equal(refused(() => ask('eat')).message, 'nothing here offers eat, and no Soul can do that here yet');
});

test('soulsimulation#11934: no act named in place of a word is one that nothing here offers', () => {
  const all = { ...kinds, 'eden:rowing_boat': kind('vehicles/rowing_boat'), 'eden:apple': kind('food/apple') };
  const boat = { id: id(6), name: 'rowing boat', kind: 'eden:rowing_boat' }, apple = { id: id(4), name: 'apple', kind: 'eden:apple' };
  for (const w of ['swim', 'laugh', 'smile', 'dive', 'eat', 'drink', 'wvae', 'jog', 'fly', 'swimming', 'sitt', 'x']) {
    for (const rs of [[], [mat], [mat, boat, apple]]) {
      const rows = rowsOf(...rs), offered = new Set();
      for (const r of rows.values()) for (const f of [...Object.keys(all[r.kind].forms), 'walk', 'sit', 'lie', 'rise']) { offered.add(`${f}:${r.id}`); offered.add(f); }
      for (const a of refused(() => ask(w, rows, { kinds: all })).did_you_mean ?? []) assert.ok(offered.has(a), `${w}: ${a}`);
    }
  }
});

test('another Soul\'s body is never the thing a bare word acts on', () => {
  const them = { id: id(9), name: 'Ash', kind: 'eden:humanoid', soul: id(101) };
  assert.equal(refused(() => ask('wave', rowsOf(them))).code, 'act-word-unknown');
});

test('before the body or its kind is on this machine, the word goes to the body as the world\'s, for the world to judge', () => {
  assert.deepEqual(bareAct('exercise', { rows: rowsOf(), kinds: {}, me, ns: 'eden' }), { verb: 'eden:exercise', this: me.id });
  assert.deepEqual(ask('wave', rowsOf(mat), { me: null }), { verb: 'eden:wave', bodiless: true }, 'nor the body itself: the world knows its actor');
  assert.deepEqual(ask('unroll', rowsOf(mat), { me: null }), { words: [`unroll:${mat.id}`] }, 'a thing here still offers its own');
});
