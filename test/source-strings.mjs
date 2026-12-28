// The words a source file prints, for the rows that hold printed commands to the client's own reader: the Soul's
// (`src/daemon/printed-commands.test.mjs`) and the creator's (`src/creator/printed-commands.test.mjs`).

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const under = (dir, ext) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? under(join(dir, e.name), ext) : e.name.endsWith(ext) ? [join(dir, e.name)] : []));
export const HOLE = '\u0000';
/** The fixed words the source names (`LINE_FLAG`): a line that prints one prints its value. */
const CONSTS = new Map(under(join(ROOT, 'src'), '.mjs').flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/^(?:export )?const ([A-Z][A-Z_]+) = '([^'\n]*)'/gm)].map((m) => [m[1], m[2]])));

/** Every string of a source file, comments and patterns apart: `{text, line, before}`, a template's `${…}` as HOLE and
 *  its own strings beside it; `before`, the code just ahead of it. */
export function stringsOf(src) {
  const out = [];
  let i = 0, line = 1, last = '';
  const take = (n = 1) => { for (const c of src.slice(i, i + n)) if (c === '\n') line++; i += n; };
  const code = (inside) => {
    for (let depth = 0; i < src.length;) {
      const c = src[i], two = src.slice(i, i + 2);
      if (/\s/.test(c)) { take(); continue; }
      if (two === '//') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (two === '/*') { take(src.indexOf('*/', i + 2) + 2 - i); continue; }
      if (c === '/' && (!/[\w)\]$]$/.test(last) || /\b(return|typeof|case|of|in)$/.test(last))) { // a pattern
        for (let set = false, first = true; first || src[i] !== '/' || set; first = false) { if (src[i] === '\\') i++; else if (src[i] === '[') set = true; else if (src[i] === ']') set = false; i++; }
        i++; last = ')'; continue;
      }
      if (c === '\'' || c === '"' || c === '`') {
        const at = { text: '', line, before: last };
        for (take(); src[i] !== c;) {
          if (src[i] === '\\') { at.text += src[i + 1] === 'n' ? '\n' : src[i + 1]; take(2); }
          else if (c === '`' && src.startsWith('${', i)) { take(2); last = ''; const from = i; code(true); at.text += CONSTS.get(src.slice(from, i - 1)) ?? HOLE; }
          else { at.text += src[i]; take(); }
        }
        take(); out.push(at); last = ')'; continue;
      }
      if (c === '{') depth++;
      if (c === '}' && depth-- === 0 && inside) { take(); return; }
      const word = /^[\w$]+/.exec(src.slice(i, i + 80))?.[0] ?? c;
      last = `${last}${/[\w$]$/.test(last) && /^[\w$]/.test(word) ? ' ' : ''}${word}`.slice(-40);
      i += word.length;
    }
  };
  code(false);
  return out;
}
