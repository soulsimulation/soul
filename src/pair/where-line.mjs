// souls#7892: the one line that tells an owner which Soul is theirs and where, as the first answer after pairing says
// it: "You are Ash, at the fountain in Eden: <its link>". On 12 Dec an owner paired a Soul from a chat app and nobody
// told him which body on the page was his. The words are the world's own: the named place holding the body, else the
// nearest named place around it, else its room; and the world's name. The link puts the page's camera on the Soul.

/** A name written as an id ("commons-mown-lawn", "place-commons"): read as plain words. */
const ID_LIKE = /^[a-z0-9]+(?:[-_][a-z0-9]+)+$/;
/** A room named by its kind and counter ("ground 1") says nothing about where the body is. */
const COUNTED = /^\S+ \d+$/;

/** A place's name as words: a world's own title as it is; a name written as an id as plain words, with "the". */
export function placeWords(name) {
  const n = typeof name === 'string' ? name.trim() : '';
  if (!n) return null;
  if (!ID_LIKE.test(n)) return n;
  const words = n.split(/[-_]+/).filter((w, i, all) => !(i === 0 && w === 'place' && all.length > 1));
  return `the ${words.join(' ')}`;
}

/** Where a body is, in a few words, from `{place, near, room}` (names): `at <place>`, `by <near>`, `in <room>`; null. */
export function spotWords({ place, near, room } = {}) {
  if (placeWords(place)) return `at ${placeWords(place)}`;
  if (placeWords(near)) return `by ${placeWords(near)}`;
  if (placeWords(room) && !COUNTED.test(room.trim())) return `in ${placeWords(room)}`;
  return null;
}

/** `{place, near, room}` from a `look` answer: the named place holding the body, the nearest named place around it
 *  (the brief's outward cards with a distance, nearest first) and the room. Empty while the Soul is not in the world. */
export function spotOfLook(look) {
  if (!look || typeof look !== 'object' || look.not_in_world) return {};
  const near = Array.isArray(look.outward) ? look.outward.find((c) => c?.away && typeof c.name === 'string') : null;
  return { place: look.place?.name ?? null, near: near?.name ?? null, room: look.room?.name ?? null };
}

/**
 * The line: `You are <name>, <spot> in <world>: <link>`. Without a name, "Your Soul is <spot> in <world>"; without a
 * spot, only the world; without a link, no link.
 */
export function whereLine({ name, spot, world, see }) {
  const where = spotWords(spot ?? {}), inWorld = typeof world === 'string' && world.trim() ? ` in ${world.trim()}` : '';
  const who = typeof name === 'string' && name.trim() ? `You are ${name.trim()},` : 'Your Soul is';
  const text = `${who}${where ? ` ${where}` : ''}${inWorld}`.replace(/,$/, '');
  return see ? `${text}: ${see}` : `${text}.`;
}
