// Invitations to a calendar event (soulsimulation/soulsimulation#9132): who was asked, and what each said, kept by the two
// clients alone. The world has no invitation: `invite` is a whisper, which the world writes for its one listener and
// never on the public stream, ending in a mark with the event's id and its start. Coming is the event's own `interested`
// link, which everyone sees; "no" is a whisper back, with no reason, which only the host is told.
//
// A line is an invitation only when the event's poster says it; from anyone else it is an ordinary whisper.
//
// Which event it is: its id, its poster and its start together (`sameEvent`). A notice taken down keeps its id and is
// posted on again, by anybody, and an event moved in time is asked to anew: with either changed, what was asked and
// answered before is another event's.
//
// What keeps an invitation from being a way to pester:
// - a host asks a Soul once to an event, at most once a day, and not within a day of that Soul's no (`mayAsk`, refused
//   on the host's side, so it is never told that one went which wakes nobody);
// - with nobody attending (an away turn, or Away on and no owner's session) it asks at most UNATTENDED_HOUR an hour and UNATTENDED_DAY a day, whoever they are;
// - the guest's own client keeps the same day's limits, whatever the host's sends (`take`).
// The wakes go through the home's turn budget.
//
// Each function here is plain: it reads the state it is given (`{sent, got, hosts, guests, asked}`) and the calendar's items.

import { isPosted } from './world.mjs';
import { quoted } from '../soul/quoted.mjs';
import { nameSaid } from '../soul/clean.mjs';

const ID = '[0-9a-f]{32}-\\d+';
const MARK = new RegExp(`\\[souls:(invited|not-coming) (${ID}) (\\d+)\\]\\s*$`);
/** One host's invitations wake a guest at most once in this time, and not at all within it of that guest's "no". */
export const HOST_WAKE_MS = 86_400_000;
/** The host's side of the same day: a little longer, so the two clients' clocks never disagree over one that was sent. */
const HOST_ASK_MS = HOST_WAKE_MS + 300_000;
/** What an away turn may ask, for one Soul: the wake budget's own hour and day. */
export const UNATTENDED_HOUR = 4, UNATTENDED_DAY = 24;
/** The most events kept on each side; the oldest go first. */
const KEPT = 200;

/** `sent`: event → `{start, to: {soul: {at, no?}}}`; `got`: event → `{from, start, at, no?, told?}` (`told`: the world took
 *  the no); `hosts`: soul → `{woke?, no?}`; `guests`: soul → `{at, event, start, no?}` (the last it was asked to); `asked`: when each invitation of a day went. */
export const emptyInvites = () => ({ sent: {}, got: {}, hosts: {}, guests: {}, asked: [] });

/** The whisper that asks a Soul to an event, and the one that says no: words a person can read, and the mark. */
export const invitationWords = (item) => `Will you come to ${item.words ? quoted(String(item.words).slice(0, 300)) : 'an event of mine'}? It is on the calendar. [souls:invited ${item.id} ${item.start}]`;
export const refusalWords = (item) => `I am not coming. [souls:not-coming ${item.id} ${item.start}]`;

/** What a whisper marks: `{what: 'invited' | 'not-coming', event, start}`, or null for an ordinary one. */
export function markOf(words) {
  const m = MARK.exec(String(words ?? ''));
  return m ? { what: m[1], event: m[2], start: Number(m[3]) } : null;
}

const posterOf = (item) => (item && isPosted(item) ? item.links.poster?.[0] ?? null : null);

/** The guest's record of `item`, or null: none, or one of another event that had this notice. */
export const invitedTo = (state, item) => { const g = state?.got?.[item?.id]; return g && g.start === item.start && g.from === posterOf(item) ? g : null; };
/** The host's record of whom it asked to `item`, or null, as `invitedTo`. */
const askedTo = (state, item, me) => { const s = state?.sent?.[item?.id]; return s && s.start === item.start && posterOf(item) === me ? s.to : null; };

/**
 * A marked whisper from the Soul `from`, said at `at`, read against the calendar's `items`: what it changed in `state`,
 * or null when it is no invitation or answer of an event of theirs (an ordinary whisper then). `over(item)`: it has ended.
 * → `{what: 'invited', item, wake}` (`wake`: this one may wake the guest), `{what: 'not-coming', item, again}`, or
 * `{what: 'stale'}`: of an event that was on this notice before, or at another time; nobody is told of it.
 */
export function take(state, mark, from, { items, me, now, at = now, over = () => false }) {
  const item = items.find((i) => i.id === mark.event), poster = posterOf(item);
  if (!poster) return null;
  if (mark.what === 'not-coming') {
    if (poster !== me) return null;
    const asked = askedTo(state, item, me)?.[from];
    if (mark.start !== item.start) return { what: 'stale' };
    if (!asked) return null;
    const again = asked.no !== undefined; // the same words come twice when the gateway kept them as well
    asked.no ??= now;
    state.guests[from] = { ...state.guests[from], no: Math.max(now, state.guests[from]?.no ?? 0) };
    return { what: 'not-coming', item, again };
  }
  if (poster !== from || from === me) return null;
  if (mark.start !== item.start) return { what: 'stale' };
  if (invitedTo(state, item)) return { what: 'invited', item, wake: false }; // asked before: one wake for an event, ever
  // by when it was said, not read: one kept for an away Soul does not put off the host's next, which its client lets go
  const host = state.hosts[from] ?? {}, within = (t) => t !== undefined && at - t < HOST_WAKE_MS;
  const wake = !over(item) && !item.links.interested?.includes(me) && !within(host.woke) && !within(host.no);
  state.got[item.id] = { from, start: item.start, at: now };
  if (wake) state.hosts[from] = { ...host, woke: at };
  return { what: 'invited', item, wake };
}

/** Whether this Soul may ask `guest` to `item` now: null, or `{code, detail, may_ask_at?}` (ms). `unattended`: nobody attends.
 *  `items`: the calendar's, for whether the event it was asked to earlier today still stands. */
export function mayAsk(state, item, guest, { me, now, name, unattended = false, items = null }) {
  if (item.links.interested?.includes(guest)) return { code: 'invite.already-coming', detail: `${nameSaid(name)} has said they are coming` };
  const before = askedTo(state, item, me)?.[guest], g = state.guests[guest] ?? {};
  if (before) return { code: 'invite.already-asked', detail: `${nameSaid(name)} was asked already and ${before.no !== undefined ? 'said no' : 'has not answered'}: one invitation each for an event` };
  if (now - (g.no ?? -Infinity) < HOST_ASK_MS) return { code: 'invite.said-no', detail: `${nameSaid(name)} said no to an event of yours within the last day`, may_ask_at: g.no + HOST_ASK_MS };
  if (now - (g.at ?? -Infinity) < HOST_ASK_MS) {
    // taken down since, or moved: the guest may still expect it as it was
    const stands = items?.find((i) => i.id === g.event && posterOf(i) === me), gone = items && stands?.start !== g.start;
    return { code: 'invite.asked-today', detail: `you asked ${nameSaid(name)} to another event within the last day: one invitation a day to one Soul${gone ? `. That event is no longer as you asked: an ordinary whisper to ${nameSaid(name)} ${stands ? 'with the new time' : 'to tell them so'} is open to you` : ''}`, may_ask_at: g.at + HOST_ASK_MS };
  }
  if (!unattended) return null;
  const free = (ms, most) => { const t = state.asked.filter((a) => now - a < ms); return t.length < most ? null : t[t.length - most] + ms; };
  const at = Math.max(free(3_600_000, UNATTENDED_HOUR) ?? 0, free(86_400_000, UNATTENDED_DAY) ?? 0);
  return at ? { code: 'invite.away-limit', detail: `with your owner away, at most ${UNATTENDED_HOUR} invitations an hour and ${UNATTENDED_DAY} a day`, may_ask_at: at } : null;
}

/** An invitation to `item` for `guest` is sent now; → what `takeBack` needs, should the world refuse it, plain JSON. */
export function asked(state, item, guest, now) {
  const was = state.guests[guest] ?? null;
  if (state.sent[item.id]?.start !== item.start) { delete state.sent[item.id]; state.sent[item.id] = { start: item.start, to: {} }; }
  state.sent[item.id].to[guest] = { at: now };
  state.guests[guest] = { ...was, at: now, event: item.id, start: item.start };
  state.asked = [...state.asked.filter((a) => now - a < 86_400_000), now];
  return { event: item.id, start: item.start, guest, at: now, was };
}

/** The world refused an invitation (`asked`'s answer), then or later: nothing was sent, so it counts for nothing. `state`
 *  as it stands now: a read of other whispers since has made it anew (`pruned`). */
export function takeBack(state, { event, start, guest, at, was }) {
  const to = state.sent[event]?.start === start ? state.sent[event].to : null;
  if (to?.[guest]?.at === at) delete to[guest];
  if (state.guests[guest]?.at === at) { if (was) state.guests[guest] = was; else delete state.guests[guest]; }
  const k = state.asked.lastIndexOf(at);
  if (k >= 0) state.asked.splice(k, 1);
}

/** This Soul said no to an event it was asked to: kept, so its host wakes it no more for a day.
 *  → the host to tell, or null when it was not asked or the world has taken its no already (`told`). */
export function sayNo(state, item, now) {
  const got = invitedTo(state, item);
  if (!got || got.told) return null;
  got.no ??= now;
  state.hosts[got.from] = { ...state.hosts[got.from], no: got.no };
  return got.from;
}
/** The world took the whisper that says so: said once. */
export function told(state, item) { const got = invitedTo(state, item); if (got?.no !== undefined) got.told = true; }

/** A yes after a no: a later no is told again. */
export function sayYes(state, item) { const got = invitedTo(state, item); if (got) { delete got.no; delete got.told; } }

/**
 * An event's row's own words of its invitations: for its host, `guests` (each asked, by name, with `answer`: `coming`,
 * `declined` or `not answered`); for a guest, `invited` (`true`) with the two answers' commands until it has said one
 * (a no its host has not been told yet can be sent again: `tellHost`).
 */
export function invitedRow(state, item, { me, nameOf }) {
  const coming = (soul) => item.links.interested?.includes(soul);
  const sent = Object.entries(askedTo(state, item, me) ?? {}), got = invitedTo(state, item), [, no] = answersTo(item.id);
  return {
    ...(sent.length ? { guests: sent.map(([soul, g]) => ({ name: nameOf(soul), answer: coming(soul) ? 'coming' : g.no !== undefined ? 'declined' : 'not answered' })) } : {}),
    ...(got ? { invited: true, ...(coming(me) ? {} : got.no !== undefined ? { youSaidNo: true, ...(got.told ? {} : { tellHost: no }) } : { answers: answersTo(item.id) }) } : {}),
  };
}
export const answersTo = (id) => [`calendar interest ${id}`, `calendar not-coming ${id}`];

/** Another Soul's words as one short line of data: no control or line-break characters, cut to `most` characters. */
export const oneLine = (words, most) => {
  const t = [...String(words ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()];
  return t.length > most ? `${t.slice(0, most - 1).join('')}…` : t.join('');
};
/** The wake of an invitation, as it waits: whose event and when, none of another Soul's words. */
export const invitationWake = (item, now) => ({ rule: `invited:${item.id}`, why: 'an invitation to an event', invite: { event: item.id, poster: posterOf(item), start: item.start }, at: now, count: 1, priority: 'people', untrusted: true, try: '`calendar` shows it, with its two answers' });
/**
 * A waiting wake `w` as it is handed: an invitation's with its event as it stands now (`invitation`: the host's name, title,
 * place and time, each its own field) and the two answers as its `try`; null when there is nothing left to answer (the
 * event gone, over or another's by now, or this Soul's answer given). Any other wake, as it is. `row(item)`: its `calendarRow`.
 */
export function wakeNow(w, state, { items, me, row }) {
  if (!w.invite) return w;
  const item = items.find((i) => i.id === w.invite.event), got = item && item.start === w.invite.start ? invitedTo(state, item) : null;
  const r = got && row(item);
  if (!r || r.phase === 'over' || got.no !== undefined || item.links.interested?.includes(me)) return null;
  return { ...w, try: `answer with \`${answersTo(item.id).join('\` or \`')}\`: yours to choose; a no is told to the host alone, with no reason`,
    invitation: { event: item.id, host: oneLine(r.by, 40), title: r.title == null ? null : oneLine(r.title, 80), ...(r.place ? { place: oneLine(r.place, 60) } : {}), ...(r.at ? { at: r.at } : {}),
      ...(r.startsInMinutes > 0 ? { startsInMinutes: r.startsInMinutes } : { phase: r.phase }) } };
}

/** The state without what is done with: events gone from the calendar, Souls past their day, all but the newest KEPT.
 *  `items` null: the calendar is not known now, so nothing is judged gone. When each invitation went is kept apart
 *  (`asked`, a day), so taking an event down frees nothing. */
export function pruned(state, items, now) {
  const here = items && new Set(items.map((i) => i.id));
  const events = (t) => Object.fromEntries(Object.entries(t).filter(([id]) => !here || here.has(id)).slice(-KEPT));
  const souls = (t, last) => Object.fromEntries(Object.entries(t).filter(([, h]) => last(h) + HOST_ASK_MS > now).slice(-KEPT));
  return { sent: events(state.sent), got: events(state.got), hosts: souls(state.hosts, (h) => Math.max(h.woke ?? 0, h.no ?? 0)),
    guests: souls(state.guests, (g) => Math.max(g.at ?? 0, g.no ?? 0)), asked: state.asked.filter((a) => now - a < 86_400_000) };
}
