// The turn budget (K29, #6080; the automation contract, v2/docs/automation-contract.md section 4): one budget for the
// whole home, counted in turns the client causes, and one list of those turns. A turn is one delivery handed to a
// listener or one Away turn started, whichever Souls and however many items it carries.
//
//   <home>/automation.json   the owner's settings: {budget: {hour, day}, paused, pausedAt}; unset is 4 an hour, 24 a day
//   <home>/turns.jsonl       one row a turn: {at, cause, souls, mode: live|away, charged, turnId?}; the newest
//                            512 KB, then the file before it as turns.1.jsonl, so a day at the most is always kept
//   <home>/souls/<id>/wishes.json   K52: the owner's wishes for that Soul's turns (`direct`), shown at the top of `turn`
//
// - A delivery that holds an owner's message is free: listed with `charged: false`. So is a turn that found nothing
//   (a time limit reached): counted and shown, never charged.
// - A delivery is charged once, when its first Soul's client hands: rows of one `delivery` (a run of `next`) are one
//   turn, the others' say so and are free. What the reader did not print is handed again, and its charge is given back
//   by a later row (`back`: soulsimulation/soulsimulation#10193), so the list is only ever added to.
// - Over the budget, items wait. Paused, nothing automatic runs: no item handed but the owner's messages, no
//   scheduled act, no reflex, no Away turn. An automation.json that is there and cannot be read counts as paused
//   (soulsimulation/soulsimulation#9871), and no change is written over it.
// - Away keeps its own cap inside this budget (../away/budget.mjs): raising this one never raises what runs unattended.
// - Only the owner changes it: an unattended turn is refused.
//
// Several Souls' clients append to the one list; a line is one write in append mode, so rows never interleave. A
// charged turn is checked and appended as one step under the home's lock `turns` (#6349, chargeTurn), so Souls woken
// together never pass the budget; a lock not had in time is a turn not charged, and its items wait.
//
// K59 (#6211): a Soul's share of the day. `automation.json` `shares: {<soul id>: n}` are the owner's; a Soul with none
// gets an even split of what the set shares leave of the day. A share divides the day budget and never adds to it.
// Only charged deliveries give way, never one that holds an owner's message:
// - a Soul at or over its share takes a charged turn only while more are left today than the other Souls' unspent
//   shares (so one busy Soul cannot spend the turns of four quiet ones);
// - while turns are short, a Soul gives way to a Soul still waiting with fewer charged turns today (by its share).
//   A Soul whose delivery waits says so in `souls/<id>/runtime/wanting.json` (`{at, until}`), which its next look renews.

import { appendFileSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Refused } from '../match/match.mjs';
import { putPrivate, readHeld } from '../home/held.mjs';
import { byItself, unwritable, withHomeLock } from '../home/lock.mjs';

/** Named levels, turns an hour. */
export const LEVELS = { quiet: 4, normal: 12, lively: 60 };
export const HOUR_DEFAULT = 4, DAY_DEFAULT = 24, HOUR_MOST = 60, DAY_MOST = 1440;
const HOUR_MS = 3_600_000, DAY_MS = 86_400_000, ROTATE_BYTES = 512 * 1024, CACHE_MS = 500;
/** K59: a Soul giving way looks again this soon (to another Soul waiting; to the others' shares); a waiting Soul's
 *  mark lasts this long past the time it said it would look again. */
export const GIVE_WAY_MS = 5_000, SHARE_LOOK_MS = 60_000, WANT_GRACE_MS = 60_000;
const SOUL_ID = /^[sc]_[A-Za-z0-9_-]+$/;

const settingsFile = (home) => join(home, 'automation.json');
const listFile = (home, older = false) => join(home, older ? 'turns.1.jsonl' : 'turns.jsonl');

/** What is wrong with an automation.json that is there and gives no settings (`e`: the refused read; none, its text),
 *  and what to do. Short: a refusal is cut at 200 characters. */
const unreadOf = (e) => (e ? `automation.json cannot be read (${e.code}): run the same command again; refused again, this computer's rules likely block it: tell your owner`
  : 'automation.json is damaged: your owner can put back a copy, or remove it (nothing is paused then) and set the budget, shares and pause again');

/**
 * The owner's settings, defaults filled in; only a missing file is the defaults. One that is there and does not read
 * (held by another program, not the reader's to open, or damaged) may hold a pause, so it counts as paused, and
 * `unread` says why. `read`: the daemon asks twice a second and never waits for a held file; a change does.
 */
export function readAutomation(home, read = (file) => readFileSync(file, 'utf8')) {
  let s = {}, unread = null;
  try {
    const text = read(settingsFile(home));
    try { s = JSON.parse(text); } catch { s = null; }
    if (!s || typeof s !== 'object' || Array.isArray(s) || !['undefined', 'boolean'].includes(typeof s.paused)) { s = {}; unread = unreadOf(); }
  } catch (e) { if (e.code !== 'ENOENT') unread = unreadOf(e); }
  if (unread) s = { paused: true };
  const n = (v, most, d) => (Number.isSafeInteger(v) && v >= 0 && v <= most ? v : d);
  const hour = n(s.budget?.hour, HOUR_MOST, HOUR_DEFAULT), day = n(s.budget?.day, DAY_MOST, DAY_DEFAULT);
  const shares = Object.fromEntries(Object.entries(s.shares && typeof s.shares === 'object' ? s.shares : {})
    .filter(([id, v]) => SOUL_ID.test(id) && n(v, DAY_MOST, null) !== null));
  return { budget: { hour, day, ...(s.budget ? {} : { default: true }) }, paused: s.paused === true, pausedAt: s.paused === true ? s.pausedAt ?? null : null, shares,
    ...(unread ? { unread } : {}) };
}

/** The settings a change starts from: refused when the file is there and does not read, for the change would drop what it holds. */
function settingsToChange(home) {
  const s = readAutomation(home, readHeld);
  if (s.unread) throw new Refused('automation-unread', `nothing was changed. ${s.unread}`);
  return s;
}

function writeAutomation(home, s, change) {
  const next = { budget: { hour: s.budget.hour, day: s.budget.day }, paused: s.paused, pausedAt: s.pausedAt, shares: { ...s.shares } };
  if (s.budget.default) delete next.budget;
  change(next);
  if (!Object.keys(next.shares).length) delete next.shares;
  mkdirSync(home, { recursive: true, mode: 0o700 });
  try { putPrivate(settingsFile(home), next); } catch (e) {
    throw new Refused('automation-unread', `nothing was changed. ${unwritable(home, home, 'automation.json', e)}`);
  }
  return readAutomation(home, readHeld);
}

/** `{hour, day}` as `automation budget` and `wake budget` take them: a level or a number an hour, `--day <n>`. */
export function parseTurnBudget({ hour, day }, current = { hour: HOUR_DEFAULT, day: DAY_DEFAULT }) {
  if (hour === 'unlimited') throw new Refused('budget-unlimited-gone', `there is no unlimited: the most is ${HOUR_MOST} an hour and ${DAY_MOST} a day`);
  const h = hour === undefined ? current.hour : hour in LEVELS ? LEVELS[hour] : hour;
  if (!(Number.isSafeInteger(h) && h >= 0 && h <= HOUR_MOST)) throw new Refused('budget-not-a-budget', `${Object.keys(LEVELS).join(', ')}, or a whole number from 0 to ${HOUR_MOST} an hour`);
  // A day limit always stands; a new hour above the old day raises the day to match.
  const d = day === undefined ? Math.max(current.day, h) : day;
  if (!(Number.isSafeInteger(d) && d >= 0 && d <= DAY_MOST)) throw new Refused('budget-day-not-a-count', `--day is a whole number from 0 to ${DAY_MOST}`);
  if (h > d) throw new Refused('budget-hour-over-day', 'the hour can be no more than the day');
  return { hour: h, day: d };
}

/**
 * The owner's change: `{hour, day}`, `{paused: true|false}`, `{share: {soul, n}}` (K59: `n` turns a day, or null for
 * the even split). `unattended`: asked from an Away turn, which is refused.
 */
export function setAutomation(home, asked, { unattended = false, now = Date.now() } = {}) {
  if (unattended) throw new Refused('automation-owner-only', 'the budget, shares and pause are the owner\'s; an unattended turn cannot change them');
  return byItself(home, () => settingAutomation(home, asked, now)); // or a pause made meanwhile would be gone
}
function settingAutomation(home, { hour, day, paused, share }, now) {
  const was = settingsToChange(home);
  if (share !== undefined) {
    if (!SOUL_ID.test(share?.soul ?? '')) throw new Refused('not-a-soul-id', String(share?.soul).slice(0, 40));
    if (share.n !== null && !(Number.isSafeInteger(share.n) && share.n >= 0)) throw new Refused('share-not-a-count', 'a share is a whole number of turns a day, or even');
    const others = Object.entries(was.shares).filter(([id]) => id !== share.soul).reduce((n, [, v]) => n + v, 0);
    if (share.n !== null && others + share.n > was.budget.day) {
      throw new Refused('share-over-day', `the shares set would come to ${others + share.n} turns a day, more than the day's ${was.budget.day}: a share divides the budget, it never adds to it`);
    }
  }
  return writeAutomation(home, was, (s) => {
    if (hour !== undefined || day !== undefined) s.budget = parseTurnBudget({ hour, day }, was.budget);
    if (paused !== undefined) { s.pausedAt = paused ? (s.paused ? s.pausedAt ?? now : now) : null; s.paused = paused === true; } // paused again: the same pause
    if (share !== undefined) { if (share.n === null) delete s.shares[share.soul]; else s.shares[share.soul] = share.n; }
  });
}

/** Every row kept, oldest first. A line that cannot be read is skipped. */
export function readTurns(home) {
  const rows = [];
  for (const file of [listFile(home, true), listFile(home)]) {
    let text = '';
    try { text = readFileSync(file, 'utf8'); } catch { continue; }
    for (const line of text.split('\n')) {
      if (!line.startsWith('{')) continue;
      try { const r = JSON.parse(line); if (Number.isFinite(r.at)) rows.push(r); } catch { /* a torn line */ }
    }
  }
  return givenBack(rows.sort((a, b) => a.at - b.at));
}

/** The rows with each charge that was given back taken off: another Soul's part of the same delivery that was printed
 *  carries it instead, so a delivery costs one turn or, when nothing of it was printed, none. */
function givenBack(rows) {
  for (const b of rows.filter((r) => r.back)) {
    const part = rows.filter((r) => r.delivery === b.back && !r.gone), mine = part.filter((r) => b.souls?.includes(r.souls?.[0]) && r.at <= b.at);
    const paid = mine.some((r) => r.charged);
    for (const r of mine) Object.assign(r, { charged: false, gone: true });
    const heir = paid ? part.find((r) => r.rides && !r.gone) : null;
    if (heir) { heir.charged = true; delete heir.rides; }
  }
  return rows;
}
/** How long after a delivery's charge another Soul's items are still part of it. */
const DELIVERY_MS = 15_000;
const ridesWith = (rows, delivery, now) => Boolean(delivery) && rows.some((r) => r.charged && r.delivery === delivery && now - r.at < DELIVERY_MS);

function appendTurn(home, row, rotate = true) {
  const r = { at: row.at, cause: String(row.cause ?? 'not recorded').slice(0, 200), souls: [...(row.souls ?? [])].slice(0, 32),
    mode: row.mode === 'away' ? 'away' : 'live', charged: row.charged !== false, ...(row.why ? { why: String(row.why).slice(0, 80) } : {}),
    ...(row.turnId ? { turnId: String(row.turnId).slice(0, 80) } : {}), ...(row.delivery ? { delivery: String(row.delivery).slice(0, 64) } : {}),
    ...(row.rides ? { rides: true } : {}), ...(row.back ? { back: String(row.back).slice(0, 64) } : {}) };
  mkdirSync(home, { recursive: true, mode: 0o700 });
  if (rotate) try { if (statSync(listFile(home)).size > ROTATE_BYTES) renameSync(listFile(home), listFile(home, true)); } catch { /* none yet */ }
  appendFileSync(listFile(home), JSON.stringify(r) + '\n', { mode: 0o600 });
  return r;
}

/** One row to the list, with no check: `{at, cause, souls, mode, charged, turnId?}`. For rows never charged (a turn
 *  that found nothing); a charged turn goes through chargeTurn. Appended under the lock; not had, appended unrotated. */
export function recordTurn(home, row) {
  return withHomeLock(home, 'turns', () => appendTurn(home, row)) ?? appendTurn(home, row, false);
}

/**
 * #6349: the one function that charges a turn. Under the home's lock `turns`: a charged row (`charged` not false) is
 * checked against the settings and the rows as they are (paused, over the budget, or, for a live delivery of `soul`,
 * giving way to another's share) and appended only if it passes; an uncharged row is appended with no check. Returns
 * the row, or null: refused, or the lock not had in time. Null is never a lifted limit: the caller's items wait.
 */
export function chargeTurn(home, row, { soul } = {}) {
  return withHomeLock(home, 'turns', () => {
    if (row.charged !== false) {
      const now = row.at, settings = readAutomation(home), rows = readTurns(home);
      if (settings.paused) return null;
      if (ridesWith(rows, row.delivery, now)) return appendTurn(home, { ...row, charged: false, rides: true, why: 'in one delivery with another Soul\'s' });
      if (budgetOf(settings, rows, now).over) return null;
      if (soul && row.mode !== 'away') {
        const souls = homeSouls(home, [soul, ...chargedToday(rows, now).keys()]);
        if (givesWay(soul, { settings, rows, souls, wanting: wantingOf(home, souls.filter((s) => s !== soul), now) }, now)) return null;
      }
    }
    return appendTurn(home, row);
  });
}

/** #6349: the why of a delivery's uncharged row, from the lines it handed with no wake among them: an owner's message
 *  first, then a person (`called`, `invite`, souls#8006 `heard` where it is gathered), then an act's end; null when it handed none of these. */
export function unchargedWhy(lines) {
  const kinds = new Set(lines.filter((l) => !l.again).map((l) => l.kind));
  const member = lines.filter((l) => !l.again && l.kind === 'member' && l.try !== undefined), turn = member.some((l) => l.what === 'your-turn'), move = member.some((l) => l.what === 'your-move'), began = member.some((l) => l.what === 'event-started');
  return kinds.has('mail') ? 'with an owner message' : kinds.has('mail-over') ? 'an owner message that was over' : kinds.has('called') || kinds.has('invite') || kinds.has('heard') ? 'a person' : kinds.has('act-end') ? 'an act\'s end' : kinds.has('followed') ? 'the world ended its follow' : member.some((l) => l.what === 'asked-aside' || l.what === 'led-down') ? 'a build asked it to make room' : turn ? 'its turn in a game' : move ? 'its move at a thing it holds a place at' : began ? 'an event began where it stands' : member.some((l) => l.what === 'waiting') ? 'a build it is in waits' : member.some((l) => l.what === 'part') ? 'a part it carries in a build' : member.length && member.every((l) => l.what === 'event-changed') ? 'an event it is coming to changed' : member.length ? 'an activity\'s end' : null;
}

/**
 * K52 (#6204): the owner's wishes for one Soul, `souls/<id>/wishes.json` (`{v: 1, n, wishes: [{n, words, at}]}`):
 * the owner's data, at most WISHES_MOST of at most WISH_BYTES each (wake/turn.mjs keeps those limits). Read: none
 * when there is no file or it cannot be read. Written whole: a temporary file, then a rename.
 */
export const WISHES_FILE = 'wishes.json';
export function readWishes(soulDir) {
  try {
    const w = JSON.parse(readFileSync(join(soulDir, WISHES_FILE), 'utf8'));
    return { n: Number.isSafeInteger(w?.n) ? w.n : 0, wishes: Array.isArray(w?.wishes) ? w.wishes.filter((x) => Number.isSafeInteger(x?.n) && typeof x.words === 'string') : [] };
  } catch { return { n: 0, wishes: [] }; }
}
export function writeWishes(soulDir, { n, wishes }) {
  mkdirSync(soulDir, { recursive: true, mode: 0o700 });
  try { JSON.parse(readFileSync(join(soulDir, WISHES_FILE), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw new Refused('wishes-unread', `nothing was changed. ${WISHES_FILE} of this Soul does not read, and is left as it is`); }
  const file = join(soulDir, WISHES_FILE), tmp = `${file}.${randomUUID()}.tmp`;
  writeFileSync(tmp, JSON.stringify({ v: 1, n, wishes }) + '\n', { mode: 0o600 });
  renameSync(tmp, file);
  return { n, wishes };
}

/** What the budget allows at `now`, from the settings and the rows. */
export function budgetOf(settings, rows, now) {
  const day = rows.filter((r) => r.charged && now - r.at < DAY_MS && r.at <= now), hour = day.filter((r) => now - r.at < HOUR_MS);
  const { hour: perHour, day: perDay } = settings.budget;
  const overHour = hour.length >= perHour, overDay = day.length >= perDay;
  // A budget of 0 holds every turn: it is free again an hour or a day on, and then held again.
  const nextAt = overHour || overDay ? Math.max(overHour ? (hour[hour.length - perHour]?.at ?? now) + HOUR_MS : now,
    overDay ? (day[day.length - perDay]?.at ?? now) + DAY_MS : now) : null;
  return { hour: perHour, day: perDay, spentLastHour: hour.length, spentLastDay: day.length,
    hourLeft: Math.max(0, perHour - hour.length), dayLeft: Math.max(0, perDay - day.length), over: overHour || overDay, nextAt };
}

/** K59: the home's Souls as its folders say (`souls/<id>`), with any named in `also`. */
export function homeSouls(home, also = []) {
  let dirs = [];
  try { dirs = readdirSync(join(home, 'souls'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { /* none yet */ }
  return [...new Set([...dirs.filter((id) => SOUL_ID.test(id)), ...also])].sort();
}

/** K59: each Soul's share of the day, `Map<id, {n, set}>`: the owner's, else an even split of what those leave. */
export function sharesOf(settings, souls) {
  const set = settings.shares ?? {}, list = [...new Set(souls)], unset = list.filter((s) => !(s in set));
  const left = Math.max(0, settings.budget.day - list.filter((s) => s in set).reduce((n, s) => n + set[s], 0));
  const even = unset.length ? Math.floor(left / unset.length) : 0;
  return new Map(list.map((s) => [s, s in set ? { n: set[s], set: true } : { n: even, set: false }]));
}

/** K59: charged turns in the last day for each Soul a row names, `Map<id, n>`. */
export function chargedToday(rows, now) {
  const out = new Map();
  for (const r of rows) {
    if (!r.charged || now - r.at >= DAY_MS || r.at > now) continue;
    for (const s of new Set(r.souls ?? [])) out.set(s, (out.get(s) ?? 0) + 1);
  }
  return out;
}

/**
 * K59: whether `soul`'s charged delivery gives way at `now`, from the settings, the rows, the home's Souls and the
 * Souls whose deliveries wait (`wanting`): null, or `{why: 'share'}` (at its share, and the turns left today are the
 * others' unspent shares) or `{why: 'fewer', to}` (turns are short, and those Souls wait with fewer charged today).
 * The budget itself holding the delivery is budgetOf's, not this.
 */
export function givesWay(soul, { settings, rows, souls, wanting = [] }, now) {
  const b = budgetOf(settings, rows, now);
  if (b.over) return null;
  const all = [...new Set([...souls, ...wanting, soul])], shares = sharesOf(settings, all), used = chargedToday(rows, now);
  const u = (s) => used.get(s) ?? 0, n = (s) => shares.get(s).n;
  const atShare = (s) => u(s) >= n(s) && b.dayLeft <= all.filter((o) => o !== s).reduce((k, o) => k + Math.max(0, n(o) - u(o)), 0);
  if (atShare(soul)) return { why: 'share' };
  // Fewer by share: turns today over the share (a share of 0 comes last), then the plain count.
  const key = (s) => (n(s) > 0 ? u(s) / n(s) : Infinity);
  const fewer = (s) => key(s) < key(soul) || (key(s) === key(soul) && u(s) < u(soul));
  const to = wanting.filter((s) => s !== soul && fewer(s) && !atShare(s));
  return to.length && Math.min(b.hourLeft, b.dayLeft) <= to.length ? { why: 'fewer', to } : null;
}

/** K59: the Souls whose charged delivery waits at `now`, from their marks. */
export function wantingOf(home, souls, now) {
  return souls.filter((s) => {
    try { const w = JSON.parse(readFileSync(join(home, 'souls', s, 'runtime', 'wanting.json'), 'utf8')); return Number.isFinite(w?.until) && w.until > now; }
    catch { return false; }
  });
}

/** A Soul's client's view of the home's budget, read from the files at most every half second. */
export class HomeTurns {
  constructor(home, soul) { this.home = home; this.soul = soul; this.read = null; this.wantUntil = 0; }
  now(now) {
    if (!this.read || now - this.read.at > CACHE_MS || now < this.read.at) {
      const rows = readTurns(this.home), souls = homeSouls(this.home, [this.soul, ...chargedToday(rows, now).keys()]);
      this.read = { at: now, settings: readAutomation(this.home), rows, souls, wanting: wantingOf(this.home, souls.filter((s) => s !== this.soul), now) };
    }
    return this.read;
  }
  paused(now = Date.now()) { return this.now(now).settings.paused; }
  /** Why it counts as paused when the owner's settings cannot be read, else undefined. */
  unread(now = Date.now()) { return this.now(now).settings.unread; }
  /** Whether this Soul's items would be part of a delivery already charged. */
  rides(delivery, now) { return Boolean(delivery) && ridesWith(this.now(now).rows, delivery, now); }
  /** What this Soul's client handed in `delivery` was not printed: its charge, if it had one, is given back. */
  giveBack(delivery, now) { recordTurn(this.home, { at: now, cause: 'not printed: handed again', souls: [this.soul], mode: 'live', charged: false, why: 'not printed', back: delivery }); this.read = null; }
  budget(now) { const { settings, rows } = this.now(now); return budgetOf(settings, rows, now); }
  /** K59: whether this Soul's charged delivery gives way to another's share now (null: it does not). */
  givesWay(now) { return givesWay(this.soul, this.now(now), now); }
  /** K59: this Soul's mark that its delivery waits, until `until` (0: it waits no more). Written only when it changes. */
  want(until) {
    if (until === this.wantUntil) return;
    this.wantUntil = until;
    try {
      const dir = join(this.home, 'souls', this.soul, 'runtime');
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const file = join(dir, 'wanting.json'), tmp = `${file}.${randomUUID()}.tmp`;
      writeFileSync(tmp, JSON.stringify({ until }) + '\n', { mode: 0o600 });
      renameSync(tmp, file);
    } catch { /* a mark that cannot be kept: this Soul is simply not preferred */ }
  }
  /** #6349: checked and charged as one step (chargeTurn): the row, or null when refused (the delivery waits). */
  charge(now, { cause, charged = true, why, delivery }) {
    const r = chargeTurn(this.home, { at: now, cause, souls: [this.soul], mode: 'live', charged, why, delivery }, { soul: this.soul });
    if (r && this.read) this.read.rows.push(r); else if (!r) this.read = null;
    return r;
  }
}
