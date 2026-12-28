// What `god <verb> --help` answers: the verb's own forms and what each does, as the list at the top of souls-god.mjs
// has them. An agent that asked for them was refused as if `--help` were a wrong word, and tried forms one by one
// (soulsimulation/soulsimulation#11484, wishes of 27 Dec 2026).

import { readFileSync } from 'node:fs';

let read = null;
/** Each form of the list: `{ verbs, text }`, the text with its lines joined. */
const forms = () => (read ??= listed(readFileSync(new URL('./souls-god.mjs', import.meta.url), 'utf8')));

/** The forms written in `source`'s first comment. */
export function listed(source) {
  const out = [];
  for (const line of source.split('\n')) {
    if (line.startsWith('import ')) break;
    const form = /^\/\/ {3}(?:souls-god\.mjs )?(\S.*)$/.exec(line), more = /^\/\/ {4,}(\S.*)$/.exec(line);
    if (form) out.push(form[1].replace(/ {2,}/g, '   ').trim());
    else if (more && out.length) out[out.length - 1] += ` ${more[1].trim()}`;
    else if (/^\/\/\s*$/.test(line) && out.length) out.push('');
  }
  return out.map((t) => t.replace(/ ?\((?:souls)?(?:soulsimulation\/soulsimulation)?#\d+\)/g, '')).filter((t) => t && !t.startsWith('any of them')).map((text) => ({ verbs: text.split(/\s/, 1)[0].split('|'), text }));
}

/** The words `god <verb> --help` prints, or null for a verb the list does not have. */
export function formsOf(verb) {
  if (!verb) return null;
  // a verb with no line of its own stands in another's: `where ... | clear ... | free ...`
  const own = forms().filter((f) => f.verbs.includes(verb)), said = own.length ? own : forms().filter((f) => f.text.split('| ').slice(1).some((part) => /^[a-z-]*/.exec(part)[0] === verb));
  return said.length ? `${said.map((f) => `god ${f.text}`).join('\n\n')}\n\nLengths are metres, x east, y up, z south; --yaw is radians. \`god check <an edit>\` tries it and makes nothing.\n` : null;
}

/** Whether these words ask for a verb's forms: `--help` or `-h` right after it, or as the last word. */
export const asksForms = (words) => ['--help', '-h'].some((h) => words[0] === h || words.at(-1) === h);
