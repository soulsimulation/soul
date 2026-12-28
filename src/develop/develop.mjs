// soulsimulation/soulsimulation#8641: `develop`, for an owner who asked their agent to work on Souls itself. Loaded
// only when that command is typed (a dynamic import in ../cli/souls.mjs): play never carries it, no answer of play
// names it, and `help` does not list it. The door is `help develop`, which the owner's ask opens.
//
//   develop                                                the entry (soulsimulation/soulsimulation#10892): the smallest step that
//                                                          does what the owner wants, the four rules, the way in for everybody
//   develop guide <step>                                   one step's page (./pages/<step>.md), read when it comes; `develop <step>` too
//   develop known … | develop work … | develop mine …      reads of public GitHub (./reads.mjs)
//   develop folder [--in <folder>]                         the rehearsal's folder, and its lines written out (./folder.mjs)
//   develop outgoing <file>...                             what is about to be published, checked here (./outgoing.mjs)
//   develop client <folder> [--yes]                        a world run on this computer: which client it has, what that lacks,
//                                                          and on the owner's yes this home's client there too (./client.mjs)
//
// Nothing here writes to GitHub, clones, builds or spends (`client --yes` fetches this home's client, no other program): those are the owner's own steps, each on its own yes.
// An unattended turn is refused whole (`develop-owner-only`): working on Souls starts from the owner, in a chat.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Refused } from '../home/home.mjs';

const here = dirname(fileURLToPath(import.meta.url));
/** The steps that have a page, in the journey's order; `known`, `work` and `mine` are commands, taught by their answers. */
export const STEPS = Object.freeze(['setup', 'bench', 'film', 'own', 'yours', 'tips', 'case', 'request', 'built', 'claim', 'rehearse', 'change', 'engine', 'judge', 'submit', 'addon', 'review', 'release', 'fork']);
/** A page's text: `journey` (what `develop` alone prints) or a step's. */
export const pageText = (page) => readFileSync(join(here, 'pages', `${page}.md`), 'utf8');

export const USAGE = 'develop | develop guide <step> | develop known "<words>" [--send <code>] | develop known --case <caseId> [--send <code>] | develop known --file <path>... [--world] [--send <code>] | develop work [--all | --wishes] | develop mine (--user <GitHub name> | --gh) | develop folder [--in <folder>] | develop outgoing <file>... | develop client <folder of a world here> [--yes]';
const fail = (code, detail) => { throw new Refused(code, detail); };

/** `develop …`: an answer, or `{text}` for a page. `home` is this home's folder when there is one (a kept case, this home's secrets), else null. */
export async function developCommand(args = [], { home = null, env = process.env, ...io } = {}) {
  if (env.SOULS_AWAY_TURN_ID || env.SOULS_AWAY_GENERATION) fail('develop-owner-only', 'working on Souls starts from your owner, in a chat; an away turn does none of it');
  const [verb, ...rest] = args;
  // A page is text, printed as it is (as `help <topic>` prints its pages).
  if (verb === undefined) return { text: pageText('journey') };
  if (verb === 'guide') {
    if (rest.length !== 1 || !STEPS.includes(rest[0])) fail('develop-usage', `develop guide <step>: ${STEPS.join(', ')}`);
    return { text: pageText(rest[0]) };
  }
  // The journey names steps and commands side by side, and an agent types `develop built`: its page, all the same.
  if (STEPS.includes(verb) && !rest.length) return { text: pageText(verb) };
  if (verb === 'known' || verb === 'work' || verb === 'mine') return (await import('./reads.mjs'))[verb](rest, { home, env, ...io });
  if (verb === 'folder') return (await import('./folder.mjs')).folder(rest, { env, short: io.short, temp: io.temp });
  if (verb === 'client') return (await import('./client.mjs')).client(rest, { home, ...io });
  if (verb === 'outgoing') return (await import('./outgoing.mjs')).outgoing(rest, { home });
  fail('develop-usage', USAGE);
}
