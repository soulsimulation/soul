// soulsimulation/soulsimulation#11580: a name many things share, settled in one answer. A world's furniture goes by the
// name its file gave it, so in a town ninety things are called "bedroom-wardrobe", and an agent asked by that name had to
// search, compare places and write its command again.
//
// `pick` takes a name with a place as it is said ("bedroom-wardrobe in Rosa's house", "living-sofa near 12,40"): the one
// thing that fits is meant. When several fit, `settle` makes the refusal the whole answer: at most CHOICES_MOST of them,
// nearest first to where the creator's message points or to what this creator last changed, each with where it is in
// words (the daemon's `find`, as `search` says it), and the same command with the first one's id. An edit is never
// guessed: with several, nothing is sent (`meantIds`).

import { quotedWords } from '../cli/command-names.mjs';
import { cleanName } from '../soul/clean.mjs';
import { plainWords } from './things.mjs';

/** The most things an answer lists. */
export const CHOICES_MOST = 5;
/** `near`: how far off a thing may stand to be the one meant, m; of several, the nearest is when the next is twice as far. */
export const NEAR_SURE_M = 10;
/** ... and for an edit the next must also be this much farther off than the nearest, m: `312,40` may be a spot rounded. */
const NEAR_GAP_M = 1;
/** A spot, `x,z` in metres. */
export const XZ = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;
export const FULL_ID = /^[0-9a-f]{32}[.-]\d+$/;
const SIDES = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
const NOTHING = 'nothing was sent';
const r1 = (v) => Math.round(v * 10) / 10 + 0;
const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const fail = (code, message, more) => Object.assign(new Error(message), { code }, more);

/** The ways `asked` may be read as a name and a place, the shortest name first: `[{ name, how: 'in' | 'near', place }]`. */
export function saidWith(asked) {
  const out = [], words = String(asked);
  for (const m of words.matchAll(/\s+(in|inside|at|near|by|beside)\s+(?:the\s+)?|\s*,\s+/gi)) {
    const name = words.slice(0, m.index).replace(/^\s*the\s+/i, '').trim(), place = words.slice(m.index + m[0].length).trim();
    if (name && place) out.push({ name, how: /near|by|beside/i.test(m[1] ?? '') ? 'near' : 'in', place });
  }
  return out;
}

/**
 * What `asked` names on `plan`: `{ list }`, the nodes it fits, and when it was said with a place also `at` (what they
 * are measured from, m) and `said`. `plan`: `called(words)`, the nodes of that name (`{ list, exact }`); `at(node)`,
 * [x, z] m; `holds(place, node)`, whether the node is in the place. Throws when the place is unknown, or has none.
 * `sure` (an edit): the place is one called exactly so at every depth, `near` is near one place and not each of many,
 * and the nearest is well ahead of the next.
 */
export function pick(plan, asked, { sure = false } = {}, depth = 0) {
  const own = plan.called(asked);
  if (own.list.length || depth > 3) return own;
  let no = null;
  for (const { name, how, place } of saidWith(asked)) {
    const called = plan.called(name);
    if (!called.list.length) continue;
    const spot = how === 'near' ? XZ.exec(place) : null, there = spot ? { list: [] } : pick(plan, place, { sure }, depth + 1);
    const places = sure && !there.exact ? [] : there.list;
    if (places.length > 1 && sure && (how === 'near' || there.some)) {
      no ??= fail('name-ambiguous', `${places.length} things are called "${place}", so which "${name}" is not plain: ${NOTHING}`,
        { ...(depth ? {} : { asked, before: `${name} ${how} ` }), ...told(there.some ?? some(plan, places.map((n) => ({ n })))) });
      continue;
    }
    if (!spot && !places.length) { no ??= fail('nothing-by-that-name', `nothing called "${place}" in the world, so "${name}" was not looked for there`); continue; }
    const from = spot ? [[+spot[1], +spot[2]]] : places.map(plan.at), away = (n) => Math.min(...from.map((p) => far(p, plan.at(n))));
    const all = called.list.filter((n) => !places.includes(n)).map((n) => ({ n, d: away(n) })).sort((a, b) => a.d - b.d);
    if (how === 'in') {
      const within = all.filter(({ n }) => places.some((p) => plan.holds(p, n)));
      if (within.length) return { list: within.map((r) => r.n), exact: called.exact, said: { name, how, place } };
      if (!all.length) continue;
      no ??= fail('name-not-there', `${all.length === 1 ? 'the one thing' : `none of the ${all.length} things`} called "${name}" ${all.length === 1 ? 'is not' : 'is'} in "${place}"`, { asked, some: some(plan, all) });
      continue;
    }
    if (!all.length) continue;
    const plain = all[0].d <= NEAR_SURE_M && (all.length === 1 || all[1].d >= Math.max(2 * all[0].d, sure ? all[0].d + NEAR_GAP_M : 0));
    if (plain) return { list: [all[0].n], exact: called.exact, said: { name, how, place } };
    return { list: all.map((r) => r.n), exact: called.exact, said: { name, how, place }, some: some(plan, all) };
  }
  if (no) throw no;
  return own;
}
const some = (plan, rows) => rows.map(({ n, d }) => ({ id: String(n.id), name: n.name, at: plan.at(n), ...(d === undefined ? {} : { metres: r1(d) }) }));
const told = (rows) => ({ some: rows, choices: rows.slice(0, CHOICES_MOST).map(({ id, name }) => ({ id, name })) });

/** The one node `asked` names, null for none. Several: `name-ambiguous`, with all of them in `some` for `settle`
 *  (several of its place: those, and `before`, the words to stand before the id).
 *  `sure`: one whose name only holds the words is no answer either (an edit). */
export function theOne(plan, asked, { sure = false } = {}) {
  const got = pick(plan, asked, { sure }), { list, exact, said } = got;
  if (list.length === 1 && (exact || !sure)) return list[0];
  if (!list.length) return null;
  const rows = got.some ?? some(plan, list.map((n) => ({ n }))), where = said ? ` ${said.how} "${said.place}"` : '';
  throw fail('name-ambiguous', list.length === 1 ? `nothing is called "${said?.name ?? asked}"${where}; one name holds the words: ${NOTHING}`
    : `${list.length} things are called "${said?.name ?? asked}"${where}${sure ? `: ${NOTHING}` : ''}`, { asked, exact, ...told(rows) });
}

/** The one node of `space` (space.mjs) called exactly `asked`, null for none: for a word that is first of all something else (a
 *  kind). Several called exactly so: `name-ambiguous`, as `theOne` says it; names that only hold the word are none. */
export function theOneCalled(space, asked) {
  try { return space.find(asked, { sure: true }); } catch (e) {
    if (e.code !== 'name-ambiguous') throw e;
    return e.exact ? space.find(asked) : null;
  }
}

/** What of a request the daemon makes its operations of may be a name (`land flatten --in Market`), by its verb. */
const IN_WORLD = { land: ['in', 'near', 'ref'], place: ['in', 'near'], clone: ['ref'], move: ['refs'] };
/** The words of an edit that may be names: its operations' nodes and parents, and what its relation is to. */
function namesIn(ops, relation, world) {
  const made = new Set((ops ?? []).map((o) => o?.name).filter((n) => typeof n === 'string')), out = [];
  const add = (holder, key) => { const v = holder?.[key]; if (typeof v === 'string' && v && !FULL_ID.test(v) && !XZ.test(v) && !made.has(v)) out.push({ holder, key, asked: v }); };
  for (const o of ops ?? []) for (const k of ['node', 'in']) add(o, k);
  for (const k of IN_WORLD[world?.verb] ?? []) if (Array.isArray(world[k])) world[k].forEach((_, i) => add(world[k], i)); else add(world, k);
  if (relation) {
    for (const k of ['beside', 'on', 'near', 'inside', 'against', 'along', 'fill']) add(relation, k);
    if (!/^(n|ne|e|se|s|sw|w|nw)$/.test(relation.facing ?? 'n')) add(relation, 'facing');
    (relation.between ?? []).forEach((_, i) => add(relation.between, i));
  }
  return out;
}

/** Whether `n` is drawn as an area of the open ground: it has an outline and is no room or floor. */
const isArea = (space, n) => Boolean(space.planOf(n.id)?.outline) && !/:(room|floor)$/.test(String(n.kind).split('@')[0]);
const same = (a, b) => plainWords(a) === plainWords(b);

/**
 * The names in an edit turned into ids where they stand, before anything is worked out on them. `find(asked)` is the
 * plan's (`theOne`, sure), `plan()` reads it once and only when there is a name. What nothing is called stays as it is
 * and is refused as before. → `[{ asked, id }]`, what was taken for what.
 */
export async function meantIds({ ops, relation, world }, plan) {
  const words = namesIn(ops, relation, world), meant = [];
  if (!words.length) return meant;
  const space = await plan();
  for (const { holder, key, asked } of words) {
    const n = space.find(asked, { sure: true });
    if (!n || String(n.id) === asked) continue;
    // a named area stays a name: by its name `--in` means what stands inside it, by its id only what is under it (things.mjs, selectIn)
    if (holder === world && world.verb === 'place' && key === 'in' && isArea(space, n) && same(n.name, asked)) continue;
    holder[key] = String(n.id);
    if (!meant.some((m) => m.asked === asked)) meant.push({ asked, id: String(n.id) });
  }
  return meant;
}

/** Which side of `middle` the spot `at` is on, in words; none within a metre of it. +z is south. */
export function sideOf(at, middle) {
  const [x, z] = [at[0] - middle[0], at[1] - middle[1]];
  return Math.hypot(x, z) < 1 ? null : `${SIDES[(Math.round(Math.atan2(z, x) / (Math.PI / 4)) + 8) % 8]} side`;
}

const asTyped = (w) => (/^[\w./:=,@+-]+$/.test(w) ? w : quotedWords(w));
/** `words`, the command as it was given, to be typed again; null when it is longer than `most` characters. */
export function sameWords(words, most = 400) { const s = words.map(asTyped).join(' '); return s && s.length <= most ? s : null; }

/** `words` (the command as it was given) with the first word that is `asked` made `id`; null when it is none of them. */
export function withId(words, asked, id) {
  const k = words.indexOf(asked);
  return k < 0 ? null : words.map((w, i) => (i === k && !/\s/.test(id) ? id : i === k ? quotedWords(id) : asTyped(w))).join(' ');
}

/**
 * The refusal `e` of `theOne` as the whole answer: `{ choices, more?, nearest_to?, try? }`. `ask` reaches the daemon:
 * `last-place`, where the creator's message points or what it last changed (a daemon from before it: no order), and
 * `find`, where each is. `words`: the command after the program's name `prefix`.
 */
export async function settle(e, ask, { words = [], prefix = '' } = {}) {
  let rows = e.some ?? [], from = null;
  const quiet = (req) => ask(req, 15_000).catch(() => ({ ok: false }));
  if (rows.length > 1 && rows.every((r) => r.metres === undefined)) {
    from = await quiet({ op: 'last-place' });
    if (from.ok !== false && Array.isArray(from.at)) rows = rows.map((r) => ({ ...r, metres: r1(far(r.at, from.at)) })).sort((a, b) => a.metres - b.metres);
    else from = null;
  }
  const choices = [];
  for (const { id, name, metres, side } of rows.slice(0, CHOICES_MOST)) {
    const f = (await quiet({ op: 'find', words: id, path: true, limit: 1, kinds: true })).found?.[0], where = [f?.id === id ? f.in : null, side].filter(Boolean).join(', ');
    choices.push({ id, name: cleanName(name ?? id), ...(where ? { where } : {}), ...(metres === undefined ? {} : { metres }) });
  }
  const again = choices.length && e.code === 'name-ambiguous' ? withId(words, e.asked, `${e.before ?? ''}${choices[0].id}`) : null;
  return { choices, ...(rows.length > choices.length ? { more: rows.length - choices.length } : {}),
    ...(from ? { nearest_to: from.by === 'message' ? 'where your owner\'s last message points' : 'what you changed last' } : {}), ...(again ? { try: `${prefix}${again}` } : {}) };
}
