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

/** This machine's platform, as the kit names one: `linux-x64`, `darwin-arm64`. */
export const HOST = `${process.platform}-${process.arch}`;

/** The pin: { version, sha256, url, programs? }. `programs.<platform>` ({ url, sha256 }) is a tarball of `bin/<platform>/`,
 *  the world programs for a machine the kit itself has none for (soulsimulation/soulsimulation#8449). */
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

/** The pin's programs for `host`, `{ url, sha256 }`, or null: it names none for that machine. */
export function hostPrograms(p, host = HOST) {
  const e = p?.programs?.[host];
  return e && typeof e.url === 'string' && typeof e.sha256 === 'string' ? e : null;
}

/**
 * Why the tests that start a world program cannot run on this machine from the kit, in words, or null when the kit has
 * its programs (`has`: kit/bin/<host> is there).
 */
export function noProgramsWhy(kit, { host = HOST, has = existsSync(join(KIT, 'bin', host)) } = {}) {
  if (has) return null;
  if (!kit) return 'no kit is fetched (npm run kit)';
  return `kit ${kit.version} has no world programs for ${host}, this machine (it has them for ${kit.platforms?.join(', ') || 'none'}); `
    + `WORLDD, GATEWAYD, DIRECTORYD and TESTWORLD naming a build for ${host} run them`;
}

/** Download `url` into `cache` once, checked against `want` (sha256). */
async function cached(url, want, cache) {
  if (existsSync(cache) && sha256(readFileSync(cache)) === want) return cache;
  let res;
  // A connection that fails says only "fetch failed": name the address, and the proxy switch Node's own fetch needs.
  try { res = await fetch(url); } catch (e) { throw new Error(`kit: ${url} was not reached (${e.cause?.code ?? e.message}); behind a proxy, set NODE_USE_ENV_PROXY=1`); }
  if (!res.ok) throw new Error(`kit: ${url} answered ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (sha256(bytes) !== want) throw new Error(`kit: ${url} is not the file kit.pin.json names (sha256 ${sha256(bytes)})`);
  mkdirSync(dirname(cache), { recursive: true });
  writeFileSync(cache, bytes);
  return cache;
}

/** A programs tarball (`bin/<host>/…`) unpacked into the kit folder `into`; throws unless it brings `bin/<host>/`. */
export function unpackPrograms(tarball, { into = KIT, host = HOST } = {}) {
  const r = spawnSync('tar', ['-xzf', tarball, '-C', into, `bin/${host}`], { encoding: 'utf8' });
  if (r.status !== 0 || !existsSync(join(into, 'bin', host))) throw new Error(`kit: ${tarball} holds no bin/${host}/ (tar exited ${r.status}: ${String(r.stderr).trim().split('\n')[0]})`);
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
    const extra = hostPrograms(p), hasHost = () => existsSync(programs());
    if (current()?.version === p.version && existsSync(join(KIT, '.sha256')) && readFileSync(join(KIT, '.sha256'), 'utf8').trim() === p.sha256 && (!extra || hasHost())) return current();
    unpack(await cached(p.url, p.sha256, join(ROOT, '.cache', `souls-kit-${p.version}.tar.gz`)));
    // The pin's programs for this machine, where the kit itself has none for it.
    if (extra && !hasHost()) unpackPrograms(await cached(extra.url, extra.sha256, join(ROOT, '.cache', `souls-kit-${p.version}-${HOST}.tar.gz`)));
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
export const programs = () => join(KIT, 'bin', HOST);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2];
  try {
    if (cmd === 'fetch') {
      const k = await fetchKit();
      const none = noProgramsWhy(k);
      console.log(`kit ${k.version} (protocol ${k.protocol}, from ${k.commit.slice(0, 12)}): ${k.files.length} files checked, programs for ${existsSync(programs()) ? HOST : k.platforms.join(', ')}`);
      if (none) console.log(`${none}; the tests that start a world program are set aside here`);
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
