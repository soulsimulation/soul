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
 * A sit or a lie given a form's arguments (a seat) is its thing's form, as the world reads it, not a move.
 */
export function unlikeFallbacks(candidates) {
  const first = candidates[0], form = /^(sit|lie)$/.test(moveFormOf(first?.verb)) && first.args && Object.keys(first.args).length ? null : moveFormOf(first?.verb);
  const other = form ? candidates.slice(1).find((c) => moveFormOf(c.verb) !== form) : null;
  if (!other) return null;
  const said = (c) => `${c.form ?? String(c.verb).replace(/^.*:/, '')}${c.point ? `:${c.point.map((v) => v / 1e6).join(',')}` : c.this && !c.form ? `:${c.this}` : ''}`;
  return { code: 'act-fallback-not-alike', detail: `after a ${form}, the acts are its fallbacks (other ${form}s), not next steps: ${said(other)} is not a ${form}. One call per act: act ${said(first)}, then act ${said(other)}. join <id> takes the Soul to its place in an activity` };
}

/**
 * soulsimulation#8277: a ranked list (`candidates`, two or more) without the alternatives that name no thing where the
 * world needs one: a bare verb of the world's namespace `ns` (`sit sit:<chair>`), which the world reads as a move with
 * no target or a form on no node and refuses the whole list for. `{keep, dropped}`, each dropped one with its reason.
 * One alone is kept: the world gives a bare act its nearest thing (souls#7290). `rise`, an act of the Soul's own body, a
 * point and another system's verb take no thing.
 */
export function dropUnnamed(candidates, ns) {
  if (candidates.length < 2) return { keep: candidates, dropped: [] };
  const unnamed = (c) => !c.this && !c.point && String(c.verb).startsWith(`${ns}:`) && moveFormOf(c.verb) !== 'rise';
  const word = (c) => String(c.verb).slice(ns.length + 1);
  return { keep: candidates.filter((c) => !unnamed(c)),
    dropped: candidates.filter(unnamed).map((c) => ({ verb: c.verb, reason: 'act-names-no-thing', detail: `${word(c)} names no thing: beside other acts it needs one, ${word(c)}:<id>` })) };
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

// A form's words go as `{23: words}` (#3712), a slot of another thing as `{node, slot}`; each is said back as it was given.
const shown = (v) => (!v || typeof v !== 'object' || Array.isArray(v) ? v : 23 in v ? v[23] : typeof v.node === 'string' ? `${v.node}/${v.slot}` : v);

/** What an act was given, as words to send it again with (` seat=<id>/left`), or null when a value is no one plain
 *  word: a letter's text, or signs a command line reads for itself (`$(`, `;`, a quote), since the step is run as it is
 *  offered. A step offered without them would ask for something else: another seat than the one named. */
export function argWords(args) {
  const all = Object.entries(args ?? {}).map(([k, v]) => [k, shown(v)]);
  return all.every(([, v]) => ['string', 'number', 'boolean'].includes(typeof v) && /^[\w@+=:,./-]+$/.test(String(v))) ? all.map(([k, v]) => ` ${k}=${v}`).join('') : null;
}
