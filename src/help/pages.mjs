// K32 (#6083): the help pages of K04's design (README.md beside this file). The skill's core (skill/SKILL.md) is read
// once, through `help skill` (souls#6426); a page is `<topic>.md` here, printed as it is by `help <topic>`, read only
// when the core's index or an answer's `help` names it. Adding a page is one file, one name below and one index line
// in the core.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HARNESSES, harnessOf } from './harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));

/** The pages the core's index names, in its order (its `help <activity>` line has no file). */
export const INDEXED = ['find', 'acts', 'refusals', 'talk', 'together', 'time', 'awake', 'memory', 'pictures', 'account', 'director', 'creator', 'safety'];
/** Second-level pages: each named by an indexed page's `See also:` line; `start` by the core's own line. */
export const SECOND = ['start', 'approve', 'carry', 'build', 'parts', 'news', 'upkeep', 'away', 'away-turn', 'away-setup', 'harnesses', 'director-turn', 'director-notes', 'wakes', 'names', 'wait', 'dashboard'];
/** souls#6427: one page per app, `harness/<page>.md`, from the table of apps; reached only through `help harness`. */
export const HARNESS_PAGES = HARNESSES.map((h) => `harness/${h.page}`);
export const PAGES = [...INDEXED, ...SECOND, ...HARNESS_PAGES];
/** Topic names kept from before: each prints the page that took its text. */
const ALIASES = { listening: 'awake', automation: 'awake' };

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
/** The packaged core, beside the client's source in the repository. */
export const PACKAGED_SKILL = join(here, '../../skill/SKILL.md');
/**
 * souls#6426: `help skill` prints the core this home runs, byte for byte: `<home>/bin/skill.md`, which `upgrade`
 * installs with the client; from the repository, the packaged `skill/SKILL.md`.
 */
export function skillText(home) {
  for (const file of [home && join(home, 'bin/skill.md'), PACKAGED_SKILL]) if (file && existsSync(file)) return readFileSync(file, 'utf8');
  throw Object.assign(new Error('no skill in this home: `upgrade` installs it'), { code: 'skill-missing' });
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
};

/**
 * The page an answer names in its `help` field (K04 rule 3), or undefined: a refusal whose code a page explains, or an
 * answer that opens a state the core does not teach. Never on a plain look, find, inspect or done act.
 */
export function helpFor(answer, [command, sub] = []) {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer) || answer.help !== undefined) return undefined;
  const code = answer.ok === false || answer.phase === 'refused' ? answer.code : undefined;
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
