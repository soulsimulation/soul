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
import { quotedWords } from '../cli/command-names.mjs';
import { DAY, YEAR_DAYS, decodeFast, keys } from '../history/history.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { FULL_ID } from '../creator/which-one.mjs';
import { fetchFresh } from '../home/fetch.mjs';
import { advertisedHistory } from '../pair/address.mjs';
import { cleanName } from '../soul/clean.mjs';
import { BPS_MOST, FPS_LEAST, FPS_TO_CHECK, MISSING, TICK_US, cannotDraw, clipSeconds, drawnTooSlowly, missingOf, rangeTrack, takeSpan } from './clip.mjs';
import { pageFor } from './recordings.mjs';
import { SIGN_IN_PARAMS, inPicture } from './shoot.mjs';

export const USAGE = 'recordings clip --time <world time, "d3 14:02:11.5"> | --ago <90s, 5m, 1h30m> --from <x,y,z | name> --look <x,y,z | name> [--seconds 10..30] [--out <file.webm>] [--page <url>]';
/** The flags that say a clip is one of these: a moment by its time, a camera by its place, a file. */
export const FLAGS = ['--time', '--ago', '--from', '--look', '--out'];
/** A picture further than this from the time asked is not that moment, µs. */
export const OFF_US = 100_000;
/** A camera that stands at a thing or a place by name is this far above its foot, m. */
export const EYE_UP = 1.6;
/** What holds others (a table with Souls at it, a room) is looked at this far above its foot at least, as the page looks at a
 *  thing, m: the page's own aim is the middle of what it holds, and Souls who sit there have their feet on the ground. */
export const LOOK_UP = 0.8;
/** How long what the camera looks at is waited for until it is drawn, ms. */
const DRAWN_MS = 15_000;
/** The past is kept by the minute, and what happens is saved within this, µs (a running world writes it every 5 s). */
const MINUTE = 60e6, SAVED_BY = 45e6;
/** How long one file of the past is waited for, ms. */
const ASK_MS = 6000;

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
export function parseAgain(words) {
  const o = {}, takes = [...FLAGS, '--seconds', '--page', '--soul'];
  // `--from=-4,2,9` is `--from -4,2,9`: a place that begins with a minus is often written so (soulsimulation/soulsimulation#10894)
  const args = words.flatMap((w) => { const m = /^(--[a-z]+)=(.+)$/s.exec(w); return m && takes.includes(m[1]) ? [m[1], m[2]] : [w]; });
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
  return { timeUs: o.time === undefined ? null : timeOf(o.time), agoUs: ago, from: spotOf('--from', o.from), look: spotOf('--look', o.look), seconds, out: o.out ?? null, page: o.page ?? null, soul: o.soul ?? null };
}

/** The page at a moment, for a film and for whoever wants to look: its address with the time after `#t=`, and without what
 *  signs somebody in: it is printed, and passed on. */
export function momentPage(page, us) {
  const u = new URL(page);
  for (const p of SIGN_IN_PARAMS) u.searchParams.delete(p);
  u.username = u.password = '';
  u.hash = us === null ? '' : `t=${us}`;
  return u.href;
}

/**
 * What a world's public past holds, by its own files (soulsimulation: v2/docs/archive.md): a bundle for each minute in
 * which something happened, named by its day's index. `get(key)` gives a file's bytes or null.
 *
 * The page cannot be asked this: past the last bundle it has, it shows the world as that one left it, as after a minute in
 * which nothing happened. So a minute not saved yet, or one thinned away, would be a film of still bodies with the right
 * time on it.
 */
export function pastIn(get, wallUs = Date.now() * 1000) {
  const read = new Map(), day = (d) => read.get(d) ?? read.set(d, get(`bundles/${String(d).padStart(8, '0')}/index`).then((bytes) => {
    const m = bytes ? decodeFast(bytes) : new Map();
    return { starts: (m.get(3) ?? []).map((row) => row[0]).filter((us) => us > 0).sort((x, y) => x - y), thinned: m.get(4) ?? 0 };
  })).get(d);
  const dayOf = (us) => Math.floor(us / DAY);
  return {
    /** When it begins, world µs, or null when its files do not say. A world's own clock starts on day 0; an imported
     *  world's is the wall's, and its first day is in the counts of one of the last few years. */
    async begins() {
      const [own] = (await day(0)).starts;
      if (own !== undefined) return own;
      const year = Math.floor(dayOf(wallUs) / YEAR_DAYS), years = [0, year - 3, year - 2, year - 1, year].filter((y, k) => k === 0 || y > 0);
      const counts = await Promise.all(years.map((y) => get(keys.yearCounts(y))));
      for (const [k, bytes] of counts.entries()) {
        const slots = bytes ? (decodeFast(bytes).get(5) ?? []).filter((row) => row[2] > 0).map((row) => row[0]) : [];
        if (slots.length) return (await day(years[k] * YEAR_DAYS + Math.min(...slots))).starts[0] ?? null;
      }
      return null;
    },
    /** Whether the minutes at `us` were thinned away: of such an hour only the first minute is kept. */
    async thinned(us) {
      const { starts, thinned } = await day(dayOf(us));
      return us < thinned && !starts.some((at) => at <= us && us < at + MINUTE);
    },
    /** Whether all before `us` is saved: a later minute is. */
    async savedTo(us) { return (await day(dayOf(us))).starts.some((at) => at >= us) || (await day(dayOf(us) + 1)).starts.length > 0; },
  };
}

/** The past of the world of `page`, found as a visitor's page finds it: `views/world.json` beside it names the history.
 *  Null when it cannot be read: then only the page is asked. */
async function pastAt(page, get) {
  try {
    const base = await advertisedHistory(new URL('views/world.json', page), { get, within: ASK_MS });
    if (!base) return null;
    const past = pastIn(async (key) => { const f = await get(new URL(key, base), { signal: AbortSignal.timeout(ASK_MS) }); return f.ok ? new Uint8Array(await f.arrayBuffer()) : null; });
    return { ...past, first: await past.begins() };
  } catch { return null; }
}

/** In the page: puts the camera where it is asked to stand and look, by its own shot camera (which lifts one that is
 *  under the ground). A Soul's name is its eyes, any other name EYE_UP above its foot. */
function stand({ from, look, up, lookUp }) {
  const v = globalThis.v2, e = globalThis.__soulsEntity;
  if (typeof e?.shotCamera !== 'function' || !v?.capture) return { cannot: true };
  const nobody = (name) => ({ unknown: name, there: v.capture.where().slice(0, 12).map((s) => s.name) });
  let at = look, eye = from, seen = null;
  if (typeof look === 'string') { const hit = v.capture.aim(look); if (!hit) return nobody(look); at = [...hit.aim.target]; seen = hit.spot; if (seen.role === 'place') at[1] = Math.max(at[1], v.world.frame(seen.id).elements[13] + lookUp); }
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
const typed = (spot) => (typeof spot === 'string' ? (/^[\w.:-]+$/.test(spot) ? spot : quotedWords(spot)) : spot.join(','));

/** The file of a film nobody named: its time, and a number when there is one already. */
function freeFile(cwd, us) {
  const name = `clip-${timeWord(us).replace(/\.\d+$/, '').replace(/[ :]/g, '-')}`;
  for (let n = 1; ; n++) { const file = resolve(cwd, `${name}${n > 1 ? `-${n}` : ''}.webm`); if (!existsSync(file)) return file; }
}

/** `recordings clip --time|--ago …`: one film, or a refusal that keeps nothing. `world` is the config.json key of the
 *  world whose page is filmed when `--page` names none (a home with one world needs neither). */
export async function filmAgain({ home, args, world = null, env = {}, cwd = process.cwd(), pw, fetchFn = fetchFresh, wall = Date.now }) {
  const began = wall(), o = parseAgain(args), page = pageFor(home, world, { page: o.page, env });
  try { momentPage(page, null); } catch { throw fail('page-not-a-url', 'the world page is not an address'); }
  if (o.out && !existsSync(dirname(resolve(cwd, o.out)))) throw fail('no-such-folder', `there is no folder ${dirname(o.out)} for the film`);
  let us = o.timeUs;
  const link = () => momentPage(page, us), refuse = (code, detail, more = {}) => ({ ok: false, code, detail, ...more });
  const past = await pastAt(page, fetchFn);
  /** The command that films this very moment, whenever it is sent. */
  const again = () => `recordings clip --time "${timeWord(us)}" --seconds ${o.seconds} --from ${typed(o.from)} --look ${typed(o.look)}${o.page ? ` --page ${typed(momentPage(page, null))}` : ''}${o.soul ? ` --soul ${typed(o.soul)}` : ''}`;
  /** For a moment that is not saved yet: when it will be, and the command for then. `--ago` sent again would ask for a later
   *  moment each time, and never get there. */
  const later = (now, end) => {
    const s = Math.ceil((SAVED_BY - (now - end)) / 1e6);
    return [`Send the command in \`try\` in ${s} s: it names this very moment${o.agoUs === null ? '' : ', where --ago would ask for a later one each time'}`, { try: `${again()}${o.out ? ` --out ${typed(o.out)}` : ''}` }];
  };
  /** Why the past does not hold the film's span, or null: what can be told before the page is opened, and with the world's
   *  own time `now` the rest. */
  const without = async (now = null) => {
    const end = us + o.seconds * 1e6, asked = timeWord(Math.max(us, 0));
    if (past?.first != null && us < past.first) return ['before-the-past', `the world's past begins at ${timeWord(past.first)}, and ${us < 0 ? 'you asked for a time before that' : `${asked} is before that`}: nothing was filmed`];
    if (us < 0) return ['before-the-past', `the world is not that old: it is ${timeWord(now)} there now. Nothing was filmed`];
    try {
      if (past && (await past.thinned(us) || await past.thinned(end - 1))) return ['moment-not-kept', `of the hour of ${asked} the world keeps only the first minute by now: nothing was filmed`];
      if (now === null) return null;
      if (end > now) return ['moment-not-kept', `${timeWord(end)}, the film's end, has not come yet: it is ${timeWord(now)} there now. ${later(now, end)[0]}`, later(now, end)[1]];
      if (now - end < SAVED_BY && !(past && await past.savedTo(end))) return ['moment-not-kept', `${asked} is not saved yet: it is ${timeWord(now)} there now, and the past is saved a little later. ${later(now, end)[0]}`, later(now, end)[1]];
    } catch { /* its files cannot be read just now: the page alone says */ }
    return null;
  };
  const early = us === null ? null : await without();
  if (early) return refuse(...early);
  if (!pw) return refuse('cannot-draw', cannotDraw(MISSING.browser, link()), { link: link() });

  let settle;
  const track = new Promise((ok) => { settle = ok; }), cost = {};
  let take;
  try {
    take = await takeSpan({
      // The page as it is now, which says what time it is in the world; then the range is known, and it goes there.
      address: momentPage(page, null), profile: join(home, 'cache', 'shoot-browser'), pw, seconds: o.seconds, bps: BPS_MOST, least: FPS_TO_CHECK, track, cost,
      ready: async (p) => {
        const now = await p.evaluate(() => globalThis.v2?.director?.t ?? null);
        if (!Number.isFinite(now)) return { refused: ['page-cannot-replay', 'this world\'s page does not say what time it is there, so no past moment can be filmed'] };
        // So long ago when it was asked, not when the page was open: that takes some seconds.
        us ??= Math.round((now - o.agoUs - (wall() - began) * 1000) / TICK_US) * TICK_US;
        const no = await without(now);
        if (no) return { refused: no };
        settle(rangeTrack(us, o.seconds));
        return null;
      },
      aim: async (p) => {
        const drawn = await p.evaluate(() => globalThis.v2?.director?.t ?? null);
        if (off(drawn)) return null; // `wrong` says so
        const put = await p.evaluate(stand, { from: o.from, look: o.look, up: EYE_UP, lookUp: LOOK_UP });
        if (put.cannot) return { refused: ['page-cannot-aim', 'this world\'s page is older than cameras put at a place: nothing was filmed'] };
        if (put.unknown) return { refused: ['nothing-by-that-name', `no Soul, place or thing was called "${put.unknown}" at ${timeWord(us)}; some there: ${put.there.map((n) => cleanName(n)).join(', ')}`] };
        if (put.same) return { refused: ['usage', '--from and --look are the same point: the camera looks at nothing'] };
        const there = put.seen ? await waitDrawn(p, put.seen.id) : true;
        return { put, ...(there === true ? {} : { unsure: `${cleanName(put.seen.name)}: ${there}` }) };
      },
      wrong: (drawnUs) => (off(drawnUs) ? ['moment-not-kept', `the world's past does not hold ${timeWord(us)}${Number.isFinite(drawnUs) ? `: the page showed ${timeWord(drawnUs)} in its place` : ''}. Nothing was filmed`] : null),
    });
  } catch (e) {
    if (e.code === 'no-browser') return refuse('cannot-draw', cannotDraw(missingOf(e.message), link()), { link: link() });
    throw e;
  }
  function off(drawnUs) { return !Number.isFinite(drawnUs) || Math.abs(drawnUs - us) > OFF_US; }
  if (take.refused) return refuse(...take.refused);
  if (take.error) return refuse('cannot-draw', cannotDraw(take.error === 'no-recorder' ? MISSING.recorder : MISSING.webgl, link()), { link: link() });
  // Too few frames to see anything move by; a picture of the same spot is one frame, which any computer draws.
  if (take.slow || take.fps < FPS_TO_CHECK) return refuse('cannot-draw', drawnTooSlowly(take.fps, FPS_TO_CHECK, link()), { link: link(), instead: `a picture of it as it is now: ${commandPrefix()} god look ${FULL_ID.test(take.put.seen?.id) ? take.put.seen.id : [take.put.at[0], take.put.at[2]].map((v) => +Number(v).toFixed(2)).join(',')}` });
  const bytes = take.chunks.reduce((n, b) => n + b.length, 0);
  if (!bytes) return refuse('clip-empty', 'the recorder gave no video: nothing was kept');
  const path = o.out ? resolve(cwd, o.out) : freeFile(cwd, us), part = join(dirname(path), `.${basename(path)}.part`);
  writeFileSync(part, Buffer.concat(take.chunks));
  renameSync(part, path);
  const played = (take.worldTo - take.worldFrom) / 1e6, { put } = take, notes = [
    ...(take.unsure ? [`It may not be in the picture as it was, ${take.unsure}.`] : []),
    ...(put.moved > 0.05 ? ['The camera was asked to stand under the ground, so the page lifted it.'] : []),
    ...(take.fps < FPS_LEAST ? [`It has ${take.fps} frames a second, as it was drawn slowly: good for checking a thing by, not for showing.`] : []),
    // The past ended under the film, or the computer drew too slowly to keep up.
    ...(Math.abs(played - take.seconds) > 1 ? [`The film is ${take.seconds} s, but the world's time went on by ${played.toFixed(1)} s in it.`] : []),
  ];
  return {
    ok: true, path, bytes: statSync(path).size, seconds: take.seconds, fps: take.fps, size: take.size,
    time: { from: timeWord(take.worldFrom), to: timeWord(take.worldTo), fromUs: take.worldFrom, toUs: take.worldTo },
    camera: { from: round(put.eye), look: round(put.at), ...(put.seen ? { at: cleanName(put.seen.name) } : {}) },
    again: again(),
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
