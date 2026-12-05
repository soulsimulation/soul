// #6086: the engine writes a run's end as {1: body, 2: how (CBOR bytes), 3: pose, 4: the node it stands on} (worldd
// `note_with`), a walk's as `souls:move-ended`, and names the walk's target only when it starts (`souls:move-started`
// field 6). The feeder keeps one of this Soul's own as an outcome at that place, so memory knows when and where; another's
// is not this Soul's to remember. The log still opens through the shipping line's own validators.
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openMemoryFolder, PROJECTION_BUDGETS } from '../soul/memory-folder.mjs';
import { readLog } from '../soul/digest.mjs';
import { feederFor } from './feeder.mjs';
import { soulDirOf } from './memory.mjs';
import { momentsOf } from '../shoot/moments.mjs';

const SOUL = 's_k35', hex = (s) => Buffer.from([0x40 + s.length, ...Buffer.from(s)]).toString('hex');   // CBOR bytes, as the daemon's entry JSON gives them

test('the engine\'s own run ends are remembered where they ended; another Soul\'s are not', () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'k35-feed-')));   // memory refuses a path through a symlink
  const feeder = feederFor(home, SOUL, { world: 'dev', realOf: (e) => Date.parse('2026-12-05T15:00:00Z') + e.sequence * 1000 });
  const entry = (sequence, actor, name, fields) => ({ sequence, at: sequence * 1_000_000, actor, events: [{ name, fields }] });
  const ended = (sequence, actor, name, how) => entry(sequence, actor, name, { 1: 'ab-1', 2: hex(how), 3: '831a0001', 4: 'cd-1' });
  feeder.feed([
    entry(5, SOUL, 'souls:move-started', { 1: 'ab-1', 4: 'cd-1', 6: 'cd-71' }),
    ended(7, SOUL, 'souls:move-ended', 'done'),          // got there: at the place it walked to
    ended(8, SOUL, 'souls:act-ended', 'blocked: a wall'), // at the node it stands on
    ended(9, 's_other', 'souls:move-ended', 'done'),
  ]);
  feeder.feed([ended(7, SOUL, 'souls:move-ended', 'done')]);   // again: written once
  const out = readLog(soulDirOf(home, SOUL)).map((r) => r.value).filter((v) => v.type === 'outcome');
  assert.deepEqual(out.map((v) => [v.act, v.phase, v.placeId]), [['walk', 'completed', 'dev:cd-71'], ['act', 'failed', 'dev:cd-1']]);   // memory keys a place by its world
  assert.equal(out[0].at, '2026-12-05T15:00:07.000Z');
  openMemoryFolder(soulDirOf(home, SOUL), { logs: join('memory', 'log'), personFiles: false, budgets: PROJECTION_BUDGETS }).known();
});

// K56 (souls#6208): the world names a Soul's own line by its body's id, not its Soul's. Kept as heard, the day read
// "Mira: Heard Mira speak."; it is the Soul's own, said.
test('a Soul\'s own line, named by its body\'s id, is kept as said; another\'s as heard', () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'k56-said-')));
  const words = { w1: 'Hello, Bo.', n1: 'Mira', w2: 'Hi Mira.', n2: 'Bo' };
  const feeder = feederFor(home, SOUL, { world: 'dev', textOf: (r) => words[r] ?? null, mine: (id) => id === 'ab-9' });
  const said = (sequence, actor, w, n) => ({ sequence, at: sequence, actor, events: [{ name: 'souls:said', fields: { 1: w, 2: n } }] });
  feeder.feed([said(3, 'ab-9', 'w1', 'n1'), said(4, 'ab-12', 'w2', 'n2')]);
  feeder.feed([said(3, 'ab-9', 'w1', 'n1')]);   // again: written once
  const lines = readLog(soulDirOf(home, SOUL)).map((r) => r.value).filter((v) => v.type === 'told' || v.type === 'speech');
  assert.deepEqual(lines.map((v) => [v.type, v.personId ?? null, v.text]), [['told', null, 'Hello, Bo.'], ['speech', 'ab-12', 'Hi Mira.']]);
});

// K56: a thing a Soul walked to (a pavilion) has no name in the walk's end; the copy's name for it is kept with it.
test('a walk\'s end at a thing is kept with the copy\'s name for it', () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'k56-place-')));
  const feeder = feederFor(home, SOUL, { world: 'dev', mine: (id) => id === 'ab-9', placeOf: (id) => (id === 'cd-71' ? 'Commons pavilion' : null) });
  const entry = (sequence, name, fields) => ({ sequence, at: sequence, actor: 'ab-9', events: [{ name, fields }] });
  feeder.feed([entry(5, 'souls:move-started', { 1: 'ab-9', 6: 'cd-71' }), entry(7, 'souls:move-ended', { 1: 'ab-9', 2: hex('done'), 4: 'cd-1' })]);
  const [out] = readLog(soulDirOf(home, SOUL)).map((r) => r.value).filter((v) => v.type === 'outcome');
  assert.equal(out.placeId, 'dev:cd-71');
  assert.equal(out.seen['dev:cd-71'], 'Commons pavilion');
});

// K56's row, from memory fed as the stream names things: Mira walks to the pavilion, says a line, hears Bo's.
test('moments: Mira\'s row names the pavilion and has her speaking, never hearing herself', () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'k56-row-')));
  const t0 = Date.parse('2026-12-05T15:00:00Z'), words = { w1: 'Hello Bo, lovely to meet you here.', n1: 'Mira', w2: 'Hello Mira, likewise!', n2: 'Bo' };
  const feeder = feederFor(home, SOUL, { world: 'dev', name: 'Mira', textOf: (r) => words[r] ?? null, realOf: (e) => t0 + e.sequence * 1000, now: () => new Date(t0 + 9000).toISOString(),
    mine: (id) => id === 'ab-9', placeOf: (id) => (id === 'cd-71' ? 'commons-pavilion' : null) });
  const entry = (sequence, actor, name, fields) => ({ sequence, at: sequence, actor, events: [{ name, fields }] });
  feeder.feed([
    entry(5, 'ab-9', 'souls:move-started', { 1: 'ab-9', 6: 'cd-71' }), entry(7, 'ab-9', 'souls:move-ended', { 1: 'ab-9', 2: hex('done'), 4: 'cd-1' }),
    entry(9, 'ab-9', 'souls:said', { 1: 'w1', 2: 'n1' }), entry(10, 'ab-12', 'souls:said', { 1: 'w2', 2: 'n2' }),
  ]);
  const rows = momentsOf(home, [{ id: SOUL, name: 'Mira', world: 'dev' }]), text = JSON.stringify(rows.map((r) => [r.place?.name, r.events.map((e) => e.text)]));
  assert.ok(!/Heard Mira/.test(text), text);
  assert.ok(rows.some((r) => r.place?.name === 'commons-pavilion' && r.events.some((e) => /^(Spoke|Talked with Bo)/.test(e.text))), text);
});
