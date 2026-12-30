// soulsimulation/soulsimulation#11828, #11829: the dashboard's first screen, one card for each Soul: its facts from this home alone,
// and the words a person reads. No world, no model.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { cardsOf, nextOf } from './cards.mjs';
import { cardLines, costShort, costWords, dollars, nextWords, timeWords } from './cards-app.mjs';
import { castView } from './cast.mjs';
import { soulBasics } from './dashboard-data.mjs';
import { soulDays } from './soul-day.mjs';

const A = 's_card-a', B = 's_card-b', C = 's_card-c';
const NOW = new Date(2026, 11, 29, 14, 0).getTime(), H = 3_600_000, iso = (ms) => new Date(ms).toISOString();
const put = (file, v) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v)); };
const lines = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
async function cards(t) {
  const home = mkdtempSync(join(tmpdir(), 'souls-cards-')); t.after(() => rmSync(home, { recursive: true, force: true }));
  put(join(home, 'config.json'), { worlds: { garden: { name: 'The Garden' } } });
  for (const s of [A, B, C]) mkdirSync(join(home, 'souls', s), { recursive: true });
  put(join(home, 'souls', A, 'runtime', 'cast.json'), { place: 'the square', doing: 'sitting on a bench (0123456789abcdef0123456789abcdef-12)', at: NOW - H });
  put(join(home, 'souls', A, 'runtime', 'daemon.json'), { now: { text: 'Watching the ducks' }, next: { items: [{ id: 'm1', kind: 'mail', state: 'waiting' }] } });
  put(join(home, 'souls', A, 'memory', 'schedule.md'), `# Schedule\n\n- s1 · ${iso(NOW + 5 * H)} · act walk:0123456789abcdef0123456789abcdef-4\n- s2 · ${iso(NOW + 2 * H)} · wake Supper with Bo\n`);
  const event = (value) => ({ version: 'eden-memory-folder/1', kind: 'event', value: { world: 'garden', ...value } });
  put(join(home, 'souls', A, 'memory', 'log', 'memory-events.jsonl'), lines([event({ id: 'e1', type: 'told', at: iso(NOW - 2 * H), personIds: ['p_bo'], seen: { p_bo: 'Bo' }, text: 'See you at supper.' })]));
  put(join(home, 'turns.jsonl'), lines([{ at: NOW - 30 * H, souls: [A], mode: 'live', charged: true }, { at: NOW - 3 * H, souls: [A, B], mode: 'away', charged: true, turnId: 't1' }, { at: NOW - H, souls: [A], mode: 'live', charged: true }]));
  put(join(home, 'away', 'log.jsonl'), lines([A, B].map((soul) => ({ version: 1, wakeId: `w-${soul}`, soul, happenedAt: iso(NOW - 3 * H), at: iso(NOW - 3 * H), event: 'completed', reason: 'x', turnId: 't1', outcome: null, tokens: { total: 60_000, costUsd: 0.05 } }))));
  const souls = [{ id: C, name: 'Cy', world: 'garden', state: 'retired', daemon: { up: false } }, { id: A, name: 'Mira', world: 'garden', state: 'paired', daemon: { up: false } }, { id: B, name: 'Bo', world: 'garden', state: 'paired', daemon: { up: false } }];
  const cast = await castView({ home, souls, askSoul: async () => { throw new Error('down'); }, now: NOW });
  return cardsOf(home, { souls, cast, basics: await soulBasics(home, souls, { now: NOW, within: 200 }), days: soulDays(home, souls) }, NOW);
}

test('a card holds the five things: where, doing, last words, next, turns today, and what they cost; a retired Soul comes last', async (t) => {
  const all = await cards(t), [a, b, c] = all;
  assert.deepEqual(all.map((x) => [x.name, x.state]), [['Mira', 'down'], ['Bo', 'down'], ['Cy', 'retired']]);
  assert.deepEqual([a.where, a.doing.body, a.doing.status], [{ name: 'the square', metres: 0 }, 'sitting on a bench', 'Watching the ducks'], 'no id in what a person reads');
  assert.deepEqual([a.said.words, a.said.to], ['See you at supper.', ['Bo']]);
  assert.deepEqual(a.next, { kind: 'set', text: 'Supper with Bo', at: iso(NOW + 2 * H), more: 1 }, 'the nearest first');
  assert.deepEqual([a.turns, b.turns], [{ today: 2, away: 1 }, { today: 1, away: 1 }], 'yesterday\'s is not today\'s');
  assert.deepEqual([a.spent.today.tokens, a.spent.today.costUsd, b.spent.today.costUsd], [30_000, 0.025, 0.025], 'one turn for two, shared');
  assert.deepEqual([a.waiting, a.listened, b.waiting, b.next, b.said], [1, false, 0, null, null]);
  assert.deepEqual(cardLines(c, NOW).length, 1);
  const says = cardLines(a, NOW).map((l) => `${l.label}: ${l.text}${l.quote ? ` "${l.quote}"` : ''}`);
  assert.match(says[0], /^Where: The square, in The Garden\. Last seen there 1:00/);
  assert.equal(says[1], 'Doing: Its client is not running on this computer, so it does nothing by itself. Before: Watching the ducks. Sitting on a bench.');
  assert.match(says[2], /^Last words: To Bo, 12:00\sPM "See you at supper\."$/);
  assert.match(says[3], /^Next: 4:00\sPM: Supper with Bo\. And 1 more\.$/);
  assert.equal(says[4], 'Turns today: 2, 1 while you were away.');
  assert.equal(says[5], 'Cost today: 2.5 cents, for 1 turn while you were away.', 'the money; its tokens are behind "more"');
  assert.match(says[6], /^Waiting: 1 thing waits for it, and no agent is listening\./);
  assert.doesNotMatch(says.join(' '), /[0-9a-f]{8,}-\d|s_card|daemon|wake|intention/, 'no id and no word of ours');
});

test('what comes next: its plan, then the clock, then its world\'s time, then a promise, then its goal, then nothing', () => {
  const set = [{ id: 's1', every: 'day 08:00', acts: ['walk:living room'], status: 'sent' }, { id: 's2', at: iso(NOW - H), wake: 'late', status: 'waiting' }, { id: 's3', at: iso(NOW + H), acts: ['souls_wave'], status: 'cancelled' }];
  const promises = [{ by: 'me', person: 'Bo', what: 'bring bread.', kept: null, closed: null, replaced: null }, { by: 'them', person: 'Bo', what: 'x', kept: null, closed: null, replaced: null }], goals = [{ next: 'learn to bake' }];
  const said = (facts) => nextWords(nextOf(facts, NOW), NOW);
  assert.equal(said({ entries: set, plan: { status: 'running', step: 2, of: 5, on: 'act sit:0123456789abcdef0123456789abcdef-9 stand' }, promises, goals }), 'Step 2 of 5 of its plan: sit. And 1 more.');
  assert.equal(said({ entries: set, plan: { status: 'done', of: 5 }, promises, goals }), 'Every day 08:00 in its world: walk: living room.');
  assert.equal(said({ promises, goals }), 'It promised Bo: bring bread.');
  assert.equal(said({ goals }), 'For its goal: learn to bake.');
  assert.match(said({}), /^Nothing is planned/);
  assert.equal(nextOf({ entries: [{ id: 's4', every: '2h', next: iso(NOW + H), name: 'rounds', plan: ['act wave'], status: 'started', until: iso(NOW - 1) }] }, NOW), null, 'one whose time is over comes no more');
});

test('money and time as a person says them', () => {
  assert.deepEqual([0, 0.004, 0.01, 0.025, 0.0996, 0.42, 0.996, 1.239].map(dollars), ['0 cents', 'under a cent', '1 cent', '2.5 cents', '10 cents', '42 cents', '$1.00', '$1.24']);
  assert.equal(costWords({ turns: 2, tokens: 0, costUsd: null, unreported: 2, unpriced: 2 }), 'what it cost is not known: the agent app reported no tokens');
  assert.equal(costWords({ turns: 3, tokens: 1200, costUsd: null, unreported: 0, unpriced: 3 }), '1,200 tokens, its app gives no price');
  assert.equal(costWords({ turns: 3, tokens: 1200, costUsd: 0.2, unreported: 0, unpriced: 1 }), '1,200 tokens, at least 20 cents');
  assert.match(timeWords(iso(NOW - 24 * H), NOW), /^yesterday, 2:00/);
  assert.match(timeWords(iso(NOW + 24 * H), NOW), /^tomorrow, 2:00/);
  assert.equal(timeWords(null), '');
});

test('a cost on a card is one sentence, and what is not known is said', () => {
  const day = (more) => costShort({ day: '2026-12-29', turns: 3, tokens: 90_000, costUsd: 0.04, unreported: 0, unpriced: 0, ...more });
  assert.equal(day({}), '4 cents, for 3 turns while you were away.');
  assert.equal(day({ unpriced: 1 }), 'At least 4 cents, for 3 turns while you were away.');
  assert.equal(day({ costUsd: 0.001 }), 'Under a cent, for 3 turns while you were away.');
  assert.equal(day({ costUsd: null, unpriced: 3 }), 'Not known: its agent app gave no price for its 3 turns while you were away.');
  assert.equal(day({ turns: 1, costUsd: null, unreported: 1, unpriced: 1 }), 'Not known: its agent app gave no price for its turn while you were away.');
});
