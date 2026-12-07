import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { historyOf, pairAddress, worldOf } from './address.mjs';
import { worldOf as cliWorldOf, pairAddress as cliPairAddress } from '../cli/souls.mjs';

test('the CLI keeps the shared resolver and explicit isolated-loopback contract', async () => {
  assert.equal(cliWorldOf, worldOf);
  assert.equal(cliPairAddress, pairAddress);
  const url = 'http://localhost/local?gateway=' + encodeURIComponent('ws://localhost:45678/v2/ws');
  assert.deepEqual(await pairAddress(url, () => { throw new Error('local route has no bootstrap'); }), {
    directory: 'http://localhost', world: 'local', gateway: 'ws://localhost:45678/v2/ws',
  });
  assert.throws(() => worldOf('https://user:secret@example.invalid/w/eden/'), { code: 'pair-names-a-world' });
  assert.throws(() => worldOf('http://localhost/local?gateway=wss://example.invalid/v2/ws'), { code: 'pair-names-a-world' });
});

// souls#6346: where a world's history is, bootstrap first, advert second, never a throw.

async function site(routes) {
  const server = createServer((req, res) => {
    const body = routes[req.url];
    if (body === undefined) { res.statusCode = 404; return res.end('{"refused":"not-here"}'); }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, close: () => new Promise((ok) => server.close(ok)) };
}

test('historyOf: the bootstrap names it; else the advert; else null; never a scheme but http(s)', async () => {
  const live = await site({ '/w/eden/v1/bootstrap': { world: 'eden', directory: '/', gateway: '/w/eden/v2/ws', history: '/s/w/abc/history' } });
  try {
    const gateway = `${live.origin.replace(/^http/, 'ws')}/w/eden/v2/ws`;
    assert.equal(await historyOf({ gateway, directory: live.origin, world: 'eden' }), `${live.origin}/s/w/abc/history/`);
  } finally { await live.close(); }

  const served = await site({ '/w/local/views/world.json': { history: 'history/' } });
  try {
    const gateway = `${served.origin.replace(/^http/, 'ws')}/v2/ws`; // an explicit local gateway: no bootstrap beside it
    assert.equal(await historyOf({ gateway, directory: served.origin, world: 'local' }), `${served.origin}/w/local/history/`);
    assert.equal(await historyOf({ gateway, directory: served.origin, world: 'other' }), null);
  } finally { await served.close(); }

  const odd = await site({ '/w/eden/v1/bootstrap': { world: 'eden', history: 'file:///etc/' }, '/w/eden/views/world.json': { history: 'ftp://x/' } });
  try {
    assert.equal(await historyOf({ gateway: `${odd.origin.replace(/^http/, 'ws')}/w/eden/v2/ws`, directory: odd.origin, world: 'eden' }), null);
  } finally { await odd.close(); }

  assert.equal(await historyOf({ gateway: 'not a url' }), null);
  assert.equal(await historyOf({ gateway: 'ws://127.0.0.1:1/v2/ws', directory: 'http://127.0.0.1:1', world: 'w' }), null);
});
