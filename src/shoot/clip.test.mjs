// K57 (souls#6209): `recordings clip`, a short clip of a past moment. Off until the owner's yes; 10 to 30 seconds; the
// page is the moment's link with the client's own track (a range of the world's history, replayed at its speed) and one
// drawing pixel per canvas pixel; the clip is kept as WebM in the Soul's recordings within their limit; where the machine
// cannot draw it the answer is one sentence of what is missing and the moment's link. A stand-in for Playwright plays
// the page here; the real page is the world test's (clip.world.test.mjs).
process.env.TZ = 'UTC';
import { pairedHome, worldsOf } from '../../test/paired-home.mjs';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { recordingsCommand } from './recall.mjs';
import { CAMERAS, CHUNK_PATH, FPS_LEAST, SECONDS, TICK_US, TRACK_PATH, bitrateFor, cameraUsed, clipSeconds, rangeTrack, shotCameraOf } from './clip.mjs';
import { LIMIT_LEAST, clipFileOf, fileOf, readRecordings, recordingsDir, summaryOf, writeRecordings } from './recordings.mjs';

// the settings as the client's own pairing writes them, once for all these homes
const SOUL = 's_mira', PAIRED = await pairedHome({ world: 'garden' }), PAGE = PAIRED.page;
const ev = (id, hhmm, value) => ({ version: 'eden-memory-folder/1', kind: 'event', value: { id, at: `2026-12-04T${hhmm}:00.000Z`, world: 'garden', ...value } });
const LOG = [ev('arrival:garden:9:hall', '09:00', { type: 'arrival', placeId: 'garden-7', seen: { 'garden-7': 'Music hall' } })];
const RECORD = 'arrival:garden:9:hall', AT_US = Date.parse('2026-12-04T09:00:00.000Z') * 1000;

function homeWith() {
  const home = mkdtempSync(join(tmpdir(), 'k57-')), file = join(home, 'souls', SOUL, 'memory', 'log', 'memory-events.jsonl');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, LOG.map((r) => JSON.stringify(r)).join('\n') + '\n');
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: worldsOf(PAIRED) }));
  return home;
}
const soulDir = (home) => join(home, 'souls', SOUL);
const on = (home, limitBytes) => writeRecordings(soulDir(home), { ...readRecordings(soulDir(home)), on: true, ...(limitBytes ? { limitBytes } : {}) });

/** A stand-in for Playwright: the page asks for its track at load, and its recorder posts `chunks` of `chunk` bytes. */
function fakePw({ webgl = true, replays = true, fps = 30, chunk = 50_000, chunks = 4, drawn = (t) => t + 1_000_000, cameras = true, said = null, seen = { launches: 0, urls: [], init: 0, tracks: [] } } = {}) {
  let asked = null, shot = false, last = null;
  // souls#6306: a page that knows named cameras (souls#6515) shows a track that names one; an older page (`cameras:
  // false`) refuses it, as its parseShotTrack does, and so never sets `__soulsShot`.
  const load = async (url) => {
    seen.urls.push(url); last = url; asked = Number(new URLSearchParams(new URL(url).hash.slice(1)).get('t'));
    await hit(TRACK_PATH)?.({ fulfill: async (o) => { seen.track = JSON.parse(o.body); seen.tracks.push(seen.track); } });
    shot = replays && (cameras || !seen.track?.camera);
  };
  const routes = [];
  const hit = (path) => routes.find(([m]) => m(new URL(path, PAGE)))?.[1];
  const page = {
    addInitScript: async () => { seen.init++; },
    route: async (match, handler) => { routes.push([match, handler]); },
    goto: load,
    reload: async () => { seen.reloads = (seen.reloads ?? 0) + 1; await load(last); },
    waitForTimeout: async () => {},
    waitForFunction: async (fn) => { if (String(fn).includes('__soulsShot') && !shot) throw new Error('Timeout'); return { jsonValue: async () => 'capture' }; },
    setViewportSize: async (s) => { seen.viewport = s; },
    evaluate: async (fn, args) => {
      const src = String(fn);
      if (src.includes('webgl2')) return webgl;
      if (src.includes('clientWidth')) return [1280, 680];
      if (src.includes('.cue()')) return true;
      if (src.includes('cameraShot')) return said ?? (seen.track?.camera ? { follow: (c) => `follow:${c.follow}`, wide: (c) => `wide:${c.wide.thing}`, broadcast: () => `broadcast:${seen.track.fromTick}` }[Object.keys(seen.track.camera)[0]](seen.track.camera) : null);
      if (src.includes('capture.aim')) { seen.aimed = (seen.aimed ?? 0) + 1; }
      if (src.includes('capture.aim')) return { spot: { id: args[0], name: 'Music hall', role: 'place' }, aim: { eye: [1, 9, 1], target: [0, 0, 0] } };
      if (src.includes('MediaRecorder')) {
        seen.take = args;
        for (let i = 0; i < chunks; i++) await hit(CHUNK_PATH)({ request: () => ({ postDataBuffer: () => Buffer.alloc(chunk, i === 0 ? 0x1a : 7) }), fulfill: async () => {} });
        const t = drawn(asked);
        return { mime: 'video/webm;codecs=vp9', size: [1280, 720], frames: Math.round(fps * args.seconds), seconds: args.seconds, fps, worldFrom: t, worldTo: t + args.seconds * 1e6 };
      }
      if (src.includes('director')) return drawn(asked);
      return undefined;
    },
  };
  return { seen, chromium: { launchPersistentContext: async () => (seen.launches++, routes.length = 0, { pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
}
const clip = (home, args, pw) => recordingsCommand(home, SOUL, ['clip', ...args], { pw, now: () => '2026-12-05T10:00:00.000Z' });

test('off until the owner says yes: nothing launched, nothing written', async () => {
  const home = homeWith(), pw = fakePw();
  const r = await clip(home, [RECORD], pw);
  assert.deepEqual([r.ok, r.code], [false, 'recordings-off']);
  assert.equal(pw.seen.launches, 0);
  assert.equal(existsSync(recordingsDir(soulDir(home))), false);
});

test('a clip: the moment\'s link with the client\'s own track, played and kept as one WebM within the limit', async () => {
  const home = homeWith(), pw = fakePw();
  on(home);
  const r = await clip(home, [RECORD, '--seconds', '20'], pw);
  assert.equal(r.ok, true, JSON.stringify(r));
  // The page: the place and the moment, the track (a same-origin path the client's browser answers) and dpr=1, anonymous.
  const u = new URL(pw.seen.urls[0]);
  assert.equal(u.searchParams.get('place'), 'garden-7');
  assert.equal(Number(new URLSearchParams(u.hash.slice(1)).get('t')), AT_US);
  assert.equal(u.searchParams.get('track'), TRACK_PATH);
  assert.equal(u.searchParams.get('dpr'), '1');
  assert.equal(u.searchParams.get('shot'), '1');
  assert.equal(pw.seen.init, 1, 'the drawing buffer is kept before the page\'s own scripts');
  // The track: the moment's range, 20 s of ticks.
  assert.equal(pw.seen.track.schema, 'souls-shot/1');
  assert.equal(pw.seen.track.fromTick, Math.round(AT_US / TICK_US));
  assert.equal((pw.seen.track.toTick - pw.seen.track.fromTick) * pw.seen.track.dt, 20);
  // The canvas grown to 1280x720 (the page's bar took 40 px); the take 20 s at the bitrate for the limit.
  assert.deepEqual(pw.seen.viewport, { width: 1280, height: 760 });
  assert.deepEqual([pw.seen.take.seconds, pw.seen.take.bps], [20, bitrateFor(20, readRecordings(soulDir(home)).limitBytes)]);
  assert.deepEqual([r.size, r.fps, r.seconds, r.worldSeconds], [[1280, 720], 30, 20, 20]);
  const file = join(recordingsDir(soulDir(home)), clipFileOf(RECORD));
  assert.equal(readFileSync(file).length, 200_000);
  assert.equal(r.clip.file, clipFileOf(RECORD));
  assert.notEqual(clipFileOf(RECORD), fileOf(RECORD));
  const kept = summaryOf(readRecordings(soulDir(home)), soulDir(home));
  assert.deepEqual(kept.items, [], 'a clip is not a still');
  assert.deepEqual(kept.clips.map((c) => [c.record, c.bytes, c.fps, c.seconds]), [[RECORD, 200_000, 30, 20]]);
  assert.equal(kept.usedBytes, 200_000);
  assert.ok(r.link.startsWith(`${PAGE}?place=garden-7#t=`), r.link);
  // Asked again: the kept clip, no browser.
  const again = await clip(home, [RECORD], pw);
  assert.deepEqual([again.ok, again.already, pw.seen.launches], [true, true, 1]);
  assert.deepEqual(readdirSync(recordingsDir(soulDir(home))).sort(), [clipFileOf(RECORD), 'index.json'].sort());
});

test('the length: 10 s by default, 10 to 30 asked; one moment at a time', async () => {
  assert.equal(clipSeconds(undefined), SECONDS);
  assert.equal(SECONDS, 10);
  for (const w of ['9', '31', '12.5', 'ten']) assert.throws(() => clipSeconds(w), /--seconds is 10 to 30/);
  assert.equal(rangeTrack(AT_US, 30).toTick - rangeTrack(AT_US, 30).fromTick, 600);
  const home = homeWith();
  on(home);
  await assert.rejects(clip(home, [RECORD, 'other'], fakePw()), /one moment at a time/);
});

test('where the machine cannot draw it: one sentence of what is missing, and the moment\'s link', async () => {
  for (const [pw, missing] of [[null, /no browser the client can drive \(pictures are not set up on this computer: `recordings setup` says what is missing\)/], [fakePw({ webgl: false }), /no browser that draws WebGL/], [fakePw({ fps: FPS_LEAST - 5 }), /^This clip was drawn too slowly \(10 frames a second, under 15\), so it was not kept; /]]) {
    const home = homeWith();
    on(home);
    const r = await clip(home, [RECORD], pw);
    assert.deepEqual([r.ok, r.code], [false, 'cannot-draw'], JSON.stringify(r));
    assert.match(r.detail, missing);
    assert.doesNotMatch(r.detail, /GPU/, 'what was not measured is not said');
    assert.equal(r.detail.split(/[.;:]\s+[A-Z]/).length, 1, `one sentence: ${r.detail}`);
    assert.ok(r.detail.endsWith(r.link), 'the sentence ends with the link');
    assert.match(r.link, /\?place=garden-7#t=\d+$/);
    assert.equal(readdirSync(recordingsDir(soulDir(home))).filter((f) => f.endsWith('.webm')).length, 0, 'nothing kept');
  }
});

test('a page that cannot replay its history, and a clip over the limit, keep nothing', async () => {
  let home = homeWith();
  on(home);
  let r = await clip(home, [RECORD], fakePw({ replays: false }));
  assert.deepEqual([r.ok, r.code], [false, 'page-cannot-replay']);
  home = homeWith();
  on(home, LIMIT_LEAST);
  r = await clip(home, [RECORD], fakePw({ chunk: LIMIT_LEAST, chunks: 2 }));
  assert.deepEqual([r.ok, r.code], [false, 'over-limit'], JSON.stringify(r));
  assert.equal(readRecordings(soulDir(home)).clips.length, 0);
  assert.equal(bitrateFor(30, LIMIT_LEAST), 500_000, 'a small limit asks the recorder for less');
});

test('over the limit, the oldest made go first, stills and clips alike', async () => {
  const home = homeWith(), dir = recordingsDir(soulDir(home));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, fileOf('old')), Buffer.alloc(600_000));
  writeRecordings(soulDir(home), { on: true, limitBytes: LIMIT_LEAST, items: [{ record: 'old', file: fileOf('old'), bytes: 600_000, made: '2026-12-01T00:00:00.000Z' }], clips: [] });
  const r = await clip(home, [RECORD], fakePw({ chunk: 200_000, chunks: 3 }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.removed, 1);
  assert.deepEqual(readdirSync(dir).sort(), [clipFileOf(RECORD), 'index.json'].sort());
});

test('a clip is made only on request: the home commands reach the recorder, and the recorder alone reaches the clip', () => {
  const src = resolve(dirname(fileURLToPath(import.meta.url)), '..'), files = [];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.mjs') && !e.name.endsWith('.test.mjs') && files.push(join(d, e.name)); };
  walk(src);
  const using = (re) => files.filter((f) => re.test(readFileSync(f, 'utf8'))).map((f) => relative(src, f).split('\\').join('/')).sort();
  assert.deepEqual(using(/\bclipMoment\(/), ['shoot/clip.mjs', 'shoot/recall.mjs']);
  // souls#6440: the dashboard's data reads the one sentence for a machine that cannot draw (`cannotDraw`), and makes nothing.
  // soulsimulation/soulsimulation#10889: any past moment from any place (`filmAgain`), reached by the home commands alone.
  assert.deepEqual(using(/['/]clip\.mjs'/), ['home/dashboard-data.mjs', 'shoot/again.mjs', 'shoot/recall.mjs']);
  assert.deepEqual(using(/\bfilmAgain\(/), ['home/commands.mjs', 'shoot/again.mjs']);
});

const clipAs = (home, args, pw) => recordingsCommand(home, SOUL, ['clip', ...args], { pw, now: () => '2026-12-05T10:00:00.000Z' });

test('souls#6306 the three cameras as shot files: the page\'s own camera in place of the track, the range as before', () => {
  const at = { body: 'v2_s_mira', place: 'garden-7' };
  assert.deepEqual(shotCameraOf('follow', at), { follow: 'v2_s_mira' });
  assert.deepEqual(shotCameraOf('wide', at), { wide: { thing: 'garden-7' } });
  assert.deepEqual(shotCameraOf('broadcast', at), { broadcast: true });
  const fixed = rangeTrack(AT_US, 20);
  for (const word of CAMERAS) {
    const t = rangeTrack(AT_US, 20, shotCameraOf(word, at));
    assert.equal(t.schema, 'souls-shot/1');
    assert.deepEqual([t.fromTick, t.toTick, t.dt], [fixed.fromTick, fixed.toTick, fixed.dt], 'the same range');
    assert.equal(t.track, undefined, 'exactly one of a track and a camera');
    assert.equal(t.move, word);
  }
  assert.ok(fixed.track && fixed.camera === undefined, 'no camera: the fixed pose, as before');
  assert.deepEqual(cameraUsed('follow', 'wide:fallback:v2_s_mira'), { camera: 'wide', fallback: true });
  assert.deepEqual(cameraUsed('broadcast', 'broadcast:123'), { camera: 'broadcast', fallback: false });
});

test('souls#6306 A3 a word that is not a camera is refused with the three that are', async () => {
  const home = homeWith();
  on(home);
  for (const w of ['eyes', 'overhead', 'Follow', 'aimed']) {
    await assert.rejects(clipAs(home, [RECORD, '--camera', w], fakePw()), (e) => e.code === 'usage' && /--camera is follow, wide, broadcast/.test(e.message));
  }
  await assert.rejects(clipAs(home, [RECORD, '--camera'], fakePw()), (e) => e.code === 'usage');
});

test('souls#6306 a moment from two cameras: two files beside the fixed one, each naming the camera used; Follow needs the Soul\'s body', async () => {
  const home = homeWith();
  on(home);
  const pw = fakePw();
  // No client of the Soul answers here, so there is no body to follow: refused, nothing launched.
  const nobody = await clipAs(home, [RECORD, '--camera', 'follow'], pw);
  assert.deepEqual([nobody.ok, nobody.code, pw.seen.launches], [false, 'no-body', 0], JSON.stringify(nobody));
  const wide = await clipAs(home, [RECORD, '--camera', 'wide'], pw);
  assert.equal(wide.ok, true, JSON.stringify(wide));
  assert.deepEqual(pw.seen.track.camera, { wide: { thing: 'garden-7' } });
  assert.deepEqual([wide.camera, wide.asked, wide.shot, wide.note], ['wide', 'wide', 'wide:garden-7', undefined]);
  assert.equal(pw.seen.aimed ?? 0, 0, 'a named camera is the page\'s own: nothing pinned');
  const broadcast = await clipAs(home, [RECORD, '--camera', 'broadcast'], pw);
  assert.deepEqual([broadcast.ok, broadcast.camera], [true, 'broadcast'], JSON.stringify(broadcast));
  const plain = await clipAs(home, [RECORD], pw);
  assert.deepEqual([plain.ok, plain.camera, plain.asked], [true, 'fixed', undefined]);
  assert.deepEqual(readdirSync(recordingsDir(soulDir(home))).sort(), [clipFileOf(RECORD), clipFileOf(RECORD, 'wide'), clipFileOf(RECORD, 'broadcast'), 'index.json'].sort());
  const kept = summaryOf(readRecordings(soulDir(home)), soulDir(home));
  assert.deepEqual(kept.clips.map((c) => [c.file, c.camera, c.asked ?? null]), [[clipFileOf(RECORD, 'wide'), 'wide', 'wide'], [clipFileOf(RECORD, 'broadcast'), 'broadcast', 'broadcast'], [clipFileOf(RECORD), 'fixed', null]]);
  assert.equal(kept.usedBytes, 3 * 200_000, 'the limit counts every camera\'s file');
  // Asked again, each camera's own: kept, no new take.
  const launches = pw.seen.launches;
  assert.equal((await clipAs(home, [RECORD, '--camera', 'wide'], pw)).already, true);
  assert.equal(pw.seen.launches, launches);
});

test('souls#6306 Follow: the page\'s own on the Soul\'s body; a body it never drew is filmed wide, and the answer says so', async () => {
  const home = homeWith();
  on(home);
  const { clipMoment } = await import('./clip.mjs');
  const take = (pw) => clipMoment({ home, soul: SOUL, record: RECORD, camera: 'follow', pw, slackUs: 5e6, now: () => '2026-12-05T10:00:00.000Z', bodyOf: async () => 'v2_s_mira' });
  let pw = fakePw();
  let r = await take(pw);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(pw.seen.track.camera, { follow: 'v2_s_mira' });
  assert.deepEqual([r.camera, r.asked, r.shot], ['follow', 'follow', 'follow:v2_s_mira']);
  assert.equal(r.clip.file, clipFileOf(RECORD, 'follow'));
  const home2 = homeWith();
  on(home2);
  pw = fakePw({ said: 'wide:fallback:v2_s_mira' });
  r = await clipMoment({ home: home2, soul: SOUL, record: RECORD, camera: 'follow', pw, slackUs: 5e6, bodyOf: async () => 'v2_s_mira' });
  assert.deepEqual([r.ok, r.camera, r.asked], [true, 'wide', 'follow']);
  assert.match(r.note, /^The page did not draw this Soul at the moment's start, so it filmed a wide of where it first was; follow was asked\.$/);
  assert.equal(readRecordings(soulDir(home2)).clips[0].camera, 'wide', 'the index names the camera used');
});

test('souls#6306 A2 a page that does not know named cameras: the clip from the fixed camera, saying which was asked and which used', async () => {
  const home = homeWith();
  on(home);
  const pw = fakePw({ cameras: false });
  const r = await clipAs(home, [RECORD, '--camera', 'wide'], pw);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(pw.seen.tracks.map((t) => (t.camera ? 'camera' : 'track')), ['camera', 'track'], 'the named file, refused; then the fixed one, once');
  assert.equal(pw.seen.reloads, 1);
  assert.deepEqual([r.camera, r.asked], ['fixed', 'wide']);
  assert.match(r.note, /^This world's page does not know named cameras, so the clip was filmed with the fixed camera; wide was asked\.$/);
  assert.equal(pw.seen.aimed, 1, 'the fixed camera pinned as before');
  assert.equal(r.clip.file, clipFileOf(RECORD, 'wide'));
  assert.equal(readRecordings(soulDir(home)).clips[0].camera, 'fixed');
  // A page that cannot replay at all is refused as before, the named file tried once and the fixed once.
  const home2 = homeWith();
  on(home2);
  const r2 = await clipAs(home2, [RECORD, '--camera', 'broadcast'], fakePw({ replays: false }));
  assert.deepEqual([r2.ok, r2.code], [false, 'page-cannot-replay']);
});

test('souls#6306 A4 with no --camera the take, its file and its name are as before', async () => {
  const home = homeWith();
  on(home);
  const pw = fakePw();
  const r = await clipAs(home, [RECORD], pw);
  assert.equal(r.ok, true);
  assert.ok(pw.seen.track.track && !pw.seen.track.camera, 'the fixed pose');
  assert.equal(pw.seen.aimed, 1);
  assert.equal(r.clip.file, clipFileOf(RECORD));
  assert.match(clipFileOf(RECORD), /^[0-9a-f]{16}\.webm$/);
  assert.equal(r.camera, 'fixed');
});
