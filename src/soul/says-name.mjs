// says-name.mjs: whether words say a name. One rule, for the line that wakes a Soul (wake/wake.mjs, daemon/stream-lines.mjs) and for the
// line its memory keeps as said to it (people.mjs), so the two never differ on whom a line was for (soulsimulation/soulsimulation#8730).

/** One form for a name typed two ways: composed or decomposed letters, a straight or curly apostrophe, any case, any run of spaces. */
const folded = (v) => v.normalize("NFC").toLowerCase().normalize("NFC").replace(/[\u2018\u2019\u02BC]/g, "'").replace(/\s+/gu, " ").trim();
/** A letter, a digit, or a mark on one; not the marks that only style an emoji. */
const LETTER = /[\p{L}\p{N}]|(?![\uFE00-\uFE0F\u20E3])\p{M}/u;

/** Whether `words` say the whole of `name`, with no letter or digit against either end of it.
 *
 *  What it cannot tell: a name that is also an everyday word ("Will") is said by each line with that word in it; and in writing
 *  without spaces a name is found only where a space or a mark sets it off ("小明，过来", not "小明过来"). */
export function saysName(words, name) {
  if (typeof words !== "string" || typeof name !== "string") return false;
  const n = folded(name), w = folded(words);
  if (!n) return false;
  for (let k = w.indexOf(n); k >= 0; k = w.indexOf(n, k + 1)) {
    if (!LETTER.test([...w.slice(Math.max(0, k - 2), k)].at(-1) ?? "") && !LETTER.test(String.fromCodePoint(w.codePointAt(k + n.length) ?? 32))) return true;
  }
  return false;
}
