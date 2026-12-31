// soulsimulation/soulsimulation#8283: which Soul a command acts as, said in its answer, in a home of several Souls.
//
// A command that names no Soul goes to the home's default (soulsimulation/soulsimulation#8102), so a chat that runs
// another Soul can move the wrong one and not know it. Two things stop that:
//
//   the answer   carries `soul` (the id) and `who` (the name; for an unnamed command, once, also that the default was
//                used and how to name another)
//   the chat     where the Souls plugin is installed its prompt hook is handed each line the owner types, with the
//                app's id of that chat: the Soul a line is addressed to (`Pip: …`) is kept by chat, and a command of
//                that chat that would change something and names no Soul is refused when the default is another Soul.
//                Without the plugin no app shows the client the owner's line, and the answer's name is all there is.
//
// Only which Soul was named is kept (`chats.json`), never the owner's words. A line that names none changes nothing:
// the app hands the hook its own lines too (a background task that ended), and they are not the owner's.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { soulsWithTokens } from './home.mjs';
import { moveHeld, readHeld } from './held.mjs';
import { byItself } from './lock.mjs';
import { chooseSoul, listSouls } from './commands.mjs';
import { commandWord as quoted, typedWord } from '../cli/command-names.mjs';

const CHATS = 'chats.json', CHATS_KEPT = 50;

/** The home's Souls that can act: each `{id, name, default, word}`, `word` being what a command calls it by. */
function soulsHere(home) {
  const tokens = new Set(soulsWithTokens(home)), all = listSouls(home), rows = all.filter((s) => tokens.has(s.id));
  const alone = (n) => all.filter((r) => r.name?.toLowerCase() === n.toLowerCase()).length === 1;
  return rows.map((s) => ({ ...s, word: s.name && alone(s.name) ? s.name : s.id }));
}

/** The app's id of the chat this command runs in, as its prompt hook calls it (`session_id`), or null. */
export const chatOf = (env) => env.CLAUDE_CODE_SESSION_ID || env.CODEX_THREAD_ID || null;
const readChats = (home) => { try { const v = JSON.parse(readHeld(join(home, CHATS))); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };

/** The Soul an owner's line is addressed to: it starts with the Soul's name and a colon or a comma. Else null. */
export function addressed(text, souls) {
  const line = String(text ?? '').trimStart().toLowerCase();
  return souls.find((s) => s.name && s.word === s.name && [':', ','].some((c) => line.startsWith(s.name.toLowerCase() + c)))?.id ?? null;
}

/** The prompt hook's input: the Soul its line is addressed to is kept for that chat. In a home of one, only update a previous binding. */
export function keepAddressed(home, input) {
  const chat = input?.session_id;
  if (typeof chat !== 'string' || !chat || chat.length > 200) return;
  const souls = soulsHere(home), chats = readChats(home);
  const soul = souls.length > 1 || chats[chat] ? addressed(input.prompt, souls) : null;
  if (!soul || chats[chat] === soul) return;
  byItself(home, () => {
    const { [chat]: _, ...others } = readChats(home); // last written, last dropped
    const kept = Object.fromEntries([...Object.entries(others), [chat, soul]].slice(-CHATS_KEPT)), file = join(home, CHATS);
    writeFileSync(`${file}.tmp`, `${JSON.stringify(kept)}\n`, { mode: 0o600 });
    moveHeld(`${file}.tmp`, file);
  });
}

/** Requests that change nothing in the world for a Soul, by their `do`; every other request of CHANGES does. */
const READS = new Set(['list', 'current']);
const CHANGES = new Set(['act', 'halt', 'stop', 'join', 'say', 'shout', 'whisper', 'converse', 'carry', 'give', 'follow', 'plan', 'calendar',
  'object', 'set-down', 'lie', 'wear', 'leave', 'pray', 'look-set', 'presence', 'now', 'first',
  'remember', 'consolidate', 'rule', 'schedule', 'routine', 'listening', 'wake', 'reflex', 'habit']);
/** The home's commands that are one Soul's; the rest are the whole home's and name no Soul. */
const OWN = new Set(['profile', 'recordings']);

/**
 * What a command, as `requestOf` read it, does in this home: null for an unbound chat in a home of one Soul or for the whole
 * home's; else `{soul, who, named, refused}`, `named` the name alone and `refused` the refusal of an unnamed command whose chat's owner last named
 * another Soul. `words` are the command's words as given.
 */
export function actingAs(home, asked, words, env) {
  const op = asked.req?.op ?? (asked.local && !['help', 'away', 'automation'].includes(asked.local) ? asked.local : null);
  if (!(op ? !['pair', 'start'].includes(op) : asked.feedback || asked.report || OWN.has(asked.home))) return null;
  const at = asked.home ? asked.args.indexOf('--soul') : -1;
  const named = asked.home ? (at < 0 ? undefined : asked.args[at + 1]) : asked.soul ?? asked.named;
  const souls = soulsHere(home);
  const chat = chatOf(env), kept = named === undefined && chat !== null ? readChats(home)[chat] : undefined, meant = souls.find((s) => s.id === kept);
  // The Soul this chat was for is not paired here any more: the words were meant for it, so no other Soul gets them unnamed.
  if (kept && !meant) {
    const gone = listSouls(home).find((s) => s.id === kept)?.name;
    return { refused: Object.assign(new Error(`${gone ? `${gone}, the Soul this chat was for,` : 'the Soul this chat was for'} is not paired on this computer now: nothing was done, for it or for another Soul. If your owner means another, put its name first`), { code: 'no-such-soul', souls: [] }) };
  }
  if (souls.length < 2 && !meant) return null;
  let soul;
  try { soul = chooseSoul(home, named); } catch { /* refused by the command itself, with the names */ }
  const changes = CHANGES.has(op) && !READS.has(asked.req?.do ?? asked.sub ?? asked.do) && asked.why !== true && (op !== 'listening' || asked.args.length > 0);
  if (meant && changes && meant.id !== soul) {
    return { refused: Object.assign(new Error(`say which Soul: --soul ${quoted(meant.word)}`), { code: 'which-soul', souls: [meant.word] }) };
  }
  if (souls.length < 2) return null;
  const me = souls.find((s) => s.id === soul);
  if (!me) return null;
  const name = me.name ?? me.id;
  // named: its name (a Soul with none is named by `soul` alone)
  if (named !== undefined) return { soul, ...(me.name ? { who: me.name } : {}) };
  const other = meant && meant.id !== soul ? meant : souls.find((s) => s.id !== soul);
  const who = `${name}, the default of ${souls.length} Souls here. For another, name it first: \`${quoted(other.word)} ${words[0]}\`.`;
  return { soul, who, named: name, refused: null };
}

/** `answer` with the Soul that acted in front, in a home of several (an answer's own `soul` is kept). */
export function withWho(answer, acting) {
  if (!acting || !answer || typeof answer !== 'object' || Array.isArray(answer) || ['which-soul', 'no-such-soul'].includes(answer.code)) return answer;
  // A command that named its Soul is told the name it gave (`who`); only one that named none is told the id too.
  const { ok, soul = acting.named === undefined ? undefined : acting.soul, ...rest } = answer;
  return { ...(ok === undefined ? {} : { ok }), ...(soul === undefined ? {} : { soul }), ...(acting.who ? { who: acting.who } : {}), ...rest };
}

/** The command as given, once with each named Soul's name first: a `which-soul` refusal's `try`. */
export const tryEach = (names, words) => names.map((n) => [quoted(n), ...words.map((w) => typedWord(w))].join(' '));
