// soulsimulation/soulsimulation#11829: `away on` says what Away costs before anything is installed, and installs with the model the owner agreed to.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { awayCommand } from './away.mjs';
import { priceFirst } from './price.mjs';
import { readState, writeState } from './state.mjs';

const measured = { haiku: { costUsd: 0.02, turns: 40, day: '2026-12-29' } }, budget = { hour: 4, day: 24 };
const row = (turnId, costUsd) => ({ version: 1, soul: 's_a', turnId, event: 'turn-ended', at: '2026-12-29T10:00:00Z', tokens: { total: 1000, ...(costUsd === undefined ? {} : { costUsd }) } });
function setUp(t) {
  const home = mkdtempSync(join(tmpdir(), 'away-price-')), installed = [];
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return { home, installed, o: { home, souls: [], script: 'cli.mjs', env: { PATH: '' }, resolveHarness: () => '/bin/stand-in', install: async () => { installed.push(1); return { platform: 'test', id: 'x' }; } } };
}

test('the price: a small model, what a turn costs with it, and what a day of such turns costs at the owner\'s own budget', () => {
  const a = priceFirst({ harness: 'claude', budget, measured });
  assert.deepEqual([a.ok, a.code, a.installed, a.propose.model], [false, 'away-price-first', false, 'haiku']);
  assert.deepEqual(a.price, { perTurnUsd: 0.02, aDayUsd: 0.48, turnsADay: 24, turns: 40, measured: '2026-12-29', dearerOver: { tokens: 100_000, times: 5 } });
  assert.match(a.say, /Nothing is installed yet.*one turn costs about 2 cents: about 48 cents a day at 24 turns like it, .*not the most it can be: in a long turn every request with over 100,000 tokens costs 5 times as much\. `away cost/);
  assert.doesNotMatch(a.say, /at most/, 'no ceiling is promised: a long turn is dearer');
  const dear = priceFirst({ harness: 'claude', budget, measured: { haiku: { ...measured.haiku, mostUsd: 0.03 } } });
  assert.equal(dear.price.aDayUsd, 0.72);
  assert.match(dear.say, /about 2 cents, the dearest measured 3 cents: about 72 cents a day at 24 turns like that/);
  assert.match(a.then, /after the owner's yes: `away on --harness claude --model haiku`/i);
  assert.equal(priceFirst({ harness: 'claude', budget: { hour: 1, day: 2 }, measured }).price.aDayUsd, 0.04);
});

test('a larger model is priced too, and it is said that words of others start turns and how to stop that', () => {
  const a = priceFirst({ harness: 'claude', budget, measured: { ...measured, sonnet: { costUsd: 0.2, mostUsd: 0.33, turns: 6, day: '2026-12-29' } } });
  assert.match(a.say, /With sonnet such turns cost about 20 cents, the dearest measured 33 cents: about \$7\.92 a day at 24 turns like that; with opus twice as much/);
  assert.match(a.say, /somebody says to your Soul start such a turn too, .*`away answers off`/);
});

test('what this home\'s own turns cost is said beside it, and nothing is made up where nothing is known', () => {
  const own = priceFirst({ harness: 'claude', budget, measured, rows: [row('a', 0.1), row('b', 0.3), row('c')] });
  assert.deepEqual(own.untilNow, { perTurnUsd: 0.2, turns: 2 });
  assert.match(own.say, /Until now a turn in this home cost about 20 cents/);
  const none = priceFirst({ harness: 'codex', budget, measured });
  assert.deepEqual([none.price, none.propose.model, none.untilNow], [null, null, undefined]);
  assert.match(none.say, /not measured yet/);
  assert.doesNotMatch(none.say, /\$|cents/);
});

test('away on: no job before a model is chosen; the chosen one is kept, and it is not asked twice', async (t) => {
  const { home, installed, o } = setUp(t);
  const first = await awayCommand(['on', '--harness', 'claude'], o);
  assert.deepEqual([first.code, installed.length, readState(home).enabled === true], ['away-price-first', 0, false]);
  assert.equal((await awayCommand(['on', '--harness', 'claude', '--model', '-rm'], o)).code, 'away-model-usage');
  const on = await awayCommand(['on', '--harness', 'claude', '--model', 'haiku'], o);
  assert.deepEqual([on.ok, on.model, installed.length, readState(home).models], [true, 'haiku', 1, { claude: 'haiku' }]);
  assert.equal((await awayCommand(['on', '--harness', 'claude'], o)).model, 'haiku', 'chosen once');
  const usual = await awayCommand(['on', '--harness', 'claude', '--model', 'default'], o);
  assert.deepEqual([usual.model, readState(home).models, readState(home).usualModel], ['default', {}, ['claude']]);
  assert.equal((await awayCommand(['on', '--harness', 'claude'], o)).ok, true, 'the usual one is a choice too');
});

test('a home where Away was on before there was a price mends its job with away on, as it is told to', async (t) => {
  const { home, installed, o } = setUp(t);
  writeState(home, { ...readState(home), enabled: true, enabledAt: 1, harness: 'claude', command: '/bin/stand-in' });
  assert.deepEqual([(await awayCommand(['on', '--harness', 'claude'], o)).ok, installed.length], [true, 1]);
});
