#!/usr/bin/env node
// The god speed battery (souls#6462): how long a god's agent takes to build five standard things, measured the same way
// every time, so a task that claims to make building faster has a before and an after. Five briefs, each one sentence,
// fixed for good (`briefs.json`), two repeats each, every run on its own local Eden as `eval.mjs` starts it (`world`,
// `pair`, `folder`, `agent`): a fresh agent given only the guide and the client, `node ~/souls/soul.mjs god <verb>`.
//
//   node tools/creator-eval/battery.mjs --facts <eden facts.json> --out <dir> [--repeats 2] [--briefs cafe,cottage]
//     [--model sonnet] [--max-turns 40] [--scripted | --external-driver]
//
// The builder is the one live model, run only on the owner's word: `claude -p` through a signed-in seat
// (SEAT_CONFIG_DIR), as `eval.mjs` runs it. `--scripted` runs each brief's fixed commands (`scripted.json`) in its
// place, through the same external-driver hand-over `eval.mjs` has (`ready.json`, a transcript, `complete`): no model,
// and the harness is proven end to end. `--external-driver` waits for another worker to answer that hand-over.
// The world programs come from WORLDD, GATEWAYD, DIRECTORYD (a soulsimulation/soulsimulation build; the kit's are Linux builds),
// its library from SOULS_REPLICA_PKG, its kinds' entries from SOULS_KINDS (the kit's by default).
//
// Per brief and repeat it records the agent's calls and model turns, wall seconds, tokens in and out, the bytes of
// instructions it read, the edits it sent and their operations, the world's time per edit (`ms` of `god trace`: send
// to answer), refusals by code, and whether the world's seeded Soul can use what was built (`use` in the brief: an act
// on the first thing built of that kind, through the Soul client). Then three one-operation edits of the harness's own
// split each into check (the world's edit checker, by stage, from its `health.json`), commit (the clock's commit
// phase) and answer (the rest: the wait for the next tick and the way back through the gateway). Writes
// `<out>/battery.json` and `<out>/battery.md` (the table); each run keeps its transcript and logs in `<out>/<brief>-<n>/`.

import { isMain } from '../lib/is-main.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agent, agentEnv, built, client, COMMAND, externalAgent, god, measure, PKG, setUp, task, tearDown } from './eval.mjs';
import { seatGlb } from './glb.mjs';
import { expandScene, loadScene } from '../../src/creator/scenes.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const CLI = join(here, '../../src/cli/souls.mjs');
export const BRIEFS = JSON.parse(readFileSync(join(here, 'briefs.json'), 'utf8'));
export const SCRIPTED = JSON.parse(readFileSync(join(here, 'scripted.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lastJson = (text) => { try { return JSON.parse(String(text).trim().split('\n').at(-1)); } catch { return null; } };

/** The table's columns, in order: [key of a row, heading]. A later task reports its before and after in these. */
export const COLUMNS = [
  ['brief', 'brief'], ['repeat', 'run'], ['calls', 'agent calls'], ['turns', 'model turns'], ['wallS', 'wall s'],
  ['tokensIn', 'tokens in'], ['tokensOut', 'tokens out'], ['instructionBytes', 'instructions read (bytes)'],
  ['editsSent', 'edits sent'], ['opsPerEdit', 'ops per edit'], ['editMs', 'world ms per edit (median, max)'],
  ['refusals', 'refusals by code'], ['use', 'seeded Soul can use it'],
];

/** A value at a dotted path of an answer (`names.1`, `nearest.0.id`). */
export function pick(answer, path) {
  return String(path).split('.').reduce((v, k) => (v == null ? undefined : v[k]), answer);
}

/** `{name}` and `{name+n}` / `{name-n}` filled from `kept`; JSON's own braces are left alone. */
export function fill(text, kept) {
  return text.replace(/\{([a-z]\w*)(?:([+-])(\d+(?:\.\d+)?))?\}/g, (all, k, sign, n) => {
    if (!(k in kept)) throw new Error(`scripted step names {${k}}, which no earlier step kept`);
    if (!sign) return String(kept[k]);
    const v = Number(kept[k]) + (sign === '+' ? 1 : -1) * Number(n);
    return String(Math.round(v * 1000) / 1000);
  });
}

/** The operations one edit command sends: a batch's list, a row's or a grid's count, else one. */
export function opsOf(command) {
  const words = command.replace(/^.*?soul\.mjs god /, '');
  if (/^batch '/.test(words)) { try { return JSON.parse(words.slice(7, words.lastIndexOf("'"))).length; } catch { return 1; } }
  // souls#6465: a scene is one edit of all its things
  const scene = /^scene place (\S+)/.exec(words);
  if (scene) { try { return expandScene(loadScene(scene[1])).length; } catch { return 1; } }
  const row = /--row (\d+)/.exec(words), grid = /--grid (\d+)x(\d+)/.exec(words);
  return row ? Number(row[1]) : grid ? Number(grid[1]) * Number(grid[2]) : 1;
}

/** One command through a shell, as the agent's Bash tool runs it (`~` is its home folder; Windows's own where there is
 *  no sh), without blocking: helpers' drivers run side by side (souls#6469). */
function shell(command, cwd, env) {
  return new Promise((ok) => {
    const p = spawn(command, { shell: process.platform === 'win32' ? true : '/bin/sh', cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    p.on('close', () => ok({ stdout, stderr }));
    p.on('error', (e) => ok({ stdout, stderr: String(e) }));
  });
}

/** The scripted driver: one brief's fixed steps, run as the agent runs them (in its Souls folder, its environment,
 *  `node ~/souls/soul.mjs god ...` through a shell), written as the agent's transcript records. `kept` is filled as the
 *  steps keep values, so a helper started meanwhile reads its god's (souls#6469); `suffix` ends every command (a
 *  helper's `--creator c_<id>`). */
export async function scripted(manifest, steps, { kept = {}, suffix = '' } = {}) {
  const lines = [];
  const say = (o) => lines.push(JSON.stringify(o));
  let k = 0;
  try {
    for (const step of steps) {
      const id = `scripted_${++k}`;
      if (step.read) {
        const text = readFileSync(join(manifest.folder, step.read), 'utf8');
        say({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Read', input: { file_path: step.read } }] } });
        say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: text }] } });
        continue;
      }
      const command = `${manifest.command} ${fill(step.run, kept)}${suffix}`;
      let r, answer;
      // `again`: refusals an agent answers with `describe`, then the same command (souls#6469: a helper's fresh copy is
      // `edit.stale`, and its own new cottage may not be in it yet, `furnish.no-rooms`); at most five times
      for (let n = 0; ; n++) {
        const call = n ? `${id}_${n}` : id;
        r = await shell(command, manifest.folder, manifest.environment);
        say({ type: 'assistant', message: { content: [{ type: 'tool_use', id: call, name: 'Bash', input: { command } }] } });
        say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: call, content: r.stdout || r.stderr }] } });
        answer = lastJson(r.stdout);
        if (n >= 5 || answer?.ok !== false || !(step.again ?? []).includes(answer.code)) break;
        const look = `${manifest.command} describe${suffix}`, d = await shell(look, manifest.folder, manifest.environment);
        say({ type: 'assistant', message: { content: [{ type: 'tool_use', id: `${call}_d`, name: 'Bash', input: { command: look } }] } });
        say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: `${call}_d`, content: `(${Buffer.byteLength(d.stdout)} bytes of describe)` }] } });
      }
      for (const [name, path] of Object.entries(step.keep ?? {})) {
        const v = pick(answer, path);
        if (v === undefined) throw new Error(`scripted step ${k} (${step.run.slice(0, 60)}) kept no ${name}: ${String(r.stdout).slice(0, 300)}`);
        kept[name] = v;
      }
    }
  } finally {
    // a step that kept nothing still leaves the transcript up to it, so the run says what was refused
    say({ type: 'result', result: 'scripted', num_turns: k, usage: { input_tokens: 0, output_tokens: 0 } });
    writeFileSync(manifest.transcript, lines.join('\n') + '\n');
  }
  writeFileSync(manifest.complete, 'done\n');
  return kept;
}

/** The world's seeded Soul, in a home of its own under the run (`dir/soul/.souls`): its token is the seed's, its hash
 *  added to the gateway's tokens file (the directory wrote it whole at pairing). `cli(...words)`: its last answer. */
export async function soulSeat(dir, w) {
  const tokens = readFileSync(join(w.dir, 'tokens'), 'utf8').split('\n').filter((l) => l.startsWith('soul-'));
  appendFileSync(join(dir, 'tokens'), tokens.join('\n') + '\n');
  const token = readFileSync(join(w.dir, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const soul = `s_${token.split('.')[0].slice('soul-'.length)}`, home = join(dir, 'soul', '.souls');
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: w.gateway } }, souls: { [soul]: { name: 'Tester', world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  const cli = (...words) => lastJson(spawnSync(process.execPath, [CLI, ...words], { env: { PATH: process.env.PATH, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8', maxBuffer: 64 << 20 }).stdout);
  for (let k = 0; k < 60; k++) {
    const look = cli('look');
    if (look?.ok && !look.not_in_world && look.room) return { soul, home, cli };
    await sleep(500);
  }
  throw new Error('the seeded Soul did not arrive within 30 s');
}

/** Whether the seeded Soul can use what was built: `use.act` on the first added thing whose kind matches `use.find`
 *  (or, with `use.defined`, whose kind the run defined), through the Soul client, waited for. */
export function useOf(use, added, cli) {
  const kind = (n) => n.kind.split('@')[0];
  const fits = use.defined ? (n) => !/^(eden|souls|core):/.test(kind(n)) && kind(n) !== 'props:kind'
    : (n) => new RegExp(`:(?:${use.find})$`).test(kind(n));
  const thing = added.find((n) => fits(n) && !/^souls:kind/.test(kind(n)));
  if (!thing) return { act: use.act, ok: false, code: 'nothing-built-to-use' };
  const a = cli('act', `${use.act}:${thing.id}`, '--wait');
  const ok = a?.ok === true && a.phase !== 'refused';
  // the world's first answer to the Soul's intent, from its sending: an intent's way to the clock and back, no edit check
  const first = a?.receipt?.answers?.[0]?.at, firstAnswerMs = first && a.receipt.sentAt ? Date.parse(first) - Date.parse(a.receipt.sentAt) : null;
  return { act: use.act, kind: kind(thing), ok, ...(ok ? { phase: a.phase ?? null } : { code: a?.code ?? a?.reason ?? 'no-answer' }), firstAnswerMs };
}

/** The world's `health.json` now (written every two seconds). */
const health = (w) => { try { return JSON.parse(readFileSync(join(w.dir, 'health.json'), 'utf8')); } catch { return null; } };

/** Three one-operation edits of the harness's own on the run's world (place, move, remove a cup on open ground), each
 *  split into check, commit and answer from the world's `health.json` and the god's trace. */
export async function split(run, ground) {
  const out = [];
  const one = async (words) => {
    const was = health(run.w)?.edit_check?.checked ?? 0;
    const a = await god(run.f.home, ...words);
    let h = null;
    for (let k = 0; k < 30; k++) { h = health(run.w); if ((h?.edit_check?.checked ?? 0) > was) break; await sleep(250); }
    const row = (await god(run.f.home, 'trace', '1'))?.rows?.[0] ?? {};
    const stages = h?.edit_check?.last_us ?? {};
    const checkMs = Object.values(stages).reduce((n, v) => n + v, 0) / 1000;
    // the clock's commit phase: its longest so far, so at most what this edit's commit took
    const commitMs = (h?.phases?.commit?.max_us ?? 0) / 1000;
    out.push({ edit: words[0], ok: a?.ok === true, ms: row.ms ?? null, checkMs: round(checkMs), checkStagesMs: Object.fromEntries(Object.entries(stages).map(([s, v]) => [s, round(v / 1000)])),
      commitMs: round(commitMs), answerMs: row.ms == null ? null : round(row.ms - checkMs - commitMs), tickMs: (h?.budget_us ?? 0) / 1000 });
    return a;
  };
  const [x, z] = (await god(run.f.home, 'free', '2x2', '--near', '30,30'))?.at ?? [30, 30];
  const placed = await one(['place', 'eden:cup', '--in', ground, '--at', `${x},0,${z}`]);
  const id = placed?.names?.['1'];
  if (id) { await one(['move', id, '--at', `${x + 0.5},0,${z}`]); await one(['remove', id]); }
  return out;
}
const round = (v) => Math.round(v * 10) / 10;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[(s.length - 1) >> 1] : null; };

/** One table row from a run's record. */
export function rowOf(r) {
  const codes = Object.entries(r.refusedBy ?? {}).map(([c, n]) => `${c} ${n}`).join(', ');
  const ms = r.editMs ?? [];
  return {
    brief: r.brief, repeat: r.repeat, calls: r.calls, turns: r.turns, wallS: r.wallS, tokensIn: r.tokens?.input ?? '-', tokensOut: r.tokens?.output ?? '-',
    instructionBytes: r.instructionBytes, editsSent: r.editsSent, opsPerEdit: r.opsPerEdit,
    editMs: ms.length ? `${median(ms)}, ${Math.max(...ms)}` : '-', refusals: codes || 'none',
    use: r.use ? (r.use.ok ? `yes (${r.use.act})` : `no (${r.use.act}: ${r.use.code})`) : '-',
  };
}

/** The Markdown table of `rows` (records), and the split of the one-operation edits beneath it. */
export function table(records, splits = []) {
  const head = `| ${COLUMNS.map(([, h]) => h).join(' | ')} |\n| ${COLUMNS.map(() => '---').join(' | ')} |\n`;
  const body = records.map((r) => { const row = rowOf(r); return `| ${COLUMNS.map(([k]) => row[k] ?? '-').join(' | ')} |\n`; }).join('');
  if (!splits.length) return head + body;
  const s = '\n| brief | run | one-operation edit | ms (send to answer) | check ms | check by stage (ms) | commit ms (at most) | answer ms (the rest) |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n'
    + splits.map((x) => `| ${x.brief ?? '-'} | ${x.repeat ?? '-'} | ${x.edit} | ${x.ms ?? '-'} | ${x.checkMs} | ${Object.entries(x.checkStagesMs).map(([k, v]) => `${k} ${v}`).join(', ')} | ${x.commitMs} | ${x.answerMs ?? '-'} |\n`).join('');
  return head + body + s;
}

/** One brief, one repeat: its world, its agent (or the scripted driver), what it built and what that cost. */
async function runOne(brief, repeat, { out, facts, soulMjs, driver, model, maxTurns }) {
  const dir = join(out, `${brief.id}-${repeat}`);
  const run = await setUp(dir, facts, soulMjs);
  let seat = null;
  try {
    for (const f of brief.files ?? []) if (f === 'seat.glb') writeFileSync(join(run.f.souls, f), seatGlb());
    seat = await soulSeat(dir, run.w);
    const text = task(brief.task), from = new Date();
    const started = performance.now();
    let transcript;
    if (driver === 'live') transcript = await agent(run.f.at, { model, maxTurns, text });
    else {
      const pending = externalAgent(run.f.at, dir, `${brief.id}-${repeat}`, { text });
      if (driver === 'scripted') {
        const manifest = JSON.parse(readFileSync(join(dir, 'ready.json'), 'utf8'));
        await scripted(manifest, [...SCRIPTED.open, ...SCRIPTED[brief.id]]).catch((e) => { writeFileSync(join(dir, 'complete'), 'failed\n'); throw e; });
      }
      transcript = await pending;
    }
    const wallS = round((performance.now() - started) / 1000);
    writeFileSync(join(dir, 'transcript.jsonl'), transcript);
    const m = measure(transcript);
    const after = await built(run.f.home, run.before.ids);
    const rows = ((await god(run.f.home, 'trace', '200'))?.rows ?? []).filter((r) => r.at >= from.toISOString()).reverse();
    const sent = rows.filter((r) => r.sequence !== undefined && !r.local);
    const edits = transcriptEdits(transcript);
    const refusedBy = {};
    for (const r of rows) if (!r.ok) refusedBy[r.code] = (refusedBy[r.code] ?? 0) + 1;
    const use = useOf(brief.use, after.added, seat.cli);
    const ground = run.before.text && JSON.parse(run.before.text.trim().split('\n').at(-1)).nodes.find((n) => n.kind.startsWith('eden:ground'))?.id;
    const splitRows = ground ? await split(run, ground) : [];
    const record = { brief: brief.id, repeat, driver: driver === 'live' ? model : driver, calls: m.calls, turns: m.turns, wallS,
      tokens: driver === 'live' ? { input: m.tokens.input + m.tokens.cacheRead + m.tokens.cacheWrite, output: m.tokens.output } : null,
      instructionBytes: m.instructionBytes, editsSent: sent.length, opsPerEdit: edits.length ? round(edits.reduce((n, x) => n + x, 0) / edits.length) : null,
      editMs: sent.map((r) => r.ms).filter((x) => x != null), refusedBy, use, added: after.added.length, split: splitRows };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(record, null, 2) + '\n');
    console.log(JSON.stringify({ brief: brief.id, repeat, ...rowOf(record) }));
    return record;
  } finally {
    seat?.cli('quit');
    await tearDown(dir, run);
  }
}

/** The operations of each edit command the agent ran, in order (`opsOf`). */
function transcriptEdits(transcript) {
  return transcript.split('\n').map(lastJson).filter((l) => l?.type === 'assistant')
    .flatMap((l) => l.message?.content ?? []).filter((c) => c.type === 'tool_use')
    .map((c) => c.input?.command ?? '').filter((c) => /soul\.mjs god (place|move|set|remove|batch|clone|about|label|name-place|reshape|recolor|furnish|scene place|adopt)\b/.test(c))
    .map(opsOf);
}

// ---- souls#6469: four helpers build a street ----

/** The god's words beside the brief in the helpers' arm: how many helpers, and that each starts when its claim answers. */
export const HELPED = (n) => `You have ${n} helpers: give each of them one part with \`build claim <part> --area x0,z0,x1,z1 --helper\`; each starts as soon as its claim answers, and you build the rest yourself.`;

/** A helper's task: its seat, its claim and the claim's area (metres), in the one command shape (souls#6581). */
export const helperTask = (seat, claim, area, part = 'one furnished cottage of the street') => `You are a helper of the creator of a Souls world. Read creator.md in this folder: it is your only guide. Then build this: ${part}, inside your claim ${claim} (x0,z0,x1,z1 = ${area.join(',')} metres on the ground). Use only \`${COMMAND} <verb> ... --creator ${seat}\`. When you are done, say what you built, with each id, and anything you could not build and why.`;

/** souls#6469: the helpers' seats as the god's home gains them (`helpers.json`, souls#6581), each started once, in the
 *  order they appear: `start(seat, claim, k)` gives its session's promise. `stop()` looks once more, ends the watch and
 *  waits for every started session; `seats()` lists them. */
export function watchHelpers(home, start, { every = 200 } = {}) {
  const seen = new Map();
  const look = () => {
    let helpers = {};
    try { helpers = JSON.parse(readFileSync(join(home, 'helpers.json'), 'utf8')) ?? {}; } catch { /* none yet */ }
    const fresh = Object.entries(helpers).filter(([seat]) => !seen.has(seat)).sort(([, a], [, b]) => String(a.expires_at).localeCompare(String(b.expires_at)));
    for (const [seat, h] of fresh) { const k = seen.size; seen.set(seat, Promise.resolve().then(() => start(seat, h.claim, k))); }
  };
  const timer = setInterval(look, every);
  look();
  return { seats: () => [...seen.keys()], stop: async () => { look(); clearInterval(timer); return Promise.all(seen.values()); } };
}

/** Whether `at` ([x, y, z] metres) is inside `area` ([x0, z0, x1, z1] metres), its far edges outside, as the world's
 *  claim holds a point (`replica::edit::claims`). */
export const holds = (area, at) => at[0] >= area[0] && at[0] < area[2] && at[2] >= area[1] && at[2] < area[3];

/** The street's parts: the cottages built, how many have a seat inside (furnished), and for the helpers' arm whether
 *  each helper's claim holds exactly one of them (the four parts meet without overlap). `added`: describe's nodes. */
export function partsOf(added, claims, seat = /:(chair|armchair|sofa|bench)$/) {
  const kind = (n) => n.kind.split('@')[0], parent = new Map(added.map((n) => [n.id, n.parent]));
  const cottages = added.filter((n) => /:cottage$/.test(kind(n)) && Array.isArray(n.at));
  const under = (n, id) => { for (let at = parent.get(n.id); at; at = parent.get(at)) if (at === id) return true; return false; };
  const furnished = cottages.filter((c) => added.some((n) => seat.test(kind(n)) && under(n, c.id))).length;
  const perClaim = claims.map((c) => ({ claim: c.id, cottages: cottages.filter((n) => holds(c.area, n.at)).length }));
  return { cottages: cottages.length, furnished, perClaim, met: cottages.length === 4 && perClaim.every((c) => c.cottages === 1) };
}

/** The added nodes with their spots (`describe`'s nodes, metres): `built` keeps ids and kinds only. */
export function placedOf(after) {
  const ids = new Set(after.added.map((n) => n.id));
  let nodes = [];
  try { nodes = JSON.parse(after.text.trim().split('\n').at(-1)).nodes ?? []; } catch { /* none */ }
  return nodes.filter((n) => ids.has(n.id));
}

/** Counts of refusals by code over trace rows. */
const countCodes = (rows) => rows.filter((r) => !r.ok).reduce((o, r) => ({ ...o, [r.code]: (o[r.code] ?? 0) + 1 }), {});

/** One repeat of the street (souls#6469) in one arm: `alone`, one agent builds all four cottages; `helpers`, a god and
 *  its helpers, each helper a separate session started when the god's `build claim ... --helper` answers, from the
 *  same Souls folder, its commands ending `--creator <its seat>`. Wall time runs from the god's start to the last
 *  session's end. */
async function runStreet(brief, repeat, arm, { out, facts, soulMjs, driver, model, maxTurns }) {
  const dir = join(out, `${brief.id}-${arm}-${repeat}`);
  const run = await setUp(dir, facts, soulMjs);
  const helped = arm === 'helpers', sessions = [], godKept = {};
  let seat = null, watch = null, godFailed = null;
  try {
    seat = await soulSeat(dir, run.w);
    const text = task(helped ? `${brief.task} ${HELPED(brief.helpers)}` : brief.task), from = new Date();
    const started = performance.now();
    const helperSession = async (helperSeat, claim, k) => {
      const hdir = join(dir, `helper-${k + 1}`), t0 = performance.now();
      mkdirSync(hdir, { recursive: true });
      let transcript = '', failed = null;
      try {
        if (driver === 'live') {
          const area = ((await god(run.f.home, 'build', 'claims'))?.claims ?? []).find((c) => c.id === claim)?.area ?? [];
          transcript = await agent(run.f.at, { model, maxTurns, text: helperTask(helperSeat, claim, area) });
        } else {
          const manifest = { folder: join(run.f.at, 'souls'), command: COMMAND, environment: agentEnv(run.f.at), transcript: join(hdir, 'transcript.jsonl'), complete: join(hdir, 'complete') };
          await scripted(manifest, SCRIPTED[`${brief.id}-helpers`][k] ?? [], { kept: { ...godKept }, suffix: ` --creator ${helperSeat}` });
        }
      } catch (e) { failed = String(e.message).slice(0, 300); }
      // a helper that stopped short is measured as far as it got, never the end of the run
      if (driver !== 'live') try { transcript = readFileSync(join(hdir, 'transcript.jsonl'), 'utf8'); } catch { /* none */ }
      else writeFileSync(join(hdir, 'transcript.jsonl'), transcript);
      sessions.push({ who: `helper-${k + 1}`, seat: helperSeat, claim, transcript, failed, startS: round((t0 - started) / 1000), wallS: round((performance.now() - t0) / 1000) });
    };
    if (helped) watch = watchHelpers(run.f.home, helperSession);
    let transcript;
    if (driver === 'live') transcript = await agent(run.f.at, { model, maxTurns, text });
    else {
      const pending = externalAgent(run.f.at, dir, `${brief.id}-${arm}-${repeat}`, { text });
      if (driver === 'scripted') {
        const manifest = JSON.parse(readFileSync(join(dir, 'ready.json'), 'utf8'));
        const steps = [...SCRIPTED.open, ...SCRIPTED[helped ? `${brief.id}-god` : brief.id]];
        await scripted(manifest, steps, { kept: godKept }).catch((e) => { godFailed = String(e.message).slice(0, 300); writeFileSync(join(dir, 'complete'), 'failed\n'); });
      }
      transcript = await pending;
    }
    const godS = round((performance.now() - started) / 1000);
    if (watch) await watch.stop();
    const wallS = round((performance.now() - started) / 1000);
    writeFileSync(join(dir, 'transcript.jsonl'), transcript);
    const all = [{ who: 'god', transcript, failed: godFailed }, ...sessions].map((s) => ({ ...s, m: measure(s.transcript) }));
    const after = await built(run.f.home, run.before.ids);
    const traceOf = async (s) => ((await god(run.f.home, 'trace', '200', ...(s.seat ? ['--creator', s.seat] : [])))?.rows ?? []).filter((r) => r.at >= from.toISOString()).reverse();
    for (const s of all) s.rows = await traceOf(s);
    const rows = all.flatMap((s) => s.rows), sent = rows.filter((r) => r.sequence !== undefined && !r.local);
    const claims = ((await god(run.f.home, 'build', 'claims'))?.claims ?? []).filter((c) => sessions.some((s) => s.claim === c.id));
    const sum = (f) => all.reduce((n, s) => n + (f(s.m) ?? 0), 0);
    const edits = all.flatMap((s) => transcriptEdits(s.transcript));
    const use = useOf(brief.use, after.added, seat.cli);
    const record = { brief: brief.id, arm, repeat, driver: driver === 'live' ? model : driver, calls: sum((m) => m.calls), turns: sum((m) => m.turns), wallS, godS,
      tokens: driver === 'live' ? { input: sum((m) => m.tokens.input + m.tokens.cacheRead + m.tokens.cacheWrite), output: sum((m) => m.tokens.output) } : null,
      instructionBytes: sum((m) => m.instructionBytes), editsSent: sent.length, opsPerEdit: edits.length ? round(edits.reduce((n, x) => n + x, 0) / edits.length) : null,
      editMs: sent.map((r) => r.ms).filter((x) => x != null), refusedBy: countCodes(rows), use, added: after.added.length,
      sessions: all.map((s) => ({ who: s.who, claim: s.claim ?? null, startS: s.startS ?? 0, wallS: s.wallS ?? godS, calls: s.m.calls, ...(s.failed ? { failed: s.failed } : {}), editsSent: s.rows.filter((r) => r.sequence !== undefined && !r.local).length, refusedBy: countCodes(s.rows) })),
      parts: partsOf(placedOf(after), claims), split: [] };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(record, null, 2) + '\n');
    console.log(JSON.stringify({ brief: brief.id, arm, repeat, ...streetRowOf(record) }));
    return record;
  } finally {
    if (watch) await watch.stop().catch(() => {});
    // every helper's daemon stops with the run, not only the god's
    for (const s of sessions) await god(run.f.home, 'stop', '--creator', s.seat);
    seat?.cli('quit');
    await tearDown(dir, run);
  }
}

/** The street table's columns (souls#6469): both arms side by side. */
export const STREET_COLUMNS = [
  ['arm', 'arm'], ['repeat', 'run'], ['wallS', 'wall s'], ['calls', 'agent calls'], ['tokensIn', 'tokens in'], ['tokensOut', 'tokens out'],
  ['editsSent', 'edits sent'], ['editMs', 'world ms per edit (median, max)'], ['refusals', 'refusals by code'], ['outside', 'helpers\' edits refused outside their claim'],
  ['parts', 'cottages: built, furnished, one a claim'], ['use', 'seeded Soul can use it'],
];
const OUTSIDE = /^edit\.(outside-claim|claimed|claim-unknown)$/;

/** One street table row from a record. */
export function streetRowOf(r) {
  const base = rowOf(r);
  const helpers = r.sessions.filter((s) => s.who !== 'god');
  const outside = helpers.map((s) => `${s.who} ${Object.entries(s.refusedBy).filter(([c]) => OUTSIDE.test(c)).map(([c, n]) => `${c} ${n}`).join(', ') || 'none'}`).join('; ');
  return { arm: r.arm, repeat: r.repeat, wallS: r.wallS, calls: r.calls, tokensIn: base.tokensIn, tokensOut: base.tokensOut, editsSent: r.editsSent, editMs: base.editMs,
    refusals: base.refusals, outside: helpers.length ? outside : '-',
    parts: `${r.parts.cottages} built, ${r.parts.furnished ?? '-'} furnished${r.arm === 'helpers' ? `, ${r.parts.met ? 'each in its own claim' : `per claim ${r.parts.perClaim.map((c) => c.cottages).join('/')}`}` : ''}`,
    use: base.use };
}

/** The street's table, each session's start and wall time beneath, and the speed-up: the alone arm's mean wall time over
 *  the helpers arm's (with both token totals when the builders were live). */
export function streetTable(records) {
  const head = `| ${STREET_COLUMNS.map(([, h]) => h).join(' | ')} |\n| ${STREET_COLUMNS.map(() => '---').join(' | ')} |\n`;
  const body = records.map((r) => { const row = streetRowOf(r); return `| ${STREET_COLUMNS.map(([k]) => row[k] ?? '-').join(' | ')} |\n`; }).join('');
  const sessions = '\n| arm | run | session | started at s | wall s | calls | edits sent | refusals by code |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n'
    + records.flatMap((r) => r.sessions.map((s) => `| ${r.arm} | ${r.repeat} | ${s.who} | ${s.startS} | ${s.wallS} | ${s.calls} | ${s.editsSent} | ${Object.entries(s.refusedBy).map(([c, n]) => `${c} ${n}`).join(', ') || 'none'} |\n`)).join('');
  const mean = (arm, f) => { const xs = records.filter((r) => r.arm === arm).map(f).filter((x) => x != null); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; };
  const alone = mean('alone', (r) => r.wallS), helpers = mean('helpers', (r) => r.wallS);
  const tok = (arm) => mean(arm, (r) => (r.tokens ? r.tokens.input + r.tokens.output : null));
  const speed = alone && helpers ? `\nSpeed-up: ${round(alone / helpers)}x (mean wall ${round(alone)} s alone, ${round(helpers)} s with helpers; tokens ${tok('alone') == null ? 'not measured (no model)' : `${Math.round(tok('alone'))} alone, ${Math.round(tok('helpers'))} with helpers`}).\n` : '';
  return head + body + sessions + speed;
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (n, d) => { const k = args.indexOf(n); return k >= 0 ? args[k + 1] : d; };
  const driver = args.includes('--scripted') ? 'scripted' : args.includes('--external-driver') ? 'external' : 'live';
  if (driver === 'live' && !process.env.SEAT_CONFIG_DIR) { console.error('set SEAT_CONFIG_DIR to a signed-in Claude config directory (the live builder runs only on the owner\'s word), or run --scripted'); process.exit(2); }
  const facts = resolve(opt('--facts', '.local/import-eden/eden-2026.facts.json'));
  const out = resolve(opt('--out', '.local/creator-eval/battery'));
  const repeats = Number(opt('--repeats', 2)), model = opt('--model', 'sonnet'), maxTurns = Number(opt('--max-turns', 40));
  const only = opt('--briefs')?.split(',');
  // the five standard builds by default; a helpers' brief (souls#6469) runs when named
  const briefs = BRIEFS.filter((b) => (only ? only.includes(b.id) : !b.helpers));
  if (!existsSync(facts)) { console.error(`${facts}: no facts file (node v2/tools/import-eden/export/export.ts in soulsimulation/soulsimulation)`); process.exit(2); }
  mkdirSync(out, { recursive: true });
  const soulMjs = await client(join(out, 'client'));
  const records = [], streets = [];
  for (const brief of briefs) {
    for (let n = 1; n <= repeats; n++) {
      const o = { out, facts, soulMjs, driver, model, maxTurns };
      if (!brief.helpers) records.push(await runOne(brief, n, o));
      // souls#6469: both arms each repeat, one after the other, on worlds of their own
      else for (const arm of ['alone', 'helpers']) streets.push(await runStreet(brief, n, arm, o));
    }
  }
  if (streets.length) {
    writeFileSync(join(out, 'street.json'), JSON.stringify({ street: 1, issue: 'soulsimulation/soulsimulation#6469', when: new Date().toISOString(), driver: driver === 'live' ? model : driver, maxTurns, repeats, runs: streets }, null, 2) + '\n');
    writeFileSync(join(out, 'street.md'), `# Four helpers build a street (${driver === 'live' ? model : driver}, ${new Date().toISOString().slice(0, 10)})\n\n${streetTable(streets)}`);
    console.log(JSON.stringify({ runs: streets.length, out: 'street.json, street.md' }));
  }
  if (!records.length) process.exit(0);
  const splits = records.flatMap((r) => r.split.map((s) => ({ brief: r.brief, repeat: r.repeat, ...s })));
  const battery = { battery: 1, issue: 'soulsimulation/soulsimulation#6462', when: new Date().toISOString(), driver: driver === 'live' ? model : driver, maxTurns, repeats, briefs: briefs.map((b) => ({ id: b.id, task: b.task })), runs: records, columns: COLUMNS.map(([k, h]) => ({ key: k, heading: h })) };
  writeFileSync(join(out, 'battery.json'), JSON.stringify(battery, null, 2) + '\n');
  writeFileSync(join(out, 'battery.md'), `# God speed battery (${battery.driver}, ${battery.when.slice(0, 10)})\n\n${table(records, splits)}`);
  console.log(JSON.stringify({ runs: records.length, out: 'battery.json, battery.md' }));
}
