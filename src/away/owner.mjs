// soulsimulation/soulsimulation#8804: what only the owner may do. An away turn is a turn the Soul takes while its owner is not there: it
// acts in the world, plans for itself and remembers, and changes nothing that is the owner's. The command line and the tool server both ask
// `ownerOnly` before a command runs. Some commands refuse inside themselves as well, by names of their own (`away-owner-only`,
// `automation-owner-only`, `wake-owner-only`, ...); `owner.test.mjs` runs every command's forms under an away tag and holds the whole list.

/** Whether this process runs for an away turn: the dispatcher gives its turns these, and nothing else does. */
export const unattended = (env = process.env) => Boolean(env.SOULS_AWAY_TURN_ID || env.SOULS_AWAY_GENERATION);

/** Every daemon request from the CLI carries an away turn's tags. */
export function taggedRequest(req, env = process.env) {
  const turnId = env.SOULS_AWAY_TURN_ID, generation = env.SOULS_AWAY_GENERATION;
  if (!turnId && !generation) return req;
  if (!turnId || !generation) throw Object.assign(new Error('Incomplete away ownership; yield and let the dispatcher retry.'), { code: 'away-ownership' });
  return { ...req, away: { turnId, generation } };
}

const ASK = 'Leave it, and ask your owner in a chat.';
/** The one answer for each of Away's own settings, its switch among them. */
export const awayRefusal = () => ({ ok: false, code: 'away-owner-only', say: `Away settings are the owner's; an away turn cannot change them. ${ASK}` });

/** A command's own words: without the flags that name a home, a Soul or an account. */
function wordsOf(args) {
  const out = [];
  for (let k = 0; k < args.length; k++) if (['--soul', '--home', '--as'].includes(args[k])) k++; else out.push(args[k]);
  return out;
}
const always = () => true, some = (w) => w.length > 0, first = (...names) => (w) => names.includes(w[0]), flag = (...names) => (w) => names.some((n) => w.includes(n));

/** Command → what it would change, and which of its forms (by their words) do; its other forms only read. */
export const OWNER_ONLY = {
  accounts: ['which account this computer uses', flag('--use')],
  adopt: ['which Souls live on this computer', always],
  cast: ['which Souls live on this computer', first('up')],
  dashboard: ['the owner\'s page, which changes settings', (w) => !w.includes('--json')],
  default: ['which Soul commands go to', always],
  direct: ['the owner\'s wishes to a Soul', (w) => w.length > 1],
  doctor: ['the files of this home', flag('--fix', '--drop')],
  export: ['a Soul\'s files and its login', always],
  feedback: ['what is sent to the developers, on the owner\'s yes', (w) => some(w) && w[0] !== 'list'],
  import: ['which Souls live on this computer', always],
  listening: ['the owner\'s answer to live listening', some],
  login: ['the owner\'s login', always],
  logout: ['the owner\'s login', always],
  next: ['who listens for the owner: read with pending', always],
  output: ['how much this computer\'s commands print', some],
  pair: ['which Souls live on this computer', always],
  profile: ['what the owner\'s page shows', some],
  quit: ['whether a Soul\'s client runs', always],
  reap: ['which clients run on this computer', always],
  recordings: ['what is recorded on this computer', (w) => first('on', 'off', 'setup')(w) || w.includes('--limit-mb')],
  report: ['what the owner keeps and has sent', (w) => w[0] === 'delete' || (w[0] === 'case' && w[1] === 'delete')],
  retire: ['which Souls the owner has', always],
  revoke: ['which Souls the owner has', always],
  skill: ['the skill in the owner\'s agent apps', first('install', 'remove')],
  start: ['whether a Soul\'s client runs', always],
  stream: ['who listens for the owner: read with pending', always],
  upgrade: ['the client installed on this computer', always],
};

/** The refusal of `argv` (a command and its words) in an away turn, or null where it may run. */
export function ownerOnly([command, ...args], env = process.env) {
  if (!unattended(env) || !Object.hasOwn(OWNER_ONLY, command ?? '')) return null;
  const [what, changes] = OWNER_ONLY[command];
  return changes(wordsOf(args)) ? { ok: false, code: 'owner-only', detail: `${command} changes ${what}, so it is your owner's alone: an away turn cannot run it. ${ASK}` } : null;
}
