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

/** What says why the build `row` waits, as a note; `act`: there is something to try. */
function waitNote(rows, row, mine, act) {
  const w = waitWords(rows, row.wait, mine);
  return { kind: 'build', what: 'waiting', activity: row.id, why: w.why, note: `the build is waiting: ${w.waits}; ${w.clears}`,
    ...(w.body ? { body: w.body, who: nameIn(rows, w.body, mine) } : {}), ...(w.thing ? { thing: w.thing } : {}), ...(w.loose ? { loose: true } : {}), ...(act ? { act: true } : {}) };
}

/** A wait is over once it has been gone this long. #8717: the world can give one wait for two readings, none for the next, over and over, every 0.75 s: one wait. */
export const GONE_MS = 5000;
/** The same cause at the same part of a build calls a Soul again this long after its line was handed over. */
export const CALL_AGAIN_MS = 600_000;

const causeOf = ({ name, tested = null, body, thing, loose = false }) => JSON.stringify([name, tested, body ?? thing ?? null, loose]);
/** The part the build `id` is at: the one place its crews work on (`goal`); null while it has none, or several, as the world does not say which of them waits. */
function partOf(rows, id) {
  const at = new Set([...rows.values()].filter((r) => r.memberActivity === id && r.goal).map((r) => `${r.goal.bay}/${r.goal.slot}`));
  return at.size === 1 ? [...at][0] : null;
}

/**
 * The waits of the builds this Soul is in: what was said of each, and which called a listener. A wait calls at most once, when its line is
 * handed over, and only where the world states what is in the way; one that ends with nobody called leaves no mark. `saved`: a former `kept()`.
 */
export class BuildWaits {
  constructor(saved = null) {
    // build → its wait: the causes said, whether it called, since when it is gone, its part. `from`: the causes of a wait that called before this client began.
    this.now = new Map(Object.entries(saved?.now ?? {}).map(([id, from]) => [id, { said: new Set(), called: true, gone: null, part: null, from }]));
    this.told = Array.isArray(saved?.told) ? saved.told : []; // [{build, cause, part, at}]
  }

  /**
   * The notes for `events` at `now`: a wait once as it begins, once more for each other reason it has, however often the world words it anew, and
   * its end once. A build this Soul is no longer in, or that is gone from the copy, is forgotten, silently. `act`: the world states the cause.
   */
  notes(rows, mine, now) {
    const out = [];
    const gone = (w) => now - (w.gone ??= now) >= GONE_MS;
    const end = (id, w) => { this.now.delete(id); if (w.said.size) out.push({ kind: 'build', what: 'going-on', activity: id, note: 'the build waits no more: its work goes on' }); };
    for (const [id, w] of this.now) if (!rows.has(id) && gone(w)) this.now.delete(id);
    for (const row of rows.values()) {
      if (!row.members) continue;
      let w = this.now.get(row.id);
      if (!joinedBuild(row, mine)) { this.now.delete(row.id); continue; }
      if (!row.wait) { if (w && gone(w)) end(row.id, w); continue; }
      const cause = causeOf(row.wait);
      if (w && w.gone !== null && gone(w)) { end(row.id, w); w = undefined; }
      if (w?.from && !w.from.includes(cause)) w = undefined; // not the wait that called before this client began
      if (!w) w = { said: new Set(), called: false, gone: null, part: null };
      this.now.set(row.id, w);
      Object.assign(w, { gone: null, part: partOf(rows, row.id) ?? w.part });
      if (w.from) { w.before = w.from; delete w.from; }
      if (w.said.has(cause)) continue;
      w.said.add(cause);
      out.push(waitNote(rows, row, mine, row.wait.tested !== undefined));
    }
    return out;
  }

  /** The lines that call a listener now, each in the words of this moment. Nothing is marked: `handed` does that. */
  calls(rows, mine, now) {
    return [...this.now].flatMap(([id, w]) => {
      const row = rows.get(id);
      if (w.called || row?.wait?.tested === undefined || !joinedBuild(row, mine)) return [];
      return this.#quiet(id, causeOf(row.wait), partOf(rows, id) ?? w.part, now).length ? [] : [buildLine(waitNote(rows, row, mine, true))];
    });
  }

  /** The `lines` a listener was given: those of waits have called, for the cause and the part of now. Whether there was one. */
  handed(lines, rows, now) {
    const waits = lines.filter((l) => l.kind === 'member' && l.what === 'waiting' && this.now.has(l.activity) && rows.get(l.activity)?.wait);
    for (const { activity: id } of waits) {
      const w = this.now.get(id);
      w.called = true;
      this.told.push({ build: id, cause: causeOf(rows.get(id).wait), part: partOf(rows, id) ?? w.part, at: now });
    }
    return waits.length > 0;
  }

  /** The calls of the last ten minutes for `cause` at `part`. A part that is not known is not known to be another. */
  #quiet(id, cause, part, now) {
    return this.told.filter((t) => t.build === id && t.cause === cause && now >= t.at && now - t.at < CALL_AGAIN_MS && (t.part === null || part === null || t.part === part));
  }

  /** When these are to be read again with no change to the copy: a wait that is gone is over, or one kept quiet may call. Infinity for never. */
  due() {
    return Math.min(Infinity, ...[...this.now].flatMap(([id, w]) => [...(w.gone === null ? [] : [w.gone + GONE_MS]), ...(w.called ? [] : this.told.filter((t) => t.build === id).map((t) => t.at + CALL_AGAIN_MS))]));
  }

  /** What a restart needs: the waits that called, by the causes they had, and the calls of the last ten minutes. */
  kept(now) {
    this.told = this.told.filter((t) => now >= t.at && now - t.at < CALL_AGAIN_MS).slice(-64);
    const called = [...this.now].filter(([, w]) => w.called).slice(-8).map(([id, w]) => [id, w.from ?? [...new Set([...(w.before ?? []), ...w.said])].slice(-16)]);
    return { now: Object.fromEntries(called), told: this.told };
  }
}

/** Such a note as a stream's line: a wait whose cause the world states says what to try; the rest is news. */
export function buildLine(e) {
  const { kind: _, act, ...rest } = e;
  return { ...rest, kind: 'member', untrusted: true, ...(act ? { try: tryOf(e) } : {}) };
}
function tryOf(e) {
  if (e.who === 'you') return `\`leave ${e.activity}\`, walk out of the way, then \`join ${e.activity}\` again`;
  if (e.body) return `ask ${e.who} to step aside: \`say --to ${e.body} "<words>"\`, or end the turn: you are still in the build`;
  return `tell your owner what it waits for, or end the turn: you are still in the build (to go: \`leave ${e.activity}\`)`;
}
