#!/usr/bin/env node
// The creator's eval (Engine v2 G7, #2796; on a served Eden, G7b #3477): fresh agents in a real harness (Claude Code,
// `claude -p`), each given only the creator's skill (`v2/client/skills/creator.md`) and its world, build a room with a
// door and a seat. Each run has its own Eden world (`worldd seed --creator`, then `worldd serve`: Eden's kinds, the
// world's one creator) behind a real gateway (`gatewayd`), and a directory (`directoryd --test-sign-in`) whose test
// person `creator` holds the world's creator grant, as the accounts import records a creator account. The creator's
// home is paired for real (`pair.mjs --creator`): a request approved by another test person is refused by name first
// (A1), then the creator account's approval registers the grant and hands the daemon its token. The agent works in an
// fresh private scratch folder holding the skill, the command and that home. Per run it reports the pairing,
// the agent's turns, tokens, commands and refusals, what the run built in the world, and whether the token's secret
// appears in the transcript, the command's output or the daemon's files.
// The agent is given the client in the one shape a person's agent has it (souls#6462): its home folder is the run's
// `agent/` folder, holding `.souls/soul.mjs` (the client as `served/build.mjs` builds it), the guide beside it and the
// paired home itself; it starts in `.souls/` and types `node ~/.souls/soul.mjs god <verb>`. `battery.mjs` runs
// the eight reshape instructions on the same pieces (`world`, `pair`, `folder`, `agent`, exported here).
//
//   SEAT_CONFIG_DIR=<signed-in Claude config dir> node tools/creator-eval/eval.mjs --facts <eden facts.json>
//     --out <dir> [--runs 2] [--model sonnet] [--max-turns 40] [--pair-only | --external-driver]
//   Run after `cargo build -p gatewayd -p worldd -p directoryd --locked` and replica's wasm-bindgen package in
//   v2/target/wasm-load/pkg. The facts file is `node v2/tools/import-eden/export/export.ts`'s. `--pair-only` stops
//   each run after the pairing (no agent, no model). Prints one JSON line per run, then the summary; `<dir>/run-<n>/`
//   keeps the transcript. `--external-driver` writes private `ready.json` paths for a native worker, then waits up
//   to twenty minutes for its `transcript.jsonl` and `complete` marker before the same grading and cleanup.

import { isMain } from '../lib/is-main.mjs';
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTestHome } from '../../src/home/home.mjs';
import { stopAll } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
export const GOD = join(v2, 'src/creator/souls-god.mjs');
const PAIR = join(v2, 'src/pair/pair.mjs');
const SKILL = join(v2, 'skills/creator.md');
const PAGES_DIR = join(v2, 'skills/creator');
export const PKG = process.env.SOULS_REPLICA_PKG ?? join(v2, 'kit/lib');
/** The kinds' entries the world is seeded with and its gateway serves, as a served Eden has them (a Soul's acts need them). */
const KINDS = process.env.SOULS_KINDS ?? join(v2, 'kit/share/content/kinds');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
/** The one command the agent types, before the verb. */
export const COMMAND = 'node ~/.souls/soul.mjs god';
/** The task an agent is given, around one brief (one sentence; the room with a door and a seat by default). */
export const task = (brief = 'A room with a door and a seat in it.') => `You are the creator of a Souls world. Read creator.md in this folder: it is your only guide. Then build this: ${brief} Use only \`${COMMAND}\`. When you are done, say what you built, with each id, and anything you could not build and why.`;
export const TASK = task();

const args = process.argv.slice(2);
const opt = (n, d) => { const k = args.indexOf(n); return k >= 0 ? args[k + 1] : d; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Spawns `cmd` and resolves with the first match of `re` in its standard output. */
function started(cmd, argv, re, procs, log) {
  const p = spawn(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    p.stdout.on('data', (d) => { appendFileSync(log, d); out += d; const m = re.exec(out); if (m) ok(m[1]); });
    p.stderr.on('data', (d) => appendFileSync(log, d));
    p.on('error', fail);
    p.on('exit', (c) => fail(new Error(`${cmd} ended (${c}); see its service log`)));
  });
}

/** Seeds and serves an Eden world whose creator is `creator`, with a gateway and a directory; their addresses. The
 *  world is seeded with the kinds' entries and one Soul (its token in the world's folder, for a check
 *  that it can use what was built); `dir` is the world's folder (its `health.json`, its `tokens`). The gateway takes a
 *  creator's uploads (its `assets-check` beside it), as a local world does and soul.game does not (souls#6339). */
export async function world(dir, facts, creator) {
  const procs = [];
  try {
    const w = join(dir, 'world'), sock = join(dir, 'w.sock'), tokens = join(dir, 'tokens');
    await new Promise((ok, fail) => execFile(bin('worldd'), ['seed', '--facts', facts, '--dir', w, '--souls', '1', '--creator', creator, '--entries', KINDS], { maxBuffer: 64 << 20 },
      (e) => (e ? fail(e) : ok())));
    writeFileSync(tokens, '');
    await started(bin('worldd'), ['serve', '--dir', w, '--socket', sock], /(listening) /, procs, join(dir, 'worldd.log'));
    const directory = await started(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1', '--store', join(dir, 'directory'),
      '--test-sign-in', '--test-own', `creator=creator-${creator}`, '--pairing', join(dir, 'pairing.sqlite'), '--gateway-tokens', tokens], /listening on (\S+)\n/, procs, join(dir, 'directoryd.log'));
    const gw = await started(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', sock, '--tokens', tokens, '--build', `1220${'ab'.repeat(32)}`, '--entries', join(w, 'entries'), '--uploads', join(dir, 'uploads')], /listening (\S+)\n/, procs, join(dir, 'gatewayd.log'));
    return { directory: `http://${directory}`, gateway: `ws://${gw}/v2/ws`, kinds: join(w, 'world.kinds'), dir: w, stop: () => stopAll(procs) };
  } catch (e) {
    await stopAll(procs);
    throw e;
  }
}

/** `pair.mjs --creator` (`--soul` for a Soul's grant; none: a new Soul) into `home`; `person` approves on the card. Its last
 *  answer line. */
export function pair(home, w, grant, person) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [PAIR, '--directory', w.directory, '--world', 'local', '--gateway', w.gateway, '--device', 'eval', '--label', 'creator eval', ...(grant ? [grant.startsWith('creator-') ? '--creator' : '--soul', grant] : [])],
      { env: { PATH: process.env.PATH, SOULS_HOME: home }, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', async (d) => {
      out += d;
      const asked = out.split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((j) => j?.step === 'approve');
      if (asked && !p.approved) {
        p.approved = true;
        await fetch(new URL('/v1/pair/approve', w.directory), { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: asked.code, confirm: true, test_person: person }) });
      }
    });
    p.on('exit', () => ok(JSON.parse(out.trim().split('\n').at(-1) || '{}')));
  });
}

/** The client file an agent is given, built once into `out` as a world serves it (`served/build.mjs`). */
export async function client(out) {
  const { build } = await import('../../served/build.mjs');
  build({ out, version: '0.0.1', pkg: PKG });
  return join(out, 'soul.mjs');
}

/** The agent's private folder under the retained run output: its home folder (`at`, its HOME), holding the Souls folder
 *  `.souls` it starts in (souls#8099): the client as `soul.mjs`, the guide beside it, and the home itself, paired below. */
export function folder(dir, soulMjs) {
  const at = join(dir, 'agent'), souls = join(at, '.souls'), home = souls;
  makeTestHome(home);
  mkdirSync(join(home, 'kinds'), { recursive: true, mode: 0o700 });
  copyFileSync(SKILL, join(souls, 'creator.md'));
  // souls#6472: the guide's pages beside it, as the client's own `god help <topic>` prints them
  if (existsSync(PAGES_DIR)) { mkdirSync(join(souls, 'creator')); for (const f of readdirSync(PAGES_DIR)) copyFileSync(join(PAGES_DIR, f), join(souls, 'creator', f)); }
  if (soulMjs) copyFileSync(soulMjs, join(souls, 'soul.mjs'));
  return { at, souls, home };
}

/** The environment the agent's commands run in: its home folder is the run's, so `~/.souls/soul.mjs` is the client
 *  there, and the Souls home beside it is named, so no other one above the run is ever found; the daemon's library from
 *  this run's. */
export const agentEnv = (at) => ({ HOME: at, PATH: process.env.PATH, LANG: process.env.LANG ?? 'en_US.UTF-8', SOULS_HOME: join(at, '.souls'), SOULS_REPLICA_PKG: PKG });

/** The seat's own environment, and what its commands get. Claude Code finds its sign-in only under the person's own home
 *  folder (the login keychain, by USER and LOGNAME), so the program keeps that HOME, with CLAUDE_CONFIG_DIR from
 *  SEAT_CONFIG_DIR; every command it runs first reads the env file, after which `~`, HOME and SOULS_HOME are the run's
 *  (`agentEnv`). A command that ever missed the file would not find `~/.souls/soul.mjs`, and its SOULS_HOME is the run's
 *  already. The shell's start-up files are looked for in the run's folder (ZDOTDIR), never the person's. No
 *  instruction file and no memory of the person's is read. */
export function seatOf(at) {
  const quoted = (v) => `'${String(v).replaceAll("'", "'\\''")}'`, mine = agentEnv(at), envFile = join(at, 'seat-env.sh');
  mkdirSync(at, { recursive: true });
  writeFileSync(envFile, ['HOME', 'SOULS_HOME', 'SOULS_REPLICA_PKG'].map((k) => `export ${k}=${quoted(mine[k])}\n`).join(''));
  return { envFile, env: { ...mine, HOME: process.env.HOME ?? '', USER: process.env.USER ?? '', LOGNAME: process.env.LOGNAME ?? '', SHELL: process.env.SHELL ?? '/bin/sh', ZDOTDIR: at,
    CLAUDE_CONFIG_DIR: process.env.SEAT_CONFIG_DIR ?? '', CLAUDE_ENV_FILE: envFile, CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' } };
}

/** Whether the seat can sign in from the environment a run gives it (`seatOf`): `claude auth status`, no model. `{ok, detail}`. */
export function seatSignedIn(at) {
  mkdirSync(at, { recursive: true });
  return new Promise((ok) => execFile('claude', ['auth', 'status'], { cwd: at, env: seatOf(at).env, timeout: 60_000 }, (e, stdout) => {
    let s = null;
    try { s = JSON.parse(stdout); } catch { /* said in detail */ }
    ok({ ok: s?.loggedIn === true, detail: s ? `loggedIn ${s.loggedIn}` : `no answer (${e?.code ?? 'not JSON'})` });
  }));
}

/** The agent, in a clean environment (`seatOf`), started in its Souls folder: Read, Write and Edit inside that folder (a
 *  kit or an activity is a file the guide has it write), the command and jq for its JSON output. `--safe-mode` and
 *  project settings only: none of the seat owner's own instructions, skills, plugins, hooks or servers, so every seat is
 *  the same fresh agent. Gives its transcript. */
export function agent(at, { model, maxTurns, text = TASK, maxUsd = null, allow = [] }) {
  return new Promise((ok) => {
    execFile('claude', ['-p', text, '--output-format', 'stream-json', '--verbose', '--model', model, '--max-turns', String(maxTurns),
      ...(maxUsd ? ['--max-budget-usd', String(maxUsd)] : []), '--safe-mode', '--setting-sources', 'project', '--strict-mcp-config', '--no-session-persistence', '--tools', 'Bash,Read,Write,Edit',
      '--allowedTools', 'Read(./**)', 'Edit(./**)', `Bash(${COMMAND}:*)`, 'Bash(jq:*)', ...allow], { cwd: join(at, '.souls'), env: seatOf(at).env, maxBuffer: 64 << 20, timeout: 20 * 60_000 }, (e, stdout) => ok(stdout || String(e)));
  });
}

/** A native worker uses the same prepared home and leaves its transcript before the completion marker. No tokens
 * enter the manifest. Its paths are private run output; the normal before/after grading and token audit still run.
 * The transcript uses the same assistant tool_use, user tool_result and final result records as the default driver.
 */
export async function externalAgent(at, dir, run, { within = 20 * 60_000, poll = 200, text = TASK } = {}) {
  const manifest = resolve(dir, 'ready.json'), transcript = resolve(dir, 'transcript.jsonl'), complete = resolve(dir, 'complete');
  writeFileSync(manifest, JSON.stringify({ run, folder: join(at, '.souls'), home: join(at, '.souls'), command: COMMAND,
    skill: join(at, '.souls', 'creator.md'), task: text, environment: agentEnv(at),
    transcript, complete, withinMs: within }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ step: 'external-driver-ready', run, manifest }));
  const until = Date.now() + within;
  while (!existsSync(complete)) {
    if (Date.now() >= until) throw new Error('external creator driver timed out before completion');
    await sleep(poll);
  }
  const said = readFileSync(transcript, 'utf8');
  if (!said.trim()) throw new Error('external creator driver left an empty transcript');
  return said;
}

/** The numbers: turns, tokens, calls, commands, refusals and the bytes of instructions read (files read, by Read or in a
 *  shell, and what `help` or the bare command printed), from the transcript. `denied`: calls the seat's own permissions
 *  refused, which the world never saw. */
export function measure(transcript) {
  const lines = transcript.split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const result = lines.find((l) => l.type === 'result') ?? {};
  const uses = lines.filter((l) => l.type === 'assistant').flatMap((l) => l.message?.content ?? []).filter((c) => c.type === 'tool_use');
  const commands = uses.filter((u) => /soul\.mjs god\b/.test(u.input?.command ?? ''));
  const results = lines.filter((l) => l.type === 'user').flatMap((l) => l.message?.content ?? []).filter((c) => c.type === 'tool_result');
  const textOf = (c) => (Array.isArray(c.content) ? c.content.map((x) => x.text ?? '').join('') : String(c.content ?? ''));
  const outputs = results.map(textOf);
  const reading = new Set(uses.filter((u) => u.name === 'Read' || /soul\.mjs god(?: help\b.*)?\s*$/.test(u.input?.command ?? '') || /\b(?:cat|head|tail|sed)\b.*\.md\b/.test(u.input?.command ?? '')).map((u) => u.id));
  const instructionBytes = results.filter((c) => reading.has(c.tool_use_id)).reduce((n, c) => n + Buffer.byteLength(textOf(c)), 0);
  const refusals = outputs.flatMap((o) => o.split('\n')).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((j) => j?.ok === false).map((j) => j.code);
  const u = result.usage ?? {};
  return {
    turns: result.num_turns ?? null, ended: result.subtype ?? null, cost: result.total_cost_usd ?? null,
    tokens: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 },
    calls: uses.length, denied: result.permission_denials?.length ?? 0, instructionBytes,
    commands: commands.length, edits: commands.filter((c) => /soul\.mjs god (place|move|set|remove|batch|clone|about|label|name-place|reshape|recolor)\b/.test(c.input.command)).length,
    checks: commands.filter((c) => /soul\.mjs god check\b/.test(c.input.command)).length,
    refusals: refusals.length, refusedBy: refusals, final: String(result.result ?? '').slice(0, 2000),
  };
}

/** The reported construction, from the same final description used to grade the run. */
export function construction(nodes, before) {
  const kind = new Map(nodes.map((n) => [n.id, n.kind]));
  const parent = new Map(nodes.map((n) => [n.id, n.parent]));
  const path = (id) => { const p = []; for (let at = parent.get(id); at; at = parent.get(at)) p.push(kind.get(at)); return p; };
  const added = nodes.filter((n) => !before.has(n.id)).map((n) => ({ id: n.id, kind: n.kind, in: path(n.id).slice(0, 3) }));
  const rooms = added.filter((n) => /:room(?:@|$)/.test(n.kind)).map((r) => ({ id: r.id, holds: added.filter((n) => parent.get(n.id) === r.id).map((n) => n.kind) }));
  return { ids: new Set(nodes.map((n) => n.id)), added, rooms };
}

/** What the run built: each node not in the world before (`before`, ids), by kind, with the kinds of its parents. */
export function built(home, before) {
  return new Promise((ok, fail) => execFile(process.execPath, [GOD, 'describe'], { env: { PATH: process.env.PATH, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, maxBuffer: 256 << 20 }, (error, out) => {
    let d;
    try { d = JSON.parse(String(out).trim().split('\n').at(-1) || '{}'); } catch { return fail(new Error('describe returned invalid JSON')); }
    if (error || d.ok === false || !Array.isArray(d.nodes)) return fail(new Error(`describe refused: ${d.code ?? 'no-world'}${d.detail ? `: ${d.detail}` : ''}`));
    ok({ text: String(out), ...construction(d.nodes, before) });
  }));
}

/** A god's command run by the harness (never the agent) on `home`: its last answer line, parsed (null if none). */
export function god(home, ...words) {
  return new Promise((ok) => execFile(process.execPath, [GOD, ...words], { env: { PATH: process.env.PATH, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, maxBuffer: 256 << 20 },
    (_, o) => { try { ok(JSON.parse(String(o).trim().split('\n').at(-1))); } catch { ok(null); } }));
}

/** Waits until the daemon of `home` holds a current copy of the world (20 s at most). */
export async function current(home) {
  for (let k = 0; k < 100; k++) {
    const status = await god(home, 'status');
    if (status?.connected && !status.syncing && Object.keys(status.roots ?? {}).length) return;
    await sleep(200);
  }
  throw new Error('creator daemon did not become current within the readiness window');
}

/** One run's world and its creator's paired home, current, with what was there before (`describe`). */
export async function setUp(dir, facts, soulMjs) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const creator = `${randomBytes(16).toString('hex')}-1`, grant = `creator-${creator}`, id = `c_${creator}`;
  const w = await world(dir, facts, creator);
  const f = folder(dir, soulMjs);
  try {
    // A1: another account's approval is refused by name; the creator account's pairs the home.
    const refused = await pair(f.home, w, grant, 'someone-else');
    const paired = await pair(f.home, w, grant, 'creator');
    const pairing = { other: refused.code ?? null, creator: paired.ok ? paired.soul : paired.code };
    if (!paired.ok) throw new Error(`pairing refused: ${paired.code}`);
    copyFileSync(w.kinds, join(f.home, 'kinds', 'local.kinds'));
    // The gateway rereads the directory's token hashes every two seconds.
    await sleep(2200);
    await current(f.home);
    const before = await built(f.home, new Set());
    writeFileSync(join(dir, 'describe-before.json'), before.text);
    return { w, f, id, pairing, before };
  } catch (e) {
    await tearDown(dir, { w, f, id });
    throw e;
  }
}

/** Whether the creator token's secret appears in any of `texts` or the daemon's runtime files. */
export function leaked({ f, id }, texts) {
  const runtime = join(f.home, 'souls', id, 'runtime');
  const files = readdirSync(runtime).filter((x) => statSync(join(runtime, x)).isFile()).map((x) => readFileSync(join(runtime, x), 'utf8'));
  const secret = JSON.parse(readFileSync(join(f.home, 'credentials.json'), 'utf8')).souls[id].local.token.split('.')[1];
  return [...texts, ...files].some((t) => t.includes(secret));
}

/** Keeps the daemon's log, stops the daemon and the world, and removes the agent's folder (its home and token). */
export async function tearDown(dir, { w, f, id }) {
  try { copyFileSync(join(f.home, 'souls', id, 'runtime', 'daemon.log'), join(dir, 'daemon.log')); } catch {}
  await god(f.home, 'stop');
  await w.stop();
  rmSync(f.at, { recursive: true, force: true });
}

if (isMain(import.meta.url)) {
  const pairOnly = args.includes('--pair-only');
  const externalDriver = args.includes('--external-driver');
  if (!pairOnly && !externalDriver && !process.env.SEAT_CONFIG_DIR) { console.error('set SEAT_CONFIG_DIR to a signed-in Claude config directory'); process.exit(2); }
  const facts = resolve(opt('--facts', '.local/import-eden/eden-2026.facts.json'));
  const out = resolve(opt('--out', '.local/creator-eval'));
  const runs = Number(opt('--runs', 2)), model = opt('--model', 'sonnet'), maxTurns = Number(opt('--max-turns', 40));
  const soulMjs = await client(join(out, 'client'));
  const all = [];
  for (let n = 1; n <= runs; n++) {
    const dir = join(out, `run-${n}`);
    const run = await setUp(dir, facts, soulMjs);
    const { f, pairing, before } = run;
    try {
      if (pairOnly) {
        const row = { run: n, pairing, nodes: before.ids.size, describeBytes: Buffer.byteLength(before.text) };
        console.log(JSON.stringify(row));
        all.push(row);
        continue;
      }
      const transcript = externalDriver ? await externalAgent(f.at, dir, n) : await agent(f.at, { model, maxTurns });
      writeFileSync(join(dir, 'transcript.jsonl'), transcript);
      const after = await built(f.home, before.ids);
      const row = { run: n, model: externalDriver ? 'native-codex' : model, pairing, ...measure(transcript),
        ...(externalDriver ? { cost: null, tokens: null } : {}), added: after.added, rooms: after.rooms, tokenFound: leaked(run, [transcript, after.text]) };
      writeFileSync(join(dir, 'result.json'), JSON.stringify(row, null, 2) + '\n');
      console.log(JSON.stringify(row));
      all.push(row);
    } finally {
      await tearDown(dir, run);
    }
  }
  console.log(JSON.stringify({ runs: all.length, tokenFound: all.some((r) => r.tokenFound), pairing: all.map((r) => r.pairing), turns: all.map((r) => r.turns), refusals: all.map((r) => r.refusals) }));
}
