// soulsimulation/soulsimulation#10889: `recordings clip --time|--ago … --from … --look …`, any past moment of a world from
// any place. The time and the camera as typed, the three films of one moment, and what is refused in one line. The
// client's own functions that run in the page run here on a small stand-in of it; the real page is the world test's.
process.env.TZ = 'UTC';
import '../../test/guard.mjs';
import { pairedHome, worldsOf } from '../../test/paired-home.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { encode } from '../history/day.mjs';
import { DAY } from '../history/history.mjs';
import { homeCommand } from '../home/commands.mjs';
import { EYE_UP, LOOK_UP, agoOf, filmAgain, parseAgain, pastIn, spotOf, timeOf, timeWord } from './again.mjs';
import { BPS_MOST, CHUNK_PATH, TICK_US, TRACK_PATH } from './clip.mjs';

const PAIRED = await pairedHome({ world: 'garden' }), PAGE = PAIRED.page;
const homeWith = () => { const home = mkdtempSync(join(tmpdir(), 'again-')); writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: worldsOf(PAIRED) })); return home; };
const folder = () => mkdtempSync(join(tmpdir(), 'films-'));
/** The world of these tests: its own clock, begun at 04:49:35 of its first day; it is d3 14:05 there now. */
const BEGAN = (4 * 3600 + 49 * 60 + 35) * 1e6, T = 3 * DAY + (14 * 3600 + 2 * 60 + 11.5) * 1e6, NOW = 3 * DAY + (14 * 3600 + 5 * 60) * 1e6;
const THERE = '--from 12.4,1.6,-3.1 --look table-4'.split(' ');

/** The world's public files, as a visitor's page asks for them. */
const index = (starts, thinned) => encode(new Map([[3, starts.map((us) => [us, 0, new Uint8Array(4)])], ...(thinned ? [[4, thinned]] : [])]));
const files = (more = {}) => {
  const all = { 'views/world.json': JSON.stringify({ history: '/s/w/garden/history/' }),
    'history/everyone/counts/year/0000': encode(new Map([[5, [[0, 1, 4], [3, 1, 9]]]])),
    // A record at time 0 is the world as it was made, no moment of it. The newest minute saved began a minute and a half ago.
    'bundles/00000000/index': index([0, BEGAN, BEGAN + 60e6]), 'bundles/00000003/index': index([T - 11.5e6, NOW - 90e6]), ...more };
  const asked = [];
  return Object.assign(async (url) => {
    const path = new URL(url).pathname, key = Object.keys(all).find((k) => path.endsWith(`/${k}`));
    asked.push(path);
    const body = key && all[key];
    return { ok: !!body, status: body ? 200 : 404, json: async () => JSON.parse(body), arrayBuffer: async () => Uint8Array.from(body).buffer };
  }, { asked });
};

/** The page: a table and a Soul; a camera under the ground (y < 0.2) is lifted, as the page's own does. `shows(us)`: the
 *  time it draws when it is asked for `us`. */
function fakePw({ shows = (us) => us, fps = 30, aims = true, table = 'n4' } = {}) {
  const seen = { launches: 0, urls: [], tracks: [], pins: [] }, routes = [];
  const hit = (path) => routes.find(([m]) => m(new URL(path, PAGE)))?.[1];
  let t = NOW, track = null;
  const spots = { 'table-4': { spot: { id: table, name: 'Table 4', role: 'thing' }, at: [10, 0, -3] }, Wren: { spot: { id: 'n9', name: 'Wren', role: 'soul' }, at: [11, 0, -3] },
    'Picnic table': { spot: { id: 'n5', name: 'Picnic table', role: 'place' }, at: [20, 1, 5] } };
  const v2 = {
    get director() { return { t }; },
    world: { frame: (id) => { const at = Object.values(spots).find((s) => s.spot.id === id).at; return { elements: [...Array(12).fill(0), ...at, 1] }; } },
    capture: { where: () => Object.values(spots).map((s) => s.spot), aim: (name, eyes) => { const s = spots[name]; return s ? { spot: s.spot, aim: { eye: eyes ? [s.at[0], 1.7, s.at[2]] : [0, 9, 0], target: [s.at[0], s.spot.role === 'place' ? s.at[1] : 0.8, s.at[2]] } } : null; } },
  };
  const entity = aims ? { shotCamera: (eye, at) => { const pin = { eye: eye[1] < 0.2 ? [eye[0], 0.4, eye[2]] : eye, at }; seen.pins.push(pin); return pin; } } : {};
  const inPage = (fn, args) => { Object.assign(globalThis, { v2, __soulsEntity: entity }); try { return fn(args); } finally { delete globalThis.v2; delete globalThis.__soulsEntity; } };
  const page = {
    addInitScript: async () => {}, reload: async () => {}, waitForTimeout: async () => {}, setViewportSize: async () => {},
    route: async (match, handler) => { routes.push([match, handler]); },
    goto: async (url) => {
      seen.urls.push(url);
      t = NOW;
      hit(TRACK_PATH)({ fulfill: async (o) => { track = JSON.parse(o.body); seen.tracks.push(track); } });
    },
    waitForFunction: async () => ({ jsonValue: async () => 'capture' }),
    evaluate: async (fn, args) => {
      const src = String(fn);
      if (src.includes('webgl2')) return true;
      if (src.includes('clientWidth')) return [1280, 720];
      if (src.includes('.cue()')) { if (!track) throw new Error('cued before its track was there'); t = shows(track.fromTick * TICK_US); return true; }
      if (src.includes('traverseVisible')) return true;
      if (src.includes('MediaRecorder')) { seen.take = args; await hit(CHUNK_PATH)({ request: () => ({ postDataBuffer: () => Buffer.alloc(1000, 7) }), fulfill: async () => {} }); return { size: [1280, 720], frames: fps * args.seconds, seconds: args.seconds, fps, worldFrom: t, worldTo: t + args.seconds * 1e6 }; }
      if (src.includes('director') || src.includes('capture')) return inPage(fn, args);
      return undefined;
    },
  };
  return { seen, chromium: { launchPersistentContext: async () => (seen.launches++, routes.length = 0, { pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
}
const film = (args, { pw = fakePw(), fetchFn = files(), cwd = folder(), home = homeWith(), wall = () => 0 } = {}) => filmAgain({ home, args, pw, fetchFn, cwd, wall });

test('the time, as an answer says it or in world microseconds, and how long ago', () => {
  assert.equal(timeWord(T), 'd3 14:02:11.50');
  assert.equal(timeOf(timeWord(T)), T, 'what an answer says is what is typed again');
  assert.equal(timeOf('d3 14:02'), T - 11.5e6);
  assert.equal(timeOf(String(T)), T);
  assert.equal(timeWord(timeOf('1764831600000000')), 'd20426 07:00:00.00', 'a world on the wall clock\'s time');
  for (const w of ['14:02', 'd3 24:00', 'd3 14:60', '', 'yesterday', '-5', 'd3 14:02:75']) assert.throws(() => timeOf(w), /--time is a world time/, w);
  assert.deepEqual(['90s', '5m', '1h30m', '2d'].map(agoOf), [90e6, 300e6, 5400e6, 2 * DAY]);
  for (const w of ['', '5', 'm', '30m1h', '0s', '-5m', 'an hour']) assert.throws(() => agoOf(w), /--ago is how long ago/, w);
});

test('the camera: three numbers, or a name; and what else is refused before a browser is opened', () => {
  assert.deepEqual(spotOf('--from', '12.4, 1.6,-3.1'), [12.4, 1.6, -3.1]);
  for (const w of ['table 4', 'Ada, the smith', 'n:12', '4 Privet Drive']) assert.equal(spotOf('--look', w), w);
  for (const w of ['1,2', '1,2,3,4', '7', '']) assert.throws(() => spotOf('--from', w), /--from is three numbers in metres/, w);
  const at = ['--time', String(T)];
  // soulsimulation/soulsimulation#10894: written with an equals sign it is the same
  const same = ['--ago', '90s', '--from', '-43,2.2,9', '--look', 'Ada = Bo', '--seconds', '17'], joined = ['--ago=90s', '--from=-43,2.2,9', '--look=Ada = Bo', '--seconds', '17'];
  assert.deepEqual(parseAgain(joined), parseAgain(same));
  assert.throws(() => parseAgain([...at, ...THERE, '--zoom=2']), /unknown option --zoom=2/);
  for (const [args, why] of [[THERE, /say when/], [[...at, '--ago', '5m', ...THERE], /one of them/], [[...at, '--from', '1,2,3'], /--from and --look/], [['--ago', '5s', ...THERE], /so --ago is 10s or more/],
    [[...at, ...THERE, '--camera', 'follow'], /--camera is the page's own/], [['m:1', ...at, ...THERE], /named by its id, or by --time or --ago/], [[...at, ...THERE, '--out', 'film.mp4'], /a \.webm file/], [[...at, '--from'], /--from needs a value/], [[...at, ...THERE, '--seconds', '40'], /10 to 30/]]) assert.throws(() => parseAgain(args), why);
});

test('one moment from three places: the same world time in each answer, and the command that films it again', async () => {
  const cwd = folder(), home = homeWith(), pw = fakePw(), one = await film(['--time', 'd3 14:02:11.5', ...THERE], { cwd, home, pw });
  assert.equal(one.ok, true, JSON.stringify(one));
  assert.deepEqual(one.time, { from: 'd3 14:02:11.50', to: 'd3 14:02:21.50', fromUs: T, toUs: T + 10e6 });
  assert.deepEqual(one.camera, { from: [12.4, 1.6, -3.1], look: [10, 0.8, -3], at: 'Table 4' });
  assert.equal(one.again, 'recordings clip --time "d3 14:02:11.50" --seconds 10 --from 12.4,1.6,-3.1 --look table-4');
  assert.equal(one.link, `${PAGE}#t=${T}`);
  assert.equal(one.path, join(cwd, 'clip-d3-14-02-11.webm'));
  // A world this home does not hold is named by its address, which both keep, without what signed somebody in.
  const typed = await film(['--time', 'd3 14:02:11.5', ...THERE, '--page', `${PAGE.replace('://', '://ada:secret@')}?as=Ada&token=secret`, '--soul', 'Wren'], { cwd: folder(), home, pw: fakePw() });
  assert.deepEqual([typed.again, typed.link], [`${one.again} --page "${PAGE}" --soul Wren`, one.link]);
  assert.equal(readFileSync(one.path).length, 1000);
  assert.deepEqual([pw.seen.tracks[0].fromTick, pw.seen.tracks[0].toTick, pw.seen.take.bps], [T / TICK_US, T / TICK_US + 200, BPS_MOST]);
  const two = await film(['--time', one.time.from, '--from', '10,7,-3.5', '--look', 'table-4'], { cwd, home, pw }), three = await film(['--time', one.time.from, '--from', 'Wren', '--look', '10,0,-3', '--out', 'eyes.webm'], { cwd, home, pw });
  assert.deepEqual([two, three].map((r) => r.time), [one.time, one.time]);
  assert.deepEqual(three.camera, { from: [11, 1.7, -3], look: [10, 0, -3] }, 'a Soul\'s name is its eyes');
  assert.deepEqual(readdirSync(cwd).sort(), ['clip-d3-14-02-11-2.webm', 'clip-d3-14-02-11.webm', 'eyes.webm']);
});

test('so long ago is by the world\'s own clock and from when it was asked; at a thing the camera stands at eye height, looks at what holds Souls above their feet, and is lifted out of the ground', async () => {
  const pw = fakePw(), r = await film(['--ago', '5m', '--from', 'table-4', '--look', 'Wren'], { pw });
  assert.deepEqual([r.time.from, r.camera.from], [timeWord(NOW - 300e6), [10, EYE_UP, -3]]);
  // The page takes nine seconds to open here: so long ago is still counted from when it was asked.
  const times = [0], slow = await film(['--ago', '5m', '--from', 'table-4', '--look', 'Wren'], { wall: () => times.pop() ?? 9000 });
  assert.equal(slow.time.from, timeWord(NOW - 309e6));
  // Souls sit at that table, and the page's own aim is at their feet.
  assert.deepEqual((await film(['--ago', '5m', '--from', '20,2,9', '--look', 'Picnic table'])).camera, { from: [20, 2, 9], look: [20, 1 + LOOK_UP, 5], at: 'Picnic table' });
  const low = await film(['--ago', '5m', '--from', '4,-2,0', '--look', 'Wren']);
  assert.deepEqual([low.camera.from, /lifted it/.test(low.note)], [[4, 0.4, 0], true]);
});

test('a time before the world\'s past, not saved yet, or in a hole: one line, and no file', async () => {
  const cwd = folder(), none = async (args, o = {}) => { const r = await film(args, { cwd, ...o }); assert.equal(r.ok, false, JSON.stringify(r)); assert.deepEqual(readdirSync(cwd), []); assert.equal(r.detail.includes('\n'), false); return r; };
  const pw = fakePw(), before = await none(['--time', 'd0 04:00', ...THERE], { pw });
  assert.deepEqual([before.code, before.detail, pw.seen.launches], ['before-the-past', 'the world\'s past begins at d0 04:49:35.00, and d0 04:00:00.00 is before that: nothing was filmed', 0]);
  const old = await none(['--ago', '9d', ...THERE]);
  assert.deepEqual([old.code, old.detail], ['before-the-past', 'the world\'s past begins at d0 04:49:35.00, and you asked for a time before that: nothing was filmed']);
  // The page would draw a minute that is not saved yet as one in which nothing happened, with the right time on it.
  const soon = await none(['--ago', '54s', ...THERE]);
  assert.deepEqual([soon.code, soon.detail], ['moment-not-kept', 'd3 14:04:06.00 is not saved yet: it is d3 14:05:00.00 there now, and the past is saved a little later. Send the command in `try` in 1 s: it names this very moment, where --ago would ask for a later one each time']);
  // What it says to send names that very moment, so it works once the time is over; `--ago` again never would.
  assert.ok(soon.try.startsWith('recordings clip --time "d3 14:04:06.00" --seconds 10 --from '), soon.try);
  const args = [...soon.try.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]).slice(2);
  assert.equal(args.includes('--out'), false);
  assert.equal((await film(args, { fetchFn: files({ 'bundles/00000003/index': index([NOW - 90e6, NOW - 30e6]) }) })).time.from, 'd3 14:04:06.00');
  assert.match((await none(['--ago', '20s', ...THERE, '--out', 'mine.webm'])).try, / --out mine\.webm$/);
  assert.equal((await film(['--ago', '55s', ...THERE])).ok, true, 'what happened by then is saved, and nothing did');
  assert.equal((await film(['--ago', '40s', ...THERE], { fetchFn: files({ 'bundles/00000003/index': index([NOW - 90e6, NOW - 30e6]) }) })).ok, true, 'a later minute is saved');
  assert.match((await none(['--time', String(NOW - 5e6), ...THERE])).detail, /d3 14:05:05\.00, the film's end, has not come yet: it is d3 14:05:00\.00 there now/);
  // Nor can it tell an hour of which only the first minute is kept.
  const pw2 = fakePw();
  const thinned = await none(['--time', 'd3 14:02:11.5', ...THERE], { pw: pw2, fetchFn: files({ 'bundles/00000003/index': index([T - 131.5e6, NOW], NOW - 60e6) }) });
  assert.deepEqual([thinned.detail, pw2.seen.launches], ['of the hour of d3 14:02:11.50 the world keeps only the first minute by now: nothing was filmed', 0]);
  assert.equal((await film(['--time', 'd3 14:00:10', ...THERE], { fetchFn: files({ 'bundles/00000003/index': index([T - 131.5e6, NOW], NOW - 60e6) }) })).ok, true, 'the first minute is there');
  const hole = await none(['--time', String(T), ...THERE], { pw: fakePw({ shows: (us) => us + 3600e6 }) });
  assert.match(hole.detail, /does not hold d3 14:02:11\.50: the page showed d3 15:02:11\.50 in its place/);
  // A film a third of a second off is not that moment either.
  assert.equal((await none(['--time', String(T), ...THERE], { pw: fakePw({ shows: (us) => us + 300_000 }) })).code, 'moment-not-kept');
});

test('a name nobody has there, an older page, a computer that cannot draw it: said, and no file', async () => {
  const at = ['--time', String(T)];
  const who = await film([...at, '--from', '1,2,3', '--look', 'the well']);
  assert.deepEqual([who.code, who.detail], ['nothing-by-that-name', 'no Soul, place or thing was called "the well" at d3 14:02:11.50; some there: Table 4, Wren, Picnic table']);
  assert.equal((await film([...at, ...THERE], { pw: fakePw({ aims: false }) })).code, 'page-cannot-aim');
  const slow = await film([...at, ...THERE], { pw: fakePw({ fps: 3 }) });
  assert.equal(slow.code, 'cannot-draw');
  assert.match(slow.detail, /^This clip was drawn too slowly \(3 frames a second, under 5\), so it was not kept; /);
  const instead = async (table) => (await film([...at, ...THERE], { pw: fakePw({ fps: 3, table }) })).instead, full = `${'a1'.repeat(16)}.77`;
  assert.match(await instead(full), new RegExp(`god look ${full}$`));
  for (const odd of ['n4', `${full}; ls`, '$(ls)', '']) assert.match(await instead(odd), /god look 10,-3$/, 'what is no id of a world\'s is not put into a command');
  const rough = await film([...at, ...THERE], { pw: fakePw({ fps: 11.7 }) });
  assert.equal(rough.ok, true, JSON.stringify(rough));
  assert.match(rough.note, /11\.7 frames a second.*good for checking a thing by, not for showing/);
  assert.equal((await film([...at, ...THERE], { pw: null })).code, 'cannot-draw');
  // A world whose files say nothing of its beginning is asked through its page alone.
  const offline = async () => { throw new Error('offline'); };
  assert.equal((await film(['--ago', '50s', ...THERE], { fetchFn: offline })).code, 'moment-not-kept', 'not known to be saved');
  assert.equal((await film([...at, ...THERE], { fetchFn: offline })).ok, true);
});

test('when a past begins: a world on its own clock, and one on the wall clock\'s', async () => {
  const wall = 20_812 * DAY, day = 20_781, first = day * DAY + 44 * 60e6;
  const get = (all) => async (key) => all[key] ?? null, begins = (all) => pastIn(get(all), wall).begins();
  assert.equal(await begins({ 'history/everyone/counts/year/0056': encode(new Map([[5, [[day - 56 * 365 + 3, 1, 2], [day - 56 * 365, 1, 7]]]])), [`bundles/000${day}/index`]: index([first, first + 60e6]) }), first);
  assert.equal(await begins({ 'bundles/00000000/index': index([0, BEGAN]) }), BEGAN, 'a young world has no counts yet');
  assert.equal(await begins({}), null);
});

test('through the home\'s command: no Soul is chosen, and none of its recordings\' yes is asked', async () => {
  const home = homeWith(), cwd = process.cwd(), dir = folder();
  process.chdir(dir);
  try { assert.equal((await homeCommand(home, 'recordings', ['clip', '--time', String(T), ...THERE], { pw: fakePw() })).ok, true); } finally { process.chdir(cwd); }
  assert.equal(readdirSync(dir).length, 1);
});
