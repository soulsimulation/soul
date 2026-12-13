// K57 (soulsimulation/soulsimulation#6209), on a real local world with fake minds: two Souls of one home meet and speak at the
// commons pavilion; once the owner says yes, `recordings clip <row id>` writes one uncut clip of that moment, played by
// the world's own page from its public history at the world's own speed, 1280x720 at a stated frame rate, in the Soul's
// recordings. souls#6306: then the same moment from the page's own cameras (`--camera follow`, `--camera wide`;
// K57_CAMERAS names others), one file each.
//
// The world is as in moments.world.test.mjs: SOULS_CHECKOUT names a souls checkout with its engine build (V2_BIN,
// V2_REPLICA_PKG), a built apps/web and the people's character set (SOULS_MARS_WEB); the clip needs Playwright's Chromium
// (SOULS_PLAYWRIGHT) on a machine with a GPU. Without a checkout the test is reported skipped (unproved), never passed.
// Everything is under one temporary folder, removed at the end (K57_KEEP keeps it, to look at the clip).
import { strict as assert } from 'node:assert';
import { mkdtempSync, openSync, readSync, closeSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import { command, makeHome, pairInto } from '../../tools/client-eval/director/home.mjs';
import { readRecordings, recordingsDir } from './recordings.mjs';
import { FPS_LEAST } from './clip.mjs';
import { readLog } from '../soul/digest.mjs';

const SOULS = process.env.SOULS_CHECKOUT;
const TEMPLATE = 'worlds/templates/eden-district.json', OWNER = 'k57owner', SECONDS = 30;
const skip = SOULS ? false : 'SOULS_CHECKOUT names no souls checkout with an engine build';
// The real path: memory refuses a path through a link, and the temporary folder is behind one on macOS (/var).
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-k57-')));
let run = null, world = null, h = null;
const ids = {};
const log = (...a) => process.env.K57_LOG && console.log(...a);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(f, ms, what) {
  for (const end = Date.now() + ms; !f();) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await wait(250);
  }
}
const last = async (words) => { const r = await command(h, words); log(words.join(' '), '→', r.out.slice(-800)); return r.lines.at(-1); };

before(async () => {
  if (skip) return;
  const { startOldPage } = await import(pathToFileURL(join(SOULS, 'tools/playtest/arena/new-engine/old-page.mjs')).href);
  const pkg = process.env.SOULS_REPLICA_PKG ?? process.env.V2_REPLICA_PKG ?? join(SOULS, 'v2/target/wasm-load/pkg');
  run = await startOldPage({ template: TEMPLATE, dir: join(dir, 'world'), checkout: SOULS, history: true, pkg, bin: process.env.V2_BIN ?? null,
    marsWeb: process.env.SOULS_MARS_WEB ?? join(SOULS, 'mars/viewer/dist/client'), timeoutMs: 600_000 });
  world = run.world;
  h = makeHome(dir, pkg);
  if (process.env.SOULS_PLAYWRIGHT) h.env.SOULS_PLAYWRIGHT = process.env.SOULS_PLAYWRIGHT;
  h.env.SOULS_PAGE = run.page;
  for (const name of ['Mira', 'Bo']) ids[name] = await pairInto(h, world, { label: name.toLowerCase(), name, owner: OWNER });
  for (const id of Object.values(ids)) await command(h, ['act', 'life:join', '--wait', '--soul', id]);
}, { timeout: 15 * 60_000 });

after(async () => {
  if (h) for (const id of Object.values(ids)) await command(h, ['quit', '--soul', id]);
  if (run) await run.stop();
  if (!skip && !process.env.K57_KEEP) rmSync(dir, { recursive: true, force: true });   // the test's own temporary folder
  else if (!skip) console.log(`kept: ${dir}`);
});

test('two Souls meet and speak: `recordings clip <row id>` writes one uncut 720p clip of it at the world\'s speed', { skip, timeout: 12 * 60_000 }, async () => {
  const named = async (name) => (await last(['find', name, '--soul', ids.Mira])).found?.find((f) => f.name === name)?.id;
  const [pavilion, oak1] = [await named('commons-pavilion'), await named('oak-1')];
  assert.ok(pavilion && oak1, 'the district has its commons pavilion and the oak beside it');
  // Mira waits at the pavilion while Bo stands by the oak 12 m off; Mira calls him, he walks over, and each says a line
  // the other hears: what the clip, from Mira's call (the row's first record with a place), should show.
  await Promise.all([last(['act', `walk:${pavilion}`, '--wait', '--soul', ids.Mira]), last(['act', `walk:${oak1}`, '--wait', '--soul', ids.Bo])]);
  await last(['say', 'Bo, over here!', '--soul', ids.Mira]);
  await last(['act', `walk:${pavilion}`, '--wait', '--soul', ids.Bo]);
  await last(['say', 'Hello Mira, lovely to meet you here.', '--soul', ids.Bo]);
  await last(['say', 'Hello Bo, likewise!', '--soul', ids.Mira]);
  const said = (id) => readLog(join(h.home, 'souls', id)).some(({ value: v }) => v.type === 'speech');
  await until(() => said(ids.Mira) && said(ids.Bo), 60_000, 'each to hear the other');

  const rows = (await last(['moments', '--json'])).moments;
  const row = rows.find((r) => r.souls.length === 2 && (r.place?.bare === pavilion || r.place?.name === 'commons-pavilion'));
  assert.ok(row?.film, `one row at the pavilion names both, with a record to film: ${JSON.stringify(rows.map((r) => [r.place?.name, r.souls.length]))}`);

  // Before the owner's yes: refused, nothing made.
  const off = await last(['recordings', 'clip', row.id]);
  assert.deepEqual([off.ok, off.code], [false, 'recordings-off'], JSON.stringify(off));
  await last(['recordings', 'on', '--soul', row.film.soul]);
  // The whole span must be past, and published in the world's history.
  await wait(Math.max(0, Date.parse(row.last) + (SECONDS + 15) * 1000 - Date.now()));
  let made = null;
  for (const end = Date.now() + 180_000; Date.now() < end;) {
    made = await last(['recordings', 'clip', row.id, '--seconds', String(SECONDS)]);
    if (made.ok || made.code !== 'moment-not-kept') break;
    await wait(5000);
  }
  assert.equal(made.ok, true, JSON.stringify(made));
  log('clip', JSON.stringify({ ...made, path: undefined }));
  assert.deepEqual(made.size, [1280, 720], 'a 720p picture');
  assert.ok(made.fps >= FPS_LEAST, `${made.fps} frames a second`);
  assert.ok(Math.abs(made.seconds - SECONDS) < 1, `${made.seconds} s recorded`);
  // Real speed: the world time the page played over the take is the take's own length, within 15 %.
  assert.ok(Math.abs(made.worldSeconds - made.seconds) <= 0.15 * made.seconds, `world ${made.worldSeconds} s in ${made.seconds} s`);
  const soulDir = join(h.home, 'souls', row.film.soul), files = readdirSync(recordingsDir(soulDir)).filter((f) => f.endsWith('.webm'));
  assert.equal(files.length, 1, 'one clip file');
  const head = Buffer.alloc(4), fd = openSync(join(recordingsDir(soulDir), files[0]), 'r'); readSync(fd, head, 0, 4, 0); closeSync(fd);
  assert.equal(head.toString('hex'), '1a45dfa3', 'a WebM (Matroska) file');
  const index = readRecordings(soulDir);
  assert.equal(index.clips.length, 1);
  assert.ok(index.clips[0].bytes <= index.limitBytes, 'within the limit');
  // Asked again: the kept clip, not a second one.
  const again = await last(['recordings', 'clip', row.id, '--seconds', String(SECONDS)]);
  assert.equal(again.already, true, JSON.stringify(again));

  // souls#6306: the same moment from the page's own cameras, Follow on the row's Soul and the wide of its place: a file
  // each beside the fixed one, each a clip of the stated length, each answer naming the camera the page used.
  // Each take is about 15 MB: room for all of them (the default limit keeps one, the oldest made going first).
  await last(['recordings', '--limit-mb', '100', '--soul', row.film.soul]);
  const kept = { [files[0]]: true };
  for (const camera of (process.env.K57_CAMERAS ?? 'follow,wide').split(',')) {
    const r = await last(['recordings', 'clip', row.id, '--seconds', String(SECONDS), '--camera', camera]);
    log('clip', camera, JSON.stringify({ ...r, path: undefined }));
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.asked, camera);
    // A Follow the page could not draw in the past (a Soul in a look) is a wide, and says so (souls#6957's finding).
    assert.ok(r.camera === camera || (camera === 'follow' && r.camera === 'wide' && /filmed a wide/.test(r.note)), `${camera}: used ${r.camera} (${r.shot})`);
    assert.ok(Math.abs(r.seconds - SECONDS) < 1, `${r.seconds} s recorded`);
    assert.ok(r.fps >= FPS_LEAST, `${r.fps} frames a second`);
    assert.ok(r.clip.file.endsWith(`.${camera}.webm`), r.clip.file);
    kept[r.clip.file] = true;
  }
  const all = readdirSync(recordingsDir(soulDir)).filter((f) => f.endsWith('.webm')).sort();
  assert.deepEqual(all, Object.keys(kept).sort(), 'one file a camera, the fixed one kept');
});
