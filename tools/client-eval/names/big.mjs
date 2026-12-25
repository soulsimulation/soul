// A world of about 8,000 things, for the question whether the same words still find the same thing in a larger world: Eden as its template
// makes it, and beside it, three kilometres east, the houses, huts, cars, fences and trees of another template's town. Made at each run from
// the two templates, so it is never a file to keep. The town's named landmarks stay out: a second café would make "the café" two
// right answers, and this asks about size, not about what a name may mean.
const EAST = 3200;
/** The town's own camp stands east of this line (metres) and stays out: Mars College is a world of its own. */
const CAMP = -500;

/** `eden`'s template with `town`'s things added after Eden's own, so every thing of Eden's keeps its import origin. */
export function bigTemplate(eden, town) {
  const names = new Set(eden.batches.flatMap((b) => b.ops).map((o) => o.name).filter(Boolean)), defs = [], places = [], kept = new Map();
  const defined = new Set(eden.batches.flatMap((b) => b.ops).filter((o) => o.op === 'define').map((o) => `${o.def.name}@${o.def.version ?? 1}`));
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const o of town.batches.filter((b) => b.group === 'town' || b.ops.some((o) => o.op === 'define')).flatMap((b) => b.ops)) {
    if (o.op === 'define' && !defined.has(`${o.def.name}@${o.def.version ?? 1}`)) defs.push(o);
    if (o.op !== 'place' || !Array.isArray(o.p) || o.shape || o.about) continue;
    if (!o.in?.parent && o.p[0] > CAMP) continue;
    const parent = o.in?.parent;
    if (parent && parent !== 'world' && !kept.has(parent)) continue;
    const at = structuredClone(o);
    if (o.name) { let n = o.name; while (names.has(n)) n = `${n}-east`; names.add(n); kept.set(o.name, n); at.name = n; }
    if (parent && parent !== 'world') at.in.parent = kept.get(parent);
    else { // a place is [x, z] on the ground or [x, y, z]; the town's own heights are its land's, and here it stands on flat ground
      const x = Math.round((o.p[0] + EAST) * 1000) / 1000, z = o.p.at(-1);
      at.p = o.p.length === 2 ? [x, z] : [x, 0, z];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    places.push(at);
  }
  const bounds = [Math.min(-500, x0 - 50), Math.min(-500, z0 - 50), Math.max(500, x1 + 50), Math.max(500, z1 + 50)].map(Math.round), batches = [...eden.batches, { group: 'big', ops: [{ op: 'expand', bounds }] }, { group: 'big', ops: defs }];
  for (let i = 0; i < places.length; i += 250) batches.push({ group: 'big', ops: places.slice(i, i + 250) });
  return { ...eden, name: 'Eden and a town', constants: { ...eden.constants, ...(town.constants?.limits ? { limits: town.constants.limits } : {}) }, batches };
}
