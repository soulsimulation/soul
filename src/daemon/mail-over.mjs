// What the chat that comes next hears of an owner's messages that were let go (soulsimulation/soulsimulation#10469). The directory
// closes one that nobody read in its 15 minutes, and this client lets go of it too (mail-time.mjs): the owner's page says
// so, but a chat that came a few minutes later heard nothing. Now it is told once, as a fact with its time: one line for
// all of them, never the message itself again. It cannot be served or answered with `ack`, and nothing here acts on it.
//
// It waits in the queue `next` hands from (next-queue.mjs), as one item, `line.list`. So it is saved with the Soul's state
// as the queue's messages are, a restart keeps it, and it goes out of there as it is handed.

/** A chat that comes later than this after the letting-go is told nothing of it. */
export const TOLD_WITHIN_MS = 86_400_000;
/** Of how many the words are told, the newest, and how many bytes of them together; the others are counted. So the
 *  line fits whole into the least a reader gives a chat (wake/hooks.mjs `PROMPT_MOST`): it is handed once, whole or not. */
export const TOLD_MOST = 3, WORDS_MOST = 600;
const KEPT_MOST = 100;

/** `list` with message `m` ({id, text, at}: `at` the directory's clock, seconds), let go at `gone` (ms, this machine's
 *  clock): oldest first, words only of those that can be told. */
export function letGo(list, m, gone) {
  const all = [...list.filter((x) => x.id !== m.id), { id: m.id, at: m.at, gone, text: String(m.text) }].sort((a, b) => a.at - b.at).slice(-KEPT_MOST);
  return all.map(({ text, ...x }, k) => (k < all.length - TOLD_MOST || text === undefined ? x : { ...x, text }));
}

/** Those of `list` still to be told: let go within TOLD_WITHIN_MS, and nothing newer from the owner is open or was
 *  answered since (`newest`, the latest such `at`): that one stands alone, as when the owner sent the same again. */
export const stillTold = (list, { now, newest = -Infinity }) => list.filter((m) => now - m.gone < TOLD_WITHIN_MS && !(newest > m.at));

/** The start of `words` that is at most `most` bytes, no sign in half. */
function startOf(words, most) {
  let n = 0, k = 0;
  for (const c of words) { n += Buffer.byteLength(c); if (n > most) break; k += c.length; }
  return words.slice(0, k);
}

/** The one line for `list`: the newest with their words, the count of the others, and what to do with it. */
export function overLine(list) {
  const told = list.filter((m) => m.text !== undefined).slice(-TOLD_MOST), each = Math.floor(WORDS_MOST / Math.max(told.length, 1));
  const messages = told.map((m) => {
    const text = startOf(m.text, each), cut = text !== m.text;
    return { at: new Date(m.at * 1000).toISOString(), text: cut ? `${text}…` : text, ...(cut ? { cut: true } : {}) };
  });
  const more = list.length - messages.length;
  return { kind: 'mail-over', messages, ...(more ? { more } : {}),
    note: 'your owner wrote this and no chat here answered it in its 15 minutes: it is over, no order to carry out now, and `ack` cannot answer it',
    try: 'tell your owner that you heard of it only now, and ask whether it still holds' };
}
