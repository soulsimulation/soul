// soul#230: the connector describes the same ambiguity refusal as the daemon's ranked-act parser.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { actsOf, bind } from '../daemon/intents.mjs';
import { answerOf } from '../check/wrong-form.mjs';
import { requestOf } from '../cli/souls.mjs';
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

test('soulsimulation/soulsimulation#8126: the endpoint lists 13 tools; eden_resolve and eden_inspect send the commands\' own requests', () => {
  assert.equal(HOSTED_TOOLS.length, 13);
  assert.deepEqual(HOSTED_TOOLS.map((t) => t.name).filter((n) => /resolve|inspect/.test(n)), ['eden_resolve', 'eden_inspect']);
  assert.deepEqual(requestFor('eden_resolve', { words: 'the bench' }), { req: requestOf(['resolve', 'the', 'bench']).req, op: 'resolve' });
  assert.deepEqual(requestFor('eden_resolve', { words: ' the  bench ', limit: 2 }).req, { op: 'resolve', words: 'the bench', limit: 2 });
  assert.deepEqual(requestFor('eden_inspect', { id: 'ab-2' }), { req: { op: 'inspect', this: 'ab-2' }, op: 'inspect' });
  assert.match(requestFor('eden_resolve', { words: 'bench --limit 9' }).refused, /start with --/);
  assert.match(requestFor('eden_resolve', { words: 'bench', limit: 9 }).refused, /limit/);
  assert.match(requestFor('eden_inspect', { id: '--fresh' }).refused, /one word/);
  assert.match(requestFor('eden_inspect', {}).refused, /id is required/);
  const resolve = listed(HOSTED_TOOLS.find((t) => t.name === 'eden_resolve'));
  assert.equal(resolve.annotations.readOnlyHint, true);
  assert.match(resolve.description, /send the words after `act` to eden_act as its verbs/);
  assert.ok(pageOf().includes('### `eden_resolve`') && pageOf().includes('### `eden_inspect`'), 'the generated page carries both');
});

test('a chat app hands a thing over, answers an offer and sends an act its values, as the command line does', () => {
  const cup = `${'ab'.repeat(16)}-1`, board = `${'ab'.repeat(16)}-2`;
  const same = (command, argv) => assert.deepEqual(requestFor('eden_together', { command }), { req: requestOf(argv).req, op: 'together' }, command);
  same(`give ${cup} --to Wren`, ['give', cup, '--to', 'Wren']);
  same(' together  offer dance-together Wren ', ['together', 'offer', 'dance-together', 'Wren']);
  same(`give accept ${cup}`, ['give', 'accept', cup]);
  same(`together leave ${board}`, ['together', 'leave', board]);
  same('follow Wren --gap 2', ['follow', 'Wren', '--gap', '2']);
  // its plan alone would come back as `ok`, with nothing done
  assert.match(requestFor('eden_together', { command: `join ${board}` }).refused, /starts with one of/);
  same('converse start Wren Hello there', ['converse', 'start', 'Wren', 'Hello', 'there']);
  // names and words in quotation marks, as this client's own answers write them
  same(`give ${cup} --to "Wren Bell"`, ['give', cup, '--to', 'Wren Bell']);
  same('converse start Wren "I don\'t know -- do you?"', ['converse', 'start', 'Wren', "I don't know -- do you?"]);
  same('together offer hug “Wren Bell”', ['together', 'offer', 'hug', 'Wren Bell']);
  assert.match(requestFor('eden_together', { command: 'pair https://example.com' }).refused, /starts with one of give, together/);
  assert.match(requestFor('eden_together', { command: 'give x --to Wren --soul other' }).refused, /only the options/);
  assert.match(requestFor('eden_together', { command: `give ${cup} Wren` }).refused, /^give-usage: .*--to/, 'the command\'s own refusal, with how');
  // eden_resolve gives `act move_white:<id> from=<count> to=<count>`, to be sent as eden_act's verbs
  assert.deepEqual(requestFor('eden_act', { verbs: [`move_white:${board} from=12 to=28`] }).req, requestOf(['act', `move_white:${board}`, 'from=12', 'to=28']).req);
  assert.match(requestFor('eden_act', { verbs: ['say:hello there'] }).refused, /no spaces/);
  assert.match(requestFor('eden_act', { verbs: [`put:${cup} --for x`] }).refused, /no spaces/);
});
