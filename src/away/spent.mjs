// What Away's turns cost, for each Soul and day (soulsimulation/soulsimulation#11829), from the job's own log (`log.jsonl`): the
// tokens the owner's agent app reported at a turn's end, and the dollars where it gave them (`tokensOf` in ./runner.mjs). A turn
// that served several Souls is shared evenly among them. A day is this computer's own. Read on this machine only; what is no
// longer in the log is not counted, and a turn whose app reported nothing is counted as such, never as free.

/** The day of `at` (ms) on this computer's own calendar, `YYYY-MM-DD`. */
export function dayOf(at) {
  const d = new Date(at), two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Each ended turn of `rows` once: `{id, at, souls, tokens, costUsd}`; `tokens` null where the app reported none. */
export function endedTurns(rows) {
  const turns = new Map();
  for (const r of rows) {
    if (!r?.turnId || !r.soul) continue;
    const t = turns.get(r.turnId) ?? { id: r.turnId, at: null, souls: new Set(), tokens: null, costUsd: null }, at = Date.parse(r.at);
    t.souls.add(r.soul);
    if ('tokens' in r && t.at === null && Number.isFinite(at)) {
      t.at = at;
      if (Number.isFinite(r.tokens?.total)) t.tokens = r.tokens.total;
      if (Number.isFinite(r.tokens?.costUsd)) t.costUsd = r.tokens.costUsd;
    }
    turns.set(r.turnId, t);
  }
  return [...turns.values()].filter((t) => t.at !== null).map((t) => ({ ...t, souls: [...t.souls] }));
}

/** `{souls: Map<id, days>, home: days}`, `days` newest first, each `{day, turns, tokens, costUsd, unreported, unpriced}`: `costUsd` is
 *  null where no turn of that day had a price, and `unpriced` counts those that had none. */
export function spentOf(rows) {
  const souls = new Map(), home = new Map();
  const add = (days, t, part) => {
    const day = dayOf(t.at), d = days.get(day) ?? { day, turns: 0, tokens: 0, costUsd: null, unreported: 0, unpriced: 0 };
    d.turns++;
    if (t.tokens === null) d.unreported++; else d.tokens += t.tokens / part;
    if (t.costUsd === null) d.unpriced++; else d.costUsd = (d.costUsd ?? 0) + t.costUsd / part;
    days.set(day, d);
  };
  for (const t of endedTurns(rows)) {
    add(home, t, 1);
    for (const s of t.souls) { if (!souls.has(s)) souls.set(s, new Map()); add(souls.get(s), t, t.souls.length); }
  }
  const list = (days) => [...days.values()].sort((a, b) => b.day.localeCompare(a.day))
    .map((d) => ({ ...d, tokens: Math.round(d.tokens), costUsd: d.costUsd === null ? null : Math.round(d.costUsd * 10_000) / 10_000 }));
  return { souls: new Map([...souls].map(([s, days]) => [s, list(days)])), home: list(home) };
}
