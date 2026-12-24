// trial only: N processes ask for one home lock at once. node probe.mjs <lock module> <processes> <rounds each> <pause ms between a process's asks>
import { spawn } from 'node:child_process'; import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join, resolve } from 'node:path'; import { pathToFileURL } from 'node:url';
const [mod, many, each, gap] = process.argv.slice(2), home = mkdtempSync(join(tmpdir(), 'probe-')), url = pathToFileURL(resolve(mod)).href, held = pathToFileURL(resolve('src/home/held.mjs')).href;
const code = `import { withHomeLock } from ${JSON.stringify(url)}; import { moveHeld } from ${JSON.stringify(held)}; import { readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
const home = ${JSON.stringify(home)}, file = join(home, 'n.json'), nap = new Int32Array(new SharedArrayBuffer(4)); process.stdout.write('ready\\n');
process.stdin.once('data', () => { const waits = [], holds = []; let kept = 0, left = 0, refused = 0, threw = [];
for (let k = 0; k < ${each}; k++) { const at = performance.now(); let got = null, had = 0; try { got = withHomeLock(home, 'p', () => { had = performance.now(); let n = 0; try { n = JSON.parse(readFileSync(file, 'utf8')).n; } catch (e) { if (e.code !== 'ENOENT') throw e; } const tmp = file + '.' + process.pid; writeFileSync(tmp, JSON.stringify({ n: n + 1 })); moveHeld(tmp, file); return true; }); } catch (e) { threw.push(e.code + ' ' + (e.syscall ?? '') + ' ' + e.message.slice(0, 80)); }
const end = performance.now(); if (got) { kept++; waits.push(had - at); holds.push(end - had); try { if (JSON.parse(readFileSync(join(home, 'locks', 'p.lock', 'holder.json'), 'utf8')).pid === process.pid) left++; } catch {} } else { refused++; waits.push(end - at); }
if (${gap}) Atomics.wait(nap, 0, 0, ${gap}); }
process.stdout.write(JSON.stringify({ kept, left, refused, threw, waits, holds }) + '\\n'); process.exit(); });`;
const all = Array.from({ length: Number(many) }, () => { const p = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['pipe', 'pipe', 'inherit'] }); p.out = ''; p.stdout.on('data', (d) => { p.out += d; }); return p; });
const until = async (f) => { while (!f()) await new Promise((r) => setTimeout(r, 5)); };
await until(() => all.every((p) => p.out.includes('ready'))); const t = performance.now(); for (const p of all) p.stdin.write('go\n');
await Promise.all(all.map((p) => new Promise((r) => p.on('close', r)))); const took = performance.now() - t;
const R = all.map((p) => JSON.parse(p.out.split('\n')[1])), w = R.flatMap((r) => r.waits).sort((a, b) => a - b), h = R.flatMap((r) => r.holds).sort((a, b) => a - b), at = (a, q) => Math.round(a[Math.min(a.length - 1, Math.floor(a.length * q))]);
const sum = (k) => R.reduce((n, r) => n + r[k], 0); let n = 0; try { n = JSON.parse(readFileSync(join(home, 'n.json'), 'utf8')).n; } catch {}
console.log(JSON.stringify({ mod: mod.replace(/.*\//, ''), many, each, gap, took: Math.round(took), said: sum('kept'), there: n, refused: sum('refused'), left: sum('left'), wait: { p50: at(w, .5), p95: at(w, .95), p99: at(w, .99), most: at(w, 1) }, hold: { p50: at(h, .5), p95: at(h, .95), most: at(h, 1) }, threw: R.flatMap((r) => r.threw), stays: readdirSync(join(home, 'locks')) }));
rmSync(home, { recursive: true, force: true, maxRetries: 5 });
