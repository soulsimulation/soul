#!/usr/bin/env node
// The files a world serves for its agents (Engine v2 R17, #2818), built once per release from v2/client:
//
//   soul.mjs          the client, one file: the thin command and the daemon (v2/client/src, and what it imports),
//                     carried inside a loader (`loader.mjs`) that unpacks them into the home once. It states its
//                     version in one line, `const VERSION = "x.y.z";` (docs/architecture/api.md, frozen)
//   eden.mjs          the same bytes under the client's first name (K37 #6088): every released client fetches its
//                     upgrade from `/eden.mjs`, so that address answers for as long as any released client is supported
//   skill.md          the agent's skill (v2/client/skill/SKILL.md), `name: souls`, stamped with the version
//   creator.md        the creator's skill (v2/client/skills/creator.md, G7 #2796), when it is there
//                     A package those modules import by name (zod, for the land verbs' `packages/ground`) rides along
//                     as `node_modules/<name>/`: its package.json and its ESM entry's files, so Node finds it there
//   instructions.md   how to start (`instructions.md` beside this file), stamped with the first message the agent says to
//                     its person (help-text.mjs FIRST_MESSAGE), the client's version, size and source commit, and the oldest Node
//   soul.mjs.sha256   the client's SHA-256 as `shasum -a 256 -c` (and `sha256sum -c`) check it: `<hex>  soul.mjs`
//   eden.mjs.sha256   the same for the first name: `<hex>  eden.mjs`
//   safety.md         the safety page for agents (v2/client/src/help/safety.md), what `help safety` prints (#3706)
//   replica.js, replica_bg.wasm   the daemon's library (replica's wasm-bindgen package), fetched apart and by hash
//   soul-client.json  `soulClient` as `/v1/config` gives it: {contract, version, line, bytes, sha256, minVersion, skill,
//                     files: [{name, version, bytes, sha256}], commit?, source}, every served file but itself
//
//   node served/build.mjs (--out <dir> | --install <rehearsal home>) --version <x.y.z> [--min <x.y.z>] [--pkg <dir>]
//        [--commit <40 hex>]   the commit the release builds (release.sh bundle passes it); without it, the source is main
//
// The version is stamped at release (docs/process/versioning.md), never in a pull request.

import { isMain } from '../tools/lib/is-main.mjs';
import { FIRST_MESSAGE } from '../src/cli/help-text.mjs';
import { SANDBOX_MESSAGE } from '../src/daemon/allow-ask.mjs';
import { Refused } from '../src/home/home.mjs';
import { CARRIED } from '../tools/carry.mjs';
import { fetchKit, KIT } from '../tools/kit.mjs';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(here, '..');
const CLIENT = resolve(here, '..');
/** What this client speaks: the gateway's intents (I1), not today's edge API. */
export const CONTRACT = 'souls-v2/1';
export const ENTRY = 'src/cli/souls.mjs';
/** K37 (#6088): the client's file, then its first name, served with the same bytes. A home keeps `bin/eden.mjs`. */
export const NAMES = ['soul.mjs', 'eden.mjs'];
/** 5 Dec: the line this repository's releases are on (upgrade/served.mjs `servedIsNewer`); souls-tree builds name none. */
export const LINE = 'soul';
const VERSION = /^\d+\.\d+\.\d+$/;
/** soulsimulation#8100: the oldest Node the client runs on, written once: package.json's `engines` (`>=22.18` → `22.18`).
 *  The loader refuses an older one with it, and the start page's refusal line names it. */
export const NODE = /^>=\s*(\d+\.\d+)/.exec(JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')).engines.node)[1];
/** The public repository the client is built from. */
export const REPOSITORY = 'https://github.com/soulsimulation/soul';

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
/** A path relative to `from`, with `/` on every system: the bundle's names are the same wherever it is built. */
const rel = (from, p) => relative(from, p).split(sep).join('/');

/** Every file of v2/client/src but its tests, and whatever they import by a relative path, closed, and the scenes;
 *  repo-relative. */
export function payloadFiles() {
  const out = new Set();
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(mjs|json|md)$/.test(e.name) && !/\.test\.mjs$/.test(e.name)) out.add(rel(REPO, p));
    }
  };
  walk(join(CLIENT, 'src'));
  // souls#6465: the scenes ship with the client (`god scene`, src/creator/scenes.mjs reads them from scenes/)
  for (const f of existsSync(join(CLIENT, 'scenes')) ? readdirSync(join(CLIENT, 'scenes')) : []) if (f.endsWith('.json')) out.add(rel(REPO, join(CLIENT, 'scenes', f)));
  // souls#6472: the creator guide's pages, which `god help <topic>` prints from the client's own files
  for (const f of existsSync(join(CLIENT, 'skills/creator')) ? readdirSync(join(CLIENT, 'skills/creator')) : []) if (f.endsWith('.md')) out.add(rel(REPO, join(CLIENT, 'skills/creator', f)));
  // souls#7307: the files carried from soulsimulation/soulsimulation (tools/carry.mjs), which the creator's define-activity runs
  for (const f of CARRIED) out.add(f);
  const todo = [...out].filter((f) => f.endsWith('.mjs'));
  while (todo.length) {
    const f = todo.pop();
    const text = readFileSync(join(REPO, f), 'utf8');
    for (const m of text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.\.?\/[^'"]+)['"]/g)) {
      const dep = rel(REPO, resolve(REPO, dirname(f), m[1]));
      if (!out.has(dep) && existsSync(join(REPO, dep))) { out.add(dep); if (/\.(mjs|ts)$/.test(dep)) todo.push(dep); }
    }
  }
  return [...out].sort();
}

/** The packages the payload's modules import by name (not `node:`), each with the payload file that imports it. */
export function namedImports(files = payloadFiles()) {
  const named = new Map();
  for (const f of files.filter((f) => /\.(mjs|ts)$/.test(f))) {
    const text = readFileSync(join(REPO, f), 'utf8');
    for (const m of text.matchAll(/^\s*(?:import|export)\b[^'"]*?\bfrom\s*['"]([^'"./][^'"]*)['"]|\bimport\(\s*['"]([^'"./][^'"]*)['"]\s*\)/gm)) {
      const spec = m[1] ?? m[2];
      if (spec.startsWith('node:')) continue;
      const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (!named.has(name)) named.set(name, f);
    }
  }
  return named;
}

/** A named package as served files, `node_modules/<name>/<path>` → text: its package.json and the files its ESM entry
 *  imports, closed over relative imports. Resolved as the importing file resolves it. A package not installed there
 *  stops the build when `strict` (the command line, which a release runs, so it never serves a client whose land verbs
 *  cannot load); otherwise it is left out (tests that build a client for other reasons). */
export function vendored(name, from, { strict = false } = {}) {
  let pj;
  try { pj = createRequire(join(REPO, from)).resolve(`${name}/package.json`); } catch (e) {
    if (!strict) return {};
    throw new Error(`${from} imports ${name}, which is not installed (pnpm install --frozen-lockfile --filter @souls/ground): ${e.message}`);
  }
  const dir = dirname(pj), pkg = JSON.parse(readFileSync(pj, 'utf8'));
  const dot = pkg.exports?.['.'] ?? pkg.exports;
  const entry = (typeof dot === 'string' ? dot : dot?.import ?? dot?.default) ?? pkg.module ?? pkg.main ?? 'index.js';
  const files = { [`node_modules/${name}/package.json`]: readFileSync(pj, 'utf8') };
  const todo = [resolve(dir, entry)];
  while (todo.length) {
    const f = todo.pop(), key = `node_modules/${name}/${rel(dir, f)}`;
    if (files[key] !== undefined) continue;
    const text = readFileSync(f, 'utf8');
    files[key] = text;
    for (const m of text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.\.?\/[^'"]+)['"]/g)) {
      const dep = resolve(dirname(f), m[1]);
      if (dep.startsWith(dir) && existsSync(dep)) todo.push(dep);
    }
  }
  return files;
}

/** The skill with its version stamped: the frontmatter's `version:` and the client's version in its text. */
export function stampSkill(text, version) {
  if (!/^---\n[\s\S]*?^name: souls$/m.test(text)) throw new Error('the skill must keep `name: souls`');
  return text.replace(/^(\s*version:\s*)"?[0-9][0-9.]*"?\s*$/m, `$1"${version}"`)
    .replace(/((?:eden|souls?)\.mjs )\d+\.\d+\.\d+/g, `$1${version}`)
    .replace(/(skill )\d+\.\d+\.\d+/, `$1${version}`);
}

/** Where the client's source is: its folder at `commit`, else on main. */
export const sourceOf = (commit) => `${REPOSITORY}/tree/${commit ?? 'main'}`;

/** The start page with the facts an agent gives its person before running the client: `{{name}}` from `facts`. */
export function stampInstructions(text, facts) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (facts[k] === undefined) throw new Error(`instructions.md: nothing to stamp for {{${k}}}`);
    return String(facts[k]);
  });
}

/** Builds the served set into `out`; gives the `soulClient` it wrote. */
export function build({ out, version, min = '0.0.0', pkg, strict = false, commit, line = LINE }) {
  if (!VERSION.test(version) || !VERSION.test(min)) throw new Error('--version and --min are x.y.z');
  if (commit !== undefined && !/^[0-9a-f]{40}$/.test(commit)) throw new Error('--commit is the full 40 hex');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const payload = payloadFiles();
  const files = Object.fromEntries(payload.map((f) => [f, readFileSync(join(REPO, f), 'utf8')]));
  for (const [name, from] of namedImports(payload)) Object.assign(files, vendored(name, from, { strict }));
  const loader = readFileSync(join(here, 'loader.mjs'), 'utf8');
  // Every command reads this file, and only the first of a version unpacks it: the files are one comment, which Node passes
  // over, inside a function whose own text gives them back. DIGEST names the folder they are unpacked into.
  // AT says where in the comment each module's text stands, so that a command takes its modules from there (loader.mjs `own`).
  const packed = JSON.stringify(files), comment = (t) => t.replaceAll('*/', '*\\/'), at = {};
  let k = 1; // past the `{`
  for (const [f, text] of Object.entries(files)) {
    const name = comment(JSON.stringify(f)), long = comment(JSON.stringify(text)).length;
    if (/\.m?js$/.test(f)) at[f] = [k + name.length + 1, long];
    k += name.length + 1 + long + 1; // `:` and `,`
  }
  const bundle = Buffer.from(`#!/usr/bin/env node\n// Soul client ${version} (Engine v2 R17): kept at ~/.souls/soul.mjs, start with \`node ~/.souls/soul.mjs pair <world>\`.\n` +
    `const VERSION = "${version}";\nconst LINE = ${line ? `"${line}"` : 'null'};\nconst NODE = "${NODE}";\nconst ENTRY = ${JSON.stringify(ENTRY)};\nconst DIGEST = "${sha256(packed).slice(0, 16)}";\nconst FILES = () => { /*${comment(packed)}*/ };\nconst AT = ${JSON.stringify(at)};\n${loader}`);
  const digest = sha256(bundle), source = sourceOf(commit);
  // K37: the client's name and its first one, the same bytes (the first is where every released client upgrades from).
  for (const name of NAMES) {
    writeFileSync(join(out, name), bundle);
    writeFileSync(join(out, `${name}.sha256`), `${digest}  ${name}\n`);
  }
  writeFileSync(join(out, 'skill.md'), stampSkill(readFileSync(join(CLIENT, 'skill/SKILL.md'), 'utf8'), version));
  if (existsSync(join(CLIENT, 'skills/creator.md'))) copyFileSync(join(CLIENT, 'skills/creator.md'), join(out, 'creator.md'));
  writeFileSync(join(out, 'instructions.md'), stampInstructions(readFileSync(join(here, 'instructions.md'), 'utf8'), {
    version, node: NODE, bytes: bundle.length, size: `${(bundle.length / 1e6).toFixed(1)} MB`, sha256: digest,
    source,
    // souls#6413: the first message's words live once (help-text.mjs); here as a quotation, one line a paragraph
    first_message: FIRST_MESSAGE.split('\n\n').map((p) => `> ${p}`).join('\n>\n'),
    sandbox_message: `> ${SANDBOX_MESSAGE}`, // soulsimulation#10892: the same sentences as `client-blocked`'s `ask` (allow-ask.mjs)
  }));
  copyFileSync(join(CLIENT, 'src/help/safety.md'), join(out, 'safety.md')); // #3706: what `help safety` prints
  if (pkg) for (const f of ['replica.js', 'replica_bg.wasm']) copyFileSync(join(pkg, f), join(out, f));
  const described = (name) => { const b = readFileSync(join(out, name)); return { name, version, bytes: b.length, sha256: sha256(b) }; };
  const listed = readdirSync(out).sort().map(described);
  const of = (n) => { const { name, ...d } = listed.find((f) => f.name === n); return d; };
  const { version: _v, ...client } = of(NAMES[0]);
  const soulClient = { contract: CONTRACT, version, ...(line ? { line } : {}), ...client, minVersion: min, skill: of('skill.md'), files: listed, ...(commit ? { commit } : {}), source };
  writeFileSync(join(out, 'soul-client.json'), JSON.stringify(soulClient, null, 2) + '\n');
  return soulClient;
}

/** souls#6421: the start of creator.md, which stands alone: up to the part about a wish. */
export function creatorStart(text) {
  const k = text.indexOf('\n## A wish');
  return k < 0 ? null : text.slice(0, k);
}

if (isMain(import.meta.url)) {
  const { values } = parseArgs({ options: {
    out: { type: 'string' }, install: { type: 'string' }, version: { type: 'string' },
    min: { type: 'string' }, pkg: { type: 'string' }, commit: { type: 'string' },
  } });
  const { out, install, version, min, pkg, commit } = values;
  if (Boolean(out) === Boolean(install) || !VERSION.test(version ?? '')) {
    process.stderr.write('usage: build.mjs (--out <dir> | --install <rehearsal home>) --version <x.y.z> [--min <x.y.z>] [--pkg <dir>]\n');
    process.exit(2);
  }
  if (install) {
    // soulsimulation#9475: the home first, so one that cannot take a client is said before the kit is fetched or anything is built
    const { installSite } = await import('../src/upgrade/served.mjs');
    try { installSite(resolve(install)); } catch (e) {
      if (!(e instanceof Refused)) throw e;
      process.stderr.write(`${e.message}\n`);
      process.exit(1);
    }
  }
  if (!pkg) await fetchKit();
  const options = { version, min, pkg: pkg ? resolve(pkg) : join(KIT, 'lib'), commit, strict: true };
  if (install) {
    const home = resolve(install), scratch = join(REPO, '.local');
    mkdirSync(scratch, { recursive: true });
    const dir = mkdtempSync(join(scratch, 'rehearsal-client-'));
    try {
      build({ ...options, out: join(dir, 'client') });
      const { installFrom } = await import('../src/upgrade/served.mjs');
      console.log(JSON.stringify(await installFrom({ home, dir: join(dir, 'client') })));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  } else {
    const c = build({ ...options, out: resolve(out) });
    for (const f of c.files) console.log(`served: ${f.name.padEnd(16)} ${f.version}  ${f.bytes} bytes  ${f.sha256}`);
  }
}
