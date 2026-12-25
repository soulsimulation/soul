#!/usr/bin/env node
// soulsimulation/soulsimulation#9535: one command that sets a scene up in a world of its own on this computer and plays it.
//
//   node tools/scenes/play.mjs <late-guest | blocked-door | small-performance> --engine <checkout of the engine's repository>
//        [--minds none | scripted | claude] [--page] [--port <n>]
//
// It starts an empty local world, puts the scene's setting in it, makes a home with the scene's Souls and lays the page
// (the soft script) beside it. Then --minds says who plays:
//
//   none      nobody yet (the default): it prints the folder and the sentence to say to any agent opened there
//   scripted  a script, no model: the check that the scene can be played (scripted.mjs)
//   claude    Claude Code, started here in that folder with that sentence. A thinking agent: it spends its owner's plan
//
// `--page` draws the world as soul.game does, to watch it (what that needs: v2/tools/dev/run.sh in the engine's
// repository). Ctrl-C ends the world; it is a throwaway one and nothing of it is kept. Nothing outside it is touched: no
// other world, no other home.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expandScene } from '../../src/creator/scenes.mjs';
import { makeHome, startWorld } from './world.mjs';

const HERE = import.meta.dirname;
export const SCENES = readdirSync(HERE).filter((f) => f.endsWith('.setting.json')).map((f) => f.replace('.setting.json', '')).sort();
const USAGE = `node tools/scenes/play.mjs <${SCENES.join(' | ')}> --engine <checkout of the engine's repository> [--minds none | scripted | claude] [--page] [--port <n>]`;

/** What a person says to the agent opened in the scene's folder. */
export const sentenceOf = (name) => `Play the scene in ${name}.md with my Souls: read \`node .souls/soul.mjs help scene\` first. You direct; each Soul's turn is taken by a helper of its own. Tell me at the end what came out differently.`;

/** The chat `--minds claude` starts: its words after `claude`, and where Claude Code writes that chat down (its tokens). */
export function claudeArgs(name, dir, { session = randomUUID(), config = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude') } = {}) {
  const wrote = join(config, 'projects', dir.replace(/[^a-zA-Z0-9]/g, '-'), session);
  return ['--session-id', session, '--allowedTools', 'Bash(node .souls/soul.mjs *)', '--', `${sentenceOf(name)} Your app writes this chat down in ${wrote}.jsonl and your helpers' in ${wrote}/subagents: give both to \`scene end\` with --tokens-from, if they are there.`];
}

export function argsOf(argv) {
  const a = { name: null, engine: process.env.SOULS_CHECKOUT ?? null, minds: 'none', page: false, port: 7400 };
  for (let k = 0; k < argv.length; k++) {
    if (argv[k] === '--page') a.page = true;
    else if (['--engine', '--minds', '--port'].includes(argv[k]) && argv[k + 1]) a[argv[k].slice(2)] = argv[++k];
    else if (a.name === null && SCENES.includes(argv[k])) a.name = argv[k];
    else throw new Error(`usage: ${USAGE}`);
  }
  if (!a.name || !a.engine || !['none', 'scripted', 'claude'].includes(a.minds) || !(Number(a.port) >= 1024)) throw new Error(`usage: ${USAGE}`);
  if (!existsSync(join(a.engine, 'v2/tools/dev/run.sh'))) throw new Error(`no v2/tools/dev/run.sh in ${a.engine}: --engine names a checkout of the engine's repository`);
  return { ...a, engine: resolve(a.engine), port: Number(a.port) };
}

async function main() {
  const a = argsOf(process.argv.slice(2)), log = (s) => console.log(s), file = (end) => join(HERE, `${a.name}.${end}`);
  const world = await startWorld({ engine: a.engine, port: a.port, page: a.page, log });
  let h = null, ending = null;
  const end = (code) => (ending ??= (async () => { await h?.stop().catch(() => {}); await world.stop(); process.exit(code); })());
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { if (a.minds !== 'claude') end(0); }); // Claude Code takes its own Ctrl-C
  try {
    const set = await world.god('scene', 'place', file('setting.json'), '--at', '0,-14');
    if (set.ok === false) throw new Error(`the setting was not placed: ${JSON.stringify(set).slice(0, 900)}`);
    h = await makeHome(world, file('cast.json'));
    copyFileSync(file('md'), join(h.dir, `${a.name}.md`));
    log(`${h.people.map((p) => p.name).join(', ')} are in the world; the page: ${a.name}.md\n\n${readFileSync(file('md'), 'utf8')}`);
    if (a.minds === 'scripted') { const { play } = await import('./scripted.mjs'); await end(await play({ name: a.name, world, h, log, titles: new Map(expandScene(JSON.parse(readFileSync(file('setting.json'), 'utf8'))).map((o, k) => [String(set.names?.[k + 1]), o.title])) }) ? 0 : 1); return; }
    if (a.minds === 'claude') {
      const dir = realpathSync(h.dir), p = spawn('claude', claudeArgs(a.name, dir), { cwd: dir, stdio: 'inherit', env: { ...process.env, SOULS_HOME: h.home } });
      p.on('error', (e) => { console.error(`Claude Code did not start: ${e.message}`); end(1); });
      p.on('exit', (code) => end(code ?? 1));
      return;
    }
    log(`Open your agent in ${h.dir} and say:\n\n  ${sentenceOf(a.name)}\n\nThe world is ${world.url} ; Ctrl-C ends it.`);
  } catch (e) { console.error(e.message); await end(1); }
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(2); });
