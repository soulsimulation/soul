import { cleanName } from '../../soul/clean.mjs';

/** A plain refusal: a code for the words (words.mjs), and the numbers behind it. */
export const problem = (code, detail, more = {}) => Object.assign(new Error(detail), { code, model: true, ...more });
/** More than the workshop opens (limits.mjs, READS). */
export const tooMuch = (what, measured, limit) =>
  problem('file.too-much', `${what}: ${measured}, at most ${limit}`, { where: what, measured, limit });
/** A node of a glTF that holds itself, through whatever stands below it: its number, or -1. Every node and every link is looked at once. */
export function circleIn(nodes) {
  const below = (i) => (Array.isArray(nodes[i]?.children) ? nodes[i].children : []), state = new Uint8Array(nodes.length); // 1: on the way down, 2: done
  for (let r = 0; r < nodes.length; r++) {
    if (state[r]) continue;
    const way = [[r, 0]];
    state[r] = 1;
    while (way.length) {
      const top = way.at(-1), next = below(top[0])[top[1]++];
      if (next === undefined) state[way.pop()[0]] = 2;
      else if (state[next] === 1) return next;
      else if (state[next] === 0) {
        state[next] = 1;
        way.push([next, 0]);
      }
    }
  }
  return -1;
}
/** What `read` gives. A file that is wrong in a way nobody looked for ends as an unreadable one, never as a fault of the client's. */
export function reading(read) {
  try {
    return read();
  } catch (e) {
    if (e.model) throw e;
    if (e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError || e instanceof URIError) {
      throw problem('file.unreadable', `it does not read: ${e.message.slice(0, 200)}`, { cause: e });
    }
    throw e;
  }
}
/** A name out of a file as one short line: no signs that steer a screen, nothing long enough to be more than a name, no mark that ends the quotation it is told in. */
export const nameOf = (x, otherwise) => (typeof x === 'string' ? cleanName(x.slice(0, 200).replaceAll('"', "'"), 60) : '') || otherwise;
/** A picture that was there in another kind only: what the model names, and what was taken. */
export const stoodIn = (named, taken) => finding('picture.stood-in', 1, { fixed_by_convert: false, where: nameOf(named, 'a picture'), taken: nameOf(taken, 'another') });
/** One thing found in a file: `fixed_by_convert` is true, false, or 'ask' when only the owner knows; `answer` is the word that answers it. */
export const finding = (code, measured, more = {}) => ({ code, measured, fixed_by_convert: true, ...more });
