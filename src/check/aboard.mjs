// First-day round 4 (25 Nov): a Soul aboard a thing on a course (a balloon) is told the truth about it. Right after
// boarding the balloon stands at its stop for the rest of its boarding window, so the answer says when it takes off;
// while it is away, a refusal says when it is back at its stop, where `rise` gets off. Worked out from the copy alone:
// the thing's course (replica `schedule::F_COURSE`, field 80) read by the replica's own `courseAt`, the formula the
// world moves it by, so nothing is asked of the world.
// soulsimulation/soulsimulation#10182: a thing that goes from stop to stop (a bus, a train) says its stops itself (field
// 114, `callsOf`): every stop is one to get off at, and the answer names the next and says when it is there. Standing
// between two stops for somebody in its way, it says for whom, and from when a rider may get off there.
import { idText } from '../brief/copy.mjs';
import { cleanName, nameSaid } from '../soul/clean.mjs';
import { argWords } from '../daemon/ranked.mjs';
import { readableDetail } from '../daemon/refusal.mjs';

/** How far ahead it looks for a take-off or a return to the stop, world µs: a balloon's lap is a few minutes. */
export const LOOK_US = 30 * 60_000_000;
const STEP_US = 1_000_000;
/** A line that stands for something in its way cannot say when it goes on: look again after so long, s. */
const AGAIN_S = 20;
/** How near its stop a still thing counts as standing there, µm (its stop is a station: it stands exactly on it). */
const AT_STOP_UM = 500_000;

/** T0's deterministic CBOR of a decoded course value (`brief/copy.mjs` `decode`): the bytes `courseAt` reads. */
export function encodeCourse(v) {
  const out = [];
  const head = (major, n) => {
    const b = BigInt(n);
    if (b < 24n) out.push((major << 5) | Number(b));
    else if (b < 0x100n) out.push((major << 5) | 24, Number(b));
    else if (b < 0x10000n) out.push((major << 5) | 25, ...bytes(b, 2));
    else if (b < 0x100000000n) out.push((major << 5) | 26, ...bytes(b, 4));
    else out.push((major << 5) | 27, ...bytes(b, 8));
  };
  const bytes = (b, n) => Array.from({ length: n }, (_, k) => Number((b >> BigInt(8 * (n - 1 - k))) & 255n));
  const item = (x) => {
    if (typeof x === 'number' || typeof x === 'bigint') { const b = BigInt(x); if (b >= 0n) head(0, b); else head(1, -1n - b); }
    else if (x instanceof Uint8Array) { head(2, x.length); out.push(...x); }
    else if (typeof x === 'string') { const b = Buffer.from(x, 'utf8'); head(3, b.length); out.push(...b); }
    else if (Array.isArray(x)) { head(4, x.length); x.forEach(item); }
    else if (x instanceof Map) { const ks = [...x.keys()].sort((a, b) => Number(a) - Number(b)); head(5, ks.length); for (const k of ks) { item(k); item(x.get(k)); } }
    else if (typeof x === 'boolean' || x === null) out.push(x === null ? 0xf6 : x ? 0xf5 : 0xf4);
    else throw new Error(`encode: ${typeof x}`);
  };
  item(v);
  return Uint8Array.from(out);
}

/** The course's stop, where riders get on and off: its own loop's first station, a steered course's last (`carrier.rs`). */
function stopOf(course) {
  const stations = course instanceof Map ? course.get(1) : null;
  if (!Array.isArray(stations) || !stations.length) return null;
  // A course that says its going (a driven thing's headings and paces) has its shape written 3 higher (`schedule::course`).
  const shape = (Number(course.get(2)) - 1) % 3 + 1;
  const s = shape === 3 ? stations.at(-1) : stations[0];
  return Array.isArray(s?.[0]) ? s[0].map(Number) : null;
}

/**
 * What a line says of itself (`row.calls`, replica `schedule::calls`): its stops in the order it makes them, each the
 * station of its course and the thing it stands at; the one it stands at and the one it makes next, by their place in
 * that list; whom or what it waits for (`who` null: one that not everybody may be told of, `souls:somebody`), until when
 * at most (world µs; none: for as long as it takes); `alone`, the number of the place it is driven from, while nobody
 * sits there: it stands at its stop until somebody does (soulsimulation/soulsimulation#10926). Null for no line.
 */
export function callsOf(row) {
  const m = row?.calls, rows = m instanceof Map ? m.get(1) : null;
  if (!Array.isArray(rows) || !rows.length) return null;
  const id = (v) => (Array.isArray(v) && v[0] instanceof Uint8Array ? idText(v) : null), n = (k) => (m.get(k) == null ? null : Number(m.get(k)));
  const waits = m.get(4);
  return {
    calls: rows.map(([station, stop]) => ({ station: Number(station), stop: id(stop) })), at: n(2), next: n(3),
    ...(m.get(8) == null ? {} : { alone: Number(m.get(8)) }),
    ...(Array.isArray(waits) ? { waits: { who: id(waits[0]), somebody: waits[0] === 'souls:somebody', until: waits[1] == null ? null : Number(waits[1]) } } : {}),
  };
}

/** Why `row` runs no line, as the world says it there (field 114, `row.calls`: 5 the reason's name, 6 its words): `{ name, words }`, or null. */
export function lineFault(row) {
  const said = (k) => { const w = row?.calls instanceof Map ? row.calls.get(k) : null; return w instanceof Uint8Array && w.length ? cleanName(Buffer.from(w).toString('utf8'), Infinity) : null; };
  const words = said(6);
  return words ? { name: said(5), words } : null;
}

/**
 * Why a line stands, in the world's words, for whoever is in `on` (soulsimulation/soulsimulation#11250); else null. A thing that
 * runs no line has no course, and says why (`lineFault`). What a train hauls
 * says nothing itself: the first of them says it, naming the one it stands for as the world does (`73:9`, the first byte of its
 * scope and its number).
 */
function standsFor(rows, on) {
  const why = (r) => lineFault(r)?.words ?? null;
  const read = (w) => readableDetail(w, rows.values());
  const own = why(on);
  if (own) return read(own);
  if (!on || on.course) return null;
  const short = `${on.id.slice(0, 2)}:${on.id.split('-')[1]}`;
  for (const r of rows.values()) { const w = r.parent === on.parent && r.id !== on.id ? why(r) : null; if (w?.startsWith(`${short} `)) return read(`it${w.slice(short.length)}`); }
  return null;
}

/**
 * Where this Soul is aboard, or null: `rows` the copy's rows, `me` this Soul (its body is the row with `soul: me`),
 * `courseAt` the replica's, `now` world µs. → `{id, name, atStop, takesOffInS?, backInS?}`: at its stop, how long until
 * it leaves; away, how long until it is back at its stop (null when not within LOOK_US). A line's says its stops too, and `mayLeave`: a rise gets off now.
 * `driver(row)`: the body that sits where `row` is driven from, or null. This Soul: it is told that it drives (`drives`).
 * `noLine(row)`: why `row` stands that says nothing itself, a wagon (`no-line.mjs` `pulledBy`), or null.
 * Somebody else, and yet the line says nobody drives it (`alone`): they have its wheel and are `away`, by name.
 */
export function aboardOf({ rows, me, courseAt, now, driver = null, noLine = null }) {
  const body = [...rows.values()].find((r) => r.id === me || r.soul === me), on = body?.parent ? rows.get(body.parent) : null;
  const stands = standsFor(rows, on) ?? noLine?.(on) ?? null;
  if (stands) return { id: on.id, name: on.name, line: true, atStop: true, mayLeave: true, stands };
  const a = onCourse(on, { courseAt, now, rows });
  const at = a?.line ? driver?.(on) : null;
  if (!at) return a;
  return at.id === body.id ? { ...a, drives: true } : a.alone ? { ...a, away: nameSaid(at.name, 'somebody') } : a;
}

/** Line `on` (`said`, its `callsOf`) at `now`, as `onCourse` answers, with its stops: `first` finds a time, `here` is where it is. */
function onLine(on, said, { here, first, secs, rows, stop }) {
  const stations = on.course.get(1), name = (id) => (id && rows?.get(id)?.name) || null;
  const stands = (s, k) => { const p = stations?.[said.calls[k]?.station]?.[0]?.map(Number); return Boolean(s?.still && p && Math.hypot(...s.p.map((v, i) => v - p[i])) <= AT_STOP_UM); };
  const k = said.calls.findIndex((_, i) => stands(here, i)), atStop = k >= 0 && said.at !== null;
  const waits = said.waits ? { for: nameSaid(name(said.waits.who), atStop || said.waits.somebody ? 'somebody' : 'something in its way'), ...(said.waits.until === null ? {} : { upToS: secs(said.waits.until) }) } : null;
  const next = said.next === null ? null : { stop: name(said.calls[said.next].stop), inS: null };
  const alone = said.alone !== undefined;
  const out = { id: on.id, name: on.name, line: true, atStop, mayLeave: atStop, ...(alone ? { alone } : {}), ...(waits ? { waits } : {}), ...(next ? { next } : {}) };
  // Asked for one stop of its round (`nextReturn`): when it next comes to stand there.
  if (stop !== undefined) {
    const leaves = stands(here, stop) && !waits ? first((s) => s && !s.still) : null;
    const there = waits ? null : first((s) => stands(s, stop), leaves ?? undefined);
    return { ...out, by: said.calls[stop]?.stop ?? null, atStop: false, backInS: waits ? Math.max(waits.upToS ?? 0, AGAIN_S) : there === null ? null : secs(there) };
  }
  if (atStop) {
    // One that waits says how long at most, not when it leaves; one that nobody drives does not leave.
    const leaves = waits || alone ? null : first((s) => s && !s.still);
    if (next && leaves !== null) { const there = first((s) => stands(s, said.next), leaves); next.inS = there === null ? null : secs(there); }
    return { ...out, stop: name(said.calls[said.at].stop), takesOffInS: leaves === null ? null : secs(leaves) };
  }
  // Put down between two stops (no `until`): its riders may get off there.
  if (waits) return { ...out, between: true, mayLeave: waits.upToS === undefined, backInS: waits.upToS ?? 0 };
  const there = next ? first((s) => stands(s, said.next)) : null;
  if (next) next.inS = there === null ? null : secs(there);
  return { ...out, backInS: there === null ? null : secs(there) };
}

/** Row `on` on its course at `now`, as `aboardOf` answers for the thing a Soul is in; null when it has no course. */
export function onCourse(on, { courseAt, now, rows = null, stop: call }) {
  if (!on?.course || typeof courseAt !== 'function' || !Number.isFinite(now)) return null;
  let field;
  try { field = encodeCourse(on.course); } catch { return null; }
  const stop = stopOf(on.course);
  const at = (t) => { try { const v = courseAt(field, BigInt(Math.floor(t))); return { p: [0, 1, 2].map((k) => Number(v[k])), still: Number(v[3]) === 0 && Number(v[4]) === 0 && Number(v[5]) === 0 }; } catch { return null; } };
  const atStop = (s) => s?.still && stop && Math.hypot(s.p[0] - stop[0], s.p[1] - stop[1], s.p[2] - stop[2]) <= AT_STOP_UM;
  const here = at(now);
  if (!here) return null;
  const secs = (t) => Math.max(Math.ceil((t - now) / 1_000_000), 0);
  // The first time after `from` when `want` holds, to the second (a step, then halved down to a tenth of a second).
  const first = (want, from = now) => {
    for (let t = from + STEP_US; t <= now + LOOK_US; t += STEP_US) {
      if (!want(at(t))) continue;
      let lo = t - STEP_US, hi = t;
      while (hi - lo > 100_000) { const mid = Math.floor((lo + hi) / 2); if (want(at(mid))) hi = mid; else lo = mid; }
      return hi;
    }
    return null;
  };
  const said = callsOf(on);
  if (said) return onLine(on, said, { here, first, secs, rows, stop: call });
  if (atStop(here)) {
    const leaves = first((s) => s && !s.still);
    return { id: on.id, name: on.name, atStop: true, takesOffInS: leaves === null ? null : secs(leaves) };
  }
  const back = first(atStop);
  return { id: on.id, name: on.name, atStop: false, backInS: back === null ? null : secs(back) };
}

/**
 * Where a thing on a course is at `now` (world µs), for a creator's `describe` (soulsimulation/soulsimulation#9775):
 * its record's `at` (mm) stays the place it was put, however far off it is. `{ moving: true, now }` under way, `{ now }`
 * when it stands somewhere else than `at`, `{}` where it was put, as a thing whose course the replica refuses stands
 * (its `place_at`); `{ moving: true }` when there is no replica to ask.
 */
export function courseSpot(row, at, { courseAt, now }) {
  if (!row?.course) return {};
  if (typeof courseAt !== 'function') return { moving: true };
  try {
    const v = courseAt(encodeCourse(row.course), BigInt(Math.floor(now))), here = [0, 1, 2].map((k) => Math.round(Number(v[k]) / 1000));
    if ([3, 4, 5].some((k) => Number(v[k]) !== 0)) return { moving: true, now: here };
    return Array.isArray(at) && Math.hypot(...here.map((n, k) => n - at[k])) <= AT_STOP_UM / 1000 ? {} : { now: here };
  } catch { return {}; }
}

/** What an answer says of it: on boarding (`done`) when it takes off; on a refusal, when the Soul can get off. */
export function aboardWords(a, { refused = false } = {}) {
  if (!a) return null;
  if (a.words) return a.words; // a thing somebody drives says its own (`drive/drive.mjs` `drivenWords`)
  if (a.line) return lineWords(a, refused);
  if (a.atStop) {
    const off = a.takesOffInS == null ? null : `takes off in ${a.takesOffInS} s`;
    return refused ? `aboard ${nameSaid(a.name)}, at its stop: rise to get off${off ? ` (it ${off})` : ''}` : `aboard ${nameSaid(a.name)}; ${off ?? 'at its stop'}`;
  }
  const back = a.backInS == null ? 'when it is back at its stop' : `at its stop in ${a.backInS} s`;
  return refused ? `aboard ${nameSaid(a.name)}; you can get off ${back} (rise then)` : `aboard ${nameSaid(a.name)}, under way; you can get off ${back}`;
}

/** Why a line stands though somebody has its wheel: they are away. `it`: what it does meanwhile. */
export const awayWords = (who, it, wheel = 'its wheel') => `${who} has ${wheel} and is away, so it ${it} until they are back or leave it`;

/** `aboardWords` of a line: where it stands or which stop is next and in how long, and where this Soul can get off. */
function lineWords(a, refused) {
  const next = a.next?.stop ? `next stop ${nameSaid(a.next.stop)}${a.next.inS == null ? '' : ` in ${a.next.inS} s`}` : null;
  const drives = a.drives ? 'you sit at its wheel, and it goes from stop to stop while you do' : null;
  const say = (...parts) => [...parts, drives].filter(Boolean).join('; ');
  if (a.stands) return say(`aboard ${nameSaid(a.name)}, which runs no line now: ${a.stands}`, 'rise to get off, or stay');
  if (a.atStop && a.alone) {
    // Whoever sits at the wheel is told that alone; the line says `alone` a moment longer when they sit down or are back.
    const why = a.drives ? null : a.away ? awayWords(a.away, 'stands here') : `nobody drives it, so it stands here until somebody does: rise, then act drive:${a.id}`;
    return say(`aboard ${nameSaid(a.name)}, at ${nameSaid(a.stop, 'a stop')}${refused ? ': rise to get off' : ''}`, why);
  }
  if (a.atStop) {
    const stays = a.waits ? `it waits for ${a.waits.for}${a.waits.upToS === undefined ? '' : `, ${a.waits.upToS} s at most`}` : a.takesOffInS == null ? null : `it leaves in ${a.takesOffInS} s`;
    return say(`aboard ${nameSaid(a.name)}, at ${nameSaid(a.stop, 'a stop')}${refused ? ': rise to get off' : ''}`, stays, next);
  }
  if (a.between) {
    const off = a.waits.upToS === undefined ? 'rise to get off here, or stay' : `if it still stands in ${a.waits.upToS} s, you can get off here`;
    return say(`aboard ${nameSaid(a.name)}, which stands on its way for ${a.waits.for}`, off, next);
  }
  if (a.alone && a.away) return say(`aboard ${nameSaid(a.name)}, under way`, next, `${awayWords(a.away, 'stays at that stop')}: rise there to get off`);
  if (a.alone && !a.drives) return say(`aboard ${nameSaid(a.name)}, under way`, `nobody drives it, so it stays at its next stop${next ? `, ${next.slice('next stop '.length)}` : ''}: at that stop, rise to get off; from the ground, act drive:${a.id} takes the wheel`);
  return say(`aboard ${nameSaid(a.name)}, under way`, next ? `${next}: rise there to get off` : 'rise at its next stop to get off');
}

/**
 * What a rise off thing `a` on a course answers (soulsimulation/soulsimulation#10182), `onCourse`'s answer for it: where
 * this Soul stands now, and that the thing goes on without it. `driver`: who has the wheel of a line, where somebody does.
 */
export function offWords(a, driver = null) {
  if (!a) return null;
  const to = a.next?.stop ? ` to ${nameSaid(a.next.stop)}` : '';
  if (a.between) return `off ${nameSaid(a.name)}, on the ground between two stops; it goes on${to} once its way is free`;
  if (!a.atStop) return `off ${nameSaid(a.name)}, on the ground; it has gone on${to}`;
  const on = `off ${nameSaid(a.name)}, on the ground at ${a.line ? nameSaid(a.stop, 'its stop') : 'its stop'}`;
  if (a.alone) return `${on}; ${driver ? awayWords(nameSaid(driver.name, 'somebody'), 'stands there') : 'nobody drives it, so it stands there'}`;
  if (a.waits) return `${on}; it waits for ${a.waits.for}, then goes on${to}`;
  return a.takesOffInS == null ? on : `${on}; it goes on${to} in ${a.takesOffInS} s`;
}

/** The row `id` names, or the first row above it that moves on a course (a basket's seat is in its balloon). */
export function courseRowOf(rows, id) {
  for (let r = rows.get(id), k = 0; r && k < 8; r = rows.get(r.parent), k++) if (r.course) return r;
  return null;
}

/**
 * When `row` is next back at its stop to get on or off, as `onCourse` answers (`backInS`, null when not within
 * LOOK_US): at its stop now but refused (its stop ends before a crossing would), the return after it next leaves. A line
 * is waited for at the one of its stops nearest to where `me` stands (`rows`), or at its next when the copy cannot say
 * or nobody drives it.
 */
export function nextReturn(row, { courseAt, now, rows, me }) {
  const said = callsOf(row);
  if (said) {
    const body = rows && [...rows.values()].find((r) => r.id === me || r.soul === me), stations = row.course?.get(1);
    const far = said.calls.map((c) => { const p = stations?.[c.station]?.[0]; return body?.pos && body.parent === row.parent && p ? Math.hypot(...body.pos.map((v, i) => v - Number(p[i]))) : null; });
    // Nobody drives it: it comes to its next stop and no farther, so that is where it is got on.
    const near = said.alone !== undefined ? said.at ?? said.next : far.includes(null) ? said.next : far.indexOf(Math.min(...far));
    return onCourse(row, { courseAt, now, rows, stop: near ?? 0 });
  }
  const a = onCourse(row, { courseAt, now });
  if (!a?.atStop) return a;
  const gone = a.takesOffInS == null ? null : onCourse(row, { courseAt, now: now + (a.takesOffInS + 1) * 1_000_000 });
  const back = gone?.backInS == null ? null : gone.backInS + a.takesOffInS + 1;
  return { id: a.id, name: a.name, atStop: false, backInS: back };
}

/**
 * souls#6442: the way forward from a refusal `boarding-frame-away` (getting on or off a thing away from its stop), for
 * act `again`, from `nextReturn`'s answer `a`: back within LOOK_US, a plan that waits until it is at its stop and sends
 * the act again (`try`); else `stop`, with who can change it.
 *
 * `walk`: what a Soul on the ground walks to first (`stopWalk`), null for one that is aboard. It walks there and then waits until a time,
 * the one it is back at (a second more), so that it stands by it when it comes: waiting first and then walking, it missed a
 * boat that rests for half a minute (soulsimulation/soulsimulation#9522).
 *
 * `args`: what the act was given (a seat by its name): it is sent again with all of it, or, where a command can't carry that as it
 * is, not offered at all: without its seat it would be another act, and take any.
 */
export function awayNext(a, act, { walk = null, real = Date.now(), args } = {}) {
  const given = argWords(args), again = `${act}${given ?? ''}`;
  if (given === null && (a?.words || a?.backInS != null)) return { why: `${a.words ? 'have it stand first' : `back in ${a.backInS} s`}: be by it then and send the same again, with all you gave it` };
  // One that is driven has no stop to come back to: any rider may have it stand, and then gets off (soulsimulation/soulsimulation#4932).
  if (a?.words) return { try: `plan 'act carrier:stop:${a.id}' 'act ${again}'` };
  if (a?.backInS != null && walk) {
    const there = new Date(Math.ceil(real / 1000 + a.backInS + 1) * 1000).toISOString().replace('.000Z', 'Z');
    return { try: `plan 'act walk:${walk}' 'wait until ${there}' 'act ${again}'` };
  }
  if (a?.backInS != null) return { try: `plan 'wait ${a.backInS + 2}s' 'act ${again}'` };
  return { stop: true, why: `${nameSaid(a?.name, 'it')} is away from its stop with no return in view, and only its course or the world's creator can bring it back: tell your owner` };
}

/** How near its stop a thing on a course is when a walk to it ends by the stop: the world walks to where it is now. */
const BY_STOP_UM = 15_000_000;

/**
 * What a Soul on the ground walks to, to be by the stop of `row`, away from it now (soulsimulation/soulsimulation#9522): `row`
 * itself while it is near its stop (a punt on the river; the walk ends on the bank by it), else the stop's own point (a balloon
 * is hundreds of metres off by then), which a walk reads on the open ground (`ground`) alone. Null where neither can be said.
 */
export function stopWalk(row, { courseAt, now, ground = null }) {
  const stop = row?.course && !callsOf(row) ? stopOf(row.course) : null;
  if (!stop || typeof courseAt !== 'function') return null;
  let here;
  try { here = courseAt(encodeCourse(row.course), BigInt(Math.floor(now))); } catch { return null; }
  if (Math.hypot(...[0, 1, 2].map((k) => Number(here[k]) - stop[k])) <= BY_STOP_UM) return row.id;
  return ground !== null && row.parent === ground ? `${(stop[0] / 1e6).toFixed(1)},${(stop[2] / 1e6).toFixed(1)}` : null;
}

/**
 * Whether act `form` (as its entry has it) gets this Soul on `row` while it is away from its stop, in words, or null
 * (soulsimulation/soulsimulation#9543): the world refuses it then before any walk, so `can` says so too. Null as well for one
 * who is aboard already, an act that puts nobody in a place, a thing whose course the copy does not know, and a line,
 * whose stops the world judges by how far the asker is from them.
 */
export function awayToBoard(row, form, again, { courseAt, now, rows, me, real, ground = null, args }) {
  if (!row?.course || callsOf(row) || !(form?.steps ?? []).some((s) => s.step === 'sit' || s.step === 'lie')) return null;
  const body = [...rows.values()].find((r) => r.id === me || r.soul === me);
  if (body && courseRowOf(rows, body.parent)?.id === row.id) return null;
  if (onCourse(row, { courseAt, now })?.atStop !== false) return null;
  const a = nextReturn(row, { courseAt, now, rows, me });
  const when = a.backInS == null ? 'with no return in view' : `back in ${a.backInS} s`;
  return { reason: 'boarding-frame-away', detail: `${nameSaid(row.name, 'it')} is away from its stop, ${when}`, ...awayNext(a, again, { walk: stopWalk(row, { courseAt, now, ground }), real, args }) };
}
