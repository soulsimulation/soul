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
// repository). `--without <title>` leaves a thing out of the setting: the check that it is this that stands in the way.
//
// However it ends (the scene over, Ctrl-C, a SIGTERM, the window closed, the director's chat ended or crashed), it stops
// what it started and nothing else, and says what stays: the page and what the home wrote down of the scene, when
// anything was played. Only `kill -9` of this command itself leaves its programs running. No other world and no other
// home is touched.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { accessSync, constants, existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { constants as os, homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expandScene } from '../../src/creator/scenes.mjs';
import { SPOT, play } from './scripted.mjs';
import { makeHome, openBook, startWorld } from './world.mjs';

const HERE = import.meta.dirname;
export const SCENES = readdirSync(HERE).filter((f) => f.endsWith('.setting.json')).map((f) => f.replace('.setting.json', '')).sort();
const USAGE = `node tools/scenes/play.mjs <${SCENES.join(' | ')}> --engine <checkout of the engine's repository> [--minds none | scripted | claude] [--page] [--port <n>]  (with scripted: [--without <title of a thing>])`;

/** What a person says to the agent opened in the scene's folder. */
export const sentenceOf = (name) => `Play the scene in ${name}.md with my Souls: read \`node .souls/soul.mjs help scene\` first. You direct; each Soul's turn is taken by a helper of its own. Tell me at the end what came out differently.`;

/** Where Claude Code writes the chat `session` of the folder `dir` down, its helpers' chats under `<it>/subagents`. */
export const chatOf = (dir, session, config = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')) => join(config, 'projects', dir.replace(/[^a-zA-Z0-9]/g, '-'), session);
/** The chat `--minds claude` starts: its words after `claude`. `wrote`: where it is written down (its tokens). */
export const claudeArgs = (name, session, wrote) => ['--session-id', session, '--allowedTools', 'Bash(node .souls/soul.mjs *)', '--',
  `${sentenceOf(name)} Your app writes this chat down in ${wrote}.jsonl and your helpers' in ${join(wrote, 'subagents')}: give both to \`scene end\` with --tokens-from, if they are there.`];

export function argsOf(argv) {
  const a = { name: null, engine: process.env.SOULS_CHECKOUT ?? null, minds: 'none', page: false, port: 7400, without: null };
  for (let k = 0; k < argv.length; k++) {
    if (argv[k] === '--page') a.page = true;
    else if (['--engine', '--minds', '--port', '--without'].includes(argv[k]) && argv[k + 1]) a[argv[k].slice(2)] = argv[++k];
    else if (a.name === null && SCENES.includes(argv[k])) a.name = argv[k];
    else throw new Error(`usage: ${USAGE}`);
  }
  if (!a.name || !a.engine || !['none', 'scripted', 'claude'].includes(a.minds) || !(Number(a.port) >= 1024) || (a.without && a.minds !== 'scripted')) throw new Error(`usage: ${USAGE}`);
  if (!existsSync(join(a.engine, 'v2/tools/dev/run.sh'))) throw new Error(`no v2/tools/dev/run.sh in ${a.engine}: --engine names a checkout of the engine's repository`);
  return { ...a, engine: resolve(a.engine), port: Number(a.port) };
}
/** The scene's setting; `without`: the things of that title left out, for the check that it is they that stand in the way. */
export function settingOf(name, without = null) {
  const setting = JSON.parse(readFileSync(join(HERE, `${name}.setting.json`), 'utf8')), ops = setting.ops.filter((o) => o.title !== without);
  if (without && ops.length === setting.ops.length) throw new Error(`nothing in ${name} is called ${without}`);
  return { ...setting, ops };
}

/** What this computer lacks for a world of its own, in a sentence, or null. `CADDY` names a caddy, as for `run.sh`. */
export function lacking(engine, { path = process.env.PATH ?? '', caddy = process.env.CADDY || 'caddy', platform = process.platform } = {}) {
  const runs = (file) => { try { accessSync(file, constants.X_OK); return true; } catch { return false; } };
  if (platform === 'win32') return 'A world of its own needs macOS or Linux: the engine\'s run.sh does not run on Windows. Nothing was started.';
  if (caddy.includes('/') ? runs(caddy) : path.split(delimiter).some((d) => d && runs(join(d, caddy)))) return null;
  return `${caddy} is missing, the web server a local world stands behind (2.10 or newer). How to get it: https://caddyserver.com/docs/install, or "Install first" in ${join(engine, 'docs/development.md')}; CADDY=<file> names one that is not on your PATH. Nothing was started.`;
}

async function main() {
  const a = argsOf(process.argv.slice(2)), lacks = lacking(a.engine);
  if (lacks) throw new Error(lacks);
  const book = openBook(), log = (s) => console.log(s), file = (end) => join(HERE, `${a.name}.${end}`), setting = settingOf(a.name, a.without);
  let chat = null, ending = null;
  // Every way out is this one: what was started is stopped, and what stays is said.
  const end = (code) => (ending ??= (async () => {
    log('\nEnding: the Souls leave and the world stops.');
    const stays = await book.end();
    log(stays.join('\n') || 'Nothing of it stays.');
    process.exit(code);
  })());
  for (const s of [process.stdout, process.stderr]) s.on('error', () => {}); // a closed window: it still ends in order
  process.on('SIGINT', () => { if (!chat) end(0); }); // Claude Code takes its own Ctrl-C
  process.on('SIGTERM', () => end(143)); process.on('SIGHUP', () => end(129));
  process.on('uncaughtException', (e) => { console.error(e.message); end(1); });
  try {
    const world = await startWorld({ book, engine: a.engine, port: a.port, page: a.page, log, gone: (why) => { log(`The world ended by itself: ${why}`); if (!chat) end(1); } });
    const laid = join(world.folder, `${a.name}.setting.json`);
    writeFileSync(laid, JSON.stringify(setting));
    const placed = await world.god('scene', 'place', laid, '--at', SPOT.join());
    if (placed.ok === false) throw new Error(`the setting was not placed: ${JSON.stringify(placed).slice(0, 900)}`);
    const h = await makeHome(world, file('cast.json'), { book, page: file('md') });
    log(`${h.people.map((p) => p.name).join(', ')} are in the world; the page: ${a.name}.md\n\n${readFileSync(file('md'), 'utf8')}`);
    if (a.minds === 'scripted') { await end(await play({ name: a.name, world, h, log, without: a.without, titles: new Map(expandScene(setting).map((o, k) => [String(placed.names?.[k + 1]), o.title])) }) ? 0 : 1); return; }
    if (a.minds === 'claude') {
      const session = randomUUID(), wrote = chatOf(h.dir, session);
      book.add(async () => {
        const gone = () => chat.exitCode !== null || chat.signalCode !== null;
        for (const [signal, ms] of [['SIGTERM', 10_000], ['SIGKILL', 2000]]) { if (!gone()) chat.kill(signal); for (const until = Date.now() + ms; !gone() && Date.now() < until;) await new Promise((ok) => setTimeout(ok, 50)); }
        return existsSync(`${wrote}.jsonl`) ? `Claude Code keeps that chat itself: ${wrote}.jsonl` : null;
      });
      chat = spawn('claude', claudeArgs(a.name, session, wrote), { cwd: h.dir, stdio: 'inherit', env: { ...process.env, SOULS_HOME: h.home } });
      chat.on('error', (e) => { console.error(`Claude Code did not start: ${e.message}`); end(1); });
      chat.on('exit', (code, signal) => end(code ?? 128 + (os.signals[signal] ?? 0))); // a closed window hangs up the chat too: the same code whichever is seen first
      return;
    }
    log(`Open your agent in ${h.dir} and say:\n\n  ${sentenceOf(a.name)}\n${process.env.SOULS_HOME ? '\nYour shell sets SOULS_HOME, another home: `unset SOULS_HOME` before you open the agent there.\n' : ''}\nThe world is ${world.url} ; Ctrl-C ends it.`);
  } catch (e) { if (!book.over) console.error(e.message); await end(1); }
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(2); });
