// Who may start an act, told from the copy, where `can` and `find` are asked what this Soul can do
// (soulsimulation/soulsimulation#11537: `can lock` answered "unknown" to a door's owner and to a stranger alike). R2's `decide` reads an
// act's needs and never its `who`. Whose a thing is stands in its marks, on it or on the nearest thing round it that names
// somebody (replica `who_may::owner_by_mark`: 143 the owner, 144 the access, 2 private); any other `who` is a link of the
// thing, which the copy states where the kind tells it to everyone. No kind and no act is named here.
import { idText } from '../brief/copy.mjs';
import { nameSaid } from '../soul/clean.mjs';

const OWNER = 143, ACCESS = 144, PRIVATE = 2;
const mark = (row, n) => row.fields?.get(n) ?? row.fields?.get(BigInt(n));
/** Whether a form of `entry` makes its thing somebody's: a locker that is claimed is theirs, in anybody's house. */
const claimed = (entry) => Object.values(entry?.forms ?? {}).some((f) => f?.effects?.some?.((e) => e?.change === 'link' && e.link === 'owner'));

/** The nearest marked thing from row `id` up: `{ at, owner, access }`, `at` its id, an owner as a Soul's id, `owner:god` or `group:<name>`; null for none. */
function marked(rows, id, most = Infinity) {
  const seen = new Set();
  for (let row = rows.get(id); row && !seen.has(row.id) && seen.size < most; row = rows.get(row.parent)) {
    seen.add(row.id);
    const o = mark(row, OWNER), access = Number(mark(row, ACCESS) ?? 0), owner = Array.isArray(o) ? idText(o) : typeof o === 'string' ? o : null;
    if (owner || access) return { at: row.id, owner, access };
  }
  return null;
}
/** The nearest that names an owner, or is private and names nobody: what is public inside keeps the owner round it. */
function ownerOf(rows, id, entry) {
  const own = claimed(entry), seen = new Set();
  for (let row = rows.get(id); row && !seen.has(row.id); row = own ? null : rows.get(row.parent)) {
    seen.add(row.id);
    const m = marked(rows, row.id, 1);
    if (m?.owner || m?.access === PRIVATE) return m;
  }
  return null;
}

/**
 * How what is private round thing `id` stands to `me` (replica `who_may::not_own`): null where it keeps nobody out, or `id` is this
 * Soul's body or in its hand with no mark between; 'let-go' where it may let go and no more (sim `forms::lets_go`: a thing in the
 * hand that is marked as another's, one the body is in); else 'kept'.
 */
function kept(rows, id, me, round) {
  if (round?.access !== PRIVATE || round.owner === me) return null;
  const body = [...rows.values()].find((r) => r.soul === me)?.id, up = (from, to) => { const out = []; for (let r = rows.get(from); r && r.id !== to && !out.includes(r.id); r = rows.get(r.parent)) out.push(r.id); return out; };
  if (!body) return 'kept';
  if (id === body || up(id, round.at).includes(body)) return null;
  return rows.get(id)?.parent === body || up(body, null).includes(id) ? 'let-go' : 'kept';
}

/**
 * Whether Soul `me` may start form `form` of thing `id`, its needs aside: `{ may: true | false | null, words?, reason?, whose?, link? }`, null
 * where the copy cannot tell. `links`: the thing's as the copy states them (`stateOf`), this Soul's end as `me`.
 */
export function mayStart({ rows, id, entry, form, me, links = {} }) {
  const called = (soul) => nameSaid([...rows.values()].find((r) => r.soul === soul || r.id === soul)?.name, `the Soul ${soul}`);
  const whose = ({ owner }) => (!owner || owner === 'owner:god' ? null : owner.startsWith('group:') ? `the group ${nameSaid(owner.slice(6))}` : called(owner));
  const round = marked(rows, id), who = entry?.forms?.[form]?.who, link = typeof who === 'object' ? who?.link : undefined; // (a word has a `link` of its own in JavaScript)
  const state = kept(rows, id, me, round), of = whose(round ?? {}), holds = links[link], hers = `it is private${of ? `: it belongs to ${of}` : ''}`;
  // One who has a part there may give it up; where the copy is not told who has it, it may be this Soul.
  if (state === 'let-go' || (state && link && link !== 'owner' && (!Array.isArray(holds) || holds.includes(me)))) return { may: null, words: `${hers}; you may let go of it or give up your part in it, and of anything else the world says when you send it` };
  if (state) return { may: false, reason: 'object.private', ...(of ? { whose: of } : {}), words: hers };
  if (typeof link !== 'string') return { may: null };
  const no = (names) => ({ may: false, reason: 'not-permitted', link, ...(names ? { whose: names } : {}), words: `who may: its ${link.replaceAll('_', ' ')}, ${names || 'and it has none now'}; next: ${names ? 'ask them, or ' : ''}choose another act` });
  const by = link === 'owner' ? ownerOf(rows, id, entry) : null;
  if (by) return by.owner === me ? { may: true, words: 'you are its owner' } : no(whose(by));
  // An owner told to everyone and not in the copy is none: no edit makes that link, only an act of the thing itself (a claim).
  const ends = entry.links?.[link]?.audience?.rule === 'everyone' ? links[link] ?? (link === 'owner' ? [] : undefined) : undefined;
  if (Array.isArray(ends) && ends.includes(me)) return { may: true, words: `you are its ${link.replaceAll('_', ' ')}` };
  if (!Array.isArray(ends)) return { may: null, words: `who may: its ${link.replaceAll('_', ' ')}, and whether you are the world says when you send it` };
  return no(ends.map(called).join(' and '));
}

/** Whose thing `id` is: `{ owner, private? }`, `owner` `you`, a Soul's name, `the group <name>`, or null for nobody. `links`: as in `mayStart`. */
export function ownerSaid({ rows, id, entry, me, links = {} }) {
  const by = ownerOf(rows, id, entry), its = by?.owner ?? (Array.isArray(links.owner) ? links.owner[0] : null) ?? null;
  const name = (soul) => nameSaid([...rows.values()].find((r) => r.soul === soul || r.id === soul)?.name, `the Soul ${soul}`);
  const owner = !its || its === 'owner:god' ? null : its === me ? 'you' : its.startsWith('group:') ? `the group ${nameSaid(its.slice(6))}` : name(its);
  return { owner, ...(marked(rows, id)?.access === PRIVATE ? { private: true } : {}) };
}
/** Whether thing `row` itself is marked as `me`'s, or is by a claim (`links.owner`): what it lies in aside. */
export const ownsIt = (row, me, links = {}) => { const o = mark(row, OWNER); return (Array.isArray(o) ? idText(o) : null) === me || (Array.isArray(links.owner) && links.owner.includes(me)); };

/** `who` (`mayStart`'s) where the act is another's to do, since the thing is theirs or private; null for the rest: a part in it that
 *  nobody has now (a player's, a keeper's) this Soul can take, so `find` still answers with the thing. */
export const anothers = (who) => (who.may === false && (who.reason === 'object.private' || who.link === 'owner') ? who : null);

/** `kinds` with each candidate's form needing no more to be in reach: an act walks there first, and whether there is a way the
 *  world finds. R2 refuses a reach whose move it was not given as `bad_input`, which is no word on the act. */
export function reachLeftOut(kinds, state, candidates) {
  const out = { ...kinds };
  for (const c of candidates) {
    const kind = state.nodes?.[c.this]?.kind, e = out[kind], f = e?.forms?.[c.form];
    if (Array.isArray(f?.needs)) out[kind] = { ...e, forms: { ...e.forms, [c.form]: { ...f, needs: f.needs.filter((n) => n?.need !== 'within_reach') } } };
  }
  return out;
}

/** What `can` answers of an act: `v` (`judge`'s verdict) with who may start it (`who`, `mayStart`'s). `near()`: the verdict with
 *  its reach left out, asked only where the reach alone could not be told. */
export function canStart(v, who, near) {
  if (who.may === false) return { verdict: 'no', reason: who.reason, words: who.words };
  const far = v.verdict === 'unknown' && v.why === 'not-seen:bad_input' ? near() : null, out = far && far.verdict !== 'unknown' ? far : v;
  if (out.verdict !== 'yes') return out;
  if (who.may === null && who.words) return { verdict: 'unknown', why: 'not-seen:not_linked', detail: who.words };
  const detail = [who.words, far && '`act` walks you there first, and the world finds the way'].filter(Boolean).join('; ');
  return { ...out, ...(detail ? { detail } : {}) };
}
