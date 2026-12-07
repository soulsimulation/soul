// souls#6579: the god's command answers in the one shape. Every command its client prints starts with the words the
// agent typed the client by (`commandPrefix()`, souls#6415) and ` god`; no string spells a file name itself, and no
// printed command has `cd`, `&&`, a pipe, a redirect, an environment prefix or `--home`. The scan reads every string
// literal in src/creator/*.mjs (tests aside, comments aside) and the creator's pairing words; three answers are read
// whole with a prefix this test gives. The prefix is set before the modules load: FIX and CREATOR_WORDS are built once.

import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const PREFIX = 'node souls/soul.mjs'; // the fallback folder's prefix: not the shape a constant would print
process.env.SOULS_COMMAND = PREFIX;
const { FIX } = await import('./souls-god.mjs');
const { CREATOR_WORDS } = await import('../pair/here.mjs');

const here = dirname(fileURLToPath(import.meta.url));
/** A file name written as a command: the old prefixes, or the god's own file followed by its words. */
const SPELLED = [/\bnode soul\.mjs\b/, /\bnode eden\.mjs\b/, /\bsouls-god\.mjs\s/];

/** Every string literal of `src` (quoted, or a template's text with each `${...}` left out), comments skipped. */
function literals(src) {
  const out = [];
  let i = 0, prev = '';
  const regexMay = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || /\b(return|typeof|case|in|of)$/.test(prev);
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && d === '*') { i = src.indexOf('*/', i + 2) + 2; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1, s = '';
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') { s += src[j + 1]; j += 2; } else s += src[j++]; }
      out.push(s); i = j + 1; prev = 'x'; continue;
    }
    if (c === '`') { i = template(src, i + 1, out); prev = 'x'; continue; }
    if (c === '/' && regexMay()) {
      let j = i + 1, cls = false;
      while (j < src.length && (cls || src[j] !== '/')) { if (src[j] === '\\') j++; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j++; }
      i = j + 1; prev = 'x'; continue;
    }
    if (!/\s/.test(c)) prev = (/\w/.test(c) && /\w$/.test(prev) ? prev : prev.slice(-12)) + c;
    i++;
  }
  return out;
}

/** A template from just after its backtick: its text pieces pushed, each `${...}` scanned for literals; the index after it. */
function template(src, i, out) {
  let s = '';
  while (i < src.length && src[i] !== '`') {
    if (src[i] === '\\') { s += src[i + 1]; i += 2; continue; }
    if (src[i] === '$' && src[i + 1] === '{') {
      let depth = 1, j = i + 2;
      while (j < src.length && depth) {
        if (src[j] === '`') { j = template(src, j + 1, out); continue; }
        if (src[j] === "'" || src[j] === '"') { const q = src[j++]; while (j < src.length && src[j] !== q) j += src[j] === '\\' ? 2 : 1; j++; continue; }
        if (src[j] === '{') depth++; else if (src[j] === '}') depth--;
        j++;
      }
      out.push(...literals(src.slice(i + 2, j - 1)));
      s += '\u0000'; i = j; continue;
    }
    s += src[i++];
  }
  out.push(s);
  return i + 1;
}

/** What is out of the one shape in one printed answer. */
function outOfShape(text) {
  const bad = SPELLED.filter((r) => r.test(text)).map(String);
  for (const m of text.matchAll(/\bnode\s+(\S+?\.mjs)\b/g)) if (!text.slice(m.index).startsWith(`${PREFIX} `)) bad.push(m[0]);
  for (const s of ['&&', '--home', 'SOULS_HOME=', '$(']) if (text.includes(s)) bad.push(s);
  for (const m of text.matchAll(/`cd [^`]*`|\|\s*(grep|head|tail|jq|tee|sh|bash|xargs)\b/g)) bad.push(m[0]);
  for (const m of text.matchAll(/soul\.mjs([^\n`]*)/g)) if (m[1].split(/\s+/).some((w) => /^[\d&]?>/.test(w))) bad.push(m[0]);
  return bad;
}

const words = (w) => Object.values(w).map((v) => (typeof v === 'function' ? v(30) : v));

test('the scanner reads literals and skips comments and regular expressions', () => {
  const got = literals("// 'not this'\nconst a = 'one', b = /'x'/g; /* \"nor this\" */ const c = `two ${f('three')} four`;");
  assert.deepEqual(got, ['one', 'three', 'two \u0000 four']);
});

test('A1: no string in the god\'s code spells a file name as a command', () => {
  const found = [];
  for (const f of readdirSync(here).filter((n) => n.endsWith('.mjs') && !n.endsWith('.test.mjs'))) {
    for (const s of literals(readFileSync(join(here, f), 'utf8'))) if (SPELLED.some((r) => r.test(s))) found.push(`${f}: ${s.slice(0, 120)}`);
  }
  for (const s of words(CREATOR_WORDS)) if (SPELLED.some((r) => r.test(s))) found.push(`CREATOR_WORDS: ${s}`);
  assert.deepEqual(found, []);
});

test('every fix and every pairing word of the god is in the one shape, with the prefix the agent typed', () => {
  const bad = [...Object.values(FIX), ...words(CREATOR_WORDS)].flatMap((t) => outOfShape(t).map((b) => `${b} in: ${t}`));
  assert.deepEqual(bad, []);
});

test('three answers read whole', () => {
  assert.equal(FIX['pairing-none'], `pair first, with the line from God Mode's Connect your agent: ${PREFIX} god pair <world url> --creator <grant>`);
  assert.equal(FIX['token-refused'], `god mode moved to another device, or this seat was disconnected: to bring it back here, ${PREFIX} god pair <world url> --creator <grant>`);
  assert.equal(CREATOR_WORDS.asked(), `Waiting for the world owner's approval on the page; nothing is running. Give them the link and the code. When they say they have answered, run \`${PREFIX} god start\`.`);
});
