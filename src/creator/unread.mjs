// soulsimulation/soulsimulation#11583: a flag that is given and does nothing is refused, for every world verb in one place.
// `land raise --height 5` raised the ground by 3 m, its `--amount`, and answered ok: `land` takes every shape's flags, and
// each shape reads its own. So nothing here lists which verb takes which flag: the words are handed to the verb by
// `reading`, which keeps what the verb asked for, and what was given and never asked for is refused by name. A verb made
// later has this without a line of its own.

/** Words that are no flag of the command: what the client itself adds to them, the thing a verb is for, or a yes that is
 *  looked at only where there is something to say yes to (`--flood`, `--exact`). */
const OWN = new Set(['verb', 'land', 'kind', 'ref', 'refs', 'name', 'place', 'hour', 'extent', 'fields', 'only', 'asked', 'banks', 'spot', 'span', 'flood', 'exact', 'in']);
/** Verbs whose words are looked at together before anything is made (`selectRefusal`, `manyOf`): each says its own refusal. */
const apart = (w) => w.verb === 'select' || w.each !== undefined || w.scatter !== undefined;

/** `words` to hand on, and `unread()`: the refusal for the flags given that nobody asked for, or null. */
export function reading(words) {
  const read = new Set();
  const seen = new Proxy(words, { get(target, key) { read.add(key); return target[key]; } });
  return {
    words: seen,
    unread() {
      if (apart(words)) return null;
      const flag = (k) => `--${k}`, idle = Object.keys(words).filter((k) => words[k] !== undefined && !read.has(k) && !OWN.has(k));
      if (!idle.length) return null;
      // a water asked for by its middle and size is handed on as the area round them (`waterOf`)
      const does = [...read].filter((k) => typeof k === 'string' && !OWN.has(k)).flatMap((k) => (k === 'area' && words.spot !== undefined ? ['at', 'size'] : [k])).map(flag);
      const command = words.verb === 'land' && words.kind === undefined ? `land ${words.land}` : [words.verb === 'land' ? 'place' : words.verb, words.kind].filter(Boolean).join(' ');
      return {
        ok: false, code: 'flag.does-nothing', flags: idle.map(flag),
        detail: `${idle.map(flag).join(' and ')} ${idle.length === 1 ? 'does' : 'do'} nothing in this command, so nothing was sent. \`${command}\` goes by ${does.join(', ') || 'no flag'} here`,
      };
    },
  };
}
