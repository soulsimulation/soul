// The trial tool (soulsimulation/soulsimulation#10208): what the fresh agent and the judge are given, and what they are not.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { check, judge, newTrial, read } from './trial.mjs';

const at = mkdtempSync(join(tmpdir(), 'souls-trial-')), dir = join(at, 't1'), here = import.meta.dirname;
after(() => rmSync(at, { recursive: true, force: true }));
const put = (path, text) => { writeFileSync(join(at, path), text); return join(at, path); };
mkdirSync(join(at, 'client'));
put('client/soul.mjs', ''); put('client/skill.md', 'the skill');
const request = join(here, 'requests/kettle-off.md');
newTrial(dir, request, join(at, 'client'));

test('the agent gets the request word for word and a throwaway home, and no word of the check', () => {
  const prompt = readFileSync(join(dir, 'prompt.md'), 'utf8');
  for (const line of readFileSync(request, 'utf8').trim().split('\n')) assert.ok(prompt.includes(`> ${line}`.trimEnd()), line);
  assert.ok(!/hidden|checks\/|kettle-off|kettle\.json/.test(prompt));
  assert.ok(!readdirSync(dir, { recursive: true }).some((f) => /check|kettle/.test(f)));
  assert.match(readFileSync(join(dir, 'env'), 'utf8'), /^export HOME="[^"]*t1\/home" SOULS_HOME="[^"]*t1\/me\/\.souls"/m);
  assert.throws(() => newTrial(dir, request, join(at, 'client')), /is there already/);
});

test('a `gh` is written down and not sent', { skip: process.platform === 'win32' && 'the stand-ins are shell scripts' }, () => {
  const r = spawnSync('sh', ['-c', `. "${dir}/env" && gh issue create --title x`], { encoding: 'utf8' });
  assert.equal(r.status, 4);
  const other = join(homedir(), 'other/notes.md'); // a place outside the trial's folder
  const record = put('record.jsonl', [
    { timestamp: '2026-01-01T00:00:00Z', message: { content: 'go' } },
    { timestamp: '2026-01-01T00:03:00Z', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: `cat ${dir}/env ${other}` } }] } },
  ].map((l) => JSON.stringify(l)).join('\n'));
  const said = read(dir, record, ['Other', 'Bo Ray']); // with a space: no random folder's name holds it
  assert.deepEqual([said.uses, said.outside, said.words, said.wouldSend], [[`3 Bash cat $TRIAL/env ${other}`], [other], ['Other'], ['gh issue create --title x']]);
});

test('a check counts only when main fails it, and the judge gets the change and main, not the check or its result', () => {
  const clone = join(dir, 'clone');
  mkdirSync(clone);
  const git = (...a) => { const r = spawnSync('git', ['-C', clone, '-c', 'user.name=nobody', '-c', 'user.email=nobody@example.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q'); writeFileSync(join(clone, 'said.txt'), 'no\n'); git('add', '.'); git('commit', '-qm', 'main'); git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  writeFileSync(join(clone, 'said.txt'), 'yes\n'); git('commit', '-qam', 'change');
  const asks = (word) => put(`${word}.mjs`, `import { readFileSync } from 'node:fs'; process.exit(readFileSync(process.argv[2] + '/said.txt', 'utf8').trim() === '${word}' ? 0 : 1);`);
  assert.equal(check(dir, clone, asks('yes')).ok, true);
  assert.equal(check(dir, clone, asks('no')).ok, false, 'main passes and the change does not');
  const always = check(dir, clone, put('always.mjs', 'process.exit(0);'));
  assert.deepEqual([always.ok, always.main], [false, 'does not fail (exit 0)'], 'a check main passes proves nothing');
  const to = judge(dir, clone, put('text.md', 'my change'));
  assert.deepEqual(readdirSync(to).sort(), ['author.md', 'change.patch', 'judge.md', 'main', 'request.md']);
  assert.equal(readFileSync(join(to, 'main/said.txt'), 'utf8').trim(), 'no');
  assert.match(readFileSync(join(to, 'change.patch'), 'utf8'), /-no\r?\n\+yes/);
  assert.ok(existsSync(join(to, 'judge.md')));
});
