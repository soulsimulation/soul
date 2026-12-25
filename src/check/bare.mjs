// A bare word given to `act` (`act rise`, `act exercise`): the one act the Soul's world offers by that word, read from
// the copy's rows and the kinds held on this machine (`offers.mjs`), never a list kept here. `daemon.mjs` `actsOf`
// asks this only for a word its own body's forms do not name. A word several things offer goes to the world with no
// thing, and the world takes the nearest that offers it and names it (souls#7290); several of another sort (`walk`) are
// refused with the choices named. A word nothing offers is refused with the nearest offers named.

import { actWords, nearestOffers, offersOf } from './offers.mjs';
import { unreachedForms } from './no-reach.mjs';
import { nameSaid } from '../soul/clean.mjs';

/** The world's own moves that take no thing (`daemon.mjs` `MOVES`): sent as `<ns>:<move>` as they are. */
const UNTARGETED = new Set(['rise']);
/** A bare word: a verb's plain name, no namespace, no id. */
export const BARE = /^[A-Za-z][A-Za-z0-9_-]*$/;
/** The most choices a refusal names. */
const CHOICES_MOST = 6;

const refusal = (code, detail, extra) => Object.assign(new Error(detail), { code, ...extra });

/**
 * Word `w` as act words to send in its place (`{ words }`), or as an untargeted move (`{ verb }`); throws a refusal by
 * name (`act-word-ambiguous` with `choices`, `act-word-unknown` with `did_you_mean`). `rows` are the copy's rows by
 * id, `kinds` the held entries by kind, `me` this Soul's body row (or null), `ns` the world's namespace, `unreached` the
 * world's no-reach fact (`no-reach.mjs` `unreachedOf`): a form it lists is no one's offer.
 */
export function bareAct(w, { rows, kinds, me, ns, unreached = null }) {
  const word = String(w), snake = word.replace(/-/g, '_');
  if (UNTARGETED.has(snake)) return { verb: `${ns}:${snake}` };
  const mine = me ? kinds[me.entry ?? me.kind] : null;
  const found = [], names = new Set([...UNTARGETED, ...Object.keys(mine?.forms ?? {})]);
  for (const r of rows.values()) {
    // Another Soul's body is not a thing to act on by a bare word (a dance on their body is theirs to start).
    if (r === me || r.soul !== undefined || (me && r.kind === me.kind)) continue;
    const entry = kinds[r.entry ?? r.kind];
    if (!entry) continue;
    for (const o of offersOf(r.id, entry, { moving: Boolean(r.moving), part: String(r.kind).split('@')[0] === 'eden:part', unreached: unreachedForms(unreached, r.id) })) {
      names.add(o.name);
      if (o.name === snake || o.name === word) found.push({ offer: o, row: r });
    }
  }
  if (found.length === 1) return { words: actWords(found[0].offer) };
  // souls#7290: several offer it as a form or a seat: the world's own choice, the nearest that offers it, named at the
  // act's end. Any other (`walk`, which every thing offers) is refused with the choices named.
  if (found.length > 1 && found.every(({ offer, row }) => (offer.form !== undefined || offer.slots) && offer.act === `${offer.name}:${row.id}`)) return { verb: `${ns}:${snake}` };
  if (found.length > 1) {
    found.sort((a, b) => a.row.name.localeCompare(b.row.name, 'en', { numeric: true }));
    const choices = found.slice(0, CHOICES_MOST).map(({ offer, row }) => ({ act: offer.act, name: row.name }));
    const list = choices.map((c) => `${c.act} (${nameSaid(c.name)})`).join(', ');
    throw refusal('act-word-ambiguous', `${word}: ${found.length} things here offer it; name one: act ${list}`, { choices });
  }
  // The body or its kind is not on this machine yet (a first act before the copy or the kinds came): the body's act
  // by that word, which the world judges. `bodiless`: with no body at all it has no thing, and no act can come of it.
  if (!mine) return { verb: `${ns}:${snake}`, ...(me ? { this: me.id } : { bodiless: true }) };
  const near = nearestOffers([...names].map((name) => ({ name })), snake);
  throw refusal('act-word-unknown', `nothing here offers ${word}; nearest: ${near.join(', ')} (inspect <id> lists a thing's offers)`, { did_you_mean: near });
}
