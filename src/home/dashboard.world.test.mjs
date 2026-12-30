// souls#6440, on a real local world with fake minds: two Souls of one home meet and speak at the commons pavilion; the
// owner opens the dashboard, sees the meeting in its Moments list naming both with a link on the world's page, turns
// recordings on with one click, clicks "Make a clip", and the clip made by the page's route plays in place.
//
// The world is as in clip.world.test.mjs: SOULS_CHECKOUT names a souls checkout with its engine build (V2_BIN,
// V2_REPLICA_PKG), a built apps/web and the people's character set (SOULS_MARS_WEB); the clip and the test's own look at
// the page need Playwright's Chromium (SOULS_PLAYWRIGHT, else the global npm folder) on a machine with a GPU. Without
// either the test is reported skipped by name (unproved), never passed. DASHBOARD_SHOT=<folder> keeps stills of the page.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import { CLI, command, makeHome, pairInto } from '../../tools/client-eval/director/home.mjs';
import { findPlaywright, globalNodeModules } from '../shoot/shoot.mjs';
import { readLog } from '../soul/digest.mjs';

const SOULS = process.env.SOULS_CHECKOUT;
const TEMPLATE = 'worlds/templates/eden-district.json', OWNER = 'k6440owner', SECONDS = 10;
const pw = SOULS ? findPlaywright([process.env.SOULS_PLAYWRIGHT, globalNodeModules()]) : null;
const skip = !SOULS ? 'SOULS_CHECKOUT names no souls checkout with an engine build' : !pw ? 'no Playwright on this machine (SOULS_PLAYWRIGHT)' : false;
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-6440-')));
let run = null, world = null, h = null, served = null, browser = null;
const ids = {};
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(f, ms, what) {
  for (const end = Date.now() + ms; !(await f());) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await wait(250);
  }
}
const last = async (words) => (await command(h, words)).lines.at(-1);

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
  await browser?.close();
  served?.kill();
  if (h) for (const id of Object.values(ids)) await command(h, ['quit', '--soul', id]);
  if (run) await run.stop();
  rmSync(dir, { recursive: true, force: true });   // the test's own temporary folder, made even when skipped
});

test('the dashboard lists the meeting naming both; one click turns recordings on, one makes a clip that plays in place', { skip, timeout: 12 * 60_000 }, async () => {
  const named = async (name) => (await last(['find', name, '--soul', ids.Mira])).found?.find((f) => f.name === name)?.id;
  const [pavilion, oak1] = [await named('commons-pavilion'), await named('oak-1')];
  assert.ok(pavilion && oak1, 'the district has its commons pavilion and the oak beside it');
  await Promise.all([last(['act', `walk:${pavilion}`, '--wait', '--soul', ids.Mira]), last(['act', `walk:${oak1}`, '--wait', '--soul', ids.Bo])]);
  await last(['say', 'Bo, over here!', '--soul', ids.Mira]);
  await last(['act', `walk:${pavilion}`, '--wait', '--soul', ids.Bo]);
  await last(['say', 'Hello Mira, lovely to meet you here.', '--soul', ids.Bo]);
  await last(['say', 'Hello Bo, likewise!', '--soul', ids.Mira]);
  const said = (id) => readLog(join(h.home, 'souls', id)).some(({ value: v }) => v.type === 'speech');
  await until(() => said(ids.Mira) && said(ids.Bo), 60_000, 'each to hear the other');

  // The page, as `dashboard` starts it, with this home's world page.
  const child = served = spawn(process.execPath, [CLI, 'dashboard', '--serve'], { cwd: h.folder, env: h.env, stdio: ['ignore', 'pipe', 'ignore'] });
  const url = await new Promise((ok, fail) => { let buf = ''; child.stdout.on('data', (d) => { buf += d; const k = buf.indexOf('\n'); if (k >= 0) ok(JSON.parse(buf.slice(0, k)).url); }); child.on('exit', () => fail(new Error('the dashboard did not start'))); });
  browser = await pw.chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1180, height: 900 } });
  await page.goto(url);
  // soulsimulation/soulsimulation#11828: a card for each first; the home's moments stand behind its "more"
  await page.locator('.card').filter({ hasText: 'Mira' }).getByText('Last words').waitFor({ timeout: 60_000 });
  assert.match(await page.locator('.card').filter({ hasText: 'Mira' }).innerText(), /Hello Bo, likewise!/);
  await page.getByText('More about your home').click();
  const row = page.locator('#moments li.moment').filter({ hasText: /Mira and Bo|Bo and Mira/ }).first();
  await row.waitFor({ timeout: 60_000 });
  const link = await row.getByRole('link', { name: 'Watch on the world\'s page' }).getAttribute('href');
  assert.ok(link.startsWith(new URL(run.page).origin) && /[?&]place=/.test(link) && /#t=\d+/.test(link), link);
  assert.equal(await row.getByRole('button', { name: 'Make a clip' }).count(), 0, 'recordings off: the link only');
  const shots = process.env.DASHBOARD_SHOT;
  if (shots) { mkdirSync(shots, { recursive: true }); await page.locator('#moments').screenshot({ path: join(shots, 'moments-off.png') }); }

  await page.locator('#moments').getByRole('button', { name: 'Turn recordings on' }).click();
  const make = row.getByRole('button', { name: 'Make a clip' });
  await make.waitFor({ timeout: 30_000 });
  // The whole span must be past, and published in the world's history.
  await wait(SECONDS * 1000 + 15_000);
  const video = row.locator('video');
  // A moment the world has not yet published is refused with why, and the button is offered again: asked again.
  for (const end = Date.now() + 240_000; !(await video.count());) {
    assert.ok(Date.now() < end, `no clip in four minutes: ${await row.innerText()}`);
    if (await make.count() && await make.isEnabled()) {
      const note = (await row.locator('.acts > span').allInnerTexts()).join(' ').trim();
      assert.ok(!note || /does not hold|did not draw/.test(note), `the clip was refused: ${note}`);
      await make.click();
    }
    await wait(2000);
  }
  await until(() => video.evaluate((v) => v.src.startsWith('blob:') && v.readyState >= 2 && v.currentTime > 1), 30_000, 'the clip to play in place');
  const shown = await video.evaluate((v) => ({ width: v.videoWidth, height: v.videoHeight, at: v.currentTime }));
  assert.deepEqual([shown.width, shown.height], [1280, 720], JSON.stringify(shown));
  if (shots) { await row.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(shots, 'moments-clip.png') }); await row.screenshot({ path: join(shots, 'moment-row.png') }); }
});
