// The one place a test waits (`there.mjs`): for the fact, however late it comes; what is not there yet is no error, anything else is one.
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { current, saved, someAtOnce, until, whole } from './there.mjs';

test('a file that is not written, then half written, then without the asked for: waited for, each time', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-there-')), state = join(dir, 'daemon.json'), steps = ['{"sequence":', '{"sequence":0}', '{"sequence":7}'];
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const timer = setInterval(() => (steps.length ? writeFileSync(state, steps.shift()) : clearInterval(timer)), 60);
  assert.deepEqual(await saved({ state }, (s) => s.sequence), { sequence: 7 });
});

test('what never comes is an error that names it and the last reason; another error ends the wait at once', async () => {
  await assert.rejects(until('the door open', () => false, 60), /not there after 0\.06 s: the door open$/);
  await assert.rejects(until('its file', () => { throw Object.assign(new Error('no such file'), { code: 'ENOENT' }); }, 60), /its file \(no such file\)$/);
  let asked = 0;
  await assert.rejects(until('a word', () => { asked++; throw new TypeError('a slip in the test'); }), /a slip in the test/);
  assert.equal(asked, 1);
});

test('a read off a copy that is behind is asked again; an edit is never sent twice', () => {
  const says = (...answers) => { let n = 0; return Object.assign(() => answers[Math.min(n++, answers.length - 1)], { times: () => n }); };
  const read = says({ stale: true, at: 1 }, { stale: true, at: 1 }, { at: 2 });
  assert.deepEqual([current(['describe'], read), read.times()], [{ at: 2 }, 3]);
  const edit = says({ stale: true, ok: true });
  assert.deepEqual([current(['place', 'eden:cup'], edit), edit.times()], [{ stale: true, ok: true }, 1]);
  const never = says({ stale: true });
  assert.deepEqual(current(['describe'], never, 30), { stale: true }, 'one that stays behind is the test\'s to judge');
});

test('what an act\'s answer leaves out is read off its receipt, but only where the client waited for it', () => {
  const has = (a) => a.receipt?.rests, late = () => { for (const end = Date.now() + 1000; Date.now() < end;); return { ok: true, sequence: 4, receipt: {} }; };
  const asked = [], again = (n) => { asked.push(n); return { receipt: asked.length < 2 ? {} : { rests: 'on it' } }; };
  assert.deepEqual([whole(late, has, again), asked], [{ ok: true, sequence: 4, receipt: { rests: 'on it' }, late: true }, [4, 4]]);
  assert.deepEqual(whole(() => ({ ok: true, receipt: { rests: 'here' } }), has, again), { ok: true, receipt: { rests: 'here' } });
  assert.throws(() => someAtOnce([{ late: true }, { late: true }]), /each answer left it out/);
  someAtOnce([{ late: true }, { ok: true }]);
  assert.throws(() => whole(() => ({ ok: true, receipt: {} }), has, again), /left out, and not waited for/);
  assert.deepEqual(whole(() => ({ ok: false, code: 'out-of-reach' }), has, again), { ok: false, code: 'out-of-reach' });
});
