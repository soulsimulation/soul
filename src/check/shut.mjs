// Places of a thing that the world refused for a reason which lies in the place itself, and so stays: nobody can stand where it is taken from, or
// its thing has fallen over (soulsimulation/soulsimulation#12149). The world has judged every place, but serves nobody the answer, so all a client
// knows is what it was refused. It keeps that until the thing or something beside it has moved, KEPT_MS at most, and says it before the next try.
import { nameSaid } from '../soul/clean.mjs';

/** The world's refusals that lie in the place (sim `slots`: PLACE_NO_GROUND, PLACE_OVERTURNED), with why, in words. */
const WHY = { 'place-no-ground': 'nobody can stand where this place is taken from', 'place-overturned': 'it has fallen over' };
/** How long a refusal is kept: what else opens a place (a door, land dug away) moves nothing. And how many things. */
const KEPT_MS = 600_000, KEPT = 32;
/** How far from a thing what stands in its way may be, metres. */
export const BESIDE_M = 4;

const poseOf = (r) => (r ? JSON.stringify([r.parent, r.pos, r.rot, r.slot]) : null);
/** The one place an act's arguments name, null when it has none, undefined when they are not plainly one place. */
const placeIn = (args) => { const v = Object.values(args ?? {}); return !v.length ? null : v.length === 1 && ['string', 'number'].includes(typeof v[0]) ? String(v[0]) : undefined; };

export class ShutPlaces {
  #kept = new Map(); // thing → { form, reason, places: Map place → detail, whole, detail, poses: Map id → pose, at }

  /** The world refused `form` on `thing` with `args` for `reason`, its words `detail`. `rows`: the copy's; `entry`: the thing's; `beside`: ids of
   *  what is near it. */
  refused({ thing, form, args, reason, detail }, { rows, entry, beside = [], now = Date.now() }) {
    const row = rows.get(thing);
    const place = placeIn(args);
    if (!Object.hasOwn(WHY, reason ?? '') || !row || place === undefined) return;
    const old = this.#at(thing, form, rows, now), places = new Map(old?.reason === reason ? old.places : []);
    if (place !== null) places.set(place, detail);
    const all = Object.entries(entry?.slots ?? {}).filter(([, s]) => s?.admits === 'body').map(([name]) => name);
    // asked for any place of it, it has none that can be taken; but one somebody sits in may be a good one
    const none = place === null && ![...rows.values()].some((r) => r.parent === thing && r.soul);
    const whole = reason === 'place-overturned' || none || (all.length > 0 && all.every((name) => places.has(name)));
    this.#kept.delete(thing);
    if (!whole && !places.size) return;
    this.#kept.set(thing, { form, reason, places, whole, detail, at: now, poses: new Map([thing, ...beside].map((id) => [id, poseOf(rows.get(id))])) });
    if (this.#kept.size > KEPT) this.#kept.delete(this.#kept.keys().next().value);
  }

  /** The world took an act with `args` on `thing`: the place it names is good, and the thing has one that is. */
  taken(thing, args) {
    const k = this.#kept.get(thing);
    if (!k) return;
    k.places.delete(placeIn(args));
    k.whole = false;
    if (!k.places.size || k.reason === 'place-overturned') this.#kept.delete(thing);
  }

  #at(thing, form, rows, now) {
    const k = this.#kept.get(thing);
    if (!k || k.form !== form) return null;
    if (now - k.at > KEPT_MS || [...k.poses].some(([id, pose]) => poseOf(rows.get(id)) !== pose)) { this.#kept.delete(thing); return null; }
    return k;
  }

  /**
   * What is known of `form` on `thing` with `args`: `{ verdict: 'no', reason, detail }` for a place it was refused; `{ why, detail }`, a warning,
   * for another place of the same thing; null when nothing is.
   */
  of({ thing, form, args }, rows, now = Date.now()) {
    const k = this.#at(thing, form, rows, now);
    if (!k) return null;
    const place = placeIn(args);
    if (k.whole || k.places.has(place)) return { verdict: 'no', reason: k.reason, detail: k.places.get(place) || k.detail };
    const shut = [...k.places.keys()].map((p) => nameSaid(p)).join(', ');
    return { why: k.reason, detail: `the world has just refused its ${shut}: ${WHY[k.reason]}, and what is in the way may shut this place too. \`act ${form}:${thing}\` with no place named takes one that can be reached, or says that there is none` };
  }

  /** The things no place of which can be taken, as the no-reach fact lists them (`no-reach.mjs`): thing → form → `{ why, detail }`. */
  whole(rows, now = Date.now()) {
    const out = new Map();
    for (const [thing, { form }] of [...this.#kept]) { const k = this.#at(thing, form, rows, now); if (k?.whole) out.set(thing, new Map([[form, { why: k.reason, detail: k.detail }]])); }
    return out;
  }
}
