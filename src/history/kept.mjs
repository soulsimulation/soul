// The creator's own edits the world still keeps for undo (soulsimulation/soulsimulation#8862), as the kit's `wireKept`
// reads them: `{first, at, state: made|undone|redone, turned?, by, turned_by?, things: [{did, id, kind, in?, in_kind?,
// closed?}], more?}`, newest first; `by` made it and `turned_by` last undid or redid it, a creator before this one perhaps. The public history says nothing of what is in a closed container, so `history` puts these in
// its place, and an undo and a redo say what they took back or brought back. Told to the world's creator alone.

/** Said with a creator's `history`, so a gap has its reason. */
export const CLOSED_NOTE = 'edits in closed containers: told to you alone, while undoable, none after a world restart';

const short = (kind) => String(kind).replace(/@.*$/, '').replace(/^.*:/, '').replace(/[_-]/g, ' ');
const nameIn = (rows) => (id, kind) => rows.get(id)?.name || short(kind);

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
 *  or redone, each by who did it. The rest are in the public history. */
export function ownRows(edits) {
  return edits.flatMap((e) => e.things.filter((t) => t.closed).flatMap((t) => {
    const row = { node: t.id, thing: t.kind, parent: t.in ?? null, parentKind: t.in_kind, actor: e.by, actors: [e.by], by: 2, closed: true };
    return [{ ...row, at: e.at, kind: t.did, did: t.did },
      ...(e.turned !== undefined && e.state !== 'made' ? [{ ...row, actor: e.turned_by, actors: [e.turned_by], at: e.turned, kind: e.state, did: `${e.state === 'undone' ? 'undid' : 'redid'}: ${t.did}` }] : [])];
  }));
}

/** Such a row's words after its time and who: `placed coffee mug in chest (closed)`, its thing left out when asked about. */
export function ownLine(f, rows, id) {
  const name = nameIn(rows);
  return [f.did, f.node === id ? null : name(f.node, f.thing), f.parent && f.parent !== id ? `in ${name(f.parent, f.parentKind)}` : null, '(closed)'].filter(Boolean).join(' ');
}
