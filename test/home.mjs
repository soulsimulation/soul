// The home folder a test gives the client it starts. A test that builds a child's environment by hand and leaves HOME
// out lets the client fall back to the real user's home (`os.homedir()` asks the system), where it can read and write
// the person's own `~/.souls`: shared state between test runs, lanes and the person. Each test process gets its
// own empty folder instead, removed when the process ends. `tools/test.mjs` checks that the real home's `.souls` is
// unchanged by a run. The guard (test/guard.mjs) comes with it, so that a test run on its own, by plain `node --test`,
// sees no other home or client either.
import './guard.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const TEST_HOME = mkdtempSync(join(tmpdir(), 'souls-test-home-'));
process.on('exit', () => { try { rmSync(TEST_HOME, { recursive: true, force: true }); } catch {} });
