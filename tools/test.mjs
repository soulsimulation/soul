// The client's checks: every test file, with the world kit's programs and library (the pinned kit, fetched when kit/
// holds none or one fetched for an earlier pin; a local kit from SOULS_KIT npm run kit is used as it is).
//   node tools/test.mjs [files…]     the tests (all but the walk, or the files named)
//   node tools/test.mjs --no-world   only the tests that start no world program (the check on every pull request)
//   … --part=1/3                     the first of three parts of what the other words choose, which take about as long as
//                                    each other (SECONDS, WORLD_SECONDS); of files named by hand every third, from the first
//   node tools/test.mjs --walk       the walk: one local fake-mind world from an empty folder
//   … --no-socket                    a partial run, not the check: only the tests that open no local socket, start no
//                                    program and list no process or home; what runs where a sandbox refuses sockets
//                                    (the run says so at once when it meets one)
//   node tools/test.mjs --list       prints the files the other words would run, and the ones set aside, with why
//                                    (on Windows, also the WINDOWS files)
// Each test starts the world programs it needs from the kit, in its own temporary folder. A file that needs one this machine
// has none of is not run, also when it is named. A file that takes longer than LIMIT is ended, and whatever the run started
// ends with it, however it ends (ctrl-C too).
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { availableParallelism, homedir, tmpdir, userInfo } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { homeAbove } from '../src/develop/folder.mjs';
import { startsWorldIn } from './lib/starts-world.mjs';
import { overdue } from './lib/overdue.mjs';
import { current, fetchKit, KIT, noProgramsWhy, pin, programs, ROOT } from './kit.mjs';

const PROGRAMS = ['worldd', 'gatewayd', 'directoryd', 'register-world', 'testworld', 'assets-check'];
export const WALK = ["served/e2e/world.test.mjs"];
const SKIP = new Set(['node_modules', 'kit', '.cache', '.local', 'dist', '.git']);
/**
 * Tests that still reach a file which stayed in soulsimulation/soulsimulation when the client moved (the list on
 * soulsimulation/soulsimulation#6087). Each comes back when its fixture is copied here or the test stays there (K36b).
 */
export const AWAY = {
  'src/hatch/hatch.test.mjs': 'reads the cases the world\'s own test writes (cargo test -p sim --test hatch, souls)',
  'served/climb.test.mjs': 'its deck bay and kinds are soul\'s own now (test/fixtures/structure), and the frames go in; then its first beam walk is refused goal-unreachable: each beam end\'s spot is within 0.2 m of the Soul holding that frame, which the world keeps a body\'s distance from, so its places need redoing (soulsimulation/soulsimulation#8449)',
  'src/drive/two.world.test.mjs': 'needs a world that takes how near a steer may end (carrier:steer\'s parameter 2, soulsimulation/soulsimulation#4932), which the pinned kit\'s does not yet; it comes back with the kit that does',
  'src/creator/storm.world.test.mjs': '`god select --lean`, `--fall` and `--toward` are offered by no command until a page draws what leans on its own (things.mjs `VARY_LATER`, soulsimulation/soulsimulation#11536)',
  'src/creator/size.world.test.mjs': '`god select --size` is offered by no command until a page draws a standing thing at its size (things.mjs `VARY_LATER`, soulsimulation/soulsimulation#11544)',
};

/**
 * Tests that cannot pass on Windows, set aside there only, each with the platform difference that stops it; they run
 * everywhere else (soulsimulation/soulsimulation#6671).
 */
export const WINDOWS = {
};
/**
 * The seconds each of the slow no-world test files takes on the Windows runner, by its jobs' own times (the middle of two
 * runs, 29 Dec 2026): `--no-world --part` shares the files out by them. Every second file gave one half about twice the
 * other's work, and it met its 8 minutes with every test passed. A file not here counts as `QUICK`; one that is gone or
 * wrong here only makes the parts less even.
 */
const SECONDS = {
  'served/forward.test.mjs': 257,
  'src/cli/next-printed.test.mjs': 207,
  'src/upgrade/auto.test.mjs': 189,
  'src/daemon/told-once.test.mjs': 162,
  'served/unpack.test.mjs': 138,
  'src/daemon/mail-time.test.mjs': 113,
  'src/cli/request-json.test.mjs': 87,
  'src/daemon/build-waits.test.mjs': 87,
  'src/daemon/slow-storage.test.mjs': 82,
  'src/away/owner.test.mjs': 80,
  'served/home.test.mjs': 73,
  'src/pair/another.test.mjs': 71,
  'src/upgrade/writes.test.mjs': 71,
  'src/home/one-lock.test.mjs': 69,
  'src/cli/next-many.test.mjs': 68,
  'src/creator/models/convert.test.mjs': 65,
  'src/home/doctor.test.mjs': 62,
  'src/daemon/act-without-an-answer.test.mjs': 59,
  'src/soul/promises.test.mjs': 53,
  'src/creator/room-table.test.mjs': 53,
  'src/cli/acting.test.mjs': 46,
  'src/pair/wait.test.mjs': 41,
  'src/upgrade/update-check.test.mjs': 41,
  'src/pair/held.test.mjs': 41,
  'src/creator/openings.test.mjs': 40,
  'src/memory/month.test.mjs': 39,
  'src/creator/rooms.test.mjs': 38,
  'src/pair/here.test.mjs': 36,
  'src/creator/models/making.test.mjs': 33,
  'src/daemon/first-read.test.mjs': 31,
  'src/daemon/stop.test.mjs': 29,
  'src/daemon/log.test.mjs': 29,
  'served/elsewhere.test.mjs': 29,
  'src/daemon/start-ending.test.mjs': 28,
  'src/upgrade/slow-start.test.mjs': 27,
  'src/home/seats.test.mjs': 24,
  'src/creator/models/hostile.test.mjs': 24,
  'src/daemon/stall.test.mjs': 24,
  'src/creator/storeys.test.mjs': 23,
  'src/daemon/first-edit.test.mjs': 23,
  'src/home/commands.test.mjs': 21,
  'src/daemon/plan-on-disk.test.mjs': 21,
  'src/daemon/refused-sync.test.mjs': 20,
  'src/soul/brief.test.mjs': 19,
  'src/creator/session.test.mjs': 19,
  'served/instructions.test.mjs': 18,
  'src/schedule/maker.test.mjs': 17,
  'src/daemon/save.test.mjs': 17,
  'src/upgrade/floor.test.mjs': 17,
  'skills/creator.test.mjs': 16,
  'src/wake/hooks.test.mjs': 16,
  'src/away/recovery.test.mjs': 16,
  'src/daemon/ops-creator.test.mjs': 16,
  'src/memory/commands.test.mjs': 15,
  'src/shoot/person.test.mjs': 15,
  'src/daemon/away-held.test.mjs': 14,
  'src/creator/adopt.test.mjs': 14,
  'src/creator/pair-wait.test.mjs': 14,
  'src/daemon/ready.test.mjs': 13,
  'src/pair/shut-home.test.mjs': 13,
  'served/release.test.mjs': 13,
  'src/creator/pairing-wait.test.mjs': 12,
  'served/one-process.test.mjs': 12,
  'served/switch.test.mjs': 12,
  'src/away/lifecycle.test.mjs': 12,
  'src/daemon/repeat.test.mjs': 11,
  'src/pair/guide.test.mjs': 11,
  'test/guard.test.mjs': 11,
  'src/cli/help-command.test.mjs': 11,
  'src/mcp/local.test.mjs': 11,
  'src/home/scene.test.mjs': 10,
  'src/daemon/backoff.test.mjs': 10,
};
/**
 * The same for the whole check, with the world's programs, on the hosted Linux runner (`world-part`; two runs, 29 Dec 2026). Two new files
 * of 628 and 297 seconds were missing here and fell to one part, which met its 20 minutes with every test passed: a slow file belongs here.
 */
const WORLD_SECONDS = {
  'src/creator/storeys.world.test.mjs': 628,
  'src/creator/low-floor.world.test.mjs': 513,
  'src/together/turn-passed.world.test.mjs': 457,
  'src/creator/scenes.world.test.mjs': 407,
  'src/schedule/programme.world.test.mjs': 320,
  'src/creator/guide-records.world.test.mjs': 297,
  'src/together/places-after-join.world.test.mjs': 264,
  'src/cli/next-act-end.world.test.mjs': 226,
  'src/creator/placed-house.world.test.mjs': 215,
  'src/cli/next-printed.test.mjs': 201,
  'src/daemon/habit.world.test.mjs': 196,
  'src/creator/creator.test.mjs': 161,
  'src/cli/set-down.world.test.mjs': 159,
  'src/daemon/daemon.test.mjs': 155,
  'src/home/startup.world.test.mjs': 142,
  'src/together/lead.world.test.mjs': 138,
  'served/forward.test.mjs': 130,
  'src/creator/under-ground.world.test.mjs': 129,
  'src/carry/hold.world.test.mjs': 117,
  'src/daemon/told-once.test.mjs': 111,
  'src/cli/act-name.world.test.mjs': 107,
  'src/daemon/slow-storage.test.mjs': 106,
  'src/carry/hold-told.world.test.mjs': 105,
  'src/daemon/mail-time.test.mjs': 100,
  'src/daemon/act-without-an-answer.world.test.mjs': 99,
  'src/cli/quit-listener.world.test.mjs': 97,
  'src/creator/walked-through.world.test.mjs': 87,
  'src/creator/ground-words.world.test.mjs': 85,
  'src/brief/inside.world.test.mjs': 84,
  'src/creator/held.world.test.mjs': 84,
  'src/creator/pack.world.test.mjs': 84,
  'src/daemon/own-link.world.test.mjs': 83,
  'src/home/wakes-rest.world.test.mjs': 80,
  'src/cli/souls.test.mjs': 78,
  'src/schedule/invites.world.test.mjs': 76,
  'src/together/use-keeps-place.world.test.mjs': 73,
  'src/home/cast.world.test.mjs': 73,
  'src/creator/adopt.world.test.mjs': 73,
  'src/schedule/routine.world.test.mjs': 72,
  'src/daemon/applied.world.test.mjs': 71,
  'src/together/moves.world.test.mjs': 71,
  'src/daemon/build-waits.test.mjs': 70,
  'src/check/no-line.world.test.mjs': 66,
  'src/cli/act-wait.world.test.mjs': 65,
  'src/together/follow-over.world.test.mjs': 65,
  'src/creator/ways-up.world.test.mjs': 65,
  'src/cli/request-json.test.mjs': 64,
  'src/together/turn.world.test.mjs': 64,
  'src/creator/models/convert.test.mjs': 63,
  'src/creator/define-activity.world.test.mjs': 62,
  'src/cli/next-many.test.mjs': 61,
  'src/upgrade/auto.test.mjs': 56,
  'src/home/one-lock.test.mjs': 54,
  'src/creator/vary.world.test.mjs': 52,
  'src/cli/listen.test.mjs': 52,
  'src/together/gathering-wakes.world.test.mjs': 51,
  'src/together/gathering.world.test.mjs': 51,
  'src/together/part-ended.world.test.mjs': 50,
  'src/creator/parts.world.test.mjs': 49,
  'src/schedule/planned-seated.world.test.mjs': 49,
  'src/creator/room-table.test.mjs': 49,
  'src/carry/crew-far.world.test.mjs': 47,
  'src/pair/another.test.mjs': 47,
  'src/pair/served.test.mjs': 46,
  'src/wake/relay.world.test.mjs': 46,
  'src/creator/rooms.test.mjs': 46,
  'src/cli/one-way.world.test.mjs': 44,
  'src/daemon/reads-held.test.mjs': 44,
  'src/away/owner.test.mjs': 42,
  'src/daemon/act-without-an-answer.test.mjs': 42,
  'src/creator/state.world.test.mjs': 41,
  'src/mcp/chat.test.mjs': 41,
  'src/together/part.world.test.mjs': 39,
  'src/find/there.world.test.mjs': 38,
  'src/pair/wait.test.mjs': 38,
  'src/schedule/rule-place.world.test.mjs': 36,
  'src/mcp/look.world.test.mjs': 35,
  'src/together/lead-wakes.world.test.mjs': 35,
  'src/creator/one-site.world.test.mjs': 35,
  'src/daemon/stall.test.mjs': 34,
  'src/pair/held.test.mjs': 32,
  'src/cli/seat-kept.world.test.mjs': 31,
  'src/creator/clean-names.world.test.mjs': 30,
  'src/cli/async.world.test.mjs': 29,
  'src/daemon/follow.test.mjs': 29,
  'tools/test-ends.test.mjs': 28,
  'served/home.test.mjs': 27,
  'src/upgrade/writes.test.mjs': 27,
  'src/carry/carry-blocked.world.test.mjs': 25,
  'src/daemon/first-read.test.mjs': 25,
  'src/pair/converse.test.mjs': 25,
  'src/creator/models/making.test.mjs': 25,
  'src/mcp/mcp.test.mjs': 24,
  'src/check/amounts.world.test.mjs': 23,
  'src/wake/contents.world.test.mjs': 23,
  'src/cli/next-many.world.test.mjs': 23,
  'src/creator/openings.test.mjs': 23,
  'skills/creator.test.mjs': 22,
  'src/cli/act.test.mjs': 21,
  'src/pair/card-name.world.test.mjs': 21,
  'src/pair/here.test.mjs': 21,
  'src/schedule/schedule.test.mjs': 21,
  'src/account/operator.world.test.mjs': 21,
  'src/wake/state.world.test.mjs': 21,
  'src/daemon/behind.world.test.mjs': 21,
  'src/home/cast-up.world.test.mjs': 21,
  'src/daemon/first-edit.test.mjs': 21,
  'served/client.test.mjs': 20,
  'served/unpack.test.mjs': 20,
};
const QUICK = 3;
/** The most minutes one test file may take: the slowest takes eight, on the hosted Linux runner. SOULS_TEST_MINUTES says another. */
const LIMIT = Number(process.env.SOULS_TEST_MINUTES) || 15;
const seconds = (f) => (noWorld ? SECONDS : WORLD_SECONDS)[f] ?? QUICK;
const aside = (f) => AWAY[f] ?? (process.platform === 'win32' ? WINDOWS[f] : undefined);

function tests(dir = ROOT) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const p = join(dir, e.name);
    // Named with `/` on every system, as AWAY, WALK and WINDOWS name them.
    return e.isDirectory() ? tests(p) : /\.test\.(mjs|ts)$/.test(e.name) ? [relative(ROOT, p).split(sep).join('/')] : [];
  }).sort();
}
/**
 * A test that opens a local socket or starts a program (a client's background process, a stand-in server, the command
 * line itself): by what it names. Wide on purpose: where sockets are refused, a test wrongly kept would hang.
 * It also leaves out every test that names a command which lists this computer's processes or homes (`doctor`,
 * `daemons`, `reap`, the home commands): a partial run on a contributor's own computer stays inside its own folders.
 */
const SOCKET = /createServer|\.listen\(|node:(?:net|http|https|dgram|child_process)|\bspawn(?:Sync)?\(|\bexecFile(?:Sync)?\(|\bfork\(|stand-in-gateway|fake-github|test\/home\.mjs|daemon|\.server\b|\bdoctor\b|\breap\b|homeCommand|elsewhere\.mjs|homedir\(|\bprocesses\b|\bps\b/;
/** The shared test helpers (`test/…`) a test imports: one that listens makes the test one that does. */
const helpersOf = (text) => [...text.matchAll(/from\s+['"](?:\.\.?\/)+(test\/[\w./-]+\.mjs)['"]/g)].map((m) => join(ROOT, m[1])).filter((h) => existsSync(h));
const opening = new Map(); // read once a file: `--list` asks about each many times
const opensSocket = (f) => {
  if (!opening.has(f)) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    opening.set(f, startsWorld(f) || SOCKET.test(text) || helpersOf(text).some((h) => SOCKET.test(readFileSync(h, 'utf8'))));
  }
  return opening.get(f);
};
/**
 * A test that reads the world kit (kit/): it names it, or a module it imports does so in an import of its own. Without
 * the kit a partial run leaves these out instead of fetching it (soulsimulation/soulsimulation#10208). Wide on purpose.
 */
const NAMES_KIT = /['"`/]kit(?:\/|['"`])|SOULS_REPLICA_PKG|\bKIT\b/;
const importsOf = new Map(); // each module is read once, though many tests import it
const specsOf = (f) => {
  if (!importsOf.has(f)) {
    let text = ''; try { text = readFileSync(f, 'utf8'); } catch { /* not a file here: it names nothing */ }
    importsOf.set(f, [...text.matchAll(/(?:\bfrom|\bimport)[ (]*['"](\.[^'"\n]+)['"]/g)].map(([, to]) => to));
  }
  return importsOf.get(f);
};
const importsKit = (f, seen = new Set()) => !seen.has(f) && !!seen.add(f) && specsOf(f).some((to) => to.includes('/kit/') || importsKit(resolve(dirname(f), to), seen));
const reading = new Map();
const readsKit = (f) => {
  if (!reading.has(f)) reading.set(f, startsWorld(f) || NAMES_KIT.test(readFileSync(join(ROOT, f), 'utf8').replace(/^[ \t]*(?:\/\/|\/?\*).*$/gm, '')) || importsKit(join(ROOT, f)));
  return reading.get(f);
};
/**
 * Why this machine cannot open a local socket, or null when it can: a TCP listener on the loopback address and a
 * Unix socket in the temporary folder (on Windows a named pipe), the two kinds the client and its tests use. A sandbox an agent runs in often
 * refuses both, and the tests that need one then wait for minutes and say nothing (soulsimulation/soulsimulation#8664).
 */
function socketsRefused() {
  if (process.env.SOULS_TEST_SOCKETS === 'refused') return Promise.resolve('listening on 127.0.0.1: EPERM (said so by SOULS_TEST_SOCKETS, for this message\'s own test)');
  const tryOne = (where, what) => new Promise((done) => {
    const s = createServer();
    s.once('error', (e) => done(`${what}: ${e.code ?? e.message}`));
    s.listen(where, () => s.close(() => done(null)));
  });
  // By path: a socket file in the temporary folder, and on Windows a named pipe, where a listener by file path is
  // refused (EACCES) on a machine whose sockets work.
  const byPath = process.platform === 'win32'
    ? tryOne(`\\\\.\\pipe\\souls-probe-${process.pid}`, 'a named pipe')
    : tryOne(join(tmpdir(), `souls-probe-${process.pid}.sock`), 'a Unix socket in the temporary folder');
  return Promise.all([tryOne({ port: 0, host: '127.0.0.1' }, 'listening on 127.0.0.1'), byPath])
    .then((found) => found.filter(Boolean).join('; ') || null);
}
const startsWorld = (f) => startsWorldIn(f, readFileSync(join(ROOT, f), 'utf8'));

// souls#7299: the client runs on the Node its package.json names. On an older one (Node 20) ten tests fail, each with
// an error that does not say why (a `.ts` import refused, a daemon that ends as it starts), so it is said once, here.
const least = /^>=\s*(\d+)\.(\d+)/.exec(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).engines?.node ?? '');
const [major, minor] = process.versions.node.split('.').map(Number);
if (least && (major < Number(least[1]) || (major === Number(least[1]) && minor < Number(least[2])))) {
  console.error(`node ${process.versions.node}: the client and its tests need node ${least[0].slice(2).trim()} or later (package.json's engines)`);
  process.exit(1);
}

// The tests may use all of the temporary folder (test/guard.mjs), so it must not hold the person's own.
const person = userInfo().homedir, onDisk = (p) => { try { return realpathSync.native(p); } catch { return resolve(p); } };
const up = relative(onDisk(tmpdir()), onDisk(person));
if (!up.startsWith('..') && !isAbsolute(up)) {
  console.error('the temporary folder (TMPDIR; TEMP on Windows) holds your home folder, so a test could reach your own Souls: set it to a new empty folder, or unset it');
  process.exit(1);
}

// A client a test starts in the temporary folder looks for its home there and in the folders above (src/home/home.mjs
// findHome): one of them holding a `.souls` is a home no test made. A newcomer's rehearsal folder inside their chat's folder
// reached their own Soul's home so (soulsimulation/soulsimulation#8641); test/guard.mjs stops each read, this says it first.
// On Windows, which keeps its temporary folder in the person's own, their `~/.souls` is not refused: the guard knows it.
const above = homeAbove(tmpdir(), process.platform === 'win32' ? onDisk(person) : null);
if (above) {
  console.error(`the temporary folder (${tmpdir()}) lies under a folder that holds a Souls home (${above}), and a test would find that home. \`develop folder\` makes a rehearsal folder elsewhere and prints its lines (docs/developing.md, section 3)`);
  process.exit(1);
}

const args = process.argv.slice(2);
const walk = args.includes('--walk'), noSocket = args.includes('--no-socket'), noWorld = args.includes('--no-world') || noSocket;
const named = args.filter((a) => !a.startsWith('--'));
const all = tests().filter((f) => !WALK.includes(f));
// soulsimulation/soulsimulation#8449: on a machine the kit has no world programs for, and none named (WORLDD), the tests
// that start one are set aside, saying why, not run to fail.
const noPrograms = (kit) => (process.env.WORLDD ? null : noProgramsWhy(kit));
const [, part, parts] = args.map((a) => /^--part=(\d+)\/(\d+)$/.exec(a)).find(Boolean) ?? [];
if (args.some((a) => a.startsWith('--part')) && !(Number(part) >= 1 && Number(part) <= Number(parts))) { console.error('--part=<k>/<n>: the k-th of n parts'); process.exit(1); }
/** The k-th part of `files`; each file is in one part. By time, the longest file goes first, to the part with the least. */
const inPart = (files) => {
  if (!parts) return files;
  if (named.length) return files.filter((_, i) => i % Number(parts) === Number(part) - 1);
  const shares = Array.from({ length: Number(parts) }, () => ({ time: 0, files: [] }));
  for (const f of files.toSorted((a, b) => seconds(b) - seconds(a))) {
    const least = shares.reduce((a, b) => (b.time < a.time ? b : a));
    least.time += seconds(f);
    least.files.push(f);
  }
  return shares[Number(part) - 1].files;
};
// The kit is a download. A partial run without it, and a named file that opens no socket and reads no kit, fetch nothing.
// SOULS_TEST_KIT=none says it is not here, for these messages' own test.
const held = current(), pinned = !held || existsSync(join(KIT, '.sha256'));
const kitHere = process.env.SOULS_TEST_KIT !== 'none' && (!!process.env.SOULS_KIT || (!!held && (!pinned || (held.version === pin().version && readFileSync(join(KIT, '.sha256'), 'utf8').trim() === pin().sha256))));
const KIT_SAID = `the world kit ${pin().version} (about 25 MB, from the world side's public release, ${pin().url})`;
const namedOpenNone = named.length > 0 && named.every((f) => { try { return !opensSocket(f); } catch { return false; } }); // a named file that opens none runs anywhere
const kitless = !kitHere && (named.length ? namedOpenNone && !named.some((f) => readsKit(relative(ROOT, resolve(f)))) : noSocket);
const chosen = (none) => (walk ? WALK : named.length ? named : all.filter((f) => !aside(f) && !((noWorld || none) && startsWorld(f)) && !(noSocket && opensSocket(f)) && !(kitless && readsKit(f))));
const choose = (none) => inPart(chosen(none));
const worldWhy = (none, f) => (noSocket && !startsWorld(f) ? (opensSocket(f) ? 'opens a local socket or starts a program' : 'reads the world kit, which is not here') : noWorld || !none ? 'starts a world program' : `starts a world program, and ${none}`);
let files = choose(noPrograms(current()));
if (args.includes('--list')) {
  const without = noPrograms(current()), would = new Set(chosen(without)); // once: each asks about every file
  const lines = [...files.map((f) => `run   ${f}`), ...all.filter((f) => !files.includes(f)).map((f) => `aside ${f}: ${aside(f) ?? (would.has(f) ? 'in another part' : worldWhy(without, f))}`)];
  // ended once it is all read: a line for each file filled the pipe of a busy reader, and what still waited was lost with the process
  await new Promise((done) => process.stdout.write(lines.map((l) => `${l}\n`).join(''), done));
  process.exit(0);
}
// soulsimulation/soulsimulation#8664: said at once, before anything is fetched or started, where local sockets are refused.
const refused = await socketsRefused();
if (refused && !noSocket && !namedOpenNone) {
  const canRun = (f) => { try { return !opensSocket(f); } catch { return false; } };
  const without = (f) => kitHere || !readsKit(f);
  const free = all.filter((f) => !aside(f) && canRun(f) && without(f)).length, more = all.filter((f) => !aside(f) && canRun(f)).length - free;
  const no = named.filter((f) => !canRun(f)), yes = named.filter(canRun);
  const ofNamed = no.length ? `\nOf the files you named, ${no.join(', ')} cannot run here (the pull request's jobs run ${no.length === 1 ? 'it' : 'them'})${yes.length ? `; the rest can: node tools/test.mjs ${yes.join(' ')}` : ''}.` : '';
  console.error(`This machine refuses local sockets (${refused}), as a sandbox an agent runs in often does. Most of these tests start the client's background process or a local server, and would wait for minutes and then fail.${ofNamed}
Next, in this order:
  1. node tools/test.mjs --no-socket    a partial run, not the check: the ${free} test files that open none, a few seconds${more ? `; ${more} more need ${KIT_SAID}, which is not here, and are left out: nothing is downloaded` : ''};
  2. open the pull request and say in it exactly which of these you ran: its own jobs run every test;
  3. only if the whole check is needed here: ask your owner whether to allow this sandbox local sockets (they stay on this machine). Leaving a sandbox is your owner's decision, not yours, and the whole check does not belong on a computer where their own Souls run.`);
  process.exit(1);
}
// A partial run is never a job's check: no workflow may pass on it.
if (noSocket && process.env.CI) { console.error('--no-socket is a partial run for a machine that refuses local sockets; a job runs the check itself'); process.exit(1); }
const partial = noSocket && !named.length ? `--no-socket is a partial run, not the check: ${files.length} test files run, that open no local socket and list no process or home; ${all.length - files.length} set aside for the pull request's jobs (--list --no-socket names each).${kitless ? ` Among those are the ones that read ${KIT_SAID}: it is not here and was not fetched (node tools/kit.mjs fetch).` : ''} Say so where you report it.` : null;
if (partial) console.log(partial);
// soulsimulation/soulsimulation#7025: the tests run on the kit kit.pin.json names. A kit fetched for an earlier pin (kit/.sha256
// names the pin it came from) is fetched again: kit 2.1 left in a checkout after the pin moved to 2.2 failed
// join.test.mjs and scenes.test.mjs on a dance hall and roles the old library lacks. A local kit (SOULS_KIT, which
// writes no .sha256) is used as it is, and named when it is not the pin.
const before = held, fromPin = pinned;
let kit = before;
if (fromPin && !kitless) {
  if (!kitHere) console.log(`Fetching ${KIT_SAID} first.`);
  try { kit = await fetchKit(); } catch (e) { console.error(e.message); process.exit(1); }
}
if (kit && !existsSync(join(KIT, '.sha256'))) {
  if (kit.version !== pin().version) console.log(`kit ${kit.version} is a local kit (SOULS_KIT), not the pinned ${pin().version}: npm run kit puts the pin back`);
} else if (kit && before && before.version !== kit.version) {
  console.log(`kit ${before.version} was fetched for an earlier pin: kit ${kit.version} now, as kit.pin.json names`);
}
const none = noPrograms(kit);
files = choose(none);
if (none && !noWorld && !walk && !named.length) console.log(`${all.filter((f) => !aside(f) && startsWorld(f)).length} tests that start a world program are set aside: ${none}`);
// A file that needs a world program this machine has none of waited for it for ever: it is not run, and one line says so.
const at = (f) => relative(ROOT, resolve(f)).split(sep).join('/');
const lacking = none ? files.filter((f) => { try { return startsWorld(at(f)); } catch { return false; } }) : [];
const notRun = lacking.length ? `not run: ${lacking.join(', ')} ${lacking.length === 1 ? 'starts' : 'start'} a world program, and ${none}` : '';
if (notRun) {
  files = files.filter((f) => !lacking.includes(f));
  console.log(notRun);
  if (!files.length) process.exit(1);
}
// Any other file named by hand runs whatever it is; what it cannot pass on is said, or its tests only say "timed out".
const cannot = files.filter((f) => named.includes(f) && all.includes(at(f))).map((f) => [f, aside(at(f))]).filter(([, why]) => why);
const known = cannot.map(([f, why]) => `${f} is set aside when it is not named, and may fail here whatever you changed: ${why}`).join('\n');
if (known) console.log(known);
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
// No test sees another home or its client either (test/guard.mjs): what it caught is in this file, and fails the run.
const guardDir = mkdtempSync(join(tmpdir(), 'souls-guard-')), caught = join(guardDir, 'caught');
env.SOULS_TEST_GUARD = caught;
env.SOULS_TEST_ROOT = tmpdir();
env.SOULS_TEST_MINUTES = String(LIMIT);
// The person's own homes are told to the guard and not to the tests, which get an empty home folder of the run's.
env.SOULS_TEST_HOMES = JSON.stringify([REAL, join(person, '.souls'), ...(process.env.SOULS_HOME ? [process.env.SOULS_HOME] : [])].map(onDisk));
delete env.SOULS_HOME;
env.HOME = env.USERPROFILE = join(guardDir, 'home');
mkdirSync(env.HOME);
env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ''} --import=${pathToFileURL(join(ROOT, 'test/guard.mjs')).href}`.trim();
/**
 * The programs this run started that still go: each carries the run's own SOULS_TEST_GUARD (test/guard.mjs hands it on), so
 * no other program is taken for one, whatever its number was before. Windows shows no program's environment: none there.
 */
function left() {
  const mark = `SOULS_TEST_GUARD=${caught}`;
  if (process.platform === 'win32') return [];
  if (process.platform === 'linux') {
    return readdirSync('/proc').filter((n) => /^\d+$/.test(n)).filter((n) => { try { return readFileSync(`/proc/${n}/environ`, 'utf8').split('\0').includes(mark); } catch { return false; } }).map(Number);
  }
  try {
    return execFileSync('ps', ['-wwE', '-x', '-o', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\n').filter((l) => ` ${l} `.includes(` ${mark} `)).map((l) => parseInt(l, 10));
  } catch { return []; }
}
/** Ends them: asked first, then made to. Looked for again each time, for one may start another as it ends. Says how many. */
async function endLeft() {
  const ended = new Set();
  for (let i = 0; i < 20; i++) {
    const still = left();
    if (!still.length) break;
    for (const pid of still) { ended.add(pid); try { process.kill(pid, i < 10 ? 'SIGTERM' : 'SIGKILL'); } catch { /* ended by itself */ } }
    await new Promise((ok) => setTimeout(ok, 200));
  }
  return ended.size;
}
const r = await new Promise((done) => {
  const run = spawn(process.execPath, ['--test', `--test-concurrency=${jobs}`, ...files], { cwd: ROOT, env, stdio: 'inherit' });
  let stopped;
  // A test file ends itself at its limit (test/guard.mjs). One that waits in a call that lets nothing else run cannot: here.
  const late = setInterval(() => {
    let over = []; try { over = overdue(readFileSync(`${caught}.files`, 'utf8'), LIMIT * 60_000 + 10_000); } catch { /* none yet */ }
    if (over.length) for (const pid of left()) if (over.includes(pid)) { try { process.kill(pid, 'SIGKILL'); } catch { /* it ended */ } }
  }, 5_000);
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stopped = s; run.kill(s); });
  run.once('error', (error) => { clearInterval(late); done({ status: null, error }); });
  run.once('exit', (status, signal) => { clearInterval(late); done({ status: stopped ? 1 : status, signal: stopped ?? signal }); });
});
process.exitCode = r.status ?? 1;
const strays = await endLeft();
if (strays) console.log(`\n${strays} ${strays === 1 ? 'program' : 'programs'} the tests had left running ${strays === 1 ? 'was' : 'were'} ended`);
// What is said from here on goes where the results went (stdout): on stderr it came out some 200 lines before the end of a
// job's log, and the job looked red for no reason (soulsimulation/soul#525). The last line names every reason for a red end.
const why = r.status === 0 ? [] : [`node --test ended with ${r.signal ? `signal ${r.signal}` : `status ${r.status}`}${r.error ? ` (${r.error.code ?? r.error.message})` : ''}; with no \`not ok\` or \`✖\` above, no test failed and the run itself did`];
if (notRun) why.unshift(notRun), process.exitCode = 1;
if (known && r.status) console.log(`\n${known}`);
if (partial) console.log(`\n${partial}`); // again after the results: the end of a long output is what gets read
const now = look();
const moved = !was !== !now ? ['.souls itself'] : was ? [...new Set([...was.keys(), ...now.keys()])].filter((n) => was.get(n) !== now.get(n)) : [];
if (moved.length) {
  why.push('the real home changed');
  console.log(`the run changed the real home's ~/.souls (${moved.join(', ')}): a test started the client without a HOME of its own (test/home.mjs)`);
  process.exitCode = 1;
}
if (existsSync(caught)) {
  why.push('a test opened a Souls home outside its temporary folder');
  console.log(`a test opened a Souls home outside its temporary folder (test/guard.mjs):\n${[...new Set(readFileSync(caught, 'utf8').trim().split('\n'))].join('\n')}`);
  process.exitCode = 1;
}
try { rmSync(guardDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {
  why.push(`the run's own folder could not be removed (${e.code ?? e.message})`);
  process.exitCode = 1;
}
if (why.length) console.log(`\nThis run is red: ${why.join('; ')}.`);
