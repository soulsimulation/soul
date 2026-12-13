// A release's served set (soulsimulation/soulsimulation, docs/design/soul-repository.md, section 4, steps 4 and 5).
//   node tools/release.mjs build --version <x.y.z> [--commit <40 hex>] [--out dist] [--walk <walk.json>]
// builds the served set with the kit's library into <out>/client, packs <out>/soul-client-<x.y.z>.tar and writes
// <out>/release.json: {version, line, sha256, bytes, clientSha256, kit, commit, firstTryAcceptance}.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from '../served/build.mjs';
import { current, KIT, pin, ROOT } from './kit.mjs';

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const opts = Object.fromEntries(process.argv.slice(3).flatMap((a, i, all) => a.startsWith('--') ? [[a.slice(2), all[i + 1]]] : []));
if (process.argv[2] !== 'build' || !/^\d+\.\d+\.\d+$/.test(opts.version ?? '')) {
  console.error('usage: release.mjs build --version <x.y.z> [--commit <40 hex>] [--out dist] [--walk <walk.json>]');
  process.exit(2);
}
const kit = current();
if (!kit) { console.error('no kit in kit/: npm run kit'); process.exit(1); }
const out = resolve(opts.out ?? join(ROOT, 'dist')), client = join(out, 'client');
mkdirSync(client, { recursive: true });
const { line } = build({ out: client, version: opts.version, pkg: join(KIT, 'lib'), commit: opts.commit, strict: true });
const tar = join(out, `soul-client-${opts.version}.tar`);
const names = readdirSync(client).sort();
const t = spawnSync('tar', ['-cf', tar, '-C', client, ...names], { stdio: 'inherit', env: { ...process.env, COPYFILE_DISABLE: '1' } });
if (t.status !== 0) { console.error(`tar exited ${t.status}`); process.exit(1); }
const bytes = readFileSync(tar);
const walked = opts.walk && existsSync(opts.walk) ? JSON.parse(readFileSync(opts.walk, 'utf8')) : null;
// souls#6400: a release names its first-try acceptance, from the walk; a walk named that gives none stops it.
if (opts.walk && typeof walked?.firstTryAcceptance !== 'number') { console.error(`release: ${opts.walk} gives no firstTryAcceptance: the walk must pass first (SOULS_WALK_OUT=<file> npm run walk)`); process.exit(1); }
const release = {
  version: opts.version, line, sha256: sha256(bytes), bytes: bytes.length,
  clientSha256: sha256(readFileSync(join(client, 'eden.mjs'))),
  kit: { version: kit.version, sha256: pin().sha256 ?? null, protocol: kit.protocol },
  commit: opts.commit ?? null,
  firstTryAcceptance: walked?.firstTryAcceptance ?? null,
};
writeFileSync(join(out, 'release.json'), JSON.stringify(release, null, 2) + '\n');
console.log(`soul-client-${opts.version}.tar: ${release.bytes} bytes, sha256 ${release.sha256}`);
