import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { amountsNow, amountsSaid, movedOf, movesAmount } from './amounts.mjs';

const open = { audience: { rule: 'everyone' } };
const kinds = {
  can: { state: { water: { n: 28, type: 'int', unit: 'g', min: 0, max: 5000, ...open } }, forms: {
    fill: { effects: [{ change: 'transfer', field: 'water', from: { arg: 'from' }, into: 'this', amount: 'room' }] },
    water: { effects: [{ change: 'transfer', field: 'water', from: 'this', into: { arg: 'plant' }, amount: 'room' }] },
    take: { effects: [{ change: 'reparent', what: 'this', into: 'actor_hand' }] } } },
  butt: { state: { water: { n: 7, type: 'int', unit: 'g', min: 0, max: 4000, ...open } } },
  bed: { state: { water: { n: 28, type: 'timed', unit: 'mg', min: 0, max: 4_000_000, ...open } } },
  caddy: { state: { green: { n: 1, type: 'int', ...open }, well: { n: 2, type: 'int', max: 8, ...open } }, forms: { blend: { effects: [{ change: 'transfer', field: 'green', into_field: 'well', from: 'this', into: 'this', amount: 2 }] } } },
  safe: { state: { water: { n: 28, type: 'int', audience: { rule: 'owner' } } } },
};
const world = (...rows) => ({ kinds, now: 10_000_000, rows: new Map(rows.map(([id, kind, fields]) => [id, { id, kind, name: `the ${id}`, fields: new Map(fields) }])) });
const short = (list) => list.map((x) => `${x.name} ${x.amount}${x.unit ?? ''}/${x.most ?? '-'} ${x.field}`);

test('partly, full and dry: what each of the two holds, never how much was moved', () => {
  for (const [can, butt] of [[3700, 0], [5000, 300], [0, 0]]) {
    const now = amountsNow('fill', 'can', { from: 'butt' }, world(['can', 'can', [[28, can]]], ['butt', 'butt', [[7, butt]]]));
    assert.deepEqual(short(now), [`the butt ${butt}g/4000 water`, `the can ${can}g/5000 water`]);
    assert.match(amountsSaid(now).moved, /^not told/);
  }
});

test('a value that dries is said as of now, in its own unit and within its bounds', () => {
  const at = (v) => short(amountsNow('water', 'can', { plant: 'bed' }, world(['can', 'can', [[28, 100]]], ['bed', 'bed', [[28, v]]])))[1];
  assert.equal(at([4_000_000, -15, 0]), 'the bed 3999850mg/4000000 water');
  assert.equal(at([100, -15, 0]), 'the bed 0mg/4000000 water');
  // the world's own rule: the change cut toward zero, falling as rising, and the stored value within its bounds first
  assert.deepEqual([[1000, -15, 9_500_000], [1000, 15, 9_500_000], [5_000_000, -15, 9_000_000]].map((v) => at(v).split('/')[0]), ['the bed 993mg', 'the bed 1007mg', 'the bed 3999985mg']);
});

test('two fields of one thing are both said', () => {
  assert.deepEqual(short(amountsNow('blend', 'caddy', undefined, world(['caddy', 'caddy', [[1, 6], [2, 2]]]))), ['the caddy 6/- green', 'the caddy 2/8 well']);
});

test('nothing is guessed: an end not named, a field not held, not public or private, an act that moves none', () => {
  const can = ['can', 'can', [[28, 100]]];
  assert.deepEqual(short(amountsNow('fill', 'can', {}, world(can))), ['the can 100g/5000 water']);
  assert.deepEqual(short(amountsNow('fill', 'can', { from: 'butt' }, world(can, ['butt', 'butt', []]))), ['the can 100g/5000 water']);
  assert.deepEqual(short(amountsNow('fill', 'can', { from: 'safe' }, world(can, ['safe', 'safe', [[28, 9]]]))), ['the can 100g/5000 water']);
  assert.deepEqual(short(amountsNow('fill', 'can', { from: 'butt' }, { ...world(can, ['butt', 'butt', [[7, 9]]]), hidden: (id) => id === 'butt' })), ['the can 100g/5000 water']);
  assert.equal(amountsSaid(amountsNow('take', 'can', {}, world(can))), null);
  assert.equal(amountsSaid(amountsNow('fill', 'gone', {}, world(can))), null);
});

/** A plain value in the world's bytes, as hex: whole numbers, words as bytes, lists and numbered maps. */
const head = (major, n) => (n < 24 ? [major * 32 + n] : n < 256 ? [major * 32 + 24, n] : n < 65536 ? [major * 32 + 25, n >> 8, n & 255] : [major * 32 + 26, ...[24, 16, 8, 0].map((b) => (n >>> b) & 255)]);
const cbor = (v) => (typeof v === 'number' ? head(0, v) : typeof v === 'string' ? [...head(2, Buffer.byteLength(v)), ...Buffer.from(v)] : v instanceof Uint8Array ? [...head(2, v.length), ...v]
  : Array.isArray(v) ? [...head(4, v.length), ...v.flatMap(cbor)] : [...head(5, Object.keys(v).length), ...Object.entries(v).flatMap(([k, x]) => [...head(0, Number(k)), ...cbor(x)])]);
const scope = new Uint8Array(16).fill(7), id = (n) => `${'07'.repeat(16)}-${n}`;
const ended = (body, moved) => ({ name: 'souls:act-ended', fields: { 1: body, 2: '44646f6e65', ...(moved ? { 14: Buffer.from(cbor(moved)).toString('hex') } : {}) } });
const fill = (g) => ({ 1: [scope, 3], 2: [scope, 4], 3: 'water', 4: g, 5: 'g' });

test('what the world says an act moved is read whole, of an own act alone, or not at all', () => {
  assert.deepEqual(movedOf(ended('b-1', [fill(1200)]), ['s-1', 'b-1']), [{ from: id(3), into: id(4), field: 'water', amount: 1200, unit: 'g' }]);
  assert.equal(movedOf(ended('b-2', [fill(1200)]), ['s-1', 'b-1']), null, 'another body\'s');
  assert.equal(movedOf(ended('b-1', null), ['b-1']), null, 'an older world, or one that may not say');
  assert.equal(movedOf(ended('b-1', [fill(1200), { 1: [scope, 3], 4: 5 }]), ['b-1']), null, 'a part is not told as the whole');
  assert.equal(movedOf({ name: 'souls:act-ended', fields: { 1: 'b-1', 14: 'ff' } }, ['b-1']), null, 'no value of the world\'s');
});

test('the amount moved is said beside what each holds now; without it, only what they hold', () => {
  const names = { [id(3)]: 'the butt', [id(4)]: 'the can' }, now = [{ id: id(4), name: 'the can', field: 'water', amount: 3700, unit: 'g' }];
  const said = (moved, of = now) => amountsSaid(of, movedOf(ended('b-1', moved), ['b-1']), (x) => names[x] ?? null);
  assert.deepEqual(said([fill(1200)]), { moved: `1,200 g of water from "the butt" (${id(3)}) into "the can" (${id(4)})`, now });
  assert.equal(said([fill(0)]).moved, `0 g of water from "the butt" (${id(3)}) into "the can" (${id(4)})`);
  assert.equal(said([{ ...fill(1234567), 5: 'mg', 6: 'soil_water' }], []).moved, `1,234,567 mg of water from "the butt" (${id(3)}) into "the can" (${id(4)}), there as "soil water"`);
  assert.equal(said([{ 1: [scope, 4], 2: [scope, 4], 3: 'green', 4: 2, 5: 'count', 6: 'well' }]).moved, `2 of green into well, both of "the can" (${id(4)})`);
  assert.equal(said([fill(5), { ...fill(7), 1: [scope, 9] }]).moved, `5 g of water from "the butt" (${id(3)}) into "the can" (${id(4)}); 7 g of water from something (${id(9)}) into "the can" (${id(4)})`);
  assert.equal(said([{ ...fill(3), 3: 'rain_water', 5: 'big cups' }]).moved, `3 "big cups" of "rain water" from "the butt" (${id(3)}) into "the can" (${id(4)})`, 'words of whoever made the kind');
  assert.match(said(null).moved, /^not told/);
});

test('an act that moves an amount is known by its kind', () => {
  const w = world(['can', 'can', [[28, 100]]]);
  assert.deepEqual(['fill', 'take', 'none'].map((f) => movesAmount(f, 'can', w)), [true, false, false]);
  assert.equal(movesAmount('fill', 'gone', w), false);
});
