// K56 (soulsimulation/soulsimulation#6208), on a real local world with fake minds: two Souls of one home meet and speak, and
// `moments` shows one row naming both; once the owner says yes, `recordings film <row id>` writes one picture of it,
// drawn by the world's own page from its public history.
//
// The world is a souls checkout's, with the world's page that films (`tools/playtest/arena/new-engine/old-page.mjs`: the
// district template on run.sh with its public history, and apps/web's page switched to it, as K35 filmed): SOULS_CHECKOUT
// names it, with its engine build (`v2/tools/dev/engine-build.mjs --env`: V2_BIN, V2_REPLICA_PKG), a built apps/web, and
// the people's character set (SOULS_MARS_WEB, else the checkout's mars/viewer/dist/client). The picture needs
// Playwright's Chromium: SOULS_PLAYWRIGHT=<folder with node_modules/playwright>. Without a checkout the test is reported
// skipped (unproved), never passed. Everything is under one temporary folder, removed at the end.
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import { command, makeHome, pairInto } from '../../tools/client-eval/director/home.mjs';
import { recordingsDir } from './recordings.mjs';
import { servedDay } from './moments.mjs';
import { DAY } from '../history/history.mjs';
import { readLog } from '../soul/digest.mjs';

const SOULS = process.env.SOULS_CHECKOUT;
const TEMPLATE = 'worlds/templates/eden-district.json', OWNER = 'k56owner';
const skip = SOULS ? false : 'SOULS_CHECKOUT names no souls checkout with an engine build';
// The real path: memory refuses a path through a link, and the temporary folder is behind one on macOS (/var).
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-k56-')));
let run = null, world = null, h = null;
const ids = {};
const log = (...a) => process.env.K56_LOG && console.log(...a);
async function until(f, ms, what) {
  for (const end = Date.now() + ms; !f();) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((ok) => setTimeout(ok, 250));
  }
}
const last = async (words) => { const r = await command(h, words); log(words.join(' '), '→', r.out.slice(-600)); return r.lines.at(-1); };

before(async () => {
  if (skip) return;
  const { startOldPage } = await import(pathToFileURL(join(SOULS, 'tools/playtest/arena/new-engine/old-page.mjs')).href);
  const pkg = process.env.SOULS_REPLICA_PKG ?? process.env.V2_REPLICA_PKG ?? join(SOULS, 'v2/target/wasm-load/pkg');
  run = await startOldPage({ template: TEMPLATE, dir: join(dir, 'world'), checkout: SOULS, history: true, pkg, bin: process.env.V2_BIN ?? null,
    marsWeb: process.env.SOULS_MARS_WEB ?? join(SOULS, 'mars/viewer/dist/client'), timeoutMs: 600_000 });
  world = run.world;   // run.sh's world: the Souls pair and act there; the page (`run.page`) plays its stream
  h = makeHome(dir, pkg);
  if (process.env.SOULS_PLAYWRIGHT) h.env.SOULS_PLAYWRIGHT = process.env.SOULS_PLAYWRIGHT;
  // Pairing keeps the directory's address as the world's, so the page that films is named here, as K35's `--page`.
  h.env.SOULS_PAGE = run.page;
  for (const name of ['Mira', 'Bo']) ids[name] = await pairInto(h, world, { label: name.toLowerCase(), name, owner: OWNER });
  for (const id of Object.values(ids)) await command(h, ['act', 'life:join', '--wait', '--soul', id]);
}, { timeout: 15 * 60_000 });

after(async () => {
  if (h) for (const id of Object.values(ids)) await command(h, ['quit', '--soul', id]);
  if (run) await run.stop();
  if (!skip && !process.env.K56_KEEP) rmSync(dir, { recursive: true, force: true });   // the test's own temporary folder
  else if (!skip) console.log(`kept: ${dir}`);
});

test('two Souls meet and speak: moments has one row naming both, and filming it writes one picture', { skip, timeout: 10 * 60_000 }, async () => {
  // Both walk to the commons pavilion (each walk's end names it), then each says a line there and hears the other's.
  const pavilion = (await last(['find', 'commons-pavilion', '--soul', ids.Mira])).found?.find((f) => f.name === 'commons-pavilion')?.id;
  assert.ok(pavilion, 'the district has its commons pavilion');
  for (const id of [ids.Mira, ids.Bo]) await last(['act', `walk:${pavilion}`, '--wait', '--soul', id]);
  for (const id of Object.values(ids)) await last(['here', '--soul', id]);
  await last(['say', 'Hello Bo, lovely to meet you here.', '--soul', ids.Mira]);
  await last(['say', 'Hello Mira, likewise!', '--soul', ids.Bo]);
  const said = (id, what) => readLog(join(h.home, 'souls', id)).some(({ value: v }) => v.type === what);
  const types = (id) => readLog(join(h.home, 'souls', id)).map(({ value: v }) => v.type ?? v.kind).join(',');
  await until(() => said(ids.Mira, 'speech') && said(ids.Bo, 'speech'), 60_000, 'each to hear the other')
    .catch((e) => { throw new Error(`${e.message}: Mira ${types(ids.Mira)}; Bo ${types(ids.Bo)}`); });

  const all = await last(['moments', '--json']);
  const both = all.moments.filter((r) => r.souls.length === 2);
  assert.equal(both.length, 1, JSON.stringify(all.moments.map((r) => [r.place?.name, r.souls.map((s) => s.name), r.text])));
  const [row] = both;
  assert.deepEqual(row.souls.map((s) => s.name).sort(), ['Bo', 'Mira']);
  assert.ok(row.events.some((e) => /Hello/.test(e.said?.words ?? '') || /Heard|Spoke|Talked/.test(e.text)), JSON.stringify(row.events));
  const short = await command(h, ['moments']), answer = short.lines.at(-1);
  log('moments', short.out);
  assert.ok(short.out.trim().length <= 2000, `${short.out.trim().length} characters`);
  const line = answer.moments.find((l) => l.startsWith(row.id));
  assert.match(line, /Mira/); assert.match(line, /Bo/); assert.match(line, /still no/);
  assert.equal(new URL(row.link).searchParams.get('place'), row.place.bare);
  assert.ok(row.link.startsWith(run.page), row.link);
  assert.equal(row.served, 'yes', 'the world\'s public history holds the day');
  const base = JSON.parse(readFileSync(join(h.home, 'config.json'), 'utf8')).worlds[row.world].history;
  assert.equal(await servedDay(base, Math.floor(Date.parse(row.at) * 1000 / DAY) - 400), 'no', 'a day the world never had is not served');

  // Filming: refused until the owner's yes for the Soul that films it; then one picture.
  const off = await last(['recordings', 'film', row.id]);
  assert.deepEqual([off.ok, off.made?.[0]?.code], [false, 'recordings-off']);
  await last(['recordings', 'on', '--soul', row.film.soul]);
  let made = null;
  for (const end = Date.now() + 180_000; Date.now() < end;) {   // the world's history is published in bundles: a moment just past may not be in it yet
    made = await last(['recordings', 'film', row.id]);
    if (made.ok || made.made?.[0]?.code !== 'moment-not-kept') break;
  }
  assert.equal(made.ok, true, JSON.stringify(made));
  const pictures = readdirSync(recordingsDir(join(h.home, 'souls', row.film.soul))).filter((f) => f.endsWith('.jpg'));
  assert.equal(pictures.length, 1);
  const filmed = (await last(['moments', '--json'])).moments.find((r) => r.id === row.id);
  assert.deepEqual(filmed.still, { soul: row.film.soul, record: row.film.record });
  log('row', JSON.stringify({ ...filmed, events: filmed.events.length }), 'film', JSON.stringify(made.made?.[0]));
});
