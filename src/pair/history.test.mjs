// souls#6346: pairing writes the world's history from its bootstrap, and says so when the world publishes none.
// No world program starts here (pair.test.mjs's do), so `npm run check` runs it.

import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pair } from './pair.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-6346-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('souls#6346 A1, A2: the history comes from the world\'s bootstrap; with none anywhere the pairing says so', async () => {
  let bootstrap = true;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/pair/request') return res.end(JSON.stringify({ code: 'BCDF-GHJK', link: 'x', interval: 5 }));
      if (req.url === '/v1/pair/poll') return res.end(JSON.stringify({ token: `soul-${'ab'.repeat(16)}-0.${'cd'.repeat(32)}`, grant: `soul-${'ab'.repeat(16)}-0` }));
      if (bootstrap && req.url === '/w/eden/v1/bootstrap') return res.end(JSON.stringify({ world: 'eden', directory: '/', gateway: '/w/eden/v2/ws', history: '/s/w/abc/history' }));
      res.statusCode = 404; res.end('{"refused":"world.new-engine"}'); // no views/world.json, as soul.game on 6 Dec
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const directory = `http://127.0.0.1:${server.address().port}`, gateway = `ws://127.0.0.1:${server.address().port}/w/eden/v2/ws`;
    const args = { directory, world: 'eden', gateway, device: 'd', label: 'l', unit: 1, sleep: async () => {} };
    const home = join(dir, 'h6346', '.souls');
    const out = await pair({ ...args, home });
    assert.equal(out.history, `${directory}/s/w/abc/history/`);
    assert.equal('historyNote' in out, false);
    assert.equal(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds.eden.history, `${directory}/s/w/abc/history/`);

    bootstrap = false;
    const bare = join(dir, 'h6346-none', '.souls');
    const none = await pair({ ...args, home: bare });
    assert.equal(none.history, null);
    assert.match(none.historyNote, /publishes no history/);
    assert.equal('history' in JSON.parse(readFileSync(join(bare, 'config.json'), 'utf8')).worlds.eden, false);
  } finally { server.close(); }
});
