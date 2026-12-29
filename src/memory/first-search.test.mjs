// A Soul that was just paired asks its memory before it has kept anything: it was told that no such Soul lives here, or was given the
// other Soul's to choose. It has nothing to remember yet, and asking makes no folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commandFirst, local, requestOf } from '../cli/souls.mjs';
import { listSouls } from '../home/commands.mjs';

const A = `s_${'a'.repeat(32)}-1`, B = `s_${'b'.repeat(32)}-1`;
/** A home with these Souls paired; `first`: its default. */
function homeOf(t, { souls = { [A]: 'Ada', [B]: 'Bea' }, first } = {}) {
  const home = mkdtempSync(join(realpathSync(tmpdir()), 'souls-first-search-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const by = (f) => Object.fromEntries(Object.entries(souls).map(([id, name]) => [id, f(name)]));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/' } }, souls: by((name) => ({ name, world: 'local' })), ...(first ? { default: first } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: by(() => ({ local: { token: 'x' } })) }), { mode: 0o600 });
  const asks = (soul, ...args) => local({ local: 'memory', soul, args }, home, {}), keeps = (soul, line) => local({ local: 'remember', soul, args: ['--self', line] }, home, {});
  const day = (soul, more = {}) => local({ local: 'digest', soul, ...more }, home, {});
  return { home, asks, keeps, day, folder: (id) => join(home, 'souls', id, 'memory') };
}
const none = (soul, query) => ({ ok: true, soul, query, matches: [], note: 'your Soul remembers nothing yet' });

test('before the first memory the answer is that there is none yet, and asking writes nothing', async (t) => {
  const { home, asks } = homeOf(t);
  for (const by of ['Ada', 'ada', A]) assert.deepEqual(await asks(by, 'front', 'door'), none(A, 'front door'));
  assert.equal(existsSync(join(home, 'souls')), false);
  await assert.rejects(asks('Ada'), { code: 'memory-usage' });
  const one = homeOf(t, { souls: { [A]: 'Ada' } });
  assert.deepEqual(await one.asks(undefined, 'home'), none(A, 'home'), 'the only one here need not be named');
});

test('it is never the other Soul\'s memory: not by name, not by default; of two, neither the default, it asks which', async (t) => {
  const { asks, keeps } = homeOf(t);
  await keeps('Bea', 'I like tea');
  assert.deepEqual(await asks('Ada', 'tea'), none(A, 'tea'));
  assert.equal((await asks('Bea', 'tea')).matches.length, 1);
  assert.deepEqual([(await asks('Bea', 'coffee')).matches, (await asks('Bea', 'coffee')).note], [[], undefined], 'kept something, but not that');
  await assert.rejects(asks(undefined, 'tea'), { code: 'which-soul' });
  await assert.rejects(asks('Cy', 'tea'), { code: 'no-such-soul' });
  const first = homeOf(t, { first: A });
  await first.keeps('Bea', 'I like tea');
  assert.deepEqual(await first.asks(undefined, 'tea'), none(A, 'tea'));
});

test('a memory that cannot be read is an error, never "nothing yet"', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
  const { home, asks } = homeOf(t);
  mkdirSync(join(home, 'souls', A), { recursive: true });
  chmodSync(join(home, 'souls', A), 0);
  try { await assert.rejects(asks('Ada', 'tea'), { code: 'EACCES' }); } finally { chmodSync(join(home, 'souls', A), 0o700); }
});

test('the owner\'s digest of such a Soul says the same, and writes nothing', async (t) => {
  const { home, day, keeps } = homeOf(t);
  const d = await day('Ada');
  assert.deepEqual([d.ok, d.soul, d.text, d.note], [true, A, 'Nothing recorded since my memory began.\n', 'your Soul remembers nothing yet']);
  assert.equal(existsSync(join(home, 'souls')), false);
  await keeps('Bea', 'I like tea');
  assert.equal((await day('Bea')).note, undefined);
  await assert.rejects(day(undefined), { code: 'which-soul' });
});

test('by an old id or its name in front it is the same Soul; one kept here with no world, a stale default and a bare folder are not taken for a new one', async (t) => {
  const { home, folder } = homeOf(t, { souls: { [A]: 'Ada' } });
  writeFileSync(join(home, 'aliases.json'), JSON.stringify({ ids: { old: A } }));
  const says = (...words) => local(requestOf(commandFirst(words, () => listSouls(home)), {}), home, {});
  for (const by of [['--soul', 'old', 'memory'], ['Ada', 'memory']]) assert.deepEqual(await says(...by, 'home'), none(A, 'home'), by.join(' '));
  const C = `s_${'c'.repeat(32)}-1`;
  mkdirSync(join(home, 'souls', C), { recursive: true });
  await assert.rejects(says('--soul', C, 'memory', 'home'), { code: 'no-such-soul' }, 'a bare folder');
  mkdirSync(folder(C));
  await assert.rejects(says('--soul', C, 'memory', 'home'), { code: 'no-world' }, 'its world is not known, so not "nothing yet"');
  await assert.rejects(says('memory', 'home'), { code: 'which-soul' });
  await assert.rejects(homeOf(t, { souls: { [A]: 'Ada' }, first: B }).asks(undefined, 'home'), { code: 'no-such-soul' }, 'a default that is gone');
});
