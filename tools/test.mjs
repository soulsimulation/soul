// The client's checks: every test file, with the world kit's programs and library (npm run kit first).
//   node tools/test.mjs [files…]     the tests (all but the walk, or the files named)
//   node tools/test.mjs --no-world   only the tests that start no world program (the check on every pull request)
//   node tools/test.mjs --walk       the walk: one local fake-mind world from an empty folder
//   node tools/test.mjs --list       prints the files the other words would run, and the ones set aside, with why
//                                    (on Windows, also the WINDOWS files)
// Each test starts the world programs it needs from the kit, in its own temporary folder.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, relative, sep } from 'node:path';
import { current, KIT, programs, ROOT } from './kit.mjs';

const PROGRAMS = ['worldd', 'gatewayd', 'directoryd', 'testworld', 'assets-check'];
export const WALK = ["served/e2e/world.test.mjs"];
const SKIP = new Set(['node_modules', 'kit', '.cache', '.local', 'dist', '.git']);
/** A test that starts a world program: it names one, or is a `*.world.test.mjs`. */
const WORLD = /\b(WORLDD|GATEWAYD|DIRECTORYD|TESTWORLD|ASSETS[-_]CHECK)\b|\bbin\(\s*['"`](worldd|gatewayd|directoryd|testworld|assets-check|register-world)|target\/(debug|release)|e2e\/faults\.mjs/;
/**
 * Tests that still reach a file which stayed in soulsimulation/souls when the client moved (the list on
 * soulsimulation/souls#6087). Each comes back when its fixture is copied here or the test stays there (K36b).
 */
export const AWAY = {
  'src/carry/carry.test.mjs': 'imports tools/playtest/arena/new-engine/strangers-policy.mjs (souls)',
  'src/cli/converse.test.mjs': 'calls the library\'s test-only encode_diagnostic (replica feature `vectors`); the kit carries the release library',
  'src/daemon/join-sync.test.mjs': 'calls the library\'s test-only encode_diagnostic (replica feature `vectors`); the kit carries the release library',
  'served/climb.test.mjs': 'reads v2/crates/sim/src/structure/fixtures/test_deck_bay.json (souls)',
  'src/hatch/hatch.test.mjs': 'reads the cases the world\'s own test writes (cargo test -p sim --test hatch, souls)',
  'src/together/assembly.test.mjs': 'two of its four tests fail on souls main at 1e93336b1 too, before the move',
  'src/check/check.test.mjs': 'reads v2/crates/replica/cases/kinds/lamp.json (souls)',
  'src/check/offers.test.mjs': 'reads v2/crates/replica/cases/kinds/cup.json (souls)',
  'src/home/layout.test.mjs': 'reads v2/docs/home-layout.md (souls)',
  'tools/client-eval/errands.test.mjs': 'imports tools/playtest/ (souls)',
  'src/home/cast-up.world.test.mjs': 'kit 2.1 predates the medium size class its bodies use (soulsimulation/souls#6612)',
  'src/creator/forsake.test.mjs': 'starts register-world, which the kit does not carry (soulsimulation/souls#6612)',
  'src/creator/kind-words.world.test.mjs': 'kit 2.1 predates the cards\' named parts and the world\'s field 110; it runs with SOULS_KINDS and a souls build (soulsimulation/souls#6449)',
};

/**
 * Tests that still fail or hang on Windows (soulsimulation/souls#6671), set aside there only; they run everywhere else.
 * Each comes back when it, or the client code it catches, is fixed.
 */
const MODE = 'asserts a POSIX file mode, which Windows does not keep (souls#6671)';
const BUSY = 'removes a home a started client still holds open: EBUSY on Windows (souls#6671)';
export const WINDOWS = {
  'src/creator/pairing-wait.test.mjs': MODE,
  'src/daemon/stream-lines.test.mjs': MODE,
  'src/feedback/report.test.mjs': MODE,
  'src/home/account.test.mjs': MODE,
  'src/pair/here.test.mjs': MODE,
  'src/pair/kept.test.mjs': MODE,
  'tools/creator-eval/eval.test.mjs': MODE,
  'src/daemon/client-now.test.mjs': BUSY,
  'src/daemon/ready.test.mjs': BUSY,
  'src/daemon/stop.test.mjs': BUSY,
  'src/home/dashboard-data.test.mjs': BUSY,
  'src/home/map.test.mjs': BUSY,
  'src/home/doctor.test.mjs': BUSY,
  'src/help/activity.test.mjs': 'listens on a Unix socket path; Windows needs a named pipe (souls#6671)',
  'src/home/daemons.test.mjs': 'its stand-in listens on a Unix socket path; Windows needs a named pipe (souls#6671)',
  'src/upgrade/writes.test.mjs': 'compares paths written with \\ against lists written with / (souls#6671)',
  'src/soul/memory-folder.test.mjs': 'a fold reads the projection as changed outside remember on Windows (souls#6671)',
  'src/home/commands.test.mjs': 'hangs on Windows, and asserts file modes and symlinks (souls#6671)',
  'src/home/away-review.test.mjs': 'hangs on Windows: a served client it starts keeps its home open (souls#6671)',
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

const args = process.argv.slice(2);
const walk = args.includes('--walk'), noWorld = args.includes('--no-world');
const named = args.filter((a) => !a.startsWith('--'));
const all = tests().filter((f) => !WALK.includes(f));
const files = walk ? WALK : named.length ? named : all.filter((f) => !aside(f) && !(noWorld && startsWorld(f)));
if (args.includes('--list')) {
  for (const f of files) console.log(`run   ${f}`);
  for (const f of all.filter((f) => !files.includes(f))) console.log(`aside ${f}: ${aside(f) ?? 'starts a world program'}`);
  process.exit(0);
}
const kit = current();
if (!kit) { console.error('no kit in kit/: npm run kit (or SOULS_KIT=<folder or tarball> npm run kit)'); process.exit(1); }
const env = { ...process.env, SOULS_REPLICA_PKG: join(KIT, 'lib') };
for (const p of PROGRAMS) {
  const at = join(programs(), p);
  if (!existsSync(at)) continue;
  env[p.toUpperCase()] = at;                        // WORLDD, GATEWAYD, …, and ASSETS-CHECK as the tests spell it
  env[p.toUpperCase().replaceAll('-', '_')] = at;   // ASSETS_CHECK
}
const jobs = Number(process.env.TEST_CONCURRENCY) || Math.min(4, availableParallelism());
const r = spawnSync(process.execPath, ['--test', `--test-concurrency=${jobs}`, ...files], { cwd: ROOT, env, stdio: 'inherit' });
process.exitCode = r.status ?? 1;
