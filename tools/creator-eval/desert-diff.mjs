import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const all = readdirSync(process.argv[2], { recursive: true }).map(String), file = (n) => all.find((f) => f.endsWith(`/${n}`));
for (const t of all.filter((f) => /transcript/.test(f))) for (const l of readFileSync(join(process.argv[2], t), 'utf8').split('\n').filter(Boolean)) for (const c of JSON.parse(l).message?.content ?? []) console.log(c.input?.command ? `$ ${c.input.command.replace(/^.*soul.mjs/, 'soul.mjs')}` : String(c.content).slice(0, 700));
const read = (n) => { const j = JSON.parse(readFileSync(join(process.argv[2], file(n)), 'utf8')); const l = Array.isArray(j) ? j : j.nodes; return Array.isArray(l) ? l : Object.values(l); };
const key = (n) => JSON.stringify([n.kind, n.parent ?? n.in, n.pos ?? n.at, n.rot, n.fields]);
const [a, b, c, d] = ['before.json', 'after.json', 'undone.json', 'last.json'].map(read);
console.log('one node:', JSON.stringify(a[5]).slice(0, 300));
const diff = (x, y) => { const X = new Map(x.map((n) => [n.id, n])), Y = new Map(y.map((n) => [n.id, n])); return { gone: x.filter((n) => !Y.has(n.id)), come: y.filter((n) => !X.has(n.id)), changed: y.filter((n) => X.has(n.id) && key(X.get(n.id)) !== key(n)) }; };
const short = (n) => `${n.id} ${n.kind.split('@')[0]}`;
for (const [what, x, y] of [['before to after', a, b], ['before to undone', a, c], ['before to the end', a, d]]) { const r = diff(x, y); console.log(`${what} (${x.length} to ${y.length} nodes): gone ${r.gone.map(short).join(', ') || 'none'}; come ${r.come.map(short).join(', ') || 'none'}; changed ${r.changed.map(short).slice(0, 20).join(', ') || 'none'} (${r.changed.length})`); }
const bag = (l) => l.map(key).sort().join('\n');
console.log('undone holds the same things as before, ids aside:', bag(a) === bag(c));
const cover = (l) => l.filter((n) => /:(wildflowers|woodland|sand_patch|lawn|orchard)@/.test(n.kind));
console.log('covers: before', cover(a).length, 'after', cover(b).length, 'undone', cover(c).length);
const text = (n) => Buffer.from(n.fields?.['1']?.hex ?? '', 'hex').toString();
for (const n of cover(a).filter((n) => /wildflowers/.test(n.kind))) console.log('wildflowers', n.id, text(n), 'after:', b.some((m) => m.id === n.id && key(m) === key(n)) ? 'as it was' : 'gone or changed');
