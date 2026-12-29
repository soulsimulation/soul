// What `upgrade` says when no Soul has to be brought over: a home with Souls reads that they are here (it used to say
// that none "is left in this home"), a home with none that none is paired, and a refused one is told apart from the rest.
// No request is made and nothing is started, so `npm run check` runs it.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { main } from './upgrade.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-none-asked-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const NOW = Date.parse('2026-12-28T18:00:00Z'), HOUR = 3600_000;
const id = (n) => `s_${String(n).repeat(32)}-1`, token = (n) => `soul-${String(n).repeat(32)}-1.${'cd'.repeat(32)}`;

/** A home with `n` paired Souls, one its owner retired, and `former` Souls of the earlier client, refused an hour ago. */
let homes = 0;
async function said({ n = 0, retired = false, former = 0 } = {}) {
  const home = join(dir, `h${++homes}`, '.souls');
  mkdirSync(join(home, 'upgrade'), { recursive: true });
  const souls = {}, creds = {}, refused = {}, url = 'https://world.invalid/w/eden/';
  for (let i = 1; i <= n; i++) { souls[id(i)] = { name: `Soul ${i}`, world: 'eden', state: 'active' }; creds[id(i)] = { eden: { token: token(i) } }; }
  if (retired) { souls[id(9)] = { name: 'Gone', world: 'eden', retiredAt: '2026-12-01T00:00:00Z' }; creds[id(9)] = { eden: { token: token(9) } }; }
  for (let i = 1; i <= former; i++) { souls[`s_old${i}`] = { name: `Old ${i}`, world: 'eden', state: 'active' }; creds[`s_old${i}`] = { eden: { token: `sim_${i}` } }; refused[`s_old${i}`] = { code: 'declined', at: NOW - HOUR }; }
  writeFileSync(join(home, 'config.json'), JSON.stringify({ version: 1, worlds: { eden: { url, worldId: 'eden', history: `${url}history/` } }, souls }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ version: 1, souls: creds }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  writeFileSync(join(home, 'upgrade', 'refused.json'), JSON.stringify(refused));
  const was = ['config.json', 'credentials.json'].map((f) => readFileSync(join(home, f), 'utf8'));
  const answer = await main([], { cwd: dir, env: { SOULS_HOME: home, HOME: TEST_HOME }, now: () => NOW });
  assert.deepEqual(['config.json', 'credentials.json'].map((f) => readFileSync(join(home, f), 'utf8')), was, 'the home is as it was');
  assert.equal(answer.ok, true); assert.equal(answer.upgraded, false);
  assert.doesNotMatch(answer.note, /is left|today's client/i);
  return answer;
}

test('a home whose Souls all run on this client reads that they are here, with their number, and that nothing is to do', async () => {
  assert.equal((await said({ n: 6, retired: true })).note, 'Your 6 Souls are here. None of them has to be brought over from the earlier client, so there is nothing to do for them.');
  assert.equal((await said({ n: 1 })).note, 'Your Soul is here. It does not have to be brought over from the earlier client, so there is nothing to do for it.');
});

test('a home with no Soul reads that none is paired, and what pairs one', async () => {
  assert.equal((await said()).note, 'No Soul is paired in this home, so there was none to bring over from the earlier client. To pair one, run `pair`.');
});

test('a Soul whose crossing was refused under a day ago is told apart from those that are here', async () => {
  const one = await said({ n: 4, former: 1 });
  assert.deepEqual(one.souls.map((s) => [s.formerly, s.refused]), [['s_old1', 'declined']]);
  assert.equal(one.note, 'One Soul of this home still belongs to the earlier client: bringing it over was refused less than a day ago, so it was not asked for again now. `upgrade` asks again a day after a refusal; the list `souls` in this answer says why. Your other 4 Souls are here and need nothing.');
  const two = await said({ former: 2 });
  assert.equal(two.souls.length, 2);
  assert.equal(two.note, '2 Souls of this home still belong to the earlier client: bringing them over was refused less than a day ago, so they were not asked for again now. `upgrade` asks again a day after a refusal; the list `souls` in this answer says why.');
});
