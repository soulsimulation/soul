// A question to the world whether it would make an edit (`check: true`, soulsimulation/soulsimulation#8271) can carry no
// words: a world keeps none for what is not made, and refuses such a question whole (`edit.check-has-words`), though the
// edit itself would go through. So they are left out of it: a title, a name or a card moves nothing and takes no spot.

/** Whether a field's value has words in it, as a batch writes them: `{ words: ... }`, alone or within a list. */
const saysWords = (v) => (Array.isArray(v) ? v.some(saysWords) : Boolean(v) && typeof v === 'object' && (v.words !== undefined || Object.values(v).some(saysWords)));

/** What the answer to such a question says of them. */
export const WORDS_UNASKED = 'its words (a title, a name, a card) were not checked: the world judges them when the edit is sent';
/** `batch` (JSON, as the wire takes it) without its words: `batch`; `left`, whether some were left out; `none`, whether
 *  nothing is left to ask; `at(n)`, the row of the batch as it was that row `n` of this one is, for an answer that names
 *  a row. */
export function wordless(batch) {
  const b = JSON.parse(batch), list = Array.isArray(b) ? b : b.ops, same = { batch, left: false, none: false, at: (n) => n };
  if (!list.some((o) => saysWords(o.fields) || saysWords(o.value))) return same;
  const kept = list.flatMap((o, k) => (o.op === 'set' && saysWords(o.value) ? [] : [k]));
  const ops = kept.map((k) => (saysWords(list[k].fields) ? { ...list[k], fields: Object.fromEntries(Object.entries(list[k].fields).filter(([, v]) => !saysWords(v))) } : list[k]));
  const through = b.through?.map((k) => kept.indexOf(k)).filter((k) => k >= 0);
  return { batch: JSON.stringify(Array.isArray(b) ? ops : { ...b, ...(through ? { through } : {}), ops }), left: true, none: !ops.length, at: (n) => kept[n] ?? n };
}
