// A `const`, `let` or `class` used above its own line, in the block it is in: Node throws there only once it runs. One
// did in the daemon's frames (soulsimulation/soulsimulation#9480): a new `const step` hid the connection's own `step`,
// which the lines above it set, and no client's stream began. The walk said so, as an answer that never came.
//
//   npm ci --prefix tools/use-before     TypeScript, which reads the code; by its lock's hash, apart from this clone's own
//   node tools/use-before.mjs [files]    every .mjs of src, served and tools, or the files named; exits 1 on a finding
//
// Its limits: a use inside a function called too early is not seen, and a hidden name alone is no finding.
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { ROOT } from './kit.mjs';

const ts = createRequire(join(ROOT, 'tools', 'use-before', 'package.json'))('typescript');
const CODES = new Set([2448, 2449, 2450]); // used before its declaration: a variable, a class, an enum
const options = { allowJs: true, checkJs: true, noEmit: true, noResolve: true, skipLibCheck: true, types: [], target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, moduleDetection: ts.ModuleDetectionKind.Force };

/** The findings in `files`, as `file:line name…`; `given` is a file's text by its path, for one that is not on the disk. */
function findings(files, given = {}) {
  const host = ts.createCompilerHost(options), read = host.readFile.bind(host), there = host.fileExists.bind(host);
  host.readFile = (f) => given[f] ?? read(f); host.fileExists = (f) => f in given || there(f);
  const program = ts.createProgram(files, options, host), out = [];
  for (const f of files) {
    const source = program.getSourceFile(f);
    if (!source) throw new Error(`${f} was not read`);
    const wrong = program.getSyntacticDiagnostics(source);
    for (const d of [...wrong, ...program.getSemanticDiagnostics(source).filter((x) => CODES.has(x.code))]) {
      out.push(`${relative(ROOT, f)}:${source.getLineAndCharacterOfPosition(d.start).line + 1} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
    }
  }
  return out;
}

// First the fault it is here for, so a checker that finds nothing is not taken for code that has nothing.
const known = join(ROOT, 'known-fault.mjs');
const seen = findings([known], { [known]: 'let step = 0;\nexport function frame(kind) {\n  if (kind) { step = 1; return; }\n  const step = 2;\n  return step;\n}\nexport const now = () => step;\n' });
if (seen.length !== 1 || !seen[0].startsWith('known-fault.mjs:3 ')) { console.error(`use-before: the known fault was not found as it is: ${JSON.stringify(seen)}`); process.exit(1); }

const every = (dir) => readdirSync(join(ROOT, dir), { recursive: true }).filter((f) => f.endsWith('.mjs') && !/(^|[\\/])node_modules[\\/]/.test(f)).map((f) => join(ROOT, dir, f));
const files = process.argv.length > 2 ? process.argv.slice(2).map((f) => resolve(f)) : ['src', 'served', 'tools'].flatMap(every);
const found = findings(files);
for (const f of found) console.error(f);
console.log(`use-before: ${files.length} files read, ${found.length} found`);
process.exit(found.length ? 1 : 0);
