// What a rule's acts name, settled when the rule is added: an errand for later is a promise to go to one thing, so a name
// (`walk:tea house`) is looked up now, with the agent there to choose between two, and the thing's id is what is kept.
// A kind (`sit:bench`, any free one) and a drive's place are looked up when the rule is due, as a plan's step is.
import { actsAsSet } from './acts.mjs';

const namedTarget = (word) => /^[a-z][a-z_-]*:[^:]+$/i.test(word)
  && !/^[^:]+:[0-9a-f]{32}-\d+$/.test(word)
  && !/^walk:-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(word)
  && !/^(?:life|carrier|drive):/.test(word);

/**
 * `does` (a rule's `act <act> ...`) with each name as its thing's id: `{does, summary?: {resolved}}`, or `{error}`, the
 * refusal of a name nothing or several things go by, nothing kept. `resolve(words)` asks the Soul's client (`bind-acts`).
 */
export async function bindScheduled(does, resolve) {
  if (!/^act\s/.test(does ?? '')) return { does };
  const acts = does.trim().split(/\s+/).slice(1);
  if (!acts.some(namedTarget)) return { does };
  // a name of several words reads as several acts until it is looked up: the rule's own check follows, on the ids
  try { actsAsSet(acts); } catch (e) { if (e.code !== 'act-fallback-not-alike') throw e; }
  const answer = await resolve(acts);
  if (!answer.ok) return { error: { ...answer, saved: false } };
  if (!answer.resolved?.length) return { does };
  return { does: `act ${answer.acts.join(' ')}`, summary: { resolved: answer.resolved } };
}
