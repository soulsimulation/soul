// A gesture made at this Soul: somebody waves, bows or nods to it. The world says which gesture ended and whose it was
// (`souls:act-ended`, fields 12 and 1), not at whom; but a body turns to whom its gesture is for, and the copy has that
// turn. So what is told is what was seen: it was made toward this Soul, and no other Soul stood nearer that way. Told once, in the next answer's `changed`; it
// costs no turn and wakes nobody.
import { isGesture } from '../check/offers.mjs';
import { cleanName, nameSaid } from '../soul/clean.mjs';
import { endedAct } from './afar.mjs';
import { placeOf } from './reads.mjs';

/** The same gesture of the same Soul is told once in this long. */
export const AGAIN_MS = 60_000;
/** How far off somebody is still meant, µm: the world tells a client of another Soul's acts at talking distance only (from 4 m
 *  on, till 5 m); and how far beside the line it faces along: a body's width. */
const FAR = 5e6, BESIDE = 0.5e6;
const KEPT = 10, SEEN_KEPT = 200;
/** Turning or looking to somebody is no word to them: a client does it by itself whenever its Soul speaks. */
const LOOKS = /^(?:look|gaze|face|turn)(?:_|$)/;

/** Whether body `from` faces along a line that passes `to`: a body's front is its +x, turned on the level. */
export function facesTo(from, to) {
  const [w, , y] = from.rot, n = w * w + y * y;
  if (!n) return false;
  const front = [(w * w - y * y) / n, (-2 * w * y) / n], d = [to.pos[0] - from.pos[0], to.pos[2] - from.pos[2]];
  const ahead = d[0] * front[0] + d[1] * front[1], beside = Math.abs(d[0] * front[1] - d[1] * front[0]);
  return ahead > 0 && ahead <= FAR && beside <= BESIDE;
}

/** A form's name as a gesture (`wave_at`: `wave`, `shake_head`: `shake head`). A world's creator names the forms, so one long
 *  enough to be a sentence is not repeated. */
const gestureSaid = (act) => { const word = act.replace(/_(?:at|to)$/, ''); return word.split('_').length <= 3 ? word.replace(/_/g, ' ') : 'a gesture'; };

/** The gesture of an act-end event `ev` that was made toward body `me` in `rows`: `{who, gesture}`, or null. */
export function gestureAt(ev, { rows, kinds, me }) {
  const a = endedAct(ev), body = a?.act ? rows.get(a.who) : null;
  if (!body || !me || body.id === me.id || LOOKS.test(a.act)) return null;
  const form = kinds[body.entry ?? body.kind]?.forms?.[a.act];
  if (!isGesture(form) || !Object.hasOwn(form.takes ?? {}, 'toward')) return null;
  const from = placeOf(rows, body.id), to = placeOf(rows, me.id);
  if (!from || !to || !facesTo(from, to)) return null;
  const far = (at) => Math.hypot(at.pos[0] - from.pos[0], at.pos[2] - from.pos[2]), mine = far(to);
  for (const r of rows.values()) {
    if (r.soul === undefined || r.id === me.id || r.id === body.id) continue;
    const at = placeOf(rows, r.id);
    if (at && far(at) < mine && facesTo(from, at)) return null; // meant for the one in between, as far as anybody can see
  }
  return { who: body, gesture: gestureSaid(a.act) };
}

/** What was made toward one Soul and is not told yet. `now` is the caller's clock in ms. */
export class TowardMe {
  constructor() { this.seen = new Map(); this.waiting = []; }

  heard(ev, ctx, now) {
    const g = gestureAt(ev, ctx);
    if (!g) return;
    const key = `${g.who.soul ?? g.who.id} ${g.gesture}`, last = this.seen.get(key);
    if (last !== undefined && now - last < AGAIN_MS) return;
    this.seen.delete(key);
    this.seen.set(key, now);
    if (this.seen.size > SEEN_KEPT) this.seen.delete(this.seen.keys().next().value);
    this.waiting.push({ who: nameSaid(cleanName(g.who.name ?? ''), 'a Soul'), id: g.who.id, gesture: g.gesture, at: new Date(now).toISOString() });
    if (this.waiting.length > KEPT) this.waiting.shift();
  }

  /** For an answer's `changed`; cleared once given. */
  changed() { return this.waiting.splice(0); }
}
