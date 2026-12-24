// soulsimulation/soulsimulation#8391: the saver's thread (`state-saver.mjs`): its limit (one write under way, one
// waiting, the newest taking the waiting one's place), its gauge, and a stop that writes the newest state last.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { makeSaver } from './state-saver.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-saver-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const until = async (f, ms = 10_000) => { for (const end = Date.now() + ms; !f();) { assert.ok(Date.now() < end, 'in time'); await new Promise((ok) => setTimeout(ok, 10)); } };

test('#8391: saves handed over while one is written wait as one, the newest; the file ends with it', async () => {
  const file = join(dir, 'a.json'), done = [];
  const saver = makeSaver(file, { done: (m) => done.push(m) });
  try {
    const written = [];
    for (let n = 1; n <= 50; n++) written.push(saver.save(`{"n":${n}}\n`));
    // Each save's promise holds once a write that holds it is made: the newest's, once the file is the newest.
    await written.at(-1);
    assert.equal(readFileSync(file, 'utf8'), '{"n":50}\n');
    await Promise.all(written);
    await until(() => saver.snapshot().writingMs === undefined && !saver.snapshot().waiting);
    const s = saver.snapshot();
    assert.ok(s.writes >= 2 && s.writes < 50, `written fewer times than handed over: ${JSON.stringify(s)}`);
    assert.equal(s.writes + s.coalesced, 50, JSON.stringify(s));
    assert.ok(done.every((m) => m.error === null));
  } finally { saver.stopSync('{"n":"stop"}\n'); }
});

test('#8391: a stop writes the newest state last, whatever was handed over before it', async () => {
  const file = join(dir, 'b.json');
  const saver = makeSaver(file);
  for (let n = 1; n <= 20; n++) saver.save(`{"n":${n}}\n`);
  saver.stopSync('{"n":"stop"}\n');
  assert.equal(saver.save('{"n":"after"}\n'), null, 'nothing is handed over after a stop');
  await new Promise((ok) => setTimeout(ok, 300));
  assert.equal(readFileSync(file, 'utf8'), '{"n":"stop"}\n');
});

test('soulsimulation#10027: a stop whose own write fails tells everybody who waits, and gives the error back', async () => {
  const file = join(dir, 'full.json'), saver = makeSaver(file);
  const waiting = [saver.save('{"n":1}\n'), saver.save('{"n":2}\n')];
  mkdirSync(`${file}.stop.tmp`); // where the stop writes: it cannot
  const result = saver.stopSync('{"n":"stop"}\n');
  assert.ok(result.error?.message, JSON.stringify(result));
  assert.deepEqual(await Promise.all(waiting), [result, result]);
});

// The thread's fsync held longer than the stop waits: the write it closed renames nothing and leaves no file beside.
const STUB = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const open = fs.promises.open;
fs.promises.open = async (path, ...rest) => {
  const f = await open(path, ...rest), sync = f.sync.bind(f);
  if (String(path).endsWith('daemon.json.tmp')) f.sync = async () => { await new Promise((ok) => setTimeout(ok, 2000)); return sync(); };
  return f;
};
syncBuiltinESMExports();
`)}`;
test('#8391: a write the stop did not wait out never renames over the stop\'s state', () => {
  const file = join(dir, 'c', 'daemon.json');
  const saver = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), 'state-saver.mjs')).href;
  const script = `
    import { mkdirSync, existsSync, readFileSync } from 'node:fs';
    import { makeSaver } from ${JSON.stringify(saver)};
    const file = ${JSON.stringify(file)};
    mkdirSync(${JSON.stringify(join(dir, 'c'))}, { recursive: true });
    let ran = false;
    process.on('worker', (w) => w.on('online', () => { ran = true; }));
    const s = makeSaver(file, { log: (l) => console.error(l) });
    s.save('{"n":"old"}\\n');
    while (!existsSync(file + '.tmp')) await new Promise((ok) => setTimeout(ok, 10)); // the thread writes it, its flush held 2 s
    const t0 = Date.now();
    s.stopSync('{"n":"stop"}\\n', 300);
    const waited = Date.now() - t0;
    await new Promise((ok) => setTimeout(ok, 2500)); // the held write ends
    console.log(JSON.stringify({ ran, waited, file: readFileSync(file, 'utf8'), beside: existsSync(file + '.tmp') }));
    process.exit(0);`;
  // A file, not `-e`: Node starts no thread under `--input-type`, and the state would be written on the loop.
  writeFileSync(join(dir, 'c.mjs'), script);
  const r = spawnSync(process.execPath, ['--import', STUB, join(dir, 'c.mjs')], { encoding: 'utf8', timeout: 30_000 });
  const out = JSON.parse(r.stdout.trim().split('\n').at(-1) || '{}');
  assert.equal(out.ran, true, `the thread ran: ${r.stderr}`);
  assert.ok(out.waited >= 250, `the write was held as the stop came: it waited ${out.waited} ms`);
  assert.ok(out.waited < 1500, `the stop waited ${out.waited} ms, not the whole held write: ${r.stderr}`);
  assert.equal(out.file, '{"n":"stop"}\n', 'the stop\'s state is the last written');
  assert.equal(out.beside, false, 'the closed write removed its file beside');
});
