// K29 (#6080): the Automation view, `automation pause|resume|budget`, and the dashboard's Automation page, over a
// home made here. The Soul's running client is a stand-in that answers `status` and `away snapshot`; no world.
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { automationCommand, automationView } from './automation.mjs';
import { castLines, castView } from './cast.mjs';
import { startDashboard } from './dashboard.mjs';
import { runtimeOf } from './home.mjs';
import { setListening } from '../daemon/stream-lines.mjs';
import { readAutomation, recordTurn } from '../wake/turns.mjs';
import { writeState } from '../away/state.mjs';
import { addEntry, readSchedule } from '../schedule/schedule.mjs';

const NOW = Date.UTC(2026, 11, 5, 12), MIN = 60_000, SOUL = 's_k29test';

function home() {
  const h = mkdtempSync(join(tmpdir(), 'k29-view-'));
  writeFileSync(runtimeOf(h, SOUL).state, JSON.stringify({
    wake: { rules: [{ id: 'w1', when: { event: 'souls:said' }, why: 'someone spoke to you', fired: 2, expiresAt: null }], queue: [] },
    reflex: { rules: [{ id: 'r1', when: { event: 'souls:said' }, send: { verb: 'eden:wave' }, fired: 1, max: 3, expiresAt: NOW + 60 * MIN,
      lastFired: NOW - MIN, firings: [{ at: NOW - MIN, event: 'souls:said', from: 's_ada' }] }] },
    schedule: { marks: {} },
  }));
  mkdirSync(join(h, 'souls', SOUL, 'memory'), { recursive: true });
  writeFileSync(join(h, 'souls', SOUL, 'memory', 'schedule.md'), `- s1 · ${new Date(NOW + 30 * MIN).toISOString()} · wake meet Ada at the cafe\n`);
  setListening(join(h, 'souls', SOUL), 'yes', NOW - MIN);
  writeState(h, { enabled: true, generation: 'g1', budget: { hour: 2, day: 10 }, delivered: [NOW - 5 * MIN] });
  writeFileSync(join(h, 'away', 'log.jsonl'), JSON.stringify({ version: 1, turnId: 't1', event: 'completed', tokens: { total: 1200 } }) + '\n');
  recordTurn(h, { at: NOW - 50 * MIN, cause: 'someone spoke to you (from s_ada)', souls: [SOUL], mode: 'live' });
  recordTurn(h, { at: NOW - 5 * MIN, cause: 'meet for dinner', souls: [SOUL, 's_other'], mode: 'away', turnId: 't1' });
  recordTurn(h, { at: NOW - 2 * MIN, cause: 'owner message', souls: [SOUL], charged: false, why: 'with an owner message' });
  recordTurn(h, { at: NOW - 2 * 86_400_000, cause: 'two days ago', souls: [SOUL] });
  return h;
}
/** Asked with `peek`: this view is not the agent, so it takes nothing told only once. */
const running = async (soul, req) => req.op === 'status' && req.peek === true ? { ok: true, listener: { streams: 0, presence: 'none', since: null, answer: 'yes' } }
  : { ok: true, ownerPresent: false, pending: [{ kind: 'message', id: 'm1', happenedAt: NOW - 3 * MIN }, { kind: 'wake', wakeId: 'wake-3' }] };

test('the view: listening and how, wake rules, scheduled items, the plan, reflexes, Away, open messages and the budget spent', async () => {
  const v = await automationView({ home: home(), souls: [SOUL], askSoul: running, now: NOW });
  const s = v.souls[0];
  assert.equal(s.client, 'running');
  assert.deepEqual(s.listening, { answer: 'yes', attached: false, how: 'not in chat; Away\'s job serves it while you are away', warning: 'your owner said yes to listening, but no listener is attached' });
  assert.deepEqual(s.wakeRules.map((r) => [r.id, r.why, r.fired]), [['w1', 'someone spoke to you', 2]]);
  assert.equal(s.waiting, 1);
  assert.deepEqual(s.schedule.map((e) => [e.id, e.wake]), [['s1', 'meet Ada at the cafe']]);
  assert.equal(s.plan, null);
  assert.deepEqual(s.reflexes.map((r) => [r.id, r.send.verb, r.fired, r.max]), [['r1', 'eden:wave', 1, 3]]);
  assert.deepEqual(s.openMessages, [{ id: 'm1', since: new Date(NOW - 3 * MIN).toISOString() }]);
  assert.deepEqual(v.budget, { hour: 4, day: 24, default: true, hourLeft: 2, dayLeft: 22, nextAt: null, spentLastHour: 2, spentLastDay: 2 });
  assert.deepEqual(v.spent.lastHour, { charged: 2, free: 1, live: 1, away: 1 });
  assert.deepEqual(v.spent.turns.map((t) => [t.mode, t.charged, t.cause]), [['live', false, 'owner message'], ['away', true, 'meet for dinner'], ['live', true, 'someone spoke to you (from s_ada)']]);
  assert.deepEqual(v.spent.turns[1].tokens, { total: 1200 }, 'an Away turn carries what its harness reported');
  assert.deepEqual(v.away.cap, { hour: 2, day: 10, spentLastHour: 1, spentLastDay: 1, tokensDay: null, tokensLastDay: 0 }, 'Away keeps its own cap inside the budget');
  // K30: a reflex's firings, kept on its rule after the answer took them; Away labelled as the fallback.
  assert.deepEqual(s.reflexes[0].recent, [{ at: new Date(NOW - MIN).toISOString(), event: 'souls:said', from: 's_ada' }]);
  assert.match(v.lines[4], /1 reflex \(last fired 2026-12-05T11:59:00\.000Z\)/);
  assert.match(v.lines[3], /^Away \(the fallback for a closed agent app\): on,/);
  assert.match(v.lines[1], /Budget: 4 turns an hour, 24 a day, for every Soul and Away together; your own messages are outside it\. Spent 2 in the last hour, 2 in the last day\./);
  assert.match(v.lines[4], /no listener is attached/);
});

test('a stopped client is read from what it saved, and never started', async () => {
  let asked = 0;
  const v = await automationView({ home: home(), souls: [SOUL], askSoul: async () => { asked++; throw Object.assign(new Error('gone'), { code: 'ECONNREFUSED' }); }, now: NOW });
  assert.equal(asked, 1);
  assert.equal(v.souls[0].client, 'not running');
  assert.equal(v.souls[0].wakeRules.length, 1);
  assert.equal(v.souls[0].reflexes.length, 1);
});

test('pause and resume stop and start it all at once; budget; an unattended turn may only read', async () => {
  const h = home(), opts = { home: h, souls: [SOUL], askSoul: running, now: NOW, env: {} };
  const p = await automationCommand(['pause'], opts);
  assert.equal(p.paused, true); assert.match(p.lines[0], /paused/); assert.equal(readAutomation(h).paused, true);
  // what is held, each kind by its rule, and what is not
  assert.deepEqual(p.held, [{ soul: SOUL, what: [`s1: ${p.held[0].what[0].slice(4, 15)}, wake: meet Ada at the cafe`, 'r1: eden:wave on souls:said', 'w1: wake: someone spoke to you'] }]);
  assert.match(p.say, /already begun or joined goes on to its ordinary end; a plan waits at its step\. A timed act whose moment passes meanwhile is not done late/);
  // paused twice is one pause: what it missed is still told on resume, and only then
  const file = runtimeOf(h, SOUL).state, saved = JSON.parse(readFileSync(file, 'utf8')), since = readAutomation(h).pausedAt;
  await automationCommand(['pause'], { ...opts, now: NOW + MIN });
  assert.equal(readAutomation(h).pausedAt, since);
  writeFileSync(file, JSON.stringify({ ...saved, schedule: { marks: {}, inPause: { since, missed: [{ id: 's7', does: 'clap', at: NOW, times: 3 }] } } }));
  const r = await automationCommand(['resume'], opts);
  assert.equal(r.paused, false);
  assert.match(r.missed[0].what[0], /^s7: clap, due \d\d-\d\d \d\d:\d\d, 3 times$/);
  assert.match(r.say, /were not done and are not sent now/);
  assert.deepEqual(r.runs, p.held);
  assert.equal((await automationCommand(['resume'], opts)).missed, undefined, 'told once');
  // a repeating rule that has run is held as well, and its steps are said, not its last run's id
  const list = join(h, 'souls', SOUL, 'memory', 'schedule.md');
  addEntry(list, { when: 'every 5m', does: 'plan ["act wave","wait 1m"]', name: 'greet' }, NOW);
  writeFileSync(file, JSON.stringify({ ...saved, schedule: { marks: Object.fromEntries(readSchedule(list).entries.filter((e) => e.name).map((e) => [`${e.key}#1`, { at: NOW, plan: 'p1', over: 'done' }])) } }));
  assert.ok((await automationCommand(['pause'], opts)).held[0].what.some((w) => /^s\d+: every 5m, greet: act wave; wait 1m$/.test(w)));
  await automationCommand(['resume'], opts);
  const b = await automationCommand(['budget', 'normal', '--day', '48'], opts);
  assert.deepEqual([b.budget.hour, b.budget.day], [12, 48]);
  const away = { ...opts, env: { SOULS_AWAY_TURN_ID: 't1', SOULS_AWAY_GENERATION: 'g1' } };
  await assert.rejects(automationCommand(['pause'], away), { code: 'automation-owner-only' });
  await assert.rejects(automationCommand(['budget', 'lively'], away), { code: 'automation-owner-only' });
  assert.equal((await automationCommand([], away)).ok, true, 'reading is allowed');
  assert.equal((await automationCommand(['loud'], opts)).code, 'automation-usage');
  assert.deepEqual(readAutomation(h), { budget: { hour: 12, day: 48 }, paused: false, pausedAt: null, shares: {} });
});

test('K59: each Soul\'s turns today against its share; the owner sets a share by name or id, or the even split again', async () => {
  const h = home(), opts = { home: h, souls: [SOUL], askSoul: running, now: NOW, env: {} };
  mkdirSync(join(h, 'souls', 's_other'), { recursive: true });
  const v = await automationView(opts);
  assert.deepEqual(v.souls[0].turnsToday, { charged: 2, share: 12, set: false }, 'a live and an Away turn; 24 split over two');
  assert.match(v.lines[4], /; turns today 2 of its share of 12 \(an even split\)\.$/);
  assert.match(v.lines[1], /Each Soul has a share of the day/);
  const set = await automationCommand(['share', SOUL, '20'], opts);
  assert.deepEqual(set.souls[0].turnsToday, { charged: 2, share: 20, set: true });
  assert.match(set.lines[4], /turns today 2 of its share of 20\.$/);
  assert.deepEqual(readAutomation(h).shares, { [SOUL]: 20 });
  await assert.rejects(automationCommand(['share', SOUL, '25'], opts), { code: 'share-over-day' }, 'a share never adds to the day');
  await assert.rejects(automationCommand(['share', 's_nobody', '2'], opts), { code: 'no-such-soul' });
  await assert.rejects(automationCommand(['share', SOUL, '2'], { ...opts, env: { SOULS_AWAY_TURN_ID: 't1' } }), { code: 'automation-owner-only' });
  assert.equal((await automationCommand(['share', SOUL], opts)).code, 'automation-usage');
  const even = await automationCommand(['share', SOUL, 'even'], opts);
  assert.deepEqual(even.souls[0].turnsToday, { charged: 2, share: 12, set: false });
  assert.deepEqual(readAutomation(h).shares, {});
  assert.deepEqual(readAutomation(h).budget, { hour: 4, day: 24, default: true }, 'the budget is as it was');
});

test('the dashboard\'s Automation page shows the same view, behind the session\'s capability', async () => {
  const h = home(), page = await startDashboard({ read: async () => ({}), cancel: async () => ({}), automation: () => automationView({ home: h, souls: [SOUL], askSoul: running, now: NOW }) });
  try {
    const origin = new URL(page.url).origin, token = new URL(page.automation).hash.slice(1);
    assert.equal(page.automation, `${origin}/automation#${token}`);
    const html = await (await fetch(`${origin}/automation`)).text();
    assert.match(html, /<h1>Automation<\/h1>/); assert.match(html, /automation-page\.mjs/);
    assert.equal((await fetch(`${origin}/automation-page.mjs`)).status, 200);
    assert.equal((await fetch(`${origin}/api/automation`)).status, 403, 'no capability, no data');
    const v = await (await fetch(`${origin}/api/automation`, { headers: { 'x-souls-dashboard': token } })).json();
    const same = await automationView({ home: h, souls: [SOUL], askSoul: running, now: NOW });
    assert.deepEqual(v, same);
  } finally { page.server.close(); }
});

test('souls#6433 A3: each wake rule shows its last day: fired, turns it caused, firings held by the budget or its cooldown', async () => {
  const h = home(), hour = Math.floor(NOW / (60 * MIN));
  const saved = JSON.parse((await import('node:fs')).readFileSync(runtimeOf(h, SOUL).state, 'utf8'));
  // Hourly counts [hour, fired, turns, held]: two in the last day, one older.
  saved.wake.rules[0] = { ...saved.wake.rules[0], everyMs: 30 * MIN, counts: [[hour - 30, 9, 9, 9], [hour - 2, 5, 2, 3], [hour, 1, 0, 1]] };
  writeFileSync(runtimeOf(h, SOUL).state, JSON.stringify(saved));
  const v = await automationView({ home: h, souls: [SOUL], askSoul: running, now: NOW });
  assert.deepEqual([v.souls[0].wakeRules[0].today, v.souls[0].wakeRules[0].every], [{ fired: 6, turns: 2, held: 4 }, '30m']);
  assert.match(v.lines[4], /1 wake rule \(w1: fired 6 today, 2 turns, 4 held, every 30m\)/);
  // A rule saved before souls#6433 has no counts and a 10-minute cooldown.
  const old = await automationView({ home: home(), souls: [SOUL], askSoul: running, now: NOW });
  assert.deepEqual([old.souls[0].wakeRules[0].today, old.souls[0].wakeRules[0].every], [{ fired: 0, turns: 0, held: 0 }, '10m']);
});

// soulsimulation/soulsimulation#9871
test('settings that cannot be read are said in automation and cast, never shown as the defaults', async () => {
  const h = home(), opts = { home: h, souls: [SOUL], askSoul: running, now: NOW, env: {} };
  writeFileSync(join(h, 'automation.json'), '{"budget":{"hour":2');
  const v = await automationCommand([], opts);
  assert.equal(v.paused, true); assert.match(v.unread, /^automation\.json is damaged: your owner can put back a copy/);
  assert.match(v.lines[0], /^Nothing runs by itself, and your pause, budget and shares are not known: automation\.json is damaged/);
  assert.match(v.lines[1], /^Budget: not known, /);
  const cast = await castView({ home: h, souls: [{ id: SOUL }], askSoul: running, now: NOW });
  assert.match(castLines(cast, NOW).home, /\| automation stopped: automation\.json is damaged/);
  await assert.rejects(automationCommand(['resume'], opts), { code: 'automation-unread' });
});

/** The page's own code on the least of a document: the text of each node it draws, in order. */
async function drawn(view) {
  const node = () => ({ children: [], append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; }, addEventListener() {}, setAttribute() {} });
  const at = new Map(), old = { document: globalThis.document, location: globalThis.location, fetch: globalThis.fetch, history: globalThis.history };
  Object.assign(globalThis, { location: { hash: '#x', pathname: '/automation' }, history: { replaceState() {} }, fetch: async () => ({ ok: true, json: async () => view }),
    document: { createElement: node, querySelector: (q) => { if (!at.has(q)) at.set(q, node()); return at.get(q); } } });
  try { await import(`./automation-page.mjs?${Math.random()}`); } finally { Object.assign(globalThis, old); }
  assert.equal(at.get('#notice')?.textContent, '', 'the page drew without a fault');
  const texts = (n) => [n.textContent, ...n.children.flatMap(texts)].filter(Boolean);
  return texts(at.get('#souls'));
}

test('#9920: open messages are "none" only when the running client says so; otherwise they are not known, and why', async () => {
  const h = home(), kept = runtimeOf(h, SOUL).state, saved = JSON.parse(readFileSync(kept, 'utf8'));
  writeFileSync(kept, JSON.stringify({ ...saved, wake: { ...saved.wake, queue: [{ wakeId: 'wake-1' }, { wakeId: 'wake-2' }] } }));
  const of = (askSoul) => automationView({ home: h, souls: [SOUL], askSoul, now: NOW }), after = (t) => t[t.indexOf('Your messages still open') + 1];
  const off = await of(async () => { throw Object.assign(new Error('gone'), { code: 'ECONNREFUSED' }); });
  const half = await of(async (soul, req) => { if (req.op !== 'status') throw new Error('busy'); return running(soul, req); });
  const none = await of(async (soul, req) => (req.op === 'status' ? running(soul, req) : { ok: true, pending: [] }));
  const one = await of(running);
  assert.match(off.lines[4], /; your open messages are not known: its client is not running;/);
  assert.match(half.lines[4], /; your open messages are not known: its client did not answer;/);
  assert.doesNotMatch(none.lines[4], /open message/);
  assert.deepEqual([off, half, none, one].map((v) => v.souls[0].openUnknown), ['its client is not running', 'its client did not answer', undefined, undefined]);
  assert.equal(after(await drawn(off)), 'Not known: its client is not running.');
  assert.equal(after(await drawn(half)), 'Not known: its client did not answer.');
  assert.equal(after(await drawn(none)), 'None.');
  assert.match(after(await drawn(one)), /^since /);
  assert.deepEqual([off, half, none].map((v) => v.souls[0].waiting), [2, 2, 0], 'what waits is read from what it saved, unless the client says');
});
