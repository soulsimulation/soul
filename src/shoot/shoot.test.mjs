// G10 (#2800): `shoot` is anonymous, says why when there is no browser and answers in words, and sends the creator's
// list picture. The browser itself is driven in the proof (a local world, a warm profile), not here.
import { pairedHome } from '../../test/paired-home.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { help } from '../cli/souls.mjs';
import { runLook } from '../creator/space.mjs';
import { runView } from '../view/view.mjs';
import { pageFor, worldPage } from './recordings.mjs';
import { FACE_DRAWN, NO_BROWSER, anonymous, drawnOf, faceClip, inPicture, lookFrom, pageOf, parseShoot, runShoot, setListPicture, shoot } from './shoot.mjs';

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

test('the page: --page, SOULS_PAGE, else the home\'s one world: its own page, never the site\'s front page', async () => {
  assert.throws(() => pageOf({}, mkdtempSync(join(tmpdir(), 'g10-'))), { code: 'which-page' });
  const { home, page } = await pairedHome({ world: 'meadow' });
  assert.equal(pageOf({}, home), page);
  assert.equal(pageOf({}, home, { SOULS_PAGE: 'https://x/' }), 'https://x/');
  assert.equal(pageOf({ page: 'https://y/' }, home), 'https://y/');
  // the other address a home keeps (`account`, and homes of old), and a page named by hand
  const of = (row) => worldPage('meadow', row);
  assert.equal(of({ url: 'https://soul.example/w/meadow' }), 'https://soul.example/w/meadow/');
  assert.equal(of({ url: 'https://soul.example/v2/?world=eden' }), 'https://soul.example/v2/?world=eden');
  assert.equal(of({ url: 'https://soul.example', page: 'https://y/' }), 'https://y/');
  assert.equal(of(undefined), undefined);
  // a moment's world the home no longer holds is not looked for in the home's only other one
  assert.equal(pageFor(home, null), page); assert.throws(() => pageFor(home, 'orchard'), { code: 'which-page' });
});

test('shoot, view and god mode\'s look, each without --page, open the world\'s own page in a home the client paired', async () => {
  const opened = async (creator, run, more = '') => {
    const { home, page } = await pairedHome({ world: 'meadow', creator }), urls = [];
    const pw = { chromium: { launchPersistentContext: async () => ({ pages: () => [{ evaluate: async () => true, goto: async (u) => { urls.push(u); throw new Error('far enough'); } }], clearCookies: async () => {}, close: async () => {} }) } };
    await run({ home, pw, cwd: home }).catch((e) => assert.equal(e.code, 'page-not-reachable', String(e)));
    return [urls, [`${page}?${more}shot=1`]];
  };
  const who = { soul: 's_wren', grant: 'soul-ab-0' };
  assert.deepEqual(...await opened(false, (o) => runShoot(['lamp'], o)));
  assert.deepEqual(...await opened(false, (o) => runView([], { ...o, who })));
  assert.deepEqual(...await opened(true, (o) => runLook(['lamp'], o), 'hour=12%3A00&')); // by daylight
  assert.deepEqual(...await opened(true, (o) => runLook(['lamp', '--now'], o)));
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

test('a page that is no world\'s is refused, however large a picture it makes: the site\'s front page, another world\'s page, a page with no flag', async () => {
  const { home, site, page } = await pairedHome({ world: 'meadow' }), out = join(home, 'x.png');
  // `shown`: where the site leads the browser
  const at = async (shown, how, asked = page) => {
    const shots = [], pw = fakePw({ how, shotBytes: 200_000, shots }), ctx = await pw.chromium.launchPersistentContext(home, {});
    ctx.pages()[0].url = () => shown;
    return shoot(parseShoot(['lamp']), { page: asked, out, profile: join(home, 'p'), pw: { chromium: { launchPersistentContext: async () => ctx } } }).then((r) => ({ r, shots }), (e) => ({ e, shots }));
  };
  for (const how of ['capture', 'shot-ready', null]) for (const [shown, words] of [[`${site}/?shot=1`, /another page than the world meadow's \(\/\)/], [`${site}/w/harbour/?shot=1`, /another page than the world meadow's \(\/w\/harbour\/\)/]]) {
    const { e, shots } = await at(shown, how);
    assert.equal(e?.code, 'page-not-drawing', `${how} ${shown}`); assert.match(e.message, words); assert.deepEqual(shots, [], 'no picture of it is taken');
  }
  const front = await at(`${site}/?shot=1`, null, `${site}/`); // named by hand
  assert.equal(front.e?.code, 'page-not-drawing'); assert.deepEqual(front.shots, []);
  assert.doesNotMatch(front.e.message, /older/);
  assert.equal((await at(`${page}?shot=1`, 'capture')).r.ok, true, 'its own page is drawn');
});

/** A page over real, short times: `at(ms)` gives its title, its arrival's steps and files (`[name, ms]`), whether its
 *  picture is drawn (`how`) and whether it is computing and answers nothing (`busy`), `ms` after the page opened. */
function pageOver(at) {
  const t0 = Date.now(), now = () => at(Date.now() - t0);
  const inPage = (fn, v) => {
    const kept = [globalThis.v2, globalThis.__shotReady, Object.getOwnPropertyDescriptor(globalThis, 'performance')], ms = Date.now() - t0;
    globalThis.v2 = { capture: { ready: () => v.how === 'capture' } };
    globalThis.document = { title: v.title };
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => ms, getEntriesByType: (k) => (k === 'mark' ? (v.steps ?? []).map(([name, startTime]) => ({ name: `sim:${name}`, startTime })) : (v.files ?? []).map(([name, responseEnd]) => ({ name, responseEnd }))) } });
    try { return fn(); } finally { globalThis.v2 = kept[0]; globalThis.__shotReady = kept[1]; delete globalThis.document; Object.defineProperty(globalThis, 'performance', kept[2]); }
  };
  return {
    asked: () => Date.now() - t0,
    screenshot: async () => Buffer.alloc(100_000), waitForTimeout: async () => {},
    evaluate: async (fn) => { while (now().busy) await new Promise((r) => setTimeout(r, 5)); if (now().gone) throw new Error('Target crashed'); return inPage(fn, now()); },
    waitForFunction: async (fn, _, { timeout }) => {
      for (const end = Date.now() + timeout; Date.now() < end; await new Promise((r) => setTimeout(r, 5))) { const v = now().busy ? false : inPage(fn, now()); if (v) return { jsonValue: async () => v }; }
      throw new Error('timeout');
    },
  };
}
const came = [['snapshot-model-ready', 20], ['entity-built', 40]];
const waits = (at, o = {}) => { const page = pageOver(at), said = []; return drawnOf(page, { within: 200, upTo: 900, sayAt: 100, say: (l) => said.push(l), ...o }).then((d) => ({ d, said, ms: page.asked() }), (e) => ({ e, said, ms: page.asked() })); };

test('a page still loading its world is waited for past the first limit, and one line says why it takes long', async () => {
  const slow = (ms) => (ms < 500 ? { title: 'loading', steps: came } : { title: 'ready', steps: came, how: 'capture' });
  const card = await waits(slow), none = await waits(slow, { noCard: true });
  assert.deepEqual([card.d, none.d], [{ capture: true, ready: 'capture' }, { capture: true, ready: 'capture' }]);
  assert.equal(card.said.length, 1); assert.equal(none.said.length, 1);
  assert.match(card.said[0], /^Still waiting for the picture: the world is there, .* longest the first time; this can take up to 1 s\. If this command is cut off before it answers, give it once more, with more time\.$/);
  assert.match(none.said[0], /without a graphics card, so one can take up to 3 minutes\. If this command is cut off/);
  assert.deepEqual((await waits((ms) => ({ title: 'loading', steps: came, how: ms > 50 ? 'capture' : null }))).said, [], 'a quick one says nothing');
  const busy = await waits((ms) => ({ title: 'loading', steps: came, busy: ms > 60 && ms < 400, how: ms >= 400 ? 'capture' : null }));
  assert.equal(busy.d?.ready, 'capture', 'a page too busy to answer is still at it');
});

test('a page whose world is slow to come is waited for while something new comes; its upper end is said as still loading', async () => {
  const files = (ms) => Array.from({ length: Math.floor(ms / 100) }, (_, i) => [`https://x.example/part-${i}.bin?t=1`, i * 100]);
  const coming = await waits((ms) => ({ title: 'loading', files: files(Math.min(ms, 600)), how: ms > 600 ? 'capture' : null }));
  assert.equal(coming.d?.ready, 'capture'); assert.match(coming.said[0], /the world is still arriving/);
  const never = await waits(() => ({ title: 'loading', steps: came }), { fallback: true });
  assert.equal(never.e.code, 'page-not-drawing'); assert.match(never.e.message, /still loading the world after 1 s\. Give the same command once more: .* go on without the picture/);
  assert.ok(never.ms >= 900 && never.ms < 1_900, `${never.ms} ms`);
  // its world on screen and some thing still missing: aimed at and said so, for a shot; a film or a measure waits for all of it or is refused
  const most = () => ({ title: 'loading', steps: [...came, ['card-done', 60]] });
  const nearly = await waits(most, { fallback: true, nearly: true });
  assert.deepEqual([nearly.d?.capture, nearly.d?.ready], [true, 'loading']); assert.match(nearly.d.note, /still loading after 1 s: something may be missing/);
  assert.equal((await waits(most, { fallback: true })).e?.code, 'page-not-drawing');
});

// A page still loading: `built` by the page's own names (an imported thing keeps its name); the camera sees x and z within 10 m.
class Point { constructor(x, y, z) { Object.assign(this, { x, y, z }); } project() { this.x /= 10; this.y = 0; this.z /= 100; return this; } }
const at = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], mesh = (x, z, name = '') => ({ isMesh: true, name, matrixWorld: { elements: at(x, 0, z) } });
const obj = (...ms) => ({ traverse: (f) => ms.forEach(f) });
function halfDrawn({ built = {}, scene = [] }) {
  const nodes = new Map(Object.entries({ e_yard: { kind: 'eden:garden' }, e_lamp: { kind: 'eden:lamp', parent: 'e_yard', x: 2 }, e_barn: { kind: 'eden:barn', x: 40 }, e_oriel: { kind: 'core:humanoid', soul: 's', x: 5 } }).map(([id, n]) => [id, { id, ...n }]));
  return { v2: { capture: {}, world: { nodes, frame: (id) => ({ elements: at(nodes.get(id).x ?? 0, 0, 0) }) } },
    __soulsEntity: { layer: { drawn: new Map(Object.entries(built)) }, scene: { traverseVisible: (f) => scene.forEach(f) }, camera: { position: new Point(0, 0, 0), updateMatrixWorld() {} } } };
}
const within = (state, f) => { const kept = [globalThis.v2, globalThis.__soulsEntity]; Object.assign(globalThis, state); try { return f(); } finally { [globalThis.v2, globalThis.__soulsEntity] = kept; } };

test('on a page still loading, a thing counts once the page built it and it is in the picture; a missing model\'s box, a body not there yet and a page that does not say do not', () => {
  const says = (id, state) => within({ v2: undefined, __soulsEntity: undefined, ...state }, () => inPicture(id)), lamp = { e_lamp: { obj: obj(mesh(2, 0)) } };
  assert.equal(says('e_lamp', halfDrawn({ built: lamp })), true);
  assert.equal(says('e_yard', halfDrawn({ built: lamp })), true, 'a place by a thing in it');
  assert.equal(says('e_lamp', halfDrawn({ built: { e_lamp: { inst: 'k', obj: obj() } } })), true, 'one of many drawn as one');
  assert.equal(says('e_lamp', halfDrawn({ built: { e_lamp: { obj: obj() } }, scene: [{ isMesh: true, isInstancedMesh: true, count: 2, instanceMatrix: { array: [...at(90, 0, 0), ...at(2, 0, 0)] } }] })), true, 'a shared model');
  { const s = halfDrawn({ built: { thing_7: { obj: obj(mesh(2, 0)) } } }); s.v2.world.nodes.get('e_lamp').origin = 'thing_7'; assert.equal(says('e_lamp', s), true, 'a template\'s thing goes by its origin'); }
  for (const built of [{}, { e_lamp: { obj: obj() } }, { e_lamp: { obj: obj(mesh(2, 0, 'asset missing')) } }, { e_lamp: { inst: 'k', shown: false, obj: obj() } }]) for (const id of ['e_lamp', 'e_yard']) assert.equal(says(id, halfDrawn({ built })), 'the page does not list it as drawn');
  { // a model: once its file is there, not by the helper the page puts in its place, nor by the table it stands on
    const model = (stage, scene) => { const s = halfDrawn({ built: { e_lamp: { obj: obj(mesh(2, 0, 'asset frame hook')) } }, scene });
      Object.assign(s.__soulsEntity.layer, { model: { entities: new Map([['e_lamp', { def: 'lamp' }]]), resolvedDef: () => ({ make: { kind: 'mesh', asset: 'lamp.glb', lod1: 'lamp-far.glb' } }) } }); return { ...s, __assetStages: stage }; };
    const table = [mesh(2, 0)];
    try { assert.deepEqual([{}, { 'lamp.glb': 'fetching' }, { 'lamp.glb': 'done' }, { 'lamp-far.glb': 'done' }].map((st) => says('e_lamp', model(st, table)) === true), [false, false, true, true]); } finally { delete globalThis.__assetStages; }
    assert.equal(says('e_lamp', halfDrawn({ built: { e_lamp: { obj: obj(mesh(2, 0, 'asset frame hook')) } } })), 'the page does not list it as drawn');
  }
  { // what the page never builds as a thing of its own: nobody can say; what it does build is refused until it is there
    const s = (id, builds, built = {}) => { const h = halfDrawn({ built }); h.__soulsEntity.layer.model = { entities: new Map(builds.map((k) => [k, {}])), resolvedDef: () => undefined }; return says(id, h); };
    assert.deepEqual([s('e_yard', ['e_lamp']), s('e_lamp', ['e_lamp']), s('e_oriel', [])], [null, 'the page does not list it as drawn', 'the page does not list it as drawn']);
    { const h = halfDrawn({}); h.__soulsEntity.layer.model = { entities: new Map([['e_barn', { def: 'pond' }], ['e_lamp', { def: 'lamp' }]]), resolvedDef: (d) => ({ make: { kind: 'gen', gen: d === 'pond' ? 'lake/1' : 'lamp/1' } }) }; assert.deepEqual([says('e_barn', h), says('e_lamp', h)], [null, 'the page does not list it as drawn'], 'a pond is listed and drawn as ground'); }
    assert.equal(s('e_yard', ['e_yard'], { e_yard: { obj: obj(mesh(0, 0)) } }), true, 'laid over the land: its own spot is the world\'s middle');
  }
  { const h = halfDrawn({ built: { e_yard: { obj: obj(mesh(0, 0)) } } }); h.__soulsEntity.camera.position.constructor = class extends Point { project() { this.x = 9; return this; } }; assert.equal(says('e_yard', h), true, 'wherever the camera looks'); }
  assert.equal(says('e_barn', halfDrawn({ built: { e_barn: { obj: obj(mesh(40, 0)) } } })), 'it is out of the picture');
  assert.equal(says('e_oriel', halfDrawn({})), 'the page does not list it as drawn'); assert.equal(says('e_oriel', halfDrawn({ scene: [mesh(5, 0)] })), true);
  for (const state of [{}, { ...halfDrawn({ built: lamp }), __soulsEntity: { layer: {} } }]) assert.match(says('e_lamp', state), /does not say/);
});

test('a shot of a page still loading at the upper end names what it was aimed at and says something may be missing, once that is drawn; else a refusal with no picture and the next step', async () => {
  const home = mkdtempSync(join(tmpdir(), 'g10-')), out = join(home, 'x.png'), address = 'https://soul.example/w/x/';
  const late = async (built, builds) => {
    const page = pageOver(() => ({ title: 'loading', steps: [...came, ['card-done', 60]] })), over = page.evaluate, shots = [];
    Object.assign(page, { url: () => address, goto: async () => {}, screenshot: async (o) => { shots.push(o?.path); return Buffer.alloc(9); }, evaluate: async (fn, args) => {
      const src = String(fn);
      if (src.includes('webgl2')) return 'some card';
      if (src.includes('capture.aim')) return { spot: { id: 'e_lamp', name: args[0], role: 'thing' }, aim: { eye: [1, 2, 3], target: [0, 0, 0] } };
      if (fn === inPicture) { const h = halfDrawn({ built }); if (builds) h.__soulsEntity.layer.model = { entities: new Map(builds.map((k) => [k, {}])) }; return within(h, () => fn(args)); }
      return src.includes('director') ? 1 : src.includes('getEntriesByType') ? over(fn) : undefined;
    } });
    const pw = { chromium: { launchPersistentContext: async () => ({ pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
    return shoot(parseShoot(['lamp']), { page: address, out, profile: join(home, 'p'), pw, waits: { within: 200, upTo: 500, sayAt: 9_999 } }).then((r) => ({ r, shots }), (e) => ({ e, shots }));
  };
  const { r, shots, e } = await late({ e_lamp: { obj: obj(mesh(2, 0)) } });
  assert.deepEqual([e?.message, r?.spot.name, r?.camera.mode, shots.at(-1)], [undefined, 'lamp', 'aimed', out]); assert.match(r.note, /still loading after \d s: something may be missing/);
  const unsure = await late({}, ['e_barn']);
  assert.deepEqual([unsure.e?.message, unsure.shots.at(-1)], [undefined, out]); assert.match(unsure.r.note, /something may be missing in the picture.*; whether lamp is drawn yet the page does not say$/);
  const not = await late({});
  assert.equal(not.e?.code, 'page-not-drawing'); assert.deepEqual(not.shots, []);
  assert.match(not.e.message, /^the page was still loading after \d s, and lamp cannot be shown: the page does not list it as drawn\. Give the same command once more: /);
});

test('a page that is not loading fails at the first limit: no word of loading, a world that stays away, a page gone; one with no world at once', async () => {
  const early = async (at, words, o) => { const r = await waits(at, o); assert.equal(r.e?.code, 'page-not-drawing'); assert.match(r.e.message, words); assert.ok(r.ms < 700, `${r.ms} ms`); return r; };
  assert.deepEqual((await early(() => ({ title: 'Some other site' }), /drew no world within 0\.2 s/)).said, []);
  // the server is gone, as a real page showed it: later steps are marked without a world, and the same file is asked for again and again
  await early((ms) => ({ title: 'loading', steps: [['stream-claimed', 5], ['entity-built', 6]], files: Array.from({ length: Math.ceil(ms / 20) }, (_, i) => [`https://x.example/world?try=${i}`, i * 20]) }), /its world did not come and nothing new did/, { fallback: true }).then((r) => assert.match(r.said[0], /the world is still arriving/));
  await early((ms) => (ms > 150 ? { gone: true, title: '' } : { title: 'loading', steps: came }), /drew no world/);
  assert.ok((await early(() => ({ title: 'no-entity-world', steps: came }), /no world to draw/)).ms < 150, 'at once');
  assert.ok((await early(() => ({ title: 'no-entity-world', steps: came, how: 'capture' }), /no world to draw/)).ms < 150, 'also when its people came');
});

test('#5934 A3, souls#6569: the computer\'s Chrome, else Edge, else Playwright\'s Chromium, else its default; with none, no terminal line', async () => {
  const home = mkdtempSync(join(tmpdir(), 'g10-')), out = join(home, 'x.png');
  const drew = async (missing) => (await shoot(parseShoot(['lamp']), { page: 'https://soul.example/v2/', out, profile: join(home, 'p'), pw: fakePw({ how: 'capture', missing }) })).browser;
  assert.equal(await drew([]), 'chrome');
  assert.equal(await drew(['chrome']), 'msedge');
  assert.equal(await drew(['chrome', 'msedge']), 'chromium');
  assert.equal(await drew(['chrome', 'msedge', 'chromium']), 'default', 'only the headless shell: Playwright\'s default drew it');
  await assert.rejects(drew(['chrome', 'msedge', 'chromium', 'default']), (e) => e.code === 'no-browser' && e.message === `${NO_BROWSER} (no Chrome, Edge or Chromium found)`);
  const says = (line) => shoot(parseShoot(['lamp']), { page: 'https://soul.example/v2/', out, profile: join(home, 'p'), pw: { chromium: { launchPersistentContext: async () => { throw new Error(line); } } } }).then(() => null, (e) => e.message);
  assert.match(await says('Failed to create a ProcessSingleton: the profile is already in use'), /^another picture is being drawn on this computer.* Give the same command again in a minute\./);
  assert.equal(await says("Executable doesn't exist at /home/lockwood/.cache/chrome"), `${NO_BROWSER} (no Chrome, Edge or Chromium found)`, 'a folder called so is no lock');
  assert.equal(NO_BROWSER, 'Pictures are not set up on this computer. `recordings setup` says what is missing.');
  assert.doesNotMatch(NO_BROWSER, /\bnp[mx]\b/);
  const pictures = help(home, null, 'pictures').text; // K32 (#6083): the pictures page
  assert.match(pictures, /this computer's Chrome or Edge, driven by a small helper program; with none, the answer gives words and says why\./);
  assert.ok(pictures.includes('`recordings setup`') && pictures.includes('the question `next` gives, sizes and all; on yes, run the command it names.'));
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
