// Modules that import each other in a circle load in the order of whoever comes first, and one that reads another's number
// while it loads may find none: `places.mjs` opened by itself ended with "Cannot access 'ALIASES_MOST' before
// initialization" once a line in `painted.mjs` closed a circle of eleven (soulsimulation/soulsimulation#11484).
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';

const src = import.meta.dirname;
/** Circles that are known, and read nothing of each other while they load. Mend a new one; don't add it here. */
const KNOWN = ['kind.mjs painted.mjs recolor.mjs'];

test('no new circle of modules: a number two of them need lives in one that imports neither', () => {
  const files = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.mjs') && !f.includes('.test.')).map((f) => join(src, f)), all = new Set(files);
  const to = new Map(files.map((f) => [f, [...readFileSync(f, 'utf8').matchAll(/^(?:import|export)\b[^;'"]*?(?:\bfrom )?'(\.[^']+\.mjs)'/gm)].map((m) => resolve(dirname(f), m[1])).filter((x) => all.has(x))]));
  const reached = new Map(files.map((f) => { const s = new Set(), next = [...to.get(f)]; while (next.length) { const x = next.pop(); if (!s.has(x)) { s.add(x); next.push(...to.get(x)); } } return [f, s]; }));
  const circles = new Set(files.filter((f) => reached.get(f).has(f)).map((f) => files.filter((g) => reached.get(f).has(g) && reached.get(g).has(f)).map((g) => relative(src, g)).sort().join(' ')));
  assert.deepEqual([...circles].sort(), KNOWN);
});
