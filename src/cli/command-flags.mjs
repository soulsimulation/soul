// soulsimulation/soulsimulation#10029: which command uses which flag. Flags such as `--to` and `--for` are read out of
// any command's words (./request.mjs), so one with no use for them was sent without them: `act wave --to bo` waved at
// nobody in particular. Any flag that is not in a command's row is refused `unknown-flag`, and nothing is sent.

import { plainName } from '../soul/home.mjs';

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
  'look set': '--rejoin --wait',
  memory: '',
  now: '--clear',
  object: '--for --key',
  pair: '--name --within --another --no-listener --move --look --wait --as',
  part: '--wait',
  'part put': '--joins --wait',
  pending: '--check',
  plan: '--ends --for --refused --tell-end',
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
  resolve: `--in --verb --state --limit ${READ}`,
  routine: '',
  'routine add': '--item --tell-end --until --missed',
  rule: '',
  'rule add': '--name --tell-end --refused --every --until --missed --hours --max --yes',
  'rule try': '--every',
  'rule day': '--yes',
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
  'remember', 'routine', 'routine add', 'rule', 'rule add', 'rule try', 'rule day', 'schedule', 'schedule add', 'stream', 'wake', 'wake budget']);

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

/**
 * The most words each command takes behind its name, and its form: `set-down <held> on <table> x=1 z=0` was sent without its last two words,
 * and answered done. A row of two words is that command's when the second word follows it, as in FLAGS; `null` is one whose words are free
 * text or a list, or which refuses its own (OWN_WORDS, of the home's). What a third entry says is where the word left over may have been meant for;
 * a fourth, the words that are read wherever they stand and are not counted.
 */
const NAMES = 'what it is: find <words>', QUOTED = 'a name of several words stands in quotes', ONE_SOUL = 'one Soul of several is named in front: <name> <command>', URL = /^https?:\/\//;
export const WORDS = {
  accounts: [0, 'accounts [--use <alias>]'],
  ack: null, act: null,
  adopt: [1, 'adopt <Soul id or grant> [<world url>]', QUOTED, URL],
  batch: null,
  browse: [1, 'browse [<id>]', NAMES],
  calendar: null,
  'calendar interest': [2, 'calendar interest <id>'],
  'calendar list': [1, 'calendar'],
  'calendar not-coming': [2, 'calendar not-coming <id>'],
  can: null, carry: null,
  'carry accept': [2, 'carry accept <offer id>'],
  'carry decline': [2, 'carry decline <offer id>'],
  'carry grip': [4, 'carry grip <thing id> front|back|left|right|side|top|foot [<n>]'],
  'carry leave': [2, 'carry leave <crew id>'],
  'carry lift': [3, 'carry lift <crew id> <load id>'],
  'carry list': [1, 'carry list'],
  'carry open': [3, 'carry open <load id> --to <bay id> <slot>'],
  'carry set-down': [2, 'carry set-down <crew id>', 'to a place first: carry to <crew id> <x>,<z>'],
  'carry turn': [3, 'carry turn <crew id> <degrees>'],
  catalog: [0, 'catalog', 'one kind of thing: find <words> --kinds'],
  consolidate: [0, 'consolidate'],
  context: null,
  conversations: [0, 'conversations'],
  converse: null,
  'converse accept': [2, 'converse accept <conversation id>', 'then converse say <conversation id> "<text>"'],
  'converse decline': [2, 'converse decline <conversation id>', 'words to them: whisper <name> "<words>"'],
  'converse leave': [2, 'converse leave <conversation id>', 'words before you go: converse say <conversation id> "<text>"'],
  'converse list': [1, 'converse list'],
  daemons: [0, 'daemons'],
  default: [1, 'default <Soul id or name>|none', QUOTED],
  digest: [0, 'digest [--since <time>] [--refs] | digest --source <ref>'],
  doctor: [0, 'doctor [--fix [--drop <world>...]]'],
  events: [0, 'events [--since <cursor>]'],
  export: [1, 'export <Soul id or name> --out <folder>', QUOTED],
  find: null, first: null, follow: null, give: null, help: null,
  here: [0, 'here', 'one thing: inspect <id or name>'],
  history: [0, 'history [--at <place>|--thing <id>|--soul <name>]'],
  import: [1, 'import <folder>', 'a path with spaces stands in quotes'],
  inspect: null, invite: null, join: null, leave: null,
  lie: [1, 'lie <bed id>'],
  list: [0, 'list [--account]'],
  listen: null, listening: null,
  login: [0, 'login [<world url>] [--as <alias>]', 'an address begins with https://', URL],
  logout: [0, 'logout [--as <alias>]'],
  look: [1, 'look [<assembly id>]', 'one thing: inspect <id or name>'],
  'look ladder': null,
  'look set': [2, 'look set <preset|params file>'],
  memory: null, now: null, object: null,
  pair: [1, 'pair <world url> --name "<Name>"', QUOTED],
  part: null,
  'part lower': [5, 'part lower <crew id> [<part id>] [toward <x>,<z>]'],
  'part put': [4, 'part put <crew id> <bay id> <slot>'],
  'part raise': [5, 'part raise <crew id> <part id> [<bay id> <slot>]'],
  'part take': [3, 'part take <crew id> <part id>'],
  'part unseat': [3, 'part unseat <crew id> <part id>'],
  pending: [0, 'pending [--check]', ONE_SOUL],
  plan: null,
  'plan list': [1, 'plan list'],
  pray: null,
  prayers: [0, 'prayers', 'to pray: pray "<words>"'],
  presence: null,
  'presence claim': [2, 'presence claim <session id>'],
  'presence hold': [1, 'presence hold'],
  'presence release': [2, 'presence release <session id>'],
  'presence renew': [2, 'presence renew <session id>'],
  query: null,
  quit: [0, 'quit', ONE_SOUL],
  reap: [0, 'reap'],
  receipt: [1, 'receipt [<sequence>]'],
  'recordings off': [1, 'recordings off'],
  'recordings on': [1, 'recordings on [--limit-mb <n>]'],
  reflex: null, remember: null, resolve: null, routine: null, rule: null, say: null,
  retire: [1, 'retire <name|id> [--as <alias>]', QUOTED],
  revoke: [1, 'revoke <name|id> [--as <alias>]', QUOTED],
  schedule: null,
  'schedule list': [1, 'schedule list'],
  'schedule remove': [2, 'schedule remove <id>'],
  'set-down': [3, 'set-down [<held thing> [here|on|next_to] [<thing>]]', 'for one end of a long top, first walk to that end, as in walk 1 m E of <thing id>'],
  shout: null,
  start: [0, 'start [--within <seconds>]', ONE_SOUL],
  stats: [0, 'stats'],
  status: [0, 'status', ONE_SOUL],
  stop: [1, 'stop [<sequence>]', 'another act: act <verb>:<id>, which ends this one'],
  stream: null, together: null,
  'together accept': [2, 'together accept <offer id>'],
  'together decline': [2, 'together decline <offer id>'],
  'together kinds': [1, 'together kinds'],
  'together leave': [2, 'together leave <offer id|word>'],
  'together withdraw': [2, 'together withdraw <offer id|activity>'],
  wait: null, wake: null,
  wear: [1, 'wear <preset>'],
  whatson: [0, 'whatson [--hours <n>]'],
  whisper: null,
};
/** The home's commands that refuse a word they do not know themselves, or take free text. */
export const OWN_WORDS = new Set(['cast', 'dashboard', 'moments', 'news', 'profile', 'recordings', 'skill']);
/** The flags of a command's own whose value stands behind them in its words, beside BEFORE. */
const VALUED = new Set([...BEFORE, '--name', '--look', '--within', '--source', '--gap', '--as', '--use', '--limit-mb', '--seconds', '--page', '--time', '--ago', '--device', '--label', '--soul']);
/** The refusal of words behind command `op` that it does not take (`rest`, the words as they were read), or null: nothing it was told is left out of what is sent. */
export function wordsOver(op, rest) {
  const last = rest.indexOf('--drop'), own = last < 0 ? rest : rest.slice(0, last); // `--drop` takes every word behind it
  const words = own.filter((w, k) => !w.startsWith('--') && !VALUED.has(own[k - 1]) && w.trim()), two = `${op} ${words[0]}`;
  const row = Object.hasOwn(WORDS, two) ? two : op, [most, form, other, free] = WORDS[row] ?? [Infinity], over = words.filter((w) => !free?.test(w)).slice(most);
  if (!over.length) return null;
  const said = over.join(' '), shown = plainName(said.slice(0, 80), 40);
  return { refused: 'unknown-word', detail: `${JSON.stringify(shown)}: not a word ${row} takes; nothing was sent. ${form}${other ? `; ${other}` : ''}` };
}
