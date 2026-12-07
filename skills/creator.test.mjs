// The creator guide's examples (soulsimulation/souls#6383): an agent copies what the guide writes, so every length in
// its examples is metres and every command is written in the one shape, in full, with nothing around it.
//   node --test skills/creator.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const GUIDE = readFileSync(new URL('./creator.md', import.meta.url), 'utf8');
const SHAPE = 'node ~/souls/soul.mjs god';
/** Back-ticked spans that start with `node ` but are not commands to run as written. */
const ALLOWED = new Set(['node souls/soul.mjs', 'node ~/souls/soul.mjs']);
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
  const far = [];
  for (const c of code(GUIDE)) {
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
  const shell = code(GUIDE).filter((c) => /(^|\s)jq\s/.test(c) || / > \S/.test(c) || c.includes(' | ') || /world\.json/.test(c));
  assert.deepEqual(shell, [], 'a line that redirects, pipes or runs another program');
  assert.doesNotMatch(GUIDE, /describe > |\bjq '/, 'the old dump paragraph');
  for (const verb of ['search', 'who', 'names todo']) assert.ok(code(GUIDE).some((c) => c.startsWith(`${SHAPE} ${verb}`)), `${verb}: one line that writes it`);
});
