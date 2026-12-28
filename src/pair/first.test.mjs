// souls#6417: the first walk, on recorded answers of the reads it asks (`first.reads.json`): `eden`, a Soul just
// arrived on a local Eden with another Soul a metre away; `empty3`, a Soul on the empty template with a bench, a long
// table and an armchair placed. Each case below is one rule of the list, made from those answers by changing what the
// rule is about (no Soul, every seat taken, a place it cannot reach...). No world, no daemon.
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { FIRST_FAR_M, FIRST_MARK, FIRST_NEXT_BYTES, FIRST_PLAN_SAY, FIRST_RULES, firstCommand, firstGiven, firstNext, firstPlan, firstWalk } from './first.mjs';
import { PAIR_ANSWER_MOST, pairAnswer, requestOf, startedAnswer } from '../cli/souls.mjs';
import { soulDirOf } from '../memory/memory.mjs';
import { outOfShape } from '../cli/shape.test.mjs';

const READS = JSON.parse(readFileSync(new URL('./first.reads.json', import.meta.url), 'utf8'));
const PREFIX = 'node ~/.souls/soul.mjs';
const copy = (v) => structuredClone(v);
const opOf = (req) => (req.op === 'status' ? 'map' : req.op);

/** A recorded world: its answers by request, each changeable by `edit(req, answer)`; an unasked read fails. */
function world(name, edit = (_req, a) => a) {
  const by = new Map(READS[name].map(([req, a]) => [JSON.stringify(req), a]));
  const asked = [];
  const ask = async (req) => {
    asked.push(req);
    const { quiet, ...read } = req; // the same read, only not told as one by the agent
    assert.equal(quiet, req.op === 'look' ? true : undefined);
    const a = by.get(JSON.stringify(read));
    // a read the recording did not make: what the copy would say of it (a can it cannot judge, a thing it lacks)
    const got = a ? copy(a) : req.op === 'can' ? { ok: true, can: 'unknown' } : { ok: false, code: 'not-recorded' };
    return edit(req, got) ?? got;
  };
  return { ask, asked };
}
const walk = (name, edit, opts = {}) => firstWalk({ ask: world(name, edit).ask, prefix: PREFIX, within: 0, ...opts });
const target = (act) => /act (\S+) --wait/.exec(act)?.[1]?.replace(/^[a-z_]+:/, '') ?? null;
const inspected = (name) => new Map(READS[name].filter(([r]) => r.op === 'inspect').map(([r, a]) => [r.this, a]));
const ME_EDEN = READS.eden.find(([r]) => r.op === 'status')[1].map.me.id;

test('A1 shape: on Eden, a place to see, a thing to use and the Soul near to greet, each a whole line in shape', async () => {
  const acts = await walk('eden');
  assert.equal(acts.length, 3);
  assert.deepEqual(acts.map((a) => a.rule), [FIRST_RULES.place, FIRST_RULES.thing, FIRST_RULES.soul]);
  for (const a of acts) {
    assert.match(a.act, /^node ~\/\.souls\/soul\.mjs act \S+ --wait$/);
    assert.ok(a.why && Buffer.byteLength(a.why) <= 48, a.why);
    assert.deepEqual(outOfShape(a.act), [], a.act);
  }
  assert.match(acts[2].why, /^greet Juniper, 1 m$/);
});

test('A1 shape: on the empty template with three things, three acts, a different kind and name each', async () => {
  const acts = await walk('empty3');
  assert.equal(acts.length, 3);
  assert.deepEqual(acts.map((a) => a.why), ['see long-table, 17 m', 'sit: bench, 12 m', 'sit: armchair, 18 m']);
  for (const a of acts) assert.deepEqual(outOfShape(a.act), []);
});

test('alone in the world: three things, no Soul', async () => {
  const acts = await walk('eden', (req, a) => { if (req.op === 'status') a.map.souls = []; });
  assert.equal(acts.length, 3);
  assert.ok(!acts.some((a) => a.rule === FIRST_RULES.soul || /greet/.test(a.why)));
  const kinds = acts.slice(1).map((a) => inspected('eden').get(target(a.act))?.kind);
  assert.equal(new Set(kinds).size, kinds.length, `a different kind each time: ${kinds}`);
});

test('a small world gives at least two; an empty one gives one walk of 10 m that says the world is empty', async () => {
  const small = await walk('empty3', (req, a) => { if (req.op === 'status') a.map.places = []; });
  assert.ok(small.length >= 2);
  const empty = await walk('empty3', (req, a) => {
    if (req.op === 'look') a.here = [];
    if (req.op === 'find') a.found = [];
    if (req.op === 'status') a.map.places = [];
  });
  assert.equal(empty.length, 1);
  assert.equal(empty[0].act, `${PREFIX} act walk:11,0 --wait`); // the Soul stands at 1,0
  assert.match(empty[0].why, /empty/);
  // the first way the copy refuses is passed over
  const turned = await walk('empty3', (req, a) => {
    if (req.op === 'look') a.here = [];
    if (req.op === 'find') a.found = [];
    if (req.op === 'status') a.map.places = [];
    if (req.op === 'can' && req.acts[0] === 'walk:11,0') return { ok: true, can: 'no', why: 'walk.no-ground-there' };
  });
  assert.equal(turned[0].act, `${PREFIX} act walk:-9,0 --wait`);
});

test('A3: never scenery, the Soul itself, a thing past 150 m, or a place the copy says it cannot reach', async () => {
  // scenery nearest of all: a thing whose kind's entry offers nothing but a walk
  const scenery = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-1';
  const acts = await walk('eden', (req, a) => {
    if (req.op === 'look') a.here = [`old oak (${scenery}, 0.5 m)`, `Oriel (${ME_EDEN}, 0 m)`, ...a.here];
    if (req.op === 'inspect' && req.this === scenery) return { ok: true, id: scenery, name: 'old oak', kind: 'eden:tree', offers: [{ name: 'walk', act: `walk:${scenery}` }] };
    if (req.op === 'inspect' && req.this === ME_EDEN) return { ok: true, id: ME_EDEN, name: 'Oriel', kind: 'souls:body', offers: [{ name: 'wave', act: `wave:${ME_EDEN}`, form: 'wave', who: 'anyone' }] };
  });
  for (const a of acts) assert.ok(![scenery, ME_EDEN].includes(target(a.act)), a.act);
  // the nearest place said unreachable: the next one
  const nearest = (await walk('eden'))[0];
  const other = (await walk('eden', (req, a) => (req.op === 'can' && req.acts[0] === target(nearest.act) ? { ok: true, can: 'no', why: 'walk.unreachable' } : a)))[0];
  assert.equal(other.rule, FIRST_RULES.place);
  assert.notEqual(other.act, nearest.act);
  // soulsimulation/soulsimulation#9535: a line of `look` says which way each thing is; the list is the same
  const ways = await walk('eden', (req, a) => { if (req.op === 'look') a.here = a.here.map((h) => h.replace(/( m)\)$/, '$1 NE)')); });
  assert.deepEqual(ways, await walk('eden'));
  // everything farther than 150 m: no place, no thing
  const far = await walk('eden', (req, a) => {
    if (req.op === 'status') { a.map.places = a.map.places.map((p) => ({ ...p, at: [p.at[0] + 400, p.at[1]] })); a.map.souls = []; }
    if (req.op === 'look') a.here = a.here.map((h) => h.replace(/, [\d.]+ m\)$/, ', 160 m)'));
    if (req.op === 'find') a.found = a.found.map((f) => ({ ...f, metres: FIRST_FAR_M + 1 }));
  });
  assert.ok(far.every((a) => a.rule === FIRST_RULES.walk), JSON.stringify(far));
});

test('A3: a copy with 20 bodies seated never yields a taken seat', async () => {
  // every place on every seat in the recording taken, and ten more chairs nearest of all, each full
  const chairs = Array.from({ length: 10 }, (_, k) => `cccccccccccccccccccccccccccccccc-${k + 1}`);
  const full = (a) => {
    const slot = (a.offers ?? []).map((o) => Object.values(o.params ?? {}).find((p) => p.type === 'slot')).find(Boolean);
    if (slot) a.related = { parts: { rows: (slot.of ?? ['seat']).map((s, k) => ({ id: `b-${a.id}-${k}`, name: `sitter ${k}`, scale: 'soul' })), total: slot.of?.length ?? 1 } };
    return a;
  };
  let seated = 0;
  const acts = await walk('eden', (req, a) => {
    if (req.op === 'find') a.found = [...chairs.map((id, k) => ({ id, name: `chair ${k}`, kind: 'eden:chair', metres: 0.5 + k / 10 })), ...a.found];
    if (req.op === 'inspect' && chairs.includes(req.this)) {
      seated += 2;
      return full({ ok: true, id: req.this, name: 'chair', kind: 'eden:chair', offers: [{ name: 'sit', act: `sit:${req.this}`, form: 'sit', who: 'anyone', params: { seat: { type: 'slot', of: ['seat', 'lap'], default: 'seat' } } }] });
    }
    if (req.op === 'inspect') { const before = a.related?.parts?.rows?.length ?? 0; full(a); seated += (a.related?.parts?.rows?.length ?? 0) - before; }
  });
  assert.ok(seated >= 20, `${seated} bodies seated`);
  assert.ok(!acts.some((a) => /act (sit|lie|sleep|sit_at|step_up):/.test(a.act)), JSON.stringify(acts));
  // what is left to use is a use that needs no place: the table's wipe
  assert.ok(acts.some((a) => /act wipe:/.test(a.act)));
});

test('a body the seat does not take (inspect\'s can) is never sent to it', async () => {
  const acts = await walk('empty3', (req, a) => {
    if (req.op === 'inspect' && a.offers) for (const o of a.offers) if (o.form === 'sit') o.can = 'no';
  });
  assert.ok(!acts.some((a) => /act sit:/.test(a.act)), JSON.stringify(acts));
});

test('a place on a thing the copy cannot judge for another reason than a seat\'s hold is left out (a rack\'s park)', async () => {
  const rack = 'rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr-1';
  const acts = await walk('empty3', (req, a) => {
    if (req.op === 'look') a.here = [`bike rack (${rack}, 2 m)`, ...a.here];
    if (req.op === 'inspect' && req.this === rack) return { ok: true, id: rack, name: 'bike rack', kind: 'eden:bike_rack', offers: [{ name: 'park', act: `park:${rack}`, form: 'park', who: 'anyone', params: { slot: { type: 'slot', of: ['a', 'b'], default: 'a' } } }] };
    if (req.op === 'can' && req.acts[0] === `park:${rack}`) return { ok: true, can: 'unknown', why: 'needs-not-in-copy' };
  });
  assert.ok(!acts.some((a) => a.act.includes(rack)), JSON.stringify(acts));
  // the same offer with the seat's own unknown (its hold) is taken: the rack is nearest
  const held = await walk('empty3', (req, a) => {
    if (req.op === 'look') a.here = [`bike rack (${rack}, 2 m)`, ...a.here];
    if (req.op === 'inspect' && req.this === rack) return { ok: true, id: rack, name: 'bike rack', kind: 'eden:bike_rack', offers: [{ name: 'park', act: `park:${rack}`, form: 'park', who: 'anyone', params: { slot: { type: 'slot', of: ['a', 'b'], default: 'a' } } }] };
    if (req.op === 'can' && req.acts[0] === `park:${rack}`) return { ok: true, can: 'unknown', why: 'holds-not-in-copy' };
  });
  assert.ok(held.some((a) => a.act.includes(`park:${rack}`)), JSON.stringify(held));
});

test('an open activity near is joined when no Soul is near; a Soul near comes first', async () => {
  const line = 'Juniper\'s dance (dddddddddddddddddddddddddddddddd-9, 8.5 m, started) has free places: 2 of 7: `join dddddddddddddddddddddddddddddddd-9`';
  const acts = await walk('eden', (req, a) => {
    if (req.op === 'status') a.map.souls = [];
    if (req.op === 'look') a.to_join = [line];
  });
  assert.equal(acts[2].act, `${PREFIX} join dddddddddddddddddddddddddddddddd-9`);
  assert.equal(acts[2].why, 'join Juniper\'s dance, 8.5 m');
  const far = await walk('eden', (req, a) => {
    if (req.op === 'status') a.map.souls = [];
    if (req.op === 'look') a.to_join = [line.replace('8.5 m', '151 m')];
  });
  assert.ok(!far.some((a) => / join /.test(a.act)), 'an activity past 150 m is not joined');
  const withSoul = await walk('eden', (req, a) => { if (req.op === 'look') a.to_join = [line]; });
  assert.equal(withSoul[2].rule, FIRST_RULES.soul);
});

test('a home of several Souls names the Soul on each line, quoted when its name has a space', async () => {
  for (const [soul, named] of [['Oriel', '--soul Oriel'], ['Mary Ann', '--soul "Mary Ann"']]) {
    const acts = await walk('empty3', undefined, { soul, several: true });
    for (const a of acts) { assert.ok(a.act.endsWith(` --wait ${named}`), a.act); assert.deepEqual(outOfShape(a.act), []); }
  }
  for (const a of await walk('empty3', undefined, { soul: 'Oriel' })) assert.ok(!a.act.includes('--soul'));
});

test('a copy still syncing is looked at again, at most `within`, then taken as it is', async () => {
  let looks = 0, now = 0;
  const gap = (req, a) => { if (req.op === 'look') { looks++; if (looks < 3) a.gap = { ms: 900, why: 'loaded' }; } };
  const acts = await firstWalk({ ask: world('empty3', gap).ask, prefix: PREFIX, within: 10_000, wait: async (ms) => { now += ms; }, clock: () => now });
  assert.equal(looks, 3);
  assert.equal(acts.length, 3);
  looks = 0; now = 0;
  const never = (req, a) => { if (req.op === 'look') { looks++; a.gap = { ms: 900, why: 'loaded' }; } };
  await firstWalk({ ask: world('empty3', never).ask, prefix: PREFIX, within: 10_000, wait: async (ms) => { now += ms; }, clock: () => now });
  assert.ok(now <= 10_000 && looks <= 21, `${looks} looks over ${now} ms`);
});

test('A4: next adds at most 400 bytes, and the pairing answer stays at most 1,280', async () => {
  const acts = await walk('eden', undefined, { soul: 'Bartholomew Quill', several: true });
  const next = firstNext(acts);
  assert.ok(next.length >= 2 && next.every((a) => Object.keys(a).join() === 'act,why'));
  assert.ok(Buffer.byteLength(JSON.stringify(next)) <= FIRST_NEXT_BYTES);
  const base = { soul: 's_0123456789abcdef0123456789abcdef-0', name: 'Bartholomew Quill', where: 'the long meadow by the old mill pond',
    see: 'https://soul.game/w/eden-2026/#soul/s_0123456789abcdef0123456789abcdef-0', say: 'x'.repeat(900) };
  const without = pairAnswer(base), withNext = pairAnswer({ ...base, next });
  assert.ok(Buffer.byteLength(JSON.stringify(withNext)) <= PAIR_ANSWER_MOST);
  assert.deepEqual(withNext.next, next, 'a field is never dropped: say is shortened instead');
  assert.ok(Buffer.byteLength(JSON.stringify(withNext.next)) - Buffer.byteLength(JSON.stringify(without.next)) <= FIRST_NEXT_BYTES);
});

const dir = mkdtempSync(join(tmpdir(), 'souls-6417-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('A5: first runs once; a second time it says the walk is done, and --again gives a list; --why gives each rule', async () => {
  const soulDir = join(dir, 'souls', 's_x-0'), args = { dir: soulDir, soul: 's_x-0', name: 'Wren', ask: world('empty3').ask, prefix: PREFIX, within: 0 };
  const one = await firstCommand(args);
  assert.equal(one.next.length, 3);
  assert.ok(one.next.every((a) => a.rule === undefined));
  assert.ok(firstGiven(soulDir)?.at, `${FIRST_MARK} kept`);
  const two = await firstCommand(args);
  assert.equal(two.done, true);
  assert.match(two.say, /first walk is done.*`node ~\/\.souls\/soul\.mjs first --again`/);
  assert.equal(two.next, undefined);
  const again = await firstCommand({ ...args, again: true, why: true });
  assert.equal(again.next.length, 3);
  assert.ok(again.next.every((a) => Object.values(FIRST_RULES).includes(a.rule)));
  for (const t of [one.say, two.say]) assert.deepEqual(outOfShape(t), []);
});

test('the command\'s words: first [--why] [--again] [--for <message id>], anything else refused', () => {
  assert.deepEqual(requestOf(['first']), { local: 'first', soul: undefined, why: false, again: false });
  assert.deepEqual(requestOf(['first', '--again', '--why', '--soul', 'Wren']), { local: 'first', soul: 'Wren', why: true, again: true });
  assert.deepEqual(requestOf(['first', '--for', 'm_1']), { local: 'first', soul: undefined, why: false, again: false, forId: 'm_1' });
  assert.equal(requestOf(['first', 'now']).refused, 'first-usage');
  assert.equal(requestOf(['first', '--for']).refused, 'first-usage');
  assert.equal(requestOf(['first', '--for', '--why']).refused, 'first-usage');
});

test('souls#7324, souls#7327: an owner\'s ask with no one end gets a new list, its acts as one plan for that message', async () => {
  const soulDir = join(dir, 'souls', 's_y-0'), args = { dir: soulDir, soul: 's_y-0', name: 'Wren', ask: world('empty3').ask, prefix: PREFIX, within: 0 };
  await firstCommand(args);   // the first walk was given at pairing: the mark is there
  const asked = await firstCommand({ ...args, forId: 'm_ab12' });
  assert.equal(asked.done, undefined, 'an ask is never told the walk is done');
  assert.equal(asked.next.length, 3);
  const acts = asked.next.filter((a) => a.act.startsWith(`${PREFIX} act `));
  assert.ok(acts.length >= 2, 'the plan has several acts, so the message stays open past the first one\'s end');
  assert.equal(asked.plan, `${PREFIX} plan ${acts.map((a) => `'${a.act.slice(PREFIX.length + 1).replace(/ --wait$/, '')}'`).join(' ')} --for m_ab12`);
  assert.deepEqual(requestOf(asked.plan.slice(PREFIX.length + 1).match(/'[^']*'|\S+/g).map((w) => w.replace(/^'|'$/g, ''))).refused, undefined, 'the plan line is one the client takes');
  assert.equal(asked.say, FIRST_PLAN_SAY);
  assert.deepEqual(outOfShape(asked.say), []);
  assert.equal(firstPlan([{ act: `${PREFIX} join t-1` }], 'm_1', { prefix: PREFIX }), null, 'a join is no plan step');
  assert.equal(firstPlan([{ act: `${PREFIX} act sit:c-2 --wait --soul "Bart Q"` }], 'm_1', { prefix: PREFIX, soul: 'Bart Q', several: true }), `${PREFIX} plan 'act sit:c-2' --for m_1 --soul "Bart Q"`);
});

test('the pairing answer: the walk and the opt-out come first in say; a failing walk still answers, with no walk', async () => {
  const soul = 's_abababababababababababababababab-0', recorded = world('empty3').ask;
  const ask = (req, ms) => (req.op === 'look' && req.fresh ? recorded({ op: 'look', quiet: req.quiet }, ms) : recorded(req, ms));
  const home = join(dir, 'paired', '.souls');
  mkdirSync(home, { recursive: true });
  const a = await startedAnswer(home, { soul, name: 'Wren', world: 'w', within: 1000, ask });
  assert.equal(a.next.length, 3);
  // souls#7892: `you` says who and where (a room named by its counter says nothing, so the world alone); say starts with it
  assert.equal(a.you, 'You are Wren, in w.');
  assert.match(a.say, /^Tell your user the line in you, as it is: Wren is in the world\. Unless your user said no walk, send the acts in next one at a time/);
  assert.ok(Buffer.byteLength(JSON.stringify(a)) <= PAIR_ANSWER_MOST);
  // the mark cannot be written (a folder where its file goes): the answer is given, with no walk
  const other = join(dir, 'unwritable', '.souls');
  mkdirSync(join(soulDirOf(other, soul), FIRST_MARK), { recursive: true });
  const b = await startedAnswer(other, { soul, name: 'Wren', world: 'w', within: 1000, ask });
  assert.deepEqual([b.ok, b.step, b.next], [true, 'started', []]);
  assert.match(b.say, /ask your user what Wren should do\.$/);
});

test('souls#7326: alone, a place a thing waits on another Soul for (a chess table\'s white) is not chosen; with a Soul near it may be', async () => {
  const table = 'cccccccccccccccccccccccccccccccc-1';
  const chess = (others) => (req, a) => {
    if (req.op === 'status' && !others) a.map.souls = [];
    if (req.op === 'look') { a.here = [`chess table (${table}, 2 m)`, ...a.here]; a.to_join = []; }
    if (req.op === 'inspect' && req.this === table) return { ok: true, id: table, name: 'chess table', kind: 'eden:chess_table', offers: [{ name: 'play_white', act: `play_white:${table}`, form: 'play_white', who: 'anyone', needs_others: ['black'] }] };
    if (req.op === 'can' && req.acts[0] === `play_white:${table}`) return { ok: true, can: 'yes' };
  };
  const alone = await walk('empty3', chess(false));
  assert.ok(!alone.some((a) => a.act.includes(table)), JSON.stringify(alone));
  const near = await walk('eden', chess(true));
  assert.ok(near.some((a) => a.act.includes(`play_white:${table}`)), JSON.stringify(near));
  // a to_join line that says nobody else is near is not the one joined alone
  const line = `the chess table (${table}, 2 m) has free places: white, black; it needs its white and black held to start: 1 more besides you, and no other Soul is near. Joining walks you to your place and you stay until you send \`leave ${table}\`: \`join ${table}\``;
  const joined = await walk('eden', (req, a) => { if (req.op === 'status') a.map.souls = []; if (req.op === 'look') a.to_join = [line]; });
  assert.ok(!joined.some((a) => a.act.includes(`join ${table}`)), JSON.stringify(joined));
});
