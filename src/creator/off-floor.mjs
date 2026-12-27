// soulsimulation/soulsimulation#11484: a bench on a pier belongs to the pier's floor, and `move --at` keeps what a thing
// belongs to. Moved onto the lawn beside it, the bench still belonged to the pier: Souls walked through it and nobody
// could sit on it. The edit is made all the same; its answer says so, with the command that gives the thing to the ground.
//
// Said only where it is sure: the thing stood over its floor's own surface, stands over none of any floor now, and stands
// on the open ground there, not in the air (`off-top.mjs` says that) nor under it (`under-ground.mjs`).

import { commandPrefix } from '../cli/help-text.mjs';
import { inside, NAMED_MOST, ON_UM, plus, rows, turn } from './under-ground.mjs';

const SURFACES = 14, TILES = 25, Q = 2 ** 30, NEAR_UM = 300_000;
const times = ([a, b, c, d], [w, x, y, z]) => [a * w - b * x - c * y - d * z, a * x + b * w + c * z - d * y, a * y - b * z + c * w + d * x, a * z + b * y - c * x + d * w];
const poseIn = (r) => ({ at: (r.pos ?? [0, 0, 0]).map(Number), q: (r.rot ?? [Q, 0, 0, 0]).map((c) => Number(c) / Q) });
const slotted = (v) => v !== undefined && v !== null;

/** `{ things: [{ id, of, in, at }], more }` for a batch `ops` that only moves: each thing now beside the floor `of` that holds
 *  it, with the ground `in` and its spot there (x, z in metres). `all`, `lift`: as `offTop` has them. */
export async function offFloor(ops, { all, lift }) {
  const out = { things: [], more: 0 };
  if (!ops.length || !ops.every((o) => o?.op === 'move' && Array.isArray(o.at) && !slotted(o.slot))) return out;
  const row = (id) => all.get(String(id)), over = ([x, , z], r) => rows(r.fields[SURFACES]).some(([, ring]) => inside([x / 1000, z / 1000], rows(ring).map((c) => c.map(Number))));
  /** Where the frame of `id` is on the open ground, null when it is not on it, or is itself moved here. */
  const frame = (id) => {
    let p = { at: [0, 0, 0], q: [1, 0, 0, 0] };
    for (let k = String(id), r = row(k); ; k = String(r.parent), r = row(k)) {
      if (!r || r.soul || slotted(r.slot) || ops.some((o) => String(o.node) === k)) return null;
      if (r.fields[TILES] !== undefined) return { ...p, ground: k };
      const own = poseIn(r);
      p = { at: plus(own.at, turn(own.q, p.at)), q: times(own.q, p.q) };
    }
  };
  const off = ops.filter((o) => { const r = row(o.node), f = r && row(r.parent); return f && rows(f.fields[SURFACES]).length && over(poseIn(r).at, f) && !over(o.at, f); });
  if (!off.length) return out;
  const floors = [...all].filter(([, r]) => rows(r?.fields[SURFACES]).length).map(([id, r]) => ({ r, f: frame(id) })).filter(({ f }) => f), heights = await lift();
  for (const o of off) {
    const of = String(row(o.node).parent), f = frame(of);
    if (!f || !heights) continue;
    const at = plus(f.at, turn(f.q, o.at.map(Number))), h = heights(Math.round(at[0]), Math.round(at[2]));
    if (!slotted(h) || Math.abs(at[1] - h) > NEAR_UM + ON_UM) continue;
    const seen = ({ at: a, q: [w, x, y, z] }) => turn([w, -x, -y, -z], at.map((v, k) => v - a[k]));
    if (floors.some(({ r, f: g }) => g.ground === f.ground && over(seen(g), r))) continue; // over another floor: that one may be meant
    if (out.things.length >= NAMED_MOST) { out.more++; continue; }
    out.things.push({ id: String(o.node), of, in: f.ground, at: [at[0], at[2]].map((v) => Math.round(v / 1000) / 1000 + 0) });
  }
  return out;
}

/** An answer whose edit left things beside the floor they belong to (`off_floor`), with the words and each one's `fix`. */
export function withOffFloor(answer, creator) {
  const all = answer?.off_floor;
  if (!Array.isArray(all) || !all.length) return answer;
  const said = all.map(({ in: to, at, ...r }) => ({ ...r, fix: `${commandPrefix()} god move ${r.id} --in ${to} --at ${at.join(',')}${creator ? ` --creator ${creator}` : ''}` }));
  const n = all.length + (answer.off_floor_more ?? 0);
  const words = `${n === 1 ? 'it still belongs' : `${n} things still belong`} to the floor ${n === 1 ? 'it' : 'each'} stood on, which it is now beside: Souls walk through it there and cannot use it; \`${said[0].fix}\` gives it to the ground (with a new id)`;
  return { ...answer, off_floor: said, warning: [answer.warning, words].filter(Boolean).join('. ') };
}
