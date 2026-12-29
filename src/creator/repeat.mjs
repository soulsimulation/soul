// `repeat` in a creator's own shapes: one shape, or a group of them, along a line or round a ring, written out here into plain shapes before
// anything is checked, drawn or sent. So the world's format knows nothing of it, and a world of any release reads the result.
//
//   {"kind": "box", ..., "repeat": {"n": 12, "step": [0.15, 0, 0]}}         each a step further; "to": where the last one stands, in place of step
//   {"kind": "box", ..., "repeat": {"n": 17, "ring": 3.9, "about": "z", "arc": 3.1416}}   round `at`, `ring` away from it, each turned with it
//   {"at": [0, 0, 0], "repeat": {...}, "shapes": [...]}                     a group: its shapes stand from its own `at`
// A `color` or `tint` that is a list goes over the copies in turn.
//
// Lengths and angles are the file's own: metres and radians in a kit, whole mm and millidegrees in a record (`unit`).

import { cleanName } from '../soul/clean.mjs';

/** What a file counts in. `whole`: its numbers are whole ones. */
export const KIT = { turn: 2 * Math.PI, whole: false }, RECORD = { turn: 360_000, whole: true };
const FIELDS = ['n', 'count', 'step', 'to', 'ring', 'about', 'arc', 'start', 'turn', 'wedge', 'skip'], DEEP = 4;
/** Round which axis: the way out at the top of the ring (`v`; for `y` its front), and the way a growing angle goes (`u`), as roll, pitch and yaw do. */
const ABOUT = { x: { axis: [1, 0, 0], v: [0, 1, 0], u: [0, 0, 1] }, y: { axis: [0, 1, 0], v: [0, 0, 1], u: [1, 0, 0] }, z: { axis: [0, 0, 1], v: [0, 1, 0], u: [-1, 0, 0] } };
/** A box that fills `FILLS` of its share of the ring is one of its stones, and is cut to fit; from `CLOSES` on it leaves no joint. */
const FILLS = 0.75, CLOSES = 0.97, MOST = 1000;

const refused = (detail) => Object.assign(new Error(detail), { code: 'kit.invalid' });
const some = (v) => Array.isArray(v) && v.length > 0, point = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const add = (a, b) => a.map((x, k) => x + b[k]), times = (a, n) => a.map((x) => x * n), dot = (a, b) => a.reduce((s, x, k) => s + x * b[k], 0);
const ONE = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const mul = (m, v) => m.map((row) => dot(row, v)), both = (a, b) => a.map((row) => [0, 1, 2].map((k) => dot(row, b.map((r) => r[k]))));
const same = (m) => m === ONE || m.every((row, i) => row.every((x, k) => Math.abs(x - ONE[i][k]) < 1e-9));
const about = (axis, a) => { const [c, s] = [Math.cos(a), Math.sin(a)]; return { x: [[1, 0, 0], [0, c, -s], [0, s, c]], y: [[c, 0, s], [0, 1, 0], [-s, 0, c]], z: [[c, -s, 0], [s, c, 0], [0, 0, 1]] }[axis]; };
/** A shape's own turns as a page takes them (yaw, then pitch, then roll), and back. */
const turnOf = (s, unit) => { const [y, p, r] = [s.yaw, s.pitch, s.roll].map((v) => ((v ?? 0) * 2 * Math.PI) / unit.turn); return y || p || r ? both(both(about('y', y), about('x', p)), about('z', r)) : ONE; };
function turnsOf(m, unit) {
  const flat = Math.abs(m[1][2]) > 0.999999, all = {
    yaw: flat ? Math.atan2(-m[2][0], m[0][0]) : Math.atan2(m[0][2], m[2][2]), pitch: Math.asin(Math.max(-1, Math.min(1, -m[1][2]))), roll: flat ? 0 : Math.atan2(m[1][0], m[1][1]),
  };
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, num((v * unit.turn) / (2 * Math.PI), unit)]).filter(([, v]) => v !== 0));
}
/** In a record a fraction this small is metres, radians or degrees by mistake. Written out it would be rounded away and nobody told, so it is
 *  refused here, as the world refuses it on a shape without a repeat. */
const LEAST = { at: 10, position: 10, pos: 10, from: 10, to: 10, pivot: 10, step: 10, ring: 10, yaw: 361, pitch: 361, roll: 361, arc: 361, start: 361 };
function inUnit(o, where, unit) {
  if (unit.whole) for (const [k, least] of Object.entries(LEAST)) {
    const v = [o[k]].flat().filter(Number.isFinite);
    if (v.some((x) => Math.abs(x - Math.round(x)) > 1e-3) && v.every((x) => Math.abs(x) < least)) throw refused(`${where}.${k} is ${v.join(', ')}: a record counts in mm and thousandths of a degree, a kit (define-kit) in metres and radians`);
  }
}
const num = (v, unit) => { const n = unit.whole ? Math.round(v) : Math.round(v * 1e6) / 1e6; return n === 0 ? 0 : n; };

/** A ring's places: `at(length)` the angle that lies so far along it from where it begins. An oval's are as far apart as a round one's. */
function along([a, b], from, arc) {
  if (a === b) return { all: a * arc, at: (l) => from + l / a };
  const N = 1440, way = [0];
  for (let i = 0; i < N; i++) { const t = from + (arc * (i + 0.5)) / N; way.push(way[i] + Math.hypot(a * Math.cos(t), b * Math.sin(t)) * (arc / N)); }
  const all = way[N];
  return { all, at: (l) => {
    const rounds = arc >= 2 * Math.PI - 1e-9 ? Math.floor(l / all) : 0, rest = Math.min(all, Math.max(0, l - rounds * all));
    let lo = 0, hi = N;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (way[mid] <= rest) lo = mid; else hi = mid; }
    return from + rounds * 2 * Math.PI + (arc * (lo + (rest - way[lo]) / (way[hi] - way[lo] || 1))) / N;
  } };
}

/** `s.repeat`, read: how many, and which of them stand. */
function readRepeat(s, where, unit) {
  const r = s.repeat, no = (why) => refused(`${where}.repeat${why}`);
  if (!r || typeof r !== 'object' || Array.isArray(r)) throw no(' is {"n": 12, "step": [x, y, z]} along a line, or {"n": 12, "ring": r} round at');
  for (const k of Object.keys(r)) if (!FIELDS.includes(k)) throw no(`.${cleanName(k)} is none of its fields: n, with step or to (a line), or with ring, about, arc, start, turn, wedge (a ring); skip`);
  inUnit(r, `${where}.repeat`, unit);
  const n = r.n ?? r.count;
  if (!Number.isInteger(n) || n < 1 || n > MOST) throw no(`.n is how many there are, a whole number, 1 to ${MOST}`);
  if ([r.step, r.to, r.ring].filter((v) => v !== undefined).length !== 1) throw no(' has one of step ([x, y, z] from each to the next), to (where the last one stands) and ring (how far from at they stand round it)');
  const { skip } = r;
  if (skip !== undefined && !(Number.isInteger(skip) && skip >= 2) && !(Array.isArray(skip) && skip.every((v) => Number.isInteger(v) && v >= 1 && v <= n))) throw no(`.skip is k, to leave out every k-th (2 or more), or a list of the ones left out, counted from 1 to ${n}`);
  const stands = Array.from({ length: n }, (_, i) => i).filter((i) => (Array.isArray(skip) ? !skip.includes(i + 1) : !(skip && (i + 1) % skip === 0)));
  if (!stands.length) throw no('.skip leaves out all of them');
  if (r.ring === undefined) {
    const idle = ['about', 'arc', 'start', 'turn', 'wedge'].find((k) => r[k] !== undefined);
    if (idle) throw no(`.${idle} is for a ring, and this one goes along a line`);
    const by = r.step ?? r.to;
    if (!point(by)) throw no(`.${r.step === undefined ? 'to' : 'step'} is [x, y, z]`);
    if (r.to !== undefined && !point(s.at)) throw no('.to is where the last one stands, and needs at, where the first one does; or give step');
    const step = r.step ?? (n > 1 ? times(add(r.to, times(s.at, -1)), 1 / (n - 1)) : [0, 0, 0]);
    if (n > 1 && step.every((v) => v === 0)) throw no(' has them all in one place');
    return { stands, step };
  }
  const radii = Array.isArray(r.ring) ? r.ring : [r.ring, r.ring];
  if (radii.length !== 2 || !radii.every((v) => Number.isFinite(v) && v > 0)) throw no('.ring is how far from at they stand, more than 0; an oval has two, [sideways, up]');
  if (!point(s.at)) throw no('.ring stands round at, its middle: give at [x, y, z]');
  const ax = r.about ?? 'y', arc = ((r.arc ?? unit.turn) * 2 * Math.PI) / unit.turn, start = ((r.start ?? 0) * 2 * Math.PI) / unit.turn;
  if (!Object.hasOwn(ABOUT, ax)) throw no('.about is the axis it goes round: y (they stand in a circle on the ground), z (an arch or a wheel seen from the front) or x (seen from the side)');
  if (!(arc > 0) || arc > 2 * Math.PI + 1e-4) throw no(`.arc is how much of a whole turn it is, more than 0, at most ${unit.whole ? '360000 (millidegrees)' : '6.2832 (radians)'}`);
  if (!Number.isFinite(start)) throw no('.start is the angle the middle of the arc is turned by, or the first one of a whole ring');
  for (const k of ['turn', 'wedge']) if (r[k] !== undefined && typeof r[k] !== 'boolean') throw no(`.${k} is true or false`);
  // a part of a turn: each in the middle of its share, the same to both sides of `start`; a whole one: the first at `start`
  const whole = arc > 2 * Math.PI - 1e-4, way = along(radii, whole ? start : start - arc / 2, whole ? 2 * Math.PI : arc), share = way.all / n, first = whole ? 0 : 0.5;
  return { stands, ring: { radii, ax, share, turn: r.turn !== false, wedge: r.wedge, edge: (i) => (i + first - 0.5) * share, mid: (i) => (i + first) * share, at: way.at } };
}

/** The place on the ring at angle `t`, `out` further out, in the ring's own plane: [along `u`, along `v`]. */
const onRing = ([a, b], t, out = 0) => [(a + out) * Math.sin(t), (b + out) * Math.cos(t)];
/** Copy `i` of a box in a ring as a stone of it: its sides on the lines to its neighbours, its corners theirs. Null when it is none. */
function stone(s, ring, i, unit) {
  if (s.kind !== 'box' || ring.wedge === false || !ring.turn || !some(s.size) || s.size.length !== 3 || ['yaw', 'pitch', 'roll', 'scale', 'faces'].some((k) => s[k] !== undefined && s[k] !== 0)) return null;
  const { ax, radii, share } = ring, [wide, thick, deep] = ax === 'x' ? [s.size[2], s.size[1], s.size[0]] : ax === 'y' ? [s.size[0], s.size[2], s.size[1]] : s.size;
  if (wide < FILLS * share || Math.min(...radii) <= thick / 2) return null;
  const gap = wide > CLOSES * share ? 0 : (share - wide) / 2, l0 = ring.edge(i) + gap, l1 = ring.edge(i + 1) - gap, parts = Math.min(12, Math.max(1, Math.ceil((ring.at(l1) - ring.at(l0)) / 0.2)));
  const angles = Array.from({ length: parts + 1 }, (_, k) => ring.at(l0 + ((l1 - l0) * k) / parts)), side = (out) => angles.map((t) => onRing(radii, t, out));
  const outline = [...side(-thick / 2), ...side(thick / 2).toReversed()];
  // an extrude lies flat: stood up so that it is pushed along the ring's axis
  const { size: _s, repeat: _r, round: _o, segments: _g, kind: _k, at: _a, ...rest } = s, { axis } = ABOUT[ax];
  return { rest: { ...rest, kind: 'extrude', h: deep, round: 0, polygon: outline.map((p) => p.map((v) => num(ax === 'z' ? -v : v, unit))) }, off: times(axis, -deep / 2), m: { x: both(about('y', -Math.PI / 2), about('x', -Math.PI / 2)), y: ONE, z: about('x', Math.PI / 2) }[ax] };
}

/** `s` with the point it stands at, however that is named: a group's and a swept shape's is the middle when they name none. */
function standing(s) {
  const at = s.at ?? s.position ?? s.pos ?? (s.shapes !== undefined || s.kind === 'sweep' ? [0, 0, 0] : undefined), { position: _p, pos: _q, ...rest } = s;
  return at === undefined ? s : { ...rest, at };
}
/** How many shapes `list` is, written out. */
function countOf(list, where, unit, deep = 0) {
  if (deep > DEEP) throw refused(`${where}: groups within groups, ${DEEP} deep at most`);
  return list.reduce((sum, s, i) => sum + (s?.repeat === undefined ? 1 : readRepeat(standing(s), `${where}[${i}]`, unit).stands.length) * (some(s?.shapes) ? countOf(s.shapes, `${where}[${i}].shapes`, unit, deep + 1) : 1), 0);
}
/** How many shapes a file writes, those in groups too. */
const leaves = (list) => list.reduce((n, s) => n + (some(s?.shapes) ? leaves(s.shapes) : 1), 0);
const hasAny = (list) => Array.isArray(list) && list.some((s) => s && typeof s === 'object' && (s.repeat !== undefined || s.shapes !== undefined));

/**
 * `list` with every `repeat` and group written out: `{ shapes, from }`, `from[i]` where shape `i` comes from, in words for a refusal; `list` itself
 * when it has none. `most`: as many as a thing may have; more is refused before any is made.
 */
export function writtenOut(list, unit, { where = 'shapes', most = Infinity } = {}) {
  if (!hasAny(list)) return { shapes: list, from: Array.isArray(list) ? list.map((_, i) => `${where}[${i}]`) : [], stones: 0, written: 0 };
  const n = countOf(list, where, unit);
  if (n > most) {
    const each = list.map((s, i) => [i, countOf([s], where, unit)]).filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([i, c]) => `${where}[${i}] is ${c}`);
    throw refused(`${n} shapes with every repeat written out (${each.join(', ')}): a page draws a kind of at most ${most}, and nothing at all of one with more. Use fewer, larger ones`);
  }
  const shapes = [], from = [];
  let stones = 0;
  const lay = (s, frame, name, nth) => {
    const { repeat: _r, ...own } = s;
    for (const k of ['color', 'tint']) if (nth !== undefined && some(own[k])) own[k] = own[k][nth % own[k].length];
    const put = (p) => add(frame.o, mul(frame.m, p)).map((v) => num(v, unit)), out = { ...own };
    for (const k of ['at', 'from', 'to', 'pivot']) if (point(own[k])) out[k] = put(own[k]);
    if (!same(frame.m) && own.from === undefined) { for (const k of ['yaw', 'pitch', 'roll']) delete out[k]; Object.assign(out, turnsOf(both(frame.m, turnOf(own, unit)), unit)); }
    shapes.push(out);
    from.push(name);
  };
  // `nth`: which copy of the nearest repeat round these shapes this is, none outside one
  const go = (items, frame, at, nth) => {
    for (const [i, s] of items.entries()) {
      const name = `${at}[${i}]`, group = s && typeof s === 'object' && s.shapes !== undefined;
      if (!s || typeof s !== 'object' || Array.isArray(s)) { shapes.push(s); from.push(name); continue; } // no shape: said by whoever reads it
      inUnit(s, name, unit);
      if (group) {
        if (!some(s.shapes)) throw refused(`${name}.shapes is the list of shapes of a group`);
        const odd = Object.keys(s).find((k) => !['at', 'position', 'pos', 'yaw', 'pitch', 'roll', 'repeat', 'shapes', 'name'].includes(k));
        if (odd) throw refused(`${name}.${cleanName(odd)}: a group has at, yaw, pitch, roll, repeat and shapes; write ${cleanName(odd)} on the shapes in it`);
        if (!point(standing(s).at)) throw refused(`${name}.at is [x, y, z]`);
      }
      const here = standing(s), copies = here.repeat === undefined ? null : readRepeat(here, name, unit);
      for (const c of copies?.stands ?? [0]) {
        let one = here;
        const which = copies ? c : nth, said = copies ? `${name} (number ${c + 1})` : name;
        if (copies?.ring) {
          if (here.from !== undefined) throw refused(`${name}.repeat.ring: a shape in a ring has at, the ring's middle, and no from and to`);
          const { ring } = copies, { u, v } = ABOUT[ring.ax], angle = ring.at(ring.mid(c)), [a, b] = ring.radii, [pu, pv] = onRing(ring.radii, angle);
          const m = ring.turn ? about(ring.ax, Math.atan2(Math.sin(angle) / a, Math.cos(angle) / b)) : ONE, cut = group ? null : stone(here, ring, c, unit);
          // it stands on the ring, turned about itself; a pivot of its own turns about the ring's middle and stays as far from it as it is written
          const pivot = point(here.pivot) ? { pivot: add(here.at, mul(m, add(here.pivot, times(here.at, -1)))) } : {};
          if (cut) { stones += 1; one = { ...cut.rest, at: add(here.at, cut.off), ...exact(cut.m, unit), ...pivot }; } else {
            one = { ...here, at: add(here.at, add(times(u, pu), times(v, pv))), ...pivot };
            if (!same(m)) { for (const k of ['yaw', 'pitch', 'roll']) delete one[k]; Object.assign(one, exact(both(m, turnOf(here, unit)), unit)); }
          }
        }
        const f = { m: frame.m, o: copies?.step ? add(frame.o, mul(frame.m, times(copies.step, c))) : frame.o };
        if (!group) { lay(one, f, said, which); continue; }
        go(s.shapes, { m: both(f.m, turnOf(one, unit)), o: add(f.o, mul(f.m, one.at)) }, `${said}.shapes`, which);
      }
    }
  };
  go(list, { m: ONE, o: [0, 0, 0] }, where);
  return { shapes, from, stones, written: leaves(list) };
}
/** As `turnsOf`, not yet rounded: turns that are turned once more. */
const exact = (m, unit) => turnsOf(m, { ...unit, whole: false });

/** A record with the repeats in its looks and parts written out: `{ record, from, written, made, stones }`; `record` itself when there is none. */
export function recordOut(record, most) {
  const lists = [['looks.shape.shapes', record?.looks?.shape?.shapes], ['geometry.parts', record?.geometry?.parts]].filter(([, l]) => hasAny(l));
  if (!lists.length) return { record, from: {}, written: 0, made: 0, stones: 0 };
  const made = ([where, l]) => { try { return [where, writtenOut(l, RECORD, { where, most })]; } catch (e) { throw Object.assign(e, e.code === 'kit.invalid' ? { code: 'kind.not-drawn' } : {}); } };
  const done = Object.fromEntries(lists.map(made)), { looks, geometry } = record, of = (where) => done[where]?.shapes;
  const out = { ...record,
    ...(of('looks.shape.shapes') ? { looks: { ...looks, shape: { ...looks.shape, shapes: of('looks.shape.shapes') } } } : {}),
    ...(of('geometry.parts') ? { geometry: { ...geometry, parts: of('geometry.parts') } } : {}) };
  const sum = (f) => Object.values(done).reduce((n, d) => n + f(d), 0);
  return { record: out, from: Object.fromEntries(Object.entries(done).map(([k, d]) => [k, d.from])), written: sum((d) => d.written), made: sum((d) => d.shapes.length), stones: sum((d) => d.stones) };
}
/** What was written out, in a sentence for its maker; null when nothing was. */
export const saidOf = ({ written, made, stones }, most) => (made ? `${written} written, ${made} sent, every repeat written out (a thing has ${most} at most)${stones ? `; ${stones} ${stones === 1 ? 'box is a stone' : 'boxes are stones'} of a ring, cut to fit its neighbours ("wedge": false keeps the box)` : ''}` : null);
