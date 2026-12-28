// soulsimulation/soulsimulation#10029: which command uses which flag. Flags such as `--to` and `--for` are read out of
// any command's words (./request.mjs), so one with no use for them was sent without them: `act wave --to bo` waved at
// nobody in particular. Any flag that is not in a command's row is refused `unknown-flag`, and nothing is sent.

const rows = (table) => Object.fromEntries(Object.entries(table).map(([command, flags]) => [command, flags.split(' ').filter(Boolean)]));
// `--key` goes on the writes the daemon keeps the first answer of (KEYED, ../daemon/intents.mjs)
const WRITE = '--wait --key', READ = '--fresh';
/**
 * Each command's own flags; a row of two words is that command's when the second word follows it. `--soul` goes with every
 * command and `--now "<line>"` with all but those of NO_NOW, so neither is listed (history's `--soul` is its question).
 * `--wait` is also taken by a command that answers at its end without it. docs/commands.md shows the forms.
 */
export const FLAGS = rows({
  ack: '--close',
  act: `--for ${WRITE}`,
  batch: READ,
  browse: `--kind --all --cursor ${READ}`,
  calendar: '',
  'calendar add': '--place --in --for',
  can: '',
  carry: WRITE,
  'carry grip': `--from --out ${WRITE}`,
  'carry offer': `--on ${WRITE}`,
  'carry open': `--to ${WRITE}`,
  'carry to': `--go --via ${WRITE}`,
  catalog: `--cursor ${READ}`,
  consolidate: '--force',
  context: `--cursor --kinds ${READ}`,
  conversations: '',
  converse: '--private --aloud --wait --key',
  digest: '--since --refs --source',
  events: '--since',
  find: `--kinds --path --in --verb --state --limit --ready ${READ}`,
  first: '--why --again --for',
  follow: '--gap --wait',
  give: `--to ${WRITE}`,
  'give accept': WRITE,
  'give decline': WRITE,
  help: '--help',
  here: READ,
  history: '--at --thing --soul --since --until --as',
  inspect: READ,
  invite: '--to',
  join: '--told --wait-in-line --wait',
  leave: '--wait',
  lie: '--key',
  listen: '--follow',
  listening: '',
  look: READ,
  'look set': '--wait',
  memory: '',
  now: '--clear',
  object: '--for --key',
  pair: '--name --within --another --move --look --wait --as',
  part: '--wait',
  'part put': '--joins --wait',
  pending: '--check',
  plan: '--ends --for --refused',
  'plan go': '--skip',
  'plan list': '',
  'plan stop': '',
  pray: '',
  prayers: '',
  presence: '',
  query: `--budget ${READ}`,
  quit: '',
  receipt: '--wait',
  reflex: '',
  'reflex add': '--yes --hours --max',
  remember: '--person --place --goal --self --horizon --metric --next --promise --by --replaces --kept --evidence --correct --closed',
  resolve: `--limit ${READ}`,
  routine: '',
  'routine add': '--item --tell-end --until --missed',
  rule: '',
  'rule add': '--name --tell-end --refused --every --until --missed --hours --max --yes',
  'rule try': '--every',
  say: `--to --gesture --for --shout ${WRITE}`,
  scene: '',
  'scene end': '--good --tokens-from',
  schedule: '',
  'schedule add': '--item --until --missed',
  'set-down': WRITE,
  shout: `--to --gesture --for --shout ${WRITE}`,
  start: '--within',
  stats: '',
  status: '',
  stop: '',
  stream: '--kinds --all --no-hold --hold --heartbeat --next --no-replay',
  together: '--wait',
  wait: '',
  wake: '',
  'wake budget': '--day',
  walk: `--for ${WRITE}`,
  wear: '--key',
  whatson: '--hours',
  whisper: WRITE,
});
/** The flags that stand alone, with no value behind them; and the commands that read one of them with a value (remember's next step). */
const ALONE = new Set(['--again', '--all', '--aloud', '--another', '--check', '--clear', '--closed', '--follow', '--force', '--fresh', '--help', '--hold', '--kinds', '--move', '--next', '--no-hold',
  '--no-replay', '--path', '--private', '--ready', '--refs', '--shout', '--skip', '--tell-end', '--told', '--wait', '--wait-in-line', '--why', '--yes']);
const WITH_VALUE = new Map([['remember', '--next'], ['stream', '--kinds']]);
/** Every flag some command takes, and the command line's own (`next --within`, `--chars`). */
const KNOWN = new Set([...Object.values(FLAGS).flat(), '--soul', '--now', '--chars', '--relay']);
/**
 * Whether `word` is written as a flag: in any case (`--To`), alone or with a value behind an equals sign or a colon, spaces in it or not
 * (`--To="Bo Smith"`, `--to:bo`), and a known one also behind the long dash some programs make of the two short ones. Every such word that
 * no command has taken as its flag is refused: said on as text, it told everybody what was meant for one.
 */
export const isFlagWord = (word) => /^--[a-z][\w-]*([=:][^]*)?$/i.test(word) || KNOWN.has(word.replace(/^[\u2013\u2014]([a-z-]+)([=:][^]*)?$/i, '--$1').toLowerCase());
/**
 * `--to=bo` is `--to bo`, for every flag that takes a value: the two words, wherever it stands. Read as words, `say "hi" --to=bo` told
 * everybody near "hi --to=bo". A flag that takes none (`--wait=3`) and one nobody knows stay as they came, and are refused by name.
 */
export function valuesApart(words) {
  const takes = (flag) => KNOWN.has(flag) && (!ALONE.has(flag) || words.some((w) => WITH_VALUE.get(w) === flag));
  return words.flatMap((word) => {
    const [, flag, value] = /^(--[a-z][a-z-]*)=(.*)$/s.exec(word) ?? [];
    return flag === undefined || !takes(flag) ? [word] : [flag, value];
  });
}
/** The commands that cannot say a `--now` line beside what they do: it was lost. */
const NO_NOW = new Set(['consolidate', 'digest', 'first', 'help', 'listening', 'look set', 'memory', 'pending', 'plan', 'plan go', 'plan list', 'plan stop', 'reflex', 'reflex add',
  'remember', 'routine', 'routine add', 'rule', 'rule add', 'rule try', 'schedule', 'schedule add', 'stream', 'wake', 'wake budget']);

/** The flags that may stand before a command's second word with a value of their own: the value is not that word. */
const BEFORE = new Set(['--on', '--from', '--out', '--go', '--joins', '--via', '--ends', '--hours', '--max', '--day']);
/** The row `words` (the command first) are of, or null when they name no command here. */
export function rowOf(words) {
  const [op = 'status', sub] = words.filter((w, k) => !w.startsWith('--') && !BEFORE.has(words[k - 1])), two = op === 'plan' && sub === undefined ? 'plan list' : `${op} ${sub}`; // a bare `plan` only reads
  return Object.hasOwn(FLAGS, two) ? two : Object.hasOwn(FLAGS, op) ? op : null;
}
/** Where what `flag` was meant for has another form, that form: `why` a refusal ends with. */
function otherForm(row, flag) {
  const op = row.split(' ')[0];
  if (flag === '--for') {
    if (['rule', 'schedule', 'routine'].includes(op)) return 'how long an act lasts is a word of the act: for=<seconds>';
    if (!['calendar', 'invite', 'whatson', 'help', 'status'].includes(op)) return 'an owner\'s message is answered by ack <message id> "<reply>" --close done';
  }
  if (flag === '--to') {
    if (['act', 'walk'].includes(op)) return 'a gesture to somebody: say --to <name> --gesture <g> "<words>"';
    if (['follow', 'whisper'].includes(op)) return `the name stands behind the command: ${op} <name>`;
  }
  if (flag === '--now') return 'send now "<line>" by itself';
  return null;
}
/** The refusal of `flag` by the command of `row`; `form` is the command's one short form, where it has one. */
export function notAFlag(row, flag, form) {
  if (row === 'plan list') return { refused: 'unknown-flag', detail: `${flag}: not a flag of plan; with no step after it, it only shows your plan` };
  const own = FLAGS[row], other = otherForm(row, flag), name = flag.split(/[=:]/)[0], shown = flag.length > 40 ? `${flag.slice(0, 40)}..` : flag;
  if (name !== flag && own.includes(name)) return { refused: 'unknown-flag', detail: `${shown}: not read when written so; write ${name}${ALONE.has(name) ? ' alone, it takes no value' : ' <value>'}` };
  return { refused: 'unknown-flag', detail: `${shown}: ${own.includes(flag) || flag === '--soul' ? 'more than once in' : 'not a flag of'} ${row}; ${form ?? (own.length ? `its own: ${own.join(', ')}` : 'it has none of its own')}${other ? `; ${other}` : ''}` };
}
/** The first of `flags` the command of `row` has no use for, or undefined. */
export const unusedOf = (row, flags) => flags.find((f) => f !== '--soul' && !(f === '--now' ? !NO_NOW.has(row) : FLAGS[row].includes(f)));
