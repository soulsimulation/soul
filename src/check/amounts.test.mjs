import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { amountsNow, amountsSaid } from './amounts.mjs';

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
