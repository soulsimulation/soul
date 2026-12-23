// soulsimulation/soulsimulation#8662: an awkward stretch of play as a private case, kept on this computer only. It is
// loaded only when asked (`report case …`, a dynamic import in ./report.mjs), so ordinary play never carries it.
//
//   report case exports
//     what each agent app can export of a session, and what a case lacks without it (EXPORTS, below).
//   report case draft (--from <time> --to <time> | --last <n>m) [--said <file in .souls/cases/>] [--title "<t>"]
//     reads this Soul's own trace (../stats/trace.mjs: command names, answer codes and times; no words) between the
//     two times, and, if named, a file in which the agent wrote what the player said (the client never reads an app's
//     transcript), one line per thing said, each the speaker's then a colon: `player: <words>`. Only `player:` lines
//     are kept: what a line is comes from its speaker, never from its wording, so another Soul's words, the agent's,
//     the world's and any unmarked line (a quote's second line) are left out and counted. The labels are the agent's:
//     the client keeps the lines the agent marked as the player's and checks nothing more, so the agent writes each
//     thing said as one line, its own line breaks made spaces (this change adds no helper that writes the file). The
//     words file is removed however the draft ends, made or refused; a case's or a draft's own file is refused as a
//     words file and left untouched. Only the masked player lines go on, in the draft. The draft
//     (.souls/cases/<draftId>.draft.json, 0600) holds the exact text that would be kept (`show`), each item with an id,
//     the player's words apart from what timing and receipts suggest, and the consent words naming this one session.
//     Private details (../feedback/tidy.mjs) are masked; Soul and world ids (`s_<hex>-<n>`) stay as written, as they
//     open nothing; trace records outside the session are left out. With no `--said`, it is receipts and timing only.
//     A draft can be kept for 15 minutes; one not kept is removed by `report case delete <draftId>` (the agent runs it
//     on the owner's no), or else by the next `report case` command after those 15 minutes. No process runs to sweep.
//   report case remove <draftId> <item id>...
//     takes items out; a finding that rests on a removed step goes with it. Prints the new text and a new keep code.
//   report case keep <draftId> <keep code>
//     keeps the draft as shown, once, as .souls/cases/<caseId>.json (0600): the text is built again from the draft's
//     items and must be the bytes shown, and the keep code is the start of its hash; never under an away turn, never a
//     stale draft. The client cannot know that a human said yes: the keep code comes back to the agent with the
//     draft, so it makes keeping a fresh, text-bound, single-use step that only the agent's own command takes, never
//     an away turn, and the agent runs it only on its owner's yes (as `report send`, ./report.mjs).
//   report case list | report case show <caseId> | report case delete <caseId | draftId>
//
// Nothing here touches the network: a case is never sent, posted or uploaded. It stays until the owner deletes it.
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { HARNESSES, harnessOf } from '../help/harness.mjs';
import { Refused, runtimeOf } from '../home/home.mjs';
import { openTrace } from '../stats/trace.mjs';
import { clientOf, homeSecrets } from './feedback.mjs';
import { foundWords, tidy } from './tidy.mjs';

export const DRAFT_MS = 15 * 60 * 1000;
/** One case is one stretch of play: at most this long, so one yes never covers a whole history. */
export const SESSION_MOST_MS = 3 * 60 * 60 * 1000;
export const SAID_MOST = 16 * 1024;
/** A command this slow, or an ask answered this late, is friction worth naming. */
export const SLOW_COMMAND_MS = 3000, SLOW_ANSWER_MS = 10_000;
export const USAGE = 'report case exports | report case draft (--from <time> --to <time> | --last <n>m) [--said <file in .souls/cases/>] [--title "<t>"] | report case remove <draftId> <id>... | report case keep <draftId> <keep code> | report case list | report case show <caseId> | report case delete <caseId | draftId>';
const fail = (code, detail) => { throw new Refused(code, detail); };
const flag = (args, name) => { const k = args.indexOf(name); return k < 0 ? undefined : args[k + 1]; };
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

/**
 * What each agent app (../help/harness.mjs, by page) can export of a session, as of 18 Dec 2026, and what a case lacks
 * when it cannot. `from` says how each row is known; none was run for this table. The client reads none of these: the
 * agent copies the player's own words into a `--said` file, and the rest of a case is the client's own trace.
 */
export const EXPORTS = Object.freeze({
  'claude-code': { exports: 'each session is a JSONL transcript in the app\'s own projects folder; `/export` writes the conversation as text to a file or the clipboard',
    lacks: 'nothing the case needs: the agent copies the player\'s lines into the `--said` file, as `player:` lines',
    from: 'its docs; the transcript\'s shape is the one `stats` and `dashboard --trace` read when the owner names the file (souls#7173)' },
  codex: { exports: 'each session is a JSONL "rollout" file under ~/.codex/sessions/<date>/; `codex resume` lists them',
    lacks: 'nothing the case needs; the client does not read the rollout\'s shape, so the agent copies the player\'s lines',
    from: 'its docs, and ../wake/hooks.mjs, which knows the file names' },
  cursor: { exports: 'chats are kept in the app\'s own database, not as files; a chat can be exported as Markdown from its menu',
    lacks: 'no file to point at: the player\'s words only if the agent or the owner copies them', from: 'its docs; not run' },
  gemini: { exports: '`/chat save <tag>` keeps a checkpoint; `/chat share <file>` writes the conversation as Markdown or JSON',
    lacks: 'nothing the case needs once shared to a file', from: 'its docs; not run' },
  openclaw: { exports: 'sessions are JSONL transcripts in its agents folder',
    lacks: 'no export command known: the agent copies the player\'s lines', from: 'its docs; not run' },
  hermes: { exports: 'not known: no export path was checked',
    lacks: 'the player\'s words only as the agent remembers them; receipts and timing are complete', from: 'not checked' },
  'chat-app': { exports: 'nothing on this computer; the app may copy a chat, or export a whole account\'s data',
    lacks: 'everything local: no client runs here, so there is no trace, no receipts and no timing; only the owner\'s own words, copied by hand', from: 'help harness chat-app: folder none' },
  other: { exports: 'not known', lacks: 'the player\'s words unless the agent copies them; receipts and timing are complete if the client ran here',
    from: 'the kit\'s recipes' },
});

/** The inventory as rows, this app first. */
export function exportsOf(env = process.env) {
  const here = harnessOf(env).page;
  return HARNESSES.map((h) => ({ app: h.name, ...(EXPORTS[h.page] ?? EXPORTS.other), ...(h.page === here ? { here: true } : {}) }))
    .sort((a, b) => (b.here ? 1 : 0) - (a.here ? 1 : 0));
}

/** A time the owner typed: ISO, or epoch milliseconds. */
function timeOf(word, name) {
  const t = /^\d{12,}$/.test(word ?? '') ? Number(word) : Date.parse(word ?? '');
  if (!Number.isFinite(t)) fail('case-usage', `${name} is a time, ISO (2026-12-18T14:00:00Z) or milliseconds`);
  return t;
}

/** The session's two ends from `--from/--to` or `--last <n>m`. */
export function sessionOf(args, now) {
  const last = flag(args, '--last');
  let from, to;
  if (last !== undefined) {
    const m = /^(\d{1,3})m$/.exec(last);
    if (!m) fail('case-usage', '--last <n>m, the last n minutes');
    to = now; from = now - Number(m[1]) * 60_000;
  } else {
    if (flag(args, '--from') === undefined || flag(args, '--to') === undefined) fail('case-usage', USAGE);
    from = timeOf(flag(args, '--from'), '--from'); to = timeOf(flag(args, '--to'), '--to');
  }
  if (!(to > from)) fail('case-usage', 'the session ends after it starts');
  if (to - from > SESSION_MOST_MS) fail('case-too-long', 'a case is one stretch of play, at most 3 hours; choose the part that felt wrong');
  return { from, to };
}

const casesDir = (home) => {
  const dir = join(home, 'cases');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { chmodSync(dir, 0o700); } catch { /* a system without modes */ }
  return dir;
};

/** A file of the client's own in .souls/cases/ (a kept case, a draft, one being written), never a words file. */
const OWN = /^(?:c_[0-9a-f]{8}\.json|d_[0-9a-f]{8}\.draft\.json)(?:\.next)?$|\.next$/i; // in any case: some file systems read `C_….JSON` as the same file

/**
 * The `--said` file and its text: a file in .souls/cases/ that is a words file. Refused, and left untouched, if it
 * resolves anywhere else, or if it is one of the client's own files, by its name or by what it holds (a JSON record
 * with a case's or a draft's id): a words file is lines of text, and reading one removes it.
 */
function saidFile(home, name) {
  const dir = casesDir(home), file = name.includes('/') || name.includes(sep) ? name : join(dir, name);
  let real; try { real = realpathSync(file); } catch { fail('case-said', 'no such file in .souls/cases/; write what the player said there first'); }
  if (!real.startsWith(realpathSync(dir) + sep) || !lstatSync(real).isFile()) fail('case-said', 'the player\'s words must be a file in .souls/cases/');
  // A link is refused: reading a words file removes it, and through a link that would remove the file it points at.
  if (lstatSync(file).isSymbolicLink()) fail('case-said', 'the player\'s words must be a plain file in .souls/cases/, not a link; nothing was changed');
  const notWords = () => fail('case-said', 'that is a case or a draft of this client, not a words file; nothing was changed');
  if (OWN.test(basename(real))) notWords();
  // Read no further than one byte past the limit: a longer file is refused by its size (draftFrom), not read whole.
  const head = Buffer.alloc(SAID_MOST + 1), fd = openSync(real, 'r');
  let n = 0; try { for (let got; n < head.length && (got = readSync(fd, head, n, head.length - n, n)) > 0;) n += got; } finally { closeSync(fd); }
  const raw = head.subarray(0, n).toString('utf8');
  if (n > SAID_MOST) { if (/^\s*\{/.test(raw) && /"(?:caseId|draftId)"\s*:/.test(raw)) notWords(); return { file: real, raw }; }
  try { const v = JSON.parse(raw); if (v && typeof v === 'object' && ('caseId' in v || 'draftId' in v)) notWords(); } catch (e) { if (e instanceof Refused) throw e; }
  return { file: real, raw };
}

const secs = (ms) => `${Math.round(ms / 100) / 10} s`;
const verbsOf = (v) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 60)).join(' or ') : 'an act');

/**
 * The steps of trace `records` between `from` and `to`, as items: one per intent (its send and answers merged) and one
 * per refused or slow command. Ordinary commands are only counted. Times are seconds from the session's start.
 */
export function stepsOf(records, { from, to }) {
  const inside = records.filter((r) => Number.isFinite(r?.t) && r.t >= from && r.t <= to);
  const intents = new Map(), steps = [];
  let ordinary = 0;
  for (const r of inside) {
    if (r.k === 'send' && Number.isInteger(r.seq)) {
      const s = { kind: 'intent', at: r.t - from, seq: r.seq, verbs: verbsOf(r.verbs), ranked: r.ranked ?? 1 };
      intents.set(r.seq, s); steps.push(s);
    } else if (r.k === 'answer' && intents.has(r.seq)) {
      const s = intents.get(r.seq);
      if (s.cause === undefined) { s.cause = String(r.cause ?? 'unknown').slice(0, 40); s.answeredIn = r.t - from - s.at; if (r.code) s.code = String(r.code).slice(0, 60); }
      if (r.achieved && !s.achieved) { s.achieved = true; s.achievedIn = r.t - from - s.at; }
    } else if (r.k === 'cmd' && !r.part) {
      if (r.code || (r.ms ?? 0) >= SLOW_COMMAND_MS) steps.push({ kind: 'command', at: r.t - from, op: String(r.op).slice(0, 40), ...(r.code ? { code: String(r.code).slice(0, 60) } : {}), ...(Number.isFinite(r.ms) ? { ms: r.ms } : {}) });
      else ordinary++;
    }
  }
  steps.sort((a, b) => a.at - b.at);
  return { steps: steps.map((s, k) => ({ id: `s${k + 1}`, ...s })), ordinary, outside: records.length - inside.length };
}

/** A step as one line of the preview. */
export function stepText(s) {
  const at = `+${Math.round(s.at / 1000)} s`;
  if (s.kind === 'command') return `${at}  ${s.op}${s.code ? ` refused ${s.code}` : ''}${s.ms !== undefined ? `, ${secs(s.ms)}` : ''}`;
  const answer = s.cause === undefined ? 'no answer in this session' : `${s.cause}${s.code ? ` (${s.code})` : ''} after ${secs(s.answeredIn)}`;
  return `${at}  asked ${s.verbs}${s.ranked > 1 ? ` (${s.ranked} ranked)` : ''}: ${answer}${s.achieved ? `, achieved after ${secs(s.achievedIn)}` : ''}`;
}

/** What timing and receipts suggest: repeated asks, refused commands, slow answers. Each names the steps it rests on. */
export function findingsOf(steps) {
  const found = [], intents = steps.filter((s) => s.kind === 'intent');
  const byVerbs = Map.groupBy(intents, (s) => s.verbs);
  for (const [verbs, asks] of byVerbs) {
    if (asks.length < 2) continue;
    const done = asks.findIndex((s) => s.achieved), answers = asks.slice(0, done < 0 ? asks.length : done).map((s) => s.code ?? s.cause).filter(Boolean);
    const end = done < 0 ? 'never achieved in this session' : `achieved on ask ${done + 1}, ${secs(asks[done].at + (asks[done].achievedIn ?? 0) - asks[0].at)} after the first`;
    found.push({ text: `asked ${asks.length} times for ${verbs}${answers.length ? `; answered ${answers.join(', ')}` : ''}; ${end}`, basis: asks.map((s) => s.id) });
  }
  const refused = Map.groupBy(steps.filter((s) => s.kind === 'command' && s.code), (s) => `${s.op} ${s.code}`);
  for (const [, cmds] of refused) found.push({ text: `${cmds[0].op} refused ${cmds[0].code} ${cmds.length === 1 ? 'once' : `${cmds.length} times`}`, basis: cmds.map((s) => s.id) });
  for (const s of steps) {
    if (s.kind === 'command' && (s.ms ?? 0) >= SLOW_COMMAND_MS) found.push({ text: `${s.op} took ${secs(s.ms)} to answer`, basis: [s.id] });
    if (s.kind === 'intent' && (s.answeredIn ?? 0) >= SLOW_ANSWER_MS) found.push({ text: `asking ${s.verbs} took ${secs(s.answeredIn)} to be answered`, basis: [s.id] });
  }
  return found.map((f, k) => ({ id: `i${k + 1}`, ...f }));
}

/** A line the player said: `player: <words>`, by its speaker alone. */
const PLAYER = /^\s*player\s*:\s?(.*)$/i;

/**
 * The player's own lines from the `--said` text, tidied: a line is kept only if its speaker is `player`; any other
 * line (another speaker's, or unmarked, such as the second line of a quote) is left out and counted, whatever it says.
 */
export function saidOf(text, secrets, masked) {
  let heard = 0;
  const lines = [];
  for (const raw of String(text).split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const m = PLAYER.exec(raw);
    if (!m || !m[1].trim()) { heard++; continue; }
    const t = tidy(m[1].trim(), { secrets });
    for (const [k, n] of Object.entries(t.found)) masked[k] = (masked[k] ?? 0) + n;
    lines.push(t.text);
  }
  return { said: lines.map((text, k) => ({ id: `p${k + 1}`, text })), heard };
}

const clock = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');

/** The exact text the owner is shown, and the keep code binds. */
export function showOf(d) {
  const title = d.title ?? d.inferred[0]?.text ?? d.said[0]?.text ?? 'an awkward session';
  const lines = [`Private case: ${title}`, `Session: ${clock(d.session.from)} to ${clock(d.session.to)} UTC (${Math.round((d.session.to - d.session.from) / 60_000)} min), this session only`, ''];
  lines.push('What the player said (lines the agent marked as the player\'s):');
  lines.push(...(d.said.length ? d.said.map((p) => `  ${p.id}  "${p.text}"`) : ['  (none: receipts and timing only)']));
  lines.push('', 'What timing and receipts suggest (inferred, not said):');
  lines.push(...(d.inferred.length ? d.inferred.map((i) => `  ${i.id}  ${i.text}`) : ['  (nothing stood out)']));
  lines.push('', 'Steps, in order, to reproduce (the trace keeps act names, not their targets):');
  lines.push(...(d.steps.length ? d.steps.map((s) => `  ${s.id}  ${stepText(s)}`) : ['  (none)']));
  lines.push('', 'Context:', ...(d.context.length ? d.context.map((x) => `  ${x.id}  ${x.text}`) : ['  (none)']));
  const left = [d.left.heard ? `${d.left.heard} line(s) not the player's own (another speaker's, or unmarked)` : '', d.left.outside ? `${d.left.outside} trace record(s) outside this session` : '',
    d.left.ordinary ? `${d.left.ordinary} ordinary command(s), counted only` : '', d.left.removed.length ? `removed by you: ${d.left.removed.join(', ')}` : ''].filter(Boolean);
  if (left.length) lines.push('', `Left out: ${left.join('; ')}.`);
  if (Object.keys(d.masked).length) lines.push(`Masked: ${foundWords(d.masked)}.`);
  return lines.join('\n');
}

/** The consent words: what the case holds, where it stays, and that this yes covers this one session. */
export function consentWords(d) {
  const parts = [d.said.length ? `${d.said.length} line(s) your agent marked as yours` : 'none of your words (receipts and timing only)', `${d.inferred.length} finding(s)`, `${d.steps.length} step(s)`];
  return `May I keep this as a private case on this computer? It covers this one session, ${clock(d.session.from)} to ${clock(d.session.to)} UTC, and holds ${parts.join(', ')} and this Soul's id; Soul and world ids in those lines stay as written (they open nothing); which lines are yours is your agent's marking, which the client does not check. The exact text is below; tell me any item to remove first (by its id). It stays in .souls/cases/ on this computer: nothing is sent, uploaded or posted, and only you can share it. You can delete it any time (\`report case delete <id>\`). The file I wrote your words to is already removed; this draft is the only copy, and if you say no I delete it now (left alone, it can no longer be kept after 15 minutes and goes with the next case command). I keep it only on your yes: the client itself cannot tell who said yes.`;
}

/** The draft's derived fields: preview, consent and keep code, from its items. */
function sealed(d) {
  const show = showOf(d), consent = consentWords(d), hash = sha256(`${consent}\n${show}`);
  return { ...d, show, consent, hash };
}
const keepCode = (d) => d.hash.slice(0, 8);
const answerOf = (soul, d, then) => ({ ok: true, soul, draftId: d.draftId, show: d.show, consent: d.consent, keepCode: keepCode(d), masked: d.masked,
  expiresAt: new Date(d.createdAt + DRAFT_MS).toISOString(), then });

/** Drafts past DRAFT_MS go: a draft nobody kept is not kept. */
function sweep(dir, now) {
  for (const f of readdirSync(dir)) {
    if (!/^d_[0-9a-f]{8}\.draft\.json$/.test(f)) continue;
    try { const d = JSON.parse(readFileSync(join(dir, f), 'utf8')); if (!(now - d.createdAt >= 0 && now - d.createdAt <= DRAFT_MS)) rmSync(join(dir, f)); } catch { rmSync(join(dir, f), { force: true }); }
  }
}

/** A whole file, written beside and renamed over, so a crash leaves the old one whole. */
const write = (file, value) => { writeFileSync(`${file}.next`, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 }); renameSync(`${file}.next`, file); };

/** `report case draft …`: the draft, from this Soul's trace and the player's words; nothing is kept yet. */
export function draftCase(home, soul, args, { now = Date.now(), secrets = homeSecrets(home), client = clientOf(), env = process.env, id = randomBytes(4).toString('hex'),
  records = () => openTrace(runtimeOf(home, soul).dir).read() } = {}) {
  // A words file accepted here is removed however the draft ends, made or refused: only its masked player lines go on,
  // in the draft. One outside .souls/cases/, or one of the client's own files, is refused and left untouched.
  const name = flag(args, '--said'), words = name !== undefined ? saidFile(home, name) : null;
  try { return draftFrom(home, soul, args, words, { now, secrets, client, env, id, records }); } finally { if (words) rmSync(words.file, { force: true }); }
}

function draftFrom(home, soul, args, words, { now, secrets, client, env, id, records }) {
  const session = sessionOf(args, now), dir = casesDir(home), name = words ? 'given' : undefined;
  sweep(dir, now);
  const masked = {};
  let said = [], heard = 0;
  if (words) {
    if (Buffer.byteLength(words.raw) > SAID_MOST) fail('case-said', `the player's words are at most ${SAID_MOST} bytes; write the part about this session again (the file was removed)`);
    ({ said, heard } = saidOf(words.raw, secrets, masked));
  }
  const { steps, ordinary, outside } = stepsOf(records(), session);
  if (!steps.length && !said.length) fail('case-empty', `nothing of this Soul happened in that session; check the times (UTC)${name !== undefined ? '; the words file was removed, write it again' : ''}`);
  const inferred = findingsOf(steps);
  // The owner's own title, or none: the preview names the case by its first finding or line still kept, so a removed
  // item never survives as the title.
  const given = flag(args, '--title'), title = given?.trim() ? tidy(given.trim(), { secrets }).text.slice(0, 120) : null;
  const context = [{ id: 'x1', text: `client ${client.version} (${client.build}), ${harnessOf(env).name}, ${client.os}` }];
  const d = sealed({ draftId: `d_${id}`, createdAt: now, soul, title, session, said, inferred, steps, context,
    left: { heard, outside, ordinary, removed: [] }, masked });
  write(join(dir, `${d.draftId}.draft.json`), d);
  return answerOf(soul, d, `show both and ask, "Don't keep" an equal choice; remove what they name: report case remove ${d.draftId} <id>...; only on their yes to this text: report case keep ${d.draftId} ${keepCode(d)}; on their no: report case delete ${d.draftId}. The client cannot know that your owner said yes: that is yours to ask`);
}

function readDraft(home, draftId, now) {
  if (!/^d_[0-9a-f]{8}$/.test(draftId ?? '')) fail('case-no-draft', 'name a draft by its id: report case draft first');
  const dir = casesDir(home), file = join(dir, `${draftId}.draft.json`);
  sweep(dir, now);
  let d; try { d = JSON.parse(readFileSync(file, 'utf8')); } catch { fail('case-no-draft', 'no such draft (a draft goes after 15 minutes): report case draft again'); }
  return { d, file };
}

/** `report case remove <draftId> <id>...`: those items out; a finding resting on a removed step goes too. */
export function removeItems(home, soul, [draftId, ...ids], { now = Date.now() } = {}) {
  if (!ids.length) fail('case-usage', USAGE);
  const { d, file } = readDraft(home, draftId, now);
  const all = new Set([...d.said, ...d.inferred, ...d.steps, ...d.context].map((x) => x.id));
  const unknown = ids.filter((i) => !all.has(i));
  if (unknown.length) fail('case-no-item', `no item ${unknown.join(', ')} in this draft; its ids are in the text shown`);
  const out = new Set(ids);
  for (const i of d.inferred) if (i.basis.some((s) => out.has(s))) out.add(i.id);
  const keep = (xs) => xs.filter((x) => !out.has(x.id));
  const next = sealed({ ...d, said: keep(d.said), inferred: keep(d.inferred), steps: keep(d.steps), context: keep(d.context),
    left: { ...d.left, removed: [...d.left.removed, ...[...out].filter((i) => all.has(i))] } });
  write(file, next);
  return { ...answerOf(soul, next, `show the new text; only on their yes to it: report case keep ${next.draftId} ${keepCode(next)}; on their no: report case delete ${next.draftId}`), removed: [...out] };
}

/** `report case keep <draftId> <keep code>`: the draft as shown, kept once on this computer. */
export function keepCase(home, soul, [draftId, code, ...rest], { now = Date.now(), env = process.env, id = randomBytes(4).toString('hex') } = {}) {
  if (env.SOULS_AWAY_TURN_ID || env.SOULS_AWAY_GENERATION) fail('case-owner-only', 'only your owner, in a chat, says yes to keeping a case; an away turn cannot');
  if (!code || rest.length) fail('case-usage', USAGE);
  const { d, file } = readDraft(home, draftId, now);
  // What is kept is built again from the items, and must be the very text, consent and hash the draft showed.
  const again = sealed(d);
  if (again.show !== d.show || again.consent !== d.consent || again.hash !== d.hash) fail('case-edited', 'the draft changed after it was shown; make a new draft and ask again');
  if (code !== keepCode(again)) fail('case-edited', 'that keep code is not this draft\'s text; show the latest text and ask again');
  if (![...again.said, ...again.inferred, ...again.steps].length) fail('case-empty', 'every item was removed; nothing to keep');
  const caseId = `c_${id}`, kept = { caseId, keptAt: now, soul: again.soul, title: again.show.split('\n')[0].replace(/^Private case: /, ''), session: again.session, said: again.said,
    inferred: again.inferred, steps: again.steps, context: again.context, left: again.left, masked: again.masked, show: again.show, consent: { hash: again.hash, at: now, session: again.session } };
  write(join(casesDir(home), `${caseId}.json`), kept);
  rmSync(file, { force: true });
  return { ok: true, soul, caseId, kept: 'on this computer only, in .souls/cases/; nothing was sent', then: `\`report case show ${caseId}\`; \`report case delete ${caseId}\` removes it` };
}

const caseFile = (home, caseId) => {
  if (!/^c_[0-9a-f]{8}$/.test(caseId ?? '')) fail('case-usage', USAGE);
  const file = join(home, 'cases', `${caseId}.json`); // looking makes no folder
  if (!existsSync(file)) fail('case-no-case', 'no such case here: report case list');
  return file;
};

/** `report case …` for Soul `soul` of home `home`. Nothing here is sent anywhere. */
export function caseCommand(home, soul, args = [], made = {}) {
  const [verb, ...rest] = args;
  if (verb === 'exports' && !rest.length) return { ok: true, exports: exportsOf(made.env) };
  if (verb === 'draft') return draftCase(home, soul, rest, made);
  if (verb === 'remove') return removeItems(home, soul, rest, made);
  if (verb === 'keep') return keepCase(home, soul, rest, made);
  if (verb === 'list' && !rest.length) {
    if (!existsSync(join(home, 'cases'))) return { ok: true, soul, cases: [] }; // looking makes no folder
    const dir = casesDir(home);
    sweep(dir, made.now ?? Date.now());
    const cases = readdirSync(dir).filter((f) => /^c_[0-9a-f]{8}\.json$/.test(f)).flatMap((f) => {
      try { const c = JSON.parse(readFileSync(join(dir, f), 'utf8')); return [{ caseId: c.caseId, title: c.title, keptAt: new Date(c.keptAt).toISOString(), items: c.said.length + c.inferred.length + c.steps.length }]; } catch { return []; }
    });
    return { ok: true, soul, cases };
  }
  if (verb === 'show' && rest.length === 1) { const c = JSON.parse(readFileSync(caseFile(home, rest[0]), 'utf8')); return { ok: true, soul, caseId: c.caseId, show: c.show }; }
  if (verb === 'delete' && rest.length === 1 && /^d_[0-9a-f]{8}$/.test(rest[0])) {
    const file = join(home, 'cases', `${rest[0]}.draft.json`);
    if (!existsSync(file)) fail('case-no-draft', 'no such draft here');
    rmSync(file); return { ok: true, soul, deleted: rest[0] };
  }
  if (verb === 'delete' && rest.length === 1) { rmSync(caseFile(home, rest[0])); return { ok: true, soul, deleted: rest[0] }; }
  fail('case-usage', USAGE);
}
