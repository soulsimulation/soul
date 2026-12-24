#!/usr/bin/env node
// Measuring only (soulsimulation/soulsimulation#6444): makes every shared part of a tree's copy.mjs refuse a write, so
// that a test in which anything writes to one is red.   node freeze.patch.mjs <tree>
import { readFileSync, writeFileSync } from 'node:fs';
const file = `${process.argv[2]}/src/brief/copy.mjs`, s = readFileSync(file, 'utf8'), a = '  parts.set(key, value);\n';
if (s.split(a).length !== 2) throw new Error('not the text expected');
writeFileSync(file, s.replace(a, `${a}  if (value instanceof Map) for (const k of ['set', 'delete', 'clear']) Object.defineProperty(value, k, { value: () => { throw new Error('a shared part was written to'); } });
  else if (typeof value === 'object') Object.freeze(value);
`));
