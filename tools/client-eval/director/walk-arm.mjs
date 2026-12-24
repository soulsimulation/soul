// A trial's patch: the served walk says who brought the bodies come near; in the arm `nofetch` the client never fetches them.
import { readFileSync, writeFileSync } from 'node:fs';
const [tree, arm] = process.argv.slice(2);
const put = (file, from, to) => { const s = readFileSync(file, 'utf8'); if (s.split(from).length !== 2) throw new Error(`${file}: not once: ${from}`); writeFileSync(file, s.replace(from, () => to)); };
put(`${tree}/served/ground-walk.test.mjs`, '    assert.ok(st.apply.near>=1||', "    console.log('brought by', st.apply.near ? 'the fetch' : st.apply.nearCovered ? 'the compare' : 'nobody');\n    assert.ok(st.apply.near>=1||");
if (arm === 'nofetch') put(`${tree}/src/sync/keep.mjs`, '  fetchNear() {\n', '  fetchNear() {\n    return;\n');
