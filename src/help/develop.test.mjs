// soulsimulation/soulsimulation#8663: development help is read only when the owner asks for it. A play session reads
// the core, `help start`, the start page a world serves and, at most, `help`'s index: the core has one line, for an
// owner who asks (soulsimulation/soulsimulation#8664), the others say no word of working on Souls, no answer's `help`
// names the page, and only `help safety`'s last line does. The page itself is
// short and sends the agent to the guide (docs/developing.md), whose commands and files this repository has.
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FIRST_MESSAGE } from '../cli/help-text.mjs';
import { help } from '../cli/souls.mjs';
import { CODE_PAGES, INDEXED, PAGES, SECOND, helpFor, indexLines, pageOf, pageText } from './pages.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const guide = read('docs/developing.md'), page = pageText('develop');

/** Words of working on Souls, which play never needs. */
const DEVELOPMENT = /\bdevelop|\bcontribut|pull request|git clone|\bnpm\b|\bcargo\b|world kit|kit\.pin|source code|rehears|repositor/i;

test('a play session reads no development help: the core, help start, the start page, the first message and the index', () => {
  const blank = {
    'skill/SKILL.md, its one line apart': read('skill/SKILL.md').replace(/^- Only if your owner asks .*`develop`; .*\n/m, ''), 'help start': pageText('start'), 'help approve': pageText('approve'),
    'served/instructions.md': read('served/instructions.md'), 'the first message': FIRST_MESSAGE,
    'the index': indexLines().join('\n'),
  };
  // `help` with no topic lists the command's one word among the others, where an agent looks for commands first
  // (soulsimulation/soulsimulation#8641); it says nothing else of it, and no page of the index names it.
  const listed = help(null, null, undefined);
  assert.ok(listed.commands.includes('develop'));
  blank['help (no topic), the word `develop` in its list apart'] = JSON.stringify({ ...listed, commands: listed.commands.filter((c) => c !== 'develop') });
  for (const [name, text] of Object.entries(blank)) {
    assert.equal(DEVELOPMENT.exec(text)?.[0], undefined, `${name} says a word of working on Souls`);
    assert.ok(!text.includes('help develop'), `${name} names help develop`);
  }
  assert.match(page, DEVELOPMENT, 'the pattern does find the development page');
});

test('help develop is a page nothing offers: not in the index, in no answer\'s help, named by help safety\'s last line alone', () => {
  assert.equal(pageOf('develop'), 'develop');
  assert.ok(SECOND.includes('develop') && !INDEXED.includes('develop'));
  assert.ok(!Object.values(CODE_PAGES).includes('develop'), 'no refusal names it');
  // Every state an answer opens (pages.mjs helpFor), and the refusals a page explains: none leads here.
  const answers = [[{ ok: true, aboard: true }, ['act']], [{ ok: true, to_join: [{}] }, ['look']], [{ ok: true }, ['listening', 'yes']],
    [{ ok: true }, ['converse', 'start']], [{ ok: true }, ['join']], [{ ok: true }, ['carry', 'open']], [{ ok: true }, ['version']], [{ ok: true }, ['status']],
    ...Object.keys(CODE_PAGES).map((code) => [{ ok: false, code }, ['act']])];
  for (const [answer, command] of answers) assert.notEqual(helpFor(answer, command), 'help develop');
  const naming = PAGES.filter((p) => p !== 'develop' && pageText(p).includes('`help develop`'));
  assert.deepEqual(naming, ['safety']);
  assert.equal(pageText('safety').trimEnd().split('\n').at(-1), 'See also: `help develop`, `help away-setup`');
});

test('the skill opens `develop` for whoever wants a world or a thing of their own, not only a changed Souls, and only when asked', () => {
  const line = read('skill/SKILL.md').split('\n').filter((l) => l.includes('`develop`'));
  assert.equal(line.length, 1);
  assert.match(line[0], /^- Only if your owner asks to make their own world or thing, or change Souls: `develop`; no clone, run or post without their yes\.$/);
  // The page it opens has a step for each of the three.
  const journey = read('src/develop/pages/journey.md');
  for (const step of ['No world on this computer yet', 'A thing of their own', 'Everybody should have it']) assert.ok(journey.includes(`*${step}`), step);
});

test('the page keeps a rehearsal apart and sends the agent to the guide, which is in the repository', () => {
  assert.match(page, /Only on your owner's ask/);
  assert.match(page, /throwaway home/);
  assert.match(page, /never in `~\/\.souls`/);
  assert.match(page, /https:\/\/github\.com\/soulsimulation\/soul\/blob\/main\/docs\/developing\.md/);
  assert.ok(existsSync(join(root, 'docs/developing.md')));
});

test('the guide\'s commands and files are this repository\'s', () => {
  const scripts = JSON.parse(read('package.json')).scripts;
  const run = [...guide.matchAll(/npm run ([a-z]+)/g)].map((m) => m[1]);
  assert.ok(run.includes('kit') && run.includes('walk') && run.includes('check'));
  for (const s of run) assert.ok(scripts[s], `npm run ${s} is a script`);
  const files = [...guide.matchAll(/`((?:src|served|test|tools|docs)\/[\w./-]+\.(?:mjs|md|json))`/g)].map((m) => m[1]);
  assert.ok(files.includes('served/e2e/world.test.mjs') && files.includes('test/home.mjs'));
  for (const f of [...files, 'kit.pin.json', 'AGENTS.md']) assert.ok(existsSync(join(root, f)), `${f} is in the repository`);
  // What the guide says the walk and the runner read is what they read.
  const walk = read('served/e2e/world.test.mjs'), runner = read('tools/test.mjs'), kit = read('tools/kit.mjs');
  for (const name of ['SOULS_WALK_OUT', 'SERVED_E2E_KEEP']) assert.ok(guide.includes(name) && walk.includes(name), name);
  assert.match(walk, /process\.env\[n\.toUpperCase\(\)\]/, 'the walk takes a program named by WORLDD, GATEWAYD, DIRECTORYD, TESTWORLD');
  for (const name of ['WORLDD', 'GATEWAYD', 'DIRECTORYD', 'TESTWORLD']) assert.ok(guide.includes(`${name}=`) && kit.includes(name), name);
  assert.ok(guide.includes('SOULS_KIT=') && kit.includes('SOULS_KIT'));
  assert.match(runner, /the run changed the real home's ~\/\.souls/, 'the runner compares the real home before and after');
  // A rehearsal sets a throwaway home and fake minds before anything else, and ends by removing its one folder.
  assert.ok(guide.indexOf('export HOME="$R/home"') > 0 && guide.indexOf('export HOME="$R/home"') < guide.indexOf('git clone'));
  assert.match(guide, /BRAIN_MODE=fake/);
  assert.match(guide, /rm -rf "\$R"/);
});
