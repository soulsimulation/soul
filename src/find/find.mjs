// `find` (Engine v2 R7, #2701): one search over whatever the copy holds. The scoring is today's
// (`tools/world-launcher/soul/catalog.mjs`, pure, no network), ported onto the copy's rows: a row is a node the copy
// holds, `{ id, name, kind, path }`, its name as `brief/copy.mjs` gives it. E1's world-wide index and "where is this
// Soul" are read through this same search, so there is no second one.
//
// A word scores 5 in the name, 4.5 in what an act of the thing gives now (`givesOf`: coffee at a counter; with its cups gone 1), 4 in the id or an alias, 3 in what the world says the row is used for (#6448, its `uses`,
// field 109: "wait for the train" on one bench), 2 in the kind or in the name of what it is in (K09a, its `up`),
// 1 in the verbs it offers or what the row says it is (its description, `what`, and its kind's words), and a row
// missing any word scores nothing. The full name or a full alias scores 100 more, a whole name or alias standing in the
// words 50 more, and so does a row whose own words hit the rest of the words once the whole name of a row it is in is
// taken out ("the piano in eden house 3"). Each row found says why (`why`).
// What a row is in is its tree's (`up`) joined with the places that hold it by their outlines (K16, `chainOf`): "the
// screen in the cinema" finds a screen in a named place, and a named place inside a building is in that building.
// K09b (#6093): a row's state words (`state.mjs`: "free", "taken", "lit", "silent", "held") score 2 as the words of
// what it is now, in the same index; `--state <word>` keeps the rows whose state reads that word exactly.
//
// K10 (#6060): the word a name ends on scores 3 more when it is the word wanted (the last before "in", "at", "of"), so
// "kitchen" is the room before the kitchen knife and "the fridge in the kitchen" the fridge; among equal scores the
// larger comes first. When no row holds every word, `forgiving` reads them another way, in order: without words that
// say a state or what to do there ("free", "get"), with a word said another way (`SAME`) or misspelt (one edit, two
// from eight letters, the same first letter, read as a word of a name), and without a clause about its state ("that has
// been announced"); the answer names what it left out (`unmatched`) and how it read a word (`read`). A word no row holds is
// never left out of `found`: nothing is found, the note says so, and `near` holds the nearest names. Rows that fit
// equally say what tells them apart (`apart`, `tied`). No model and no network.
//
// K48 (#6192): everyday words from the kinds' own entries. When no reading finds a row by its names and kind, the same
// readings again with what each kind's card and how-tos say its things are for (`cardWordsOf`: "post a letter in its
// slot"), then with the use read as the names of the kinds that offer it (`offering`: "wash my hands" as a sink, for a
// creator's mesh called a sink), before the nearest names. A word said with -ing or -ed is read as the word it is made
// from (`rootsOf`). A thing named as its building or place and more ("lab-pond-hall-door-1") comes after that
// building when nothing but the building's name and what the thing does is asked (`partNamed`).
//
// souls#6869: asked by what to do. Words that begin "something", "somewhere", "anything", "a place" or "where can I"
// and say a use after "to" ("something to read", "somewhere to have a bath") are first read by use: the use word
// (`useWordOf`), or that word said another way, must be one of the row's uses, of its kind's words (acts, card, how-tos,
// its own words for what it is, and a world's words for the kind) or its kind, and in that reading every word may hit a
// kind's card (1). A row's own words still score above its kind's (`SCORES`); a kind that offers the act itself comes
// before one whose card only says the word (`ACTS`). When nothing is used for it, the words are read as before.
//
// #6456: people. A person word ("who", "someone", `PEOPLE`) is taken out of the words and keeps only Souls' bodies;
// alone, it lists every other Soul, nearest first. A Soul's body is also searched by what it holds and what it sits or
// lies on (their names and kinds, 2: `holding: basket`, `on: north bench`) and the word of each activity it is in (2,
// `doing: conversation`), read from the copy as it is at each find (`state.mjs` `soulOf`), and it shows what it is
// doing (`doing`). Its own line is searched (1) and never shown: `why` names the word that hit it (`line: gate`).
//
// souls#6452: a place path. Words holding " / " or " > " (spaced: "a/v room" is one name) are a path, outermost first:
// "Eden / Commons / Cafe / counter". Its last part is ranked as words of their own; a row is kept only when what it is
// in (`chainOf`, else `upOf`) holds each earlier part, in order, as a whole name or alias (levels may be left out). No
// score is added: a row fits the path or it does not. A path no row's chain fits finds nothing, and `note` and
// `unmatched` name the part that failed. An answer's `path` (`pathOf`) is given when the words were a path, or asked
// for (`path: true`); given back as words, it finds that row.
//
// #6457: activities. A row with members (`row.members`, a `<kind>_activity`, a conversation, a give) is found as an
// activity: by its words (its kind's entry's name, card and own words, its activity word, `doing`, and its members'
// names, `with`, 2), where its first member stands (`in`), ranked between Souls and things. It shows its word, its
// members, whether it has started and, given `joins(row)` (the daemon's, from `look`'s `to_join`: `openNear`,
// `toJoinLines`, at any distance), its free places and the command that joins it. A join word (`JOIN`: "something to
// join", "what can I join") keeps the activities with a free place and a join command; "what is on" (`ON`) every
// activity; with a person word, an activity is answered when the words name what it is ("who is dancing").
//
// souls#6903: a name's head word is the last before a word that says where ("chair by the sofa" is a chair), and not a
// plural one for one asked for ("a shower" is no "Showers"); what a row is in is hit by whole words only; among rows
// that score the same, more words its kind says too, then one in another, come first (`kindToo`, `heldFirst`): an
// order only, so rows that fit equally stay tied (souls#6429: an act never takes one of them as the one match, save a
// walk to the nearest of rows in different places, souls#7288 `nearestOf`).
//
// souls#7237: asked for one that is free (the word "free", or `--state free`), any row the words fit will do: the
// nearest to the asker comes first, whatever it is called, and only rows as far are ranked by score (`FREE`).
//
// soulsimulation/soulsimulation#12044: asked for a sort of thing ("coffee", "a chair", "a toilet"), the nearest of that sort comes first,
// whatever its name scores: a thing is of the sort when its name's last word or its kind's is the word asked for, or when an act of it
// gives that now; asked by what to do, when it lets one do it now (soulsimulation/soulsimulation#12046: free ones first, and never a Soul). What bears just the
// name said ("the library") stays first however far, unless that name is only the sort's (a toilet called "toilet"). "Nearest",
// "closest", "near me" and "close by" go by distance alone (`nearFirst`).
//
// souls#6800: where people are and what they do, as people say it. "by", "beside" and "around" say near as "near" does
// ("someone by the pond"). "going on" and "happening" ask for activities wherever they stand. On a body or an activity
// a word said with -ing or -ed hits by the word it is made from, or that word said another way ("holding hands",
// "talking"), and an activity's word is a head word, as a name's last word is ("a dance with Ned" is the dance first).
//
// souls#6451: named parts. Asked with `parts` (the find command), the words that name a part of a thing ("the left
// seat of the bench", "the break end of the pool table") give that part: each part a kind's card names (`card.parts`)
// and each slot its entry declares (`partsOf`, a slot no card names by its posture and key: "left seat", "seat 3"), of
// the best things the other words name. A part is worked out from its thing's entry and row at each find, never stored
// and never a row: its id is `<thing id>/<slot or point>`, it is `in` its thing, a slot says whether it is free and who
// is in it, and it carries the act that uses it (`sit:<id> seat=left`). It scores as its thing and its own words,
// and ranks below its thing when they score the same ("bench" is the bench). A creator's labelled part is a row.
//
// souls#8866: a way named for a place. Ways are often called by what they lead to ("walk-region-abbey-lavender"), so the
// place's own words find the way too. When the words ask for no way ("path", "trail": a word of the way's kind), a way
// comes after the rows that carry the same words in their names (`placesFirst`). Whether a row is a way is its kind's
// entry's category, `path`; a named place's, the kind the world says it is of (`wayWordsOf`). "The promenade" is still the
// way called that: no place ends on the word as it does.
// Otherwise the best name comes first. Tried and left out, 26 Dec 2026: a thing whose type is the word asked for before one whose own name has it.
// With the 418 questions of tools/client-eval/search it put the right thing first in 255 instead of 258 of 273 (held back: 125 instead of 126).

import { roomOnFloor } from '../brief/brief.mjs';
import { insideOf } from '../brief/inside.mjs';
import { laidSlot } from '../brief/laid.mjs';
import { nearestOf } from '../view/where.mjs';
import { activityWord } from '../together/members.mjs';
import { aroundOf, doingOf, fieldAt, slotStateOf, stateDefsOf, stateOf, stateWordsOf } from './state.mjs';
import { NAME_SHOWN, nameSaid } from '../soul/clean.mjs';
import { boundTo, NEAR } from './said-id.mjs';

const byName = new Intl.Collator('en', { numeric: true }).compare;
/** souls#6800: the words that say near: taken out as "near" is ("someone by the pond" is someone at the pond). */
const NEAR_SAID = ['by', 'beside', 'near', 'around'];
const STOP = new Set(['the', 'a', 'an', 'to', 'into', 'onto', 'of', 'in', 'at', 'on', 'for', 'and', 'some', 'somewhere', 'place', 'go', 'walk', 'find', 'near', 'nearest', 'closest', 'me',
  // souls#6800: the other words that say near: "by", "beside" ("someone by the pond" is near the pond, as "near" is)
  ...NEAR_SAID,
  // K09a: the words of a question asked by what a thing does ("something to cook on", "where can I sit")
  'something', 'anything', 'anywhere', 'where', 'can', 'i', 'do', 'my']);
/** #6456: the words that ask for people: taken out of the words, they keep only Souls' bodies ("the one carrying a basket"). */
const PEOPLE = new Set(['who', 'someone', 'somebody', 'anyone', 'anybody', 'people', 'person', 'everyone', 'soul', 'souls', 'one']);
/** In a question for people, the words that only join it ("who is near me", "is anyone there"): taken out with the person word. */
const PEOPLE_JOIN = new Set(['is', 'are', 'there', 'here']);
/** #6457: the words that ask for what one could join: taken out of the words, they keep only the open activities with a
 *  free place ("something to join", "what can I join near the pond"). */
const JOIN = new Set(['join', 'joinable']);
/** #6457: "what is on", "anything going on at the pond", "what's happening": every activity. Not "what is on the
 *  table": "on" ends the question or comes before where ("at", "near", "in", "by", "here", "now"). souls#6800: "going
 *  on" and "happening" ask for activities wherever they stand ("is there a dance going on", "is anything happening"). */
const ON = /\b(?:what|anything|something)(?:'s|\s+is|\s+are)?\s+on\b(?=\s*(?:$|[?.!]|at\b|near\b|in\b|by\b|around\b|here\b|there\b|now\b|today\b|tonight\b))|\bgoing\s+on\b|\bhappening\b/i;
/** #6457: in a question for activities, the words that only join it: taken out with the join word. */
const ON_JOIN = new Set(['what', 'is', 'are', 'there', 'here', 'anything', 'going', 'happening', 's']);
/** #6350: the one folding of the words and of everything searched: NFKD, a mark after a Latin letter dropped ("José" is
 *  "jose"), lower case. Marks in other scripts stay: dropping them would change the word. */
export const fold = (s) => String(s ?? '').normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').toLowerCase();
/** A word is a run of letters, marks and digits of any script (ASCII alone, the same split read faster: every row's
 *  name is read so when the index is built). */
export const tokensOf = (s) => {
  const t = String(s ?? '');
  return (ASCII.test(t) ? t.toLowerCase().split(/[^a-z0-9]+/) : fold(t).split(/[^\p{L}\p{M}\p{N}]+/u)).filter((w) => w && !STOP.has(w));
};
const ASCII = /^[\x00-\x7f]*$/;
export const stem = (w) => (w.length < 4 || w[w.length - 1] !== 's' ? w : w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y'
  : w.length > 5 && w.endsWith('es') && /(ch|sh|ss|x)es$/.test(w) ? w.slice(0, -2) : !w.endsWith('ss') ? w.slice(0, -1) : w);
/** Whether a word may hit a longer word it begins: four letters or more, or two when it holds a letter outside the Latin
 *  script (#6350: a Chinese or Japanese name has no spaces and is short). */
const begins = (q) => q.length >= 4 || (q.length >= 2 && NOT_LATIN.test(q));
const NOT_LATIN = /(?!\p{Script=Latin})\p{L}/u;
export const hit = (q, words, start = true) => { const b = start && begins(q); return words.some((w) => w === q || stem(w) === stem(q) || (b && w.startsWith(q))); };

/** The fields a word may hit, in the order it is tried, with what each scores. */
const SCORES = [['name', 5], ['gives', 4.5], ['id', 4], ['alias', 4], ['use', 3], ['kind', 2], ['holding', 2], ['on', 2], ['doing', 2], ['member', 2], ['up', 2], ['state', 2], ['verb', 1], ['lets', 1], ['what', 1], ['card', 1]];
const SCORE = new Map(SCORES);

/** The first field word `w` hits, or null. souls#6903: what a row is in (`up`) is hit by whole words only, never by a
 *  word it begins: "play" is no "playa" the speakers stand in. souls#6800: what Souls do is said as a verb, so on a Soul's body or an
 *  activity (`soul`, `act`) a word said with -ing or -ed that hits none hits by the word it is made from, or that word
 *  said another way (`rootsOf`, `SAME`): "holding hands" is the hold-hands, "dancing" the dance, "talking" a
 *  conversation. */
const fieldOf = (w, fields) => SCORES.find(([f]) => hit(w, fields[f] ?? [], f !== 'up' && f !== 'lets'))?.[0] ?? (fields.act || fields.soul ? rootField(w, fields) : null);
const rootField = (w, fields) => {
  const roots = rootsOf(w);
  if (!roots.length) return null;
  const said = [...roots, ...roots.flatMap((r) => (SAME.get(stem(r)) ?? []).filter((t) => t.length === 1).flat())];
  return SCORES.find(([f]) => said.some((r) => hit(r, fields[f] ?? [])))?.[0] ?? null;
};
const OWN = new Set(['name', 'id', 'alias', 'use', 'kind', 'state', 'holding', 'on', 'doing', 'member', 'verb', 'what', 'card', 'gives', 'lets']);
/** #6457: the fields that say what an activity is: with a person word, an activity is answered only by these. */
const ACT = new Set(['name', 'id', 'kind', 'doing', 'what', 'card']);

/** catalog.mjs `score`: every word must hit a field; the name exactly adds 6. */
export function score(q, fields) {
  let s = 0;
  for (const w of q) {
    const f = fieldOf(w, fields);
    if (!f) return 0;
    s += SCORE.get(f);
  }
  return s + (fields.name.join(' ') === q.join(' ') ? 6 : 0);
}

/** souls#6903: how many of the words a row's name or alias holds that its kind says too: among rows that score the
 *  same, more comes first ("the lab": the hall whose kind says lab). Only an order: rows that score the same stay tied,
 *  so an act that names one never takes it as the one match (souls#6429). What gives the thing itself counts so too:
 *  "a book" is on the bookcase before it is at the bookbinding bench; and so does the thing itself, so of a book and a
 *  bookcase the nearer comes first. */
export const kindToo = (q, fields) => { const said = q.filter((w) => ['name', 'alias'].includes(fieldOf(w, fields)) && hit(w, fields.kind ?? [])), whole = (w, words = []) => hit(w, words, false);
  return said.length + q.filter((w) => whole(w, fields.gives) || (said.includes(w) && whole(w, fields.kind))).length; };

/** Where a name of two words or more stands whole in the words, or -1. */
function spanOf(q, name) {
  const n = name.length;
  if (n < 2 || n > q.length) return -1;
  for (let i = 0; i + n <= q.length; i++) if (name.every((w, j) => w === q[i + j])) return i;
  return -1;
}
/** K09a: "X in Y", where Y is the whole name or an alias of a row this one is in: 50, Y's length and X's score, when
 *  a word of X hits the row's own fields; else 0. */
export function inScore(q, fields) {
  let best = 0;
  for (const name of fields.upNames ?? []) {
    const at = spanOf(q, name);
    if (at < 0) continue;
    const rest = [...q.slice(0, at), ...q.slice(at + name.length)];
    if (!rest.some((w) => OWN.has(fieldOf(w, fields)))) continue;
    const s = score(rest, fields);
    if (s) best = Math.max(best, 50 + name.length + s);
  }
  return best;
}

/** souls#7175: whether a name (its words) stands whole in the words: one word among them, or two or more in a row. */
const nameStands = (q, name) => (name.length === 1 ? q.includes(name[0]) : nameIn(q, name) > 0);

/** catalog.mjs `nameIn`: the length of a name of two words or more standing whole in the words, or 0. */
export function nameIn(q, name) {
  const n = name.length;
  if (n < 2 || n > q.length) return 0;
  for (let i = 0; i + n <= q.length; i++) if (name.every((w, j) => w === q[i + j])) return n;
  return 0;
}

/** K09a: what a row is in, nearest first (`up`, `brief/copy.mjs` `rowsOf`); for a row that has none but a path, the
 *  names in its path, as `placeName` reads them. */
export function upOf(row) {
  if (row.up) return row.up;
  return (row.path ?? []).filter((n) => !NAMELESS.test(n)).reverse().map((name) => ({ name }));
}
const NAMELESS = /^[a-z_]+ (\d+)$/;
/** Whether a row or level goes by no name but the copy's for it, its kind and its id's own number (`floor 844`): a second bath that
 *  its house calls "bath 2" has a name (soulsimulation/soulsimulation#11650). With no id only the words tell. */
export const counted = ({ id, name }) => { const n = NAMELESS.exec(name ?? '')?.[1]; return n !== undefined && (!/[.-]\d+$/.test(id ?? '') || new RegExp(`[.-]${n}$`).test(id)); };
/** K10: a kind's words without its namespace or revision: every Eden kind is `eden:`, which says nothing of what a
 *  thing is (K17's false hit: "eden house 3" matched a thing by its kind's "eden"). */
const kindTokens = (kind) => tokensOf(String(kind ?? '').replace(/@.*$/, '').replace(/^[a-z0-9_-]+:/, ''));
/** Where a row is, `in`: the nearest three names it is in (`up`, or `chainOf`'s), else by its path (`placeName`). */
export const inOf = (row, up = row.up) => (up?.length ? up.slice(0, 3).map((u) => u.name).join(', ') : row.path?.length ? placeName(row.path) : undefined);

/**
 * K16: what a row is in, nearest first: its tree's (`upOf`) joined with the named places that hold it by their outlines
 * (`ins`, `../brief/inside.mjs` `insideOf`). A place in a building sits just inside that building; a place with none
 * sits outside every building (after the last building, else before the first region, else last). A named place in a
 * building (K14) stands under the open ground, so it is in its building and what that is in. A labelled part of a thing
 * (#6450, its `of`) stands beside its thing, so it is in its thing and what that is in ("the window end of the long
 * table"). A row standing on a floor (a body, a thing set down) is first in the room it stands in, as `look` reads it
 * (#8203, `floorRoomOf`). `null` when the row's own `up` stands as it is.
 */
export function chainOf(rows, ins, row) {
  const entry = (r, scale, by) => ({ id: r.id, name: r.name, scale, by, ...(r.aliases?.length ? { aliases: r.aliases } : {}) });
  const thing = rows && row.of !== undefined ? rows.get(row.of) : null;
  if (thing) return [entry(thing, thing.scale ?? 'thing', 'part'), ...(chainOf(rows, ins, thing) ?? upOf(thing))];
  const b = rows && row.within?.in !== undefined ? rows.get(row.within.in) : null;
  const held = ins ? ins.of(row.id).filter((g) => !counted(g.row)) : [];
  const room = floorRoomOf(rows, row);
  if (!b && !held.length && !room) return null;
  const up = (b ? [entry(b, b.scale ?? 'building', 'tree'), ...upOf(b)] : [...upOf(row)]).filter((u) => !held.some((g) => g.id === u.id));
  if (room && !up.some((u) => u.id === room.id)) up.unshift(entry(room, room.scale ?? 'place', 'outline'));
  for (const g of held.filter((h) => h.in !== undefined)) {
    const at = up.findIndex((u) => u.id === g.in);
    up.splice(at < 0 ? up.length : at, 0, entry(g.row, 'place', 'outline'));
  }
  const last = up.findLastIndex((u) => u.scale === 'building'), region = up.findIndex((u) => u.scale === 'region');
  let at = last >= 0 ? last + 1 : region >= 0 ? region : up.length;
  for (const g of held.filter((h) => h.in === undefined)) up.splice(at++, 0, entry(g.row, 'region', 'outline'));
  return up;
}
const FLOOR_ROOMS = new WeakMap();
/** #8203: the named room a row standing on a floor stands in (`brief.mjs` `roomOnFloor`, by the rooms' outlines, as
 *  `look`'s `whereOf` reads a body's), else null. The rows standing on a floor that has rooms, with that floor and its
 *  rooms, are gathered once per Map of rows (by row, so a row on none is not read again). */
function floorRoomOf(rows, row) {
  if (!(rows instanceof Map)) return null;
  let on = FLOOR_ROOMS.get(rows);
  if (!on) {
    const rooms = new Map();
    for (const r of rows.values()) if (/:room$/.test(r.kind) && r.outline) (rooms.get(r.parent) ?? rooms.set(r.parent, []).get(r.parent)).push(r);
    on = new Map();
    for (const r of rows.values()) {
      const floor = rooms.has(r.parent) ? rows.get(r.parent) : null;
      if (floor && /:floor$/.test(floor.kind) && !/:room$/.test(r.kind)) on.set(r, { floor, rooms: rooms.get(r.parent) });
    }
    FLOOR_ROOMS.set(rows, on);
  }
  const at = on.get(row), room = at ? roomOnFloor(rows, at.floor, row, at.rooms) : null;
  return room && !counted(room) ? room : null;
}
/** #6450: how far a labelled part may stand from its thing and still be its part (m). */
export const AWAY_M = 5;
/** #6450: whether `row` is a labelled part whose thing is gone, in a hand, in another thing's slot or more than AWAY_M
 *  from it (carried off: the part stays behind). `spot(id)` is where a node is (the daemon's `placeOf`, µm). */
export function partAway(rows, row, spot) {
  if (row.of === undefined || !(rows instanceof Map)) return false;
  const thing = rows.get(row.of), holder = thing && rows.get(thing.parent);
  if (!thing || holder?.soul || holder?.scale === 'soul' || thing.slot !== undefined) return true;
  const a = spot?.(row.id), b = spot?.(thing.id);
  return Boolean(a && b) && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 1e6 > AWAY_M;
}
/** A row's words with what `chainOf` says it is in, in place of its tree's. */
const withChain = (w, up) => {
  const upNames = up.flatMap((u) => [u.name, ...(u.aliases ?? [])].map(tokensOf)).filter((t) => t.length);
  return { ...w, up: upNames.flat(), upNames };
};

let WORDS = new WeakMap(); // let go with an index (`keepIndex`): about half of what a find leaves behind
const wordsOf = (row) => {
  let w = WORDS.get(row);
  if (!w) {
    const upNames = upOf(row).flatMap((u) => [u.name, ...(u.aliases ?? [])].map(tokensOf)).filter((t) => t.length);
    WORDS.set(row, (w = { name: tokensOf(row.name), id: [...tokensOf(row.id), ...tokensOf(row.soul)], alias: (row.aliases ?? []).flatMap(tokensOf), use: (row.uses ?? []).flatMap(tokensOf), kind: kindTokens(row.kind), what: tokensOf(row.what), up: upNames.flat(), upNames, verb: [], gives: [], given: [], gone: [], letWords: [], cardWords: [], state: [], states: [], holding: [], on: [], doing: [], member: [], names: [tokensOf(row.name), ...(row.aliases ?? []).map(tokensOf)], heads: headsOf([row.name, ...(row.aliases ?? [])]) }));
  }
  return w;
};

/** soulsimulation/soulsimulation#7191: whether a Soul may ask for form `f`: not one only the world starts (`who: world`, or a
 *  `starts` other than `act`, such as a restock's `timer`), which the world refuses to every Soul. */
export const askable = (f) => f?.who !== 'world' && (f?.starts ?? 'act') === 'act';

/** K09a: the act words a kind entry offers (`check/offers.mjs` `offersOf`; kept once per kind, never on a row):
 *  `walk`, `sit` and `lie` where it has a slot of that posture and no form of that name, and its forms' names, but
 *  for those only the world starts (`askable`). */
export function verbsOf(e) {
  const forms = e?.forms ?? {}, slots = Object.values(e?.slots ?? {});
  return ['walk', ...['sit', 'lie'].filter((p) => !forms[p] && slots.some((s) => s?.posture === p)), ...Object.keys(forms).filter((n) => askable(forms[n]))];
}
/** What the acts of a kind's things put in the world, `[{ verb, name, words, does, needs }]`: a counter's `take` gives a cup of
 *  coffee, so `find coffee` finds the counter where no cup stands about; `does`, what the thing it gives is for (`forOf`: a pie is
 *  eaten), in the words of that thing's own entry; `needs`, the counts of its own that must be there (`{ n, least, from }`), and how many at most (`most`: the last one picked). */
export function givesOf(e, kinds = null) {
  return Object.entries(e?.forms ?? {}).filter(([, f]) => askable(f)).flatMap(([verb, f]) => (Array.isArray(f?.effects) ? f.effects : []).filter((x) => x?.change === 'create' && typeof x.kind === 'string')
    .map((x) => ({ verb, hand: x.into === 'actor_hand', name: plain(x.kind).split(':').at(-1).replaceAll('_', ' '), words: kindTokens(x.kind), does: forOf(kinds?.[x.kind] ?? kinds?.[plain(x.kind)], true),
      needs: (f.needs ?? []).flatMap((d) => (d?.need === 'state' && d.of === undefined && [d.at_least, d.at_most].some((n) => typeof n === 'number') && e.state?.[d.field] ? [{ n: e.state[d.field].n, least: d.at_least ?? -Infinity, ...(typeof d.at_most === 'number' ? { most: d.at_most } : {}), from: e.state[d.field].default ?? 0 }] : [])) })));
}
/** Whether `row` has now what the act `g` of `givesOf` gives: the counts it needs are there. */
const countOf = (row, d) => Number(fieldAt(row.fields, d.n) ?? d.from);
const hasNow = (row, g) => g.needs.every((d) => countOf(row, d) >= d.least && !(countOf(row, d) > d.most));
/** Of `given` (`givesOf`), what `row` gives now, each with `left`, how many, where one count of its own says it. */
export const givesNow = (row, given) => (row ? given.filter((g) => hasNow(row, g)).map((g) => (g.needs.length === 1 && g.needs[0].least === 1 ? { ...g, left: countOf(row, g.needs[0]) } : g)) : []);
/** What a kind's things let one do, in their entry's own words: their acts, what a how-to is named for (`howto_eat`), their
 *  other names of one word (a garment is "clothes"), and of a thing taken in the hand (`inHand`, or by an act of its own) what its card
 *  says and files it under: bread is eaten and a cup of coffee is a drink, while a stove's card only speaks of eating. */
const textOf = (e, k) => (typeof e.text?.[k] === 'string' ? e.text[k] : k);
function forOf(e, inHand = false) {
  if (!e || typeof e !== 'object') return [];
  const forms = Object.values(e.forms ?? {}).filter(askable), taken = inHand || forms.some((f) => (Array.isArray(f.effects) ? f.effects : []).some((x) => x?.change === 'reparent' && x.what === 'this' && x.into === 'actor_hand'));
  const names = (e.card?.synonyms ?? []).map((k) => tokensOf(textOf(e, k))).filter((w) => w.length === 1).flat();
  return [...new Set([...verbsOf(e).flatMap(tokensOf), ...Object.keys(e.text ?? {}).filter((k) => k.startsWith('howto_')).flatMap((k) => tokensOf(k.slice(6))), ...names, ...(taken ? [...tokensOf(textOf(e, e.card?.category)), ...cardWordsOf(e)] : [])])];
}
/** A row's words `w`, asked for with act `verb`: it gives what that act of it gives now. What another act of it gives (`others`) is
 *  a word about it, as what has run out is: it is still found by it, after those the act asked for gets it from. */
function byVerb(w, verb) {
  const given = (w.given ?? []).filter((g) => g.verb === verb), others = (w.given ?? []).filter((g) => g.verb !== verb && !given.some((h) => h.name === g.name));
  return given.length === (w.given ?? []).length ? w : { ...w, given, others, gives: given.flatMap((g) => g.words), letWords: [...(w.ownLets ?? []), ...given.flatMap((g) => g.does)], what: [...w.what, ...others.flatMap((g) => g.words)], cardWords: [...w.cardWords, ...others.flatMap((g) => g.does)] };
}
/** What the kind of `row` gives (`c.given`), by what the row has now: `given`, `gives` its words, `letWords` what one can do with
 *  it and with the thing itself; `gone`, what has run out: a word about the row, no more. */
function givenNow(row, c) {
  const given = c.given.filter((g) => hasNow(row, g)), gone = c.given.filter((g) => !given.includes(g) && !given.some((h) => h.name === g.name));
  for (const [k, g] of gone.entries()) if (g.needs.every((d) => countOf(row, d) >= d.least)) gone[k] = { ...g, over: true }; // more than its act takes, not none
  return { given, gone, gives: given.flatMap((g) => g.words), ownLets: c.lets, letWords: given.length ? [...c.lets, ...given.flatMap((g) => g.does)] : c.lets };
}
/** A row's words with its kind's: its words for what it is (`kindWordsOf`) and its verbs, kept per kind in `cache`;
 *  and K09b, its state's (`state.mjs`), read from the row and its kind's fields, `rows` naming who holds it. #6456: a
 *  Soul's body given `around` (`aroundOf`) has what it holds, sits on and takes part in (`holding`, `on`, `doing`). */
function withKind(row, kinds, cache, rows = null, around = null) {
  const own = wordsOf(row), soul = around && row.scale === 'soul';
  if (!kinds && !soul) return own;
  const k = row.entry ?? row.kind, e = kinds?.[k];
  let c = cache.get(k);
  if (!c) { const verbs = verbsOf(e); cache.set(k, (c = { what: kindWordsOf(e), card: cardWordsOf(e), verbs, verb: verbs.flatMap(tokensOf), defs: stateDefsOf(e), given: givesOf(e, kinds), lets: forOf(e) })); }
  const s = stateOf(row, c.defs, rows, soul ? around : null), states = stateWordsOf(s);
  const said = SAID.get(kinds)?.get(plain(row.kind)) ?? [];
  const now = givenNow(row, c), ranOut = now.gone.flatMap((g) => g.words);
  const out = { ...own, what: c.what.length || said.length || ranOut.length ? [...own.what, ...c.what, ...said, ...ranOut] : own.what, verb: c.verb, cardWords: now.gone.length ? [...c.card, ...now.gone.flatMap((g) => g.does)] : c.card, verbs: c.verbs, ...now, state: states.flatMap((t) => tokensOf(t.word)), states };
  if (!soul) return out;
  const named = (r) => [...tokensOf(r.name), ...kindTokens(r.kind)];
  return { ...out, holding: (s.holding ?? []).flatMap(named), on: s.on ? named(s.on) : [], doing: (s.activity ?? []).flatMap((a) => tokensOf(a.word)), soul: s, doingSaid: doingOf(s) };
}

/** #6457: an activity row's words: its kind's entry's (the activity's kind without `_activity`: its name, card and own
 *  words), its activity word (`doing`, and souls#6800 its heads) and its members' names (`member`, `nameOf(member)`),
 *  read at each find. */
function withActivity(own, row, kinds, nameOf) {
  const k = String(row.kind ?? '').replace(/@.*$/, '').replace(/_activity$/, ''), e = kinds?.[k], word = activityWord(row.kind);
  const members = row.members.map(nameOf).filter(Boolean);
  // souls#6800: an activity's word says what it is, as a name's last word does: "a dance with Ned" is the dance before Ned
  const doing = word ? tokensOf(word) : [];
  return { ...own, kind: [...own.kind, ...kindTokens(k)], what: [...own.what, ...kindWordsOf(e)], cardWords: [...own.cardWords, ...cardWordsOf(e)],
    doing, heads: [...own.heads, ...doing], member: members.flatMap(tokensOf), act: { word, members } };
}

/** A kind entry's own words for what its things are and do (souls-entry/1): its card's category and synonyms, and its
 *  forms' names, so `find instrument` finds a piano, `find food` an apple and `find drink` a cup. They score as what
 *  the row says it is (1): below every name, id and kind. */
export function kindWordsOf(e) {
  if (!e || typeof e !== 'object') return [];
  const said = (key) => (typeof e.text?.[key] === 'string' ? e.text[key] : key);
  return [e.card?.category, ...(e.card?.synonyms ?? []).map(said), ...Object.keys(e.forms ?? {})].flatMap(tokensOf);
}
/** souls#6449: a world's words for the kinds that have no entry, by the kinds object they came with: a one-off model (Mars's
 *  folding table) goes by the entry it borrows, and its own kind's words are read beside that entry's. */
const SAID = new WeakMap(), plain = (k) => String(k ?? '').replace(/@.*$/, '');
/** #6449: `kinds` with the world's words for a kind (field 110: `eden:bench`, or `bench` for any namespace) added to its
 *  card's synonyms, which `find` reads as the word itself when it is not a key of the entry's text. */
export function withWorldWords(kinds, said) {
  const out = { ...kinds }, own = new Map([...said].filter(([k]) => /:/.test(k) && !kinds[k]).map(([k, words]) => [k, words.flatMap(tokensOf)]));
  if (own.size) SAID.set(out, own);
  for (const [k, e] of Object.entries(kinds)) {
    const words = said.get(k) ?? said.get(k.replace(/^[^:]*:/, ''));
    if (words?.length && e && typeof e === 'object') out[k] = { ...e, card: { ...(e.card ?? {}), synonyms: [...(e.card?.synonyms ?? []), ...words] } };
  }
  return out;
}
/** #6449: `withWorldWords`, kept: the same object back while `kinds` is the same object and the world's words the same,
 *  so `find`'s index, kept per kinds object (`INDEXES`), is built again only when field 110 changed. */
export function keptWorldWords() {
  let base = null, key = null, out = null;
  return (kinds, said) => {
    const k = said?.size ? JSON.stringify([...said]) : '';
    if (kinds !== base || k !== key) { base = kinds; key = k; out = k ? withWorldWords(kinds, said) : kinds; }
    return out;
  };
}
/** K48 (#6192): the everyday words a kind's own card says of its things, what they are for and how they are used
 *  ("post a letter in its slot", "climb on one and go round"): its card sentence and its how-tos. */
export function cardWordsOf(e) {
  if (!e || typeof e !== 'object' || !e.text) return [];
  const t = e.text, lines = [typeof e.card?.text === 'string' ? t[e.card.text] : null, ...Object.entries(t).filter(([k]) => k.startsWith('howto')).map(([, v]) => v)];
  return [...new Set(lines.filter((s) => typeof s === 'string').flatMap(tokensOf).filter((w) => !/^\d+$/.test(w)))];
}

/** K48: each kind entry's name and the words of what it offers (its acts, its card, its own words), once per kinds. */
const USES = new WeakMap();
/** At most this many kinds name what a use is offered by. */
const OFFERING = 6;
/** K48 (#6192): the names of the kinds whose entries offer every word of `q` (their acts, card or own words), as words:
 *  "wash hands" → sink, washbasin. Kinds whose name is a word of `q` are left out (that is the reading itself). */
export function offering(kinds, q) {
  if (!kinds || !q.length) return [];
  let uses = USES.get(kinds);
  if (!uses) USES.set(kinds, (uses = Object.entries(kinds).map(([k, e]) => ({ name: kindTokens(k), use: [...new Set([...verbsOf(e).flatMap(tokensOf), ...cardWordsOf(e), ...kindWordsOf(e)])] }))
    .filter((u) => u.name.length && !/\d/.test(u.name.join(' ')))));
  const out = [], seen = new Set();
  for (const u of uses) {
    if (out.length >= OFFERING) break;
    const said = u.name.join(' ');
    if (seen.has(said) || u.name.some((w) => q.includes(w)) || !q.every((w) => hit(w, u.use))) continue;
    seen.add(said);
    out.push(u.name);
  }
  return out;
}

/** souls#8866: an `eden:place`'s kind of place, a kind's name (import-eden's F_PLACE_KIND). */
const F_PLACE_KIND = 15;
/** souls#8866: the kinds whose entries say their things are ways (the category `path`), each with the words that ask for
 *  one (its name and its own words), once per kinds. */
const WAY_KINDS = new WeakMap();
function wayKindsOf(kinds) {
  let ways = WAY_KINDS.get(kinds);
  if (!ways) WAY_KINDS.set(kinds, (ways = new Map(Object.entries(kinds).filter(([, e]) => e?.card?.category === 'path').map(([k, e]) => [k, [...kindTokens(k), ...kindWordsOf(e)]]))));
  return ways;
}
/** souls#8866: the words that ask for the way a row is, or undefined when it is none: by its kind; a named place's, by the
 *  kind of place the world says it is. */
function wayWordsOf(row, ways) {
  const kind = row.kind, f = /:place$/.test(kind ?? '') ? row.fields : null, of = f?.get(F_PLACE_KIND) ?? f?.get(BigInt(F_PLACE_KIND));
  return ways.get(typeof of === 'string' ? of.replace(/@.*$/, '') : row.entry ?? kind);
}
/** souls#8866: in `out` (ranked rows, changed in place), each way the words `q` do not ask for is marked `after` and scores
 *  no more than the best row that is no way and is called by the same of the words; where the way's name ends on the
 *  word wanted (`headed`), so must that row's. A way with no such row stands as it is. */
function placesFirst(out, q, kinds, headed) {
  const ways = wayKindsOf(kinds);
  if (!ways.size) return;
  const asked = new Map(out.map((r) => [r, wayWordsOf(r.row, ways)])), best = new Map();
  const called = (w, r) => hit(w, r.w.name) || hit(w, r.w.alias);
  for (const [r, words] of asked) {
    if (!words || q.some((w) => hit(w, words))) continue;
    const by = q.filter((w) => called(w, r)), ends = headed(r), key = `${ends} ${by.join(' ')}`;
    if (!by.length) continue;
    if (!best.has(key)) best.set(key, out.reduce((s, o) => (o.s > s && !asked.get(o) && by.every((w) => called(w, o)) && (!ends || headed(o)) ? o.s : s), 0));
    const most = best.get(key);
    if (most) { r.after = true; r.s = Math.min(r.s, most); }
  }
}

/** Where a row is, by the names above it: the nearest three that are names, not a kind and number the copy gave a
 *  nameless node (`floor 844`, `ground 1`), so a bookcase is `Living, eden-house-1`; nothing but those, the nearest two. */
export function placeName(path) {
  const named = path.filter((n) => !/^[a-z_]+ \d+$/.test(n));
  return (named.length ? named.slice(-3) : path.slice(-2)).reverse().join(', ');
}

/** souls#6453: a row's path as one line: the names above it (`up`, nearest first, as `chainOf` or `upOf` give them),
 *  outermost first, nameless levels (a kind and number) left out, then its own name, joined by " / ". */
export function pathOf(up, row) {
  return [...(up ?? [])].reverse().filter((u) => u.name && !counted(u)).map((u) => u.name).concat(row.name).join(' / ');
}
/** souls#6452: the parts of words that are a path (" / " or " > ", spaced), outermost first; null when they are not one. */
export function pathParts(words) {
  const parts = String(words ?? '').split(/\s+[/>]\s+/).map((p) => p.trim());
  return parts.length > 1 && parts.every(Boolean) ? parts : null;
}
/** souls#6452: how many of a path's earlier parts (`parts`, outermost first) a row's chain (`up`, nearest first) holds in
 *  order, each as a whole name or alias of one level, levels left out allowed: all of them when the row fits. */
export function pathHeld(parts, up) {
  const levels = [...(up ?? [])].reverse();
  let k = 0;
  for (let i = 0; i < levels.length && k < parts.length; i++) {
    if ([levels[i].name, ...(levels[i].aliases ?? [])].some((n) => samePart(parts[k], n))) k++;
  }
  return k;
}
/** A path's part names a level when their words are the same (`tokensOf`, as `nameIn` compares), or, for a part of
 *  stop words only, the same folded text. */
const samePart = (part, name) => {
  const a = tokensOf(part), b = tokensOf(name);
  return a.length ? a.length === b.length && a.every((w, i) => w === b[i]) : fold(part).trim() === fold(name).trim();
};

/**
 * The copy's rows by their words, for `find` on a Map of rows (`rowsOf`): each word's stem names the rows holding it
 * in any field, so a find scores only the rows its words can hit, not every row (Eden's 9,588 scored at each find held
 * the daemon's loop 0.1 to 0.4 s, 26 Nov 2026). A row's words count its kind's (`kindWordsOf`) as what it is. Kept per
 * kind entries; a changed copy's Map is followed by its rows that changed (`rowsOf` gives the same row for a node
 * that did not), so an index is built once, a slice a turn, and then changed by what a sync changed. A Map given is
 * never changed after (`rowsOf` gives a new one).
 */
const INDEXES = new WeakMap(), NO_KINDS = {};
/** Rows indexed in one turn of the loop while an index is first built: Eden's whole copy at once held it for 0.3 s on
 *  a quiet machine and 1 s on a loaded one, right as its first sync ended. */
export const INDEX_SLICE = 1000;
/** How long an index is kept after the last find that read it (soulsimulation/soulsimulation#6444, S1): Eden's, with
 *  the rows' words, is about 46 MB, held by every Soul that had searched once until its process ended. The next find builds
 *  it again (0.1 s in place of 0.01). */
export const INDEX_KEEP_MS = 600_000;
/** Whether an index is kept for these kind entries (being built counts). */
export const indexKept = (kinds) => INDEXES.has(kinds ?? NO_KINDS);
let indexGone = () => {};
/** `f` is called when an index was let go: its memory goes back only with a whole collection (`heap.mjs`). */
export const whenIndexGoes = (f) => { indexGone = f; };
/** Lets the index of `slot`, and the rows' words, go once no find has read it for INDEX_KEEP_MS. The timer holds neither:
 *  entries that are replaced (field 110 changed) take their index along at once, as before, and the words go then too. */
function keepIndex(slot, x) {
  const at = new WeakRef(slot);
  clearTimeout(x.going);
  x.going = setTimeout(() => { const kept = at.deref(); if (kept) INDEXES.delete(kept); WORDS = new WeakMap(); indexGone(); }, INDEX_KEEP_MS);
  x.going.unref?.(); // it never keeps a process alive
}
/** The index of `rows`, or null while it is first built, a slice a turn (`find` then reads the rows one by one). */
function indexOf(rows, kinds) {
  const slot = kinds ?? NO_KINDS;
  let x = INDEXES.get(slot);
  if (x) keepIndex(slot, x);
  if (x?.rows === rows) return x;
  if (!x) {
    INDEXES.set(slot, (x = { rows: null, going: null, byStem: new Map(), words: new Map(), names: new Map(), cardStem: new Map(), cardWords: new Map(), owners: new Map(), of: new Map(), kindWords: new Map(), souls: new Set(), acts: new Set(), kids: new Map() }));
    keepIndex(slot, x);
    const list = [...rows.values()];
    let i = 0;
    const slice = () => {
      for (const end = Math.min(list.length, i + INDEX_SLICE); i < end; i++) add(x, list[i], kinds, rows);
      if (i < list.length) setImmediate(slice);
      else x.rows = rows;
    };
    if (list.length <= INDEX_SLICE) { slice(); return x; }
    setImmediate(slice);
    return null;
  }
  if (x.rows === null) return null; // still being built
  const was = x.rows;
  for (const [id, row] of rows) {
    const old = was.get(id);
    if (old === row) continue;
    if (old) drop(x, old);
    add(x, row, kinds, rows);
  }
  for (const [id, old] of was) if (!rows.has(id)) drop(x, old);
  x.rows = rows;
  return x;
}
const FIELDS = ['name', 'gives', 'id', 'alias', 'use', 'kind', 'up', 'state', 'holding', 'on', 'doing', 'member', 'verb', 'what'];
/** K10: the fields holding names: the words a misspelt word is read as (never a kind's, a description's or a use's
 *  words, #6448). */
const NAMES = ['name', 'alias', 'up'];
function add(x, row, kinds, rows) {
  const w = withKind(row, kinds, x.kindWords, rows);
  x.of.set(row, { w });
  for (const f of FIELDS) for (const word of w[f] ?? []) { put(x.byStem, stem(word), row); put(x.words, word, row); }
  for (const f of NAMES) for (const word of w[f]) put(x.names, word, row);
  for (const word of [...w.cardWords, ...w.letWords]) { put(x.cardStem, stem(word), row); put(x.cardWords, word, row); }
  if (row.scale === 'building' || row.scale === 'place') { const k = w.name.join(' '); if (k && !x.owners.has(k)) x.owners.set(k, row); }
  // #6456: what a Soul's facts are read from at each find (`aroundOf`): the bodies, the activities, each row's children
  if (row.scale === 'soul') x.souls.add(row);
  if (row.members) x.acts.add(row);
  if (row.parent != null) put(x.kids, row.parent, row);
}
function drop(x, row) {
  const at = x.of.get(row);
  if (!at) return;
  x.of.delete(row);
  for (const f of FIELDS) for (const word of at.w[f] ?? []) { take(x.byStem, stem(word), row); take(x.words, word, row); }
  for (const f of NAMES) for (const word of at.w[f]) take(x.names, word, row);
  for (const word of [...at.w.cardWords, ...at.w.letWords]) { take(x.cardStem, stem(word), row); take(x.cardWords, word, row); }
  if (x.owners.get(at.w.name.join(' ')) === row) x.owners.delete(at.w.name.join(' '));
  x.souls.delete(row);
  x.acts.delete(row);
  if (row.parent != null) take(x.kids, row.parent, row);
}
// A word most rows hold once is kept as that row alone, and as a set once a second row holds it.
const put = (m, k, row) => { const s = m.get(k); if (s === undefined) m.set(k, row); else if (s instanceof Set) s.add(row); else if (s !== row) m.set(k, new Set([s, row])); };
const take = (m, k, row) => { const s = m.get(k); if (s === row) m.delete(k); else if (s instanceof Set && s.delete(row) && !s.size) m.delete(k); };
const each = (s) => (s === undefined ? [] : s instanceof Set ? s : [s]), eachOf = each;
/** The rows a word can hit (`hit`): those holding a word of its stem, or, for a word that may (`begins`), a word it begins. */
function rowsHit(x, q, into, card = false) {
  for (const row of each(x.byStem.get(stem(q)))) into.add(row);
  const b = begins(q);
  if (b) for (const [word, rs] of x.words) if (word.startsWith(q)) for (const row of each(rs)) into.add(row);
  if (card) {
    for (const row of each(x.cardStem.get(stem(q)))) into.add(row);
    if (b) for (const [word, rs] of x.cardWords) if (word.startsWith(q)) for (const row of each(rs)) into.add(row);
  }
  return into;
}

/** The rows the words find, best first (then nearest, then by name), at most `limit`, and how many more there were.
 *  A labelled part whose thing is away is never found (`partAway`; `spot(id)`, when given, is where a node is, µm).
 *  `rows` is the rows' list, or the copy's Map of rows by id (`rowsOf`), which is searched by its words (`indexOf`).
 *  `metres(row)`, when given, is how far the row is from the asker: each found row carries it (world-wide, no radius).
 *  `kinds`, the kind entries by kind, adds each kind's words (`kindWordsOf`). `self`, the asking Soul's id (#6190): its
 *  own body is never found, nor named as nearest ("somewhere to sit" is never the body that asks). */
export function find(given, words, opts) {
  const rows = given instanceof Map ? given : [...given]; // read twice here, and an iterator gives its rows once
  const said = String(words ?? ''), all = rows instanceof Map ? rows : new Map(rows.map((r) => [r.id, r])), one = boundTo(said, all, { ...opts, fits: fitsBy(opts?.kinds) });
  const none = (why) => ({ found: [], note: `${why[0].toUpperCase()}${why.slice(1)}.`, wrong_id: why });
  if (one?.wrong) return none(one.wrong);
  // soulsimulation/soulsimulation#11396: a name said with its id is that very thing, and no other is an answer; a thing said to be in, on
  // or of one said with its id ("the cup on Table (<id>)") is looked for there alone
  if (one && !one.of) {
    const { found, note } = search(all, one.row.id, { ...opts, limit: 1 });
    return { found: found.filter((f) => f.id === one.row.id), ...(note && !found.length ? { note } : {}) };
  }
  // near one is told by where things are, which an act does not ask
  if (one && !(NEAR.test(one.of) && opts?.spot)) {
    // all the words, then those before the place ("the cup from"): in its parts, else in all that is in it
    const its = [one.of, one.what].filter(Boolean).flatMap((w) => [[w, { within: new Set([one.row.id]) }], [w, { in: one.row.id }]]);
    let a = null;
    for (const [w, how] of its) { const b = search(all, w, { ...opts, ...how }); if (b.found.length && !b.unmatched?.length) { a = b; break; } if (b.found.length || !a) a = b; }
    return a.found.length ? a : none(`nothing in, on or of ${nameSaid(one.row.name, 'that')} (${one.row.id}) goes by ${nameSaid(one.of)}`);
  }
  return said.length > WORDS_MOST ? { ...search(rows, said.slice(0, WORDS_MOST), opts), cut: WORDS_MOST } : search(rows, said, opts);
}
/** For `boundTo`: whether the search finds row `r` itself by `words`, with none left over: by a word of its kind ("the seat"), in the plural, an accent left out. */
export const fitsBy = (kinds) => (r, words) => { const a = search(new Map([[r.id, r]]), words, { kinds, limit: 1 }); return a.found.length > 0 && !a.unmatched?.length; };
/** #6350: the words are read up to this many characters (a longer ask answers `cut`); the note echoes at most `ECHO`. */
const WORDS_MOST = 400, ECHO = 120;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** #6350: a find's row count: a whole number from 1 to 50, or the default when none is asked for; else the refusal. */
export const findLimit = (n) => (n == null ? 8 : Number.isInteger(n) && n >= 1 && n <= 50 ? n : { ok: false, code: 'find.limit', detail: 'limit is 1 to 50' });
function search(rows, asked, opts = {}) {
  const { limit = 8, within, metres, kinds, kindRows = false, in: place = null, verb = null, state = null, self = null, hour = null, spot = null, path: paths = false, joins = null, parts: partsAsked = false, byUse = true, toUse = false, notMine = null } = opts;
  // souls#6452: a path is read as its last part, kept to the rows whose chain holds the parts before it
  const parts = pathParts(asked), { nearest, words } = nearestSaid(pointed(parts ? parts.at(-1) : asked)), before = parts ? parts.slice(0, -1) : null;
  // #6450: a part its thing left behind is passed over as the asker's own body is (`spot`: where a node is, µm)
  const mine = (row) => (self != null && (row.id === self || row.soul === self)) || partAway(rows, row, spot);
  // #6062: an id given whole (a row's, or a Soul's for its body, as `memory` names people) is that row, first.
  const canI = I_CAN.test(words), said0 = tokensOf(canI ? words.replace(I_CAN, ' ').replace(WHICH, ' ') : words), kindWords = new Map(), whole = String(asked ?? '').trim();
  // #6456: a person word asks for people: it and the words that only join the question are taken out, and only
  // Souls' bodies are answered
  // #6457: a join word or "what is on" asks for activities: those words are taken out, and only activities answered
  const joining = !parts && said0.some((w) => JOIN.has(w)), acts = joining || (!parts && ON.test(words));
  const people = !acts && !parts && said0.some((w) => PEOPLE.has(w));
  const q = acts ? said0.filter((w) => !JOIN.has(w) && !ON_JOIN.has(w)) : people ? said0.filter((w) => !PEOPLE.has(w) && !PEOPLE_JOIN.has(w)) : said0;
  // K09a: `--in <place>` keeps the rows inside that place (its id, or its name or an alias exactly), `--verb <v>` the
  // rows whose kind offers that act word exactly; either alone lists them.
  const inside = String(place ?? '').trim(), does = String(verb ?? '').trim().toLowerCase(), filters = [];
  const isPlace = (u) => u.id === inside || fold(u.name) === fold(inside) || (u.aliases ?? []).some((a) => fold(a) === fold(inside));
  if (inside) filters.push((row, w, up) => up.some(isPlace));
  if (does) filters.push((row, w) => (w.verbs ?? []).includes(does));
  // K09b: `--state <word>` the rows whose state reads that word exactly ("free", "lit", "quiet_piano")
  const is = String(state ?? '').trim().toLowerCase().replace(/\s+/g, '_');
  if (is) filters.push((row, w) => (w.states ?? []).some((s) => s.word === is));
  if (people) filters.push((row) => row.scale === 'soul' || (q.length && row.members));
  if (acts) filters.push((row) => row.members && (!joining || Boolean(joins?.(row)?.join)));
  // souls#6869: asked by what to do ("something to read", "somewhere to have a bath"), a row is found by what it is
  // used for: the word after "to" (`useWordOf`), or that word said another way (`SAME`), is one of its uses, of its
  // kind's words (its acts, its card and how-tos, its own words for what it is) or its kind; its name alone is not
  // enough (a room called "Bath" is no bath). In this reading a kind's card words count for every word.
  const use = byUse && kinds && !parts && !people && !acts ? useWordOf(words) : null, usedFor = use ? [use, ...(SAME.get(stem(use)) ?? []).flat()] : null;
  // soulsimulation/soulsimulation#12046: something to use is never another Soul, whose body sits and lies down too, unless the words name that Soul
  if (usedFor || toUse) filters.push((row, w) => row.scale !== 'soul' || q.some((word) => hit(word, [...w.name, ...w.alias, ...w.id], false)));
  if (usedFor) filters.push((row, w) => usedFor.some((u) => USED.some((f) => hit(u, (f === 'card' ? w.cardWords : f === 'lets' ? w.letWords : w[f]) ?? [], f !== 'lets'))));
  if (!q.length && !filters.length) return { found: [], note: 'Say what to find.' };
  // soulsimulation/soulsimulation#11537: asked for what this Soul can do ("doors I can lock"), a thing whose act only another may do is no answer
  let yours = false;
  const others = new Map(), barred = !notMine || !(does || canI) ? () => null : (row, w) => {
    const acts = (w.verbs ?? []).filter((v) => (does ? v === does : q.some((word) => hit(word, tokensOf(v))))), why = acts.map((v) => notMine(row, v));
    if (why.length && !why.every(Boolean)) yours = true;
    return why.length && why.every(Boolean) ? { act: acts[0].replaceAll('_', ' '), whose: why[0].whose } : null;
  };
  const map = rows instanceof Map ? rows : null, x = map ? indexOf(map, kinds) : null;  // K16: the places holding rows by their outlines
  const ins = map ? insideOf(map) : null;
  const list = map || Array.isArray(rows) ? rows : [...rows];
  const each = () => (list instanceof Map ? list.values() : list);
  // #6456: what a Soul's body's facts are read from (the bodies, the activities, each row's children), once a find
  let around = null, rowsBy = map;
  const aroundNow = () => {
    if (around) return around;
    rowsBy ??= new Map([...each()].map((r) => [r.id, r]));
    return (around = aroundOf(rowsBy, x ? { kinds, self, hour, souls: [...x.souls], acts: [...x.acts], kids: (id) => [...eachOf(x.kids.get(id))] } : { kinds, self, hour }));
  };
  const soulRows = () => aroundNow().souls;
  /** "Something to eat", and nothing found (`out`) is it or gives it now: that in one sentence, with what has run out and the
   *  nearest that could help (a stove); undefined where a row does, and for a use no kind gives a thing for. */
  const noneGives = (out) => {
    if (!GIVEN_ASKED.test(fold(words)) || out.some((r) => canNow(infoOf(r.row).w, usedFor)) || !Object.values(kinds).some((e) => givesOf(e, kinds).some((g) => usedFor.some((u) => hit(u, g.does, false))))) return undefined;
    const at = (r) => `${nameSaid(r.row.name)}${Number.isFinite(r.m) ? ` (${Math.round(r.m)} m)` : ''}`;
    // a thing that gives it and that the other words leave out ("to wear on my head", "in the library") is named: it is there
    let giver = null;
    for (const row of each()) {
      if (!row || (within && !within.has(row.id)) || mine(row)) continue;
      const { w } = infoOf(row), m = canNow(w, usedFor) ? metresOf(row, w) : null;
      if (m !== null && (!giver || m < giver.m)) giver = { row, m };
    }
    if (giver) return `Nothing that fits all of these words gives you something to ${use} now; the nearest that does is ${at(giver)}.`;
    const near = [...out].sort((a, b) => a.m - b.m), ran = near.find((r) => r.w.gone.some((g) => usedFor.some((u) => hit(u, g.does, false)))), helps = near.find((r) => !r.w.gone.length);
    const more = [...(ran ? [`${at(ran)} has run out`] : []), ...(helps ? [`the nearest that could help is ${at(helps)}`] : [])];
    return `Nothing here gives you something to ${use} now${more.length ? `: ${more.join(', and ')}` : ''}.`;
  };
  /** Whether what a row's words `w` say it lets one do, or gives now, is the use asked for. */
  const canNow = (w, q) => hit(use, w.verb) || [use, ...q].some((u) => hit(u, w.letWords, false));
  /** #6457: the activity rows, read at each find as the bodies are. */
  const actRows = () => aroundNow().acts;
  /** A member by its body's name (`you` for the asker). */
  const memberName = (m) => {
    const by = (aroundNow(), rowsBy);
    return self != null && (m.soul === self || by.get(m.body)?.soul === self) ? 'you' : by.get(m.body)?.name ?? soulRows().find((r) => r.soul === m.soul)?.name ?? null;
  };
  /** #6457: an activity is as far as the nearest of its node and its members' bodies. */
  const metresOf = (row, w) => {
    if (!metres) return Infinity;
    if (!w?.act) return metres(row) ?? Infinity;
    const by = (aroundNow(), rowsBy);
    return Math.min(metres(row) ?? Infinity, ...row.members.map((m) => (by.get(m.body) ? metres(by.get(m.body)) ?? Infinity : Infinity)));
  };
  /** How far a part is, and which way (null: none to speak of): its own slot or point, for one swing of two is the nearer; else its thing's (`m`). */
  const farOf = (row, entry, p, m) => {
    const at = p.slot ? laidSlot(row, p.part.slot, entry) ?? entry.slots?.[p.slot]?.at_mm?.map((c) => c * 1000) : entry.points?.[p.point]?.at_mm?.map((c) => c * 1000);
    const own = Array.isArray(at) && at.length === 3 ? metres?.at?.(row, at) : null;
    return own ? { m: own.m, dir: own.dir ?? null } : { m };
  };
  /** Which way it is, beside those metres: `metres`'s own `dir`, of the nearest for an activity. */
  const dirOfRow = (row, w) => {
    const d = !metres?.dir ? undefined : !w?.act ? metres.dir(row) : nearestOf(metres, [row, ...row.members.map((m) => rowsBy?.get(m.body)).filter(Boolean)]).dir;
    return d ? { dir: d } : {};
  };
  /** A row's words and what it is in (K16: its tree's joined with the places holding it), kept for this find. */
  const info = new Map(), infoOf = (row) => {
    let r = info.get(row);
    if (!r) {
      // #5010: with the index, a body is known by the index's bodies, so a row that is none is not read for it
      const soul = x ? x.souls.has(row) : row.scale === 'soul';
      let chain = chainOf(map, ins, row), own = soul ? withKind(row, kinds, kindWords, (aroundNow(), rowsBy), around) : x?.of.get(row)?.w ?? withKind(row, kinds, kindWords, map);
      // #6457: an activity is where its first member stands, by that body's chain
      if (!soul && (x ? x.acts.has(row) : row.members)) {
        aroundNow();
        own = withActivity(own, row, kinds, memberName);
        const lead = row.members.map((m) => rowsBy.get(m.body)).find(Boolean);
        if (lead) chain = chainOf(map, ins, lead) ?? upOf(lead);
      }
      info.set(row, (r = { up: chain ?? upOf(row), w: chain ? withChain(own, chain) : own }));
    }
    return r;
  };
  const wordsOfRow = (row) => infoOf(row).w;
  /** K16: the rows held by the places a word names. */
  const namedBy = (w) => (ins ? [...ins.places.values()].filter((g) => hit(w, placeWordsOf(g.row))) : []);
  let hidden = 0, missed = null;
  // K10: the word that says what is wanted: the last before "in", "at", "on", "of" ("the fridge in the kitchen")
  const head = tokensOf(fold(words).split(WHERE_SAID)[0]).at(-1) ?? q.at(-1);
  /** The rows a word hits, by the index, kept for this find. */
  const hitBy = new Map(), hitsOf = (w, card = false) => {
    const key = card ? `card ${w}` : w;
    let s = hitBy.get(key);
    if (!s) {
      hitBy.set(key, (s = rowsHit(x, w, new Set(), card)));
      for (const g of namedBy(w)) for (const id of ins.holds(g.id)) s.add(map.get(id));
    }
    return s;
  };
  /** The rows the words `q` find, scored; `h` is the word that says what is wanted. `every` (K10's other readings):
   *  only the rows holding a word each word hits, so a reading costs no more than its rarest word's rows. `named`
   *  (K48's reading of a use as the kinds that offer it): the words name what a row is, so a row's uses are not read
   *  (#6448: "a bicycle" read as a bike is no worktop whose use is "fix bikes"). */
  const rank = (q, h = head, every = false, card = false, named = false) => {
    const out = [];
    card ||= Boolean(usedFor);
    hidden = 0;
    // A row any word scores holds a word each of them hits, and a whole name standing in the words holds one of them:
    // the rows no word hits score nothing, and are passed by without reading them.
    let hits = null;
    if (x && q.length && every) {
      const sets = q.map((w) => hitsOf(w, card)).sort((a, b) => a.size - b.size);
      hits = [...sets[0]].filter((row) => sets.every((s) => s.has(row)));
      // #6456: a Soul's facts are read at each find, not from the index: every body is scored; #6457: every activity
      hits.push(...soulRows().filter((row) => !hits.includes(row)), ...actRows().filter((row) => !hits.includes(row)));
    } else if (x && q.length) {
      hits = new Set();
      for (const w of q) rowsHit(x, w, hits, card);
      // K16: a row the words score holds every word, in its own words or a holding place's: so the rows held by the
      // places one word names are enough, the word whose places hold fewest (none, when a word names no place)
      let fewest = null;
      for (const w of q) {
        const named = namedBy(w), n = named.reduce((s, g) => s + ins.holds(g.id).length, 0);
        if (!fewest || n < fewest.n) fewest = { named, n };
        if (!n) break;
      }
      for (const g of fewest.named) for (const id of ins.holds(g.id)) hits.add(map.get(id));
      for (const row of soulRows()) hits.add(row);
      for (const row of actRows()) hits.add(row);
    }
    // #6456: people are asked for: only the bodies are read (#6457: and, asked for by what they are, the activities)
    if (people && x) hits = hits ? [...hits].filter((row) => row?.scale === 'soul' || (q.length && row?.members)) : soulRows();
    // #6457: activities are asked for: only they are read
    if (acts) hits = hits ? [...hits].filter((row) => row?.members) : actRows();
    for (const row of hits ?? each()) {
      if (!row || (within && !within.has(row.id)) || mine(row)) continue;
      const { w: all, up } = infoOf(row), own = does ? byVerb(all, does) : all, w = usedFor ? { ...own, card: own.cardWords, lets: own.letWords } : card ? { ...own, card: own.cardWords } : named ? { ...own, use: [] } : own;
      if (filters.length && !filters.every((f) => f(row, w, up))) continue;
      // #6457: with a person word, an activity is answered when the words name what it is, not only where it is
      if (people && row.members && !q.some((word) => ACT.has(fieldOf(word, w)))) continue;
      let s = 1, fit = null;
      if (q.length) {
        // An alias is another name (K17, #6068): one the words are in full, or hold whole, counts as the name does
        const said = q.join(' '), full = w.names.some((n) => n.join(' ') === said), named = Math.max(...w.names.map((n) => nameIn(q, n)));
        const own = score(q, w);
        const placed = inScore(q, w);
        s = row.id === whole || row.soul === whole ? 1000 : Math.max(full ? 100 + own : named ? 50 + named : own, placed);
        if (metres) fit = { full, placed: placed > 0, ...sortOf(q, h, row, w, head) };
        // K10: every word in its name ("fridge in eden house 1" and eden-house-1-fridge) counts as a name standing whole
        if (s && s < 100 && q.length > 1 && own >= 5 * q.length) s = Math.max(s, 50 + q.length);
        // K10: the word a name ends on says what it is: "the library" is the library before the library's dome
        if (s && s < 1000 && h && w.heads.some((n) => sameHead(n, h, head))) s += HEAD;
        // K10: a name that says otherwise: "swimming pool" is not the pond called "swimming pond" whose kind says "pool"
        else if (s && s < 100 && otherwise(q, h, w)) s = 0;
        // K48: a thing named as a building or place and more ("lab-pond-hall-door-1"), none of the more asked for,
        // comes after that building: "the hall you can close" is a hall, not a hall's door
        else if (s && s < 1000 && x && partNamed(x.owners, row, w, q)) s = Math.max(0.5, s - PART);
        // souls#6869: asked by what to do, a thing whose kind offers that act ("lie": a bed) comes before one whose
        // card only says the word (a sofa's "lie back")
        if (s && s < 1000 && usedFor) { const can = canNow(w, q); s += can ? ACTS : w.gone.length ? -ACTS : 0; if (fit) fit.sort = can && canNow({ ...w, letWords: [...(w.ownLets ?? []), ...handed(w).flatMap((g) => g.does)] }, POSTURES.includes(use) ? [] : q); }
      }
      // a path's last part names the thing itself: a word of it at least is the row's own, not only of what the row is in, or all
      // that stands in a place would answer to that place's name
      if (s && before && q.length && !q.some((word) => fieldOf(word, { ...w, up: [] }))) continue;
      // souls#6452: a path's earlier parts in what the row is in, in order; else it is passed over, and how far it fit kept
      if (s && before) { const k = pathHeld(before, up); if (k < before.length) { if (!missed || k > missed.k) missed = { k, out: [] }; if (k === missed.k) missed.out.push({ s, row, w, up, m: metresOf(row, w) }); continue; } }
      const not = s ? barred(row, w) : null;
      if (not) { others.set(row.id, { row, w, up, not, m: metresOf(row, w) }); continue; }
      // #5926: a creator's kind record (`souls:kind`) is no place or thing; it shows only when asked for.
      if (s && !kindRows && isKindRow(row)) hidden++;
      else if (s) out.push({ s, row, w, up, m: metresOf(row, w), k: q.length ? kindToo(q, w) : 0, fit });
    }
    if (kinds && q.length) placesFirst(out, q, kinds, (r) => Boolean(h) && r.w.heads.some((n) => sameHead(n, h, head)));
    // Best first (`order`).
    return out.sort(order);
  };
  /** souls#6451: a thing's children, and the name of who or what is in a slot (`you` for the asker). */
  const kidsOf = (id) => (x ? eachOf(x.kids.get(id)) : [...each()].filter((r) => r.parent === id));
  const holder = (r) => (self != null && r.soul === self ? 'you' : r.name);
  /** souls#6451: the parts the words name (`partSplits`) of the best things their other words name (`NAMING`), each
   *  scored as its thing and its own words (`partScore`); never stored, and no row. */
  const partsFound = (loose) => {
    const v = partWordsOf(kinds), kept = hidden, best = new Map();
    for (const [P, T] of partSplits(words, q, loose)) {
      if (!P.some((w) => namesAPart(w, v))) continue;
      const things = rank(T, T.at(-1), true).filter((t) => !t.row.members && t.row.scale !== 'soul' && T.some((w) => NAMING.has(fieldOf(w, t.w)))).slice(0, PART_THINGS);
      // the words that name a part but name its thing too ("the bunk in the barn loft": a bunk) ask for the thing
      const said = P.filter((w) => !STATE_SAID.has(w));
      for (const t of things) {
        if (said.every((w) => hit(w, t.w.name) || hit(w, t.w.alias) || hit(w, t.w.kind))) continue;
        const entry = kinds[t.row.entry ?? t.row.kind];
        for (const p of thingParts(t.row, entry, kidsOf, holder)) {
          const s = partScore(P, p, P.at(-1));
          if (s && !(best.get(p.id)?.s >= t.s + s)) best.set(p.id, { s: t.s + s, row: t.row, w: t.w, up: [{ id: t.row.id, name: t.row.name, scale: t.row.scale ?? 'thing', by: 'part' }, ...t.up], ...farOf(t.row, entry, p, t.m), part: p });
        }
      }
    }
    hidden = kept;
    return [...best.values()];
  };
  let out = rank(q), used = q, unmatched = [], read = [], near = null, known = null, names = null;
  // souls#7175: "X with Y" ("the counter with the kettle on it", "the desk with the lamp in the library"): the things X
  // (and any words after Y that say where) names that hold a thing Y names, best first; they are what is meant
  if (!parts && !people && !acts && q.length > 1) {
    const m = WITH_SPLIT.exec(fold(words)), [y, ...where] = m ? m[2].split(WHERE_SAID) : [];
    const a = m ? tokensOf([m[1], ...where].join(' ')).filter((w) => !SOFT.has(w)) : [], b = m ? tokensOf(y).filter((w) => !SOFT.has(w)) : [];
    if (a.length && b.length) {
      const holding = [];
      for (const o of rank(a, a.at(-1))) {
        if (o.row.scale !== 'thing' || o.w.soul || o.w.act) continue;
        const held = [...kidsOf(o.row.id)].filter((k) => k && !k.soul && k.scale === 'thing' && b.every((w) => hit(w, tokensOf(k.name))));
        if (held.length) holding.push({ ...o, w: { ...o.w, holding: held.flatMap((k) => tokensOf(k.name)) } });
      }
      if (holding.length) { out = holding; used = [...a, ...b]; unmatched = q.filter((w) => !used.includes(w)); }
    }
  }
  // souls#6451: the named parts of the things the words name, scored as their thing and their own words, below their thing
  if (partsAsked && kinds && q.length && !parts && !people && !acts && !does && !is) {
    // a thing and its part said with no "of" are read only when no row holds every word (a whole name standing in them is not)
    const found = partsFound(!out.slice(0, PART_THINGS).some((r) => score(q, r.w) > 0));
    if (found.length) out = [...out, ...found].sort(order);
  }
  // souls#6452: the last part found rows, and none is under the path: nothing, and the part that failed is named
  const offPath = before && !out.length && missed;
  /** Every word the rows hold (K10), and every word of their names, each read once a find. */
  const vocab = () => (known ??= x ? [...x.words.keys()] : [...vocabOf(each(), wordsOfRow, FIELDS)]);
  const nameWords = () => (names ??= x ? [...x.names.keys()] : [...vocabOf(each(), wordsOfRow, NAMES)]);
  /** Whether a row holds a word `w` hits (`hit`). */
  const held = (w) => (x ? x.byStem.has(stem(w)) || (begins(w) && vocab().some((k) => k.startsWith(w))) || [...soulRows(), ...actRows()].some((r) => hit(w, FIELDS.flatMap((f) => wordsOfRow(r)[f] ?? []))) : vocab().some((k) => hit(w, [k])));
  // K10: no row holds every word: forgive (a word misspelt or said another way, a state, a stray word), and say how.
  // Not while a Map's index is first built: each other reading would read every row (a cold Eden find took 0.4 s).
  if (!out.length && q.length && !offPath && (x || !(rows instanceof Map))) {
    const bestOf = (t, card) => {
      let best = null;
      for (const alt of t.alts) {
        const o = rank(alt.q, alt.head, true, card, Boolean(alt.kind));
        // a kind's name read for what it offers: its things before rooms whose name says it ("kitchen: sinks")
        if (o.length) for (const r of o) r.s -= alt.cost - (alt.kind && alt.q.every((w) => hit(w, r.w.kind)) ? 1 : 0);
        if (alt.kind) o.sort((a, b) => b.s - a.s);
        if (o.length && (!best || o[0].s > best.out[0].s)) best = { out: o, alt };
      }
      return best;
    };
    const take = (best, t) => {
      out = best.out.sort(order);
      ({ q: used } = best.alt);
      unmatched = t.unmatched;
      read = best.alt.read;
    };
    // K48 (#6192): when no reading finds a row by its names and kind, the same readings again with what each kind's
    // card says its things are for ("post a letter", "wash your hands"), before the nearest names
    const tried = [], byCard = () => {
      for (const t of tried) { const best = bestOf(t, true); if (best) { take(best, t); return true; } }
      // then the things named as the kinds that offer it are named ("wash my hands": a sink, a washbasin), for things
      // whose own kind says nothing of it (a creator's mesh called a sink)
      for (const t of tried) {
        const alts = t.alts.flatMap((alt) => offering(kinds, alt.q).map((name) => ({ q: name, head: name.at(-1), cost: alt.cost + 1, kind: true, read: [...alt.read, `${alt.q.join(' ')} as ${name.join(' ')}`] })));
        const best = alts.length ? bestOf({ alts }, false) : null;
        if (best) { take(best, t); return true; }
      }
      return false;
    };
    let done = false;
    for (const t of forgiving(q, held, nameWords, head)) {
      if (t.near && byCard()) { done = true; break; }
      const best = bestOf(t, false);
      if (t.near) { if (best) near = { out: best.out, unmatched: t.unmatched }; done = true; break; }
      if (best) { take(best, t); done = true; break; }
      tried.push(t);
    }
    if (!done) byCard();
  }
  // souls#7175: a Soul named whole among words that fit it no other way ("sit with Ana", "go and find Ned"): that Soul,
  // the other words being what to do with it (`unmatched`)
  if (!out.length && q.length > 1 && !parts && !acts && (x || !(rows instanceof Map))) {
    const souls = soulRows().filter((r) => !mine(r) && wordsOfRow(r).name.length && nameStands(q, wordsOfRow(r).name));
    const said = new Set(souls.flatMap((r) => wordsOfRow(r).name)), rest = q.filter((w) => !said.has(w));
    if (souls.length && rest.length) {
      out = rank(q.filter((w) => said.has(w))).filter((o) => souls.includes(o.row)).sort(order);
      if (out.length) { used = q.filter((w) => said.has(w)); unmatched = [...unmatched.filter((w) => !said.has(w)), ...rest.filter((w) => !unmatched.includes(w))]; }
    }
  }
  // souls#7175: "X by Y" (near, beside, around, next to) that no row fits whole: the rows X names that stand within
  // NEAR_BY_M of one Y names best, nearest it first ("a free bench by the chess table", "the swing by the pond")
  if (!out.length && spot && !parts && !people && !acts) {
    const m = NEAR_SPLIT.exec(fold(words)), a = m ? tokensOf(m[1]).filter((w) => !SOFT.has(w)) : [], b = m ? tokensOf(m[2]) : [];
    if (a.length && b.length) {
      const by = rank(b, b.at(-1)), anchors = by.filter((o) => o.s === by[0].s).slice(0, NEAR_ANCHORS).map((o) => ({ row: o.row, at: spot(o.row.id) })).filter((o) => o.at);
      const close = [];
      if (anchors.length) for (const o of rank(a, a.at(-1))) {
        const p = !anchors.some((n) => n.row === o.row) && spot(o.row.id);
        if (!p) continue;
        const [d, n] = anchors.map((n) => [fromSpot(p, n.at) / 1e6, n]).sort((x, y) => x[0] - y[0])[0];
        if (d <= NEAR_BY_M) close.push({ ...o, d, n });
      }
      if (close.length) {
        out = close.sort((x, y) => x.d - y.d || y.s - x.s);
        used = a;
        unmatched = tokensOf(m[1]).filter((w) => !a.includes(w));
        read = [`near ${[...new Set(out.slice(0, limit).map((o) => nameSaid(o.n.row.name)))].join(', ')}`];
      }
    }
  }
  // `asked` false: a row shown as the nearest there is, though it passed none of the filters: its `why` claims none of them
  const shownAs = (r, asked) => {
    if (r.part) return partShown(r);
    const { row, w, up, m } = r, at = inOf(row, up), why = asked ? whyOf(used, w, up, inside, does, is) : whyOf(used, w, up);
    return { id: row.id, name: row.name, ...(row.page ? { page: row.page } : {}), kind: row.kind, ...(row.soul ? { soul: row.soul, parent: row.parent } : {}), ...(at ? { in: at } : {}), ...(parts || paths ? { path: pathOf(up, row) } : {}), ...(Number.isFinite(m) ? { metres: Math.round(m), ...dirOfRow(row, w) } : {}), ...(w.doingSaid ? { doing: w.doingSaid } : {}), ...(w.act ? activityOf(row, w.act, joins) : {}), ...(why.length ? { why } : {}) };
  };
  const shown = (r) => shownAs(r, true), nearShown = (r) => shownAs(r, false);
  // #11537: all that has the act is another's, and what else was found is found with the act left out: whose they are, and who may
  if (others.size && !yours) {
    const list = [...others.values()].sort((a, b) => a.m - b.m), some = list.slice(0, 3), rest = list.length - some.length;
    return { found: [], note: `Nothing here is yours to ${list[0].not.act}: only its owner may. ${some.map((o) => `${nameSaid(o.row.name)} ${o.not.whose ? `is ${o.not.whose}'s` : 'has no Soul as its owner'}`).join('; ')}${rest ? `; and ${rest} more` : ''}.`, near: some.map(nearShown) };
  }
  /** souls#6451: a part as `find` shows it: its id `<thing id>/<slot or point>`, its name, its thing (`of`) and that
   *  thing's slot or point apart (an id with "/" is no row's: `inspect` takes the thing's), where it is (in its thing),
   *  a slot's state and who is in it, and the act that uses it. */
  const partShown = ({ row, up, m, dir, part: p }) => {
    const at = inOf(row, up);
    return { id: p.id, name: p.name, scale: 'part', of: p.of, ...(p.slot ? { slot: p.slot } : { point: p.point }), ...(at ? { in: at } : {}),
      ...(paths ? { path: pathOf(up, p) } : {}), ...(Number.isFinite(m) ? { metres: Math.round(m), ...(dir === undefined ? dirOfRow(row) : dir ? { dir } : {}) } : {}), ...(p.state ? { state: p.state } : {}),
      ...(p.by ? { by: p.by } : {}), act: p.act, why: [`part: ${p.name}`, `of: ${row.name}`] };
  };
  // souls#6869: nothing is used for it: the words are read again as names, as any other words are
  if (usedFor && !out.length) { const a = search(rows, asked, { ...opts, byUse: false, toUse: true }), none = !a.found.length && noneGives([]); return none ? { ...a, note: none } : a; }
  // souls#6903: among rows that fit equally, a building or place comes after the rows in it
  out = heldFirst(out, used, limit);
  // souls#7237: asked for one that is free ("a free seat", `--state free`), any row the words fit will do: nearest
  // first, score and the rest of `order` only among rows as far; one the copy shows taken has no "free" and is not found
  const byNear = Boolean(metres) && (is === FREE || used.includes(FREE));
  // souls#7253: and a seat its own act walks to first: one whose kind has no form named for its places' posture (a
  // piano's stool, a swing, a boat's thwart: a seat used by its own act) is sat on by the body's own move, made where
  // the body stands, so from afar the world refuses it `out-of-reach`; it comes after every seat that walks there
  const reached = (r) => (walksTo(kinds?.[r.row.entry ?? r.row.kind]) ? 0 : 1);
  if (byNear) out = nearest ? out.sort((a, b) => a.m - b.m) : spreadNear(out.sort((a, b) => reached(a) - reached(b) || a.m - b.m), self, reached);
  // (what is near a thing named, `d`, is in order of how near that it is)
  const near1 = !byNear && metres && out[0]?.d === undefined && !people && !acts && used.length ? nearFirst(out, { nearest, q: used, use: Boolean(usedFor), reached: usedFor && POSTURES.includes(use) ? reached : () => 0 }) : null;
  if (near1) out = near1.out;
  const found = out.slice(0, limit).map(shown);
  // what it gives is taken by an act: the first answer says which
  const gives = near1?.of > 0 ? handed(out[0].w).find((g) => used.some((u) => hit(u, g.words) || hit(u, g.does, false))) : null;
  if (gives) found[0].act = `${gives.verb}:${found[0].id}`;
  const said = {
    ...(unmatched.length ? { unmatched } : {}),
    ...(read.length ? { read } : {}),
    // #6457: what is on the calendar is `whatson`'s
    ...(acts ? { help: 'what is on the calendar: `whatson`' } : {}),
  };
  if (acts && !found.length && !q.length) return { found, note: joining ? 'Nothing open to join: no activity has a free place.' : 'No activity is on.', ...said };
  if (offPath) {
    const near = missed.out.sort((a, b) => b.s - a.s || bigness(b) - bigness(a) || a.m - b.m || byName(String(a.row.name), String(b.row.name))).slice(0, 3).map(shown);
    const failed = before[missed.k], at = missed.k ? ` under "${clip(before.slice(0, missed.k).join(' / '), ECHO)}"` : '';
    return { found, note: `Nothing at "${clip(asked, ECHO)}": no "${clip(words, ECHO)}" is in anything called "${clip(failed, ECHO)}"${at}. Nearest: ${near.map((r) => nameSaid(r.path, '', Infinity)).join('; ')}.`,
      unmatched: [failed], near, ...(hidden ? { hidden: { kinds: hidden, show: '--kinds' } } : {}) };
  }
  if (!found.length && q.length) {
    // K10: nothing holds the words: say so, and the nearest names: the rows that hold the most of them, else the
    // names nearest in spelling
    const missing = near?.unmatched ?? q.filter((w) => !held(w));
    if (!near) {
      // the rows holding the most of the words, the rarest words first (each word's rows read once, by the index)
      const kept = q.filter((w) => !missing.includes(w)), n = new Map();
      for (const w of kept) for (const row of x ? hitsOf(w) : each()) if (x || hit(w, FIELDS.flatMap((f) => wordsOfRow(row)[f]))) n.set(row, (n.get(row) ?? 0) + 1);
      let most = 0;
      for (const k of n.values()) most = Math.max(most, k);
      const o = [...n].filter(([row, k]) => k === most && (kindRows || !isKindRow(row)) && (!within || within.has(row.id)) && !mine(row))
        .map(([row]) => { const i = infoOf(row); return { row, ...i, m: metresOf(row, i.w) }; })
        .sort((a, b) => bigness(b) - bigness(a) || a.m - b.m || byName(String(a.row.name), String(b.row.name)));
      if (!o.length) for (const w of missing) for (const t of spelt(w, nameWords(), true, 2)) o.push(...rank([t]).slice(0, 1));
      near = { out: o };
    }
    const nearest = near.out.slice(0, 3).map(nearShown);
    // Every word is here, but not in the place asked for: the note says so, and the names are of what is elsewhere
    const placed = inside && !missing.length ? [...each()].find(isPlace) : undefined;
    const where = !inside || missing.length ? 'here' : placed ? `in ${nameSaid(placed.name, '', NAME_SHOWN)}` : null;
    if (where === null) return { found, note: `Nothing here is called "${clip(inside, ECHO)}", so nothing is in it.`, unmatched: [clip(inside, ECHO)] };
    // #6350: the words echoed at most ECHO characters in all
    const called = clip(q.join(' '), ECHO), rest = ECHO - called.length, lacks = clip(missing.map((w) => `"${w}"`).join(', '), rest);
    return { found, note: `Nothing ${where} is called "${called}"${missing.length && rest >= 8 ? `; no name holds ${lacks}` : ''}.${nearest.length ? ` ${placed ? 'Elsewhere' : 'Nearest'}: ${nearest.map((r) => nameSaid(r.name)).join(', ')}.` : ''}`,
      ...(missing.length ? { unmatched: missing } : {}), ...(nearest.length ? { near: nearest } : {}), ...(hidden ? { hidden: { kinds: hidden, show: '--kinds' } } : {}) };
  }
  // K10: several rows fit equally: each says what tells it apart (where it is, how far), so the asker can choose
  const same = (r, k) => (k < near1?.of ? k === 0 || near1.alike(r) : r.s === out[0].s && !near1?.of && (!byNear || Math.round(r.m) === Math.round(out[0].m)));
  let tied = 0;
  while (tied < out.length && same(out[tied], tied)) tied++;
  if (tied < 2) tied = 0;
  if (tied) {
    const top = found.slice(0, Math.min(tied, found.length)), by = APART.find((k) => new Set(top.map((f) => f[k])).size === top.length) ?? APART.find((k) => new Set(top.map((f) => f[k])).size > 1);
    if (by) for (const f of top) if (f[by] !== undefined) f.apart = by === 'metres' ? `${f.metres} m away` : `${by}: ${f[by]}`;
    said.tied = tied;
  }
  const none = usedFor && noneGives(out);
  return { found, ...(none ? { note: none } : {}), ...said, ...(out.length > limit ? { more: out.length - limit } : {}), ...(hidden ? { hidden: { kinds: hidden, show: '--kinds' } } : {}) };
}

/** soulsimulation/soulsimulation#12044: the words that ask for the nearest: "nearest" and "closest" (not "nearest to the pond", which is near that),
 *  and those that say near the asker, taken out of the words whole ("a chair close by" is a chair). */
const NEAREST = /\b(?:nearest|closest)\b/i, NEAR_ME = /\b(?:(?:near|around|beside|by)\s+(?:me|here)|(?:close|closest|nearest|next)\s+to\s+(?:me|here)|close\s*by|near\s*by|close\s+at\s+hand)\b/gi;
const NEAREST_IT = /\b(?:nearest|closest)\s+(?:to|by)\s+(?!me\b|here\b)/i;
function nearestSaid(asked) {
  // "nearest to the pond" is said as "near the pond", nearest it first
  if (NEAREST_IT.test(asked)) return { nearest: false, words: String(asked).replace(NEAREST_IT, 'near ') };
  const said = String(asked ?? ''), left = said.replace(NEAR_ME, ' ').trim(), by = left !== said.trim();
  return { nearest: by || NEAREST.test(said), words: by && tokensOf(left).length ? left : asked };
}
/** Of what `w`'s thing gives now, what comes into the asker's hand: a counter gives coffee; a laying site that makes a campfire is none. */
const handed = (w) => (w.given ?? []).filter((g) => g.hand);
/** soulsimulation/soulsimulation#12044: whether a row is of the sort the words `q` ask for (`h` the word wanted, `head` it as said): `sort`, by the last word of its
 *  name or kind, or because it gives that into the hand now; `kind`, whether its kind or what it gives says every word, so the words are a sort's name. */
function sortOf(q, h, row, w, head) {
  if (row.scale === 'soul' || row.members) return { sort: false, kind: false };
  // a cup_of_coffee is a cup, and coffee
  const said = plain(row.kind).replace(/^.*:/, '').replaceAll('_', ' '), all = (words) => q.every((t) => hit(t, words, false));
  const given = handed(w).flatMap((g) => g.words), gives = hit(h, given, false), kind = [said, fold(said).split(WHERE_SAID)[0]].some((s) => { const last = tokensOf(s).filter((t) => !/^\d+$/.test(t)).at(-1); return last !== undefined && sameHead(last, h, head); });
  return { sort: gives || kind || w.heads.some((n) => sameHead(n, h, head)), kind: (kind && all(w.kind)) || (gives && all(given)) };
}
/** The postures a body takes in a thing (`verbsOf`). */
const POSTURES = ['sit', 'lie'];
/**
 * soulsimulation/soulsimulation#12044: `out` (best first) with those of the sort asked for nearest first: `{ out, of, alike }`, the first `of` rows being
 * those (0 when a certain one or none leads), `alike(row)` whether one of them fits just as the first does. What bears just the
 * name said stays before them; not where other things' kind, or what they give, is that word and the name is only the sort's too: its
 * own kind says it, or several are called just so.
 * A row standing in a place the words name whole ("the chair in eden house 3") comes before one that has the words by parts.
 * Asked by what to do (`use`), what is taken or in a hand comes after what is free. `nearest`: the distance alone tells.
 */
function nearFirst(out, { nearest, q, use, reached }) {
  const can = (r) => r.fit && !r.part && !r.after && r.s < 1000, sorts = out.filter((r) => can(r) && (r.fit.sort || r.fit.full));
  const common = nearest || sorts.some((r) => !r.fit.full && r.fit.kind && (r.row.scale ?? 'thing') === 'thing');
  const nearer = (a, b) => (a.m === b.m ? order(a, b) : a.m - b.m), called = sorts.filter((r) => r.fit.full), own = (r) => r.row.scale === 'soul' || !common || (!nearest && called.length === 1 && !r.fit.kind);
  const certain = called.filter(own).sort(nearer);
  let group = sorts.filter((r) => !certain.includes(r));
  // asked for the nearest where no name or kind ends on the word: those that hold every word themselves
  if (nearest && !group.length) group = out.filter((r) => can(r) && r.row.scale !== 'soul' && q.every((w) => CALLED.has(fieldOf(w, r.w))));
  if (!group.length) return { out, of: 0 };
  const whole = group.some((r) => r.fit.placed) ? (r) => (r.fit.placed || q.every((w) => fieldOf(w, { ...r.w, up: [] })) ? 0 : 1) : () => 0;
  const busy = use && !nearest ? (r) => ((r.w.states ?? []).some((s) => s.word === 'taken' || s.word === 'held') ? 1 : 0) : () => 0;
  const by = new Map(group.map((r) => [r, [whole(r), busy(r), nearest ? 0 : reached(r)]])), fits = (a, b) => by.get(a).findIndex((v, i) => v !== by.get(b)[i]);
  group.sort((a, b) => { const i = fits(a, b); return i >= 0 ? by.get(a)[i] - by.get(b)[i] : nearer(a, b); });
  // the thing before the room or building it is in (`heldFirst`)
  if (!nearest) group = [...heldFirstOf(group.slice(0, HELD_READ), q), ...group.slice(HELD_READ)];
  const most = Math.max(...group.map((r) => r.s)), mine = new Set([...certain, ...group]);
  const above = nearest ? [] : out.filter((r) => !mine.has(r) && (r.s >= 1000 || (r.s >= 50 && r.s > most)));
  const lead = [...certain, ...above], first = group[0], close = first.m + Math.max(SPREAD_MIN_M, first.m), alike = (r) => fits(r, first) < 0 && (r.s === first.s || r.m <= close);
  // a Soul the words fit just as well ("the light", of a hall light and Mark Light) is as good an answer as before
  const souls = use || nearest || lead.length ? [] : out.filter((r) => r.row.scale === 'soul' && r.s === first.s && !mine.has(r));
  for (const r of souls) { mine.add(r); by.set(r, by.get(first)); }
  if (souls.length) { const k = group.findIndex((r) => !alike(r)); group.splice(k < 0 ? group.length : k, 0, ...souls); }
  for (const r of lead) mine.add(r);
  return { out: [...lead, ...group, ...out.filter((r) => !mine.has(r))], of: lead.length ? 0 : group.length, alike };
}
/** How many of the nearest are read for which stands in which. */
const HELD_READ = 60;
/** The fields that say what a thing is called or is. */
const CALLED = new Set(['name', 'id', 'alias', 'kind', 'gives', 'use']);

/** souls#7205: how much further than the nearest free row a row may be and still count as about as near: the nearest's
 *  own distance again, and at least this many metres. */
export const SPREAD_MIN_M = 5;
/** souls#7205: a 32-bit hash of a string (FNV-1a, mixed): the same for the same asker and row on every machine and every ask. */
export function spreadHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  // mixed at the end (murmur3's finaliser), so ids that differ only in their last characters still spread evenly
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
/**
 * souls#7205: a hundred Souls arriving together asked for a free seat from the same spot, and each was given the same
 * nearest seat first: all but its places were refused, and each asked again and was given the same next one. Among the
 * free rows about as near as the nearest (at most twice its distance, or `SPREAD_MIN_M` more), each asker gets its own
 * order, by a hash of its id and the row's (rendezvous): askers arriving together are spread over the near seats, one
 * asker gets the same order at every ask, and a row taken drops out without moving the rest. Farther rows keep their
 * order by distance. With no asker, or one row near, the order is by distance as before. `out` is sorted by `key` then
 * nearness; only the leading rows of the nearest's `key` are spread.
 */
export function spreadNear(out, self, key = () => 0) {
  if (self == null || out.length < 2 || !Number.isFinite(out[0].m)) return out;
  const most = out[0].m + Math.max(SPREAD_MIN_M, out[0].m), k0 = key(out[0]);
  let n = 1;
  while (n < out.length && key(out[n]) === k0 && out[n].m <= most) n++;
  if (n < 2) return out;
  const h = (r) => spreadHash(`${self}\u0000${r.row.id}`);
  return [...out.slice(0, n).sort((a, b) => h(a) - h(b) || a.m - b.m), ...out.slice(n)];
}

/** souls#7175: how far point `p` (µm) is from spot `at`: from an area's outline (`at.ring`, x and z), 0 inside it and
 *  else to its nearest edge, so a bench at the edge of a wide pond is by it; from any other spot, straight. */
export function fromSpot(p, at) {
  const ring = at.ring;
  if (!Array.isArray(ring) || ring.length < 3) return Math.hypot(p[0] - at[0], p[2] - at[2]);
  const [x, z] = [p[0], p[2]];
  let inside = false, best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], [bx, bz] = ring[i];
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const dx = bx - ax, dz = bz - az, len = dx * dx + dz * dz;
    const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len)) : 0;
    best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
  }
  return inside ? 0 : best;
}
/** souls#7175: "X by Y": where Y is said (`NEAR_SAID`, "next to"), how far an X may stand from a Y (m), and how many
 *  of the Ys that fit best are measured from. */
const NEAR_SPLIT = /^(.*?)\b(?:by|beside|near|around|next\s+to)\b(.*)$/, NEAR_BY_M = 25, NEAR_ANCHORS = 8;
/** souls#7175: "X with Y": the words that say a thing holds another. */
const WITH_SPLIT = /^(.*?)\b(?:with|holding|containing)\b(.*)$/;
/** K10: what tells tied rows apart, in the order asked: where each is, then how far. */
const APART = ['in', 'metres'];
/** K10: the words after which words and names say where the thing is, not what it is ("the fridge in the kitchen"). */
const WHERE_SAID = /\b(?:in|inside|at|on|of|near|by|with)\b/;
/** souls#6869: asked by what to do, a row whose kind offers the act itself scores this much more. */
const ACTS = 0.5;
/** K10: the head word of a name (the word it ends on) scores this much more. */
const HEAD = 3;
/** souls#7253: whether entry `e`'s bare sit or lie walks to its place first: it has a form of that name for a posture
 *  its body places take (the world runs that form, its walk then its sit); without one the bare act is the body's own
 *  move, made where it stands. A thing with no body place reads as walked to: it is no seat. */
export const walksTo = (e) => {
  const postures = new Set(Object.values(e?.slots ?? {}).filter((s) => s?.admits === 'body' && s.posture).map((s) => s.posture));
  return !postures.size || [...postures].some((p) => Boolean(e?.forms?.[p]));
};
/** souls#7237: the state word that asks for any one not taken (`state.mjs`: a seat with a free place). */
const FREE = 'free';
/** Best first; among equals a way named for a place after that place (souls#8866, `placesFirst`), then more words its kind
 *  says too (souls#6903, `kindToo`), then the larger (K10: "kitchen" is the room before the kitchen's knife), then nearest,
 *  then by name. */
const order = (a, b) => b.s - a.s || (a.after ? 1 : 0) - (b.after ? 1 : 0) || (b.k ?? 0) - (a.k ?? 0) || bigness(b) - bigness(a) || a.m - b.m || byName(String(a.part?.name ?? a.row.name), String(b.part?.name ?? b.row.name));
/** K10: the larger of two rows that score the same comes first (catalog §2's scales). */
const BIG = { region: 5, building: 4, place: 3, soul: 2, activity: 1.5, thing: 1, part: 0 };
/** How large a found row is (`{row, w}`): its scale's, an activity's (#6457, its words hold `act`) between a Soul's and a
 *  thing's; a thing's named part (souls#6451, `part`) a part's. */
const bigness = ({ row, w, part }) => (part ? BIG.part : BIG[row.scale] ?? (w?.act ? BIG.activity : 1));
/** #6457: what `find` shows of an activity: its word, its members, whether it has started, and, when it is open, its
 *  free places and the command that joins it (`joins`). */
function activityOf(row, act, joins) {
  const j = joins?.(row);
  return { ...(act.word ? { activity: act.word } : {}), members: act.members, started: Boolean(row.started), ...(j?.free ? { free: j.free } : {}), ...(j?.join ? { join: j.join } : {}) };
}
/** K10: whether a name's head word `n` is the word wanted, `h`, as said or by its stem; souls#6903: not a plural head
 *  when the words said one (`said`, their head as said, before any word is read another way): "a free shower" is a
 *  shower bay, not the Showers, a name in the plural naming a place of them; "tv screens" read as monitors is several. */
const sameHead = (n, h, said = h) => n === h || (stem(n) === stem(h) && !(stem(said) === said && stem(n) !== n));
/** The head words of a row's names: each name's last word that is not a number, before any words in brackets and
 *  before a word that says where it is (souls#6903: "chair by the sofa" is a chair, as the words' head is read). */
const headsOf = (names) => names.map((n) => {
  const said = String(n ?? '').replace(/\(.*$/, ''), last = (s) => tokensOf(s).filter((t) => !/^\d+$/.test(t)).at(-1);
  return last(fold(said).split(WHERE_SAID)[0]) ?? last(said);
}).filter(Boolean);

/** souls#6903: `out` (best first) with each row that holds another of its score moved after the last of them, for
 *  the scores shown (the first `limit` rows): words that fit a building or place as well as a thing in it ask for the
 *  thing ("somewhere to watch a film" is the Cinema before Chiba, which holds it). Not a part of a thing (souls#6451:
 *  below its thing), nor a row named as what holds it and more when the words are that name ("the lab": the
 *  lab-pond-hall before its door, K48). */
function heldFirst(out, q, limit) {
  const done = [];
  for (let at = 0; at < out.length && at < limit;) {
    let end = at + 1;
    while (end < out.length && out[end].s === out[at].s) end++;
    done.push(...(end - at > 1 ? heldFirstOf(out.slice(at, end), q) : out.slice(at, end)));
    at = end;
  }
  return done.length < out.length ? [...done, ...out.slice(done.length)] : done;
}
/** `heldFirst` within one score. */
function heldFirstOf(top, q) {
  const moved = new Set();
  // each row's id and what it is in, read once (a tie of many rows reads each row once)
  const ups = new Map(top.map((r) => [r, r.part ? [] : (r.up ?? []).map((u) => u.id).filter((u) => u !== undefined)]));
  if (![...ups.values()].some((u) => u.length)) return top;
  const id = new Map(top.map((r) => [r, r.part ? null : r.row.id])), ids = new Set(id.values());
  const ins = new Map([...ups].map(([r, u]) => [r, u.filter((x) => ids.has(x))]));
  if (![...ins.values()].some((u) => u.length)) return top;
  const named = (r, by) => r.w.names.some((h) => by.w.names.some((o) => o.length && o.length < h.length && o.every((t, i) => h[i] === t) && q.every((x) => hit(x, o))));
  for (let i = 0; i < top.length; i++) {
    const c = top[i];
    if (c.part || moved.has(c)) continue;
    let last = -1;
    for (let j = i + 1; j < top.length; j++) if (!top[j].after && ins.get(top[j]).includes(id.get(c)) && !named(top[j], c)) last = j;
    if (last < 0) continue;
    moved.add(c);
    top.splice(last, 0, top.splice(i, 1)[0]);
    i--;
  }
  return top;
}

/** K48: whether a row's name is a building's or place's whole name and more ("lab-pond-hall-door-1"), and the words
 *  `q` ask for nothing of it but that name and what it does (`owners`: the index's buildings and places by name). */
function partNamed(owners, row, w, q) {
  const n = w.name;
  for (let k = n.length - 1; k >= 1; k--) {
    const owner = owners.get(n.slice(0, k).join(' '));
    if (!owner || owner === row) continue;
    const of = n.slice(0, k);
    return q.every((x) => hit(x, of) || DOES.has(fieldOf(x, w)));
  }
  return false;
}
/** K48: what a row named as its building or place and more scores less, when nothing but that name is asked of it:
 *  below its building's kind (2 a word), above a thing that is only in it. */
const PART = 2;
/** The fields that say what a row does or how it is, not what it is. */
const DOES = new Set(['verb', 'card', 'state', null]);

/** K10: whether a row's name says the wanted word otherwise: the word before it in the words stands in the name before
 *  another word ("swimming pool" and a "swimming pond"), and only the row's description or kind's words hold it. */
function otherwise(q, h, w) {
  const at = q.indexOf(h);
  if (at < 1 || fieldOf(h, w) !== 'what') return false;
  const before = q[at - 1];
  // souls#6389: a row called by the word before alone is that thing, and the wanted word says what it is ("the Quarry"
  // is also "quarry gate": "the quarry building" is it, no other thing)
  if (w.names.some((n) => n.length === 1 && hit(before, n))) return false;
  // K48: the name's next word is a word, not a number ("post a letter" is no "postbox 1" said otherwise)
  // souls#7175: the next word is the name's own head ("swimming pond"), not a word between ("office lounge television":
  // "the office telly" is that television)
  return w.names.some((n) => { const last = n.filter((t) => !/^\d+$/.test(t)).at(-1); return n.some((t, i) => i + 1 < n.length && n[i + 1] === last && hit(before, [t]) && !hit(h, [n[i + 1]])); });
}

/** Every word the rows hold in `fields`, once. */
function vocabOf(rows, wordsOfRow, fields) {
  const v = new Set();
  for (const row of rows) { const w = wordsOfRow(row); for (const f of fields) for (const word of w[f]) v.add(word); }
  return v;
}

// ---- K10: forgiving ------------------------------------------------------------------------------------------------

/** Another way of saying a word (by its stem), each alternative as words; general English, no world's names. */
const SAME = new Map(Object.entries({
  lake: ['pond'], pond: ['lake'], fridge: ['refrigerator'], refrigerator: ['fridge'], sofa: ['couch'], couch: ['sofa'],
  armchair: ['recliner', 'chair'], teapot: ['kettle'], kettle: ['teapot'], tv: ['television', 'monitor', 'screen'],
  television: ['tv', 'monitor'], screen: ['monitor'], monitor: ['screen'], bush: ['shrub', 'scrub'], shrub: ['bush', 'scrub'],
  doctor: ['clinic', 'surgery'], clinic: ['doctor'], gas: ['petrol'], petrol: ['gas'], square: ['plaza'], plaza: ['square'],
  dock: ['harbour', 'pier'], stand: ['stall', 'kiosk'], stall: ['stand', 'kiosk'], kiosk: ['stall', 'stand'],
  mug: ['cup'], cup: ['mug'], shop: ['store'], store: ['shop'], toilet: ['wc', 'bathroom'], bathroom: ['toilet', 'wc'],
  bin: ['trash'], trash: ['bin'], train: ['railway', 'station'], railway: ['train'],
  // what a thing is for: the things that do it
  cook: ['kitchen', 'stove', 'oven'], pray: ['church', 'chapel'], wash: ['sink', 'basin', 'shower'],
  swim: ['pool', 'beach'], sleep: ['bed'], eat: ['dining', 'kitchen', 'cafe'], read: ['library', 'book'], wear: ['clothes'],
  // souls#6869: a bike is locked up where it is parked; a child's, a kid's place is a playground
  lock: ['park'], child: ['playground'], kid: ['playground'],
  // what Souls do together: the activity that is it (souls#6800)
  talk: ['conversation'], chat: ['conversation'], converse: ['conversation'],
}).map(([k, v]) => [k, v.map((s) => s.split(' '))]));
/** souls#6869: the fields that say what a row is used for: its own uses, then its kind's (its kind, its acts, its own
 *  words for what it is, its card and how-tos). */
const USED = ['use', 'gives', 'kind', 'verb', 'lets', 'what', 'card'];
/** souls#6869: the words that ask by what to do: "something to read", "somewhere to lock up my bike", "anywhere for a
 *  child to swing", "where can I have a bath". */
const USE_ASKED = /^\s*(?:is\s+there\s+)?(?:something|somewhere|anything|anywhere|a\s+place|where\s+(?:can|could|do|would|might)\s+(?:i|we|one))\b/i;
/** The words that ask for a thing one is given. */
const GIVEN_ASKED = /^\s*(?:is\s+there\s+)?(?:something|anything)\b/i;
/** souls#6869: the word that says the use in words asked by what to do: the first after the last "to" (after "can I"
 *  when no "to" is said) that is not a stray letter or a word that only says to do something ("have", "get", "up"). */
export function useWordOf(words) {
  const said = fold(words);
  if (!USE_ASKED.test(said)) return null;
  const at = said.lastIndexOf(' to '), rest = at >= 0 ? said.slice(at + 4) : /^\s*where\b/.test(said) ? said.replace(USE_ASKED, '') : null;
  return rest == null ? null : tokensOf(rest).find((w) => !SOFT.has(w) && !/^[a-z]$/.test(w)) ?? null;
}
/** Phrases said another way, as above. */
const SAME2 = new Map(Object.entries({ 'gas station': ['petrol station'], 'filling station': ['petrol station'] })
  .map(([k, v]) => [k, v.map((s) => s.split(' '))]));
/** Words that say a state or what to do there, not what a thing is called: left out when no row holds them all. */
const SOFT = new Set(['free', 'empty', 'vacant', 'available', 'unused', 'busy', 'occupied', 'silent', 'quiet', 'loud', 'open', 'closed', 'old', 'new', 'nice', 'good',
  'get', 'take', 'make', 'have', 'use', 'put', 'buy', 'through', 'with', 'from', 'up', 'down', 'there', 'here', 'nearby', 'any', 'you', 'is', 'are', 'it',
  // souls#7175: whose it is ("the guitar on its stand")
  'its', 'his', 'her', 'their']);
/** "that house", "in this room": a word that points, before what it points at, says no more than "the" (a stove's description has a "that" in it, and was
 *  the first of what goes by "that house"). After a noun it begins a clause (`CLAUSE`), and stays. */
const pointed = (words) => (typeof words === 'string' ? words.replace(/(^\s*|\b(?:in|inside|at|on|of|to|by|near|from|with|behind|beside)\s+)(?:this|that|these|those)\s+(?=[\p{L}\p{N}])/giu, '$1the ') : words);
/** Asked for what the asker can do: "doors I can lock", "what may I open". */
const I_CAN = /\b(?:i\s+(?:can|could|may|am\s+allowed\s+to)|(?:can|could|may|am)\s+i)\b|\bi'm\s+allowed\s+to\b/i, WHICH = /^\s*(?:which|what)\b/i;
/** Words that begin a clause about its state ("the lecture that has been announced"): the words before it name the thing. */
const CLAUSE = new Set(['that', 'which', 'who', 'being', 'been', 'where', 'when']);
/** Alternatives tried for one query, at most. */
const MOST = 24;

/** K48: the words an -ing or -ed word is made from, likeliest first: "cooking" cook, "swimming" swim, "riding" ride. */
export function rootsOf(w) {
  const m = /^([a-z]{2,}?)(?:ing|ed)$/.exec(w);
  if (!m) return [];
  const r = m[1], out = [r];
  if (r.length > 2 && r.at(-1) === r.at(-2) && !/[aeiou]/.test(r.at(-1))) out.unshift(r.slice(0, -1));
  out.push(r + 'e');
  return out;
}

/** The optimal string alignment distance of `a` and `b`, or more than `most` (stops early). */
export function distance(a, b, most = 2) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let p2 = null, p1 = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(p1[j] + 1, c[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, p2[j - 2] + 1);
      c.push(d);
      low = Math.min(low, d);
    }
    if (low > most) return most + 1;
    p2 = p1; p1 = c;
  }
  return p1[b.length];
}

/** The words a misspelt word was likely meant to be: words the rows hold, of the same first letter, one edit away
 *  (two for a word of eight letters or more), the nearest only. A word of four letters only when `short`; `loose`
 *  (for the nearest names of a word nothing holds): up to that many edits and any first letter. */
export function spelt(word, vocab, short = false, loose = 0) {
  if (word.length < (short ? 4 : 5) || /\d/.test(word)) return [];
  const most = loose || (word.length >= 8 ? 2 : 1);
  let best = most + 1, out = [];
  for (const v of vocab) {
    if ((!loose && v[0] !== word[0]) || v.length < 4 || Math.abs(v.length - word.length) > most) continue;
    const d = distance(word, v, most);
    if (d < best) { best = d; out = [v]; } else if (d === best && out.length < 4) out.push(v);
  }
  return best <= most ? out : [];
}

/**
 * K10: the ways to read `q` when no row holds all of its words, in the order tried. Each is `{alts, unmatched, near?}`:
 * `alts` the queries to rank (`{q, head, cost, read}`: a word read another way costs half a point, and says so in
 * `read`; `head` is the word that says what is wanted, as read), `unmatched` the words left out. The last, `near`,
 * leaves out the words no row holds: its rows are only the nearest. `vocab()` is the words of the rows' names.
 */
export function* forgiving(q, held, vocab, head = q.at(-1)) {
  const altsOf = (words, exact = false) => {
    // each word's ways: itself, then a phrase or word said another way, then what it was likely meant to be
    const slots = [];
    for (let i = 0; i < words.length; i++) {
      const pair = `${words[i]} ${words[i + 1]}`, two = exact ? null : SAME2.get(pair);
      if (two) { slots.push([[[words[i], words[i + 1]], null], ...two.map((t) => [t, `${pair} as ${t.join(' ')}`])]); i++; continue; }
      const w = words[i], ways = [[[w], null]];
      if (!exact) for (const t of SAME.get(stem(w)) ?? []) ways.push([t, `${w} as ${t.join(' ')}`]);
      // K48: a use said with -ing or -ed ("somewhere for cooking", "a seating area"), as the word it is made from
      if (!exact && !held(w)) for (const t of rootsOf(w)) if (held(t)) ways.push([[t], `${w} as ${t}`]);
      if (!exact && !held(w)) for (const t of spelt(w, vocab(), words.length > 1)) ways.push([[t], `${w} as ${t}`]);
      slots.push(ways);
    }
    let alts = [{ q: [], head: words.includes(head) ? head : words.at(-1), cost: 0, read: [] }];
    for (const ways of slots) {
      alts = alts.flatMap((a) => ways.map(([t, said], k) => ({ q: [...a.q, ...t], head: said && ways[0][0].includes(a.head) ? t.at(-1) : a.head,
        cost: a.cost + 0.5 * k, read: said ? [...a.read, said] : a.read }))).slice(0, MOST);
    }
    return alts;
  };
  // a stray letter ("the doctor's"), and words that say a state or what to do there ("a free bench", "where can I
  // get a drink"), as they are
  const isStray = (w) => /^[a-z]$/.test(w), stray = q.filter(isStray), soft = q.filter((w) => SOFT.has(w));
  let words = q.filter((w) => !isStray(w) && !SOFT.has(w)), unmatched = [...stray, ...soft];
  if (!words.length) { words = q.filter((w) => !isStray(w)); unmatched = stray; }
  if (unmatched.length) yield { alts: altsOf(words, true), unmatched };
  // then each word said another way or misspelt
  yield { alts: altsOf(words), unmatched };
  // a clause about its state: the words before it ("a chess table waiting for players")
  const cut = words.findIndex((w, i) => i > 0 && CLAUSE.has(w));
  // souls#6389: its own words first, when one row holds them all ("the wagon that lost its wheels")
  if (cut > 0) { const said = words.filter((w) => !CLAUSE.has(w)); yield { alts: altsOf(said, true), unmatched: [...unmatched, ...words.filter((w) => CLAUSE.has(w))] }; }
  if (cut > 0) { unmatched = [...unmatched, ...words.slice(cut)]; words = words.slice(0, cut); yield { alts: altsOf(words), unmatched }; }
  // the rows holding the words some row holds are only the nearest: a word no row holds is not left out of `found`
  const lost = words.filter((w) => !held(w) && !spelt(w, vocab(), words.length > 1).length && !SAME.has(stem(w)));
  if (lost.length && lost.length < words.length) yield { alts: altsOf(words.filter((w) => !lost.includes(w))), unmatched: [...unmatched, ...lost], near: true };
}

/** A place's words for `find`: its name's and its aliases' (K16: a row it holds scores them as what it is in). */
const PLACE_WORDS = new WeakMap();
const placeWordsOf = (row) => {
  let w = PLACE_WORDS.get(row);
  if (!w) PLACE_WORDS.set(row, (w = [...tokensOf(row.name), ...(row.aliases ?? []).flatMap(tokensOf)]));
  return w;
};

/** K09a: why a row was found, a line per field its words hit (`name: piano`, `in: <the name it is in>`, `does: sit`,
 *  `kind`, `alias`, `id`, #6448 `use: wait train`: the words of its uses that hit, `is`: its kind's words for what it is; K09b `state`: the fact a word reads, `free: 2 of 2`,
 *  `held by Oriel`, `music: silent`), and the filters it passed. */
function whyOf(q, w, up, inside, does, is) {
  const by = new Map();
  for (const word of q) {
    const f = fieldOf(word, w);
    if (!f) continue;
    const said = f === 'up' ? up.find((u) => [u.name, ...(u.aliases ?? [])].some((n) => hit(word, tokensOf(n), false)))?.name ?? word
      : f === 'verb' ? (w.verbs ?? []).find((v) => hit(word, tokensOf(v))) ?? word
      : f === 'state' ? (w.states ?? []).find((s) => hit(word, tokensOf(s.word)))?.said ?? word
      // #6456: what a Soul holds or sits on by its name, an activity by its word
      : f === 'holding' ? (w.soul?.holding ?? []).find((h) => hit(word, [...tokensOf(h.name), ...kindTokens(h.kind)]))?.name ?? word
      : f === 'on' ? w.soul?.on?.name ?? word
      : f === 'doing' ? (w.soul?.activity ?? []).find((a) => hit(word, tokensOf(a.word)))?.word ?? w.act?.word ?? word
      : f === 'member' ? (w.act?.members ?? []).find((n) => hit(word, tokensOf(n))) ?? word : word;
    // what an act of it gives, with the act: `gives: cup of coffee (take)`
    const of = (list) => (w.soul ? undefined : list?.find((g) => hit(word, g.words) || hit(word, g.does, false))), about = f === 'what' || f === 'card', now = f === 'gives' || f === 'lets' ? of(w.given) : about ? of(w.others) : undefined, gone = about && !now ? of(w.gone) : undefined, gives = now ?? gone;
    // #6456: a word in a Soul's own line is named as the line's, never as what it is
    const key = gives ? 'gives' : f === 'what' && w.soul ? 'line' : WHY[f], says = gives ? `${gives.name} (${gives.verb})${gone ? (gone.over ? ', not now' : ', none left now') : ''}` : said;
    if (!by.has(key)) by.set(key, []);
    if (!by.get(key).includes(says)) by.get(key).push(says);
  }
  const out = [...by].map(([k, v]) => `${k}: ${(NAMES_IN.has(k) ? v.map((x) => nameSaid(x, '', NAME_SHOWN)) : v).join(k === 'in' || k === 'state' ? '; ' : ' ')}`);
  if (inside) out.push(`in: ${nameSaid(up.find((u) => u.id === inside)?.name ?? inside)} (--in)`);
  if (does) out.push(`does: ${does} (--verb)`);
  if (is) out.push(`state: ${(w.states ?? []).find((s) => s.word === is)?.said ?? is} (--state)`);
  return out;
}
/** The lines of `why` that may join several names, or a name and words. */
const NAMES_IN = new Set(['in', 'holding', 'on', 'with']);
const WHY = { name: 'name', id: 'id', alias: 'alias', use: 'use', kind: 'kind', up: 'in', state: 'state', holding: 'holding', on: 'on', doing: 'doing', member: 'with', verb: 'does', what: 'is', card: 'card', gives: 'gives', lets: 'card' };

/** #5926: a row that is a kind's record (`souls:kind`, any revision), not a place or a thing. */
export const isKindRow = (r) => /(^|:)kind$/.test(String(r?.kind ?? '').replace(/@.*$/, ''));

// ---- souls#6451: named parts ----------------------------------------------------------------------------------------

/** souls#6451: a posture's word for a body's place in a thing. */
const PLACE_NOUN = { sit: 'seat', lie: 'bed' };
/** souls#6451: words that say where a slot is on its thing, not what it is: a slot key of these alone (or of letters
 *  and a number, `s1`) is named with its posture's word ("left seat", "seat 1"). */
const WHERE_WORDS = new Set(['left', 'right', 'upper', 'lower', 'front', 'back', 'middle', 'centre', 'center', 'top', 'bottom', 'north', 'south', 'east', 'west', 'one', 'other', 'inner', 'outer', 'near', 'far', 'first', 'second', 'third', 'end']);
/** souls#6451: a slot's name from its own facts: its key made into words, with its posture's word where the key says
 *  only where it is: `left` with posture `sit` is "left seat", `seat_3` "seat 3", `s1` "seat 1", `bay_left` "bay left". */
export function slotName(key, posture) {
  const words = String(key).toLowerCase().split(/_+|(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])/).filter(Boolean);
  const noun = PLACE_NOUN[posture], num = (w) => /^\d+$/.test(w), alpha = words.filter((w) => !num(w));
  if (!noun || words.includes(noun) || !alpha.every((w) => WHERE_WORDS.has(w) || w.length <= 2)) return words.join(' ');
  return [...alpha.filter((w) => w.length > 2), noun, ...words.filter(num)].join(' ');
}
const PARTS = new WeakMap();
/**
 * souls#6451: the parts a kind's entry names, worked out from the entry when asked and never stored: each part its card
 * names (`card.parts`, `{name, aka, at}`, its words as the entry's text says them) at a slot or a point of the entry,
 * then each slot the card does not name, named by `slotName`. A point the card does not name is no part. Each is
 * `{at, slot?, name, aka, words}`: `slot` the slot's number in the entry (1, 2, ...), `words` its name's and other
 * names' words. Kept per entry.
 */
export function partsOf(e) {
  if (!e || typeof e !== 'object') return [];
  let out = PARTS.get(e);
  if (out) return out;
  const said = (k) => (typeof e.text?.[k] === 'string' ? e.text[k] : String(k).replace(/_/g, ' '));
  const slots = Object.keys(e.slots ?? {}), points = e.points ?? {}, named = new Set(), part = (at, k, name, aka) => {
    named.add(at);
    out.push({ at, ...(k >= 0 ? { slot: k + 1 } : {}), name, aka, words: { name: tokensOf(name), aka: aka.flatMap(tokensOf) } });
  };
  out = [];
  for (const p of Array.isArray(e.card?.parts) ? e.card.parts : []) {
    if (typeof p?.name !== 'string' || typeof p.at !== 'string' || named.has(p.at)) continue;
    const k = slots.indexOf(p.at);
    if (k >= 0 || points[p.at]) part(p.at, k, said(p.name), (Array.isArray(p.aka) ? p.aka : []).filter((a) => typeof a === 'string').map(said));
  }
  slots.forEach((at, k) => { if (!named.has(at)) part(at, k, slotName(at, e.slots[at]?.posture), []); });
  PARTS.set(e, out);
  return out;
}

/** souls#6451: the act that uses a part of thing `id` (entry `e`): for a slot, the first form whose `takes` selects a
 *  slot of this thing (no `select`, or one `in` this) and that takes a thing exactly when the slot admits things; else
 *  a walk to it. A form that lists the slots it takes (`of`: a role's places) must list this one: a sofa's arm is for
 *  `sit_on_arm`, not `sit` (soulsimulation/soulsimulation#11453). Written as `help acts` writes it (`sit:<id> seat=left`;
 *  a thing it takes as `<name>=<id>`), the slot by its short name: a world up to 0.202 takes `<id>/left` for a slot of
 *  another thing, which is on no form's list. */
export function partAct(id, e, p) {
  const def = p.slot ? e?.slots?.[p.at] : null;
  if (def) {
    for (const [form, f] of Object.entries(e.forms ?? {})) {
      if (!askable(f)) continue;
      const takes = Object.entries(f?.takes ?? {}), slot = takes.find(([, t]) => t?.type === 'slot' && (!t.select || t.select.in === 'this') && (!t.of || t.of.includes(p.at)));
      const things = takes.filter(([, t]) => t?.type === 'thing' && !t.select);
      if (slot && (def.admits === 'thing') === (things.length > 0)) return [`${form}:${id}`, ...things.map(([n]) => `${n}=<id>`), `${slot[0]}=${p.at}`].join(' ');
    }
  }
  return `walk:${id}`;
}
/** souls#6451: the parts of thing `row` (its entry `e`, `partsOf`), each as `find` and `inspect` give it: `{id:
 *  "<thing id>/<slot or point>", name, of, slot | point, state?, by?, act}`. A slot's state is `free` while it holds
 *  fewer than its `most` (else one), `taken` when full, and `by` names who or what is in it: the thing's children
 *  (`kids(id)`) whose slot (`row.slot`, the record's) is its number, named by `nameOf`. */
export function thingParts(row, e, kids, nameOf = (r) => r.name) {
  const list = partsOf(e);
  if (!list.length) return [];
  const inIt = list.some((p) => p.slot) ? [...kids(row.id)] : [];
  return list.map((p) => {
    const s = p.slot ? slotStateOf(e.slots[p.at], inIt.filter((r) => r.slot === p.slot), nameOf) : null;
    return { id: `${row.id}/${p.at}`, name: p.name, of: row.id, ...(p.slot ? { slot: p.at } : { point: p.at }), ...(s ?? {}), act: partAct(row.id, e, p), part: p };
  });
}

const PART_WORDS = new WeakMap();
/** souls#6451: every word of a part's names in `kinds` (`partsOf`), by stem, kept per kinds: a find whose words hold
 *  none of them asks for no part. */
function partWordsOf(kinds) {
  let v = PART_WORDS.get(kinds);
  if (!v) {
    const words = new Set();
    for (const e of Object.values(kinds)) for (const p of partsOf(e)) for (const w of [...p.words.name, ...p.words.aka]) words.add(w);
    PART_WORDS.set(kinds, (v = { stems: new Set([...words].map(stem)), words: [...words] }));
  }
  return v;
}
const namesAPart = (w, v) => v.stems.has(stem(w)) || (begins(w) && v.words.some((k) => k.startsWith(w)));
/** souls#6451: the words a slot's state is asked by. */
const SLOT_WORDS = { free: ['free', 'empty', 'vacant', 'available', 'unused'], taken: ['taken', 'occupied', 'busy', 'full'] };
const STATE_SAID = new Set(Object.values(SLOT_WORDS).flat());
/** souls#6451: what words `P` score on part `p` (`thingParts`): 5 a word in its name, 4 in another name, 2 a word of
 *  its state ("free"); a word it holds nowhere scores nothing, and so do words that name none of its names. A name the
 *  words are in full adds 6, the word wanted (`h`) as the word a name ends on HEAD. */
export function partScore(P, p, h) {
  let s = 0, named = false;
  const state = SLOT_WORDS[p.state] ?? [];
  for (const w of P) {
    if (hit(w, p.part.words.name)) { s += 5; named = true; }
    else if (hit(w, p.part.words.aka)) { s += 4; named = true; }
    else if (state.includes(w)) s += 2;
    else return 0;
  }
  if (!named) return 0;
  const names = [p.part.words.name, ...p.part.aka.map(tokensOf)].filter((n) => n.length);
  if (names.some((n) => n.join(' ') === P.join(' '))) s += 6;
  const last = (n) => n.filter((t) => !/^\d+$/.test(t)).at(-1);
  if (h && names.some((n) => last(n) === h || (last(n) && stem(last(n)) === stem(h)))) s += HEAD;
  return s;
}
/** souls#6451: the ways the words name a part of a thing, each `[part's words, thing's words]`: "x of y" (or on, in,
 *  at), the part before and its thing after; else, when `loose` (no row holds every word), a thing's words and then its
 *  part's ("the pool table's break end", "bench left seat"). */
function partSplits(words, q, loose) {
  const m = /^(.*?)\b(?:of|on|in|at)\b(.*)$/.exec(fold(words));
  if (m) { const P = tokensOf(m[1]), T = tokensOf(m[2]); return P.length && T.length ? [[P, T]] : []; }
  const w = q.filter((x) => x.length > 1);
  return loose && w.length > 1 && w.length <= PART_WORDS_MOST ? w.slice(1).map((_, i) => [w.slice(i + 1), w.slice(0, i + 1)]) : [];
}
/** souls#6451: the words a thing's own fields must hold one of for its parts to be read: what names it, never only
 *  where it is, its state or its uses. */
const NAMING = new Set(['name', 'id', 'alias', 'kind', 'what']);
/** souls#6451: the things a find reads the parts of, best first; and how many words a thing and part said with no
 *  "of" are read for. */
const PART_THINGS = 12, PART_WORDS_MOST = 6;
