// souls#7210: the Souls plugin for Claude Code in this repository is exactly what tools/plugin.mjs makes: the stub
// skill byte for byte, the tool server and three hooks, each one line naming the client's one path.
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { STUB } from '../src/home/stub.mjs';
import { HOOK_EVENTS } from '../src/wake/hooks.mjs';
import { HOOKS, PLUGIN_DIR, ROOT, marketplace, pluginFiles } from './plugin.mjs';

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

test('souls#7210: plugin/souls and the marketplace file are what tools/plugin.mjs writes (`node tools/plugin.mjs write`)', () => {
  const made = pluginFiles(), dir = join(ROOT, PLUGIN_DIR);
  const here = Object.fromEntries(files(dir).map((f) => [relative(dir, f).split('\\').join('/'), readFileSync(f, 'utf8')]));
  assert.deepEqual(here, made);
  assert.equal(readFileSync(join(ROOT, '.claude-plugin/marketplace.json'), 'utf8'), marketplace());
  assert.equal(JSON.parse(marketplace()).plugins[0].source, `./${PLUGIN_DIR}`);
});

test('souls#7210: the stub skill, the tool server and one hook per moment, each the client\'s one command', () => {
  const made = pluginFiles();
  assert.equal(made['skills/souls/SKILL.md'], STUB, 'the stub, never changed');
  assert.deepEqual(JSON.parse(made['.mcp.json']).mcpServers.souls, { command: 'node', args: ['${HOME}/souls/soul.mjs', 'mcp'] });
  const hooks = JSON.parse(made['hooks/hooks.json']).hooks;
  assert.deepEqual(Object.keys(hooks), ['SessionStart', 'UserPromptSubmit', 'Stop']);
  for (const [on, word] of HOOKS) {
    assert.ok(HOOK_EVENTS.includes(word), word);
    assert.deepEqual(hooks[on][0].hooks.map((h) => h.command), [`node ~/souls/soul.mjs hook ${word} 2>/dev/null || true`]);
  }
  // the kit's seat: its own client by its full path, the same files otherwise
  const seat = pluginFiles({ node: '/opt/node', script: '/seat/soul.mjs' });
  assert.deepEqual(JSON.parse(seat['.mcp.json']).mcpServers.souls.args, ['/seat/soul.mjs', 'mcp']);
  assert.match(JSON.parse(seat['hooks/hooks.json']).hooks.Stop[0].hooks[0].command, /^\/opt\/node \/seat\/soul\.mjs hook stop /);
});
