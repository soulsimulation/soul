// souls#6570: `doctor` names an older home (`home-elsewhere`), and `import <folder>` moves its Souls into the person's
// home. Two temporary homes, fabricated tokens and a stand-in process list; no world, no daemon, no model.
import '../../test/guard.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { readSeat, runtimeOf, worldsOf } from './home.mjs';
import { chooseSoul, exportSoul, importSoul, listSouls } from './commands.mjs';
import { MOVING, OTHER_HOMES, homeIn, importHome, inTransit, noteHome, olderHomes, ownHome } from './elsewhere.mjs';
import { doctorCommand } from './doctor.mjs';
import { writeState } from '../away/state.mjs';

const id = (n) => `s_${'ab'.repeat(16)}-${n}`;
const SECRET = 'cd'.repeat(32);
const token = (soul) => `soul-${soul.slice(2)}.${SECRET}`;
const EDEN = { url: 'http://127.0.0.1:9/w/eden', gateway: 'ws://127.0.0.1:9/w/eden/v2/ws' };
const json = (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value), { mode: 0o600 }); chmodSync(file, 0o600); };
const none = async () => { throw new Error('no network in this test'); };
/** A folder as the answers write it: with `/` on every platform. */
const slash = (f) => f.split(sep).join('/');
const noSecret = (v) => assert.ok(!JSON.stringify(v).includes(SECRET), 'no token in the answer');

/** A machine: the person's folder `souls/` (its home `.souls`, maybe not made yet) and an older home in `project/`. */
function machine(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'souls-6570-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root, own: join(root, 'souls', '.souls'), older: join(root, 'project', '.souls') };
}
/** A home holding `souls` ({n: name}): settings, private logins and each Soul's own files. */
function home(at, souls, { worlds = { eden: EDEN } } = {}) {
  json(join(at, 'config.json'), { worlds, souls: Object.fromEntries(Object.entries(souls).map(([n, name]) => [id(n), { name, world: 'eden' }])) });
  json(join(at, 'credentials.json'), { souls: Object.fromEntries(Object.keys(souls).map((n) => [id(n), { eden: { token: token(id(n)) } }])) });
  for (const n of Object.keys(souls)) {
    const dir = join(at, 'souls', id(n));
    mkdirSync(join(dir, 'memory', 'people'), { recursive: true });
    writeFileSync(join(dir, 'MEMORY.md'), `Soul ${n}'s own words.\n`);
    writeFileSync(join(dir, 'memory', 'people', 'friend.md'), 'A remembered friend.\n');
    json(join(dir, 'plan.json'), { steps: [n] });
    json(runtimeOf(at, id(n)).state, { cursor: 'ab'.repeat(32), sequence: Number(n) });
  }
  return at;
}
/** Every file of a Soul's folder but `runtime/`, by its path inside the folder. */
function durable(dir) {
  const out = {};
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else out[relative(dir, p)] = readFileSync(p).toString('base64'); } };
  walk(dir);
  for (const k of Object.keys(out)) if (k.startsWith('runtime')) delete out[k];
  return out;
}

test('ownHome: the home of the file the words ran (its own .souls folder, or the .souls beside it), from SOULS_COMMAND; none from a repository run', () => {
  assert.equal(ownHome({ env: { SOULS_COMMAND: 'node ~/.souls/soul.mjs' }, cwd: '/anywhere', home: '/h' }), join(resolve('/h'), '.souls'), 'souls#8099: one folder');
  assert.equal(ownHome({ env: { SOULS_COMMAND: 'node .souls/soul.mjs' }, cwd: '/chat', home: '/h' }), join(resolve('/chat'), '.souls'));
  assert.equal(ownHome({ env: { SOULS_COMMAND: 'node souls/soul.mjs' }, cwd: '/chat', home: '/h' }), join(resolve('/chat'), 'souls', '.souls'));
  assert.equal(ownHome({ env: { SOULS_COMMAND: "node '/a b/it'\\''s/soul.mjs'" }, cwd: '/x', home: '/h' }), join(resolve("/a b/it's"), '.souls'));
  assert.equal(ownHome({ env: { SOULS_COMMAND: 'node /p/.souls/bin/eden.mjs' }, cwd: '/x', home: '/h' }), join(resolve('/p'), '.souls'));
  assert.equal(ownHome({ env: {}, cwd: '/x', home: '/h' }), null);
});

test('A1: in a folder with an older home, doctor reports home-elsewhere with the folder, the names and the command; healthy is unchanged', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Fern' }); home(older, { 1: 'Mira', 2: 'Say' });
  const without = await doctorCommand(older, [], { get: none, own: null, list: () => [] });
  const withIt = await doctorCommand(older, [], { get: none, own, list: () => [] });
  assert.equal(without.also, undefined);
  assert.equal(withIt.healthy, without.healthy, 'healthy is as it would be without it');
  assert.deepEqual(withIt.problems, without.problems, 'never among the problems');
  assert.equal(withIt.also.length, 1);
  const [row] = withIt.also;
  assert.deepEqual([row.case, row.folder, row.souls, row.found, row.try], ['home-elsewhere', dirname(older), ['Mira', 'Say'], 'in-use', `import ${slash(dirname(older))}`]);
  assert.match(withIt.say, /older home in .*project.*Mira, Say/);
  // --fix does not act on it, and says it after what it did.
  const fixed = await doctorCommand(older, ['--fix'], { get: none, own, list: () => [] });
  assert.equal(fixed.also.length, 1);
  assert.equal(listSouls(older).length, 2, 'nothing moved');
  // From the person's own home, with nothing else to find, nothing is named.
  assert.equal((await doctorCommand(own, [], { get: none, own, list: () => [] })).also, undefined);
  noSecret(withIt);
});

test('A2: from any other folder, doctor names an older home with a Soul\'s process running, and one a command ran in earlier', async (t) => {
  const { root, own } = machine(t);
  const running = home(join(root, 'running', '.souls'), { 1: 'Mira' }), ran = home(join(root, 'ran', '.souls'), { 2: 'Say' });
  const empty = join(root, 'empty', '.souls'); mkdirSync(empty, { recursive: true });
  noteHome(ran, own);
  assert.equal(existsSync(join(own, OTHER_HOMES)), false, 'nothing is kept before the person\'s home exists');
  home(own, { 9: 'Fern' });
  noteHome(ran, own); noteHome(empty, own); noteHome(own, own);
  const file = join(own, OTHER_HOMES), kept = readFileSync(file, 'utf8');
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600); // Windows reports no such mode (souls#6347)
  assert.deepEqual(JSON.parse(kept).folders, [join(root, 'ran'), join(root, 'empty')], 'folder names only, the person\'s own never');
  noteHome(ran, own);
  assert.equal(readFileSync(file, 'utf8'), kept, 'each folder written once');
  const list = () => [{ pid: 1, home: running, soul: id(1) }, { pid: 2, home: own, soul: id(9) }];
  const answer = await doctorCommand(own, [], { get: none, own, list });
  assert.deepEqual(answer.also.map((a) => [a.folder, a.found, a.souls]), [[join(root, 'running'), 'running', ['Mira']], [join(root, 'ran'), 'ran-here', ['Say']]],
    'a home with no Soul is not named');
});

test('A3: import <folder> on a home without --yes moves nothing and says what would move and what stays', async (t) => {
  const { own, older } = machine(t);
  home(older, { 1: 'Mira', 2: 'Say' });
  const before = durable(join(older, 'souls', id(1)));
  assert.equal(homeIn(dirname(older)), older); assert.equal(homeIn(older), older);
  const dry = await importHome(own, older);
  assert.equal(dry.moved, false);
  assert.deepEqual(dry.souls.map((s) => [s.name, s.world, s.will]), [['Mira', 'eden', 'move'], ['Say', 'eden', 'move']]);
  assert.match(dry.say, /Nothing has moved/); assert.match(dry.say, /Not moved: the older home keeps its settings and records \(the turn budget/); assert.match(dry.stays, /older home keeps/);
  assert.equal(dry.then, `import ${slash(dirname(older))} --yes`);
  assert.deepEqual(durable(join(older, 'souls', id(1))), before);
  assert.equal(existsSync(own), false, 'the person\'s home is not even made');
  assert.equal(listSouls(older).length, 2);
  noSecret(dry);
});

test('A4: with --yes three Souls move whole under the same ids, the older .souls is renamed, and the folder\'s next command uses the person\'s home', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Mira' }); home(older, { 1: 'Mira', 2: 'Say', 3: 'Oriel' });
  const before = Object.fromEntries([1, 2, 3].map((n) => [n, durable(join(older, 'souls', id(n)))]));
  const done = await importHome(own, older, { yes: true, now: new Date('2026-12-07T12:00:00Z') });
  assert.deepEqual(done.moved.map((m) => m.soul), [id(1), id(2), id(3)]);
  assert.deepEqual([done.skipped, done.left], [[], []]);
  for (const n of [1, 2, 3]) {
    assert.deepEqual(durable(join(own, 'souls', id(n))), before[n], 'every file but runtime/ byte-identical');
    const seat = readSeat(own, id(n));   // what the Soul's client connects with, from the person's home
    assert.equal(seat.world, 'eden');
  }
  assert.equal(chooseSoul(own, 'Oriel'), id(3));
  assert.match(done.say, /Mira: a Soul of that name was already in your souls folder; both are kept, each named by its id/);
  assert.equal(chooseSoul(own, id(1)), id(1), 'two of one name: each by its id');
  assert.equal(existsSync(older), false);
  assert.equal(done.renamed, `${older}.moved-2026-12-07`);
  assert.ok(existsSync(join(done.renamed, 'config.json')), 'the older home is kept under its new name');
  assert.match(done.say, /renamed \.souls\.moved-2026-12-07 and kept.*may delete it/);
  assert.deepEqual(readdirSync(join(dirname(own), MOVING)), [], 'nothing left in transit');
  // A command in the old folder: no .souls there now, so the loader goes on to the person's home (served/elsewhere.test.mjs runs it).
  assert.equal(homeIn(dirname(older)), null);
  noSecret(done);
});

test('A5: stopped between a Soul\'s export and its import, the Soul is whole in transit, doctor names it, and the same command finishes', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Fern' }); home(older, { 1: 'Mira', 2: 'Say' });
  const before = durable(join(older, 'souls', id(2)));
  let once = true;
  const steps = { importSoul: (h, f) => { if (f.endsWith(id(2)) && once) { once = false; throw Object.assign(new Error('stopped'), { code: 'stopped' }); } return importSoul(h, f); } };
  const first = await importHome(own, older, { yes: true, steps });
  assert.deepEqual(first.moved.map((m) => m.soul), [id(1)]);
  assert.deepEqual(first.left.map((l) => [l.soul, l.code]), [[id(2), 'stopped']]);
  assert.equal(first.renamed, null, 'not renamed while a Soul of it is part-way');
  const transit = join(dirname(own), MOVING, id(2));
  assert.deepEqual(durable(join(transit, 'souls', id(2))), before, 'whole in the transit folder');
  assert.deepEqual(worldsOf(transit, id(2)), ['eden'], 'its login is there too');
  assert.equal(listSouls(older).some((s) => s.id === id(2)), false, 'and nowhere else');
  assert.equal(listSouls(own).some((s) => s.id === id(2)), false);
  const doctor = await doctorCommand(own, [], { get: none, own, list: () => [] });
  const named = doctor.also.find((a) => a.found === 'moving');
  assert.deepEqual([named.souls, named.try], [['Say'], `import ${slash(dirname(older))} --yes`]);
  const again = await importHome(own, older, { yes: true });
  assert.deepEqual(again.moved.map((m) => [m.soul, m.finished]), [[id(2), true]]);
  assert.deepEqual(durable(join(own, 'souls', id(2))), before);
  assert.ok(again.renamed);
  assert.deepEqual(inTransit(own), []);
  assert.equal((await doctorCommand(own, [], { get: none, own, list: () => [] })).also, undefined);
  noSecret([first, again, doctor]);
});

test('A6: a Soul already in the person\'s home is skipped and named, the others move; Away on refuses, naming away off', async (t) => {
  const { own, older } = machine(t);
  home(own, { 1: 'Mira' }); home(older, { 1: 'Mira', 2: 'Say' });
  const dry = await importHome(own, older);
  assert.deepEqual(dry.souls.map((s) => s.skip ?? s.will), ['already-here', 'move']);
  const done = await importHome(own, older, { yes: true });
  assert.deepEqual(done.moved.map((m) => m.soul), [id(2)]);
  assert.deepEqual(done.skipped, [{ soul: id(1), name: 'Mira', code: 'already-here' }]);
  assert.match(done.say, /Skipped: Mira \(already-here/);
  assert.equal(done.renamed, null, 'a home that keeps a Soul is not renamed');
  assert.ok(listSouls(older).some((s) => s.id === id(1)), 'the skipped Soul stays where it was');

  const { own: own2, older: older2 } = machine(t);
  home(older2, { 1: 'Mira' });
  writeState(older2, { enabled: true, generation: 'g', failedStarts: 0 });
  for (const yes of [false, true]) await assert.rejects(importHome(own2, older2, { yes }), (e) => e.code === 'away-on' && /`away off`/.test(e.message));
  assert.equal(listSouls(older2).length, 1);
});

test('the person\'s own home, or one around it, is refused move-overlap; a transit folder still imports as before', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Fern' });
  await assert.rejects(importHome(own, own, { yes: true }), { code: 'move-overlap' });
  await assert.rejects(importHome(null, older, { yes: true }), { code: 'no-own-home' });
  assert.equal(homeIn(join(dirname(own), 'nothing')), null, 'a folder with no home is the transit form');
});

/** A process id that has ended. */
const ended = () => spawnSync(process.execPath, ['-e', '']).pid;
const stop = (code) => Object.assign(new Error(code), { code });

test('a move lock whose process ended (a killed import) is cleared, and the move finishes', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Fern' }); home(older, { 1: 'Mira' });
  const before = durable(join(older, 'souls', id(1)));
  writeFileSync(join(own, '.move.lock'), JSON.stringify({ pid: ended() }));
  writeFileSync(join(older, '.move.lock'), JSON.stringify({ pid: ended() }));
  const done = await importHome(own, older, { yes: true });
  assert.deepEqual([done.moved.map((m) => m.soul), done.left], [[id(1)], []]);
  assert.deepEqual(durable(join(own, 'souls', id(1))), before);
  assert.ok(done.renamed);
});

test('review: a Soul paired again in the older home after its export keeps both copies (moving-conflict); nothing is removed', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Fern' }); home(older, { 1: 'Mira' });
  const before = durable(join(older, 'souls', id(1)));
  const first = await importHome(own, older, { yes: true, steps: { importSoul: () => { throw stop('home-busy'); } } });
  assert.deepEqual(first.left.map((l) => l.code), ['home-busy']);
  const transit = join(dirname(own), MOVING, id(1));
  // The owner pairs Mira again in the old folder: another login, an empty folder.
  json(join(older, 'credentials.json'), { souls: { [id(1)]: { eden: { token: `soul-${id(1).slice(2)}-2.${SECRET}` } } } });
  mkdirSync(join(older, 'souls', id(1)), { recursive: true });
  const doctor = await doctorCommand(own, [], { get: none, own, list: () => [] });
  assert.match(doctor.also.find((a) => a.found === 'moving').say, /Mira still lives in .*project; a copy from a move that did not end waits/);
  const again = await importHome(own, older, { yes: true });
  assert.deepEqual(again.left.map((l) => [l.soul, l.code]), [[id(1), 'moving-conflict']]);
  assert.deepEqual(again.moved, []);
  assert.deepEqual(durable(join(transit, 'souls', id(1))), before, 'the memory is kept whole in transit');
  assert.ok(existsSync(join(older, 'souls', id(1))), 'and the paired-again Soul where it is');
  assert.equal(existsSync(join(own, 'souls', id(1))), false);
  assert.equal(again.renamed, null);
  assert.match(again.say, /moving-conflict: .*both copies are kept/);
  noSecret([first, again, doctor]);
});

test('review: a run while another move holds the older home decides nothing; two runs at once, the second is refused move-busy', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Fern' }); home(older, { 1: 'Mira' });
  // Another run's state: it holds the older home's move lock and has written its verified transit copy.
  const transit = join(dirname(own), MOVING, id(1));
  await exportSoul(older, id(1), transit);
  home(older, { 1: 'Mira' }); // the source, not yet removed
  json(join(dirname(own), MOVING, `${id(1)}.json`), { from: older });
  writeFileSync(join(older, '.move.lock'), JSON.stringify({ pid: process.pid }));
  await assert.rejects(importHome(own, older, { yes: true }), { code: 'home-busy' });
  assert.ok(existsSync(join(transit, 'souls', id(1), 'MEMORY.md')), 'the transit copy stays');
  rmSync(join(older, '.move.lock'));

  const { own: own2, older: older2 } = machine(t);
  home(own2, { 9: 'Fern' }); home(older2, { 1: 'Mira', 2: 'Say' });
  const [a, b] = await Promise.allSettled([importHome(own2, older2, { yes: true }), importHome(own2, older2, { yes: true })]);
  assert.equal(a.status, 'fulfilled');
  assert.deepEqual([b.status, b.reason?.code], ['rejected', 'move-busy']);
  assert.deepEqual(a.value.moved.map((m) => m.soul), [id(1), id(2)]);
  assert.equal(existsSync(join(dirname(own2), MOVING, '.lock')), false, 'the run lock is released');
  // One left by a run whose process ended is taken over.
  writeFileSync(join(dirname(own2), MOVING, '.lock'), JSON.stringify({ pid: ended() }));
  home(join(dirname(older2), '..', 'other', '.souls'), { 3: 'Oriel' });
  assert.deepEqual((await importHome(own2, join(dirname(older2), '..', 'other', '.souls'), { yes: true })).moved.map((m) => m.soul), [id(3)]);
});

test('review: an export that fails after its source gave the Soul up is part-way, not skipped; the next run finishes it', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Fern' }); home(older, { 1: 'Mira' });
  const before = durable(join(older, 'souls', id(1)));
  const first = await importHome(own, older, { yes: true, steps: { exportSoul: async (...a) => { await exportSoul(...a); throw stop('killed'); } } });
  assert.deepEqual([first.skipped, first.left.map((l) => [l.soul, l.code])], [[], [[id(1), 'killed']]]);
  assert.equal(first.renamed, null);
  const again = await importHome(own, older, { yes: true });
  assert.deepEqual(again.moved.map((m) => [m.soul, m.finished]), [[id(1), true]]);
  assert.deepEqual(durable(join(own, 'souls', id(1))), before);
  assert.ok(again.renamed);
});

test('review: an older home that keeps account logins is not renamed, and the answers say why', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Fern' }); home(older, { 1: 'Mira' });
  const creds = JSON.parse(readFileSync(join(older, 'credentials.json'), 'utf8'));
  json(join(older, 'credentials.json'), { ...creds, accounts: { me: { token: `acct.${SECRET}` } } });
  assert.match((await importHome(own, older)).say, /keeps 1 account login, so it stays and is not renamed/);
  const done = await importHome(own, older, { yes: true });
  assert.deepEqual([done.moved.map((m) => m.soul), done.renamed], [[id(1)], null]);
  assert.match(done.say, /keeps 1 account login, and stays as it is/);
  noSecret(done);
});

test('review: an export cut short while copying (some files, no login in transit) is a spare: the next run removes it and moves the Soul whole', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Fern' }); home(older, { 1: 'Mira' });
  const before = durable(join(older, 'souls', id(1)));
  const transit = join(dirname(own), MOVING, id(1));
  mkdirSync(join(transit, 'souls', id(1)), { recursive: true });
  writeFileSync(join(transit, 'souls', id(1), 'MEMORY.md'), readFileSync(join(older, 'souls', id(1), 'MEMORY.md')));
  json(join(dirname(own), MOVING, `${id(1)}.json`), { from: older });
  writeFileSync(join(older, '.move.lock'), JSON.stringify({ pid: ended() }));
  const doctor = await doctorCommand(own, [], { get: none, own, list: () => [] });
  assert.match(doctor.also.find((a) => a.found === 'moving').say, /^Mira still lives in /, 'named by its name from the home it came from');
  const done = await importHome(own, older, { yes: true });
  assert.deepEqual([done.moved.map((m) => m.soul), done.left], [[id(1)], []]);
  assert.deepEqual(durable(join(own, 'souls', id(1))), before);
  assert.deepEqual(inTransit(own), []);
  assert.ok(done.renamed);
});

test('review: an import cut short after the person\'s home took the login leaves a spare copy; the next run removes it', async (t) => {
  const { own, older } = machine(t);
  home(own, { 9: 'Fern' }); home(older, { 1: 'Mira' });
  const before = durable(join(older, 'souls', id(1)));
  // The import's every step but removing its transit folder.
  const first = await importHome(own, older, { yes: true, steps: { importSoul: (h, f) => {
    const keep = join(dirname(f), 'keep'); cpSync(f, keep, { recursive: true });
    importSoul(h, f); renameSync(keep, f); throw stop('killed');
  } } });
  assert.deepEqual(first.left.map((l) => l.code), ['killed']);
  assert.deepEqual(worldsOf(own, id(1)), ['eden']);
  const again = await importHome(own, older, { yes: true });
  assert.deepEqual([again.moved.map((m) => [m.soul, m.finished]), again.left], [[[id(1), true]], []]);
  assert.deepEqual(inTransit(own), [], 'no second copy of the login is left');
  assert.deepEqual(durable(join(own, 'souls', id(1))), before);
  assert.ok(again.renamed);
});

test('souls#8099: a Soul an earlier-layout import left in ~/souls/.moving is named, finished into ~/.souls, and ~/souls is not called deletable while one waits there', async (t) => {
  const person = realpathSync(mkdtempSync(join(tmpdir(), 'souls-8099-')));
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = person; process.env.USERPROFILE = person;
  t.after(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; rmSync(person, { recursive: true, force: true }); });
  const own = join(person, '.souls'), earlier = join(person, 'souls', '.souls'), project = join(person, 'project', '.souls');
  home(own, { 9: 'Fern' }); home(earlier, { 1: 'Mira' }); home(project, { 2: 'Say' });
  mkdirSync(join(person, 'souls'), { recursive: true }); writeFileSync(join(own, 'soul.mjs'), '');
  // The earlier client's import of project into ~/souls/.souls, stopped between Say's export and its import.
  const stop = { importSoul: (h, f) => { if (f.endsWith(id(2))) throw Object.assign(new Error('stopped'), { code: 'stopped' }); return importSoul(h, f); } };
  const cut = await importHome(earlier, project, { yes: true, steps: stop, person: join(person, 'elsewhere') });
  assert.deepEqual(cut.left.map((l) => l.soul), [id(2)]);
  assert.ok(existsSync(join(person, 'souls', MOVING, id(2))), 'Say is whole only in ~/souls/.moving');

  const named = olderHomes({ own, list: () => [], person }).find((a) => a.found === 'moving');
  assert.deepEqual(named?.souls, ['Say'], 'doctor names the Soul in the earlier transit folder');
  // Its import stopped again: Mira moves, the earlier home is renamed, but ~/souls is not called deletable.
  const held = await importHome(own, earlier, { yes: true, steps: stop, person });
  assert.ok(held.renamed, held.say);
  assert.deepEqual(held.left.map((l) => l.soul), [id(2)]);
  assert.doesNotMatch(held.say, /may delete/, held.say);
  assert.match(held.say, /Keep .*souls: Say is still part-way in /, held.say);
  // The same command again finishes it, and only then may ~/souls go.
  const done = await importHome(own, join(person, 'souls'), { yes: true, person }).catch((e) => e);
  assert.equal(done.code, 'not-a-home', 'no home there now');
  const finish = await importHome(own, project, { yes: true, person });
  assert.deepEqual(finish.moved.map((m) => [m.soul, m.finished]), [[id(2), true]], finish.say);
  assert.deepEqual(listSouls(own).map((s) => s.name).sort(), ['Fern', 'Mira', 'Say']);
  assert.equal(existsSync(join(person, 'souls', MOVING)), false, 'the earlier transit folder is gone once empty');
  assert.deepEqual(inTransit(own), []);
});

test('souls#8099: a Soul an earlier import left arrived in ~/souls/.souls is not said to be moved into ~/.souls; doctor still names it there', async (t) => {
  const person = realpathSync(mkdtempSync(join(tmpdir(), 'souls-8099-')));
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = person; process.env.USERPROFILE = person;
  t.after(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; rmSync(person, { recursive: true, force: true }); });
  const own = join(person, '.souls'), earlier = join(person, 'souls', '.souls');
  home(own, {}); writeFileSync(join(own, 'soul.mjs'), '');
  home(earlier, { 7: 'Wren' });                                     // Wren arrived in the earlier home
  home(join(person, 'souls', MOVING, id(7)), { 7: 'Wren' });         // and its transit copy, the same login and files
  json(join(person, 'souls', MOVING, `${id(7)}.json`), { from: join(person, 'gone', '.souls') });
  home(join(person, 'project', '.souls'), { 1: 'Ada' });
  const r = await importHome(own, join(person, 'project', '.souls'), { yes: true, person });
  assert.deepEqual(r.moved.map((m) => m.name), ['Ada'], r.say);
  assert.doesNotMatch(r.say, /Wren/, 'Wren is not said to be moved: it is in ~/souls/.souls still');
  assert.equal(existsSync(join(person, 'souls', MOVING, id(7))), false, 'its spare transit copy is dropped');
  assert.ok(existsSync(join(earlier, 'souls', id(7))) && !existsSync(join(own, 'souls', id(7))));
  const named = olderHomes({ own, list: () => [], person }).find((a) => a.found === 'earlier');
  assert.deepEqual(named?.souls, ['Wren'], 'doctor names it in the earlier home, so `import ~/souls --yes` moves it');
  const next = await importHome(own, earlier, { yes: true, person });
  assert.deepEqual(next.moved.map((m) => m.name), ['Wren'], next.say);
});
