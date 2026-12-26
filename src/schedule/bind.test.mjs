// A rule's acts, their names looked up when it is added (`bind.mjs`). No world, no daemon: the lookup is a stand-in.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { bindScheduled } from './bind.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`;
const never = () => assert.fail('nothing is looked up');

test('a rule that names no thing is kept as it is, with nothing asked of the client', async () => {
  for (const does of [undefined, 'wake look for the trout', 'plan ["act walk:pier"]', `act walk:${id(9)}`, 'act walk:-3.8,2 gait=jog', 'act life:join', 'act wave', 'act drive:the inn']) {
    assert.deepEqual(await bindScheduled(does, never), { does }, String(does));
  }
});

test('a name is looked up once, kept as its thing\'s id with the act\'s arguments, and told', async () => {
  const resolved = [{ words: 'tea house', id: id(9), name: 'Tea House' }];
  const out = await bindScheduled('act walk:tea house gait=run', async (acts) => {
    assert.deepEqual(acts, ['walk:tea', 'house', 'gait=run'], 'the words of a name that lost its quotes: the client puts them together');
    return { ok: true, resolved, acts: [`walk:${id(9)}`, 'gait=run'] };
  });
  assert.deepEqual(out, { does: `act walk:${id(9)} gait=run`, summary: { resolved } });
});

test('a name nothing, or several things, go by is refused now, and nothing is kept', async () => {
  for (const code of ['act-needs-an-id', 'act-word-ambiguous', 'copy-stale']) {
    assert.deepEqual(await bindScheduled('act walk:trout', async () => ({ ok: false, code })), { error: { ok: false, code, saved: false } });
  }
});

test('any free seat of a kind stays any: it is chosen when the rule is due', async () => {
  assert.deepEqual(await bindScheduled('act sit:stool', async (acts) => ({ ok: true, resolved: [], acts })), { does: 'act sit:stool' });
});

test('a command in an act\'s place is refused before anything is looked up', async () => {
  await assert.rejects(bindScheduled('act join:trout', never), { code: 'act-is-a-command' });
});
