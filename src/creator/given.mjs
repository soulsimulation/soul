// What a thing's owner may do that nobody else may (soulsimulation/soulsimulation#11537): `own <house> <soul>` gives them
// the house with its doors, and the answer says which they can lock now. An act that only the owner does has
// `"who": {"link": "owner"}` in the thing's record; no kind and no act is named here. Whose a thing is: the nearest mark
// on it or on what it is in, as the world reads it (replica `who_may::owner_by_mark`).

const SAID = 4;
const listed = (all, last) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} ${last} ${all.at(-1)}`);
const plain = (k) => String(k ?? '').split('@')[0];

/** The Soul `id` names, which may be given as its body: `{ id, name }`; none that is known here gives the id alone. */
export function soulNamed(rows, id) {
  const r = rows.get(id) ?? [...rows.values()].find((x) => x.soul === id);
  return r?.soul ? { id: r.soul, ...(r.name ? { name: r.name } : {}) } : { id };
}

/**
 * The things of `node`, itself and all in it, with an act that is their owner's alone, when `node` is given to somebody:
 * `[{ id, name, acts }]`. What has a mark of its own nearer, another owner or private, is not `node`'s, nor what one of its
 * own acts makes somebody's (a locker that is claimed). `marks(row)`: its `{ owner, access }`.
 */
export function ownersActs(rows, entries, node, marks) {
  const out = [];
  for (const r of rows.values()) {
    const forms = (entries[r.entry] ?? entries[plain(r.entry ?? r.kind)] ?? entries[r.kind])?.forms ?? {};
    const acts = Object.keys(forms).filter((f) => forms[f]?.who?.link === 'owner');
    const claimed = Object.values(forms).some((f) => f?.effects?.some?.((e) => e.change === 'link' && e.link === 'owner'));
    if (!acts.length || (claimed && r.id !== node)) continue;
    let at = r;
    while (at && at.id !== node) {
      const { owner, access } = marks(at);
      at = (owner !== undefined && owner !== 'none') || access === 2 ? null : rows.get(at.parent);
    }
    if (at) out.push({ id: r.id, name: r.name ?? plain(r.kind), acts });
  }
  return out;
}

/** What `own` answers beside the edit: `can`, those things, and `say`, one sentence; nothing where there is none. Things with
 *  other acts are said apart: a gate that is barred is not locked. */
export function givenSaid(owner, soul, can) {
  if (!can.length || owner === 0) return {};
  const alike = new Map();
  for (const { name, acts } of can) alike.set(acts.join(), [...(alike.get(acts.join()) ?? []), name]);
  const all = (last) => [...alike].slice(0, SAID).map(([acts, names]) => {
    const more = names.length - SAID;
    return `${listed(acts.replaceAll('_', ' ').split(','), last)} ${more > 0 ? `${names.slice(0, SAID).join(', ')} and ${more} more` : listed(names, 'and')}`;
  }).join(`, ${last} `) + (alike.size > SAID ? `, ${last} more (\`can\`)` : '');
  return soul
    ? { can, say: `${soul.name ?? soul.id} can ${all('and')} now, and nobody else` }
    : { can, say: `no Soul can ${all('or')} now: that is their owner's` };
}
