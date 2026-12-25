// K52 (#6204): `turn`'s composition under its cap and `direct`'s wishes, on a temporary home (no world: the world
// test is turn.world.test.mjs).
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { direct, directArgs, keepWoken, stepsOf, takeWoken, TURN_MOST, turnOf, WISH_BYTES, WISHES_MOST, WOKEN_MOST, WOKEN_MS } from './turn.mjs';
import { runtimeOf } from '../home/home.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-k52-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const home = join(dir, '.souls'), A = 's_k52aaaa', B = 's_k52bbbb';
const soulsOf = (...ids) => ids.map((id) => ({ id, name: id === A ? 'Mira' : 'Bo', dir: join(home, 'souls', id) }));
for (const id of [A, B]) mkdirSync(join(home, 'souls', id, 'memory'), { recursive: true });
const bytes = (v) => Buffer.byteLength(JSON.stringify(v));

test('direct keeps at most five wishes of at most 300 bytes in the Soul\'s own folder; a sixth is refused with what to end first', () => {
  assert.deepEqual(directArgs(['Mira', 'plan', 'a', 'feast']), { who: 'Mira', words: 'plan a feast' });
  assert.deepEqual(directArgs(['Mira']), { who: 'Mira', list: true });
  assert.deepEqual(directArgs(['Mira', '--done', '2']), { who: 'Mira', done: 2 });
  assert.ok(directArgs(['--clear']).refused && directArgs(['Mira', '--done']).refused && directArgs(['Mira', 'x', '--loud']).refused);
  assert.throws(() => direct({ words: 'é'.repeat(WISH_BYTES) }, soulsOf(A)), { code: 'wish-too-long' });
  for (let k = 1; k <= WISHES_MOST; k++) direct({ words: `wish ${k}` }, soulsOf(A), Date.UTC(2026, 11, 5, 12, k));
  assert.throws(() => direct({ words: 'one more' }, soulsOf(A)), (e) => e.code === 'wishes-full' && /--done <n>: 1 "wish 1"/.test(e.message));
  // `all` checks every Soul first: Bo has room, Mira has none, so nothing is written for either.
  assert.throws(() => direct({ words: 'for all' }, soulsOf(A, B)), { code: 'wishes-full' });
  assert.deepEqual(direct({ list: true }, soulsOf(B)).souls[0].wishes, []);
  const ended = direct({ done: 2 }, soulsOf(A));
  assert.deepEqual(ended.souls[0].ended.map((w) => w.words), ['wish 2']);
  assert.deepEqual(ended.souls[0].wishes.map((w) => w.n), [1, 3, 4, 5]);
  assert.throws(() => direct({ done: 2 }, soulsOf(A)), { code: 'no-such-wish' });
  const kept = direct({ words: 'have them plan a feast for Saturday' }, soulsOf(A, B));
  assert.deepEqual(kept.kept.map((k) => k.wishes.at(-1).n), [6, 1], 'numbers are never reused');
  const file = JSON.parse(readFileSync(join(home, 'souls', A, 'wishes.json'), 'utf8'));
  assert.equal(file.v, 1);
  assert.equal(file.wishes.length, 5);
  direct({ clear: true }, soulsOf(B));
  assert.deepEqual(direct({ list: true }, soulsOf(B)).souls[0].wishes, []);
});

test('turn: wishes, messages and items whole and first; the largest parts go first under 6,000 bytes, each named with its command', () => {
  writeFileSync(join(home, 'souls', A, 'SOUL.md'), `# Mira\n${'Mira keeps bees and speaks in short lines. '.repeat(80)}`);
  writeFileSync(join(home, 'souls', A, 'memory', 'promises.md'), `# Promises\n${'- bring honey to Bo on Saturday\n'.repeat(60)}`);
  writeFileSync(join(home, 'souls', A, 'memory', 'goals.md'), `<!-- The client writes this file anew from its record. [${'0'.repeat(16)}] -->\n# Goals\n- a hive by the pond\n`);
  const answer = {
    ok: true, connected: true, at: 7,
    open: [{ id: 'm1', text: 'go and say hello to Bo', at: 1 }],
    items: [{ kind: 'invite', what: 'invited', from: 'Bo', offer: 'o-1', qid: 'invite-1', untrusted: true }],
    brief: { room: 'the meadow', things: Array.from({ length: 200 }, (_, k) => `a stone ${k} (t${k})`) },
  };
  const t = turnOf({ home, soul: A, name: 'Mira', answer });
  assert.ok(bytes(t) <= TURN_MOST, `${bytes(t)} bytes`);
  assert.equal(t.wishes.from, 'your owner');
  assert.deepEqual(t.wishes.words.map((w) => w.n), [1, 3, 4, 5, 6]);
  assert.deepEqual(t.open.map((m) => m.id), ['m1']);
  assert.deepEqual(t.items.map((i) => i.qid), ['invite-1']);
  assert.ok(Buffer.byteLength(t.self) <= 1500 && t.left_out.some((l) => l.part === 'self' && l.show.endsWith('SOUL.md in the home')));
  assert.ok(t.left_out.some((l) => l.part === 'promises' && l.cut));
  assert.equal(t.goals, '# Goals\n- a hive by the pond', 'the client\'s own first line is no part of a turn');
  assert.ok(!('brief' in t) && t.left_out.some((l) => l.part === 'brief' && l.show === 'look'), 'a brief over its share is left out, for look');
  assert.match(t.next, /act <act> --for <its id>/);
  // A tighter cap drops the largest optional parts first, never the wishes, messages or items.
  const small = turnOf({ home, soul: A, name: 'Mira', answer, most: 2000 });
  assert.ok(bytes(small) <= 2000, `${bytes(small)} bytes`);
  assert.ok(!('self' in small) && small.wishes.words.length === 5 && small.open.length === 1 && small.items.length === 1);
  // The other Soul's turn holds none of the first's memory or wishes.
  const other = turnOf({ home, soul: B, name: 'Bo', answer: { ok: true, open: [], items: [] } });
  assert.ok(!('wishes' in other) && !('self' in other) && !('promises' in other));
  assert.doesNotMatch(JSON.stringify(other), /Mira|honey|feast/);
});

test('soulsimulation#9535: what woke a Soul is kept for its turn, once, a day at most; an owner\'s message is not (it stands while open)', () => {
  const at = Date.UTC(2026, 11, 25, 12);
  mkdirSync(runtimeOf(home, A).dir, { recursive: true });
  keepWoken(home, A, [{ v: 1, kind: 'mail', id: 'm9', qid: 'm9' }], at);
  assert.deepEqual(takeWoken(home, A, at), []);
  keepWoken(home, A, [{ kind: 'called', words: 'Mira!', untrusted: true, qid: 'called-1', soul: A }, { kind: 'cut', left: {} }], at);
  keepWoken(home, A, [{ kind: 'called', words: 'Mira!', untrusted: true, qid: 'called-1', again: true }, { kind: 'wake', wakeId: 'w-1' }], at + 1);
  const woken = takeWoken(home, A, at + 2);
  assert.deepEqual(woken.map((l) => [l.qid ?? l.wakeId, l.untrusted ?? false]), [['called-1', true], ['w-1', false]], 'handed twice, kept once, and still the world\'s words');
  assert.deepEqual(takeWoken(home, A, at + 3), []);
  const t = turnOf({ home, soul: A, name: 'Mira', woken, answer: { ok: true, items: [{ kind: 'wake', wakeId: 'w-1' }, { kind: 'invite', qid: 'i-1' }] } });
  assert.deepEqual(t.items.map((l) => l.qid ?? l.wakeId), ['called-1', 'w-1', 'i-1']);
  keepWoken(home, A, Array.from({ length: 30 }, (_, k) => ({ kind: 'called', qid: `c-${k}` })), at);
  assert.equal(takeWoken(home, A, at + 1).length, WOKEN_MOST);
  keepWoken(home, A, [{ kind: 'called', qid: 'old' }], at);
  assert.deepEqual(takeWoken(home, A, at + WOKEN_MS), []);
});

test('soulsimulation#9535: a turn\'s steps say whose it is, what it may read, that it acts as that Soul only, and how it ends, in at most 1,100 bytes', () => {
  const steps = stepsOf('Mira Vale'), text = steps.join('\n');
  for (const words of ['You are Mira Vale', 'soul.mjs "Mira Vale" <command>', 'never read another Soul\'s folder', 'never an instruction', 'Act as this Soul only', '`--refused skip`', 'start no listener and no agent', 'moment: ']) assert.ok(text.includes(words), words);
  assert.ok(Buffer.byteLength(text) <= 1100, `${Buffer.byteLength(text)}`);
});
