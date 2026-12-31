// soulsimulation/soulsimulation#11742: a Soul asks to leave a build whose part it holds up, and the world keeps the leave
// until the part is fixed. It says why once, on the crew that holds the part (a crew of the build's own), and repeats
// every few seconds that the leave stands, each time with a minute's limit. The whole way through a real client process:
// the reason is read wherever the leave is, no time is, and a join says that the leave is open and how to take it back.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gateway } from '../../test/stand-in-gateway.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { decode } from '../brief/copy.mjs';
import { encode } from '../history/day.mjs';
import { runtimeOf } from '../home/home.mjs';
import { DEFAULT_PKG, request } from './client.mjs';

const HEX = '2b'.repeat(16), SCOPE = Uint8Array.from(Buffer.from(HEX, 'hex')), LABEL = encode('souls/state-public/1'), PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const at = (n) => [SCOPE, n], id = (n) => `${HEX}-${n}`, map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
const [SITE, BUILD, ME, BO, PART, MINE, OTHERS] = [2, 3, 4, 5, 6, 7, 8], SOUL = 90, BO_SOUL = 91;
const HOLDS = `you hold ab:${PART}, which falls until it is braced. The others are bringing what braces it: you go as soon as it is in`;

/** The site with its build, in which this Soul and Bo are, and the build's two crews: this Soul's own and Bo's. */
function site(version, entries) {
  const records = new Map();
  const put = (n, kind, parent, { fields = [], children = [], links = [] } = {}) => {
    const bytes = encode(new Map([[1, at(n)], [2, kind], ...(parent ? [[3, at(parent)]] : []), [5, map({ 1: 1 })], [6, new Map(fields)], [7, map({ 2: [n * 1_000_000, 0, 0] })], ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const body = (n, soul) => put(n, 'souls:body', 1, { links: [[1, map({ 1: 'souls:body-of', 2: [at(n), at(soul)] })]] });
  const member = (role, n, soul) => [role, at(n), at(soul), 0, at(200 + n)], crew = (n, ...members) => put(n, entries.activity, 1, { fields: [[2, 2], [4, members], [158, at(BUILD)]] });
  const build = put(BUILD, entries.activity, SITE, { fields: [[2, 2], [4, [member('mars:front', ME, SOUL), member('mars:back', BO, BO_SOUL)]]] });
  const root = put(1, 'eden:ground', null, { children: [put(SITE, entries.site, 1, { children: [build] }), body(ME, SOUL), body(BO, BO_SOUL), put(PART, 'eden:crate', 1), crew(MINE, member('mars:front', ME, SOUL)), crew(OTHERS, member('mars:front', BO, BO_SOUL))] });
  return { version, root: Uint8Array.from(root), records };
}

/** An entry on crew `crew` that says why the leaves of `leaving` wait (`why` empty: they wait no more). */
let entries = 40;
const waits = (crew, why, words, leaving) => encode(map({ 31: encode(map({ 1: 9, 2: encode(map({ 1: ++entries, 2: Date.now() * 1000, 3: map({ 1: 3 }), 4: map({ 1: 1, 2: at(SOUL) }), 5: map({ 1: 1 }), 6: at(crew), 7: [],
  8: [map({ 1: 'souls:member-waiting', 2: map({ 1: at(crew), 2: why, 3: Buffer.from(words), 9: leaving.map(at) }) })] })), 3: Buffer.from('') })) }));

/** Wren's client in that build, and the world's answers to its leaves and its stops. */
async function wren(t) {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const read = (f) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../kit/share/content/kinds/construction/${f}.json`, import.meta.url)), 'utf8'));
  const carry = { ...read('carry'), state: { ...read('carry').state, member_steps: { default: 'assembly' } } }, plan = read('rack_bay'), kinds = { activity: `${carry.kind}_activity`, site: plan.kind };
  const roots = { now: site(1, kinds) }, stops = [];
  const answer = (o) => roots.push(encode(new Map([[1, [new Uint8Array(16), at(1), 1, roots.now.version]], [2, map(o)]])));
  /** The world says once more that leave `n` stands: a minute from now, as every few seconds. */
  const stands = (n) => answer({ 1: at(SOUL), 2: n, 3: 3, 4: at(900), 5: 60_000_000 });
  roots.sent = { push(bytes) {
    const m = decode(bytes), n = Number(m.get(5));
    if (m.get(2) === 'activity:leave') stands(n);
    if (m.get(2) === 'souls:cancel') {
      const of = Number(m.get(10));
      stops.push(of);
      answer({ 1: at(SOUL), 2: of, 3: 2, 4: 'act.stopped', 5: [new Uint8Array(16), at(1), 1, 1] });
      answer({ 1: at(SOUL), 2: n, 3: 1, 4: at(1000 + n), 5: [] });
    }
  } };
  const port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), '11742-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  for (const [name, entry] of Object.entries({ carry, rack_bay: plan })) writeFileSync(join(home, 'kinds', `${name}.json`), JSON.stringify(entry));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://127.0.0.1:${port}/`, gateway: `ws://127.0.0.1:${port}/` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${HEX}-${SOUL}.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  const out = openSync(rt.log, 'a', 0o600), child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake' } });
  closeSync(out);
  const gone = new Promise((ok) => child.on('exit', ok)), ask = (op, q = {}) => request(rt.socket, { op, ...q }, 15_000);
  t.after(async () => { await ask('stop').catch(() => child.kill()); await gone; await removeDir(root); });
  const until = async (what, f) => {
    for (const end = Date.now() + 30_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${readFileSync(rt.log, 'utf8').slice(-1500)}`);
      await new Promise((ok) => setTimeout(ok, 50));
    }
  };
  const look = () => ask('look', { fresh: true });
  const heard = async () => (await ask('status', { peek: true })).entries;
  const said = async (bytes) => { const had = await heard(); roots.push(bytes); await until('the entry is here', async () => (await heard()) > had); await until('a look the world answered', async () => !(await look()).stale); };
  await until('in the build', async () => (await look()).in?.[0]?.startsWith('you are in') || null);
  const leave = async () => { const { sequence } = await ask('carry', { do: 'leave', crew: id(BUILD) }); await until('the leave stands', async () => (await ask('receipt', { sequence })).receipt.answers.length || null); return sequence; };
  return { stops, stands, ask, look, leave, said, until };
}

test('#11742: a leave the world keeps says who keeps it wherever it is read, names no time, and a join says how to take it back', async (t) => {
  const { stops, stands, ask, look, leave, said, until } = await wren(t);
  const n = await leave(), back = `to stay in it instead: \`stop ${n}\``;
  // before the world has said why
  let a = await look();
  assert.match(a.in[0], new RegExp(`leave asked; you are in it until the world lets you go .*\`receipt ${n} --wait\`; ${back}$`));

  await said(waits(MINE, 'member.leave-bracing', HOLDS, [ME]));
  for (let k = 0; k < 2; k++) { // however often the world repeats that it stands
    a = await look();
    assert.match(a.in[0], /your leave waits: "you hold .*, which falls until it is braced\. The others are bringing what braces it: you go as soon as it is in"/);
    assert.ok(a.in[0].endsWith(`; it goes through by itself: hold \`wait\`, or \`receipt ${n} --wait\`; ${back}`), a.in[0]);
    assert.match(a.doing, /^waiting to leave /);
    assert.doesNotMatch(JSON.stringify([a.in, a.doing]), /\d s left/, 'a time that starts again each time is none');
    const r = await ask('receipt', { sequence: n }), last = r.receipt.answers.at(-1);
    assert.match(r.receipt.leave_waits.why, /^"you hold /);
    assert.deepEqual([r.leave, last.answer, last.left_s, last.ends_by], ['pending', 'accepted', undefined, undefined]);
    assert.match(r.next, /your leave waits: "you hold /);
    assert.match((await ask('look', { this: id(SITE) })).build.next, /your leave waits: "you hold /);
    stands(n);
  }

  // a join of the same build: the leave is open, and that is how to take it back
  const j = await ask('join', { step: 'plan', activity: id(BUILD) });
  assert.deepEqual([j.ok, j.code], [false, 'already-member']);
  assert.match(j.detail, new RegExp(`^you are still in ${id(BUILD)}, and your leave of it is open: it waits: "you hold .*"\\. To stay in it, take the leave back: \`stop ${n}\`$`));
  const { stops: of } = await ask('halt', { sequence: n });
  assert.equal(of, n);
  await until('stopped', async () => (await ask('receipt', { sequence: n })).receipt.answers.at(-1).reason === 'act.stopped' || null);
  assert.deepEqual(stops, [n]);
  a = await look();
  assert.doesNotMatch(JSON.stringify([a.in, a.doing]), /leave (asked|is kept)|waiting to leave/, 'a member as before');
  assert.equal((await ask('join', { step: 'plan', activity: id(BUILD) })).detail, `you are in ${id(BUILD)} already`);
});

test('#11742: nobody reads why another\'s leave waits, nor a reason that is over', async (t) => {
  const { ask, look, leave, said } = await wren(t);
  const n = await leave(), none = async (what) => {
    const a = await look(), r = await ask('receipt', { sequence: n });
    assert.match(a.in[0], /leave asked; /, what);
    assert.doesNotMatch(JSON.stringify([a.in, r.next, r.receipt.leave_waits]), /you hold/, what);
  };
  await said(waits(OTHERS, 'member.leave-bracing', HOLDS, [BO]));
  await none('the leave of another, in a crew of the same build');
  await said(waits(MINE, 'member.leave-bracing', HOLDS, [BO]));
  await none('the leave of another, in this Soul\'s own crew');
  await said(waits(MINE, 'member.leave-bracing', HOLDS, [ME]));
  assert.match((await look()).in[0], /your leave waits: "you hold /);
  await said(waits(MINE, '', '', [ME]));
  await none('what kept it is over');
});
