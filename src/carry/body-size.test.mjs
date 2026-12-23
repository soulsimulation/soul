// soulsimulation/soulsimulation#9114: how much farther a Soul's body reaches, from the hash on its node and the world's catalogue.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { bodiesOf, bodySizes, reachMore, wornBy } from './body-size.mjs';

const hash = (n) => n.toString(16).padStart(2, '0').repeat(32), worn = (n) => ({ fields: new Map([[32, new Uint8Array(32).fill(n)]]) });
const row = (n, size) => ({ preset: `p${n}`, hash: hash(n), size, height: 1750, hover: 0 });
const answers = (...list) => { const asked = []; return { asked, get: async (url) => { asked.push(url); const a = list.shift(); if (a instanceof Error) throw a; return { ok: a !== undefined, json: async () => a }; } }; };
const catalogue = (...bodies) => ({ format: 'souls/bodies/1', bodies });
const at = 'wss://souls.example/w/eden/v2/ws';

test('a class reaches as much farther as its radius is over a standard body\'s; no other word is a class', () => {
  assert.deepEqual(['small', 'standard', 'medium', 'large', 'giant'].map(reachMore), [0, 0, 110_000, 220_000, 1_020_000]);
  for (const odd of ['huge', 500, '500', undefined, null, 'constructor', '__proto__']) assert.equal(reachMore(odd), undefined, String(odd));
});

test('the catalogue stands beside the gateway, in a world of a site and in one alone', () => {
  assert.equal(bodiesOf(`${at}?x=1`), 'https://souls.example/w/eden/v2/bodies/bodies.json');
  assert.equal(bodiesOf('ws://souls.example:8080/v2/ws'), 'http://souls.example:8080/v2/bodies/bodies.json');
});

test('a body with no hash asks nothing and waits for nothing; a worn one is read once and kept', async () => {
  const site = answers(catalogue(row(1, 'large'), row(2, 'medium'), row(3, 'standard'))), sizes = bodySizes(at, { get: site.get });
  for (const none of [undefined, {}, { fields: new Map() }, { fields: new Map([[32, 'a word']]) }]) assert.equal(await sizes.more(none), 0);
  assert.deepEqual([wornBy({ fields: new Map() }), site.asked.length], [null, 0]);
  assert.deepEqual([await sizes.more(worn(1)), await sizes.more(worn(2)), await sizes.more(worn(3)), await sizes.more(worn(1))], [220_000, 110_000, 0, 220_000]);
  assert.equal(site.asked.length, 1);
});

test('a hash or a class it does not know is a standard body; the catalogue is asked again for a new hash, at most once a minute', async () => {
  let now = 0;
  const site = answers(catalogue(row(1, 'enormous'), { hash: hash(2), size: 900 }), catalogue(row(2, 'large'))), sizes = bodySizes(at, { get: site.get, now: () => now });
  assert.deepEqual([await sizes.more(worn(1)), await sizes.more(worn(2)), site.asked.length], [0, 0, 1]);
  now = 60_000;
  assert.deepEqual([await sizes.more(worn(2)), site.asked.length], [220_000, 2]);
});

test('no catalogue, a refused one or an odd one: a standard body, and no error', async () => {
  for (const said of [undefined, new Error('no network'), 'words', { format: 'souls/bodies/2', bodies: [row(1, 'large')] }, { format: 'souls/bodies/1', bodies: [null, 7] }]) {
    assert.equal(await bodySizes(at, { get: answers(said).get }).more(worn(1)), 0);
  }
});

test('a slow catalogue holds a step no longer than the wait, and serves the next one', async () => {
  let give;
  const sizes = bodySizes(at, { wait: 20, get: () => new Promise((ok) => { give = () => ok({ ok: true, json: async () => catalogue(row(1, 'large')) }); }) });
  assert.equal(await sizes.more(worn(1)), 0);
  assert.deepEqual([sizes.knows(worn(1)), sizes.knows({}), sizes.knows(undefined)], [false, true, true], 'not known yet; one that wears none is');
  give();
  await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(await sizes.more(worn(1)), 220_000);
  assert.equal(sizes.knows(worn(1)), true);
});
