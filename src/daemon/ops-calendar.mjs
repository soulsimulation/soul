// `whatson` and `calendar`: the world's calendar, read and put up (part of the resident daemon, daemon.mjs, moved
// here by #6098).

import { rowsOf } from '../brief/copy.mjs';
import { kindsHeld, kindsIn } from '../check/state.mjs';
import { quotedWords } from '../cli/command-names.mjs';
import { nearestIds } from '../check/offers.mjs';
import { leadOf } from '../together/join.mjs';
import { arrivingNow, joinsNow, metresNow, placesNow, rolesNow, startFacts } from './ops-together.mjs';
import { clockOf, worldNow } from '../clock/clock.mjs';
import { asked, emptyInvites, invitationWake, invitationWords, invitedTo, markOf, mayAsk, pruned, refusalWords, sayNo, sayYes, take, takeBack, told, wakeNow } from '../schedule/invites.mjs';
import { soulNamed } from './intents.mjs';
import { eventsChanged } from './event-changed.mjs';
import { newerActOf } from './stream-lines.mjs';
import { blankAt, CALENDAR_NOTE, calendarItems, calendarList, comingWords, calendarOf, calendarRow, heldBlank, nextOf, noticeBoards, START_WAKE_MS, startsWindow, startWakes, whatsOn, worldTimeOf } from '../schedule/world.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { kindsDir } from '../home/kinds-dir.mjs';

// The daemon's own names this file uses (daemon.mjs gives them once, before its first command): its constants and
// functions as they are.
let answer, calendarNow, closing, copy, copyAt, home, ME, nextQueue, note, quietly, NS, receipts, refresh, save, saveNext, seat, sendIntent, shownVersion, sleep, state, unattended, unmarked, wakers, wakes, saveWakes;
export function bind(d) {
  ({ answer, calendarNow, closing, copy, copyAt, home, ME, nextQueue, note, quietly, NS, receipts, refresh, save, saveNext, seat, sendIntent, shownVersion, sleep, state, unattended, unmarked, wakers, wakes, saveWakes } = d);
}

/**
 * #3703: the former `whatson` and `calendar`, from the calendar items the world publishes as things in the copy
 * (`../schedule/world.mjs`). Reading asks the world nothing but to bring the copy current; `interest`, `not-coming`
 * and `add` are the items' own forms (`show_interest`, `drop_interest`, `post`), sent through `act`.
 */
export async function calendar(req) {
  const kinds = kindsHeld(kindsDir(home, seat.world), copy), clock = clockOf(copy), cal = calendarOf(copy), nowMs = Date.now();
  const view = (rows) => ({ rows, me: ME, clock, cal, nowMs, invites: state.invites });
  if (req.op === 'whatson') {
    const hours = Number(req.hours ?? 3);
    if (!(hours > 0 && hours <= 168)) return { ok: false, code: 'whatson-usage', detail: 'whatson [--hours n]   (real hours, up to 168; default 3)' };
    return closing({ ok: true }, (rows) => {
      const t = worldTimeOf(cal, worldNow(clock));
      const out = whatsOn(calendarItems(copy, kinds), { ...view(rows), hours, led: ledThings(rows, kinds), joins: joinsNow(rows), places: placesNow(rows), roles: rolesNow(rows), metres: metresNow(rows) });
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
    if (does === 'not-coming' && invitedTo(state.invites, item)) return notComing(item, rows, { coming, served });
    if (does === 'interest' && invitedTo(state.invites, item)) { sayYes(state.invites, item); save(); }
    return answer({ op: 'act', acts: [`${does === 'interest' ? 'show_interest' : 'drop_interest'}:${item.id}`], ...served });
  }
  if (does === 'invite') return invite(req, items, view(rows));
  if (does !== 'add') return { ok: false, code: 'calendar-usage', detail: CALENDAR_USAGE };
  // a length lost on the way (null: an older command's `--in 20m`) is none, never 0: 0 begins at once
  const title = String(req.title ?? '').trim(), inMin = Number(req.in ?? NaN), forMin = Number(req.for_minutes);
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
  const quoted = (w) => quotedWords(String(w).replace(/\s+/g, ' '));
  // the same command for later: what is left of the minutes until its start, never before now
  const again = () => `calendar add ${quoted(title)} --place ${place} --in ${Math.max(0, Math.round(inMin - (Date.now() - nowMs) / 60_000))} --for ${forMin}${req.description ? ` ${quoted(req.description)}` : ''}`;
  const failed = (e) => note({ kind: 'calendar', what: 'failed', step: e?.step ?? 'put-up', detail: String(e?.message ?? e).slice(0, 200), title, again: again(),
    sequence: e?.sequence ?? first?.sequence ?? null, phase: e?.phase ?? 'refused', ...(e?.reason ? { reason: e.reason } : {}) });
  putUp({ take: first && { act: `${board.form}:${board.id}`, sequence: first.sequence }, body, words, start, end }).catch(failed);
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
  changesSeen(items, clock, now);
  if (!due.length) return;
  const told = (state.startsTold ??= {});
  for (const [k, at] of Object.entries(told)) if (now - at > 2 * START_WAKE_MS) delete told[k];
  const woken = { has: (k) => k in told, add: (k) => { told[k] = now; } }, rows = rowsOf(copy);
  const { wake } = startWakes(due, { all: items, rows, me: ME, clock, cal: calendarOf(copy), nowMs: now, woken, ...startFacts(rows) });
  for (const w of wake) {
    const n = { kind: 'event-start', what: 'started', ...w };
    if (w.arriving) quietly.add(n); // #9215: its join answers when it is there; this ends no `wait`
    note(n);
  }
  if (wake.length) save();
}

/** soulsimulation#10999: an event this Soul is coming to was changed by its poster: told once, with what it was. One line
 *  waits for one event, the newest; it goes when the event does, or this Soul's interest in it. One that is over is not told. */
function changesSeen(items, clock, nowMs) {
  const waiting = nextQueue.items.filter((i) => i.state === 'waiting' && i.line.what === 'event-changed').map((i) => i.line.event);
  const { changed, known, over } = eventsChanged(items, state.comingAs ?? {}, ME, (id) => waiting.includes(id));
  if (JSON.stringify(known) === JSON.stringify(state.comingAs ?? {})) return;
  state.comingAs = known;
  if (nextQueue.drop((l) => l.what === 'event-changed' && over(l.event))) saveNext();
  const rows = rowsOf(copy), cal = calendarOf(copy);
  for (const { item, was, words, time } of changed) {
    const view = { rows, me: ME, clock, cal, nowMs }, r = calendarRow(item, view), before = calendarRow({ ...item, ...was }, view);
    if (r.phase === 'over') continue;
    // no "in N minutes": the line may be read an hour from now, and `at` stays right
    note({ kind: 'event-changed', what: 'changed', item: item.id, ...(r.title ? { title: r.title } : {}), ...(words ? { was: was.words } : {}),
      ...(time ? { time: true, ...(r.at ? { at: r.at } : {}), ...(before.at ? { was_at: before.at } : {}), ...(r.forMinutes !== undefined ? { for_minutes: r.forMinutes } : {}) } : {}),
      ...(r.by ? { by: r.by } : {}) });
  }
  save();
}

/**
 * soulsimulation/soulsimulation#9132: `invite <soul> --to <event id>`: a whisper to that Soul naming an event this Soul
 * posted, sent once for a Soul and an event, within the limits of `mayAsk` (`../schedule/invites.mjs`). Kept as asked
 * unless the world refuses it.
 */
async function invite(req, items, view) {
  const no = (code, detail, more = {}) => closing({ ok: false, code, detail, ...more }, null, { now: true });
  const item = items.find((i) => i.id === req.this);
  if (!item) return no('calendar.not-an-item', `${req.this ?? '(none)'} is not a calendar item in this Soul's copy; calendar lists them`);
  if (item.links.poster?.[0] !== ME) return no('invite.not-your-event', 'only the Soul that posted an event invites to it');
  if (calendarRow(item, view).phase === 'over') return no('invite.over', 'that event is over');
  const to = soulNamed(req.soul, 'invite-names-a-soul', INVITE_USAGE);
  if (to.code) return no(to.code, to.detail);
  const guest = view.rows.get(to.id)?.soul ?? null;
  if (!guest) return no('invite-names-a-soul', `${nameSaid(to.name)} has no Soul in this copy; ${INVITE_USAGE}`);
  const now = Date.now(), invites = (state.invites ??= emptyInvites()), bar = mayAsk(invites, item, guest, { me: ME, now, name: to.name, unattended: unattended(), items });
  if (bar) {
    const again = bar.may_ask_at ? new Date(bar.may_ask_at).toISOString() : null;
    return no(bar.code, `${bar.detail}${again ? `. Next: ask again after ${again}, or leave it` : '. `calendar` names each answer'}`, again ? { may_ask_at: again } : {});
  }
  const { sequence } = sendIntent([`${NS}:whisper`], { target: to.id, words: invitationWords(item), basis: shownVersion() });
  state.invitesSent = Object.fromEntries([...Object.entries(state.invitesSent ?? {}), [sequence, asked(invites, item, guest, now)]].slice(-INVITES_WAIT));
  save();
  const end = await endWithin(sequence);
  if (end?.refused) return no(end.reason, `the world refused the invitation to ${nameSaid(to.name)}: nothing was sent`);
  return closing({ ok: true, invited: to.name, event: item.id, sequence, next: '`calendar` names each Soul you asked and its answer; nothing is owed you, and no second invitation is sent', ...(end ? {} : { note: `the world has not confirmed it yet: \`receipt ${sequence}\` says` }) }, null, { now: true });
}
/** The world's answer to an invitation's whisper, whenever it comes: one it refused (2) is taken back (`takeBack`). */
export function inviteAnswered(sequence, answer) {
  const sent = state.invitesSent?.[sequence];
  if (!sent || (answer !== 1 && answer !== 2)) return;
  delete state.invitesSent[sequence];
  if (answer === 2) takeBack(state.invites, sent);
  save();
}
const INVITE_USAGE = 'invite <name or body id> --to <event id>';

/** soulsimulation#9215: a coming wake's words as it fires, from the copy as it is then (`comingWords`). */
export function comingSaid(e) {
  const rows = rowsOf(copy);
  return comingWords(e, { joins: joinsNow(rows), arriving: arrivingNow(rows), metres: metresNow(rows) });
}

/** An act's ending within a few seconds, or null while the world has not said. */
async function endWithin(sequence, ms = 4000) {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(50)) { const e = endingOf(sequence); if (e) return e; }
  return null;
}

/** #9132: an invited Soul's `calendar not-coming`: the no goes to its host alone, with no reason, and is told once the world
 *  has taken it; until then the same command sends it again. */
async function notComing(item, rows, { coming, served }) {
  const dropped = coming ? await answer({ op: 'act', acts: [`drop_interest:${item.id}`], ...served }) : null;
  if (dropped && dropped.ok !== true) return dropped;
  const host = sayNo(state.invites, item, Date.now());
  save();
  const body = host && [...rows.values()].find((r) => r.soul === host), said = { ok: true, event: item.id, not_coming: true, ...(dropped ? { sequence: dropped.sequence } : {}) };
  if (!host) return closing({ ...said, told: true, note: 'its host was told already' }, null, { now: true });
  const end = body ? await endWithin(sendIntent([`${NS}:whisper`], { target: body.id, words: refusalWords(item), basis: shownVersion() }).sequence) : null;
  if (end && !end.refused) { told(state.invites, item); save(); return closing({ ...said, told: true, note: `${nameSaid(body.name)} is told that you are not coming, and nothing more` }, null, { now: true }); }
  return closing({ ...said, told: false, note: !body ? 'its host is not in the world now, so was not told' : end ? `the world refused the words to its host (${end.reason}), who was not told` : 'the world has not confirmed yet that its host was told',
    next: `send \`calendar not-coming ${item.id}\` again later; you are asked no more either way` }, null, { now: true });
}

/**
 * #9132: whispers that carry an invitation's mark, as they come (live, or kept for this Soul while its client was away).
 * They wait in the state until the copy is current, since only the copy says whose event it is; one that is no
 * invitation or answer goes on as the ordinary whisper it is. Returns whether `words` is marked, so taken here.
 */
export function heldInvitation(entry) {
  if (!markOf(entry.words)) return false;
  // the gateway's kept words name a body `<scope>.<n>`, the copy `<scope>-<n>`
  const from = String(entry.from ?? '').replace('.', '-'), waiting = (state.invitesWaiting ??= []);
  // one Soul's marked words never push out another's: past its few, they are the ordinary words they also are
  if (waiting.length >= INVITES_WAIT || waiting.filter((w) => w.from === from).length >= INVITES_WAIT_EACH) return false;
  waiting.push({ ...entry, from, seenAt: Date.now() });
  return true;
}
const INVITES_WAIT = 64, INVITES_WAIT_EACH = 4;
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
      const m = markOf(e.words);
      if (!items.some((i) => i.id === m.event && i.start === m.start) && now - e.seenAt < INVITE_LAG_MS) { state.invitesWaiting.push(e); continue; }
      const from = rows.get(e.from)?.soul ?? null, name = rows.get(e.from)?.name ?? 'a Soul';
      const got = from && take(state.invites, m, from, { items, me: ME, now, at: Math.min(e.kept?.saidAt ?? now, now), over: (i) => calendarRow(i, view).phase === 'over' });
      if (!got) { unmarked(e); continue; }
      if (got.what === 'not-coming') { if (!got.again) note({ kind: 'calendar', what: 'not-coming', item: got.item.id, who: name }); continue; }
      if (!got.wake) continue; // `stale` too
      woke = true;
      const w = invitationWake(got.item, now);
      wakes.queue = wakes.queue.filter((q) => q.rule !== w.rule); // one of an event this notice had before
      wakes.merge([w]);
    }
    saveWakes();
    if (woke) for (const w of wakers.splice(0)) w();
  } finally { reading = false; }
}

/** #9132: a waiting wake as it is handed now, or null to let it go (`wakeNow`); as it is while there is no current copy to read. */
export function freshWake(w) {
  const rows = w.invite && copyAt() !== null ? rowsOf(copy) : null;
  if (!rows?.size) return w;
  const view = { rows, me: ME, clock: clockOf(copy), cal: calendarOf(copy), nowMs: Date.now() };
  return wakeNow(w, state.invites, { items: calendarNow(), me: ME, row: (i) => calendarRow(i, view) });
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
 * most CALENDAR_STEP_MS; the outcome is a `calendar` event. A board that another Soul's act has just then
 * (`thing-reserved`: two post in the same moment) is asked again, as `join` asks a thing again, for BOARD_FREE_MS at
 * most and only while this Soul sent no newer act of its own: two notices are no conflict, so both come up. A notice
 * that does not come up is a line with a command (`lineOf`), so `next` hands it (soulsimulation/soulsimulation#9535).
 */
const CALENDAR_STEP_MS = 180_000, BOARD_AGAIN_MS = 1000, BOARD_FREE_MS = 60_000;
async function putUp({ take, body, words, start, end }) {
  const kinds = kindsIn(kindsDir(home, seat.world));
  const step = async (name, sequence, done) => {
    let ended = null; // when its receipt came: its effect then has a few seconds to reach the copy
    for (const until = Date.now() + CALENDAR_STEP_MS; Date.now() < until;) {
      await Promise.race([refresh(), sleep(2000)]);
      const items = calendarItems(copy, kinds), rows = rowsOf(copy), got = done(items, rows);
      const e = sequence === null ? null : endingOf(sequence);
      // Its effect is in the copy, and its act has ended (the body's next act would be refused `form-running`).
      if (got && (sequence === null || e?.done)) return got;
      if (e?.refused) throw Object.assign(new Error(`${name}: ${e.reason}`), { step: name, sequence, phase: 'refused', reason: e.reason });
      if (e?.done) ended ??= Date.now();
      if (ended !== null && Date.now() - ended > 8000) throw Object.assign(new Error(`${name}: ended ${e.reason ?? 'without its effect'}`), { step: name, sequence, phase: 'resolved' });
      await sleep(250);
    }
    throw Object.assign(new Error(`${name}: not done within ${CALENDAR_STEP_MS / 1000} s`), { step: name, sequence, phase: 'accepted' });
  };
  const me = body ?? [...rowsOf(copy).values()].find((r) => r.soul === ME)?.id;
  const taken = async () => {
    for (const until = Date.now() + BOARD_FREE_MS; ;) {
      try { return await step('take', take?.sequence ?? null, (items, rows) => heldBlank(items, rows, me)); } catch (e) {
        if (e.reason !== 'thing-reserved' || Date.now() > until || newerActOf(receipts.values(), take.sequence)) throw e;
      }
      await sleep(BOARD_AGAIN_MS);
      const next = await answer({ op: 'act', acts: [take.act] });
      if (next.ok !== true && next.code !== 'thing-reserved') throw Object.assign(new Error(`take: ${next.code ?? 'refused'}`), { step: 'take' });
      take = { ...take, sequence: next.sequence ?? take.sequence };
    }
  };
  const blank = await taken();
  const posting = await answer({ op: 'act', acts: [`post:${blank.id}`, `words=${words}`, `start=${start}`, `end=${end}`] });
  if (posting.ok !== true) throw Object.assign(new Error(`post: ${posting.code ?? 'refused'}`), { step: 'post' });
  await step('post', posting.sequence, (items) => items.find((i) => i.id === blank.id && i.links.poster?.includes(ME)));
  const down = await answer({ op: 'set-down', this: blank.id, word: 'here' });
  if (down.ok !== true) throw Object.assign(new Error(`set-down: ${down.code ?? 'refused'}`), { step: 'set-down' });
  await step('set-down', down.sequence, (items, rows) => !heldBlank(items, rows, me) && !(() => { for (let r = rows.get(rows.get(blank.id)?.parent); r; r = rows.get(r.parent)) if (r.id === me) return true; return false; })());
  note({ kind: 'calendar', what: 'posted', item: blank.id });
}
const CALENDAR_USAGE = 'calendar | calendar add "<title>" --place <placeId> --in <minutes> --for <minutes> ["description"] | calendar interest|not-coming <id>';
