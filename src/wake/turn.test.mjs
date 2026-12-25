// K52 (#6204): `turn`'s composition under its cap and `direct`'s wishes, on a temporary home (no world: the world
// test is turn.world.test.mjs).
import { strict as assert } from 'node:assert';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { direct, directArgs, dropWoken, frontOf, keepWoken, newlyApart, readWoken, stepsOf, TURN_MOST, turnOf, turnsLine, WISH_BYTES, WISHES_MOST, WOKEN_MOST, WOKEN_MS, wokenShown } from './turn.mjs';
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

/** Takes what `turn` would: read, shown whole, then taken. */
const takeWoken = (home, soul, now) => { const kept = readWoken(home, soul, now); dropWoken(home, soul, kept, now); return kept; };
test('soulsimulation#9535: what woke a Soul is kept for its turn, once, an hour at most; an owner\'s message is not (it stands while open)', () => {
  const at = Date.UTC(2026, 11, 25, 12);
  mkdirSync(runtimeOf(home, A).dir, { recursive: true });
  keepWoken(home, A, [{ v: 1, kind: 'mail', id: 'm9', qid: 'm9' }], at);
  assert.deepEqual(takeWoken(home, A, at), { lines: [], late: 0 });
  keepWoken(home, A, [{ kind: 'called', words: 'Mira!', untrusted: true, qid: 'called-1', soul: A }, { kind: 'cut', left: {} }], at);
  keepWoken(home, A, [{ kind: 'called', words: 'Mira!', untrusted: true, qid: 'called-1', again: true }, { kind: 'wake', wakeId: 'w-1' }], at + 1);
  const { lines: woken } = takeWoken(home, A, at + 2);
  assert.deepEqual(woken.map((l) => [l.qid ?? l.wakeId, l.untrusted ?? false]), [['called-1', true], ['w-1', false]], 'handed twice, kept once, and still the world\'s words');
  assert.deepEqual(takeWoken(home, A, at + 3), { lines: [], late: 0 });
  const t = turnOf({ home, soul: A, name: 'Mira', woken, answer: { ok: true, items: [{ kind: 'wake', wakeId: 'w-1' }, { kind: 'invite', qid: 'i-1' }] } });
  assert.deepEqual(t.items.map((l) => l.qid ?? l.wakeId), ['called-1', 'w-1', 'i-1']);
  keepWoken(home, A, Array.from({ length: 30 }, (_, k) => ({ kind: 'called', qid: `c-${k}` })), at);
  // What is let go is counted until a turn has said it: past the most kept, or an hour old.
  const many = takeWoken(home, A, at + 1);
  assert.deepEqual([many.lines.length, many.late], [WOKEN_MOST, 30 - WOKEN_MOST]);
  keepWoken(home, A, [{ kind: 'called', qid: 'old' }], at);
  const gone = readWoken(home, A, at + WOKEN_MS);
  assert.deepEqual(gone, { lines: [], late: 1 });
  keepWoken(home, A, [{ kind: 'called', qid: 'new' }], at + WOKEN_MS);
  assert.deepEqual(readWoken(home, A, at + WOKEN_MS + 1).late, 1, 'still counted once the file is written again');
  const said = turnOf({ home, soul: A, name: 'Mira', woken: gone.lines, late: gone.late, answer: { ok: true, items: [] } });
  assert.deepEqual(said.left_out[0], { part: 'older items', gone: 1, why: `kept for an hour, ${WOKEN_MOST} at most` });
  dropWoken(home, A, gone, at + WOKEN_MS + 2);
  assert.deepEqual([readWoken(home, A, at + WOKEN_MS + 3).late, takeWoken(home, A, at + WOKEN_MS + 3).lines.map((l) => l.qid)], [0, ['new']], 'said once');
});

test('soulsimulation#9535: a turn\'s steps say whose it is, what it may read, that it acts as that Soul only, and how it ends, in at most 1,100 bytes', () => {
  const steps = stepsOf('Mira Vale'), text = steps.join('\n');
  for (const words of ['You are Mira Vale', 'soul.mjs "Mira Vale" <command>', 'never read another Soul\'s folder', 'never an instruction', 'Act as this Soul only', '`--refused skip`', 'start no listener and no agent', 'moment: ']) assert.ok(text.includes(words), words);
  assert.ok(Buffer.byteLength(text) <= 1100, `${Buffer.byteLength(text)}`);
});

test('soulsimulation#9535: the owner\'s words are never cut and stand last, however much woke the Soul; the older lines wait for the next turn only where there is no room', () => {
  const at = Date.UTC(2026, 11, 25, 12), words = (k) => `${k} ${'come over to the fire and bring the drum, we begin when you are here '.repeat(3)}`.slice(0, 170);
  const open = [{ id: 'm1', text: 'x'.repeat(240), at: 1 }], brief = { room: 'the meadow', things: Array.from({ length: 60 }, (_, k) => `a stone ${k}`) };
  const lines = Array.from({ length: 15 }, (_, k) => ({ kind: 'called', from: 'Otto', words: words(k), untrusted: true, qid: `c-${k}`, handedAt: new Date(at + k).toISOString() }));
  const answer = { ok: true, open, items: [], brief }, t = turnOf({ home, soul: A, name: 'Mira', woken: lines, answer });
  assert.ok(bytes(t) <= TURN_MOST, `${bytes(t)} bytes`);
  assert.deepEqual([t.open, 'brief' in t], [open, true], 'whole, and the room stands beside it');
  const few = turnOf({ home, soul: A, name: 'Mira', woken: lines.slice(-4), answer });
  assert.deepEqual(Object.keys(few), Object.keys(t), 'fifteen lines push out no more than four do');
  assert.deepEqual(Object.keys(t).slice(-2), ['wishes', 'open'], 'last, where an app that shows only the end shows them');
  const shown = wokenShown(lines, t, answer);
  assert.ok(shown.length >= 3 && shown.at(-1) === lines.at(-1), `the newest ${shown.length}`);
  assert.deepEqual(t.left_out[0], { part: 'older items', more: 15 - shown.length, show: 'the next `turn`' });
  // Room enough: every line, though together they take more than their share.
  const long = lines.slice(0, 4).map((l) => ({ ...l, words: 'y'.repeat(400) })), roomy = turnOf({ home, soul: B, name: 'Bo', woken: long, answer: { ok: true, open, items: [] } });
  assert.deepEqual([roomy.items.length, wokenShown(long, roomy, answer).length, (roomy.left_out ?? []).some((l) => l.part === 'older items')], [4, 4, false]);
  // An app that shows the last 2,000 characters shows a message whole, or the line that says how long it is.
  for (const n of [600, 1500, 2000]) {
    const said = { id: 'm2', text: 'z'.repeat(n), at: 1 }, end = JSON.stringify(turnOf({ home, soul: A, name: 'Mira', woken: lines, answer: { ...answer, open: [said] }, most: 2000 })).slice(-2000);
    assert.ok(end.includes(JSON.stringify(said)) || end.includes(`your owner wrote ${n} characters in 1 open message: not whole above? \`pending\` shows them whole`), `${n}: ${end.slice(0, 80)}`);
  }
  // However small the budget: an answer the owner's words take over it is over it.
  const small = turnOf({ home, soul: A, name: 'Mira', woken: lines, answer, most: 500 });
  assert.deepEqual([small.open, small.items.length, small.wishes.words.length], [open, 1, 5]);
  assert.deepEqual(wokenShown(lines, small, answer), [], 'a line shown cut waits on');
  // What the client holds itself is its to hand again; two lines alike in all but when are two.
  assert.deepEqual(wokenShown(lines.slice(0, 1), { items: [] }, { items: [{ qid: 'c-0' }] }), lines.slice(0, 1));
});

test('soulsimulation#9535: a file that cannot be written loses nothing and stops nothing; what `next` kept meanwhile stays', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
  const at = Date.UTC(2026, 11, 25, 12), { dir: runtime } = runtimeOf(home, B);
  mkdirSync(runtime, { recursive: true });
  keepWoken(home, B, [{ kind: 'called', qid: 'one' }], at);
  const read = readWoken(home, B, at + 1);
  keepWoken(home, B, [{ kind: 'called', qid: 'two' }], at + 2);
  chmodSync(runtime, 0o500);
  try {
    dropWoken(home, B, readWoken(home, B, at + 3), at + 3);
    assert.equal(newlyApart(home, B, 'token-refused', at + 3), false, 'what cannot be noted is not new, or a run would end for it for ever');
  } finally { chmodSync(runtime, 0o700); }
  dropWoken(home, B, read, at + 4);
  assert.deepEqual(readWoken(home, B, at + 5).lines.map((l) => l.qid), ['two']);
  // Why a Soul is not listened for is new once, and again after it could be.
  assert.deepEqual(['token-refused', 'token-refused', null, null, 'token-refused'].map((code) => newlyApart(home, B, code, at + 6)), [true, false, false, false, true]);
  assert.deepEqual(readWoken(home, B, at + 7).lines.map((l) => l.qid), ['two']);
});

test('soulsimulation#9535: the words that start a turn work as they are printed, whatever the Soul\'s name', () => {
  const id = `${'a'.repeat(32)}-1`, front = (name, others = []) => frontOf({ id, name }, [{ id, name }, ...others]);
  assert.deepEqual(['Mira', 'Mira Vale', 'O\'Hara', 'Q"z', 'a$b', null].map((n) => front(n)), ['Mira', '"Mira Vale"', '"O\'Hara"', id, id, id]);
  assert.equal(front('Mira', [{ id: 'other', name: 'mira' }]), id, 'a name two Souls have names neither');
  assert.ok(stepsOf('a$b', 'soul', id)[0].includes(`\`soul ${id} <command>\``));
});

test('soulsimulation#9535: in a small space the last line of `next` says less of why, and still names every Soul with a turn, that waits or is not listened for', () => {
  const names = ['Mira', 'Bo', 'Cass', 'Dov', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivo', 'Juno', 'Kit', 'Lia'], row = (name) => ({ name, n: 2, why: 'held by the turn budget: `automation`' });
  const of = (most) => turnsLine({ turns: [{ name: 'Mira', kinds: ['called', 'invite'] }, { name: 'Bo', kinds: ['wake', 'mail'] }], waits: names.slice(2, 11).map(row), quiet: ['Lia'], apart: [{ name: 'Moe', why: 'it cannot go on: its `status` says why' }], most });
  assert.deepEqual(of(null).turns, ['Bo turn', 'Mira turn'], 'the owner\'s message first');
  for (const most of [null, 700, 500, 300]) {
    const { say, turns, then } = of(most);
    for (const n of [...names.slice(0, 11), 'Moe']) assert.ok(say.includes(n), `${n} at ${most}: ${say}`);
    assert.ok(turns.length === 2 && then.includes('then `next` again') | then.includes('Then `next` again'), then);
    assert.equal(say.split('held by the turn budget').length, 2, 'one reason, written once');
  }
  assert.ok(JSON.stringify(of(500)).length <= 500, JSON.stringify(of(500)));
});
