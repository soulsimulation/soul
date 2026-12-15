// The client's checks: every test file, with the world kit's programs and library (the pinned kit, fetched when kit/
// holds none or one fetched for an earlier pin; a local kit from SOULS_KIT npm run kit is used as it is).
//   node tools/test.mjs [files…]     the tests (all but the walk, or the files named)
//   node tools/test.mjs --no-world   only the tests that start no world program (the check on every pull request)
//   node tools/test.mjs --walk       the walk: one local fake-mind world from an empty folder
//   node tools/test.mjs --list       prints the files the other words would run, and the ones set aside, with why
//                                    (on Windows, also the WINDOWS files)
// Each test starts the world programs it needs from the kit, in its own temporary folder.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { availableParallelism, homedir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { current, fetchKit, KIT, noProgramsWhy, pin, programs, ROOT } from './kit.mjs';

const PROGRAMS = ['worldd', 'gatewayd', 'directoryd', 'register-world', 'testworld', 'assets-check'];
export const WALK = ["served/e2e/world.test.mjs"];
const SKIP = new Set(['node_modules', 'kit', '.cache', '.local', 'dist', '.git']);
/** A test that starts a world program: it names one, or is a `*.world.test.mjs`. */
const WORLD = /\b(WORLDD|GATEWAYD|DIRECTORYD|TESTWORLD|ASSETS[-_]CHECK)\b|\bbin\(\s*['"`](worldd|gatewayd|directoryd|testworld|assets-check|register-world)|target\/(debug|release)|e2e\/faults\.mjs/;
/**
 * Tests that still reach a file which stayed in soulsimulation/soulsimulation when the client moved (the list on
 * soulsimulation/soulsimulation#6087). Each comes back when its fixture is copied here or the test stays there (K36b).
 */
export const AWAY = {
  'src/carry/carry.test.mjs': 'imports tools/playtest/arena/new-engine/strangers-policy.mjs (souls)',
  'src/cli/converse.test.mjs': 'calls the library\'s test-only encode_diagnostic (replica feature `vectors`); the kit carries the release library',
  'src/daemon/join-sync.test.mjs': 'calls the library\'s test-only encode_diagnostic (replica feature `vectors`); the kit carries the release library',
  'src/hatch/hatch.test.mjs': 'reads the cases the world\'s own test writes (cargo test -p sim --test hatch, souls)',
  'src/together/assembly.test.mjs': 'two of its four tests fail on souls main at 1e93336b1 too, before the move',
  'src/home/layout.test.mjs': 'reads v2/docs/home-layout.md (souls), which lists the writers of the client souls pins, not this one: a copy here lacks 35 of soul main\'s writers and file names (soulsimulation/soulsimulation#8449)',
  'tools/client-eval/errands.test.mjs': 'imports tools/playtest/ (souls)',
  'served/climb.test.mjs': 'its deck bay and kinds are soul\'s own now (test/fixtures/structure), and the frames go in; then its first beam walk is refused goal-unreachable: each beam end\'s spot is within 0.2 m of the Soul holding that frame, which the world keeps a body\'s distance from, so its places need redoing (soulsimulation/soulsimulation#8449)',
  'src/together/part.world.test.mjs': 'kit 2.2\'s worldd does not keep a role\'s part yet; it runs with WORLDD, GATEWAYD and TESTWORLD naming a souls build with #6482 (soulsimulation/soulsimulation#7120)',
  'src/creator/tops.world.test.mjs': 'worldd places no floor node for a god-defined kind\'s geometry.floors (with_buildings admits by boot kinds only); A1 waits on that world fix (soulsimulation/soulsimulation#6468)',
  'src/creator/define-activity.world.test.mjs': 'kit 2.2 predates a creator\'s kind holding roles; it runs with WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a souls build (soulsimulation/soulsimulation#7307); its souls#7319 test needs a world that makes a defined activity as it runs (soulsimulation/soulsimulation#7309)',
  'src/creator/kind-words.world.test.mjs': 'kit 2.1 predates the cards\' named parts and the world\'s field 110; it runs with SOULS_KINDS and a souls build (soulsimulation/soulsimulation#6449)',
};

/**
 * Tests that cannot pass on Windows, set aside there only, each with the platform difference that stops it; they run
 * everywhere else (soulsimulation/soulsimulation#6671).
 */
export const WINDOWS = {
};
const aside = (f) => AWAY[f] ?? (process.platform === 'win32' ? WINDOWS[f] : undefined);

function tests(dir = ROOT) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const p = join(dir, e.name);
    // Named with `/` on every system, as AWAY, WALK and WINDOWS name them.
    return e.isDirectory() ? tests(p) : /\.test\.(mjs|ts)$/.test(e.name) ? [relative(ROOT, p).split(sep).join('/')] : [];
  }).sort();
}
const startsWorld = (f) => /\.world\.test\.mjs$/.test(f) || WORLD.test(readFileSync(join(ROOT, f), 'utf8'));

// souls#7299: the client runs on the Node its package.json names. On an older one (Node 20) ten tests fail, each with
// an error that does not say why (a `.ts` import refused, a daemon that ends as it starts), so it is said once, here.
const least = /^>=\s*(\d+)\.(\d+)/.exec(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).engines?.node ?? '');
const [major, minor] = process.versions.node.split('.').map(Number);
if (least && (major < Number(least[1]) || (major === Number(least[1]) && minor < Number(least[2])))) {
  console.error(`node ${process.versions.node}: the client and its tests need node ${least[0].slice(2).trim()} or later (package.json's engines)`);
  process.exit(1);
}

const args = process.argv.slice(2);
const walk = args.includes('--walk'), noWorld = args.includes('--no-world');
const named = args.filter((a) => !a.startsWith('--'));
const all = tests().filter((f) => !WALK.includes(f));
// soulsimulation/soulsimulation#8449: on a machine the kit has no world programs for, and none named (WORLDD), the tests
// that start one are set aside, saying why, not run to fail.
const noPrograms = (kit) => (process.env.WORLDD ? null : noProgramsWhy(kit));
const choose = (none) => (walk ? WALK : named.length ? named : all.filter((f) => !aside(f) && !((noWorld || none) && startsWorld(f))));
const worldWhy = (none) => (noWorld || !none ? 'starts a world program' : `starts a world program, and ${none}`);
let files = choose(noPrograms(current()));
if (args.includes('--list')) {
  for (const f of files) console.log(`run   ${f}`);
  for (const f of all.filter((f) => !files.includes(f))) console.log(`aside ${f}: ${aside(f) ?? worldWhy(noPrograms(current()))}`);
  process.exit(0);
}
// soulsimulation/soulsimulation#7025: the tests run on the kit kit.pin.json names. A kit fetched for an earlier pin (kit/.sha256
// names the pin it came from) is fetched again: kit 2.1 left in a checkout after the pin moved to 2.2 failed
// join.test.mjs and scenes.test.mjs on a dance hall and roles the old library lacks. A local kit (SOULS_KIT, which
// writes no .sha256) is used as it is, and named when it is not the pin.
const before = current(), fromPin = !before || existsSync(join(KIT, '.sha256'));
let kit = before;
if (fromPin) {
  try { kit = await fetchKit(); } catch (e) { console.error(e.message); process.exit(1); }
}
if (!existsSync(join(KIT, '.sha256'))) {
  if (kit.version !== pin().version) console.log(`kit ${kit.version} is a local kit (SOULS_KIT), not the pinned ${pin().version}: npm run kit puts the pin back`);
} else if (before && before.version !== kit.version) {
  console.log(`kit ${before.version} was fetched for an earlier pin: kit ${kit.version} now, as kit.pin.json names`);
}
const none = noPrograms(kit);
files = choose(none);
if (none && !noWorld && !walk && !named.length) console.log(`${all.filter((f) => !aside(f) && startsWorld(f)).length} tests that start a world program are set aside: ${none}`);
const env = { ...process.env, SOULS_REPLICA_PKG: join(KIT, 'lib') };
for (const p of PROGRAMS) {
  const at = join(programs(), p);
  if (!existsSync(at)) continue;
  env[p.toUpperCase()] = at;                        // WORLDD, GATEWAYD, …, and ASSETS-CHECK as the tests spell it
  env[p.toUpperCase().replaceAll('-', '_')] = at;   // ASSETS_CHECK
}
const jobs = Number(process.env.TEST_CONCURRENCY) || Math.min(4, availableParallelism());
// No test touches the person's own Souls home (`~/.souls`): each gives the client it starts a HOME of its own
// (test/home.mjs). Its entries' names, sizes and times are compared before and after the run, never what they hold.
const REAL = join(homedir(), '.souls');
const look = () => {
  try { return new Map(readdirSync(REAL).map((n) => { const s = lstatSync(join(REAL, n)); return [n, `${s.size} ${s.mtimeMs}`]; })); } catch { return null; }
};
const was = look();
const r = spawnSync(process.execPath, ['--test', `--test-concurrency=${jobs}`, ...files], { cwd: ROOT, env, stdio: 'inherit' });
process.exitCode = r.status ?? 1;
const now = look();
const moved = !was !== !now ? ['.souls itself'] : was ? [...new Set([...was.keys(), ...now.keys()])].filter((n) => was.get(n) !== now.get(n)) : [];
if (moved.length) {
  console.error(`the run changed the real home's ~/.souls (${moved.join(', ')}): a test started the client without a HOME of its own (test/home.mjs)`);
  process.exitCode = 1;
}
