// soulsimulation/soulsimulation#8743: why a build this Soul has joined is waiting. The world writes the reason on the build's own node while its
// work cannot go on and empties it once it does (sim `activity::F_MEMBER_WAIT`, read in `../brief/copy.mjs` as a row's `wait`). Here it becomes
// plain words: what the build waits for and what would clear it, for `look`, and for `events` once as it begins and once as it ends. Plain
// functions of the copy's rows, so each is read and tested on its own. A world that writes no reason changes nothing.
// The world's own sentence (`words`) stands behind it, whole: it knows which place waits, what was tried and what the members can do.

import { nameIn } from '../together/members.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { waitKey, waitSaid } from './refusal.mjs';

/** What each reason the world gives means, and what would clear it, where its name alone says so: `[why, clears]`. */
const REASONS = {
  // soulsimulation/soulsimulation#10180: `more`, how many are missing; an older world does not say it
  'member.crew-missing': ({ more } = {}) => (more
    ? [`it needs ${more} more ${more === 1 ? 'Soul' : 'Souls'} for its next step`, `it can go on once ${more === 1 ? 'one more joins' : `${more} more join`} it`]
    : ['it has too few free members for its next step', 'it goes on when more Souls join it or a busy member is free']),
  'member.part-missing': () => ['no loose part that fits its next open place is there to take', 'it goes on when one is put down on its ground'],
  'member.part-assigned': () => ['another crew of its members already has its next part', 'it goes on when that crew is done with it'],
  'member.support-missing': () => ['its next place needs other places filled first', 'it goes on when those are filled'],
  'member.ground': () => ['its members do not stand on the ground it is built on', 'it goes on when they do'],
  'member.crew-settling': () => ['a member who carries its part has not come to their place by it yet', 'it goes on when they get there; the world does not say what keeps them'],
  'member.clearance-waiting': () => ['one of its members has no free way to step aside', 'it goes on when there is room beside them'],
  'member.place-unreachable': () => ['a member could not reach their working place', `${IDLE}: the world tries the place again by itself once the way there is clear; a thing that stands there has to be moved`],
  'member.lift-held': () => ['something is in the way of the part it is lifting', `${IDLE}: after a minute the world sets the part down and tries another place`],
  'part.way-blocked': () => ['its part has no clear way', null],
  'part.out-of-reach': () => ['its part cannot be brought to its place from where it is held', null],
  'object.private': () => ['the part it needs is another\'s, not open to its members', null],
};
/** soulsimulation/soulsimulation#7793: why a take-down waits (`member_parts: out`): the further names the world gives for one. */
const TAKE_DOWN = {
  'member.part-kept': () => ['every part still in its place keeps another up', null],
  'member.holder-missing': () => ['those who are to hold a standing part do not all have hold of it yet', 'it goes on when they do'],
  'member.part-by-more': () => ['its next part takes more than two to carry, which a take-down does not do yet', null],
  'member.origin-missing': () => ['its next part has no place on this ground where it lay before', null],
  'member.part-stands': () => ['its next part stands and has to be laid down first', null],
  'member.lay-blocked': () => ['the place where its part lay, and those beside it, are taken: its crew holds the part', null],
  'edit.would-bury': () => ['somebody stands where its part would be put down', 'it goes on when they step away'],
  'part.grip-out-of-reach': () => ['a member who carries its part is too far from it', 'it goes on when they stand by their end'],
  'part.way-back-held': () => ['its part cannot be moved back the way it came: one who walks beside it cannot go on', 'it goes on when their way is clear'],
};
/** The world's word that a take-down has nothing left that it may take out: it is over, and its members may go. No wait. */
export const PARTS_OUT = 'member.parts-out';
/** soulsimulation/soulsimulation#10034: this client's own word for a build with every place filled, which the world writes nowhere: it is over too. */
const ALL_FILLED = 'build.all-filled';
/** Waits that are a step of the work: the world names a member, moves it itself, and says that the builders have nothing to do. They call nobody. */
export const BY_ITSELF = new Set(['member.lets-pass']);
const isOver = (wait) => wait?.name === PARTS_OUT || wait?.name === ALL_FILLED;
const UNSAID = 'the world does not say what would clear it', NOT_LOOSE = 'it goes on when that is moved; the world does not say a Soul can carry it away';
const IDLE = 'the builders have nothing to do';
/** What this client says where it knows no more: left out beside the world's own words. */
const NOT_SAID = new Set([UNSAID, NOT_LOOSE]);

/**
 * A row's `wait` in words. A body is named only where the world states one (`tested` a body, with its id): the words of a refusal can name
 * the body that moves, which is not the one in the way, so they are never read for one. A thing likewise.
 * → {why: the reason's name, waits, clears (null: the world's words say it), says?: the world's words, body?, thing?, loose?}
 */
export function waitWords(rows, wait, mine = [], word = 'build') {
  const says = saysMore(wait) ? waitSaid(wait.words, rows.values()) : '', w = ownWords(rows, wait, mine, word);
  // where the world has a next step for its members, nobody is told that there is nothing to do
  const idle = waitKey(wait.words, true) !== '' && w.clears.startsWith(IDLE);
  return says ? { ...w, clears: idle || NOT_SAID.has(w.clears) ? null : w.clears, says } : w;
}
/** Whether the world's words of `wait` say more than its reason's name: a sentence, not only a thing's id or a place's number; what a build
 *  lacks is said whole by `REASONS`, unless the world adds a next step. */
const saysMore = ({ name, words }) => Boolean(words) && (waitKey(words, true) !== '' || (!LACKS.has(name) && words.trim().split(/\s+/).length > 4));
/** The end of a wait's line: what clears it, then the world's words. */
const restOf = (w) => [w.clears, w.says && `the world says: ${w.says}`].filter(Boolean).map((t) => `; ${t}`).join('');
function ownWords(rows, wait, mine, word) {
  const { name: why, tested, body, thing, loose } = wait;
  if (BY_ITSELF.has(why)) return { why, waits: `${!body ? 'one of its members lets' : mine.includes(body) ? 'you let' : `${nameSaid(nameIn(rows, body, mine))} lets`} others past first`, clears: 'the world does this by itself: stay in it' };
  if (tested === 'body') {
    if (!body) return { why, waits: 'someone stands in the way', clears: 'it goes on when they move' };
    if (mine.includes(body)) return { why, waits: 'you stand in the way', clears: 'it goes on when you are out of the way', body };
    const who = nameIn(rows, body, mine);
    return { why, waits: `${nameSaid(who)} stands in the way`, clears: `it goes on when ${nameSaid(who)} moves`, body };
  }
  if (tested === 'at-rest') {
    if (!thing) return { why, waits: 'the ground or something at rest is in the way', clears: UNSAID };
    const what = rows.has(thing) ? `${nameSaid(nameIn(rows, thing))} (${thing})` : `a thing (${thing})`;
    return { why, waits: `${what} is in the way`, clears: loose ? `it can be carried away, and the ${word} goes on once it is` : NOT_LOOSE, thing, ...(loose ? { loose: true } : {}) };
  }
  const [waits, clears] = [REASONS, TAKE_DOWN].find((x) => Object.hasOwn(x, why))?.[why](wait) ?? [`the world refuses its next step (${why})`, null];
  return { why, waits, clears: clears ?? UNSAID };
}

/** The builds this Soul has joined whose node says why they wait now: their rows. `mine`: this Soul's ids (its Soul's, its body's). */
const joinedBuild = (row, mine) => Boolean(row?.members?.some((m) => mine.includes(m.body) || mine.includes(m.soul)));

/** Why the work `row` waits: its own reason, else that of a crew the world formed for it (it writes a carry's on the crew: soulsimulation/soulsimulation#7793), one this Soul is in first. */
function waitOn(rows, row, mine = []) {
  if (!row || (row.wait && !row.wait.held)) return row?.wait ?? null;
  const crews = [...rows.values()].filter((c) => c.memberActivity === row.id && c.wait);
  return (crews.find((c) => joinedBuild(c, mine)) ?? crews[0])?.wait ?? row.wait ?? null;
}
/** The row as its members hear of it: its wait that of `waitOn`. */
const withWait = (rows, row, mine) => (row ? { id: row.id, kind: row.kind, members: row.members, wait: waitOn(rows, row, mine) } : row);

/** Whether the work `row` waits now, for one who is not in it. */
export const waitsNow = (rows, row) => { const wait = waitOn(rows, row); return Boolean(wait) && wait.name !== PARTS_OUT; };

/** `look`'s line for a build this Soul has joined, while it waits; null when it does not. `word`: what the work is (`build`, `take-down`).
 *  `beside`: also for one who is not in it. */
export function waitLine(rows, row, mine, word = 'build', beside = false) {
  const wait = waitOn(rows, row, mine);
  if (!wait || wait.name === PARTS_OUT || !(beside || joinedBuild(row, mine))) return null;
  const w = waitWords(rows, wait, mine, word);
  return `this ${word} is waiting: ${w.waits}${restOf(w)} (${w.why})`;
}

/** What this Soul does where it is itself in the way of the work `row`, or where the world has a next step for its members; null for neither. */
export function ownWay(rows, row, mine) {
  const wait = waitOn(rows, row, mine);
  if (BY_ITSELF.has(wait?.name)) return null;
  if (wait && !wait.body && joinedBuild(row, mine) && waitKey(wait.words, true)) return tryOf({ activity: row.id, step: true });
  return wait?.tested === 'body' && mine.includes(wait.body) && joinedBuild(row, mine) ? tryOf({ activity: row.id, who: 'you' }) : null;
}

/** What a member of a build that is over does next: in `events`, in `wait` and in a stream's line, whichever part it helped with. */
const toGo = (id) => `you are free to go: \`leave ${id}\``;
/** What says why the build `row` waits, or that it is over, as a note; `act`: there is something to try. */
function waitNote(rows, row, mine, act, word) {
  if (isOver(row.wait)) return { kind: 'build', what: 'over', activity: row.id, note: row.wait.name === PARTS_OUT ? `the ${word} is over: nothing is left that it may take out` : `the ${word} is done: all its places are filled, and you are still in it`, next: toGo(row.id), act: true };
  const w = waitWords(rows, row.wait, mine, word);
  return { kind: 'build', what: 'waiting', activity: row.id, why: w.why, ...(word === 'build' ? {} : { work: word }), note: `the ${word} is waiting: ${w.waits}${restOf(w)}`, ...(waitKey(row.wait.words, true) ? { step: true } : {}),
    ...(w.body ? { body: w.body, who: nameIn(rows, w.body, mine) } : {}), ...(w.thing ? { thing: w.thing } : {}), ...(w.loose ? { loose: true } : {}), ...(act ? { act: true } : {}) };
}

/** A wait is over once it has been gone this long. #8717: the world can give one wait for two readings, none for the next, over and over, every 0.75 s: one wait. */
export const GONE_MS = 5000;
/** The same cause at the same part of a build calls a Soul again this long after its line was handed over, as long as it stands. */
export const CALL_AGAIN_MS = 600_000;
/** #8834: one build calls at most once in this time, whatever its causes do. What was left out is in the words of the next call, or in `look`. */
export const CALL_EVERY_MS = 60_000;
/** What a build lacks, by the world's name for it: no one in it can clear it, so it calls once each time the build stands, and only
 *  after it has stood this long: between two parts the world can say so for a moment. */
const LACKS = new Set(['member.crew-missing', 'member.part-missing']);
export const LACKS_MS = 60_000;
/** #8834: at most this many causes of one build's wait are said in `events` in a minute; a further one once there is room, if it still stands. */
export const SAID_A_MINUTE = 3;

/** A wait's cause, by which it calls: another next step of the world's is another cause. */
const causeOf = ({ name, tested = null, body, thing, loose = false, more, words }) => { const step = waitKey(words, true); return JSON.stringify([name, tested, body ?? thing ?? null, loose, ...(more ? [more] : []), ...(step ? [step] : [])]); };
/** By which it is news in `events`: other words of the world's are, but not other numbers in them. */
const newsOf = (wait) => (saysMore(wait) ? `${causeOf(wait)} ${waitKey(wait.words)}` : causeOf(wait));
/** Whether only its next step is what a wait calls for: the world names nobody and nothing in the way. */
const byStep = (wait) => !wait.body && !wait.thing && waitKey(wait.words, true) !== '';
/** So many next steps of one build's call within `CALL_AGAIN_MS`: a build tries its places in turn, and each can have another. */
export const STEPS_CALL = 3;
/** Whether a wait is one that calls: the world states what is in the way, or says a next step. */
const canTry = (wait) => Boolean(wait) && !BY_ITSELF.has(wait.name) && (wait.tested !== undefined || waitKey(wait.words, true) !== '');
/** The part the build `id` is at: the one place its crews work on (`goal`); null while it has none, or several, as the world does not say which of them waits. */
function partOf(rows, id) {
  const at = new Set([...rows.values()].filter((r) => r.memberActivity === id && r.goal).map((r) => `${r.goal.bay}/${r.goal.slot}`));
  return at.size === 1 ? [...at][0] : null;
}

/** The world takes a build's wait back for each try and writes it anew when that fails, 1 s in 20 (a rack stood so for ten minutes): this long
 *  after it was last read, and as long as no place was filled, it is still what the build waits for. */
export const HELD_MS = 60_000;
/** How many parts stand in the assembly that `row` builds; null where the copy does not hold it. */
function partsIn(rows, row) {
  const site = rows.get(row?.parent);
  return site?.waits instanceof Map ? [...rows.values()].filter((r) => r.parent === site.id && !r.members && !r.soul).length : null;
}
/** Whether a crew of the work `row` is at another place than the one `wait` is about: the work goes on there. */
const elsewhere = (rows, row, wait, tried) => [...rows.values()].some((r) => r.memberActivity === row.id && r.goal && r.goal.slot !== wait.place && !tried?.has(r.goal.slot));
/** Whether such a wait outlives its try: one for a thing or a way does; a body that has moved, or a member who came, is no wait any more. */
const holds = (wait) => wait.tested !== 'body' && !LACKS.has(wait.name) && !isOver(wait);

/**
 * The waits of the builds this Soul is in: what was said of each, and what called a listener and when. The calls alone decide the next one
 * (#8834), not the wait: another cause, or another part, calls within the same wait too. A call counts when its line is handed over, and only a
 * wait where the world states what is in the way calls, or, once each time it stands, one that lacks Souls or parts (`LACKS`); one that ends with nobody called leaves no mark. `saved`: a former `kept()`.
 */
export class BuildWaits {
  /** `word`: a row's work as a member calls it (`build`, `take-down`). `full(rows, row)`: whether every place of the build is filled and this
   *  Soul has not asked to leave it. */
  constructor(saved = null, word = () => 'build', full = () => false) {
    this.word = word;
    this.full = full;
    this.now = new Map(); // build → its wait: the causes said (cause → when), since when it is gone, its part
    this.told = Array.isArray(saved?.told) ? saved.told : []; // the calls: [{build, cause, part, at, parts}]
    this.last = new Map(); // build → its wait as last read, and when: also of builds near that this Soul is not in
    this.stood = new Map(); // build → how many parts stood in it, and since when that has not changed
  }

  /** The row of work this Soul is in as it hears of it: full, it is over, whatever wait the world wrote last. */
  #row(rows, at, mine) {
    const row = withWait(rows, at, mine);
    return row && joinedBuild(row, mine) && this.full(rows, at) ? { ...row, wait: { name: ALL_FILLED } } : row;
  }
  /** Reads each build's wait, and puts back on its row (`wait`, `held: true`) one that was taken away only for the next try (`HELD_MS`), for
   *  every reader of the rows: `look`, `inspect`, `events` and the calls. Not while a crew works at another place. */
  #hold(rows, now) {
    for (const row of rows.values()) {
      if (!row.members || row.memberActivity) continue;
      const parts = partsIn(rows, row), was = this.stood.get(row.id), l = this.last.get(row.id);
      if (parts !== null && was?.parts !== parts) this.stood.set(row.id, { parts, since: now });
      if (row.wait && !row.wait.held) {
        if (was) was.wrote = now;
        if (row.wait.place != null) { const s = this.stood.get(row.id); if (s) (s.tried ??= new Set()).add(row.wait.place); }
        if (parts !== null && holds(row.wait)) this.last.set(row.id, { wait: row.wait, at: now, parts }); else this.last.delete(row.id);
      } else if (l && l.parts === parts && now - l.at < HELD_MS && !elsewhere(rows, row, l.wait, this.stood.get(row.id)?.tried)) Object.defineProperty(row, 'wait', { value: { ...l.wait, held: true }, configurable: true });
      else { this.last.delete(row.id); if (row.wait) delete row.wait; }
    }
    for (const [id, l] of this.last) if (now - l.at >= HELD_MS) this.last.delete(id);
    for (const id of this.stood.keys()) if (!rows.has(id) && !this.told.some((t) => t.build === id)) this.stood.delete(id);
  }
  /** Whether call `t` is of an earlier hold-up: parts went in since, and a minute or more after the last of them the world itself wrote a wait
   *  again: a build that goes on elsewhere, with one place blocked, is no new hold-up. */
  #earlier(t, now) { const s = this.stood.get(t.build); return s !== undefined && t.parts !== undefined && t.parts !== s.parts && (s.wrote ?? 0) - s.since >= LACKS_MS; }
  /** Whether the end of `build` was told: once, whatever comes after it. */
  #endTold(build) { return this.told.some((t) => t.build === build && t.over); }
  /** The work of `build` went on, or this Soul left it: what it lacks after this is a new lack. */
  #wentOn(build) { for (const t of this.told) if (t.build === build && t.lacks) t.wentOn = true; }

  /**
   * The notes for `events` at `now`: a wait once as it begins, once more for each other reason it has, however often the world words it anew, and
   * its end once. A build this Soul is no longer in, or that is gone from the copy, is forgotten, silently. `act`: the world states the cause.
   */
  notes(rows, mine, now) {
    this.#hold(rows, now);
    const out = [];
    const gone = (w) => now - (w.gone ??= now) >= GONE_MS;
    const end = (id, w) => { this.now.delete(id); this.#wentOn(id); if (w.said.size && !w.over) out.push({ kind: 'build', what: 'going-on', activity: id, note: `the ${rows.has(id) ? this.word(rows.get(id)) : 'build'} waits no more: its work goes on` }); };
    for (const [id, w] of this.now) if (!rows.has(id) && gone(w)) this.now.delete(id);
    for (const at of rows.values()) {
      // a crew of work this Soul is in is heard of as that work's
      if (!at.members || (at.memberActivity && rows.has(at.memberActivity))) continue;
      if (!joinedBuild(at, mine)) { this.now.delete(at.id); this.#wentOn(at.id); continue; }
      const row = this.#row(rows, at, mine);
      let w = this.now.get(row.id);
      if (!row.wait) { if (w && gone(w)) end(row.id, w); continue; }
      const cause = newsOf(row.wait);
      if (w && w.gone !== null && gone(w)) { end(row.id, w); w = undefined; }
      if (!w) w = { said: new Map(), gone: null, part: null };
      this.now.set(row.id, w);
      Object.assign(w, { gone: null, part: partOf(rows, row.id) ?? w.part, over: isOver(row.wait) });
      if (w.name !== row.wait.name) Object.assign(w, { name: row.wait.name, since: now });
      if (w.said.has(cause) || (!w.over && [...w.said.values()].filter((at) => now - at < 60_000).length >= SAID_A_MINUTE)) continue;
      w.said.set(cause, now);
      if (w.over && this.#endTold(row.id)) continue; // before a restart
      out.push(waitNote(rows, row, mine, canTry(row.wait), this.word(row)));
    }
    return out;
  }

  /** The lines that call a listener now, each in the words of this moment. Nothing is marked: `handed` does that. */
  calls(rows, mine, now) {
    return [...this.now].flatMap(([id, w]) => {
      const row = this.#row(rows, rows.get(id), mine);
      const over = isOver(row?.wait), lacks = LACKS.has(row?.wait?.name);
      if ((!canTry(row?.wait) && !over && !lacks) || !joinedBuild(row, mine)) return [];
      if (lacks && (w.name !== row.wait.name || now - w.since < LACKS_MS || this.told.some((t) => t.build === id && t.lacks === w.name && !(t.wentOn && now - t.at >= CALL_AGAIN_MS)))) return [];
      // its end is told once, at once, whatever else called before it
      const quiet = over ? this.#endTold(id) : this.#quiet(id, causeOf(row.wait), partOf(rows, id) ?? w.part, now, byStep(row.wait));
      return quiet ? [] : [buildLine(waitNote(rows, row, mine, true, this.word(row)))];
    });
  }

  /** The `lines` a listener was given: those of waits have called, for the cause and the part of now. Whether there was one. */
  handed(lines, rows, now, mine = []) {
    const at = (id) => this.#row(rows, rows.get(id), mine)?.wait;
    const waits = lines.filter((l) => l.kind === 'member' && (l.what === 'waiting' || l.what === 'over') && this.now.has(l.activity) && at(l.activity)
      && (l.what === 'over' || !l.why || l.why === at(l.activity).name)); // of the wait it said, not one that came since
    for (const { activity: id } of waits) {
      this.told.push({ build: id, cause: causeOf(at(id)), part: partOf(rows, id) ?? this.now.get(id).part, at: now, ...(isOver(at(id)) ? { over: true } : {}), ...(LACKS.has(at(id).name) ? { lacks: at(id).name } : {}), ...(byStep(at(id)) ? { step: true } : {}), ...(this.stood.has(id) ? { parts: this.stood.get(id).parts } : {}) });
    }
    return waits.length > 0;
  }

  /** Whether `cause` at `part` is not to call now. A part that is not known is not known to be another. `step`: it calls for its next step alone:
   *  the same one is the same at every part. A call of an earlier hold-up keeps none quiet but for `CALL_EVERY_MS`. */
  #quiet(id, cause, part, now, step) {
    if (step && this.told.filter((t) => t.build === id && t.step && now >= t.at && now - t.at < CALL_AGAIN_MS && !this.#earlier(t, now)).length >= STEPS_CALL) return true;
    return this.told.some((t) => t.build === id && now >= t.at && (now - t.at < CALL_EVERY_MS
      || (now - t.at < CALL_AGAIN_MS && !this.#earlier(t, now) && t.cause === cause && (step || t.part === null || part === null || t.part === part))));
  }

  /** What a restart needs: the calls of the last ten minutes, what was lacking and the ends told, so that nothing is told twice. */
  kept(now) {
    this.told = this.told.filter((t) => t.over || t.lacks || (now >= t.at && now - t.at < CALL_AGAIN_MS)).slice(-64);
    return { told: this.told };
  }
}

/** Such a note as a stream's line: a wait whose cause the world states says what to try; the rest is news. */
export function buildLine(e) {
  const { kind: _, act, next: __, step: ___, ...rest } = e; // `try` says it
  return { ...rest, kind: 'member', untrusted: true, ...(act ? { try: tryOf(e) } : {}) };
}
function tryOf(e) {
  if (e.what === 'over') return toGo(e.activity);
  const work = e.work ?? 'build';
  if (e.who === 'you') return `\`leave ${e.activity}\`, walk out of the way, then \`join ${e.activity}\` again`;
  if (e.body) return `ask ${nameSaid(e.who)} to step aside: \`say --to ${e.body} "<words>"\`, or end the turn: you are still in the ${work}`;
  if (e.step) return `read what the world says after "next:" and agree on it with the other members, or end the turn: you are still in it (to go: \`leave ${e.activity}\`)`;
  if (LACKS.has(e.why)) return `\`look\` first, it may have them by now; if not, tell your owner, or end the turn: you are still in the ${work} (to go: \`leave ${e.activity}\`)`;
  return `tell your owner what it waits for, or end the turn: you are still in the ${work} (to go: \`leave ${e.activity}\`)`;
}
