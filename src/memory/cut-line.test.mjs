// soulsimulation/soulsimulation#9898: several processes of one home open a memory log whose last line was cut off, at
// once. One of them sets the line aside; none cuts what another wrote, and every new memory is kept.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { rememberIn, soulDirOf } from './memory.mjs';
import { TEST_HOME } from '../../test/home.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const MEMORY = new URL('./memory.mjs', import.meta.url).href, SOUL = 's_cut';

test('processes that open a cut log at once set the line aside once, and each one\'s memory is kept', async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-9898-'))), home = join(dir, '.souls'); t.after(() => removeDir(dir));
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: {}, souls: { [SOUL]: { name: 'Wren' } } }));
  mkdirSync(join(soulDirOf(home, SOUL), 'worlds'), { recursive: true }); writeFileSync(join(soulDirOf(home, SOUL), 'worlds', 'eden.json'), '{}'); // the world it was last seen in
  const logs = join(soulDirOf(home, SOUL), 'memory', 'log'), log = join(logs, 'memory-events.jsonl');
  for (let round = 0; round < 3; round++) {
    rememberIn(home, SOUL, ['--self', `Whole ${round}.`]); rememberIn(home, SOUL, ['--self', `Cut ${round}.`]);
    truncateSync(log, statSync(log).size - 30);
    const piece = readFileSync(log, 'utf8').split('\n').at(-1), go = join(dir, `go-${round}`);
    const code = `import { existsSync } from 'node:fs'; const { rememberIn } = await import(${JSON.stringify(MEMORY)});
      console.log('ready'); while (!existsSync(${JSON.stringify(go)})); rememberIn(${JSON.stringify(home)}, ${JSON.stringify(SOUL)}, ['--self', 'From ' + process.argv[1] + '.']);`;
    const runs = [0, 1, 2, 3].map((n) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', code, `${round}-${n}`], { cwd: fileURLToPath(new URL('../..', import.meta.url)), env: { ...process.env, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
      let err = ''; child.stderr.on('data', (d) => { err += d; });
      return { ready: new Promise((ok) => { child.stdout.once('data', ok); child.once('close', ok); }), done: new Promise((ok) => child.on('close', (c) => ok([c, err]))) };
    });
    await Promise.all(runs.map((r) => r.ready)); writeFileSync(go, '');
    for (const r of runs) assert.deepEqual(await r.done, [0, '']);
    const text = readFileSync(log, 'utf8'), rows = text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
    assert.ok(text.endsWith('\n'));
    for (const n of [0, 1, 2, 3]) assert.ok(rows.some((r) => JSON.stringify(r).includes(`From ${round}-${n}.`)), `${round}-${n}`);
    assert.ok(rows.some((r) => JSON.stringify(r).includes(`Whole ${round}.`)));
    const kept = readdirSync(logs).filter((n) => n !== 'memory-events.jsonl');
    assert.equal(kept.length, round + 1, kept.join(', '));
    assert.ok(kept.some((n) => readFileSync(join(logs, n), 'utf8') === piece));
  }
});
