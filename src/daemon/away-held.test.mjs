// soulsimulation/soulsimulation#9897: a row of Away's log cut off by a power cut holds Away under the owner's cost cap.
// The owner hears of it where a chat looks anyway: once in the next `look`, or beside the lines the next `next` hands.
// The real dispatcher and the real daemon, on a made-up home whose world does not exist; no mind and no agent runs.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { DEFAULT_PKG, call, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { dispatch, setMode } from '../away/dispatcher.mjs';
import { settingsCommand } from '../away/settings.mjs';
import { logWake } from '../away/log.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

process.env.HOME = TEST_HOME;
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-9897-'))), started = [];
after(async () => {
  for (const [home, soul] of started) await request(runtimeOf(home, soul).socket, { op: 'stop' }, 30_000).catch(() => {});
  await removeDir(dir);
});
async function heldHome(name) {
  const home = join(dir, name, '.souls'), soul = `s_${name}`, rt = runtimeOf(home, soul);
  mkdirSync(rt.dir, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'https://world.invalid/', gateway: 'wss://world.invalid/v2/ws' } }, souls: { [soul]: { name: 'Wren' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${'6a'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  // A line waits for the next `next`: someone called this Soul.
  writeFileSync(rt.state, JSON.stringify({ next: { n: 1, items: [{ id: 'called-1', kind: 'called', state: 'waiting', at: Date.now(), hands: 0, line: { kind: 'called', name: 'Mara', text: 'Wren?', try: 'look' } }] } }));
  const f = { home, souls: [soul], ask: async () => ({ ok: true, pending: [] }), run: async () => assert.fail('no turn may start') };
  await setMode(f, true); assert.equal((await settingsCommand('cost', ['1000'], f)).ok, true);
  logWake(home, { wakeId: 'w_1', happenedAt: Date.now() }, 'completed', { soul, turnId: 't1', tokens: { total: 900 } });
  const log = join(home, 'away', 'log.jsonl'); truncateSync(log, statSync(log).size - 20);
  assert.equal((await dispatch(f)).reason, 'away-cost-unread');
  started.push([home, soul]);
  return (req) => call(home, soul, req, { pkg: PKG, ms: 20_000 });
}
const SAY = /^Tell your owner: Away starts no turn until \d{4}-.*Z, for owner messages too\. A row of its log was cut off/;

test('the owner is told of the hold in the next look, once', async () => {
  const ask = await heldHome('look');
  const first = await ask({ op: 'look' });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.match(first.away_held, SAY);
  assert.equal('away_held' in await ask({ op: 'look' }), false);
});

test('or beside the lines the next `next` hands', async () => {
  const ask = await heldHome('next'), next = () => ask({ op: 'next', listener: 'l1', start: true, now: true });
  // soulsimulation#10193: a reader whose word never comes has told nobody; the next one is given it
  const unsaid = () => ask({ op: 'next', listener: 'l0', start: true, now: true, confirm: true });
  assert.deepEqual((await unsaid()).lines.map((l) => l.kind), ['called', 'away']);
  assert.deepEqual((await unsaid()).lines.map((l) => l.kind), ['called', 'away']);
  await ask({ op: 'printed', listener: 'l0', lines: [] });
  const { lines } = await next();
  assert.equal(lines[0].kind, 'called', JSON.stringify(lines));
  const told = lines.filter((l) => l.kind === 'away');
  assert.deepEqual(told.map((l) => l.what), ['held']); assert.match(told[0].say, SAY);
  assert.equal('away_held' in await ask({ op: 'look' }), false, 'told already');
});
