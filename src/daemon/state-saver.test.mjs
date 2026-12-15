// soulsimulation/soulsimulation#8391: the saver's thread (`state-saver.mjs`): its limit (one write under way, one
// waiting, the newest taking the waiting one's place), its gauge, and a stop that writes the newest state last.
import { strict as assert } from 'node:assert';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeSaver } from './state-saver.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-saver-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const until = async (f, ms = 10_000) => { for (const end = Date.now() + ms; !f();) { assert.ok(Date.now() < end, 'in time'); await new Promise((ok) => setTimeout(ok, 10)); } };

test('#8391: saves handed over while one is written wait as one, the newest; the file ends with it', async () => {
  const file = join(dir, 'a.json'), done = [];
  const saver = makeSaver(file, { done: (m) => done.push(m) });
  try {
    for (let n = 1; n <= 50; n++) assert.equal(saver.save(`{"n":${n}}\n`), true);
    await until(() => done.length > 0 && existsSync(file) && readFileSync(file, 'utf8') === '{"n":50}\n' && saver.snapshot().writingMs === undefined && !saver.snapshot().waiting);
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
  assert.equal(saver.save('{"n":"after"}\n'), false, 'nothing is handed over after a stop');
  await new Promise((ok) => setTimeout(ok, 300));
  assert.equal(readFileSync(file, 'utf8'), '{"n":"stop"}\n');
});
