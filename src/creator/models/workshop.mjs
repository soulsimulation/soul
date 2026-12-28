// `god model <name>`: puts what an agent needs to write a model by code into the home: `models-own/shapes.mjs`, the way to this client's
// shapes, and a script that works, to change. The agent runs its script itself, with plain `node`, under its own app's rules: this client
// never runs a script, for the owner's yes was to this client and not to any code (soulsimulation/soulsimulation#11550).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as making from './making.mjs';

/** The file every script imports: the client that wrote it, and once an upgrade took that one away, the newest in the home. */
export const wayTo = (here, command) => `// Written by the Soul client (\`god model\` writes it again): the shapes a script here imports.
import { existsSync, readdirSync, statSync } from 'node:fs';
const own = ${JSON.stringify(here)}, clients = new URL('../bin/client/', import.meta.url), file = 'src/creator/models/making.mjs';
const newest = () => (existsSync(clients) ? readdirSync(clients) : []).map((d) => new URL(\`\${d}/\${file}\`, clients)).filter((f) => existsSync(f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
const from = existsSync(new URL(own)) ? own : newest()?.href;
if (!from) throw new Error('the Soul client moved: run \`god model <name>\` once more');
const shapes = await import(from);
export const { ${Object.keys(making).filter((k) => !['make', 'loose', 'flickers', 'wrongWith', 'picture', 'oneWord'].includes(k)).join(', ')} } = shapes;
export const make = (name, form, options) => shapes.make(name, form, { command: ${JSON.stringify(command)}, ...options });
`;

/** `{ ok, script, run, ... }`. A script that is there is left as it is. */
export function startModel(name, { home, command }) {
  if (name === 'shapes') throw Object.assign(new Error('model <name>: shapes.mjs is the file every model imports: take another name'), { code: 'usage' });
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(name ?? '')) throw Object.assign(new Error('model <name>: small letters, digits and _, as `model stone_well`'), { code: 'usage' });
  const folder = join(home, 'models-own'), script = join(folder, `${name}.mjs`), there = existsSync(script);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'shapes.mjs'), wayTo(new URL('./making.mjs', import.meta.url).href, command));
  if (!there) writeFileSync(script, readFileSync(fileURLToPath(new URL('./starter.mjs', import.meta.url)), 'utf8').replace('./making.mjs', './shapes.mjs').replace("make('well'", `make('${name}'`));
  return { ok: true, script, ...(there ? { kept: 'your script is as you left it' } : { holds: 'a well that works, as an example: write yours over it' }), run: `node ${making.oneWord(script)}`, then: `it writes ${name}.glb and ${name}-look.png beside it: open the picture, mend, run again, then do its \`next\``, help: `${command} god help model` };
}
