// A deck of slides, read before it is sent (soulsimulation/soulsimulation#9218). The world keeps a text's words by
// reference and never reads them, so a wrong count of slides or a picture that does not exist was found out in front of
// the audience. The world serves how a deck is read and which pictures there are, after its entries (`souls-slides/1`:
// `{format, deck: {slides_part_at, lines_part_at, picture_line, slides, bytes}, pictures: [{id, title}]}`, kept by `pair/pair.mjs`
// `slidesServed`); nothing of the rule or the list is kept here. A world that serves none: the act goes as it is.
//
// Which act takes a deck, its entry says, for any kind: a face shows one slide of a text field (`shows: {field, slide}`)
// and the form sets that field to a text it takes. Its one `count` is the number of slides.

export const SLIDES_FORMAT = 'souls-slides/1';

/** The arguments of `form` that a deck goes in: `{text, count}` (`count` null when the form takes none, or several);
 *  null for a form that sets no deck. */
export function deckForm(entry, form) {
  const f = entry?.forms?.[form], faces = entry?.looks?.shape?.faces;
  const fields = new Set((Array.isArray(faces) ? faces : []).filter((x) => typeof x?.shows?.slide === 'string').map((x) => x.shows.field));
  const text = (f?.effects ?? []).filter((e) => e?.change === 'set' && fields.has(e.field)).map((e) => e.to?.arg).find((a) => f.takes?.[a]?.type === 'text');
  if (!text) return null;
  const counts = Object.keys(f.takes).filter((a) => f.takes[a]?.type === 'count');
  return { text, count: counts.length === 1 ? counts[0] : null };
}

/** The deck's slides, each its lines, as the page parts them; a part with no words is no slide. */
export function slidesIn(words, { slides_part_at: rule, lines_part_at: end }) {
  const parts = [[]];
  for (const l of String(words).split(/\r\n?|\n/).flatMap((x) => x.split(end))) {
    if (l.trim() === rule) parts.push([]); else parts.at(-1).push(l.replace(/\s+/g, ' ').trim());
  }
  return parts.map((p) => p.filter(Boolean)).filter((p) => p.length);
}

/**
 * Act `form` of a thing with entry `entry`, its arguments `args` as they go to the world (a text `{23: words}`), read by
 * what the world serves: `{args}` with the count filled in when none was given, `{refused: {code, detail, choices?}}` for a deck
 * the page would not show as its speaker means, or null for an act that takes no deck or a world that serves no rule.
 */
export function deckRead(entry, form, args, served) {
  const rule = served?.format === SLIDES_FORMAT ? served.deck : null;
  if (typeof rule?.slides_part_at !== 'string' || typeof rule.lines_part_at !== 'string' || !rule.lines_part_at) return null;
  const takes = deckForm(entry, form), words = takes?.count ? args?.[takes.text]?.[23] : undefined;
  if (typeof words !== 'string') return null;
  const no = (code, detail, more = {}) => ({ refused: { code, detail: `${detail}. Nothing was sent`, ...more } });
  const slides = slidesIn(words, rule), n = slides.length, stated = args[takes.count];
  const parted = `a line ${rule.slides_part_at} parts two slides, and ${rule.lines_part_at} ends a line`;
  if (!n) return no('deck.empty', `${takes.text}= has no slide with words: ${parted}`);
  if (n > rule.slides) return no('deck.too-many-slides', `the deck has ${n} slides and one holds at most ${rule.slides}: ${parted}`);
  const bytes = Buffer.byteLength(words);
  if (bytes > rule.bytes) return no('deck.too-long', `the deck is ${bytes} bytes and one holds at most ${rule.bytes}: shorten it`);
  // 0 is a count left out: `object <id> <form>` and a bare act word write the field's default into the words
  // (`offers.mjs` `actWords`), and no deck with a slide has 0
  if (stated && stated !== n) return no('deck.count-differs', `${takes.count}=${stated} is stated and the deck has ${n}: ${parted}. Leave ${takes.count}= out and it is counted for you, or change the deck`);
  // a line that names a picture is the rule's sign, then the id, with or without its `picture:`
  const sign = String(rule.picture_line ?? '').toLowerCase();
  const pictureOf = (l) => (sign && l.toLowerCase().startsWith(sign) ? /^\s*(\S+)$/.exec(l.slice(sign.length))?.[1].toLowerCase() : undefined);
  const ids = (Array.isArray(served.pictures) ? served.pictures : []).map((p) => p?.id).filter((id) => typeof id === 'string');
  for (const [i, lines] of slides.entries()) {
    const named = lines.map(pictureOf).filter(Boolean);
    if (named.length > 1) return no('deck.picture-twice', `slide ${i + 1} names ${named.length} pictures and one is drawn: keep one, or part the slide`);
    if (named.length && !ids.some((id) => id === named[0] || id === `picture:${named[0]}`)) {
      return no('deck.picture-unknown', `slide ${i + 1} names the picture ${named[0].replace(/^picture:/, '')}, and there is none by that name. There are: ${ids.map((id) => id.replace(/^picture:/, '')).join(', ') || 'none'}`, { choices: ids });
    }
  }
  return { args: { ...args, [takes.count]: n } };
}
