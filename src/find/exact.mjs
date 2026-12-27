// soulsimulation/soulsimulation#11396: a thing named exactly as this client shows it is that thing. `find` ranks by words, so of
// two that fit them equally it says that several do; but a name copied from `look` is no guess. Of several that bear it the
// nearest that can be come to is meant, and the answer says so.
import { isKindRow } from './find.mjs';

const ID = /^[0-9a-f]{32}-\d+$/;
/** The id a name is given with (`Bench (<id>)`): that very thing is meant, however near another of its name is. */
const idAfter = (s) => /\(([0-9a-f]{32}-\d+)\)\s*["”']?\s*$/.exec(String(s ?? ''))?.[1] ?? null;
/** A name as it is compared: in any case, its spaces as one, without the quotes it is shown in or the id after it. */
const plain = (s) => String(s ?? '').replace(/\s+\([0-9a-f]{32}-\d+\)\s*$/, '').trim().replace(/^["“'](.*)["”']$/s, '$1').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * The things of `rows` (named as they are shown) whose whole name, or the page's name for it, is `words`, the nearest first,
 * those with no distance last: `[{ id, name, metres?, dir?, soul? }]`. `metres(row)` (with its `dir(row)`): how far, or undefined; `can(row)`: whether
 * what is asked can be done there at all (its kind offers it, and the world does not say that no body reaches it). Words
 * with an id after the name are that one thing alone.
 */
export function exactlyNamed(rows, words, { metres = null, can = () => true, self = null } = {}) {
  const want = plain(words), one = idAfter(words), out = [];
  if (!want) return out;
  for (const r of rows.values()) {
    if ((plain(r.name) !== want && plain(r.page) !== want) || isKindRow(r) || !ID.test(String(r.id)) || (self && (r.id === self || r.soul === self)) || (one && r.id !== one) || !can(r)) continue;
    const m = metres?.(r), dir = m === undefined ? null : metres.dir?.(r);
    out.push({ id: r.id, name: r.name, ...(r.soul !== undefined ? { soul: r.soul } : {}), ...(Number.isFinite(m) ? { metres: Math.round(m * 10) / 10 } : {}), ...(dir ? { dir } : {}) });
  }
  return out.sort((a, b) => (a.metres ?? Infinity) - (b.metres ?? Infinity));
}

/** What the answer says of the one taken, `[one, ...others]` as `exactlyNamed` gives them, when others bear its name: which
 *  they are, at most three, by id. Nothing when it is alone. */
export function oneOfName([one, ...others]) {
  if (!others.length) return {};
  const far = (r) => (r.metres === undefined ? '' : `, ${r.metres} m away`), more = others.length - 3;
  return { same_name: `${others.length + 1} things here go by this name: this is ${one.metres === undefined ? 'one of them' : 'the nearest'}${far(one)}; else ${others.slice(0, 3).map((r) => `${r.id}${far(r)}`).join('; ')}${more > 0 ? `; and ${more} more` : ''}` };
}
