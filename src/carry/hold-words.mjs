// soulsimulation/soulsimulation#9552: the world's two words to one member about the part its crew holds, as a member is
// told them. `souls:hold-out-of-reach {1: crew, 2: part, 3: the member's body, 4: ground, 5: [x, y, z] µm, 6?:
// souls:hands-full, 7?: who holds it, 8?: who stands in its way there}`: it holds nothing yet. `souls:hold-kept {1: crew,
// 2: part, 3: why, 4?: the Soul missing, 5?: the body it is said to}`: its hold stays as it is. One a member may not see
// is `souls:somebody` in 4, 7 and 8. A world from before #9552 sent neither to anyone.
import { handsOnCrew } from '../daemon/refusal.mjs';
import { nameIn, UNKNOWN_HERE } from '../together/members.mjs';
import { bodiesOf, shown } from './load-waits.mjs';
import { nameSaid } from '../soul/clean.mjs';

const ID = /^[0-9a-f]{32}-\d+$/;
const idIn = (v) => (ID.test(String(v ?? '')) ? v : null);

/** What the member's note `n` (`memberNotes`) says beside its ids, from the event's fields `f` and the copy's `rows`:
 *  `{note?, next?}`. A name is in `note` alone, and one the copy does not hold is not named; `next` is a command where
 *  there is one: none for a hold that others keep with this Soul (`mine`). */
export function holdSaid(rows, n, f, mine = []) {
  const known = (id) => (id !== null && nameIn(rows, id) !== UNKNOWN_HERE ? nameSaid(nameIn(rows, id)) || null : null);
  if (n.what === 'hold-out-of-reach') {
    const by = f[7] === undefined || f[7] === null ? [] : bodiesOf(f[7]), way = f[8] === undefined || f[8] === null ? undefined : idIn(f[8]);
    const names = by.map(known).filter(Boolean), more = by.length - names.length, holders = [...names, ...(more ? [more === 1 ? 'one other' : `${more} others`] : [])];
    const said = [
      ...(holders.length ? [`${holders.join(', ')} ${holders.length > 1 || more > 1 ? 'hold' : 'holds'} it now`] : []),
      ...(f[6] === undefined || f[6] === null ? [] : ['your hands are full: free them first']),
      ...(way === undefined ? [] : [`${known(way) ? `${known(way)} (${way})` : 'somebody'} stands in your way there`]),
    ];
    return { ...(said.length ? { note: said.join('; ') } : {}), ...(known(way ?? null) ? { next: `${n.next}; ask them to step aside: \`say --to ${way} "<words>"\`` } : {}) };
  }
  if (n.what !== 'hold-kept') return {};
  const missing = f[4] === undefined || f[4] === null ? undefined : idIn(f[4]), own = missing !== undefined && mine.includes(missing), who = own ? 'you' : known(missing ?? null) ?? 'a member';
  const why = n.why === 'member-gone' ? (own ? 'your client was away two minutes' : `${who} is gone: their client was away two minutes`)
    : n.why === 'claims-not-restored' ? `the world started again and ${own ? 'your' : `${who}'s`} place in the crew did not come back`
      : n.why === 'holder-left-structure-kept' ? 'one who held it left, and it could not be set down'
        : n.why === 'member-back' ? `${who} is back, holds nothing yet and may join the crew again`
          : `the world keeps it so (${shown(n.why, 60)})`;
  return own
    ? { note: `the part your crew holds stays up by your hold: ${why}`, next: `hold it until another Soul joins the crew and takes over, or let go: \`leave ${n.activity}\` (that waits until the part can be laid down)` }
    : { note: `the part your crew holds stays up: ${why}; you still hold it, and there is nothing to send` };
}

/** Whether the waiting line `l` of a hold is past, by the copy's `rows`: where to stand (soulsimulation/soulsimulation#9110),
 *  once this Soul's hands are on the part; a kept hold, once they are off it. Never while the copy has no body of this
 *  Soul (`mine`: its own ids, the Soul's first): the world says each once, and a client just started may not have its copy yet. */
export function holdPast(rows, l, mine) {
  if ((l.what !== 'hold-out-of-reach' && l.what !== 'hold-kept') || mine.length < 2) return false;
  const all = [...rows.values()], holding = mine.some((me) => handsOnCrew(rows.get(l.activity), all, me) > 0);
  return holding === (l.what === 'hold-out-of-reach');
}
