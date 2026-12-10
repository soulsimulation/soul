// souls#6400: a release records the walk's first-try acceptance and stops without it, and stops when a newer kit of
// its protocol is published and the pin holds no reason. No world: the walk's answer is a file here.
import { TEST_HOME } from '../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { firstTry } from './client-eval/acts.mjs';
import { KIT, newerKits, ROOT } from './kit.mjs';

const dir = mkdtempSync(join(tmpdir(), 'soul-release-walk-'));
after(() => rmSync(dir, { recursive: true, force: true }));   // this test's own temporary folder
const release = (...args) => spawnSync(process.execPath, [join(ROOT, 'tools/release.mjs'), 'build', '--version', '9.9.9', '--out', join(dir, 'out'), ...args],
  { encoding: 'utf8', timeout: 120_000, env: { PATH: process.env.PATH, HOME: TEST_HOME } });

test('a newer kit is one of the pinned protocol with a higher number; another protocol never is', () => {
  assert.deepEqual(newerKits('2.1', ['kit-2.1', 'v0.2.0', 'kit-2.3', 'kit-3.0', 'kit-2.2', 'kit-1.9']), ['2.3', '2.2']);
  assert.deepEqual(newerKits('2.1', ['kit-2.1', 'kit-3.0']), []);
});

test('first-try acceptance counts each named act by its first answer, as the act scorecard does', () => {
  const records = [{ k: 'send', seq: 1 }, { k: 'answer', seq: 1, cause: 'accepted-first' }, { k: 'answer', seq: 1, cause: 'refused-never' },
    { k: 'send', seq: 2 }, { k: 'answer', seq: 2, cause: 'refused-never' }, { k: 'send', seq: 3, cause: 'stopped-locally' }];
  assert.deepEqual(firstTry([{ records, seqs: [1, 2] }, { records, seqs: [3, 4] }]),
    { acts: 4, acceptedFirstTry: 1, firstTryAcceptance: 25, byCause: { 'accepted-first': 1, 'refused-never': 1, 'stopped-locally': 1, unanswered: 1 } });
  assert.equal(firstTry([]).firstTryAcceptance, null);
});

test('the release names the walk\'s first-try acceptance, and a walk with none stops it', { skip: !existsSync(join(KIT, 'lib', 'replica_bg.wasm')) && 'no kit library: npm run kit' }, () => {
  const none = join(dir, 'none.json'), walked = join(dir, 'walk.json');
  writeFileSync(none, JSON.stringify({ schema: 'souls-walk/1', firstTryAcceptance: null }));
  const refused = release('--walk', none);
  assert.equal(refused.status, 1, refused.stdout + refused.stderr);
  assert.match(refused.stderr, /gives no firstTryAcceptance/);
  assert.equal(release('--walk', join(dir, 'missing.json')).status, 1, 'a walk file that is not there stops it too');
  writeFileSync(walked, JSON.stringify({ schema: 'souls-walk/1', firstTryAcceptance: 93.3 }));
  const built = release('--walk', walked);
  assert.equal(built.status, 0, built.stdout + built.stderr);
  assert.equal(JSON.parse(readFileSync(join(dir, 'out', 'release.json'), 'utf8')).firstTryAcceptance, 93.3);
});
