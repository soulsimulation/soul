// Who may start an act, told from the copy (soulsimulation/soulsimulation#11537), and what `can` makes of it: with the rules of the kit and the
// published door, so what is asked is what the world would be asked.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { find } from '../find/find.mjs';
import { judge, SEEN_HELD } from './check.mjs';
import { anothers, canStart, mayStart, reachLeftOut } from './who.mjs';

const kit = new URL('../../kit/', import.meta.url), wasm = new URL('lib/replica_bg.wasm', kit);
let decide = null;
if (existsSync(wasm)) { const r = await import(new URL('lib/replica.js', kit)); r.initSync({ module: readFileSync(wasm) }); decide = r.rules_decide; }
const entryAt = (f) => JSON.parse(readFileSync(new URL(`share/content/kinds/${f}`, kit), 'utf8'));
const door = entryAt('doors/door.json'), lockers = entryAt('storage/lockers.json');

const S = 'c341a6fc941e3ff7bfcc761b2695ea52', ADA = `${S}-1`, BEN = `${S}-2`, idOf = (n) => [Uint8Array.from(Buffer.from(S, 'hex')), n];
const row = (id, kind, parent, marks = {}, more = {}) => [id, { id, kind, name: id, parent, scale: 'thing', fields: new Map(Object.entries(marks).map(([k, v]) => [Number(k), v])), ...more }];
const world = (house = {}, own = {}, kind = door.kind) => new Map([row('house', 'eden:house', null, house), row('floor', 'eden:floor', 'house'), row('the front door', kind, 'floor', own),
  row('ada-body', 'souls:body', null, {}, { soul: ADA, name: 'Ada', scale: 'soul' }), row('ben-body', 'souls:body', null, {}, { soul: BEN, name: 'Ben', scale: 'soul' })]);
const may = (rows, me, form = 'lock', more = {}) => mayStart({ rows, id: 'the front door', entry: door, form, me, ...more });

test('a house given to a Soul: its doors are theirs to lock, and nobody else\'s, who is told whose they are', () => {
  const rows = world({ 143: idOf(1) });
  assert.deepEqual(may(rows, ADA), { may: true, words: 'you are its owner' });
  assert.deepEqual(may(rows, BEN), { may: false, reason: 'not-permitted', link: 'owner', whose: 'Ada', words: 'who may: its owner, Ada; next: ask them, or choose another act' });
  assert.deepEqual(may(rows, BEN, 'open'), { may: null }, 'an act of anybody\'s says nothing of who');
});

test('the nearest mark counts, as the world reads it: a door\'s own before its house\'s, public keeps the owner round it', () => {
  assert.equal(may(world({ 143: idOf(1) }, { 143: idOf(2) }), BEN).may, true);
  assert.equal(may(world({ 143: idOf(1) }, { 143: idOf(2) }), ADA).may, false);
  assert.equal(may(world({ 143: idOf(1), 144: 2 }, { 144: 1 }), ADA).may, true, 'public inside: still Ada\'s');
  assert.equal(may(world({ 143: idOf(1), 144: 2 }, { 144: 1 }), BEN, 'open').may, null, 'public inside: anybody opens it');
  for (const none of ['owner:god', 'group:band']) assert.equal(may(world({ 143: none }), ADA).may, false, none);
  assert.match(may(world({ 143: 'owner:god' }), ADA).words, /^who may: its owner, and it has none now; next: choose another act$/);
});

test('a private thing refuses every act of another\'s, and says whose it is', () => {
  const rows = world({ 143: idOf(1), 144: 2 });
  assert.deepEqual(may(rows, BEN, 'open'), { may: false, reason: 'object.private', whose: 'Ada', words: 'it is private: it belongs to Ada' });
  assert.equal(may(rows, ADA, 'open').may, null);
});

test('in another\'s private place a part is no way in: only who holds it, or may, is not told no', () => {
  const rows = world({ 143: idOf(1), 144: 2 }), entry = { links: { player: { audience: { rule: 'everyone' } } }, forms: { move: { who: { link: 'player' } } } }, of = (links) => mayStart({ rows, id: 'the front door', entry, form: 'move', me: BEN, links });
  assert.deepEqual([of({ player: [] }).reason, of({ player: [ADA] }).reason], ['object.private', 'object.private']);
  for (const links of [{ player: [BEN] }, {}]) { assert.equal(of(links).may, null); assert.match(of(links).words, /^it is private: it belongs to Ada; you may let go of it or give up your part/); assert.equal(canStart({ verdict: 'yes' }, of(links)).verdict, 'unknown'); }
  assert.ok(anothers(of({ player: [] })), 'and find leaves it out');
});

test('in another\'s private place one\'s own body and what it holds stay one\'s own, and nothing keeps one from letting go', () => {
  const rows = new Map([...world({ 143: idOf(1), 144: 2 }), row('ben-body', 'souls:body', 'floor', {}, { soul: BEN, name: 'Ben', scale: 'soul' }), row('my cup', 'eden:cup', 'ben-body'), row('her cup', 'eden:cup', 'ben-body', { 143: idOf(1), 144: 2 }),
    row('the shelf cup', 'eden:cup', 'floor'), row('her chair', 'eden:chair', 'floor')]), of = (id) => mayStart({ rows, id, entry: { forms: { sip: { who: 'anyone' } } }, form: 'sip', me: BEN }).may;
  assert.deepEqual(['ben-body', 'my cup', 'the shelf cup', 'her chair'].map(of), [null, null, false, false]);
  assert.equal(of('her cup'), null, 'it may put her cup down: which acts do that the world says');
  const said = (id) => canStart({ verdict: 'yes' }, mayStart({ rows, id, entry: { forms: { sip: { who: 'anyone' } } }, form: 'sip', me: BEN })).verdict;
  assert.deepEqual(['ben-body', 'my cup', 'her cup'].map(said), ['yes', 'yes', 'unknown'], 'so its answer is no plain yes');
  rows.set('ben-body', { ...rows.get('ben-body'), parent: 'her chair' });
  assert.equal(of('her chair'), null, 'it sits in it, and may get up');
  const cup = { forms: { sip: { who: 'anyone' } } }, notMine = (r, act) => anothers(mayStart({ rows, id: r.id, entry: cup, form: act, me: BEN }));
  assert.deepEqual(find(rows, 'cup I can sip', { kinds: { 'eden:cup': cup }, self: BEN, notMine }).found.map((r) => r.name).sort(), ['her cup', 'my cup']);
});

test('with no mark the thing\'s own links tell it; with no owner at all nobody may, as the world says', () => {
  assert.deepEqual(may(world(), ADA), { may: false, reason: 'not-permitted', link: 'owner', words: 'who may: its owner, and it has none now; next: choose another act' });
  const hidden = { ...door, links: { ...door.links, owner: { ...door.links.owner, audience: { rule: 'owner' } } } };
  assert.equal(may(world(), ADA, 'lock', { entry: hidden }).may, null, 'an owner told to nobody is not guessed at');
  assert.equal(may(world(), ADA, 'lock', { links: { owner: [ADA] } }).may, true);
  assert.equal(may(world(), BEN, 'lock', { links: { owner: [ADA] } }).whose, 'Ada');
  assert.equal(may(world(), BEN, 'let_go', { links: { holder: ['ada-body'] } }).words, 'who may: its holder, Ada; next: ask them, or choose another act');
  assert.equal(may(world(), BEN, 'let_go', { links: { holder: [] } }).words, 'who may: its holder, and it has none now; next: choose another act');
  assert.equal(may(world(), BEN, 'let_go').may, null, 'links the copy does not state');
  // a locker is claimed by an act of its own: whose house it stands in says nothing of whose it is
  const theirs = Object.keys(lockers.forms).find((f) => lockers.forms[f].who?.link === 'owner');
  if (theirs) assert.equal(mayStart({ rows: world({ 143: idOf(1) }, {}, lockers.kind), id: 'the front door', entry: lockers, form: theirs, me: ADA }).may, false);
});

test('`can lock`: a plain yes or no with why, for the owner and for a stranger; a shut door already locked is a no', { skip: decide ? false : 'replica WASM not built' }, () => {
  const rows = world({ 143: idOf(1) }), can = (me, fields, form = 'lock') => {
    const c = { verb: form, this: 'the front door', form }, state = { actor: me, nodes: { [me]: { kind: 'souls:body', fields: {}, links: {} }, 'the front door': { kind: door.kind, fields, links: {} } } }, kinds = { [door.kind]: door };
    const said = (k) => judge(decide, c, { kinds: k, state, asker: { sees: [] }, seen: SEEN_HELD });
    return canStart(said(kinds), may(rows, me, form), () => said(reachLeftOut(kinds, state, [c])));
  };
  assert.deepEqual(can(ADA, { open: false, locked: false }), { verdict: 'yes', detail: 'you are its owner; `act` walks you there first, and the world finds the way' });
  assert.deepEqual(can(BEN, { open: false, locked: false }), { verdict: 'no', reason: 'not-permitted', words: 'who may: its owner, Ada; next: ask them, or choose another act' });
  assert.deepEqual([can(ADA, { open: true, locked: false }).verdict, can(ADA, { open: true, locked: false }).reason], ['no', 'field_differs'], 'it stands open');
  assert.equal(can(ADA, { open: false, locked: true }).verdict, 'no', 'locked already');
  assert.equal(can(BEN, { open: false, locked: false }, 'open').verdict, 'yes', 'anybody opens it');
});

test('`find "doors I can lock"` names one\'s own alone; asked for doors, everybody\'s; with none of one\'s own it says whose they are', () => {
  const kinds = { [door.kind]: door }, two = new Map([...world({ 143: idOf(1) }), row('shed', 'eden:house', null, { 143: idOf(2) }), row('the shed door', door.kind, 'shed')]);
  const ask = (me, words, more = {}, rows = two) => find(rows, words, { kinds, self: me, notMine: (r, act) => anothers(mayStart({ rows, id: r.id, entry: kinds[r.kind], form: act, me })), ...more });
  const names = (a) => a.found.map((r) => r.name);
  for (const words of ['doors I can lock', 'which doors can I lock', 'a door I may lock']) {
    assert.deepEqual(names(ask(ADA, words)), ['the front door'], words);
    assert.deepEqual(names(ask(BEN, words)), ['the shed door'], words);
  }
  assert.deepEqual(names(ask(ADA, 'door', { verb: 'lock' })), ['the front door'], '--verb asks for what one can do');
  for (const words of ['doors', 'doors I can open']) assert.deepEqual(names(ask(ADA, words)).sort(), ['the front door', 'the shed door'], words);
  assert.deepEqual(names(ask(ADA, 'lock the doors')).sort(), ['the front door', 'the shed door'], 'not asked for one\'s own: as before');
  const none = ask('nobody-0', 'doors I can lock');
  assert.deepEqual(none.found, []);
  assert.match(none.note, /^Nothing here is yours to lock: only its owner may\. "the (front|shed) door" is (Ada|Ben)'s; "the (front|shed) door" is (Ada|Ben)'s\.$/);
  assert.equal(none.near.length, 2);
  // a door with no lock is no answer either, though it is a door; and one nobody owns nobody locks
  const other = new Map([row('shed', 'eden:house', null, { 143: idOf(2) }), row('the shed door', door.kind, 'shed'), row('the gate door', door.kind, null), row('door 44', 'eden:arch', 'shed')]);
  assert.match(ask(ADA, 'doors I can lock', {}, other).note, /"the gate door" has no Soul as its owner/);
  assert.deepEqual(names(ask(BEN, 'doors I can lock', {}, other)), ['the shed door']);
});

test('a part that nobody has now is anybody\'s to take: every published thing is still found by each of its acts, but where only an owner may', () => {
  const dir = new URL('share/content/kinds/', kit), kinds = {};
  for (const f of readdirSync(dir, { recursive: true })) if (f.endsWith('.json')) { const e = JSON.parse(readFileSync(new URL(f, dir), 'utf8')); if (e.kind && e.forms) kinds[e.kind] = e; }
  const lost = [];
  for (const [kind, e] of Object.entries(kinds)) for (const form of Object.keys(e.forms)) {
    const name = kind.split(':')[1].replaceAll('_', ' '), rows = new Map([row(name, kind, null)]), links = Object.fromEntries(Object.keys(e.links ?? {}).map((k) => [k, []])), words = `${name} I can ${form.replaceAll('_', ' ')}`;
    const notMine = (r, act) => anothers(mayStart({ rows, id: r.id, entry: e, form: act, me: BEN, links }));
    if (find(rows, words, { kinds, self: BEN }).found.length && !find(rows, words, { kinds, self: BEN, notMine }).found.length) lost.push(`${kind} ${e.forms[form].who?.link}`);
  }
  assert.ok(Object.keys(kinds).length > 100);
  assert.deepEqual([...new Set(lost.map((l) => l.split(' ')[1]))], ['owner'], lost.join('; '));
});
