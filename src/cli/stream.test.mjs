// #5921: `stream`'s loop against a scripted daemon: replay then live lines, printed once; presence held and released;
// a failure is one line per code and a fatal one ends it; --next ends after its first lines; a stop ends it.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { listen } from './act-wait.mjs';
import { NEXT_EXIT, durationMs, next, stream } from './stream.mjs';
import { nextArgs, streamRequest } from './souls.mjs';

const AT = new Date('2026-12-04T07:00:00Z');

/** A daemon answering each `stream` read from `reads` in turn (then a stop), recording every request. */
function daemon(reads) {
  const asked = [];
  let k = 0, last = 1;
  const ask = async (r) => {
    asked.push(r);
    if (r.op === 'presence') return { ok: true, ownerPresent: r.do !== 'release' };
    const a = reads[k++] ?? { ok: true, cursor: 99, daemon: last, lines: [], stopped: true };
    if (a instanceof Error) throw a;
    last = a.daemon ?? last;
    return a;
  };
  return { ask, asked };
}

const run = (reads, opts = {}) => {
  const d = daemon(reads), printed = [];
  return stream(d.ask, (l) => printed.push(l), { soul: 's_x', id: 'st1', session: 'p1', now: () => AT, pause: async () => {}, ...opts })
    .then((code) => ({ code, printed, asked: d.asked }));
};

test('replay first, then live lines, each a whole JSON object with v, kind, soul, n and clientNowUtc; a message once', async () => {
  const { code, printed, asked } = await run([
    { ok: true, cursor: 4, daemon: 1, lines: [{ kind: 'mail', id: 'm_9', text: 'shade', at: 1, serving: false, serve: 's', replay: true }, { kind: 'wake', wakeId: 'wake-2', why: 'Ada arrives', count: 1, replay: true }] },
    { ok: true, cursor: 5, daemon: 1, lines: [{ kind: 'mail', id: 'm_9', text: 'shade', at: 1, n: 5 }, { kind: 'called', from: 'Ada', words: 'Freeman!', untrusted: true, n: 5 }] },
  ]);
  assert.equal(code, 0);
  assert.deepEqual(printed.map((l) => [l.kind, l.id ?? l.wakeId ?? l.from ?? null, l.replay ?? false]),
    [['mail', 'm_9', true], ['wake', 'wake-2', true], ['called', 'Ada', false], ['stopped', null, false]], 'm_9 printed once');
  assert.deepEqual(Object.keys(printed[0]).slice(0, 3), ['v', 'kind', 'soul']);
  assert.deepEqual([printed[0].v, printed[0].soul, printed[0].n, printed[0].clientNowUtc], [1, 's_x', null, AT.toISOString()]);
  assert.equal(printed[2].n, 5, 'a live line carries its event number');
  const reads = asked.filter((r) => r.op === 'stream');
  assert.deepEqual([reads[0].since, reads[0].replay, reads[1].since, reads[2].since], [undefined, true, 4, 5], 'reads on from the cursor');
  assert.deepEqual(reads[0].kinds, ['mail', 'wake', 'invite', 'called', 'act-end', 'daemon', 'update', 'error']);
});

test('D1: the stream holds presence from its start and releases it at its end; --no-hold holds none', async () => {
  const held = await run([]);
  const presence = held.asked.filter((r) => r.op === 'presence');
  assert.deepEqual(presence.map((r) => [r.do, r.sessionId, r.leaseMs ?? null]), [['claim', 'p1', 60_000], ['release', 'p1', null]]);
  assert.equal(held.asked.find((r) => r.op === 'stream').session, 'p1', 'the daemon knows the session, to release it on stop');
  const free = await run([], { hold: false });
  assert.deepEqual(free.asked.filter((r) => r.op === 'presence'), []);
  assert.equal(free.asked.find((r) => r.op === 'stream').session, undefined);
});

test('a failure is one error line per code, never a silent retry; the stream goes on; a fatal one exits 1', async () => {
  const down = Object.assign(new Error('the daemon ended as it started'), { code: 'daemon-not-started' });
  const { code, printed } = await run([down, down, { ok: false, code: 'daemon-not-answering' }, { ok: true, cursor: 1, daemon: 2, lines: [] }]);
  assert.equal(code, 0);
  assert.deepEqual(printed.map((l) => [l.kind, l.code ?? l.what ?? null]),
    [['error', 'daemon-not-started'], ['error', 'daemon-not-answering'], ['daemon', 'connected'], ['stopped', null]]);
  assert.equal(printed[0].fatal, false);
  const dead = await run([{ ok: true, cursor: 1, daemon: 1, lines: [] }, { ok: false, code: 'token-refused', detail: 'revoked' }]);
  assert.equal(dead.code, 1);
  assert.deepEqual(dead.printed.map((l) => [l.kind, l.code, l.fatal]), [['error', 'token-refused', true]]);
  assert.equal(dead.asked.at(-1).do, 'release', 'presence is let go before it exits');
});

test('a stream and a next kept from the client by this computer\'s rules say so in one line and end, 1', async () => {
  const kept = () => Object.assign(new Error('this computer\'s rules keep this command from the Souls client'), { code: 'client-blocked', ask: 'May I?' });
  const printed = [], ask = async () => { throw kept(); }, waits = async () => { throw Error('it waited to ask again'); };
  assert.equal(await stream(ask, (l) => printed.push(l), { soul: 's_x', now: () => AT, pause: waits }), 1);
  assert.deepEqual(printed.map((l) => [l.kind, l.code, l.fatal, l.detail, l.ask]), [['error', 'client-blocked', true, kept().message, 'May I?']]);
  const said = [];
  assert.equal(await next([{ soul: 's_x', name: 'Ada', ask }], (l) => said.push(l), { clock: () => AT, pause: waits }), NEXT_EXIT.cannot);
  assert.deepEqual(said.map((l) => [l.kind, l.code, l.fatal, l.detail, l.ask]), [['error', 'client-blocked', true, kept().message, 'May I?']]);
  const both = [];
  assert.equal(await next(['s_x', 's_y'].map((soul) => ({ soul, name: soul, ask })), (l) => both.push(l), { clock: () => AT, pause: waits }), NEXT_EXIT.cannot);
  assert.deepEqual(both.filter((l) => l.kind === 'error').map((l) => [l.code, l.ask]), [['client-blocked', 'May I?']], 'one line and one question for several Souls');
  for (const follow of [false, true]) {
    const heard = [];
    await listen(ask, (l) => heard.push(l), { follow, pause: waits });
    assert.deepEqual(heard.map((l) => [l.code, l.ask]), [['client-blocked', 'May I?']], `listen, follow ${follow}`);
  }
});

test('a daemon restarted under the stream is said, and its open messages read again from the start', async () => {
  const { printed, asked } = await run([
    { ok: true, cursor: 9, daemon: 1, lines: [] },
    { ok: true, cursor: 2, daemon: 2, lines: [] },
  ]);
  assert.deepEqual(printed.map((l) => [l.kind, l.what]), [['daemon', 'restarted'], ['stopped', undefined]]);
  assert.deepEqual(asked.filter((r) => r.op === 'stream').map((r) => r.since), [undefined, 9, undefined]);
});

test('souls#7158: a wake replayed by a daemon restarted under the stream is not printed again', async () => {
  const wake = { kind: 'plan', wakeId: 'wake-5', why: 'plan p1: finished', count: 1 };
  const { printed } = await run([
    { ok: true, cursor: 9, daemon: 1, lines: [wake] },
    // the restarted daemon answers the old cursor with its unhandled wake, then the replay read gives it again
    { ok: true, cursor: 2, daemon: 2, lines: [{ ...wake, replay: true }] },
    { ok: true, cursor: 2, daemon: 2, lines: [{ ...wake, replay: true }, { kind: 'wake', wakeId: 'wake-6', why: 'later', count: 1 }] },
  ]);
  assert.deepEqual(printed.map((l) => [l.kind, l.wakeId ?? l.what ?? null]),
    [['plan', 'wake-5'], ['daemon', 'restarted'], ['wake', 'wake-6'], ['stopped', null]]);
});

test('souls#6839: a daemon gone or restarted on the home\'s newer client moves the listener on, presence kept; the client it moves to says it once', async () => {
  // The hand-over stops the daemon: the read fails, the home's client is newer, the stream ends with what it carries.
  const gone = await run([
    { ok: true, cursor: 4, daemon: 1, lines: [{ kind: 'mail', id: 'm_1', text: 'hi', at: 1, replay: true }] },
    Object.assign(new Error('daemon-closed'), { code: 'daemon-closed' }),
  ], { moved: () => '1.1.0' });
  // (the first read, from the same daemon, does not move it: only a gone or restarted daemon is a hand-over)
  assert.deepEqual(gone.code, { moved: '1.1.0', carry: { id: 'st1', session: 'p1', printed: ['m_1'], toldTo: [] } });
  assert.deepEqual(gone.printed.map((l) => l.kind), ['mail'], 'no error line for the move');
  assert.deepEqual(gone.asked.filter((r) => r.op === 'presence').map((r) => r.do), ['claim'], 'presence is not released');
  // A daemon restarted on the new client with a batch: the batch is printed (its own update line left to the new
  // client), then the stream moves.
  const restarted = await run([
    { ok: true, cursor: 4, daemon: 1, lines: [] },
    { ok: true, cursor: 1, daemon: 2, lines: [{ kind: 'wake', wakeId: 'w-1', why: 'bell' }, { kind: 'update', from: '1.0.0', to: '1.1.0', say: 'moved' }] },
  ], { moved: () => '1.1.0' });
  assert.equal(restarted.code.moved, '1.1.0');
  assert.deepEqual(restarted.printed.map((l) => l.kind), ['wake']);
  // The client it moved to: one update line, the same stream and session, nothing printed twice.
  const moved = await run([
    { ok: true, cursor: 2, daemon: 2, lines: [{ kind: 'mail', id: 'm_1', text: 'hi', at: 1, replay: true }, { kind: 'update', from: '1.0.0', to: '1.1.0', say: 'moved' }, { kind: 'mail', id: 'm_2', text: 'new', at: 2 }] },
  ], { id: 'other', session: 'other', moved: () => null, running: '1.1.0', carried: { ...gone.code.carry, moved: { from: '1.0.0', to: '1.1.0' } }, update: async () => ({ update: { from: '1.0.0', to: '1.1.0' }, waitMs: 60_000 }) });
  assert.equal(moved.code, 0);
  assert.deepEqual(moved.printed.map((l) => [l.kind, l.to ?? l.id ?? null]), [['update', '1.1.0'], ['mail', 'm_2'], ['stopped', null]]);
  assert.deepEqual([moved.printed[0].from, moved.printed[0].running], ['1.0.0', '1.1.0']);
  assert.ok(moved.asked.every((r) => (r.op === 'presence' ? r.sessionId === 'p1' : r.stream === 'st1')), 'the same stream and session');
});

test('--next exits after its first lines; --kinds is passed to the daemon; an update and heartbeats are lines', async () => {
  const next = await run([{ ok: true, cursor: 3, daemon: 1, lines: [] }, { ok: true, cursor: 4, daemon: 1, lines: [{ kind: 'mail', id: 'm_1', text: 'run', at: 2, n: 4 }] }, { ok: true, cursor: 5, daemon: 1, lines: [{ kind: 'mail', id: 'm_2', text: 'x', n: 5 }] }],
    { next: true, kinds: ['mail'], update: async () => ({ update: { from: '0.153.0', to: '0.154.0' }, waitMs: 60_000 }) });
  assert.equal(next.code, 0);
  assert.deepEqual(next.printed.map((l) => l.kind), ['mail'], 'an update is printed only when its kind is watched');
  assert.deepEqual(next.asked.find((r) => r.op === 'stream').kinds, ['mail']);
  const told = await run([], { update: async () => ({ update: { from: '0.153.0', to: '0.154.0' }, waitMs: 60_000 }) });
  assert.deepEqual([told.printed[0].kind, told.printed[0].from, told.printed[0].to], ['update', '0.153.0', '0.154.0']);
  // Heartbeats while the daemon is quiet: one read that waits long enough for two beats.
  const d = daemon([]), printed = [];
  let release;
  const slow = { ...d, ask: async (r) => (r.op === 'stream' && !release ? new Promise((ok) => { release = () => ok({ ok: true, cursor: 1, daemon: 1, lines: [], stopped: true }); setTimeout(release, 120); }) : d.ask(r)) };
  await stream(slow.ask, (l) => printed.push(l), { soul: 's_x', heartbeatMs: 50, now: () => AT });
  assert.ok(printed.filter((l) => l.kind === 'heartbeat').length >= 1, JSON.stringify(printed));
  assert.equal(printed.find((l) => l.kind === 'heartbeat').presence, 'held');
});

test('souls#6839: a running stream says a newer client once per version, at its next check; a failing check stops nothing', async () => {
  const answers = [null, new Error('site down'), { from: '0.4.3', to: '0.4.9' }, { from: '0.4.3', to: '0.4.9' }, null, { from: '0.4.3', to: '0.5.0' }];
  let k = 0, release;
  const checks = () => { const a = answers[Math.min(k++, answers.length - 1)]; return a instanceof Error ? Promise.reject(a) : Promise.resolve({ update: a, waitMs: 5 }); };
  const d = daemon([]), printed = [];
  // One read that waits until every answer was asked (the wait is at least 100 ms).
  const ask = async (r) => (r.op === 'stream' && !release ? new Promise((ok) => { release = () => ok({ ok: true, cursor: 1, daemon: 1, lines: [], stopped: true }); }) : d.ask(r));
  const ending = stream(ask, (l) => printed.push(l), { soul: 's_x', now: () => AT, update: checks });
  while (k < answers.length + 1) await new Promise((ok) => setTimeout(ok, 50));
  release();
  assert.equal(await ending, 0, 'the stream goes on through a failing check and ends as usual');
  assert.deepEqual(printed.map((l) => [l.kind, l.to ?? null]), [['update', '0.4.9'], ['update', '0.5.0'], ['stopped', null]]);
  const after = k;
  await new Promise((ok) => setTimeout(ok, 300));
  assert.equal(k, after, 'no check after the stream ended');
});

test('a signal ends the stream at once, releasing presence, while a read still waits', async () => {
  const controller = new AbortController(), asked = [];
  const ask = async (r) => { asked.push(r); if (r.op === 'stream') return new Promise(() => {}); return { ok: true }; };
  const ending = stream(ask, () => {}, { soul: 's_x', session: 'p9', signal: controller.signal });
  await new Promise((ok) => setTimeout(ok, 10));
  controller.abort();
  assert.equal(await ending, 0);
  assert.deepEqual(asked.at(-1), { op: 'presence', do: 'release', sessionId: 'p9' });
});

test('stream\'s words: stop, kinds, all, hold, heartbeat, next and replay; anything else refused by name', () => {
  assert.deepEqual(streamRequest(['stop'], 's_x'), { req: { op: 'stream-stop' }, soul: 's_x' });
  assert.deepEqual(streamRequest(['--kinds', 'mail,wake', '--no-hold', '--next', '--no-replay', '--heartbeat', '25m']).req.stream,
    { kinds: ['mail', 'wake'], hold: false, next: true, replay: false, heartbeatMs: 1_500_000 });
  assert.equal(streamRequest(['--all']).req.stream.kinds.length, 13);
  assert.equal(streamRequest(['--all', '--kinds', 'mail']).refused, 'stream-usage');
  assert.equal(streamRequest(['--hold', '--no-hold']).refused, 'stream-usage');
  assert.equal(streamRequest(['stop', 'now']).refused, 'stream-usage');
  assert.equal(streamRequest(['--heartbeat', '5s']).refused, 'stream-heartbeat');
  assert.deepEqual(['25m', '90s', '1h', '600', '9s', '25d', ''].map(durationMs), [1_500_000, 90_000, 3_600_000, 600_000, null, null, null]);
});

// K25 (#6076): `next`, against scripted daemons: the exit codes, waiting through a restart, several Souls' items as one delivery.
const nextRun = async (souls, opts = {}) => {
  const printed = [];
  const code = await next(souls, (l) => printed.push(l), { clock: () => AT, pause: async () => {}, listener: 'L1', ...opts });
  return { code, printed };
};
const scripted = (soul, reads) => {
  const asked = [], told = [], said = [];
  let k = 0;
  return { soul, asked, told, said, ask: async (r) => { if (r.op === 'printed') { said.push(r.lines); return { ok: true }; } if (r.op === 'told') { told.push(r.whole); return { ok: true }; } asked.push(r); const a = reads[k++] ?? new Promise(() => {}); if (a instanceof Error) throw a; return a; } };
};

test('next: blocks through empty reads and a restarted daemon, prints the items once with its Soul, exits 0', async () => {
  const s = scripted('s_a', [{ ok: true, lines: [], timedOut: true }, Object.assign(new Error('gone'), { code: 'ECONNREFUSED' }),
    { ok: true, lines: [{ kind: 'mail', id: 'm1', text: 'hi', qid: 'm1', n: 4 }] }]);
  const { code, printed } = await nextRun([s]);
  assert.equal(code, NEXT_EXIT.items);
  assert.deepEqual(printed, [{ v: 1, kind: 'mail', id: 'm1', text: 'hi', qid: 'm1', soul: 's_a', clientNowUtc: AT.toISOString() }]);
  // A listener's first read starts it; after a restart it starts again (the new daemon has not seen it).
  assert.deepEqual(s.asked.map((r) => [r.op, r.listener, r.start]), [['next', 'L1', true], ['next', 'L1', false], ['next', 'L1', true]]);
});

test('next: --now never blocks (3), a newer listener or the owner\'s stop end it (4), a refused token is 1', async () => {
  assert.equal((await nextRun([scripted('s_a', [{ ok: true, lines: [], timedOut: true }])], { now: true })).code, NEXT_EXIT.nothing);
  const sup = await nextRun([scripted('s_a', [{ ok: true, lines: [], superseded: true }])]);
  assert.equal(sup.code, NEXT_EXIT.stopped); assert.equal(sup.printed[0].why, 'newer-listener');
  assert.equal((await nextRun([scripted('s_a', [{ ok: true, lines: [], stopped: true }])])).code, NEXT_EXIT.stopped);
  const refused = await nextRun([scripted('s_a', [{ ok: false, code: 'token-refused' }])]);
  assert.equal(refused.code, NEXT_EXIT.cannot); assert.equal(refused.printed[0].fatal, true);
});

test('next: ended by a signal (the app stopped it) exits 3, run again, not 4 (souls#7209)', async () => {
  const controller = new AbortController();
  const running = nextRun([scripted('s_a', [])], { signal: controller.signal });
  setTimeout(() => controller.abort(), 10);
  const { code, printed } = await running;
  assert.equal(code, NEXT_EXIT.nothing);
  assert.deepEqual(printed, []);
});

test('next: --within gives up with 3 and asks no longer than it has left', async () => {
  const s = scripted('s_a', [new Promise((ok) => setTimeout(() => ok({ ok: true, lines: [], timedOut: true }), 30))]);
  const { code } = await nextRun([s], { within: 20 });
  assert.equal(code, NEXT_EXIT.nothing);
  assert.equal(s.asked[0].seconds, 1);
});

test('next: with several Souls a read that has nothing is dropped a moment after the first items', async () => {
  const a = scripted('s_a', []), b = scripted('s_b', [{ ok: true, lines: [{ kind: 'called', from: 'Otto', words: 'Wren!', untrusted: true, qid: 'called-1' }] }]);
  const { code, printed } = await nextRun([a, b]);
  assert.equal(code, NEXT_EXIT.items);
  assert.deepEqual(printed.map((l) => [l.soul, l.kind]), [['s_b', 'called']]);
});

test('soulsimulation#9773: next: of several Souls with words at once all are printed, and each client is told so; over a character budget another\'s wait on', async () => {
  const words = (id) => [{ ok: true, confirm: true, lines: [{ kind: 'called', from: 'Otto', words: `Wren, ${id}`, untrusted: true, qid: id }] }];
  const a = scripted('s_a', words('called-1')), b = scripted('s_b', words('called-7')), one = scripted('s_a', words('called-1'));
  const { printed } = await nextRun([a, b], { now: true });
  assert.deepEqual(printed.map((l) => l.soul), ['s_a', 's_b']);
  assert.ok([...a.asked, ...b.asked].every((r) => r.tell === true));
  assert.deepEqual([a.told, b.told], [[['called-1']], [['called-7']]]);
  const c = scripted('s_a', words('called-1')), d = scripted('s_b', words('called-7'));
  assert.deepEqual((await nextRun([c, d], { now: true, chars: 400 })).printed.map((l) => [l.soul, l.kind]), [['s_a', 'called'], [undefined, 'cut']]);
  assert.deepEqual([c.told, d.told], [[['called-1']], [[]]], 'the words that do not fit wait on');
  assert.deepEqual([c.said, d.said], [[[0]], [[]]], 'and each client is told which of its lines were printed');
  await nextRun([one], { now: true });
  assert.deepEqual([one.asked[0].tell, one.told], [undefined, []], 'one Soul: handed as it is printed');
});

test('next: every item handed at one moment is printed, a wake and a late answer too: none is handed again (soulsimulation#10193)', async () => {
  const has = (l, ms = 0) => [new Promise((ok) => setTimeout(() => ok({ ok: true, confirm: true, lines: [l] }), ms))];
  const wake = { kind: 'wake', wakeId: 'wake-1', why: 'plan p1: refused' }, invite = { kind: 'invite', qid: 'invite-1' }, mail = { kind: 'mail', id: 'm1', text: 'hi', qid: 'm1' };
  for (const opts of [{ now: true }, {}]) {
    const { code, printed } = await nextRun([scripted('s_a', has(mail)), scripted('s_b', has(wake, 20)), scripted('s_c', has(invite, 40))], opts);
    assert.equal(code, NEXT_EXIT.items);
    assert.deepEqual(printed.map((l) => [l.soul, l.kind]), [['s_a', 'mail'], ['s_b', 'wake'], ['s_c', 'invite']]);
  }
  // Answered after the wait for it ended, while the first Soul's client was told what was printed: printed as well.
  const a = scripted('s_a', has(mail)), ask = a.ask;
  a.ask = async (r) => { if (r.op === 'told') await new Promise((ok) => setTimeout(ok, 80)); return ask(r); };
  const { printed } = await nextRun([a, scripted('s_b', has(wake, 50))], { togetherMs: 10 });
  assert.deepEqual(printed.map((l) => l.kind), ['mail', 'wake']);
  // The word goes after the lines were written out; none goes when that failed.
  const order = [], c = scripted('s_a', has(wake)), was = c.ask;
  c.ask = async (r) => { if (r.op === 'printed') order.push(r.lines); return was(r); };
  await nextRun([c], { flush: async () => { order.push('written'); } });
  assert.deepEqual(order, ['written', [0]]);
  // An older client, up until an act of its Soul ends, does not ask for the word: it would take it for a command of the turn.
  const older = scripted('s_a', [{ ok: true, lines: [mail] }]);
  assert.equal((await nextRun([older])).code, NEXT_EXIT.items);
  assert.deepEqual(older.said, []);
  const shut = scripted('s_a', has(wake));
  await assert.rejects(nextRun([shut], { flush: async () => { throw new Error('EPIPE'); } }));
  assert.deepEqual(shut.said, []);
  // One Soul's refused token does not hide the others' items from a look.
  const refused = await nextRun([scripted('s_a', [{ ok: false, code: 'token-refused' }]), scripted('s_b', has(mail, 20))], { now: true });
  assert.deepEqual([refused.code, refused.printed.map((l) => l.kind)], [NEXT_EXIT.items, ['mail']]);
});

test('next\'s words: Souls by --soul each or one bare word, --within, --now; anything else, or --now with --within, refused', () => {
  assert.deepEqual(nextArgs([]), { souls: [], within: null, now: false, relay: null });
  assert.deepEqual(nextArgs(['--soul', 's_a', '--within', '9m']), { souls: ['s_a'], within: 540_000, now: false, relay: null });
  assert.deepEqual(nextArgs(['--now']), { souls: [], within: null, now: true, relay: null });
  // souls#6567: --relay takes a name of the relay table, never with --now.
  assert.deepEqual(nextArgs(['--relay', 'codex', '--within', '9m']), { souls: [], within: 540_000, now: false, relay: 'codex' });
  for (const bad of [['--relay', 'sh'], ['--relay'], ['--relay', 'codex', '--now'], ['--relay', 'codex', '--relay', 'codex']]) assert.ok(nextArgs(bad).refused, bad.join(' '));
  // souls#6438: several Souls, by name or by id; one bare word is a Soul too.
  assert.deepEqual(nextArgs(['--soul', 'Juniper', '--soul', 's_b']).souls, ['Juniper', 's_b']);
  assert.deepEqual(nextArgs(['Juniper', '--soul', 'Mira', '--now']), { souls: ['Juniper', 'Mira'], within: null, now: true, relay: null });
  for (const bad of [['--within', '5s'], ['--now', '--within', '9m'], ['--soul'], ['now', 'then'], ['--now', '--now'], ['--soon']]) assert.ok(nextArgs(bad).refused, bad.join(' '));
});

// souls#6438: several chats, one home. A Soul another listener waits for is `held`; one a newer listener takes is
// `lost`. Either drops that Soul alone; only a run left with no Soul ends (4).
test('next: a held Soul is left to its listener and the others are still listened for; the delivery names it first', async () => {
  const a = scripted('s_a', [{ ok: true, held: true, since: '2026-12-04T06:00:00.000Z', lines: [] }]);
  const b = scripted('s_b', [{ ok: true, lines: [], timedOut: true }, { ok: true, lines: [{ kind: 'mail', id: 'm2', text: 'hi', qid: 'm2' }] }]);
  const { code, printed } = await nextRun([{ ...a, name: 'Juniper' }, { ...b, name: 'Mira' }]);
  assert.equal(code, NEXT_EXIT.items);
  assert.deepEqual(printed.map((l) => [l.kind, l.soul ?? null]), [['listener', null], ['mail', 's_b']]);
  assert.deepEqual([printed[0].held, printed[0].lost, printed[0].qid], [['Juniper'], [], undefined], 'the listener line is no queue item');
  assert.match(printed[0].say, /Juniper/);
  // A plain run takes nothing: no read says take.
  assert.ok([...a.asked, ...b.asked].every((r) => r.take === undefined));
});

test('next: a Soul taken later by a newer listener is lost; the run keeps waiting for the rest and names it on its delivery', async () => {
  let release;
  const later = new Promise((ok) => { release = ok; });
  const a = scripted('s_a', [{ ok: true, lines: [], timedOut: true }, { ok: true, lines: [], superseded: true }]);
  const b = scripted('s_b', [later]);
  const running = nextRun([{ ...a, name: 'Juniper' }, { ...b, name: 'Mira' }]);
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(a.asked.length, 2, 'Juniper\'s reads ended');
  release({ ok: true, lines: [{ kind: 'called', from: 'Otto', words: 'Mira!', untrusted: true, qid: 'called-2' }] });
  const { code, printed } = await running;
  assert.equal(code, NEXT_EXIT.items);
  assert.deepEqual(printed.map((l) => l.kind), ['listener', 'called']);
  assert.deepEqual([printed[0].lost, printed[0].held], [['Juniper'], []]);
});

test('next: a run left with no Soul ends 4, naming the Souls and `next <soul>`; at its time limit a run that kept some exits 3', async () => {
  const held = await nextRun([{ ...scripted('s_a', [{ ok: true, held: true, lines: [] }]), name: 'Juniper' }, { ...scripted('s_b', [{ ok: true, held: true, lines: [] }]), name: 'Mira Vale' }]);
  assert.equal(held.code, NEXT_EXIT.stopped);
  assert.equal(held.printed.length, 1);
  assert.deepEqual([held.printed[0].kind, held.printed[0].why, held.printed[0].souls], ['stopped', 'held', ['Juniper', 'Mira Vale']]);
  assert.match(held.printed[0].say, /`next Juniper`/);
  const kept = await nextRun([{ ...scripted('s_a', [{ ok: true, held: true, lines: [] }]), name: 'Juniper' },
    { ...scripted('s_b', [new Promise((ok) => setTimeout(() => ok({ ok: true, lines: [], timedOut: true }), 30))]), name: 'Mira' }], { within: 20 });
  assert.equal(kept.code, NEXT_EXIT.nothing);
  assert.deepEqual(kept.printed.map((l) => [l.kind, l.held]), [['listener', ['Juniper']]]);
});

test('next: a run that named its Souls asks to take them on every read', async () => {
  const a = scripted('s_a', [{ ok: true, lines: [{ kind: 'mail', id: 'm3', text: 'x', qid: 'm3' }] }]);
  await nextRun([a], { take: true });
  assert.equal(a.asked[0].take, true);
});

test('souls#7174: a default stream asks only for the lines that need a turn; --all and --kinds ask for every line', async () => {
  const { requestOf } = await import('./request.mjs');
  assert.equal(requestOf(['stream']).req.stream.turns, true);
  assert.ok(requestOf(['stream']).req.stream.kinds.includes('member'), 'a turn line of any kind: an activity that ended');
  assert.equal(requestOf(['stream', '--all']).req.stream.turns, undefined);
  assert.equal(requestOf(['stream', '--kinds', 'act-end']).req.stream.turns, undefined);
});

// soulsimulation/soulsimulation#9535: a run for several Souls ends with who has a turn and who has not, and why.
const several = (more = {}) => ({ prefix: 'node ~/.souls/soul.mjs', off: [], woken: () => {}, ...more });
const waitingOn = (name, reads, waiting) => { const s = scripted(`s_${name.toLowerCase()}`, reads); return { ...s, name, ask: async (r) => (r.op === 'status' ? { ok: true, waiting } : s.ask(r)) }; };

test('next for several: the last line names every Soul: its turn, what waits for it and why, or nothing', async () => {
  const words = [{ ok: true, lines: [{ kind: 'called', from: 'Otto', words: 'Mira!', untrusted: true, qid: 'called-1' }] }], kept = [];
  const souls = [waitingOn('Mira', words), waitingOn('Bo', [], { items: 0, wakes: 2 }), waitingOn('Cass', [], { items: 0, wakes: 0 }), waitingOn('Dov', [{ ok: true, held: true, lines: [] }])];
  const { code, printed } = await nextRun(souls, { several: several({ off: ['Eli'], woken: (soul, lines) => kept.push([soul, lines.map((l) => l.qid)]) }), togetherMs: 10 });
  assert.equal(code, NEXT_EXIT.items);
  const last = printed.at(-1);
  assert.deepEqual([last.kind, last.turns], ['turns', ['Mira turn']]);
  assert.equal(last.say, 'Turn now: Mira (its name called). Waiting: Bo 2 (held by the turn budget: `automation`). Nothing waits: Cass. Not listened for here: Dov (another chat listens for it); Eli (you said no to listening).');
  assert.deepEqual(kept, [['s_mira', ['called-1']]], 'and what woke it is kept for its turn');
  // One Soul, one listener: no such line.
  assert.deepEqual((await nextRun([waitingOn('Mira', [{ ok: true, lines: [{ kind: 'mail', id: 'm1', text: 'hi', qid: 'm1' }] }])], { several: several() })).printed.map((l) => l.kind), ['mail']);
  // A look that hands nothing says so only when something waits.
  const none = [{ ok: true, lines: [], timedOut: true }];
  assert.deepEqual((await nextRun([waitingOn('Mira', none, { items: 0, wakes: 0 }), waitingOn('Bo', none, { items: 0, wakes: 0 })], { now: true, several: several() })).printed, []);
  const held = await nextRun([waitingOn('Mira', none, { items: 0, wakes: 0 }), waitingOn('Bo', none, { items: 0, wakes: 1 })], { now: true, several: several() });
  assert.deepEqual([held.code, held.printed.map((l) => l.say)], [NEXT_EXIT.nothing, ['No turn now. Waiting: Bo 1 (held by the turn budget: `automation`). Nothing waits: Mira.']]);
});

test('next for several: a Soul that cannot go on, or was told to stop, leaves the others listened for; with none left the run ends as one Soul\'s does', async () => {
  const mail = [new Promise((ok) => setTimeout(() => ok({ ok: true, lines: [{ kind: 'mail', id: 'm1', text: 'hi', qid: 'm1' }] }), 30))];
  const { code, printed } = await nextRun([waitingOn('Mira', mail), waitingOn('Bo', [{ ok: false, code: 'token-refused' }]), waitingOn('Cass', [{ ok: true, lines: [], stopped: true }])], { several: several() });
  assert.equal(code, NEXT_EXIT.items);
  assert.deepEqual(printed.map((l) => l.kind), ['mail', 'turns']);
  assert.match(printed[1].say, /Turn now: Mira \(your message\)\. Not listened for here: Bo \(it cannot go on: its `status` says why\); Cass \(you said no to listening\)\./);
  const broken = await nextRun([waitingOn('Mira', [{ ok: false, code: 'token-refused' }]), waitingOn('Bo', [{ ok: true, lines: [], stopped: true }])], { several: several() });
  assert.deepEqual([broken.code, broken.printed.map((l) => [l.kind, l.code])], [NEXT_EXIT.cannot, [['error', 'token-refused']]]);
  const same = await nextRun(['Mira', 'Bo'].map((n) => waitingOn(n, [{ ok: false, code: 'token-refused' }])), { several: several() });
  assert.deepEqual([same.code, same.printed.map((l) => [l.code, l.souls])], [NEXT_EXIT.cannot, [['token-refused', ['Mira', 'Bo']]]], 'one cause, one line');
  const off = await nextRun([waitingOn('Mira', [{ ok: true, lines: [], stopped: true }]), waitingOn('Bo', [{ ok: true, lines: [], stopped: true }])], { several: several() });
  assert.deepEqual([off.code, off.printed.map((l) => [l.kind, l.why])], [NEXT_EXIT.stopped, [['stopped', 'listening-off']]]);
});

test('next for several: that a Soul cannot go on ends the run once, so that its owner hears of it; then the others are listened for, and a time limit says it', async () => {
  const told = [], cannot = (soul, code) => { const news = code !== null && !told.includes(code); told.push(code); return news; };
  const refused = () => waitingOn('Bo', [{ ok: false, code: 'token-refused' }]), quiet = (reads = []) => waitingOn('Mira', reads, { items: 0, wakes: 0 });
  const first = await nextRun([quiet(), refused()], { togetherMs: 5, several: several({ cannot }) });
  assert.deepEqual([first.code, first.printed.map((l) => [l.kind, l.turns, l.say])], [NEXT_EXIT.items, [['turns', [], 'No turn now. Nothing waits: Mira. Not listened for here: Bo (it cannot go on: its `status` says why).']]]);
  const later = await nextRun([quiet([new Promise((ok) => setTimeout(() => ok({ ok: true, lines: [], timedOut: true }), 40))]), refused()], { within: 20, togetherMs: 5, several: several({ cannot }) });
  assert.deepEqual([later.code, later.printed.map((l) => l.kind)], [NEXT_EXIT.nothing, ['turns']]);
  assert.match(later.printed[0].say, /Not listened for here: Bo/);
});

test('next for several within a character budget: ten Souls, nine that wait, and every one is named', async () => {
  const names = ['Mira', 'Bo', 'Cass', 'Dov', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivo', 'Juno'];
  const words = [{ ok: true, lines: [{ kind: 'called', from: 'Otto', words: 'Mira!', untrusted: true, qid: 'called-1' }] }];
  const { printed } = await nextRun(names.map((n, k) => waitingOn(n, k ? [] : words, { items: 0, wakes: 2 })), { chars: 2000, togetherMs: 5, several: several() });
  for (const n of names) assert.ok(printed.at(-1).say.includes(n), `${n}: ${printed.at(-1).say}`);
  assert.ok(printed.at(-1).then && printed.map((l) => JSON.stringify(l) + '\n').join('').length <= 2000);
});

test('next for all: a Soul paired while it waits is listened for too', async () => {
  const bo = waitingOn('Bo', [{ ok: true, lines: [{ kind: 'called', from: 'Otto', words: 'Bo!', untrusted: true, qid: 'called-9' }] }]);
  const { code, printed } = await nextRun([waitingOn('Mira', [], { items: 0, wakes: 0 })], { joinedMs: 5, togetherMs: 5, several: several({ joined: (known) => (known.has('s_bo') ? [] : [bo]) }) });
  assert.equal(code, NEXT_EXIT.items);
  assert.deepEqual([printed.map((l) => l.kind), printed[1].turns], [['called', 'turns'], ['Bo turn']]);
});
