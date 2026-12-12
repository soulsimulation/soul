// soul#230: the connector describes the same ambiguity refusal as the daemon's ranked-act parser.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { actsOf, bind } from '../daemon/intents.mjs';
import { answerOf } from '../check/wrong-form.mjs';
import { HOSTED_TOOLS, listed, pageOf, requestFor, TOOLS } from './tools.mjs';

test('soul#230: the listed tool and generated page explain that an ambiguous name stops the whole list', () => {
  const act = listed(TOOLS.find((t) => t.op === 'act'));
  assert.match(act.description, /ambiguous name.*nothing is sent/i);
  assert.match(act.description, /no fallback is tried/i);
  assert.match(act.description, /choose an id from the answer/i);
  assert.ok(pageOf().includes(act.description), 'the generated page carries the same contract');
  assert.equal(act.annotations.idempotentHint, true, 'retrying the call still sends at most once');
});

test('soul#230: an ambiguous first name refuses a ranked request even with a valid fallback', () => {
  const id = (n) => `${'ab'.repeat(16)}-${n}`;
  const mills = [1, 2].map((n) => ({ id: id(n), name: `Windmill ${n}`, metres: 5, in: 'Square' }));
  const fountain = { id: id(3), name: 'Fountain', metres: 8, in: 'Square' };
  const searched = [];
  // The daemon supplies the copy and search answers; resolve the real MCP request with its real act parser.
  bind({
    NS: 'eden', ME: id(9), copy: { roots: () => '{}' }, heldKinds: () => ({}),
    findRows: (words) => words === 'windmill' ? mills : [fountain],
    findOne: (words) => {
      searched.push(words);
      return words === 'windmill' ? { found: mills, tied: 2 } : { found: [fountain] };
    },
  });
  const fallback = requestFor('eden_act', { verbs: ['walk:fountain'] });
  assert.equal(actsOf(fallback.req.acts, { resolve: true })[0].this, fountain.id, 'the fallback alone resolves');
  searched.length = 0;
  const ranked = requestFor('eden_act', { verbs: ['walk:windmill', 'walk:fountain'] });
  assert.equal(ranked.refused, undefined, 'the tool accepts a ranked list');
  assert.throws(() => actsOf(ranked.req.acts, { resolve: true }), (e) => {
    const answer = answerOf(e);
    assert.deepEqual([answer.ok, answer.sent, answer.wrong], [false, false, 'act-needs-an-id']);
    assert.deepEqual(answer.choices.map((c) => c.act), mills.map((m) => `walk:${m.id}`));
    assert.equal(answer.try.act, `walk:${mills[0].id}`);
    return true;
  });
  assert.deepEqual(searched, ['windmill'], 'no fallback name is resolved after the ambiguity');
  const explicit = requestFor('eden_act', { verbs: [`walk:${mills[1].id}`, `walk:${fountain.id}`] });
  assert.deepEqual(actsOf(explicit.req.acts).map((c) => c.this), [mills[1].id, fountain.id],
    'choosing an explicit id preserves the ordinary ranked candidates');
});

test('souls#6424: a new chat told only "use Souls" learns from the tool list which tool comes first', () => {
  const look = listed(TOOLS.find((t) => t.op === 'look'));
  assert.match(look.description, /^Start here: call this first in every new chat, as soon as your owner asks you to use Souls, before any other eden_ tool\./);
  for (const t of HOSTED_TOOLS.filter((x) => x.op !== 'look')) assert.doesNotMatch(t.description, /start here|call this first/i, `${t.name} does not also claim to come first`);
  assert.ok(pageOf().includes(look.description), 'the generated page carries the same words');
});
