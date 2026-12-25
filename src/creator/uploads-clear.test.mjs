// `souls-god uploads clear`: only what the world's server calls unused goes, and what stays for the past is said.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { requestOf } from './souls-god.mjs';
import { runClear, uploadsOf } from './uploads.mjs';

const hash = (pair) => `1220${pair.repeat(32)}`;
const file = (pair, use, bytes) => ({ hash: hash(pair), format: 'glb', bytes, state: 'allowed', use });

/** A world's server with `uploads`; `refuses` a removal of a hash with a code. Keeps what it was asked to remove. */
function server(uploads, refuses = {}, figures = { past_files: 1 }) {
  const asked = [];
  const ask = async (r) => {
    assert.equal(r.op, 'uploads');
    if (r.remove === undefined) return { ok: true, uploads, files: uploads.length, ...figures };
    asked.push(r.remove);
    return refuses[r.remove] ? { ok: false, code: refuses[r.remove] } : { ok: true, removed: r.remove };
  };
  return { ask, asked };
}

test('uploads: its words', () => {
  const at = hash('ab');
  assert.deepEqual(uploadsOf([]), { req: { op: 'uploads' } });
  assert.deepEqual(uploadsOf(['clear']), { clear: true });
  assert.deepEqual(uploadsOf(['remove', at]), { req: { op: 'uploads', remove: at } });
  assert.deepEqual(uploadsOf(['remove', at, '--anyway']), { req: { op: 'uploads', remove: at, anyway: true } });
  assert.deepEqual(requestOf(['uploads', 'clear']).uploads, { clear: true });
  assert.deepEqual(requestOf(['uploads']).req, { op: 'uploads' });
  for (const bad of [['extra'], ['clear', 'all'], ['remove'], ['remove', 'abc'], ['remove', at, 'x'], ['remove', at, '--anyway', 'x']]) assert.throws(() => uploadsOf(bad), { code: 'usage' }, bad.join(' '));
});

test('uploads clear removes only the unused, and says how many it keeps for the past and how big they are', async () => {
  const s = server([file('aa', 'now', 9e6), file('bb', 'past', 1_500_000), file('cc', 'unused', 2e6), file('dd', 'past', 734_000), file('ee', 'unused', 1e6), { ...file('ff', 'x', 5e6), state: 'held', use: undefined }]);
  assert.deepEqual(await runClear(s.ask), { ok: true, removed: { files: 2, megabytes: 3 }, kept_for_the_past: { files: 2, megabytes: 2.23 } });
  assert.deepEqual(s.asked, [hash('cc'), hash('ee')]);
});

test('uploads clear leaves what the world has not told yet, and what came into use meanwhile', async () => {
  const s = server([file('aa', 'unknown', 1e6), file('bb', 'unused', 1e6), file('cc', 'unused', 1e6), file('dd', 'unused', 1e6)], { [hash('bb')]: 'upload.in-use', [hash('cc')]: 'upload.in-past' });
  assert.deepEqual(await runClear(s.ask), { ok: true, removed: { files: 1, megabytes: 1 }, kept_for_the_past: { files: 1, megabytes: 1 }, not_known_yet: { files: 1, megabytes: 1 } });
});

test('uploads clear never removes a picture, which a frame may show by its address, and says so', async () => {
  const s = server([file('aa', 'maybe', 500_000), file('bb', 'unused', 1e6), file('cc', 'unused', 250_000)], { [hash('cc')]: 'upload.maybe-used' });
  assert.deepEqual(await runClear(s.ask), { ok: true, removed: { files: 1, megabytes: 1 }, kept_for_the_past: { files: 0, megabytes: 0 }, pictures_kept: { files: 2, megabytes: 0.75 } });
  assert.deepEqual(s.asked, [hash('bb'), hash('cc')]);
});

test('uploads clear ends at a refusal of another kind, with what it had removed; an older server removes nothing', async () => {
  const s = server([file('aa', 'unused', 1e6), file('bb', 'unused', 1e6), file('cc', 'unused', 1e6)], { [hash('bb')]: 'upload.unreachable' });
  const said = await runClear(s.ask);
  assert.deepEqual([said.ok, said.code, said.removed.files], [false, 'upload.unreachable', 1]);
  assert.deepEqual(s.asked, [hash('aa'), hash('bb')]);
  const old = server([{ hash: hash('aa'), format: 'glb', bytes: 1, state: 'allowed' }], {}, {});
  assert.equal((await runClear(old.ask)).code, 'uploads.use-unknown');
  assert.deepEqual(old.asked, []);
});
