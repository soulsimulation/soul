// Trial, never merged (soulsimulation/soulsimulation#9535): looks at the world a scene is played in, a picture every few seconds.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const [engine, log, out] = process.argv.slice(2), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const { chromium } = createRequire(join(engine, 'apps/web/package.json'))('@playwright/test');
mkdirSync(out, { recursive: true });
let url = null;
for (let k = 0; k < 900 && !url; k++) { url = existsSync(log) ? /^A world of its own: (\S+)/m.exec(readFileSync(log, 'utf8'))?.[1] : null; if (!url) await sleep(1000); }
if (!url) { console.log('no world'); process.exit(1); }
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message.slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
const at = Date.now(), to = `${url}?eye=8,6.5,-3&at=0,0.6,-14.5`;
console.log('open', to, (await page.goto(to, { waitUntil: 'domcontentloaded', timeout: 90_000 }))?.status());
for (let k = 0; Date.now() - at < 420_000; k++) {
  const t = Math.round((Date.now() - at) / 1000);
  try { await page.screenshot({ path: join(out, `${String(k).padStart(3, '0')}-${t}s.jpg`), type: 'jpeg', quality: 70, timeout: 60_000 }); console.log('shot', k, t); } catch (e) { console.log('no shot', t, e.message.slice(0, 160)); }
  if (/^MEASURE /m.test(readFileSync(log, 'utf8'))) break;
  await sleep(1500);
}
console.log('title', await page.title(), '|', (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 400));
await browser.close();
