// souls#7545: `look ladder [<name>] [--out <file.jpg>]`, the reference pictures `help looks` names. Each ladder is one
// picture of GENERATED looks (never a person's), every rung labelled with the setting it shows, carried in the client
// as looks-ladders.json (made by tools/looks-ladders.mjs). Written on this computer; nothing is asked of a world.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const LADDER_USAGE = 'look ladder [<name>] [--out <file.jpg>]';
let kept = null;
/** The ladders, by name: {caption, type, rungs: [{label, look}], data (base64)}. */
export const ladders = () => (kept ??= JSON.parse(readFileSync(join(here, 'looks-ladders.json'), 'utf8')));

const fail = (code, detail) => ({ ok: false, code, detail });

/**
 * With no name, the ladders there are; with one, its picture written to `--out` (default `ladder-<name>.jpg` in `cwd`)
 * and its rungs, each with the look it shows, so the rung chosen can be set as it is.
 */
export function ladderCommand(args, { cwd = process.cwd(), all = ladders() } = {}) {
  const words = [...args], k = words.indexOf('--out');
  const out = k < 0 ? undefined : words.splice(k, 2)[1];
  if (k >= 0 && (!out || out.startsWith('--'))) return fail('usage', `--out needs a file. ${LADDER_USAGE}`);
  if (words.length > 1 || words.some((w) => w.startsWith('--'))) return fail('usage', LADDER_USAGE);
  const [name] = words;
  if (name === undefined) return { ok: true, ladders: Object.entries(all).map(([n, l]) => ({ name: n, caption: l.caption, rungs: l.rungs.length })) };
  const l = all[name];
  if (!l) return fail('no-such-ladder', `no ladder called "${name}"; there are: ${Object.keys(all).join(', ')}`);
  const file = resolve(cwd, out ?? `ladder-${name}.jpg`);
  if (!['.jpg', '.jpeg'].includes(extname(file).toLowerCase())) return fail('usage', 'a ladder is written as .jpg');
  writeFileSync(file, Buffer.from(l.data, 'base64'));
  return { ok: true, ladder: name, picture: file, caption: l.caption, rungs: l.rungs.map((r) => ({ label: r.label, look: r.look })) };
}
