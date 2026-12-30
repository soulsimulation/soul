// What a word that no act here goes by means, and what comes closest to it here (soulsimulation/soulsimulation#11934).
// A word of the table is a plain word for a thing no Soul can do yet, or can do under another name: it is answered by its
// sense. Any other is a slip of the pen where an act here is spelt almost so, and else is said to be nobody's act.
// Nothing is named that is not offered here: `bare.mjs` hands over the offers it read.

import { distance, rootsOf } from '../find/find.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { intoHand } from '../daemon/refusal.mjs';
import { fieldAt, stateDefsOf, stateOf } from '../find/state.mjs';
import { awayText } from '../view/where.mjs';

/** What is said for a word: acts of the Soul's own by name (`acts`); acts of a thing, any of which will do, the nearest
 *  thing named (`of`); a craft to get into (`afloat`) and a water to go to (`shore`). */
const GLAD = { acts: ['cheer', 'wave', 'clap'] }, SWIM = { afloat: true, shore: true };
const EAT = { of: ['eat', 'bite', 'eat_a_slice', 'sit_down_to_eat'] }, DRINK = { of: ['drink', 'sip'] };
const SENSE = new Map(Object.entries({ laugh: GLAD, smile: GLAD, giggle: GLAD, swim: SWIM, dive: SWIM, eat: EAT, drink: DRINK }));

/** The most things named. */
const MOST = 3;
/** How many letters off a slip of `word` may be: two that changed places count as one. Two in a short word make another word (`wash`, `push`). */
const slipOf = (word) => (word.length > 5 ? 2 : word.length > 2 ? 1 : 0);

/** The word of the table that `word` is, or is made from (`laughing`), or null. */
const plainWord = (word) => [word, ...rootsOf(word)].find((w) => SENSE.has(w)) ?? null;

/** The `names` a slip of `word` was likely meant to be, nearest first, each `{ name, d }`: few letters off, or the word begun
 *  (`fil`, `sit` for `sit_down`). */
function slips(word, names) {
  const most = slipOf(word), off = (n) => (word.length > 2 && (n.startsWith(word) || word.startsWith(`${n}_`)) ? 0 : distance(word, n, most));
  return [...names].map((name) => ({ name, d: off(name) })).filter((x) => x.d <= most).sort((x, y) => x.d - y.d || x.name.localeCompare(y.name)).slice(0, MOST);
}

/** Whether state need `n` of a form of kind `entry` holds on `row`, as the copy has it: a count, a sum of counts, a yes or no. */
function holds(row, entry, n) {
  if ((n.need !== 'state' && n.need !== 'sum') || n.of !== undefined || n.link !== undefined || n.field?.arg) return true; // not this thing's own: the world judges it
  const of = (f) => fieldAt(row.fields, entry.state?.[f]?.n) ?? entry.state?.[f]?.default, plain = (v) => String(v).replace(/^[^:]*:/, '');
  const v = n.need === 'sum' ? (n.fields ?? []).reduce((a, f) => a + Number(of(f) ?? 0), 0) : of(n.field);
  if (v === undefined) return true;
  return (n.is === undefined || plain(v) === plain(n.is)) && (n.not === undefined || plain(v) !== plain(n.not))
    && (n.at_least === undefined || Number(v) >= n.at_least) && (n.at_most === undefined || Number(v) <= n.at_most);
}
/** Whether offer `o` puts who does it aboard: a seat of the thing, or a form of it that seats the actor. */
const boards = ({ offer, entry }) => (offer.slots && offer.name === 'sit') || (entry.forms?.[offer.form]?.effects ?? []).some((e) => e?.change === 'reparent' && e.what === 'actor');
const isBoat = (entry) => entry.vehicle?.ground === 'deep_water' || (entry.looks?.shape?.tags ?? []).includes('boat');
const hasRoom = ({ row, entry }) => { const f = stateOf(row, stateDefsOf(entry)).free; return !f || f.free > 0; };

/**
 * What to say of `word`, which nothing here offers: `{ detail, did_you_mean? }`. `names`, the acts offered here, the Soul's
 * own among them; `mine`, those its own body offers; `offers`, what each thing here offers (`{ offer, row, entry }`);
 * `me`, this Soul's body row; `metres(row)`, how far a row is, undefined where that is not known.
 */
export function unknownWord(word, { names, mine, offers, rows, me, metres = () => undefined }) {
  const snake = word.replace(/-/g, '_').toLowerCase(), near = slips(snake, names);
  // two letters of a word of the table that changed places (`siwm`) are that word, where no act here is spelt as near; any other
  // slip of so short a word may be a word of its own (`give`, `dive`)
  const letters = (w) => [...w].sort().join(''), swapped = [...SENSE.keys()].find((w) => letters(w) === letters(snake) && distance(snake, w, 1) === 1);
  const plain = plainWord(snake) ?? (near[0]?.d <= 1 ? null : swapped ?? null), sense = SENSE.get(plain);
  const far = (row) => metres(row) ?? Infinity;
  const nearest = (list, rowOf = (x) => x.row) => list.reduce((a, b) => (a === null || far(rowOf(b)) < far(rowOf(a)) ? b : a), null);
  const said = (row) => { const m = metres(row); return `${nameSaid(row.name, row.id)}${m === undefined ? '' : `, ${awayText(m)}`}`; };
  if (!sense) {
    const said = near.map((x) => x.name);
    if (said.length) return { detail: `nothing here offers ${word}; nearest: ${said.join(', ')} (inspect <id> lists a thing's offers)`, did_you_mean: said };
    return { detail: `no Soul can do that here yet: nothing here offers ${word}; next: inspect <id> lists what a thing offers` };
  }
  if (sense.of) {
    // what another Soul has in hand is theirs to give on
    const all = offers.filter((o) => sense.of.includes(o.offer.name) && !(o.row.parent !== me?.id && rows.get(o.row.parent)?.soul !== undefined));
    const needs = (o) => o.entry.forms?.[o.offer.form]?.needs ?? [];
    const it = nearest(all.filter((o) => needs(o).every((n) => holds(o.row, o.entry, n))));
    if (!it) {
      const not = nearest(all);
      if (!not) return { detail: `nothing here offers ${plain}, and no Soul can do that here yet` };
      const wants = needs(not).map((n, k) => (holds(not.row, not.entry, n) ? null : not.offer.needs?.[k])).filter(Boolean);
      return { detail: `nothing here goes by ${plain}; the nearest that offers it is ${said(not.row)}, and not as it is now${wants.length ? `: ${wants.join(', ')}` : ''}; next: inspect ${not.row.id}` };
    }
    const hand = it.row.parent !== me?.id && needs(it).some((n) => n.need === 'held_by_actor' && !n.thing) ? intoHand(it.row.id, it.entry, offers.filter((o) => o.row === it.row).map((o) => o.offer), 2)?.act : null;
    return { detail: `nothing here goes by ${plain}; the nearest that offers it is ${said(it.row)}; next: act ${hand ? `${hand}, then act ` : ''}${it.offer.act}`, did_you_mean: [it.offer.act] };
  }
  const acts = (sense.acts ?? []).filter((a) => mine.has(a)).map((a) => ({ act: a, words: `act ${a}` }));
  if (sense.afloat) {
    const it = nearest(offers.filter((o) => isBoat(o.entry) && boards(o) && hasRoom(o)));
    if (it) acts.push({ act: it.offer.act, words: `act ${it.offer.act} (${said(it.row)})` });
  }
  if (sense.shore) {
    const it = nearest([...rows.values()].filter((r) => r.water), (r) => r);
    if (it) acts.push({ act: `walk:${it.id}`, words: `act walk:${it.id} (${said(it)})` });
  }
  if (!acts.length) return { detail: `no Soul can ${plain} here yet` };
  return { detail: `no Soul can ${plain} here yet; what comes closest: ${acts.map((a) => a.words).join(', ')}`, did_you_mean: acts.map((a) => a.act) };
}
