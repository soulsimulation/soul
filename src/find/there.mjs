// Before the walk: whether a thing named with a place ("a loaf from the bakery") is there to be taken, how many, and the
// nearest elsewhere. An owner's wish was read by `find` as words only: the way was walked and the shelves asked before the
// Soul knew that the only loaf was in the cafe. Said from the copy, by `find`'s own search kept to that place (`in`: what it
// holds in the tree and by its outline). It speaks of names, never of goods: a baguette may lie where nothing is called "loaf".
// Where the copy can't tell (a place not known or one of several, "near" it, a word the search had to read another way, a
// thing there that can't be taken), nothing is said: null, and the answer is as it was. Pure: the rows are given.

import { insideOf } from '../brief/inside.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { metresText } from '../view/where.mjs';
import { find, givesNow, givesOf, hit, tokensOf } from './find.mjs';

/** A thing and its place in a question: `find a loaf from the bakery`. */
const ASKED = /^\s*(?:find\s+)?(.+?)\s+(from|off|in|inside|at|on)\s+(.+?)[\s.!?]*$/i;
/** A wish to fetch: "can you grab a loaf of bread from the bakery and bring it home". "Take" and "get" only with "from" or "off": "take a seat at the table" fetches nothing. */
const FETCH = /\b(?:(?:grab|fetch|bring|buy|pick(?:\s+up)?)(?:\s+(?:me|us|him|her|them))?\s+(.+?)\s+(from|off|in|inside|at|on)|(?:take|get)(?:\s+(?:me|us|him|her|them))?\s+(.+?)\s+(from|off))\s+(.+)$/i;
/** Where the place's words end: "the bakery | and bring it home". */
const ENDS = /[.!?;,:\n]|\s+(?:and|then|for|so|to|before|after|when|while|if|please|because|but|or|with)\s/i;
/** Words that turn a wish round, or make the place no place to take from: nothing is said of such a message. */
const TURNED = /\b(?:don'?t|do\s+not|never|not|no|without|except|but\s+not|instead|unless|rather)\b/i;
/** Two things in one: which of them is there would need two answers. */
const TWO = /,|\s(?:and|or)\s|&|\+/i;
/** Words that name nothing, and "something to eat", which `find` answers by what gives it. */
const SOMETHING = /\b(?:some|any)(?:thing|one|body|where)\b/i;
/** Words that ask for a person, or ask what, not where: no thing's name. */
const ASKS = /^(?:who|whose|what|which|when|why|how|someone|somebody|anyone|anybody|everyone|people|person|souls?|is|are|join|happening|going)$/i;
const POINTS = /^(?:it|its|this|that|these|those|them|one|ones|thing|things|something|anything|everything|all|stuff)$/;
/** How a question begins: "is there a loaf in the bakery", "how many apples are in the market". */
const QUESTION = /^(?:(?:is|are)\s+there|where(?:'s|\s+is|\s+are)|how\s+(?:many|much))\s+/i, OF_IT = /\s+(?:is|are)(?:\s+(?:there|left))?$/i;
/** What an owner says before the thing: "one of those oranges" is oranges, "some more bread" bread. */
const BEFORE = /^(?:(?:the|a|an|some|any|more|another|of|one|two|three|four|five|six|a\s+few|a\s+couple|couple|few|those|these|that|this|my|our|your|me|us|up|\d+)\s+)+/i;
const PLACED = /:(room|floor|ground|world|extent|place|storey|level|terrain|area|region|zone)(@.*)?$/;
/** Rows looked through in a place, at most, and what is named of them. */
const MOST = 400, SHOWN = 3;

/** `{ what, where, place }` of a question for `find`, or, with `wish`, of an owner's message, which must hold just one such wish; null for any other. */
export function wishOf(words, { wish = false } = {}) {
  const s = String(words ?? '').replace(/[’‘]/g, "'").trim();
  if (!s || s.length > 500 || TURNED.test(s)) return null;
  let m = null;
  if (wish) {
    const all = s.split(/[.!?;\n]+/).map((c) => FETCH.exec(c)).filter(Boolean);
    if (all.length !== 1) return null;
    const [, a, how, b, off, rest] = all[0];
    m = { what: a ?? b, where: (how ?? off).toLowerCase(), place: rest.split(ENDS)[0] };
    if (FETCH.test(rest.slice(m.place.length))) return null; // a second wish: not told apart
  } else { const a = ASKED.exec(s); m = a && { what: a[1].replace(QUESTION, '').replace(OF_IT, ''), where: a[2].toLowerCase(), place: a[3] }; }
  if (!m || SOMETHING.test(m.what) || TWO.test(m.what) || TWO.test(m.place)) return null;
  const what = m.what.replace(BEFORE, '').trim(), place = m.place.replace(/^(?:the|a|an|my|our|your|that|this)\s+/i, '').trim(), said = tokensOf(what);
  return said.length && !said.every((w) => POINTS.test(w)) && !what.split(/\s+/).some((w) => ASKS.test(w)) && tokensOf(place).length ? { what, where: m.where, place } : null;
}

/**
 * What the copy knows of `words`, a thing and its place: null where it can't tell, else `{ what, at: { id, name }, count, here?, gives?, nearest?, said }`.
 * `count`: the things there that go by those words and can be taken, and what a thing there gives now, by its own count
 * (24 apples at a stall). `here`: the nearest three of them, each with its act and `left`, how many it gives. With none: `gives`, what
 * the things there do give, and `nearest`, the nearest one elsewhere. `said`: that in a sentence or two.
 * `rows` by id as `find` is given them, `opts` its own (`kinds`, `self`, `metres`, ...). `wish`: the words are an owner's message.
 */
export function thereOf(words, rows, { wish = false, ...opts } = {}) {
  const w = wishOf(words, { wish });
  if (!w) return null;
  const ctx = ctxOf(rows, opts), at = placeOf(w.place, ctx);
  if (!at) return null;
  // one search over all; kept to the place by a second one only where it found more than it lists
  const all = ctx.search(w.what, { limit: MOST }), many = all.found.length >= MOST, inIt = many ? ctx.search(w.what, { in: at.id, limit: MOST }) : { ...all, found: all.found.filter((f) => ctx.holds(at.id, f.id)) };
  const here = inIt.unmatched?.length || inIt.read?.length ? [] : takeable(inIt, w.what, ctx);
  // something there answers to the words, or to some of them, and none of it can be taken as far as is known: it isn't said that nothing is there
  if (inIt.read?.length || (inIt.found.length && !here.length) || (!here.length && all.found.some((f) => (f.why ?? []).some((l) => l.startsWith('state:'))))) return null; // nor of "a free chair": chairs may be there
  // the chairs at a table aren't on it, so of a thing "at" and "from" don't say where to look
  const row = ctx.rows.get(at.id), thing = row.scale ? row.scale === 'thing' : !PLACED.test(String(row.kind));
  if (!here.length && thing && (w.where === 'at' || w.where === 'from')) return null;
  const on = thing && w.where !== 'in' && w.where !== 'inside' ? 'on' : 'in';
  const name = nameSaid(ctx.rows.get(at.id)?.name ?? at.name), what = `"${w.what.replace(/"/g, "'").slice(0, 60)}"`, place = { id: at.id, name: at.name };
  if (here.length) {
    const count = here.reduce((n, r) => n + (r.left ?? 1), 0), shown = here.slice(0, SHOWN);
    return { what: w.what, at: place, count, here: shown, said: `${count} ${on} ${name}: ${shown.map(({ in: _in, ...r }) => told(r)).join('; ')}${here.length > SHOWN ? `; and ${here.length - SHOWN} more` : ''}.` };
  }
  const nearest = all.unmatched?.length || all.read?.length ? null : takeable(all, w.what, ctx).find((r) => r.id !== at.id) ?? null;
  const gives = new Set(), of = new Map();
  for (const r of rows.values()) {
    const k = r.entry ?? r.kind, given = of.get(k) ?? of.set(k, givesOf(ctx.kinds[k], ctx.kinds)).get(k);
    if (given.length && gives.size < SHOWN && ctx.holds(at.id, r.id)) for (const g of givesNow(r, given)) gives.add(g.name);
  }
  const had = [...gives].slice(0, SHOWN);
  return { what: w.what, at: place, count: 0, ...(had.length ? { gives: had } : {}), ...(nearest ? { nearest } : {}),
    said: `Nothing called ${what} is known ${on} ${name}.${had.length ? ` What can be had there: ${had.map((g) => nameSaid(g)).join(', ')}.` : ''}${nearest ? ` The nearest is ${told(nearest)}.` : all.found.length ? '' : ' None is known elsewhere here.'}` };
}

function ctxOf(rows, opts) {
  const over = (id) => { const up = [], seen = new Set([id]); for (let r = rows.get(rows.get(id)?.parent); r && !seen.has(r.id); r = rows.get(r.parent)) { up.push(r); seen.add(r.id); } return up; };
  return { rows, kinds: opts.kinds ?? {}, me: opts.self == null ? null : [...rows.values()].find((r) => r.soul === opts.self || r.id === opts.self) ?? null,
    search: (words, how) => find(rows, words, { ...opts, ...how }), held: (r) => over(r.id).some((p) => p.soul !== undefined),
    /** Whether `a` holds `b`, in the tree or by its outline. */
    holds: (a, b) => over(b).some((p) => p.id === a) || insideOf(rows).of(b).some((p) => p.id === a) };
}

/**
 * `answer`, what `find` says to the same words, with what `thereOf` knows (`there`, or null: as it was). Things that are there are found,
 * by a search kept to the place (`again(what, placeId)`) where the words as a whole found nothing or left one out; with none, its sentence is the note in place of the one on single
 * words ("no name holds "from""); what is found all the same holds only some of the words, and `unmatched` still says which are left over.
 */
export function withThere(answer, there, again) {
  if (!there) return answer;
  if (there.count) return { ...(answer.found.length && !answer.unmatched?.length ? answer : again(there.what, there.at.id)), there };
  // all the words found something besides the place ("the right seat on the bench", a part, which isn't looked for above): it isn't said that nothing is there
  if (!answer.unmatched?.length && answer.found.some((f) => f.id !== there.at.id)) return answer;
  const { note: _n, unmatched, near: _r, ...rest } = answer;
  return { ...rest, ...(answer.found.length && unmatched ? { unmatched } : {}), note: there.said, there };
}
/** Of such an answer to an owner's message, the rows it may mean: with none there, not what holds only some of its words ("a blue cup" is no blue chair), as each row comes with an act to send. */
export const meantRows = (answer) => (answer.there?.count === 0 && answer.unmatched?.length ? [] : answer.found);

/** The one place `text` names, a row; null for none, or for several. A door named for its hall is not the hall: what the words end on is what it is. */
function placeOf(text, ctx) {
  const a = ctx.search(text, { limit: MOST }), whole = a.found.filter((f) => plain(f.name) === plain(text) || (f.page && plain(f.page) === plain(text)));
  if (a.unmatched?.length || a.read?.length) return null;
  const last = tokensOf(text).at(-1), ends = (f) => [f.name, f.page, String(f.kind ?? '').replace(/^.*:|@.*$/g, '')].some((n) => n && tokensOf(n).filter((t) => !/^\d+$/.test(t)).at(-1) === last);
  const some = (whole.length ? whole : a.found.filter((f) => !f.soul && !f.members && (f.why ?? []).some((l) => /^(?:name|id|alias|kind|use):/.test(l)) && ends(f))).filter((f) => ctx.rows.has(f.id));
  if (some.length < 2) return some[0] ?? null;
  // a building and its own room or place of the same name are one: the outer, which holds the other
  const outer = some.filter((f) => some.every((o) => o === f || ctx.holds(f.id, o.id)));
  return outer.length === 1 && some.every((f) => PLACED.test(String(f.kind)) || f === outer[0]) ? outer[0] : null;
}

/** Of a find answer, what can be taken now: `{ id, name, act, left?, metres?, dir?, in? }`, nearest first: not what somebody holds, nor a part of another thing. */
function takeable(answer, what, ctx) {
  const out = [], said = tokensOf(what);
  for (const f of answer.found) {
    const r = ctx.rows.get(f.id), entry = ctx.kinds[r?.entry ?? r?.kind];
    if (!r || f.soul || f.members || f.scale === 'part' || /:part(@|$)/.test(String(r.kind)) || ctx.held(r)) continue;
    // a loaf is taken, though its own act gives half of one; a stall named for its apples is not, and gives them
    const its = [r.name, r.page, ...(r.aliases ?? []), ...(r.uses ?? []), String(r.kind).replace(/^.*:|@.*$/g, '')].flatMap(tokensOf), take = said.some((q) => hit(q, its, false)) ? takeOf(entry, ctx) : null;
    const gives = take ? null : (f.why ?? []).map((l) => /^gives: (.+) \((\w+)\)$/.exec(l)).find(Boolean), g = gives && givesNow(r, givesOf(entry, ctx.kinds)).find((x) => x.verb === gives[2] && x.name === gives[1]);
    if (!take && !g) continue;
    out.push({ id: f.id, name: f.name, act: `${take ?? g.verb}:${f.id}`, ...(g ? { gives: g.name, ...(g.left !== undefined ? { left: g.left } : {}) } : {}), ...(f.metres !== undefined ? { metres: f.metres, ...(f.dir ? { dir: f.dir } : {}) } : {}), ...(f.in ? { in: f.in } : {}) });
  }
  return out.sort((a, b) => (a.metres ?? Infinity) - (b.metres ?? Infinity));
}

/** The act that takes a thing of kind entry `e` into the hand: its own, or the body's on what one body carries; null for none. */
function takeOf(e, { kinds, me }) {
  const own = Object.entries(e?.forms ?? {}).find(([, f]) => f?.who !== 'world' && Array.isArray(f?.effects) && f.effects.some((x) => x?.change === 'reparent' && x.what === 'this' && x.into === 'actor_hand'));
  if (own) return own[0];
  return ['one_hand', 'two_hands'].includes(e?.motion?.how) && kinds[me?.entry ?? me?.kind]?.forms?.pick_up ? 'take' : null;
}

const plain = (s) => tokensOf(s).join(' ');
/** Where a found row says it is (`in`), its nearest two; the ground, a floor and a world by number say nothing. */
const inWords = (r) => String(r.in ?? '').split(', ').filter((n) => n && !/^"?(?:ground|floor|place) \d+"?$/.test(n)).slice(0, 2).join(', ');
const told = (r) => `${nameSaid(r.name)}${r.gives ? ` (gives ${nameSaid(r.gives)}${r.left !== undefined ? `, ${r.left} left` : ''})` : ''}${[r.metres !== undefined && metresText(r.metres), inWords(r) && `in ${inWords(r)}`].filter(Boolean).map((x) => `, ${x}`).join('')}`;
