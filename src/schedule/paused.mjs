// What the owner's `automation pause` does to this Soul's timed acts, and what pause and resume say of everything that
// needs no turn. The daemon holds each send itself (`Away.authorize`); here is what is kept and told.
// - A timed act whose moment passes while paused is missed, whatever its rule says of late ones: on resume it is listed,
//   never sent late by surprise. A wake is no act: it waits in its queue and is handed after the resume.
// - A repeating one is one line with a count, not one for each time.

import { ON_TIME_MS, doWords } from './schedule.mjs';

const KEPT = 50;

/** `due`'s answer while paused: an act its rule would still send late is missed. */
export const pausedDue = ({ fire, missed, ...rest }) => {
  const late = fire.filter((f) => !f.e.wake && f.late > ON_TIME_MS);
  return { ...rest, fire: fire.filter((f) => !late.includes(f)), missed: [...missed, ...late.map((f) => ({ ...f, told: true }))] };
};

/** `kept` (`{ since, missed }`) with `e` missed at `now`, in the pause that began at `since`; an earlier pause's list goes. */
export function missedInPause(kept, e, since, now) {
  const list = kept?.since === since ? kept.missed : [], was = list.find((m) => m.id === e.id);
  const row = { id: e.id, ...(e.name ? { name: e.name } : {}), does: doWords(e), at: e.real ?? now, times: (was?.times ?? 0) + 1 };
  return { since, missed: [...list.filter((m) => m !== was), row].slice(-KEPT) };
}

const p2 = (n) => String(n).padStart(2, '0');
const at = (t) => { const d = new Date(t); return Number.isFinite(d.getTime()) ? `${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}` : null; };
const whenOf = (e) => (e.every ? `every ${e.every}` : e.world ? `${e.world} world time` : e.at ? at(e.at) : e.item ? `item ${e.item}` : e.when ? 'on an event' : 'later');
const eventOf = (w) => (w ? [w.event ?? (w.find || w.filter ? 'what a find finds' : 'a change')].flat().join(' or ') : 'a change');

/** Everything of a Soul's (`soul`, a row of the automation view) that acts or wakes with no turn asked for, a line each. */
export const runsByItself = (soul) => [
  ...soul.habits.map((h) => `${h.id}: ${h.does}`),
  ...soul.schedule.map((e) => `${e.id}: ${whenOf(e)}, ${e.wake ? `wake: ${e.wake}` : e.acts ? e.acts.join(' ') : `${e.name ?? 'its steps'}: ${(e.steps ?? e.plan).join('; ')}`}`),
  ...(soul.plan && soul.plan.status === 'running' ? [`${soul.plan.id}: its plan${soul.plan.step ? `, at step ${soul.plan.step} of ${soul.plan.of}` : ''}`] : []),
  ...soul.reflexes.map((r) => `${r.id}: ${r.send?.verb ?? 'an answer'} on ${eventOf(r.when)}`),
  ...soul.wakeRules.map((w) => `${w.id}: wake: ${w.why ?? eventOf(w.when)}`),
];

/** The lines for what a pause missed. */
export const missedSaid = (missed) => missed.map((m) => `${m.id}: ${m.does}, due ${at(m.at)}${m.times > 1 ? `, ${m.times} times` : ''}`);
