// What a creator's refusal says to do next, where a line by its code alone led nowhere: a word `help` has no page for, a
// file that is not JSON, a section a kind of one's own cannot have, and a word typed where an id goes
// (soulsimulation/soulsimulation#11484, the run through the whole guide of 28 Dec 2026).

import { commandName } from '../cli/command-names.mjs';
import { distance } from './things.mjs';

const PAGES_NAMED = 3, WORDS_MOST = 60;
const near = (a, b) => a === b || `${a}s` === b || a === `${b}s`;
/** `no page "x"`, and where to look: the page whose name is all but that word, else those that use it most. `pages`: `[name,
 *  its text]`, in the order they are asked, a name one time. */
export function noPage(asked, pages) {
  const word = String(asked).trim(), low = word.toLowerCase(), said = `no page ${JSON.stringify(word.slice(0, WORDS_MOST))}`;
  const same = pages.find(([name]) => near(low, name));
  if (same) return `${said}: \`help ${same[0]}\` is the nearest`;
  if (!/[\p{L}\p{N}]/u.test(low)) return said;
  const whole = new RegExp(`(?<![\\p{L}\\p{N}_])${low.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(/(?<=[\p{L}\p{N}]{2})s$/u, '')}s?(?![\\p{L}\\p{N}_])`, 'giu');
  const using = pages.map(([name, text]) => [name, text?.match(whole)?.length ?? 0]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, PAGES_NAMED);
  return using.length ? `${said}: pages that use it: ${using.map(([name]) => `\`help ${name}\``).join(', ')}` : `${said}, and none uses that word`;
}

/** Why `text`, given as `named`, is not JSON, by the error `e` of its reader: the line and the sign, or, where the reader gives none, its words. */
export function notJson(named, text, e) {
  // its lines are counted as its file has them: a `//` line is read as an empty one, not left out
  const read = text.replace(/^[ \t]*\/\/.*$/gm, '');
  if (read !== text) { text = read; try { JSON.parse(read); } catch (again) { e = again; } }
  const said = String(e?.message ?? ''), at = Number(/at position (\d+)/.exec(said)?.[1] ?? NaN), open = /end of JSON/i.test(said) || at >= text.trimEnd().length;
  const lines = text.slice(0, at).split('\n'), why = open ? 'it ends before it is whole' : at >= 0 ? `line ${lines.length}, sign ${lines.at(-1).length + 1}` : said.replace(/\s+/g, ' ').replace(/ is not valid JSON$/, '').slice(0, 120);
  return { detail: `${/^\s*[{[]/.test(named) ? 'the record' : named} is not JSON: ${why}`, fix: open ? 'close what is open at its end, then send the same again' : 'mend it there (often a comma too many or missing, or a quote), then send the same again' };
}

/** The sections of a record of one's own (replica `kinds/defined.rs` SECTIONS), and those that only the library's have. */
const SECTIONS = ['from', 'format', 'kind', 'owner', 'state', 'links', 'points', 'slots', 'children', 'geometry', 'motion', 'loose', 'forms', 'roles', 'looks', 'text', 'card', 'howtos'];
const THE_LIBRARYS = ['areas', 'stock', 'closed', 'ride']; // a building's and a vehicle's have words of their own
const meant = (key) => SECTIONS.map((s) => [s, distance(key.toLowerCase(), s)]).filter(([s, d]) => d <= 2 && d < s.length / 2).sort((a, b) => a[1] - b[1])[0]?.[0];

/** What an id looks like: a node's, a Soul's (`s_`), a creator's (`c_`), or its number alone. */
const LIKE_AN_ID = /^(?:(?:[a-z]_)?[0-9a-f]{32}[.-]\d+|\d+)$/i;

/** What to do about `out`, or null: `prefix` is this client's own command. */
export function leads(out, prefix) {
  const detail = String(out?.detail ?? '');
  const section = out?.code === 'kind.invalid' && /a creator's kind has no (\w+) section/.exec(detail)?.[1];
  if (THE_LIBRARYS.includes(section)) return `take \`${section}\` out of the record. A thing like one of the library, without what only the library has: \`${prefix} god make --name mine:<name> --like <its kind>\`, which writes the record to go on from`;
  const as = section && meant(section);
  if (as) return `is \`${section}\` its \`${as}\`? Name it so, with what it holds. The sections of a record: ${SECTIONS.join(', ')}`;
  // the word itself, where it was typed for an id: a kind's or a thing's name, never an id that is gone
  const name = out?.code === 'edit.node-missing' && /^(.+?) is not (?:in the copy|a thing in the copy)(?:[.;]|$)/s.exec(detail)?.[1];
  if (name && name.length <= WORDS_MOST && !LIKE_AN_ID.test(name) && name !== 'undefined') return `it is no id: \`${prefix} god search ${commandName(name)}\` gives the ids of the things here by that name or kind`;
  const typed = out?.code === 'edit.batch' && /^(.+) is not an id$/s.exec(detail)?.[1];
  if (typed) return /[\p{L}]/u.test(typed) && typed !== 'undefined' ? `an id goes there: \`${prefix} god search ${commandName(typed)}\` gives that of a thing here by its name` : `an id goes there, whole, as \`${prefix} god search <its name>\` gives it`;
  return null;
}
