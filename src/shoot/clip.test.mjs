// K57 (souls#6209): `recordings clip`, a short clip of a past moment. Off until the owner's yes; 10 to 30 seconds; the
// page is the moment's link with the client's own track (a range of the world's history, replayed at its speed) and one
// drawing pixel per canvas pixel; the clip is kept as WebM in the Soul's recordings within their limit; where the machine
// cannot draw it the answer is one sentence of what is missing and the moment's link. A stand-in for Playwright plays
// the page here; the real page is the world test's (clip.world.test.mjs).
process.env.TZ = 'UTC';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { recordingsCommand } from './recall.mjs';
import { CHUNK_PATH, FPS_LEAST, SECONDS, TICK_US, TRACK_PATH, bitrateFor, clipSeconds, rangeTrack } from './clip.mjs';
import { LIMIT_LEAST, clipFileOf, fileOf, readRecordings, recordingsDir, summaryOf, writeRecordings } from './recordings.mjs';

const SOUL = 's_mira', PAGE = 'https://soul.example/w/garden';
const ev = (id, hhmm, value) => ({ version: 'eden-memory-folder/1', kind: 'event', value: { id, at: `2026-12-04T${hhmm}:00.000Z`, world: 'garden', ...value } });
const LOG = [ev('arrival:garden:9:hall', '09:00', { type: 'arrival', placeId: 'garden-7', seen: { 'garden-7': 'Music hall' } })];
const RECORD = 'arrival:garden:9:hall', AT_US = Date.parse('2026-12-04T09:00:00.000Z') * 1000;

function homeWith() {
  const home = mkdtempSync(join(tmpdir(), 'k57-')), file = join(home, 'souls', SOUL, 'memory', 'log', 'memory-events.jsonl');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, LOG.map((r) => JSON.stringify(r)).join('\n') + '\n');
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { garden: { page: PAGE } } }));
  return home;
}
const soulDir = (home) => join(home, 'souls', SOUL);
const on = (home, limitBytes) => writeRecordings(soulDir(home), { ...readRecordings(soulDir(home)), on: true, ...(limitBytes ? { limitBytes } : {}) });

/** A stand-in for Playwright: the page asks for its track at load, and its recorder posts `chunks` of `chunk` bytes. */
function fakePw({ webgl = true, replays = true, fps = 30, chunk = 50_000, chunks = 4, drawn = (t) => t + 1_000_000, seen = { launches: 0, urls: [], init: 0 } } = {}) {
  let asked = null;
  const routes = [];
  const hit = (path) => routes.find(([m]) => m(new URL(path, PAGE)))?.[1];
  const page = {
    addInitScript: async () => { seen.init++; },
    route: async (match, handler) => { routes.push([match, handler]); },
    goto: async (url) => {
      seen.urls.push(url); asked = Number(new URLSearchParams(new URL(url).hash.slice(1)).get('t'));
      await hit(TRACK_PATH)?.({ fulfill: async (o) => { seen.track = JSON.parse(o.body); } });
    },
    waitForTimeout: async () => {},
    waitForFunction: async (fn) => { if (String(fn).includes('__soulsShot') && !replays) throw new Error('Timeout'); return { jsonValue: async () => 'capture' }; },
    setViewportSize: async (s) => { seen.viewport = s; },
    evaluate: async (fn, args) => {
      const src = String(fn);
      if (src.includes('webgl2')) return webgl;
      if (src.includes('clientWidth')) return [1280, 680];
      if (src.includes('.cue()')) return true;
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
  return { seen, chromium: { launchPersistentContext: async () => (seen.launches++, { pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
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
  for (const [pw, missing] of [[null, /no browser the client can drive \(pictures are not set up on this computer: `recordings setup` says what is missing\)/], [fakePw({ webgl: false }), /no browser that draws WebGL/], [fakePw({ fps: FPS_LEAST - 5 }), /no GPU for its browser \(it drew 10 frames a second/]]) {
    const home = homeWith();
    on(home);
    const r = await clip(home, [RECORD], pw);
    assert.deepEqual([r.ok, r.code], [false, 'cannot-draw'], JSON.stringify(r));
    assert.match(r.detail, missing);
    assert.match(r.detail, /^This machine cannot draw the clip, as it has no /);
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
  assert.deepEqual(using(/['/]clip\.mjs'/), ['home/dashboard-data.mjs', 'shoot/recall.mjs']);
});
