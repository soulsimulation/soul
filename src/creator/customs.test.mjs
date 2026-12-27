// soulsimulation/soulsimulation#11545: a creator says, changes, reads and clears the customs of their world.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABOUT, customsAsked, requestOf, runCustoms } from './souls-god.mjs';

test('customs: the request its words make, and what is refused before anything is sent', () => {
  assert.deepEqual(requestOf(['customs', ' Nobody runs.\nSay good morning. ']).customs, { words: 'Nobody runs. Say good morning.' });
  assert.deepEqual(requestOf(['customs', '--clear']).customs, { words: '' });
  assert.deepEqual(requestOf(['customs']).customs, {});
  assert.throws(() => customsAsked(['Nobody', 'runs']), /one argument/);
  assert.throws(() => customsAsked(['  ']), /customs '<words>'/);
  assert.throws(() => customsAsked(['--claer']), /--clear/);
  assert.throws(() => customsAsked(['é'.repeat(201)]), (e) => e.code === 'customs.too-long' && /at most 400 bytes, not 402/.test(e.message));
});

test("customs: one set of the world's own words, cleared with false; alone it sends nothing", async () => {
  const sent = [], ask = async (req) => { if (req.op === 'fields') return { ok: true, id: 'w-0', words: { [ABOUT.what]: 'Nobody runs.' } }; sent.push(req); return { ok: true, sequence: 7 }; };
  const alone = await runCustoms({}, ask);
  assert.deepEqual([alone.sent, alone.customs.words, alone.customs.untrusted], [false, 'Nobody runs.', true]);
  assert.match(alone.customs.say, /copied world.*`customs --clear`/, 'they may be another creator\'s');
  assert.equal((await runCustoms({}, async () => ({ ok: true, id: 'w-0' }))).customs, null);
  assert.equal(sent.length, 0);
  const set = await runCustoms({ words: 'Everybody runs.' }, ask);
  assert.deepEqual([set.ok, set.customs, set.sequence], [true, 'Everybody runs.', 7]);
  assert.match(set.say, /`welcome`/);
  assert.equal(set.was, 'Nobody runs.', 'what it took the place of, to be put back');
  assert.equal((await runCustoms({ words: '' }, ask)).customs, null);
  assert.deepEqual(sent.map((r) => r.ops[0]), [{ op: 'set', node: 'w-0', field: ABOUT.what, value: { words: 'Everybody runs.' } }, { op: 'set', node: 'w-0', field: ABOUT.what, value: false }]);
  const refused = { ok: false, code: 'which-root' };
  assert.equal(await runCustoms({ words: 'x' }, async () => refused), refused);
});
