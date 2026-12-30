// Touch by offer and accept (0.134 T1, T2): a handshake, a hug, a high five or holding hands, offered to one Soul.
// Dancing together (T3) is offered to up to seven at once; each who accepts dances, all on one beat. Following
// (0.135 G2): `together offer follow <body id>` asks to follow that Soul; once it accepts, this Soul's own follow
// order walks it along that Soul's trail, 1 to 2.5 m behind, until either leaves or this Soul acts on its own. When the other accepts,
// the activity starts and the world aims each one's move at the other (`content/kinds/together/`, each role naming
// its move). Each command is the intents it sends, built here with no daemon and no world, so it is read and tested
// on its own.
//
//   together offer <activity> <body id|name> [...]       an activity the world serves, by its word (`hug`, `partner-dance`,
//                                                        `group-jumping-jacks`): `together kinds` lists each with its
//                                                        card, how many it asks, how close they stand and where it is
//                                                        played. One played at a thing (a harvest's basket) is offered
//                                                        at the nearest of that kind in the copy; any other where this
//                                                        Soul stands
//   together accept|decline <offer id>                   accepts, and both touch; or declines, and nobody moves
//   together accept|decline <activity>                   the newest open offer of that activity to this Soul
//   together leave <offer id | activity>                 leaves it (\`activity:leave\`, always taken): a touch, a dance,
//                                                        any activity; by its word, the newest of that kind in the copy
//   together withdraw <offer id | activity>              this Soul's own offer taken back before it is answered: the
//                                                        asker's `activity:leave` of it ends it, and an accept after it
//                                                        is refused `offer-withdrawn`; by its word, this Soul's newest
//                                                        offer of that activity (#4700)
//
// The offer's id: the other's `wait` shows `{"kind":"together","what":"offered","touch":..,"offer":..,"from":..}`.
// When the touch is done, either one leaves it with `together leave <id>` (`activity:leave`). Holding hands,
// the first to walk leads and the other walks beside it (0.135 R1); a leave, a sit or lie, or the other's own walk or
// act lets go, and both hands come free.

import { CARRY_ENTRY } from '../carry/carry.mjs';

/**
 * The activities the world serves (0.135), as it serves them: its `souls-activities/1` record, fetched with its entries
 * (`pair/pair.mjs` `activitiesServed`). Each is offered by its word (`group-jumping-jacks`), under the name the world
 * serves it by (never one worked out here), the offerer in the role the world names, to as many as it asks; `card` is
 * its entry's card, `near_m` how close two members stand for its moves to reach (none: no distance is checked), `at` the
 * kind of thing it is played at (none: anywhere). The carry crew is `carry offer`'s; one with no offerer is proposed at
 * its thing, not offered. → [{word, kind, pin, role, most, card, near_m, at}], by word
 */
export function activitiesIn(served) {
  const list = Array.isArray(served?.activities) ? served.activities : [];
  return list
    .filter((a) => typeof a?.name === 'string' && typeof a.kind === 'string' && typeof a.word === 'string' && typeof a.offerer === 'string' && a.kind !== CARRY_ENTRY)
    .map((a) => ({ word: a.word, kind: a.kind, pin: a.name, role: a.offerer, most: Number.isInteger(a.asks) ? a.asks : 1, card: typeof a.card === 'string' ? a.card : '', near_m: typeof a.near_m === 'number' ? a.near_m : null, at: typeof a.at === 'string' ? a.at : null }))
    .sort((a, b) => a.word.localeCompare(b.word));
}

/** The activity a word names among `activitiesIn`: its word, its kind (`eden:hug`), its plain name, the one word it
 *  starts (`harvest` for `harvest-together`), or the one word it holds whole (`yoga` for `group-yoga`, `applause` for
 *  `round-of-applause`, `jumping-jacks` for `group-jumping-jacks`); null if none or more than one. */
export function activityNamed(list, word) {
  const w = String(word ?? '').toLowerCase().replace(/_activity$/, '');
  const d = w.replace(/_/g, '-');
  const exact = list.find((a) => a.word === d || a.kind === w || a.kind.replace(/^.*:/, '') === w);
  if (exact) return exact;
  const starts = list.filter((a) => a.word.startsWith(`${d}-`));
  if (starts.length) return starts.length === 1 ? starts[0] : null;
  const holds = d ? list.filter((a) => `-${a.word}-`.includes(`-${d}-`)) : [];
  return holds.length === 1 ? holds[0] : null;
}

/** A name as the world spells a movement's and a role's own (its `own_moves::spelled`); anything else is not printed. */
const SPELLED = /^[a-z][a-z0-9_]{0,39}$/;
/** The most letters of an invitation's line on what is done: two sides with eight movements each fit. */
const DOES_MOST = 1000;
/** One movement in words. One of a creator's own (`<its kind>/<name>`) is their word, not this client's: in quotes. */
const moveSaid = (m) => {
  const all = String(m?.move ?? ''), name = all.slice(all.lastIndexOf('/') + 1), own = name !== all;
  return `${!SPELLED.test(name) ? 'a movement' : own ? `"${name}"` : name}${m?.touches === true ? ' (touches the other)' : ''}`;
};

/**
 * What the members of an activity do, in order, in words, for whoever is asked before it says yes
 * (soulsimulation/soulsimulation#10932): `wave, then "salute", then hug (touches the other)`. The world serves each role's
 * movements (`moves`: each by its name, `touches` when it is made at a point of another's body); roles that do not make
 * the same are said one by one, with the one who asks named. `kind` is the served row, or the full name an offer carries:
 * a yes is for that very list, so only the row of that name counts, and one that is not here is said to be missing where
 * the world serves such lists. Null: it serves none. `most`: a longer text is cut at a role, and says so. `asker`: the
 * role of the one who asks, the served `offerer` where none is given.
 */
export function doesIn(served, kind, { most = Infinity, asker } = {}) {
  const rows = Array.isArray(served?.activities) ? served.activities : [], listed = (r) => Array.isArray(r?.moves) && r.moves.length > 0;
  const row = typeof kind === 'string' ? rows.find((a) => a?.name === kind) : kind;
  if (!row) return rows.some((a) => Array.isArray(a?.roles) && a.roles.some(listed)) ? 'what it does, and whether it touches, is not in the list this client has: look at `together kinds` before you say yes' : null;
  const lists = (Array.isArray(row.roles) ? row.roles : []).filter(listed).map((r, i) => {
    const role = String(r.role ?? '').replace(/^.*:/, '');
    return { role: `${SPELLED.test(role) ? role : `role ${i + 1}`}${role && r.role === (asker === undefined ? row.offerer : asker) ? ' (who asks)' : ''}`, does: r.moves.map(moveSaid).join(', then '), touches: r.moves.some((m) => m?.touches === true) };
  });
  if (!lists.length) return null;
  const said = lists.length === row.roles.length && lists.every((l) => l.does === lists[0].does) ? [lists[0].does] : lists.map((l) => `${l.role}: ${l.does}`);
  let n = 0, letters = 0;
  while (n < said.length && (letters += said[n].length + 2) <= most) n++;
  const rest = lists.slice(n);
  return n === said.length ? said.join('; ') : [...said.slice(0, n), `${rest.length} more ${rest.length === 1 ? 'role' : 'roles'}${rest.some((l) => l.touches) ? ', with movements that touch the other' : ''}: \`together kinds\` has all of it`].join('; ');
}
/** What the world has one member do for as long as it is in an activity, in words (`dance`): the movements the world
 *  serves for its role, which it makes itself. `kind`: the activity's
 *  name, as a row of the copy gives it (without its version) or in full; `role`: as the member's row gives it. Null: none served. */
export function movesOfRole(served, kind, role) {
  const row = (Array.isArray(served?.activities) ? served.activities : []).find((a) => a?.name === kind || String(a?.name ?? '').split('@')[0] === kind);
  const mine = (Array.isArray(row?.roles) ? row.roles : []).find((r) => String(r?.role ?? '').replace(/^.*:/, '') === String(role ?? '').replace(/^.*:/, ''));
  return Array.isArray(mine?.moves) && mine.moves.length ? mine.moves.map((m) => moveSaid({ move: m?.move })).join(', then ') : null;
}

/** The same for an invitation's line. `asker`: the role its offer was made in, which the offer's event names (field 9) where it is not the
 *  served `offerer`: another client may offer in any. */
export const doesAsked = (served, name, asker) => doesIn(served, name, { most: DOES_MOST, asker });

/** Every activity the world serves, for `together kinds`: those `together offer` takes (`activitiesIn`), and the rest
 *  with how each is played instead: the carry crew by `carry offer`, one with no offerer at its thing (a frisbee game:
 *  take a place at it). `does`: what its members do, in order (`doesIn`). → [{word, card, does?, asks, near, where, how?}], by word */
export function kindsListed(served) {
  const offered = activitiesIn(served);
  const words = new Set(offered.map((a) => a.word));
  const does = new Map((Array.isArray(served?.activities) ? served.activities : []).map((a) => [a?.kind, doesIn(served, a)]));
  const rest = (Array.isArray(served?.activities) ? served.activities : [])
    .filter((a) => typeof a?.word === 'string' && typeof a.kind === 'string' && !words.has(a.word))
    .map((a) => ({ word: a.word, card: typeof a.card === 'string' ? a.card : '', most: Number.isInteger(a.asks) ? a.asks : 1, near_m: typeof a.near_m === 'number' ? a.near_m : null, at: typeof a.at === 'string' ? a.at : null, kind: a.kind }));
  const thing = (k) => k.replace(/^.*:/, '').replace(/_/g, ' ');
  return [...offered.map((a) => ({ ...a, how: null })), ...rest.map((a) => ({ ...a, how: a.kind === CARRY_ENTRY ? '`carry offer <thing> <body id|name>`' : `at a ${thing(a.at ?? a.kind)}: \`find ${thing(a.at ?? a.kind)}\`, then act on it to take a place` }))]
    .sort((a, b) => a.word.localeCompare(b.word))
    .map(({ word, kind, card, most, near_m: near, at, how }) => ({ word, ...(card ? { card } : {}), ...(does.get(kind) ? { does: does.get(kind) } : {}), asks: most, near: near === null ? 'any distance' : `within ${near} m`, where: at ? `at a ${thing(at)} (${at})` : 'anywhere', ...(how ? { how } : {}) }));
}

const ID = /^[0-9a-f]{32}-\d+$/;
const USAGE = 'together offer <activity `together kinds` lists> <body id|name> [...] | together accept|decline|leave|withdraw <offer id | activity>';
const no = (code, detail) => ({ code, detail });

/** The intents a `together` request sends, or a refusal by name. `place` is the node an offer played anywhere goes
 *  under; `thingAt(kind)`, the nearest thing of that kind in the copy, the one an offer played at a thing goes under. */
export function togetherIntents(req, { place, served = null, thingAt = null }) {
  switch (req.do) {
    case 'offer': {
      // An activity the world serves, by its word; one played at a thing goes under the nearest of that kind.
      const a = activityNamed(activitiesIn(served), req.touch);
      const to = [req.to].flat();
      if (!a && !(served?.activities)) return no('together-not-served', 'this world has served no list of its activities yet: `status`, then try again once the daemon has signed in');
      if (!a && req.touch !== undefined && !ID.test(String(req.touch))) return no('together-unknown', `no activity ${String(req.touch).slice(0, 40)} here: \`together kinds\` lists what this world serves`);
      if (!a || !to.length || to.length > a.most || !to.every((t) => ID.test(String(t ?? '')))) return no('together-usage', a ? `together offer ${a.word} <body id|name>${a.most > 1 ? ` [... up to ${a.most}]` : ''}` : USAGE);
      const under = a.at ? thingAt?.(a.at) ?? null : place;
      if (a.at && !ID.test(String(under ?? ''))) return no('together.at-its-thing', `${a.word} is played at a ${a.at.replace(/^.*:/, '').replace(/_/g, ' ')} (${a.at}): none is in this Soul's copy; \`find ${a.at.replace(/^.*:/, '').replace(/_/g, ' ')}\``);
      if (!ID.test(String(under ?? ''))) return no('together-no-place', 'this Soul stands nowhere in its copy yet: look first');
      return [{ verb: 'activity:offer', target: under, params: { 1: a.pin, 2: a.role, 3: to } }];
    }
    case 'accept': case 'decline': case 'leave': {
      if (!ID.test(String(req.offer ?? ''))) return no('together-names-an-offer', `together ${req.do} <offer id | activity>`);
      return [{ verb: `activity:${req.do}`, target: req.offer }];
    }
    // The asker leaving its own offer, nobody in it yet, ends it (`sim::activity` leave and withdraw).
    case 'withdraw': {
      if (!ID.test(String(req.offer ?? ''))) return no('together-names-an-offer', 'together withdraw <offer id | activity>');
      return [{ verb: 'activity:leave', target: req.offer }];
    }
    default: return no('together-usage', USAGE);
  }
}

/** The word an offer's kind (its event's field 2) is offered by, `<entry>_activity` with dashes (`hug`,
 *  `group-jumping-jacks`); null when it is no entry's activity (a conversation, a give). */
export function touchOf(kind) {
  const plain = String(kind ?? '').split('@')[0];
  return /^[^:]+:[a-z0-9_]+_activity$/.test(plain) ? plain.replace(/^.*:/, '').replace(/_activity$/, '').replace(/_/g, '-') : null;
}
