// The price of Away, said before the owner agrees (soulsimulation/soulsimulation#11829): `away on` with no model chosen installs
// nothing and answers with a small model to propose and what a turn with it costs, as measured in a test world, and
// what this home's own turns have cost until now where it has had some. Dollars are the agent app's own estimate for a turn; a
// subscription is not billed by them. Nothing is asked of anybody.
import { endedTurns } from './spent.mjs';

/** The model Away proposes for an agent app, small and cheap; null: the client knows none of its models by name. */
export const PROPOSED = { claude: 'haiku', codex: null };
/** What one turn with it cost, measured: `{costUsd, turns, day}`, and the dearest of them (`mostUsd`), which a day is counted with; null: not measured. */
export const MEASURED = { haiku: { costUsd: 0.0092, mostUsd: 0.0134, turns: 6, day: '2026-12-29' }, sonnet: { costUsd: 0.195, mostUsd: 0.331, turns: 6, day: '2026-12-29' } }; // six turns each, of the same five Souls in two test worlds in one night, by the agent app's own estimate
/** Where a model costs more once a request carries more than `tokens` of prompt, cached ones counted: `times` as much, for the whole request
 *  (the maker's price list, 29 Dec 2026). The measured turns stayed below it. */
export const DEARER = { haiku: { tokens: 100_000, times: 5 } };

const cents = (v) => (v < 0.001 ? 'a tenth of a cent' : v < 0.995 ? `${v < 0.1 ? Math.round(v * 1000) / 10 : Math.round(v * 100)} cents` : `$${v.toFixed(2)}`);
const round = (v, k) => Math.round(v * k) / k;

/** What this home's last turns cost each, on the average, or null: none had a price. */
export function costUntilNow(rows) {
  const own = endedTurns(rows).filter((t) => t.costUsd !== null).slice(-50);
  return own.length ? { perTurnUsd: round(own.reduce((n, t) => n + t.costUsd, 0) / own.length, 10_000), turns: own.length } : null;
}

/** What a larger model would cost, from its own measured turns; Opus is twice Sonnet for every kind of token (the maker's price list, 29 Dec 2026). */
const larger = (measured, harness, day) => { const m = harness === 'claude' ? measured.sonnet : null; return m && `With sonnet such turns cost about ${cents(m.costUsd)}, the dearest measured ${cents(m.mostUsd)}: about ${cents(m.mostUsd * day)} a day at ${day} turns like that; with opus twice as much by the price list.`; };

/** The answer of `away on` before a model is chosen: nothing is installed. `budget`: the owner's own (`{hour, day}`); `rows`: Away's log. */
export function priceFirst({ harness, budget, rows = [], measured = MEASURED }) {
  const model = PROPOSED[harness] ?? null, m = model ? measured[model] ?? null : null, until = costUntilNow(rows), day = budget.day, dear = model ? DEARER[model] ?? null : null;
  const price = m && { perTurnUsd: round(m.costUsd, 10_000), aDayUsd: round((m.mostUsd ?? m.costUsd) * day, 100), turnsADay: day, turns: m.turns, measured: m.day, ...(dear ? { dearerOver: dear } : {}) };
  const says = [
    price ? `With ${model} one turn costs about ${cents(m.costUsd)}${m.mostUsd ? `, the dearest measured ${cents(m.mostUsd)}` : ''}: about ${cents((m.mostUsd ?? m.costUsd) * day)} a day at ${day} turns like ${m.mostUsd ? 'that' : 'it'}, and nothing on a day on which nothing waits. ${dear ? `That is not the most it can be: in a long turn every request with over ${dear.tokens.toLocaleString('en-US')} tokens costs ${dear.times} times as much. ` : 'A longer turn costs more. '}\`away cost <tokens a day>\` sets a limit.`
      : `What a turn costs with ${model ?? 'a small model of your agent app'} is not measured yet: the dashboard shows each day's cost, and \`away cost <tokens a day>\` sets a limit.`,
    'Words that somebody says to your Soul start such a turn too, within the same number, and are answered in a few words: `away answers off` leaves them for you, for up to a day; an invitation to an event still starts a turn.',
    larger(measured, harness, day),
    until && `Until now a turn in this home cost about ${cents(until.perTurnUsd)}.`,
    'Dollars are the agent app\'s own estimate; with a subscription a turn counts against its limits instead.', 'The app\'s own usual model can cost many times more.'].filter(Boolean).join(' ');
  return { ok: false, code: 'away-price-first', installed: false, propose: { harness, model }, price, ...(until ? { untilNow: until } : {}),
    say: `Nothing is installed yet. Tell your owner first: Away gives your Souls turns while no chat is open. ${says}`,
    then: `After the owner's yes: \`away on --harness ${harness} --model ${model ?? '<name>'}\`, or \`--model default\` for the app's usual one` };
}
