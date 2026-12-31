// K32 (#6083): the help pages of K04's design (README.md beside this file). The skill's core (skill/SKILL.md) is read
// once, through `help skill` (souls#6426); a page is `<topic>.md` here, printed as it is by `help <topic>`, read only
// when the core's index or an answer's `help` names it. Adding a page is one file, one name below and one index line
// in the core.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HARNESSES, harnessOf } from './harness.mjs';
import { folderOf, soulsWithTokens } from '../home/home.mjs';
import { readConfig, siteOfHome } from '../upgrade/served.mjs';

const here = dirname(fileURLToPath(import.meta.url));

/** The pages the core's index names, in its order (its `help <activity>` line has no file). */
export const INDEXED = ['find', 'acts', 'talk', 'together', 'time', 'awake', 'memory', 'account', 'director', 'safety'];
/** Second-level pages: each named by an indexed page's `See also:` line; `start` by the core's own line. */
// souls#7916: refusals (named by acts and by every refusal's `help`), pictures (by find), looks (by account) and
// creator (by talk) left the index to make room for the core's "Your part".
// soulsimulation/soulsimulation#8663: `develop` (by safety) is for an owner who asks to change Souls itself; the
// core has one line for that ask (#8664), `help start` and every answer's `help` none, so play never reads it (develop.test.mjs).
export const SECOND = ['start', 'refusals', 'drive', 'pictures', 'looks', 'creator', 'approve', 'carry', 'build', 'parts', 'news', 'upkeep', 'away', 'away-turn', 'away-setup', 'harnesses', 'director-turn', 'director-notes', 'director-together', 'scene', 'wakes', 'habits', 'days', 'names', 'dashboard', 'develop'];
/** souls#6427: one page per app, `harness/<page>.md`, from the table of apps; reached only through `help harness`. */
export const HARNESS_PAGES = HARNESSES.map((h) => `harness/${h.page}`);
export const PAGES = [...INDEXED, ...SECOND, ...HARNESS_PAGES];
/** Topic names kept from before: each prints the page that took its text. */
const ALIASES = { listening: 'awake', automation: 'awake', driving: 'drive', car: 'drive', steer: 'drive', carrier: 'drive', wheel: 'drive' };

/**
 * The page a topic names, or null. `skill` is the core itself (`skillText`). souls#6427: `harness` is the page of the
 * app this command runs in, found from `env`; `harness <page>` is that app's page.
 */
export const pageOf = (topic, env = process.env) => {
  const t = ALIASES[topic] ?? topic;
  if (t === 'harness') return `harness/${harnessOf(env).page}`;
  const app = /^harness ([a-z-]+)$/.exec(t ?? '')?.[1];
  if (app) return HARNESS_PAGES.includes(`harness/${app}`) ? `harness/${app}` : null;
  return t === 'skill' || [...INDEXED, ...SECOND].includes(t) ? t : null;
};
export const pageText = (page) => readFileSync(join(here, `${page}.md`), 'utf8');
/**
 * The pages whose text has these words, whole and in any case, best first: the page of that name, then the most uses,
 * then the order of `PAGES`. `art` is not found in "part", and `quiet` is in "quiet-hours". The core (`help skill`) is no page.
 */
export function pagesUsing(words) {
  const asked = words.trim();
  if (!/[\p{L}\p{N}]/u.test(asked)) return [];
  const literal = asked.split(/\s+/).map((w) => w.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('\\s+');
  const whole = new RegExp(`(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])`, 'giu');
  const rank = (page) => { const uses = pageText(page).match(whole)?.length ?? 0; return uses && page === asked.toLowerCase() ? Infinity : uses; };
  return PAGES.map((page) => [page, rank(page)]).filter(([, uses]) => uses).sort((a, b) => b[1] - a[1]).map(([page]) => page);
}
/** What a word is worth that stands in one line of twenty of the pages (`pageAbout`): log 20. */
const RARE = 3;
/**
 * Where no page has the words as they stand (`pagesUsing`): the page with the line that says most of them, the rarer a word the
 * more it counts: two rare ones at least, and well over half of what was asked; null for none. Asked "stop being a whale", the
 * way back stood in one line of `looks` (soulsimulation/soulsimulation#11615).
 */
export function pageAbout(words) {
  const wordsIn = (t) => new Set((t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []));
  const lines = PAGES.flatMap((page) => pageText(page).split('\n').filter((l) => l.trim()).map((l) => ({ page, has: wordsIn(l) }))), asked = [...wordsIn(words)];
  const worth = new Map(asked.map((w) => [w, Math.log((lines.length + 1) / (lines.filter((l) => l.has.has(w)).length + 1))])), sum = (ws) => ws.reduce((n, w) => n + worth.get(w), 0);
  let best = null;
  for (const { page, has } of lines) { const said = asked.filter((w) => has.has(w)), n = sum(said); if (said.filter((w) => worth.get(w) >= RARE).length > 1 && n >= sum(asked) * 0.625 && !(best?.n >= n)) best = { page, n }; }
  return best?.page ?? null;
}
/** Where a page's list of settings begins. */
const LISTS = '<!-- catalogue:start -->';
/** The command that prints a page: `help find`, `help harness codex`. */
export const helpCommand = (page) => `help ${page.replace('/', ' ')}`;
/** The packaged core, beside the client's source in the repository. */
export const PACKAGED_SKILL = join(here, '../../skill/SKILL.md');
/**
 * souls#6426: `help skill` prints the core this home runs, byte for byte: `<home>/bin/skill.md`, which `upgrade`
 * installs with the client; from the repository, the packaged `skill/SKILL.md`.
 */
export function skillText(home) {
  const file = skillFile(home);
  if (file) return readFileSync(file, 'utf8');
  throw Object.assign(new Error(noSkill(home)), { code: 'skill-missing' });
}
/** Where the core is, or null: a client no Soul was paired with yet has none (soulsimulation/soulsimulation#8641). */
export const skillFile = (home) => [home && join(home, 'bin/skill.md'), PACKAGED_SKILL].find((f) => f && existsSync(f)) ?? null;
/** What to read until then: both pages are the client's own. */
export const NO_SKILL_YET = 'the souls skill comes with this computer\'s first Soul; until then `help start` says how to pair one, and `help develop` how to change Souls itself';
const namesSite = (home) => { try { return !!siteOfHome(readConfig(home)); } catch { return true; } }; // a config.json nobody can read: `upgrade` says so
/** Why there is none here, and what to do: a home where a Soul lives lost its file, and `upgrade` puts it back, from the site config.json names; with none named, `upgrade` too says to pair. */
export const noSkill = (home) => (home && soulsWithTokens(home).length && namesSite(home) ? 'no skill in this home: `upgrade` installs it' : NO_SKILL_YET);
/**
 * souls#7207: the owner's layer. One plain file of theirs in the home's folder, `~/.souls/owner.md`, printed by `help skill`
 * after the shipped core under its own heading: at most `OWNER_SHOWN` bytes shown (cut at a whole character and line
 * where it can), the rest counted. No upgrade writes it (upgrade/writes.mjs lists no such file).
 */
export const OWNER_NOTES = 'owner.md';
export const OWNER_SHOWN = 2000;
export const OWNER_HEADING = "## Your owner's notes\n\nWhere these differ from the text above, they win.";
export const ownerFile = (home) => join(folderOf(home), OWNER_NOTES);
export function ownerNotes(home) {
  if (!home) return null;
  try { return readFileSync(ownerFile(home)); } catch { return null; }
}
/** The core, then the owner's notes when there are any. */
export function withOwnerNotes(core, home) {
  const bytes = ownerNotes(home);
  if (!bytes || !bytes.toString('utf8').trim()) return core;
  let end = Math.min(bytes.length, OWNER_SHOWN);
  while (end < bytes.length && end > 0 && (bytes[end] & 0xc0) === 0x80) end--; // never half a character
  const line = bytes.lastIndexOf(0x0a, end - 1);
  if (end < bytes.length && line > 0) end = line + 1; // a whole line, where one ends in what is shown
  const text = bytes.subarray(0, end).toString('utf8').replaceAll('\r\n', '\n'), rest = bytes.length - end;
  return `${core.replace(/\n*$/, '\n')}\n${OWNER_HEADING}\n\n${text.replace(/\n*$/, '\n')}${rest ? `\n(${rest} more bytes of your owner's notes are not shown.)\n` : ''}`;
}
/**
 * souls#7207: the lines of the owner's notes that run a command this client no longer answers: `soul.mjs <word>`
 * where neither `<word>` nor the word after it (the leading Soul's name, souls#6425) is a command. 1-based lines.
 */
export function staleNoteLines(text, commands) {
  const out = [];
  text.replaceAll('\r\n', '\n').split('\n').forEach((l, i) => {
    for (const m of l.matchAll(/soul\.mjs\s+([A-Za-z][\w-]*)(?:\s+([A-Za-z][\w-]*))?/g)) {
      if (!commands.has(m[1]) && !(m[2] && commands.has(m[2]))) out.push({ line: i + 1, command: m[1] });
    }
  });
  return out;
}
/** A page's `When:` line: the index line's words, to the letter. */
export const whenOf = (text) => /^When: (.*)$/m.exec(text)?.[1] ?? '';
/** `help` with no topic: one line per indexed page, `help <topic>: <when>`. */
export const indexLines = () => INDEXED.map((p) => `help ${p}: ${whenOf(pageText(p))}`);

/** A refusal's code → the page that explains it (each is written in that page, in backticks; a test holds it). */
export const CODE_PAGES = {
  'boarding-frame-away': 'refusals', 'which-soul': 'refusals', 'resource-blocked': 'refusals', 'in-a-crew': 'refusals',
  'nothing-by-that-name': 'refusals', 'mail-closed': 'refusals', 'mail-not-found': 'refusals', 'receipt-not-found': 'refusals',
  'daemon-not-started': 'refusals', 'daemon-not-answering': 'refusals', 'token-refused': 'refusals', 'listening-off': 'refusals',
  'carry-crew-too-small': 'carry', 'eyes-need-capture': 'pictures', 'feedback-private': 'safety',
  'converse-private-or-aloud': 'talk', 'converse-flag-on-say': 'talk',
  'client-blocked': 'approve',
};

/**
 * soulsimulation/soulsimulation#9437: page → the commands it teaches, for every command `help` lists: the Help column
 * of docs/commands.md, where `skill` is the core (a test holds the two to each other). `help <command>` and
 * `<command> --help` name the page from it.
 */
const TEACHES = {
  skill: ['ack', 'act', 'find', 'first', 'help', 'here', 'inspect', 'look', 'pending', 'stop'],
  start: ['pair', 'start', 'upgrade'],
  find: ['batch', 'catalog', 'context', 'query', 'resolve'],
  acts: ['can', 'object', 'receipt', 'set-down'],
  talk: ['conversations', 'converse', 'invite', 'now', 'say', 'shout', 'whisper'],
  together: ['follow', 'give', 'join', 'leave', 'together'],
  carry: ['carry'],
  parts: ['part'],
  time: ['calendar', 'rule', 'whatson'],
  'director-turn': ['plan', 'turn'],
  director: ['cast', 'direct'],
  scene: ['scene'],
  awake: ['automation', 'listening', 'next', 'status', 'stream'],
  away: ['away'],
  'away-setup': ['default'],
  harnesses: ['output'],
  memory: ['history', 'memory', 'remember'],
  looks: ['wear'],
  pictures: ['map', 'moments', 'recordings', 'shoot', 'view', 'views'],
  news: ['news'],
  account: ['accounts', 'adopt', 'dashboard', 'export', 'list', 'login', 'logout', 'profile', 'retire', 'revoke', 'skill'],
  upkeep: ['doctor', 'import', 'quit', 'version'],
  creator: ['pray', 'prayers'],
  develop: ['develop'],
  safety: ['feedback', 'report'],
};
export const COMMAND_PAGES = new Map(Object.entries(TEACHES).flatMap(([page, commands]) => commands.map((c) => [c, page])));

/**
 * The page that teaches a command, printed when the command's own word is asked for (`help shoot`, `shoot --help`), under a
 * line that says so, whose it is (`of`, where another program answers) and its `usage`, if it has one; null for a word that
 * is no command. Of the core only its lines that name the command: who asks has mostly read it. `core: false` leaves those to
 * the caller (soulsimulation/soulsimulation#11484: seven of nine strangers were only told which page).
 */
export function taughtBy(command, { usage = null, of = '', core = true } = {}) {
  const page = COMMAND_PAGES.get(command);
  if (page === undefined || (page === 'skill' && !core)) return null;
  if (page === 'skill') {
    const lines = skillText(null).split('\n').filter((l) => l.includes(`\`${command}\``) || l.includes(`\`${command} `));
    return lines.length ? `\`${command}\` is a command${of}${usage ? `: ${usage}` : ''}. The core, \`help skill\`, teaches it, in these lines:\n\n${lines.join('\n')}\n` : null;
  }
  const text = pageText(page), at = text.indexOf(LISTS); // a long list of settings is read on the page itself
  return `\`${command}\` is a command${of}${usage ? `: ${usage}` : ''}. This page, \`help ${page}\`, teaches it${at < 0 ? '' : ', with a list of its settings'}.\n\n${at < 0 ? text : text.slice(0, at)}`;
}

/**
 * The page an answer names in its `help` field (K04 rule 3), or undefined: a refusal whose code a page explains, or an
 * answer that opens a state the core does not teach. Never on a plain look, find, inspect or done act.
 */
export function helpFor(answer, [command, sub] = []) {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer) || answer.help !== undefined) return undefined;
  const code = answer.ok === false || answer.phase === 'refused' ? answer.code : undefined;
  // soulsimulation/soulsimulation#9437: `help <command>`: the page that teaches it, beside a kind's how-to of that name too.
  if (command === 'help' && COMMAND_PAGES.has(sub) && (code === 'help-topics' || answer.howto)) return `help ${COMMAND_PAGES.get(sub)}`;
  if (code !== undefined) return CODE_PAGES[code] ? `help ${CODE_PAGES[code]}` : undefined;
  if (answer.ok === false) return undefined;
  if (answer.aboard) return 'help acts';
  if (['look', 'here'].includes(command) && Array.isArray(answer.to_join) && answer.to_join.length) return 'help together';
  if (command === 'listening' && sub === 'yes') return 'help harness';
  // Entering a state, once: a conversation started or accepted, a group joined or offered, a crew opened or joined.
  if (command === 'converse' && ['start', 'accept'].includes(sub)) return 'help talk';
  if (command === 'join' || (command === 'together' && ['offer', 'accept'].includes(sub))) return 'help together';
  if (command === 'carry' && ['open', 'offer', 'accept'].includes(sub)) return 'help carry';
  return undefined;
}
