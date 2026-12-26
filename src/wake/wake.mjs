// Wake rules (Engine v2 R13, #2753): the rules on which the Soul's own daemon starts a model turn, within a budget
// its owner set. Carried over from today's client (tools/world-launcher/soul/wake.mjs, #1929 and #1968): rules as
// data, the budgets, one queue entry per rule, a handed wake held and queued again after 10 minutes. Changed: a rule
// matches R9's events with R9's matcher (../match/match.mjs) and its one action is a wake. Times are R15's.
//
//   wake add '{"when": <pattern>, "why": "<text>", "expires": <seconds>, "every": "30m"}'   a rule (expires optional:
//                                none is kept; every, its cooldown, 10 minutes when not given)
//   wake try '<rule json>'       souls#6433: how often the rule would have fired over the last day of the events kept
//                                here, and the turns that is under the budget and its cooldown. Adds nothing.
//   "called": true in a rule (`wake add called`, T6 of #5269): words heard (`souls:said`) match only when they say
//                                the Soul's own name, as a whole word, in any case; other events as the pattern says
//   "when": {"thing": <id> | [<id>, ...] | <find question>, "state": "<word>" | "contents": "empty"|"full"|"changed"}
//                                souls#7157: a thing's state: fires when the words its state reads (`find --state`'s:
//                                lit, open, free, taken, an enum's value) or what it holds change; with `state` only
//                                when it comes to read that word; with `contents` when what it holds (its stock counts
//                                and the things in its slots) comes to none, to its entry's most, or changes. It matches
//                                the client's own `client:state-changed` events, which the daemon makes when a version
//                                of its copy changes a thing's state, so `wake try` replays it from the kept events. A
//                                change this Soul's own act on the thing made shortly before wakes nothing. A find
//                                question (`{"find":"kettle","near":"me","within":20}`, as a filter takes it) names the
//                                things it finds when the rule is added or tried.
//   wake                         the rules, the queue and the budget
//                                soulsimulation/soulsimulation#8783: a rule keeps who made it (`by`: `owner`, or `me` in an away turn), from the
//                                request alone. An away turn removes only its own; one with no `by` may be the owner's.
//   wake remove <id>
//   wake budget quiet|normal|lively|<n per hour> [--day <n>]   the home's one turn budget (./turns.mjs, K29)
//
// - **Delivery** is R7's `wait`: a reader holds one open (the harness's own background mechanism), and the wakes
//   queued are handed to it, all at once, as one delivery, when the budget allows one more.
// - **The budget** counts deliveries in the last hour and 24 hours. Each delivery is charged once, when handed, and
//   never refunded: a reader that never confirms must not take more turns than the budget (the review of #2053).
//   Given its home (`home`), it is the home's one turn budget (./turns.mjs, K29): every Soul's deliveries and Away's
//   turns on one list, and a pause that holds every wake. Without one (a test), it is this Soul's own.
// - **With no reader**, a rule's firings merge into its one queue entry (a count and the latest why) and wait.
// - **A rule's cooldown** (`every`, souls#6433): after a rule's wake is handed, its firings within the cooldown merge
//   into its one entry and wait for the cooldown's end. Only the owner's rules cool: the owner's messages, a world's
//   call or invitation (the `next` queue's own lines) and a schedule's or plan's items never wait on one.
// - **Per rule**, the last 24 hours in hourly counts (`counts`): fired, turns it caused (charged deliveries it was
//   in) and firings held by the budget or its cooldown; `automation` shows them (`todayOf`).
// - **Held, then queued again:** a handed wake is held until a command from the model's turn (any but `wait` and
//   `status`) confirms it was taken; after 10 minutes unconfirmed it goes back to the queue.
// - A wake whose event another Soul caused is marked `untrusted`: its words are that Soul's, not the owner's.
//
// `now` is the caller's clock in ms; this module reads none.

import { Refused, matches, parseWhen } from '../match/match.mjs';
import { GIVE_WAY_MS, HomeTurns, LEVELS, SHARE_LOOK_MS, WANT_GRACE_MS, setAutomation } from './turns.mjs';
import { parseFilter } from '../schedule/filter.mjs';
import { durationMs } from '../schedule/plan.mjs';
import { saysName } from '../soul/says-name.mjs';

/** Deliveries an hour per budget name. Until the owner chooses, `quiet` with a 24-a-day cap. K29: no unlimited. */
export const BUDGETS = { ...LEVELS };
export const QUEUE_MOST = 50;
export const HELD_MS = 600_000;
/** souls#6433: a rule's cooldown when it gives none (and a rule saved before `every` reads as this). */
export const EVERY_DEFAULT_MS = 600_000;
/** The events kept for `wake try`: the last day of them, at most this many. In memory: a restart starts again, and
 *  `wake try` says how much of the day it saw (souls#6643). */
export const KEPT_MOST = 10_000;
const HOUR_MS = 3_600_000, DAY_MS = 86_400_000;
const WHY = /^[^\n]{1,200}$/;

/** souls#7157: the client's event for a thing whose state words changed between two versions of its copy (the
 *  daemon's `stateWakes`): fields 1 the thing's id, 2 the words its state reads now and 3 those it read before (each
 *  `thingStateWords`: sorted, one space between), 4 its name; for a thing that holds things (`thingContents`), 5 how
 *  many it holds now, 6 before, and 7 the most its entry states. The copy does not say who changed it: its actor is
 *  this Soul when its own act on the thing was answered within a few seconds (or is still going), else the world (null). */
export const STATE_CHANGED = 'client:state-changed';
/** A node's id as the world writes it. */
const THING = /^[0-9a-f]{32}-\d+$/;
/** A state word as `find --state` reads one ("lit", "free", "quiet_piano"). */
const STATE_WORD = /^[\p{Ll}\p{N}_]{1,40}$/u;
const THINGS_MOST = 50;
const CONTENTS = ['empty', 'full', 'changed'];

/** souls#7157: a rule's `when` on a thing's state, in one form: `{event: [STATE_CHANGED], thing: [ids], state?, find?}`.
 *  A find question is answered by `thingsOf(question)` (the daemon's copy): the ids it finds, or null while it cannot
 *  say. Refuses by name. */
export function parseThingWhen(when, thingsOf = null) {
  for (const k of Object.keys(when)) if (!['thing', 'state', 'contents'].includes(k)) throw new Refused('when-unknown-key', `${String(k).slice(0, 20)}: a thing's rule takes thing, and state or contents`);
  if ('state' in when && 'contents' in when) throw new Refused('wake-state-or-contents', 'a rule takes state or contents, not both: two rules for both');
  if ('contents' in when && !CONTENTS.includes(when.contents)) throw new Refused('wake-contents-not-a-change', 'contents is empty, full or changed');
  let thing = when.thing, find = null;
  if (thing && typeof thing === 'object' && !Array.isArray(thing)) {
    find = parseFilter(thing);
    const ids = thingsOf?.(find) ?? null;
    if (ids === null) throw new Refused('wake-thing-not-now', 'the copy cannot answer the find now: try again in a moment, or name the thing by its id');
    if (!ids.length) throw new Refused('wake-thing-not-found', `nothing found for ${JSON.stringify(find).slice(0, 80)}: find it first, or name it by its id`);
    thing = ids.slice(0, THINGS_MOST);
  }
  const ids = Array.isArray(thing) ? thing : [thing];
  if (!ids.length || ids.length > THINGS_MOST || !ids.every((id) => typeof id === 'string' && THING.test(id))) {
    throw new Refused('wake-thing-not-an-id', 'thing is a thing\'s id (from find), a list of them, or a find question: {"find":"<words>"}');
  }
  let state = null;
  if ('state' in when) {
    state = typeof when.state === 'string' ? when.state.trim().toLowerCase().replace(/\s+/g, '_') : '';
    if (!STATE_WORD.test(state)) throw new Refused('wake-state-not-a-word', 'state is one word its state reads, as find --state takes it: lit, open, free, taken');
  }
  return { event: [STATE_CHANGED], thing: [...new Set(ids)], ...(state ? { state } : {}), ...('contents' in when ? { contents: when.contents } : {}), ...(find ? { find } : {}) };
}

const wordsIn = (v) => (typeof v === 'string' && v ? v.split(' ') : []);
/** Whether `event` matches the parsed `when` `p` for the Soul `self`: R9's matcher, or (souls#7157) a thing's state
 *  rule: a `STATE_CHANGED` of one of its things, and with a state, one that comes to read it. */
export function hits(p, event, self) {
  if (!p.thing) return matches(p, event, self);
  if (event.actor === self || event.name !== STATE_CHANGED || !p.thing.includes(event.fields?.[1])) return false;
  const f = event.fields;
  if (p.contents) {
    const now = f[5], was = f[6], most = f[7];
    if (!Number.isSafeInteger(now) || !Number.isSafeInteger(was)) return false;
    if (p.contents === 'empty') return now === 0 && was !== 0;
    if (p.contents === 'full') return Number.isSafeInteger(most) && now >= most && was < most;
    return now !== was;
  }
  return !p.state || (wordsIn(f[2]).includes(p.state) && !wordsIn(f[3]).includes(p.state));
}
/** A thing's state wake's why when its rule gives none: `lamp 3: now lit`, `bench 3: now taken, no longer free`,
 *  `crate 4: holds 0 of 6 (was 2)`. */
function stateWhy(f) {
  const now = wordsIn(f?.[2]), was = wordsIn(f?.[3]), came = now.filter((w) => !was.includes(w)), gone = was.filter((w) => !now.includes(w));
  const holds = Number.isSafeInteger(f?.[5]) && f[5] !== f[6] ? `holds ${f[5]}${Number.isSafeInteger(f[7]) ? ` of ${f[7]}` : ''} (was ${f[6]})` : '';
  return `${f?.[4] ?? f?.[1]}: ${[came.length ? `now ${came.join(', ')}` : '', gone.length ? `no longer ${gone.join(', ')}` : '', holds].filter(Boolean).join(', ') || 'changed'}`;
}

/** Checks a rule as `wake add` takes it; gives it in one form, with no id. Refuses by name. */
export function parseWake(rule, now, thingsOf = null) {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) throw new Refused('wake-not-a-rule', 'a rule is an object');
  for (const k of Object.keys(rule)) if (!['when', 'filter', 'why', 'expires', 'called', 'every'].includes(k)) throw new Refused('wake-unknown-key', k);
  // K28: a rule on a catalog filter (../schedule/filter.mjs) fires when its answer changes; the daemon looks.
  // souls#7157: a `when` naming a thing is a rule on its state
  const thing = rule.when && typeof rule.when === 'object' && !Array.isArray(rule.when) && 'thing' in rule.when;
  const filter = 'filter' in rule ? parseFilter(rule.filter) : null, when = filter ? null : thing ? parseThingWhen(rule.when, thingsOf) : parseWhen(rule.when);
  if ('why' in rule && !(typeof rule.why === 'string' && WHY.test(rule.why))) throw new Refused('wake-why-not-a-line', 'why is one line of text');
  if ('expires' in rule && !(Number.isSafeInteger(rule.expires) && rule.expires >= 1)) throw new Refused('expires-not-a-count', 'expires is whole seconds');
  if ('called' in rule && rule.called !== true) throw new Refused('wake-called-not-true', 'called is true or left out');
  const everyMs = 'every' in rule ? durationMs(rule.every) : EVERY_DEFAULT_MS;
  if (everyMs === null) throw new Refused('wake-every-not-a-duration', 'every is a length of time, as plan takes it: 10m, 30m, 2h (0s: none)');
  return { when, ...(filter ? { filter } : {}), why: rule.why ?? null, expiresAt: 'expires' in rule ? now + rule.expires * 1000 : null, ...(rule.called ? { called: true } : {}), everyMs };
}

/** A rule's cooldown in ms; a rule saved before `every` has 10 minutes. */
export const everyOf = (r) => (Number.isSafeInteger(r?.everyMs) ? r.everyMs : EVERY_DEFAULT_MS);
/** A cooldown as words: `10m`, `2h`, `45s`. */
export const everyText = (ms) => (ms % HOUR_MS === 0 && ms ? `${ms / HOUR_MS}h` : ms % 60_000 === 0 && ms ? `${ms / 60_000}m` : `${ms / 1000}s`);

/** A rule's counts over the last 24 hours (to `now`): `{fired, turns, held}`. */
export function todayOf(r, now) {
  const from = Math.floor(now / HOUR_MS) - 23, out = { fired: 0, turns: 0, held: 0 };
  for (const [h, fired, turns, held] of r?.counts ?? []) if (h >= from) { out.fired += fired; out.turns += turns; out.held += held; }
  return out;
}

/** Adds to one of a rule's hourly counts (1 fired, 2 turns, 3 held); keeps the last 24 hours. */
function tally(r, now, k) {
  const h = Math.floor(now / HOUR_MS);
  r.counts = (r.counts ?? []).filter(([x]) => x > h - 24);
  let row = r.counts.find(([x]) => x === h);
  if (!row) r.counts.push(row = [h, 0, 0, 0]);
  row[k]++;
}

/**
 * souls#6433: what a rule would have cost over `kept` ({at, event}, oldest first), with a listener always attached:
 * each firing is handed as soon as the budget (`hour`, `day`, this rule alone) and its cooldown allow, and the
 * firings that wait merge into one. Answers `{fired, turns, held, waiting}`; reads and writes nothing.
 */
export function replay(rule, kept, { self, name = null, hour, day, now }) {
  const fires = kept.filter(({ at, event }) => at <= now && now - at < DAY_MS && hits(rule.when, event, self)
    && !(rule.called && event.name === 'souls:said' && !saysName(event.fields?.[1], name))).map(({ at }) => at);
  const every = everyOf(rule), handed = [];
  let waitingSince = null, last = -Infinity, turns = 0, held = 0;
  // When the waiting firings can next be handed: the cooldown's end and the budget's room, whichever is later.
  const freeAt = () => {
    if (hour === 0 || day === 0) return Infinity;
    const byHour = hour !== null && handed.length >= hour ? handed[handed.length - hour] + HOUR_MS : -Infinity;
    const byDay = day !== null && handed.length >= day ? handed[handed.length - day] + DAY_MS : -Infinity;
    return Math.max(waitingSince, last + every, byHour, byDay);
  };
  const flush = (upTo) => {
    if (waitingSince === null) return;
    const at = freeAt();
    if (at > upTo) return;
    handed.push(at); last = at; turns++; waitingSince = null;
  };
  for (const t of fires) {
    flush(t);
    if (waitingSince !== null) { held++; continue; }
    waitingSince = t;
    flush(t);
    if (waitingSince !== null) held++;
  }
  flush(now);
  return { fired: fires.length, turns, held, waiting: waitingSince !== null };
}

/** The `budget` change: `{hour}` from a name or a number, `{day}` from `--day <n>`. Refuses by name. */
export function parseBudget({ hour, day }) {
  const out = {};
  if (hour === 'unlimited') throw new Refused('budget-unlimited-gone', 'there is no unlimited: the most is 60 an hour and 1440 a day');
  if (hour !== undefined) {
    if (!(hour in BUDGETS) && !(Number.isSafeInteger(hour) && hour >= 0)) throw new Refused('budget-not-a-budget', `${Object.keys(BUDGETS).join(', ')} or a whole number`);
    out.hour = hour;
  }
  if (day !== undefined) {
    if (!(day === null || (Number.isSafeInteger(day) && day >= 0))) throw new Refused('budget-day-not-a-count', 'day is a whole number, or null');
    out.day = day;
  }
  return out;
}

/** souls#7976: words said to `name` (`say --to`) as they are sent: with the name before them when they do not say it
 *  already, so the one they are said to is called (`saysName`) by each line, not only the first. A name that is an id,
 *  or none, leaves them as they are. */
export function addressedWords(words, name) {
  if (typeof words !== 'string' || !words.trim() || typeof name !== 'string' || !name.trim() || /^(s_)?[0-9a-f]{32}-\d+$/.test(name.trim()) || saysName(words, name)) return words;
  return `${name.trim()}, ${words}`;
}

/** Whether heard words say `name`, whole and in any case: the rule the Soul's memory keeps an invitation by too. */
export { saysName };

/** soulsimulation/soulsimulation#8783: who made a rule: `owner`, `me` (the Soul, in an away turn), or null where it does not say (one made before). */
export const ruleMaker = (r) => (r?.by === 'owner' || r?.by === 'me' ? r.by : null);

/** #8804: whose a waiting wake is: 0 the owner's (a rule or a plan of theirs; or words kept while the Soul was away, its one such wake),
 *  1 nobody's it says (a rule made before rules said it), 2 the Soul's own. */
const whose = (w) => (w.intention?.by === 'owner' || w.rule === 'kept-inbox' ? 0 : w.intention?.by === 'me' ? 2 : 1);
const PRIORITY = { people: 0, promises: 1, events: 2 }, rankOf = (w) => PRIORITY[w.priority] ?? 2;
const droppedText = ([owner, unsaid, own]) => `${owner + unsaid + own} waiting wakes were dropped, as at most ${QUEUE_MOST} wait: ${[[own, 'of your own rules'], [owner, 'of your owner\'s'], [unsaid, 'of rules that do not say whose they are']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(', ')}`;

/** One Soul's wake rules, queue, held wakes and deliveries. `nameOf()`: the Soul's own name now, or null.
 *  `thingsOf(question)`: the ids a find question finds in the copy now, or null while it cannot say (souls#7157). */
export class Wakes {
  constructor(self, { nameOf = () => null, thingsOf = () => null, fresh = (w) => w, took = () => {}, saved, home } = {}) {
    this.self = self;
    this.took = took; // the rules whose wakes a turn has now taken: told once, never for one that waits again
    this.nameOf = nameOf;
    this.thingsOf = thingsOf;
    this.fresh = fresh; // soulsimulation/soulsimulation#9132: a waiting wake as it stands now, or null when nothing is left of it
    this.rules = [];
    this.next = 1;
    this.queue = []; // one entry per rule: { rule, why, count, at, untrusted? }
    this.held = []; // { at, wakes }
    this.inboxTaken = []; // souls#7405: kept words the owner's agent was shown, done with at the turn's next command
    this.delivered = []; // when each delivery was made, the last 24 hours
    this.budget = { hour: 'quiet', day: 24 };
    this.nextWake = 1; this.discarded = 0;
    this.dropped = [0, 0, 0]; // #8804: of those, the ones not said yet, by `whose`
    this.kept = []; // souls#6433: the last day of events seen, `{at, event}`, for `wake try`; in memory only
    this.turns = home ? new HomeTurns(home, self) : null; // K29: the home's one budget and its pause
    if (saved) for (const key of ['rules', 'next', 'queue', 'held', 'inboxTaken', 'delivered', 'budget', 'nextWake', 'discarded', 'dropped']) {
      if (saved[key] !== undefined) this[key] = structuredClone(saved[key]);
    }
    // Handed when this process ended, and no word that they were printed: they wait again (soulsimulation/soulsimulation#10193).
    for (const g of this.held.filter((x) => x.delivery)) this.notPrinted(g.delivery, g.wakes.map((w) => w.wakeId), g.at, { again: true });
  }

  snapshot() {
    return structuredClone(Object.fromEntries(['rules', 'next', 'queue', 'held', 'inboxTaken', 'delivered', 'budget', 'nextWake', 'discarded', 'dropped'].map(k => [k, this[k]])));
  }

  perHour(now = Date.now()) {
    if (this.turns) return this.turns.budget(now).hour;
    const h = this.budget.hour;
    return typeof h === 'number' ? h : BUDGETS[h];
  }

  add(rule, now, by = null) {
    const r = { id: `w${this.next++}`, ...parseWake(rule, now, this.thingsOf), fired: 0, setAt: now, ...(by ? { by } : {}) };
    this.rules.push(r);
    return r;
  }

  /** `as`: 'me' in an away turn, which takes only a rule marked the Soul's, as `removeEntry` does (../schedule/schedule.mjs). */
  remove(id, { as = 'owner' } = {}) {
    const k = this.rules.findIndex((r) => r.id === id);
    if (k < 0) throw new Refused('wake-not-found', `no wake rule ${String(id).slice(0, 40)}: rule lists them`);
    const by = ruleMaker(this.rules[k]);
    if (as !== 'owner' && by !== 'me') {
      throw new Refused('wake-owner-only', `${id} ${by === 'owner' ? 'is your owner\'s rule' : 'does not say who made it, and may be your owner\'s'}: an away turn cannot change or remove it. Leave it, and ask your owner in a chat; rule add "<when>" wake "<why>" adds one of your own`);
    }
    return this.rules.splice(k, 1)[0];
  }

  /** One event, as a frame is applied: each matching rule's firing merges into its queue entry. True if any fired. */
  onEvent(event, now) {
    let any = false;
    this.keep(event, now);
    this.rules = this.rules.filter((r) => r.expiresAt === null || r.expiresAt > now);
    for (const r of this.rules) {
      if (!r.when || !hits(r.when, event, this.self)) continue;
      if (r.called && event.name === 'souls:said' && !saysName(event.fields?.[1], this.nameOf())) continue;
      any = true;
      const why = r.why ?? (r.when.thing ? stateWhy(event.fields) : `${event.name}${event.actor ? ` from ${event.actor}` : ''}`);
      const untrusted = event.actor != null && event.actor !== this.self;
      this.fire(r, { rule: r.id, why, count: 1, at: now, intention: { words: r.why, setAt: r.setAt, ...(ruleMaker(r) ? { by: r.by } : {}) },
        priority: untrusted ? 'people' : 'events', ...(untrusted ? { untrusted: true } : {}) }, now);
    }
    return any;
  }

  /** One firing of rule `r` (an event's, or a filter's the daemon saw change): counted, and its wake queued. A firing
   *  in the rule's cooldown, or while the budget is spent, is counted as held. */
  fire(r, wake, now) {
    r.fired++;
    tally(r, now, 1);
    if (this.coolsUntil(r.id, now) !== null || this.over(now)) tally(r, now, 3);
    this.merge([wake]);
  }

  /** souls#6433: an event kept for `wake try`, the last day of them. souls#6643: `keptFrom` is when what is kept
   *  starts: this client's first event, or the oldest kept once KEPT_MOST let older ones go. */
  keep(event, now) {
    this.keptFrom ??= now;
    this.kept.push({ at: now, event });
    let drop = 0;
    while (drop < this.kept.length && now - this.kept[drop].at >= DAY_MS) drop++;
    const over = Math.max(0, this.kept.length - drop - KEPT_MOST);
    if (over) { this.keptFrom = this.kept[drop + over].at; this.keptCapped = true; }
    if (drop + over) this.kept.splice(0, drop + over);
  }

  /** When rule `id`'s cooldown ends, if it is cooling now; else null (and for what no rule of the owner's queued). A
   *  wake handed and come back (`back`: not taken, or left out of a reader's characters) never waits on it. */
  coolsUntil(id, now, w = null) {
    if (w?.back) return null;
    const r = this.rules.find((x) => x.id === id);
    if (!r || !Number.isFinite(r.handedAt)) return null;
    const end = r.handedAt + everyOf(r);
    return end > now ? end : null;
  }

  merge(wakes) {
    for (const w of wakes) {
      const e = this.queue.find((x) => w.wakeId ? x.wakeId === w.wakeId : x.rule === w.rule);
      if (e) Object.assign(e, { why: w.why, at: w.at, count: e.count + w.count, ...(w.untrusted ? { untrusted: true } : {}), ...(w.lost ? { lost: true } : {}),
        ...(w.inboxIds ? { inboxIds: [...new Set([...(e.inboxIds ?? []), ...w.inboxIds])].slice(-64) } : {}) });
      else this.queue.push({ ...w, wakeId: w.wakeId ?? `wake-${this.nextWake++}` });
    }
    if (this.queue.length > QUEUE_MOST) {
      // soulsimulation/soulsimulation#8804: the owner's are kept before those of rules that do not say whose they are, and those before the
      // Soul's own; of each, people and promises before events, the newest first. What goes is counted by whose it was.
      const kept = new Set([...this.queue.entries()].sort(([i, a], [j, b]) => whose(a) - whose(b) || rankOf(a) - rankOf(b) || b.at - a.at || j - i).slice(0, QUEUE_MOST).map(([, w]) => w));
      for (const w of this.queue) if (!kept.has(w)) { this.discarded++; this.dropped[whose(w)]++; }
      this.queue = this.queue.filter((w) => kept.has(w)).sort((a, b) => rankOf(a) - rankOf(b));
    }
  }

  /** soulsimulation#9773: kept words (`ids`) were handed another way: a waiting wake for them alone goes, uncharged; one
   *  that also says words were lost stays. One handed and not confirmed forgets them too, so it never comes back for them. */
  inboxGone(ids) {
    if (!ids.length) return;
    this.queue = this.#without(this.queue, ids);
    for (const g of this.held) g.wakes = this.#without(g.wakes, ids);
    this.held = this.held.filter((g) => g.wakes.length);
    this.inboxTaken = (this.inboxTaken ?? []).filter((id) => !ids.includes(id));
  }
  #without(wakes, ids) {
    return wakes.filter((w) => {
      if (!w.inboxIds?.some((id) => ids.includes(id))) return true;
      w.inboxIds = w.inboxIds.filter((id) => !ids.includes(id));
      return w.inboxIds.length > 0 || w.lost === true;
    });
  }
  /** soulsimulation#9773: kept words (`ids`) were shown to the owner's agent: done with at its next command, and no wake waits for them. */
  inboxShown(ids) {
    this.queue = this.#without(this.queue, ids);
    this.inboxTaken = [...new Set([...(this.inboxTaken ?? []), ...ids])];
  }

  /** Held wakes older than HELD_MS go back to the queue; what queued since is newer, so its why stands. */
  expire(now) {
    const old = this.held.filter((g) => now - g.at >= HELD_MS);
    if (!old.length) return;
    this.held = this.held.filter((g) => !old.includes(g));
    this.putBack(old.flatMap((g) => g.wakes));
  }

  /** Wakes handed and not taken go back to the queue, before what queued since (so its why stands), marked `back`:
   *  they never wait on their rule's cooldown. */
  putBack(wakes) {
    const since = this.queue;
    this.queue = [];
    this.merge(wakes.map((w) => ({ ...w, back: true })));
    this.merge(since);
  }

  /** souls#6643: wakes handed to a reader, or claimed by an Away turn: their rules' cooldowns start now, and a charged
   *  hand-over is a turn each of those rules caused. */
  handed(wakes, now, { charge = true } = {}) {
    for (const w of wakes) delete w.back;
    // #8804: what was dropped since the last hand-over is said once, on the first wake handed.
    if (wakes.length && this.dropped.some(Boolean)) {
      wakes[0].dropped = [wakes[0].dropped, droppedText(this.dropped)].filter(Boolean).join('; ');
      this.dropped = [0, 0, 0];
    }
    for (const r of this.rules) if (wakes.some((w) => w.rule === r.id)) { r.handedAt = now; if (charge) tally(r, now, 2); }
  }

  /** Whether a charged delivery must wait: over the budget, (the home's) automation paused, or (K59) giving way to
   *  another Soul's share. */
  over(now) {
    this.delivered = this.delivered.filter((t) => now - t < DAY_MS);
    if (this.turns) return this.turns.paused(now) || this.turns.budget(now).over || this.turns.givesWay(now) !== null;
    const hour = this.perHour(), day = this.budget.day;
    return (hour !== null && this.delivered.filter((t) => now - t < HOUR_MS).length >= hour)
      || (day !== null && this.delivered.length >= day);
  }

  /** Each waiting or held wake as it stands now, the ones with nothing left of them gone. */
  freshen() {
    const live = (list) => (list.some((w) => w.invite) ? list.map((w) => this.fresh(w)).filter(Boolean) : list);
    this.queue = live(this.queue);
    if (this.held.some((g) => g.wakes.some((w) => w.invite))) this.held = this.held.map((g) => ({ ...g, wakes: live(g.wakes) })).filter((g) => g.wakes.length);
  }

  /** What a reader is handed now: the whole queue, as one delivery charged once, if the budget allows; else none. */
  // K29: `charge: false` is a delivery that holds an owner's message: listed on the home's turns, free. Paused, none.
  // `delivery`: the run of `next` that will say what it printed (`notPrinted`, `taken`); its Souls' wakes are one turn.
  deliver(now, { charge = true, delivery = null } = {}) {
    this.expire(now);
    this.freshen();
    // Another Soul's client may have spent the budget a moment ago: a charge is checked against the list as it is.
    // souls#6433: a rule's entry in its cooldown stays in the queue; the rest go.
    const ready = this.queue.filter((w) => this.coolsUntil(w.rule, now, w) === null);
    if (this.turns && charge && ready.length) this.turns.read = null;
    if (!ready.length || (charge && this.over(now) && !this.turns?.rides(delivery, now)) || this.turns?.paused(now)) return [];
    const wakes = ready.sort((a, b) => rankOf(a) - rankOf(b));
    // #6349: checked and charged as one step under the home's lock; refused (another Soul took the turn a moment
    // ago) or the lock not had in time, nothing is handed and the queue stays as it is.
    if (this.turns && !this.turns.charge(now, { cause: wakes.map((w) => `${w.why}${w.count > 1 ? ` (${w.count}x)` : ''}`).join('; '), charged: charge, delivery,
      ...(charge ? {} : { why: 'with an owner message' }) })) return [];
    this.queue = this.queue.filter((w) => !wakes.includes(w));
    this.held.push({ at: now, wakes, ...(delivery ? { delivery } : {}) });
    this.turns?.want(0); // K59: handed, so it waits no more
    if (charge) this.delivered.push(now);
    this.handed(wakes, now, { charge });
    return wakes;
  }

  /** When the budget, or a rule's cooldown, next allows a delivery, if the queue waits on them (ms on the caller's
   *  clock), else null. */
  nextFree(now) {
    this.freshen();
    if (!this.queue.length) return null;
    // souls#6433: every entry waits on its rule's cooldown: the earliest end, or the budget's, whichever is later.
    const ends = this.queue.map((w) => this.coolsUntil(w.rule, now, w)), cooled = ends.includes(null) ? null : Math.min(...ends);
    if (!this.over(now)) return cooled;
    const free = this.budgetFree(now);
    return cooled === null ? free : Math.max(free, cooled);
  }

  /** When the budget next allows a delivery; the budget is spent now. */
  budgetFree(now) {
    // Paused: looked at again each second, so a resume hands what waits at once.
    if (this.turns?.paused(now)) return now + 1000;
    if (this.turns) {
      // K59: giving way, it looks again soon; and it marks that it waits, so a Soul with more turns today gives way to it.
      const b = this.turns.budget(now), way = b.over ? null : this.turns.givesWay(now);
      const at = b.over ? b.nextAt : now + (way?.why === 'share' ? SHARE_LOOK_MS : GIVE_WAY_MS);
      this.turns.want(at + WANT_GRACE_MS);
      return at;
    }
    const inHour = this.delivered.filter((t) => now - t < HOUR_MS);
    const day = this.budget.day;
    const byHour = this.perHour() !== null && inHour.length >= this.perHour() ? inHour[inHour.length - this.perHour()] + HOUR_MS : now;
    const byDay = day !== null && this.delivered.length >= day ? this.delivered[this.delivered.length - day] + DAY_MS : now;
    return Math.max(byHour, byDay);
  }

  /** R20: whether a reader would be handed wakes now. Charges nothing. */
  due(now) {
    this.expire(now);
    this.freshen();
    return this.queue.some((w) => this.coolsUntil(w.rule, now, w) === null) && !this.over(now);
  }

  /** K47 (#6181): handed wakes a reader left out (its character budget) go back to the queue, before what queued since,
   *  as expire() puts them back. Their delivery stays charged; they are handed at the next. Returns how many. */
  unhand(ids) {
    const back = this.held.flatMap((g) => g.wakes).filter((w) => ids.includes(w.wakeId));
    if (!back.length) return 0;
    for (const g of this.held) g.wakes = g.wakes.filter((w) => !back.includes(w));
    this.held = this.held.filter((g) => g.wakes.length);
    this.putBack(back);
    return back.length;
  }

  /** soulsimulation/soulsimulation#10193: of a `delivery`, the wakes `ids` were not printed: they wait again, their charge given
   *  back when none of it was. `again`: no word came, so the reader may have had them after all, and the next line says so. */
  notPrinted(delivery, ids, now, { again = false } = {}) {
    const g = this.held.find((x) => x.delivery === delivery);
    if (!g) return 0;
    const whole = g.wakes.length > 0 && g.wakes.every((w) => ids.includes(w.wakeId));
    if (again) for (const w of g.wakes) if (ids.includes(w.wakeId)) w.again = true;
    const n = this.unhand(ids);
    if (whole && n) { this.turns?.giveBack(delivery, now); const k = this.delivered.indexOf(g.at); if (k >= 0) this.delivered.splice(k, 1); }
    return n;
  }

  /** A command from the model's turn: what was handed was taken. */
  confirm() {
    const gone = this.held.filter((g) => !g.delivery);
    this.held = this.held.filter((g) => g.delivery); // those wait for their reader's own word
    this.inboxTaken = [];
    if (gone.length) this.took(gone.flatMap((g) => g.wakes.map((w) => w.rule)));
  }

  /** souls#7405: wakes `next` handed (by `wakeId`) are taken as they are handed: a wake has no message to close, so
   *  a turn that reads one and leaves it is not handed it again. The words of a kept-inbox wake stay in `pending` until
   *  they are shown (`inboxShown`). Returns how many. */
  taken(ids, { told = true } = {}) { // `told` false: let go with no word that it was printed, so no one is known to have read it
    const gone = this.held.flatMap((g) => g.wakes).filter((w) => ids.includes(w.wakeId));
    for (const g of this.held) g.wakes = g.wakes.filter((w) => !ids.includes(w.wakeId));
    this.held = this.held.filter((g) => g.wakes.length);
    if (told && gone.length) this.took(gone.map((w) => w.rule));
    return gone.length;
  }

  view(now) {
    this.expire(now);
    this.over(now);
    if (this.turns) {
      const b = this.turns.budget(now);
      return { ...this.listed(now), budget: { hour: b.hour, day: b.day, perHour: b.hour, home: true, paused: this.turns.paused(now),
        deliveredLastHour: b.spentLastHour, deliveredLast24h: b.spentLastDay, hourLeft: b.hourLeft, dayLeft: b.dayLeft } };
    }
    return {
      ...this.listed(now),
      budget: { ...this.budget, perHour: this.perHour(),
        deliveredLastHour: this.delivered.filter((t) => now - t < HOUR_MS).length, deliveredLast24h: this.delivered.length,
        hourLeft: this.perHour() === null ? null : Math.max(0, this.perHour() - this.delivered.filter(t => now - t < HOUR_MS).length),
        dayLeft: this.budget.day === null ? null : Math.max(0, this.budget.day - this.delivered.length) },
    };
  }

  listed(now) {
    return {
      rules: this.rules.map((r) => ({ id: r.id, by: ruleMaker(r), when: r.when, ...(r.filter ? { filter: r.filter } : {}), why: r.why, fired: r.fired, ...(r.called ? { called: true } : {}),
        every: everyText(everyOf(r)), today: todayOf(r, now), ...(this.coolsUntil(r.id, now) ? { coolsUntil: new Date(this.coolsUntil(r.id, now)).toISOString() } : {}),
        expiresAt: r.expiresAt === null ? null : new Date(r.expiresAt).toISOString() })),
      discarded: this.discarded, queued: this.queue, held: this.held.reduce((n, g) => n + g.wakes.length, 0),
    };
  }

  /** The daemon's `{"op":"wake"}`: `{do: "add", rule}`, `{do: "remove", id}`, `{do: "budget", hour, day}`, or a list. */
  op(req, now) {
    const as = req.away != null ? 'me' : 'owner';
    if (req.do === 'add') return { ok: true, added: this.add(req.rule, now, as).id, ...this.view(now) };
    if (req.do === 'remove') return { ok: true, removed: this.remove(req.id, { as }).id, ...this.view(now) };
    if (req.do === 'try') return { ok: true, tried: this.try(req.rule, now) };
    if (req.do === 'budget' && this.turns) {
      // K29: the home's one budget; asked from an Away turn (`away` on the request), refused.
      setAutomation(this.turns.home, { hour: req.hour, day: req.day }, { unattended: req.away != null, now });
      this.turns.read = null;
      return { ok: true, ...this.view(now), say: 'This is the home\'s one turn budget, for every Soul here and for Away. automation shows it.' };
    }
    if (req.do === 'budget') { Object.assign(this.budget, parseBudget(req)); return { ok: true, ...this.view(now) }; }
    if (req.do === undefined || req.do === 'list') return { ok: true, ...this.view(now) };
    throw new Refused('wake-unknown-do', 'add, remove, try, budget or list');
  }

  /** souls#6433: `wake try`: what the rule would have cost over the last day of the events kept here. Adds nothing. */
  try(rule, now) {
    const r = parseWake(rule, now, this.thingsOf);
    if (r.filter) throw new Refused('wake-try-unknown', 'a filter rule fires when what it finds changes; the kept events cannot replay that');
    if (r.when.event.includes('client:idle')) throw new Refused('wake-try-unknown', 'an idle rule fires on your agent\'s quiet spells; the kept events hold only those of idle rules already set');
    const b = this.turns ? this.turns.budget(now) : { hour: this.perHour(now), day: this.budget.day };
    const got = replay(r, this.kept, { self: this.self, name: this.nameOf(), hour: b.hour, day: b.day, now });
    // souls#6643: how much of the day it saw: events are kept in memory from this client's start, so after a restart
    // the day is short, and the answer says so.
    const seen = this.keptFrom == null ? 0 : Math.min(DAY_MS, now - this.keptFrom), hours = Math.round(seen / 360_000) / 10;
    const short = seen < DAY_MS ? ` That is ${hours} h of the day's 24: ${this.keptCapped ? `at most ${KEPT_MOST} events are kept` : 'events are kept from when this Soul\'s client started'}, so ask again later for a fuller day.` : '';
    return { ...got, every: everyText(everyOf(r)), budget: { hour: b.hour, day: b.day }, kept: { events: this.kept.length, hours, wholeDay: seen >= DAY_MS },
      say: `Over the last ${hours} h of events kept here, it fired ${got.fired} time${got.fired === 1 ? '' : 's'}: ${got.turns} turn${got.turns === 1 ? '' : 's'} of the day's ${b.day ?? 'unlimited'} with a cooldown of ${everyText(everyOf(r))}; ${got.held} firing${got.held === 1 ? '' : 's'} waited. Nothing was added.${short}` };
  }
}
