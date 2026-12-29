// soulsimulation/soulsimulation#11484: a record as its writer means it, before it goes to the world.
//
// The world holds whole numbers and seven numbers a walk box, and refused the rest. Agents write records by a program,
// whose sines and halves leave fractions, and a box as they write every other one. Three things are read here, and the
// answer says each of them:
//
// - A fraction is made whole where nobody could see the difference: under half a millimetre, or half a thousandth of a
//   degree. Where it is the unit that is wrong (0.45 for 0.45 m, 22.5 for 22.5 degrees), rounding would make another
//   thing, so it is refused, with the number that says it. A count of ten or more (seconds, a state's number) is made
//   whole as well: at most a twentieth off, and told before the others.
// - A walk box is also `{"at": [x, y, z], "size": [w, h, d], "yaw": ..}`, its middle and its size, as a box of the shape is.
// - No walk boxes (`"solids_mm": []`) is a thing people walk through. The world has no word for that, and leaving the
//   list out gives it a box of its bounds. So it gets one 4 cm wide and 2 cm high, which every step goes over where the
//   thing stands on the ground; hung in the air it is still there, and the answer says so.

const refused = (detail) => Object.assign(new Error(detail), { code: 'kind.invalid' });
/** The lengths and the turns of a shape or a written-out walk box, whose names do not say their unit. */
const LENGTHS = ['at', 'size', 'r', 'r2', 'h', 'round', 'profile', 'polygon', 'path', 'from', 'to', 'pivot'], TURNS = ['yaw', 'pitch', 'roll', 'arc'];
/** A size: one that comes to 0 is not there any more. */
const SIZES = ['size', 'r', 'h'];
/** So near a whole number that it is one: what a sine leaves (6e-14 for 0). */
const NOISE = 1e-3;
/** The least that a number, or the largest beside it, is in the record's own units: below it a fraction is metres, degrees or a share of 1. */
const LEAST = { length: 10, turn: 361, share: 10, count: 10 };
const UNIT = {
  length: (v) => `lengths are millimetres: ${near(v * 1000)} for ${v} m`,
  turn: (v) => `turns are thousandths of a degree: ${near(v * 1000)} for ${v} degrees`,
  share: (v) => `it is counted in thousandths: ${near(v * 1000)} for ${v}`,
  count: () => 'numbers here are whole',
};
/** The numbers told one by one, and the wrong ones in one refusal. */
const TOLD = 3;

/** Where a number stands, cut short: a record's keys may be of any length. */
const spot = (where) => (where.length > 90 ? `..${where.slice(-88)}` : where);
const near = (v) => Math.round(v) || 0; // never -0
const numbersIn = (v) => (typeof v === 'number' ? [v] : Array.isArray(v) ? v.flatMap(numbersIn) : []);
const mostOf = (v) => numbersIn(v).reduce((a, x) => Math.max(a, Math.abs(x)), 0);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** What a number under `key` counts; `drawn`: in a shape, a part or a walk box. */
function unitOf(key, drawn) {
  if (/_mdeg$/.test(key) || (drawn && TURNS.includes(key))) return 'turn';
  if (/_mm(_s)?$/.test(key) || (drawn && LENGTHS.includes(key))) return 'length';
  return /_permille$/.test(key) || (drawn && ['glow', 'scale'].includes(key)) ? 'share' : 'count';
}

/** The record with whole numbers: `{ record, rounded: [[where, was, is]] }`; a wrong unit is refused. */
function wholeNumbers(record) {
  const rounded = [], wrong = [];
  const read = (v, where, key, drawn, beside) => {
    if (typeof v === 'number') {
      if (Number.isInteger(v)) return v;
      if (!Number.isFinite(v)) { wrong.push(`${spot(where)} is larger than any number the world holds`); return v; } // 1e999: written again it would be null
      const unit = unitOf(key, drawn), is = near(v), noise = Math.abs(v - is) <= NOISE;
      if (!noise && (Math.max(beside, Math.abs(v)) < LEAST[unit] || (is === 0 && drawn && SIZES.includes(key)))) { wrong.push(`${spot(where)} is ${v}: ${UNIT[unit](v)}`); return v; }
      rounded.push([where, v, is, unit]);
      return is;
    }
    if (Array.isArray(v)) {
      const walk = key === 'solids_mm', shapes = walk || ['shapes', 'parts'].includes(key);
      return v.map((x, i) => {
        // a walk box's numbers are beside each other; its fifth is its turn
        if (walk && Array.isArray(x)) { const own = mostOf(x.filter((_, k) => k !== 4)); return x.map((n, k) => read(n, `${where}[${i}][${k}]`, k === 4 ? 'yaw_mdeg' : key, false, k === 4 ? 0 : own)); }
        return read(x, `${where}[${i}]`, key, drawn || (shapes && isObject(x)), Math.max(beside, unitOf(key, drawn) === 'length' ? mostOf(v) : 0));
      });
    }
    if (!isObject(v)) return v;
    // a shape's lengths are beside each other: a small one is a small part of it
    const own = drawn ? mostOf(LENGTHS.map((k) => v[k])) : 0;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, read(x, where ? `${where}.${k}` : k, k, drawn, drawn && unitOf(k, true) === 'length' ? own : 0)]));
  };
  const out = read(record, '', '', false, 0);
  if (wrong.length) throw refused(`${wrong.slice(0, TOLD).join('; ')}${wrong.length > TOLD ? `; and ${wrong.length - TOLD} more` : ''}. Nothing was sent`);
  return { record: out, rounded };
}

/** What stands for no walk box at all: low enough that every step goes over it. */
export const WALKED_THROUGH = [0, 0, 20, 20, 0, 0, 20];
const three = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

/** A walk box written `{at, size, yaw}` as the world's seven numbers. */
function boxRow(b, where) {
  const how = 'a walk box is {"at": [x, y, z], "size": [w, h, d], "yaw": thousandths of a degree}, mm, its middle and its size; or [x, z, half width, half depth, yaw, from y, to y]';
  const { at: given, size, yaw = b.yaw_mdeg ?? 0, yaw_mdeg: _, kind = 'box', ...more } = b, other = Object.keys(more)[0];
  const at = Array.isArray(given) && given.length === 2 ? [given[0], 0, given[1]] : given; // x,z stands on the ground, as everywhere
  if (other !== undefined || kind !== 'box') throw refused(`${where}: ${other === undefined ? `"${kind}"` : spot(other)} is nothing a walk box has; ${how}. Nothing was sent`);
  if (!three(at) || !three(size) || size.some((v) => v <= 0) || !Number.isFinite(yaw)) throw refused(`${where}: ${how}. Nothing was sent`);
  const [x, y, z] = at, [w, h, d] = size;
  // its middle on the ground is somebody's foot; what else is below the ground is cut off there, where nobody walks
  const from = y === 0 ? 0 : Math.max(0, near(y - h / 2)), to = y === 0 ? near(h) : near(y + h / 2);
  if (to <= from) throw refused(`${where} is all below the ground. Nothing was sent`);
  return [x, z, near(w / 2), near(d / 2), yaw, from, to];
}

/**
 * `entry`, a record's text (or the record), as it goes to the world: `{ entry, read }`. `read` says what was read
 * otherwise than it was written, `{ rounded?, walk_boxes? }`, or is null: then `entry` is what was given, untouched.
 */
export function recordRead(entry) {
  const text = typeof entry === 'string';
  let given = entry;
  if (text) try { given = JSON.parse(entry); } catch { return { entry, read: null }; } // the world says what is wrong with it
  if (!isObject(given)) return { entry, read: null };
  const { record, rounded } = wholeNumbers(given), read = {};
  if (rounded.length) {
    // a count is told first, for half of one may matter; what a sine leaves last: nobody has to look at it
    const rank = ([, was, is, unit]) => (Math.abs(was - is) <= NOISE ? 2 : unit === 'count' ? 0 : 1), told = [...rounded].sort((a, b) => rank(a) - rank(b)).slice(0, TOLD).map(([where, was, is]) => `${spot(where)} ${Number(was.toPrecision(6))} to ${is}`);
    read.rounded = `${rounded.length} number${rounded.length > 1 ? 's' : ''} made whole: ${told.join(', ')}${rounded.length > TOLD ? ', ...' : ''}`;
  }
  const boxes = record.geometry?.solids_mm;
  if (Array.isArray(boxes)) {
    const written = boxes.filter(isObject).length;
    if (!boxes.length && (record.roams !== undefined || record.geometry.stairs !== undefined)) {
      // the world gives these none by itself
      const { solids_mm: _, ...geometry } = record.geometry;
      record.geometry = geometry;
      read.walk_boxes = 'none given, and the world gives such a thing none';
    } else if (!boxes.length) {
      record.geometry = { ...record.geometry, solids_mm: [WALKED_THROUGH] };
      read.walk_boxes = 'none given, so people walk through it: a box 4 cm wide and 2 cm high stands for none (in the way only where the thing hangs in the air)';
    } else if (written) {
      record.geometry = { ...record.geometry, solids_mm: boxes.map((b, i) => (isObject(b) ? boxRow(b, `geometry.solids_mm[${i}]`) : b)) };
      read.walk_boxes = `${written} read as {at, size}: at is the middle, or the foot where its y is 0`;
    }
  }
  if (!Object.keys(read).length) return { entry, read: null };
  return { entry: text ? JSON.stringify(record) : record, read };
}
