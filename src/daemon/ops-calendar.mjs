// `whatson` and `calendar`: the world's calendar, read and put up (part of the resident daemon, daemon.mjs, moved
// here by #6098).

import { join } from 'node:path';
import { rowsOf } from '../brief/copy.mjs';
import { kindsHeld, kindsIn } from '../check/state.mjs';
import { nearestIds } from '../check/offers.mjs';
import { leadOf } from '../together/join.mjs';
import { joinsNow, placesNow, rolesNow, startFacts } from './ops-together.mjs';
import { clockOf, worldNow } from '../clock/clock.mjs';
import { emptyInvites, invitationWake, invitationWords, markOf, pruned, refusalWords, sayNo, sayYes, take } from '../schedule/invites.mjs';
import { soulNamed } from './intents.mjs';
import { blankAt, CALENDAR_NOTE, calendarItems, calendarList, calendarOf, calendarRow, heldBlank, nextOf, noticeBoards, START_WAKE_MS, startsWindow, startWakes, whatsOn, worldTimeOf } from '../schedule/world.mjs';

// The daemon's own names this file uses (daemon.mjs gives them once, before its first command): its constants and
// functions as they are.
let answer, calendarNow, closing, copy, copyAt, home, ME, note, NS, receipts, refresh, save, sendIntent, shownVersion, sleep, state, unmarked, wakers, wakes, saveWakes;
export function bind(d) {
  ({ answer, calendarNow, closing, copy, copyAt, home, ME, note, NS, receipts, refresh, save, sendIntent, shownVersion, sleep, state, unmarked, wakers, wakes, saveWakes } = d);
}

/**
 * #3703: today's `whatson` and `calendar`, from the calendar items the world publishes as things in the copy
 * (`../schedule/world.mjs`). Reading asks the world nothing but to bring the copy current; `interest`, `not-coming`
 * and `add` are the items' own forms (`show_interest`, `drop_interest`, `post`), sent through `act`.
 */
export async function calendar(req) {
  const kinds = kindsHeld(join(home, 'kinds'), copy), clock = clockOf(copy), cal = calendarOf(copy), nowMs = Date.now();
  const view = (rows) => ({ rows, me: ME, clock, cal, nowMs, invites: state.invites });
  if (req.op === 'whatson') {
    const hours = Number(req.hours ?? 3);
    if (!(hours > 0 && hours <= 168)) return { ok: false, code: 'whatson-usage', detail: 'whatson [--hours n]   (real hours, up to 168; default 3)' };
    return closing({ ok: true }, (rows) => {
      const t = worldTimeOf(cal, worldNow(clock));
      const out = whatsOn(calendarItems(copy, kinds), { ...view(rows), hours, led: ledThings(rows, kinds), joins: joinsNow(rows), places: placesNow(rows), roles: rolesNow(rows) });
      return { ...(t ? { worldTime: t } : {}), ...out, calendarNote: CALENDAR_NOTE, next: nextOf(out) };
    });
  }
  const does = req.do ?? 'list';
  if (does === 'list') return closing({ ok: true }, (rows) => ({ ...calendarList(calendarItems(copy, kinds), view(rows)), calendarNote: CALENDAR_NOTE }));
  const items = calendarItems(copy, kinds), rows = rowsOf(copy);
  if (does === 'interest' || does === 'not-coming') {
    const item = items.find((i) => i.id === req.this);
    if (!item) return closing({ ok: false, code: 'calendar.not-an-item', detail: `${req.this ?? '(none)'} is not a calendar item in this Soul's copy; calendar lists them` }, null, { now: true });
    const served = req.for !== undefined ? { for: req.for } : {}, coming = item.links.interested?.includes(ME);
    // #9132: an invited Soul's no is a whisper to its host alone; an interest shown before is dropped as well
    if (does === 'not-coming' && state.invites?.got?.[item.id]) return notComing(item, rows, { coming, served });
    if (does === 'interest' && state.invites?.got?.[item.id]) { sayYes(state.invites, item.id); save(); }
    return answer({ op: 'act', acts: [`${does === 'interest' ? 'show_interest' : 'drop_interest'}:${item.id}`], ...served });
  }
  if (does === 'invite') return invite(req, items, view(rows));
  if (does !== 'add') return { ok: false, code: 'calendar-usage', detail: CALENDAR_USAGE };
  const title = String(req.title ?? '').trim(), inMin = Number(req.in), forMin = Number(req.for_minutes);
  if (!title || !req.place || !Number.isFinite(inMin) || inMin < 0 || !(forMin > 0)) return { ok: false, code: 'calendar-usage', detail: CALENDAR_USAGE };
  if (!rows.has(String(req.place))) return closing({ ok: false, code: 'calendar.unknown-place', detail: `${req.place} is not an id this Soul's copy holds; find gives place ids`, did_you_mean: nearestIds(rows.values(), req.place) }, null, { now: true });
  if (!clock) return closing({ ok: false, code: 'calendar.no-clock', detail: 'the world has published no clock in this copy yet' }, null, { now: true });
  const place = String(req.place), at = rows.get(place).name;
  const words = `${title}${place && !noticeBoards(rows, kinds, place).some((b) => b.id === place) ? ` (at ${at})` : ''}${req.description ? ` — ${req.description}` : ''}`;
  const start = worldNow(clock, (nowMs + inMin * 60_000) * 1000), end = worldNow(clock, (nowMs + (inMin + forMin) * 60_000) * 1000);
  const served = req.for !== undefined ? { for: req.for } : {};
  // A blank notice already at that place is posted where it is.
  const blank = blankAt(items, rows, place);
  if (blank) return { ...(await answer({ op: 'act', acts: [`post:${blank.id}`, `words=${words}`, `start=${start}`, `end=${end}`], ...served })), item: blank.id };
  // Else one is taken from a notice board (at that place first), written, and put up there: three acts, sent one after
  // another as each one's effect reaches the copy. The answer returns once the first is sent; how it ends arrives in
  // `wait` as a `calendar` event.
  const body = [...rows.values()].find((r) => r.soul === ME)?.id ?? null;
  const held = body ? heldBlank(items, rows, body) : null;
  const board = noticeBoards(rows, kinds, place)[0];
  if (!held && !board) return closing({ ok: false, code: 'calendar.no-board', detail: 'no notice board in this Soul\'s copy: nowhere to take a blank notice from' }, null, { now: true });
  const first = held ? null : await answer({ op: 'act', acts: [`${board.form}:${board.id}`], ...served });
  if (first && first.ok !== true) return first;
  putUp({ first: first?.sequence ?? null, body, words, start, end }).catch((e) => note({ kind: 'calendar', what: 'failed', step: 'put-up', detail: String(e?.message ?? e).slice(0, 200) }));
  return { ok: true, sent: first ? `${board.form}:${board.id}` : null, ...(first ? { sequence: first.sequence } : {}), board: board?.id ?? null, then: 'the notice is written and put up as each step lands; wait reports a calendar event (posted, or failed and why)' };
}

/**
 * #8450: an event's start wakes this Soul with its place's join when it stands there (`startWakes`): a `started`
 * event, which `next` and `stream` hand as a member line with its join. One that said it will come is woken by its
 * schedule entry instead (`comingWakes`, through the wake budget). The beat calls this each second; it reads again
 * only when the copy changed (at most every STARTS_READ_MS) or the next start came, and past the clock only for an
 * item begun within START_WAKE_MS: the calendar items are the per-version read (`calendarNow`), and the joins, roles
 * and the body's place are built only for an item at the place it stands. The starts told are kept in the daemon's
 * state, so a restart tells none twice.
 */
const STARTS_READ_MS = 5_000;
const starts = { version: null, readAt: 0, nextAt: null };
export function startsSeen(now = Date.now()) {
  const version = copyAt();
  if (!(starts.nextAt !== null && now >= starts.nextAt) && (version === starts.version || now - starts.readAt < STARTS_READ_MS)) return;
  Object.assign(starts, { version, readAt: now });
  const clock = clockOf(copy);
  if (!clock) { starts.nextAt = null; return; }
  const items = calendarNow(), { due, nextAt } = startsWindow(items, { clock, nowMs: now });
  starts.nextAt = nextAt;
  if (!due.length) return;
  const told = (state.startsTold ??= {});
  for (const [k, at] of Object.entries(told)) if (now - at > 2 * START_WAKE_MS) delete told[k];
  const woken = { has: (k) => k in told, add: (k) => { told[k] = now; } }, rows = rowsOf(copy);
  const { wake } = startWakes(due, { all: items, rows, me: ME, clock, cal: calendarOf(copy), nowMs: now, woken, ...startFacts(rows) });
  for (const w of wake) note({ kind: 'event-start', what: 'started', ...w });
  if (wake.length) save();
}

/**
 * soulsimulation/soulsimulation#9132: `invite <soul> --to <event id>`: a whisper to that Soul naming an event this Soul
 * posted, sent once for a Soul and an event (`../schedule/invites.mjs`). Kept as asked unless the world refuses it.
 */
async function invite(req, items, view) {
  const no = (code, detail) => closing({ ok: false, code, detail }, null, { now: true });
  const item = items.find((i) => i.id === req.this);
  if (!item) return no('calendar.not-an-item', `${req.this ?? '(none)'} is not a calendar item in this Soul's copy; calendar lists them`);
  if (item.links.poster?.[0] !== ME) return no('invite.not-your-event', 'only the Soul that posted an event invites to it');
  if (calendarRow(item, view).phase === 'over') return no('invite.over', 'that event is over');
  const to = soulNamed(req.soul, 'invite-names-a-soul', INVITE_USAGE);
  if (to.code) return no(to.code, to.detail);
  const guest = view.rows.get(to.id)?.soul ?? null;
  if (!guest) return no('invite-names-a-soul', `${to.name} has no Soul in this copy; ${INVITE_USAGE}`);
  if (item.links.interested?.includes(guest)) return no('invite.already-coming', `${to.name} has said they are coming`);
  const all = (state.invites ??= emptyInvites()), sent = (all.sent[item.id] ??= {});
  if (sent[guest]) return no('invite.already-asked', `${to.name} was asked already${sent[guest].no !== undefined ? ' and said no' : ' and has not answered'}: one invitation each`);
  sent[guest] = { at: Date.now() };
  save();
  const { sequence } = sendIntent([`${NS}:whisper`], { target: to.id, words: invitationWords(item.id, item.words), basis: shownVersion() });
  const end = await endWithin(sequence);
  if (end?.refused) { delete sent[guest]; save(); return no(end.reason, `the world refused the invitation to ${to.name}: nothing was sent`); }
  return closing({ ok: true, invited: to.name, event: item.id, sequence, next: '`calendar` names each Soul you asked and its answer; nothing is owed you, and no second invitation is sent' }, null, { now: true });
}
const INVITE_USAGE = 'invite <name or body id> --to <event id>';

/** An act's ending within a few seconds, or null while the world has not said. */
async function endWithin(sequence, ms = 4000) {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(50)) { const e = endingOf(sequence); if (e) return e; }
  return null;
}

/** #9132: an invited Soul's `calendar not-coming`: the no goes to its host alone, once, with no reason. */
async function notComing(item, rows, { coming, served }) {
  const dropped = coming ? await answer({ op: 'act', acts: [`drop_interest:${item.id}`], ...served }) : null;
  if (dropped && dropped.ok !== true) return dropped;
  const host = sayNo(state.invites, item.id, Date.now());
  save();
  const body = host && [...rows.values()].find((r) => r.soul === host);
  if (body) sendIntent([`${NS}:whisper`], { target: body.id, words: refusalWords(item.id), basis: shownVersion() });
  return closing({ ok: true, event: item.id, not_coming: true, ...(dropped ? { sequence: dropped.sequence } : {}),
    told: body ? `${body.name}, that you are not coming and nothing more` : host ? 'nobody: its host is not in the world now' : 'nobody again: its host was told already' }, null, { now: true });
}

/**
 * #9132: whispers that carry an invitation's mark, as they come (live, or kept for this Soul while its client was away).
 * They wait in the state until the copy is current, since only the copy says whose event it is; one that is no
 * invitation or answer goes on as the ordinary whisper it is. Returns whether `words` is marked, so taken here.
 */
export function heldInvitation(entry) {
  if (!markOf(entry.words)) return false;
  // the gateway's kept words name a body `<scope>.<n>`, the copy `<scope>-<n>`
  (state.invitesWaiting ??= []).push({ ...entry, from: String(entry.from ?? '').replace('.', '-'), seenAt: Date.now() });
  if (state.invitesWaiting.length > INVITES_WAIT) state.invitesWaiting.shift();
  return true;
}
const INVITES_WAIT = 64;
/** How long an invitation to an event this Soul's copy does not hold yet (posted just now) waits for it, ms. */
const INVITE_LAG_MS = 10_000;
let reading = false;
export async function invitesSeen() {
  if (reading || !state.invitesWaiting?.length) return;
  reading = true;
  try {
    if (!await refresh()) return; // read again at the next beat
    const rows = rowsOf(copy), items = calendarNow(), now = Date.now(), waiting = state.invitesWaiting.splice(0);
    const view = { rows, me: ME, clock: clockOf(copy), cal: calendarOf(copy), nowMs: now };
    state.invites = pruned(state.invites ?? emptyInvites(), items.length ? items : null, now);
    let woke = false;
    for (const e of waiting) {
      if (!items.some((i) => i.id === markOf(e.words).event) && now - e.seenAt < INVITE_LAG_MS) { state.invitesWaiting.push(e); continue; }
      const from = rows.get(e.from)?.soul ?? null, name = rows.get(e.from)?.name ?? 'a Soul';
      const got = from && take(state.invites, markOf(e.words), from, { items, me: ME, now, over: (i) => calendarRow(i, view).phase === 'over' });
      if (!got) { unmarked(e); continue; }
      if (got.what === 'not-coming') { if (!got.again) note({ kind: 'calendar', what: 'not-coming', item: got.item.id, who: name }); continue; }
      if (!got.wake) continue;
      woke = true;
      wakes.merge([{ rule: `invited:${got.item.id}`, why: invitationWake(calendarRow(got.item, view), name), at: now, count: 1, priority: 'people', untrusted: true }]);
    }
    saveWakes();
    if (woke) for (const w of wakers.splice(0)) w();
  } finally { reading = false; }
}

/** souls#6483: the things in the copy whose lead role is held (`leadOf`): an activity under way there, anywhere in
 *  the world (the copy has every role link), by id. */
function ledThings(rows, kinds) {
  const out = new Set();
  for (const r of rows.values()) {
    if (!r.linked) continue;
    const entry = kinds[r.entry ?? r.kind];
    if (entry?.roles && leadOf(r, entry)?.held.length) out.add(r.id);
  }
  return out;
}

/** An act's ending as its receipt shows it: refused (with the reason), ended (a receipt), or null while it goes on. */
function endingOf(sequence) {
  const a = receipts.get(sequence)?.answers ?? [];
  const refused = a.find((x) => x.answer === 'refused');
  if (refused) return { refused: true, reason: refused.reason ?? 'refused' };
  const done = a.find((x) => x.answer === 'receipt');
  return done ? { done: true, reason: done.reason ?? null } : null;
}

/**
 * #3703: the rest of `calendar add` from a notice board: once the blank notice is in this Soul's hand, it is written
 * (`post`) and set down where the Soul stands. Each step waits for its effect in the copy, or its act's refusal, at
 * most CALENDAR_STEP_MS; the outcome is a `calendar` event.
 */
const CALENDAR_STEP_MS = 180_000;
async function putUp({ first, body, words, start, end }) {
  const kinds = kindsIn(join(home, 'kinds'));
  const step = async (name, sequence, done) => {
    let ended = null; // when its receipt came: its effect then has a few seconds to reach the copy
    for (const until = Date.now() + CALENDAR_STEP_MS; Date.now() < until;) {
      await Promise.race([refresh(), sleep(2000)]);
      const items = calendarItems(copy, kinds), rows = rowsOf(copy), got = done(items, rows);
      const e = sequence === null ? null : endingOf(sequence);
      // Its effect is in the copy, and its act has ended (the body's next act would be refused `form-running`).
      if (got && (sequence === null || e?.done)) return got;
      if (e?.refused) throw Object.assign(new Error(`${name}: ${e.reason}`), { step: name });
      if (e?.done) ended ??= Date.now();
      if (ended !== null && Date.now() - ended > 8000) throw Object.assign(new Error(`${name}: ended ${e.reason ?? 'without its effect'}`), { step: name });
      await sleep(250);
    }
    throw Object.assign(new Error(`${name}: not done within ${CALENDAR_STEP_MS / 1000} s`), { step: name });
  };
  try {
    const me = body ?? [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id;
    const blank = await step('take', first, (items, rows) => heldBlank(items, rows, me));
    const posting = await answer({ op: 'act', acts: [`post:${blank.id}`, `words=${words}`, `start=${start}`, `end=${end}`] });
    if (posting.ok !== true) throw Object.assign(new Error(`post: ${posting.code ?? 'refused'}`), { step: 'post' });
    await step('post', posting.sequence, (items) => items.find((i) => i.id === blank.id && i.links.poster?.includes(ME)));
    const down = await answer({ op: 'set-down', this: blank.id, word: 'here' });
    if (down.ok !== true) throw Object.assign(new Error(`set-down: ${down.code ?? 'refused'}`), { step: 'set-down' });
    await step('set-down', down.sequence, (items, rows) => !heldBlank(items, rows, me) && !(() => { for (let r = rows.get(rows.get(blank.id)?.parent); r; r = rows.get(r.parent)) if (r.id === me) return true; return false; })());
    note({ kind: 'calendar', what: 'posted', item: blank.id });
  } catch (e) {
    note({ kind: 'calendar', what: 'failed', step: e.step ?? 'put-up', detail: String(e.message ?? e).slice(0, 200) });
  }
}
const CALENDAR_USAGE = 'calendar | calendar add "<title>" --place <placeId> --in <minutes> --for <minutes> ["description"] | calendar interest|not-coming <id>';
