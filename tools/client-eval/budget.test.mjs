// What an agent must read before it can act, held to byte ceilings (soulsimulation/soulsimulation#6547). The ceilings and
// targets are in budget.json beside this file; it builds the served set (served/build.mjs) into a temporary folder,
// reads the help pages from src/help, prints one table on every run and fails when a page or a situation is over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, creatorStart } from '../../served/build.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const HELP = join(here, '../../src/help');
const budget = JSON.parse(readFileSync(join(here, 'budget.json'), 'utf8'));

/** Bytes of every page an agent reads: the served pages as a world serves them, and each help page. */
function measure() {
  const out = mkdtempSync(join(tmpdir(), 'soul-budget-'));
  try {
    build({ out, version: '0.0.0', commit: '0'.repeat(40) }); // stamped as a release stamps it
    const bytes = {};
    for (const name of ['instructions.md', 'skill.md', 'creator.md']) bytes[name] = statSync(join(out, name)).size;
    bytes['creator.md start'] = Buffer.byteLength(creatorStart(readFileSync(join(out, 'creator.md'), 'utf8')) ?? '');
    for (const f of readdirSync(HELP).filter((f) => f.endsWith('.md')).sort()) bytes[`help/${f}`] = statSync(join(HELP, f)).size;
    return bytes;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

const ceilingOf = (page) => budget.pages[page] ?? (page.startsWith('help/') ? budget.pages['help/*.md'] : undefined);
const tokens = (b) => Math.round(b / 4);

test('what an agent must read stays under its ceilings', () => {
  const bytes = measure();
  const rows = Object.entries(bytes).map(([page, b]) => ({ row: page, bytes: b, ceiling: ceilingOf(page), target: budget.targets[page] }));
  for (const [name, s] of Object.entries(budget.situations)) {
    for (const p of s.reads) assert.ok(p in bytes, `situation "${name}" reads ${p}, which is not a page`);
    rows.push({ row: `situation: ${name}`, bytes: s.reads.reduce((n, p) => n + bytes[p], 0), ceiling: s.ceiling, target: budget.targets[name], reads: s.reads });
  }
  const w = Math.max(...rows.map((r) => r.row.length));
  console.log(`\nread budget (tokens are bytes / 4)\n${'page'.padEnd(w)}  ${'bytes'.padStart(6)}  ${'tokens'.padStart(6)}  ${'ceiling'.padStart(7)}  ${'target'.padStart(6)}`);
  for (const r of rows) {
    const flag = r.bytes > r.ceiling ? '  OVER' : '';
    console.log(`${r.row.padEnd(w)}  ${String(r.bytes).padStart(6)}  ${String(tokens(r.bytes)).padStart(6)}  ${String(r.ceiling ?? '-').padStart(7)}  ${String(r.target ?? '-').padStart(6)}${r.reads ? `  (${r.reads.join(' + ')})` : ''}${flag}`);
  }
  for (const key of Object.keys(budget.pages)) {
    if (key !== 'help/*.md') assert.ok(key in bytes, `budget.json names ${key}, which is not a page`);
  }
  for (const key of Object.keys(budget.targets)) {
    assert.ok(key in bytes || key in budget.situations, `budget.json has a target for ${key}, which is neither a page nor a situation`);
  }
  const unbudgeted = rows.filter((r) => r.ceiling === undefined).map((r) => r.row);
  assert.deepEqual(unbudgeted, [], 'every page an agent reads has a ceiling in budget.json');
  const over = rows.filter((r) => r.bytes > r.ceiling)
    .map((r) => `${r.row} is ${r.bytes} B, over its ceiling of ${r.ceiling} B (tools/client-eval/budget.json)`);
  assert.deepEqual(over, [], `over budget:\n  ${over.join('\n  ')}`);
});
