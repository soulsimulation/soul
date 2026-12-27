// soulsimulation/soulsimulation#11484: a kind of one's own defined and put into the world by one command, and a record
// that may carry its notes.
//
//   god define <record.json> --place (--at x,z | --near <id>) [--facing <id|n|e|s|w>]      define-kit takes the same
//
// - A creator who writes a thing wants to see it stand. `define`, then `place` by the name it answered, was two commands
//   and a wait between them; `make` and `adopt` have always done both. The define goes the way it goes without
//   `--place`; the thing is placed as theirs are (souls-god.mjs placeAdopted), once the world has the kind.
// - The very same record is there already (`kind.collision`): that is no reason not to place it.
// - A line that starts with `//` is a note to whoever reads the record (`help acts` says beside each part what to change
//   there). It is taken out before the record is read, so the page's own text is a record as it stands. A JSON string
//   holds no line break, so such a line is never a part of one.
import { takeOpt, usage } from './flags.mjs';

/** A record's text without its notes; a text with none is given back untouched, so its hash stays what it was. */
export const withoutNotes = (text) => (/^[ \t]*\/\//m.test(text) ? text.replace(/^[ \t]*\/\/.*(\r?\n|$)/gm, '') : text);

const HOW = '--place --at x,z (metres on the open ground) or --place --near <id>, and --facing <id|n|e|s|w> with it';
/** `--place --at x,z | --near <id> [--facing w]` taken out of a define's words: `{ at | near, facing? }`, or null. */
export function putOf(words) {
  const k = words.indexOf('--place');
  if (k >= 0) words.splice(k, 1);
  const at = takeOpt(words, '--at'), near = takeOpt(words, '--near'), facing = takeOpt(words, '--facing');
  if (k < 0 && at === undefined && near === undefined && facing === undefined) return null;
  if ((at === undefined) === (near === undefined)) throw usage(HOW);
  const where = facing === undefined ? {} : { facing };
  if (near !== undefined) return { near, ...where };
  const xz = at.split(',').map((v) => (v.trim() === '' ? NaN : Number(v)));
  if (xz.length !== 2 || !xz.every(Number.isFinite)) throw usage(HOW);
  return { at: xz, ...where };
}

/** The answer to a define with a place asked: the define's own, and `placed`, the place's; `place(where)` puts it. */
export async function definedAndPlaced(answer, kind, where, place) {
  const there = answer.code === 'kind.collision';
  if (answer.ok === false && !there) return answer;
  const placed = await place(where), said = there ? { ok: true, kind, already: 'the very same kind was defined before' } : answer;
  // the kind stands, the thing does not: said as a refusal, with what is left to do
  return placed.ok === false ? { ...said, ok: false, code: placed.code, detail: `${kind} is defined; it was not placed: ${placed.detail ?? placed.code}`, placed } : { ...said, placed };
}
