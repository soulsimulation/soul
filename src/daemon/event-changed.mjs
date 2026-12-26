// soulsimulation/soulsimulation#10999: an event this Soul said it will come to, whose words or time its poster changed.
// Its interest stays, and it said it to the words before: so it is told once what changed, who changed it and how to
// drop out. What it said it to is kept in the daemon's state, so a change made while the daemon was down is told too.

/**
 * `items`: the calendar items in the copy (`calendarItems`); `known`: item id → `{words, start, end}` as this Soul knows
 * it. Returns `{changed, known}`: each item it is coming to that differs, with `was`, and what to keep. An item's words
 * can reach the copy after its record: while they are missing (or withheld) those known are kept, and nothing is told
 * of them. The first sight of an item tells nothing.
 */
export function eventsChanged(items, known, me) {
  const changed = [], next = {};
  for (const i of items) {
    if (!i.links.poster?.length || i.links.poster.includes(me) || !i.links.interested?.includes(me)) continue;
    const was = Object.hasOwn(known, i.id) ? known[i.id] : null, now = { words: i.words ?? was?.words ?? null, start: i.start, end: i.end };
    next[i.id] = now;
    if (!was) continue;
    const words = was.words !== null && was.words !== now.words, time = was.start !== now.start || was.end !== now.end;
    if (words || time) changed.push({ item: i, was, words, time });
  }
  return { changed, known: next };
}
