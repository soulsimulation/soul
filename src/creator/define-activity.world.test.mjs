// define-activity on a real local world (soulsimulation/soulsimulation#7307): N2's test world seeded with one Soul and a creator,
// served by `worldd serve` behind the real gateway, as state.world.test.mjs runs it. The creator defines an activity
// from one short file (`souls-activity/1`) in its own namespace and places one; the seeded Soul joins it by its role's
// join form, takes its place there, and leaves by its leave form. The toast's short file is defined too. It needs a world
// whose creator's kinds hold roles and that makes their activities as it runs (souls#7307, souls#7309): WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a souls build.
// Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { CREATOR_PAGES_DIR, ENTRY_FORMAT } from './souls-god.mjs';
import { withoutNotes } from './define-place.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-7307-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json']];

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
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  // the world's entries, as a pairing keeps them (`<home>/kinds/*.json`)
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  return home;
}

let soulHome, godHome, soulToken, gatewayUrl, otherHome;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  gatewayUrl = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gatewayUrl);
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  const otherToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[1], otherId = `s_${otherToken.split('.')[0].slice('soul-'.length)}`;
  otherHome = homeFor('other', otherId, otherToken, gatewayUrl);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`), runtimeOf(otherHome, otherId));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  cli(SOULS, otherHome, ['status']);
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' })).connected);
  await waitFor(async () => { const s = await request(daemons[2].socket, { op: 'status' }); return s.connected && !s.syncing; });
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };
const done = (a) => assert.equal(a.phase ?? a.final ?? a.result, 'done', JSON.stringify(a));
const shortFile = (name, body) => { const f = join(dir, name); writeFileSync(f, JSON.stringify(body)); return f; };

test('a short file is defined in the world, and the Soul joins it by its role\'s form, takes its place and leaves', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const bench = shortFile('story_bench.json', {
    format: 'souls-activity/1', kind: 'eden:story_bench', card: 'One tells a story here; one listens.', category: 'talk', synonyms: ['story'],
    geometry: { bounds_mm: [2400, 900, 2400] },
    roles: {
      teller: { need: 'required', most: 1, places: { in: 'this', slots: { at_the_front: { at_mm: [0, 0, -900] } } }, howto: { tell: 'Stand at the front to tell; step away to stop.' } },
      listener: { need: 'optional', most: 1, places: { in: 'this', slots: { at_the_side: { at_mm: [900, 0, 0], yaw_mdeg: 180000 } } } },
    },
  });
  const defined = cli(GOD, godHome, ['define-activity', bench, '--ns', 'yard']);
  assert.equal(defined.ok, true, JSON.stringify(defined));
  assert.match(defined.defines[0], /^yard:story_bench@1220[0-9a-f]{64}$/);
  const kinds = cli(GOD, godHome, ['describe']).kinds;
  assert.ok(kinds[defined.defines[0]], 'the copy holds the definition');
  const id = placed(cli(GOD, godHome, ['place', 'yard:story_bench', '--in', ground.id, '--at', '9,0,7']));

  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  const body = await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000), bodyId = typeof body === 'string' ? body : body.id;
  done(cli(SOULS, soulHome, ['act', `join_teller:${id}`, '--wait']));
  const there = await waitFor(() => { const d = cli(GOD, godHome, ['describe', bodyId]); return d.in?.[0]?.id === id ? d : null; }, 10_000);
  console.log(`the Soul joined as teller: it is in ${there.in.map((x) => x.id).join(' < ')}`);
  done(cli(SOULS, soulHome, ['act', `leave_teller:${id}`, '--wait']));
  await waitFor(() => cli(GOD, godHome, ['describe', bodyId]).in?.[0]?.id !== id, 10_000);
});

test('the toast\'s short file is defined, its roles and standing places with it', () => {
  const toast = shortFile('raise_a_toast.json', {
    format: 'souls-activity/1', kind: 'eden:raise_a_toast', card: 'A toast: one proposes, all raise their glasses together.', category: 'celebration', synonyms: ['toast'],
    geometry: { bounds_mm: [3000, 100, 3000] },
    roles: {
      proposer: { need: 'required', most: 1, places: { in: 'here', within_mm: 3000, slots: { head: { at_mm: [0, 0, -1200], yaw_mdeg: 270000 } } }, move: 'raise_glass', on_beat: true },
      guest: { need: 'required', most: 2, places: { in: 'here', within_mm: 3000, slots: { g1: { at_mm: [1039, 0, 600], yaw_mdeg: 150000 }, g2: { at_mm: [-1039, 0, 600], yaw_mdeg: 30000 } } }, move: 'raise_glass', on_beat: true },
    },
  });
  const defined = cli(GOD, godHome, ['define-activity', toast, '--ns', 'party']);
  assert.equal(defined.ok, true, JSON.stringify(defined));
  assert.match(defined.defines[0], /^party:raise_a_toast@/);
});

test('souls#7319: an activity defined while two Souls are connected is listed and offered by its word, without pairing again', async () => {
  const words = () => cli(SOULS, soulHome, ['together', 'kinds']).activities?.map((a) => a.word) ?? [];
  assert.ok(!words().includes('clink'), 'not served before it is defined');
  const clink = shortFile('clink.json', {
    format: 'souls-activity/1', kind: 'eden:clink', card: 'Two clink glasses.', category: 'celebration', synonyms: ['cheers'],
    geometry: { bounds_mm: [2000, 100, 2000] },
    roles: {
      first: { need: 'required', most: 1, places: { in: 'here', within_mm: 3000, slots: { a: { at_mm: [-500, 0, 0], yaw_mdeg: 90000 } } }, move: 'raise_glass' },
      second: { need: 'required', most: 1, places: { in: 'here', within_mm: 3000, slots: { b: { at_mm: [500, 0, 0], yaw_mdeg: 270000 } } }, move: 'raise_glass' },
    },
  });
  const defined = cli(GOD, godHome, ['define-activity', clink, '--ns', 'pub']);
  assert.equal(defined.ok, true, JSON.stringify(defined));
  const t0 = Date.now();
  await waitFor(() => words().includes('clink'), 10_000);
  console.log(`listed by the connected Soul ${Date.now() - t0} ms after the definition`);
  assert.equal(cli(SOULS, otherHome, ['act', 'life:join']).ok, true);
  const other = await waitFor(() => cli(SOULS, otherHome, ['status']).body, 20_000), otherBody = typeof other === 'string' ? other : other.id;
  const offered = cli(SOULS, soulHome, ['together', 'offer', 'clink', otherBody]);
  assert.equal(offered.ok, true, JSON.stringify(offered));
  assert.equal(offered.phase, 'done', JSON.stringify(offered));
  assert.ok(offered.changed.names.some((n) => /^clink_activity \d+ \(new\)$/.test(n)), JSON.stringify(offered.changed));
  // The other Soul, connected all along, lists it too, and the offerer takes its offer back by its word.
  await waitFor(() => cli(SOULS, otherHome, ['together', 'kinds']).activities?.some((a) => a.word === 'clink'), 10_000);
  assert.equal(cli(SOULS, soulHome, ['together', 'withdraw', 'clink']).ok, true);
});

// soulsimulation/soulsimulation#9461: a second revision of the creator's own kind. The plain name places the newest
// one the world pinned; `describe` says which revision each thing is, short, and `place` takes that back as it is.
test('after a second revision the plain name places the newest, and each thing says which revision it is', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const file = (name, roles) => shortFile(name, { format: 'souls-activity/1', kind: 'eden:reading_circle', card: 'One reads aloud; the others listen.', category: 'talk', synonyms: ['reading'], geometry: { bounds_mm: [2400, 900, 2400] }, roles });
  const reader = { need: 'required', most: 1, places: { in: 'this', slots: { at_the_front: { at_mm: [0, 0, -900] } } } };
  const listener = { need: 'optional', most: 1, places: { in: 'this', slots: { at_the_side: { at_mm: [900, 0, 0] } } } };
  const first = cli(GOD, godHome, ['define-activity', file('circle.1.json', { reader, listener }), '--ns', 'yard']).defines[0];
  const one = placed(cli(GOD, godHome, ['place', 'yard:reading_circle', '--in', ground.id, '--at', '20,0,7']));
  const second = cli(GOD, godHome, ['define-activity', file('circle.2.json', { reader, listener, scribe: { need: 'optional', most: 1, places: { in: 'this', slots: { at_the_back: { at_mm: [0, 0, 900] } } } } }), '--ns', 'yard']).defines[0];
  assert.notEqual(first, second);
  await waitFor(() => cli(GOD, godHome, ['describe']).kinds[second]);
  // the plain name: the newest, whichever way the two hashes sort
  const short = (full) => `${full.split('@')[0]}@${full.split('@')[1].slice(4, 12)}`;
  assert.deepEqual(cli(GOD, godHome, ['check', 'place', 'yard:reading_circle', '--in', ground.id, '--at', '26,0,7']).revisions, { 'yard:reading_circle': short(second) }, 'a check says which revision the plain name means');
  const answer = cli(GOD, godHome, ['place', 'yard:reading_circle', '--in', ground.id, '--at', '26,0,7']), two = placed(answer);
  assert.deepEqual(answer.revisions, { 'yard:reading_circle': short(second) }, 'the answer names the revision it placed');
  assert.equal(cli(GOD, godHome, ['check', 'place', second, '--in', ground.id, '--at', '44,0,7']).revisions, undefined, 'a full name needs no such word');
  const d1 = await waitFor(() => { const d = cli(GOD, godHome, ['describe', one]); return d.newer ? d : null; }), d2 = cli(GOD, godHome, ['describe', two]);
  assert.deepEqual([d1.revision, d1.newer], [short(first), short(second)]);
  assert.deepEqual([d2.revision, d2.newer], [short(second), undefined]);
  assert.ok(d2.slots && Object.keys(d2.slots).length > Object.keys(d1.slots).length, 'each thing reads its own revision\'s slots');
  // the older one by what describe gave, as it is; and by fewer letters while they tell it apart
  const three = placed(cli(GOD, godHome, ['place', d1.revision, '--in', ground.id, '--at', '32,0,7']));
  assert.equal(cli(GOD, godHome, ['describe', three]).revision, d1.revision);
  assert.equal(cli(GOD, godHome, ['check', 'place', d1.revision.slice(0, -4), '--in', ground.id, '--at', '38,0,7']).ok, true);
  // a piece that fits none, and the empty piece's neighbours: refused with what it could mean
  const none = cli(GOD, godHome, ['check', 'place', 'yard:reading_circle@ffffffff', '--in', ground.id, '--at', '38,0,7']);
  assert.equal(none.code, 'edit.kind-unknown');
  assert.deepEqual(none.choices.slice().sort(), [first, second].sort(), 'both revisions, to choose from');
  // the library's namespace keeps its rule: the humanoid body has one revision here, so its plain name still means it
  assert.equal(cli(GOD, godHome, ['check', 'place', first, '--in', ground.id, '--at', '38,0,7']).ok, true, 'a full name works as before');
});

// soulsimulation/soulsimulation#10090: here and not in creator.test.mjs, whose world has no bodies: such a world
// refuses every form that sets a timer (`effect-needs-the-runner`), and the loom comes to rest by one.
// #11484: the page is what an agent has in place of the whole format, so all it shows is made and used here.
test('the record in `help acts`, copied as it stands, is made and placed by the page\'s one command, and a Soul sits down and does its act, twice', async () => {
  const page = readFileSync(join(CREATOR_PAGES_DIR, 'acts.md'), 'utf8'), text = /```json\n([\s\S]*?)```/.exec(page)[1];
  const record = join(dir, 'guide-loom.json');
  writeFileSync(record, text); // its `//` lines with it
  // the command as the page writes it, but for the spot
  const words = /`node ~\/\.souls\/soul\.mjs god (define loom\.json --place [^`]*)`/.exec(page)[1].split(' ').map((w) => ({ 'loom.json': record, '3,4': '9,12' })[w] ?? w);
  const made = cli(GOD, godHome, words);
  assert.equal(made.ok, true, JSON.stringify(made));
  const loom = placed(made.placed), kind = made.defines[0].split('@')[0];
  // the same words again: the kind is there already, and there is one more of it
  const again = cli(GOD, godHome, words.map((w) => (w === '9,12' ? '14,12' : w)));
  assert.deepEqual([again.ok, again.kind], [true, kind], JSON.stringify(again));
  assert.notEqual(placed(again.placed), loom);
  if (!cli(SOULS, soulHome, ['status']).body) assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  /** The thing as the Soul's copy has it, once it is so. */
  let last;
  const when = (so, id = loom) => waitFor(() => {
    cli(SOULS, soulHome, ['look']); // brings the copy current
    last = cli(SOULS, soulHome, ['inspect', id]);
    return last.ok && so(last.state ?? {}, last) ? last : null;
  }, 30_000).catch((e) => { throw new Error(`${e.message}: ${JSON.stringify(last)}`); });
  const offer = async (name, so = () => true, id = loom) => (await when((s, seen) => so(s) && seen.offers?.some((o) => o.name === name), id)).offers.find((o) => o.name === name);
  // one who stands walks up and does it, at the other one
  const other = placed(again.placed);
  done(cli(SOULS, soulHome, ['act', (await offer('weave', () => true, other)).act, '--wait']));
  await when((s) => s.rows === 1, other);
  done(cli(SOULS, soulHome, ['act', (await offer('sit')).act, '--wait']));
  for (let n = 1; n <= 2; n++) {
    done(cli(SOULS, soulHome, ['act', (await offer('weave', (s) => !s.weaving)).act, '--wait'])); // the world's own answer: a refusal is printed by its name
    assert.equal((await when((s) => !!s.weaving)).state.rows, n);
  }
  await when((s) => !s.weaving); // it comes to rest by itself
  // The page's field that always moves, and its gate, in a record of their own.
  const more = JSON.parse(withoutNotes(text)), mill = JSON.parse(`{${/`("unit": "count", "default": \{[^`]*)`/.exec(page)[1]}}`);
  Object.assign(more, { kind: 'mine:mill' });
  more.state.open = { ...more.state.weaving, n: 31 }, more.geometry.doorway = 'open'; // its gate
  more.state.mill = { n: 30, type: 'timed', audience: { rule: 'everyone' }, ...mill };
  more.looks.table.push({ do: 'rotate', part: 'light', axis: 'y', field: 'mill', range: [0, 9000000000000], to: [0, 9000000000000] });
  writeFileSync(record, JSON.stringify(more));
  const second = cli(GOD, godHome, ['define', record, '--place', '--near', loom]);
  assert.equal(second.ok, true, JSON.stringify(second));
  placed(second.placed);
  // A record with a mistake is refused with where the format is written, and nothing is placed.
  writeFileSync(record, '{"format": "souls-entry/1", ');
  const wrong = cli(GOD, godHome, ['define', record, '--place', '--at', '9,20']);
  assert.equal(wrong.code, 'kind.invalid', JSON.stringify(wrong));
  assert.ok(wrong.fix.includes(ENTRY_FORMAT) && wrong.fix.includes('help acts'), wrong.fix);
});

test('a world\'s own kinds and the things of them come back from its file, once; a clone of one is one more', async () => {
  const own = (name, tint) => ({
    format: 'souls-entry/1', kind: `yard:${name}`, owner: 'thing', geometry: { bounds_mm: [300, 900, 300] },
    state: { rung: { n: 28, type: 'bool', default: false, audience: { rule: 'everyone' } } },
    points: { front: { role: 'stand', at_mm: [0, 0, 700], yaw_mdeg: 180000 } },
    forms: { ring: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'rung', is: false, says: 'busy' }], steps: [{ step: 'walk_to', point: 'front' }], effects: [{ change: 'set', field: 'rung', to: true, event: 'rang' }] } },
    looks: { shape: { shapes: [{ kind: 'box', at: [0, 450, 0], size: [300, 900, 300], round: 0, tint: 'wood', pitch: 0 }], round: 0, palette: { wood: tint }, tags: ['bell'] } },
    text: { card: `A small ${name}.`, busy: 'It rang' }, card: { text: 'card', category: 'signs' },
  });
  const nodes = () => cli(GOD, godHome, ['describe']).nodes, of = (name) => nodes().filter((n) => n.kind.startsWith(`yard:${name}@`) || n.kind === `yard:${name}`);
  /** The definitions of the two in the world's file `name`: [full name, record, id]. */
  const kindsIn = (name) => {
    const file = join(dir, name);
    assert.equal(cli(GOD, godHome, ['export', file]).ok, true);
    return JSON.parse(readFileSync(file, 'utf8')).nodes.filter((n) => n.kind.startsWith('souls:kind') && /^yard:(bell|gong)@/.test(n.fields[1])).map((n) => [n.fields[1], n.fields[2].hex, n.id]).sort();
  };
  const ground = nodes().find((n) => /:ground$/.test(n.kind)).id;
  for (const [name, tint] of [['bell', '#7d5a3a'], ['gong', '#aa7711']]) assert.equal(cli(GOD, godHome, ['define', shortFile(`${name}.json`, own(name, tint))]).ok, true);
  const were = [placed(cli(GOD, godHome, ['place', 'yard:bell', '--in', ground, '--at', '12,0,8', '--title', 'the old bell'])), placed(cli(GOD, godHome, ['place', 'yard:gong', '--in', ground, '--at', '14,0,8']))];
  const kinds = kindsIn('own.json');
  assert.equal(kinds.length, 2);
  assert.ok(kinds.every(([name]) => name.length > 64), 'the file holds their full names, as every file made before does');
  for (const id of [...were, ...kinds.map((k) => k[2])]) assert.equal(cli(GOD, godHome, ['remove', id]).ok, true);
  assert.deepEqual([of('bell'), of('gong'), kindsIn('without.json')], [[], [], []], 'nothing of them is left');

  const first = cli(GOD, godHome, ['import', join(dir, 'own.json')]);
  assert.deepEqual([first.ok, first.placed], [true, 4], JSON.stringify(first));
  const [bell] = of('bell');
  assert.ok(bell && !were.includes(bell.id) && of('gong').length === 1);
  assert.equal(bell.name, 'the old bell');
  assert.deepEqual(kindsIn('after.json').map((k) => k.slice(0, 2)), kinds.map((k) => k.slice(0, 2)), 'the same records under the same names: looks, words and acts');
  const again = cli(GOD, godHome, ['import', join(dir, 'own.json')]);
  assert.deepEqual([again.ok, again.edits, again.placed], [true, 0, 0], JSON.stringify(again));

  const copy = cli(GOD, godHome, ['clone', bell.id, '--at', '16,4']);
  assert.equal(copy.ok, true, JSON.stringify(copy));
  assert.deepEqual(of('bell').map((n) => n.kind), [bell.kind, bell.kind]);

  if (!cli(SOULS, soulHome, ['status']).body) assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  await waitFor(() => { cli(SOULS, soulHome, ['look']); return cli(SOULS, soulHome, ['inspect', bell.id]).ok; }, 20_000);
  done(cli(SOULS, soulHome, ['act', `ring:${bell.id}`, '--wait']));
});

test('soulsimulation/soulsimulation#11560: the purse, the apple and the stall in `help coins`, copied as they stand: earned, spent, refused when short, and the sum stays', async () => {
  const [purse, apple, stall] = [...readFileSync(join(CREATOR_PAGES_DIR, 'coins.md'), 'utf8').matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]);
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const define = (name, text) => { const file = join(dir, `${name}.json`); writeFileSync(file, text); const r = cli(GOD, godHome, ['define', file]); assert.equal(r.ok, true, JSON.stringify(r)); return r; };
  assert.match(purse, /"default":10/);
  define('purse', purse.replace('"default":10', '"default":4'));
  define('apple', apple); // the page brings what it sells: this world has no apple of its own
  const full = define('stall', stall).full_names;
  assert.match(full['town:apple'], /^town:apple@1220[0-9a-f]{64}$/, 'the name the page writes short is filled in');
  // a kind of the creator's own, improved once: its newest revision, as `place` takes it
  const bun = (mm) => define('bun', JSON.stringify({ format: 'souls-entry/1', kind: 'town:bun', owner: 'thing', geometry: { bounds_mm: [mm, mm, mm] }, motion: { how: 'one_hand' }, loose: { ever: true } })).defines[0];
  const [first, newest] = [bun(80), bun(90)];
  assert.notEqual(first, newest);
  assert.equal(define('buns', stall.replace('town:stall', 'town:bun_stall').replace('town:apple', 'town:bun')).full_names['town:bun'], newest);
  if (!cli(SOULS, soulHome, ['status']).body) assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  const own = placed(cli(GOD, godHome, ['place', 'town:purse', '--in', ground.id, '--at', '9,0,15'])), shop = placed(cli(GOD, godHome, ['place', 'town:stall', '--in', ground.id, '--at', '10,0,16']));
  /** The coins in both, once the purse holds `n`. */
  const when = (n) => waitFor(() => {
    cli(SOULS, soulHome, ['look']);
    const [a, b] = [own, shop].map((id) => cli(SOULS, soulHome, ['inspect', id]).state?.coins);
    return a === n ? [a, b] : null;
  }, 20_000);
  await when(4);
  done(cli(SOULS, soulHome, ['act', 'pick_up', own, '--wait']));
  await waitFor(() => { cli(SOULS, soulHome, ['look']); return cli(SOULS, soulHome, ['inspect', own]).parent !== ground.id; }, 20_000);
  done(cli(SOULS, soulHome, ['act', `buy:${shop}`, '--wait']));
  assert.deepEqual(await when(1), [1, 53]);
  assert.ok(cli(SOULS, soulHome, ['look']).holding?.some((x) => /^town:apple/.test(x.kind)), 'the apple is in its hand');
  const short = cli(SOULS, soulHome, ['act', `buy:${shop}`, '--wait']);
  assert.equal(short.ok, false, JSON.stringify(short));
  done(cli(SOULS, soulHome, ['act', `sweep:${shop}`, '--wait']));
  assert.deepEqual(await when(3), [3, 51]);
});
