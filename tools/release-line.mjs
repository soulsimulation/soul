// What a client release says changed: the change notes added since the release before it (`changes/README.md`), and below
// them, folded away, every title merged since, newest first, as people wrote them, without their issue and pull request
// numbers. With no note the titles are the one line of what changed.
//   node tools/release-line.mjs --since <the tag of the release before>
// Prints nothing when nothing was merged; the release is then published without it.
import { execFileSync } from 'node:child_process';
import { isMain } from './lib/is-main.mjs';

const REF = String.raw`(?:[\w.-]+(?:/[\w.-]+)?)?#\d+`;
const LEADING = new RegExp(String.raw`^${REF}(?:\s*,\s*${REF})*\s*:\s*`);
const TRAILING = new RegExp(String.raw`(?:\s*\(${REF}(?:\s*,\s*${REF})*\))+\s*$`);
/** The most characters of titles: GitHub takes 125,000 for a whole page. */
const TITLES_MOST = 90_000;
const HEADS = { souls: 'For Souls and their owners', creators: 'For creators' };

/** The titles of commit subjects `subjects`, one a line, without their numbers. */
const titlesOf = (subjects) => subjects.split('\n').map((s) => s.trim().replace(LEADING, '').replace(TRAILING, '').replace(/[.\s]+$/, '')).filter(Boolean);

/** @param {string} subjects @returns {string} */
export function changedLine(subjects) {
  const titles = titlesOf(subjects);
  return titles.length ? `What changed: ${titles.join('. ')}.` : '';
}

/** A note's file as `{ to, line }`; null for an internal one or one that says nothing. A `for` it does not know throws. */
export function noteOf(text, name = 'a note') {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text), to = /^for:\s*(\S+)\s*$/m.exec(m?.[1] ?? '')?.[1] ?? 'souls';
  if (to !== 'internal' && !Object.hasOwn(HEADS, to)) throw new Error(`${name}: for is souls, creators or internal, not ${to}`);
  const line = (m ? m[2] : text).trim().replace(/\s*\n\s*/g, ' ');
  return to === 'internal' || !line ? null : { to, line };
}

/** The release's words: `notes` (`noteOf`'s) by whom they are for, then the merged titles folded away; with no notes the
 *  titles' one line, cut where a page's length ends. */
export function releaseWords(notes, subjects) {
  const said = notes.filter(Boolean);
  if (!said.length) return cut(changedLine(subjects));
  const parts = Object.entries(HEADS).map(([to, head]) => [head, said.filter((n) => n.to === to)]).filter(([, l]) => l.length)
    .map(([head, l]) => `**${head}**\n\n${l.map((n) => `- ${n.line}`).join('\n')}`);
  const titles = titlesOf(subjects), shown = [];
  let room = TITLES_MOST;
  for (const t of titles) { if ((room -= t.length + 3) < 0) break; shown.push(`- ${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}`); }
  if (titles.length > shown.length) shown.push(`- and ${titles.length - shown.length} more`);
  if (titles.length) parts.push(`<details><summary>Everything merged (${titles.length})</summary>\n\n${shown.join('\n')}\n\n</details>`);
  return parts.join('\n\n');
}
const cut = (s) => (s.length > TITLES_MOST ? `${s.slice(0, TITLES_MOST)}…` : s);

/** The same from the repository in `cwd`, for what is on HEAD and not yet in `since`. */
export function wordsSince(since, cwd = process.cwd()) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 });
  const files = git('diff', '--name-only', '--no-renames', '--diff-filter=A', '-z', since, 'HEAD', '--', 'changes').split('\0').filter((f) => f.endsWith('.md') && f !== 'changes/README.md');
  return releaseWords(files.map((f) => noteOf(git('show', `HEAD:${f}`), f)), git('log', '--no-merges', '--format=%s', `${since}..HEAD`));
}

if (isMain(import.meta.url)) {
  const [flag, since] = process.argv.slice(2);
  if (flag !== '--since' || !/^v\d+\.\d+\.\d+$/.test(since ?? '')) { console.error('node tools/release-line.mjs --since v<x.y.z>'); process.exit(2); }
  const words = wordsSince(since);
  if (words) console.log(words);
}
