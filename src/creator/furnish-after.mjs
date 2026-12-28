// Buildings furnished once the world has made their rooms: those a scene marks (soulsimulation/soulsimulation#6465), and those a `place`
// puts down (soulsimulation/soulsimulation#11592). Apart from `furnish.mjs`, whose recipes every command would read.

/** How long a building's rooms may take to reach the copy before its furnishing is given up, ms. */
export const FURNISH_WAIT_MS = 10_000;
/** How long the furnishing of all the houses of one `place` may take, ms: less than the command waits for its answer (60 s). */
export const FURNISH_ALL_MS = 40_000;

/**
 * The buildings a placing marked `furnish` (`marked`: `[{copy?, name, thing: id, style}]`), each furnished as `furnish`
 * does, one edit each, once its rooms are on the copy: `[{copy?, name, thing, ok, sequence | code, detail}]`. After `all` ms
 * no more is begun: those not come to are not in the list.
 */
export async function furnishAfter(marked, ask, { wait = FURNISH_WAIT_MS, all = Infinity, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const out = [], end = Date.now() + all;
  for (const m of marked) {
    if (Date.now() >= end) break;
    let a;
    for (const until = Math.min(Date.now() + wait, end); ;) {
      a = await ask({ op: 'edit', world: { verb: 'furnish', ref: m.thing, ...(typeof m.style === 'string' ? { style: m.style } : {}) } });
      if (a.ok !== false || !['furnish.no-rooms', 'furnish.where', 'edit.stale'].includes(a.code) || Date.now() > until) break;
      await sleep(250);
    }
    out.push({ ...(m.copy ? { copy: m.copy } : {}), name: m.name, thing: m.thing, ok: a.ok !== false, ...(a.ok === false ? { code: a.code, detail: String(a.detail ?? '').slice(0, 200) } : { ...(a.sequence !== undefined ? { sequence: a.sequence } : {}), ...(a.says ?? a.did ? { says: a.says ?? a.did } : {}) }) });
  }
  return out;
}
