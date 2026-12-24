// soulsimulation/soulsimulation#6444: the one thread beside a daemon's loop (`helper.mjs`), shared by the state's saver and
// the log's appender: neither waits for the other's disk, each ends alone, and each goes on alone without it.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { makeAppender } from './appender.mjs';
import { makeSaver } from './state-saver.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-helper-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const CAP = 1 << 20, threads = [];
process.on('worker', (w) => threads.push(w));
const pair = (name, log = () => {}) => {
  const at = join(dir, name);
  mkdirSync(at);
  return { saver: makeSaver(join(at, 'daemon.json'), { log }), lines: makeAppender(), state: () => readFileSync(join(at, 'daemon.json'), 'utf8'), file: join(at, 'daemon.log'), text: () => readFileSync(join(at, 'daemon.log'), 'utf8') };
};

test('the saver and the appender share one thread; the one that ends leaves it to the other, the last ends it', async () => {
  const from = threads.length, p = pair('a');
  p.lines.append(p.file, 'log', CAP, 'one\n');
  await Promise.all([p.saver.save('{"n":1}\n'), p.lines.flushed()]);
  assert.equal(threads.length, from + 1);
  const ended = new Promise((ok) => threads.at(-1).on('exit', ok));
  p.saver.stopSync('{"n":2}\n');
  p.lines.append(p.file, 'log', CAP, 'two\n');
  await p.lines.flushed();
  assert.deepEqual([p.state(), p.text()], ['{"n":2}\n', 'one\ntwo\n']);
  p.lines.stopSync();
  await ended;
  assert.equal(threads.length, from + 1, 'no thread was started for what came after');
});

test('without the thread each goes on alone: the newest state and every line are written on the loop', async () => {
  const said = [], p = pair('b', (l) => said.push(l));
  p.lines.append(p.file, 'log', CAP, 'one\n');
  await Promise.all([p.saver.save('{"n":1}\n'), p.lines.flushed()]);
  await threads.at(-1).terminate();
  assert.match(said.join('\n'), /the saver thread ended \(exit 1\); saves are made on the loop/);
  assert.equal(p.saver.save('{"n":2}\n'), null, 'the caller writes it itself');
  p.lines.append(p.file, 'log', CAP, 'two\n');
  assert.equal(p.lines.flushed(), null);
  assert.equal(p.text(), 'one\ntwo\n');
  p.saver.stopSync('{"n":3}\n');
  p.lines.stopSync();
  assert.equal(p.state(), '{"n":3}\n');
});

/** Runs `body` in a process of its own, `stub` loaded before it and before its thread; gives the JSON it prints. A file,
 *  not `-e`: Node starts no thread under `--input-type`, and everything would be written on the loop. `ran` is whether
 *  the thread did run. */
function alone(name, stub, body) {
  const at = join(dir, name), script = join(at, 'script.mjs');
  mkdirSync(at);
  writeFileSync(script, `
    import { existsSync, readFileSync } from 'node:fs';
    import { makeAppender } from ${JSON.stringify(new URL('./appender.mjs', import.meta.url).href)};
    import { makeSaver } from ${JSON.stringify(new URL('./state-saver.mjs', import.meta.url).href)};
    let ran = false;
    process.on('worker', (w) => w.on('online', () => { ran = true; }));
    const at = ${JSON.stringify(at)}, state = () => readFileSync(at + '/daemon.json', 'utf8'), text = () => readFileSync(at + '/daemon.log', 'utf8');
    const saver = makeSaver(at + '/daemon.json', { log: (l) => console.error(l) }), lines = makeAppender();
    const line = (l) => lines.append(at + '/daemon.log', 'log', 1 << 20, l + '\\n'), pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
    ${body}`);
  const r = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(stub(at))}`, script], { encoding: 'utf8', timeout: 30_000 });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ran, true, `the thread ran: ${r.stderr}`);
  return out;
}

test('a line is on disk while the state\'s flush is still held', () => {
  // Each flush of daemon.json held 2 s, as a busy disk held it (#8391: 2 to 9 s). An answer waits for its lines (#8723).
  const out = alone('c', () => `
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    const open = fs.promises.open;
    fs.promises.open = async (path, ...rest) => {
      const f = await open(path, ...rest), sync = f.sync.bind(f);
      f.sync = async () => { await new Promise((ok) => setTimeout(ok, 2000)); return sync(); };
      return f;
    };
    syncBuiltinESMExports();`, `
    line('zero');
    await lines.flushed();
    let saved = false;
    const save = saver.save('{"n":1}\\n').then(() => { saved = true; });
    while (!existsSync(at + '/daemon.json.tmp')) await pause(10);
    line('one');
    await lines.flushed();
    const first = { saved, text: text() };
    await save;
    console.log(JSON.stringify({ ran, ...first, state: state() }));
    saver.stopSync('{"n":1}\\n'); lines.stopSync();`);
  assert.deepEqual(out, { ran: true, saved: false, text: 'zero\none\n', state: '{"n":1}\n' });
});

test('a stop while an append hangs and a save waits behind it: the newest state is written at once, and no line is lost', () => {
  // The thread's second append held 3 s, on the thread alone; it says so in a file as it begins.
  const out = alone('d', (at) => `
    import fs from 'node:fs';
    import { isMainThread } from 'node:worker_threads';
    import { syncBuiltinESMExports } from 'node:module';
    const open = fs.openSync, say = fs.writeFileSync;
    let n = 0;
    fs.openSync = (path, ...rest) => {
      if (!isMainThread && String(path).endsWith('daemon.log') && ++n === 2) { say(${JSON.stringify(at)} + '/hangs', ''); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000); }
      return open(path, ...rest);
    };
    syncBuiltinESMExports();`, `
    line('zero');
    await Promise.all([lines.flushed(), saver.save('{"n":1}\\n')]);
    line('one');
    while (!existsSync(at + '/hangs')) await pause(10);
    line('two');
    const told = saver.save('{"n":2}\\n');
    await pause(200);
    const waiting = state(), t0 = Date.now();
    saver.stopSync('{"n":3}\\n');
    const stopMs = Date.now() - t0, stopped = state();
    line('three');
    lines.stopSync();
    await told;
    await pause(500);
    console.log(JSON.stringify({ ran, waiting, quick: stopMs < 1500, stopped, last: state(), text: text() }));`);
  assert.deepEqual(out, { ran: true, waiting: '{"n":1}\n', quick: true, stopped: '{"n":3}\n', last: '{"n":3}\n', text: 'zero\none\ntwo\nthree\n' });
});
