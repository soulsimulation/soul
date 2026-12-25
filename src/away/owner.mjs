// soulsimulation/soulsimulation#8804: what only the owner may do. An away turn is a turn the Soul takes while its owner is not there: it
// acts in the world, plans for itself and remembers, and changes nothing that is the owner's. The command line and the tool server both ask
// `ownerOnly` (through `refusedAway`, `../cli/request.mjs`) before a command runs. Some commands refuse inside themselves as well, by names of their own (`away-owner-only`,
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

/** A command's own words: without the flags that name a home, a Soul or an account, each with its value (a value is never another flag). */
function wordsOf(args) {
  const out = [];
  for (let k = 0; k < args.length; k++) if (!['--soul', '--home', '--as'].includes(args[k])) out.push(args[k]); else if (!args[k + 1]?.startsWith('--')) k++;
  return out;
}
const always = () => true, some = (w) => w.length > 0, first = (...names) => (w) => names.includes(w[0]), flag = (...names) => (w) => names.some((n) => w.includes(n));

/** The words that are no flag: where a command reads its verb past any flag before it. */
const said = (w) => w.filter((x) => !x.startsWith('--'));

/** Command → what it would change, which of its forms (by their words, and by all that was typed) do, and the refusal's name where it is not `owner-only`; its other
 *  forms only read. */
export const OWNER_ONLY = {
  accounts: ['which account this computer uses', flag('--use')],
  automation: ['what Souls do by themselves', (w) => first('pause', 'resume', 'budget', 'share')(w) || (w[0] === 'startup' && w.length > 1), 'automation-owner-only'],
  adopt: ['which Souls live on this computer', always],
  away: ['Away', (w) => some(w) && !first('status', 'snapshot', 'confirm', 'release')(w), 'away-owner-only'],
  cast: ['which Souls live on this computer', first('up')],
  dashboard: ['the owner\'s page, which changes settings', (w) => !w.includes('--json')],
  default: ['which Soul commands go to', always],
  // one word is the Soul whose wishes are read; with a Soul named in front (soulsimulation#9535), a word that is not that Soul may be a wish
  direct: ['the owner\'s wishes to a Soul', (w, typed) => w.length > 1 || (w.length === 1 && typed.includes('--soul') && w[0] !== typed[typed.indexOf('--soul') + 1])],
  doctor: ['the files of this home', flag('--fix', '--drop')],
  export: ['a Soul\'s files and its login', always],
  feedback: ['what is sent to the developers, on the owner\'s yes', (w, typed) => (some(w) && w[0] !== 'list') || typed.includes('--as')], // (it sends every word it does not know)
  import: ['which Souls live on this computer', always],
  listening: ['the owner\'s answer to live listening', some],
  login: ['the owner\'s login', always],
  logout: ['the owner\'s login', always],
  develop: ['what the owner works on outside the world: Souls itself', always, 'develop-owner-only'], // soulsimulation/soulsimulation#8641
  next: ['who listens for the owner: read with pending', always],
  output: ['how much this computer\'s commands print', some],
  pair: ['which Souls live on this computer', always],
  profile: ['what the owner\'s page shows', some],
  presence: ['whether the owner is here', always, 'away-owner-only'],
  quit: ['whether a Soul\'s client runs', always],
  reap: ['which clients run on this computer', always],
  recordings: ['what is recorded on this computer', (_w, typed) => flag('on', 'off', 'setup', '--limit-mb')(typed)], // (its verb may stand behind any flag, and behind a page's or a day's value)
  report: ['what the owner keeps and has sent', (w) => first('send', 'delete')(said(w)) || (said(w)[0] === 'case' && ['keep', 'delete'].includes(said(w)[1])), (w) => (said(w)[0] === 'send' ? 'report-owner-only' : said(w)[1] === 'keep' ? 'case-owner-only' : 'owner-only')],
  retire: ['which Souls the owner has', always],
  revoke: ['which Souls the owner has', always],
  scene: ['the owner\'s scene, every Soul\'s part of it', always],
  skill: ['the skill in the owner\'s agent apps', first('install', 'remove')],
  start: ['whether a Soul\'s client runs', always],
  stream: ['who listens for the owner: read with pending', always],
  turn: ['who takes a chat\'s turn: read with pending', always, 'turn-owner-only'],
  upgrade: ['the client installed on this computer', always],
};

/** The refusal of `argv` (a command and its words) in an away turn, or null where it may run. */
export function ownerOnly([command, ...args], env = process.env) {
  if (!unattended(env) || !Object.hasOwn(OWNER_ONLY, command ?? '')) return null;
  const [what, changes, code = 'owner-only'] = OWNER_ONLY[command];
  const words = wordsOf(args);
  if (!changes(words, args)) return null;
  return command === 'away' ? awayRefusal() : { ok: false, code: typeof code === 'function' ? code(words) : code, detail: `${command} changes ${what}, so it is your owner's alone: an away turn cannot run it. ${ASK}` };
}
