// soulsimulation/soulsimulation#11707: a thing named with where it is ("take the spoon on the prep-table", "cup from Table (<id>)").
// The words before the place name the thing, the place only says which one of that name: neither what else is there nor the place
// itself is ever taken for it. `find` ranks a row by all the words together, so for an act the spoon does not offer, a bowl on the
// same table was the best that did. Pure: the rows are given.

import { hit, tokensOf } from '../find/find.mjs';

const ID = /^[0-9a-f]{32}-\d+$/;
/** The words that say where, each between spaces: a hyphen or a slash keeps a word in a name (`chair-by-desk`). */
const WHERE = /\s+(on top of|next to|close to|on|in|inside|at|from|off|near|by|beside|around|under|behind)\s+/gi;
/** Those that say near it: a thing there need not stand on it. */
const NEAR = new Set(['near', 'by', 'beside', 'around', 'next to', 'close to', 'under', 'behind', 'at']);
/** A place within this of the Soul, metres to its middle, or one the Soul is in, is the one meant of several called so. */
const AT_HAND_M = 3;
/** `table-a` is not all called "table": the last letter is its own, and no article. */
const A_LAST = /[-_ ]a$/i;
/** Kinds that are where a thing stands: what stands in a room is told by where it is, not only by what holds it. */
const PLACE = /:(room|floor|ground|world|extent|place|storey|level|terrain|area|region|zone)(@.*)?$/;
const plainKind = (r) => String(r.kind ?? '').replace(/^.*:|@.*$/g, '').replace(/_/g, ' ');

/** The most place words read. Each is a search of all that is known here, and the words may be a stranger's, copied from a chat. */
const PLACES_MOST = 4;
const placeWords = (s) => { WHERE.lastIndex = 0; let n = 0; for (let m; n <= PLACES_MOST && (m = WHERE.exec(s)); WHERE.lastIndex = m.index + 1) n++; return n; };

/** Whether what `r` is called has such a word in it ("two by four"): said whole, it says no place. */
export const calledWithPlace = (r) => [r.name, plainKind(r), r.entry ? plainKind({ kind: r.entry }) : ''].some((n) => n && placeWords(String(n)) > 0);

/** The ways `words` are a thing and a place, `{ what, where, place }`, the most words for the thing first; cut at the first `PLACES_MOST` place words. */
function splits(words) {
  const s = String(words ?? '').trim(), out = [];
  WHERE.lastIndex = 0;
  for (let m, n = 0; n < PLACES_MOST && (m = WHERE.exec(s)); n++, WHERE.lastIndex = m.index + 1) {
    const what = s.slice(0, m.index).trim(), place = s.slice(m.index + m[0].length).trim();
    if (what && place) out.unshift({ what, where: m[1].toLowerCase(), place });
  }
  return out;
}

/**
 * What `words` name for an act, when they say where it is; null when they say no place, are a thing's whole name, or neither the words before
 * the place nor the place name anything here. `{ none, at }` when only the place does: the words that name nothing, and the rows it may be (a
 * word of a description may still find its thing). Else `{ things, what, where }`: the rows so named at that place,
 * by their whole name, else by words of what they are called; or `{ wrong }`, the sentence of an id said with the name that is
 * not its own; or `{ away, what, where }`, the rows so named, none of which is known to be there. `what`, `where`: the words for the thing, and how the place is said (`from`). An id said for the thing is that thing,
 * wherever it is by now. `at`: the rows the place may be. Of several places so called ("the counter") the one at hand is meant. With none
 * or several at hand, `which` has them (`others` too where one is at hand), nearest first, each `{ row, metres }`: what is on one of them is not known to be the one meant, unless
 * the words are its own name and no other's.
 * `ctx`: `rows` by id, `findOne(words, null)` (find's answer, with `exact`), `me`, `metres(row)` from the Soul, where known.
 */
export function namedOn(words, ctx) {
  const ways = splits(words);
  if (!ways.length || !ctx.findOne || ctx.findOne(words, null)?.exact?.length) return null;
  const { rows, me } = ctx;
  const thing = (r) => r && ID.test(String(r.id)) && r.id !== me?.id && r.soul === undefined && !r.members;
  /** The rows `text` names, the surest first: by an id or the whole name (a hyphen for a space), else by words of what they are called. */
  const known = new Map(), called = (text) => { if (!known.has(text)) known.set(text, look(text)); return known.get(text); };
  const look = (text) => {
    const a = /[0-9a-f]{32}-\d/.test(text) ? ctx.findOne(text, null) : null;
    if (a) return a.wrong_id || !a.found?.length ? { wrong: a.wrong_id ?? `nothing here goes by ${text}` } : { one: rows.get(a.found[0].id) ?? a.found[0] }; // a named place may be found and be no row of the copy
    const whole = (ctx.findOne(text, null)?.exact ?? []).map((r) => rows.get(r.id)).filter(Boolean), want = tokensOf(text), some = [];
    if (want.length) for (const r of rows.values()) {
      if (/(^|:)kind$/.test(String(r.kind))) continue;
      const its = [r.name, r.page, ...(r.aliases ?? []), ...(r.uses ?? []), plainKind(r), r.entry ? plainKind({ kind: r.entry }) : ''].flatMap(tokensOf);
      if (!want.every((w) => hit(w, its, false))) continue;
      some.push(r);
      if ([r.name, r.page].some((n) => n && tokensOf(n).join(' ') === want.join(' ') && A_LAST.test(n) === A_LAST.test(text)) && !whole.includes(r)) whole.push(r);
    }
    return { whole, some };
  };
  /** The places `text` ends on, outermost last ("the table in the kitchen" is two), each as the rows it may be; null for one that names nothing. */
  const placesOf = (text) => {
    const c = called(text);
    if (c.wrong) return [c];
    if (c.one) return [[c.one]];
    if (c.whole.length || c.some.length) return [c.whole.length ? c.whole : c.some];
    for (const w of splits(text).reverse()) {
      const c = called(w.what), at = c.wrong ? [c] : c.one ? [[c.one]] : c.whole.length ? [c.whole] : c.some.length ? [c.some] : null, rest = at && placesOf(w.place);
      if (rest) return [...at, ...rest];
    }
    return null;
  };
  const holds = (r, p) => { const ids = new Set(p.map((x) => x.id)), seen = new Set([r.id]); for (let at = r.parent; at && !seen.has(at); at = rows.get(at)?.parent) { if (ids.has(at)) return true; seen.add(at); } return false; };
  const endsOn = (what) => { const last = tokensOf(what).at(-1); return (r) => [r.name, plainKind(r), r.entry ? plainKind({ kind: r.entry }) : ''].some((n) => hit(last, tokensOf(n).filter((w) => !/^\d+$/.test(w)).slice(-1), false)); };
  /** "The Eden rug in the Eden hall", a rug there of another name: a building's or a room's own name said before the thing too. Not in a name of one word (`eden-rug`). */
  const besideItsPlace = (what, places) => {
    if (!places?.[0]?.every((r) => (r.scale ? r.scale !== 'thing' : PLACE.test(String(r.kind))))) return [];
    const its = new Set(places[0].flatMap((r) => tokensOf(r.name))), said = what.split(/\s+/), rest = said.filter((w) => !(tokensOf(w).length === 1 && its.has(tokensOf(w)[0])));
    const c = rest.length < said.length && tokensOf(rest.join(' ')).length ? called(rest.join(' ')) : null;
    return c?.some?.filter((r) => thing(r) && endsOn(rest.join(' '))(r) && places.every((p) => holds(r, p))) ?? [];
  };
  /** `{ places, which, others }`: the places `text` ends on, the first cut to the one at hand of several called so (`others`: all of these). */
  const placed = (text) => {
    const places = placesOf(text);
    if (!places || places.some((p) => p.wrong) || places[0].length < 2) return { places };
    const [first, ...outer] = places, inIt = first.filter((r) => outer.every((p) => holds(r, p))), such = inIt.filter(endsOn(outer.length ? text.split(WHERE)[0] : text));
    const all = (such.length ? such : inIt).map((row) => ({ row, metres: ctx.metres?.(row) })).sort((a, b) => (a.metres ?? Infinity) - (b.metres ?? Infinity));
    const near = all.filter(({ row, metres }) => metres <= AT_HAND_M || (me && holds(me, [row])));
    return near.length === 1 ? { places: [[near[0].row], ...outer], others: all } : { places, ...(all.length > 1 ? { which: all, others: all } : {}) };
  };
  let none = null;
  for (const { what, where, place } of ways) {
    const c = called(what);
    if (c.wrong) return { wrong: c.wrong };
    if (c.one) return thing(c.one) ? { things: [c.one] } : null;
    const ends = endsOn(what);
    // its own name and no other's, which says more than what it is ("cup")
    const itsOwn = (there) => c.whole.length === 1 && there[0] === c.whole[0] && !tokensOf(what).every((w) => hit(w, tokensOf(plainKind(there[0])), false));
    // "the guitar in the studio" is the guitar, not the guitar stand beside it: what the name ends on is what it is
    const tiers = [c.whole.filter(thing), c.some.filter((r) => thing(r) && ends(r)), c.some.filter(thing)].filter((t) => t.length);
    if (!tiers.length) {
      const { places: at, which, others } = tokensOf(what).length && placeWords(String(words)) <= PLACES_MOST ? placed(place) : {};
      const so = at && !at.some((p) => p.wrong) ? besideItsPlace(what, at) : [];
      if (so.length) return { things: so, what, where, at: at[0], which };
      if (at && !at.some((p) => p.wrong)) none = { none: what, where, at: at[0], which, others }; // the last way has the fewest words for the thing
      continue;
    }
    if (placeWords(String(words)) > PLACES_MOST) return { wrong: `more than ${PLACES_MOST} places are named: say the thing and where it is, or its id` };
    const { places, which, others } = placed(place), bad = places?.find((p) => p.wrong);
    if (bad) return { wrong: bad.wrong };
    for (const t of tiers) { const there = places ? t.filter((r) => places.every((p) => holds(r, p))) : []; if (there.length) return { things: there, what, where, at: places[0], which: itsOwn(there) ? undefined : which }; }
    const so = besideItsPlace(what, places);
    if (so.length) return { things: so, what, where, at: places[0], which };
    // in the other kitchen, not in the one the Soul is in; a cup on the other counter is not the one near this
    const loose = !places || (!(others && tiers[0].some((r) => holds(r, others.map((p) => p.row)))) && (NEAR.has(where) || places.some((p) => p.some((r) => PLACE.test(String(r.kind))))));
    return { away: tiers[0], what, where, also: new Set(tiers.flat().map((r) => r.id)), loose, at: places?.[0] ?? [], which };
  }
  return none;
}
