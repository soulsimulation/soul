// A trial's patch: the client in `<tree>` writes why its state was built whole, one line each, to /tmp/why.txt.
import { readFileSync, writeFileSync } from 'node:fs';
const tree = process.argv[2];
const put = (file, from, to) => { const s = readFileSync(file, 'utf8'); if (s.split(from).length !== 2) throw new Error(`${file}: not once: ${from}`); writeFileSync(file, s.replace(from, () => to)); };
const say = (what) => `(await0 => { try { globalThis.WHY?.(${what}); } catch {} })();`;
const d = `${tree}/src/daemon/daemon.mjs`, s = `${tree}/src/check/state.mjs`;
put(d, "    if (sig !== kindsSame.sig) Object.assign(kindsSame, { sig, kinds });",
  `    if (sig !== kindsSame.sig) { const a = String(kindsSame.sig).split('\\n'), b = sig.split('\\n'); ${say("`kinds new: ${b.map((x, i) => (x === a[i] ? '' : `part ${i}: ${String(a[i]).slice(0, 300)} (${String(a[i]).length}) -> ${x.slice(0, 300)} (${x.length})`)).filter(Boolean).join(' | ')}`")} }
    if (sig !== kindsSame.sig) Object.assign(kindsSame, { sig, kinds });`);
put(d, 'const kindsSame = {', `import { appendFileSync as whyTo } from 'node:fs';
globalThis.WHY = (t) => whyTo('/tmp/why.txt', \`\${new Date().toISOString().slice(11, 23)} \${process.pid} \${t}\\n\`);
const kindsSame = {`);
put(s, '  if (m.kinds !== kinds) Object.assign', `  ${say("`stateOf: kinds ${m.kinds === kinds ? 'same' : 'other'}, known ${m.known ? `sure ${m.known.sure}` : 'none'}`")}
  if (m.kinds !== kinds) Object.assign`);
put(s, '  if (memo) memo.last =', `  ${say("`stateOf: ${known ? 'followed' : 'whole'}`")}
  if (memo) memo.last =`);
put(s, 'if (!m) sure = false; return m; };', `if (!m) { sure = false; ${say("`missing child ${h}`")} } return m; };`);
put(s, 'if (!m) { sure = false; continue; }', `if (!m) { sure = false; ${say("`missing ${h}`")} continue; }`);
put(s, '    if (byId.has(r.id)) sure = false;', `    if (byId.has(r.id)) { sure = false; ${say("`two records ${r.id} ${r.kind}`")} }`);
