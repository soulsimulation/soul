// The Soul's own schedule (Engine v2 R15, #2757): every "when" is kept on the agent's side, never by the world. The
// world holds no order that waits for a time or a condition (T10); it only publishes its clocks, calendars and
// timetables (E7). The owner's machine keeps the schedule, and a routine does not run while that machine is off.
//
// **One file**, `<home>/souls/<soul>/memory/schedule.md`, the owner's to read and edit (the file the former client
// already keeps; this gives it a form the daemon runs). Each entry is one list line:
//
//   - <id> · <when> · <do> [· until <real time>] [· missed drop|tell|late <n>s|m|h] [· by owner|me]
//
//   <when>  a real time, ISO with its zone (`2026-11-19T20:00:00Z`); a change, R9's pattern as JSON
//           (`{"event":"eden:light-changed","fields":{"70":"dusk"}}`); or a world time (`world 20:00`, local on
//           the published calendar, or `world <µs>us` from E7's published hours). No mapping means no firing.
//           #5892: `item <calendar id>`, at that calendar item's start as the world publishes it now (it moves with the
//           item; a seen item gone or no longer posted drops the entry, `cancelled`); or `every <mon..sun> HH:MM`, each
//           week on the published calendar, each occurrence marked once (`<key>#<world µs>`), across restarts.
//           souls#7159: `every day HH:MM`, each day on the published calendar, as `every <weekday>`; or `every <n>m|h`,
//           a real interval counted from the entry's `set` time, each occurrence marked once (`<key>#<real ms>`).
//   <do>    `act <act> [<act> ...]`, a ranked list as `souls.mjs act` takes it, sent with no model turn and checked
//           at send (R8); or `wake <why>`, a wake through R13's budget, which costs a turn; or (souls#7159) `plan
//           ["<step>", ...]`, a plan's steps as JSON (`./plan.mjs`), run by the plan's runner with no model turn
//
// souls#7159: a **routine** is an entry with `name <name>` (unique, listed and removed by it) whose `do` is a plan; it
// wakes the agent only when its plan hands back (a wake point, an overdue step), and at its end with `tell end`.
// souls#7216: a refused step does what its `refused skip|stop|wake` says. `skip` (the default, not written): that run
// ends, is counted and listed, and the next repeat runs, with no turn. `wake`: the run pauses and asks for a turn.
// `stop`: the same, and the routine's next repeats wait (held) until the agent goes on or stops the run.
//
// soulsimulation/soulsimulation#8730: `by owner|me` is who made the entry, written by the command that adds it: `me` in a turn the Soul takes
// by itself (an away turn), else `owner`. Every reader shows an entry as the owner's only by that mark (`makerOf`); one without it is shown
// as the Soul's. It is never read from an entry's words, which hold no separator. An away turn removes only what is marked the Soul's.
//
// Any other line (a heading, a note) is left alone. A list line that does not parse is named in `schedule list` and
// is inert. Entries are one-off, each firing at most once, except `every`, which fires once per occurrence.
//
// - **On time** is within ON_TIME_MS of its moment. A real time passed by more than that (the daemon was off, or the
//   lid was closed) never fires late unasked: its `missed` rule says what happens. `tell` (the default) lists it in
//   the daemon's next answer, `drop` only counts it, `late <d>` fires it if it is no later than that, else tells.
// - **Once each.** An occurrence is keyed by its id and its line, and marked on disk before its intent is sent with
//   its reserved sequence number, so a crash never sends it twice.
//
// `now` is the caller's clock in ms; this module reads none.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isHeld, moveHeld, readHeld } from '../home/held.mjs';
import { withHomeLock } from '../home/lock.mjs';
import { flushedNow } from '../home/flushed.mjs';
import { Refused, matches, parseWhen } from '../match/match.mjs';

export const ON_TIME_MS = 5000;
export const ACTS_MOST = 5;
const SEP = ' · ';
const ID = /^s\d{1,6}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const WORLD = /^world (\d{2}):(\d{2})$/;
const WORLD_US = /^world (-?\d+)us$/;
const ITEM = /^item ([0-9a-f]{32}-\d+)$/;
const EVERY = /^every (sun|mon|tue|wed|thu|fri|sat|day) (\d{2}):(\d{2})$/;
const EVERY_REAL = /^every (\d{1,4})(m|h)$/;
const NAME = /^[a-z][a-z0-9-]{0,31}$/;
export const STEPS_MOST = 20;
/** souls#7216: what a routine's refused step does; the first is the default. */
export const REFUSED = ['skip', 'stop', 'wake'];
export const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DURATION = /^(\d{1,6})(s|m|h)$/;
const UNIT = { s: 1000, m: 60_000, h: 3_600_000 };
const HEADER = '# Schedule\n\nEach entry: `- <id> · <when> · <do> [· until <time>] [· missed drop|tell|late <n>m] [· by owner|me]`. '
  + 'Written by `soul.mjs rule add`; yours to edit (`by owner` marks an entry as yours).\n\n';

const realTime = (text, code) => {
  if (!ISO.test(text) || Number.isNaN(Date.parse(text))) throw new Refused(code, `${text.slice(0, 40)}: an ISO time with its zone`);
  return Date.parse(text);
};

/** The `when` of an entry, as written: `{real}`, `{change}` or `{world}`. Refuses by name. */
export function parseTrigger(text) {
  const t = text.trim();
  if (t.startsWith('{')) {
    let p;
    try { p = JSON.parse(t); } catch { throw new Refused('when-not-json', 'a change is R9\'s pattern, as JSON'); }
    return { change: parseWhen(p) };
  }
  const w = WORLD.exec(t);
  if (w) {
    if (Number(w[1]) > 23 || Number(w[2]) > 59) throw new Refused('when-not-a-time', t);
    return { world: `${w[1]}:${w[2]}` };
  }
  const item = ITEM.exec(t);
  if (item) return { item: item[1] };
  const every = EVERY.exec(t);
  if (every) {
    if (Number(every[2]) > 23 || Number(every[3]) > 59) throw new Refused('when-not-a-time', t);
    return { every: { day: every[1] === 'day' ? null : WEEKDAYS.indexOf(every[1]), time: `${every[2]}:${every[3]}` } };
  }
  const real = EVERY_REAL.exec(t);
  if (real && Number(real[1]) >= 1) return { interval: Number(real[1]) * UNIT[real[2]] };
  if (/^(item|every) /.test(t)) throw new Refused('when-not-a-time', `${t.slice(0, 60)}: item <calendar id>, every <mon..sun|day> HH:MM, or every <n>m|h`);
  const at = WORLD_US.exec(t);
  if (at && Number.isSafeInteger(Number(at[1]))) return { worldUs: Number(at[1]) };
  if (!ISO.test(t)) throw new Refused('when-not-a-time', `${t.slice(0, 40)}: 20:00, tomorrow 09:00, every day 19:00 (the world's time), in 10m, or an ISO time with its zone`);
  return { real: realTime(t, 'when-not-a-time') };
}

/** Characters of a wake's why: the whole of what the turn it wakes is told. */
const WHY_MOST = 200;
/** The `do` of an entry: `{acts}`, `{wake}` or `{plan}` (its steps' words; each is read when the plan starts). */
export function parseDo(text) {
  const [verb, ...rest] = text.trim().split(/\s+/);
  if (verb === 'plan') {
    let steps;
    try { steps = JSON.parse(text.trim().slice(4)); } catch { steps = null; }
    if (!Array.isArray(steps) || steps.length < 1 || steps.length > STEPS_MOST || !steps.every((x) => typeof x === 'string' && x.trim() && !x.includes('\n'))) {
      throw new Refused('do-plan-steps', `plan ["<step>", ...]: 1 to ${STEPS_MOST} steps, each one line`);
    }
    return { plan: steps };
  }
  if (verb === 'wake') {
    const why = text.trim().slice(4).trim();
    if (!why) throw new Refused('do-wake-why', 'wake <why>, one line');
    if (why.length > WHY_MOST) throw new Refused('do-wake-why', `wake <why>: at most ${WHY_MOST} characters, yours has ${why.length}. Keep what is to be done and said there; leave out the rest`);
    return { wake: why };
  }
  if (verb !== 'act' || rest.length === 0 || rest.length > ACTS_MOST) throw new Refused('do-not-an-act', `act <act> [...] (1 to ${ACTS_MOST}), or wake <why>`);
  return { acts: rest };
}

/** One list line as an entry, or null if it is not a list line. Refuses by name. */
export function parseLine(line) {
  if (!line.startsWith('- ')) return null;
  const parts = line.slice(2).split(SEP).map((s) => s.trim());
  const [id, when, does, ...opts] = parts;
  if (!ID.test(id ?? '')) throw new Refused('entry-id', 'an entry starts with its id, s<n>');
  if (!when || !does) throw new Refused('entry-parts', '<id> · <when> · <do>');
  const e = { id, ...parseTrigger(when), ...parseDo(does), until: null, missed: { rule: 'tell' } };
  for (const o of opts) {
    if (o.startsWith('set ')) e.setAt = realTime(o.slice(4).trim(), 'set-not-a-time');
    else if (o.startsWith('until ')) e.until = realTime(o.slice(6).trim(), 'until-not-a-time');
    else if (o === 'by owner' || o === 'by me') {
      if (e.by) throw new Refused('entry-option', 'an entry has one maker: by owner or by me');
      e.by = o.slice(3);
    } else if (o === 'missed drop' || o === 'missed tell') e.missed = { rule: o.slice(7) };
    else if (o.startsWith('name ')) {
      if (!NAME.test(o.slice(5).trim())) throw new Refused('routine-name', 'a name is a lowercase word: letters, digits and -, up to 32');
      e.name = o.slice(5).trim();
    } else if (o === 'tell end') e.tellEnd = true;
    else if (o.startsWith('refused ')) {
      if (!REFUSED.includes(o.slice(8).trim())) throw new Refused('entry-refused', `refused ${REFUSED.join('|')}`);
      e.refused = o.slice(8).trim();
    }
    else if (o.startsWith('missed late ')) {
      const d = DURATION.exec(o.slice(12).trim());
      if (!d) throw new Refused('missed-late', 'missed late <n>s|m|h');
      e.missed = { rule: 'late', ms: Number(d[1]) * UNIT[d[2]] };
    } else throw new Refused('entry-option', `${o.slice(0, 40)}: until <time>, missed drop|tell|late <n>m, name <name>, tell end or refused ${REFUSED.join('|')}`);
  }
  if (e.tellEnd && !e.plan) throw new Refused('entry-option', 'tell end is for a plan');
  if (e.refused && !e.plan) throw new Refused('entry-option', 'refused is for a plan');
  e.key = `${id}@${createHash('sha256').update(line).digest('hex').slice(0, 12)}`;
  e.line = line;
  return e;
}

/** Who made an entry, as every reader shows it: the owner only by the entry's own mark; with none, the Soul (#8730). */
export const makerOf = (e) => (e?.by === 'owner' ? 'owner' : 'me');
/** Who adds an entry now: the Soul, in a turn it takes by itself (an away turn); else the owner, in whose chat the command runs. */
export const addingAs = (env = process.env) => (env.SOULS_AWAY_TURN_ID || env.SOULS_AWAY_GENERATION ? 'me' : 'owner');
/** A list line as a reader shows it: `{text, by}`, its words without the mark. A line that does not parse has no maker. */
export function planOf(line) {
  let e = null;
  try { e = parseLine(line.trimEnd()); } catch { /* inert: shown as it is written */ }
  return { text: line.trimEnd().slice(2).split(SEP).filter((p) => !e?.by || p.trim() !== `by ${e.by}`).join(SEP), by: makerOf(e) };
}

const inUse = (what, code) => new Refused('schedule-in-use', `run the same command again: ${what}, nothing was changed (${code}). Refused again: this computer's rules may block it; tell your owner`);
/** The file's text. One that stays held for about a second (`home/held.mjs`), or that may not be read, is refused by name. */
function textOf(file) {
  try { return readHeld(file); } catch (e) { throw isHeld(e) ? inUse('the schedule cannot be read just now', e.code) : e; }
}
/** The file's entries, and the list lines that do not parse (named, inert). A missing file has none. */
export function readSchedule(file) {
  const entries = [], bad = [];
  if (!existsSync(file)) return { entries, bad };
  textOf(file).split('\n').forEach((line, k) => {
    try {
      const e = parseLine(line.trimEnd());
      if (e) entries.push(e);
    } catch (err) {
      bad.push({ line: k + 1, text: line.slice(0, 120), code: err.code ?? 'entry-bad', detail: err.message });
    }
  });
  return { entries, bad };
}

// Flushed before it takes the old one's place (soulsimulation/soulsimulation#11081); `beside`: the daemon's loop flushes it after.
const writeAtomic = (file, text, { beside = false } = {}) => {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(`${file}.tmp`, text, { mode: 0o600 });
  if (!beside) flushedNow(`${file}.tmp`);
  moveHeld(`${file}.tmp`, file); // Windows refuses it for the moment another process reads the schedule (home/held.mjs)
};

/** `change()`, a read and a write of the file, with no other command's between the two: of two entries added at once one
 *  was lost, and both had the same id (soulsimulation/soulsimulation#9707). `home` keeps the lock. */
function alone(home, change) {
  if (!home) return change();
  let done;
  try { done = withHomeLock(home, 'schedule', () => ({ value: change() })); } catch (e) {
    if (e.lock) throw new Refused('home-unreadable', `the schedule cannot be written: this home's folder \`locks\` cannot be (${e.lock}); nothing was changed: make ${join(home, 'locks')} a folder you can write to, then run the same command again`);
    if (e.syscall === 'rename' && isHeld(e)) throw inUse('another program has the schedule open', e.code);
    throw e;
  }
  if (!done) throw new Refused('schedule-in-use', 'other commands are writing the schedule: nothing was changed, run the same command again');
  return done.value;
}

/**
 * `schedule add`: one entry appended. `when` is a real time, `in <n>s|m|h`, a world time (`world 20:00`, or
 * `at 20:00`, `20:00`, or `world <µs>us` from published hours), `item <calendar id>`, `every <weekday> HH:MM`, or a
 * pattern as JSON; `does` the words after it.
 * A real time already passed is refused. `by` is who adds it (`addingAs`); the words given can't say it: none may hold the separator.
 */
export const addEntry = (file, entry, now, { home } = {}) => alone(home, () => add(file, entry, now));
function add(file, { when, does, until, missed, name, tellEnd, refused, by }, now) {
  for (const v of [when, does, until, missed, name]) if (v && (/[\r\n]/.test(v) || `${v} `.includes(SEP))) throw new Refused('entry-separator', 'an entry is one line and its words hold no " · ": write a comma or - in its place');
  let w = String(when ?? '').trim();
  const rel = /^in (\d{1,6})(s|m|h)$/.exec(w);
  if (rel) w = new Date(now + Number(rel[1]) * UNIT[rel[2]]).toISOString();
  const clock = /^(?:at )?(\d{1,2})(?::(\d{2}))?$/.exec(w);
  if (clock) w = `world ${clock[1].padStart(2, '0')}:${clock[2] ?? '00'}`;
  const weekly = /^every ([a-z]{3})[a-z]* (\d{1,2})(?::(\d{2}))?$/i.exec(w);
  if (weekly) w = `every ${weekly[1].toLowerCase()} ${weekly[2].padStart(2, '0')}:${weekly[3] ?? '00'}`;
  if (w.startsWith('{')) { try { w = JSON.stringify(JSON.parse(w)); } catch { /* refused below, by name */ } }
  const old = existsSync(file) ? textOf(file) : HEADER;
  const used = readSchedule(file).entries.map((e) => Number(e.id.slice(1)));
  const next = Math.max(Number(/^# Next intention number: (\d+)$/m.exec(old)?.[1] ?? 1), Math.max(0, ...used) + 1);
  const id = `s${next}`;
  let line = `- ${id}${SEP}${w}${SEP}${does}${SEP}set ${new Date(now).toISOString()}`;
  if (until) line += `${SEP}until ${until}`;
  if (missed) line += `${SEP}missed ${missed}`;
  if (name !== undefined) line += `${SEP}name ${name}`;
  if (tellEnd) line += `${SEP}tell end`;
  if (refused && refused !== REFUSED[0]) line += `${SEP}refused ${refused}`;
  if (by) line += `${SEP}by ${by}`;
  const e = parseLine(line);
  if (e.name && readSchedule(file).entries.some((x) => x.name === e.name)) throw new Refused('routine-name-taken', `${e.name}: a rule has that name (rule remove ${e.name} first)`);
  if (e.real !== undefined && e.real < now - 1000) throw new Refused('when-passed', `${w} has passed: a passed time never fires`);
  const marked = old.replace(/^# Next intention number: \d+\n?/m, '');
  writeAtomic(file, `# Next intention number: ${next + 1}\n${marked}${marked.endsWith('\n') || marked === '' ? '' : '\n'}${line}\n`);
  return e;
}

/** `schedule remove <id>` (or a routine's name): its line taken out; the rest of the file as it was. In an away turn (`as` 'me')
 *  only an entry marked the Soul's: one with no mark may be the owner's. */
export const removeEntry = (file, id, { as = 'owner', home, beside = false } = {}) => alone(home, () => remove(file, id, as, beside));
function remove(file, id, as, beside) {
  const { entries } = readSchedule(file);
  const e = entries.find((x) => x.id === id || (x.name !== undefined && x.name === id));
  if (!e) throw new Refused('entry-not-found', `no entry ${String(id).slice(0, 20)}: rule lists them`);
  if (as !== 'owner' && e.by !== 'me') {
    throw new Refused('schedule-owner-only', `${e.id} ${e.by === 'owner' ? 'is your owner\'s plan' : 'does not say who made it, and may be your owner\'s'}: an away turn cannot change or remove it. Leave it, and ask your owner in a chat; rule add "<when>" <do> adds one of your own`);
  }
  const lines = textOf(file).split('\n');
  const next = Math.max(Number(/^# Next intention number: (\d+)$/m.exec(lines.join('\n'))?.[1] ?? 1), ...entries.map(x => Number(x.id.slice(1)) + 1));
  writeAtomic(file, `# Next intention number: ${next}\n` + lines.filter((l) => l.trimEnd() !== e.line && !/^# Next intention number: \d+$/.test(l)).join('\n'), { beside });
  return e;
}

/** An entry as an answer shows it. */
export const shown = (e) => ({
  ...(e.setAt !== undefined ? { setAt: new Date(e.setAt).toISOString() } : {}),
  id: e.id, ...(e.real !== undefined ? { at: new Date(e.real).toISOString() } : {}), ...(e.change ? { when: e.change } : {}),
  ...(e.world ? { world: e.world } : {}), ...(e.worldUs !== undefined ? { worldUs: e.worldUs } : {}),
  ...(e.item ? { item: e.item } : {}), ...(e.every ? { every: `${e.every.day === null ? 'day' : WEEKDAYS[e.every.day]} ${e.every.time}` } : {}),
  ...(e.interval ? { every: intervalWords(e.interval) } : {}), ...(e.name ? { name: e.name } : {}),
  ...(e.acts ? { acts: e.acts } : e.plan ? { plan: e.plan, ...(e.tellEnd ? { tellEnd: true } : {}), refused: e.refused ?? REFUSED[0] } : { wake: e.wake }),
  ...(e.until !== null ? { until: new Date(e.until).toISOString() } : {}), missed: e.missed.rule, by: makerOf(e),
});

const intervalWords = (ms) => (ms % UNIT.h === 0 ? `${ms / UNIT.h}h` : `${ms / UNIT.m}m`);

/** An entry's `do` in words, for a wake's intention. */
export const doWords = (e) => e.wake ?? e.acts?.join(' ') ?? `routine ${e.name ?? e.id}: ${e.plan.join('; ')}`;

/** souls#7159: a repeating entry's newest occurrence mark (`<key>#<occurrence>`), or its own mark for one-off entries. */
export function markOf(e, marks) {
  if (marks[e.key]) return marks[e.key];
  let best = null;
  for (const [k, m] of Object.entries(marks)) if (k.startsWith(`${e.key}#`) && (best === null || (m.at ?? 0) > (best.at ?? 0))) best = m;
  return best;
}

/** souls#7159: an interval entry's occurrences are counted from its `set` time (else from 0), every `interval` ms. */
const occurrenceOf = (e, now) => {
  const from = e.setAt ?? 0;
  return now < from + e.interval ? null : from + Math.floor((now - from) / e.interval) * e.interval;
};
/** The next occurrence of an interval entry after `now`. */
export const nextOccurrence = (e, now) => (occurrenceOf(e, now) ?? e.setAt ?? 0) + e.interval;

/** souls#7159: only an interval entry's newest occurrence mark is kept; the older ones are let go (true: some were). */
export function pruneOccurrences(entries, marks) {
  let pruned = false;
  for (const e of entries) {
    if (!e.interval) continue;
    const keys = Object.keys(marks).filter((k) => k.startsWith(`${e.key}#`));
    if (keys.length < 2) continue;
    const newest = Math.max(...keys.map((k) => Number(k.slice(e.key.length + 1))));
    for (const k of keys) if (Number(k.slice(e.key.length + 1)) !== newest) { delete marks[k]; pruned = true; }
  }
  return pruned;
}

/** How a run that is over is told, by its plan's own state; a plan that runs or waits has none. */
const RUN_OVER = { done: 'done', ended: 'ended', stopped: 'ended', skipped: 'refused' };
/** Marks the entry whose run `plan` was as over, once; whether it did. Without it a finished errand reads `started` for good. */
export function runOver(marks, plan) {
  const over = Object.hasOwn(RUN_OVER, plan?.status ?? '') ? RUN_OVER[plan.status] : null, m = over && Object.values(marks).find((x) => x.plan === plan.id && x.over === undefined);
  if (m) m.over = over;
  return Boolean(m);
}
/** At the client's start: a Soul holds one plan, so a run of any plan but `plan` is over, `ended` where nothing says how (a
 *  client before this one did not write it). Whether any mark changed. */
export function runsOver(marks, plan) {
  let any = runOver(marks, plan);
  for (const m of Object.values(marks)) if (m.plan && m.over === undefined && m.plan !== plan?.id) { m.over = 'ended'; any = true; }
  return any;
}
/** Marks the entries `keys` whose wake a turn has taken as over, `rung`: the wake has said its words, whatever became of what it asked for.
 *  One that rang and still waits for its turn stays open. A missed one is told by such a wake too. Whether any mark changed. */
export function rung(marks, keys) {
  let any = false;
  for (const k of keys) { const m = marks[k]; if ((m?.wake || m?.missed) && m.over === undefined) { m.over = 'rung'; any = true; } }
  return any;
}
/** Once for a home, at a start: the wakes an older client rang, which marked none as taken. One that waits no more, in the queue, with a reader or with
 *  an Away turn (`claims`), was taken. Where wakes were ever dropped unread, those cannot be told from the taken, so all stay open. Whether `schedule` changed. */
export function rungBefore(schedule, wakes, claims = {}) {
  if (schedule.rungKnown) return false;
  const waits = new Set([...wakes.queue, ...[...wakes.held, ...Object.values(claims)].flatMap((g) => g.wakes)].map((w) => w.rule));
  if (!wakes.discarded) rung(schedule.marks, Object.keys(schedule.marks).filter((k) => !waits.has(k)));
  schedule.rungKnown = true;
  return true;
}
/** The lines of the entries that came once and are over, which are nothing still to do. */
export const overLines = (entries, marks) => new Set(entries.filter((e) => !e.every && !e.interval && marks[e.key]?.over).map((e) => e.line));

/** Each entry with what became of it, from the daemon's marks. One that repeats says how its last time ended as `last`. */
export function listed({ entries, bad }, marks = {}, now) {
  return {
    entries: entries.map((e) => {
      const m = markOf(e, marks), again = Boolean(e.every || e.interval);
      // An act that never went says why: `failed` by its error's name (E14b), `stopped` by the local check's reasons.
      const status = m ? (m.cancelled ? 'cancelled' : m.busy ? 'busy' : m.held ? 'held' : m.missed ? 'missed' : m.failed ? 'failed' : m.refused ? 'refused' : m.rising ? 'rising' : m.stopped ? 'stopped' : m.over && !again ? m.over : m.plan ? 'started' : 'sent') : e.until !== null && now > e.until ? 'ended' : 'waiting';
      return {
        ...shown(e), status, ...(m?.sequence ? { sequence: m.sequence } : {}), ...(m?.failed ? { failed: m.failed } : {}), ...(m?.refused ? { refused: m.refused } : {}),
        ...(m?.over && again ? { last: m.over } : {}), ...(m?.plan ? { plan: m.plan, steps: e.plan } : {}),
        ...(m?.busy ? { busy: m.busy } : {}), ...(m?.held ? { held: m.held } : {}),
        ...(e.interval && (e.until === null || now <= e.until) ? { next: new Date(nextOccurrence(e, now)).toISOString() } : {}),
        ...(m?.stopped ? { stopped: m.stopped } : {}), ...(m?.at ? { firedAt: new Date(m.at).toISOString() } : {}),
      };
    }),
    ...(bad.length ? { bad } : {}),
  };
}

/**
 * What is due at `now` among the unmarked entries: `fire` (send now) and `missed` (its rule applied: `told` lists
 * it, a dropped one is counted). A real time is due when it has come; on time if no more than ON_TIME_MS late.
 * `off` is the last span the daemon was not beating, `[from, to]` in ms, if any: a missed entry inside it says so.
 */
export function due(entries, marks, now, off = null) {
  const fire = [], missed = [];
  for (const e of entries) {
    // souls#7159: an interval entry's newest occurrence only: those passed before it while off are never run late
    if (e.interval !== undefined) {
      const at = occurrenceOf(e, now);
      if (at === null || (e.until !== null && now > e.until)) continue;
      const k = { ...e, key: `${e.key}#${at}`, real: at };
      if (marks[k.key]) continue;
      const late = now - at;
      if (late <= ON_TIME_MS || (e.missed.rule === 'late' && late <= e.missed.ms)) fire.push({ e: k, late });
      else missed.push({ e: k, late, told: e.missed.rule !== 'drop', ...(off && at >= off[0] && at <= off[1] ? { off } : {}) });
      continue;
    }
    if (marks[e.key] || e.real === undefined || e.real > now) continue;
    if (e.until !== null && now > e.until) continue;
    const late = now - e.real;
    if (late <= ON_TIME_MS || (e.missed.rule === 'late' && late <= e.missed.ms)) { fire.push({ e, late }); continue; }
    missed.push({ e, late, told: e.missed.rule !== 'drop', ...(off && e.real >= off[0] && e.real <= off[1] ? { off } : {}) });
  }
  return { fire, missed };
}

/** The unmarked change entries an event fires, for the Soul `self` (R9's matcher: never on its own acts). */
export function onEvent(entries, marks, event, self, now) {
  return entries.filter((e) => e.change && !marks[e.key] && (e.until === null || now <= e.until) && matches(e.change, event, self));
}
