// The one line of a client release that says what changed: the titles merged since the release before it, newest
// first, as people wrote them, without their issue and pull request numbers.
//   <commit subjects, one a line> | node tools/release-line.mjs
// Prints nothing when there are none; the release is then published without the line.
import { readFileSync } from 'node:fs';
import { isMain } from './lib/is-main.mjs';

const REF = String.raw`(?:[\w.-]+(?:/[\w.-]+)?)?#\d+`;
const LEADING = new RegExp(String.raw`^${REF}(?:\s*,\s*${REF})*\s*:\s*`);
const TRAILING = new RegExp(String.raw`(?:\s*\(${REF}(?:\s*,\s*${REF})*\))+\s*$`);

/** @param {string} subjects @returns {string} */
export function changedLine(subjects) {
  const titles = subjects.split('\n').map((s) => s.trim().replace(LEADING, '').replace(TRAILING, '').replace(/[.\s]+$/, ''))
    .filter(Boolean);
  return titles.length ? `What changed: ${titles.join('. ')}.` : '';
}

if (isMain(import.meta.url)) {
  const line = changedLine(readFileSync(0, 'utf8'));
  if (line) console.log(line);
}
