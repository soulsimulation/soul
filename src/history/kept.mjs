// The creator's own edits the world still keeps for undo (soulsimulation/soulsimulation#8862), as the kit's `wireKept`
// reads them: `{first, at, state: made|undone|redone, turned?, by, turned_by?, things: [{did, id, kind, in?, in_kind?,
// closed?}], more?}`, newest first; `by` made it and `turned_by` last undid or redid it, a creator before this one perhaps. The public history says nothing of what is in a closed container, so `history` puts these in
// its place, and an undo and a redo say what they took back or brought back. Told to the world's creator alone.
import { NAME_SHOWN, nameSaid } from '../soul/clean.mjs';

/** Said with a creator's `history`, so a gap has its reason. */
export const CLOSED_NOTE = 'edits in closed containers: told to you alone, while undoable, none after a world restart';

const short = (kind) => String(kind).replace(/@.*$/, '').replace(/^.*:/, '').replace(/[_-]/g, ' ');
const nameIn = (rows) => (id, kind) => nameSaid(rows.get(id)?.name, short(kind), NAME_SHOWN);

/** What an edit did, its things by name: `placed coffee mug in chest; moved bench`. One that is gone goes by its kind. */
export function keptWords(e, rows = new Map()) {
  const name = nameIn(rows), all = e.things.map((t) => {
    const where = t.did === 'changed' || !t.in ? '' : ` ${t.did === 'removed' ? 'from' : t.did === 'moved' ? 'to' : 'in'} ${name(t.in, t.in_kind)}`;
    return `${t.did} ${name(t.id, t.kind)}${where}`;
  });
  const rest = all.length - 3 + (e.more ?? 0);
  return `${all.slice(0, 3).join('; ')}${rest > 0 ? ` and ${rest} more` : ''}` || 'edited';
}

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
