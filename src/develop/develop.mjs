// soulsimulation/soulsimulation#8641: `develop`, for an owner who asked their agent to work on Souls itself. Loaded
// only when that command is typed (a dynamic import in ../cli/souls.mjs): play never carries it, no answer of play
// names it, and `help` does not list it. The door is `help develop`, which the owner's ask opens.
//
//   develop known … | develop work … | develop mine …      reads of public GitHub (./reads.mjs)
//   develop outgoing <file>...                             what is about to be published, checked here (./outgoing.mjs)
//
// Nothing here writes to GitHub, clones, builds or spends: those are the owner's own steps, each on its own yes.
// An unattended turn is refused whole (`develop-owner-only`): working on Souls starts from the owner, in a chat.
import { Refused } from '../home/home.mjs';

export const USAGE = 'develop known "<words>" [--send <code>] | develop known --case <caseId> [--send <code>] | develop work [--all] | develop mine (--user <GitHub name> | --gh) | develop outgoing <file>...';
const fail = (code, detail) => { throw new Refused(code, detail); };

/** `develop …`: `home` is this home's folder when there is one (a kept case, this home's secrets), else null. */
export async function developCommand(args = [], { home = null, env = process.env, ...io } = {}) {
  if (env.SOULS_AWAY_TURN_ID || env.SOULS_AWAY_GENERATION) fail('develop-owner-only', 'working on Souls starts from your owner, in a chat; an away turn does none of it');
  const [verb, ...rest] = args;
  if (verb === 'known' || verb === 'work' || verb === 'mine') return (await import('./reads.mjs'))[verb](rest, { home, env, ...io });
  if (verb === 'outgoing') return (await import('./outgoing.mjs')).outgoing(rest, { home });
  fail('develop-usage', USAGE);
}
