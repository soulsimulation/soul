// souls#6346 A3: `upgrade` fills the history of a world in use whose settings name none, as the world's bootstrap names
// it, and never fails for it. No world program starts here, so `npm run check` runs it.

import { strict as assert } from 'node:assert';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { main } from './upgrade.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-6346-upgrade-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('souls#6346 A3: upgrade writes the history the world names; a world that names none is left as it is', async () => {
  let names = true;
  const server = createServer((req, res) => {
    if (names && req.url === '/w/eden/v1/bootstrap') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ world: 'eden', history: '/s/w/abc/history' })); }
    res.statusCode = 404; res.end();
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`, soul = `s_${'ab'.repeat(16)}-1`;
  const homeOf = (name) => {
    const home = join(dir, name, '.souls');
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { eden: { url: origin, gateway: `${origin.replace(/^http/, 'ws')}/w/eden/v2/ws` } }, souls: { [soul]: { id: soul, world: 'eden' } } }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { eden: { token: `soul-${'ab'.repeat(16)}-1.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
    chmodSync(join(home, 'credentials.json'), 0o600);
    return home;
  };

  const home = homeOf('named');
  const out = await main([], { cwd: dir, env: { SOULS_HOME: home } });
  assert.equal(out.ok, true);
  assert.deepEqual(out.history, [{ world: 'eden', history: `${origin}/s/w/abc/history/` }]);
  assert.equal(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds.eden.history, `${origin}/s/w/abc/history/`);

  names = false;
  const bare = homeOf('bare'), was = readFileSync(join(bare, 'config.json'));
  const quiet = await main([], { cwd: dir, env: { SOULS_HOME: bare } });
  assert.equal(quiet.ok, true);
  assert.equal('history' in quiet, false);
  assert.deepEqual(readFileSync(join(bare, 'config.json')), was);
});
