// souls#7210, souls#7211: the Souls plugin for Claude Code and Codex, a shim with no logic: the stub skill (souls#7207), the tool server
// (souls#7208: `soul.mjs mcp`) and three hooks (`soul.mjs hook start|prompt|stop`, src/wake/hooks.mjs). Everything it
// does is the client's, which upgrades itself; the plugin names only the client's one path, so it rarely changes. The
// app keeps a plugin's files in a folder per version: nothing is kept there.
//
// `plugin/souls/` and `.claude-plugin/marketplace.json` (the file that lets the app install it from this repository)
// are these files for `~/.souls/soul.mjs`; plugin.test.mjs holds them to this. The kit's Claude Code arm writes the same
// files for its seat's own client (`KIT_PLUGIN=1`).
//
//   node tools/plugin.mjs write [<folder>]      writes the plugin's files into <folder> (default: plugin/souls)
//
// In a chat, on the owner's yes: `claude plugin install souls --marketplace soulsimulation/soul`, or in Codex
// `codex plugin marketplace add soulsimulation/soul` then `codex plugin add souls@souls` (each app's own command; its
// prompt is the owner's button). The next chat has it; Codex first asks the owner to trust its hooks.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from './lib/is-main.mjs';
import { STUB } from '../src/home/stub.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PLUGIN_DIR = 'plugin/souls', PLUGIN_NAME = 'souls', MARKETPLACE_NAME = 'souls';
/** The plugin's own version: it changes only when these files do. */
export const PLUGIN_VERSION = '1.2.0';
/** The hooks: the app's moment, the client's word for it, and how long the app waits (seconds). */
export const HOOKS = [['SessionStart', 'start', 15], ['UserPromptSubmit', 'prompt', 10], ['Stop', 'stop', 10]];

const json = (v) => JSON.stringify(v, null, 2) + '\n';

const DESCRIPTION = 'Your Souls in every Claude Code and Codex chat: the Souls skill, the client\'s commands as tools, and your messages to your Souls served in the turn you send them.';
/** What reaches the app from a hook: only the hook's own answer, so a client older than `hook`, or missing, says nothing. */
export const ONLY_ANSWERS = `grep -E '^[{]"(hookSpecificOutput|decision)"'`;
/**
 * The plugin's files, `{path: text}`, for the client at `script` run by `node`. A missing or older client says nothing
 * and fails nothing: the hooks run in every chat of the person's, about Souls or not.
 */
export function pluginFiles({ node = 'node', script = '~/.souls/soul.mjs' } = {}) {
  const command = (word) => `${node} ${script} hook ${word} 2>/dev/null | ${ONLY_ANSWERS} || true`;
  const about = { name: PLUGIN_NAME, version: PLUGIN_VERSION, description: DESCRIPTION,
    author: { name: 'Souls' }, homepage: 'https://soul.game', repository: 'https://github.com/soulsimulation/soul', license: 'MIT' };
  return {
    '.claude-plugin/plugin.json': json(about),
    // souls#7211: Codex reads the same marketplace, skill and hooks; its own manifest names its own tool-server file,
    // because Codex 0.163.0 starts a tool server with its arguments as written (no `${HOME}`): a shell names `~` there.
    '.codex-plugin/plugin.json': json({ ...about, mcpServers: './codex.mcp.json' }),
    'codex.mcp.json': json({ mcpServers: { souls: { command: 'sh', args: ['-c', `exec ${node} ${script} mcp`] } } }),
    'skills/souls/SKILL.md': STUB,
    // The app starts it with no shell: `~` is the person's folder by the app's own `${HOME}`.
    '.mcp.json': json({ mcpServers: { souls: { command: node, args: [script.replace(/^~\//, '${HOME}/'), 'mcp'] } } }),
    'hooks/hooks.json': json({ hooks: Object.fromEntries(HOOKS.map(([on, word, timeout]) => [on, [{ hooks: [{ type: 'command', command: command(word), timeout }] }]])) }),
  };
}

/** The marketplace file at the repository's root: one plugin, from its folder here. */
export const marketplace = () => json({
  name: MARKETPLACE_NAME, owner: { name: 'Souls' }, description: 'The Souls client\'s plugin for Claude Code and Codex.',
  plugins: [{ name: PLUGIN_NAME, source: `./${PLUGIN_DIR}`, description: 'Your Souls in every Claude Code and Codex chat: the skill, the tool server and three hooks.', version: PLUGIN_VERSION }],
});

/** Writes the plugin's files into `folder`; its path. */
export function writePlugin(folder, opts) {
  for (const [path, text] of Object.entries(pluginFiles(opts))) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  return folder;
}

if (isMain(import.meta.url) && process.argv[2] === 'write') {
  const folder = process.argv[3] ?? join(ROOT, PLUGIN_DIR);
  writePlugin(folder);
  if (!process.argv[3]) writeFileSync(join(ROOT, '.claude-plugin/marketplace.json'), marketplace());
  console.log(folder);
}
