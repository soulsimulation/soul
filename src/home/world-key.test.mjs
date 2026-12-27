// soulsimulation/soulsimulation#11279: two worlds of one name at two addresses in one home, each under a key of its own.
// Against two stand-in sites, each with a world named `village`.
import '../../test/home.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { creatorIn } from '../creator/pair-wait.mjs';
import { soulsIn } from '../pair/here.mjs';
import { pair, walksServed } from '../pair/pair.mjs';
import { worldPage } from '../shoot/recordings.mjs';
import { worldLabel } from './guide.mjs';
import { readSeat } from './home.mjs';
import { chooseSeat } from './seats.mjs';
import { takenAnswer } from './taken.mjs';
import { keyAt, keyFor } from './world-key.mjs';

const root = mkdtempSync(join(tmpdir(), 'souls-world-key-'));
after(() => rmSync(root, { recursive: true, force: true }));
const config = (home) => JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));

/** A site with one world, `village`, whose accounts are `scope`'s; `walks`: whether its bridge has a floor. */
async function site(scope, { walks = false, history = true } = {}) {
  const asked = new Map();
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const json = (v, status = 200) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(v)); };
      if (req.url === '/v1/pair/request') { const r = JSON.parse(body); asked.set(r.secret_hash, r); return json({ code: 'BCDF-GHJK', link: '/pair', interval: 0.01 }); }
      if (req.url === '/v1/pair/poll') {
        const r = asked.get(createHash('sha256').update(JSON.parse(body).secret).digest('hex')), grant = r.scope === 'creator' ? `creator-${scope}-4` : r.soul ?? `soul-${scope}-${asked.size}`;
        return json({ token: `${grant}.${createHash('sha256').update(`${scope} ${grant}`).digest('hex')}`, grant });
      }
      if (req.url === '/w/village/v1/config') return json({ worldName: 'The Village' });
      if (req.url === '/w/village/v1/bootstrap' && history) return json({ history: `/s/w/village/history/` });
      if (req.url === '/w/village/v2/entries') return json([{ format: 'souls-entry/1', kind: 'eden:bridge', geometry: walks ? { deck: {} } : {} }]);
      return json({}, 404);
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  after(() => { server.closeAllConnections(); server.close(); });
  const at = `http://127.0.0.1:${server.address().port}`;
  return { directory: at, world: 'village', gateway: `${at.replace('http', 'ws')}/w/village/v2/ws`, scope };
}
const enter = (home, { directory, world, gateway }, more = {}) => pair({ home, directory, world, gateway, device: 'test', label: 'test', unit: 1, ...more });

test('two worlds of one name: each seat signs in at its own world, whichever was paired first', async () => {
  const a = await site('ab'.repeat(16), { walks: true }), b = await site('cd'.repeat(16));
  for (const [k, order] of [[a, b], [b, a]].entries()) {
    const home = join(root, `two-${k}`), seats = [];
    for (const at of order) seats.push([at, await enter(home, at, { creator: `creator-${at.scope}-4` })], [at, await enter(home, at, { name: `Wren ${at.scope.slice(0, 2)}` })]);
    assert.deepEqual(Object.keys(config(home).worlds), ['village', 'village-2']);
    for (const [at, { soul, history }] of seats) {
      const seat = readSeat(home, soul);
      assert.equal(seat.gateway, at.gateway);
      assert.equal(seat.slug, 'village');
      assert.equal(seat.world, at === order[0] ? 'village' : 'village-2');
      assert.ok(seat.token.includes(at.scope));
      assert.ok(history.startsWith(at.directory) && seat.history === history);
      assert.deepEqual(walksServed(home, seat.world), at === a ? ['eden:bridge'] : [], 'the kinds each world walks are its own');
    }
    // a seat is found by the world's address, never by its name alone
    for (const at of order) {
      const theirs = seats.filter(([x]) => x === at).map(([, s]) => s.soul), c = theirs.find((id) => id.startsWith('c_')), s = theirs.find((id) => id.startsWith('s_'));
      assert.equal(creatorIn(home, at), c);
      assert.deepEqual(soulsIn(home, at, [{ id: seats[1][1].soul }, { id: seats[3][1].soul }]).map((r) => r.id), [s]);
    }
    const creators = seats.map(([, s]) => s.soul).filter((id) => id.startsWith('c_'));
    assert.equal(chooseSeat(home, creators, { world: 'village-2' }), creators[1]);
    assert.equal(chooseSeat(home, creators, { world: 'village' }), creators[0]);
    // what is said of the second names its address, and its page is the world's own
    const { worlds } = config(home), second = order[1].directory;
    assert.equal(worldLabel('village', worlds.village), 'The Village');
    assert.equal(worldLabel('village-2', worlds['village-2']), `The Village (${second}/w/village)`);
    assert.equal(worldPage('village-2', worlds['village-2']), `${second}/w/village/`);
    assert.match(takenAnswer(home, seats[3][1].soul).try, new RegExp(` pair ${second}/village `));
  }
});

test('a local world back on another port: the same seat paired again renews its address, for everybody in it', async () => {
  const scope = 'ef'.repeat(16), before = await site(scope), now = await site(scope, { history: false }), home = join(root, 'moved');
  const one = await enter(home, before, { name: 'Ann' }), two = await enter(home, before, { name: 'Ben' });
  await enter(home, now, { soul: `soul-${one.soul.slice(2)}` });
  const { worlds } = config(home);
  assert.deepEqual(Object.keys(worlds), ['village']);
  assert.equal(worlds.village.url, now.directory);
  assert.equal(worlds.village.history, undefined, 'the history of the old address is not kept for the new one');
  for (const { soul } of [one, two]) assert.equal(readSeat(home, soul).gateway, now.gateway);
});

test('the key: as it was in every home from before, reused where nobody stands, new only where somebody does', () => {
  const at = (n) => ({ world: 'eden', directory: `https://${n}.example` }), row = (n, more) => ({ url: `https://${n}.example/w/eden`, gateway: `wss://${n}.example/w/eden/v2/ws`, ...more });
  const held = (...keys) => Object.fromEntries(keys.map((k, i) => [`s_${i}`, { [k]: { token: 't' } }]));
  assert.equal(keyFor(undefined, undefined, at('a'), 's_9'), 'eden');
  assert.equal(keyFor({ eden: row('a') }, held('eden'), at('a'), 's_9'), 'eden');
  assert.equal(keyFor({ eden: row('a') }, {}, at('b'), 's_9'), 'eden', 'nobody stands in it');
  assert.equal(keyFor({ eden: row('a') }, held('eden'), at('b'), 's_9'), 'eden-2');
  assert.equal(keyFor({ eden: row('a') }, held('eden'), at('b'), 's_0'), 'eden', 'the same seat: the world moved');
  assert.equal(keyFor({ eden: row('a') }, { 'c_1-in-eden': { eden: { token: 't' } }, s_0: { eden: { token: 't' } } }, at('b'), 'c_1'), 'eden');
  const two = { eden: row('a'), 'eden-2': row('b', { slug: 'eden' }) };
  assert.equal(keyFor(two, held('eden', 'eden-2'), at('b'), 's_9'), 'eden-2');
  assert.equal(keyFor(two, held('eden', 'eden-2'), at('c'), 's_9'), 'eden-3');
  // a world whose own name is the key of another
  assert.equal(keyFor(two, held('eden', 'eden-2'), { world: 'eden-2', directory: 'https://a.example' }, 's_9'), 'eden-2-2');
  assert.equal(keyAt(two, { world: 'eden-2', directory: 'https://b.example' }), null);
});

test('a home from before is read as it is: no name beside the key, nothing written', () => {
  const home = mkdtempSync(join(root, 'old-')), text = JSON.stringify({ worlds: { eden: { url: 'https://a.example', gateway: 'wss://a.example/w/eden/v2/ws', name: 'Eden 2026' } } });
  writeFileSync(join(home, 'config.json'), text);
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [`s_${'ab'.repeat(16)}-1`]: { eden: { token: `soul-${'ab'.repeat(16)}-1.${'0'.repeat(64)}` } } } }), { mode: 0o600 });
  const seat = readSeat(home, `s_${'ab'.repeat(16)}-1`);
  assert.deepEqual([seat.world, seat.slug, seat.gateway], ['eden', 'eden', 'wss://a.example/w/eden/v2/ws']);
  assert.equal(worldLabel('eden', config(home).worlds.eden), 'Eden 2026');
  assert.equal(readFileSync(join(home, 'config.json'), 'utf8'), text);
});
