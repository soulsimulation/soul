// The one reader of a creator command's flags. A flag with nothing after it once counted as not given, so
// `select --kind eden:bench --in --remove` left the `--in` out and would have removed every bench in the world
// (soulsimulation/soulsimulation#9877). Such a flag is refused here, for every verb, before anything is sent.

export const usage = (detail) => Object.assign(new Error(detail), { code: 'usage' });

/** Whether `v` is no value: nothing, another flag (`--in`; `-- a title` and `-3,2` are values), or an empty string,
 *  which an unset variable leaves. */
const none = (v, empty) => v === undefined || /^--[a-z]/i.test(v) || (!empty && !String(v).trim());

/** The value after flag `name`, both taken out of `args`; undefined when the flag is not there. With `empty`, an empty
 *  string is a value (`about --what ''` clears it). */
export function takeOpt(args, name, { empty = false } = {}) {
  const k = args.indexOf(name);
  if (k < 0) return undefined;
  if (none(args[k + 1], empty)) throw usage(`${name} has no value after it: give one, or leave ${name} out; nothing was sent`);
  return args.splice(k, 2)[1];
}
/**
 * soulsimulation/soulsimulation#9873: refuses what a command would pass over, once its own flags are taken from `args`: a flag,
 * or a word past the first `most`. `how` is the command's form; `turn`, where `--yaw` was the word, what does turn it.
 */
export function noMore(args, most, how, turn) {
  const flag = args.find((w) => /^--[a-z]/i.test(w)), word = turn && args.includes('--yaw') ? '--yaw' : flag ?? args.slice(most).join(' ');
  if (word) throw usage(`${word.length > 40 ? `${word.slice(0, 40)}..` : word}: not a word it knows here; nothing was sent. ${word === '--yaw' && turn ? turn : how}`);
}
/** The value after each `name`, in order. */
export const takeAll = (args, name) => { const out = []; for (let v; (v = takeOpt(args, name)) !== undefined;) out.push(v); return out; };
