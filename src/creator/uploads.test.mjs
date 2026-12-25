// soulsimulation/soulsimulation#6471: the world's uploads, as the command reads them. `uploads` asks for the list and the quota,
// `uploads remove <hash>` for one removal; anything else is refused here, nothing sent. Each refusal the gateway names
// carries a fix. The answers themselves are creator.test.mjs's, against a real gateway.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { FIX, requestOf, withFix } from './souls-god.mjs';

const HASH = `1220${'ab'.repeat(32)}`;

test('uploads and uploads remove <hash> are read here; a wrong form is usage', () => {
  assert.deepEqual(requestOf(['uploads']).req, { op: 'uploads' });
  assert.deepEqual(requestOf(['uploads', 'remove', HASH]).req, { op: 'uploads', remove: HASH });
  for (const bad of [['uploads', 'remove'], ['uploads', 'remove', 'abc'], ['uploads', 'remove', HASH.toUpperCase()],
    ['uploads', 'remove', HASH, 'extra'], ['uploads', 'drop', HASH], ['uploads', HASH]]) {
    assert.throws(() => requestOf(bad), (e) => e.code === 'usage', bad.join(' '));
  }
});

test('the gateway\'s upload refusals each carry a fix', () => {
  for (const code of ['upload.quota', 'upload.in-use', 'upload.unknown', 'upload.unchecked', 'upload.in-past', 'upload.maybe-used', 'uploads.use-unknown']) {
    assert.ok(FIX[code], code);
    assert.equal(withFix({ ok: false, code }).fix, FIX[code]);
  }
});
