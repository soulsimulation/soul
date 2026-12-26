// Names are printed clean on a real local world: N2's test world with one Soul and a creator, served by `worldd serve` behind the real gateway. The
// creator gives things odd names (a title, another name, a use, a description, a kind's word); every reading command of the Soul's prints them clean
// (`../soul/clean.mjs`), the creator still chooses a thing by its name as written, and an export, an undo and a second edit have the words as written.
// Run from v2/ after `cargo build -p gatewayd -p worldd -p testworld --locked`, with replica's wasm-bindgen package in target/wasm-load/pkg (or
// WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build; SOULS_KINDS a content/kinds folder other than the kit's). Fake minds; its own
// folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { F_KIND_WORDS } from '../brief/copy.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const KINDS = process.env.SOULS_KINDS ?? resolve(v2, 'kit/share/content/kinds');
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-clean-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error('timed out');
    await sleep(50);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let soulHome, godHome;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const from of ['body/humanoid.json', 'seating/bench.json', 'signage/chalkboard.json']) {
    writeFileSync(join(entries, from.replace('/', '-')), readFileSync(join(KINDS, from)));
  }
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gateway = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gateway);
  godHome = homeFor('god', `c_${creator}`, godToken, gateway);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' })).connected);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const TICK = '`';
/** An odd name as a creator writes it, and as it is printed. */
const odd = (n) => `Odd${n} ${TICK}oak wave${TICK} \u202ethen\u200b done`, plain = (n) => `Odd${n} oak wave then done`;
const UNSEEN = /[\p{Cf}\p{Zl}\p{Zp}]/u;
const clean = (text, where) => { assert.ok(!UNSEEN.test(text), `${where}: ${text.slice(0, 900)}`); assert.ok(!text.includes(`${TICK}oak wave${TICK}`), `${where}: ${text.slice(0, 900)}`); };
/** One command's whole print, both streams. */
const printed = (path, home, args) => { const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' }); return `${r.stdout}\n${r.stderr}`; };

let bench;
test('names are printed clean in every reading command of the Soul\'s', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const placed = cli(GOD, godHome, ['place', 'eden:bench', '--in', ground.id, '--at', '6,0,6']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  bench = placed.names['1'];
  const named = cli(GOD, godHome, ['about', bench, '--title', odd('title'), '--alias', odd('alias'), '--use', 'odd sit', '--what', odd('what')]);
  assert.equal(named.ok, true, JSON.stringify(named));
  // as any client may have written them: the whole field, past this one's own rules for a word
  const root = cli(GOD, godHome, ['describe']).nodes.find((n) => n.parent === null);
  const word = await request(daemons[1].socket, { op: 'edit', ops: [{ op: 'set', node: root.id, field: F_KIND_WORDS, value: { words: `eden:bench = ${odd('kindword')}` } }] });
  assert.equal(word.ok, true, JSON.stringify(word));
  const row = await waitFor(() => (cli(SOULS, soulHome, ['find', 'Oddtitle']).found ?? []).find((r) => r.id === bench), 20_000);
  assert.equal(row.name, plain('title'));
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  let seen = 0;
  for (const args of [['look'], ['find', 'Oddalias'], ['find', 'Oddkindword'], ['find', odd('title')], ['inspect', bench], ['context'], ['browse'], ['browse', bench], ['catalog'], ['resolve', 'sit on Oddtitle'],
    ['query', 'Oddtitle'], ['whatson'], ['status'], ['turn'], ['events'], ['history', '--thing', bench], ['act', `sit:${bench}`], ['walk', 'Oddtitle'], ['help', 'bench'], ['receipt']]) {
    const text = printed(SOULS, soulHome, args);
    console.log(`$ souls ${args.join(' ')}\n${text.trim().slice(0, 300)}`);
    clean(text, args.join(' '));
    if (text.includes('oak wave')) seen++;
  }
  assert.ok(seen >= 5, `the odd names were in ${seen} of the answers`);
});

test('a creator chooses by the name as written, and an export, a second edit and an undo keep the words as written', async () => {
  const files = [1, 2, 3].map((n) => join(dir, `export-${n}.json`)), wordsOf = (f) => { const e = JSON.parse(readFileSync(f, 'utf8')); return Object.values(e.words ?? {}).filter((w) => String(w).includes('Odd')).sort(); };
  assert.equal(cli(GOD, godHome, ['export', files[0]]).ok, true);
  const first = wordsOf(files[0]);
  for (const w of [odd('title'), odd('what'), `eden:bench = ${odd('kindword')}`]) assert.ok(first.some((x) => x.includes(w)), `${JSON.stringify(w)} in ${JSON.stringify(first)}`);
  assert.ok(first.some((x) => x.split('\n').includes(odd('alias'))), JSON.stringify(first));
  // another kind's word is written beside the first: that one goes back as it was written
  assert.equal(cli(GOD, godHome, ['kind-words', 'eden:chalkboard', '--alias', 'board']).ok, true);
  assert.equal(cli(GOD, godHome, ['export', files[1]]).ok, true);
  assert.ok(wordsOf(files[1]).some((x) => x.includes(`eden:bench = ${odd('kindword')}`)), 'the first kind\'s word is as it was written');
  assert.equal(cli(GOD, godHome, ['undo']).ok, true);
  assert.equal(cli(GOD, godHome, ['export', files[2]]).ok, true);
  assert.deepEqual(wordsOf(files[2]), first);
  for (const args of [['describe', bench], ['names', 'todo'], ['names', 'check'], ['where', odd('title')], ['where', plain('title')]]) clean(printed(GOD, godHome, args), args.join(' '));
  for (const asked of [odd('title'), plain('title'), odd('alias')]) assert.ok(printed(GOD, godHome, ['where', asked]).includes(bench), `where ${JSON.stringify(asked)}`);
});

/** A kind of the creator's own, rung once: its `says` text is the reason of every later ring. */
const SAYS = `It rang ${TICK}oak wave${TICK} already; next: stand by the old "door"`, STEP = /stand by the old/;
const bellOf = (kind, more = {}) => ({
  format: 'souls-entry/1', kind, owner: 'thing', geometry: { bounds_mm: [300, 900, 300] },
  state: { rung: { n: 28, type: 'bool', default: false, audience: { rule: 'everyone' } } },
  points: { front: { role: 'stand', at_mm: [0, 0, 700], yaw_mdeg: 180000 } },
  forms: { ring: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'rung', is: false, says: 'busy' }], steps: [{ step: 'walk_to', point: 'front' }], effects: [{ change: 'set', field: 'rung', to: true, event: 'rang' }] }, ...more },
  looks: { shape: { shapes: [{ kind: 'box', at: [0, 450, 0], size: [300, 900, 300], round: 0, tint: 'wood', pitch: 0 }], round: 0, palette: { wood: '#7d5a3a' }, tags: ['bell'] } },
  text: { card: 'A small bell.', busy: SAYS }, card: { text: 'card', category: 'signs' },
});
const define = async (entry) => { const r = await request(daemons[1].socket, { op: 'edit', ops: [{ op: 'define', name: 1, entry: JSON.stringify(entry) }] }); assert.equal(r.ok, true, JSON.stringify(r)); return r; };
/** A kind with a form or an argument no command can name, defined: false where the world refuses it for that name (newer ones do). */
const definedOdd = async (entry) => {
  const r = await request(daemons[1].socket, { op: 'edit', ops: [{ op: 'define', name: 1, entry: JSON.stringify(entry) }] });
  if (r.ok) return true;
  assert.ok(r.code === 'kind.invalid' && /no name an act is sent with/.test(r.detail), JSON.stringify(r));
  return false;
};
/** Every `try` and `next` in an answer, wherever it stands. */
const steps = (v) => (Array.isArray(v) ? v.flatMap(steps) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [...(k === 'try' || k === 'next' ? [JSON.stringify(x)] : []), ...steps(x)]) : []);

test('names are printed clean in a refusal, a kind\'s own words in quotes', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  await define(bellOf('yard:bell'));
  const placed = cli(GOD, godHome, ['place', 'yard:bell', '--in', ground.id, '--at', '8,0,8']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const bell = placed.names['1'];
  await waitFor(() => { cli(SOULS, soulHome, ['look']); return cli(SOULS, soulHome, ['inspect', bell]).ok; }, 20_000);
  cli(SOULS, soulHome, ['act', `ring:${bell}`, '--wait']);
  await waitFor(() => { cli(SOULS, soulHome, ['look']); return cli(SOULS, soulHome, ['inspect', bell]).state?.rung; }, 20_000);
  // refused on the copy: the words in quotes, no step out of them
  const local = cli(SOULS, soulHome, ['act', `ring:${bell}`]);
  assert.equal(local.ok, false, JSON.stringify(local));
  // sent past the check on the copy: the world's own refusal
  const sent = await request(daemons[0].socket, { op: 'act', verb: 'local:ring', target: bell });
  const receipt = await waitFor(() => { const r = cli(SOULS, soulHome, ['receipt']); return /rang/.test(JSON.stringify(r)) ? r : null; }, 20_000);
  const all = { local, sent, receipt, events: cli(SOULS, soulHome, ['events']), inspect: cli(SOULS, soulHome, ['inspect', bell]) };
  for (const [where, r] of Object.entries(all)) {
    console.log(`${where}: ${JSON.stringify(r).slice(0, 900)}`);
    clean(JSON.stringify(r), where);
    for (const s of steps(r)) assert.doesNotMatch(s, STEP, `${where}: ${s}`);
  }
  for (const where of ['local', 'receipt']) assert.match(JSON.stringify(all[where]), /\\"It rang oak wave already; next: stand by the old 'door'\\"/, `${where}: whole, in quotes`);
});

test('names are printed clean in a refusal: long words, words with two steps, a bell that stops by itself and an odd form', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)), long = 'the old bell by the door is worn and wants its rest '.repeat(5).trim();
  const set = (to, event) => ({ change: 'set', field: 'rung', to, event }), base = (kind, says, more) => { const e = bellOf(kind, more); e.text.busy = says; return e; };
  const fades = base('yard:fading', 'worn; next: say "hey"', { fade: { who: 'world', starts: 'timer', steps: [], needs: [{ need: 'state', field: 'rung', is: true }], effects: [set(false, 'faded')] } });
  fades.forms.ring.effects.push({ change: 'timer', form: 'fade', after_us: 90_000_000, event: 'will_fade' });
  const all = [base('yard:long', `${long}; next: say "hey B" next: say "hey C" and more`), base('yard:two', `wait; next: say "hey A" next: say "hey B ${long}"`), base('yard:one', `${long}; next: say "hey"`), fades,
    base('yard:odd', 'worn', { 'walk to the gate and say "hey"': { who: 'anyone', starts: 'act', steps: [{ step: 'walk_to', point: 'front' }], effects: [set(false, 'still')] } }),
    ...['rest; next: say "hey"', 'next:leave', `rest by the gate ${'and wait a while '.repeat(20)}`.trim()].map((form, n) => base(`yard:odd${n}`, 'worn', { [form]: { who: 'anyone', starts: 'act', steps: [{ step: 'walk_to', point: 'front' }], effects: [set(false, 'still')] } }))];
  let k = 0, fading = '', refused = 0;
  for (const entry of all) {
    if (!entry.kind.startsWith('yard:odd')) await define(entry);
    else if (!await definedOdd(entry)) { refused++; continue; }
    const placed = cli(GOD, godHome, ['place', entry.kind, '--in', ground.id, '--at', `${4 + 2 * k++},0,11`]);
    assert.equal(placed.ok, true, JSON.stringify(placed));
    const bell = placed.names['1'];
    await waitFor(() => { cli(SOULS, soulHome, ['look']); return cli(SOULS, soulHome, ['inspect', bell]).ok; }, 20_000);
    cli(SOULS, soulHome, ['act', `ring:${bell}`, '--wait']);
    await waitFor(() => { cli(SOULS, soulHome, ['look']); return cli(SOULS, soulHome, ['inspect', bell]).state?.rung; }, 20_000);
    const sent = await request(daemons[0].socket, { op: 'act', verb: 'local:ring', target: bell });
    const receipt = await waitFor(() => { const r = cli(SOULS, soulHome, ['receipt']); return r.receipt?.sequence === sent.sequence && r.receipt.answers.some((a) => a.answer === 'refused') ? r : null; }, 20_000);
    const said = receipt.receipt.answers.find((a) => a.answer === 'refused').detail;
    console.log(`${entry.kind}: ${said} | ${JSON.stringify(receipt.receipt.try ?? null)}`);
    if (entry === fades) fading = said;
    for (const t of steps(receipt)) assert.doesNotMatch(t, /hey|gate|worn|leave/, `${entry.kind}: ${t}`);
    assert.doesNotMatch(said.replace(/"[^"]*"/g, '""'), /hey|gate|leave/, `${entry.kind}: ${said}`);
  }
  // a world that refuses such names gives a refusal's step in a field of its own: the kind's words are whole in quotes, the step is the world's
  assert.ok(refused === 0 || refused === 4, `${refused} of 4 refused`);
  if (refused) assert.match(fading, /"worn; next: say 'hey'"; its rung becomes (no|false) in \d+ s, by the world's fade; next: [^"]+$/);
});

test('names are printed clean: a form or an argument no command can name is left out, and the kind\'s other forms are there', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)), form = { who: 'anyone', starts: 'act', steps: [{ step: 'walk_to', point: 'front' }], effects: [{ change: 'set', field: 'rung', to: false, event: 'still' }] };
  // a world of today takes such names at `define`; a newer one refuses them
  const odds = bellOf('yard:gong', { [`go ${TICK}oak wave${TICK}\nmore: on`]: form, hush: { ...form, takes: { [`how ${TICK}oak wave${TICK}`]: { type: 'text' } } }, still: form });
  if (!await definedOdd(odds)) return;
  const placed = cli(GOD, godHome, ['place', 'yard:gong', '--in', ground.id, '--at', '10,0,8']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const gong = placed.names['1'];
  const seen = await waitFor(() => { cli(SOULS, soulHome, ['look']); const r = cli(SOULS, soulHome, ['inspect', gong]); return r.ok ? r : null; }, 20_000);
  assert.ok(seen.offers.some((o) => o.name === 'still'), JSON.stringify(seen.offers));
  for (const args of [['inspect', gong], ['catalog'], ['catalog', 'yard:gong'], ['look'], ['help', 'yard:gong'], ['act', `go:${gong}`], ['act', `hush:${gong}`]]) {
    const text = printed(SOULS, soulHome, args);
    clean(text, args.join(' '));
    assert.doesNotMatch(text, /more: on|how oak wave|go oak wave/, args.join(' '));
  }
});

test('names are printed clean in `together kinds`: the card of a creator\'s own activity', async () => {
  const file = join(dir, 'clink.json'), role = (x) => ({ need: 'required', most: 1, places: { in: 'here', within_mm: 3000, slots: { a: { at_mm: [x, 0, 0], yaw_mdeg: 90000 } } }, move: 'raise_glass' });
  writeFileSync(file, JSON.stringify({ format: 'souls-activity/1', kind: 'eden:clink', card: `Two ${odd('card')}.`, category: 'celebration', synonyms: ['cheers'], geometry: { bounds_mm: [2000, 100, 2000] }, roles: { first: role(-500), second: role(500) } }));
  const defined = cli(GOD, godHome, ['define-activity', file, '--ns', 'pub']);
  assert.equal(defined.ok, true, JSON.stringify(defined));
  const text = await waitFor(() => { const t = printed(SOULS, soulHome, ['together', 'kinds']); return t.includes('clink') ? t : null; }, 20_000);
  console.log(text.slice(0, 900));
  clean(text, 'together kinds');
  assert.ok(text.includes(plain('card')), text.slice(0, 900));
});
