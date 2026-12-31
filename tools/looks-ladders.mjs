#!/usr/bin/env node
// souls#7545: the reference ladders `look ladder <name>` writes (src/help/ladders.mjs): rendered pictures of GENERATED
// looks only, each rung labelled with the setting it shows. Rendered on the CPU by soulsimulation/soulsimulation'
// `tools/make/humanoid/render-looks.mjs` (the page's own humanoid kit, so a rung looks as the world page draws it), laid
// out with ImageMagick and kept as JPEG, base64, in src/help/looks-ladders.json, which the client carries as text.
//
//   node tools/looks-ladders.mjs --souls <a souls checkout with the looks kit and its assets> [--font <ttf>]
//
// A rung's look is written beside its picture, so an agent can set the rung it chose.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ROOT } from './kit.mjs';

const { values: o } = parseArgs({ options: { souls: { type: 'string' }, font: { type: 'string' } } });
if (!o.souls || !existsSync(join(o.souls, 'tools/make/humanoid/render-looks.mjs'))) {
  console.error('usage: looks-ladders.mjs --souls <souls checkout with tools/make/humanoid/render-looks.mjs> [--font <ttf>]');
  process.exit(2);
}
const font = o.font ?? ['/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find(existsSync);

const plain = { skin: 'medium', hair1: 'dark-brown', top1: 'grey', bottom1: 'denim', shoes1: 'charcoal' };
const weights = [0.8, 1.0, 1.15, 1.3, 1.5];
const BACK = [
  ['ponytail-low', 'fem'], ['slick-pony', 'fem'], ['braid', 'fem'], ['braids-two', 'fem'], ['half-up', 'fem'],
  ['high-bun', 'fem'], ['messy-bun', 'fem'], ['two-buns', 'fem'], ['man-bun', 'masc'], ['top-knot', 'masc'],
  ['mullet', 'masc'], ['long-straight', 'fem'], ['very-long', 'fem'], ['long-wavy', 'fem'], ['curly-shoulder', 'fem'], ['locs', 'masc'],
];
export const LADDERS = {
  weight: {
    caption: 'weight 0.8 to 1.5, fem above and masc below, all else equal (1 an average adult)',
    view: 'full', size: 240, tile: '5x2',
    rungs: ['fem', 'masc'].flatMap((frame) => weights.map((weight) => ({ label: `weight ${weight}`, look: { frame, weight, hair: frame === 'fem' ? 'chin-bob' : 'crop', ...plain } }))),
  },
  'hair-back': {
    caption: 'hair styles seen from behind, labelled by style (a tied style shows from the back: say which it is)',
    view: 'full@180', size: 480, crop: '220x250+130+40', tile: '8x2',
    rungs: BACK.map(([hair, frame]) => ({ label: hair, look: { frame, hair, ...plain } })),
  },
};

const work = mkdtempSync(join(tmpdir(), 'ladders-')), out = {};
try {
  for (const [name, l] of Object.entries(LADDERS)) {
    const list = join(work, `${name}.json`), dir = join(work, name);
    writeFileSync(list, JSON.stringify(l.rungs));
    const r = spawnSync(process.execPath, ['tools/make/humanoid/render-looks.mjs', list, '--views', l.view, '--size', String(l.size), '--out', dir], { cwd: o.souls, stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`render-looks exited ${r.status}`);
    const tiles = readdirSync(dir).filter((f) => f.endsWith('.png')).sort().map((f) => join(dir, f));
    // a full body from behind, cut to the head and back: a bun on top and hair to mid-back both show
    for (const t of l.crop ? tiles : []) if (spawnSync('magick', [t, '-crop', l.crop, '+repage', t], { stdio: 'inherit' }).status !== 0) throw new Error('magick crop failed');
    if (tiles.length !== l.rungs.length) throw new Error(`${name}: ${tiles.length} pictures for ${l.rungs.length} rungs`);
    const jpg = join(work, `${name}.jpg`);
    const m = spawnSync('montage', [...tiles.flatMap((t, i) => ['-label', l.rungs[i].label, t]), ...(font ? ['-font', font] : []), '-pointsize', '15',
      '-tile', l.tile, '-geometry', '+3+3', '-background', '#f2f2f2', '-quality', '82', jpg], { stdio: 'inherit' });
    if (m.status !== 0) throw new Error(`montage exited ${m.status}`);
    out[name] = { caption: l.caption, type: 'image/jpeg', rungs: l.rungs, data: readFileSync(jpg).toString('base64') };
    console.log(`${name}: ${l.rungs.length} rungs, ${readFileSync(jpg).length} bytes`);
  }
} finally { rmSync(work, { recursive: true, force: true }); }
const file = join(ROOT, 'src/help/looks-ladders.json');
mkdirSync(resolve(file, '..'), { recursive: true });
writeFileSync(file, JSON.stringify(out) + '\n');
console.log(`wrote ${file}`);
