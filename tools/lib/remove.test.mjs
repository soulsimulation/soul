import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { killIfRunning } from './remove.mjs';

const fails = (code) => () => { throw Object.assign(new Error(`kill ${code}`), { code }); };

test('a process that has ended, or on Windows is just ending, is no error to a clean-up; any other refusal is', () => {
  killIfRunning(1, 'SIGKILL', { kill: fails('ESRCH'), platform: 'linux' });
  killIfRunning(1, 'SIGKILL', { kill: fails('EPERM'), platform: 'win32' });
  assert.throws(() => killIfRunning(1, 'SIGKILL', { kill: fails('EPERM'), platform: 'linux' }), { code: 'EPERM' });
  assert.throws(() => killIfRunning(1, 'SIGKILL', { kill: fails('EINVAL'), platform: 'win32' }), { code: 'EINVAL' });
});
