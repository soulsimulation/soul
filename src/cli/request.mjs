// The thin command's words as the request it sends its daemon (part of the thin command, souls.mjs, moved here by
// #6098): the commands (OPS, LOCAL), `requestOf` and the argument forms it reads.

import { readFileSync } from 'node:fs';
import { HOME_COMMANDS, HOME_USAGES } from '../home/commands.mjs';
import { plainName } from '../soul/home.mjs';
import { goTime, pointOf } from '../carry/carry.mjs';
import { placeWords } from '../view/where.mjs';
import { STREAM_ALL, kindsOf } from '../daemon/stream-lines.mjs';
import { durationMs } from './stream.mjs';
import { reflexRequest } from './reflex.mjs';
import { isFlagWord, notAFlag, rowOf, unusedOf, wordsOver } from './command-flags.mjs';
import { MOVED, ruleOf } from './rule.mjs';
import { followArgs } from '../together/follow.mjs';
import { ownerOnly } from '../away/owner.mjs';

export const OPS = [
  'ack',
  'presence',
  'act',
  'batch',
  'browse',
  'calendar',
  'can',
  'carry',
  'catalog',
  'context',
  'conversations',
  'converse',
  'events',
  'give',
  'together',
  'find',
  'follow',
  'history',
  'inspect',
  'join',
  'here',
  'leave',
  'lie',
  'listen',
  'look',
  'now',
  'object',
  'pair',
  'part',
  'pending',
  'plan',
  'pray',
  'prayers',
  'query',
  'quit',
  'receipt',
  'reflex',
  'resolve',
  'say',
  'set-down',
  'shout',
  'start',
  'stats',
  'status',
  'stop',
  'stream',
  'wait',
  'wake',
  'wear',
  'whatson',
  'whisper',
  'invite',
];
/** #3705: today's names, kept: `stop` ends your act (the daemon's op `halt`), `quit` ends the daemon (its op `stop`). */
// 0.134 T1: a touch is offered as a give is, to one body on the open ground; the daemon's give handler sends it.
const RENAMED = { stop: 'halt', quit: 'stop', conversations: 'converse', invite: 'calendar', here: 'look', together: 'give', part: 'carry' };
/** K08: the reads that answer from the copy at once and take `--fresh` (wait for the world first, at most 2 s). */
export const FRESH_READS = ['look', 'here', 'find', 'resolve', 'inspect', 'query', 'catalog', 'context', 'browse', 'batch'];
const CALENDAR_USAGE = 'calendar | calendar add "<title>" --place <placeId> --in <minutes> --for <minutes> ["description"] | calendar interest|not-coming <id>';
/** Commands that read the Soul's own memory in the home and never reach the daemon or a world. */
export const LOCAL = [
  'automation',
  'away',
  'consolidate',
  'digest',
  'first',
  'help',
  'listening',
  'memory',
  'remember',
  'routine',
  'rule',
  'schedule',
];

/** Every word the program reads as its command; any other first word may be a Soul's name (souls#6425). */
export const COMMAND_WORDS = new Set([...OPS, ...LOCAL, ...HOME_COMMANDS, 'next', 'turn', 'direct', 'scene', 'version', 'output', 'shoot', 'view', 'views', 'map', 'upgrade', 'feedback', 'report', 'mcp', 'hook', 'walk', 'develop']);
/**
 * souls#7215: the commands the client answers that `help` does not list, as no page teaches them: the four `rule` took
 * over (each answers one more release with `moved`), the ways to receive that are not `next` or `stream`, the acts
 * that are `act`, and the commands of the machinery an agent never needs.
 */
export const UNLISTED = new Set([...Object.keys(MOVED), 'wait', 'listen', 'events', 'walk', 'lie',
  'browse', 'consolidate', 'daemons', 'digest', 'hook', 'mcp', 'presence', 'reap', 'stats']);

/** The least single-letter slips (a letter more, less or other, or two swapped) that turn `a` into `b`. */
function slips(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
/** Words that are no command here, and the command that does it: `search` is the creator's client's word for `find`. */
const OTHER_WORDS = { search: 'find' };
/** `choices` is a part of an answer, never a command: an agent that read of them asked for them so. */
const CHOICES_ARE = '"choices" is no command: an answer that has several gives them itself, in its `choices`, each ready to send. What is near and what it offers: `look`; anything else: `find <words>`';
/**
 * What an unknown command's refusal says: the word that was not read, then the next step. A slip (one letter, two from
 * six letters on) of a command `help` lists, or of a word of `OTHER_WORDS`: that command, at most three. A command after
 * it: the word may have stood for a Soul's name, so that is said too. Otherwise `help`, and the form of an act, as a verb
 * alone (`sit`) is one. It used to list the commands, which the 200 characters a detail may have cut in the middle, so
 * `say` or `stop` seemed not to exist.
 */
export function unknownCommand(word, rest = []) {
  if (word.toLowerCase() === 'choices') return CHOICES_ARE;
  // Shown without what a terminal obeys or a reader cannot see, and not whole when it is long.
  const text = plainName(word.slice(0, 200), 41), shown = JSON.stringify(text.length > 40 ? `${text.slice(0, 40)}…` : text), said = word.toLowerCase().replace(/^-+/, '');
  const near = [...[...COMMAND_WORDS].filter((c) => !UNLISTED.has(c)).map((c) => [c, c]), ...Object.entries(OTHER_WORDS)]
    .filter(([w]) => Math.abs(w.length - said.length) <= 2) // so a very long word is compared with none
    .map(([w, c]) => [slips(said, w), c]).filter(([n]) => n <= (said.length < 6 ? 1 : 2)).sort(([a], [b]) => a - b)
    .slice(0, 3).map(([, c]) => `\`${c}\``).join(', ');
  if (!word.startsWith('-') && COMMAND_WORDS.has(rest[0])) {
    return near ? `${shown} is no command (the nearest: ${near}), nor the name of one Soul here (\`list\` names them)`
      : `${shown} is no command, nor the name of one Soul here: \`list\` names them`;
  }
  return `${shown} is no command; ${near ? `the nearest: ${near}. ` : ''}\`help\` lists them, and what your Soul does is \`act <verb>:<name or id>\``;
}

/** The commands' own flags (./command-flags.mjs) that name a thing or a Soul and were left out when nothing followed them (soulsimulation/soulsimulation#9872). */
const CARRY_VALUES = ['--on', '--from', '--out', '--go', '--joins', '--via'], OWN_VALUES = { carry: CARRY_VALUES, part: CARRY_VALUES, pair: ['--name'] };
/** A command's form, said with an unknown-flag refusal where the command has one short form. */
/** The words of the commands whose question (`<command> --help`) is answered with them, beside their page. */
export const USAGES = { ...HOME_USAGES, wait: 'wait [<seconds>]: returns when something comes to you, or after 30 s (at most 600)' };
/**
 * soulsimulation/soulsimulation#9437: the words that ask how a command is used: `--help`, `-h`, `--help=…`, in any case.
 * `logout -h` had logged the computer out. As a word of its own it is a question even where it could be text (`say -h`).
 */
export const asksHow = (word) => /^(-h|--help(=.*)?)$/is.test(word);

/** An offer's arguments as `<name>=<value>` words: given so, or as today's one JSON object (`'{"grams":50}'`). */
export function argsOf(words) {
  if (words.length === 1 && words[0].trim().startsWith('{')) {
    let o;
    try { o = JSON.parse(words[0]); } catch { throw Object.assign(new Error('params: a JSON object'), { code: 'object-params' }); }
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw Object.assign(new Error('params: a JSON object'), { code: 'object-params' });
    return Object.entries(o).map(([n, v]) => `${n}=${v}`);
  }
  return words;
}

/** The flags any command's words may hold, anywhere, each with its value (`--missed late <n>m` with two); and those with none. */
export const VALUE_FLAGS = ['--now', '--soul', '--limit', '--since', '--until', '--at', '--thing', '--as', '--missed', '--for', '--close', '--to', '--gesture', '--budget', '--cursor', '--key'];
export const BARE_FLAGS = ['--wait', '--fresh'];
/** The flags whose value is a number, whatever the command. */
const NUMBER_FLAGS = ['--limit', '--budget', '--cursor', '--hours'];
const isNumber = (v) => /^\d+(\.\d+)?$/.test(v);
/** The forms said when a flag's value is missing or is no number: `[code, form]`; another command's is `flag-value` and `<command> --help`. */
const FLAG_FORMS = {
  calendar: ['calendar-usage', CALENDAR_USAGE],
  find: ['flag-value', 'find <words> [--in <place>] [--verb <v>] [--state <word>] [--limit <n>]'],
  first: ['first-usage', 'first [--why] [--again] [--for <message id>]'],
  give: ['flag-value', 'give <thing id> --to <name or body id>'],
  invite: ['invite-usage', 'invite <name or body id> --to <event id>'],
  say: ['flag-value', 'say "<words>" [--to <name>] [--gesture <g>] [--for <message id>] [--shout]'],
  wake: ['wake-usage', 'wake budget <quiet|normal|lively|n> [--day <n>]'],
  whatson: ['whatson-usage', 'whatson [--hours <n>]'],
};
/** Whether `v` is no value: nothing, another flag, or an empty string, which an unset variable leaves. */
const noValue = (v) => v === undefined || /^--[a-z]/i.test(v) || !v.trim();
/**
 * soulsimulation/soulsimulation#9872: the refusal of flag `name` with the value `v`, or null. Sent on without it,
 * `say "hello" --to` spoke to everybody; as no number, `calendar add ... --in 20m` reached the daemon as nothing and
 * began at once.
 */
function badFlag(op, name, v, number) {
  const why = noValue(v) ? `${name} has no value after it` : number && !isNumber(v) ? `${name} takes a plain number, not ${plainName(v.slice(0, 40), 20)}` : null;
  if (!why) return null;
  const [refused, form] = FLAG_FORMS[op] ?? ['flag-value', `\`${op ? `${op} --help` : 'help'}\` shows the form`];
  return { refused, detail: `${why}; nothing was sent. ${form}` };
}
/** A command's words without the flags that carry a value: `{args, opts, asking}`, with `{refused, detail}` for a flag it has no use for or cannot use. */
function takeFlags(argv) {
  const args = [...argv], opts = {}, found = [];
  let bad = null;
  // C14: `--now "<line>"` rides on any daemon command, set after it (today's flag).
  const at = args.indexOf('--now');
  if (at >= 0 && args[0] !== 'now') {
    if (args[at + 1] === undefined || args[at + 1].startsWith('--')) return { refused: 'now-usage', detail: '--now "<one short first-person line, at most 140 characters>"', args };
    opts.now = args[at + 1];
    args.splice(at, 2);
    found.push('--now');
  }
  // #3703: whatson's and calendar's own flags are theirs alone (`remember --place` is another command's).
  // The command stands after any flags in front of it, each with its value (`--soul s_ada find bench --in park`).
  let first = 0;
  while (args[first]?.startsWith('--')) first += VALUE_FLAGS.includes(args[first]) ? 2 : 1;
  const op = args[first], asking = op === 'history';
  // soulsimulation#11826: `history --soul eva --soul <me>`: the one before the command asks, else the last (a wrapper's, put on every command)
  const [one, last] = [args.indexOf('--soul'), args.lastIndexOf('--soul')];
  if (asking && one !== last && !args.includes('--as')) args[one < first ? one : last] = '--as';
  const own = ['whatson', 'calendar'].includes(op) ? ['--hours', '--place', '--in'] : op === 'find' || op === 'resolve' ? ['--in', '--verb', '--state'] : op === 'browse' ? ['--kind'] : [];
  // calendar add's two lengths are minutes; elsewhere `--in` is a place and `--for` a message
  const numbers = op === 'calendar' && args[first + 1] === 'add' ? [...NUMBER_FLAGS, '--in', '--for'] : NUMBER_FLAGS;
  for (const name of [...VALUE_FLAGS.slice(1), ...own]) {
    const k = args.indexOf(name);
    if (k < 0) continue;
    bad ??= badFlag(op, name, args[k + 1], numbers.includes(name));
    found.push(name);
    opts[name.slice(2)] = args[k + 1]; args.splice(k, 2);
    if (name === '--missed' && opts.missed === 'late') { bad ??= badFlag(op, '--missed late', args[k]); opts.missed = `late ${args[k]}`; args.splice(k, 1); }
  }
  // soulsimulation/soulsimulation#10029: a flag this command has no use for was left out, and the rest sent
  const row = rowOf(args);
  const unused = row && unusedOf(row, [...found, ...args.filter((w) => w === '--wait')]);
  return { ...(unused ? notAFlag(row, unused, USAGES[row]) : bad ?? {}), args, opts, asking };
}
/** The commands that read the words behind them themselves, and refuse what they do not know. */
const OWN_READERS = ['first', 'help', 'listening', 'rule'];
/** A word of `rest` that is a flag the command of `row` does not use, or one given again. */
const strayOf = (row, rest) => rest.find((w, k) => isFlagWord(w) && (unusedOf(row, [w]) || VALUE_FLAGS.includes(w) || rest.indexOf(w) < k));
/** The command and its words as `requestOf` finally reads them, whatever flags stood before or between them. */
export function wordsRead(argv) {
  const { args } = takeFlags(argv);
  for (const name of BARE_FLAGS) if (args.includes(name)) args.splice(args.indexOf(name), 1);
  return args;
}
/**
 * soulsimulation/soulsimulation#8804: the one decision whether an away turn may run these words, asked by the command line and the tool server
 * before anything else: of the words as they came (some commands read them so) and as `requestOf` reads them. Its refusal, or null.
 */
export const refusedAway = (argv, env = process.env) => ownerOnly(argv, env) ?? ownerOnly(wordsRead(argv), env);

/**
 * souls#7975, soulsimulation/soulsimulation#8804: a flag any command takes is the same in front of the command as after it: `next` and the
 * other commands handled by their first word read it where it ends up. history's `--soul` is its question, so there it is `--as`. Words with
 * no command after such flags stay as they came.
 */
export function flagsBehind(words) {
  const front = [];
  let k = 0;
  for (; k < words.length && (VALUE_FLAGS.includes(words[k]) || BARE_FLAGS.includes(words[k]));) {
    const n = BARE_FLAGS.includes(words[k]) ? 1 : words[k] === '--missed' && words[k + 1] === 'late' ? 3 : 2, value = words[k + 1];
    if (n > 1 && (value === undefined || value.startsWith(words[k] === '--soul' ? '-' : '--'))) return words;
    front.push(words.slice(k, k + n));
    k += n;
  }
  const command = words[k];
  if (!front.length || command === undefined || command.startsWith('-') || (command === 'now' && front.some(([f]) => f === '--now'))) return words;
  return [command, ...words.slice(k + 1), ...front.flatMap(([f, ...v]) => [f === '--soul' && command === 'history' ? '--as' : f, ...v])];
}

/** This client's commands that take part in something, by the thing's id (`join`, `leave`): as an act too (#8359). */
/** An id, not a name: a short one too, as the pages and tests write it. */
const ID_WORD = /^[0-9a-f]+-\d+$/;
const TAKE_PART = new Set(['join', 'leave']);

/** The daemon request the arguments make, or a refusal by name. */
export function requestOf(argv, env = process.env) {
  if (argv[0] === 'away' && ['snapshot', 'claim', 'confirm', 'release', 'cancel'].includes(argv[1])) {
    const args = [...argv.slice(2)], k = args.indexOf('--soul'), soul = k >= 0 ? args[k + 1] : undefined;
    if (k >= 0) args.splice(k, 2);
    if (argv[1] === 'cancel') {
      if (args.length !== 1 || args[0].startsWith('--')) return { refused: 'away-cancel-usage', detail: 'away cancel <intentionId> --soul <id>' };
      return { soul, req: { op: 'away', do: 'cancel', intentionId: args[0] } };
    }
    const evidence = {};
    for (const key of ['receipt', 'outcome']) {
      const at = args.indexOf(`--${key}`); if (at < 0) continue;
      const value = args[at + 1];
      if (value === undefined || value.startsWith('--') || (key === 'receipt' ? !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) : !value.trim() || value.length > 512 || /[\r\n]/.test(value))) return { refused: 'away-confirm-evidence', detail: '--receipt takes a sequence number; --outcome takes one short line.' };
      evidence[key] = key === 'receipt' ? Number(value) : value; args.splice(at, 2);
    }
    if (args.some((v) => v.startsWith('--'))) return { refused: 'away-usage', detail: 'away confirm <wakeId> [--receipt <sequence>] [--outcome <line>] --soul <id>' };
    if (argv[1] !== 'snapshot' && (!env.SOULS_AWAY_TURN_ID || !env.SOULS_AWAY_GENERATION)) return { refused: 'away-ownership', detail: 'Only a claimed away turn can confirm or release its wakes.' };
    return { soul, req: { op: 'away', do: argv[1], ...(argv[1] === 'snapshot' ? {} : { turnId: env.SOULS_AWAY_TURN_ID, generation: env.SOULS_AWAY_GENERATION, wakeIds: args, ...evidence }) } };
  }
  if (argv[0] === 'away') return { local: 'away', args: argv.slice(1) };
  // souls#7175: `find --ready <words>` is `resolve <words>`: each thing meant with its place, state and acts
  if (argv[0] === 'find' && argv.includes('--ready')) return requestOf(['resolve', ...argv.slice(1).filter((w) => w !== '--ready')], env);
  // soulsimulation/soulsimulation#8359: `act join <id>` or `act "join <id>"` (the join `whatson` and `look` name, sent
  // through act, as every chat did after `whatson`) is that join, and `act leave <id>` that leave: a command of this
  // client that takes part, with the thing it names, is that command, never an act on a thing by those words.
  if (argv[0] === 'act' && typeof argv[1] === 'string' && TAKE_PART.has(argv[1].trim().split(/\s+/)[0])) {
    const words = argv[1].trim().split(/\s+/), args = [...words.slice(1), ...argv.slice(2)];
    if (args[0] !== undefined && !args[0].startsWith('--')) return requestOf([words[0], ...args], env);
  }
  // K29: everything automatic in one view, one budget, and one pause.
  if (argv[0] === 'automation') return { local: 'automation', args: argv.slice(1) };
  // An exact act never adds preparation, fallback, status writes or join choreography.
  if (argv[0] === 'act' && argv.includes('--request-json')) {
    const args = [...argv], k = args.indexOf('--soul'), soul = k >= 0 ? args[k + 1] : undefined;
    const invalid = () => ({ refused: 'act-request-json', detail: 'act --request-json <JSON object with exactly op: act, verb, target, params> [--soul <id>]' });
    if (k >= 0) {
      if (!soul || soul.startsWith('--')) return invalid();
      args.splice(k, 2);
    }
    const wait = args.indexOf('--wait');
    if (wait >= 0) args.splice(wait, 1);
    if (args.length !== 3 || args[1] !== '--request-json') return invalid();
    const decimal = raw => {
      const [base, exponent = '0'] = raw.toLowerCase().split('e'), digits = base.replace('.', '');
      const coefficient = digits.replace(/^(-?)0+/, '$1').replace(/0+$/, '');
      const fraction = base.includes('.') ? base.length - base.indexOf('.') - 1 : 0;
      return !coefficient || coefficient === '-' ? '0' : `${coefficient}e${BigInt(exponent) - BigInt(fraction) + BigInt(digits.length - digits.replace(/0+$/, '').length)}`;
    };
    let req;
    try {
      req = JSON.parse(args[2], (_key, value, context) => {
        if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0) || (Number.isInteger(value) && !Number.isSafeInteger(value))
          || decimal(context.source) !== decimal(JSON.stringify(value)))) throw new Error('inexact number');
        return value;
      });
    } catch { return invalid(); }
    if (!req || Array.isArray(req) || typeof req !== 'object'
      || Object.keys(req).sort().join(',') !== 'op,params,target,verb'
      || req.op !== 'act' || typeof req.verb !== 'string' || !req.verb.trim()
      || (req.target !== null && (typeof req.target !== 'string' || !req.target.trim()))
      || !req.params || Array.isArray(req.params) || typeof req.params !== 'object'
      || Object.keys(req.params).some(key => !/^(0|[1-9]\d*)$/.test(key))) return invalid();
    return { soul, req, wait: true, exact: true };
  }
  // `revoke Ivy Bell` with no quotes would end Ivy: a word too many is refused here too
  if (HOME_COMMANDS.includes(argv[0])) return wordsOver(argv[0], argv.slice(1)) ?? { home: argv[0], args: argv.slice(1) };
  // #5950, #5951: a note or a session report to the Souls developers, by the Soul's own token (`../feedback/`); no daemon
  // needed.
  if (argv[0] === 'feedback' || argv[0] === 'report') {
    const at = argv.indexOf('--soul');
    return { [argv[0]]: at < 0 ? argv.slice(1) : argv.slice(1).filter((_, k) => k + 1 !== at && k + 1 !== at + 1), named: at < 0 ? undefined : argv[at + 1] };
  }
  const taken = takeFlags(argv), { args, opts } = taken;
  if (taken.refused) return { refused: taken.refused, detail: taken.detail };
  // history's --soul is its question; --as is the Soul asking.
  const asking = taken.asking;
  if (asking) [opts.of, opts.soul] = [opts.soul, opts.as];
  // FOR-FABLE 14: `walk <x>,<z> [<fallback>...]` is `act walk:<x>,<z> ...`: a walk to that point, metres. soulsimulation/soulsimulation#9535:
  // any other words are one place, by its name or by a side of a thing (`walk 2 m left of the bench`).
  if (args[0] === 'walk') {
    const more = args.findIndex((w, k) => k > 0 && /^--|^\w+=|^[a-z_-]+:\S/.test(w)), point = [2, 3].find((k) => args.length >= k && pointOf(args.slice(1, k).join(' '))), end = point ?? (more < 0 ? args.length : more);
    const said = pointOf(args.slice(1, end).join(' '))?.map((v) => v / 1e6).join() ?? args.slice(1, end).join(' '); // two numbers are a point, never a name; // `walk north`: a side of nothing, with no distance, is no place
    if (!said || placeWords(`1 m ${said}`)?.of === 'me') return { refused: 'walk-usage', detail: 'walk <x>,<z> | 2 m left of <thing> | 2 m N | <name> [--wait]: a point in metres (x east, z south), a side of a thing (N, NE .., left, right, in front of, behind), or a place' };
    args.splice(0, end, 'act', `walk:${said}`);
  }
  // D1: `act ... --wait` sends the act, then waits for its receipt's final phase (actEnd). A carry's or a part's step
  // always waits: the next step needs its end (0.135 C, A).
  const waits = (['act', 'set-down'].includes(args[0]) && args.includes('--wait')) || (['carry', 'part'].includes(args[0]) && args[1] !== 'list')
    || (['together', 'give'].includes(args[0]) && args[1] !== 'kinds') || args[0] === 'follow'
    || (args[0] === 'receipt' && args.includes('--wait'));   // souls#7289: wait on an act already sent
  // souls#6416: `pair ... --wait` is pair then start in one process.
  const pairWait = args[0] === 'pair' && args.includes('--wait');
  if (args.includes('--wait')) args.splice(args.indexOf('--wait'), 1);
  // K08 (souls#6058): a read answers at once from the copy, with its age; `--fresh` waits for the world to confirm it
  // first, at most 2 s (the daemon's REFRESH_WITHIN), as every read did before.
  const fresh = args.includes('--fresh');
  if (fresh) args.splice(args.indexOf('--fresh'), 1);
  const [op = 'status', ...rest] = args;
  if (fresh && !FRESH_READS.includes(op)) return { refused: 'fresh-usage', detail: `--fresh goes on a read: ${FRESH_READS.join(', ')}` };
  // souls#6930: a flag the command does not read is refused by name here; sent on, it reached the daemon as nonsense
  // (`wait --seconds 45` asked a NaN-second wait and read as daemon-not-answering).
  const row = OWN_READERS.includes(op) ? null : rowOf(args), stray = row === null ? undefined : strayOf(row, rest);
  if (stray !== undefined) return notAFlag(row, stray, USAGES[row]);
  // and so is a word it does not take: `set-down <held> on <table> x=1` put the thing in the middle and said done
  const over = wordsOver(op, rest);
  if (over) return over;
  // souls#7215: `rule`, the one verb for what happens later: the Soul's schedule here, or a wake rule or a reflex its
  // client keeps (./rule.mjs).
  if (op === 'rule') {
    const r = ruleOf(rest, opts, env);
    if (r.refused) return r;
    return r.req ? { req: r.req, soul: opts.soul } : { ...r, soul: opts.soul };
  }
  if (op === 'schedule') {
    const [sub = 'list', ...more] = rest;
    return { local: op, soul: opts.soul, sub, args: more, until: opts.until, missed: opts.missed };
  }
  // souls#7159: `routine add <name> "<when>" '<step>' ... [--item <calendar id>] [--tell-end]`, `routine`, `routine remove <name>`
  if (op === 'routine') {
    const words = [...rest], tellEnd = words.includes('--tell-end');
    if (tellEnd) words.splice(words.indexOf('--tell-end'), 1);
    const [sub = 'list', ...more] = words;
    return { local: op, soul: opts.soul, sub, args: more, tellEnd, until: opts.until, missed: opts.missed };
  }
  if (op === 'help') {
    // soulsimulation/soulsimulation#9437: `help <command> --help` is what `<command> --help` is read as (`commandFirst`)
    const command = rest.includes('--help'), topic = rest.filter((w) => w !== '--help');
    return { local: op, soul: opts.soul, topic: topic.length ? topic.join(' ') : undefined, ...(command ? { command } : {}) };
  }
  if (op === 'memory' || op === 'remember' || op === 'listening') return { local: op, soul: opts.soul, args: rest };
  // souls#6417: the first walk, made here from the Soul's own copy.
  // souls#7324, souls#7327: `--for <message id>`, an owner's ask with no one end: a new list, sent as one plan for it
  if (op === 'first') {
    const forId = opts.for;
    if (rest.some((w) => !['--why', '--again'].includes(w)) || ('for' in opts && !/^[\w.:][\w.:-]*$/.test(String(forId ?? '')))) return { refused: 'first-usage', detail: 'first [--why] [--again] [--for <message id>]' };
    return { local: op, soul: opts.soul, why: rest.includes('--why'), again: rest.includes('--again'), ...(forId !== undefined ? { forId } : {}) };
  }
  // soulsimulation/soulsimulation#8650: `digest --source <ref>`, the records a digest line's ref names.
  const source = op === 'digest' && rest.includes('--source') ? rest[rest.indexOf('--source') + 1] : undefined;
  if (op === 'digest' && rest.includes('--source') && (source === undefined || source.startsWith('--'))) return { refused: 'digest-usage', detail: 'digest [--since <time>] [--refs] | digest --source <ref>' };
  if (LOCAL.includes(op)) return { local: op, soul: opts.soul, since: opts.since ?? null, refs: rest.includes('--refs'), force: rest.includes('--force'), ...(source !== undefined ? { source } : {}) };
  if (!OPS.includes(op)) return { refused: 'unknown-command', detail: unknownCommand(op, rest) };
  for (const name of OWN_VALUES[op] ?? []) {
    const k = rest.indexOf(name), lost = k < 0 ? null : badFlag(op, name, rest[k + 1]);
    if (lost) return lost;
  }
  const req = { op: RENAMED[op] ?? op };
  if (fresh) req.fresh = true;
  if (op === 'quit') req.quit = true; // the owner's quit: the daemon leaves a marker so Away does not restart it
  if (op === 'presence') {
    const [action = 'hold', sessionId] = rest;
    if (!['hold', 'claim', 'renew', 'release'].includes(action)) return { refused: 'presence-usage', detail: 'presence hold | presence claim|renew|release <sessionId>' };
    Object.assign(req, { do: action, ...(sessionId ? { sessionId } : {}) });
  }
  if (op === 'conversations') req.do = 'list';
  if ((op === 'stop' || op === 'receipt') && rest[0] !== undefined) {
    // soulsimulation/soulsimulation#8391: `receipt <asked>`, the name a command the daemon answered too late printed
    if (op === 'receipt' && /^a-[0-9a-f]{8}$/.test(rest[0])) req.asked = rest[0];
    else if (!/^\d+$/.test(rest[0])) return { refused: `${op}-sequence`, detail: `${op} [<sequence>]: the number act printed as sequence${op === 'receipt' ? ', or the name (a-...) a command not answered in time printed' : ''}` };
    else req.sequence = Number(rest[0]);
  }
  if (op === 'events' && opts.since !== undefined) {
    if (!/^\d+$/.test(opts.since)) return { refused: 'events-since', detail: 'events [--since <cursor>]: the cursor an earlier events answer printed' };
    req.since = Number(opts.since);
  }
  // #3704: today's reads from the copy, several in one call.
  if (op === 'query' || op === 'batch') {
    let list = null;
    try { list = JSON.parse(rest.join(' ')); } catch { /* answered below */ }
    if (!Array.isArray(list)) return { refused: `${op}-form`, detail: op === 'query' ? `query '[{"find":"library"},{"place":"<id>","depth":2},{"kind":"<kind>"}]' [--budget <bytes>]` : `batch '[{"look":{}},{"find":"library"},{"inspect":"<id>"}]'` };
    if (op === 'query') { req.questions = list; if (opts.budget !== undefined) req.budget = Number(opts.budget); }
    else {
      // Each item is a command and its arguments, as on the command line: {"find":"library"} is `find library`.
      req.reads = list.map((item) => {
        const [name, arg] = item && typeof item === 'object' && Object.keys(item).length === 1 ? Object.entries(item)[0] : [null];
        const args = arg == null || (typeof arg === 'object' && !Array.isArray(arg)) ? [] : Array.isArray(arg) ? arg.map(String) : [String(arg)];
        const r = name === 'batch' ? null : requestOf([name, ...args]);
        return r?.req ?? { op: name, refused: r?.refused ?? 'batch-item' };
      });
    }
  }
  // #5926: `--kinds` shows a creator's kind records too, which context and find leave out by default.
  if ((op === 'context' || op === 'find') && rest.includes('--kinds')) { req.kinds = true; rest.splice(rest.indexOf('--kinds'), 1); }
  // souls#6452: `--path` gives each answer its place path ("Eden / Commons / Cafe / counter")
  if (op === 'find' && rest.includes('--path')) { req.path = true; rest.splice(rest.indexOf('--path'), 1); }
  if (op === 'context') { req.words = rest.join(' '); if (opts.cursor !== undefined) req.cursor = Number(opts.cursor); }
  // souls#7175: `resolve <words>` (`find --ready`): the things meant, each ready to act on
  if (op === 'resolve') { req.words = rest.join(' '); for (const k of ['in', 'verb', 'state']) if (opts[k]) req[k] = opts[k]; if (opts.limit) req.limit = Number(opts.limit); }
  if (op === 'find') { req.words = rest.join(' '); if (opts.limit) req.limit = Number(opts.limit); if (opts.in) req.in = opts.in; if (opts.verb) req.verb = opts.verb; if (opts.state) req.state = opts.state; }
  if (op === 'act' || op === 'can') req.acts = rest.map(forSeconds);
  if ((op === 'act' || op === 'object') && opts.for !== undefined) req.for = opts.for;
  // souls#7174: an act not waited for answers at once with its sequence; its end comes to the listener as a line.
  if (op === 'act' && !waits) req.endLine = true;
  if (op === 'inspect') req.this = rest.length ? rest.join(' ') : undefined; // an id, or a name of several words
  // K11: `browse [<id>]` and `catalog`, a page from --cursor.
  if (op === 'browse') {
    if (rest.includes('--all')) { req.all = true; rest.splice(rest.indexOf('--all'), 1); }
    if (rest[0] !== undefined) req.this = rest[0];
    if (opts.kind) req.kind = opts.kind;
  }
  if ((op === 'browse' || op === 'catalog') && opts.cursor !== undefined) req.cursor = Number(opts.cursor);
  if (op === 'object') {
    const [id, action, ...more] = rest;
    let args;
    try { args = argsOf(more); } catch (e) { return { refused: e.code, detail: e.message }; }
    Object.assign(req, { this: id, ...(action !== undefined ? { action, args } : {}) });
  }
  // #3716: put the held thing down where you stand (`here`) or by a thing (`next_to <id>`): the daemon's set-down (#3604).
  if (op === 'set-down') { const [id, word, anchor] = rest; Object.assign(req, { this: id, ...(word ? { word } : {}), ...(anchor ? { anchor } : {}) }); }
  if (op === 'pending' && rest[0] !== '--check') req.list = true;
  if (op === 'whatson' && opts.hours !== undefined) req.hours = Number(opts.hours);
  if (op === 'invite') {
    // soulsimulation/soulsimulation#9132: `invite <soul> --to <event id>`, one Soul to one event
    if (!rest[0] || !opts.to || rest.length > 1) return { refused: 'invite-usage', detail: 'invite <name or body id> --to <event id>   (an event you posted; `calendar` gives its id)' };
    Object.assign(req, { do: 'invite', soul: rest[0], this: opts.to });
  } else if (op === 'calendar') {
    // #3703: the former `calendar add "<title>" --place <id> --in <min> --for <min> ["description"]`; here --for is minutes.
    const [does = 'list', ...words] = rest;
    if (!['list', 'add', 'interest', 'not-coming'].includes(does)) return { refused: 'calendar-usage', detail: CALENDAR_USAGE };
    req.do = does;
    if (does === 'add') Object.assign(req, { title: words[0], ...(words[1] ? { description: words[1] } : {}), place: opts.place, in: Number(opts.in), for_minutes: Number(opts.for) });
    else if (does !== 'list') req.this = words[0];
    if (does === 'add' && (words.length > 2 || !req.title || !req.place || opts.in === undefined || opts.for === undefined)) return { refused: 'calendar-usage', detail: CALENDAR_USAGE };
    if ((does === 'interest' || does === 'not-coming') && !req.this) return { refused: 'calendar-usage', detail: CALENDAR_USAGE };
    delete opts.for;
  }
  if (op === 'ack') {
    if (opts.close !== undefined && !['done', 'failed'].includes(opts.close)) return { refused: 'ack-close', detail: 'ack <message id> "<reply>" --close done|failed' };
    Object.assign(req, { id: rest[0], reply: rest.slice(1).join(' '), ...(opts.close !== undefined ? { close: opts.close } : {}) });
  }
  if (op === 'pair') {
    const n = rest.indexOf('--name');
    if (n >= 0) { req.name = rest[n + 1]; rest.splice(n, 2); }
    // souls#7561: the look a new Soul is born wearing (a preset or a params file, as `look set` takes it)
    const l = rest.indexOf('--look');
    if (l >= 0) {
      const value = rest[l + 1], missing = value === undefined || value.startsWith('--');
      req.look = missing ? '' : value;
      rest.splice(l, missing ? 1 : 2);
    }
    // souls#6416: `--wait` waits here for the answer (`--within`, as start takes it) and starts the Soul; `--another`
    // asks for one more Soul in a world where this home has one already.
    const w = rest.indexOf('--within');
    if (w >= 0 && (!pairWait || !/^\d+$/.test(String(rest[w + 1])))) return { refused: 'pair-usage', detail: 'pair <world url> --name "<Name>" --wait [--within <seconds, 0 to 600>]' };
    if (w >= 0) { req.within = Number(rest[w + 1]); rest.splice(w, 2); }
    for (const flag of ['--another', '--move']) if (rest.includes(flag)) { req[flag.slice(2)] = true; rest.splice(rest.indexOf(flag), 1); }
    // soulsimulation/soulsimulation#10892: the owner's yes left the listener out: kept as their `no` before the client starts
    if (rest.includes('--no-listener')) {
      if (!pairWait) return { refused: 'pair-usage', detail: 'pair <world url> --name "<Name>" --wait --no-listener: it goes with --wait' };
      req.noListener = true; rest.splice(rest.indexOf('--no-listener'), 1);
    }
    if (pairWait) req.wait = true;
    if (rest[0] !== undefined) req.url = rest[0];
    if (opts.as !== undefined) req.as = opts.as;
  }
  if (op === 'start') {
    // How long start waits for the answer (default 90 s): for a harness whose commands are stopped sooner, and tests.
    const n = rest.indexOf('--within');
    if (n >= 0 && !/^\d+$/.test(String(rest[n + 1]))) return { refused: 'start-usage', detail: '--within <seconds>: how long start waits here for the answer, 0 to 600' };
    if (n >= 0) req.within = Number(rest[n + 1]);
  }
  if (op === 'pray') req.words = rest.join(' ');
  if (op === 'say' || op === 'shout') {
    // C26: a shout is a say at a raised voice; --to names whom it is for, --gesture what the body does toward them.
    Object.assign(req, { op: 'say', words: rest.filter((w) => w !== '--shout').join(' ') });
    if (op === 'shout' || rest.includes('--shout')) req.loud = true;
    for (const k of ['to', 'gesture']) if (opts[k] !== undefined) req[k] = opts[k];
  }
  if (op === 'now') req.text = rest[0] === '--clear' && rest.length === 1 ? null : rest.join(' ');
  if (op === 'whisper') Object.assign(req, { to: rest[0], words: rest.slice(1).join(' ') });
  if (op === 'lie') req.this = rest[0];
  if (op === 'wear') req.body = rest[0];
  // R5: the owner's wake rules, by name (act-ended, soul-arrives, idle, called) or as a rule's JSON; listen and wait hand them.
  if (op === 'wake') {
    const w = wakeOf(rest);
    if (w.refused) return w;
    // souls#7159: a calendar item followed as a wake rule is a schedule entry on that item: it wakes at the item's start
    // as the world publishes it now (it moves with the item), through the one wake budget
    if (w.do === 'add' && w.rule && typeof w.rule === 'object' && 'item' in w.rule) {
      const { item, why, ...other } = w.rule;
      if (typeof item !== 'string' || Object.keys(other).length) return { refused: 'wake-item', detail: '{"item":"<calendar id>","why":"<words>"}: a calendar item from `calendar`' };
      return { local: 'schedule', soul: opts.soul, sub: 'add', args: ['--item', item, 'wake', typeof why === 'string' && why.trim() ? why.trim() : 'a calendar item you follow starts'] };
    }
    return { req: w, soul: opts.soul };
  }
  // K28: `plan '<step>' ...` sets a plan (one quoted step each); `plan` lists it; `plan go [--skip]`; `plan stop`.
  if (op === 'plan') {
    const words = [...rest], e = words.indexOf('--ends'), skip = words.includes('--skip');
    const ends = e >= 0 ? durationMs(words.splice(e, 2)[1]) : undefined;
    if (ends === null) return { refused: 'plan-ends', detail: '--ends <n>s|m|h' };
    const r = words.indexOf('--refused'), onRefused = r >= 0 ? words.splice(r, 2)[1] : undefined;
    if (r >= 0 && (!['skip', 'wake'].includes(onRefused) || !words.length || ['go', 'stop', 'list'].includes(words[0]))) return { refused: 'plan-refused', detail: 'plan \'<step>\' ... --refused skip: go on past a refused act; --refused wake, or left out: a refused act stops the plan and wakes you' };
    if (words.includes('--tell-end')) words.splice(words.indexOf('--tell-end'), 1); // soulsimulation#11826: a rule's flag; a plan's end is told always
    const [first] = words;
    if (first === undefined || first === 'list') return { req: { op: 'plan', do: 'list' }, soul: opts.soul };
    if (first === 'go' && words.length === (skip ? 2 : 1)) return { req: { op: 'plan', do: 'go', skip }, soul: opts.soul };
    if (first === 'stop' && words.length === 1) return { req: { op: 'plan', do: 'stop' }, soul: opts.soul };
    // souls#7174: `--for <message id>`: the plan serves that message (an owner's new ask replaces the plan in one
    // command); its end closes it.
    return { req: { op: 'plan', do: 'set', steps: words, ...(ends ? { endsMs: ends } : {}), ...(onRefused === 'skip' ? { refused: onRefused } : {}), ...(opts.for !== undefined ? { for: opts.for } : {}) }, soul: opts.soul };
  }
  // K30: the Soul's reflexes; an add needs the owner's yes and is refused with the question to ask.
  if (op === 'reflex') {
    try { return { req: reflexRequest(rest, env), soul: opts.soul }; } catch (e) { return { refused: e.code ?? 'reflex-usage', detail: e.message, ...(e.ask ? { ask: e.ask } : {}) }; }
  }
  // G3: `look set <preset | params file>` is the Soul's own `life:look`, waited for like `act --wait`.
  if (op === 'look' && rest[0] === 'set') {
    // soulsimulation#11615: `--rejoin` takes a worn body off for the look: the Soul leaves and joins again.
    const words = rest.slice(1).filter((w) => w !== '--rejoin'), rejoin = words.length < rest.length - 1;
    const look = lookParams(words[0]);
    if (look.refused) return look;
    return { req: { op: 'look-set', params: look.params, ...(rejoin ? { rejoin: true, as: words[0] } : {}) }, soul: opts.soul, wait: true };
  }
  if (op === 'look' && rest[0] !== undefined) req.this = rest[0]; // E303: `look <assembly id>`
  if (op === 'converse') {
    const words = rest.filter((w) => w !== '--private' && w !== '--aloud');
    const [does = 'list', who, ...said] = words;
    // #8720: --private and --aloud choose how a turn is said; on any other converse command they would do nothing
    if (does !== 'say' && (rest.includes('--private') || rest.includes('--aloud'))) {
      return { refused: 'converse-flag-on-say', detail: '--private and --aloud go with converse say <conversation id> "<text>" only; a start\'s opening line goes to that Soul alone' };
    }
    Object.assign(req, { do: does, ...(rest.includes('--private') ? { private: true } : {}), ...(rest.includes('--aloud') ? { aloud: true } : {}) });
    if (does === 'start') req.with = who;
    else if (who !== undefined) req.conversation = who;
    if (said.length) req.words = said.join(' ');
  }
  if (op === 'give') {
    // 0.133 R4: give <thing id> --to <body id>, or give accept|decline <offer id>.
    const answers = rest[0] === 'accept' || rest[0] === 'decline';
    if (rest.length > (answers ? 2 : 1) && (answers || !rest.every((w) => /^[\p{L}\p{N}'’_.-]+$/u.test(w) && !ID_WORD.test(w)))) return { refused: 'give-usage', detail: `${FLAG_FORMS.give[1]} | give accept|decline <offer id>` }; // a word too many was left out
    if (answers) Object.assign(req, { do: rest[0], offer: rest[1] });
    else Object.assign(req, { do: 'offer', thing: rest.length > 1 ? rest.join(' ') : rest[0], to: opts.to });
  }
  // #5375: join <activity id> [<place> | any]: walks to the place and joins there, in one call (together/join.mjs).
  // souls#7922: `--told`: the owner told this Soul to go and do it; a plain join then takes a lead nobody holds
  if (op === 'join') {
    // soulsimulation/soulsimulation#9143: `--wait-in-line`: at a full role, stand in line for it (together/line.mjs)
    const told = rest.includes('--told'), wait = rest.includes('--wait-in-line'), words = rest.filter((w) => w !== '--told' && w !== '--wait-in-line');
    // soulsimulation/soulsimulation#12147: by name, in as many words as it has; after one in quotes the last word is the place; without them only
    // a last `any` or `down` is (which other last word is one, the thing's own places say: `joinNamed`)
    if (words.length > 1 && !ID_WORD.test(words[0])) {
      const last = words.at(-1), place = !/\s/.test(last) && (['any', 'down'].includes(last) || words.some((w) => /\s/.test(w)));
      words.splice(0, words.length, (place ? words.slice(0, -1) : words).join(' '), ...(place ? [last] : []));
    }
    if (words[0] === undefined || words.length > 2) return { refused: 'join-usage', detail: 'join <activity id | its name | "Ada\'s rack"> [<place> | any] [--told] [--wait-in-line]: `look` lists the open ones near (to_join), each with its command' };
    Object.assign(req, { activity: words[0], ...(words[1] !== undefined ? { place: words[1] } : {}), ...(told ? { told: true } : {}), ...(wait ? { wait: true } : {}) });
  }
  // #5673, souls#6477: leave [<id> | <its name>]: what this Soul joined, by its own leave (together/join.mjs); none: the one it is in.
  if (op === 'leave') {
    if (rest.length > 1 && rest.some((w) => /^[0-9a-f]{32}-\d+$/.test(w))) return { refused: 'leave-usage', detail: 'leave [<id> | <its name>]: what you joined; none: the one thing you are in (`look` shows it)' };
    Object.assign(req, { op: 'join', ...(rest.length ? { activity: rest.join(' ') } : {}), leave: true });
  }
  // souls#7183: follow <name or body id> [--gap <m>], the world's own standing follow.
  if (op === 'follow') {
    const f = followArgs(rest);
    if (f.refused) return f;
    Object.assign(req, f);
  }
  if (op === 'together') {
    // 0.134 T1: together offer <touch> <body id>, or together accept|decline <offer id>.
    if (rest[0] === 'offer') Object.assign(req, { do: 'offer', touch: rest[1], to: rest.length > 3 ? rest.slice(2) : rest[2] });
    else if (rest[0] === 'kinds') req.do = 'kinds';
    else Object.assign(req, { do: rest[0], offer: rest[1] });
  }
  if (op === 'carry' || op === 'part') {
    // 0.135 C, A (carry/carry.mjs): carry offer|accept|decline|leave|grip|lift|to|set-down|list, part take|unseat|put.
    const words = [...rest], flag = (k) => { const i = words.indexOf(k); if (i < 0) return undefined; const v = words[i + 1]; words.splice(i, 2); return v; };
    const on = flag('--on'), from = flag('--from'), out = flag('--out'), go = flag('--go'), joins = flag('--joins'), via = flag('--via');
    if (go !== undefined && !Number.isFinite(goTime(go))) return { refused: 'carry-go', detail: '--go <hh:mm:ss UTC | ISO time | Unix ms>: the moment every carrier sets off' };
    const [does, a, b, c] = words;
    Object.assign(req, { op: 'carry', do: does });
    // #5067: part raise <crew> <part> [<bay> <slot>]; part lower <crew> [<part>] [toward x,z]; part put ... --joins a,b
    if (op === 'part') {
      const more = words.slice(4).filter((w) => w !== 'toward');
      Object.assign(req, { kind: 'part', crew: a, ...(does === 'put' ? { into: b, slot: c, ...(joins !== undefined ? { joins } : {}) }
        : does === 'raise' ? { part: b, ...(c !== undefined ? { into: c, slot: words[4] } : {}) }
        : does === 'lower' ? { part: b === 'toward' ? undefined : b, toward: c === 'toward' ? more[0] : c } : { part: b }) });
    }
    else if (does === 'offer') Object.assign(req, { to: words.slice(1), ...(on !== undefined ? { on } : {}) });
    // #5375: carry open <load> --to <bay> <slot> (`--to` is read with the other flags above).
    else if (does === 'open') {
      if (a === undefined || opts.to === undefined || b === undefined) return { refused: 'carry-usage', detail: 'carry open <load> --to <bay> <slot>: opens a crew at the load\'s front with that slot as its goal' };
      Object.assign(req, { load: a, bay: opts.to, slot: b });
      delete opts.to;
    }
    else if (does === 'grip') Object.assign(req, { thing: a, end: b === 'side' && c !== undefined ? `side${c}` : b, ...(b !== 'side' && c !== undefined ? { n: c } : {}), ...(from !== undefined ? { from } : {}), ...(out !== undefined ? { out } : {}) });
    else if (does === 'lift') Object.assign(req, { crew: a, load: b });
    else if (does === 'turn') Object.assign(req, { crew: a, deg: b });
    // A place named in words (`carry to <crew> the loading spot`) is one name, with no slot.
    else if (does === 'to' && (b === 'the' || words.length > 4 || placeWords(words.slice(2).join(' ')))) Object.assign(req, { crew: a, where: words.slice(2).join(' '), ...(go !== undefined ? { go: goTime(go) } : {}) });
    else if (does === 'to') Object.assign(req, { crew: a, where: b, ...(c !== undefined ? { slot: c } : {}), ...(go !== undefined ? { go: goTime(go) } : {}) });
    else if (does !== 'list') req.crew = a;
    if (does === 'to' && via !== undefined) req.via = via;
    for (const k of Object.keys(req)) if (req[k] === undefined) delete req[k];
  }
  if (op === 'wait' && rest[0] !== undefined) {
    if (rest.length > 1 || !/^\d+(\.\d+)?$/.test(rest[0])) return { refused: 'wait-usage', detail: USAGES.wait };
    req.seconds = Number(rest[0]);
  }
  if (op === 'listen') {
    if (rest.some((w) => w !== '--follow')) return { refused: 'listen-usage', detail: 'listen [--follow]; to wait a number of seconds: wait <seconds>' };
    if (rest.length) req.follow = true;
  }
  if (op === 'stream') return streamRequest(rest, opts.soul);
  if (op === 'history') {
    for (const [k, v] of [['at', opts.at], ['thing', opts.thing], ['soul', opts.of], ['since', opts.since], ['until', opts.until]]) if (v !== undefined) req[k] = v;
  }
  // #3706: a write sent again with the same --key is one write; the daemon answers the repeat with the first answer.
  if (opts.key !== undefined) req.key = opts.key;
  // soulsimulation/soulsimulation#8101: a say answering the owner's message (`--for <message id>`) is the owner's;
  // the id stays here (the say sent is as before).
  return { req, soul: opts.soul, ...(waits ? { wait: true } : {}), ...(opts.now !== undefined && !LOCAL.includes(op) && op !== 'pending' ? { now: opts.now } : {}),
    ...(req.op === 'say' && opts.for !== undefined ? { forId: opts.for } : {}) };
}

/** R5: `wake` named rules: what each matches. `soul-arrives` is another Soul's move ending near this one (the world's
 *  `souls:move-ended`, which reaches this Soul only from bodies in its view), from anyone or the Soul named. */
export const WAKES = {
  'act-ended': () => ({ when: { event: 'client:act-ended' }, why: 'an act of yours ended' }),
  'soul-arrives': (who) => ({ when: { event: 'souls:move-ended', ...(who ? { from: [who] } : {}) }, why: who ? `${who} arrived near you` : 'a Soul arrived near you' }),
  // The daemon's `client:idle` carries the quiet in seconds (field 1).
  idle: (minutes) => ({ when: { event: 'client:idle', fields: { 1: Number(minutes) * 60 } }, why: `no command for ${minutes} minutes` }),
  // T6 of #5269: an activity opened near this Soul (a crew or an offer proposed), or words heard that say its name.
  called: () => ({ when: { event: ['souls:activity-proposed', 'souls:said'] }, called: true, why: 'an activity opened near you, or your name was said' }),
};
const WAKE_USAGE = "wake | wake add act-ended | wake add soul-arrives [<soul id>] | wake add idle <minutes> | wake add called | wake add '<rule json>' | wake add '{\"item\":\"<calendar id>\"}' | wake try '<rule json>' | wake remove <id> | wake budget <quiet|normal|lively|n> [--day <n>]";

/** R5: the daemon request for `wake` words, or a refusal by name. */
export function wakeOf([what, arg, ...more]) {
  const usage = { refused: 'wake-usage', detail: WAKE_USAGE };
  if (what === undefined || what === 'list') return arg === undefined ? { op: 'wake', do: 'list' } : usage;
  if (what === 'remove') return arg && !more.length ? { op: 'wake', do: 'remove', id: arg } : usage;
  if (what === 'add') {
    if (arg === 'act-ended' && !more.length) return { op: 'wake', do: 'add', rule: WAKES['act-ended']() };
    if (arg === 'called' && !more.length) return { op: 'wake', do: 'add', rule: WAKES.called() };
    if (arg === 'soul-arrives' && more.length <= 1) {
      if (more[0] !== undefined && !/^s_[A-Za-z0-9_-]+$/.test(more[0])) return { refused: 'wake-soul', detail: 'soul-arrives [<soul id, s_...>]' };
      return { op: 'wake', do: 'add', rule: WAKES['soul-arrives'](more[0]) };
    }
    if (arg === 'idle' && more.length === 1) {
      if (!/^\d{1,4}$/.test(more[0]) || Number(more[0]) < 1) return { refused: 'wake-idle-minutes', detail: 'idle <whole minutes, at least 1>' };
      return { op: 'wake', do: 'add', rule: WAKES.idle(more[0]) };
    }
    if (arg?.trim().startsWith('{') && !more.length) {
      try { return { op: 'wake', do: 'add', rule: JSON.parse(arg) }; } catch { return { refused: 'wake-rule-json', detail: 'a rule is one JSON object' }; }
    }
    return usage;
  }
  // souls#6433: what a rule would have cost over the last day; it adds nothing.
  if (what === 'try') {
    if (!arg?.trim().startsWith('{') || more.length) return usage;
    try { return { op: 'wake', do: 'try', rule: JSON.parse(arg) }; } catch { return { refused: 'wake-rule-json', detail: 'a rule is one JSON object' }; }
  }
  if (what === 'budget') {
    const req = { op: 'wake', do: 'budget' }, words = [arg, ...more].filter((w) => w !== undefined);
    for (let k = 0; k < words.length; k++) {
      if (words[k] === '--day') {
        const v = words[++k];
        if (!/^\d+$/.test(v ?? '')) return badFlag('wake', '--day', v, true) ?? usage;
        req.day = Number(v); continue;
      }
      if ('hour' in req) return usage;
      req.hour = /^\d+$/.test(words[k]) ? Number(words[k]) : words[k];
    }
    return 'hour' in req || 'day' in req ? req : usage;
  }
  return usage;
}

/** G3: the humanoid look presets a page composes (`apps/web/src/humanoid/look.ts` PRESETS), by name. */
export const LOOK_PRESETS = ['casual', 'punk', 'woman'];
/** G3: the most bytes a look's params take (`skills::wear::LOOK_MOST`). */
const LOOK_MOST = 2048;

/**
 * G3: a look's params for `look set`: a preset's name gives `{"preset":"<name>"}`; anything else is a file holding one
 * JSON object of core/humanoid@2 params, at most 2 KiB. A refusal by name otherwise, before anything is sent.
 */
export function lookParams(arg, read = (f) => readFileSync(f, 'utf8')) {
  const usage = { refused: 'look-set-usage', detail: `look set <${LOOK_PRESETS.join('|')} | a params .json file> [--rejoin]; to make a look from words or a photo: \`help looks\`` };
  if (!arg) return usage;
  if (LOOK_PRESETS.includes(arg)) return { params: JSON.stringify({ preset: arg }) };
  let text;
  try { text = read(arg); } catch { return usage; }
  let o;
  try { o = JSON.parse(text); } catch { return { refused: 'look-params', detail: 'the file holds one JSON object of look params' }; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { refused: 'look-params', detail: 'the file holds one JSON object of look params' };
  const params = JSON.stringify(o);
  if (Buffer.byteLength(params) > LOOK_MOST) return { refused: 'look-params', detail: `at most ${LOOK_MOST} bytes of params` };
  return { params };
}

/** How long an act's `for=` says, as whole seconds: `60`, `90s`, `2m`, `1h` (`for=1m` is `for=60`); else the word as given. */
export function forSeconds(word) {
  const m = /^for=(\d+)(s|sec|secs|seconds?|m|min|mins|minutes?|h|hours?)?$/i.exec(String(word));
  if (!m) return word;
  const unit = (m[2] ?? 's').toLowerCase()[0];
  return `for=${Number(m[1]) * (unit === 'h' ? 3600 : unit === 'm' ? 60 : 1)}`;
}

const STREAM_USAGE = 'stream [--kinds k,... | --all] [--no-hold] [--heartbeat <25m>] [--next] [--no-replay] | stream stop';
/** #5921: `stream`'s words as its request: `stream stop`, else the stream's own options (`cli/stream.mjs`). */
export function streamRequest(rest, soul) {
  if (rest[0] === 'stop') return rest.length === 1 ? { req: { op: 'stream-stop' }, soul } : { refused: 'stream-usage', detail: STREAM_USAGE };
  const words = [...rest], take = (flag) => { const k = words.indexOf(flag); if (k < 0) return undefined; const v = words[k + 1]; words.splice(k, 2); return v ?? ''; };
  const flag = (f) => { const k = words.indexOf(f); if (k < 0) return false; words.splice(k, 1); return true; };
  const kindsWords = take('--kinds'), beat = take('--heartbeat'), all = flag('--all'), noHold = flag('--no-hold'), hold = flag('--hold');
  const next = flag('--next'), noReplay = flag('--no-replay');
  if (words.length || (all && kindsWords !== undefined) || (hold && noHold)) return { refused: 'stream-usage', detail: STREAM_USAGE };
  const k = kindsOf(kindsWords, all);
  if (k.refused) return k;
  const heartbeatMs = beat === undefined ? null : durationMs(beat);
  if (beat !== undefined && heartbeatMs === null) return { refused: 'stream-heartbeat', detail: '--heartbeat <duration>: 10s to 24h, as 90s, 25m or 1h' };
  // souls#7174: with no --kinds and no --all, only the lines that need a turn (those with a `try`), of every kind
  const turns = !all && kindsWords === undefined;
  return { req: { op: 'stream', stream: { kinds: turns ? STREAM_ALL : k.kinds, hold: !noHold, next, replay: !noReplay, heartbeatMs, ...(turns ? { turns } : {}) } }, soul };
}

/**
 * R15 (#2757): the Soul's schedule, in its memory/schedule.md. Written here, with no daemon and no world; the daemon
 * reads the file when it changes. `add` starts the daemon if the Soul has a token, so the entry runs.
 */
/** #5892: `schedule add --item <calendar id> <do>` is `schedule add "item <calendar id>" <do>`: it follows that item. */
export function scheduleAddArgs(args) {
  const k = args.indexOf('--item');
  return k >= 0 ? [`item ${args[k + 1] ?? ''}`, ...args.filter((_, i) => i !== k && i !== k + 1)] : args;
}
