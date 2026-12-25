// G10 (#2800): `shoot` is anonymous, says why when there is no browser and answers in words, and sends the creator's
// list picture. The browser itself is driven in the proof (a local world, a warm profile), not here.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { help } from '../cli/souls.mjs';
import { FACE_DRAWN, NO_BROWSER, anonymous, drawnOf, faceClip, lookFrom, pageOf, parseShoot, runShoot, setListPicture, shoot } from './shoot.mjs';

test('the arguments: a name, --eyes, the output, the size; picture needs its world, directory and person', () => {
  const o = parseShoot(['the', 'west', 'chair', '--out', 'c.jpg', '--size', '640x360']);
  assert.deepEqual([o.name, o.out, o.size, o.eyes], ['the west chair', 'c.jpg', [640, 360], false]);
  assert.equal(parseShoot(['Oriel', '--eyes']).out, 'shot-Oriel.png');
  assert.throws(() => parseShoot([]), { code: 'usage' });
  assert.throws(() => parseShoot(['x', '--out', 'x.gif']), { code: 'usage' });
  assert.throws(() => parseShoot(['picture', 'a.png', '--world', 'w']), { code: 'usage' });
  assert.equal(parseShoot(['picture', 'a.png', '--world', 'w', '--directory', 'http://d', '--as', 'ann']).picture, 'a.png');
});

test('the browser opens the page anonymous: no sign-in parameter, no credentials, the moment kept', () => {
  const u = new URL(anonymous('https://u:p@soul.example/v2/?stream=/s/a/&directory=https://d&gateway=wss://g&as=ann&token=x#w=eden&l=ab&t=5'));
  assert.deepEqual([...u.searchParams.keys()].sort(), ['shot', 'stream']);
  assert.equal(u.username + u.password, '');
  assert.equal(u.hash, '#w=eden&l=ab&t=5', "V9's link places the shot in time");
});

test('the page: --page, SOULS_PAGE, else the home\'s one world', () => {
  const home = mkdtempSync(join(tmpdir(), 'g10-'));
  assert.throws(() => pageOf({}, home), { code: 'which-page' });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { eden: { url: 'https://soul.example/eden', page: 'https://soul.example/v2/?world=eden' } } }));
  assert.equal(pageOf({}, home), 'https://soul.example/v2/?world=eden');
  assert.equal(pageOf({}, home, { SOULS_PAGE: 'https://x/' }), 'https://x/');
  assert.equal(pageOf({ page: 'https://y/' }, home), 'https://y/');
});

test('A3: with no browser, the answer is words and why', async () => {
  const home = mkdtempSync(join(tmpdir(), 'g10-'));
  mkdirSync(home, { recursive: true });
  const asked = [];
  const ask = async (req) => (asked.push(req.op), req.op === 'look' ? { room: { name: 'room 1' }, here: ['lamp 7'] } : { found: [{ name: 'lamp 7' }] });
  const words = await runShoot(['lamp', '--page', 'https://soul.example/v2/'], { home, ask, pw: null });
  assert.equal(words.picture, null);
  assert.equal(words.why, NO_BROWSER);
  assert.deepEqual(words.words, { brief: { room: { name: 'room 1' }, here: ['lamp 7'] }, found: { found: [{ name: 'lamp 7' }] } });
  assert.deepEqual(asked.sort(), ['find', 'look']);
  const none = await runShoot(['lamp', '--page', 'https://soul.example/v2/'], { home, pw: null });
  assert.equal(none.words, null);
  assert.match(none.note, /no Soul/);
});

test('picture: the shot goes to the directory as base64url, signed in as the creator', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'g10-')), file = join(dir, 'shot.png');
  writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  let sent;
  const get = async (url, init) => ((sent = { url, init }), { ok: true, json: async () => ({ world: { picture: 'data:image/png;base64,iVBORw==' } }) });
  const r = await setListPicture({ directory: 'http://127.0.0.1:9/', world: 'mine', as: 'ann', file }, get);
  assert.equal(sent.url, 'http://127.0.0.1:9/v1/worlds/settings');
  assert.equal(sent.init.headers.authorization, 'Bearer test:ann');
  assert.deepEqual(JSON.parse(sent.init.body), { world: 'mine', picture: 'iVBORw' });
  assert.equal(r.ok, true);
  const refused = async () => ({ ok: false, status: 403, json: async () => ({ refused: 'not-the-creator' }) });
  await assert.rejects(setListPicture({ directory: 'http://d/', world: 'mine', as: 'bob', file }, refused), { code: 'not-the-creator' });
});

/** #5934: a stand-in for Playwright: a page that is ready by `how` ('capture', 'shot-ready' or neither), whose
 *  screenshots are `shotBytes` long, and whose full Chromium is missing when `noFull`. */
const RUNNER = `${'np'}x`;
function fakePw({ how, shotBytes = 1000, missing = [], shots = [], aim = { eye: [1, 2, 3], target: [0, 0, 0] }, frame, asked = [] }) {
  const page = {
    goto: async () => {},
    waitForTimeout: async () => {},
    screenshot: async (o) => { shots.push(o); return Buffer.alloc(shotBytes); },
    waitForFunction: async (fn) => {
      const g = globalThis, kept = [g.v2, g.__shotReady];
      g.v2 = how === 'capture' ? { capture: { ready: () => true } } : undefined;
      g.__shotReady = how === 'shot-ready';
      try { const v = fn(); if (!v) throw new Error('timeout'); return { jsonValue: async () => v }; } finally { [g.v2, g.__shotReady] = kept; }
    },
    evaluate: async (fn, args) => {
      const src = String(fn);
      if (src.includes('webgl2')) return true;
      if (src.includes('capture.aim')) { asked.push(args); return { spot: { id: 'n-1', name: args[0], role: args[0] === 'Oriel' ? 'soul' : 'thing' }, aim, ...(frame ? { frame } : {}) }; }
      if (src.includes('director')) return 1_000_000;
      return undefined;
    },
  };
  return { chromium: { launchPersistentContext: async (_, o) => {
    // The driver's own words for a browser that is not there, the terminal line after them as it gives it.
    if (missing.includes(o.channel ?? 'default')) throw new Error(o.channel && o.channel !== 'chromium' ? `Chromium distribution '${o.channel}' is not found at /x\nRun "${RUNNER} playwright install ${o.channel}"` : `Executable doesn't exist at /x\n${RUNNER} playwright install`);
    return { pages: () => [page], clearCookies: async () => {}, close: async () => {} };
  } } };
}

test('#5934 A1, A2: a page with no capture hook is drawn with its own camera, and the answer says so; --eyes there is refused', async () => {
  const home = mkdtempSync(join(tmpdir(), 'g10-')), out = join(home, 'lamp.png'), shots = [];
  const r = await shoot(parseShoot(['lamp']), { page: 'https://soul.example/w/x/', out, profile: join(home, 'p'), pw: fakePw({ how: 'shot-ready', shots }) });
  assert.deepEqual([r.ok, r.picture, r.spot, r.camera.mode, r.eyes], [true, out, null, 'page', false]);
  assert.match(r.camera.is, /page's own camera/);
  assert.match(r.fallback, /no capture hook/);
  assert.equal(shots.at(-1).path, out);
  await assert.rejects(shoot(parseShoot(['Oriel', '--eyes']), { page: 'https://soul.example/w/x/', out, profile: join(home, 'p'), pw: fakePw({ how: 'shot-ready' }) }), { code: 'eyes-need-capture' });
});

test('#5934 A2: with the capture hook the camera is named: aimed at a thing, or the Soul\'s own eyes', async () => {
  const home = mkdtempSync(join(tmpdir(), 'g10-')), out = join(home, 'x.png');
  const aimed = await shoot(parseShoot(['lamp']), { page: 'https://soul.example/v2/', out, profile: join(home, 'p'), pw: fakePw({ how: 'capture' }) });
  assert.deepEqual([aimed.camera.mode, aimed.camera.eye, aimed.spot.name], ['aimed', [1, 2, 3], 'lamp']);
  const eyes = await shoot(parseShoot(['Oriel', '--eyes']), { page: 'https://soul.example/v2/', out, profile: join(home, 'p'), pw: fakePw({ how: 'capture' }) });
  assert.deepEqual([eyes.camera.mode, eyes.eyes], ['eyes', true]);
  assert.match(eyes.camera.is, /own eyes/);
});

test('#5934 A1: no flag at all: a page that stays drawn counts, a blank one is refused', async () => {
  const home = mkdtempSync(join(tmpdir(), 'g10-'));
  const page = (bytes) => fakePw({ how: null, shotBytes: bytes }).chromium.launchPersistentContext(home, {}).then((c) => c.pages()[0]);
  assert.equal((await drawnOf(await page(60_000), { fallback: true, held: 0 })).ready, 'canvas');
  await assert.rejects(drawnOf(await page(5_000), { fallback: true, held: 0 }), { code: 'page-not-drawing' });
  await assert.rejects(drawnOf(await page(60_000), { fallback: false }), { code: 'page-not-drawing' }, 'callers that need the hook still wait for it');
});

test('#5934 A3, souls#6569: the computer\'s Chrome, else Edge, else Playwright\'s Chromium, else its default; with none, no terminal line', async () => {
  const home = mkdtempSync(join(tmpdir(), 'g10-')), out = join(home, 'x.png');
  const drew = async (missing) => (await shoot(parseShoot(['lamp']), { page: 'https://soul.example/v2/', out, profile: join(home, 'p'), pw: fakePw({ how: 'capture', missing }) })).browser;
  assert.equal(await drew([]), 'chrome');
  assert.equal(await drew(['chrome']), 'msedge');
  assert.equal(await drew(['chrome', 'msedge']), 'chromium');
  assert.equal(await drew(['chrome', 'msedge', 'chromium']), 'default', 'only the headless shell: Playwright\'s default drew it');
  await assert.rejects(drew(['chrome', 'msedge', 'chromium', 'default']), (e) => e.code === 'no-browser' && e.message === `${NO_BROWSER} (no Chrome, Edge or Chromium found)`);
  assert.equal(NO_BROWSER, 'Pictures are not set up on this computer. `recordings setup` says what is missing.');
  assert.doesNotMatch(NO_BROWSER, /\bnp[mx]\b/);
  const pictures = help(home, null, 'pictures').text; // K32 (#6083): the pictures page
  assert.match(pictures, /this computer's Chrome or Edge, driven by a small helper program; with none, the answer gives words and says why\./);
  assert.ok(pictures.includes('`recordings setup`') && pictures.includes('On yes, `recordings setup --yes`.'));
  for (const camera of ['eyes', 'aimed', 'page']) assert.ok(pictures.includes(`("${camera}")`), camera);
});

// souls#7545: `--face`, a Soul's head and shoulders, to check a look against its description.
test('--face: a Soul\'s head and shoulders, drawn large and cut to its face band unless the page frames it', async () => {
  const f = parseShoot(['Oriel', '--face']);
  assert.deepEqual([f.face, f.eyes, f.size], [true, false, [FACE_DRAWN, FACE_DRAWN]]);
  assert.deepEqual(parseShoot(['Oriel', '--face', '--size', '800x800']).size, [800, 800]);
  assert.throws(() => parseShoot(['Oriel', '--face', '--eyes']), { code: 'usage' });

  // The page's Soul camera: 1.3 m above the feet, looked at from 3.5 m out and 2.5 m up (capture.ts aimOnThing).
  const target = [10, 1.3, -4], aim = { eye: [13.5, 3.8, -0.5], target }, size = [FACE_DRAWN, FACE_DRAWN];
  const clip = faceClip(aim, size);
  assert.equal(clip.width, clip.height, 'a square');
  assert.ok(clip.x >= 0 && clip.y >= 0 && clip.x + clip.width <= size[0] && clip.y + clip.height <= size[1], 'inside the picture');
  assert.ok(clip.y < size[1] / 2 && clip.y + clip.height > size[1] / 2, 'the aim point (1.3 m, the chest) is in the band');
  assert.ok(Math.abs(clip.x + clip.width / 2 - size[0] / 2) < 2, 'centred on the Soul');
  assert.ok(clip.width < size[0] / 3, `a head and shoulders, not the whole Soul: ${clip.width} px`);
  assert.equal(faceClip(undefined, size), null, 'no camera: no cut');

  const home = mkdtempSync(join(tmpdir(), 'face-')), out = join(home, 'me.png'), page = 'https://soul.example/v2/';
  const shots = [], asked = [];
  const cut = await shoot(f, { page, out, profile: join(home, 'p'), pw: fakePw({ how: 'capture', shots, aim, asked }) });
  assert.deepEqual([cut.face.framed, cut.face.clip, shots.at(-1).clip], ['cut', clip, clip]);
  assert.deepEqual(asked[0], ['Oriel', false, 'face'], 'the page is asked to frame the face');
  const framedShots = [];
  const framed = await shoot(f, { page, out, profile: join(home, 'p'), pw: fakePw({ how: 'capture', shots: framedShots, frame: 'face' }) });
  assert.deepEqual([framed.face.framed, framedShots.at(-1).clip], ['page', undefined], 'a page that frames the face is taken whole');
  await assert.rejects(shoot(parseShoot(['lamp', '--face']), { page, out, profile: join(home, 'p'), pw: fakePw({ how: 'capture' }) }), { code: 'face-is-a-souls' });
  await assert.rejects(shoot(f, { page, out, profile: join(home, 'p'), pw: fakePw({ how: 'shot-ready' }) }), { code: 'face-needs-capture' });
});

test('look --message: the page\'s own shot camera is put where the owner\'s stood, and a thing is found where it is drawn', async () => {
  // the page worlds serve: `v2` has `capture`, `world` and `director.t` alone (apps/web/src/v2-engine/capture.ts); the camera is `__soulsEntity`'s
  const was = [globalThis.v2, globalThis.__soulsEntity, globalThis.innerWidth, globalThis.innerHeight], put = [];
  class P { constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); } project() { return new P(this.x / 10, this.y / 10, 0.5); } }
  const camera = { position: new P(), updateMatrixWorld: () => put.push('drawn') }, at = { 's.1': [5, 4, 0], 's.2': [20, 0, 0] };
  const v2 = { capture: { ready: () => true, aim: () => null, where: () => [] }, director: { t: 7 }, world: { nodes: new Map(Object.keys(at).map((k) => [k, {}])), frame: (k) => ({ elements: [...Array(12).fill(0), ...at[k], 1] }) } };
  const shotCamera = (eye, to) => { put.push([eye, to]); return { eye, at: to, lifted: 0, closer: 1.25, raised: 0 }; };
  Object.assign(globalThis, { innerWidth: 1000, innerHeight: 500, v2, __soulsEntity: { camera, shotCamera } });
  try {
    assert.deepEqual(lookFrom([[1, 2, 3], [4, 5, 6], [['s-1', 1], ['s-2', 0], ['s-9', 0]]]), { eye: [1, 2, 3], target: [4, 5, 6], closer: 1.25, at: { 's-1': [750, 125], 's-2': 'out of the picture', 's-9': 'not on this page' } });
    assert.deepEqual(put, [[[1, 2, 3], [4, 5, 6]], 'drawn']);
    // the whole shot on that page; and one whose camera cannot be put anywhere is refused, for words
    const home = mkdtempSync(join(tmpdir(), 'g10-')), page = { goto: async () => {}, screenshot: async () => Buffer.alloc(9), waitForFunction: async () => ({ jsonValue: async () => 'capture' }), evaluate: async (fn, args) => (String(fn).includes('webgl2') ? true : args ? fn(args) : String(fn).includes('requestAnimationFrame') ? undefined : fn()) };
    const pw = { chromium: { launchPersistentContext: async () => ({ pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
    const o = { ...parseShoot(['message']), view: { from: [1, 2, 3], to: [4, 5, 6] }, things: [['s-1', 1]] }, how = { page: 'https://soul.example/w/local', out: join(home, 'm.png'), profile: join(home, 'p'), pw };
    const seen = await shoot(o, how);
    assert.deepEqual([seen.ok, seen.camera.eye, seen.camera.closer, seen.in_picture, seen.at], [true, [1, 2, 3], 1.25, { 's-1': [750, 125] }, 7]);
    delete globalThis.__soulsEntity.shotCamera;
    await assert.rejects(shoot(o, how), { code: 'page-not-drawing' });
  } finally { [globalThis.v2, globalThis.__soulsEntity, globalThis.innerWidth, globalThis.innerHeight] = was; }
});
