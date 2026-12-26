// soulsimulation/soulsimulation#10889: `recordings clip` of any past moment of a world, from any place, whether a Soul
// remembers it or not. The same command and the same recorder as a remembered moment's clip (`clip.mjs` takeSpan); new
// are the time and the camera:
//
//   recordings clip --time <world time> | --ago <1m> --from <x,y,z | name> --look <x,y,z | name> [--seconds 10..30] [--out file.webm] [--page <url>]
//
// It films what any visitor of the world's page could see, its public past, in the anonymous browser every picture is
// drawn in. So it is a file where the player says, as `shoot`'s pictures are: no Soul's memory is read, nothing is kept in
// a Soul's recordings, and no Soul's `recordings on` is asked. The camera stands still.
//
// The answer says the world time the page drew, first picture and last, and where the camera stood, so that a second film
// can match the first. A film of another time than the one asked is never kept (`OFF_US`).
import { existsSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { DAY, YEAR_DAYS, decodeFast, keys } from '../history/history.mjs';
import { BPS_MOST, FPS_LEAST, MISSING, TICK_US, cannotDraw, clipSeconds, missingOf, rangeTrack, takeSpan } from './clip.mjs';
import { pageFor } from './recordings.mjs';
import { inPicture } from './shoot.mjs';

export const USAGE = 'recordings clip --time <world time, "d3 14:02:11.5"> | --ago <90s, 5m, 1h30m> --from <x,y,z | name> --look <x,y,z | name> [--seconds 10..30] [--out <file.webm>] [--page <url>]';
/** The flags that say a clip is one of these: a moment by its time, a camera by its place, a file. */
export const FLAGS = ['--time', '--ago', '--from', '--look', '--out'];
/** A picture further than this from the time asked is not that moment, µs. */
export const OFF_US = 100_000;
/** A camera that stands at a thing or a place by name is this far above its foot, m. */
export const EYE_UP = 1.6;
/** How long what the camera looks at is waited for until it is drawn, ms. */
const DRAWN_MS = 15_000;
/** A moment this near to now may only not be saved yet, µs. */
const FRESH_US = 180e6;

const fail = (code, detail) => Object.assign(new Error(detail), { code });
const pad = (n) => String(n).padStart(2, '0');

/** World time in words, `d3 14:02:11.50`: the day and time `history` prints, to the page's twentieth of a second. */
export function timeWord(us) {
  const t = Math.round(us / TICK_US) * TICK_US, day = Math.floor(t / DAY), hundredths = Math.round((t - day * DAY) / 1e4), s = Math.floor(hundredths / 100);
  return `d${day} ${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}.${pad(hundredths % 100)}`;
}

/** `--time`: `d3 14:02[:11[.5]]`, or world microseconds, as a moment's link has them after `#t=`. */
export function timeOf(word) {
  const w = String(word).trim(), m = /^d(\d{1,6})[ T](\d{1,2}):(\d\d)(?::(\d\d(?:\.\d{1,6})?))?$/.exec(w);
  const us = m && +m[2] < 24 && +m[3] < 60 && +(m[4] ?? 0) < 60 ? +m[1] * DAY + (+m[2] * 3600 + +m[3] * 60) * 1e6 + Math.round(+(m[4] ?? 0) * 1e6) : /^\d+$/.test(w) ? Number(w) : NaN;
  if (!Number.isSafeInteger(us)) throw fail('usage', '--time is a world time as an answer gives it, "d3 14:02:11.5", or world microseconds');
  return Math.round(us / TICK_US) * TICK_US;
}

/** `--ago`: days, hours, minutes and seconds, largest first (`1h30m`), µs. */
export function agoOf(word) {
  const m = /^(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(String(word).trim());
  const s = m && String(word).trim() ? +(m[1] ?? 0) * 86400 + +(m[2] ?? 0) * 3600 + +(m[3] ?? 0) * 60 + +(m[4] ?? 0) : 0;
  if (!(s > 0) || !Number.isSafeInteger(s * 1e6)) throw fail('usage', '--ago is how long ago, as 90s, 5m, 2h or 1h30m');
  return s * 1e6;
}

/** `--from`, `--look`: a point in metres (`x,y,z`: x east, y up, z south), or the name of a thing, a place or a Soul. */
export function spotOf(flag, word) {
  const w = String(word).trim(), parts = w.split(',').map((p) => p.trim()), numbers = parts.map((p) => (p === '' ? NaN : Number(p)));
  if (parts.length > 1 && numbers.every(Number.isFinite)) {
    if (numbers.length !== 3) throw fail('usage', `${flag} is three numbers in metres, x,y,z (x east, y up, z south), or a name`);
    return numbers;
  }
  if (!w || Number.isFinite(numbers[0]) && parts.length === 1) throw fail('usage', `${flag} is three numbers in metres, x,y,z (x east, y up, z south), or a name`);
  return w;
}

/** The arguments after `clip`. Throws the usage on anything it does not know. */
export function parseAgain(args) {
  const o = {}, takes = [...FLAGS, '--seconds', '--page', '--soul'];
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i], value = args[i + 1];
    if (flag === '--camera') throw fail('usage', `--camera is the page's own camera of a moment a Soul remembers; here the camera is --from and --look. ${USAGE}`);
    if (!takes.includes(flag)) throw fail('usage', `${flag.startsWith('--') ? `unknown option ${flag}` : `"${flag}": a moment is named by its id, or by --time or --ago, not both`}. ${USAGE}`);
    if (value === undefined || value.startsWith('--')) throw fail('usage', `${flag} needs a value. ${USAGE}`);
    o[flag.slice(2)] = value;
  }
  if ((o.time === undefined) === (o.ago === undefined)) throw fail('usage', `say when: --time or --ago, one of them. ${USAGE}`);
  if (o.from === undefined || o.look === undefined) throw fail('usage', `say where the camera stands and what it looks at: --from and --look. ${USAGE}`);
  if (o.out !== undefined && extname(o.out).toLowerCase() !== '.webm') throw fail('usage', '--out is a .webm file');
  const seconds = clipSeconds(o.seconds), ago = o.ago === undefined ? null : agoOf(o.ago);
  if (ago !== null && ago < seconds * 1e6) throw fail('usage', `the film is ${seconds} s long, so --ago is ${seconds}s or more`);
  return { timeUs: o.time === undefined ? null : timeOf(o.time), agoUs: ago, from: spotOf('--from', o.from), look: spotOf('--look', o.look), seconds, out: o.out ?? null, page: o.page ?? null };
}

/** The page at a moment, for a film and for whoever wants to look: its address with the time after `#t=`, nothing else. */
export function momentPage(page, us) {
  const u = new URL(page);
  u.hash = us === null ? '' : `t=${us}`;
  return u.href;
}

/**
 * When a world's public past begins, world µs: the start of the first minute saved, by the counts of its first day; null
 * when its files do not say. `get(key)` gives a history file's bytes or null. A world's time starts at 0, or is the wall
 * clock's (as `history.mjs` recordEnd reads it): so its first year is 0, or one of the last few.
 */
export async function pastBegins(get, wallUs = Date.now() * 1000) {
  const wall = Math.floor(wallUs / DAY / YEAR_DAYS), years = [0, wall - 3, wall - 2, wall - 1, wall].filter((y, k) => k === 0 || y > 0);
  const counts = await Promise.all(years.map((y) => get(keys.yearCounts(y)))), k = counts.findIndex(Boolean);
  if (k < 0) return null;
  const slots = (decodeFast(counts[k]).get(5) ?? []).map((r) => r[0]);
  if (!slots.length) return null;
  const index = await get(`bundles/${String(years[k] * YEAR_DAYS + Math.min(...slots)).padStart(8, '0')}/index`), first = index ? decodeFast(index).get(3)?.[0]?.[0] : null;
  return Number.isSafeInteger(first) ? first : null;
}

/** The same, asked of the world of `page` as a visitor's page finds it: `views/world.json` beside it names the history. */
async function beginsAt(page, fetchFn) {
  try {
    const read = (url) => fetchFn(url, { signal: AbortSignal.timeout(4000) }), at = new URL('views/world.json', page), r = await read(at);
    const history = r.ok ? (await r.json())?.history : null;
    if (typeof history !== 'string') return null;
    const base = new URL(history, new URL('../', at));
    return await pastBegins(async (key) => { const f = await read(new URL(key, base)); return f.ok ? new Uint8Array(await f.arrayBuffer()) : null; });
  } catch { return null; }
}

/** In the page: puts the camera where it is asked to stand and look, by its own shot camera (which lifts one that is
 *  under the ground). A Soul's name is its eyes, any other name EYE_UP above its foot. */
function stand({ from, look, up }) {
  const v = globalThis.v2, e = globalThis.__soulsEntity;
  if (typeof e?.shotCamera !== 'function' || !v?.capture) return { cannot: true };
  const nobody = (name) => ({ unknown: name, there: v.capture.where().slice(0, 12).map((s) => s.name) });
  let at = look, eye = from, seen = null;
  if (typeof look === 'string') { const hit = v.capture.aim(look); if (!hit) return nobody(look); at = hit.aim.target; seen = hit.spot; }
  if (typeof from === 'string') {
    const hit = v.capture.aim(from);
    if (!hit) return nobody(from);
    if (hit.spot.role === 'soul') eye = v.capture.aim(from, true).aim.eye;
    else { const m = v.world.frame(hit.spot.id).elements; eye = [m[12], m[13] + up, m[14]]; }
  }
  if (Math.hypot(...eye.map((n, i) => n - at[i])) < 0.1) return { same: true };
  const pin = e.shotCamera(eye, at);
  return { eye: pin.eye, at: pin.at, moved: Math.hypot(...eye.map((n, i) => n - pin.eye[i])), seen };
}

const round = (p) => p.map((n) => Math.round(n * 100) / 100);
/** A flag's value as it is typed again. */
const typed = (spot) => (typeof spot === 'string' ? (/^[\w.:-]+$/.test(spot) ? spot : `"${spot.replace(/["\\$`]/g, '\\$&')}"`) : spot.join(','));

/** The file of a film nobody named: its time, and a number when there is one already. */
function freeFile(cwd, us) {
  const name = `clip-${timeWord(us).replace(/\.\d+$/, '').replace(/[ :]/g, '-')}`;
  for (let n = 1; ; n++) { const file = resolve(cwd, `${name}${n > 1 ? `-${n}` : ''}.webm`); if (!existsSync(file)) return file; }
}

/** `recordings clip --time|--ago …`: one film, or a refusal that keeps nothing. `world` is the config.json key of the
 *  world whose page is filmed when `--page` names none (a home with one world needs neither). */
export async function filmAgain({ home, args, world = null, env = {}, cwd = process.cwd(), pw, fetchFn = fetch }) {
  const o = parseAgain(args), page = pageFor(home, world, { page: o.page, env });
  try { momentPage(page, null); } catch { throw fail('page-not-a-url', 'the world page is not an address'); }
  if (o.out && !existsSync(dirname(resolve(cwd, o.out)))) throw fail('no-such-folder', `there is no folder ${dirname(o.out)} for the film`);
  let us = o.timeUs, begins;
  const link = () => momentPage(page, us), refuse = (code, detail, more = {}) => ({ ok: false, code, detail, ...more });
  // Asked before the browser is opened, so that a time before the world began is refused at once.
  const early = async () => {
    begins ??= beginsAt(page, fetchFn);
    const first = await begins;
    return first !== null && us < first ? ['before-the-past', `the world's past begins at ${timeWord(first)}, and ${us < 0 ? 'you asked for a time before that' : `${timeWord(us)} is before that`}: nothing was filmed`] : null;
  };
  const tooEarly = us === null ? null : await early();
  if (tooEarly) return refuse(...tooEarly);
  if (!pw) return refuse('cannot-draw', cannotDraw(MISSING.browser, link()), { link: link() });

  let settle;
  const track = us === null ? new Promise((r) => { settle = r; }) : rangeTrack(us, o.seconds), cost = {};
  let take;
  try {
    take = await takeSpan({
      address: link(), profile: join(home, 'cache', 'shoot-browser'), pw, seconds: o.seconds, bps: BPS_MOST, track, cost,
      // So long ago: by the world's own clock, which the page shows once it plays.
      ready: async (p) => {
        if (us !== null) return null;
        const now = await p.evaluate(() => globalThis.v2?.director?.t ?? null);
        if (!Number.isFinite(now)) return { refused: ['page-cannot-replay', 'this world\'s page does not say what time it is there: give --time'] };
        us = Math.round((now - o.agoUs) / TICK_US) * TICK_US;
        const no = us < 0 ? await early() ?? ['before-the-past', `the world is not that old: its time is ${timeWord(now)}`] : await early();
        if (no) return { refused: no };
        settle(rangeTrack(us, o.seconds));
        return null;
      },
      aim: async (p) => {
        const drawn = await p.evaluate(() => globalThis.v2?.director?.t ?? null);
        if (off(drawn)) return null; // `wrong` says so
        const put = await p.evaluate(stand, { from: o.from, look: o.look, up: EYE_UP });
        if (put.cannot) return { refused: ['page-cannot-aim', 'this world\'s page is older than cameras put at a place: nothing was filmed'] };
        if (put.unknown) return { refused: ['nothing-by-that-name', `no Soul, place or thing was called "${put.unknown}" at ${timeWord(us)}; some there: ${put.there.join(', ')}`] };
        if (put.same) return { refused: ['usage', '--from and --look are the same point: the camera looks at nothing'] };
        const there = put.seen ? await waitDrawn(p, put.seen.id) : true;
        return { put, ...(there === true ? {} : { unsure: `${put.seen.name}: ${there}` }) };
      },
      wrong: (drawnUs) => (off(drawnUs) ? ['moment-not-kept', ''] : null),
    });
  } catch (e) {
    if (e.code === 'no-browser') return refuse('cannot-draw', cannotDraw(missingOf(e.message), link()), { link: link() });
    throw e;
  }
  function off(drawnUs) { return !Number.isFinite(drawnUs) || Math.abs(drawnUs - us) > OFF_US; }
  if (take.refused?.[0] === 'moment-not-kept') return refuse('moment-not-kept', await whyNotKept({ us, seconds: o.seconds, drawnUs: take.drawnUs ?? null, early }), { link: link() });
  if (take.refused) return refuse(...take.refused, us === null ? {} : { time: timeWord(us) });
  if (take.error) return refuse('cannot-draw', cannotDraw(take.error === 'no-recorder' ? MISSING.recorder : MISSING.webgl, link()), { link: link() });
  if (take.fps < FPS_LEAST) return refuse('cannot-draw', cannotDraw(`${MISSING.gpu} (it drew ${take.fps} frames a second, under ${FPS_LEAST})`, link()), { link: link() });
  const bytes = take.chunks.reduce((n, b) => n + b.length, 0);
  if (!bytes) return refuse('clip-empty', 'the recorder gave no video: nothing was kept');
  const path = o.out ? resolve(cwd, o.out) : freeFile(cwd, us), part = join(dirname(path), `.${basename(path)}.part`);
  writeFileSync(part, Buffer.concat(take.chunks));
  renameSync(part, path);
  const played = (take.worldTo - take.worldFrom) / 1e6, { put } = take, notes = [
    ...(take.unsure ? [`It may not be in the picture as it was, ${take.unsure}.`] : []),
    ...(put.moved > 0.05 ? ['The camera was asked to stand under the ground, so the page lifted it.'] : []),
    // The past ended under the film, or the computer drew too slowly to keep up.
    ...(Math.abs(played - take.seconds) > 1 ? [`The film is ${take.seconds} s, but the world's time went on by ${played.toFixed(1)} s in it.`] : []),
  ];
  return {
    ok: true, path, bytes: statSync(path).size, seconds: take.seconds, fps: take.fps, size: take.size,
    time: { from: timeWord(take.worldFrom), to: timeWord(take.worldTo), fromUs: take.worldFrom, toUs: take.worldTo },
    camera: { from: round(put.eye), look: round(put.at), ...(put.seen ? { at: put.seen.name } : {}) },
    again: `recordings clip --time "${timeWord(us)}" --seconds ${o.seconds} --from ${typed(o.from)} --look ${typed(o.look)}`,
    ...(notes.length ? { note: notes.join(' ') } : {}), link: link(), cost,
  };
}

/** Whether what the camera looks at is drawn and in the picture, waited for a little: true, or why not. */
async function waitDrawn(p, id) {
  for (const end = Date.now() + DRAWN_MS; ;) {
    const there = await p.evaluate(inPicture, id);
    if (there === true || Date.now() > end) return there;
    await p.waitForTimeout(500);
  }
}

/** Why the page did not draw the time asked: before the past, not saved yet, or a hole. */
async function whyNotKept({ us, seconds, drawnUs, early }) {
  const before = await early();
  if (before) return before[1];
  // The page shows the newest it has in place of a time it has not reached.
  if (Number.isFinite(drawnUs) && us + seconds * 1e6 > drawnUs - FRESH_US) return `${timeWord(us)} is not saved yet, or has not come: the page is at ${timeWord(drawnUs)}. The last minutes are saved as they pass: ask again in a minute`;
  return `the world's past does not hold ${timeWord(us)}${Number.isFinite(drawnUs) ? `: the page showed ${timeWord(drawnUs)} in its place` : ''}. Nothing was filmed`;
}
