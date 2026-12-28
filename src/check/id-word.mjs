// soulsimulation/soulsimulation#11707: an id in brackets that came as a word of its own (`grab`, `prep-spoon`, `(<id>)`). It is never an act:
// it belongs to the name before it. Read alone, `grab:prep-spoon` took another spoon that has the name now, and the id went on as a verb.

const OPENS = /^\((?:s_)?[0-9a-f]{32}-\d+(?:\)$|,|$)/, CLOSES = /\)$/;
const ONE_ID = /[0-9a-f]{32}-\d+/;
const PLACE_WORD = /^(?:in|inside|on|at|from|off|near|by|beside|around|under|behind)$/i;
/** The most words an id's brackets hold: `(<id>, 2.3 m NE)`. */
const INSIDE_MOST = 5;
const apart = (w) => w === undefined || w.includes('=') || /^(?:s_)?[0-9a-f]{32}-\d+$/.test(w);

/** Act words `list` with each bracketed id joined to the act and the name it was said with, and to the place after it; the same list
 *  when none stands alone. `isAct(word)`: whether that word is an act here; `isName(id, words)`: whether the thing with that id is called
 *  just these words, which says best where its act begins (`grab greens-bowl grab prep-spoon (<id>)`, `take:light switch box (<id>)`). */
export function idsJoined(list, isAct, isName = () => false) {
  if (!list.some((w) => OPENS.test(w))) return list;
  const out = [], end = (k) => { for (let m = k; m < Math.min(list.length, k + INSIDE_MOST); m++) if (CLOSES.test(list[m])) return m; return -1; };
  let from = 0; // where in `out` the words after the last joined id begin
  for (let k = 0; k < list.length; k++) {
    const last = OPENS.test(list[k]) ? end(k) : -1;
    if (last < 0 || out.length === from || apart(out.at(-1))) { out.push(list[k]); continue; }
    const colon = (w) => /^[a-z][\w-]*:/i.test(w), id = ONE_ID.exec(list[k])[0];
    // how many words the act that begins at `i` has: `grab`, `pick up`; 0 where none begins
    const act = (i) => (i < out.length - 2 && isAct(`${out[i]}_${out[i + 1]}`) ? 2 : isAct(out[i]) ? 1 : 0);
    const named = (i) => (colon(out[i]) ? [out[i].slice(out[i].indexOf(':') + 1), ...out.slice(i + 1)] : act(i) ? out.slice(i + act(i)) : []).join(' ');
    let at = out.findIndex((_, i) => i >= from && named(i) && isName(id, named(i)));
    if (at < 0) {
      at = out.findLastIndex((w, i) => i >= from && colon(w));
      if (at < 0) at = out.findIndex((_, i) => i >= from && act(i));
      // `grab:<id>`, `pick`, `up`, `prep-spoon`, `(<id>)`: an act with a name after it begins the next one, unless a place word stands before it
      for (let i = at + Math.max(act(at), 1); at >= 0 && i < out.length - 1 && !PLACE_WORD.test(out[i]); i++) if (act(i)) { at = i; i += act(i) - 1; }
    }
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
