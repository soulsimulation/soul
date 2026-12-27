// soulsimulation/soulsimulation#11316: a build that needs the ground a Soul stands on asks it to make room, and it may
// say that it stays. The question is a `souls:make-way` with field 8, the build (soulsimulation#11082), written on the
// builder's node: 1 the builder who waits, 2 its intent, 3 the still body, 5 until when it is left to go by itself,
// world time µs, 6 the place the build needs, 7 where it may step to, when the world knows such a place. This client
// never steps aside from it by itself: it hands the question to the Soul's agent, once (`next`, `wait` and `stream`),
// with both answers as commands. "I stay" is `activity:decline` on the build; going is a walk. What came of it: the
// world's `souls:stays` (1 the body, 2 the build), or `souls:step-aside` with field 6, why, as it leads the body aside.
import { textOf } from '../daemon/stuck.mjs';
import { placeOf } from '../daemon/reads.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { MAKE_WAY, wayPlaceOf } from './make-way.mjs';

export const STAYS = 'souls:stays', STEP_ASIDE = 'souls:step-aside';
const ID = /^[0-9a-f]{32}-\d+$/;
/** How long after `until` a question is still told, µs: one read later than that (a client that was away) is over. */
export const LATE_US = 120_000_000;
/** The questions remembered, so each is told once. */
const KEPT = 64;

/** A build's question to `mine` (my Soul's and my body's id): `{ build, waiter, until, stepTo }`; null for any other
 *  event, one to another body, or a make-way no build wrote (no field 8: make-way.mjs answers it). */
export function askedAsideOf(ev, mine) {
  const f = ev?.fields;
  if (ev?.name !== MAKE_WAY || !mine.includes(f?.[3]) || !ID.test(String(f[8] ?? ''))) return null;
  return { build: f[8], waiter: f[1], until: f[5] == null ? null : Number(f[5]), stepTo: wayPlaceOf(f[7]) };
}

/** What came of it for `mine`: `{ stays: build }`, or `{ led: why }` as the world leads it aside; null for any other
 *  event (a step aside with no field 6 is none of a build's). */
export function asideEndOf(ev, mine) {
  const f = ev?.fields;
  if (ev?.name === STAYS && mine.includes(f?.[1]) && ID.test(String(f[2] ?? ''))) return { stays: f[2] };
  const why = ev?.name === STEP_ASIDE && mine.includes(f?.[3]) ? textOf(f[6]) : null;
  return why ? { led: why } : null;
}

/** The place `p` (`{on, at}`, µm in that node's frame) as `[x, z]` metres on the map, two decimals; null when the copy
 *  does not hold the node it is on. */
export function metresOf(rows, p) {
  if (!p || !rows.get(p.on)) return null;
  const here = Symbol('here'), row = { parent: p.on, pos: p.at };
  const at = placeOf({ get: (id) => (id === here ? row : rows.get(id)) }, here)?.pos;
  return at ? [at[0], at[2]].map((v) => Math.round(v / 1e4) / 100) : null;
}

/** The question as the agent reads it. `realMs(worldUs)`: when that is on this machine's clock, or null. */
export function askedNote(m, { rows, realMs = () => null }) {
  const name = (id, other) => nameSaid(rows.get(id)?.name, other), to = metresOf(rows, m.stepTo), ms = m.until === null ? null : realMs(m.until);
  const by = Number.isFinite(ms) ? new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z') : null;
  const stay = `together decline ${m.build}`, go = to ? `act walk:${to.join(',')} --wait` : null;
  return { kind: 'asked-aside', what: 'asked-aside', build: m.build, who: m.waiter, ...(by ? { until: by } : {}), stay, ...(go ? { go } : {}),
    say: `${name(m.waiter, 'a builder')} asks you to make room: the build ${name(m.build, '')} (${m.build}) needs the place where you stand`.replace('  ', ' '),
    next: `it is your choice. To stay where you are: \`${stay}\`. To go: ${go ? `\`${go}\`` : 'walk a few steps off'}. If you answer neither, you are led aside${by ? ` from ${by} on` : ' in about a minute'}; anything else you do puts that off once, by a minute` };
}

/**
 * One Soul's questions. `told(m, ctx)`: a build's question; the note to give the agent, or null when it was told
 * before (the build and its `until` are its key; the builder and its intent may be others for the same question) or is
 * long over (`now`, world µs). `over(end, ctx)`: the note of what came of it.
 */
export function askedAsideKeeper() {
  const done = new Set();
  return {
    told(m, { now = null, ...ctx }) {
      const key = `${m.build}/${m.until}`;
      if (done.has(key) || (now !== null && m.until !== null && now > m.until + LATE_US)) return null;
      done.add(key);
      if (done.size > KEPT) done.delete(done.values().next().value);
      return askedNote(m, ctx);
    },
    over: (end) => (end.stays
      ? { kind: 'aside-over', what: 'you-stay', build: end.stays, say: `the build ${end.stays} knows that you stay where you are: it goes on around you, and nobody leads you aside for it` }
      : { kind: 'aside-over', what: 'led-aside', say: `you are led aside, out of a build's way: ${end.led}` }),
  };
}

/** For `drop`: whether a line, or an event kept for `wait`, is a question that is over: that of `build`, or any. */
export const askOver = (build = null) => (l) => l.what === 'asked-aside' && (build === null || (l.activity ?? l.build) === build);
