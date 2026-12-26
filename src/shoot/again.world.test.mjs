// soulsimulation/soulsimulation#10889 on a real local world with fake minds: a copy of a small village that keeps its
// past (`v2/tools/dev/run.sh --copy … --page --dir …`, as a player starts one). Its creator puts a picnic table there, two
// Souls sit down at it and wave to each other. Then that moment is filmed again from four places with this checkout's
// `recordings clip`, by a home that has no Soul in it: the four films show the same world time to a tenth of a second,
// each from where it was asked. A time before the world began is refused in one line.
//
// SOULS_CHECKOUT names a souls checkout with its packages, media and engine build (V2_BIN, V2_REPLICA_PKG when they are
// elsewhere). The films need Playwright (SOULS_PLAYWRIGHT) and a machine with a GPU. Without a checkout the test is reported
// skipped (unproved), never passed. AGAIN_OUT keeps the films and the answers in that folder; everything else is under
// one temporary folder, removed at the end. On a Mac that folder's own path is too long for a world that stays: run it with
// `TMPDIR=/tmp`.
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SOULS = process.env.SOULS_CHECKOUT, CLI = resolve(fileURLToPath(import.meta.url), '../../cli/souls.mjs');
const skip = SOULS ? false : 'SOULS_CHECKOUT names no souls checkout with an engine build';
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'again-'))), out = process.env.AGAIN_OUT ? resolve(process.env.AGAIN_OUT) : join(dir, 'films');
/** The table's place, on the village's open lawn. */
const TABLE = [-6, 0, -4];
let up = null, said = '', world = null, souls = [];

const lastLine = (text) => { for (const l of String(text).trim().split('\n').reverse()) try { return JSON.parse(l); } catch { /* not the answer */ } return null; };
const run = (file, words, o = {}) => { const r = spawnSync(file, words, { encoding: 'utf8', timeout: 240_000, ...o }), a = lastLine(r.stdout); assert.ok(a, `${words.join(' ')}: ${r.stdout}${r.stderr}`); return a; };
const god = (...words) => run(join(dir, 'world/god'), words);
/** This checkout's command, in a home that is empty: no Soul, no world. */
const film = (...words) => {
  const t0 = Date.now(), r = run(process.execPath, [CLI, 'recordings', 'clip', ...words, '--page', world], { cwd: out, env: { ...process.env, SOULS_HOME: join(dir, 'empty/.souls'), BRAIN_MODE: 'fake' } });
  appendFileSync(join(out, 'answers.jsonl'), `${JSON.stringify({ asked: words, tookMs: Date.now() - t0, ...r })}\n`);
  return r;
};

before(async () => {
  if (skip) return;
  mkdirSync(out, { recursive: true });
  mkdirSync(join(dir, 'empty'));
  const { freePorts } = await import(pathToFileURL(join(SOULS, 'tools/playtest/arena/new-engine/world.mjs')).href), port = await freePorts(undefined, undefined, 5);
  up = spawn('bash', [join(SOULS, 'v2/tools/dev/run.sh'), '--copy', 'pond-village', '--page', '--dir', join(dir, 'world'), '--port', String(port)], { cwd: SOULS, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [up.stdout, up.stderr]) s.on('data', (d) => { said += d; });
  for (const end = Date.now() + 9 * 60_000; !/^end /m.test(said); await wait(200)) assert.ok(up.exitCode === null && Date.now() < end, said);
  world = /^world (\S+)/m.exec(said)[1];
  // The copy has one test Soul, Wren. The second has a home of its own in the copy's folder, paired as Wren was.
  const one = join(dir, 'world/soul'), two = join(dir, 'world/soul-2');
  writeFileSync(two, readFileSync(one, 'utf8').replaceAll(`${dir}/world/home/.souls`, `${dir}/world/home-2/.souls`), { mode: 0o700 });
  mkdirSync(join(dir, 'world/home-2'));
  const yes = await fetch(new URL('/v1/pair/approve', world), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: run(two, ['pair', world, '--name', 'Bo']).code, confirm: true, test_person: readFileSync(join(dir, 'world/creator-name'), 'utf8').trim() }) });
  assert.ok(yes.ok, `the approval answered ${yes.status}`);
  const began = run(two, ['start']);
  assert.ok(began.started, JSON.stringify(began));
  appendFileSync(join(dir, 'world/pids'), `${began.pid}\n`);   // ended with the copy, as its programs are
  souls = [one, two].map((file) => (...words) => run(file, words));
  for (const say of souls) assert.equal(say('act', 'life:join', '--wait').phase, 'done');
}, { timeout: 12 * 60_000 });

after(async () => {
  if (up && up.exitCode === null) { const gone = new Promise((ok) => up.on('close', ok)); up.kill('SIGTERM'); await gone; }
  rmSync(dir, { recursive: true, force: true });   // the test's own temporary folder
});

test('two Souls at a table, one moment from four places, in a home with no Soul: the same world time', { skip, timeout: 15 * 60_000 }, async () => {
  const put = god('place', 'eden:picnic_table', '--at', TABLE.join(), '--in', god('describe').nodes.find((n) => n.kind === 'eden:ground').id, '--title', 'Picnic table');
  assert.ok(put.ok, JSON.stringify(put));
  const [wren, bo] = souls;
  let table;
  for (const end = Date.now() + 15_000; !table; await wait(250)) { assert.ok(Date.now() < end, 'the Souls see the table'); table = wren('find', 'Picnic table').found?.find((f) => f.name === 'Picnic table')?.id; }
  for (const say of souls) { const sat = say('act', `sit:${table}`, '--wait'); assert.equal(sat.phase, 'done', JSON.stringify(sat)); }
  await wait(10_000);   // both have sat down and hold still before the film begins
  const waved = wren('say', '--gesture', 'wave', 'Hello Bo!'), wavedAt = Date.now();
  await wait(2500);
  bo('say', '--gesture', 'wave', 'Hello Wren!');
  assert.ok(waved.ok !== false, JSON.stringify(waved));
  await wait(20_000);

  // The first by how long ago: asked again until its minute is saved, as its refusal says. The others by the first's time.
  let one;
  for (const end = Date.now() + 4 * 60_000; ; await wait(10_000)) {
    one = film('--ago', `${Math.round((Date.now() - wavedAt) / 1000) + 3}s`, '--from', '-7.6,1.5,-7.4', '--look', 'Picnic table', '--out', 'front.webm');
    if (one.ok || Date.now() > end) break;
    assert.equal(one.code, 'moment-not-kept', JSON.stringify(one));
    assert.match(one.try, /^recordings clip --time /);
  }
  assert.equal(one.ok, true, JSON.stringify(one));
  const above = film('--time', one.time.from, '--from', '-4.2,4.6,-6.6', '--look', 'Picnic table', '--out', 'above.webm');
  const close = film('--time', one.time.from, '--from', '-4.4,1.35,-5.6', '--look', '-6.1,0.95,-3.5', '--out', 'close.webm');
  const eyes = film('--time', one.time.from, '--from', 'Bo', '--look', 'Wren', '--out', 'eyes.webm');
  for (const [r, from] of [[one, [-7.6, 1.5, -7.4]], [above, [-4.2, 4.6, -6.6]], [close, [-4.4, 1.35, -5.6]], [eyes, null]]) {
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.ok(Math.abs(r.time.fromUs - one.time.fromUs) <= 100_000, `the same world time: ${r.time.from} and ${one.time.from}`);
    assert.ok(Math.abs(r.time.toUs - r.time.fromUs - 10e6) < 1e6, `ten seconds of the world: ${JSON.stringify(r.time)}`);
    assert.deepEqual([r.camera.from, r.size], [from ?? r.camera.from, [1280, 720]]);
    assert.ok(statSync(r.path).size > 100_000 && readFileSync(r.path).subarray(0, 4).toString('hex') === '1a45dfa3', `a film: ${statSync(r.path).size} bytes`);
  }

  // Before the world began: one line, by either way of asking, and no file.
  const never = [film('--ago', '9d', '--from', '0,2,0', '--look', table, '--out', 'never.webm'), film('--time', 'd0 00:00', '--from', '0,2,0', '--look', table, '--out', 'never.webm')];
  for (const r of never) { assert.deepEqual([r.ok, r.code], [false, 'before-the-past'], JSON.stringify(r)); assert.ok(!r.detail.includes('\n')); }
  assert.throws(() => statSync(join(out, 'never.webm')), /ENOENT/);
});
