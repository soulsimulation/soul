// A refusal as an agent reads it: the world's own words for why (an answer's detail, field 8, which the WASM `wireFrame`
// puts last on its line), and the next step after a refusal that names an activity or a body an activity holds. Pure:
// the daemon hands in the copy's rows and the events it logged.

import { rolesOf } from '../together/join.mjs';
import { moveFormOf } from './ranked.mjs';

const ID = /^[0-9a-f]{32}-\d+$/;

/** A `wireFrame` line split as the daemon reads it: its seven fields, then the refusal's detail (with its spaces). */
export function answerParts(line) {
  const [kind, a, b, c, d, names = '-', op = '-', ...said] = String(line).split(' ');
  return { kind, a, b, c, d, names, op, detail: kind === 'answer' ? said.join(' ') : '' };
}

/** An accepted answer's times, from its line's detail (`left_us=<µs>`, and a walk's ` expected_us=<µs>`, souls#6621):
 *  `{ left_ms, expected_ms? }`, or null when the detail is not these (a joint move's accept, any other answer). */
export function progressTimes(c, said) {
  const m = Number(c) === 3 ? /^left_us=(\d+)(?: expected_us=(\d+))?$/.exec(String(said)) : null;
  return m ? { left_ms: Math.round(Number(m[1]) / 1000), ...(m[2] !== undefined ? { expected_ms: Math.round(Number(m[2]) / 1000) } : {}) } : null;
}

/** A refusal's detail as a person reads it: µm in metres, and each body or thing it names (the world's short form,
 *  `<first scope byte>:<counter>`) by its name and id in the copy, when one row there is it. A Soul's id (a link's end,
 *  `who may: its player, a2:0`, soulsimulation/soulsimulation#8188) is its body's row, the row whose `soul` it is.
 *  `rows`: the copy's rows. */
export function readableDetail(text, rows) {
  const all = [...rows];
  const is = (id, b, n) => typeof id === 'string' && id.startsWith(b) && id.endsWith(`-${n}`);
  return String(text).slice(0, 400)
    .replace(/(\d+) µm/g, (_, n) => `${(Number(n) / 1e6).toFixed(2)} m`)
    .replace(/\b([0-9a-f]{2}):(\d+)\b/g, (short, b, n) => {
      const hit = all.filter((r) => is(r.id, b, n) || is(r.soul, b, n));
      return hit.length === 1 ? `${hit[0].name || 'it'} (${hit[0].id})` : short;
    });
}

/**
 * The next step after refused act `r` (its receipt: `verbs`, `target`, `answers`) when it is an activity's to give:
 * held by an activity (`resource-blocked`), leave it first, never another offer that is refused too; an activity's
 * own verb refused `together.too-far`, walk up to the thing it is played at or to the Soul who offered it (never to
 * the activity's node), and any other refusal of one has none (null). `undefined`: not an activity's, for the offers.
 * `rows`: the copy's rows by id; `logged`: the events this daemon kept.
 */
export function activityTry(r, { rows, logged }) {
  const target = String(r.target ?? '').split(' ')[0], reason = r.answers.at(-1)?.reason;
  if (reason === 'resource-blocked') {
    const held = logged.findLast((x) => (x.kind === 'together' || x.kind === 'carry') && ID.test(String(x.offer ?? '')));
    return { command: held ? `leave ${held.offer}` : 'find activity', why: 'this body is held by an activity: `leave <its id>` first (`find activity` lists them)' };
  }
  if (!r.verbs.some((v) => String(v).startsWith('activity:'))) return undefined;
  if (reason !== 'together.too-far') return null;
  const parent = rows.get(target)?.parent;
  const at = parent && !/(^|:)ground$/.test(String(rows.get(parent)?.kind ?? '').split('@')[0]) ? parent : null;
  const to = at ?? logged.findLast((x) => x.offer === target && ID.test(String(x.from ?? '')))?.from;
  return to ? { act: `walk:${to}`, name: 'walk', checked: 'unknown', why: at ? 'walk to the thing it is played at, then accept again' : 'walk up to the Soul who offered it, then accept again' } : null;
}

/** The world's refusals of an act that names no thing where it needs one: a move's, and a form's. */
const NO_THING = new Set(['move.no-target', 'intent.not-a-form-on-a-node']);

/**
 * soulsimulation#8277: the next step after refused act `r` when the world read no thing in it: the first act of its list
 * that does name one, else its first act on the nearest thing that offers it (`nearest(word)`: `{act, name}` or null),
 * else a find of it. `undefined`: another refusal, or every act names its thing.
 */
export function namedTry(r, { nearest }) {
  if (!NO_THING.has(r.answers.at(-1)?.reason)) return undefined;
  const words = r.verbs.map((v) => String(v).replace(/^.*:/, '')), targets = String(r.target ?? '').split(' ');
  if (!words.length || words.every((_, k) => targets[k])) return undefined;
  const k = targets.findIndex((t) => ID.test(t));
  if (k >= 0 && words[k]) return { act: `${words[k]}:${targets[k]}`, name: words[k], checked: 'unknown', why: 'an act beside it named no thing: send the one that does' };
  const near = nearest(words[0]);
  if (near) return { act: near.act, name: near.name, checked: 'unknown', why: `${words[0]} needs the thing it is done to: the nearest that offers it` };
  return { command: `find ${words[0].replace(/_/g, ' ')}`, name: 'find', checked: 'unknown', why: `${words[0]} needs the thing it is done to: find one, then act ${words[0]}:<id>` };
}

/**
 * souls#7920: what a refused move (`r`: walk, sit, lie or rise) on thing `row` (its kind's `entry`) may suggest about
 * its roles. `foreign`: the forms of each role no body of `mine` holds (its enter, its exit and its holder's acts),
 * which a move's suggestion never names: they point to another role's part, away from what the move was for. `join`:
 * when the thing has roles and `mine` holds none, the `join <id>` that takes the Soul to its place, else null. Null
 * when `r` is no move or the thing has no roles.
 */
export function moveRoles(r, row, entry, { mine }) {
  if (!moveFormOf(r?.verbs?.[0]) || !row) return null;
  const roles = rolesOf(entry);
  if (!roles.length) return null;
  const holds = (role) => Object.entries(row.linked ?? {}).some(([k, v]) => k.replace(/^[^:]*:/, '') === role && v.some((b) => mine.includes(b)));
  const held = roles.filter((x) => holds(x.role)), formsOf = (x) => [x.enter, x.exit, ...(x.acts ?? [])];
  const own = new Set(held.flatMap(formsOf)), foreign = new Set(roles.filter((x) => !held.includes(x)).flatMap(formsOf).filter((f) => !own.has(f)));
  return { foreign, join: held.length ? null : { command: `join ${row.id}`, name: 'join', checked: 'unknown', why: 'join takes the Soul to its place in the activity there' } };
}
