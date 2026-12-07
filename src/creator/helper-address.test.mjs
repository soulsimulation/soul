// soulsimulation/souls#6342: a god's helper is asked for at the world's own address, as its edits are. A world on the
// public address sits under `/w/<slug>`; a home paired against a local world has no prefix. Both keep what they have.

import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { mintHelper } from './souls-god.mjs';

const SCOPE = 'ab'.repeat(16), CREATOR = `c_${SCOPE}`, TOKEN = `creator-${SCOPE}-1.${'cd'.repeat(32)}`;
let gateway, port, asked = [];

before(async () => {
  // A gateway stand-in: the helper's token for a POST to `/v2/creator-helper` at any prefix, else 404.
  gateway = createServer((req, res) => {
    asked.push({ method: req.method, url: req.url, authorization: req.headers.authorization });
    if (req.method !== 'POST' || !/^(\/w\/[a-z0-9-]+)?\/v2\/creator-helper(\?|$)/.test(req.url)) return res.writeHead(404, { 'content-type': 'application/json' }).end('{"ok":false,"code":"not-found"}');
    const minutes = Number(new URL(req.url, 'http://x').searchParams.get('minutes') ?? 60);
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ helper: `${'ef'.repeat(16)}-2`, token: `creator-${'ef'.repeat(16)}-2.${'01'.repeat(32)}`, expires_in: minutes * 60 }));
  });
  await new Promise((ok) => gateway.listen(0, '127.0.0.1', ok));
  port = gateway.address().port;
});
after(() => gateway.close());

/** A creator's home paired with world `eden` at `gateway` (a `ws` address ending in `/v2/ws`). */
function home(gatewayAt) {
  const at = mkdtempSync(join(tmpdir(), 'souls-helper-'));
  writeFileSync(join(at, 'config.json'), JSON.stringify({ worlds: { eden: { gateway: gatewayAt } } }));
  writeFileSync(join(at, 'credentials.json'), JSON.stringify({ souls: { [CREATOR]: { eden: { token: TOKEN } } } }), { mode: 0o600 });
  return at;
}

for (const [where, prefix] of [['the public address, under /w/<slug>', '/w/eden'], ['a local world, no prefix', '']]) {
  test(`a helper is asked for at the world's own address: ${where}`, async () => {
    const at = home(`ws://127.0.0.1:${port}${prefix}/v2/ws`);
    try {
      asked = [];
      const made = await mintHelper(at, CREATOR, 30, 'yard');
      assert.deepEqual(asked, [{ method: 'POST', url: `${prefix}/v2/creator-helper?minutes=30`, authorization: `Bearer ${TOKEN}` }]);
      assert.equal(made.minutes, 30);
      assert.equal(JSON.parse(readFileSync(join(made.home, 'helper.json'), 'utf8')).claim, 'yard');
      // without --minutes, no query: the gateway's default
      asked = [];
      await mintHelper(at, CREATOR, undefined, 'barn');
      assert.equal(asked[0].url, `${prefix}/v2/creator-helper`);
    } finally { rmSync(at, { recursive: true, force: true }); }
  });
}
