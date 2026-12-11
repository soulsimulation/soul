import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { listenOf, pairAnswer, PAIR_ANSWER_MOST } from '../cli/souls.mjs';

const base = { soul: 's_test-0', name: 'Fern', say: 'Fern has arrived.' };
const thread = '01234567-89ab-cdef-0123-456789abcdef';

test('souls#7845: a native Codex thread gets its relay and the instruction to re-arm it', () => {
  const env = { CODEX_THREAD_ID: thread };
  assert.match(listenOf(env), / next --relay codex$/);
  const answer = pairAnswer({ ...base, env });
  assert.match(answer.listen, / next --relay codex$/);
  assert.match(answer.say, /background/);
  assert.match(answer.say, /after serving.*end of.*turn/i);
});

test('souls#7845: Codex without a valid native thread gets a truthful per-turn fallback', () => {
  for (const value of [undefined, '', 'bad/thread', 'a'.repeat(129)]) {
    const env = { CODEX_SANDBOX: 'seatbelt', ...(value === undefined ? {} : { CODEX_THREAD_ID: value }) };
    const answer = pairAnswer({ ...base, env });
    assert.match(answer.listen, / pending$/);
    assert.match(answer.say, /no valid.*thread/i);
    assert.match(answer.say, /start of each turn/i);
    assert.match(answer.say, /messages wait/i);
    assert.doesNotMatch(answer.listen, /relay|stream/);
  }
});

test('souls#7845: Claude and generic pairing keep their listener behavior', () => {
  for (const [env, suffix] of [[{ CLAUDECODE: '1', CODEX_THREAD_ID: thread }, 'next'], [{}, 'stream --next']]) {
    const answer = pairAnswer({ ...base, env });
    assert.ok(answer.listen.endsWith(` ${suffix}`), answer.listen);
    assert.equal(answer.say, base.say);
  }
});

test('souls#7845: re-pairing and several Souls keep the relay guidance within the answer budget', () => {
  const answer = pairAnswer({ ...base, step: 'here', env: { CODEX_THREAD_ID: thread }, say: 'x'.repeat(1500),
    several: { names: ['Fern', 'Juniper Lee'], word: '"Juniper Lee"', login: true } });
  assert.match(answer.listen, /next --relay codex --soul "Juniper Lee"$/);
  assert.match(answer.say, /after serving.*end of.*turn/i);
  assert.match(answer.say, /every command needs --soul/);
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= PAIR_ANSWER_MOST);
});

test('souls#7845: the started answer follows the native environment without promising a stream wake', () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-pair-listener-'));
  try {
    for (const identity of [thread, 'bad/thread']) {
      const code = `import { startedAnswer } from ${JSON.stringify(new URL('../cli/souls.mjs', import.meta.url).href)};
        console.log(JSON.stringify(await startedAnswer(process.argv[1], {
          soul: 's_test-0', name: 'Fern', world: 'w', within: 0, ask: async () => ({})
        })));`;
      const answer = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code, home], {
        encoding: 'utf8', timeout: 5000,
        env: { PATH: process.env.PATH, HOME: home, BRAIN_MODE: 'fake', CODEX_SANDBOX: 'seatbelt', CODEX_THREAD_ID: identity },
      }));
      assert.ok(answer.listen.endsWith(identity === thread ? 'next --relay codex' : 'pending'), answer.listen);
      assert.doesNotMatch(answer.say, /stream command|page reaches you|page reach you/);
      assert.match(answer.say, identity === thread ? /after serving.*end of.*turn/i : /page messages wait for your next turn/);
      assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= PAIR_ANSWER_MOST);
    }
  } finally { rmSync(home, { recursive: true, force: true }); }
});
