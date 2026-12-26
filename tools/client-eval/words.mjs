#!/usr/bin/env node
// Do Souls find things by everyday words? One command, one number that must not fall: of forty plain requests in each of
// four worlds (names/queries.json: Eden, Mars College, Bombay Beach, and Eden's again among 7,900 things), how many `find`
// answers right with its first row.
//
//   SOULS_CHECKOUT=<checkout> node tools/client-eval/words.mjs            measures all (about 15 min), exits 1 when it fell
//   ... words.mjs --world eden,mars                                      only these
//   ... words.mjs --from <results.json>                                   judges a kept result of names/run.mjs --write
//   ... words.mjs --keep "why"                                            the measured numbers become the ones to hold
//
// Held: `words.json`, by world the first rows that were right, and what an answer cost its reader (tokens: bytes / 4).
// A world falls when it has fewer right than held, or its mean answer grew by more than a tenth. Milliseconds are shown, never judged: they are the machine's.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../lib/is-main.mjs';

const here = dirname(fileURLToPath(import.meta.url)), HELD = join(here, 'words.json');

/** What is held of a run's `worlds` (names/run.mjs): `{<world>: {right, of, three, oneCall, tokens}}`. */
export const heldOf = (worlds) => Object.fromEntries(Object.entries(worlds).map(([w, { score, queries }]) => [w, { right: score.hits, of: score.of,
  three: queries.filter((q) => q.rank !== null && q.rank <= 3).length, oneCall: score.oneCall.n, tokens: score.tokens.mean }]));
/** Why `now` is worse than `held`, a line each; only worlds in both are compared. */
export function fallen(now, held) {
  return Object.entries(now).filter(([w]) => held[w]).flatMap(([w, n]) => [
    ...(n.of !== held[w].of ? [`${w}: ${n.of} questions, ${held[w].of} are held: hold the new set with --keep`] : n.right < held[w].right ? [`${w}: ${n.right} of ${n.of} right, ${held[w].right} held`] : []),
    ...(n.tokens > held[w].tokens * 1.1 ? [`${w}: ${n.tokens} tokens a mean answer, ${held[w].tokens} held`] : [])]);
}
const sum = (o, k) => Object.values(o).reduce((n, x) => n + x[k], 0);

function main(argv) {
  const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const dir = mkdtempSync(join(tmpdir(), 'souls-words-')), file = opt('--from') ?? join(dir, 'names.json');
  try {
    if (!opt('--from')) {
      const r = spawnSync(process.execPath, [join(here, 'names/run.mjs'), '--write', file, ...(opt('--world') ? ['--world', opt('--world')] : [])], { stdio: 'inherit' });
      if (r.status !== 0) return 1;
    }
    const { worlds } = JSON.parse(readFileSync(file, 'utf8')), now = heldOf(worlds), kept = JSON.parse(readFileSync(HELD, 'utf8'));
    for (const [w, n] of Object.entries(now)) console.log(`${w.padEnd(8)} right first ${n.right} of ${n.of} (held ${kept.worlds[w]?.right ?? '-'}); in the first three ${n.three}; one call settles ${n.oneCall}; ${n.tokens} tokens a mean answer (held ${kept.worlds[w]?.tokens ?? '-'}); ${worlds[w].score.ms.median} ms`);
    console.log(`WORDS ${sum(now, 'right')} of ${sum(now, 'of')} right with the first row`);
    if (opt('--keep')) {
      writeFileSync(HELD, `${JSON.stringify({ ...kept, why: opt('--keep'), worlds: { ...kept.worlds, ...now } }, null, 1)}\n`);
      return 0;
    }
    const worse = fallen(now, kept.worlds);
    for (const l of worse) console.log(`FELL ${l}`);
    return worse.length ? 1 : 0;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
