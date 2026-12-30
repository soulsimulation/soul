// What `define` and `check` say of the movements of a kind of one's own (soulsimulation/soulsimulation#11484): one line for each, with what
// moves, how fast, what starts and stops it, and whether the page of this world draws it.
//
// A record's looks table moves a part in two ways: by a value that changes with time (a `timed` field, or the world's
// time of day), which goes on by itself, and over a time (`over_us`) from one state to the next. Neither is seen in the
// answer to a define, and a picture shows neither: who wrote `per_s` for `rate`, or a part no shape has, found out by
// taking pictures. All of it is read from the record: its rows, its fields and its forms' effects.
import { cleanName } from '../soul/clean.mjs';
import { PLAIN_ROLES } from './whole-kit.mjs';

/** The newest release whose page is known neither to draw a creator's own thing while a value of it changes by itself nor
 *  to move parts of any name (soulsimulation/soulsimulation#11571, #11653). Of a later one this client promises nothing. */
const STILL_IN = [0, 202];
/** Said once in an answer, last, where the page may or may not draw a movement of it. */
const NOT_EVERY_PAGE = 'not every world\'s page draws this yet: two pictures of it (`god look <its id>`), far enough apart in time for it to have moved, or before and after the act, show whether this one does';
/** The most lines said; of more it is only said how many there are. */
export const MOVES_MOST = 8;
const DAY = '@time_of_day', DAY_S = 86_400;
/** A year: what goes on for longer goes on. */
const YEAR_S = 365 * DAY_S;

const obj = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : null);
const list = (v) => (Array.isArray(v) ? v : []);
const tick = (n) => `\`${cleanName(n)}\``;
const and = (all) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);
/** A number with no more digits than tell it apart: 0.67, 4.5, 120. */
const num = (v) => String(+(Math.abs(v) >= 100 ? v.toFixed(0) : v.toPrecision(2)));
const time = (s) => (s < 120 ? `${num(s)} s` : s < 7200 ? `${num(s / 60)} min` : s < 2 * DAY_S ? `${num(s / 3600)} h` : `${num(s / DAY_S)} days`);

/** Whether the page of `release` is known not to draw it (`STILL_IN` or before); a later release, or one that cannot be read, is not. */
export function staysStill(release) {
  const m = /^(\d+)\.(\d+)/.exec(String(release ?? ''));
  return !!m && (Number(m[1]) < STILL_IN[0] || (Number(m[1]) === STILL_IN[0] && Number(m[2]) <= STILL_IN[1]));
}

/** What sets `field`: `[{ name, to, rate }, ...]`; `name` said as an act, as what a timer brings, or as a reaction. An outcome of a `draw` sets too. */
const setsOf = (e, field) => {
  const sets = (effects) => list(effects).flatMap((x) => (x?.change === 'draw' ? list(x.outcomes).flatMap((o) => list(o?.set)) : x?.change === 'set' ? [x] : [])).filter((x) => x?.field === field);
  return [...Object.entries(obj(e.forms) ?? {}).flatMap(([name, f]) => sets(f?.effects).map((x) => ({ name: f.starts === 'timer' ? `${tick(name)} (by its timer)` : tick(name), to: x.to, rate: x.rate }))),
    ...Object.entries(obj(e.reactions) ?? {}).flatMap(([name, r]) => sets(r?.do).map((x) => ({ name: `${tick(name)} (by itself)`, to: x.to, rate: x.rate })))];
};

const VERB = { rotate: 'turning', slide: 'sliding', scale: 'changing size', glow: 'changing light', flame: 'changing flame', tint: 'changing colour', show: 'coming or going' };
/** How much, in words, for a row's amounts: millidegrees, mm and permille. */
const amount = (row, v) => (row.do === 'rotate' ? `${num(v / 1000)}°` : row.do === 'slide' ? `${num(v)} mm` : `${num(v / 10)} %`);
/** What a row does, without how much: `turning about z`. */
const does = (row) => `${VERB[row.do]}${row.axis ? ` ${row.do === 'rotate' ? 'about' : 'along'} ${row.axis}` : ''}`;

/** Whether a row goes on turning beyond its own range: its two ends are whole turns apart, and it takes no time of its own
 *  from one to the other (the page's `amountOf`, packages/form-rules/src/looks.ts). */
const turnsOn = (row) => row.do === 'rotate' && row.over_us === undefined && (row.to[1] - row.to[0]) % 360_000 === 0;
const clock = (s) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
/** How a row goes by the world's time of day: round and round, or once a day while the time is in its range. */
const byDay = (row) => (turnsOn(row) ? goes(row, {}, 0, 1) : `by ${amount(row, Math.abs(row.to[1] - row.to[0]))} from ${clock(Math.max(0, row.range[0]))} to ${clock(Math.min(DAY_S, row.range[1]))}, and then not until the next day`);

/** How a row goes by a value that changes with time, at `rate` a second from `value`: `once in 40 s`. `least`: the value may stand anywhere by then. */
function goes(row, f, value, rate, least = false) {
  // #11571: a colour, and a part shown or not, change in the middle of the row and not by degrees
  if (row.do === 'tint' || row.do === 'show') return 'at one moment';
  const [lo, hi] = row.range, [a, b] = row.to, each = (b - a) / (hi - lo), speed = Math.abs(each * rate), whole = turnsOn(row);
  if (!speed) return 'not at all: its two amounts are the same';
  // the value holds whole numbers: a rate of few a second moves the part in steps
  const steps = Math.abs(rate) < 10 && Math.abs(each) >= (row.do === 'rotate' ? 1000 : 10) ? ` (in steps of ${amount(row, Math.abs(each))}, ${Math.abs(rate)} a second)` : '';
  // where the value stands when an act sets it going is not known: the longest is from the far end
  if (least) value = rate > 0 ? Math.max(f.min ?? -Infinity, whole ? -Infinity : lo) : Math.min(f.max ?? Infinity, whole ? Infinity : hi);
  // it stands still once its value is at its bound, or the row's (`turnsOn`)
  const ends = [rate > 0 ? f.max : f.min, ...(whole ? [] : [rate > 0 ? hi : lo])].filter(Number.isFinite).map((end) => (end - value) / rate), left = Math.max(0, Math.min(...ends));
  return `${row.do === 'rotate' ? `once in ${time(360_000 / speed)}` : `${amount(row, speed)} a second`}${steps}${left < YEAR_S ? `, for ${least ? 'at most ' : ''}${time(left)} and then not` : ''}`;
}

/** Rows in words, what does the same together: `turning about y: \`wheel\` and \`crank\` once in 40 s, \`key\` once in 18 s`. */
function together(rows, how) {
  const by = new Map();
  for (const r of rows) { const d = does(r), h = how(r); if (!by.has(d)) by.set(d, new Map()); by.get(d).set(h, [...(by.get(d).get(h) ?? []), tick(r.part)]); }
  return [...by].map(([d, hows]) => `${d}: ${[...hows].map(([h, parts]) => `${and([...new Set(parts)])}${h ? ` ${h}` : ''}`).join(', ')}`).join('; ');
}

/** One line for each movement of the record `e`: `[{ by, line, rows, itself }]`. */
function movesOf(e) {
  const state = obj(e.state) ?? {}, out = [];
  const rows = list(e.looks?.table).filter((r) => obj(r) && VERB[r.do] && typeof r.part === 'string');
  const ranged = (r) => list(r.range).length === 2 && list(r.to).length === 2 && r.range[1] > r.range[0];
  const day = rows.filter((r) => r.field === DAY && (r.do === 'rotate' || r.do === 'slide') && ranged(r));
  if (day.length) out.push({ itself: true, rows: day, line: `${together(day, byDay)}; by the world's time of day, which no act starts or stops` });
  for (const [field, f] of Object.entries(state)) {
    const own = rows.filter((r) => r.field === field), names = (all) => and([...new Set(all.map((x) => x.name))]);
    if (f?.type === 'timed') {
      const by = own.filter(ranged), rate = f.default?.per_s, sets = setsOf(e, field).filter((x) => Number.isFinite(x.rate));
      if (!by.length || !Number.isFinite(rate)) continue;
      const on = sets.filter((x) => x.rate !== 0), off = sets.filter((x) => x.rate === 0), value = f.default.value ?? 0, stops = off.length ? `, until ${names(off)}` : '; no act stops it';
      if (!rate && !on.length) {
        out.push({ itself: true, rows: by, line: `${together(by, () => '')}; nothing starts it: ${tick(field)} has the rate 0 and no form gives it another (an effect {"change": "set", "field": "${field}", "rate": <a second>})` });
        continue;
      }
      // each rate has a speed of its own, and the acts that give it; first the one it is placed with
      const speeds = [...new Set([...(rate ? [rate] : []), ...on.map((x) => x.rate)])], givers = (n) => on.filter((x) => x.rate === n);
      const [first, ...others] = speeds, again = givers(first);
      const goesAt = (n) => together(by, (r) => (rate && n === rate ? goes(r, f, value, n) : goes(r, f, givers(n).every((x) => x.to === givers(n)[0].to) ? givers(n)[0].to ?? value : value, n, givers(n).some((x) => x.to === undefined))));
      const starts = rate ? `from when it is placed${stops}${again.length ? `; ${off.length || others.length ? 'again from' : 'also from'} ${names(again)}` : ''}` : `from ${names(again)}${stops}`;
      out.push({ itself: true, rows: by, line: [`${goesAt(first)}; ${starts}`, ...others.map((n) => `from ${names(givers(n))} on, ${goesAt(n)}`)].join('; ') });
      continue;
    }
    const all = (r) => (r.at ? Object.values(r.at) : list(r.to)), eased = own.filter((r) => Number.isFinite(r.over_us) && r.over_us > 0 && all(r).length > 1 && all(r).every(Number.isFinite));
    if (!eased.length) continue;
    const sets = setsOf(e, field);
    out.push({ rows: eased, line: `${together(eased, (r) => `by ${amount(r, Math.max(...all(r)) - Math.min(...all(r)))} in ${time(r.over_us / 1e6)}`)}; when ${tick(field)} changes, ${sets.length ? `by ${names(sets)}` : 'which no act does'}` });
  }
  return out;
}

/**
 * `{ moves: [...] }` for the answer to a define or a check of the record `e`, or `{}`: a line for each movement, and what
 * the page of a world of `release` (null: not known) does not draw of it. Only of a kind drawn by its own shapes: of
 * what moves in a model this client knows nothing.
 */
export function movesSaid(e, release = null) {
  const shapes = list(e?.looks?.shape?.shapes);
  if (!shapes.length) return {};
  const has = new Set(shapes.map((s) => s?.role).filter(Boolean)), all = movesOf(e), still = staysStill(release);
  let open = false;
  if (!all.length) return {};
  const said = all.map(({ line, rows, itself }) => {
    open ||= !still && rows.some((r) => has.has(r.part) && (itself || !PLAIN_ROLES.has(r.part)));
    const parts = [...new Set(rows.map((r) => r.part))], none = parts.filter((p) => !has.has(p)), own = parts.filter((p) => has.has(p) && !PLAIN_ROLES.has(p));
    return [line, ...(none.length ? [none.length === parts.length ? 'Nothing of it is seen: no shape has that name as its `role`' : `Not seen: ${and(none.map(tick))}, for no shape has that name as its \`role\``] : []),
      ...(itself && still ? [`The page of this world (release ${release}) does not draw it: whoever looks sees it stand still`] : []),
      ...(!itself && own.length && still ? [`The page of this world (release ${release}) moves no part named ${and(own.map(tick))}`] : [])].join('. ');
  });
  const more = said.length - MOVES_MOST;
  return { moves: [...said.slice(0, MOVES_MOST), ...(more > 0 ? [`and ${more} more`] : []),
    ...(open ? [NOT_EVERY_PAGE] : [])] };
}

/** The parts `movesSaid` says of the record `e` that nothing of them is seen. */
export function unseenTold(e) {
  const shapes = list(e?.looks?.shape?.shapes), has = new Set(shapes.map((s) => s?.role));
  return new Set(shapes.length ? movesOf(e).slice(0, MOVES_MOST).flatMap((m) => m.rows.map((r) => r.part)).filter((p) => !has.has(p)) : []);
}

/** `movesSaid` of every kind the batch `ops` defines, each line under its kind's name when there are several. `releaseOf()`: the world's release. */
export function movesOfDefines(ops, releaseOf) {
  const made = list(ops).filter((o) => o?.op === 'define').map((o) => { try { return typeof o.entry === 'string' ? JSON.parse(o.entry) : o.entry; } catch { return null; } }).filter(obj);
  if (!made.length) return {};
  const release = releaseOf(), all = made.flatMap((e) => (movesSaid(e, release).moves ?? []).map((l) => (made.length > 1 && l !== NOT_EVERY_PAGE ? `${cleanName(e.kind)}: ${l}` : l)));
  const said = [...all.filter((l) => l !== NOT_EVERY_PAGE), ...(all.includes(NOT_EVERY_PAGE) ? [NOT_EVERY_PAGE] : [])];
  return said.length ? { moves: said } : {};
}
