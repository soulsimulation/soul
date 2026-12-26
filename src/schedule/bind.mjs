// What a rule's acts name, settled when the rule is added: an errand for later is a promise to go to one thing, so a name
// (`walk:tea house`) is looked up now, with the agent there to choose between two, and the thing's id is what is kept.
// A kind (`sit:bench`, any free one) and a drive's place are looked up when the rule is due, as a plan's step is.
import { nameSaid } from '../soul/clean.mjs';
import { actsAsSet } from './acts.mjs';

const namedTarget = (word) => /^[a-z][a-z_-]*:[^:]+$/i.test(word)
  && !/^[^:]+:[0-9a-f]{32}-\d+$/.test(word)
  && !/^walk:-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(word)
  && !/^(?:life|carrier|drive):/.test(word);

/** An act's own argument (`place=bow`); a pace is a walk's. */
const ownArg = (word) => /^(?!gait=)[a-z_]+=/.test(word);

/**
 * The first of `candidates` that names a place its thing has not: a refusal in one sentence with those it has, else
 * null. Only of a thing the rule keeps by its id (`words`, as they are kept): of a kind, any may be chosen when the act
 * is due. Whether the place is free is known only then too. `entryOf(id)`: the thing's kind entry; what the copy does not
 * hold is left to the world. A rule that is kept is never judged again: one whose thing changes is told when it is due.
 */
export function wrongPlace(candidates, words, entryOf, nameOf) {
  for (const { this: id, verb, form: said, args } of candidates) {
    // a sit or a lie is a move, read with no form; with an argument it is its thing's own act (a bench's `sit seat=left`)
    const form = said ?? (args && /:(sit|lie)$/.test(verb ?? '') ? verb.split(':').at(-1) : null);
    const entry = id && form && words.some((w) => String(w).includes(id)) ? entryOf(id) : null, places = Object.keys(entry?.slots ?? {});
    for (const [name, value] of Object.entries(args ?? {})) {
      const t = entry?.forms?.[form]?.takes?.[name];
      if (t?.type !== 'slot' || (t.select && t.select.in !== 'this') || typeof value !== 'string' || /^\d+$/.test(value) || !places.length || places.includes(value)) continue;
      // told: the places this act takes, where its entry says which (a sofa's seats, not its arms); judged by all of the thing's, as the world does
      const own = Array.isArray(t.of) && t.of.length ? t.of : places;
      return { code: 'act-slot-unknown', detail: `${nameSaid(nameOf(id))} has no ${name} "${value}" for ${form}: it has ${own.join(', ')}`, choices: own };
    }
  }
  return null;
}

/**
 * `does` (a rule's `act <act> ...`) with each name as its thing's id: `{does, summary?: {resolved}}`, or `{error}`, the
 * refusal of a name nothing or several things go by, nothing kept. `resolve(words)` asks the Soul's client (`bind-acts`).
 */
export async function bindScheduled(does, resolve) {
  if (!/^act\s/.test(does ?? '')) return { does };
  const acts = does.trim().split(/\s+/).slice(1);
  const named = acts.some(namedTarget);
  if (!named && !acts.some(ownArg)) return { does };
  // a name of several words reads as several acts until it is looked up: the rule's own check follows, on the ids
  try { actsAsSet(acts); } catch (e) { if (e.code !== 'act-fallback-not-alike') throw e; }
  const answer = await (named ? resolve(acts) : Promise.resolve(resolve(acts)).catch(() => ({ ok: false })));
  // with ids alone, only a place that is not there is a reason to keep nothing, and then those that are come with it
  // (`choices`): a client with no copy yet, or without the kind of another thing named, cannot say
  if (!answer.ok) return named || (answer.code === 'act-slot-unknown' && answer.choices?.length) ? { error: { ...answer, saved: false } } : { does };
  if (!answer.resolved?.length) return { does };
  return { does: `act ${answer.acts.join(' ')}`, summary: { resolved: answer.resolved } };
}
