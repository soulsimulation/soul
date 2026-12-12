// A ranked list's own arguments, as the world receives them (#5919). An act goes as one intent: its verbs and targets
// in order, and one set of parameters, the first kept act's. A walk's gait (parameter 2) is the pace of the whole list.

const WALK = /:walk$/;

/**
 * The gait of a ranked list, from whichever walk names it (`act <a> <b> <c> gait=run` runs to each), taken out of
 * that walk's arguments. Refused by name, before anything is sent: two walks naming different gaits
 * (`act-gait-twice`), and any other argument on a kept fallback, which only the first kept act's parameters could
 * carry and the world would never see (`act-args-not-first`). `candidates` is the parsed list; `keep` the acts left
 * to send after the local check, the same objects in order.
 */
export function rankedArgs(candidates, keep) {
  const walks = candidates.filter((c) => WALK.test(c.verb ?? '') && c.args?.gait !== undefined);
  const gaits = [...new Set(walks.map((c) => String(c.args.gait)))];
  if (gaits.length > 1) {
    return { code: 'act-gait-twice', detail: `one gait for the whole walk list, given once (act <a> <b> gait=${gaits[0]}), not ${gaits.join(' and ')}` };
  }
  for (const c of walks) { const { gait: _, ...rest } = c.args; c.args = rest; }
  const late = keep.slice(1).find((c) => c.args && Object.keys(c.args).length);
  if (late) {
    const given = Object.entries(late.args).map(([k, v]) => `${k}=${shown(v)}`).join(' ');
    return { code: 'act-args-not-first', detail: `only the first act's arguments reach the world: ${given} on ${late.form ?? late.verb}${late.this ? `:${late.this}` : ''}, a fallback, would be dropped. Give them on the first act, or send that act in its own call` };
  }
  return { gait: gaits[0] };
}

/** The move form of verb `v` (`walk`, `sit`, `lie` or `rise`, in any namespace but `souls`), as the world's move check
 *  reads it (replica `move_check::form`), or null when it is no move. */
export const moveFormOf = (v) => /^(?!souls:)[^:]+:(walk|sit|lie|rise)$/.exec(String(v ?? ''))?.[1] ?? null;

/**
 * souls#7920: a ranked list whose first act is a move takes only moves of that form as its fallbacks (the world's
 * `move.fallback-not-alike`). Such a list given with another act after the move (`act walk:<floor> dance`) is meant as
 * steps, not fallbacks: refused here by name before anything is sent, saying how to send steps. Null when it is alike.
 */
export function unlikeFallbacks(candidates) {
  const form = moveFormOf(candidates[0]?.verb);
  const other = form ? candidates.slice(1).find((c) => moveFormOf(c.verb) !== form) : null;
  if (!other) return null;
  const said = (c) => `${c.form ?? String(c.verb).replace(/^.*:/, '')}${c.point ? `:${c.point.map((v) => v / 1e6).join(',')}` : c.this && !c.form ? `:${c.this}` : ''}`;
  return { code: 'act-fallback-not-alike', detail: `the acts after the first are its fallbacks, other ${form}s tried in order if the first cannot be done, never next steps: ${said(other)} is not a ${form}. To do one thing and then another, send one call per act (act ${said(candidates[0])}, then act ${said(other)}). To take part in an activity, join <id> takes the Soul to its place` };
}

/** What an act's answer says the world received (`params`): its targets in order, the gait, the first act's arguments. */
export function receivedParams(targets, gait, args) {
  const named = Object.entries(args ?? {});
  return {
    targets: String(targets ?? '').split(' ').filter(Boolean),
    ...(gait !== undefined ? { gait: String(gait) } : {}),
    ...(named.length ? { args: Object.fromEntries(named.map(([k, v]) => [k, shown(v)])) } : {}),
  };
}

// A form's words go as `{23: words}` (#3712); said back as the words.
const shown = (v) => (v && typeof v === 'object' && !Array.isArray(v) && 23 in v ? v[23] : v);
