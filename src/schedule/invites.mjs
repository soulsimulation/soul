// Invitations to a calendar event (soulsimulation/soulsimulation#9132): who was asked, and what each said, kept by the two
// clients alone. The world has no invitation: `invite` is a whisper, which the world writes for its one listener and
// never on the public stream, ending in a mark with the event's id. Coming is the event's own `interested` link, which
// everyone sees; "no" is a whisper back, with no reason, which only the host is told.
//
// A line is an invitation only when the event's poster says it; from anyone else it is an ordinary whisper.
//
// What keeps an invitation from being a way to pester: a guest is woken once for an event, ever, however often it is
// asked (kept on disk); by one host at most once in HOST_WAKE_MS; and not by a host it said no to within that time.
// An invitation that does not wake is still listed by `calendar`. The wakes go through the home's turn budget.
//
// Each function here is plain: it reads the state it is given (`{sent, got, hosts}`) and the calendar's items.

import { isPosted } from './world.mjs';

const ID = '[0-9a-f]{32}-\\d+';
const MARK = new RegExp(`\\[souls:(invited|not-coming) (${ID})\\]\\s*$`);
/** One host's invitations wake a guest at most once in this time, and not at all within it of that guest's "no". */
export const HOST_WAKE_MS = 86_400_000;
/** The most events kept on each side; the oldest go first. */
const KEPT = 200;

export const emptyInvites = () => ({ sent: {}, got: {}, hosts: {} });

/** The whisper that asks a Soul to an event, and the one that says no: words a person can read, and the mark. */
export const invitationWords = (id, title) => `Will you come to ${title ? `"${String(title).slice(0, 300)}"` : 'an event of mine'}? It is on the calendar. [souls:invited ${id}]`;
export const refusalWords = (id) => `I am not coming. [souls:not-coming ${id}]`;

/** What a whisper marks: `{what: 'invited' | 'not-coming', event}`, or null for an ordinary one. */
export function markOf(words) {
  const m = MARK.exec(String(words ?? ''));
  return m ? { what: m[1], event: m[2] } : null;
}

const posterOf = (item) => (item && isPosted(item) ? item.links.poster?.[0] ?? null : null);

/**
 * A marked whisper from the Soul `from`, read against the calendar's `items`: what it changed in `state`, or null when
 * it is no invitation or answer of an event of theirs (an ordinary whisper then). `over(item)`: the event has ended.
 * → `{what: 'invited', item, wake}` (`wake`: this one may wake the guest) or `{what: 'not-coming', item}`.
 */
export function take(state, mark, from, { items, me, now, over = () => false }) {
  const item = items.find((i) => i.id === mark.event), poster = posterOf(item);
  if (!poster) return null;
  if (mark.what === 'not-coming') {
    const asked = poster === me ? state.sent[item.id]?.[from] : null;
    if (!asked) return null;
    const again = asked.no !== undefined; // the same words come twice when the gateway kept them as well
    asked.no ??= now;
    return { what: 'not-coming', item, again };
  }
  if (poster !== from || from === me) return null;
  if (state.got[item.id]) return { what: 'invited', item, wake: false }; // asked before: one wake for an event, ever
  const host = state.hosts[from] ?? {}, within = (t) => t !== undefined && now - t < HOST_WAKE_MS;
  const wake = !over(item) && !item.links.interested?.includes(me) && !within(host.woke) && !within(host.no);
  state.got[item.id] = { from, at: now };
  if (wake) state.hosts[from] = { ...host, woke: now };
  return { what: 'invited', item, wake };
}

/** This Soul said no to an event it was asked to: kept, so its host is told once and wakes it no more for a day.
 *  → the host to tell, or null when it was not asked or has said so already. */
export function sayNo(state, id, now) {
  const got = state.got[id];
  if (!got || got.no !== undefined) return null;
  got.no = now;
  state.hosts[got.from] = { ...state.hosts[got.from], no: now };
  return got.from;
}

/** A yes after a no: a later no is told again. */
export function sayYes(state, id) { if (state.got[id]) delete state.got[id].no; }

/**
 * An event's row's own words of its invitations: for its host, `guests` (each asked, by name, with `answer`: `coming`,
 * `declined` or `not answered`); for a guest, `invited` (`true`) with the two answers' commands until it has said one.
 */
export function invitedRow(state, item, { me, nameOf }) {
  const coming = (soul) => item.links.interested?.includes(soul);
  const sent = posterOf(item) === me ? Object.entries(state?.sent?.[item.id] ?? {}) : [], got = state?.got?.[item.id];
  return {
    ...(sent.length ? { guests: sent.map(([soul, g]) => ({ name: nameOf(soul), answer: coming(soul) ? 'coming' : g.no !== undefined ? 'declined' : 'not answered' })) } : {}),
    ...(got ? { invited: true, ...(coming(me) ? {} : got.no !== undefined ? { youSaidNo: true } : { answers: answersTo(item.id) }) } : {}),
  };
}
export const answersTo = (id) => [`calendar interest ${id}`, `calendar not-coming ${id}`];

/** What wakes the guest: who asks, to what, when and where (`row`: the event's `calendarRow`), and the two answers. */
export function invitationWake(row, host) {
  const [yes, no] = answersTo(row.id), min = row.startsInMinutes;
  const when = min === undefined ? '' : min > 0 ? `, in ${min} min${row.at ? ` (${row.at})` : ''}` : ', on now';
  return `${host} invites you to ${row.title === undefined || row.title === null ? 'an event (its words withheld)' : `"${row.title}"`}${row.place ? `, at ${row.place}` : ''}${when}. Yours to choose: \`${yes}\` or \`${no}\` (only ${host} is told of a no, and no reason)`;
}

/** The state without what is done with: events gone from the calendar, hosts past their day, all but the newest KEPT.
 *  `items` null: the calendar is not known now, so nothing is judged gone. */
export function pruned(state, items, now) {
  const here = items && new Set(items.map((i) => i.id));
  const events = (t) => Object.fromEntries(Object.entries(t).filter(([id]) => !here || here.has(id)).slice(-KEPT));
  const hosts = Object.fromEntries(Object.entries(state.hosts).filter(([, h]) => Math.max(h.woke ?? 0, h.no ?? 0) + HOST_WAKE_MS > now).slice(-KEPT));
  return { sent: events(state.sent), got: events(state.got), hosts };
}
