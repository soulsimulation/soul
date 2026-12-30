// K57 (soulsimulation/soulsimulation#6209; docs/design/multi-soul-director.md section 8): `recordings clip`, a short clip of a
// past moment, from the world's public history, made on this machine after the fact. A still (K35, `recall.mjs`) is one
// picture; a clip is the same moment played: one uncut take at the world's own speed, 10 to 30 seconds.
//
//   recordings clip <record id> | <moments row id> [--seconds 10..30] [--camera follow|wide|broadcast] [--page <url>] [--soul <id>]
//
// How (the finding, in the pull request): the repository's launch-video tools record a past span on the world's page
// with `?track=<same-origin path>` (a `souls-shot/1` range: the page cues it paused on its first tick and plays it at
// the world's speed on `__soulsShot.play()`), recording the canvas with the page's own MediaRecorder. That part is
// plain browser work and is carried here: the client serves the track to the page itself (a route in its own headless
// browser, never a file on the world's site), copies each drawn frame of the world's canvas, and keeps the recorder's
// WebM as it comes (no ffmpeg needed). The tools' camera planner (@souls/camera's pathfinder, the world's solids from
// its stream and its people from its history) is TypeScript across the engine's viewer and is not carried: the camera
// is K35's, fixed on the Soul as it was at the moment (else on the place from above its corner), held through the take
// by the page's shot pin.
//
// souls#6306: `--camera` names one of the page's own cameras in the track instead of the fixed pose (souls#6515's
// `camera` field): `follow` the moment's Soul (its body), `wide` the page's fixed wide framing of the moment's place,
// `broadcast` the page's own director over the range. The page says which camera it set (the canvas's
// `data-camera-shot`); a Follow whose body the page did not draw is filmed wide, and the answer says so. A page older
// than the field refuses the file: the clip is then filmed with the fixed camera, once, and the answer says which camera
// was asked and which used. The client carries no camera planner.
//
// The clip is kept in the Soul's `recordings/` (`clips` in its index, `recordings.mjs`), only after the owner's yes,
// within the same limit as the stills; over it, the oldest made go first, and a clip that alone is larger is not kept.
// Where this machine cannot draw it (no headless browser, no WebGL, no recorder, or too few frames a
// second), the answer says what is missing in one sentence and gives the moment's link.
import { mkdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readLog } from '../soul/digest.mjs';
import { settle, withWorld } from './shoot.mjs';
import { byItself } from '../home/lock.mjs';
import { clipFileOf, momentAddress, momentOf, noteRefusal, pageFor, prune, readRecordings, recordingsDir, summaryOf, writeRecordings } from './recordings.mjs';

/** A clip's length, seconds: by default, and the least and most asked. */
export const SECONDS = 10, SECONDS_LEAST = 10, SECONDS_MOST = 30;
/** The take's picture, pixels (720p). */
export const SIZE = [1280, 720];
/** One take tick of the page's history, µs (`#t=` moments and a track's ticks). */
export const TICK_US = 50_000;
/** A take below this many frames a second is not kept. */
export const FPS_LEAST = 15;
/** The fewest frames a second at which a film still serves to check a thing by, though not to be shown (`again.mjs`). */
export const FPS_TO_CHECK = 5;
/** The recorder's bits a second: at most, at least, and the share of the limit one clip may take. */
export const BPS_MOST = 4_000_000, BPS_LEAST = 500_000;
const SHARE = 0.8;
/** The page's same-origin paths the client's browser answers itself: the track, and the recorder's chunks. */
export const TRACK_PATH = '/__soul/clip-track.json', CHUNK_PATH = '/__soul/clip-chunk';
/** The page's field of view; the track's pose is replaced by the shot pin, so only this of it shows. */
const FOV = 45;
/** In the page before its own scripts: WebGL keeps its drawing buffer, so a copy never reads a cleared frame. */
const PRESERVE = () => {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) { if (/webgl/.test(String(type))) attrs = { ...(attrs || {}), preserveDrawingBuffer: true }; return orig.call(this, type, attrs); };
};
export const MISSING = {
  browser: 'browser the client can drive (pictures are not set up on this computer: `recordings setup` says what is missing)',
  webgl: 'browser that draws WebGL',
  recorder: 'browser that records WebM video (MediaRecorder)',
};
/** The one sentence when the machine cannot draw the clip: what is missing, and the moment's link. */
export const cannotDraw = (missing, link) => `This machine cannot draw the clip, as it has no ${missing}; the moment is at ${link}`;

/** The one sentence when it was drawn, but at too few frames a second. */
export const drawnTooSlowly = (fps, least, link) => `This clip was drawn too slowly (${fps} frames a second, under ${least}), so it was not kept; the moment is at ${link}`;

const fail = (code, detail) => Object.assign(new Error(detail), { code });

/** `--seconds`: 10 to 30, whole seconds; none is the default. */
export function clipSeconds(word) {
  if (word === undefined || word === null) return SECONDS;
  const s = Number(word);
  if (!Number.isSafeInteger(s) || s < SECONDS_LEAST || s > SECONDS_MOST) throw fail('usage', `--seconds is ${SECONDS_LEAST} to ${SECONDS_MOST}`);
  return s;
}

/** The recorder's bits a second, so the clip takes at most SHARE of the limit. */
export const bitrateFor = (seconds, limitBytes) => Math.max(BPS_LEAST, Math.min(BPS_MOST, Math.floor((limitBytes * 8 * SHARE) / seconds)));

/** The page's own cameras a clip may name (souls#6306, the page's souls#6515). */
export const CAMERAS = ['follow', 'wide', 'broadcast'];

/** `--camera`: one of CAMERAS, or null (none: the fixed camera, as before). */
export function cameraWord(word) {
  if (word === undefined || word === null) return null;
  if (!CAMERAS.includes(word)) throw fail('usage', `--camera is ${CAMERAS.join(', ')}`);
  return word;
}

/** The shot file's `camera` for a word: Follow on the Soul's `body`, a wide of the moment's `place`, or Broadcast. */
export function shotCameraOf(word, { body = null, place = null } = {}) {
  if (word === 'follow') return { follow: body };
  if (word === 'wide') return { wide: { thing: place } };
  if (word === 'broadcast') return { broadcast: true };
  return null;
}

/**
 * The range the page replays (`souls-shot/1`): from the moment's tick for `seconds`. With no `camera`, its pose a
 * placeholder for the pin; with one (`shotCameraOf`), the page's own camera in place of the track.
 */
export function rangeTrack(worldUs, seconds, camera = null) {
  const fromTick = Math.round(worldUs / TICK_US), range = { schema: 'souls-shot/1', fromTick, toTick: fromTick + Math.round((seconds * 1e6) / TICK_US), dt: TICK_US / 1e6 };
  if (camera) return { ...range, move: Object.keys(camera)[0], camera };
  const pose = { position: [0, 30, 30], target: [0, 0, 0], fov: FOV, key: 'desired', cut: false, valid: true, readability: 1 };
  return {
    ...range, aspect: SIZE[0] / SIZE[1], subjects: [], move: 'fixed',
    track: { schema: 'mars-camera-track/1', hz: 10, duration: seconds, samples: [{ t: 0, ...pose }, { t: seconds, ...pose }] },
  };
}

/** The camera the page used, from what it set (`data-camera-shot`: `follow:<body>`, `wide:<thing>`,
 *  `wide:fallback:<body>`, `broadcast:<seed>`): `{camera, fallback}`; the asked word when the page said nothing. */
export function cameraUsed(asked, said) {
  const word = typeof said === 'string' ? said.split(':')[0] : '';
  if (!CAMERAS.includes(word)) return { camera: asked, fallback: false };
  return { camera: word, fallback: /^wide:fallback:/.test(said) };
}

/** The page's address for the take: the moment's link with the track and one drawing pixel per canvas pixel. */
export function takeAddress(link) {
  const u = new URL(link);
  u.searchParams.set('track', TRACK_PATH);
  u.searchParams.set('dpr', '1');
  return u.href;
}

/** What is missing, from a refusal of the browser's start (`shoot.mjs` launch). */
export const missingOf = (message) => (/no WebGL/.test(String(message)) ? MISSING.webgl : MISSING.browser);

/** In the page: records `seconds` of the world's canvas as the range plays, the chunks posted to `chunk` as they come. Drawn at
 *  fewer than `least` frames in its first second and in its next, it ends there (`slow`). */
async function recordTake({ seconds, bps, chunk, least = 0 }) {
  const canvas = document.querySelector('canvas[aria-label="Live 3D view of the world"]') ?? [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!canvas) return { error: 'no-canvas' };
  const mime = typeof MediaRecorder === 'undefined' ? null : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) return { error: 'no-recorder' };
  const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }), g = copy.getContext('2d', { alpha: false });
  g.drawImage(canvas, 0, 0);
  const stream = copy.captureStream(0), video = stream.getVideoTracks()[0], rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bps });
  let chain = Promise.resolve(), on = true, frames = 0;
  rec.ondataavailable = (e) => { if (e.data.size) { const d = e.data; chain = chain.then(() => fetch(chunk, { method: 'POST', body: d })); } };
  // Each frame the page draws is copied and pushed to the recorder, so the clip has the page's frames, at real speed.
  const tick = () => { if (!on) return; g.drawImage(canvas, 0, 0); video.requestFrame?.(); frames++; requestAnimationFrame(tick); };
  const from = globalThis.v2?.director?.t ?? null, t0 = performance.now();
  rec.start(250); requestAnimationFrame(tick); globalThis.__soulsShot.play();
  // the frames of one second; a page that stood still as it began is given a second one, counted by itself
  const second = async () => { const n = frames, at = performance.now(); await new Promise((r) => setTimeout(r, 1000)); return (frames - n) / ((performance.now() - at) / 1000); };
  const slow = least > 0 && await second() < least && await second() < least;
  if (!slow) await new Promise((r) => setTimeout(r, seconds * 1000 - (performance.now() - t0)));
  on = false;
  const real = (performance.now() - t0) / 1000, to = globalThis.v2?.director?.t ?? null;
  const stopped = new Promise((r) => { rec.onstop = r; }); rec.stop(); await stopped; await chain;
  return { ...(slow ? { slow } : {}), mime, size: [copy.width, copy.height], frames, seconds: +real.toFixed(2), fps: +(frames / real).toFixed(1), worldFrom: from, worldTo: to };
}

/**
 * The browser's part of a clip, with either kind of moment: opens `address` with the client's track and lets the page
 * play its range. `track` is the range, or a promise of it that `ready(p)` settles once the page has drawn the world;
 * `older` the range for a page that refuses the first. `ready(p)` and `aim(p, older)` run before the range is cued and
 * once it is, `after(p)` when the take is made; the first two may answer `{refused: [code, detail]}`. `wrong(drawnUs)`
 * refuses a picture of another time; `least`, the frames a second under which the take ends after two. Answers the take with its `chunks`, or what was refused.
 */
export async function takeSpan({ address, profile, pw, seconds, bps, least = 0, track: first, older: second = null, cost = {}, ready = null, aim, wrong, after = null }) {
  const chunks = [], t0 = Date.now();
  let track = first, served = false;
  const prepare = async (p) => {
    await p.addInitScript(PRESERVE);
    await p.route((u) => u.pathname === TRACK_PATH, async (r) => { served = true; return r.fulfill({ contentType: 'application/json', body: JSON.stringify(await track) }); });
    await p.route((u) => u.pathname === CHUNK_PATH, (r) => { const b = r.request().postDataBuffer(); if (b) chunks.push(b); return r.fulfill({ status: 204 }); });
  };
  const take = await withWorld({ address: takeAddress(address), profile, size: SIZE, pw, timings: cost, prepare }, async (p) => {
    // The canvas the asked size: the page's own bars take some of the window.
    const c = await p.evaluate(() => { const e = document.querySelector('canvas[aria-label="Live 3D view of the world"]'); return e ? [e.clientWidth, e.clientHeight] : null; });
    if (c && c[0] > 0 && c[1] > 0 && (c[0] !== SIZE[0] || c[1] !== SIZE[1])) { await p.setViewportSize({ width: 2 * SIZE[0] - c[0], height: 2 * SIZE[1] - c[1] }); await settle(p); }
    const no = await ready?.(p);
    if (no?.refused) return no;
    const shown = () => p.waitForFunction(() => !!globalThis.__soulsShot, null, { timeout: 20_000, polling: 100 }).then(() => true, () => false);
    let replays = await shown(), older = false;
    // A page older than named cameras took the file and refused it: the fixed camera's file, and the page again, once.
    if (!replays && second && served) { track = second; older = true; await p.reload({ waitUntil: 'domcontentloaded' }); await settle(p); replays = await shown(); }
    if (!replays) return { refused: ['page-cannot-replay', 'this world\'s page cannot replay a span of its history (`?track=`), so no clip can be made of it'] };
    if (!(await p.evaluate(() => globalThis.__soulsShot.cue()))) return { refused: ['moment-not-kept', 'the world\'s history does not hold that span (it may not reach back that far): nothing was kept'] };
    await p.waitForTimeout(2500);   // the range's first frame, its people drawn (and a named Follow its 2 s for its body)
    const aimed = await aim(p, older);
    if (aimed?.refused) return aimed;
    await settle(p);
    const drawnUs = await p.evaluate(() => globalThis.v2?.director?.t ?? null), off = wrong(drawnUs);
    if (off) return { refused: off, drawnUs };
    const taken = await p.evaluate(recordTake, { seconds, bps, chunk: CHUNK_PATH, least });
    return { ...taken, ...aimed, drawnUs, older, ...(after ? await after(p, older) : {}) };
  });
  cost.totalMs = Date.now() - t0;
  return { ...take, chunks };
}

/**
 * One moment's clip: record `record` of Soul `soul`'s memory (or `moment`, a `moments` row's place and time), `seconds`
 * long, as a WebM in its `recordings/`. `pw` is Playwright, or null when this machine has none. `worldOf(realMs)` is the
 * world's clock as the Soul's client reads it (recall.mjs); `slackUs` how far from the moment a drawn time may be.
 */
export async function clipMoment({ home, soul, record, moment: given = null, seconds = SECONDS, camera: asked = null, page = null, env = {}, pw, slackUs, now = () => new Date().toISOString(), worldOf = async () => null, bodyOf = null }) {
  const soulDir = join(home, 'souls', soul), index = readRecordings(soulDir);
  if (!index.on) return { ok: false, code: 'recordings-off', detail: 'recordings are off for this Soul: the owner turns them on (`recordings on`, or the dashboard)' };
  const moment = given ? { ...given, record } : momentOf(readLog(soulDir), record);
  const exact = await worldOf(Date.parse(moment.at));
  if (exact !== null) Object.assign(moment, { worldUs: exact.worldUs, clock: 'world', body: exact.body });
  const link = momentAddress(pageFor(home, moment.world, { page, env }), moment);
  const had = index.clips.find((r) => r.record === record && (r.asked ?? null) === asked);
  if (had) return { ok: true, already: true, clip: summaryOf({ ...index, items: [], clips: [had] }).clips[0], link };
  const refuse = (code, detail, more = {}) => { noteRefusal(soulDir, { code, at: now() }); return { ok: false, code, detail, link, ...more }; };
  if (!pw) return refuse('cannot-draw', cannotDraw(MISSING.browser, link));
  // Follow: the Soul's body (the node the page draws it as), the moment's own or the Soul `--soul` names.
  const body = asked === 'follow' ? (bodyOf ? await bodyOf(Date.parse(moment.at)) : moment.body ?? null) : null;
  if (asked === 'follow' && !body) return refuse('no-body', 'the page cannot be told which body to follow, as no client of that Soul is running to name it; `--camera wide` films the place');
  const dir = recordingsDir(soulDir), file = clipFileOf(record, asked), part = join(dir, file.replace(/\.webm$/, '.part.webm'));
  const fixed = rangeTrack(moment.worldUs, seconds), bps = bitrateFor(seconds, index.limitBytes), cost = {};
  let take;
  try {
    take = await takeSpan({
      address: link, profile: join(home, 'cache', 'shoot-browser'), pw, seconds, bps, cost,
      track: asked ? rangeTrack(moment.worldUs, seconds, shotCameraOf(asked, { body, place: moment.place })) : fixed, older: asked ? fixed : null,
      // K35's camera, pinned through the take: the Soul as it was then (in front of a roof that would hide it), else the
      // place from above its corner. Measured on the district: the place's camera saw a meeting under a roof as legs.
      // A named camera is the page's own: nothing is pinned.
      aim: async (p, older) => {
        if (asked && !older) return { spot: null };
        const aimed = await p.evaluate((names) => names.reduce((hit, n) => hit ?? (n ? globalThis.v2.capture.aim(n) : null), null), [moment.body ?? null, moment.place]);
        return aimed ? { spot: aimed.spot } : { refused: ['nothing-to-aim-at', `the page at that moment has neither the place ${moment.place} nor this Soul`] };
      },
      wrong: (drawnUs) => (!Number.isFinite(drawnUs) || Math.abs(drawnUs - moment.worldUs) > slackUs ? ['moment-not-kept', 'the page did not draw that moment (its history may not reach back that far): nothing was kept'] : null),
      // What the page set, read after the take: a Follow whose body it never drew is a wide by then.
      after: async (p, older) => ({ said: asked && !older ? await p.evaluate(() => document.querySelector('canvas[aria-label="Live 3D view of the world"]')?.dataset.cameraShot ?? null) : null }),
    });
  } catch (e) {
    if (e.code === 'no-browser') return refuse('cannot-draw', cannotDraw(missingOf(e.message), link));
    throw e;
  }
  const { chunks } = take;
  if (take.refused) return refuse(...take.refused, { asked: moment.worldUs, drawn: take.drawnUs ?? null, clock: moment.clock ?? 'wall' });
  if (take.error) return refuse('cannot-draw', cannotDraw(take.error === 'no-recorder' ? MISSING.recorder : MISSING.webgl, link));
  const facts = { size: take.size, fps: take.fps, frames: take.frames, seconds: take.seconds, worldSeconds: Number.isFinite(take.worldTo) ? +((take.worldTo - take.worldFrom) / 1e6).toFixed(2) : null, mime: take.mime, bps };
  if (take.fps < FPS_LEAST) return refuse('cannot-draw', drawnTooSlowly(take.fps, FPS_LEAST, link), facts);
  const bytes = chunks.reduce((n, b) => n + b.length, 0);
  if (!bytes) return refuse('clip-empty', 'the recorder gave no video: nothing was kept', facts);
  if (bytes > index.limitBytes) return refuse('over-limit', `the clip is ${bytes} bytes, over this Soul's limit of ${index.limitBytes}: nothing was kept (\`recordings --limit-mb N\`)`, facts);
  mkdirSync(dir, { recursive: true });
  writeFileSync(part, Buffer.concat(chunks));
  renameSync(part, join(dir, file));
  // The camera used: the fixed one (none asked, or a page older than named cameras), else the one the page says it set.
  const used = !asked || take.older ? { camera: 'fixed', fallback: false } : cameraUsed(asked, take.said);
  const said = !asked ? null
    : take.older ? `This world's page does not know named cameras, so the clip was filmed with the fixed camera; ${asked} was asked.`
      : used.fallback ? `The page did not draw this Soul at the moment's start, so it filmed a wide of where it first was; ${asked} was asked.` : null;
  const row = { record, at: moment.at, worldUs: moment.worldUs, drawnUs: take.drawnUs, place: moment.place, name: moment.name ?? take.spot?.name ?? null, file,
    bytes: statSync(join(dir, file)).size, seconds: take.seconds, fps: take.fps, size: take.size, made: now(), ...(asked ? { asked, camera: used.camera } : {}) };
  let fresh, removed;
  try {
    byItself(soulDir, () => {
      fresh = readRecordings(soulDir);   // as it is now, with the row
      fresh.clips = [...fresh.clips.filter((r) => !(r.record === record && (r.asked ?? null) === asked)), row];
      delete fresh.lastRefusal;
      removed = prune(soulDir, fresh, file); writeRecordings(soulDir, fresh);
    });
  } catch (e) { try { unlinkSync(join(dir, file)); } catch { /* gone */ } throw e; }
  const camera = asked ? { camera: used.camera, asked, ...(take.said ? { shot: take.said } : {}), ...(said ? { note: said } : {}) }
    : { camera: 'fixed', fixed: `on the ${take.spot?.role ?? 'place'} (K35's), the planner not carried` };
  return { ok: true, clip: summaryOf({ ...fresh, items: [], clips: [row] }).clips[0], path: join(dir, file), ...camera, ...facts, removed, clock: moment.clock ?? 'wall', link, cost };
}
