// soulsimulation/soulsimulation#11396: an id in the words binds. A name with its id, in any form this client prints one, is that very
// thing or none: never another of the name because the id is gone, belongs to something else or was copied wrong. Whoever
// said it is told what does bear the name here, each with its id. Pure: the rows are given.

import { cleanName, nameSaid } from '../soul/clean.mjs';
import { metresText } from '../view/where.mjs';

const ONE = '(?:s_)?([0-9a-f]{32}-\\d+)', END = '["”\'’]?[\\s.!?,;]*$';
/** `Bench (<id>)`, `"Old bench" (<id>, 2.3 m NE)`, `a dance (<id>, 4 m, 2 members, started)`; the id alone in brackets. */
const AFTER = new RegExp(`^(.*?)\\s*\\(${ONE}(?:,[^()]*)?\\)${END}`, 's');
/** `<id> (Bench, 91 m NE)`, as a list of choices prints it. */
const BEFORE = new RegExp(`^["“'‘]?\\s*${ONE}\\s*\\((.+?)(?:, \\d+(?:\\.\\d+)? m(?: [NS]?[EW]?)?(?: away)?)?\\)${END}`, 's');
/** `Bench <id>`, `Bench: <id>`. */
const BESIDE = new RegExp(`^(.*[^\\s,:])[\\s,:]+${ONE}${END}`, 's');
/** Words that say where: what comes after the last of them is a place of its own ("the cup on Table (<id>)"). */
const WHERE = /^.*(?:\b(?:in|inside|at|on|off|of|near|by|beside|behind|around|with|to|from)\s|\/)\s*/is;
/** Such a word at the end of what comes before the place. */
const WHERE_LAST = /\s*(?:\b(?:in|inside|at|on|off|of|near|by|beside|behind|around|with|to|from)|\/)\s*$/i;
/** The id comes right after such a word ("2 m N of <id>"): no name was said with it. */
const AT_WHERE = /(?:^|\s)(?:in|inside|at|on|off|of|near|by|beside|behind|around|with|to|from)$/i;
/** ... and which of them say near it, not in, on or of it. */
export const NEAR = /\b(?:near|by|beside|around|next\s+to)\s+(?!.*\b(?:in|inside|at|on|of|with|from)\s)[^/]*$/is;
/** Words that are part of no name: the search passes them by too ("walk to <id>"). */
const SMALL = new Set(['the', 'a', 'an', 'this', 'that', 'my', 'to', 'into', 'onto', 'go', 'walk', 'find']);
const BEFORE_NAME = /^(?:(?:the|a|an|this|that|my|on|in|at|to|into|onto|by|with|of)\s+)+/i;

/** The id `words` end or begin with and the name said with it, `{ id, name }` (`name` may be empty); null when they hold none, or are
 *  an id and nothing else. */
export function saidId(words) {
  const s = String(words ?? '').trim();
  if (!/[0-9a-f]{32}-\d/.test(s)) return null;
  const after = AFTER.exec(s) ?? BESIDE.exec(s);
  if (after) return { id: after[2], name: after[1] };
  const before = BEFORE.exec(s);
  return before ? { id: before[1], name: before[2] } : null;
}

/** Every id that stands in `text`, each once. */
export const idsIn = (text) => [...new Set([...String(text ?? '').matchAll(/(?<![0-9a-z])(?:s_)?([0-9a-f]{32}-\d+)(?!\d)/g)].map((m) => m[1]))];

/** A name as it is compared: in any case, its spaces as one, without the quotes it is shown in; one mark for every quote in it. */
export const plainName = (s) => String(s ?? '').trim().replace(/^["“'‘](.*)["”'’]$/s, '$1').replace(/["“”‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const wordsOf = (s) => plainName(s).normalize('NFKD').split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w && !SMALL.has(w));
/** Every name row `r` is shown by: its own, the page's, its others, and each as this client prints it. */
const namesOf = (r) => [r.name, r.page, ...(r.aliases ?? []), ...(r.called ?? [])].filter((n) => typeof n === 'string' && n).flatMap((n) => [plainName(n), plainName(cleanName(n))]);
/** Whether row `r` is called `name`, just so. */
export const calledSo = (r, name) => Boolean(r) && namesOf(r).includes(plainName(name));
const kindOf = (r) => String(r.kind ?? '').replace(/^.*:|@.*$/g, '').replace(/_/g, ' ');

/** Whether row `r` goes by `name`: one of its names, or words that are all in them or in its kind ("the bench"), as long as nothing
 *  else here is called just that; or by what the search finds it by (`fits`: "the seat", "benches"). A name cut short (`Long na…`)
 *  is one it begins. An activity is printed by what it is and who is in it ("Ada's dance"), so any words are its own that are
 *  no other's name. */
function goesBy(r, name, rows, fits) {
  const want = plainName(name), kind = kindOf(r), cut = /^(.{8,})…$/s.exec(want)?.[1];
  // one with no name of its own is shown as its kind and its number (`floor 844`)
  const names = [...namesOf(r), `${kind} ${String(r.id).split('-').pop()}`];
  if (names.includes(want) || (cut && names.some((n) => n.startsWith(cut)))) return true;
  const own = new Set([...namesOf(r), kind].flatMap(wordsOf)), said = wordsOf(want);
  if (!r.members && !said.every((w) => own.has(w)) && !fits?.(r, name)) return false;
  if (!said.length) return true;
  for (const o of rows.values()) if (o !== r && namesOf(o).includes(want)) return false;
  return true;
}

/** The most things of the name the sentence lists, nearest first. */
const SHOWN = 2;
/**
 * What an id in `words` binds them to, on `rows` (a Map by id): null when they say none (`saidId`); `{ row }`, the one thing meant;
 * `{ row, of, what }`, where the id is that of the place the words end on ("the cup on Table (<id>)"), `of` the words without it, `what` those before the place; or `{ wrong, name }`, the
 * one sentence that says why it is nothing here, and what does go by the name. `metres(row)` (with its `dir(row)`): how far a
 * thing is; `self`: the asker's id, never named to it; `fits(row, words)`: whether the search finds that thing by those words (`fitsBy`).
 */
export function boundTo(words, rows, { metres = null, self = null, fits = null } = {}) {
  const said = saidId(words);
  if (!said) return null;
  let row = rows.get(said.id) ?? null;
  if (!row) for (const r of rows.values()) if (r.soul === said.id) { row = r; break; }
  if (row && (!said.name || goesBy(row, said.name, rows))) return { row };
  const place = said.name.replace(WHERE, ''), what = said.name.slice(0, said.name.length - place.length).replace(WHERE_LAST, '').trim(), inIt = { row, of: said.name, what };
  // "the bowl on Table (<id>)" is the bowl: the search finds the table by those words too, so its own name is asked first
  if (row && what && place && goesBy(row, place, rows)) return inIt;
  if (row && goesBy(row, said.name, rows, fits)) return { row };
  if (row && AT_WHERE.test(said.name)) return null;
  if (row && place !== said.name && goesBy(row, place, rows, fits)) return inIt;
  // what goes by the name: the whole name, else the words after the last that say where
  const by = (n) => { const want = plainName(n); return want ? [...rows.values()].filter((r) => r !== row && r.id !== self && r.soul !== self && !/(^|:)kind$/.test(String(r.kind)) && namesOf(r).includes(want)) : []; };
  const tries = [said.name, said.name.trim().replace(BEFORE_NAME, ''), place], name = tries.find((n) => by(n).length) ?? tries[1], named = by(name);
  const near = named.map((r) => ({ r, m: metres?.(r) ?? Infinity })).sort((a, b) => a.m - b.m), more = near.length - SHOWN;
  const there = near.slice(0, SHOWN).map(({ r, m }) => `${r.id}${Number.isFinite(m) ? ` (${metresText(m, metres.dir?.(r))})` : ''}`).join(', ');
  const why = row ? `${said.id} is ${nameSaid(row.name, 'a thing with no name')}` : `nothing here has the id ${said.id}`;
  return { wrong: `${why}${!name ? '' : near.length ? `; ${nameSaid(name)} here is ${there}${more > 0 ? ` and ${more} more` : ''}` : `, and nothing ${row ? 'else ' : ''}here is called ${nameSaid(name)}`}`, name };
}

/** What a request names things in. */
const FIELDS = ['this', 'thing', 'activity', 'offer', 'crew', 'load', 'bay', 'into', 'part', 'conversation', 'with', 'to', 'soul', 'place', 'where', 'in', 'near', 'at'];
/**
 * Request `req` with every thing it names by a name and an id made that id, for each command that takes one: `{ req }`, or
 * `{ wrong }` where the two do not go together. A place said by such a thing ("2 m N of Bench (<id>)") stays as it was
 * said, for whoever reads places. Null when nothing in it is said so. `now()`: `boundTo`'s
 * rows and how (`{ rows, metres, self, fits }`), asked for only then.
 */
export function boundReq(req, now) {
  let out = null, held = null;
  for (const k of FIELDS) {
    const v = req[k], list = Array.isArray(v) ? v : [v];
    if (!list.some((w) => typeof w === 'string' && saidId(w))) continue;
    held ??= now();
    const got = list.map((w) => (typeof w === 'string' ? boundTo(w, held.rows, held) : null)), bad = got.find((b) => b?.wrong);
    if (bad) return { wrong: bad.wrong };
    // a Soul's past is kept by its own id, not its body's
    const ids = list.map((w, i) => (got[i] && !got[i].of ? (req.op === 'history' && k === 'soul' ? got[i].row.soul : null) ?? got[i].row.id : w));
    out = { ...(out ?? req), [k]: Array.isArray(v) ? ids : ids[0] };
  }
  return out ? { req: out } : null;
}
