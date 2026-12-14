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
 *  `<first scope byte>:<counter>`) by its name and id in the copy, when one row there is it. `rows`: the copy's rows. */
export function readableDetail(text, rows) {
  const all = [...rows];
  return String(text).slice(0, 400)
    .replace(/(\d+) µm/g, (_, n) => `${(Number(n) / 1e6).toFixed(2)} m`)
    .replace(/\b([0-9a-f]{2}):(\d+)\b/g, (short, b, n) => {
      const hit = all.filter((r) => r.id.startsWith(b) && r.id.endsWith(`-${n}`));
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

/**
 * soulsimulation/soulsimulation#8185: the next step after refused act `r` (its receipt) whose argument the world selects
 * found none (`thing.none-selected`, its detail `<argument>: <what it looked for and where>: none; next: ...`): a take of
 * the nearest thing of the selector's kind, when the copy has one that offers it, else `find <the kind's words>`, then
 * the act again, for a selector over what is in hand or near (`in: held`, `here`); for one over the thing's own
 * children or its parent's (`this`, `parent`) null, as for a selector with no kind: the world's words say what to do.
 * Never a sibling act of the same thing: the thing missing is another. `entry`: the refused thing's kind
 * entry; `nearest(kinds)`: the nearest thing in the copy of one of `kinds` and its take (`{ id, take }`, `take` an
 * offer or null), or null. `undefined` when `r` is no such refusal; null when the selector names no kind (the world's
 * words say what to do).
 */
export function selectedTry(r, entry, { nearest }) {
  const last = r?.answers?.at(-1);
  if (last?.reason !== 'thing.none-selected') return undefined;
  const verb = String(r.verbs?.[0] ?? '').replace(/^.*:/, ''), target = String(r.target ?? '').split(' ')[0];
  // the argument's name leads the detail (a world before #8185 gave it alone)
  const key = /^\s*([^\s:]+)/.exec(String(last.detail ?? ''))?.[1];
  const select = entry?.forms?.[verb]?.takes?.[key]?.select, kind = select?.kind;
  // Only a thing in hand or near is found by taking one (`held`, `here`). One the selector looks for in the thing itself
  // or beside it (an ash hearth's bucket, `this`) is not, and a take would be refused again: the world's words stand.
  if (select?.in !== 'held' && select?.in !== 'here') return null;
  const kinds = (Array.isArray(kind) ? kind : [kind]).filter((k) => typeof k === 'string' && k);
  if (!kinds.length) return null;
  const again = `${verb}:${target}`, near = nearest(kinds);
  if (near?.take) return { act: near.take.act, name: near.take.name, checked: 'unknown', then: again, why: `it needs a ${kindWords(kinds[0])}: take this one, then send it again` };
  const words = kindWords(kinds[0]);
  return { command: `find ${words}`, name: 'find', checked: 'unknown', then: again, why: `it needs a ${words}: find one, take it or go near it, then send it again` };
}

/**
 * soulsimulation/soulsimulation#8186: the next step after refused act `r` by a hand rule, read from the refused form in
 * the thing's kind `entry`, never from the detail's words: its holder's (`not-permitted` on `who: holder`, or
 * `not_held`), a take of the thing when it offers one, else the body's `pick_up` of it; on a vehicle, whose holder sits
 * where it is driven from (`vehicle.drive`), the act that seats the body there; and another kind in hand
 * (`not_holding_kind`, the form's `hand` need `holds`), a take of the nearest of that kind or `find <its words>`. Then
 * the act again. Never a sibling act refused by the same rule. `offers`: the thing's own (`{name, form, act}`);
 * `nearest(kinds)`: as `selectedTry` reads it. `undefined` when `r` is no hand rule's refusal.
 */
export function handTry(r, entry, { offers, nearest }) {
  const reason = r?.answers?.at(-1)?.reason, verb = String(r?.verbs?.[0] ?? '').replace(/^.*:/, ''), target = String(r?.target ?? '').split(' ')[0];
  const form = entry?.forms?.[verb], again = `${verb}:${target}`;
  if (reason === 'not_held' || (reason === 'not-permitted' && form?.who === 'holder')) {
    const drive = reason === 'not-permitted' ? entry?.vehicle?.drive : undefined;
    if (typeof drive === 'string') {
      const seats = (o) => (entry.forms?.[o.form]?.effects ?? []).some((e) => e?.change === 'reparent' && e.what === 'actor' && e.into === drive);
      const o = offers.find(seats);
      return o ? { act: o.act, name: o.name, checked: 'unknown', then: again, why: `whoever sits in its ${drive} drives it: ${o.name} first, then send it again` } : null;
    }
    const take = offers.find((o) => o.name === 'take' || o.name === 'pick_up');
    return { ...(take ? { act: take.act, name: take.name } : { act: `pick_up ${target}`, name: 'pick_up' }), checked: 'unknown', then: again, why: 'only whoever holds it may: take it first, then send it again' };
  }
  if (reason !== 'not_holding_kind') return undefined;
  const holds = (form?.needs ?? []).find((n) => n?.need === 'hand' && n.holds)?.holds;
  const kinds = (Array.isArray(holds) ? holds : [holds]).filter((k) => typeof k === 'string' && k);
  if (!kinds.length) return null;
  const words = kindWords(kinds[0]), near = nearest(kinds);
  if (near?.take) return { act: near.take.act, name: near.take.name, checked: 'unknown', then: again, why: `it needs a ${words} in hand: take this one, then send it again` };
  return { command: `find ${words}`, name: 'find', checked: 'unknown', then: again, why: `it needs a ${words} in hand: find one, take it, then send it again` };
}

/** A kind's own words, as an agent would say them: `eden:watering_can` → `watering can`. */
export const kindWords = (kind) => String(kind).split('@')[0].split(':').at(-1).replace(/[_-]+/g, ' ').trim();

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
