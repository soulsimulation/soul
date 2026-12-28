// soulsimulation/soulsimulation#11707: an id in brackets that came as a word of its own (`grab`, `prep-spoon`, `(<id>)`). It is never an act:
// it belongs to the name before it. Read alone, `grab:prep-spoon` took another spoon that has the name now, and the id went on as a verb.

const OPENS = /^\((?:s_)?[0-9a-f]{32}-\d+(?:\)$|,|$)/, CLOSES = /\)$/;
const PLACE_WORD = /^(?:in|inside|on|at|from|off|near|by|beside|around|under|behind)$/i;
/** The most words an id's brackets hold: `(<id>, 2.3 m NE)`. */
const INSIDE_MOST = 5;
const apart = (w) => w === undefined || w.includes('=') || /^(?:s_)?[0-9a-f]{32}-\d+$/.test(w);

/** Act words `list` with each bracketed id joined to the act and the name it was said with, and to the place after it; the same list
 *  when none stands alone. `isAct(word)`: whether that word is an act here. */
export function idsJoined(list, isAct) {
  if (!list.some((w) => OPENS.test(w))) return list;
  const out = [], end = (k) => { for (let m = k; m < Math.min(list.length, k + INSIDE_MOST); m++) if (CLOSES.test(list[m])) return m; return -1; };
  let from = 0; // where in `out` the words after the last joined id begin
  for (let k = 0; k < list.length; k++) {
    const last = OPENS.test(list[k]) ? end(k) : -1;
    if (last < 0 || out.length === from || apart(out.at(-1))) { out.push(list[k]); continue; }
    let at = out.findLastIndex((w, i) => i >= from && /^[a-z][\w-]*:/i.test(w));
    if (at < 0) at = out.findIndex((w, i) => i >= from && isAct(w));
    if (at < 0) at = from;
    let said = [...out.splice(at), ...list.slice(k, last + 1)];
    k = last;
    // "... (<id>) on the table": the place goes with it, up to the next act
    if (PLACE_WORD.test(list[k + 1] ?? '')) while (k + 1 < list.length && !apart(list[k + 1]) && !list[k + 1].includes(':') && (PLACE_WORD.test(list[k + 1]) || !isAct(list[k + 1]))) {
      const more = OPENS.test(list[k + 1]) ? end(k + 1) : k + 1;
      if (more < 0) break;
      said = [...said, ...list.slice(k + 1, more + 1)]; k = more;
    }
    out.push(said.join(' ')); from = out.length;
  }
  return out;
}

/** `take prep-spoon (<id>) on prep-table (<id>)`, an act and what it is on in one text with an id in brackets, as `<act>:<words>`; else null. */
export function actOnId(text, isAct) {
  const [, verb, said] = /^\s*([a-z][a-z_-]*)\s+(.+)$/is.exec(text) ?? [];
  return verb && !verb.includes(':') && /\((?:s_)?[0-9a-f]{32}-\d+[,)]/.test(said) && isAct(verb) ? `${verb}:${said.trim()}` : null;
}
