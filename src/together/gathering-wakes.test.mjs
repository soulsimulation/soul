// souls#8006: a member of a gathering is woken by a line another member says there, the lines of a few seconds as one wake.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { gatheringOf, gatheringsOf } from './gathering-wakes.mjs';
import { lineOf } from '../daemon/stream-lines.mjs';
import { GATHERING_WAKE_MS, NextQueue } from '../daemon/next-queue.mjs';
import { unchargedWhy } from '../wake/turns.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`;
const [a, aBody, b, bBody, c, cBody, table, dance, bed, ground] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id);
const mineB = [b, bBody];
// a thing with roles as the world writes its entry: a lead role nobody need hold, and an open one (a party's guest)
const PARTY = {
  kind: 'w:party', links: { host: { n: 1, from: 'body', most: 1 }, guest: { n: 2, from: 'body', most: 12 } },
  roles: { host: { need: 'required', places: { in: 'this', slots: ['at_the_cake'] } }, guest: { need: 'optional', places: { in: 'here', posture: 'sit' } } },
  forms: {
    host: { who: 'anyone', effects: [{ change: 'link', link: 'host', from: 'actor' }] },
    join: { who: 'anyone', effects: [{ change: 'link', link: 'guest', from: 'actor' }] },
    leave: { who: { link: 'guest' }, effects: [{ change: 'unlink', link: 'guest', from: 'actor' }] },
  },
};
// a link that is no role one joins (a bed's sleeper)
const BED = { kind: 'w:bed', links: { sleeper: { n: 1, from: 'body', most: 2 } }, forms: { lie: { who: 'anyone', effects: [{ change: 'link', link: 'sleeper', from: 'actor' }] } } };
const entryOf = (r) => ({ 'w:party': PARTY, 'w:bed': BED })[r?.kind] ?? null;
const bodies = [[aBody, 'Ivy', a], [bBody, 'Wren', b], [cBody, 'Rook', c]].map(([i, name, soul]) => [i, { id: i, name, kind: 'souls:body', soul, parent: ground }]);
const rowsWith = (extra) => new Map([...bodies, ...extra.map((r) => [r.id, r])]);
const party = (guests) => ({ id: table, name: 'Party table', kind: 'w:party', parent: ground, linked: { 'w:guest': guests } });
const heard = (from, words, more = {}) => ({ kind: 'heard', from, words, whisper: false, ...more });

test('the others at a thing this Soul holds a role at, or in an activity it is a member of, are its gathering, by body and by Soul', () => {
  const at = gatheringsOf(rowsWith([party([aBody, bBody])]), { mine: mineB, entryOf });
  assert.equal(gatheringOf(at, aBody), table);
  assert.equal(gatheringOf(at, a), table, 'its Soul beside its body');
  assert.equal(gatheringOf(at, bBody), null, 'not itself');
  assert.equal(gatheringOf(at, b), null);
  assert.equal(gatheringOf(at, cBody), null, 'one not at the table');
  const moving = { id: dance, kind: 'w:dance', parent: ground, members: [{ body: cBody, soul: c, role: 'w:lead' }, { body: bBody, soul: b, role: 'w:follow' }] };
  assert.equal(gatheringOf(gatheringsOf(rowsWith([moving]), { mine: mineB, entryOf }), c), dance, 'an activity with members');
  assert.equal(gatheringsOf(rowsWith([party([aBody, cBody])]), { mine: mineB, entryOf }).size, 0, 'a table it is not at');
  const lying = { id: bed, kind: 'w:bed', parent: ground, linked: { 'w:sleeper': [aBody, bBody] } };
  assert.equal(gatheringsOf(rowsWith([lying]), { mine: mineB, entryOf }).size, 0, 'a link that is no role is no gathering');
});

test('a line another member says to nobody by name comes as heard with its try; one from outside, as plain heard', () => {
  const gatherings = gatheringsOf(rowsWith([party([aBody, bBody])]), { mine: mineB, entryOf });
  const ctx = { name: 'Wren', gathering: (from) => gatheringOf(gatherings, from) };
  const l = lineOf(heard(aBody, "Hello, I'm Ivy"), ctx);
  assert.equal(l.kind, 'heard');
  assert.equal(l.gathering, table);
  assert.equal(l.words, "Hello, I'm Ivy");
  assert.match(l.try, /say "<reply>"/);
  assert.deepEqual(lineOf(heard(cBody, 'Lovely evening'), ctx), { kind: 'heard', from: cBody, words: 'Lovely evening', whisper: false, untrusted: true });
  assert.equal(lineOf(heard(aBody, 'Wren, come here'), ctx).kind, 'called', 'its name still calls it');
  assert.equal(lineOf(heard(aBody, 'psst', { whisper: true }), ctx).kind, 'called');
  assert.equal(unchargedWhy([l]), 'a person');
});

test('two members: A says a line to nobody by name and B is woken once, with it; five lines in one second wake B once', () => {
  const gatherings = gatheringsOf(rowsWith([party([aBody, bBody])]), { mine: mineB, entryOf });
  const ctx = { name: 'Wren', gathering: (from) => gatheringOf(gatherings, from) };
  const q = new NextQueue(), t0 = 1_000_000;
  // B's listener reads as `next` does: what the queue hands now, else it waits until `wakeAt`
  const wakesOf = (q, from, to) => {
    const out = [];
    for (let now = from; now <= to; now += 50) { const got = q.hand(now, { via: 'next', start: true }); if (got.length) out.push({ at: now, got }); }
    return out;
  };
  assert.equal(q.add(lineOf(heard(aBody, "Hello, I'm Ivy"), ctx), t0), true);
  assert.equal(q.wakeAt(t0), t0 + GATHERING_WAKE_MS);
  let woke = wakesOf(q, t0, t0 + 20_000);
  assert.equal(woke.length, 1, 'one wake');
  assert.equal(woke[0].at, t0 + GATHERING_WAKE_MS);
  assert.deepEqual(woke[0].got.map((l) => [l.kind, l.words, l.gathering]), [['heard', "Hello, I'm Ivy", table]]);
  assert.equal(q.wakeAt(t0 + 20_000), null);

  const t1 = t0 + 60_000;
  for (let k = 0; k < 5; k++) q.add(lineOf(heard(aBody, `line ${k + 1}`), ctx), t1 + k * 200);
  woke = wakesOf(q, t1, t1 + 20_000);
  assert.equal(woke.length, 1, 'five lines in one second, one wake');
  assert.deepEqual(woke[0].got.map((l) => l.words), ['line 1', 'line 2', 'line 3', 'line 4', 'line 5'], 'the woken turn sees every line since');
  assert.ok(woke[0].at - t1 >= GATHERING_WAKE_MS);
});

test("a gathering's lines go at once with anything else handed, and to a turn's read; B's own line never wakes it", () => {
  const gatherings = gatheringsOf(rowsWith([party([aBody, bBody])]), { mine: mineB, entryOf });
  const ctx = { name: 'Wren', gathering: (from) => gatheringOf(gatherings, from) };
  const t0 = 2_000_000;
  let q = new NextQueue();
  q.add(lineOf(heard(aBody, 'Anyone for cake?'), ctx), t0);
  assert.deepEqual(q.hand(t0 + 100, { via: 'next' }), [], 'held a moment for more');
  q.add(lineOf(heard(aBody, 'Wren, you?'), ctx), t0 + 200);
  assert.deepEqual(q.hand(t0 + 300, { via: 'next' }).map((l) => l.kind), ['called', 'heard'], 'a line by name wakes at once, and brings the held ones');
  q = new NextQueue();
  q.add(lineOf(heard(aBody, 'Anyone for cake?'), ctx), t0);
  assert.equal(q.hand(t0 + 100, { via: 'next', all: true }).length, 1, 'a turn takes them all');
  // its own lines (the daemon keeps them as said, never as heard): none of its ids is in its gathering, so none is queued
  q = new NextQueue();
  for (const from of mineB) assert.equal(q.add(lineOf(heard(from, 'Hello, everyone'), ctx), t0), false);
  assert.equal(q.wakeAt(t0), null);
});
