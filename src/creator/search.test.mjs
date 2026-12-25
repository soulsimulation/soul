// souls#6455: the god's `search` and `who` on its own copy (search.mjs). No world, no daemon.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { find } from '../find/find.mjs';
import { SEARCH_BYTES, searchAnswer, searchRequest, whoRequest, whoRows } from './search.mjs';

const up = (...names) => names.map(([id, name]) => ({ id, name }));
const rows = new Map([
  { id: 'pond', name: 'pond', kind: 'eden:pond', scale: 'place', pos: [0, 0, 0], posed: true },
  { id: 'bench', name: 'pond bench', kind: 'eden:bench', scale: 'thing', parent: 'pond', up: up(['pond', 'pond']), pos: [2e6, 0, 0], posed: true },
  { id: 'ada', name: 'Ada', kind: 'souls:body', scale: 'soul', soul: 's_ada', parent: 'bench', up: up(['bench', 'pond bench'], ['pond', 'pond']), pos: [0, 0, 0], posed: true },
  { id: 'cup', name: 'tea cup', kind: 'eden:cup', scale: 'thing', parent: 'ada', pos: [0, 0, 0], posed: true },
  { id: 'bo', name: 'Bo', kind: 'souls:body', scale: 'soul', soul: 's_bo', parent: 'pond', up: up(['pond', 'pond']), pos: [40e6, 0, 0], posed: true },
].map((r) => [r.id, r]));
const kinds = { 'eden:bench': { slots: { a: { admits: 'body', posture: 'sit' } } } };
const far = (r) => ({ ada: 2, bo: 38, cup: 2, bench: 0, pond: 2 })[r.id];

test('search: the words and flags as the daemon\'s find, with paths; a usage error otherwise', () => {
  assert.deepEqual(searchRequest(['the', 'piano', 'in', 'house', '3']), { op: 'find', words: 'the piano in house 3', path: true });
  assert.deepEqual(searchRequest(['bench', '--in', 'Orchard', '--state', 'free', '--near', 'x-1', '--limit', '3']),
    { op: 'find', words: 'bench', path: true, in: 'Orchard', state: 'free', near: 'x-1', limit: 3 });
  assert.deepEqual(searchRequest(['--verb', 'sit']), { op: 'find', words: '', path: true, verb: 'sit' });
  for (const bad of [[], ['bench', '--limit', '0'], ['bench', '--near'], ['bench', '--kinds']]) assert.throws(() => searchRequest(bad), { code: 'usage' });
});

test('search: the rows find gives, and beside them at most three library kinds; two lists', () => {
  const found = find(rows, 'pond bench', { path: true, kinds });
  const entries = ['bench', 'garden_bench', 'park_bench', 'stool'].map((n) => ({ kind: `eden:${n}`, card: { category: 'seat' }, looks: {} }));
  const a = searchAnswer({ op: 'find', words: 'pond bench', path: true }, { ok: true, ...found }, entries);
  assert.equal(a.found[0].id, 'bench');
  assert.equal(a.found[0].path, 'pond / pond bench');
  assert.ok(a.kinds.length <= 3 && a.kinds.length > 0 && a.kinds.every((k) => k.kind.startsWith('eden:') && typeof k.why === 'string'));
  assert.equal(a.kinds[0].kind, 'eden:bench', 'a path\'s last part is the words for kinds too');
});

test('search: at most 2,000 bytes unless --limit; what is left out is counted', () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ id: `x-${i}`, name: `row ${i}`, kind: 'eden:thing', path: `${'a very long place name / '.repeat(8)}row ${i}` }));
  const a = searchAnswer({ op: 'find', words: 'row' }, { ok: true, found: many, more: 2 });
  assert.ok(Buffer.byteLength(JSON.stringify(a)) <= SEARCH_BYTES);
  assert.ok(a.found.length < 8 && a.found.length >= 1);
  assert.equal(a.more, 2 + 8 - a.found.length);
  assert.equal(a.bytes, SEARCH_BYTES);
  assert.equal(searchAnswer({ op: 'find', words: 'row', limit: 8 }, { ok: true, found: many }).found.length, 8, '--limit asks for them all');
  // what a cut adds (`more`, `bytes`) counts too: no row's length leaves the printed answer past the cap
  for (let pad = 0; pad < 120; pad++) {
    const rows = many.map((r) => ({ ...r, path: `${'p'.repeat(200 + pad)} / ${r.name}` }));
    assert.ok(Buffer.byteLength(JSON.stringify(searchAnswer({ op: 'find', words: 'row' }, { ok: true, found: rows, more: 30 }))) <= SEARCH_BYTES, `pad ${pad}`);
  }
  assert.equal(searchAnswer({ op: 'find', words: 'row', near: 'nowhere' }, { ok: true, found: many }).code, 'search.near-unknown');
});

test('who: each Soul, where it is, what it is on and holds; nearest first with --near, kept --within', () => {
  const all = whoRows(rows, { kinds });
  assert.deepEqual(all.map((s) => s.id), ['ada', 'bo']);
  const ada = all[0];
  assert.equal(ada.soul, 's_ada');
  assert.equal(ada.in, 'pond bench, pond');
  assert.equal(ada.path, 'pond / pond bench / Ada');
  assert.deepEqual(ada.on, { id: 'bench', name: 'pond bench', kind: 'eden:bench', posture: 'sit' });
  assert.deepEqual(ada.holding, [{ id: 'cup', name: 'tea cup', kind: 'eden:cup' }]);
  assert.equal(ada.doing, 'sitting on "pond bench"; holding "tea cup"');
  assert.equal(all[1].on, undefined, 'standing on the ground: on nothing');
  assert.deepEqual(whoRows(rows, { kinds, metres: far }).map((s) => [s.id, s.metres]), [['ada', 2], ['bo', 38]]);
  assert.deepEqual(whoRows(rows, { kinds, metres: far, within: 10 }).map((s) => s.id), ['ada']);
  assert.deepEqual(whoRequest(['--near', 'pond', '--within', '10']), { op: 'who', near: 'pond', within: 10 });
  for (const bad of [['--within', '10'], ['ada'], ['--near', 'p', '--within', '0']]) assert.throws(() => whoRequest(bad), { code: 'usage' });
});
