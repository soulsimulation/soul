// The creator's own edits the world still keeps for undo (soulsimulation/soulsimulation#8862), as the kit's `wireKept`
// reads them: `{first, at, state: made|undone|redone, turned?, by, turned_by?, things: [{did, id, kind, in?, in_kind?,
// closed?}], more?}`, newest first; `by` made it and `turned_by` last undid or redid it, a creator before this one perhaps. The public history says nothing of what is in a closed container, so `history` puts these in
// its place, and an undo and a redo say what they took back or brought back. Told to the world's creator alone.
import { isOperator } from '../account/operator-id.mjs';
import { NAME_SHOWN, nameSaid } from '../soul/clean.mjs';

/** Said with a creator's `history`, so a gap has its reason. */
export const CLOSED_NOTE = 'edits in closed containers: told to you alone, while undoable, none after a world restart';

const short = (kind) => String(kind).replace(/@.*$/, '').replace(/^.*:/, '').replace(/[_-]/g, ' ');
const nameIn = (rows) => (id, kind) => nameSaid(rows.get(id)?.name, short(kind), NAME_SHOWN);

/** Last words of kinds' names whose plural follows no rule of `pluralWord`. */
const PLURALS = new Map(Object.entries({ person: 'people', child: 'children', foot: 'feet', goose: 'geese', mouse: 'mice', quiz: 'quizzes', gas: 'gases', tomato: 'tomatoes', potato: 'potatoes', sheep: 'sheep', fish: 'fish', koi: 'koi', litter: 'litter', bunting: 'bunting', firewood: 'firewood' }));
const pluralWord = (w) => PLURALS.get(w) ?? (/\d|[^su]s$/.test(w) ? w // a measure, or a name that is many already: stairs, wildflowers
  : /^(snow|wo|fisher)?man$/.test(w) ? w.replace(/an$/, 'en')
  : /^((book)?shelf|half|loaf|leaf|calf|wolf)$/.test(w) ? w.replace(/f$/, 'ves')
  : /knife$/.test(w) ? w.replace(/fe$/, 'ves')
  : /[^aeiou]y$/.test(w) ? w.replace(/y$/, 'ies')
  : /(s|x|z|ch|sh)$/.test(w) ? `${w}es` : `${w}s`);
/** `n` things of a kind by its short name: `12 chairs`, `2 cups of coffee`, `chair`. */
export function countOf(n, name) {
  if (n === 1) return name;
  const [, one, of] = /^(\S+)( of .*)$/.exec(name) ?? [null, name, ''];
  return `${n} ${one.replace(/\S+$/, pluralWord)}${of}`;
}

/** What an edit did, its things by name: `placed coffee mug in chest; moved bench`. One that is gone goes by its kind. Those
 *  of one kind in one place are counted when they have no names, and always when there are more than three: `placed 16 pines;
 *  changed 2 benches`. The world names the first eight things of an edit and counts the others, whose kinds it does not say,
 *  so those stay a count: `changed 8 chairs and 4 more things`. */
export function keptWords(e, rows = new Map()) {
  const name = nameIn(rows), where = (t) => (t.did === 'changed' || !t.in || /:ground(@|$)/.test(t.in_kind ?? '') ? '' : ` ${t.did === 'removed' ? 'from' : t.did === 'moved' ? 'to' : 'in'} ${name(t.in, t.in_kind)}`);
  const many = e.things.length > 3, by = new Map();
  for (const t of e.things) { const k = JSON.stringify([t.did, t.kind, t.in ?? null, !many && rows.get(t.id)?.name ? t.id : null]); by.set(k, (by.get(k) ?? new Map()).set(t.id, t)); }
  const all = [...by.values()].map((g) => { const [t] = g.values(); return { words: `${t.did} ${g.size === 1 ? name(t.id, t.kind) : countOf(g.size, short(t.kind))}${where(t)}`, n: g.size }; });
  if (many) all.sort((a, b) => b.n - a.n);
  const rest = all.slice(3).reduce((s, g) => s + g.n, 0) + (e.more ?? 0);
  return `${all.slice(0, 3).map((g) => g.words).join('; ')}${rest > 0 ? ` and ${rest} more thing${rest === 1 ? '' : 's'}` : ''}` || 'edited';
}

/** How long before `now` (µs of world time, as an edit's `at`): `4 min ago`. */
const agoOf = (at, now) => { const m = Math.floor((now - at) / 60e6); return !(m >= 1) ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} days ago`; };
/** The most things a told edit names by id, for a creator to look at before it is taken back. */
const IDS_MOST = 3;
/** An edit as `undo --list` tells it: its number (`undo --edit <n>`), what it did and when, its build's step, and ids of its
 *  things; `yours` when this client sent it. An undone one is told with when it was undone, and its number is for `redo --edit`. */
export const toldEdit = (e, rows, now, yours = false) => ({
  edit: e.first, ...(yours ? { yours: true } : isOperator(e.by) ? { by: 'an operator of the site' } : {}), did: keptWords(e, rows), when: agoOf(e.at, now), ...(e.state === 'made' ? {} : { [e.state]: agoOf(e.turned, now) }), ...(e.build === undefined ? {} : { build: e.build, step: e.step }),
  things: [...new Set(e.things.map((t) => t.id))].slice(0, IDS_MOST),
});

/** The log entries a receipt's frame lists (its field 5); a world before this lists none for an undo or a redo. */
export const entriesOf = (frame) => { const e = frame.get(2)?.get?.(5); return Array.isArray(e) ? e.map(Number) : []; };

/** What the undo (or redo) whose receipt lists `entries` turned: the edit whose last write is among them, or null when
 *  that is not known. Never one guessed by its time: the creator's page may have turned others since. */
export const turnedBy = (edits, op, entries) =>
  edits.find((e) => e.state === (op === 'undo' ? 'undone' : 'redone') && entries.includes(e.first)) ?? null;

/** The edits of things in a closed container as rows of `history`: one a thing when it was made, one when it was undone
 *  or redone, each by who did it. The rest are in the public history. Two edits of one tick have one time, so rows of one
 *  time come oldest first by the edits' own order (soulsimulation/soulsimulation#8881): as made, then as turned, by number.
 *  An edit undone or redone has the number of that, so as made they go by the world's order: the undone ones were made
 *  after those that stand, and it tells the last of them made last. */
export function ownRows(edits) {
  const rows = (e, more) => e.things.filter((t) => t.closed).map((t) => ({ node: t.id, thing: t.kind, parent: t.in ?? null, parentKind: t.in_kind, by: 2, closed: true, ...more(t) }));
  const undone = edits.filter((e) => e.state === 'undone'), stand = edits.filter((e) => e.state !== 'undone');
  const turned = edits.filter((e) => e.turned !== undefined && e.state !== 'made').sort((a, b) => a.first - b.first);
  return [
    ...[...stand.reverse(), ...undone].flatMap((e) => rows(e, (t) => ({ at: e.at, actor: e.by, actors: [e.by], kind: t.did, did: t.did }))),
    ...turned.flatMap((e) => rows(e, (t) => ({ at: e.turned, actor: e.turned_by, actors: [e.turned_by], kind: e.state, did: `${e.state === 'undone' ? 'undid' : 'redid'}: ${t.did}` }))),
  ];
}

/** Such a row's words after its time and who: `placed coffee mug in chest (closed)`, its thing left out when asked about. */
export function ownLine(f, rows, id) {
  const name = nameIn(rows);
  return [f.did, f.node === id ? null : name(f.node, f.thing), f.parent && f.parent !== id ? `in ${name(f.parent, f.parentKind)}` : null, '(closed)'].filter(Boolean).join(' ');
}
