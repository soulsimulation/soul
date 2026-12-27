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
import { soulHere } from '../cli/souls.mjs';
import { creatorIn } from '../creator/pair-wait.mjs';
import { soulsIn } from '../pair/here.mjs';
import { standing } from '../pair/address.mjs';
import { pair, walksServed } from '../pair/pair.mjs';
import { worldPage } from '../shoot/recordings.mjs';
import { worldLabel } from './guide.mjs';
import { readSeat } from './home.mjs';
import { chooseSeat } from './seats.mjs';
import { noteTaken, takenAnswer, takenFrom } from './taken.mjs';
import { keyAt, keyFor, tokensWith } from './world-key.mjs';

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
  const close = () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
  return { close, directory: at, world: 'village', gateway: `${at.replace('http', 'ws')}/w/village/v2/ws`, scope };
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

test('a Soul of the first world paired again in the second: it signs in there, and nobody else moves', async () => {
  const a = await site('12'.repeat(16)), b = await site('34'.repeat(16)), home = join(root, 'over');
  const ann = await enter(home, a, { name: 'Ann' }), ben = await enter(home, b, { name: 'Ben' }), cay = await enter(home, a, { name: 'Cay' });
  await enter(home, b, { soul: `soul-${ann.soul.slice(2)}` });
  const seat = readSeat(home, ann.soul), token = createHash('sha256').update(`${b.scope} soul-${ann.soul.slice(2)}`).digest('hex');
  assert.deepEqual([seat.world, seat.gateway, seat.token.split('.')[1]], ['village-2', b.gateway, token]);
  assert.equal(config(home).souls[ann.soul].world, 'village-2');
  assert.equal(readSeat(home, ben.soul).gateway, b.gateway);
  assert.equal(readSeat(home, cay.soul).gateway, a.gateway);
});

test('a home whose first world an earlier client wrote over: the refused Soul paired at its own world\'s address, and all is right', async () => {
  const a = await site('56'.repeat(16)), b = await site('78'.repeat(16)), home = join(root, 'overwritten'), ben = `s_${b.scope}-7`;
  const ann = await enter(home, a, { name: 'Ann' }), c = config(home), creds = JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8'));
  // as 0.6.39 and 0.6.40 leave it: Ben of the second world beside Ann under the one key, the second address in its row
  const worlds = { village: { url: b.directory, gateway: b.gateway } }, old = { village: { token: `soul-${ben.slice(2)}.${'0'.repeat(64)}` } };
  writeFileSync(join(home, 'config.json'), JSON.stringify({ ...c, worlds, souls: { ...c.souls, [ben]: { id: ben, world: 'village', name: 'Ben' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ ...creds, souls: { ...creds.souls, [ben]: old } }), { mode: 0o600 });
  await assert.rejects(soulHere(home, a, 'Ann'), { code: 'name-here' }, 'a Soul the world has not refused lives where it is');
  noteTaken(home, ann.soul);
  assert.deepEqual(await soulHere(home, a, 'ann'), { soul: ann.soul, name: 'Ann' });
  await assert.rejects(soulHere(home, { world: 'mars', directory: a.directory }, 'Ann'), { code: 'name-here' }, 'nor in a world of another name');
  await enter(home, a, { soul: `soul-${ann.soul.slice(2)}` });
  assert.equal(takenFrom(home, ann.soul), null);
  assert.deepEqual([ann.soul, ben].map((id) => readSeat(home, id).gateway), [a.gateway, b.gateway], 'nobody else moves');
  assert.deepEqual(Object.entries(config(home).worlds).map(([k, w]) => [k, w.url]), [['village', b.directory], ['village-2', a.directory]]);
  assert.deepEqual([ann.soul, ben].map((id) => config(home).souls[id].world), ['village-2', 'village']);
});

test('a refusal is held for the address that gave it alone', async () => {
  const a = await site('9a'.repeat(16)), home = join(root, 'refused'), { soul } = await enter(home, a, { name: 'Ann' }), c = config(home);
  noteTaken(home, soul);
  assert.ok(takenFrom(home, soul));
  const at = (gateway) => writeFileSync(join(home, 'config.json'), JSON.stringify({ ...c, worlds: { village: { ...c.worlds.village, gateway } } }));
  at('ws://127.0.0.1:9/w/village/v2/ws');
  assert.equal(takenFrom(home, soul), null, 'the world is asked, not the note');
  noteTaken(home, soul, a.gateway); // a client still running at the address from before is refused there
  assert.equal(takenFrom(home, soul), null);
  at(a.gateway);
  assert.ok(takenFrom(home, soul));
});

test('a site whose old domain only sends on to the new one has moved: its address is renewed for everybody in it', async () => {
  const worlds = { village: { url: 'https://old.example', gateway: 'wss://old.example/w/village/v2/ws' } }, souls = { a: { village: { token: 't' } }, b: { village: { token: 't' } } }, at = { world: 'village', directory: 'https://new.example' };
  const site = (sends) => async (u, { redirect } = {}) => { if (sends && redirect === 'error') throw new Error('unexpected redirect'); return Response.json({ history: '/s/village/' }); };
  const moved = await standing(worlds, at, { get: site(true) }), stands = await standing(worlds, at, { get: site(false) });
  assert.deepEqual([[...moved], keyFor(worlds, souls, at, 'a', moved)], [[], 'village']);
  assert.deepEqual([[...stands], keyFor(worlds, souls, at, 'a', stands)], [['village'], 'village-2'], 'one that answers itself is another world');
});

test('a local world back on another port: the same seat paired again renews its address, for everybody in it', async () => {
  const scope = 'ef'.repeat(16), before = await site(scope), now = await site(scope, { history: false }), home = join(root, 'moved');
  const one = await enter(home, before, { name: 'Ann' }), two = await enter(home, before, { name: 'Ben' });
  await before.close();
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

test('a login whose row was lost, and a row that says no address, keep the plain name', () => {
  const at = { world: 'eden', directory: 'https://a.example' }, held = { s_0: { eden: { token: 't' } } };
  assert.equal(keyFor({}, held, at, 's_0'), 'eden', 'paired again, as doctor says');
  assert.equal(keyFor({}, held, at, 's_9'), 'eden');
  assert.equal(keyFor({ eden: { gateway: 'wss://a.example/w/eden/v2/ws' } }, held, at, 's_9'), 'eden');
});

test('this computer by any of its names is one site', () => {
  const worlds = { pond: { url: 'http://localhost:7310' } }, held = { s_0: { pond: { token: 't' } } };
  for (const name of ['localhost', '127.0.0.1', '[::1]']) assert.equal(keyFor(worlds, held, { world: 'pond', directory: `http://${name}:7310` }, 's_9'), 'pond');
  assert.equal(keyFor(worlds, held, { world: 'pond', directory: 'http://127.0.0.1:7311' }, 's_9'), 'pond-2');
});

test('a Soul paired in the other world of that name holds that world\'s token alone', () => {
  const worlds = { eden: { url: 'https://a.example' }, 'eden-2': { url: 'https://b.example', slug: 'eden' }, mars: { url: 'https://a.example' } };
  assert.deepEqual(tokensWith(worlds, { eden: { token: 'old' }, mars: { token: 'm' } }, 'eden-2', 'eden', 'new'), { mars: { token: 'm' }, 'eden-2': { token: 'new' } });
  assert.deepEqual(tokensWith(worlds, { 'eden-2': { token: 'old' } }, 'eden', 'eden', 'new'), { eden: { token: 'new' } });
  assert.deepEqual(tokensWith({}, undefined, 'eden', 'eden', 'new'), { eden: { token: 'new' } });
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
