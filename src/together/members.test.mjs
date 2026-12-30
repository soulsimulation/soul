// 0.135 (the audit of #4700): what a Soul is told of the activities it is in, and reads of them, from the copy's rows.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
// The pin Eden serves its dance by (the client names no activity of its own).
const DANCE = 'eden:dance_together_activity@1220543a9d3587368b26535d8be47d25e08f30ba23549b9adf3a312b91da91ad3731';
import { movesOfRole } from './together.mjs';
import { ActsTold, FloorsRead, PASS_WAIT_MS, actOfPass, actThatPassed, activityCard, canHoldFloor, doingLines, floorNotes, floorsOf, passesFloor, memberNotes, shownEvent, slotsCard, turnNotes, turnsHeld, withWhom } from './members.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`;
const [me, meBody, bo, boBody, dance, crew, beam, bay, ground] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
const mine = [me, meBody];
const rows = new Map([
  [meBody, { id: meBody, name: 'Ada', kind: 'souls:body', soul: me, parent: ground }],
  [boBody, { id: boBody, name: 'Bo', kind: 'souls:body', soul: bo, parent: ground }],
  [dance, { id: dance, name: 'dance 5', kind: DANCE.split('@')[0], parent: ground, started: true,
    members: [{ role: 'eden:one', body: meBody, soul: me }, { role: 'eden:two', body: boBody, soul: bo }] }],
  [crew, { id: crew, name: 'carry 6', kind: 'mars:carry_activity', parent: ground, started: false,
    members: [{ role: 'mars:front', body: boBody, soul: bo }, { role: 'mars:back', body: meBody, soul: me }] }],
  [beam, { id: beam, name: 'rack beam 7', kind: 'mars:rack_beam', parent: crew }],
  [bay, { id: bay, name: 'rack bay 8', kind: 'mars:rack_bay', parent: ground }],
  [id(10), { id: id(10), name: 'rack upright 10', kind: 'mars:rack_upright', parent: bay }],
]);
const entry = (name, fields = {}, more = {}) => ({ sequence: 9, actor: bo, node: dance, changes: 2, events: [{ name, fields }], ...more });

test('the offerer hears another join, the start, a leave and the end, each by name, its own join left out', () => {
  const shown = (e) => memberNotes(e, mine).map((n) => shownEvent(rows, n, { mine }));
  assert.deepEqual(shown(entry('souls:activity-joined')), [{ kind: 'together', what: 'joined', activity: dance, touch: 'dance-together', who: 'Bo' }]);
  assert.deepEqual(shown(entry('souls:activity-joined', {}, { actor: me })), [], 'its own join has its receipt');
  assert.deepEqual(shown(entry('souls:activity-started', {}, { actor: null })), [{ kind: 'together', what: 'started', activity: dance, touch: 'dance-together' }]);
  assert.deepEqual(shown(entry('souls:activity-left')), [{ kind: 'together', what: 'left', activity: dance, touch: 'dance-together', who: 'Bo',
    note: `Bo left the dance-together; you are the only one left in it, and it holds you (other acts are refused) until you leave: leave ${dance}` }]);
  // #5378: a member the world took out, its client away too long, is named with what happened.
  assert.deepEqual(shown(entry('souls:member-gone', { 1: dance, 2: boBody, 3: bo, 4: 5 }, { actor: null })), [{ kind: 'together',
    what: 'gone', activity: dance, touch: 'dance-together', who: 'Bo', note: 'Bo was taken out of the dance-together: their client was away two minutes' }]);
  // soulsimulation#9552: one a member may not see is not named, nor guessed at from who is left
  for (const who of ['souls:somebody', undefined]) assert.deepEqual(shown(entry('souls:member-gone', { 1: dance, 2: who, 3: who, 4: 5 }, { actor: null })),
    [{ kind: 'together', what: 'gone', activity: dance, touch: 'dance-together', note: 'a member is gone: their client was away two minutes' }]);
  // The leave that removes the activity is its end; one gone from the copy is still named by the kinds kept.
  const end = memberNotes(entry('souls:activity-left', {}, { actor: me, removed: [dance] }), mine)[0];
  assert.deepEqual(shownEvent(new Map(), end, { mine, kinds: new Map([[dance, DANCE]]) }), { kind: 'together', what: 'ended', activity: dance, touch: 'dance-together' });
  assert.deepEqual(shown(entry('souls:activity-ended', { 1: dance, 2: 'souls:thing-gone' }, { actor: null, node: meBody })),
    [{ kind: 'together', what: 'ended', activity: dance, touch: 'dance-together', why: 'thing-gone' }]);
});

test('a carry set down tells each carrier why, the load by name; a decline is named as its activity, not a conversation', () => {
  const n = memberNotes(entry('souls:carry-set-down', { 1: crew, 2: beam, 3: 'souls:partner-left' }, { actor: null, node: crew }), mine);
  assert.deepEqual(shownEvent(rows, n[0], { mine }), { kind: 'carry', what: 'set-down', activity: crew, why: 'partner-left', load: 'rack beam 7', load_id: beam });
  // souls#6929: an activity the world says is over (a thing's, its why and field 3 its next command) names its leave.
  const over = memberNotes(entry('souls:activity-ended', { 1: dance, 2: 'eden:the_music_stopped', 3: 'souls:leave' }, { actor: bo, node: meBody }), mine);
  assert.deepEqual(over, [{ kind: 'activity', what: 'ended', activity: dance, why: 'the_music_stopped', next: `it is over: \`leave ${dance}\`` }]);
  assert.equal(memberNotes(entry('souls:activity-ended', { 1: dance, 2: 'souls:thing-gone' }, { node: meBody }), mine)[0].next, undefined, 'no command named, none said');
  // souls#7911: an entry's end the world could not let a member out at names why, the exit's refusal.
  assert.deepEqual(memberNotes(entry('souls:not-released', { 1: dance, 2: 'souls:need-unmet', 5: crew }, { actor: null, node: meBody }), mine),
    [{ kind: 'activity', what: 'not-released', activity: dance, why: 'need-unmet', over: true, event: crew }]);
  // #8306: an entry's end tells each holder before the world lets it out: the note says the time is up (`over`), and
  // whether this Soul still holds its place is asked when it is handed over (stream-lines.mjs, next-queue.mjs).
  const ended = entry('souls:activity-ended', { 1: dance, 2: 'souls:entry-ended', 4: ['eden:dj'], 5: crew }, { actor: null, node: meBody });
  // #8522: with the timed thing (field 5) as its `event`, which the daemon names by the calendar's facts.
  assert.deepEqual(memberNotes(ended, mine), [{ kind: 'activity', what: 'ended', activity: dance, why: 'entry-ended', over: true, event: crew }]);
  // Who declined comes as the event's list (field 3), CBOR in hex as `wireEntry` gives a list: here [[scope, 4]].
  const list = Buffer.concat([Buffer.from([0x81, 0x82, 0x50]), Buffer.from('ab'.repeat(16), 'hex'), Buffer.from([0x04])]).toString('hex');
  const declined = { kind: 'conversation', what: 'declined', conversation: dance, who: list };
  assert.deepEqual(shownEvent(rows, declined, { mine }), { kind: 'together', what: 'declined', activity: dance, touch: 'dance-together', who: 'Bo' });
  const offered = { kind: 'together', what: 'offered', touch: 'hug', offer: id(11), from: boBody };
  assert.deepEqual(shownEvent(rows, offered, { mine }), { ...offered, from: 'Bo', from_id: boBody });
});

test('#5412: a crew ready for its load\'s step tells each member, the load by name and the step', () => {
  const n = memberNotes(entry('souls:activity-ready', { 1: crew, 2: beam, 3: 'part:take' }, { actor: null, node: crew }), mine);
  assert.deepEqual(shownEvent(rows, n[0], { mine }), { kind: 'carry', what: 'ready', activity: crew, load: 'rack beam 7', load_id: beam, step: 'part:take' });
});

test('#9110: a member out of reach of the part its crew holds is told where to stand; another member is not', () => {
  // [-6250000, 0, 1234567] µm, CBOR in hex as `wireEntry` gives a list
  const at = '833a005f5e0f001a0012d687', told = (body, place = at) => memberNotes(entry('souls:hold-out-of-reach', { 1: crew, 2: beam, 3: body, 4: ground, 5: place }, { actor: me, node: crew }), mine);
  assert.deepEqual(told(meBody).map((n) => shownEvent(rows, n, { mine })), [{ kind: 'carry', what: 'hold-out-of-reach', activity: crew, load: 'rack beam 7', load_id: beam, stand_at: [-6.25, 1.23],
    next: `you do not hold it yet: stand at -6.25,1.23 with your hands free (\`carry grip ${beam} <left|right>\`): your hands go on when you arrive` }]);
  assert.deepEqual(told(boBody), [], 'another member\'s');
  assert.match(told(meBody, 'zz')[0].next, /stand at its end/, 'a place it cannot read');
});

test('look names the activities this Soul is in and with whom; inspect gives members, roles and the leave', () => {
  assert.deepEqual(doingLines(rows, mine), [
    `you are in dance-together with Bo (started); to go: leave ${dance}`,
    `you are in carry with Bo (not started yet); to go: leave ${crew}`,
  ]);
  // A Soul in a started dance sent `dance` itself, was refused `claim-taken` and told its owner it could not dance, while the page showed both dancing.
  const served = { activities: [{ name: rows.get(dance).kind, roles: ['one', 'other', 'a', 'b', 'member', rows.get(dance).members.find((m) => m.body === meBody || m.soul === me)?.role].map((role) => ({ role, moves: [{ move: 'dance' }] })) }] };
  assert.deepEqual(doingLines(rows, mine, (kind, role) => movesOfRole(served, kind, role)), [
    `you are in dance-together with Bo (started), and the world makes your moves in it (dance): you send none for it; to go: leave ${dance}`,
    `you are in carry with Bo (not started yet); to go: leave ${crew}`,
  ]);
  assert.deepEqual([1, 3, 4, 29].map((n) => withWhom(Array.from({ length: n }, (_, i) => ({ name: `S${i + 1}` })))), ['S1', 'S1, S2, S3', 'S1, S2, S3 and 1 more', 'S1, S2, S3 and 26 more']);
  assert.deepEqual(activityCard(rows, rows.get(crew), mine), {
    activity: 'carry', started: false, leave: `leave ${crew}`,
    members: [{ name: 'Bo', role: 'front', body: boBody }, { name: 'you', role: 'back', body: meBody }],
  });
  assert.equal(activityCard(rows, rows.get(beam), mine), null);
});

test('inspect on a bay shows each slot, what fills it, and what is left to build', () => {
  const entryOf = { slots: { upright_a: { admits: 'thing', kinds: ['mars:rack_upright'] }, upright_b: { admits: 'thing', kinds: ['mars:rack_upright'] }, beam_high_l: { admits: 'thing', kinds: ['mars:rack_beam'] } } };
  const card = slotsCard(rows, rows.get(bay), entryOf, (n) => (n === id(10) ? 1 : null));
  assert.deepEqual(card, {
    slots: [{ slot: 'upright_a', holds: `"rack upright 10" (${id(10)})` }, { slot: 'upright_b', empty: true, takes: 'rack upright' }, { slot: 'beam_high_l', empty: true, takes: 'rack beam' }],
    built: '1 of 3 slots filled', left: ['upright_b: a rack upright', 'beam_high_l: a rack beam'],
  });
  assert.equal(slotsCard(rows, rows.get(beam), { slots: { seat: { admits: 'body' } } }, () => null), null);
});

test('#5374 T4.1, T4.4, T4.5: each empty slot states what fits and how many carry it; a full bay says built; facts only', () => {
  const bayEntry = { slots: { upright_a: { admits: 'thing', kinds: ['mars:rack_upright'] }, beam_high_l: { admits: 'thing', kinds: ['mars:rack_beam'] } } };
  // The hands are the part's own entry's, as the world reads them: its carry crew, else its hold crew, else two.
  const kinds = { 'mars:rack_upright': { state: { hold_crew: { default: 2 } } }, 'mars:rack_beam': { state: { carry_crew: { default: 3 } } } };
  const half = slotsCard(rows, rows.get(bay), bayEntry, (n) => (n === id(10) ? 1 : null), (k) => kinds[k]);
  assert.deepEqual(half, {
    slots: [{ slot: 'upright_a', holds: `"rack upright 10" (${id(10)})` }, { slot: 'beam_high_l', empty: true, takes: 'rack beam', hands: 3 }],
    built: '1 of 2 slots filled', left: ['beam_high_l: a rack beam, 3 hands'],
  });
  // A part kind whose entry is not on this machine: what fits is said, its hands are not.
  assert.deepEqual(slotsCard(rows, rows.get(bay), bayEntry, () => null, () => null).left, ['upright_a: a rack upright', 'beam_high_l: a rack beam']);
  // Every slot filled: built.
  const full = new Map([...rows, [id(11), { id: id(11), name: 'rack beam 11', kind: 'mars:rack_beam', parent: bay }]]);
  const card = slotsCard(full, full.get(bay), bayEntry, (n) => ({ [id(10)]: 1, [id(11)]: 2 })[n] ?? null, (k) => kinds[k]);
  assert.deepEqual(card, {
    slots: [{ slot: 'upright_a', holds: `"rack upright 10" (${id(10)})` }, { slot: 'beam_high_l', holds: `"rack beam 11" (${id(11)})` }],
    built: '2 of 2 slots filled', status: 'built',
  });
  // Facts only: no advice or labels in what the card says (no "you should", "next", "try", "ready", "easy").
  const said = JSON.stringify([half, card]);
  assert.doesNotMatch(said, /\b(should|next|try|ready|easy|hard|best|first)\b/i);
});

test('#5374 T4.2, T4.3: each empty slot says it can be seated now or what it waits on, from the world; and the crew bringing a part', () => {
  const bayEntry = { slots: { upright_a: { admits: 'thing', kinds: ['mars:rack_upright'] }, upright_b: { admits: 'thing', kinds: ['mars:rack_upright'] },
    beam_low_l: { admits: 'thing', kinds: ['mars:rack_beam'] }, beam_low_r: { admits: 'thing', kinds: ['mars:rack_beam'] } } };
  // The world's waits (field 147 on the bay, as `../brief/copy.mjs` reads it) and a crew's goal (field 148): not printed.
  const withFacts = (waits, goal) => {
    const r = new Map([...rows].map(([k, v]) => [k, { ...v }]));
    if (waits) Object.defineProperty(r.get(bay), 'waits', { value: new Map(waits) });
    if (goal) Object.defineProperty(r.get(crew), 'goal', { value: goal });
    return r;
  };
  const slotOf = (n) => (n === id(10) ? 1 : null);
  // Frame a in upright_a: upright_b can be seated now; each beam waits on upright_b; Bo's crew brings its beam to beam_low_l.
  const r = withFacts([[2, []], [3, [2]], [4, [2]]], { bay, slot: 3 });
  const card = slotsCard(r, r.get(bay), bayEntry, slotOf);
  assert.deepEqual(card.slots.slice(1), [
    { slot: 'upright_b', empty: true, takes: 'rack upright', can_seat: 'now' },
    { slot: 'beam_low_l', empty: true, takes: 'rack beam', waits_on: 'upright_b', bringing: `Bo's crew (${crew}) with "rack beam 7"` },
    { slot: 'beam_low_r', empty: true, takes: 'rack beam', waits_on: 'upright_b' },
  ]);
  assert.deepEqual(card.left, ['upright_b: a rack upright, can be seated now',
    `beam_low_l: a rack beam, waits on upright_b; being brought by Bo's crew (${crew}) with "rack beam 7"`, 'beam_low_r: a rack beam, waits on upright_b']);
  // A slot the world states nothing of, or one whose statement the copy disagrees with (it names a filled slot): no order said.
  const stale = withFacts([[3, [1, 2]]], null);
  const s = slotsCard(stale, stale.get(bay), bayEntry, slotOf).slots;
  assert.deepEqual(s.map((x) => x.can_seat ?? x.waits_on ?? null), [null, null, null, null]);
  // A statement naming a slot the copy has filled (written before that part came) says nothing of any slot.
  const filledSince = withFacts([[1, []], [2, []], [3, [2]]], null);
  assert.deepEqual(slotsCard(filledSince, filledSince.get(bay), bayEntry, slotOf).slots.map((x) => x.can_seat ?? x.waits_on ?? null), [null, null, null, null]);
  // No field at all (a world before this, a bay a creator just placed): not stated.
  assert.deepEqual(slotsCard(rows, rows.get(bay), bayEntry, slotOf).slots.map((x) => x.can_seat ?? x.waits_on ?? null), [null, null, null, null]);
  // Facts only.
  assert.doesNotMatch(JSON.stringify(card), /\b(should|next|try|ready|easy|hard|best|first)\b/i);
});

test('one asked is told its offer lapsed, by whom and what, and that nothing is left to accept', () => {
  // The daemon's note: `from` the asker, `word` from the offer it was told of (its node gone from every copy).
  const lapsed = { kind: 'conversation', what: 'lapsed', conversation: id(11), from: boBody, word: 'hug' };
  assert.deepEqual(shownEvent(rows, lapsed, { mine }), {
    kind: 'together', what: 'lapsed', activity: id(11), touch: 'hug', from: 'Bo', from_id: boBody,
    note: "Bo's hug offer ran out before you answered: it is gone, so accept would be refused; ask Bo yourself if you still want to",
  });
  // An accepted pair that never started (the asker busy past its expiry): field 4, the pair.
  const pair = shownEvent(rows, { ...lapsed, pair: id(12), word: 'high-five' }, { mine });
  assert.equal(pair.note, "you accepted Bo's high-five, but it never started before it ran out: it is over, nothing to leave");
  // The asker's own lapse is as it was: who did not answer, no note.
  assert.deepEqual(shownEvent(rows, { kind: 'conversation', what: 'lapsed', conversation: dance, who: [boBody] }, { mine }),
    { kind: 'together', what: 'lapsed', activity: dance, touch: 'dance-together', who: 'Bo' });
});

test('look says plainly why this Soul is alone in an activity and what it can do', () => {
  const alone = (started) => new Map([...rows].filter(([k]) => k !== crew).map(([k, r]) => [k, k === dance ? { ...r, started, members: r.members.slice(0, 1) } : r]));
  assert.deepEqual(doingLines(alone(false), mine), [`you offered dance-together and no one has accepted yet: wait for an answer, or take it back: leave ${dance}`]);
  assert.deepEqual(doingLines(alone(true), mine), [`you are alone in dance-together: the others left, and it holds you (other acts are refused) until you leave: leave ${dance}`]);
  // Another's leave, with one still in it besides this Soul.
  const three = new Map(rows).set(dance, { ...rows.get(dance), members: [...rows.get(dance).members, { role: 'eden:two', body: id(13), soul: id(14) }] }).set(id(13), { id: id(13), name: 'Cy', kind: 'souls:body', soul: id(14) });
  const [left] = memberNotes(entry('souls:activity-left'), mine).map((n) => shownEvent(three, n, { mine }));
  assert.match(left.note, /^Bo left the dance-together; you are still in it with Cy, and it holds you/);
  // A crew holds hands, not the whole body; read after this Soul is out of it, the note claims nothing about now.
  const [crewLeft] = memberNotes(entry('souls:activity-left', {}, { node: crew }), mine).map((n) => shownEvent(rows, n, { mine }));
  assert.equal(crewLeft.note, `Bo left the carry; you are the only one left in it: leave ${crew}`);
  const gone = new Map([...rows].filter(([k]) => k !== dance));
  const [late] = memberNotes(entry('souls:activity-left'), mine).map((n) => shownEvent(gone, n, { mine, kinds: new Map([[dance, DANCE]]) }));
  assert.equal(late.note, 'Bo left the dance-together');
});

test('souls#6485: the Soul a turn passes to gets one `your turn` note with the thing\'s id; the others get none', () => {
  // A table whose entry names its turn in roles.now.floor; the turn link ends at a Soul (a player of the table).
  const TABLE = { kind: 'eden:card_table', links: { player: { from: 'soul' }, turn: { from: 'soul' } }, roles: { player: {}, now: { floor: 'turn' } } };
  const table = id(20), plain = id(21);
  const at = (turn) => new Map([
    [table, { id: table, kind: 'eden:card_table', name: 'card table 1', linked: { 'eden:player': [me, bo], 'eden:turn': turn } }],
    // a thing with a link of the same name but no turn in its entry is not one
    [plain, { id: plain, kind: 'eden:bench', linked: { 'eden:turn': [me] } }],
  ]);
  const entryOf = (r) => (r.kind === 'eden:card_table' ? TABLE : { kind: 'eden:bench', links: { turn: {} } });
  const held = (rows, who) => turnsHeld(rows, { mine: who, entryOf });
  const boTurn = at([bo]), myTurn = at([me]);
  assert.deepEqual([...held(boTurn, mine)], []);
  assert.deepEqual([...held(myTurn, mine)], [table]);
  // passed from Bo to this Soul: one note, the thing by id and name; held still: none again; Bo is told nothing
  assert.deepEqual(turnNotes(myTurn, held(boTurn, mine), held(myTurn, mine)), [{ kind: 'turn', what: 'your-turn', thing: table, name: 'card table 1', note: 'your turn' }]);
  assert.deepEqual(turnNotes(myTurn, held(myTurn, mine), held(myTurn, mine)), []);
  assert.deepEqual(turnNotes(myTurn, held(boTurn, [bo]), held(myTurn, [bo])), []);
  // a body's turn (a link from the body) is this Soul's too
  assert.deepEqual([...held(at([meBody]), mine)], [table]);
  // souls#7921: a role's turn says the role and its own acts beside
  assert.deepEqual(turnNotes(myTurn, new Set(), new Set([table]), new Map([[table, { role: 'black', yours: 'yours to send here: move_black' }]])),
    [{ kind: 'turn', what: 'your-turn', thing: table, name: 'card table 1', role: 'black', yours: 'yours to send here: move_black', note: 'your turn' }]);
});

test('soulsimulation#9141: the others at a thing are told whose turn it is now and why, once; a Soul with no role there is not', () => {
  // two kinds with different links, turns and members: nothing here is read by a kind's name
  const GAME = { kind: 'eden:any_game', links: { player: {}, turn: {} }, roles: { player: {}, now: { floor: 'turn' } }, forms: { shuffle: { who: { link: 'player' }, effects: [{ change: 'set', field: 'deck' }] },
    lay: { who: { link: 'turn' }, effects: [{ change: 'unlink', link: 'turn', from: 'actor', to: { next: 'player' } }] } } };
  const TALK = { kind: 'my:any_talk', links: { speaker: {}, hearer: {}, word: {} }, roles: { speaker: {}, hearer: {}, now: { floor: 'word' } }, forms: { have_a_word: { who: { link: 'speaker' }, effects: [{ change: 'unlink', link: 'word', from: 'all' }, { change: 'link', link: 'word', from: 'actor' }] },
    hush: { who: { link: 'hearer' }, effects: [{ change: 'unlink', link: 'word', from: 'all' }] } } };
  const game = id(30), talk = id(31), cy = id(12);
  const entryOf = (r) => ({ [game]: GAME, [talk]: TALK })[r.id] ?? null;
  const at = (players, turn, hearers = [me], word = []) => new Map([...rows, [cy, { id: cy, kind: 'eden:humanoid', name: 'Cy', soul: cy }],
    [game, { id: game, kind: 'eden:any_game', name: 'the game', linked: { 'eden:player': players, 'eden:turn': turn } }],
    [talk, { id: talk, kind: 'my:any_talk', linked: { 'my:speaker': [bo], 'my:hearer': hearers, 'my:word': word } }]]);
  const told = (a, b, who = mine) => floorNotes(b, floorsOf(a, { mine: who, entryOf }), floorsOf(b, { mine: who, entryOf }), who).map(({ note: { kind, ...n } }) => { assert.equal(kind, 'turn'); return n; });
  const n = { what: 'turn-passed', thing: game, name: 'the game' };
  assert.deepEqual(told(at([me, bo, cy], [bo]), at([me, bo, cy], [cy])), [{ ...n, had: 'Bo', has: 'Cy', why: 'ended', note: "turn: Bo's turn ended; Cy's turn" }]);
  assert.deepEqual(told(at([me, bo, cy], [bo]), at([me, cy], [cy])), [{ ...n, had: 'Bo', has: 'Cy', why: 'left', note: "turn: Bo left; Cy's turn" }]);
  assert.deepEqual(told(at([me, bo], [me]), at([me, bo], [bo])), [{ ...n, had: 'you', has: 'Bo', why: 'ended', note: "turn: your turn ended; Bo's turn" }]);
  assert.deepEqual(told(at([me, bo], [me]), at([me, bo], [])), [{ ...n, had: 'you', why: 'ended', note: "turn: your turn ended; nobody's turn now" }]);
  assert.deepEqual(told(at([me, bo], []), at([me, bo], [bo])), [{ ...n, has: 'Bo', note: "turn: Bo's turn" }]);
  // the new holder is told `your turn` instead; one whose turn has not passed, none; one who left, or never joined, none
  assert.deepEqual(told(at([me, bo], [bo]), at([me, bo], [me])), []);
  assert.deepEqual(told(at([me, bo], [bo]), at([me, bo], [bo])), []);
  assert.deepEqual(told(at([me, bo], [me]), at([bo], [bo])), []);
  assert.deepEqual(told(at([bo, cy], [bo]), at([bo, cy], [cy])), []);
  // one that has just sat down, or whose copy has just been read, hears of the turns after, not of the one under way
  assert.deepEqual(told(at([bo, cy], [bo]), at([me, bo, cy], [cy])), []);
  // another kind, its turn a link of another name
  assert.deepEqual(told(at([bo], []), at([bo], [], [me], [bo])).map((x) => x.note), ["turn: Bo's turn"]);
  // which of them it wakes: one whose role can hold the turn, and not by its own act; the note is the same for all
  const wakes = (a, b, own) => floorNotes(b, floorsOf(a, { mine, entryOf }), floorsOf(b, { mine, entryOf }), mine, own).map((x) => x.wakes);
  assert.deepEqual([[...canHoldFloor(GAME)], [...canHoldFloor(TALK)], [...canHoldFloor(null)]], [['player'], ['speaker'], []]);
  const passed = { roles: { now: { floor: 'turn' }, player: {} }, forms: { play: { effects: [{ change: 'link', link: 'turn', from: { next: 'player' } }] } } };
  assert.deepEqual([...canHoldFloor(passed)], ['player'], 'a turn linked to the next of a role');
  assert.deepEqual([passesFloor(GAME, 'lay'), passesFloor(GAME, 'shuffle'), passesFloor(TALK, 'hush'), passesFloor(null, 'lay')], [true, false, true, false]);
  assert.deepEqual(wakes(at([me, bo, cy], [bo]), at([me, bo, cy], [cy])), [true]);
  assert.deepEqual(wakes(at([me, bo], [me]), at([me, bo], [bo]), () => true), [false], 'its own act passed it');
  assert.deepEqual(wakes(at([me, bo], [me]), at([me, bo], [bo]), () => false), [true], 'taken from it by another');
  assert.deepEqual(wakes(at([bo], []), at([bo], [], [me], [bo])), [false], 'a hearer never holds the word');
  // its own act is asked for once a pass, the pass that brings the turn to it included, and never without one
  const asked = [];
  floorNotes(at([me, bo], [me]), floorsOf(at([me, bo], [bo]), { mine, entryOf }), floorsOf(at([me, bo], [me]), { mine, entryOf }), mine, (id) => asked.push(id));
  floorNotes(at([me, bo], [bo]), floorsOf(at([me, bo], [bo]), { mine, entryOf }), floorsOf(at([me, bo], [bo]), { mine, entryOf }), mine, (id) => asked.push(id));
  assert.deepEqual(asked, [game]);
  // a turn that is a role itself (a talk's speaker, a band's leader) is told as that role's holder, not twice
  TALK.roles.now.floor = 'speaker';
  assert.deepEqual([...floorsOf(at([bo], []), { mine, entryOf }).keys()], []);
});

test('#8395: a known world-run child departure describes who left without directing a child leave', () => {
  const e = { kind: 'activity', what: 'left', activity: crew, who: boBody };
  assert.equal(shownEvent(rows, e, { mine, worldSteps: true }).note, 'Bo left the carry');
  assert.ok(shownEvent(rows, e, { mine }).note.endsWith('leave ' + crew));
});

test('soulsimulation#9141: the act that passed a turn is named where the links prove it, and only there', () => {
  const unlink = (link, from, to) => ({ change: 'unlink', link, from, ...(to ? { to } : {}) }), link = (l, from = 'actor') => ({ change: 'link', link: l, from });
  const GAME = { kind: 'my:any_game', roles: { seat: {}, now: { floor: 'go' } }, forms: {
    start: { who: { link: 'seat' }, effects: [link('go')] },
    lay: { who: { link: 'go' }, effects: [unlink('last', 'all'), link('last'), unlink('go', 'actor'), link('go', { next: 'seat' })] },
    win: { who: { link: 'last' }, effects: [link('winner'), unlink('last', 'all'), unlink('go', 'all')] },
    go_out: { who: { link: 'seat' }, effects: [unlink('go', 'actor', { next: 'seat' }), unlink('last', 'actor', { next: 'seat' }), unlink('seat', 'actor')] },
  } };
  const TALK = { kind: 'my:any_talk', roles: { seat: {}, now: { floor: 'go' } }, forms: { take: { who: { link: 'seat' }, effects: [unlink('go', 'all'), link('go')] }, yield: { who: { link: 'go' }, effects: [unlink('go', 'actor')] } } };
  const cy = id(12), thing = id(30);
  const told = (e, a, b) => {
    const at = (links) => new Map([...rows, [cy, { id: cy, kind: 'eden:humanoid', name: 'Cy', soul: cy }], [thing, { id: thing, kind: e.kind, linked: Object.fromEntries(Object.entries({ seat: [me, bo, cy], ...links }).map(([k, v]) => [`my:${k}`, v])) }]]);
    const read = (r) => floorsOf(r, { mine, entryOf: (x) => (x.id === thing ? e : null) });
    return floorNotes(at(b), read(at(a)), read(at(b)), mine).map(({ note: { why, act, by, note } }) => [why, act, by, note])[0];
  };
  assert.deepEqual(told(GAME, { go: [bo] }, { go: [cy], last: [bo] }), ['act', 'lay', undefined, "turn: Bo's turn ended by lay; Cy's turn"]);
  assert.deepEqual(told(GAME, { go: [me], last: [cy] }, { go: [bo], last: [me] }), ['act', 'lay', undefined, "turn: your turn ended by lay; Bo's turn"]);
  assert.deepEqual(told(GAME, { go: [bo] }, { go: [cy] }), ['ended', undefined, undefined, "turn: Bo's turn ended; Cy's turn"], 'no mark of its act: not said');
  assert.deepEqual(told(GAME, { go: [bo], last: [bo] }, { go: [cy], last: [bo] }), ['ended', undefined, undefined, "turn: Bo's turn ended; Cy's turn"], 'the mark was there before');
  assert.deepEqual(told(GAME, { go: [bo], last: [bo] }, { winner: [bo] }), ['ended', undefined, undefined, "turn: Bo's turn ended; nobody's turn now"], 'a win is no act of the turn');
  assert.deepEqual(told(GAME, { seat: [me, bo, cy, id(13)], go: [bo], last: [id(13)] }, { go: [cy], last: [bo] }).slice(0, 2), ['ended', undefined], 'one left meanwhile, and its leave may have passed the mark on');
  // a second act that puts the same mark and keeps the turn (a last card): still proven, as a win takes the mark away; not
  // where some other end of the turn leaves it
  const LAST = { ...GAME, forms: { ...GAME.forms, lay_last: { who: { link: 'go' }, effects: [unlink('last', 'all'), link('last')] } } };
  assert.deepEqual(told(LAST, { go: [bo] }, { go: [cy], last: [bo] }).slice(0, 2), ['act', 'lay']);
  assert.deepEqual(told({ ...LAST, forms: { ...LAST.forms, pass: { who: { link: 'go' }, effects: [unlink('go', 'actor'), link('go', { next: 'seat' })] } } }, { go: [bo] }, { go: [cy], last: [bo] }).slice(0, 2), ['ended', undefined]);
  // the one act that explains it, or nothing: two acts that end the turn with the same mark, whichever comes first; an
  // end of the turn that marks the next one; a mark a member without the turn can take after another end cleared it
  const silent = (e, why) => assert.deepEqual(told(e, { go: [bo] }, { go: [cy], last: [bo] }).slice(0, 2), ['ended', undefined], why);
  const { lay } = GAME.forms, others = { go_out: GAME.forms.go_out, start: GAME.forms.start };
  silent({ ...GAME, forms: { lay, lay_wild: lay, ...others } }, 'lay or lay_wild');
  silent({ ...GAME, forms: { lay_wild: lay, lay, ...others } }, 'lay_wild or lay');
  silent({ ...LAST, forms: { ...LAST.forms, duck: { who: { link: 'go' }, effects: [unlink('last', 'all'), link('last', { next: 'seat' }), unlink('go', 'actor')] } } }, 'marked by the one before');
  silent({ ...LAST, forms: { ...LAST.forms, claim: { who: { link: 'seat' }, effects: [link('last')] } } }, 'marked itself later');
  assert.deepEqual(told({ ...TALK, forms: { ...TALK.forms, grab: TALK.forms.take } }, { go: [bo] }, { go: [cy] }).slice(0, 2), ['ended', undefined], 'taken or grabbed');
  assert.deepEqual(told(GAME, { go: [bo] }, { seat: [me, cy], go: [cy] }), ['left', undefined, undefined, "turn: Bo left; Cy's turn"]);
  assert.deepEqual(told(TALK, { go: [bo] }, { go: [cy] }), ['act', 'take', 'Cy', "turn: Bo's turn ended; Cy's turn, by take"], 'taken from it, or taken after it was given up: both true');
  assert.deepEqual(told(TALK, { go: [bo] }, {}), ['ended', undefined, undefined, "turn: Bo's turn ended; nobody's turn now"]);
  assert.equal(actThatPassed(null, { holder: null, members: new Set() }, { holder: null, members: new Set() }), null);
});

test('soulsimulation#8122: where the world names the act that ended, the note says that one, and nothing is worked out', () => {
  const link = (l, change = 'link') => ({ change, link: l, from: 'actor' });
  const E = { kind: 'my:any_game', roles: { seat: {}, now: { floor: 'go' } }, forms: {
    lay: { who: { link: 'go' }, effects: [link('last'), link('go', 'unlink'), { change: 'link', link: 'go', from: { next: 'seat' } }] },
    lay_wild: { who: { link: 'go' }, effects: [link('last'), link('go', 'unlink'), { change: 'link', link: 'go', from: { next: 'seat' } }] }, look: { effects: [] },
    drop: { who: { link: 'go' }, effects: [link('go', 'unlink')] }, take: { effects: [{ change: 'unlink', link: 'go', from: 'all' }, link('go')] }, call: { effects: [{ change: 'unlink', link: 'go', from: 'all' }] },
  } };
  const cy = id(12), thing = id(30);
  const told = (a, b, heard) => {
    const at = (links) => new Map([...rows, [cy, { id: cy, kind: 'eden:humanoid', name: 'Cy', soul: cy }], [thing, { id: thing, kind: E.kind, linked: Object.fromEntries(Object.entries({ seat: [me, bo, cy], ...links }).map(([k, v]) => [`my:${k}`, v])) }]]);
    const read = (r) => floorsOf(r, { mine, entryOf: (x) => (x.id === thing ? E : null) });
    return floorNotes(at(b), read(at(a)), read(at(b)), mine, () => false, () => heard).map(({ note: n }) => [n.why, n.act, n.by, n.note])[0];
  };
  const did = (act, who) => ({ act, who }), go = [{ go: [bo] }, { go: [cy], last: [bo] }];
  assert.deepEqual(told(...go, [did('lay_wild', bo)]), ['act', 'lay_wild', undefined, "turn: Bo's turn ended by lay_wild; Cy's turn"], 'the links could not tell these two apart');
  assert.deepEqual(told({ go: [bo] }, {}, [did('drop', bo), did('look', cy)]), ['act', 'drop', undefined, "turn: Bo's turn ended by drop; nobody's turn now"], 'an act that passes no turn is not it');
  assert.deepEqual(told({ go: [bo] }, { go: [cy] }, [did('take', cy)]), ['act', 'take', 'Cy', "turn: Bo's turn ended; Cy's turn, by take"]);
  assert.deepEqual(told({ go: [bo] }, {}, [did('call', cy)]), ['act', 'call', 'Cy', "turn: Bo's turn ended by Cy's call; nobody's turn now"]);
  assert.deepEqual(told(...go, [did('drop', bo), did('take', cy)]).slice(0, 2), ['ended', undefined], 'two that pass it: which did what is not said');
  assert.deepEqual(told(...go, []).slice(0, 2), ['ended', undefined], 'no end heard, and the links do not tell');
  // no end heard that passes it, by one too far off: the links tell, where one act alone explains them
  const panel = { ...E, forms: { take: E.forms.take, drop: E.forms.drop, look: E.forms.look } }, state = (x) => ({ holder: x, members: new Set([me, bo, cy]), links: (k) => (k === 'go' && x ? [x] : k === 'seat' ? [me, bo, cy] : []) });
  for (const heard of [[], [did('look', bo)], [did(null, id(99))]]) assert.deepEqual(actOfPass(panel, state(bo), state(cy), heard), { act: 'take', by: cy });
  assert.equal(actOfPass(panel, state(bo), state(cy), [did(null, cy)]), null);
  assert.equal(actOfPass(E, { holder: null }, {}, [did('take', cy)]), null, 'a turn that begins ended nothing');
  const kept = (who) => ({ act: null, thing: null, who });
  assert.deepEqual(told(...go, [did('lay', bo), kept(cy)]).slice(0, 2), ['ended', undefined], 'a member did something the world does not name: it may be that');
  assert.deepEqual(told(...go, [did('lay', bo), kept(id(99))]).slice(0, 2), ['act', 'lay'], 'one of no member is nothing here');
  // an end names the body, and a link may name its Soul: one and the same
  const soulOfBo = id(77), rowsBo = new Map([[bo, { id: bo, kind: 'eden:humanoid', name: 'Bo', soul: soulOfBo }]]), is = (a, b) => a === b || rowsBo.get(a)?.soul === b || rowsBo.get(b)?.soul === a;
  assert.deepEqual(actOfPass(E, { holder: soulOfBo, members: new Set([soulOfBo]) }, {}, [did('lay', bo)], is), { act: 'lay' });
  assert.equal(actOfPass(E, { holder: soulOfBo, members: new Set([soulOfBo]) }, {}, [did('lay', bo), kept(bo)], is), null);
  // an end bears on a pass only once the copy is past it (entry n is in a copy from version n + 1), and is then dropped
  const acts = new ActsTold();
  acts.heard(kept(bo), 4);
  assert.deepEqual(acts.at(thing, 9), [], 'a world that has named none: the links are read');
  acts.heard({ ...did('lay', bo), thing }, 8); acts.heard({ ...did('take', bo), thing: cy }, 8);
  assert.deepEqual([8, 9].map((v) => acts.at(thing, v).map((a) => a.act)), [[null], [null, 'lay']]);
  acts.read(8);
  assert.deepEqual(acts.ends.map((a) => a.act), ['lay', 'take'], 'the copy is not past them');
  acts.read(9);
  assert.deepEqual(acts.ends, []);
});

test('soulsimulation#8122: an end heard before the copy holds it, or long after its change, is not named for another pass', () => {
  const link = (from) => ({ change: 'link', link: 'go', from }), off = { change: 'unlink', link: 'go', from: 'actor' };
  const E = { kind: 'my:any_game', roles: { seat: {}, now: { floor: 'go' } }, forms: {
    lay: { who: { link: 'go' }, effects: [off, link({ next: 'seat' })] }, drop: { who: { link: 'go' }, effects: [off] }, take: { effects: [{ ...off, from: 'all' }, link('actor')] },
  } };
  const cy = id(12), thing = id(30), acts = new ActsTold();
  const at = (go) => new Map([...rows, [cy, { id: cy, kind: 'eden:humanoid', name: 'Cy', soul: cy }], [thing, { id: thing, kind: E.kind, linked: { 'my:seat': [me, bo, cy], 'my:go': go } }]]);
  const read = (r) => floorsOf(r, { mine, entryOf: (x) => (x.id === thing ? E : null) });
  const note = (before, after, version) => { const out = floorNotes(at(after), read(at(before)), read(at(after)), mine, () => false, (t) => acts.at(t, version)).map((n) => n.note.note)[0]; acts.read(version); return out; };
  // Bo lays (entry 5, its end not heard); Cy, whose turn it is now, does something (entry 9, heard); read at 8, then at 10
  for (const [act, after, said] of [['drop', [], "turn: Cy's turn ended by drop; nobody's turn now"], ['lay', [bo], "turn: Cy's turn ended by lay; Bo's turn"]]) {
    acts.heard({ act, who: cy, thing }, 9);
    assert.equal(note([bo], [cy], 8), "turn: Bo's turn ended; Cy's turn", act);
    assert.equal(note([cy], after, 10), said);
  }
  // an end that comes after the copy its change was read from: not named for the pass after, whose own end is not heard
  for (const [act, who, before, after] of [['lay', bo, [cy], [bo]], ['drop', bo, [cy], [bo]], ['take', cy, [cy], [bo]], ['drop', cy, [cy], [bo]]]) {
    acts.heard({ act, who, thing }, 11);
    assert.equal(note(before, after, 20), "turn: Cy's turn ended; Bo's turn", `${act} by ${who}`);
  }
});

test('soulsimulation#8122: a copy cut between an act\'s change and its end: the note waits for the act, not for long, and is told once', () => {
  const off = { change: 'unlink', link: 'go', from: 'actor' };
  const E = { kind: 'my:any_game', roles: { seat: {}, now: { floor: 'go' } }, forms: {
    drop: { who: { link: 'go' }, effects: [off] }, open: { who: { link: 'host' }, effects: [{ ...off, from: 'all' }] }, take: { who: { link: 'seat' }, effects: [{ ...off, from: 'all' }, { change: 'link', link: 'go', from: 'actor' }] },
  } };
  let entry = E;
  const cy = id(12), thing = id(30), other = id(31), at = (go) => new Map([...rows, [cy, { id: cy, kind: 'eden:humanoid', name: 'Cy', soul: cy }], [thing, { id: thing, kind: E.kind, linked: { 'my:seat': [me, bo, cy], 'my:go': go } }]]);
  const read = (r) => floorsOf(r, { mine, entryOf: (x) => (x.id === thing ? entry : null) });
  /** A client that reads its turns as the daemon does (`turnsSeen`): the holder first read, then the notes of each copy. */
  const reader = (first) => {
    const acts = new ActsTold(), floors = new FloorsRead(), asked = [];
    const reads = (go, version, ms = 0) => floors.read(at(go), read(at(go)), mine, acts, version, (t) => { asked.push(t); return true; }, ms).map((n) => [n.note.note, n.wakes]);
    reads(first, 500);
    return { acts, floors, asked, reads, heard: (act, who, seq, where = thing) => acts.heard({ act, who, thing: where }, seq) };
  };
  const mineEnded = (by = '') => [`turn: your turn ended${by}; nobody's turn now`, false], dropped = mineEnded(' by drop');
  // as seen: this Soul's drop ended at entry 539, heard, and the copy at 538 holds its change
  let c = reader([me]);
  c.heard('drop', me, 539);
  assert.deepEqual(c.reads([], 538), []);
  assert.deepEqual(c.reads([], 539, 100), [], 'the copy is still not past it');
  assert.deepEqual(c.reads([], 540, 260), [dropped], 'told with its act, and its own act wakes nobody');
  assert.deepEqual([c.reads([], 541, 300), c.asked, c.floors.due()], [[], [thing], null], 'once, and its own act asked for once');
  // no such copy in time: told without the act, once
  c = reader([me]);
  c.heard('drop', me, 539);
  c.reads([], 538);
  assert.equal(c.floors.due(), PASS_WAIT_MS);
  assert.deepEqual([c.reads([], 538, PASS_WAIT_MS - 1), c.reads([], 538, PASS_WAIT_MS), c.reads([], 540, PASS_WAIT_MS + 1)], [[], [mineEnded()], []]);
  assert.deepEqual(c.acts.ends, [], 'and its end is no later pass\'s');
  // nothing to wait for: no end heard (too far off, or missed), one that does not fit the pass, or one at another thing
  for (const end of [null, ['take', cy, 539], ['drop', cy, 539], ['drop', me, 539, other]]) {
    c = reader([me]);
    if (end) c.heard(...end);
    assert.deepEqual([c.reads([], 538), c.floors.due()], [[mineEnded()], null], JSON.stringify(end));
  }
  // by the copy that is past it another act could have passed it too: neither is named
  c = reader([me]);
  c.heard('open', cy, 539);
  assert.deepEqual(c.reads([], 538), []);
  c.heard('drop', me, 540);
  assert.deepEqual(c.reads([], 541, 100), [mineEnded()]);
  // given up and taken again by the same one while its note waits: both are told
  c = reader([bo]);
  c.heard('drop', bo, 539);
  assert.deepEqual(c.reads([], 538), []);
  c.heard('take', bo, 542);
  assert.deepEqual(c.reads([bo], 543, 100).map(([n]) => n), ["turn: Bo's turn ended by drop; nobody's turn now", "turn: Bo's turn"]);
  // and passed on again, by an act of the next one's: each pass has its own act
  c = reader([bo]);
  c.heard('take', cy, 539);
  assert.deepEqual(c.reads([cy], 538).map(([n]) => n), ["turn: Bo's turn ended; Cy's turn, by take"], 'the links tell this one: nothing waits');
  c = reader([bo]);
  c.heard('open', cy, 539);
  c.reads([], 538);
  assert.deepEqual(c.reads([me], 539, 50).map(([n]) => n), ["turn: Bo's turn ended; nobody's turn now"], 'this Soul has it now, by a copy not past the end: not kept back longer');
  // a new sign-in forgets the ends heard, a world may count its entries again: the note goes out without the act
  c = reader([me]);
  c.heard('drop', me, 539);
  c.reads([], 538);
  c.acts.forget();
  assert.deepEqual(c.reads([], 540, 100), [mineEnded()]);
  // the time is over while the copy is compared: told as it is, not before, and once
  c = reader([me]);
  c.heard('drop', me, 539);
  c.reads([], 538);
  const late = (ms) => c.floors.late(at([]), mine, c.acts, ms).map((n) => [n.note.note, n.wakes]);
  assert.deepEqual([late(PASS_WAIT_MS - 1), late(PASS_WAIT_MS), late(PASS_WAIT_MS + 1), c.floors.due()], [[], [mineEnded()], [], null]);
  // its end is used up: a later pass, whose own end was not heard, is not named by it
  assert.deepEqual([c.reads([me], 539, 2100), c.reads([], 540, 2200)].at(-1), [mineEnded()]);
  // two passes read at once: the first one's end is not in the way of the second's
  entry = { ...E, forms: { ...E.forms, lay: { who: { link: 'go' }, effects: [off, { change: 'link', link: 'go', from: { next: 'seat' } }] } } };
  c = reader([bo]);
  c.heard('lay', bo, 539);
  assert.deepEqual(c.reads([cy], 538), []);
  c.heard('drop', cy, 542);
  assert.deepEqual(c.reads([], 543, 100).map(([n]) => n), ["turn: Bo's turn ended by lay; Cy's turn", "turn: Cy's turn ended by drop; nobody's turn now"]);
});
