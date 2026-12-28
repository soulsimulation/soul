// An act that anyone may do and whose record says nothing of being near is done from anywhere: the world asks only what
// the record needs. A bell written so is rung from the other end of the world. That is allowed (a calendar's entry may
// mean it), so a definition is taken as it is and its answer says which acts these are, and what to add.

/** Steps the world does only at the thing: it walks there, a hand is on it or a body in it (`out-of-reach` from farther). */
const AT_IT = ['walk_to', 'take', 'put', 'sit', 'rise'];
/** The acts of a record (`souls-entry/1`) that a Soul may do from anywhere: by anyone, with no step the world does only at
 *  the thing (`AT_IT`, or a move at a point of it, which the world measures the arm's reach or the sight to), nothing
 *  within reach asked, and no need that has the Soul at it already (it holds the thing, or is linked to it). */
export function fromAnywhere(record) {
  const near = (f) => [f.steps].flat().some((s) => AT_IT.includes(s?.step) || (s?.step === 'move' && s.at !== undefined))
    || [f.needs].flat().some((n) => ['within_reach', 'held_by_actor'].includes(n?.need) || (n?.need === 'linked' && n.end === 'actor'));
  return Object.entries(record?.forms ?? {}).filter(([, f]) => f?.who === 'anyone' && (f.starts ?? 'act') === 'act' && !near(f)).map(([name]) => name);
}

/** What the answer to an edit or a check says of the acts its definitions leave open from anywhere; {} for none. */
export function fromAnywhereNote(req, answer = {}) {
  const recordOf = (o) => { try { return typeof o.entry === 'string' ? JSON.parse(o.entry) : o.entry; } catch { return null; } };
  const open = (req?.ops ?? []).filter((o) => o?.op === 'define').map(recordOf).map((r) => [r?.kind, fromAnywhere(r)]).filter(([, forms]) => forms.length);
  if (!open.length) return {};
  const said = `${open.map(([kind, forms]) => `${forms.join(', ')} of ${kind}`).join('; ')}: done from anywhere, however far. To have a Soul come to it, give the thing a point to stand at and the act the step walk_to that point: help acts`;
  return { from_anywhere: Object.fromEntries(open), warning: [answer.warning, said].filter(Boolean).join('. ') };
}
