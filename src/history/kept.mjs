// The creator's own edits the world still keeps for undo (soulsimulation/soulsimulation#8862), as the kit's `wireKept`
// reads them: `{first, at, state: made|undone|redone, turned?, things: [{did, id, kind, in?, in_kind?, closed?}],
// more?}`, newest first. The public history says nothing of what is in a closed container, so `history` puts these in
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

/** What the undo (or redo) whose receipt came at version `at` turned: the newest so turned before it, or null. */
export const turnedBy = (edits, op, at) =>
  edits.filter((e) => e.state === (op === 'undo' ? 'undone' : 'redone') && e.first < at).sort((a, b) => b.first - a.first)[0] ?? null;

/** The edits of things in a closed container as rows of `history`: one a thing when it was made, one when it was undone
 *  or redone. The rest are in the public history. */
export function ownRows(edits, me) {
  return edits.flatMap((e) => e.things.filter((t) => t.closed).flatMap((t) => {
    const row = { node: t.id, thing: t.kind, parent: t.in ?? null, parentKind: t.in_kind, actor: me, actors: [me], by: 2, closed: true };
    return [{ ...row, at: e.at, kind: t.did, did: t.did },
      ...(e.turned !== undefined && e.state !== 'made' ? [{ ...row, at: e.turned, kind: e.state, did: `${e.state === 'undone' ? 'undid' : 'redid'}: ${t.did}` }] : [])];
  }));
}

/** Such a row's words after its time and who: `placed coffee mug in chest (closed)`, its thing left out when asked about. */
export function ownLine(f, rows, id) {
  const name = nameIn(rows);
  return [f.did, f.node === id ? null : name(f.node, f.thing), f.parent && f.parent !== id ? `in ${name(f.parent, f.parentKind)}` : null, '(closed)'].filter(Boolean).join(' ');
}
