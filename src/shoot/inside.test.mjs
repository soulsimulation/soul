// soulsimulation/soulsimulation#11663: a creator's look at a room and a house, inside, over a page that stands in for the browser's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLook } from '../creator/space.mjs';
import { across, arrived, lookInside } from './inside.mjs';
import { shoot } from './shoot.mjs';

const CAM = { eye: [0, 1.6, 0], target: [1, 1.5, 0], fov: 60 };
const ROOM = { id: 's.6', name: 'living', holds: { chair: 2, table: 1 }, souls: ['Ada'] }, BED = { id: 's.7', name: 'bedroom`x`', holds: { bed: 1 } };
const HOUSE = { spot: { id: 's.3', name: 'mill-house', role: 'place' }, room: false, views: [{ shows: 'storey 1 of 2, cut open from above', camera: CAM }, { shows: 'storey 2 of 2, cut open from above', camera: CAM }], storeys: [{ storey: 1, rooms: [ROOM] }, { storey: 2, rooms: [BED] }] };
const LIVING = { spot: { id: 's.6', name: 'living', role: 'place' }, room: true, views: [{ shows: 'cut open from above', camera: CAM }, { shows: 'from its door', camera: CAM, from: 'door', unseen: ['chair'] }], storeys: [{ storey: 1, rooms: [ROOM] }] };

/** A page with these insides: what is done with it, in order, and the sheet it laid out. */
function pageWith(insides, { old = false } = {}) {
  const log = [], made = {};
  const capture = { ready: () => true, where: () => [], aim: (n) => { log.push(`outside ${n}`); return { spot: { id: 's.3', name: n, role: 'place' }, aim: CAM }; }, view: (k) => { log.push(`view ${k}`); return true; }, ...(old ? {} : { inside: (n) => insides[n] ?? null }) };
  const page = {
    setViewportSize: async (s) => { log.push(`${s.width}x${s.height}`); }, screenshot: async () => { log.push('picture'); return Buffer.from('png'); }, goto: async () => {}, waitForFunction: async () => ({ jsonValue: async () => 'capture' }),
    evaluate: async (fn, args) => { if (/webgl2/.test(String(fn))) return true; if (/requestAnimationFrame/.test(String(fn))) return undefined; const was = globalThis.v2; globalThis.v2 = { capture, director: { t: 7 } }; try { return fn(args); } finally { globalThis.v2 = was; } },
    context: () => ({ newPage: async () => ({ setViewportSize: async (s) => { made.size = s; }, setContent: async (h) => { made.html = h; }, screenshot: async (o) => { made.path = o.path; }, close: async () => {} }) }),
  };
  return { page, log, made };
}
const how = (w) => ({ out: '/x/a.png', settle: async () => {}, wait: async () => {}, outside: (p) => p.evaluate(() => globalThis.v2.capture.aim('mill-house')) });

test('a room: cut open from above and from its door, side by side, and what stands in it', async () => {
  const w = pageWith({ living: LIVING }), a = await lookInside(w.page, parseLook(['living']), how(w));
  assert.deepEqual([a.shows, a.room, a.not_seen_from_the_door, a.at], [['cut open from above', 'from its door'], { id: 's-6', name: 'living', holds: { chair: 2, table: 1 }, souls: ['Ada'] }, ['chair'], 7]);
  assert.deepEqual(w.log, ['960x720', 'view 0', 'picture', 'view 1', 'picture', 'view -1', '1280x720']);
  assert.deepEqual([w.made.path, w.made.size, w.made.html.match(/<img/g).length], ['/x/a.png', { width: 1920, height: 754 }, 2]);
  const only = pageWith({ living: LIVING }), b = await lookInside(only.page, parseLook(['living', '--inside', '--size', '800x600']), how(only));
  assert.deepEqual([b.shows, only.log], [['from its door'], ['800x600', 'view 1', 'picture', 'view -1', '800x600']]);
  const nook = pageWith({ living: { ...LIVING, views: [{ shows: 'from its corner', camera: CAM, from: 'corner', unseen: ['chair'] }] } }), c = await lookInside(nook.page, parseLook(['living']), how(nook));
  assert.deepEqual([c.not_seen_from_the_corner, c.not_seen_from_the_door], [['chair'], undefined], 'with no door on record it is a corner');
});

test('a house: outside and every storey, from one page; one that cannot be cut open says so', async () => {
  const w = pageWith({ 'mill-house': HOUSE }), a = await lookInside(w.page, parseLook(['mill-house']), how(w));
  assert.deepEqual(a.shows, ['outside', 'storey 1 of 2, cut open from above', 'storey 2 of 2, cut open from above']);
  assert.deepEqual(a.storeys.map((s) => [s.storey, s.rooms.map((r) => r.name)]), [[1, ['living']], [2, ['bedroom x']]], 'names are cleaned');
  assert.deepEqual(w.log, ['960x720', 'outside mill-house', 'picture', 'view 0', 'picture', 'view 1', 'picture', 'view -1', '1280x720']);
  const rock = pageWith({ 'mill-house': { ...HOUSE, views: [], storeys: [], closed: 'rock is drawn as one solid thing' } }), b = await lookInside(rock.page, parseLook(['mill-house']), how(rock));
  assert.deepEqual([b, rock.log], [{ closed: "it can't be cut open: rock is drawn as one solid thing" }, []], 'then from all sides, as any thing');
  await assert.rejects(lookInside(w.page, parseLook(['mill-house', '--inside']), how(w)), (e) => e.code === 'look-inside.no-room' && e.choices.includes('living'));
  assert.deepEqual([across(1), across(2), across(4), across(5)], [1, 2, 2, 3]);
});

test('what is no house is looked at as before, and so is all on a page from before', async () => {
  const w = pageWith({}), old = pageWith({}, { old: true });
  assert.equal(await lookInside(w.page, parseLook(['bench 5']), how(w)), null);
  assert.equal(await lookInside(old.page, parseLook(['living']), how(old)), null);
  await assert.rejects(lookInside(w.page, parseLook(['bench 5', '--inside']), how(w)), { code: 'look-inside.no-room' });
  await assert.rejects(lookInside(old.page, parseLook(['living', '--inside']), how(old)), { code: 'look-inside.old-page' });
  for (const words of [['3,4', '--inside'], ['Ada', '--eyes', '--inside']]) assert.throws(() => parseLook(words), { code: 'usage' });
  assert.equal(parseLook(['living']).inside, false);
});

test('a tower with no room on record is looked at whole, as any thing; --inside cuts it open', async () => {
  const lamp = { ...HOUSE, storeys: [{ storey: 1, rooms: [{ id: 's.3#1', name: 'storey 1', holds: {} }] }, { storey: 2, rooms: [{ id: 's.3#2', name: 'storey 2', holds: {} }] }] };
  const w = pageWith({ 'mill-house': lamp });
  assert.deepEqual([await lookInside(w.page, parseLook(['mill-house']), how(w)), w.log], [null, []]);
  assert.deepEqual((await lookInside(w.page, parseLook(['mill-house', '--inside']), how(w))).shows, ['outside', 'storey 1 of 2, cut open from above', 'storey 2 of 2, cut open from above']);
});

test('models still coming are waited for, and not for ever', async () => {
  const left = [2, 1, 0, 0], page = { evaluate: async () => left.shift() ?? 0 };
  assert.equal(await arrived(page, 1000, async () => {}), 0); assert.equal(left.length, 0, 'seen gone twice');
  assert.equal(await arrived({ evaluate: async () => 3 }, -1, async () => {}), 3);
});

test('the whole look: the answer says what the pictures are; `shoot` itself is as it was', async () => {
  const w = pageWith({ living: LIVING }), pw = { chromium: { launchPersistentContext: async () => ({ pages: () => [w.page], clearCookies: async () => {}, close: async () => {} }) } };
  const to = { page: 'https://soul.example/w/local', out: `${process.env.TMPDIR ?? '/tmp'}/living.png`, profile: `${process.env.TMPDIR ?? '/tmp'}/look-inside-profile`, pw }, a = await shoot({ ...parseLook(['living']), whole: true }, to);
  assert.deepEqual([a.ok, a.picture, a.camera.mode, a.shows.length], [true, to.out, 'inside', 2]);
  const plain = await shoot({ ...parseLook(['living']), rooms: false, whole: false }, to);
  assert.equal(plain.camera.mode, 'aimed');
});
