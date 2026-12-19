// soulsimulation/soulsimulation#8743: why a build this Soul has joined is waiting. The world writes the reason on the build's own node while its
// work cannot go on and empties it once it does (sim `activity::F_MEMBER_WAIT`, read in `../brief/copy.mjs` as a row's `wait`). Here it becomes
// plain words: what the build waits for and what would clear it, for `look`, and for `events` once as it begins and once as it ends. Plain
// functions of the copy's rows, so each is read and tested on its own. A world that writes no reason changes nothing.

import { nameIn } from '../together/members.mjs';

/** What each reason the world gives means, and what would clear it, where its name alone says so: `[why, clears]`. */
const REASONS = {
  'member.crew-missing': () => ['it has too few free members for its next step', 'it goes on when more Souls join it or a busy member is free'],
  'member.part-missing': () => ['no loose part that fits its next open place is there to take', 'it goes on when one is put down on its ground'],
  'member.support-missing': () => ['its next place needs other places filled first', 'it goes on when those are filled'],
  'member.ground': () => ['its members do not stand on the ground it is built on', 'it goes on when they do'],
  'member.crew-settling': () => ['a member who carries its part has not come to their place by it yet', 'it goes on when they get there; the world does not say what keeps them'],
  'member.clearance-waiting': () => ['one of its members has no free way to step aside', 'it goes on when there is room beside them'],
  'member.place-unreachable': () => ['a member could not reach their working place', 'that member leaves and joins again once the place is clear, or another Soul joins'],
  'part.way-blocked': () => ['its part has no clear way', null],
  'part.out-of-reach': () => ['its part cannot be brought to its place from where it is held', null],
  'object.private': () => ['the part it needs is another\'s, not open to its members', null],
};
const UNSAID = 'the world does not say what would clear it';

/**
 * A row's `wait` in words. A body is named only where the world states one (`tested` a body, with its id): the words of a refusal can name
 * the body that moves, which is not the one in the way, so they are never read for one. A thing likewise.
 * → {why: the reason's name, waits, clears, body?, thing?, loose?}
 */
export function waitWords(rows, wait, mine = []) {
  const { name: why, tested, body, thing, loose } = wait;
  if (tested === 'body') {
    if (!body) return { why, waits: 'someone stands in the way', clears: 'it goes on when they move' };
    if (mine.includes(body)) return { why, waits: 'you stand in the way', clears: 'it goes on when you are out of the way', body };
    const who = nameIn(rows, body, mine);
    return { why, waits: `${who} stands in the way`, clears: `it goes on when ${who} moves`, body };
  }
  if (tested === 'at-rest') {
    if (!thing) return { why, waits: 'the ground or something at rest is in the way', clears: UNSAID };
    const what = rows.has(thing) ? `${nameIn(rows, thing)} (${thing})` : `a thing (${thing})`;
    return { why, waits: `${what} is in the way`, clears: loose ? 'it can be carried away, and the build goes on once it is' : 'it goes on when that is moved; the world does not say a Soul can carry it away', thing, ...(loose ? { loose: true } : {}) };
  }
  const [waits, clears] = (Object.hasOwn(REASONS, why) ? REASONS[why]() : null) ?? [`the world refuses its next step (${why})`, null];
  return { why, waits, clears: clears ?? UNSAID };
}

/** The builds this Soul has joined whose node says why they wait now: their rows. `mine`: this Soul's ids (its Soul's, its body's). */
const joinedBuild = (row, mine) => Boolean(row?.members?.some((m) => mine.includes(m.body) || mine.includes(m.soul)));

/** `look`'s line for a build this Soul has joined, while it waits; null when it does not. */
export function waitLine(rows, row, mine) {
  if (!row?.wait || !joinedBuild(row, mine)) return null;
  const w = waitWords(rows, row.wait, mine);
  return `this build is waiting: ${w.waits}; ${w.clears} (${w.why})`;
}

/** What says why the build `row` waits, as a note; `act`: it asks for a turn. */
function waitNote(rows, row, mine, act) {
  const w = waitWords(rows, row.wait, mine);
  return { kind: 'build', what: 'waiting', activity: row.id, why: w.why, note: `the build is waiting: ${w.waits}; ${w.clears}`,
    ...(w.body ? { body: w.body, who: nameIn(rows, w.body, mine) } : {}), ...(w.thing ? { thing: w.thing } : {}), ...(w.loose ? { loose: true } : {}), ...(act ? { act: true } : {}) };
}

/**
 * The notes for `events`, from the copy as it is now and `before` (id → what was said of that build's wait; changed here): a wait once for
 * each reason it has, however often the world words it anew, and its end once. `act`: the line asks for a turn, at most one in a wait: the
 * world states what is in the way, and no turn was asked for that at this build before. A build this Soul is no longer in is forgotten, silently.
 */
export function waitNotes(rows, before, mine) {
  const out = [];
  for (const row of rows.values()) {
    if (!row.members) continue;
    const was = before.get(row.id);
    if (!joinedBuild(row, mine)) { if (was) before.delete(row.id); continue; }
    if (!row.wait) {
      if (!was) continue;
      was.turned = false;
      if (!was.now.size) continue;
      was.now.clear();
      out.push({ kind: 'build', what: 'going-on', activity: row.id, note: 'the build waits no more: its work goes on' });
      continue;
    }
    const { name, tested = null, body, thing, loose = false } = row.wait, key = JSON.stringify([name, tested, body ?? thing ?? null, loose]);
    const seen = was ?? { now: new Set(), told: new Set(), turned: false };
    if (!was) before.set(row.id, seen);
    if (seen.now.has(key)) continue;
    seen.now.add(key);
    const act = tested !== null && !seen.turned && !seen.told.has(key);
    if (act) { seen.turned = true; seen.told.add(key); }
    out.push(waitNote(rows, row, mine, act));
  }
  return out;
}

/** The turns asked for waits, as they are kept over a restart of the client (the newest 8 builds, 16 causes each): so the same wait asks for no second one. */
export const keptWaits = (before) => Object.fromEntries([...before].filter(([, w]) => w.told.size).slice(-8).map(([id, w]) => [id, { told: [...w.told].slice(-16), turned: w.turned }]));
export const waitsFrom = (kept) => new Map(Object.entries(kept ?? {}).map(([id, w]) => [id, { now: new Set(), told: new Set(w.told), turned: w.turned === true }]));

/**
 * A line kept for `next` or a stream, as it stands now: a wait in the words of this moment, or null once the build waits no more or this Soul
 * has left it. Undefined, so it is kept back, while the copy does not hold this Soul's body, or the world states no cause just now. Any other
 * line: itself.
 */
export function waitNow(rows, line, mine) {
  if (line.kind !== 'member' || line.what !== 'waiting') return line;
  if (mine.length < 2) return undefined;
  const row = rows.get(line.activity);
  if (!row?.wait || !joinedBuild(row, mine)) return null;
  return row.wait.tested === undefined ? undefined : buildLine(waitNote(rows, row, mine, true));
}

/** Such a note as a stream's line: a wait whose cause the world states asks for a turn; the rest is news. */
export function buildLine(e) {
  const { kind: _, act, ...rest } = e;
  return { ...rest, kind: 'member', untrusted: true, ...(act ? { try: tryOf(e) } : {}) };
}
function tryOf(e) {
  if (e.who === 'you') return `\`leave ${e.activity}\`, walk out of the way, then \`join ${e.activity}\` again`;
  if (e.body) return `ask ${e.who} to step aside: \`say --to ${e.body} "<words>"\`, or end the turn: you are still in the build`;
  return `tell your owner what it waits for, or end the turn: you are still in the build (to go: \`leave ${e.activity}\`)`;
}
