// The world kit: what this client borrows from the world side (the library, the world programs its tests start, a
// few shared files), one download from soulsimulation/souls, named by kit.pin.json and checked by hash.
//
//   node tools/kit.mjs fetch     unpacks the pinned kit into kit/, or with SOULS_KIT=<folder or .tar.gz> a local one
//   node tools/kit.mjs where     prints the kit's version and the folder its programs are in, for this machine
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const KIT = join(ROOT, 'kit');
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** The pin: { version, sha256, url }. */
export const pin = () => JSON.parse(readFileSync(join(ROOT, 'kit.pin.json'), 'utf8'));

/** kit/kit.json, or null when no kit is unpacked. */
export function current() {
  const f = join(KIT, 'kit.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
}

/** Every file kit.json names is in kit/ with its bytes; returns the problems (none: []). */
export function verify(dir = KIT) {
  const kit = JSON.parse(readFileSync(join(dir, 'kit.json'), 'utf8'));
  const problems = [];
  for (const f of kit.files) {
    const p = join(dir, f.name);
    if (!existsSync(p)) { problems.push(`${f.name}: missing`); continue; }
    const b = readFileSync(p);
    if (b.length !== f.bytes || sha256(b) !== f.sha256) problems.push(`${f.name}: not the bytes kit.json names`);
  }
  return problems;
}

function unpack(tarball) {
  rmSync(KIT, { recursive: true, force: true });   // kit/ is this script's own folder, made again from the tarball
  mkdirSync(KIT, { recursive: true });
  const r = spawnSync('tar', ['-xzf', tarball, '-C', KIT], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`kit: tar exited ${r.status}`);
}

export async function fetchKit() {
  const local = process.env.SOULS_KIT;
  if (local) {
    const from = resolve(local);
    if (statSync(from).isDirectory()) {
      rmSync(KIT, { recursive: true, force: true });   // kit/ is this script's own folder, copied again from SOULS_KIT
      cpSync(from, KIT, { recursive: true });
    } else unpack(from);
  } else {
    const p = pin();
    if (!p.version) throw new Error('kit: kit.pin.json names no kit yet. Publish one from soulsimulation/souls (kit.yml) and pin it, or set SOULS_KIT');
    if (current()?.version === p.version && existsSync(join(KIT, '.sha256')) && readFileSync(join(KIT, '.sha256'), 'utf8').trim() === p.sha256) return current();
    const cache = join(ROOT, '.cache', `souls-kit-${p.version}.tar.gz`);
    if (!existsSync(cache) || sha256(readFileSync(cache)) !== p.sha256) {
      const res = await fetch(p.url);
      if (!res.ok) throw new Error(`kit: ${p.url} answered ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      if (sha256(bytes) !== p.sha256) throw new Error(`kit: ${p.url} is not the kit kit.pin.json names (sha256 ${sha256(bytes)})`);
      mkdirSync(dirname(cache), { recursive: true });
      writeFileSync(cache, bytes);
    }
    unpack(cache);
    writeFileSync(join(KIT, '.sha256'), p.sha256 + '\n');
  }
  const problems = verify();
  if (problems.length) throw new Error(`kit: ${problems.join('; ')}`);
  return current();
}

/** The folder with the kit's world programs for this machine. */
export const programs = () => join(KIT, 'bin', `${process.platform}-${process.arch}`);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2];
  try {
    if (cmd === 'fetch') {
      const k = await fetchKit();
      console.log(`kit ${k.version} (protocol ${k.protocol}, from ${k.commit.slice(0, 12)}): ${k.files.length} files checked, programs for ${k.platforms.join(', ')}`);
    } else if (cmd === 'where') {
      const k = current();
      console.log(k ? `kit ${k.version}: ${programs()}` : 'no kit: npm run kit');
    } else { console.error('usage: kit.mjs fetch | where'); process.exitCode = 2; }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
