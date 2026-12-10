// soulsimulation/souls#7462: the world's no-reach fact, served after its entries by a fake gateway, is kept; a form it
// lists is never offered (inspect's offers, a bare act word, resolve's acts) and an act on one is stopped before it is
// sent, by the world's reason in the world's words, on a copy of any age.
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { noReachServed, refreshEntries } from '../pair/pair.mjs';
import { bareAct } from './bare.mjs';
import { sift } from './check.mjs';
import { NO_REACH_FORMAT, noReachOf, noReachVerdict, unreachedForms, unreachedOf } from './no-reach.mjs';
import { offersOf } from './offers.mjs';
import { resolved } from '../find/resolve.mjs';

const WINDOW = 'ab12-7', LAMP = 'ab12-8';
const window = { format: 'souls-entry/1', kind: 'eden:window', owner: 'thing',
  points: { sill: { role: 'contact', at_mm: [0, 1000, 300] } },
  forms: { open: { who: 'anyone', steps: [{ step: 'walk_to', point: 'sill' }] }, look_out: { who: 'anyone', steps: [{ step: 'walk_to', point: 'sill' }] } } };
const lamp = { format: 'souls-entry/1', kind: 'eden:lamp', owner: 'thing', forms: { open: { who: 'anyone', steps: [] } } };
const fact = { format: NO_REACH_FORMAT, body: 'standard', uses: [{ thing: WINDOW, form: 'open', point: 'sill', why: 'no-place-to-stand' }] };

/** A fake world's gateway: the entries, then the activities and the no-reach fact, as gatewayd serves them. */
async function fakeWorld(list) {
  const server = createServer((req, res) => {
    if (req.url !== '/v2/entries' || req.headers.authorization !== 'Bearer t0k') { res.writeHead(401).end('{"refused":"token.refused"}'); return; }
    res.writeHead(200, { 'content-type': 'application/json', etag: `"${list.length}-${JSON.stringify(list).length}"` }).end(JSON.stringify(list));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, gateway: `ws://127.0.0.1:${server.address().port}/v2/ws` };
}

test('the fact is kept beside the entries, and gone when the world sends none', async () => {
  const list = [window, lamp, { format: 'souls-activities/1', activities: [] }, fact];
  const { server, gateway } = await fakeWorld(list);
  const home = mkdtempSync(join(tmpdir(), 'no-reach-'));
  try {
    await refreshEntries({ home, world: 'eden', gateway, token: 't0k' });
    assert.deepEqual(noReachServed(home, 'eden'), fact);
    list.pop();
    await refreshEntries({ home, world: 'eden', gateway, token: 't0k' });
    assert.equal(noReachServed(home, 'eden'), null, 'a world that no longer sends it leaves none kept');
  } finally { server.close(); rmSync(home, { recursive: true, force: true }); }
});

test('a listed form is never offered, and an act on it is stopped by the world\'s reason in its words', async () => {
  const { server, gateway } = await fakeWorld([window, lamp, fact]);
  const home = mkdtempSync(join(tmpdir(), 'no-reach-'));
  try {
    await refreshEntries({ home, world: 'eden', gateway, token: 't0k' });
    const unreached = unreachedOf(noReachServed(home, 'eden'));

    // inspect's offers: the window's other form stays; its `open` is gone; the lamp's `open` is untouched
    const names = (id, entry) => offersOf(id, entry, { unreached: unreachedForms(unreached, id) }).map((o) => o.name);
    assert.deepEqual(names(WINDOW, window), ['walk', 'look_out']);
    assert.deepEqual(names(LAMP, lamp), ['walk', 'open']);

    // a bare act word: `open` means the lamp's alone, the one that can be done
    const rows = new Map([[WINDOW, { id: WINDOW, kind: 'eden:window', name: 'window' }], [LAMP, { id: LAMP, kind: 'eden:lamp', name: 'lamp' }]]);
    const kinds = { 'eden:window': window, 'eden:lamp': lamp };
    assert.deepEqual(bareAct('open', { rows, kinds, me: null, ns: 'eden', unreached }).words, [`open:${LAMP}`]);

    // resolve's acts for the window leave the listed form out
    const ready = resolved({ found: [{ id: WINDOW, name: 'window', kind: 'eden:window' }] }, { rows, kinds, kids: () => [], unreached });
    assert.ok(!ready.found[0].acts.some((a) => a.includes(`open:${WINDOW}`)), JSON.stringify(ready.found[0].acts));
    assert.ok(ready.found[0].acts.some((a) => a.includes(`look_out:${WINDOW}`)));

    // an act on it: dropped before it is sent, on a stale copy too, by the world's reason and words
    const words = `open walks to sill of ${WINDOW}: no place a body may stand is within reach of it (for a standard body)`;
    assert.deepEqual(noReachOf(unreached, WINDOW, 'open'), { reason: 'no-place-to-stand', detail: words });
    const candidates = [{ verb: 'eden:open', this: WINDOW, form: 'open' }, { verb: 'eden:open', this: LAMP, form: 'open' }];
    for (const current of [true, false]) {
      const { keep, dropped } = sift(candidates, candidates.map((c) => noReachVerdict(unreached, c)), current);
      assert.deepEqual(keep, [candidates[1]], `copy current: ${current}`);
      assert.deepEqual(dropped, [{ verb: 'eden:open', this: WINDOW, form: 'open', reason: 'no-place-to-stand', detail: words, fix: null }]);
    }
  } finally { server.close(); rmSync(home, { recursive: true, force: true }); }
});

test('a world from before the fact, or another format, lists nothing', () => {
  assert.equal(unreachedOf(null).size, 0);
  assert.equal(unreachedOf({ format: 'souls-no-reach/2', uses: fact.uses }).size, 0);
  assert.equal(noReachVerdict(unreachedOf(null), { verb: 'eden:open', this: WINDOW, form: 'open' }), null);
  assert.equal(noReachVerdict(unreachedOf(fact), { verb: 'walk' }), null, 'a bare verb names no form');
  assert.equal(noReachOf(unreachedOf({ ...fact, uses: [{ ...fact.uses[0], why: 'not-reached' }] }), WINDOW, 'open').detail,
    `open walks to sill of ${WINDOW}: no place within reach of it is joined to the main ground (for a standard body)`);
});
