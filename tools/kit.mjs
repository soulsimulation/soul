// The world kit: what this client borrows from the world side (the library, the world programs its tests start, a
// few shared files), one download from soulsimulation/soulsimulation, named by kit.pin.json and checked by hash.
//
//   node tools/kit.mjs fetch     unpacks the pinned kit into kit/, or with SOULS_KIT=<folder or .tar.gz> a local one
//   node tools/kit.mjs where     prints the kit's version and the folder its programs are in, for this machine
//   node tools/kit.mjs newer     exits 1 when soulsimulation/soulsimulation publishes a newer kit of the pinned protocol and
//                                kit.pin.json carries no `hold` (souls#6400: a release stops on it)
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
    if (!p.version) throw new Error('kit: kit.pin.json names no kit yet. Publish one from soulsimulation/soulsimulation (kit.yml) and pin it, or set SOULS_KIT');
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

/**
 * souls#6400: the kits newer than the pin of its protocol, from the souls repository's release tags (`kit-<protocol>.<n>`),
 * newest first. A kit of another protocol is not newer: it needs this client changed first.
 */
export function newerKits(version, tags) {
  const [protocol, n] = String(version).split('.').map(Number);
  return tags.map((t) => /^kit-(\d+)\.(\d+)$/.exec(t)).filter((m) => m && Number(m[1]) === protocol && Number(m[2]) > n)
    .map((m) => `${m[1]}.${m[2]}`).sort((a, b) => Number(b.split('.')[1]) - Number(a.split('.')[1]));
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
    } else if (cmd === 'newer') {
      const p = pin(), headers = { accept: 'application/vnd.github+json', ...(process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) };
      const r = await fetch('https://api.github.com/repos/soulsimulation/soulsimulation/releases?per_page=100', { headers });
      if (!r.ok) throw new Error(`kit newer: the souls releases did not read (${r.status})`);
      const newer = newerKits(p.version, (await r.json()).filter((x) => !x.draft).map((x) => x.tag_name));
      if (!newer.length) console.log(`kit ${p.version} is the newest of its protocol`);
      else if (p.hold) console.log(`kit ${newer[0]} is published; the pin holds ${p.version}: ${p.hold}`);
      else { console.error(`kit ${newer[0]} is published and the pin names ${p.version}: pin it (kit.pin.json), or say why not in its "hold"`); process.exitCode = 1; }
    } else { console.error('usage: kit.mjs fetch | where | newer'); process.exitCode = 2; }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
