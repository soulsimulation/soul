// `converse`, `give` and `join`: doing things with other Souls (part of the resident daemon, daemon.mjs, moved here
// by #6098).

import { titledRows } from '../brief/brief.mjs';
import { posesOf, rowsOf, sequenceOf } from '../brief/copy.mjs';
import { converseIntents, KIND_PLAIN, offerPlace, turnSaid } from '../converse/converse.mjs';
import { crossings, invitationFrom, OFFERS_KEPT } from '../converse/cross.mjs';
import { tokensOf } from '../find/find.mjs';
import { metresText } from '../view/where.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { giveIntents, KIND as GIVE_KIND } from '../give/give.mjs';
import { activitiesIn, activityNamed, kindsListed, touchOf } from '../together/together.mjs';
import { crewPin, placer } from '../carry/carry.mjs';
import { ARRIVE_M, buildOf, fieldIs, fillsLast, freeRoles, gatheringHere, joinPlan, hasMoves, joinNamed, joinsIn, movesNow, openPlaces, ownNext, partEndedText, partsHeld, placesText, requiredRoles, roleThingsNear, rolesOf, servedOf, takeDownLine, takeDownOf, turnAnswer, withTakeDowns, wordOfRow, worldRunOf } from '../together/join.mjs';
import { startsLater } from '../schedule/world.mjs';
import { activitiesServed, noReachServed } from '../pair/pair.mjs';
import { reachableEntry, unreachedOf } from '../check/no-reach.mjs';
import { stateOf } from '../check/state.mjs';
import { printedAct } from '../check/offers.mjs';
import { handsAt } from './refusal.mjs';
import { nameIn } from '../together/members.mjs';
import { ID, sendIntent, soulNamed } from './intents.mjs';
import { notToBeSaid, saidHint } from '../soul/spoken.mjs';
import { clockOf, worldNow } from '../clock/clock.mjs';
import { USAGE as FOLLOW_USAGE, followIntent } from '../together/follow.mjs';
import { lineIntent, NO_LINE } from '../together/line.mjs';

/** soulsimulation/soulsimulation#9143: how long `join --wait-in-line` waits for the world to say this Soul's place, ms. */
const LINE_PLACE_MS = 3000;

// The daemon's own names this file uses (daemon.mjs gives them once, before its first command): its constants and
// functions as they are, and through `daemon` the values it changes (shownVersion).
let findOne, ageAfter, ageNow, appliesNow, closing, copy, goingNow, groundIn, heldKinds, home, lines, logged, loggedAt, ME, mineIn, namedRows, note, NS, openOf, seat, state, daemon;
export function bind(d) {
  ({ findOne, ageAfter, ageNow, appliesNow, closing, copy, goingNow, groundIn, heldKinds, home, lines, logged, loggedAt, ME, mineIn, namedRows, note, NS, openOf, seat, state, daemon } = d);
}

/**
 * E26 (#3329): a conversation's intents (`../converse/converse.mjs`), each sent once as `act`'s are, in order; their
 * answers arrive as events. `list` names the conversations in the copy and those this Soul made private. A turn's
 * `--private` or `--aloud` is remembered for that conversation until the other is given, and its answer says which it
 * went out as and how the next with no flag goes (#8720).
 */
export function converse(req) {
  state.conversations ??= {};
  if (req.do === 'list') {
    return closing({ ok: true }, (rows) => ({
      conversations: [...rows.values()].filter((r) => r.kind === KIND_PLAIN)
        .map((r) => ({ id: r.id, ...(state.conversations[r.id]?.private ? { private: true } : {}) })),
    }));
  }
  // The open ground, which takes the conversation as a child, else the node this Soul's body stands under (never
  // the seat it sits on: two Souls on a bench still talk).
  const place = offerPlace(rowsOf(copy), ME);
  // souls#7903: a start to a Soul whose own offer to this one is open accepts that offer: one conversation, not two
  let as = null;
  if (req.do === 'start') {
    const to = soulNamed(req.with, 'converse-names-a-body', 'converse start <name or body id> "<text>"');
    if (to.code) return { ok: false, code: to.code, detail: to.detail };
    const rows = rowsOf(copy), theirs = invitationFrom(logged, rows, mineIn(rows), to.id, { toldAt: (e) => loggedAt.get(e.n) ?? null, seen: (c) => seeConversations(rows).has(c) });
    if (theirs) as = `converse accept ${theirs}`;
    req = theirs ? { ...req, do: 'accept', conversation: theirs, with: to.id } : { ...req, with: to.id };
  }
  const privateOf = (id) => Boolean(state.conversations[id]?.private);
  let intents = converseIntents(req, { ns: NS, place, privateOf });
  if (intents.code) return { ok: false, code: intents.code, detail: intents.detail };
  // soulsimulation#12147: words with an id in them are not said aloud
  const aloud = intents.find((i) => i.words !== undefined && !i.target)?.words, unsaid = notToBeSaid(aloud, spokenOf);
  if (unsaid) return unsaid;
  // the opening words, as a start gives them: to that Soul alone
  if (as && req.words !== undefined && String(req.words).trim()) intents = [...intents, { verb: `${NS}:whisper`, target: req.with, words: String(req.words) }];
  // an own offer, watched for one from the same Soul crossing it (`mendCrossings`)
  if (req.do === 'start') {
    const before = [...rowsOf(copy).values()].filter((r) => r.kind === KIND_PLAIN).map((r) => r.id);
    state.conversationOffers = [...(state.conversationOffers ?? []), { to: req.with, before, at: Date.now() }].slice(-OFFERS_KEPT);
  }
  // #8720: the answer is read before the flag is kept; a flag stays until the other is given, and goes with a leave
  const said = req.do === 'say' ? turnSaid(Boolean(intents[0].target)) : null;
  if (req.do === 'say' && req.private) state.conversations[req.conversation] = { private: true };
  if (req.do === 'say' && req.aloud) delete state.conversations[req.conversation];
  if (req.do === 'leave') delete state.conversations[req.conversation];
  const basis = daemon.shownVersion ?? state.cursor;
  const sent = intents.map((i) => ({ verb: i.verb, ...sendIntent([i.verb], { target: i.target, words: i.words, params: i.params, basis }) }));
  return closing({ ok: true, ...(as ? { as, conversation: req.conversation } : {}), ...(said ?? {}), ...saidHint(aloud), sent, basis: sequenceOf(basis) }, null, { now: true });
}

/** The conversations this daemon's copy has held, the newest CONVERSATIONS_SEEN, so one gone from it is known to be
 *  over and not merely not there yet. */
const conversationsSeen = new Set(), CONVERSATIONS_SEEN = 500;
function seeConversations(rows) {
  for (const r of rows.values()) {
    if (r.kind !== KIND_PLAIN || conversationsSeen.has(r.id)) continue;
    conversationsSeen.add(r.id);
    if (conversationsSeen.size > CONVERSATIONS_SEEN) conversationsSeen.delete(conversationsSeen.values().next().value);
  }
  return conversationsSeen;
}

/**
 * souls#7903: two offers of a conversation that crossed (each Soul offered the other before it was told of theirs) end
 * as one, the earlier (`../converse/cross.mjs` `crossings`): the Soul whose offer is the later accepts the earlier and
 * takes its own back, unasked; the other's client sends nothing. Each is told (a `crossed` line). Run once the copy
 * or the invitations change, while this Soul has an own offer open.
 */
export function mendCrossings() {
  const rows = rowsOf(copy);
  seeConversations(rows);
  if (!state.conversationOffers?.length) return;
  const { mend, held, keep } = crossings({ logged, rows, mine: mineIn(rows), offers: state.conversationOffers });
  state.conversationOffers = keep;
  const basis = daemon.shownVersion ?? state.cursor;
  for (const m of mend) {
    // a send that fails (not connected) leaves the crossing as it was; it is mended at the next change
    try {
      sendIntent(['activity:accept'], { target: m.accept, basis, automatic: true });
      sendIntent(['activity:leave'], { target: m.leave, basis, automatic: true });
    } catch { state.conversationOffers = [...state.conversationOffers, { to: m.from, before: [], at: Date.now(), seen: m.leave }]; continue; }
    note({ kind: 'conversation', what: 'crossed', conversation: m.accept, left: m.leave, from: m.from,
      note: `your offer and theirs crossed: you joined theirs (${m.accept}), the earlier, and took yours back (${m.leave})` });
  }
  for (const h of held) {
    note({ kind: 'conversation', what: 'crossed', conversation: h.kept, left: h.other, from: h.from,
      note: `your offer and theirs crossed: yours (${h.kept}) is the earlier, so they join it and take theirs back (${h.other})` });
  }
}

/** 0.133 R4: a give's intents (`../give/give.mjs`), sent once as `act`'s are; the answers arrive as events. The offer's
 *  node goes on the open ground, which admits activities (a floor or a room does not): where the two stand is the
 *  world's check at the accept. */
export async function give(req) {
  // The copy brought current first (a daemon just started has none yet): the offer goes on the ground it holds.
  await ageAfter();
  for (const until = Date.now() + 10_000; !groundIn(rowsOf(copy)) && Date.now() < until;) { await new Promise((ok) => setTimeout(ok, 250)); await ageAfter(); }
  const rows = [...rowsOf(copy).values()], kinds = heldKinds(), served = activitiesServed(home, seat.world), list = activitiesIn(served);
  const place = offerPlace(rows, ME);
  // 0.135: the activities this world serves, as it serves them, by the words `together offer` takes.
  if (req.do === 'kinds') {
    if (!served) return closing({ ok: false, code: 'together-not-served', detail: 'this world has served no list of its activities yet: `status`, then try again once the daemon has signed in' }, null, { now: true });
    return closing({ ok: true, activities: kindsListed(served) }, null, { now: true });
  }
  // The nearest thing of a kind in the copy, where an activity played at it is offered.
  const poses = posesOf(copy), at = placer(rowsOf(copy), (id) => poses.get(id)?.slot ?? null, (r) => kinds[r?.entry ?? r?.kind]);
  const mine = rows.find((r) => r.soul === ME)?.id, from = mine && at(mine)?.pos;
  const thingAt = (kind) => rows.filter((r) => String(r.entry ?? r.kind ?? '').split('@')[0] === kind)
    .map((r) => ({ id: r.id, d: from && at(r.id) ? Math.hypot(at(r.id).pos[0] - from[0], at(r.id).pos[2] - from[2]) : Infinity }))
    .sort((a, b) => a.d - b.d)[0]?.id ?? null;
  // A Soul named by its name (a body's name in the copy), not only by its body's id.
  if (req.do === 'offer' && req.to !== undefined) {
    const named = (w) => { const t = soulNamed(w, 'give-names-a-soul', req.touch !== undefined ? 'together offer <activity> <name or body id>' : 'give <thing id> --to <name or body id>'); return t.code ? t : t.id; };
    const to = Array.isArray(req.to) ? req.to.map(named) : named(req.to), bad = [to].flat().find((t) => t?.code);
    if (bad) return { ok: false, code: bad.code, detail: bad.detail, ...ageNow() };
    req = { ...req, to };
    // the thing by its name: of what this Soul holds, since only that can be handed over ("give Ada the lantern")
    if (req.touch === undefined && !ID.test(String(req.thing ?? ''))) {
      const held = titledRows(rowsOf(copy), kinds), said = tokensOf(String(req.thing ?? '')), its = [...held.values()].filter((r) => mine && r.parent === mine && r.soul === undefined);
      const fits = said.length ? its.filter((r) => { const words = tokensOf(`${r.name} ${String(r.kind).split(':').at(-1).replaceAll('_', ' ')}`); return said.every((w) => words.includes(w)); }) : [];
      if (fits.length !== 1) return { ok: false, code: 'give-not-held', detail: `${fits.length ? `you hold ${fits.length} that go by ${nameSaid(req.thing)}` : `you hold no ${nameSaid(String(req.thing ?? '').replace(/^(?:the|my|a|an|this|that)\s+/i, ''), 'such thing')}`} (${its.length ? `you hold ${its.map((r) => `${nameSaid(r.name)}, ${r.id}`).join('; ')}` : 'your hands are empty'}). ${fits.length ? '' : 'Take one first: `find <its name>` says where. '}Then \`give <its id> --to <name>\``, ...ageNow() };
      req = { ...req, thing: fits[0].id };
    }
  }
  // An answer by the activity's word: the newest offer of it to this Soul.
  if (['accept', 'decline', 'leave'].includes(req.do) && req.offer !== undefined && !ID.test(String(req.offer))) {
    const named = activityNamed(list, req.offer), w = named?.word ?? String(req.offer).toLowerCase().replace(/_/g, '-');
    // A leave by word is of the newest activity of that kind in the copy (this Soul may have made it); an answer is of
    // the newest offer of it to this Soul, else, offered while this daemon was not running, the newest in the copy.
    // An offer's own word: what it is to do together (`touch`), else `carry` or `give`. `together`, said of every such offer, answers none.
    const wordOf = (x) => (x.kind === 'together' ? x.touch : x.kind === 'carry' || x.kind === 'give' ? x.kind : undefined);
    const e = (req.do === 'leave' ? null : logged.findLast((x) => x.what === 'offered' && wordOf(x) === w))
      ?? (() => {
        // A leave is of the one this Soul is in, when the copy shows it a member of one (0.135).
        const of = named ? rows.filter((x) => x.kind === `${named.kind}_activity`) : [], mine = mineIn(rowsOf(copy));
        const r = (req.do === 'leave' && of.findLast((x) => x.members?.some((m) => mine.includes(m.body)))) || of.at(-1);
        return r ? { offer: r.id } : null;
      })();
    if (!e) return { ok: false, code: 'together-no-offer', detail: req.do === 'leave' ? `no ${w.slice(0, 40)} here: \`find activity\` lists the activities in the copy` : `no open offer of ${w.slice(0, 40)} to this Soul: \`wait\` shows each offer and its id`, ...ageNow() };
    req = { ...req, offer: e.offer };
  }
  // #4700: a withdraw by its word is of this Soul's own newest offer of it: the node of that kind its offer made (not
  // in the copy when it was sent), else the newest of that kind in the copy.
  if (req.do === 'withdraw' && req.offer !== undefined && !ID.test(String(req.offer))) {
    const w = String(req.offer).toLowerCase().replace(/_/g, '-');
    const kind = (activityNamed(list, w)?.pin ?? (w === 'give' ? GIVE_KIND : ''))?.split('@')[0];
    // An activity the world serves no entry for is known by its node's kind (`<ns>:<word>_activity`).
    const mine = (state.offersMade ?? []).findLast((o) => (kind ? o.kind === kind : touchOf(o.kind) === w));
    const of = rows.filter((r) => (kind ? r.kind === kind : touchOf(r.kind) === w));
    const r = of.filter((x) => mine && !mine.before.includes(x.id)).at(-1) ?? of.at(-1);
    if (!r) return { ok: false, code: 'together-no-offer', detail: `no offer of ${w.slice(0, 40)} of yours here: together withdraw <offer id>`, ...ageNow() };
    req = { ...req, offer: r.id };
  }
  const intents = giveIntents(req, { place, served, thingAt });
  if (intents.code) return { ok: false, code: intents.code, detail: intents.detail };
  const basis = daemon.shownVersion ?? state.cursor;
  // An offer's kind and the nodes of it the copy holds now, so a later withdraw by its word finds the node it made.
  const offered = intents.find((i) => i.verb === 'activity:offer')?.params?.[1];
  if (offered) {
    const kind = String(offered).split('@')[0];
    state.offersMade = [...(state.offersMade ?? []), { kind, before: rows.filter((r) => r.kind === kind).map((r) => r.id) }].slice(-8);
  }
  const sent = intents.map((i) => ({ verb: i.verb, ...sendIntent([i.verb], { target: i.target, params: i.params, basis }) }));
  // `sequence`: the command waits for its end, so a refused offer or accept (too far, already in one) is said.
  return closing({ ok: true, sequence: sent.at(-1).sequence, sent, basis: sequenceOf(basis) }, null, { now: true });
}

/** The nearest gathering and the Soul's role there, from the same copy used to plan a join. */
export function nearbyGathering(rows, kinds = heldKinds(), poses = posesOf(copy), mine = mineIn(rows), unreached = unreachedOf(noReachServed(home, seat.world))) {
  const me = [...rows.values()].find((r) => r.soul === ME)?.id;
  if (!me) return null;
  const entryOf = (r) => (r ? reachableEntry(kinds[r.entry ?? r.kind], unreached, r.id) : null);
  const at = placer(rows, (id) => poses.get(id)?.slot ?? null, entryOf), from = at(me)?.pos;
  if (!from) return null;
  const metres = (id) => { const p = at(id)?.pos; return p ? Math.hypot(p[0] - from[0], p[2] - from[2]) / 1e6 : undefined; };
  const g = gatheringHere(roleThingsNear(rows, { mine, metres, entryOf, at, me, within: ARRIVE_M })), row = g?.mine ? rows.get(g.id) : null;
  const later = row ? startsLater(copy, kinds, { rows, me: ME, clock: clockOf(copy) }) : null;
  const own = row ? ownNext(row, entryOf(row), g.mine, { mine, applies: appliesNow(), later: (id) => later.has(id), holding: [...rows.values()].filter((r) => r.parent === me).map((r) => r.kind), free: handsAt(rows, me, row.id, entryOf).free }) : null;
  return own ? { ...g, own: printedAct(g.id, entryOf(row), own) } : g;
}

/** soulsimulation#9254: a part this Soul's own act ended, in one sentence (`partEndedText`), as the copy has it now. */
export function partEndedNow(rows, id, was) {
  const { mine, me, entryOf } = joinOptions(rows), poses = posesOf(copy);
  return partEndedText(rows, id, was, { mine, me, entryOf, metres: metresNow(rows), slotOf: (k) => poses.get(k)?.slot ?? rows.get(k)?.slot ?? null });
}
/** soulsimulation#9254: the parts it holds now (`partsHeld`), read at every change of the copy: from the rows alone, whose
 *  slots are the records' own (`posesOf` reads every thing's place: 14 % of a client's time among 50 Souls, soulsimulation#8109). */
export const partsNow = (rows, mine, entryOf) => partsHeld(rows, { mine, entryOf, me: [...rows.values()].find((r) => r.soul === ME)?.id ?? null });

/** What `joinPlan` reads beside the rows, from the copy and what the world serves. souls#7462: a thing's entry without
 *  the forms the world's no-reach fact lists for it, so no role is joined by one. */
function joinOptions(rows) {
  const kinds = heldKinds(), poses = posesOf(copy), unreached = unreachedOf(noReachServed(home, seat.world));
  const entryOf = (r) => (r ? reachableEntry(kinds[r.entry ?? r.kind], unreached, r.id) : null);
  return { kinds, entryOf, served: activitiesServed(home, seat.world), mine: mineIn(rows), at: placer(rows, (id) => poses.get(id)?.slot ?? null, entryOf),
    me: [...rows.values()].find((r) => r.soul === ME)?.id ?? null, applies: appliesNow(), leaveOpen: daemon?.leaveOpen };
}

/** soulsimulation#12147: the thing `id` in a line said aloud: what it is called there, and whether another Soul, in nothing now, can join it or its
 *  take-down (`joinPlan` without this Soul's own part in it). */
export function spokenOf(id) {
  const rows = rowsOf(copy), soul = /^s_/i.test(id) ? id.slice(2) : null, row = soul ? [...rows.values()].find((r) => r.soul === soul) : namedRows(rows).get(id);
  if (!row) return {};
  const o = { ...joinOptions(rows), mine: [] }, on = row.members ? worldRunOf(rows, row, o)?.assembly : null;
  const name = on ? `the ${wordOfRow(rows, row, o)} of ${namedRows(rows).get(on.id)?.name ?? 'it'}` : row.members ? `the ${wordOfRow(rows, row, o)}` : row.page ?? row.name ?? null;
  return { name, open: !joinPlan(rows, { activity: id }, o).code || Boolean(takeDownLine(rows, row, [], o)) };
}

/** soulsimulation#8796: the join of thing `activity` (at `place`, or a plain one) as it would be planned on `rows` now:
 *  its plan, or its refusal (`{code}`). */
export const planNow = (rows, activity, place) => joinPlan(rows, { activity, ...(place ? { place } : {}) }, joinOptions(rows));

/** souls#8136: what a plain join of a calendar item's place does now (`joinsIn`). */
export const joinsNow = (rows) => joinsIn(rows, joinOptions(rows));

/** #8392: the places at a calendar item's place, as one line (`openPlaces`, `placesText`), for `whatson`'s row. */
export const placesNow = (rows) => { const o = joinOptions(rows); return (id) => placesText(openPlaces(rows, rows.get(id), o), id); };

/** #8450: for an event's start (`startWakes`), whether this Soul's body stands within ARRIVE_M of a thing (`near`, its
 *  place in the copy, as a walk's answer reads a gathering near), what a join of it does now (`joins`) and its free
 *  roles (`roles`): one read of the join options, made at the first ask, none when nothing is asked. */
export const startFacts = (rows) => {
  let o = null, j = null, from;
  const opts = () => (o ??= joinOptions(rows));
  return {
    near: (id) => {
      if (from === undefined) { const { at, me } = opts(); from = me ? at(me)?.pos ?? null : null; }
      const p = from ? opts().at(id)?.pos : null;
      return Boolean(p) && Math.hypot(p[0] - from[0], p[2] - from[2]) / 1e6 <= ARRIVE_M;
    },
    joins: (id) => (j ??= joinsIn(rows, opts()))(id),
    arriving: arrivingNow(rows),
    roles: (id) => freeRoles(openPlaces(rows, rows.get(id), opts())),
  };
};

/** soulsimulation#9215: whether an act of this Soul's own that joins thing `id` is still going: a role's enter form there
 *  (the walk to its place and the sit), or an activity's join. */
export const arrivingNow = (rows) => (id) => goingNow().some((r) => String(r.target ?? '').split(' ')[0] === id && r.verbs.some((v) => {
  const form = String(v).split(':').at(-1), row = rows.get(id), kind = row && heldKinds()[row.entry ?? row.kind];
  return v === 'activity:join' || rolesOf(kind).some((x) => x.enter === form);
}));

/** soulsimulation#9215: how far this Soul's body is from thing `id` along the ground, m, as the copy has both. */
export const metresNow = (rows) => {
  let o = null;
  return (id) => {
    o ??= joinOptions(rows);
    const from = o.me ? o.at(o.me)?.pos : null, p = from ? o.at(id)?.pos : null;
    return p ? Math.hypot(p[0] - from[0], p[2] - from[2]) / 1e6 : undefined;
  };
};

/** #8450: the roles with a free place at a calendar item's place (`openPlaces`), for the join `whatson` names. */
export const rolesNow = (rows) => { const o = joinOptions(rows); return (id) => freeRoles(openPlaces(rows, rows.get(id), o)); };

/**
 * #5375 (T5 of #5269): `join <activity> [place]`'s steps, each sent once and waited for by the command
 * (`../together/join.mjs` `joinSteps`): `plan` reads the copy for the place and where to walk; `take` sends
 * `activity:join` at that place (a plain name is the kind's role of that name); `start` sends `activity:start` when
 * this Soul's join filled the kind's last required place and it has not started, as an offer's accept starts it;
 * `part` says whether a role's part holds on its thing now (souls#6477). A `leave` is planned here too: the plan names
 * the request of the row's own leave (a crew's `carry`, a conversation's `converse`, else `together`'s), which the
 * command sends as that command would; no new world call.
 */
export async function joinActivity(req) {
  const age = await ageAfter();
  // soulsimulation#9254: the parts an act of this Soul's own has ended, each told once (`partsTold`)
  if (req.step === 'ended') { const parts = daemon.partsTold(); return closing({ ok: true, ...(parts.length ? { parts } : {}) }, null, { age }); }
  const rows = rowsOf(copy), options = joinOptions(rows), { kinds, served, mine, me, at, entryOf } = options;
  const row = rows.get(req.activity);
  const refused = (code, detail) => closing({ ok: false, code, detail }, null, { age });
  // soulsimulation#12147: which open activity or thing with roles these words mean, its own too (the plan then says it is in it)
  if (req.step === 'named') {
    const from = metresNow(rows), all = from ? openOf(rows, { served, kinds, mine: [], from, entryOf, at, poses: posesOf(copy), within: Infinity }) : [], titled = titledRows(rows, kinds);
    const a = joinNamed(req.activity, req.place === 'down' ? withTakeDowns(all, rows, { kinds, entryOf, metres: from ?? (() => undefined) }) : all, { nameOf: (id) => nameIn(rows, id), namesOf: (id) => [rows.get(id)?.name, titled.get(id)?.name], place: req.place,
      refuses: (id, place) => { const p = joinPlan(rows, { activity: id, ...(place !== undefined ? { place } : {}) }, options); return p.code ? p : null; } });
    // nothing open is called so, and things that take somebody are ("join the band": the stands of a bandstand, each played alone): their acts
    if (a.code === 'join-unknown') {
      const takes = (r) => Object.entries(entryOf(rows.get(r.id))?.forms ?? {}).find(([, f]) => f?.who === 'anyone' && Array.isArray(f.effects) && f.effects.some((x) => x?.change === 'link'))?.[0];
      const some = (findOne(req.activity, null).found ?? []).flatMap((r) => { const act = takes(r); return act ? [{ r, act }] : []; }).sort((x, y) => (x.r.metres ?? Infinity) - (y.r.metres ?? Infinity)).slice(0, 3);
      if (some.length) Object.assign(a, { detail: `${a.detail}. By that name there is something to do by yourself: ${some.map(({ r, act }) => `${nameSaid(r.name)}${r.metres === undefined ? '' : `, ${metresText(r.metres, r.dir)}`}: \`act ${act}:${r.id}\``).join('; ')}`, choices: some.map(({ r, act }) => `act ${act}:${r.id}`) });
    }
    return closing({ ok: !a.code, ...a }, null, { age });
  }
  if (req.step === 'plan' || req.step === undefined) {
    // soulsimulation/soulsimulation#9143: a world that refused a line for a role once is not asked again, nor advised
    const plan = joinPlan(rows, lines.none ? { ...req, noLine: true } : req, options);
    // #8392: and every place there, as the copy holds them: before this join, or (`member`) once it has ended (#8747)
    const places = plan.code ? null : openPlaces(rows, rows.get(plan.thing), options);
    return plan.code ? refused(plan.code, plan.detail) : closing({ ok: true, ...plan, ...(places ? { places } : {}) }, null, { age });
  }
  // souls#6477: whether a role's part holds now: the thing's field, as the copy holds it, is the value its role names
  if (req.step === 'part') {
    const now = row ? stateOf(copy, kinds, ME).nodes[req.activity]?.fields?.[req.field] : undefined;
    return closing({ ok: true, holds: fieldIs(now, req.is), ...(now !== undefined ? { now } : {}) }, null, { age });
  }
  // souls#7921: whether it is this Soul's role's turn at a thing now, and whose turn it is (`turnAnswer`)
  if (req.step === 'turn') {
    if (!row) return closing({ ok: true, mine: false, now: [] }, null, { age });
    const later = startsLater(copy, kinds, { rows, me: ME, clock: clockOf(copy) });
    return closing({ ok: true, ...turnAnswer(row, entryOf(row), req.role, mine, { later: (id) => later.has(id), printed: (form) => printedAct(req.activity, entryOf(row), form) }) }, null, { age });
  }
  // #8373: the moves open to this Soul at a thing where it holds a role now (`movesNow`), its calendar item considered
  if (req.step === 'moves') {
    const later = startsLater(copy, kinds, { rows, me: ME, clock: clockOf(copy) });
    const moves = row ? movesNow(row, entryOf(row), mine, { later: (id) => later.has(id) }).map((m) => m.form) : [];
    return closing({ ok: true, moves, ...(moves.length ? { command: printedAct(req.activity, entryOf(row), moves[0]) } : {}), ...(row && req.role && hasMoves(entryOf(row), req.role) ? { waits: true } : {}) }, null, { age });
  }
  // soulsimulation/soulsimulation#9233: where this Soul's body is, x and z in metres (how far a join walked first)
  if (req.step === 'at') { const pos = at(me)?.pos; return closing({ ok: true, ...(pos ? { at_m: [pos[0] / 1e6, pos[2] / 1e6] } : {}) }, null, { age }); }
  // souls#7916: the gathering nearest this Soul within ARRIVE_M (a walk's answer names its next step from it), or null
  if (req.step === 'here') return closing({ ok: true, near: nearbyGathering(rows, kinds, posesOf(copy), mine) }, null, { age });
  // soulsimulation#8451: whether this Soul's body still stands or sits in a place of the thing (a slot of it that admits
  // bodies), as the copy brought current holds it: a leave the world ended `done` with the body kept in its place
  if (req.step === 'in') {
    const body = [...rows.values()].find((r) => r.soul === ME);
    const slots = Object.values(kinds[row?.entry ?? row?.kind]?.slots ?? {});
    return closing({ ok: true, in: Boolean(row && body?.parent === row.id && slots.some((x) => x?.admits === 'body')) }, null, { age });
  }
  // soulsimulation/soulsimulation#9143: stand in line for a full role of a thing: the world's `souls:queue` on it, with
  // the role's own join as the act at the head, its link and how many it takes (`../together/line.mjs`). Answered with
  // this Soul's place in the line once the world has said it (within LINE_PLACE_MS), or with the world's refusal.
  if (req.step === 'line') {
    const role = row && !row.members ? rolesOf(entryOf(row)).find((r) => r.role === req.role) : null;
    if (!role) return refused('role-unknown', `no role ${String(req.role).slice(0, 40)} at ${req.activity}: \`look ${req.activity}\``);
    const clock = clockOf(copy), i = lineIntent({ thing: row.id, kind: String(row.kind).split('@')[0], enter: role.enter, role: role.role, most: role.most, nowUs: clock ? worldNow(clock) : NaN });
    if (i.code) return refused(i.code, i.detail);
    const basis = daemon.shownVersion ?? state.cursor;
    lines.places.delete(row.id); lines.roles.set(row.id, role.role);
    const { sequence } = sendIntent([i.verb], { target: i.target, params: i.params, basis, expiry: i.expiry });
    lines.sequences.set(row.id, sequence);
    lines.keep();
    for (const until = Date.now() + LINE_PLACE_MS; Date.now() < until && !lines.places.has(row.id);) {
      const a = lines.answerOf(sequence);
      if (a?.answer === 'refused') {
        lines.roles.delete(row.id); lines.sequences.delete(row.id);
        lines.keep();
        // a world from before lines for a role: remembered while this client runs, so the flag is not advised again
        if (a.reason === NO_LINE) { lines.none = true; return refused('no-line-here', `this world keeps no line for a place: \`wait\`, then \`join ${row.id} ${role.role}\` when it frees`); }
        return refused(a.reason ?? 'refused', a.detail ?? 'the world refused the line');
      }
      await new Promise((ok) => setTimeout(ok, 50));
    }
    return closing({ ok: true, sequence, ...(lines.places.has(row.id) ? { place: lines.places.get(row.id) } : {}), basis: sequenceOf(basis) }, null, { now: true });
  }
  // soulsimulation/soulsimulation#10042: the build an assembly's entry names, opened on it (`buildOf`), or, asked `down`, its take-down
  const builds = req.step === 'open' ? (req.down === true ? takeDownOf : buildOf)(row, options) : null;
  if (builds) {
    const basis = daemon.shownVersion ?? state.cursor;
    const { sequence } = sendIntent(['activity:propose'], { target: row.id, params: { 1: crewPin([builds, kinds[builds]], served) }, basis });
    return closing({ ok: true, sequence, basis: sequenceOf(basis) }, null, { now: true });
  }
  if (!row?.members) return refused('activity-missing', `no activity ${req.activity} in the copy: \`look\` lists the open ones near (to_join)`);
  const roles = servedOf(served, row.kind)?.roles?.map((r) => r.role) ?? [];
  const basis = daemon.shownVersion ?? state.cursor;
  if (req.step === 'take') {
    const role = String(req.role ?? '').includes(':') ? req.role : roles.find((r) => r.replace(/^[^:]*:/, '') === req.role);
    if (!role) return refused('role-unknown', `no place ${String(req.role).slice(0, 40)}: its places are ${roles.map((r) => r.replace(/^[^:]*:/, '')).join(', ')}`);
    const { sequence } = sendIntent(['activity:join'], { target: req.activity, params: { 1: role }, basis });
    return closing({ ok: true, sequence, basis: sequenceOf(basis) }, null, { now: true });
  }
  if (req.step === 'start') {
    const entryKind = String(row.kind).split('@')[0].replace(/_activity$/, '');
    if (!fillsLast(row, requiredRoles(kinds[entryKind], entryKind.split(':')[0]))) return closing({ ok: true, start: false, started: Boolean(row.started) }, null, { age });
    const { sequence } = sendIntent(['activity:start'], { target: req.activity, basis });
    return closing({ ok: true, sequence, basis: sequenceOf(basis) }, null, { now: true });
  }
  return refused('join-usage', 'join <activity id> [<place> | any]');
}

/** souls#7183: `follow <name or body id> [--gap <m>]`: the world's standing `souls:follow` on that Soul's body, for an
 *  hour of world time at most; `stop`, or any act of this Soul's own that takes its legs, ends it. */
export async function followSoul(req) {
  await ageAfter();
  const to = soulNamed(req.to, 'follow-names-a-soul', FOLLOW_USAGE);
  if (to.code) return { ok: false, code: to.code, detail: to.detail, ...ageNow() };
  const clock = clockOf(copy), i = followIntent({ to: to.id, gap: req.gap, nowUs: clock ? worldNow(clock) : NaN });
  if (i.code) return { ok: false, code: i.code, detail: i.detail, ...ageNow() };
  const basis = daemon.shownVersion ?? state.cursor;
  const { sequence, sent } = sendIntent([i.verb], { target: i.target, params: i.params, basis, expiry: i.expiry });
  return closing({ ok: true, sequence, sent, following: to.name, gap_m: i.params[1] / 1e6, basis: sequenceOf(basis),
    note: 'the world keeps you this gap behind them, catching up when you fall behind, until you `stop`, act, or an hour passes; if the world ends it, your listener wakes you with why' }, null, { now: true });
}
