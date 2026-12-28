// T6 of #5269: `help <activity>` prints the how-to of an activity's kind from its entry, as the world serves it
// (`<home>/kinds/`). Proved on the lecture and the rack bay, from the repository's own entries. No world, no daemon.

import { strict as assert } from 'node:assert';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { help } from '../cli/souls.mjs';
import { activityHelp, clientHelp, CREATOR_NOTE, howToOf } from './activity.mjs';
import { kindsHeld } from '../check/state.mjs';
import { encode } from '../history/day.mjs';
import { atSocket, runtimeOf } from '../home/home.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const ENTRIES = ['together/dance_floor', 'gathering/lecture', 'hall/lecture', 'construction/rack_bay', 'construction/rack_beam', 'construction/rack_upright'];

/** A home whose kinds folder holds those entries, written as the daemon writes them (`<kind, : as .>.json`). */
function homeWithEntries() {
  const home = mkdtempSync(join(tmpdir(), 'souls-help-'));
  mkdirSync(join(home, 'kinds'));
  for (const e of ENTRIES) {
    const kind = JSON.parse(readFileSync(join(repo, 'kit/share/content/kinds', `${e}.json`), 'utf8')).kind;
    copyFileSync(join(repo, 'kit/share/content/kinds', `${e}.json`),join(home, 'kinds', `${kind.replaceAll(':', '.')}.json`));
  }
  return home;
}

test('help lecture: the lecture\'s card, its how-to with the acts of its steps, its places and who sends each act', () => {
  const home = homeWithEntries();
  try {
    const h = help(home, null, 'lecture');
    assert.equal(h.ok, true);
    assert.equal(h.howto[0].kind, 'eden:lecture', 'the kind named exactly comes first');
    assert.equal(h.howto[1].kind, 'eden:hall_lecture', 'then a kind whose name holds the word');
    const [l, hall] = h.howto;
    assert.equal(l.what, 'A lecture: one Soul speaks from the lectern while others sit and listen.');
    assert.deepEqual(l.how, ['Begin the lecture with its topic, speak, then finish it. (act begin:<id> topic=<text>, then act finish:<id>)']);
    assert.deepEqual(l.places, ['speaker: one', 'listener: up to 120', 'lectern: where one stands']);
    assert.deepEqual(l.acts, ['act begin:<id> topic=<text>   anyone', 'act attend:<id>   anyone', 'act finish:<id>   the speaker']);
    assert.equal(l.find, 'find lecture');
    assert.deepEqual(hall.how, ['Take the lectern, speak, then step down: that ends it. (join <id>, then leave <id>)'], 'souls#6929: its role\'s own enter and exit are the one join and leave');
    assert.ok(!hall.acts.some((a) => a.startsWith('act lapse')), 'a form only the world sends is no act of a Soul\'s');
    assert.deepEqual(help(home, null, 'hall lecture').howto.map((x) => x.kind), ['eden:hall_lecture']);
    assert.deepEqual(help(home, null, 'lectern').howto.map((x) => x.kind), ['eden:hall_lecture', 'eden:lecture'], 'by a synonym on its card');
    assert.equal(help(home, null, 'talk').topic, 'talk', 'K32: a page\'s name keeps its page');
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('souls#6929: help dance floor names `join <id>` and `leave <id>` for its roles, never their own enter and exit acts', () => {
  const home = homeWithEntries();
  try {
    const [floor] = help(home, null, 'dance floor').howto;
    assert.equal(floor.kind, 'eden:dance_floor');
    const all = [...floor.how, ...floor.acts].join('\n');
    for (const own of ['play_the_deck', 'join_the_dance', 'stop_playing', 'leave_the_dance']) assert.ok(!all.includes(`act ${own}`), `${own} is not named: ${all}`);
    assert.ok(floor.how.every((h) => h.includes('join <id>')), floor.how.join('\n'));
    assert.ok(floor.how.every((h) => h.includes('leave <id>')), floor.how.join('\n'));
    assert.ok(floor.acts.includes('act stop_the_music:<id>   the dj'), floor.acts.join('\n'));
    assert.ok(floor.acts.includes('leave <id>   a member'));
    assert.match(floor.in_a_rule, /with no turn: (act [a-z_]+:<id>( \| )?)+$/, 'soulsimulation#9535: the acts for a rule or a step stand apart');
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('help rack bay: the bay\'s card and each slot with what fits it; help build and help carry are their pages', () => {
  const home = homeWithEntries();
  try {
    const h = help(home, null, 'rack bay');
    assert.deepEqual(h.howto.map((x) => x.kind), ['mars:rack_bay']);
    assert.deepEqual(h.howto[0], {
      kind: 'mars:rack_bay',
      what: 'A rack bay: two frames 2.9 m apart, four beams between, each seated by a crew.',
      how: [JSON.parse(readFileSync(join(repo, 'kit/share/content/kinds/construction/rack_bay.json'), 'utf8')).text.howto_build],
      slots: ['upright_a: takes rack upright', 'upright_b: takes rack upright', 'beam_high_l: takes rack beam', 'beam_high_r: takes rack beam', 'beam_low_l: takes rack beam', 'beam_low_r: takes rack beam'],
      find: 'find rack bay',
    });
    assert.match(h.howto[0].how[0], /^Six build it: two carry each frame/, '#5377: the bay says how it is built');
    assert.deepEqual(help(home, null, 'rack_bay').howto[0].kind, 'mars:rack_bay');
    assert.match(help(home, null, 'build').text, /^# help build\n/, 'a topic word keeps its topic');
    assert.match(help(home, null, 'carry').text, /^# help carry\n/);
    assert.throws(() => help(home, null, 'nothing like it'), (e) => e.code === 'help-topics' && /help <activity>/.test(e.message));
    assert.throws(() => help(join(home, 'nowhere'), null, 'lecture'), { code: 'help-topics' }, 'a home holding no entries');
  } finally { rmSync(home, { recursive: true, force: true }); }
});

/** A copy whose root holds one creator kind's record (`souls:kind`, #3697), as `check/state.test.mjs` builds one. */
function copyWithCreatorKind(entry) {
  const scope = Uint8Array.from(Buffer.from('ab'.repeat(16), 'hex'));
  const node = (k, kind, fields, children) => encode(new Map([[1, [scope, k]], [2, kind], [6, new Map(fields)], ...(children ? [[10, children]] : [])]));
  const records = { a1: node(2, 'souls:kind@1220kk', [[1, `${entry.kind}@1220aa`], [2, Buffer.from(JSON.stringify(entry))]]) };
  records.root = node(1, 'souls:place@1220pp', [], [Buffer.from('a1', 'hex')]);
  return { roots: () => JSON.stringify({ x: 'root' }), record: (h) => records[h] ?? null };
}

test('K12: help <activity> covers a creator\'s own kinds, from the copy, with the folder\'s; one with no how-to says so', () => {
  const home = homeWithEntries();
  try {
    const cinema = { format: 'souls-entry/1', kind: 'gene:cinema', owner: 'thing', card: { text: 'card', synonyms: ['syn_film'] },
      text: { card: 'A cinema: a screen and rows of seats.', syn_film: 'film' },
      links: { viewer: { most: 40 } }, forms: { watch: { who: 'anyone' }, project: { who: { link: 'viewer' }, takes: { reel: { type: 'thing' } } } } };
    // As the daemon's `help` op reads them: the folder's entries and the copy's creator kinds.
    const kinds = kindsHeld(join(home, 'kinds'), copyWithCreatorKind(cinema));
    assert.throws(() => help(home, null, 'cinema'), { code: 'help-topics' }, 'the folder alone holds no creator kind');
    const h = activityHelp(home, 'cinema', kinds);
    assert.equal(h.howto.length, 1, 'held by its full name and its plain name, listed once');
    assert.deepEqual(h.howto[0], {
      kind: 'gene:cinema', what: 'its creator\'s words: "A cinema: a screen and rows of seats."', places: ['viewer: up to 40'],
      acts: ['act watch:<id>   anyone', 'act project:<id> reel=<thing>   the viewer'], find: 'find cinema',
      untrusted: true, note: `its entry has no how-to text: its card, places and acts are all it says; ${CREATOR_NOTE}`,
    });
    assert.deepEqual(activityHelp(home, 'film', kinds).howto.map((x) => x.kind), ['gene:cinema'], 'by a synonym on its card');
    assert.equal(activityHelp(home, 'eden:lecture', kinds).howto[0].kind, 'eden:lecture', 'by the kind as inspect shows it');
    assert.equal(activityHelp(home, 'lecture', kinds).howto[0].kind, 'eden:lecture', 'the world\'s kinds are still there');
    assert.equal(activityHelp(home, 'lecture', kinds).howto[0].note, undefined, 'a kind with a how-to has no note');
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('K12: the CLI asks the Soul\'s running client for help <activity>; with none running, the folder answers', async () => {
  const home = homeWithEntries(), soul = 's_k12help';
  mkdirSync(join(home, 'souls', soul), { recursive: true });
  const asked = [];
  const server = createServer((c) => c.on('data', (d) => {
    asked.push(JSON.parse(String(d)));
    c.end(JSON.stringify({ ok: true, activity: 'cinema', howto: [{ kind: 'gene:cinema' }] }) + '\n');
  }));
  try {
    assert.equal(await clientHelp(home, soul, 'cinema', 500), null, 'no client running');
    await new Promise((ok) => atSocket(runtimeOf(home, soul).socket, (at) => server.listen(at, ok)));
    const r = await clientHelp(home, soul, 'cinema', 2000);
    assert.deepEqual(asked, [{ op: 'help', topic: 'cinema' }]);
    assert.deepEqual(r.howto, [{ kind: 'gene:cinema' }]);
  } finally {
    await new Promise((ok) => server.close(ok));
    rmSync(home, { recursive: true, force: true });
  }
});

test('soulsimulation#10336: help says who holds a thing in words, and drives a bicycle by the place it goes to', () => {
  const cup = { kind: 'eden:cup', text: { card: 'A cup.' }, card: { text: 'card' }, forms: { take: { who: 'anyone' }, sip: { who: 'holder' } } };
  assert.deepEqual(howToOf(cup).acts, ['act take:<id>   anyone', 'act sip:<id>   whoever holds it']);
  const bicycle = { kind: 'eden:bicycle', text: { card: 'A bicycle.', howto_ride: 'Get on, then steer.' }, card: { text: 'card' },
    vehicle: { drive: 'saddle', steer: 'steer', ground: 'level' }, slots: { saddle: { posture: 'sit' } },
    forms: { ride: { who: 'anyone' }, steer: { who: 'holder', takes: { toward: { type: 'thing', select: { of: 'things' } } } } },
    howtos: { ride: { text: 'howto_ride', steps: [{ form: 'ride' }, { form: 'steer' }] } } };
  const h = howToOf(bicycle);
  assert.deepEqual(h.how, ['Get on, then steer. (act ride:<id>, then act drive:<place>)']);
  assert.deepEqual(h.acts, ['act ride:<id>   anyone', 'act drive:<place>   whoever sits in its saddle']);
});

test('soulsimulation#11169: help <an act of the body\'s own> says that act first, then the kinds whose name has the word', () => {
  const read = (e) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${e}.json`, import.meta.url), 'utf8'));
  const kinds = Object.fromEntries(['body/humanoid', 'calisthenics/group_push_ups'].map((e) => { const k = read(e); return [k.kind, k]; }));
  const push = activityHelp('', 'push', kinds).howto;
  assert.deepEqual(push.map((h) => h.kind), ['eden:humanoid', 'eden:group_push_ups']);
  assert.deepEqual(push[0], { kind: 'eden:humanoid', what: 'an act of your own body', how: ['It is in your hand then and goes where you go, until `set-down <its id> here`.'],
    acts: ['act push:<its id>'], needs: ['a free hand', 'the thing moved by push', 'within reach of the thing'] });
  assert.deepEqual([activityHelp('', 'pick up', kinds).howto[0].acts, activityHelp('', 'bow', kinds).howto[0].acts], [['act pick_up:<its id>'], ['act bow']]);
  assert.deepEqual(activityHelp('', 'push ups', kinds).howto.map((h) => h.kind), ['eden:humanoid', 'eden:group_push_ups']);
  assert.equal(activityHelp('', 'frobnicate', kinds), null);
  // A creator's own kind is held by its full name, its plain one too, and before the world's (`kindsHeld`): never one's body.
  const mine = { format: 'souls-entry/1', kind: 'my:body', owner: 'family', card: {}, text: {}, forms: { read_your_mail: { who: 'anyone' }, bow: { who: 'anyone', takes: { gold: { type: 'thing' } } } } };
  const held = { [`my:body@${'a'.repeat(64)}`]: mine, 'my:body': mine, ...kinds };
  assert.deepEqual([activityHelp('', 'read your mail', held), activityHelp('', 'bow', held)], [null, activityHelp('', 'bow', kinds)]);
  assert.equal(activityHelp('', 'bow', { ...kinds, 'eden:bird': { ...mine, kind: 'eden:bird' } }), null, 'of two families it is not known which is one\'s own');
});
