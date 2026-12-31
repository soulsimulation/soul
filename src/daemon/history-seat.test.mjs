// souls#6346 A4: a background process whose seat was read with no history answers `history` once `doctor --fix` (or
// `upgrade`) writes the world's history into config.json, with no restart; with none there, its refusal names the repair.

import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { bind, historyAnswer } from './ops-inspect.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-6346-seat-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('souls#6346 A4: history reads the world\'s history from config.json when the seat has none', async () => {
  const home = join(dir, '.souls'), soul = `s_${'ab'.repeat(16)}-1`;
  mkdirSync(join(home, 'souls', soul), { recursive: true });
  const config = (worlds) => writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds }));
  const asked = [];
  const server = createServer((req, res) => { asked.push(req.url); res.statusCode = 404; res.end(); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  after(() => server.close());
  const seat = { world: 'eden', gateway: 'ws://127.0.0.1:9/w/eden/v2/ws' }; // read at start, before the repair
  bind({ seat, home, soul, ME: 'me-node', copy: { roots: () => '{}', record: () => null }, daemon: { copyVersion: 0 } });

  config({ eden: { gateway: seat.gateway } });
  const refused = await historyAnswer({ soul: 'me' });
  assert.equal(refused.code, 'no-history');
  assert.match(refused.detail, /doctor --fix/);

  config({ eden: { gateway: seat.gateway, history: `http://127.0.0.1:${server.address().port}/s/w/abc/history/` } });
  const answered = await historyAnswer({ soul: 'me' });
  assert.notEqual(answered.code, 'no-history', JSON.stringify(answered));
  assert.deepEqual([(await historyAnswer({})).about, (await historyAnswer({ thing: 'no such' })).code], ['the whole world', 'history-unknown']);
  assert.ok(asked.length && asked.every((u) => u.startsWith('/s/w/abc/history/')), 'the world\'s history was asked, at the address written');
});
