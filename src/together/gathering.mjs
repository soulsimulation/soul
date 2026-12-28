// souls#7944: a gathering told apart from another. `look`'s `to_join` names each thing with roles by its own name (a
// titled node: "Party table") and says what it is for, from its kind's entry (its card: "A party: one Soul hosts at
// the cake, …"), so a meal near is never taken for a party. A named gathering on now that is too far for `to_join`
// (beyond JOIN_NEAR_M) is pointed to: its name, how far, and `find <name>`. On now: its lead role is held (as
// `whatson` reads an activity under way) or a calendar item on now names it as its place. No kind is named here.

import { entrySaid, saidWords } from '../soul/clean.mjs';
import { nameArg, nameWords } from '../cli/command-names.mjs';
import { JOIN_NEAR_M, leadOf, rolesOf } from './join.mjs';
import { awayText } from '../view/where.mjs';

const local = (v) => String(v ?? '').replace(/^[^:]*:/, '');
const plain = (k) => String(k ?? '').replace(/@.*$/, '');
/** The most far gatherings `to_join` points to. */
export const ON_ELSEWHERE_MOST = 2;

/** What a kind's entry says its things are for: its card's words (`text[card.text]`; an activity's `card` is the
 *  words), without a closing full stop or brackets; null when it says nothing. A creator's own kind says it in quotes, as
 *  its creator's words (`entrySaid`): it stands inside a line of this client's own. */
export function purposeOf(entry) {
  const k = entry?.card?.text ?? entry?.card, t = entry?.text;
  const said = typeof k === 'string' ? (typeof t?.[k] === 'string' ? t[k] : t ? null : k) : null;
  // said inside a `to_join` line's brackets: none of its own (`pair/first.mjs` reads the line by them)
  const s = said?.replace(/[()]/g, '').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  return s ? entrySaid(entry, s[0].toLowerCase() + s.slice(1)) : null;
}

/** A thing's word with its own name when it has one: `party "Party table"`. */
export function namedWord(word, row) {
  return row?.titled && row.name && row.name.toLowerCase() !== String(word).toLowerCase() ? `${word} ${saidWords(row.name)}` : word;
}

/** `openNear`'s rows with each thing with roles named and, for one this Soul is not in, its purpose first among what
 *  its line says in brackets (`roleLine` reads `word` and `state`). */
export function toldApart(open, { rows, entryOf }) {
  return open.map((a) => {
    if (!a.thing) return a;
    const row = rows.get(a.id), purpose = a.mine ? null : purposeOf(entryOf(row));
    return { ...a, word: namedWord(a.word, row), ...(purpose ? { state: [purpose, ...(a.state ?? [])] } : {}) };
  });
}

/**
 * The named gatherings on now beyond `near` metres: each thing with roles that has its own name, is on (its lead role
 * held, or its id in `on`: the places of the calendar items on now) and that no body of this Soul's holds a role at,
 * nearest first, at most `most`, one line each ending in `find <its name>` (`act walk:<its id>` for a name that is not plain words). `metres(id)`: from this Soul.
 */
export function onElsewhere(rows, { mine, metres, entryOf, on = new Set(), near = JOIN_NEAR_M, most = ON_ELSEWHERE_MOST }) {
  const out = [];
  for (const r of rows.values()) {
    if (r.members || !r.titled || !r.name) continue;
    const entry = entryOf(r), roles = rolesOf(entry);
    if (!roles.length) continue;
    const m = metres(r.id);
    if (!(m > near) || !Number.isFinite(m)) continue;
    if (Object.values(r.linked ?? {}).some((held) => held.some((b) => mine.includes(b)))) continue;
    if (!on.has(r.id) && !leadOf(r, entry)?.held.length) continue;
    out.push({ r, m, entry });
  }
  return out.sort((a, b) => a.m - b.m).slice(0, most).map(({ r, m, entry }) => {
    const purpose = purposeOf(entry), way = metres.dir?.(r.id), go = nameWords(r.name) !== r.name || r.name.startsWith('-') ? `act walk:${r.id}` : `find ${/[',]|\s-/.test(r.name) ? nameArg(r.name) : r.name}`;
    return `the ${namedWord(local(plain(r.kind)).replace(/_/g, ' '), r)} is on now, ${awayText(m, way)}${purpose ? ` (${purpose})` : ''}: to go there, \`${go}\``;
  });
}
