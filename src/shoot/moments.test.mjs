// K56 (soulsimulation/soulsimulation#6208): `moments`, the cast's shot list. Two Souls' memory logs on this machine; the list
// merges their notable events into rows, newest first, one per place and two-minute stretch; it fits 2,000 characters
// with the rest counted, `--json` gives all, and `recordings film <row id>` films a row as K35 films its record, only
// after the owner's yes. A stand-in for Playwright draws here; the real world is moments.world.test.mjs.
process.env.TZ = 'UTC';
import { pairedHome, worldsOf } from '../../test/paired-home.mjs';
import '../../test/guard.mjs';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { homeCommand, listSouls } from '../home/commands.mjs';
import { ANSWER_MOST, ROW_ID, TOGETHER_MS, fitRows, momentsCommand, momentsOf, rowById, servedDay } from './moments.mjs';
import { recordingsDir } from './recordings.mjs';
import { recordingsCommand } from './recall.mjs';

// the world's row as the client's own pairing writes it, once for all these homes
const PAIRED = await pairedHome({ world: 'garden' });
const at = (hhmm, day = '2026-12-04') => `${day}T${hhmm}.000Z`;
const ev = (id, time, value, day) => ({ version: 'eden-memory-folder/1', kind: 'event', value: { id, at: at(time, day), world: 'garden', ...value } });
const arrive = (id, time, place, name, day) => ev(id, time, { type: 'arrival', placeId: place, seen: { [place]: name } }, day);
const meet = (id, time, who, place, name) => ev(id, time, { type: 'meet', person: who, placeId: place, seen: { [who.id]: who.name, [place]: name } });
const told = (id, time, to, text) => ev(id, time, { type: 'told', personIds: [to], text, channel: 'public-speech', seen: {} });
const heard = (id, time, from, text) => ev(id, time, { type: 'speech', personId: from, text, channel: 'public-speech', seen: {} });

const MIRA = 's_mira', BO = 's_bo';
const LOGS = {
  [MIRA]: [
    arrive('arrival:garden:1:pond', '08:00:00', 'garden-3', 'The pond', '2026-12-03'),
    arrive('arrival:garden:9:hall', '09:00:00', 'garden-7', 'Music hall'),
    meet('meet:garden:s_bo', '09:01:00', { id: BO, name: 'Bo' }, 'garden-7', 'Music hall'),
    told('told:m1', '09:01:30', BO, 'Hi Bo, lovely hall.'),
    arrive('arrival:garden:20:yard', '10:00:00', 'garden-9', 'Yard'),
  ],
  [BO]: [
    arrive('arrival:garden:8:hall', '08:59:00', 'garden-7', 'Music hall'),
    meet('meet:garden:s_mira', '09:01:10', { id: MIRA, name: 'Mira' }, 'garden-7', 'Music hall'),
    heard('speech:b1', '09:01:31', MIRA, 'Hi Bo, lovely hall.'),
    arrive('arrival:garden:30:gate', '09:30:00', 'garden-11', 'Gate'),
  ],
};

function homeWith(logs = LOGS) {
  const home = mkdtempSync(join(tmpdir(), 'k56-'));
  for (const [soul, log] of Object.entries(logs)) {
    const file = join(home, 'souls', soul, 'memory', 'log', 'memory-events.jsonl');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, log.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: worldsOf(PAIRED),
    souls: { [MIRA]: { name: 'Mira', world: 'garden' }, [BO]: { name: 'Bo', world: 'garden' } } }));
  return home;
}
const souls = (home) => listSouls(home);
const served = async () => 'yes';

/** A stand-in for Playwright, as recall.test.mjs's: the page draws the moment asked. */
function fakePw(seen = { urls: [] }) {
  let asked = null;
  const page = {
    goto: async (url) => { seen.urls.push(url); asked = Number(new URLSearchParams(new URL(url).hash.slice(1)).get('t')); },
    waitForTimeout: async () => {}, waitForFunction: async () => ({ jsonValue: async () => 'capture' }),
    screenshot: async (o) => { writeFileSync(o.path, Buffer.alloc(500, 7)); return Buffer.alloc(500); },
    evaluate: async (fn, args) => {
      const src = String(fn);
      if (src.includes('webgl2')) return true;
      if (src.includes('capture.aim')) return { spot: { id: args[1], name: 'Music hall', role: 'place' }, aim: { eye: [1, 9, 1], target: [0, 0, 0] } };
      if (src.includes('director')) return asked + 1_000_000;
      return undefined;
    },
  };
  return { seen, chromium: { launchPersistentContext: async () => ({ pages: () => [page], clearCookies: async () => {}, close: async () => {} }) } };
}

test('two Souls at one place within two minutes are one row naming both, newest first, each with its place, times and link', () => {
  const home = homeWith(), rows = momentsOf(home, souls(home));
  const hall = rows.filter((r) => r.place?.bare === 'garden-7');
  // Bo's arrival at 08:59 and Mira's at 09:00 are within two minutes, so the whole meeting is one row.
  assert.equal(hall.length, 1, JSON.stringify(rows.map((r) => [r.at, r.place?.name])));
  const [row] = hall;
  assert.deepEqual(row.souls.map((s) => s.name).sort(), ['Bo', 'Mira']);
  assert.equal(row.place.name, 'Music hall');
  assert.equal(row.at, at('08:59:00'));
  assert.match(row.text, /Mira: Met Bo for the first time at Music hall\./);
  assert.match(row.text, /Bo: Met Mira for the first time at Music hall\./);
  assert.ok(row.text.length <= 160, row.text);
  // The speech has no place of its own: it is where each Soul last arrived, so it joins the row.
  assert.ok(row.events.some((e) => e.soul === MIRA && /Spoke to Bo/.test(e.text)), JSON.stringify(row.events));
  const link = new URL(row.link);
  assert.equal(link.origin + link.pathname, PAIRED.page, 'the world\'s own page');
  assert.equal(link.searchParams.get('place'), 'garden-7');
  assert.equal(new URLSearchParams(link.hash.slice(1)).get('t'), String(Date.parse(row.at) * 1000));
  assert.match(row.id, ROW_ID);
  assert.deepEqual([row.still, row.film.soul], [null, BO], 'Bo remembers it first; nothing filmed yet');
  // Newest first; one row per place and stretch.
  assert.deepEqual(rows.map((r) => r.place.name), ['Yard', 'Gate', 'Music hall', 'The pond']);
  assert.deepEqual(rows.map((r) => r.souls.length), [1, 1, 2, 1]);
});

test('events at one place more than two minutes apart are two rows; --day and --days keep days', () => {
  const late = new Date(Date.parse(at('09:01:31')) + TOGETHER_MS + 1000).toISOString().slice(11, 19);
  const logs = { ...LOGS, [BO]: [...LOGS[BO].slice(0, 3), meet('meet:garden:s_cy', late, { id: 's_cy', name: 'Cy' }, 'garden-7', 'Music hall')] };
  const home = homeWith(logs), rows = momentsOf(home, souls(home)).filter((r) => r.place.bare === 'garden-7');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].souls.map((s) => s.name), ['Bo']);
  assert.deepEqual(momentsOf(home, souls(home), { day: '2026-12-03' }).map((r) => r.place.name), ['The pond']);
  assert.ok(momentsOf(home, souls(home), { days: 1 }).every((r) => r.day === '2026-12-04'));
});

test('a Soul may be named with a command of the home\'s: its own moments, told whole under the same ids; news and what pictures need answer as without it', async () => {
  const home = homeWith(), all = momentsOf(home, souls(home)), of = async (...args) => (await homeCommand(home, 'moments', ['--json', ...args])).moments;
  const his = await of('--soul', BO);
  assert.deepEqual(his.map((r) => r.id), all.filter((r) => r.souls.some((s) => s.id === BO)).map((r) => r.id));
  assert.deepEqual(his.map((r) => r.place.name), ['Gate', 'Music hall']);
  assert.deepEqual(his[1].souls.map((s) => s.name).sort(), ['Bo', 'Mira'], 'who else was there is told too');
  assert.deepEqual((await of('--soul', 'mira')).map((r) => r.place.name), ['Yard', 'Music hall', 'The pond'], 'by its name too');
  await assert.rejects(of('--soul', 'Cy'), { code: 'no-such-soul' });
  await assert.rejects(of('--soul'), { code: 'moments-usage' });
  // Mira was somewhere on eight newer days: the day the two met is not among her newest seven, and is Bo's newest
  const met = (soul, time) => arrive(`arrival:garden:met:${soul}`, time, 'garden-7', 'Music hall', '2026-11-20');
  const apart = homeWith({ [MIRA]: [met(MIRA, '09:00:00'), ...Array.from({ length: 8 }, (_, k) => arrive(`arrival:garden:${k}:yard`, '10:00:00', 'garden-9', 'Yard', `2026-12-0${k + 1}`))], [BO]: [met(BO, '09:01:00')] });
  const asked = async (soul) => (await homeCommand(apart, 'moments', ['--json', '--soul', soul])).moments, [one] = await asked(BO);
  assert.deepEqual(one.souls.map((s) => s.name), ['Mira', 'Bo'], 'the other is told however long ago it was for her');
  assert.equal(rowById(apart, souls(apart), one.id)?.id, one.id, 'and its id films it');
  assert.equal((await asked(MIRA)).length, 7, 'her newest seven days');
  const plain = async (command, ...args) => homeCommand(home, command, args).catch((e) => ({ refused: e.code }));
  assert.deepEqual(await plain('news', '--soul', BO), await plain('news'));
  assert.deepEqual(await plain('recordings', 'setup', '--soul', BO), await plain('recordings', 'setup'));
  assert.notEqual((await plain('recordings', 'setup')).code, 'usage');
});

test('the answer fits 2,000 characters with the rest counted; --json gives all; a world that no longer serves the day says so', async () => {
  const many = { [MIRA]: Array.from({ length: 40 }, (_, k) => arrive(`arrival:garden:${k}:p`, `${String(8 + Math.floor(k / 6)).padStart(2, '0')}:${String((k % 6) * 10).padStart(2, '0')}:00`, `garden-${k}`, `Place number ${k} with a long name`)) };
  const home = homeWith(many);
  const short = await momentsCommand(home, [], { souls: souls(home), served });
  assert.ok(JSON.stringify(short).length <= ANSWER_MOST, `${JSON.stringify(short).length}`);
  const shown = short.moments.length, more = Number(short.more.match(/^(\d+) more/)[1]);
  assert.equal(shown + more, 40);
  assert.match(short.moments[0], /^m[0-9a-f]{10} 2026-12-04 14:30 Place number 39 with a long name: Mira \| Mira: Went to .* \| still no, world serves it \| https?:/);
  const all = await momentsCommand(home, ['--json'], { souls: souls(home), served: async () => 'no' });
  assert.equal(all.moments.length, 40);
  assert.ok(all.moments.every((r) => r.served === 'no'));
  assert.match(fitRows(all.moments.map((r) => ({ ...r }))).moments[0], /world no longer serves it/);
  await assert.rejects(momentsCommand(home, ['--days', '0'], { souls: souls(home) }), { code: 'moments-usage' });
  await assert.rejects(momentsCommand(home, ['--day', 'today'], { souls: souls(home) }), { code: 'moments-usage' });
});

test('whether the world serves a moment: a HEAD of its day\'s public index; no history, no answer', async () => {
  const asked = [];
  const fetchFn = async (url, o) => { asked.push([String(url), o.method]); return { ok: false, status: 404 }; };
  assert.equal(await servedDay('https://soul.example/s/w/dev/history/', 20_426, { fetchFn }), 'no');
  assert.deepEqual(asked, [['https://soul.example/s/w/dev/history/history/everyone/events/00020426', 'HEAD']]);
  assert.equal(await servedDay('https://soul.example/h/', 1, { fetchFn: async () => ({ ok: true, status: 200 }) }), 'yes');
  assert.equal(await servedDay('https://soul.example/h/', 1, { fetchFn: async () => { throw new Error('refused'); } }), 'unknown');
  assert.equal(await servedDay(null, 1), 'unknown');
});

test('recordings film <row id> films the row as its record, only after the owner\'s yes, and the row then has its still', async () => {
  const home = homeWith(), pw = fakePw();
  const row = momentsOf(home, souls(home)).find((r) => r.place.bare === 'garden-7');
  const off = await homeCommand(home, 'recordings', ['film', row.id], { pw });
  assert.deepEqual([off.ok, off.made[0].code, off.moment, pw.seen.urls.length], [false, 'recordings-off', row.id, 0]);
  // The owner says yes for Mira: the row is filmed in Mira's recordings, as her own record of it.
  await recordingsCommand(home, MIRA, ['on'], { pw });
  const again = momentsOf(home, souls(home)).find((r) => r.id === row.id);
  assert.equal(again.film.soul, MIRA, 'the Soul whose owner said yes films it');
  const made = await homeCommand(home, 'recordings', ['film', row.id], { pw });
  assert.equal(made.ok, true, JSON.stringify(made));
  assert.equal(new URL(pw.seen.urls[0]).searchParams.get('place'), 'garden-7');
  assert.deepEqual(readdirSync(recordingsDir(join(home, 'souls', MIRA))).filter((f) => f.endsWith('.jpg')).length, 1);
  assert.equal(existsSync(recordingsDir(join(home, 'souls', BO))), false);
  const after = momentsOf(home, souls(home)).find((r) => r.id === row.id);
  assert.deepEqual(after.still, { soul: MIRA, record: again.film.record });
  assert.match((await momentsCommand(home, [], { souls: souls(home), served })).moments.find((l) => l.startsWith(row.id)), /still yes/);
  await assert.rejects(homeCommand(home, 'recordings', ['film', 'm0000000000'], { pw }), { code: 'no-such-moment' });
});

test('a row whose lines name no place of their own is filmed where its Soul last stood, at the line\'s own time', async () => {
  // As a local world writes it: a finished walk names the place; the lines heard there do not.
  const walked = (id, time) => ev(id, time, { type: 'outcome', receiptId: id, act: 'walk', phase: 'completed', summary: 'walk completed.', untrusted: true, learned: [], produced: [], met: [], placeId: 'garden:p-38', seen: { 'garden:p-38': 'p-38' } });
  const line = (id, time, from, name, text) => ev(id, time, { type: 'speech', personId: from, text, channel: 'public-speech', placeId: null, untrusted: true, seen: { [from]: name } });
  const home = homeWith({
    [MIRA]: [walked('terminal:m1', '19:03:30'), line('speech:m:1', '19:03:39', 'b-2', 'Bo', 'Hello Mira!')],
    [BO]: [walked('terminal:b1', '19:03:38'), line('speech:b:1', '19:03:39', 'b-0', 'Mira', 'Hello Bo!')],
  });
  const [row] = momentsOf(home, souls(home));
  assert.deepEqual([row.souls.length, row.place.bare, row.film.record, row.film.moment.place], [2, 'p-38', 'speech:b:1', 'p-38']);
  const pw = fakePw();
  await recordingsCommand(home, BO, ['on'], { pw });
  const made = await homeCommand(home, 'recordings', ['film', row.id], { pw });
  assert.equal(made.ok, true, JSON.stringify(made));
  assert.equal(new URLSearchParams(new URL(pw.seen.urls[0]).hash.slice(1)).get('t'), String(Date.parse(at('19:03:39')) * 1000));
  assert.deepEqual(momentsOf(home, souls(home))[0].still, { soul: BO, record: 'speech:b:1' });
});
