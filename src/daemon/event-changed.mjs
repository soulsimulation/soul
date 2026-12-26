// soulsimulation/soulsimulation#10999: an event this Soul said it will come to, whose words or time its poster changed.
// Its interest stays, and it said it to the words before: so it is told once what changed, who changed it and how to
// drop out. What it said it to is kept in the daemon's state, so a change made while the daemon was down is told too.

/**
 * `items`: the calendar items in the copy (`calendarItems`); `known`: item id → `{words, start, end, from?}` as this Soul
 * knows it; `waits(id)`: whether a line that told of a change of that item waits still, read by nobody. Returns
 * `{changed, known, over}`: each item it is coming to that differs, with `was`; what to keep; and `over(id)`, whether a
 * waiting line about that item says nothing true any more. An item's words can reach the copy after its record: while they
 * are missing (or withheld) those known are kept, and nothing is told of them. The first sight of an item tells nothing.
 *
 * One line waits for one item: a change on top of one nobody read yet is told from what the Soul knew before both
 * (`from`), in the older line's place, and not at all when the item is back as it was then.
 */
export function eventsChanged(items, known, me, waits = () => false) {
  const changed = [], next = {}, anew = new Set();
  for (const i of items) {
    if (!i.links.poster?.length || i.links.poster.includes(me) || !i.links.interested?.includes(me)) continue;
    const old = Object.hasOwn(known, i.id) ? known[i.id] : null, now = { words: i.words ?? old?.words ?? null, start: i.start, end: i.end };
    next[i.id] = now;
    if (!old) continue;
    const { from, ...was } = old, before = from && waits(i.id) ? from : was;
    if (same(was, now)) { if (before === from) now.from = from; continue; }
    anew.add(i.id);
    if (same(before, now)) continue;
    now.from = before;
    changed.push({ item: i, was: before, words: wordsDiffer(before, now), time: timeDiffers(before, now) });
  }
  return { changed, known: next, over: (id) => !Object.hasOwn(next, id) || anew.has(id) };
}
const wordsDiffer = (a, b) => a.words !== null && a.words !== b.words;
const timeDiffers = (a, b) => a.start !== b.start || a.end !== b.end;
const same = (a, b) => !wordsDiffer(a, b) && !timeDiffers(a, b);
