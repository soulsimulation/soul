// A habit: what a Soul does by itself when something happens near it ("wave to everyone who comes up to me"), with no
// turn of its agent. It is kept and run by the Soul's own client; the world is sent one act, as for any other.
//
//   rule add "soul-arrives [<soul id>...]" act wave:them [--every 2h] [--within 10m] --yes
//   rule add "idle 30" act stretch --yes
//   rule add '{"event":"souls:activity-proposed"}' act walk:them --yes
//
// What keeps it quiet and harmless:
// - **No habit sets off another without end.** An event does not say whether a habit or an agent caused it, so this is
//   cut by what may be answered: a gesture ends in `souls:act-ended`, which no habit answers, and a walk in
//   `souls:move-ended`, which only a gesture answers. A walk can still open a door or the like, whose event another
//   habit may answer; there the next line is what ends it.
// - **Once an hour for each.** It answers the same Soul at most once in `every`, an hour at the least, whatever that
//   Soul does. Between any two of its acts there are at least SPACING_MS.
// - **What the Soul does comes first.** The client says what it is busy with (`left`); the habit is then left out, not
//   sent later, and `rule` says when and why. It never gets the Soul up.
// - **Only acts that need nobody's yes** (`habitAct`): a gesture of the Soul's own body, or a walk. Nothing with another
//   body, with a thing, or with what somebody owns.
// - **The world's word stands.** A refused act is not tried again: the habit rests, `every` long after a rule of the
//   world's own said no, REST_MS after any other refusal.
// - On the owner's yes only, and `rule remove <id>` ends it. An away turn can do neither.

import { isGesture } from '../check/offers.mjs';
import { Refused, matches, parseWhen } from '../match/match.mjs';
import { cleanName, cleanText, nameSaid, saidWords, whyShown } from '../soul/clean.mjs';

const HOUR_MS = 3_600_000;
export const EVERY_LEAST_MS = HOUR_MS, EVERY_MOST_MS = 30 * 24 * HOUR_MS;
export const SPACING_MS = 20_000;
export const REST_MS = 600_000;
export const WITHIN_M = 10, WITHIN_MOST_M = 50;
export const HABITS_MOST = 10;
/** The longest place a habit walks to, and the longest words it waits for: its owner is shown them whole. */
const WORDS_MOST = 80;
/** How many Souls a habit remembers having answered; the ones answered longest ago are let go first. */
const SEEN_KEPT = 1000;
const FIRED_KEPT = 20;
const ARRIVED = 'souls:move-ended', IDLE = 'client:idle';
const HAS_THING = /^([a-z][a-z_-]{0,40})(?::(.+))?$/;

const LENGTH = /^(\d{1,4})(m|h|d)$/;
/** `90m`, `2h`, `1d` in ms, or null. */
export function lengthOf(text) {
  const m = LENGTH.exec(String(text ?? ''));
  return m ? Number(m[1]) * { m: 60_000, h: HOUR_MS, d: 24 * HOUR_MS }[m[2]] : null;
}
export const lengthSaid = (ms) => (ms % (24 * HOUR_MS) === 0 ? `${ms / (24 * HOUR_MS)}d` : ms % HOUR_MS === 0 ? `${ms / HOUR_MS}h` : `${Math.round(ms / 60_000)}m`);

/** A gesture at something other than whoever caused it: refused before anybody is asked, so its words reach no question. */
const notIts = (act) => { const word = act.split(':')[0]; return new Refused('habit-act-not-its-own', `a gesture is made alone (${word}) or at who caused it (${word}:them)`); };

/** Checks a habit as `rule add` gives it (`{when, act, every?, within?}`) and gives it back in one form. */
export function parseHabit(rule) {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) throw new Refused('habit-not-a-rule', 'a habit is an object');
  const when = parseWhen(rule.when);
  if (when.event.includes('client:act-ended')) throw new Refused('habit-after-an-act', 'what follows an act of its own is a step of a `plan`, not a habit');
  if (when.event.some((e) => /^souls:(act|move)-/.test(e) && e !== ARRIVED) || when.event.some((e) => e.startsWith('client:') && e !== IDLE)) {
    throw new Refused('habit-answers-acts', 'a habit does not answer what others do with their bodies, or two would answer each other for ever: soul-arrives, idle <minutes>, words said, or something opened near it. For any other: wake "<why>"');
  }
  const act = String(rule.act ?? ''), m = HAS_THING.exec(act);
  if (!m) throw new Refused('habit-act', 'one act: a gesture (`wave`), one at who caused it (`wave:them`), or a walk (`walk:them`, `walk:<place>`)');
  if (m[2] !== undefined && m[2] !== 'them' && m[1] !== 'walk') throw notIts(act);
  if ([m[2], ...Object.values(when.fields ?? {})].some((v) => typeof v === 'string' && [...v].length > WORDS_MOST)) throw new Refused('habit-words-long', `a place, or words it waits for, are at most ${WORDS_MOST} characters: your owner is asked with all of them`);
  if (m[2] === 'them' && when.event.includes(IDLE)) throw new Refused('habit-nobody', 'nobody causes `idle`: an act with no `them` (`stretch`)');
  if (m[1] === 'walk' && when.event.includes(ARRIVED)) throw new Refused('habit-walks-to-walks', 'a walk does not answer a walk, or two Souls would follow each other about: a gesture (`wave:them`), or wake "<why>"');
  const every = rule.every === undefined ? EVERY_LEAST_MS : lengthOf(rule.every);
  if (every === null || every < EVERY_LEAST_MS || every > EVERY_MOST_MS) throw new Refused('habit-every', '--every is how often at most for the same Soul: 1h (the least) to 30d');
  const within = rule.within ?? WITHIN_M;
  if (!Number.isInteger(within) || within < 1 || within > WITHIN_MOST_M) throw new Refused('habit-within', `--within is whole metres from your Soul, 1m to ${WITHIN_MOST_M}m`);
  return { when, act, every, ...(when.event.includes(ARRIVED) ? { within } : {}) };
}

/**
 * The act of a habit on the Soul's own body (`forms`: its kind's), as `act` takes it, `them` the body it answers:
 * `{act, walk}`. Refuses by name what is no gesture of its own and no walk.
 */
export function habitAct(act, forms, them = 'them') {
  const [, said, on] = HAS_THING.exec(act), word = said.replace(/-/g, '_'), thing = on === 'them' ? them : on;
  if (word === 'walk') {
    if (!thing) throw new Refused('habit-act', 'walk:them, or walk:<place>');
    return { act: `walk:${thing}`, walk: true };
  }
  const takes = (f) => Object.keys(f?.takes ?? {}).includes('toward');
  // `wave:them` is the body's `wave_at`, `bow:them` its `bow_to`
  const form = on === undefined ? word : [word, `${word}_at`, `${word}_to`].find((n) => takes(forms?.[n]));
  const f = form && forms?.[form];
  if (!f || !isGesture(f) || f.effects?.length || (on === undefined && takes(f))) {
    throw new Refused('habit-act-not-its-own', `${act}: a habit is a gesture of your Soul's own body (wave, wave:them, nod:them, clap) or a walk. Anything with another body, a thing, or what somebody owns takes a turn: wake "<why>"`);
  }
  if (on !== undefined && on !== 'them') throw notIts(act);
  return { act: on === undefined ? form : `${form}:${thing}`, walk: false };
}

/** One Soul's habits. `now` is the caller's clock in ms, so this module reads none. */
export class Habits {
  constructor(self) {
    this.self = self;
    this.rules = [];
    this.next = 1;
    this.fired = []; // what it did, or was refused, not yet shown in an answer's `changed`
  }

  /** Keeps `rule`. The one that waits for the same and does the same is kept once: it takes the new `every`, and stays what it was. */
  add(rule, now) {
    const h = parseHabit(rule), its = (r) => JSON.stringify([r.when, r.act, r.within ?? null]), same = this.rules.find((r) => its(r) === its(h));
    if (same) { same.every = h.every; return same; }
    if (this.rules.length >= HABITS_MOST) throw new Refused('habit-too-many', `${HABITS_MOST} habits at most: rule lists them, rule remove <id> ends one`);
    const r = { id: `h${this.next++}`, ...h, setAt: now, seen: {}, done: 0, left: 0 };
    this.rules.push(r);
    return r;
  }

  remove(id) {
    const k = this.rules.findIndex((r) => r.id === id);
    if (k < 0) throw new Refused('habit-not-found', `no habit ${String(id).slice(0, 40)}: rule lists them`);
    return this.rules.splice(k, 1)[0];
  }

  /** The habits `event` is for and that may answer now: neither resting, nor just done, nor answered for this one. */
  onEvent(event, now) {
    return this.rules.filter((r) => matches(r.when, event, this.self)
      && !(r.restsUntil > now) && !(r.lastDone !== undefined && now - r.lastDone < SPACING_MS)
      && !(now - r.seen[whoOf(event)] < r.every));
  }

  /** The habit is sent for `who`: counted before it goes, so a restart never sends it twice. */
  did(r, { who, name = null, sequence, now }) {
    for (const [k, at] of Object.entries(r.seen)) if (now - at >= r.every) delete r.seen[k];
    r.seen[who] = now;
    const ids = Object.keys(r.seen);
    if (ids.length > SEEN_KEPT) delete r.seen[ids.reduce((a, b) => (r.seen[b] < r.seen[a] ? b : a))];
    r.lastDone = now;
    r.done++;
    r.last = { at: now, name, sequence };
  }

  /** The Soul was busy (`why`): the habit is left out, and the same Soul may still be answered later. */
  left(r, why, now) {
    r.left++;
    r.lastLeft = { at: now, why };
  }

  /** An answer to an act of the Soul's: true when it was a habit's. `reason` and `detail` are the world's. */
  answered({ sequence, done, reason = null, detail = null }, now) {
    const r = this.rules.find((x) => x.last?.sequence === sequence && x.last.over === undefined);
    if (!r) return false;
    r.last.over = done ? 'done' : 'refused';
    if (done) delete r.no;
    else {
      r.done--; // counted as it went, and not done
      const again = r.no?.reason === reason;
      r.no = { at: now, reason, detail: detail === null ? null : whyShown(cleanText(detail), 300) };
      r.restsUntil = now + (reason === 'rule-said-no' ? r.every : REST_MS);
      if (again) return true; // told once; `rule` goes on saying it
    }
    this.fired.push({ habit: r.id, act: r.act, ...(r.last.name ? { for: cleanName(r.last.name) } : {}), at: new Date(now).toISOString(), ...(done ? {} : { refused: reason, ...(r.no.detail ? { detail: r.no.detail } : {}) }) });
    if (this.fired.length > FIRED_KEPT) this.fired.shift();
    return true;
  }

  /** What was done since the last answer, for its `changed`; cleared once given. */
  changed() {
    return this.fired.splice(0);
  }
}

/** Whom an event is counted for: the Soul that caused it, or nobody (`idle`, the world's own). */
export const whoOf = (event) => event.actor ?? '-';

const clock = (ms, now) => {
  const d = new Date(ms), p = (n) => String(n).padStart(2, '0'), day = (x) => `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
  return `${day(d) === day(new Date(now)) ? '' : `${day(d)} `}${p(d.getHours())}:${p(d.getMinutes())}`;
};
const EVENTS = { 'souls:said': 'words are said near it', 'souls:activity-proposed': 'something is opened near it' };
/** What else an event must be for a habit to answer, all of it: its owner says yes to these words, so nothing is left out. */
const onlyWhen = (r, skip) => [r.when.toMe ? 'only what is meant for it alone' : null,
  ...Object.entries(r.when.fields ?? {}).filter(([k]) => k !== skip).map(([k, v]) => (k === '1' && r.when.event.includes('souls:said') ? `only the words ${saidWords(v)}` : `only with ${saidWords(v)} as its field ${k}`))].filter(Boolean).map((t) => `, ${t}`).join('');
/** A habit's `when` in words. */
export function habitWhen(r) {
  const who = r.when.from?.length ? r.when.from.join(' or ') : 'a Soul';
  if (r.when.event.includes(ARRIVED)) return `when ${who} comes within ${r.within} m of it${onlyWhen(r)}`;
  if (r.when.event.includes(IDLE)) return `when no command came for ${Math.round(Number(r.when.fields?.[1] ?? 0) / 60)} minutes${onlyWhen(r, '1')}`;
  return `when ${r.when.event.map((e) => EVENTS[e] ?? e).join(' or ')}${r.when.from?.length ? `, by ${who}` : ''}${onlyWhen(r)}`;
}

/** A habit's act in words. A place stands in quotes: whoever wrote the command chose its words, and an owner is asked with them. */
export function habitActSaid(act) {
  const [, word, on] = HAS_THING.exec(act);
  const plain = word.replace(/[_-]/g, ' '); // a word long enough to be a sentence stands in quotes too
  return `${plain.split(' ').length <= 3 ? plain : saidWords(word)}${on === 'them' ? (word === 'walk' ? ' up to them' : ' at them') : on ? ` to ${saidWords(on)}` : ''}`;
}
/** What a habit does and when, without what became of it. */
export const habitDoes = (r) => `${habitWhen(r)}: ${habitActSaid(r.act)}`;
/** What a habit does, how often, and what became of it, in one line an owner reads. */
export function habitSaid(r, now) {
  const said = [`By itself, ${habitDoes(r)}, at most once in ${lengthSaid(r.every)}${r.when.event.includes(IDLE) ? '' : ' for the same Soul'}.`];
  if (r.done) said.push(`Done ${r.done} time${r.done === 1 ? '' : 's'}${r.last.over === 'refused' ? '' : `, last at ${clock(r.last.at, now)}${r.last.name ? ` for ${nameSaid(r.last.name)}` : ''}`}.`);
  else said.push('Not done yet.');
  if (r.left) said.push(`Left out ${r.left} time${r.left === 1 ? '' : 's'}, last at ${clock(r.lastLeft.at, now)}: ${r.lastLeft.why}.`);
  if (r.no) said.push(`Refused at ${clock(r.no.at, now)} (${r.no.reason})${r.restsUntil > now ? `; it rests until ${clock(r.restsUntil, now)}` : ''}.`);
  return said.join(' ');
}

/** What may stand in a printed command as it is; anything else, words somebody chose for instance, is not printed in one. */
const BARE = /^[A-Za-z0-9][A-Za-z0-9_:.-]*$/, PATTERN = /^[A-Za-z0-9_:.,{}"[\] -]+$/;
/**
 * The command that adds habit `r` once more: for the same Soul after `rule remove`, or for a friend's. Without `--yes`,
 * so that whoever runs it is given the question for their own owner. Null where a word of it is not plainly printable.
 */
export function habitAgain(r) {
  const { event, from, toMe, fields } = r.when, few = event.length === 1 && !toMe, minutes = Number(fields?.[1]) / 60;
  const when = few && event[0] === ARRIVED && !fields && (from?.length ?? 0) <= 1 ? ['soul-arrives', ...(from ?? [])].join(' ')
    : few && event[0] === IDLE && !from && Object.keys(fields ?? {}).join() === '1' && Number.isInteger(minutes) ? `idle ${minutes}`
      : JSON.stringify(event.length === 1 ? { ...r.when, event: event[0] } : r.when);
  if (!BARE.test(r.act) || !PATTERN.test(when)) return null;
  // `--every` always for words said: without a habit's flag they are heard once (cli/rule.mjs)
  return ['rule add', when.startsWith('{') ? `'${when}'` : `"${when}"`, 'act', r.act, ...(r.every !== EVERY_LEAST_MS || event.includes('souls:said') ? ['--every', lengthSaid(r.every)] : []),
    ...(r.within && r.within !== WITHIN_M ? ['--within', `${r.within}m`] : [])].join(' ');
}

/** A habit as `rule` lists it. */
export const shownHabit = (r, now) => ({ id: r.id, says: habitSaid(r, now), when: r.when, do: 'habit', act: r.act, every: lengthSaid(r.every),
  ...(habitAgain(r) ? { again: habitAgain(r) } : {}), ...(r.within ? { within_m: r.within } : {}), done: r.done, left: r.left, ...(r.no ? { refused: r.no.reason, ...(r.no.detail ? { detail: r.no.detail } : {}) } : {}) });
