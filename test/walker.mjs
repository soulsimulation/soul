// soulsimulation/soulsimulation#11620: a body walked through a building from its door, for the tests that build and furnish one.

export const within = (ring, [x, z]) => { let odd = false; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if ((a[1] > z) !== (b[1] > z) && x < a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) odd = !odd; }); return odd; };
export const apart = ([x, z, hx, hz, yaw], [px, pz]) => { const a = (yaw / 180_000) * Math.PI, dx = px - x, dz = pz - z, u = dx * Math.cos(a) - dz * Math.sin(a), v = dx * Math.sin(a) + dz * Math.cos(a); return Math.hypot(Math.max(0, Math.abs(u) - hx), Math.max(0, Math.abs(v) - hz)); };

/**
 * The rooms of which a body from outside gets to most of the free floor, asked of what the world gets and of nothing else: squares of 0.1 m, on a floor
 * piece or in a doorway, 0.34 m clear of every box between a step's height and a head's; up a flight along its path.
 */
export function visited({ section: s, solids }) {
  const got = new Set(), start = s.openings.find((o) => o.to === 'outside'), turn = (o, d) => { const a = (o.yaw / 180_000) * Math.PI; return [o.at[0] - Math.sin(a) * d, o.at[1] - Math.cos(a) * d]; };
  let from = [turn(start, 600)];
  for (let k = 0; from.length; k++) {
    const y = s.floors.find((f) => f.level === k).y, pieces = s.floors.filter((f) => f.level === k), ways = s.openings.filter((o) => o.level === k && o.kind !== 'window' && o.to !== 'outside'), there = solids.filter((b) => b[5] < y + 1_800 && b[6] > y + 220);
    const stands = (p) => (pieces.some((f) => within(f.polygon, p)) || ways.some((o) => Math.abs(turn(o, 0)[0] - p[0]) <= (o.yaw % 180_000 ? 70 : o.width / 2) && Math.abs(turn(o, 0)[1] - p[1]) <= (o.yaw % 180_000 ? o.width / 2 : 70))) && there.every((b) => apart(b, p) >= 340);
    const seen = new Set(), next = from.map((p) => p.map((v) => Math.round(v / 100))), key = (p) => p.join();
    for (const p of next) for (const n of [p, ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map((d) => [p[0] + d[0], p[1] + d[1]])]) { if (seen.has(key(n)) || !stands(n.map((v) => v * 100))) continue; seen.add(key(n)); next.push(n); }
    const near = (p) => [...seen].some((c) => { const [a, b] = c.split(',').map(Number); return Math.hypot(a * 100 - p[0], b * 100 - p[1]) < 260; });
    for (const r of s.rooms.filter((x) => x.floor === k)) { const ring = r.polygon.map((p) => [p[0] + r.pose[0], p[1] + r.pose[2]]), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]); let own = 0, all = 0;
      for (let i = Math.ceil(Math.min(...xs) / 100); i <= Math.max(...xs) / 100; i++) for (let j = Math.ceil(Math.min(...zs) / 100); j <= Math.max(...zs) / 100; j++) { const p = [i * 100, j * 100]; if (!within(ring, p) || !stands(p)) continue; all++; if (seen.has(key([i, j]))) own++; }
      if (all && own >= 0.85 * all) got.add(r.id); }
    from = s.stairs.filter((f) => f.from === k && near(f.path[0]) && climbed(f, solids)).map((f) => f.path.at(-1));
  }
  return got;
}
/** Whether nothing but its own steps is in the way of a body on the flight `f`. */
export function climbed(f, solids) {
  const parts = f.path.slice(1).map((p, i) => ({ a: f.path[i], b: p, long: Math.hypot(p[0] - f.path[i][0], p[1] - f.path[i][1]) })), all = parts.reduce((s, p) => s + p.long, 0), own = (s) => Math.abs(2 * s[3] - f.width) < 3 && s[6] > f.y0 && s[6] <= f.y1 && s[6] - s[5] <= 250;
  let done = 0;
  for (const { a, b, long } of parts) {
    for (let t = 0; t < 1; t += 0.1) { const y = f.y0 + ((done + long * t) / all) * (f.y1 - f.y0), p = a.map((v, k) => v + (b[k] - v) * t); if (solids.some((s) => !own(s) && s[5] < y + 1_800 && s[6] > y + 220 && apart(s, p) < 300)) return false; }
    done += long;
  }
  return true;
}
