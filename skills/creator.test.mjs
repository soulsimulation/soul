// The creator guide's examples (soulsimulation/soulsimulation#6383): an agent copies what the guide writes, so every length in
// its examples is metres and every command is written in the one shape, in full, with nothing around it. souls#6472:
// the guide is a short core and pages beside it (creator/<topic>.md, which `god help <topic>` prints); both are read.
//   node --test skills/creator.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withoutNotes } from '../src/creator/define-place.mjs';
import { definitionOf } from '../src/creator/souls-god.mjs';

const CORE = readFileSync(new URL('./creator.md', import.meta.url), 'utf8');
const PAGE_FILES = readdirSync(new URL('./creator/', import.meta.url)).filter((f) => f.endsWith('.md')).sort();
const PAGES = Object.fromEntries(PAGE_FILES.map((f) => [f.slice(0, -3), readFileSync(new URL(`./creator/${f}`, import.meta.url), 'utf8')]));
const GUIDE = [CORE, ...Object.values(PAGES)].join('\n');
const SHAPE = 'node ~/.souls/soul.mjs god';
/** Back-ticked spans that start with `node ` but are not commands to run as written. */
// souls#6931: the Start's one setup step for pictures, the client's own `recordings setup`, is the one command not `god`'s.
const ALLOWED = new Set(['node souls/soul.mjs', 'node ~/.souls/soul.mjs', 'node ~/.souls/soul.mjs recordings setup --yes']);
/** What a command never has: each is a second program, a new approval or a home of its own. */
const FORBIDDEN = [' | ', ' > ', '&&', 'cd ', 'SOULS_HOME=', '--home'];
/** Where a command starts: the client, or a shell habit the guide must not teach. */
const COMMAND = /^(node |cd |jq |[A-Z_][A-Z0-9_]*=)/;

/** The guide's code: fenced and indented lines, and back-ticked spans (a table's `\|` alternatives taken out). */
function code(text) {
  const out = [];
  let fenced = false;
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) { fenced = !fenced; continue; }
    if (fenced || /^ {4}\S/.test(line)) { out.push(line.trim()); continue; }
    for (const m of line.replaceAll('\\|', ' ').matchAll(/`([^`]+)`/g)) out.push(m[1].trim());
  }
  return out;
}

test('every position in an example is metres, not millimetres', () => {
  // A kind's record (`souls-entry/1`, help acts) is the one thing in millimetres: a block that is one is passed over.
  const isRecord = (text) => { try { return JSON.parse(withoutNotes(text)).format === 'souls-entry/1'; } catch { return false; } };
  const far = [], guide = GUIDE.replace(/```json\n([\s\S]*?)```/g, (block, text) => (isRecord(text) ? '' : block));
  assert.ok(guide.length < GUIDE.length && guide.includes('"boat"'), 'the record is passed over, the kit is read');
  for (const c of code(guide)) {
    const at = [...c.matchAll(/--at\s+(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)/g),
      ...c.matchAll(/"at"\s*:\s*\[\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\]/g)];
    for (const m of at) if (m.slice(1).some((v) => Math.abs(Number(v)) > 200)) far.push(m[0]);
  }
  assert.deepEqual(far, [], 'a coordinate over 200 m: write metres');
});

const commands = code(GUIDE).filter((c) => COMMAND.test(c) && !ALLOWED.has(c));

test(`every command is written \`${SHAPE} <verb> …\``, () => {
  assert.ok(commands.length >= 10, `the guide's commands were not found (${commands.length})`);
  const shape = commands.filter((c) => c !== SHAPE && !c.startsWith(`${SHAPE} `));
  assert.deepEqual(shape, [], `write each command as ${SHAPE} <verb> …`);
});

test('no command has a cd, pipe, redirect, environment prefix or --home', () => {
  const shell = commands.filter((c) => FORBIDDEN.some((f) => c.includes(f)));
  assert.deepEqual(shell, [], 'a command with a cd, pipe, redirect, environment prefix or --home');
});

test('souls#6455: the guide never tells an agent to dump the world, redirect, pipe or run jq', () => {
  const shell = code(GUIDE).filter((c) => COMMAND.test(c)).filter((c) => /(^|\s)jq\s/.test(c) || / > \S/.test(c) || c.includes(' | ') || /world\.json/.test(c));
  assert.deepEqual(shell, [], 'a line that redirects, pipes or runs another program');
  assert.doesNotMatch(GUIDE, /describe > |\bjq '/, 'the old dump paragraph');
  for (const verb of ['search', 'who', 'names todo']) assert.ok(code(GUIDE).some((c) => c.startsWith(`${SHAPE} ${verb}`)), `${verb}: one line that writes it`);
});

// `acts` alone is longer: it stands in for a 200 KB description that six of eight agents fetched before they made their
// first thing that moves, and it holds one whole thing to copy, its seat with it (soulsimulation/soulsimulation#11484).
// `own-things` is three small records more, of what sent creators to read our source: each whole, so it can be run as it stands.
test('souls#6472: the core is under 7,000 bytes, each page under 2,500, `acts` under 9,000, `own-things` under 5,000', () => {
  assert.ok(Buffer.byteLength(CORE) < 7000, `the core is ${Buffer.byteLength(CORE)} bytes`);
  const over = Object.entries(PAGES).filter(([p, t]) => Buffer.byteLength(t) >= ({ acts: 9000, 'own-things': 5000 }[p] ?? 2500)).map(([p, t]) => `${p}: ${Buffer.byteLength(t)}`);
  assert.deepEqual(over, [], 'pages longer than that');
});

test('souls#6472: the core\'s index names each page once, by its When: line; god help prints each, and the index', async () => {
  const { CREATOR_PAGES, creatorIndex } = await import('../src/creator/souls-god.mjs');
  const index = CORE.slice(CORE.indexOf('## Pages'));
  for (const [p, text] of Object.entries(PAGES)) {
    assert.ok(CREATOR_PAGES.includes(p), `${p} is not a topic god help knows`);
    assert.ok(index.includes(`- \`${p}\`: ${/^When: (.*)$/m.exec(text)[1]}\n`), `${p}: its index line is its When: line`);
  }
  for (const p of CREATOR_PAGES) assert.ok(index.includes(`- \`${p}\`: `), `${p}: no index line`);
  const god = fileURLToPath(new URL('../src/creator/souls-god.mjs', import.meta.url));
  const env = { PATH: process.env.PATH, SOULS_COMMAND: 'node ~/.souls/soul.mjs', SOULS_HOME: fileURLToPath(new URL('./no-home-here', import.meta.url)) };
  // as it is written, but for a word this client's own library cannot say (soulsimulation/soulsimulation#11654: `--through`)
  const { pkgPuts, withoutThrough } = await import('../src/creator/through.mjs'), puts = await pkgPuts(fileURLToPath(new URL('../kit/lib', import.meta.url)));
  for (const [p, text] of Object.entries(PAGES)) assert.equal(spawnSync(process.execPath, [god, 'help', p], { encoding: 'utf8', env }).stdout, puts ? text : withoutThrough(text), p);
  const all = JSON.parse(spawnSync(process.execPath, [god, 'help'], { encoding: 'utf8', env }).stdout);
  assert.deepEqual(all.topics, creatorIndex());
  assert.equal(all.topics.length, CREATOR_PAGES.length);
  const unknown = spawnSync(process.execPath, [god, 'help', 'nope'], { encoding: 'utf8', env });
  assert.deepEqual([unknown.status, JSON.parse(unknown.stdout).code, JSON.parse(unknown.stdout).topics], [1, 'help-topics', creatorIndex()]);
});

// soulsimulation/soulsimulation#11484: the first command of a wish carries its kit in its own words, so an agent writes no
// file before something stands. It is run in a world by src/creator/under-ground.world.test.mjs.
test('the first command of a wish is a kit as it stands, a few shapes, true in size, on the ground', () => {
  const [, kit] = /define-kit '([^']+)' --ns mine --place --at/.exec(CORE), { entry, not_carried } = definitionOf('define-kit', [kit, '--ns', 'mine']);
  const { kind, geometry: { bounds_mm: [w, h, d], parts } } = JSON.parse(entry), [, fw, fd] = /god free (\d+)x(\d+) --near 0,0/.exec(CORE).map(Number);
  assert.deepEqual([kind, not_carried, parts.length], ['mine:radio_dish', undefined, 2]);
  assert.ok(w <= fw * 1000 && d <= fd * 1000 && h > 10_000, `${w} x ${h} x ${d} mm on ${fw} x ${fd} m`);
  assert.ok(CORE.indexOf('## A wish') < CORE.indexOf("## The world's shape"), 'it comes before anything else about the work');
  assert.ok(CORE.includes('`--instead <id>` for `--place`'), 'and the finer one takes the place of this one');
});
