// soulsimulation/soulsimulation#9535: the three scenes that ship here can be started: every page reads whole, its Souls
// are the cast's, its setting passes the creator's own check, and the one command starts what it says (a stand-in for
// the app; no model, no world). Played through in a world: `play.mjs <scene> --minds scripted`.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { checkScene } from '../../src/creator/scenes.mjs';
import { readCast } from '../../src/home/cast-up.mjs';
import { pageFaults, readPage } from '../../src/home/scene.mjs';
import { SCENES, argsOf, chatOf, claudeArgs, sentenceOf, settingOf } from './play.mjs';
import { PLAYS } from './scripted.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-scenes-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const text = (name, end) => readFileSync(join(import.meta.dirname, `${name}.${end}`), 'utf8');

test('three scenes, at most four Souls each, their pages whole and without a clock', () => {
  assert.deepEqual(SCENES, ['blocked-door', 'late-guest', 'small-performance']);
  for (const name of SCENES) {
    const page = readPage(text(name, 'md')), cast = readCast(text(name, 'cast.json'), { world: 'http://127.0.0.1:7400/w/scene/' }).souls;
    assert.deepEqual([pageFaults(page), page.unread], [[], []], name);
    assert.deepEqual(page.who.map((w) => w.name).sort(), cast.map((s) => s.name).sort(), `${name}: the page's Souls are the cast's`);
    assert.ok(cast.length <= 4 && page.steps.length <= 6 && page.good.length && page.wrong.length, name);
    assert.ok(page.steps.slice(1).every((s) => s.cue), `${name}: every part after the first begins at a cue`);
    assert.doesNotMatch(text(name, 'md'), /\b(minutes?|seconds?|hours?|o'clock|evening|morning|beats?|\d+:\d\d)\b/i, `${name}: no clock`);
    checkScene(JSON.parse(text(name, 'setting.json')));
    assert.equal(PLAYS[name].good.length, page.good.length, `${name}: the script checks every line that makes it good`);
    // "If it goes wrong" says what the scene still wants: who finds the way out is not told beforehand.
    for (const line of page.wrong) assert.ok(!page.who.some((w) => line.includes(w.name)) && !/\b(fetch|clear|bring|step back)/i.test(line), `${name}: "${line}" gives the way out`);
  }
});

test('the one command: what it needs is said, and the chat it starts gets one sentence and its own files for the tokens', () => {
  assert.throws(() => argsOf(['late-guest']), /usage/); assert.throws(() => argsOf(['late-guest', '--engine', dir]), /no v2\/tools\/dev\/run\.sh/);
  mkdirSync(join(dir, 'v2/tools/dev'), { recursive: true }); writeFileSync(join(dir, 'v2/tools/dev/run.sh'), '');
  assert.deepEqual(argsOf(['late-guest', '--engine', dir, '--page']), { name: 'late-guest', engine: dir, minds: 'none', page: true, port: 7400, without: null });
  assert.throws(() => argsOf(['nothing', '--engine', dir]), /usage/); assert.throws(() => argsOf(['late-guest', '--engine', dir, '--minds', 'anyone']), /usage/);
  assert.throws(() => argsOf(['blocked-door', '--engine', dir, '--without', 'Sawhorse']), /usage/, 'left out for a script only');
  assert.equal(argsOf(['blocked-door', '--engine', dir, '--minds', 'scripted', '--without', 'Sawhorse']).without, 'Sawhorse');
  const [whole, clear] = [settingOf('blocked-door'), settingOf('blocked-door', 'Sawhorse')];
  assert.deepEqual(whole.ops.filter((o) => !clear.ops.some((c) => c.name === o.name)).map((o) => o.title), ['Sawhorse']);
  assert.throws(() => settingOf('blocked-door', 'Dragon'), /nothing in blocked-door is called Dragon/);
  const wrote = chatOf('/tmp/a.b/c_d', 's-1', 'cfg'), args = claudeArgs('late-guest', 's-1', wrote);
  assert.equal(wrote, join('cfg', 'projects', '-tmp-a-b-c-d', 's-1'));
  assert.deepEqual(args.slice(0, 5), ['--session-id', 's-1', '--allowedTools', 'Bash(node .souls/soul.mjs *)', '--']);
  assert.ok(args[5].startsWith(sentenceOf('late-guest')) && args[5].includes(`${wrote}.jsonl`));
  const r = spawnSync(process.execPath, [join(import.meta.dirname, 'play.mjs')], { encoding: 'utf8' });
  assert.deepEqual([r.status, /^usage: node tools\/scenes\/play\.mjs <blocked-door/.test(r.stderr)], [2, true], r.stderr);
});
