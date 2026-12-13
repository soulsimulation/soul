// soulsimulation/soulsimulation#7191: a form only the world starts (`who: world`, `starts: timer`: a restock, a plant growing) is
// no offer: `inspect` and `object` (`offersOf`), `catalog` and `find`'s verbs list only what a Soul may ask for.
//   node --test src/check/world-starts.test.mjs

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { offersOf } from './offers.mjs';
import { verbsOf } from '../find/find.mjs';
import { catalog } from '../daemon/reads.mjs';
import { KIT } from '../../tools/kit.mjs';

const ID = `${'ab'.repeat(16)}-7`;
/** The world's own fridge (the kit's kind entries): open, close and take for anyone; restock on the world's timer. */
const fridge = JSON.parse(readFileSync(join(KIT, 'share/content/kinds/kitchen/fridge.json'), 'utf8'));

test('souls#7191: inspect of a fridge lists open, close and take, not restock', () => {
  assert.equal(fridge.forms.restock.who, 'world', 'the kit\'s fridge restocks on its own');
  assert.deepEqual(offersOf(ID, fridge).map((o) => o.name), ['walk', 'open', 'close', 'take']);
});

test('souls#7191: catalog and find\'s verbs leave out what only the world starts', () => {
  const plant = { kind: 'x:plant', forms: { water: { who: 'anyone', starts: 'act' }, sprout: { who: 'world', starts: 'timer' }, wilt: { starts: 'timer' } } };
  assert.deepEqual(verbsOf(fridge), ['walk', 'open', 'close', 'take']);
  assert.deepEqual(verbsOf(plant), ['walk', 'water']);
  const rows = new Map([['f-1', { id: 'f-1', kind: fridge.kind }], ['p-1', { id: 'p-1', kind: 'x:plant' }]]);
  const page = catalog(rows, { [fridge.kind]: fridge, 'x:plant': plant });
  assert.deepEqual(Object.fromEntries(page.kinds.map((k) => [k.kind, k.offers])), { [fridge.kind]: ['close', 'open', 'take'], 'x:plant': ['water'] });
});
