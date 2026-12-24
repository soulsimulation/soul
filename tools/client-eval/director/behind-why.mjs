// A trial's patch: the client in `<tree>` writes each entry that names a version, each compare and each look that says
// behind to /tmp/why-<pid>.txt.
import { readFileSync, writeFileSync } from 'node:fs';
const tree = process.argv[2];
const put = (file, from, to) => { const s = readFileSync(file, 'utf8'); if (s.split(from).length !== 2) throw new Error(`${file}: not once: ${from}`); writeFileSync(file, s.replace(from, () => to)); };
const k = `${tree}/src/sync/keep.mjs`, d = `${tree}/src/daemon/daemon.mjs`;
put(k, 'const none = () => {};', `import { appendFileSync } from 'node:fs';
export const why = (t) => { try { appendFileSync(\`/tmp/why-\${process.pid}.txt\`, \`\${new Date().toISOString().slice(11, 23)} \${t}\\n\`); } catch {} };
const eventsOf = (e) => { try { return (e.get(8) ?? []).map((x) => \`\${x.get?.(1)}\`).join(',') + ' nodes ' + [...nodesIn(e)].join(',') + ' ' + JSON.stringify(plainOf(e.get(7))).slice(0, 500); } catch (x) { return String(x); } };
const none = () => {};`);
put(k, '  owe(v) { if (this.on) this.dues.add(v); }', "  owe(v) { why(`owe ${v} at ${this.version()} comparing ${this.comparing()} from ${String(new Error().stack).split('\\n')[2]?.trim().slice(0, 80)}`); if (this.on) this.dues.add(v); }");
put(k, '    if (changes > 0) {\n', '    if (changes > 0) {\n      why(`entry ${seq} changes ${changes} ${raw ? eventsOf(raw) : "not read"}`);\n');
put(k, '    if (!e.get(7).length) return this.#heldAsIs(e, false)', '    if (e.get(7).length) why(`addressed ${e.get(1)} ${eventsOf(e)}`);\n    if (!e.get(7).length) return this.#heldAsIs(e, false)');
put(k, '  begin(why = null) {', '  begin(why = null) {\n    whyBegin(why);');
put(k, 'export class Keep {', 'const whyBegin = (w) => why(`compare begins ${w}`);\nexport class Keep {');
put(k, '    this.lastHashes = hashes;\n    this.comparedAt = now;', '    why(`compared at ${this.version()} dues ${[...this.dues]}`);\n    this.lastHashes = hashes;\n    this.comparedAt = now;');
put(d, '      return { ...b, ...remembered(rows, mn.metres), ...behindOf(', '      if (lacking() < Infinity) whyIs(`BEHIND look${req.fresh ? " --fresh" : ""} lacking ${lacking()} at ${atNow()} owed ${owed} syncing ${Boolean(syncing)} dues ${[...keeper.dues]} applied ${[...keeper.appliedSeqs].slice(-6)} asIs ${[...keeper.asIs].slice(-6)} broken ${keeper.broken} ${keeper.brokenUntil} joining ${keeper.joining()}`);\n      return { ...b, ...remembered(rows, mn.metres), ...behindOf(');
put(d, 'const keeper = new Keep({', "import { why as whyIs } from '../sync/keep.mjs';\nconst keeper = new Keep({");
