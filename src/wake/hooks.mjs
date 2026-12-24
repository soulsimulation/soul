// souls#7210: `hook start | prompt | stop`, what the Souls plugin (`plugin/souls/`) runs at three moments of a chat, in
// Claude Code and (souls#7211) in Codex, which hands and reads the same JSON. The app hands each a JSON line on stdin (`transcript_path` among it) and shows the agent what it prints.
//
//   start    a chat begins: the `pending` read of each Soul that has something waiting, and any update notice, as context
//   prompt   the owner sends a prompt: their unserved words and the lines kept for a listener since the last turn, at
//            most PROMPT_MOST bytes; nothing when none
//   stop     the turn would end: while an owner's message is unserved and listening is yes, the turn goes on, the
//            message its reason; at most STOPS_MOST times for one message (counted in the Soul's folder), then let go
//
// Every answer comes from a request a Soul's background process already answers, sent only to one already running:
// a hook never starts a client. The unserved words are the daemon's own `owner` field (souls#7174), never read twice
// here. A hook prints nothing and exits 0 when no Soul is paired, the client is missing, listening is no, or (stop)
// automation is paused: the plugin is the person's in every chat, and the chats that are not about Souls hear nothing.
// The session file the app names is kept for the dashboard's agent trace (`agent-session.json`, agent-trace.mjs).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { request } from '../daemon/client.mjs';
import { listeningOf } from '../daemon/stream-lines.mjs';
import { shownWhole } from '../cli/fit.mjs';
import { LISTENING_OFFER } from '../cli/help-text.mjs';
import { harnessOf } from '../help/harness.mjs';
import { findHome, runtimeOf, soulsWithTokens } from '../home/home.mjs';
import { listSouls } from '../home/commands.mjs';
import { soulDirOf } from '../memory/memory.mjs';
import { claimNotice } from '../upgrade/auto.mjs';
import { readAutomation } from './turns.mjs';
import { keepAddressed } from '../home/acting.mjs';
import { offerOnce } from '../home/first-day.mjs';

export const HOOK_EVENTS = ['start', 'prompt', 'stop'];
/** The prompt's context at most (bytes); the chat start's (characters: the app cuts a hook's text at 10,000). */
export const PROMPT_MOST = 1500, START_MOST = 9000;
/** How many times one owner's message keeps a turn from ending. */
export const STOPS_MOST = 2;
/** A Soul's count of the turns its messages kept going, and the home's record of the chat's session file. */
export const STOPS_FILE = 'hook-stops.json', SESSION_FILE = 'agent-session.json';
/** The hooks' whole time (ms), well under the app's wait for each (plugin.mjs HOOKS: 15 s, 10 s, 10 s). A request that
 *  takes what it hands (`pending` listing, `turn`) is sent only with TAKE_MS left, so its answer is never cut off. */
export const BUDGET_MS = { start: 11_000, prompt: 6000, stop: 6000 };
const ASK_MS = 4000, TAKE_MS = 2500, STOPS_KEPT = 50;

const bytes = (s) => Buffer.byteLength(s);
const line = (v) => JSON.stringify(v);
/** A field that says something: not empty, nor an object of empty lists (a `changed` with no names). */
const says = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? Object.values(v).some(says) : v !== undefined && v !== null && v !== '');
const quiet = async (p) => { try { return await p; } catch { return null; } };

/** A request to a Soul's running client only: null when none runs (a hook never starts one). */
export const residentAsk = (home) => (soul, req, ms = ASK_MS) => quiet(request(runtimeOf(home, soul).socket, req, ms));

/** The lines of `rows` that fit in `most` bytes, joined; the rest counted in one last line. */
export function fit(head, rows, most, rest = '`pending`') {
  let text = head;
  for (let k = 0; k < rows.length; k++) {
    const more = rows.length - k - 1, next = `${text}\n${rows[k]}`, tail = more ? `\n(${more} more: ${rest})` : '';
    if (bytes(next + tail) > most) return `${text}\n(${rows.length - k} more: ${rest})`;
    text = next;
  }
  return text;
}

/** The unserved owner's messages in a daemon's answer (its `owner` field), each `{id, text, at}`. */
const unserved = (a) => (Array.isArray(a?.owner?.messages) ? a.owner.messages : []);

/**
 * What one event gives the chat: `{context}`, `{block}` (stop's reason) or null for nothing. `souls`: `{id, name,
 * listening}` of the paired Souls that are not no; `ask(soul, req)` the running client's answer or null.
 */
export async function hookAnswer(event, { souls, ask: asked, paused = false, notice = null, stops = null, client = 'node ~/.souls/soul.mjs', now = Date.now, budgetMs = BUDGET_MS[event] ?? 6000, offered = (extra) => extra }) {
  // One deadline for the whole hook: a read is sent only while time is left, and a taking one only with TAKE_MS left.
  const end = now() + budgetMs, left = () => end - now();
  const ask = (soul, req, takes = false) => (left() < (takes ? TAKE_MS : 200) ? null : asked(soul, req, takes ? left() : Math.min(ASK_MS, left())));
  // soulsimulation#9773: the lines are cut to the app's limit here, so each client is told which it showed whole; the others wait
  // on. `rows`: `[soul, the client's answer, what of it a line of the text is, that line]`.
  const tellShown = async (rows, text) => {
    const lines = new Set(text.split('\n'));
    for (const id of new Set(rows.map(([soul]) => soul))) {
      const whole = rows.filter(([soul, , , row]) => soul === id && lines.has(row)).flatMap(([, given, part]) => shownWhole(given, part));
      await ask(id, { op: 'told', whole });
    }
    return { context: text };
  };
  if (event === 'start') {
    const rows = [], from = [];
    for (const s of souls) {
      const check = await ask(s.id, { op: 'pending', within: 1000 }); // a check: it takes nothing
      if (!check?.connected || (!check.due && !(check.mail > 0) && !check.over)) continue;
      const a = await ask(s.id, { op: 'pending', list: true, within: 1000, tell: true }, true);
      if (!a || a.ok === false) continue;
      // soulsimulation/soulsimulation#8101: `offered` gives the offer only once the owner has spoken, once per home
      rows.push({ soul: s.name ?? s.id, ...a, ...(s.listening === null ? offered({ listening: null, offer: LISTENING_OFFER }) : {}) });
      from.push([s.id, a]);
    }
    if (!rows.length && !notice) return null;
    const head = `Souls, as this chat starts (the Souls plugin ran \`${client} pending\` for you): what waits for your owner's Souls. Serve an open message before anything else.`;
    const all = [...(notice ? [line(notice)] : []), ...rows.map(line)];
    const text = [head, ...all].join('\n');
    const told = (text, rowOf) => tellShown(from.map(([id, a], k) => [id, a, a, rowOf(rows[k])]), text);
    if (text.length <= START_MOST) return told(text, line);
    // A large read gives up its brief first (`look` shows it), then whole Souls' reads (their open messages stay open).
    const short = ({ brief: _b, ...r }) => line({ ...r, brief: 'cut: `look` shows it' });
    return told(fit(head, [...(notice ? [line(notice)] : []), ...rows.map(short)], START_MOST, 'Souls\' reads cut; their open messages are in `pending`'), short);
  }
  if (event === 'prompt') {
    const rows = [], from = [];
    let mails = 0, over = 0; // rows of messages to serve, and rows that tell of messages let go (soulsimulation/soulsimulation#10469)
    for (const s of souls) {
      const st = await ask(s.id, { op: 'status', cast: true }); // `cast`: a read, no arrival
      if (!st || st.ok === false) continue;
      const waits = (st.waiting?.items ?? 0) + (st.waiting?.wakes ?? 0);
      let words = unserved(st), lines = [], t = null;
      // the lines kept for a listener and the wakes let through, handed and taken (as any command of the turn takes);
      // only from a client signed in, so `turn` answers at once and never takes what the chat does not get
      if (waits && st.connected === true) t = await ask(s.id, { op: 'turn', tell: true }, true);
      if (t && t.ok !== false) {
        words = unserved(t).length ? unserved(t) : words;
        const isOver = (l) => l.kind === 'mail-over', gone = (t.items ?? []).filter(isOver); // the owner's words before the others'
        over += gone.length;
        lines = [...gone, ...(t.items ?? []).filter((l) => !isOver(l)), ...(t.wakes ?? [])];
        from.push(...(t.items ?? []).map((l) => [s.id, t, { items: [l] }, line({ soul: s.name ?? s.id, ...l })]));
        if (Array.isArray(t.brief?.heard) && t.brief.heard.length) lines.push({ heard: t.brief.heard });
        if (t.inbox?.kept) lines.push({ inbox: t.inbox }); // how many kept words wait, and the read that has them
      }
      const name = s.name ?? s.id;
      mails += words.length;
      rows.push(...words.map((m) => line({ soul: name, kind: 'mail', id: m.id, text: m.text, at: m.at })));
      rows.push(...lines.map((l) => line({ soul: name, ...l })));
      // what each read handed once (a reflex fired, a schedule missed, a restart recovered): said here, not lost
      for (const a of [st, t]) for (const k of ['missed', 'changed', 'recovered']) if (says(a?.[k])) rows.push(line({ soul: name, [k]: a[k] }));
    }
    if (!rows.length) return null;
    const head = !mails && over ? `Souls: your owner wrote while no chat ran. Those messages are over: nothing to serve or carry out, only to tell your owner of${rows.length > over ? '. Other lines came for their Souls too' : ''}.`
      : `Souls: your owner's words wait unserved, and lines came for their Souls since your last turn. Serve each message first: an act with --for its id, or \`${client} ack <id> "<reply>" --close done\`.`;
    return tellShown(from, fit(head, rows, PROMPT_MOST));
  }
  if (event === 'stop') {
    if (paused) return null;
    const open = [];
    for (const s of souls.filter((x) => x.listening === 'yes')) {
      const check = await ask(s.id, { op: 'pending', within: 1000 });
      if (!(check?.mail > 0)) continue;
      // souls#7257: `keep`: it takes nothing handed once (a reflex fired, a schedule missed), as this turn may end;
      // the next command, the next prompt or the listener has it
      const st = await ask(s.id, { op: 'status', cast: true, keep: true });
      for (const m of unserved(st)) open.push({ soul: s, m, try: st.owner?.try ?? null });
    }
    const kept = open.filter(({ soul, m }) => (stops?.count(soul.id, m.id) ?? 0) < STOPS_MOST);
    if (!kept.length) return null;
    for (const { soul, m } of kept) stops?.add(soul.id, m.id);
    const said = kept.map(({ soul, m }) => `${soul.name ?? soul.id}: "${String(m.text).slice(0, 300)}" (message ${m.id})`).join('; ');
    const how = kept[0].try ?? `serve it: an act with --for ${kept[0].m.id}, or ack ${kept[0].m.id} "<reply>" --close done|failed`;
    return { block: `Your owner's message is not served yet. ${said}. ${how}. Then end the turn.` };
  }
  return null;
}

/** The per-message count of turns kept going, in each Soul's folder; only the newest STOPS_KEPT are kept. */
export function stopCounts(home) {
  const file = (soul) => join(soulDirOf(home, soul), STOPS_FILE);
  const read = (soul) => { try { const v = JSON.parse(readFileSync(file(soul), 'utf8')); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  return {
    count: (soul, id) => Number(read(soul)[id]) || 0,
    add(soul, id) {
      const v = read(soul);
      v[id] = (Number(v[id]) || 0) + 1;
      const keep = Object.fromEntries(Object.entries(v).slice(-STOPS_KEPT));
      writeAtomic(file(soul), line(keep) + '\n');
    },
  };
}

function writeAtomic(file, text) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(`${file}.tmp`, text, { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

/** Codex's own chat files (`~/.codex/sessions/.../rollout-*.jsonl`): its hooks may not carry the app's environment. */
const CODEX_FILE = /(^|[\\/])\.codex[\\/]|(^|[\\/])rollout-[^\\/]*$/;
/** The app whose chat file this is: Codex's by its path, else the app the environment names. */
export const appOfSession = (file, app) => (CODEX_FILE.test(file) ? 'codex' : app);
/**
 * The chat's session file, as the app named it: kept for the dashboard's agent trace, which reads it only when shown.
 * The trace reads Claude Code's chat files only, so a Codex chat leaves the kept one as it was (souls#7211).
 */
export function keepSession(home, input, now = Date.now(), app = 'claude-code') {
  const file = input?.transcript_path;
  if (typeof file !== 'string' || !isAbsolute(file) || file.length > 2048) return;
  app = appOfSession(file, app);
  if (app === 'codex') return;
  try { writeAtomic(join(home, SESSION_FILE), line({ file, app, at: new Date(now).toISOString() }) + '\n'); } catch { /* the trace is not named: no harm */ }
}
/** The session file the last hook was handed, or null. */
export function keptSession(home) {
  try {
    const v = JSON.parse(readFileSync(join(home, SESSION_FILE), 'utf8'));
    return typeof v?.file === 'string' && isAbsolute(v.file) && appOfSession(v.file, v.app) !== 'codex' ? v.file : null;
  } catch { return null; }
}

/** `hook <event>`: the app's JSON on `stdin`, the answer printed in the app's own form. Always exits 0. */
export async function hookMain(event, { stdin = '', env = process.env, cwd = process.cwd(), home: given = null, write = (t) => process.stdout.write(t) } = {}) {
  if (!HOOK_EVENTS.includes(event)) return 0;
  let input = {};
  try { input = JSON.parse(stdin || '{}') ?? {}; } catch { /* not the app's: read as nothing */ }
  try {
    const home = given ?? findHome({ cwd, env, homedir: homedir(), adds: false });
    // soulsimulation/soulsimulation#8283: which Soul this line of the owner's is addressed to, whatever their listening
    if (event === 'prompt') quietSync(() => keepAddressed(home, input));
    const paired = new Set(soulsWithTokens(home));
    const souls = listSouls(home).filter((s) => paired.has(s.id))
      .map((s) => ({ id: s.id, name: s.name, listening: listeningOf(soulDirOf(home, s.id))?.answer ?? null }))
      .filter((s) => s.listening !== 'no');
    if (!souls.length) return 0;
    keepSession(home, input, Date.now(), harnessOf(env).page);
    const client = env.SOULS_COMMAND ?? 'node ~/.souls/soul.mjs';
    const notice = event === 'start' ? quietSync(() => claimNotice(home)) : null;
    const answer = await hookAnswer(event, { souls, ask: residentAsk(home), paused: readAutomation(home).paused, notice, stops: stopCounts(home), client,
      offered: (extra) => offerOnce(home, 'listening', extra) });
    if (answer?.context) write(line({ hookSpecificOutput: { hookEventName: event === 'start' ? 'SessionStart' : 'UserPromptSubmit', additionalContext: answer.context } }) + '\n');
    if (answer?.block) write(line({ decision: 'block', reason: answer.block }) + '\n');
  } catch { /* a hook never disturbs the chat: nothing said */ }
  return 0;
}
const quietSync = (f) => { try { return f(); } catch { return null; } };
