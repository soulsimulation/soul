// "Why did you stop?", asked by a Soul's owner: `receipt` alone told of the newest thing sent (the `stop` itself, or a wave after it), and the act
// that ended early stood in `pending` as a code. This says which act it was and what ended it, from the receipts the client has.
import { nameSaid } from '../soul/clean.mjs';

const STOPPED = new Set(['act.stopped', 'act.stopped-still-seated']), REPLACED = new Set(['claim-taken', 'left']);
/** `receipts` (a Map, oldest first): the newest act that went on and ended before its end, `{ sequence, act, ended, why }`, or null. `nameOf(id)`: a thing's name. */
export function cutShort(receipts, nameOf, most = 12) {
  const all = [...receipts.values()].slice(-most), of = (r) => String(r.verbs?.[0] ?? ''), went = (r) => r.answers.some((a) => a.answer === 'accepted');
  const said = (r) => { const verb = of(r).split(':').at(-1).replaceAll('_', ' '), name = r.target && nameOf(r.target); return `${verb}${name ? `${verb === 'walk' ? ' to' : ''} ${nameSaid(name)}` : ''}`; };
  const r = all.findLast((x) => went(x) && x.answers.at(-1).answer === 'refused');
  if (!r) return null;
  const end = r.answers.at(-1), stop = all.find((x) => x.replaces === r.sequence && of(x) === 'souls:cancel'), next = all.find((x) => x.sequence > r.sequence && x !== stop && x.verbs?.length && of(x) !== 'souls:cancel' && x.answers.some((a) => a.answer !== 'refused')); // one refused at once took no place
  const taken = REPLACED.has(end.reason); // the world's own end, told in the same moment as a `stop`, is the world's
  const why = STOPPED.has(end.reason) || (taken && stop) ? 'it was told to stop (`stop`)' : taken ? (next ? `the next act took its place: ${said(next)}` : 'a newer act or a leave of its own ended it') : end.detail ?? end.reason ?? 'the world ended it and gave no reason';
  return { sequence: r.sequence, act: said(r), ...(end.at ? { ended: end.at } : {}), why };
}
