// A creator's edits (G7, #2796; part of the resident daemon, daemon.mjs, moved here by #6098): one edit and its
// answer, a bulk edit's upload, and the world batches (furnish, move, select, clone, shapes) as plans of edits.

import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { F_TILES, isGround, ownFields, posesOf, publicNames as toldNames, rowsOf, sequenceOf, shapesOf } from '../brief/copy.mjs';
import { courseSpot } from '../check/aboard.mjs';
import { definedIn, kindsIn } from '../check/state.mjs';
import { commandPath } from '../cli/command-names.mjs';
import { clockOf, worldNow } from '../clock/clock.mjs';
import { weatherOf, weatherText } from '../clock/weather.mjs';
import { calendarOf } from '../schedule/world.mjs';
import { fetchFresh } from '../home/fetch.mjs';
import { kindsDir } from '../home/kinds-dir.mjs';
import { worldOf, worldOps } from '../creator/world.mjs';
import { F as F_SHAPE, shapeOps } from '../creator/shapes.mjs';
import { areaColourOps, areaCoverOps, keptCovers } from '../creator/area-cover.mjs';
import { F_MOOD, givesGround, newerOf, olderSaid } from '../creator/mood.mjs';
import { PLACE_VERBS, placeOps, withRiders } from '../creator/places.mjs';
import { PART_VERBS, partOps } from '../creator/parts.mjs';
import { ownNames } from '../creator/own-names.mjs';
import { checkFile, exportOf, importOf, keptSaid, OPS_MOST, viewOf, standsUnboxed, thingSaid, things, weatherRuleOf, awaySaid, cameSaid, stoppedSaid } from '../creator/genesis.mjs';
import { modelsSent, modelsTaken } from '../creator/uploads.mjs';
import { knownHere, knownKinds, textOf } from '../creator/known-kinds.mjs';
import { editKey, noteOfSet, setOf, setsIn, turnedSaid, withSet } from '../creator/as-one.mjs';
import { editOf, foundIn, highest, recordOf, rowsAsked, setsAsked, undone as importUndone } from '../creator/import-record.mjs';
import { asSent, bareHouses, bareSaid, checkedFurnish, furnishOps, putSaid } from '../creator/furnish.mjs';
import { FURNISH_ALL_MS, furnishAfter } from '../creator/furnish-after.mjs';
import { noWayIn, SHUT_NAMED, waysIn } from '../creator/way-in.mjs';
import { givenSaid, ownersActs } from '../creator/given.mjs';
import { arrangeOps } from '../creator/arrange.mjs';
import { litterCommand, movedOf, varyOps } from '../creator/vary.mjs';
import { ARRANGE_ACTS, ARRANGE_FLAG, calledOf, changeOf, cloneFile, countRefusal, groundedOps, moveByOps, nodeOfOp, recolorOps, removeOps, replaceOps, roomsSaid, SELECT_ACTS, SELECT_MOST, idsOf, markOf, selectIn, selectOf, selectRefusal, setOps, NO_THING, soulsOf, spotsOf, underOf, VARY_ACTS, VARY_LATER } from '../creator/things.mjs';
import { entryFor, stateOps } from '../creator/state.mjs';
import { besideAlready, eachSpots, guardOf, MANY_MOST, placesOf, regionOf, scatterSpots, spotBlocking, standingIn, WHY } from '../creator/many-places.mjs';
import { blocking, copySpace, GATHER_M, kindFacts, planAt } from '../creator/space.mjs';
import { offFloor } from '../creator/off-floor.mjs';
import { offTop } from '../creator/off-top.mjs';
import { goneOf, leftOf, noteIn, noteOf, staysIn, wentIn } from '../creator/receipt-note.mjs';
import { nearestVehicle } from '../creator/nearest-vehicle.mjs';
import { notThereSaid, READ, standsIn, sunkSaid, withParents, turnInto } from '../creator/stands-in.mjs';
import { singles } from '../creator/lines.mjs';
import { pathsLeft, pathsTo } from '../creator/left-paths.mjs';
import { halfIn, shutIn } from '../creator/shut-in.mjs';
import { DOOR_SHUT, freeIn, heldUp, INSIDE_MM, inTurn, OFF_WAY_MM, offSpot, ON_WAY, OUTSIDE_MM, OWN, RAISED_MM, solidsOf, spotsRound, stepAside, TAKEN } from '../creator/free-place.mjs';
import { checkedInParts, mostOf, partsOf as editsOf, sendParts, splits, standsOfAll, tooMany, withoutThoseAlong } from '../creator/many-edits.mjs';
import { clearOutside, crosses, plansOf, WHERE_REFUSED, withClearGround } from '../creator/crosses.mjs';
import { throughWall } from '../creator/through-wall.mjs';
import { cannotSaid, intoFix, keptOpen, kitPuts, meantThrough, putInto, saysThrough, THROUGH_FIX, throughOf } from '../creator/through.mjs';
import { keepsOpen } from './next-step.mjs';
import { boxesOf, underGround } from '../creator/under-ground.mjs';
import { reading } from '../creator/unread.mjs';
import { inAir } from '../creator/in-air.mjs';
import { inWater } from '../creator/in-water.mjs';
import { isLaid, walkedIn } from '../creator/walked-deck.mjs';
import { wordless, WORDS_UNASKED } from '../creator/wordless.mjs';
import { lowFloors, lowSaid, offLowFloors, walkedLift } from '../creator/low-floor.mjs';
import { floorEdits, floorEditsSaid, movesFloor, READ as READ_ON } from '../creator/low-floor-moves.mjs';
import { leftOpen } from '../creator/left-open.mjs';
import { neverNote, waitsNote } from '../creator/never.mjs';
import { toldTry } from '../creator/try.mjs';
import { actsOf, intentArgs } from './intents.mjs';
import { answerParts, readableDetail } from './refusal.mjs';
import { answerParted } from './next-step.mjs';
import { SENT_MS, TRACE_MOST } from '../creator/trace.mjs';
import { checkRows, todoRows } from '../creator/names.mjs';
import { chainOf, upOf } from '../find/find.mjs';
import { insideOf } from '../brief/inside.mjs';
import { metresFrom, placeOf, spotOf } from './reads.mjs';
import { forASoul, Held, IN_THE_WAY, isAnew, namedIn, whoSaid, withinOf } from '../creator/held.mjs';
import { whoRows } from '../creator/search.mjs';
import { worldPins } from '../creator/taken.mjs';
import { F_SCALE, paintedOps, painting, partsOf } from '../creator/painted.mjs';
import { F_TINT, wholeRows } from '../creator/recolor.mjs';
import { definedInList, kindChoices, matching, wordsOf } from '../creator/kind-choices.mjs';
import { libraryOf } from '../creator/catalog.mjs';
import { walksServed } from '../pair/pair.mjs';
import { byPiece, definitionsMade, isFull, isPiece, lineageOf, newestOf, recordOf as kindNamed, revisionOf, shortOf, thingOf, withNewest } from '../creator/revisions.mjs';
import { isOperator } from '../account/operator-id.mjs';
import { entriesOf, keptWords, toldEdit, turnedBy } from '../history/kept.mjs';
import { calledOf as writtenOf, cleanName, nameSaid, saidWords } from '../soul/clean.mjs';
import { engineLacks } from './engine-lacks.mjs';

// The daemon's own names this file uses (daemon.mjs gives them once, before its first command): its constants and
// functions as they are, and through `daemon` the values it changes (copyVersion, signedIn).
let ageAfter, heldAge, itsOwn, answer, closing, copy, creatorTrace, editsWaiting, heldKinds, home, INTENT_MOST, kindsCome, note, queued, save, scope, seat, send,
  sendBulk, state, unhex, wire, daemon;
export function bind(d) {
  ({ ageAfter, heldAge = () => null, itsOwn = () => {}, answer, closing, copy, creatorTrace, editsWaiting, heldKinds, home, INTENT_MOST, kindsCome = async () => {}, note, queued, save, scope, seat,
    send, sendBulk, state, unhex, wire, daemon } = d);
  held = null; exportedAt = new Map(); own.clear();
}

// --- souls#6470: edits held until the Souls in the way have moved (`--when-clear`, `held`; creator/held.mjs) --------
let held = null;
/** The creator's held edits, made at the first use; what a stop left held is said once by `status`. */
function heldEdits() {
  return held ??= new Held({
    rows: () => rowsOf(copy),
    version: () => daemon.copyVersion,
    ready: () => Boolean(daemon.signedIn && daemon.copyVersion),
    entries: () => kindsIn(kindsDir(home, seat.world)),
    // The client's own check on the copy, as `check` runs it; then the ordinary edit path, brought current first.
    check: async (req) => { const w = await batchFor(req); return w.ok === false ? w : checkOn(w.ops, req.claim); },
    send: (req) => editOnce(req),
    note: (e) => note?.(e),
    keep: (k) => { state.held = k; save(); },
    kept: state.held,
  });
}
/** `status`'s lines for a creator: its held edits, how many, and once, those a stop dropped (only a creator holds edits);
 *  and what the world left open at its start (soulsimulation/soulsimulation#11141). */
export const heldStatus = () => (seat?.grant?.actor === 'creator' ? { ...heldEdits().status(), ...leftOpen(rowsOf(copy)) } : {});

/** What asks only how it is now (`weather` alone), or finds it done already, as an answer: nothing is sent. */
const asNow = ({ now: _, says, ops: _none, ...more }) => ({ ok: true, sent: false, ...more, says });
/** `place|move|remove|batch|land|expand|furnish|select|define ... --when-clear [--within m]`: sent now when no Soul is in the way, else held. */
async function holdEdit(req) {
  if (seat.grant.actor !== 'creator') return { ok: false, code: 'edit.not-the-creator', detail: 'this home holds a Soul\'s token, not a creator\'s' };
  const { whenClear, ...edit } = req, was = edit.read === undefined ? null : versionOf(edit.read);
  if (was !== null) edit.of_version = was; // it may wait for an hour: by the version itself
  const within = withinOf(whenClear?.within);
  if (within === null) return { ok: false, code: 'held.within', sent: false, detail: '--within is whole minutes, 1 to 60' };
  if (isAnew(edit)) {
    // soulsimulation/soulsimulation#11633: worked out from the world each time it is sent, so its refusal says who is in the way
    const a = await editOnce(edit);
    return !forASoul(rowsOf(copy), a) ? a : heldSaid(await chosenNow(edit), null, namedIn(rowsOf(copy), a.detail), within, a.code);
  }
  const age = await ageAfter();
  if (!daemon.copyVersion) return closing({ ok: false, code: 'edit.no-copy', sent: false, detail: 'no copy of the world yet' }, null, { age });
  const w = await batchFor(edit);
  if (w.ok === false) return closing({ ...w, sent: false, local: true }, null, { age });
  if (w.now) return closing(asNow(w), null, { age });
  if (w.list) return closing({ ok: false, code: 'held.no-edit', sent: false, detail: 'select alone changes nothing, so there is nothing to hold' }, null, { age });
  const v = checkOn(w.ops, edit.claim);
  if (!v.ok) return closing({ ...v, sent: false, local: true }, null, { age });
  const h = heldEdits(), { box, souls } = h.inTheWay(w.ops);
  let refused = null;
  if (!souls.length) {
    // No Soul in the way on the copy: sent now, as without the flag; a refusal that one is (the copy a moment behind
    // the world, or a Soul cut off from outside the box) holds it all the same.
    const a = await editOnce(edit);
    if (!forASoul(rowsOf(copy), a)) return a;
    refused = a.code;
  }
  // What a selection takes away is what it found now: a house built while it waits is none of it. It waits as `remove` of those
  // things does, so what is on them, or goes with them, is worked out when it is sent.
  const { world: chosen, ...rest } = edit;
  return heldSaid(w.takes ? { ...rest, ops: w.takes, taking: { owned: chosen.owned === true, waits: true } } : edit, box, souls, within, refused);
}
/** A selection that waits changes what it found now, by id: a chair set down while it waits is none of it. */
async function chosenNow(edit) {
  if (edit.world?.verb !== 'select') return edit;
  const { chose } = await batchFor(edit), { kind: _k, name: _n, in: _i, area: _a, near: _r, radius: _m, not: _t, ...does } = edit.world;
  return chose?.length ? { ...edit, world: { ...does, ids: chose.join(',') } } : edit;
}
/** Holds an edit, and the answer that says so. */
function heldSaid(edit, box, souls, within, refused) {
  const h = heldEdits(), kept = h.hold(edit, box, souls, within, refused);
  const { n: _, ...shown } = h.shown(kept);
  return closing({ ok: true, sent: false, held: kept.n, ...shown, within, ...(refused ? { refused } : {}),
    say: `held: sent when ${whoSaid(souls)} ${souls.length > 1 ? 'have' : 'has'} moved, within ${within} min; \`held\` lists it, \`held cancel ${kept.n}\` drops it, \`listen --follow\` prints a line when it goes` }, null, { now: true });
}

// --- G7 (#2796): a creator's edits -------------------------------------------------------------------------------
export const EDIT_WITHIN = 10_000; // an edit's answer is awaited this long; past it, it stays unanswered in `status`
const EDIT_BULK_WITHIN = 120_000; // a bulk edit's (#3695)
/** The world's kinds text, which the creator's pairing or setup keeps in the home; empty when there is none. */
const kindsText = () => { try { return readFileSync(join(home, 'kinds', `${seat.world}.kinds`), 'utf8'); } catch { return ''; } };
/** The pinned kinds by full name, with what each admits: the world's header's (`boot`; {} without a kinds text) and
 *  the creator's own (`own`). */
const pins = () => {
  const t = kindsText();
  // souls#7412: a kind the world took at its own revision is the world's pin alone, so a plain name means it
  const boot = t.trim() ? worldPins(JSON.parse(wire.editKinds(t)), t) : {};
  // #3697: and the creator's own kinds, each a `souls:kind` node of the copy.
  let own = {};
  try { if (copy) own = JSON.parse(wire.definedKinds(copy)); } catch { /* no copy yet */ }
  // soulsimulation/soulsimulation#11113: and those its release knows which were asked for: the world's, by their names alone
  if (copy && knownHeld().size) Object.assign(boot, knownHere(knownHeld(), definedNames().filter((full) => !own[full] && !boot[full])));
  return { boot, own };
};
let knownRead = { text: null, kinds: new Map() };
/** The kinds this world knows and does not have (`creator/known-kinds.mjs`). */
const knownHeld = () => { const text = kindsText(); if (knownRead.text !== text) knownRead = { text, kinds: knownKinds(text) }; return knownRead.kinds; };
/** The full names of the kinds defined in the world, by whomever. */
const definedNames = () => { const kind = String(wire.definitionKind()).split('@')[0]; return [...rowsOf(copy).values()].filter((r) => r.kind === kind).flatMap((r) => (r.text ?? []).filter((t) => String(t).includes('@1220'))); };
const pinned = () => { const { boot, own } = pins(); return { ...boot, ...own }; };
/** soulsimulation/soulsimulation#9461: what tells the revisions of a creator's own kind apart and in order
 *  (creator/revisions.mjs): the header's kinds, the creator's, where each of those was defined, the world's lineage. */
function revisionFacts(p = pins()) {
  const own = new Set(Object.keys(p.own)), lineage = lineageOf(daemon.copyVersion);
  return { own, boot: Object.keys(p.boot), made: definitionsMade(rowsOf(copy).values(), own, lineage), lineage };
}
/** The kinds held here with the newest revision of a creator's own under its plain name, as `place` takes that name. */
const kindsNewest = () => withNewest(heldKinds(), revisionFacts);
/** #3697: a `define` operation as the world reads it: a `souls:kind` node at the root holding the record's bytes. */
function definition(o) {
  const text = typeof o.entry === 'string' ? o.entry : JSON.stringify(o.entry ?? null);
  const root = [...rowsOf(copy).values()].find((r) => r.parent === null)?.id;
  if (!root) throw Object.assign(new Error('no copy of the world yet'), { code: 'edit.no-copy' });
  return { op: 'place', name: o.name ?? 1, kind: wire.definitionKind(), in: root, at: [0, 0, 0], fields: { 2: { hex: Buffer.from(text, 'utf8').toString('hex') } } };
}
/** soulsimulation/soulsimulation#11169: a record refused for its `vehicle` section is told the library's one nearest in size, or ''. */
function vehicleHere(text, detail) {
  if (!/vehicle/.test(detail ?? '')) return '';
  const kind = nearestVehicle(JSON.parse(text), Object.values(heldKinds()));
  return kind ? `. The nearest to yours in size is ${kind}` : '';
}
/** The full name the world keeps a define's record under (replica `defineName`); refused `kind.<name>` as it would be. */
function definedKind(o) {
  const text = typeof o.entry === 'string' ? o.entry : JSON.stringify(o.entry ?? null);
  const d = JSON.parse(wire.defineName(text));
  if (!d.ok) throw Object.assign(new Error(`${d.detail ?? d.code}${vehicleHere(text, d.detail)}`), { code: d.code });
  return d.kind;
}
/** #8367, #10092: the kinds to choose from for one the world does not pin, `{choices, ambiguous, try}`; `try` the `god find` that gives them, unless they are revisions of its name. */
function choicesFor(names, asked) {
  const { choices, ambiguous } = kindChoices(names, asked, () => libraryOf(home, seat.world)), words = wordsOf(asked);
  return { choices, ambiguous, ...(choices.some((c) => c.includes('@')) || !words ? {} : { try: `god find ${words}` }) };
}
/** A kind's full name from what a creator writes: the full name, `namespace:name`, or the bare name. */
function fullKind(kinds, k, meant) {
  const s = String(k ?? '');
  if (s.includes('@') && !isPiece(s)) return s; // a full name is the world's to judge
  const names = Object.keys(kinds);
  if (isPiece(s)) {
    // soulsimulation/soulsimulation#9461: a name with a piece of its hash, as `describe` writes a revision
    const fits = byPiece(names, s);
    if (fits.length === 1) return fits[0];
    if (fits.length > 1) throw Object.assign(new Error(`${s}: that piece of a hash fits ${fits.length} pinned revisions (${fits.map((n) => shortOf(n, names)).join(', ')}); write more of it`), { code: 'edit.kind-unknown', choices: fits.slice(0, 8) });
    const { ambiguous: _, ...c } = choicesFor(names, s);
    throw Object.assign(new Error(`${s}: no pinned revision of that name has a hash beginning so`), { code: 'edit.kind-unknown', ...c });
  }
  const hit = matching(names, s);
  if (hit.length === 1) return hit[0];
  // soulsimulation/soulsimulation#9461: the plain name of a creator's own kind means the newest revision this world pinned
  // `meant` takes which one that was (`name` → the revision, short), for the answer to say
  if (hit.length > 1) { const newest = newestOf(hit, revisionFacts()); if (newest) { meant?.set(newest.split('@')[0], shortOf(newest, names)); return newest; } }
  const thing = hit.length > 1 ? thingOf(hit, kinds) : null;
  if (thing) return thing;
  const { ambiguous, ...c } = choicesFor(names, s);
  throw Object.assign(new Error(`${s}: ${ambiguous ? `ambiguous, ${hit.length} pinned revisions` : 'no kind of that name here'}`), { code: 'edit.kind-unknown', ...c });
}
/** #8367: a refusal of an unknown kind (the copy's check's or the world's) with the kinds to choose from for the first
 *  kind of `ops` the world does not pin, when it has none. */
function withChoices(v, ops) {
  if (v?.ok !== false || v.code !== 'edit.kind-unknown' || v.choices || !Array.isArray(ops)) return v;
  const names = Object.keys(pinned()), asked = ops.map((o) => o?.kind).find((k) => typeof k === 'string' && !names.includes(k));
  if (asked === undefined || !names.length) return v;
  const { ambiguous: _, ...c } = choicesFor(names, asked);
  return { ...v, ...c };
}
/** What stands here of a kind just defined, but as it was before (a thing keeps the revision it was placed with): for each of `defines`
 *  that has some, how many, and the command that makes them the new one. What the same edit (`ops`) takes away is none of them: the copy has it still. */
function olderOf(defines, ops) {
  const out = [], gone = new Set((ops ?? []).filter((o) => o?.op === 'remove').map((o) => String(o.node)));
  for (const full of defines ?? []) {
    const kind = String(full).split('@')[0], things = [...rowsOf(copy).values()].filter((r) => !gone.has(r.id) && isFull(r.entry) && r.entry !== full && r.entry.split('@')[0] === kind).length;
    if (things) out.push({ kind, things, say: `${things} here ${things === 1 ? 'keeps its' : 'keep their'} earlier revision; to make ${things === 1 ? 'it' : 'them'} this one: \`god select --kind ${kind} --replace ${kind} --keep-title\`${things > SELECT_MOST ? `, at most ${SELECT_MOST} at once (--in, --area)` : ''}` });
  }
  return out.length ? { older: out.slice(0, 8) } : {};
}
/** The client's own check of `ops` on the copy (A4), a refusal of an unknown kind with its choices. `kept.batch` takes the
 *  batch it read, for a caller that needs it too: making it again doubled a check of 256 places on Eden (180 ms). */
const checkOn = (ops, claim, kept = {}) => { const meant = new Map(), v = withChoices(JSON.parse(wire.editCheck(copy, kept.batch = batchOf(ops, claim, meant), kindsText())), ops); return v.ok && meant.size ? { ...v, revisions: Object.fromEntries(meant) } : v; };
/** How large a thing is, times its kind's own size, when it is not that (field 23). */
const sizeSaid = (row) => { const v = Number(row.fields?.get(F_SCALE) ?? 0) / 1e6; return v && v !== 1 ? { size: v } : {}; };
/** #3700: a node's owner and access marks (replica `who_may::F_OWNER` 143, `F_ACCESS` 144), when it carries either. */
function marksOf(row) {
  const pairs = ownFields(row);
  const get = (n) => pairs.find(([k]) => Number(k) === n)?.[1];
  const owner = get(143), access = get(144);
  if (owner === undefined && access === undefined) return {};
  const who = Array.isArray(owner) ? `${owner[0]}-${owner[1]}` : owner === 0 ? 'none' : owner;
  return { marks: { ...(owner !== undefined ? { owner: who } : {}), ...(access !== undefined ? { access: Number(access) } : {}) } };
}

/** K3 (0.133): the uploaded models the batch's definitions name (`looks.model: "upload:<hash>"`), or a refusal when
 *  one is written wrong. A model is the hash `upload` answered: `1220` and the SHA-256 in hex. */
const UPLOAD_MODEL = /^upload:(1220[0-9a-f]{64})$/;
function modelsOf(ops) {
  const hashes = [];
  for (const o of ops ?? []) {
    if (o?.op !== 'define') continue;
    let r;
    try { r = typeof o.entry === 'string' ? JSON.parse(o.entry) : o.entry; } catch { continue; } // the copy's check names it
    const m = r?.looks?.model;
    if (typeof m !== 'string' || !m.startsWith('upload:')) continue;
    const hit = UPLOAD_MODEL.exec(m);
    if (!hit) return { code: 'kind.model', detail: `looks.model ${JSON.stringify(m).slice(0, 80)}: upload:1220 and 64 hex` };
    hashes.push(hit[1]);
  }
  return { hashes };
}
/** Where the world serves an upload, by its hash. */
function uploadUrl(hash) {
  const u = new URL(seat.gateway);
  u.protocol = u.protocol === 'wss:' ? 'https:' : u.protocol === 'ws:' ? 'http:' : u.protocol;
  u.pathname = `${u.pathname.replace(/\/v2\/ws$/, '')}/v2/uploads/${hash}`;
  u.search = ''; u.hash = '';
  return u;
}
/** An upload's bytes, as the world serves them (soulsimulation/soulsimulation#10891). */
async function uploadBytes(hash) {
  const r = await fetchFresh(uploadUrl(hash), { signal: AbortSignal.timeout(30_000) });
  if (r.status !== 200) throw new Error(`${r.status}`);
  return r.arrayBuffer();
}
/** Whether the gateway serves the upload (an allowed one; a held or unknown one is not served), or the refusal. */
async function modelAllowed(hash) {
  try {
    const r = await fetchFresh(uploadUrl(hash), { method: 'HEAD', signal: AbortSignal.timeout(10_000) });
    return r.status === 200 ? null : { code: 'kind.model-unknown', detail: `${hash} is not an allowed upload of this world` };
  } catch {
    return { code: 'upload.unreachable', detail: 'the gateway did not answer' };
  }
}

const KEPT_WITHIN = 3_000, KEPT_PAGES = 16;
/** soulsimulation/soulsimulation#8862: one page of the edits the world still keeps for undo (64 at most), the newest
 *  (`before` undefined), or those before the edit of that `first`, which may be 0 (soulsimulation/soulsimulation#8936:
 *  the newest is asked as `{8: []}`, those before an edit as `{8: [first]}`); null when nobody can say: a Soul's home, a
 *  kit or a world that cannot ask or answer it, or no connection now. A question: nothing is written, and no edit is
 *  counted. A library built before #8936 (its `before` a plain integer, no kit shipped one) cannot ask it this way. */
const keptPage = async (before) => (await askKept(before)).kept ?? null;
/** The same as `{ kept }`; `{ never: true }` when this kit or this world has no such question, `{ why }` when it was
 *  refused, `{}` when nobody answered it now. */
async function askKept(before) {
  if (seat?.grant?.actor !== 'creator') return {};
  if (typeof wire?.wireEditsKept !== 'function') return { never: true };
  if (!daemon.copyVersion || !daemon.signedIn) return {};
  const sequence = Math.max(state.sequence + 1, Date.now() * 1000);
  let bytes;
  try { bytes = wire.wireEditsKept(scope, seat.grant.counter, BigInt(sequence), unhex(daemon.copyVersion), before === undefined ? undefined : BigInt(before)); } catch { return {}; }
  state.sequence = sequence;
  save();
  const got = new Promise((ok) => {
    const end = (a) => { clearTimeout(t); editsWaiting.delete(sequence); ok(a); };
    const t = setTimeout(() => end(null), KEPT_WITHIN);
    editsWaiting.set(sequence, Object.assign(end, { kept: true })); // a world before the question refuses it unread
  });
  send(bytes, sequence, 1);
  const a = await got;
  return a?.kept ? { kept: a.kept } : a?.kept === null ? { never: true } : a?.reason ? { why: a.reason } : {}; // null: refused unread by a world before the question
}
const TRY_WITHIN = 25_000;
/** Puts on the answer `out` what nobody can ever do of the kinds that `ops` define; its other warning is kept (soulsimulation/soulsimulation#11555). */
function saysNever(out, ops) {
  const never = neverNote(ops, wire);
  if (never.never) Object.assign(out, never, { warning: [out.warning, never.warning].filter(Boolean).join('. ') });
}
/** soulsimulation/soulsimulation#11555: acts tried by a stand-in in a throwaway copy, one after another; a question: nothing is
 *  written. The words are read as a Soul's are, on this creator's copy, so a thing goes by its id or its name. */
async function tryActs(req) {
  if (seat.grant.actor !== 'creator') return { ok: false, code: 'edit.not-the-creator', detail: 'a Soul does its acts: only the world\'s creator has them tried in a copy' };
  if (typeof wire?.wireTry !== 'function') return { ok: false, code: 'try.unavailable', detail: 'this client\'s kit cannot ask for a try: upgrade it' };
  const age = await ageAfter();
  if (!daemon.copyVersion || !daemon.signedIn) return closing({ ok: false, code: 'edit.no-connection', detail: UNREACHED }, null, { age });
  const said = [], acts = [], hex = (b) => Buffer.from(b).toString('hex');
  try {
    for (const words of req.acts) {
      const [c, more] = actsOf(words, { resolve: true });
      if (more) throw Object.assign(new Error(`${words.join(' ')} are several acts: put --then between them`), { code: 'try.one-each' });
      const { args, params } = intentArgs([c]);
      if (!c.this) throw Object.assign(new Error(`${words.join(' ')} names no thing: try <act>:<thing>`), { code: 'try.no-thing' });
      acts.push(hex(wire.wireIntent(scope, seat.grant.counter, c.verb, 1n, unhex(daemon.copyVersion), BigInt(Number.MAX_SAFE_INTEGER), String(c.this), c.words, args, params ? JSON.stringify(params) : undefined, false, undefined)));
      said.push(words.join(' '));
    }
  } catch (e) { return closing({ ok: false, code: e.code ?? 'try.no-thing', detail: String(e.message ?? e).slice(0, 400), ...(e.try ? { try: e.try } : {}), sent: false }, null, { age }); }
  const sequence = Math.max(state.sequence + 1, Date.now() * 1000);
  let bytes;
  try { bytes = wire.wireTry(scope, seat.grant.counter, BigInt(sequence), unhex(daemon.copyVersion), acts.join(' '), BigInt(req.again ?? 1)); } catch (e) { return closing({ ok: false, code: 'try.too-much', detail: String(e.message ?? e).slice(0, 200), sent: false }, null, { age }); }
  state.sequence = sequence;
  save();
  const got = new Promise((ok) => {
    const end = (a) => { clearTimeout(t); editsWaiting.delete(sequence); ok(a); };
    const t = setTimeout(() => end(null), TRY_WITHIN);
    // a world before the question refuses it unread, under no sequence (`unreadEdits`)
    editsWaiting.set(sequence, Object.assign(end, { unread: { answer: 2, reason: 'try.unavailable', detail: 'this world is of a version that cannot try acts in a copy' } }));
  });
  send(bytes, sequence, 1);
  const a = await got;
  if (!a) return closing({ ok: false, code: 'try.unanswered', detail: 'the world did not answer the try in time; nothing changed' }, null, { now: true });
  if (!a.tried) return closing({ ok: false, code: a.reason ?? 'try.failed', ...(a.detail ? { detail: a.detail } : {}) }, null, { now: true });
  const rows = rowsOf(copy), kinds = heldKinds();
  const read = (answer) => {
    const frame = unhex(answer), { c, d, detail } = answerParts(wire.wireFrame(frame));
    return { answer: Number(c), reason: d, detail: detail ? readableDetail(detail, rows.values(), kinds, answerParted(c, frame)) : '' };
  };
  const nameOf = (id, kind) => { const r = rows.get(id), k = kind ?? r?.entry ?? r?.kind; return r?.name ? nameSaid(r.name) : `${k ? `${String(k).replace(/@.*$/, '')} ` : ''}${id}`; };
  return closing({ ok: true, ...toldTry(a.tried, { acts: said, read, nameOf, fieldOf: (kind, field) => { const state = kind ? entryFor(kinds, kind)?.state : null; return state && Object.hasOwn(state, field) ? state[field] : null; } }) }, null, { now: true });
}
/** The edits that stand, newest first, read until `enough` of them says so: `{ edits }`, else as `askKept` when it has
 *  none. The world tells the undone ones first. */
async function standing(enough) {
  const edits = [];
  for (let k = 0, before; k < KEPT_PAGES; k++) {
    const a = await askKept(before);
    if (!a.kept) return a;
    edits.push(...a.kept.edits.filter((e) => e.state !== 'undone'));
    const last = a.kept.edits.at(-1);
    if (enough(edits) || !a.kept.older || !last) return { edits };
    before = last.first;
  }
  return edits.length ? { edits } : {};
}
/** This creator's edits the world keeps for undo, newest first, back to world time `from` (µs), or null (`keptPage`). */
export async function keptEdits(from = 0) {
  const out = [];
  for (let k = 0, before; k < KEPT_PAGES; k++) {
    const a = await keptPage(before);
    if (!a) return k ? out : null;
    out.push(...a.edits);
    const last = a.edits.at(-1);
    // the undone ones come first: one before `from` says nothing of the redone and made ones after them (soulsimulation/soulsimulation#8881)
    if (!a.older || !last || (last.state !== 'undone' && (last.turned ?? last.at) < from)) break;
    before = last.first;
  }
  return out;
}
/** The numbers of the edits this client itself sent since it started (their receipts' entries), each with the world's time of its
 *  receipt: the world has one list of a creator's edits, the page's and the other helpers' among them, and does not say which
 *  came from where. A world put back from an older copy gives its numbers again, to anybody's edits: a number says whose an
 *  edit is only with its time, and all are let go once a receipt gives one that was passed before. */
const own = new Map(), OWN_MOST = 20_000, OWN_WITHIN = 180e6;
const isOwn = (e) => own.has(e.first) && Math.abs((e.turned ?? e.at) - own.get(e.first)) <= OWN_WITHIN;
function ownThese(numbers) {
  if (!numbers.length) return;
  if (own.size && Math.min(...numbers) <= [...own.keys()].at(-1)) own.clear();
  const now = worldNowOrReal();
  for (const n of numbers) own.set(n, now);
  while (own.size > OWN_MOST) own.delete(own.keys().next().value);
}
/** The things this client's own edits placed since it started: when (ms), and the kind each was first seen as. `space` tells those that still stand;
 *  an id that stands for another kind now was given again (a world put back from an older copy), and is somebody else's. */
const placedHere = new Map(), PLACED_MOST = 2_000;
const NOT_ALL_YOURS = 'one without `yours` was made on the page, your owner\'s own work perhaps, by another helper, by an operator of the site (`by`), or before this client started, or it was undone or redone since: ask your owner before you take it back';
/** `undo --list`: the edits of this creator that stand, newest first and at most `most`, and those undone that a redo can bring
 *  back, each by its number, in words (`toldEdit`); `{ kept: null, ... }` as `askKept` when nobody can say. */
async function toldEdits(most) {
  const sets = setsIn(state);
  const all = [];
  let older = 0;
  for (let k = 0, before; k < KEPT_PAGES; k++) {
    const a = await askKept(before);
    if (!a.kept) { if (k) break; return a; }
    all.push(...a.kept.edits);
    older = a.kept.older;
    const last = a.kept.edits.at(-1);
    if (!older || !last || all.filter((e) => e.state !== 'undone').length > most) break;
    before = last.first;
  }
  const rows = rowsOf(copy), now = worldNowOrReal(), tell = (e) => { const s = setOf(sets, e); return { ...toldEdit(e, rows, now, isOwn(e)), ...(s?.edits.length > 1 && s.name ? { as_one: s.name } : {}) }; }, stand = all.filter((e) => e.state !== 'undone'), undone = all.filter((e) => e.state === 'undone');
  return { kept: { edits: stand.slice(0, most).map(tell), ...(undone.length ? { undone: undone.slice(0, most).map(tell) } : {}), older: older + Math.max(0, stand.length - most), ...(!all.length ? { note: 'no edit is kept: the world keeps them from its last start on, and history lists what was changed before' } : all.some((e) => !isOwn(e)) ? { note: NOT_ALL_YOURS } : {}) } };
}
/** A `first` as the wire carries it, or null: a whole number, 0 among them. */
const firstOf = (v) => (/^\d{1,19}$/.test(String(v)) ? BigInt(v) : null);
/** Whether this kit can name the edit an undo means (soulsimulation/soulsimulation#10541). */
const namesUndos = () => typeof wire?.wireTurnOf === 'function';
/** The answer to an undo that names its edit, by a world that cannot read the name: it did nothing. */
export const UNNAMED = { kind: 'answer', answer: 2, reason: 'undo.cannot-name', detail: 'this world cannot be told which edit an undo means, and nothing was turned' };
/** The answer to an edit that takes rows out of a field, by a world that cannot read the operation: it did nothing. */
export const NO_ROWS_OUT = { kind: 'answer', answer: 2, reason: 'edit.cannot-take-out', detail: 'this world cannot take rows out of a field yet, and nothing was changed' };
/** The same to an edit that puts a thing through another on purpose (soulsimulation/soulsimulation#11654). */
export const NO_THROUGH = { kind: 'answer', answer: 2, reason: 'edit.cannot-through', detail: cannotSaid().replace('Nothing was sent', 'Nothing was changed') };
/** Whether the word can be said to a world by this client at all, asked of its library once. */
let library = null;
const saysIt = () => { if (library?.wire !== wire) library = { wire, puts: kitPuts(wire) }; return library.puts; };
/** Which of the edits that `waiting` holds a world refused unread, under no sequence: one that says what such a refusal
 *  means (`unread`: an undo that names its edit, or rows taken out of a field, which a world before
 *  soulsimulation/soulsimulation#10541 cannot read), else a question for the kept edits, which one before #8862 cannot.
 *  Each is refused in its turn, so one that has several waiting refuses as often. */
export function unreadEdits(waiting) {
  const all = [...waiting], newer = all.filter(([, f]) => f.unread).map(([s]) => s).slice(0, 1);
  return newer.length ? newer : all.filter(([, f]) => f.kept).map(([s]) => s);
}
/** What an undo or a redo whose receipt is `frame` took back or brought back, by name, when the world says; and in the
 *  world's own words what it left as it is (the receipt's field 8, soulsimulation/soulsimulation#9771: a weather that has
 *  ended since), and as facts (`staysIn`). */
const TURNED = Symbol('the edit an undo or a redo turned'); // null when not known; for this file, no part of the answer
async function turnedWhat(op, frame) {
  const entries = frame ? entriesOf(frame) : [], a = entries.length ? await keptPage() : null;
  const e = a && turnedBy(a.edits, op, entries);
  return { [TURNED]: e, ...(e ? { what: keptWords(e, rowsOf(copy)), ...(e.things.some((t) => t.closed) ? { closed: true } : {}) } : {}), ...noteIn(frame), ...staysIn(frame) };
}

/** soulsimulation/soulsimulation#10541: an undo that names its edit, and of which all stays by what somebody put or
 *  changed there since, turns nothing: that edit stands, and is taken back once that is gone. So the answer says. */
const wholeIn = (op, frame) => (!entriesOf(frame).length && (staysIn(frame).stays ?? []).some((s) => !['gone', 'no-undo'].includes(s.why)) ? { [op === 'undo' ? 'undone' : 'redone']: false, stands: true } : {});

/** What the undos of a build's steps left, as one: a thing that a later step's undo took away is in it no more. */
const leftOfBuild = (undone) => leftOf(undone, (a) => goneOf((a[TURNED]?.things ?? []).filter((t) => t.did === 'placed').map((t) => t.id), a.stays));

/** On an edit's answer: the number by which an undo names it (`of`). */
const FIRST = Symbol('first');
/** Marks each edit of a longer one: what goes along with the low floors of the whole is among its operations already (`withStood`). */
const STOOD = Symbol('what stood goes along');
/** On an edit's answer, for this file: the buildings it put down with bare rooms, the kinds a furnishing put in. */
const BARE = Symbol('bare houses'), PUT = Symbol('kinds put in');
/** The most pieces of one furnishing that are left out because the world refused them: each is an edit asked again. And the refusals that are of no one piece; one for a Soul in the way (`IN_THE_WAY`) is of none either: it moves on. */
const REFUSED_MOST = 8, WHOLE_REFUSED = /^edit\.(stale$|claim|outside-claim|not-)/;
/** The piece of a furnishing (`ops`, their names `pieces`) that the world's refusal `a` is of: the op it numbers, or the one its words name by its number in the edit. */
const NAMED_PIECE = /^(?:slot [^:]{1,60}? of the thing this edit places as|the edit's place) (\d+)\b/;
const pieceRefused = (a, { ops, pieces }) => { const n = NAMED_PIECE.exec(String(a.detail ?? ''))?.[1]; return pieces?.[a.op ?? (n === undefined ? -1 : ops.findIndex((o) => Number(o.name) === Number(n)))]; };
/** The versions of the copy that the last exports were written of, by the number each says (`at`), the newest last. */
const EXPORTS_MOST = 8;
let exportedAt = new Map();
/** The version of the copy an answer or an export with this `at` was read from, or null. */
const versionOf = (at) => exportedAt.get(Number(at)) ?? daemon.versionRead?.(at) ?? null;
/** What this creator's last edit touched, `{ ids, spots, ms }`: the things it named and those it made, and where the first were then (µm). */
export let lastTouched = null;

/** The batch as replica's `ops_of` reads it: kinds by full name, positions in µm (a creator writes mm). With `at`, which one of the
 *  last exports said (soulsimulation/soulsimulation#10541), it is an edit of the world as that has it: what it touches or takes away
 *  with something is another since, or something was put in it since, and the world refuses it whole, `edit.stale`. */
async function editOnce(req) {
  // What was made of an answer read before, a list with one line more, is an edit of the world as that answer had it
  // (`read`, its `at`), never sent again on a newer copy: the same list over one that somebody wrote in between would
  // take their line away, and say ok. The command reads again and makes it anew.
  if (req.read !== undefined && req.op === 'edit') {
    const held = heldAge(), a = await editOn(req, held);
    return held && a.ok === false && a.local === true && a.code !== 'edit.stale' ? editOn(req, null) : a;
  }
  // Asking the world how it stands before an edit, and again after, was most of what an edit costs where the world is far
  // (five or six trips there and back for one bench). The world refuses an edit of anything that is another since the
  // copy it was planned on, and a change elsewhere does not matter to it. So a plain edit goes at once, on the copy the
  // world last confirmed; one right behind another waits first until that one is in the copy. What the copy cannot place,
  // or the world calls stale, is planned again on one brought current, as every edit was.
  // What stands on the open ground is asked about first: its height is the ground's, which the edit does not name, so the
  // world would take one worked out on a ground that somebody has shaped since.
  let held = plain(req) && !onOpenGround(req.ops) ? heldAge() : null;
  if (!held && plain(req)) { await ageAfter(); held = heldAge(); }
  if (held) {
    const a = await editOn(req, held);
    if (a.ok !== false || !(a.local === true || a.code === 'edit.stale')) return a;
  }
  return editOn(req, null);
}
/** The most new houses one `place` furnishes: each is an edit of its own. */
const FURNISHED_MOST = 16;
/** soulsimulation/soulsimulation#11592: a `place` that furnishes (`req.furnish`) the houses it puts down. The world makes a house's rooms in
 *  the edit that places it, so what goes in them is an edit after it. The edits are kept as one set, which one undo takes back and one redo
 *  brings back (`turnSet`). A house that could not be furnished stands bare, and the answer gives the command as before. */
async function placeFurnished({ furnish: _, ...req }) {
  const out = await editOnce(req), houses = out.ok === false ? [] : out[BARE] ?? [];
  if (!houses.length) return out;
  const answers = [], named = req.build === undefined ? {} : { build: req.build, step: req.step };
  const said = await furnishAfter(houses.slice(0, FURNISHED_MOST), async (r) => { const a = await editOnce({ ...r, ...named }); if (a.ok) answers.push(a); return a; }, { all: FURNISH_ALL_MS });
  const left = houses.filter((h) => !said.some((f) => f.ok && f.thing === h.thing)), why = said.find((f) => !f.ok), one = answers.length > 0 && await keepSet([out, ...answers].map((a) => a[FIRST]), houses.length === 1 ? 'a house and its furniture' : `${houses.length} houses and their furniture`);
  const { furnish: __, ...more } = out;
  return { ...more, ...(answers.length ? { at: answers.at(-1).at, furnished: `${putSaid(answers.flatMap((a) => a[PUT] ?? []), answers.length)}; ${one ? 'one undo takes back house and furniture' : `${answers.length + 1} undos take it all back`}; \`--bare\` places a house empty` } : {}),
    ...(left.length ? { furnish: `${bareSaid(left).furnish}${houses.length > FURNISHED_MOST ? `; one \`place\` furnishes ${FURNISHED_MOST} houses at most` : ''}${said.length < Math.min(houses.length, FURNISHED_MOST) ? '; there was no time for more in one go' : ''}${why ? ` (${why.code}${why.detail ? `: ${why.detail}` : ''})` : ''}` } : {}) };
}
/** Keeps the edits numbered `firsts`, just made, as one set (`creator/as-one.mjs`), with those before them that stand under `build`;
 *  `what` they are, in words. Whether the world told of them all, so that it can be turned as one. */
async function keepSet(firsts, what, build) {
  if (!namesUndos() || !firsts.length || firsts.includes(undefined)) return false;
  const meant = new Set(firsts), its = (list) => list.filter((e) => e.state === 'made' && meant.has(e.first));
  const kept = (await standing((list) => its(list).length === meant.size && (build === undefined || list.at(-1).build !== build))).edits ?? [], set = kept.filter((e) => (build !== undefined && e.build === build) || (e.state === 'made' && meant.has(e.first)));
  if (its(kept).length !== meant.size) return false;
  state.as_one = withSet(state.as_one, set, what);
  save();
  return true;
}
/** On the answer of an edit, by its sequence: the number an undo names it by, for a command that sends its edits one by one (`as-one`). */
const firstBy = new Map(), FIRST_BY_MOST = 4096;
/** The answer of the sequence `sequence` stands for the edits numbered `firsts`: one, or all those it was sent as. */
const madeAs = (sequence, firsts) => { firstBy.set(sequence, firsts); if (firstBy.size > FIRST_BY_MOST) firstBy.delete(firstBy.keys().next().value); };
/** This creator's undone edits that a redo can bring back, in the world's order, all pages of them. */
async function undoneEdits() {
  const out = [];
  for (let k = 0, before; k < KEPT_PAGES; k++) {
    const a = await keptPage(before);
    if (!a) return k ? out : null;
    const here = a.edits.filter((e) => e.state === 'undone'), last = a.edits.at(-1);
    out.push(...here);
    if (here.length < a.edits.length || !a.older || !last) break;
    before = last.first;
  }
  return out;
}
/** An undo or a redo that names nothing: where the edit the world would turn is one of a set (`keepSet`), every edit of the set that
 *  is there to turn, by its number; null where it is not, or the world does not say. The world has one list of a creator's edits, those of
 *  the page and of other helpers among them, so what stands and what is undone is read there and nowhere else. */
async function turnSet(op) {
  const sets = setsIn(state);
  if (!sets.length || !namesUndos()) return null;
  // of this creator's side alone, as the world's own undo: an operator's edits are theirs to turn, and the other way round
  const operator = isOperator(`${'0'.repeat(32)}-${seat.grant.counter}`), ours = (list) => (list ?? []).filter((e) => isOperator(e.by) === operator);
  const read = op === 'undo' ? (await standing((list) => { const all = ours(list), s = setOf(sets, all[0]); return all.length > 0 && (!s || s.edits.every((k) => all.some((e) => editKey(e) === k))); })).edits : await undoneEdits();
  const edits = ours(read), set = setOf(sets, edits[0]);
  if (!set) return null;
  const answers = [], turned = [];
  // of an import, what went is written down, so that the same file can come in again
  const noted = () => { if (op === 'undo') for (const [build, of] of Map.groupBy(turned.filter((e) => e.build !== undefined), (e) => e.build)) importUndone(home, build, of.map((e) => editOf(e.step)).filter((n) => n !== null)); };
  for (const e of edits.filter((x) => set.edits.includes(editKey(x)))) {
    const one = await editOnce({ op, of: e.first });
    // a world that cannot be told which edit is meant did nothing: it takes the newest, as ever
    if (one.code === 'undo.cannot-name' && !answers.length) return null;
    if (!one.ok) { noted(); return answers.length ? { ...one, what: answers.map((y) => y.what).filter(Boolean).join('; '), steps: turned.length, goes_on: `${turned.length} of its edits ${turned.length === 1 ? 'is' : 'are'} ${op === 'undo' ? 'undone' : 'redone'}, ${one.code === 'edit.unanswered' ? 'of the next nobody knows, and the others are not' : 'the others are not'}: the same command goes on from there` } : one; }
    answers.push(one);
    if (!one.stands) turned.push(e);
  }
  noted();
  const what = answers.map((y) => y.what).filter(Boolean).join('; '), done = op === 'undo' ? 'undone' : 'redone';
  const { stands: _, ...end } = answers.at(-1), left = leftOfBuild(answers);
  if (turned.length > 1 && left.note) left.note = noteOfSet(left.note);
  return { ...end, ...(turned.length > 1 ? { say: turnedSaid(op, set, turned.length), steps: turned.length } : {}), [done]: answers.some((y) => y[done]), ...(answers.every((y) => y.stands) ? { stands: true } : {}), ...(what ? { what } : {}), ...left };
}

/** soulsimulation/soulsimulation#11484: what one edit does not hold, `w` of the request `req`, as several under one build's name; with
 *  `check` each is only looked at. */
async function inParts(w, req, check, read) {
  if (check) {
    const v = checkedInParts(w.ops, (ops) => checkOn(ops, req.claim), w.most), { unasked, ...a } = v;
    return closing({ ...namingThing(a, w), local: true, ...(v.ok && req.sure ? { unasked: 'so large an edit goes in parts: only the copy of the world was asked, and the world judges each part when it is sent' } : {}), ...(v.ok ? { edits: editsOf(w.ops, w.most).length } : {}), ...(unasked ? { note: `${unasked} of the ${w.ops.length} operations need what an earlier edit makes: the world judges them when they are sent` } : {}),
      ...(w.expect ? { expect: w.expect } : {}), ...(w.left_out ? { left_out: w.left_out } : {}), ...besides(w), ...(w.says ? { would: w.says, ...(w.varied ? { varied: w.varied } : {}) } : {}) }, null, { now: true });
  }
  // what the copy can say of a later edit is said before the first is sent; where one makes room for another it can't
  const kinds = new Set(w.ops.map((o) => (['remove', 'move'].includes(o.op) ? 'out' : o.op === 'place' ? 'in' : ''))), v = kinds.has('out') && kinds.has('in') ? { ok: true } : checkedInParts(w.ops, (ops) => checkOn(ops, req.claim), w.most);
  if (v.ok === false) return closing({ ...namingThing(v, w), sent: false, local: true }, null, { now: true });
  // each part too is of the world as it was read, but for one that changes what an earlier part made or changed
  const theirs = new Set(w.ops.map((o) => o?.node).filter((n) => typeof n === 'string')), ours = new Set();
  const asRead = (ops) => { const its = ops.map((o) => o?.node).filter((n) => n !== undefined).map(String), own = its.some((n) => ours.has(n) || !theirs.has(n)); for (const n of its) ours.add(n); return own ? {} : { read }; };
  const firsts = [], a = await sendParts(w.ops, async (r) => { const one = await editOnce({ ...r, ...asRead(r.ops), [STOOD]: true, ...(req.claim === undefined ? {} : { claim: req.claim }) }); if (one.ok) firsts.push(one[FIRST]); return one; }, { most: w.most, keep: () => keepSet(firsts, `an edit of ${w.ops.length} operations`), ...(req.build === undefined ? {} : { build: String(req.build), step: String(req.step ?? '') }) });
  if (a.sequence !== undefined) madeAs(a.sequence, firsts);
  if (a.code === 'edit.stale' && !firsts.length && req.world && !req.again) return editOnce({ ...req, again: true }); // worked out again on the world as it is
  if (a.ok === false) return namingThing(a, w);
  return { ...a, ...(w.says ? { did: w.says } : {}), ...besides(w), ...(w.varied ? { varied: w.varied } : {}), ...await standsSaid(w.stands, a.names ?? {}, w.ops), ...(w.left_out ? { left_out: w.left_out } : {}) };
}
/** Whether an edit is only what its operations say: no verb worked out from the whole copy, no undo, no check, no import. */
const plain = (req) => req.op === 'edit' && !req.world && !req.going && req.check !== true && req.at === undefined;
/** Whether a batch puts something on the open ground, or where the client is to find out what lies there. */
const onOpenGround = (ops) => Array.isArray(ops) && ops.some((o) => o?.on_ground || (o?.op === 'place' && (o.in === undefined || o.in === null || isGround(rowsOf(copy).get(String(o.in))) || isFloor(rowsOf(copy).get(String(o.in))))));
const F_LINE = F_SHAPE.LINE;
/** Whether a batch lays, moves or changes what is walked on planks the world lays along a line: its answer says how (`walkedIn`). */
function laysWalk(ops) {
  const moved = new Set(ops.filter((o) => o?.op !== 'place' && o?.op !== 'remove').map((o) => String(o?.node)));
  if (ops.some((o) => o?.fields?.[F_LINE] !== undefined || (o?.op === 'set' && Number(o.field) === F_LINE))) return true;
  if (moved.size) for (const x of rowsOf(copy).values()) if (moved.has(String(x.parent)) && isLaid(x)) return true;
  return false;
}
/** One edit asked of the world: planned on the copy as it is, of the age `held`, or on one brought current first (null). */
async function editOn(req, held) {
  if (seat.grant.actor !== 'creator') return { ok: false, code: 'edit.not-the-creator', detail: 'this home holds a Soul\'s token, not a creator\'s' };
  // An undo or a redo (G4, #3694) carries no batch; a build's step carries its build's and step's names.
  const undo = req.op !== 'edit';
  // soulsimulation/soulsimulation#10541: `of` is the one edit meant, by its `first` in the list of those kept: the world
  // turns that one or none. Never sent without the name instead: that would take back whichever is the newest.
  const of = undo && req.of !== undefined ? firstOf(req.of) : null;
  if (undo && req.of !== undefined && of === null) return { ok: false, code: 'undo.of-form', sent: false, local: true, detail: 'of is the number `first` of a kept edit' };
  if (of !== null && !namesUndos()) return { ok: false, code: 'undo.cannot-name', sent: false, local: true, detail: 'this client\'s kit cannot name the edit an undo means: update the client' };
  // soulsimulation/soulsimulation#8271: `check: true` asks the world to check the batch only, with every rule an edit
  // meets, and to answer it as its commit would; nothing is written. A kit without the check cannot ask it.
  const check = !undo && req.check === true;
  if (check && typeof wire.wireEditCheck !== 'function') return { ok: false, code: 'edit.check-unavailable', sent: false, local: true, detail: 'this client\'s kit cannot ask the world to check an edit: update the client' };
  const as = undo ? null : req.at !== undefined ? exportedAt.get(Number(req.at)) : req.of_version ?? (req.read !== undefined ? versionOf(req.read) : null);
  if (req.read !== undefined && !undo && req.at === undefined && as === null) return { ok: false, code: 'edit.stale', sent: false, local: true, detail: 'what this was made of was read too long ago' };
  if (as === undefined) return { ok: false, code: 'edit.at-unknown', sent: false, local: true, detail: 'at is what one of the last exports of this running client said: export again' };
  const step = !undo && !check && req.build !== undefined ? { build: String(req.build), step: String(req.step ?? '') } : null;
  const age = held ?? await ageAfter();
  // The version the batch is worked out on: a sync that ends meanwhile makes it no newer, or the world would take an old
  // turn or height for one of its newest state.
  const version = daemon.copyVersion, seen = daemon.readNow?.();
  // soulsimulation/soulsimulation#11526: `weather` with nothing after it says what it is, and changes nothing
  if (!undo && req.world?.verb === 'weather' && ['kind', 'clouds', 'rain', 'snow', 'wind', 'fog', 'minutes', 'until', 'at', 'clear'].every((k) => req.world[k] === undefined)) {
    const weather = weatherText(weatherOf(copy), calendarOf(copy), worldNow(clockOf(copy)));
    if (weather) return closing({ ok: true, sent: false, local: true, weather, set: 'weather --kind clear|cloudy|rain|wind|fog|storm|snow [--fog 0..1] [--minutes 5..360 | --until changed] | --clear' }, null, { age });
  }
  // #3695: weather, sky and strike are sets on the world node, made from the copy as it is now, after the sync.
  const w = undo ? { ops: [] } : await batchFor(req);
  if (w.ok === false) return closing({ ...w, sent: false, local: true }, null, { age });
  if (w.now) return closing(asNow(w), null, { age });
  if (w.list) return closing({ ok: true, sent: false, selected: w.count, ...(w.count > w.list.length ? { more: w.count - w.list.length, say: `the first ${w.list.length} of ${w.count}: a narrower filter lists the rest` } : {}), ...(w.area ? { area: w.area } : {}), things: w.list, ...(w.none_of ? { none_of: w.none_of } : {}) }, null, { age });
  if (!undo && !req.going && tooMany(w)) return inParts(w, req, check, req.read ?? seen);
  // Refused with the ground levelled under it (a Soul walked onto it, somebody shaped it, so large an edit did not get through):
  // the house goes in without it, as asked, and its answer is that edit's
  const withoutLand = async (why) => { const again = await editOn({ ...req, land: 'kept' }, held); return again.ok ? { ...again, land: `the ground under it is not level, and was left as it is: ${why}` } : again; };
  // K3: a definition whose look is an uploaded model names an allowed upload of this world, else nothing is sent
  if (!undo) {
    const m = modelsOf(w.ops);
    if (m.code) return closing({ ok: false, ...m, sent: false, local: true }, null, { age });
    for (const h of m.hashes) { const no = await modelAllowed(h); if (no) return closing({ ok: false, ...no, sent: false, local: true }, null, { age }); }
  }
  // soulsimulation/soulsimulation#9461: a plain name that fits several revisions places the newest, and the answer says which
  const meant = new Map();
  const batch = undo ? null : batchOf(w.ops, req.claim, meant, req.going || check ? req.stood : undefined), off = undo ? {} : await offTopOf(batch), { left = {}, leads = [] } = undo ? {} : pathsOf(w.ops), across = undo ? null : crossesOf(w.ops, batch, false, leads);
  let defines;
  if (!undo) {
    const v = withChoices(JSON.parse(wire.editCheck(copy, batch, kindsText())), w.ops);
    if (!v.ok) return closing({ ...(engineLacks({ message: v.detail }, { ops: w.ops }) ?? { ...namingThing(v, w), ...await asideOf(v, w.asked ?? w.ops, req) }), sent: false, local: true }, null, { age });
    defines = v.defines;
  }
  if (!version) return closing({ ok: false, code: 'edit.no-copy', sent: false, detail: 'no copy of the world yet' }, null, { age });
  if (!undo && !req.going && req.aside && !req[STOOD]) {
    const shut = onWay(w, across) ?? await doorShut(w, req);
    if (shut) return closing({ ...shut, ...await asideOf(shut, w.asked ?? w.ops, req), sent: false }, null, { age });
  }
  // soulsimulation/soulsimulation#12090: a question carries no words, so a title or a name is no reason to say no
  const plain = check ? wordless(batch) : null;
  if (plain?.none) return closing({ ok: false, code: 'edit.check-has-words', sent: false, local: true, detail: 'only words would change, and the world is asked about none before they are sent' }, null, { age });
  // The world keeps one sequence per creator, and the creator's page (its Build, Undo and weather) numbers its edits by
  // the clock in µs (apps/web creator-socket.ts): counted from 1 here, every edit after one from the page would be
  // `intent.stale-seq` for good. So a creator's edit is numbered by the clock too, and never below the last.
  const before = state.sequence;
  state.sequence = Math.max(state.sequence + 1, Date.now() * 1000);
  // Planned at the copy's version, or at the export's: its sequence is the version the world checks the batch's nodes against.
  const planned = unhex(as ?? version);
  let bytes;
  try {
    bytes = check
      ? wire.wireEditCheck(scope, seat.grant.counter, BigInt(state.sequence), planned, plain.batch)
      : of !== null
      ? wire.wireTurnOf(scope, seat.grant.counter, BigInt(state.sequence), planned, req.op === 'redo', of)
      : undo || step
      ? wire.wireEditAsked(scope, seat.grant.counter, BigInt(state.sequence), planned, undo ? req.op : 'step', batch ?? '', step?.build ?? '', step?.step ?? '')
      : wire.wireEdit(scope, seat.grant.counter, true, BigInt(state.sequence), planned, batch);
  } catch (e) {
    state.sequence = before;
    return closing({ ok: false, code: 'edit.batch', sent: false, detail: String(e.message ?? e).slice(0, 200) }, null, { age });
  }
  const through = throughOf(w.ops);
  if (through.length && !saysThrough(bytes)) {
    state.sequence = before;
    return closing({ ok: false, code: 'edit.cannot-through', sent: false, local: true, detail: cannotSaid() }, null, { age });
  }
  save();
  const sequence = state.sequence;
  // soulsimulation/soulsimulation#10986: an import writes down what it asks before it goes, or it does not go
  if (req.going) {
    const why = daemon.signedIn ? req.going(sequence) : { code: 'edit.no-connection', detail: UNREACHED };
    if (why) return closing({ ok: false, ...why, sequence, sent: false }, null, { age });
  }
  // A bulk edit (#3695, a landform: the open ground rebuilt off the clock for its walkers) is answered in under a
  // minute on full Eden; its answer is awaited that long.
  const within = bytes.length > INTENT_MOST ? EDIT_BULK_WITHIN : EDIT_WITHIN;
  let frame = null; // the receipt as it came, for the entries an undo or a redo made
  let asked = false; // its own answer was lost, and the world was asked what became of the edit
  const answered = (most) => new Promise((ok) => {
    const t = setTimeout(() => { editsWaiting.delete(sequence); ok(null); }, most);
    // `unread`: what it means when a world before #10541 refuses it unread (`unreadEdits`)
    const unread = of !== null ? UNNAMED : w.ops.some((o) => o.op === 'rows-out') ? NO_ROWS_OUT : through.length ? NO_THROUGH : null;
    editsWaiting.set(sequence, Object.assign((a, f) => { if (asked && a?.reason === 'intent.seq-in-use') return; /* it is under way: its own answer comes */ clearTimeout(t); frame = f ?? null; editsWaiting.delete(sequence); ok(a); }, { unread }));
  });
  const got = answered(within), sent = performance.now(), sentIn = daemon.signedInAt;
  if (bytes.length > INTENT_MOST) {
    // #3695: an edit over the agents' frame limit (a landform's tiles) goes by the gateway's creator route; its
    // answer comes on this socket as any edit's does.
    const r = await sendBulk(bytes, sequence);
    // soulsimulation/soulsimulation#10986: refused by the gateway, it never went on; but an upload whose answer was lost (a
    // timeout, a cut line, a proxy's page) may have reached the world, which is asked before anybody sends it again
    if (r && !r.startsWith('edit.bulk-')) { editsWaiting.get(sequence)?.(null); return w.asked ? withoutLand(r) : closing({ ok: false, code: r, sequence, sent: false }, null, { now: true }); }
    if (r) {
      for (const end = performance.now() + REACHED_WITHIN; !daemon.signedIn && editsWaiting.has(sequence) && performance.now() < end;) await new Promise((ok) => setTimeout(ok, 250));
      if (!daemon.signedIn) editsWaiting.get(sequence)?.(null);
      else if (editsWaiting.has(sequence)) { asked = true; askAgain(sequence); }
      const a = await got;
      if (asked && a?.answer !== 1 && a?.reason === 'edit.node-unknown' && (!a.detail || String(a.detail).includes(NOWHERE))) return w.asked ? withoutLand(r) : closing({ ok: false, code: r, sequence, sent: false, detail: 'the edit did not reach the world, and nothing changed' }, null, { now: true });
    }
  } else if (daemon.signedIn) send(bytes, sequence, 1); else { queued.push({ bytes, sequence, ranked: 1 }); daemon.refuseHeld?.(); }
  let a = await got, late = false;
  // soul#849: without an answer nobody knows whether it was done, and an agent that doesn't look does it twice. The world
  // answers a number once, so it is asked under this one, once. An import does so itself, when it goes on (`settled`).
  if (!check && !req.going && !asked && noWord(a)) {
    await reached(EDIT_WITHIN / 2);
    if (daemon.signedIn) { asked = late = true; const again = answered(EDIT_WITHIN); askAgain(sequence); a = await again; }
  }
  if (plain && a) a = { ...a, ...(a.op !== undefined ? { op: plain.at(a.op) } : {}), ...(a.meant?.op !== undefined ? { meant: { ...a.meant, op: plain.at(a.meant.op) } } : {}) };
  const ms = Math.round(performance.now() - sent); // souls#6462: `god trace` lists it as `ms`
  if (late && neverCame(a)) return closing({ ok: false, code: 'edit.not-done', sequence, detail: NOT_DONE, [SENT_MS]: ms }, null, { now: true });
  const lost = !req.going && !check ? noWord(a, asked) : !a || (a.answer !== 1 && ((!check && LATE.includes(a.reason)) || (asked && SAYS_NOTHING.includes(a.reason))));
  if (lost) return closing({ ok: false, code: 'edit.unanswered', sequence, sent: true, ...(req.going || check ? {} : unknown(a)), [SENT_MS]: ms }, null, { now: true });
  // An edit goes out once under its number: refused for the number, on the connection it went on, it was never taken, and
  // goes again under a newer one.
  if (!asked && !req.going && a.answer !== 1 && NOT_TAKEN.includes(a.reason) && daemon.signedInAt === sentIn && (req.numbered ?? 1) < NUMBERED_MOST) return editOnce({ ...req, numbered: (req.numbered ?? 1) + 1 });
  if (a.answer === 1 && req.op === 'edit' && !check) {
    const ids = [...Object.values(a.names ?? {}), ...(w.ops ?? []).map((o) => o.node).filter((n) => typeof n === 'string')].slice(0, 8);
    for (const id of Object.values(a.names ?? {})) placedHere.set(String(id), { ms: Date.now(), kind: null });
    while (placedHere.size > PLACED_MOST) placedHere.delete(placedHere.keys().next().value);
    if (ids.length) { const rows = rowsOf(copy); lastTouched = { ids, spots: ids.map((id) => spotOf(rows, id)), ms: Date.now() }; }
  }
  if (a.answer === 1 && !check) {
    // This daemon's own edits, newest last. The world's history holds the page's too, so a whole build is undone by what
    // the world says stands (`undoBuild`), and by this list only in a world that cannot say (`undoBuildOwn`).
    const e = (state.edits ??= { done: [], undone: [] });
    // one turned has a new number: this client's own still, when it was before
    if (frame && (!undo || (of !== null && own.has(Number(of))))) ownThese(entriesOf(frame));
    if (req.op === 'edit') { e.done.push(step ? { build: step.build, step: step.step } : {}); e.undone = []; }
    else if (req.op === 'undo') { const x = e.done.pop(); if (x) e.undone.push(x); }
    else { const x = e.undone.pop(); if (x) e.done.push(x); }
    e.done = e.done.slice(-256); e.undone = e.undone.slice(-256);
    save();
  }
  // what went with what it took away is the world's to say (`note`, `went`), where it does
  const went = undo ? {} : wentIn(frame), did = went.went && w.itself ? w.itself : w.says;
  const out = a.answer === 1
    ? { ok: true, sequence, ...(check ? { checked: true } : {}), ...(plain?.left ? { unasked: WORDS_UNASKED } : {}), ...(undo ? { [req.op === 'undo' ? 'undone' : 'redone']: true, ...await turnedWhat(req.op, frame), ...(of !== null ? wholeIn(req.op, frame) : {}) } : { names: a.names ?? {}, ...noteIn(frame), ...went }), ...(defines?.length ? { defines, ...olderOf(defines, w.ops) } : {}), ...(meant.size ? { revisions: Object.fromEntries(meant) } : {}), ...(step ?? {}), ...(did ? { did } : {}), ...(w.varied ? { varied: w.varied } : {}), ...(w.left_out ? { left_out: w.left_out } : {}), ...await standsSaid(w.stands, check ? undefined : a.names ?? {}, w.ops), ...(w.place ? { place: { id: w.place.id ?? a.names?.[1], ...w.place } } : {}), ...(w.part ? { part: { id: a.names?.[1], ...w.part } } : {}) }
    : { ok: false, sequence, code: a.reason ?? 'edit.refused', ...(a.op !== undefined ? { op: a.op } : {}), ...(a.detail ? { detail: a.detail } : byWorld(a) ? { detail: ENDED } : {}), ...(a.free ? { free: a.free } : {}), ...(a.meant && !through.includes(a.meant.op) && saysIt() ? { fix: THROUGH_FIX } : {}), ...(a.meant?.into ? { into: a.meant.into } : {}) };
  // soulsimulation/soulsimulation#11654: what is meant to stand through a building's wall and on its floor is put into that building
  if (!undo && !out.ok && through.includes(a.meant?.op) && a.meant.into && w.ops[a.meant.op].op === 'move') out.fix = intoFix(w.ops[a.meant.op].node, a.meant.into);
  if (!undo && !out.ok && through.includes(a.meant?.op) && a.meant.into && w.ops[a.meant.op].op === 'place' && w.ops.length === req.ops?.length && !req.housed?.some((h) => h.op === a.meant.op)) {
    return editOnce({ ...req, ops: req.ops.map((o, k) => (k === a.meant.op ? putInto(o, a.meant.into) : o)), housed: [...(req.housed ?? []), { op: a.meant.op, in: a.meant.into.in }] });
  }
  if (!out.ok && !undo && WHERE_REFUSED.has(out.code)) Object.assign(out, withClearGround(out, crossesOf(w.ops, batch, true)));
  if (a.answer !== 1 && w.asked) return withoutLand(a.detail ?? out.code);
  if (!out.ok && !undo) Object.assign(out, await asideOf(out, w.asked ?? w.ops, req));
  if (a.answer === 1 && !undo) Object.assign(out, await underGroundOf(w.ops, batch, a.names, !req.going && !req[STOOD]), off, crossesSaid(across, a.names), throughWallOf(w.ops, batch, a.names), besides(w), left);
  if (late && a.answer === 1) out.late = 'its answer had not come; asked again, the world says it is done';
  if (a.answer === 1 && !check) madeWith(req, w.ops, a.names);
  // an agent that sees what it made mends it: the next step, said once something new stands
  if (a.answer === 1 && req.op === 'edit' && !check && Object.keys(a.names ?? {}).length) out.see = 'god look shows what you just made, from every side';
  // under a claim a building comes without its rooms: there is nothing to furnish
  if (a.answer === 1 && !undo && !check && req.claim === undefined) { out[BARE] = bareHouses(asSent(w.ops, batch), a.names, () => kindsIn(kindsDir(home, seat.world)), () => definedIn(copy)); Object.assign(out, bareSaid(out[BARE])); }
  if (req.world?.verb === 'furnish') {
    out[PUT] = w.ops.map((o) => o.kind);
    // the world refuses one piece (a chair whose seat is got into from a doorway): that one stays out, with the reason, and the rest is asked for again
    const refused = !out.ok && !WHOLE_REFUSED.test(out.code) && !IN_THE_WAY.has(out.code) ? pieceRefused(a, w) : undefined, without = req.world.without ?? [];
    if (refused !== undefined && without.length < REFUSED_MOST) return editOnce({ ...req, world: { ...req.world, without: [...without, [refused, out.code]] } });
  }
  if (a.answer === 1 && !undo) {
    saysNever(out, w.ops);
    Object.assign(out, waitsNote(w.ops, a.names, heldKinds?.(), wire));
    const idOf = (o) => (o?.op === 'place' ? a.names?.[o.name ?? 1] : o?.node), kept = keepsOpen(frame), open = kept && plain ? { ...kept, op: plain.at(kept.op) } : kept;
    if (req.housed) out.housed = req.housed.map((h) => ({ ...(idOf(w.ops[h.op]) === undefined ? {} : { id: idOf(w.ops[h.op]) }), in: h.in, where: `in ${JSON.stringify(rowsOf(copy).get(h.in)?.name ?? h.in)} itself, on whose floor it stands` }));
    if (open) Object.assign(out, keptOpen({ ...open, through: through.includes(open.op) }, idOf(w.ops[open.op])));
  }
  out[SENT_MS] = ms;
  if (a.answer === 1 && req.op === 'edit' && !check && frame) { out[FIRST] = entriesOf(frame)[0]; madeAs(sequence, [out[FIRST]]); }
  // The world node is written by the world's own sky timers too: a world verb planned just before one is stale, and
  // is made again from the copy brought current, once.
  if (out.code === 'edit.stale' && req.world && !req.again) return editOnce({ ...req, again: true });
  // soulsimulation/soulsimulation#11070: how what it laid is walked, read once the copy has the planks the world laid; an
  // edit that is only checked lays none
  const laid = a.answer === 1 && !undo && !check ? [...Object.values(a.names ?? {}), ...w.ops.map((o) => o?.node)] : [];
  const walked = laid.length > 0 && laysWalk(w.ops);
  // the next answer, whose copy has this edit, does not tell it as something that changed meanwhile
  if (held && !walked) itsOwn(laid);
  return closing(undo ? out : namingThing(withChoices(out, w.ops), w), walked ? (rows) => walkedIn(rows, laid) : undefined, { age: walked ? null : held });
}

/** On the answer of `undoBuild`: of an import, the numbers of the edits it took back (null for a step that is none of an import's). */
const BACK = Symbol('back');
/** A whole build undone, step by step (#3694); with `to`, a rewind (#3727): only its edits after the last of that step.
 *  soulsimulation/soulsimulation#9881: the world has one list of a creator's edits, the page's among them, and an undo
 *  takes the newest that stands. So the world is asked before each step, and each undo names the edit it means
 *  (soulsimulation/soulsimulation#10541): the build's newest that stands, wherever it lies among the others, which stay
 *  as they are. One of which all stays is counted (`steps_left`) and left. A kit or a world that cannot name one takes
 *  the newest: there the next is sent only while that is the build's, and what went is looked at after each. */
async function undoBuild(build, to, dry) {
  if (seat.grant.actor !== 'creator') return { ok: false, code: 'edit.not-the-creator', detail: 'this home holds a Soul\'s token, not a creator\'s' };
  const its = (e) => e.build === build && !(to !== null && e.step === to), isTo = (e) => e.build === build && e.step === to;
  const what = [];
  let steps = 0, last = null, meant = null, byName = namesUndos(), missed = null, first = null; // `first`: of an import, the number of the first edit undone
  const back = []; // and of all that were
  let gone = null; // the name of the step undone last
  const undone = [], whole = new Set(); // the answers of the steps undone: what each left is said, not the last one's alone; and the steps of which all stays
  const sum = () => ({ [BACK]: back, build, ...(to !== null ? { to } : {}), steps, ...(whole.size ? { steps_left: whole.size } : {}), ...(what.length ? { what: what.join('; ') } : {}), ...leftOfBuild(undone) });
  const words = (e) => `${keptWords(e, rowsOf(copy))}${e.build !== undefined ? ` (build ${e.build}, step ${e.step})` : ''}`;
  const stop = (code, detail, more = {}) => closing({ ok: false, code, sent: last !== null, ...sum(), ...more, detail }, null, { now: true });
  const sofar = () => (steps ? `${steps} of its steps ${steps === 1 ? 'was' : 'were'} undone before that` : 'nothing was undone');
  const onTop = (e) => stop('undo.not-the-build', `newer than what is left of build ${build} is another edit: ${words(e)}; ${sofar()}`, { on_top: words(e) });
  const unread = (a) => stop('undo.unread', `the world did not say which edits stand${a.why ? ` (${a.why})` : ''}, so no undo was sent${steps ? ` after ${steps}` : ''}`, steps ? { goes_on: goesOn(steps, null, gone) } : {});
  const another = (e) => stop('undo.took-another', `an edit came between, and the undo took ${e ? words(e) : 'another edit'}, not ${e && isTo(e) ? `a step after ${to}` : `a step of build ${build}`}`, e ? { took: words(e) } : {});
  const noStep = () => stop('rewind.no-step', `build ${build} has no step ${to} among the edits that stand${steps ? ` now; ${sofar()}` : ''}`);
  if (to !== null) {
    const a = await standing((edits) => edits.some(isTo));
    if (a.never) return undoBuildOwn(build, to, dry);
    if (!a.edits) return unread(a);
    const at = a.edits.findIndex(isTo), after = a.edits.slice(0, Math.max(at, 0)), other = after.find((e) => !its(e));
    if (at < 0) return noStep();
    if (other && !byName) return onTop(other);
    if (dry) { const its_ = after.filter(its); return closing({ ok: true, dry: true, build, to, steps: its_.length, would: its_.map((e) => e.step).reverse(), ...(other ? { on_top: words(other), note: 'newer than that step is another edit: it stays, where the world can tell which edit an undo means; else nothing is undone' } : {}) }, null, { now: true }); }
  }
  // by name: the build's newest of what stands (after `to`), but for those of which all stays
  const nextOf = (edits) => (to !== null ? edits.slice(0, Math.max(edits.findIndex(isTo), 0)) : edits).find((e) => its(e) && !whole.has(e.first));
  for (;;) {
    const a = await standing((edits) => (to !== null ? edits.some(isTo) : byName ? !!nextOf(edits) : edits.length > 0)), top = byName ? a.edits && nextOf(a.edits) : a.edits?.[0];
    if (a.never && !last) return undoBuildOwn(build, to, dry);
    if (!a.edits) return unread(a);
    // the last undo did not say what it took, and the edit it meant still stands
    if (meant !== null && a.edits.some((e) => e.first === meant)) { steps--; back.pop(); return another(null); }
    if (to !== null && !a.edits.some(isTo)) return noStep(); // undone on the page since: a rewind to it would go too far
    if (byName && !top) {
      if (last || to !== null) break;
      return stop('undo.no-step', `no step of build ${build} is among the edits that stand`);
    }
    if (!top || !its(top)) {
      if (to !== null ? isTo(top) : steps && !top) break;
      const left = await standing((edits) => edits.some(its));
      if (!left.edits) return unread(left);
      if (left.edits.some(its)) return onTop(top);
      if (steps) break;
      return stop('undo.no-step', `no step of build ${build} is among the edits that stand`);
    }
    const one = await editOnce({ op: 'undo', ...(byName ? { of: top.first } : {}) });
    if (byName && one.code === 'undo.cannot-name') { byName = false; continue; } // a world from before: nothing was done
    // it was undone from elsewhere between the question and the undo, and nothing was taken: what stands is asked again
    if (one.code === 'undo.not-kept' && missed !== top.first) { missed = top.first; continue; }
    last = one;
    if (!last.ok) return { ...last, ...sum(), stopped_at: top.step, goes_on: goesOn(steps, top.step, gone, last.code !== 'edit.unanswered') };
    undone.push(last);
    first = editOf(top.step) ?? first;
    if (last.stands) { whole.add(top.first); continue; }
    const went = last[TURNED];
    if (went && !its(went)) return another(went);
    meant = went ? null : top.first;
    if (last.what) what.push(last.what);
    steps++;
    gone = top.step;
    back.push(editOf(top.step));
  }
  const { stands: _, ...end } = last ?? {};
  // the world keeps for undo what was made since its last start, which an import may have stopped before and gone on after
  const before = to === null && first > 1 ? { edits_before: first - 1, note: [end.note, `the first ${first === 2 ? 'edit of this import is' : `${first - 1} edits of this import are`} no longer among those the world can undo: taken back before, or made before its last start, and then what ${first === 2 ? 'it' : 'they'} brought stands`].filter(Boolean).join('; ') } : {};
  return last ? { ...end, ...(whole.size ? { undone: steps > 0 } : {}), ...sum(), ...before } : closing({ ok: true, ...sum() }, null, { now: true });
}
/** What an undo of several steps that stopped says of the rest (soul#849): it is asked step by step, and goes on where it stopped. */
const goesOn = (steps, at, gone, known = true) => `${steps ? `${steps} of its steps ${steps === 1 ? 'is' : 'are'} undone, ${gone} last` : `none of its steps ${known ? 'is' : 'before that was'} undone`}${at === null ? '' : known ? `; ${at} is not` : `; of ${at} it is not known yet`}, and all that is older stands: the same command goes on from there`;
/** `undoBuild` in a world that cannot say which edits stand: by the edits this daemon sent. The answer says so. */
async function undoBuildOwn(build, to, dry) {
  const own = (a) => ({ ...a, note: [a.note, 'this world does not say which edits stand, so only those sent from here were counted: one made on the page may have gone instead'].filter(Boolean).join('; ') });
  const newest = () => (state.edits ??= { done: [], undone: [] }).done.at(-1);
  const done = state.edits?.done ?? [];
  if (to !== null) {
    const at = done.findLastIndex((e) => e.build === build && e.step === to);
    if (at < 0) return closing(own({ ok: false, code: 'rewind.no-step', sent: false, detail: `build ${build} has no step ${to} among this daemon's edits` }), null, { now: true });
    const after = done.slice(at + 1);
    if (after.some((e) => e.build !== build)) return closing(own({ ok: false, code: 'undo.not-the-build', sent: false, detail: `an edit that is not build ${build}'s came after step ${to}: undo it first` }), null, { now: true });
    if (dry) return closing(own({ ok: true, dry: true, build, to, steps: after.length, would: after.map((e) => e.step) }), null, { now: true });
  }
  if (!done.some((e) => e.build === build)) return closing(own({ ok: false, code: 'undo.no-step', sent: false, detail: `no step of build ${build} is among this daemon's edits` }), null, { now: true });
  if (newest()?.build !== build) {
    return closing(own({ ok: false, code: 'undo.not-the-build', sent: false, detail: `the newest edit is ${newest()?.build ? `build ${newest().build}'s` : 'not a build\'s'}` }), null, { now: true });
  }
  let steps = 0, last = null;
  let gone = null, at = null;
  const what = [], undone = [], back = [];
  while (newest()?.build === build && !(to !== null && newest().step === to)) {
    const step = newest().step;
    last = await editOnce({ op: 'undo' });
    if (!last.ok) { at = step; break; }
    undone.push(last);
    if (last.what) what.push(last.what);
    steps++;
    gone = step;
    back.push(editOf(step));
  }
  if (!last) return closing(own({ ok: true, build, to, steps: 0 }), null, { now: true });
  return own({ ...last, [BACK]: back, ok: last.ok, build, steps, ...(what.length ? { what: what.join('; ') } : {}), ...leftOfBuild(undone), ...(to !== null ? { to } : {}), ...(at === null ? {} : { stopped_at: at, ...(last.code === 'edit.unanswered' ? {} : { goes_on: goesOn(steps, at, gone) }) }) });
}

/** `stood`: an import's, what stands here already of its file (`plan.stoodHere`). */
function batchOf(ops, claim, meant, stood) {
  if (!Array.isArray(ops) || ops.length === 0) throw Object.assign(new Error('ops: a list of operations'), { code: 'edit.batch' });
  // #8466: the pinned kinds are read only for a kind not named in full (reading them takes 25 to 30 ms on Eden): a
  // full name is the world's to judge either way (`fullKind`)
  let pins;
  const kinds = () => (pins ??= pinned());
  const um = (at) => (Array.isArray(at) ? at.map((n) => Math.round(Number(n) * 1000)) : undefined);
  // #3695: a move that must land to the micrometre (a thing lifted with the ground) gives its position as `atUm`.
  // A place may name the kind a define of the same batch makes, by that define's name: `kind: { defined: n }`.
  // soulsimulation/soulsimulation#11484: or by its own name, which means the one of this batch before any the world has;
  // where the world has one of the name too, `meant` says which it was
  const defines = ops.flatMap((o, at) => (o?.op === 'define' ? [{ at, name: o.name ?? 1, full: definedKind(o) }] : [])), defined = new Map(defines.map((d) => [d.name, d.full]));
  const ofThese = (k, at) => {
    const full = defines.length ? definedInList(defines, k, at) : undefined;
    if (full && meant) { const names = Object.keys(kinds()), plain = full.split('@')[0]; if (names.some((n) => n !== full && n.split('@')[0] === plain)) meant.set(plain, shortOf(full, [...new Set([...names, full])])); }
    return full;
  };
  const kindOf = (k, at) => (k && typeof k === 'object' && 'defined' in k ? defined.get(k.defined) ?? String(k.defined)
    : ofThese(k, at) ?? (typeof k === 'string' && k.includes('@') && !isPiece(k) ? k : Object.keys(kinds()).length ? fullKind(kinds(), k, meant) : k));
  const through = throughOf(ops);
  const list = ops.map(({ atUm, through: _, ...o }, i) => (o?.op === 'define' ? definition(o) : { ...o, ...(o.kind !== undefined ? { kind: kindOf(o.kind, i) } : {}), ...(o.at ? { at: um(o.at) } : {}), ...(atUm ? { at: atUm.map(Number) } : {}) }));
  return JSON.stringify(claim === undefined && !stood && !through.length ? list : { ...(claim === undefined ? {} : { claim: String(claim) }), ...(stood ? { stood } : {}), ...(through.length ? { through } : {}), ops: list });
}

/** The fields not brought, by the kind they are of: the names are the file's. */
const fieldsSaid = (by) => Object.fromEntries([...[...by].slice(0, KINDS_SAID).map(([k, n]) => { const at = k.lastIndexOf(' '); return [`${cleanName(k.slice(0, at), 64)}${k.slice(at)}`, n]; }), ...(by.size > KINDS_SAID ? [['more fields', by.size - KINDS_SAID]] : [])]);
/** How far an import got: its edits, what it placed and set, and what it did not bring over. */
const summary = (plan, edits, started) => ({
  edits, placed: plan.counts.placed, set: plan.counts.set, matched: plan.counts.matched, seconds: Math.round((performance.now() - started) / 100) / 10,
  linked: plan.counts.linked,
  ...(plan.counts.links ? { links_not_brought: plan.counts.links } : {}),
  ...(plan.counts.dropped ? { fields_not_brought: fieldsSaid(plan.counts.droppedFields) } : {}),
});

/** World time now: the copy's clock mapping (E7b), else the machine's clock, as a world without a mapping runs on it
 *  (`worldd::answers::now`). For the creator's weather end and strike time (#3695). */
/** soulsimulation/soulsimulation#8471: a creator's daemon loads the land verbs (terrain/land.mjs, about 90 ms) once it
 *  listens, not at its first land edit; a load that fails is said by that edit, as before. */
export const preloadLand = () => import('../creator/terrain/land.mjs').catch(() => {});
export const worldNowOrReal = () => worldNow(clockOf(copy)) ?? Date.now() * 1000;

/** #3728: today's furnish recipes on the copy (`creator/furnish.mjs`), as one edit, checked on the copy under the
 *  edit's claim (#3701). */
function furnishBatch(w, claim) {
  const out = furnishOps(viewOf(copy).nodes, w.ref, { style: w.style, without: w.without, kinds: pinned(), entries: kindsIn(kindsDir(home, seat.world)) });
  if (out.ok === false) return out;
  return checkedFurnish(out, (ops) => checkedInParts(ops, (some) => JSON.parse(wire.editCheck(copy, batchOf(some, claim), kindsText()))));
}

/** The kind whose record a definition holds (`hex`, its field 2), or that it asks for by name, `namespace:name`; '' for one that can't be read. */
const kindOfRecord = (hex) => { const asked = /^([\w.-]+:[\w./-]+)@1220[0-9a-f]{64}$/.exec(textOf({ hex }))?.[1]; if (asked) return cleanName(asked, 64); try { return cleanName(JSON.parse(Buffer.from(String(hex), 'hex').toString('utf8')).kind); } catch { return ''; } };
/** The kinds a file defines that this world would not take, `[{ kind, id, code, detail }]`, `id` the definition's in the file:
 *  a rule for new definitions that came after a kind was made refuses it here, where the world it stands in still keeps it. */
function kindsRefused(nodes) {
  const own = String(wire.definitionKind?.() ?? '').split('@')[0], out = [];
  for (const n of own ? nodes : []) {
    const record = n.fields?.[2]?.hex;
    if (String(n.kind).split('@')[0] !== own || typeof record !== 'string') continue;
    const d = JSON.parse(wire.defineName(Buffer.from(record, 'hex').toString('utf8')));
    if (!d.ok) out.push({ kind: kindOfRecord(record) || n.id, id: n.id, code: d.code, detail: wordsSaid(d.detail ?? d.code) });
  }
  return out;
}
/** A rule's or the world's own words about something of a file: they may name parts of it as they are written there, which whoever
 *  made the file chose. Quoted and cut, so none of it reads as said by this client. */
const wordsSaid = (v) => saidWords(cleanName(v, 300));
const refusedSaid = (list) => `${list.slice(0, 3).map((k) => `${nameSaid(k.kind)} (${k.id}): ${k.detail}`).join('; ')}${list.length > 3 ? `; and ${list.length - 3} more in \`kinds\`` : ''}`;

/** What the world says of a thing the edit places where another stands: which place, and the other, a place of the edit too or a thing by
 *  its id (never read from a name). */
const THROUGH = /^the edit's place (\d+) would stand through (?:the edit's place (\d+)|.*\(([0-9a-f]{32}-\d+)\)) at \([^()]*\) m(?:;|$)/;
/** The line of a world's kinds text by which it takes an edit that brings things in as they stood in another world (engine `TAKES_STOOD`). */
const TAKES_STOOD = '# souls-edit-as-it-stood';
/** The answer of a world that takes every edit, for an import that is only looked at (`--dry`): it is counted as one that is sent. */
const taken = () => { let n = 0; return ({ ops }) => ({ ok: true, names: Object.fromEntries(ops.filter((o) => o.op === 'place' || o.op === 'link').map((o) => [o.name, `${'0'.repeat(32)}-${++n}`])) }); };
/** What the world answers when somebody stands, lies or works where an import's thing would go. */
const SOMEBODY = new Set([...IN_THE_WAY, 'edit.body-support-changed', 'edit.in-the-swing']);
/** And when bodies or things there changed while it looked: that passes. */
const MEANWHILE = new Set(['edit.body-stale', 'edit.stale']);
/** And what it answers when it did not judge the edit at all: its line of edits is full, or what it judges them by is not there now. It is
 *  asked again as MEANWHILE is, and what went in stands: the undo that would take it back waits in the same line. */
const UNJUDGED = new Set(['edit.checker-busy', 'edit.no-checker', 'edit.creator-not-read-yet', 'edit.class-unchecked', 'edit.map-unchecked', 'edit.planned-ahead']);
const passes = (code) => MEANWHILE.has(code) || UNJUDGED.has(code), aMoment = () => new Promise((ok) => setTimeout(ok, AGAIN_AFTER));
/** The most questions one import asks before its first edit and for how long, ms; the most things it names; and how often and after how long
 *  an edit is asked for again when somebody came into its way or something changed meanwhile. */
const ASKED_MOST = 64, ASKED_WITHIN = 60_000, WAY_SAID = 10, AGAIN_MOST = 5, AGAIN_AFTER = 1000;
/** soulsimulation/soulsimulation#11240: who is in the way of what `plan` brings, before anything of it goes in: the world judges an edit
 *  that is only checked as it would make it, by the bodies as they are, and changes nothing. It is asked of all that goes in and on what
 *  stands here; what goes in those things comes with them. One it refuses for another reason is left out of the question and gets its answer
 *  with its edit. → `[{ node, code, detail }]`; empty too when this kit or world cannot be asked. */
async function inTheWay(plan, stood) {
  const found = [], lists = [plan.ahead()], until = performance.now() + ASKED_WITHIN;
  let stale = 0;
  for (let asked = 0; lists.length && asked < ASKED_MOST && found.length < WAY_SAID && performance.now() < until; asked++) {
    const some = lists.pop();
    if (!some.length) continue;
    const { ops, of, went } = plan.trial(some), now = some.slice(0, went);
    if (!went) { lists.push(some.slice(1)); continue; } // too large for one edit
    if (went < some.length) lists.push(some.slice(went));
    const a = await answer({ op: 'edit', check: true, land: 'kept', ops, ...stood });
    if (a.ok) continue;
    if (a.code === 'edit.not-as-it-stood') { stood = {}; lists.push(now); continue; }
    if (['edit.unanswered', 'agent.replaced', ...NOT_ITS_WORD].includes(a.code) || (a.sent === false && ['edit.check-unavailable', 'edit.no-copy', 'edit.no-connection'].includes(a.code))) return found;
    if (passes(a.code)) { if (stale++ < AGAIN_MOST) { await aMoment(); lists.push(now); } else if (UNJUDGED.has(a.code)) return found; continue; }
    const node = of[a.op] ?? (now.length === 1 ? now[0] : null);
    if (!node) { const half = now.length >> 1; lists.push(now.slice(half), now.slice(0, half)); continue; }
    if (SOMEBODY.has(a.code)) found.push({ node, code: a.code, detail: a.detail });
    lists.push(now.filter((n) => n !== node));
  }
  return found;
}
/** Whether an import that ended with `made` was refused by the world, so that the same command would be refused again; not when nobody
 *  answered or could be asked: then it goes on. */
const refusedIt = (made) => !made.ok && !made.in_the_way && !['edit.unanswered', 'edit.no-connection', 'edit.no-copy', 'import.record', 'agent.replaced', 'token.refused', ...UNJUDGED, ...NOT_ITS_WORD].includes(made.code) && !/^(?:intent|edit\.bulk|upload)[.-]/.test(made.code);
/** Takes back what an import made: as the build its edits are steps of, or, in a build of the creator's own, the edits `firsts` of this run,
 *  the newest first. → whether nothing of it is left, how many edits went, and what the world says stays. */
async function takenBack(build, firsts, stood, record) {
  if (build) {
    const a = await undoBuild(build, null, false);
    importUndone(home, build, (a[BACK] ?? []).filter((n) => n !== null));
    return { whole: a.ok && !a.edits_before && !a.steps_left && !a.stays?.length, steps: a.steps ?? 0, ...Object.fromEntries(['stays', 'stays_more', 'note'].filter((k) => a[k] !== undefined).map((k) => [k, a[k]])), ...(a.ok ? {} : { why: a.detail ?? a.code }) };
  }
  const undone = [];
  for (const of of firsts.toReversed()) {
    const a = of === undefined ? { code: 'undo.cannot-name' } : await editOnce({ op: 'undo', of });
    if (a.ok) record.back(); // what it set is to be set again
    if (!a.ok) return { whole: false, steps: undone.length, ...leftOfBuild(undone), why: a.detail ?? a.code };
    undone.push(a);
  }
  const left = leftOfBuild(undone);
  return { whole: !stood && !left.stays?.length, steps: undone.length, ...left };
}
/** #3728: an import plan's edits, one at a time, each answered before the next is planned. The first refusal stops
 *  it, and says how far it got. Each edit goes under the claim, the build and the step `under` names, if any, as
 *  any edit does (#3701, #3694). With `record` it is an import: nothing goes in while somebody is in its way. */
async function runPlan(plan, under = {}, record = null, ask = answer) {
  const named = { ...Object.fromEntries(['claim', 'build', 'step'].filter((k) => under[k] !== undefined).map((k) => [k, under[k]])), ...(under.land === 'kept' ? { land: 'kept' } : {}) };
  // things of one file may stand through each other, as they did there: a world from before takes no such edit, nor one under a claim
  let asItStood = !!record && under.claim === undefined && kindsText().split('\n').includes(TAKES_STOOD);
  const step = () => (typeof under.step === 'function' ? { step: under.step() } : {});
  const started = performance.now();
  let edits = 0;
  const made = []; // their answers, for what the world says beside its receipts
  let seen = record?.seen;
  const asks = (ops) => (sequence) => {
    try { record.asks({ sequence, actor: actorHere(), seen, rows: rowsAsked(ops, plan.names()), sets: setsAsked(ops) }); return null; } catch (e) { return { code: e.code ?? 'import.record', detail: e.message }; }
  };
  const way = record ? await inTheWay(plan, asItStood ? { stood: plan.stoodHere() } : {}) : [];
  if (way.length) return { ok: false, code: way[0].code, in_the_way: way, detail: wordsSaid(way[0].detail ?? way[0].code), ...summary(plan, 0, started) };
  let again = null, tries = 0; // an edit to be asked for once more as it is
  for (let ops; (ops = again ?? plan.next());) {
    again = null;
    const stood = asItStood && ops.some((o) => o.op === 'place') ? { stood: plan.stoodHere() } : {};
    const a = await ask({ op: 'edit', ops, ...named, ...step(), ...(record ? { going: asks(ops), ...stood } : {}) });
    if (record && a.code !== 'edit.unanswered') {
      // not written down, it is asked again of the world when the import goes on: nothing is lost by it
      try { record.took(a.ok ? Object.fromEntries([...plan.names()].map(([name, src]) => [src, a.names?.[name]]).filter(([, id]) => id)) : null); } catch { /* as said */ }
      if (a.ok) { seen = highest(Object.values(a.names ?? {}), seen); record.edits = edits + 1; }
    }
    // somebody came by since, or something changed: that is given a moment to pass
    if (record && (SOMEBODY.has(a.code) || passes(a.code)) && tries++ < AGAIN_MOST) { await aMoment(); again = ops; continue; }
    if (record && a.code === 'edit.too-many-operations' && plan.fewer()) continue;
    const inWay = record && a.code === 'edit.overlaps-thing' ? THROUGH.exec(String(a.detail)) : null;
    if (inWay && plan.leave(Number(inWay[1]), inWay[2] ? Number(inWay[2]) : inWay[3])) continue;
    if (record && a.code === 'edit.off-ground' && plan.narrow()) continue;
    if (record && a.code === 'edit.child-not-admitted' && plan.unheld(ops[a.op]?.name)) continue;
    // only the world's own creator may: a helper's import goes in as any edit does
    if (stood.stood && a.code === 'edit.not-as-it-stood') { asItStood = false; plan.offer(); continue; }
    // a definition refused by a rule this client's kit lacks: its kind is named
    const kind = String(a.code).startsWith('kind.') ? kindOfRecord(ops[a.op]?.fields?.[2]?.hex) : '';
    if (!a.ok) return { ok: false, code: a.code, op: a.op, detail: `edit ${edits + 1} was ${a.code === 'edit.unanswered' ? 'not answered' : 'refused'} (${ops.length} operations, ${kind ? `at the kind ${nameSaid(kind)}` : `the first ${ops[0].op} ${ops[0].kind ?? ops[0].type ? nameSaid(String(ops[0].kind ?? ops[0].type).split('@')[0]) : ops[0].node}`}); ${edits} edits were made${a.detail ? `: ${record ? wordsSaid(a.detail) : a.detail}` : ''}`, ...summary(plan, edits, started), ...noteOf(made), [FIRST]: made.map((a) => a[FIRST]), [MADE]: made };
    plan.took(a.names);
    made.push(a);
    edits++;
    tries = 0;
  }
  return { ok: plan.left() === 0, ...(plan.left() ? { code: 'import.unplaced', detail: `${plan.left()} nodes or links name a parent, support, end or door that was not placed` } : {}), ...summary(plan, edits, started), ...noteOf(made), ...housesOf(made), [FIRST]: made.map((a) => a[FIRST]), [MADE]: made };
}
/** On the answer of `runPlan`: the answers of its edits. */
const MADE = Symbol('made');
/** What a `clone` answers, `out` of `runPlan` for the plan `c`: its copies and where they stand, or how many stand of one that stopped. */
function clonedSaid(out, c, one) {
  const copies = c.copies.map((id) => c.plan.ids.get(id) ?? null), stand = copies.filter((id) => id !== null).length, n = copies.length;
  if (out.ok) { const { matched: _, set, linked, ...more } = out; return { ...more, ...(set ? { set } : {}), ...(linked ? { linked } : {}), did: c.says, copies, ...standsOfAll(out[MADE], copies) }; }
  if (!stand) return out;
  // of an edit nobody answered it is not known whether one more undo is needed
  const they = n === 1 ? 'it' : 'them', back = out.code === 'edit.unanswered' ? `, and nobody knows whether all that is in ${they} came: \`undo --list\` shows it` : `, without all that is in ${they}: \`undo\`${one ? '' : `, ${out.edits} time${out.edits === 1 ? '' : 's'},`} takes ${they} back`;
  return { ...out, copies, detail: `${out.detail}. ${stand} of the ${n} ${n === 1 ? 'copy stands' : 'copies stand'}${back}` };
}

/** What the answers `made` say of houses: the ground levelled for them, and those nobody can walk into. */
function housesOf(made) {
  const lands = [...new Set(made.map((a) => a.land).filter(Boolean))], shut = made.flatMap((a) => a.no_way_in ?? []), more = made.reduce((n, a) => n + (a.no_way_in_more ?? 0), Math.max(0, shut.length - SHUT_NAMED));
  return { ...(lands.length ? { land: lands.join('; ') } : {}), ...(shut.length ? { no_way_in: shut.slice(0, SHUT_NAMED) } : {}), ...(more ? { no_way_in_more: more } : {}) };
}

/** soulsimulation/soulsimulation#11040: what a copy of a world whose weather comes from a rule of its creator's is without, and
 *  how it is added (`worldd addon`). */
const ruleAdded = ({ name }) => `Only a world on your own computer runs such a rule: \`worldd addon --dir <the world's folder> --weather ${name}.wasm\` adds it, with the file from whoever made that world`;

/** The most of an export an import reads, as the copy at home does (`v2/tools/dev/export-file.mjs`). */
const IMPORT_MOST = 400 << 20;
/** The most bytes of looks one import adds to a world: they stand on its ground, and everyone who looks at it reads them. */
const LOOKS_MOST = 4 << 20;
const inMB = (bytes) => `${Math.ceil(bytes / (1 << 20))} MB`;
/** Who this world numbers these edits for: another login's numbers are others. */
const actorHere = () => `${Buffer.from(scope).toString('hex')}-${seat.grant.counter}`;
const KINDS_SAID = 50; // the most kinds of a file an answer lists
const kindsSaid = (by) => { const all = Object.entries(by); return Object.fromEntries([...all.slice(0, KINDS_SAID).map(([kind, n]) => [cleanName(kind, 64), n.length ?? n]), ...(all.length > KINDS_SAID ? [['more kinds', all.length - KINDS_SAID]] : [])]); };
const REACHED_WITHIN = 20_000;
const UNREACHED = 'this world is not reached now';
let importing = null; // the record of the import under way
/** What a gateway answers by itself (engine `gatewayd/src/world_link.rs`), late: the edit went out, and may be made yet. */
const LATE = ['act.timed-out', 'intent.expired'];
/** Another client of this creator had the number: the world keeps one numbering for all of them, and took nothing of this one. */
const NOT_TAKEN = ['intent.seq-in-use', 'intent.stale-seq'], NUMBERED_MOST = 4;
const NOT_ITS_WORD = [...LATE, 'world.restarting', 'agent.slow-down'];
const SAYS_NOTHING = ['intent.stale-seq', 'agent.replaced', ...NOT_ITS_WORD]; // of the edit, as an answer to `askAgain`
const NOWHERE = `${'0'.repeat(32)}-0`; // an id no world gives
/** Whether `a` tells nothing of the edit: none came, or a gateway's own word while the world is away or silent. A world
 *  that ends one for its time says so by the same name, and nothing of it is done: of these two reasons (no other) its
 *  answer has a version, and a gateway's own has none. `asked`: the answer to `askAgain`. */
const noWord = (a, asked = false) => !a || (a.answer !== 1 && (asked ? SAYS_NOTHING : LATE).includes(a.reason) && !byWorld(a));
const byWorld = (a) => LATE.includes(a.reason) && Boolean(a.version), ENDED = 'the world ended it for its time: nothing of it was done';
/** Whether `a`, the answer to `askAgain`, refuses the question itself: the edit never came, or the world had it open when it
 *  was started again and takes nothing else under its number. Nothing of it was done, and it can never come any more. */
const neverCame = (a) => a?.answer !== 1 && (a?.reason === 'intent-key-reused' || (a?.reason === 'edit.node-unknown' && (!a.detail || String(a.detail).includes(NOWHERE))));
const NOT_DONE = 'nothing of this edit was done, and it can\'t come any more';
const unknown = (a) => (a?.reason === 'intent.stale-seq' ? { detail: 'the world has answered newer edits since and keeps this one\'s answer no longer', fix: 'look whether it stands before you send it again: `undo --list` gives your edits that stand, newest first' }
  : { detail: 'it is not known yet whether it was done: the world has not said' });
/** Until the world is reached again, `most` ms at the longest. */
async function reached(most) { for (const end = performance.now() + most; !daemon.signedIn && performance.now() < end;) await new Promise((ok) => setTimeout(ok, 250)); }
/** `trace --edit <n>`: what became of the edit sent under the number `n` of an answer that said it is not known. */
async function outcomeSaid(sequence) {
  if (seat.grant.actor !== 'creator') return { ok: false, code: 'edit.not-the-creator', detail: 'this home holds a Soul\'s token, not a creator\'s' };
  if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > state.sequence) return { ok: false, code: 'trace.no-edit', local: true, detail: 'no edit went from here under that number' };
  const say = (x) => closing({ ...x, sequence }, null, { now: true });
  if (!daemon.signedIn || !daemon.copyVersion) return say({ ok: false, code: 'edit.unanswered', detail: `${UNREACHED}; ${unknown(null).detail}` });
  const got = new Promise((ok) => {
    const t = setTimeout(() => { editsWaiting.delete(sequence); ok(null); }, EDIT_WITHIN);
    editsWaiting.set(sequence, (a) => { if (a?.reason === 'intent.seq-in-use') return; clearTimeout(t); editsWaiting.delete(sequence); ok(a); });
  });
  askAgain(sequence);
  const a = await got;
  if (neverCame(a)) return say({ ok: false, code: 'edit.not-done', detail: NOT_DONE });
  if (noWord(a, true)) return say({ ok: false, code: 'edit.unanswered', ...unknown(a) });
  return say(a.answer === 1 ? { ok: true, done: true, names: a.names ?? {} } : { ok: false, code: a.reason ?? 'edit.refused', done: false, ...(a.op !== undefined ? { op: a.op } : {}), ...(a.detail ? { detail: a.detail } : byWorld(a) ? { detail: ENDED } : {}) });
}
/** Sends something that changes nothing, under the number of an edit nobody answered (`outcomeOf`). */
function askAgain(sequence) {
  const bytes = wire.wireEdit(scope, seat.grant.counter, true, BigInt(sequence), unhex(daemon.copyVersion), JSON.stringify([{ op: 'remove', node: NOWHERE }]));
  const waiter = editsWaiting.get(sequence);
  if (waiter) waiter.asks = true;
  if (state.unanswered) state.unanswered = state.unanswered.filter((s) => s !== sequence);
  send(bytes, sequence, 1);
}
/** What became of an edit sent as `sequence` and not answered here: something that changes nothing is sent under the same
 *  number, and the world answers a number once. So this is that edit's own answer, now or when it is done, or, when it
 *  never came, the refusal of this one, and it can never come any more. → its `names`, null when it was not made, `{ old: true }`
 *  when the world keeps that answer no longer, `{ why }` when nobody can say now. */
async function outcomeOf(sequence, again = false) {
  if (!daemon.signedIn || !daemon.copyVersion) return { why: UNREACHED };
  const got = new Promise((ok) => {
    const t = setTimeout(() => { editsWaiting.delete(sequence); ok(null); }, EDIT_BULK_WITHIN);
    editsWaiting.set(sequence, (a) => { clearTimeout(t); editsWaiting.delete(sequence); ok(a); });
  });
  askAgain(sequence);
  const a = await got;
  // a world can keep `act.timed-out` as its own last word for a number: said twice, what stands is looked at instead
  if (a && a.answer !== 1 && LATE.includes(a.reason)) return again ? { old: true } : outcomeOf(sequence, true);
  if (!a || ['intent.seq-in-use', 'agent.replaced', ...NOT_ITS_WORD].includes(a.reason)) return { why: 'the world did not say yet whether the last edit of this import was made' };
  return a.answer === 1 ? { names: a.names ?? {} } : a.reason === 'intent.stale-seq' ? { old: true } : null;
}
/** Settles the edit an earlier run asked and had no answer for; why it cannot be, or null. */
async function settled(record) {
  const ask = record.asked();
  if (!ask) return null;
  const was = ask.actor === actorHere() ? await outcomeOf(ask.sequence) : { old: true };
  if (was?.why) return was.why;
  // its answer names what it made by the edit's own names, which count from 1 in the order of its rows
  if (was?.names) record.took(Object.fromEntries(ask.rows.map(([src], k) => [src, was.names[k + 1]]).filter(([, id]) => id)));
  else { if (was && (await ageAfter({ newer: true })).stale) return UNREACHED; record.took(was ? foundIn(ask, exportOf(copy, { tiles: false }).nodes) : null); }
  return null;
}
/** The record of a kind: the file's own definition of it, else its world's entry in this home; undefined when neither has it. */
function recordOfKind(nodes) {
  const held = kindsIn(kindsDir(home, seat.world)), made = new Map(nodes.filter((n) => n.fields?.[1] && n.fields?.[2]?.hex).map((n) => [n.fields[1], n.fields[2].hex]));
  return (kind) => {
    if (made.has(kind)) try { return JSON.parse(Buffer.from(made.get(kind), 'hex').toString('utf8')); } catch { /* no record of its own */ }
    return held[String(kind).split('@')[0]];
  };
}
/** Half the width and depth of a kind and its height, µm, by its record (`recordOfKind`); null when that doesn't say. */
function halves(entry) {
  return (kind) => {
    const b = entry(kind)?.geometry?.bounds_mm;
    return Array.isArray(b) && b.length === 3 && b.every(Number.isFinite) ? [b[0] * 500, b[2] * 500, b[1] * 1000] : null;
  };
}
/** #3728, soulsimulation/soulsimulation#10986: a file's nodes into this world, one edit at a time (each answered before the
 *  next is planned, so a level's places name the nodes the level above became). What this world cannot take is said before
 *  the first; stopped for any reason, the same command goes on. */
async function importFile(req) {
  // land, looks and kinds are the world's own and in no claim's area, so no part of a file is begun on under one
  if (req.claim !== undefined) return { ok: false, code: 'import.under-claim', sent: false, detail: 'only the world\'s own creator imports a file, from their own seat and under no claim: its land, looks and kinds belong to the whole world. Nothing changed' };
  const from = String(req.file ?? '');
  let bytes, file, plan, record, says, ruleLeft, ruleHere; // the weather rules of the file's world, where this one has not the same, and of this one
  try {
    const { size } = statSync(from);
    if (size > IMPORT_MOST) return { ok: false, code: 'import.too-large', sent: false, detail: `the file is ${inMB(size)}, and an import takes at most ${inMB(IMPORT_MOST)}. Nothing changed` };
    bytes = readFileSync(from);
    file = checkFile(JSON.parse(bytes.toString('utf8')));
  } catch (e) { return { ok: false, code: e.code === 'import.format' ? e.code : 'import.file', sent: false, detail: e instanceof SyntaxError ? 'the file is not JSON' : String(e.message ?? e).slice(0, 200) }; }
  // a client started by this command, as after one that ended, has the world a moment later
  for (const end = performance.now() + REACHED_WITHIN; (await ageAfter()).stale && performance.now() < end;) await new Promise((ok) => setTimeout(ok, 250));
  if (!daemon.copyVersion) return { ok: false, code: 'edit.no-copy', detail: 'no copy of the world yet' };
  const again = (more) => `the same command goes on from there${more ? `, and ${more}` : ''}`;
  try {
    record = importing = recordOf(home, seat.world, bytes);
    // begun before: what stands of it is read in the copy, so the copy is the world's as it is now
    const why = await settled(record) ?? (record.begun() && (await ageAfter({ newer: true })).stale ? UNREACHED : null);
    if (why) return { ok: false, code: 'import.unsettled', sent: false, detail: `${why}, so nothing more was sent. What this import placed before stands, and ${again()}` };
    const target = exportOf(copy);
    const { liftOf: heightsOf } = await import('../creator/named.mjs'), kinds = pinned(), apart = ownNames(file, target, { pinned: Object.keys(kinds), nameOf: (entry) => { try { return definedKind({ entry }); } catch { return null; } } });
    file = apart.file;
    const entry = recordOfKind(file.nodes), half = halves(entry), unboxed = (kind) => standsUnboxed(entry(kind)), slotsIn = (all) => Object.entries(all).map(([k, of]) => [k.split('@')[0], new Set(Object.keys(of?.slots ?? {}).map(Number))]);
    const known = knownHeld(), slots = new Map([...slotsIn(knownHere(known, [...known.values()].map((k) => k.full))), ...slotsIn(kinds)]);
    plan = importOf(file, target, { pinned: Object.keys(kinds), slots: (kind) => slots.get(kind) ?? null, known, definition: wire.definitionKind?.(), without: req.without === true, land: req.land === true, over: req.over === true, had: record, half, unboxed,
      heights: { here: await heightsOf(target), there: await heightsOf(file) } });
    const renamed = Object.entries(apart.renamed);
    if (renamed.length) Object.assign(plan.said, { renamed: Object.fromEntries(renamed.slice(0, KINDS_SAID).map((of) => of.map((k) => cleanName(k, 64)))), ...(renamed.length > KINDS_SAID ? { more_renamed: renamed.length - KINDS_SAID } : {}) });
    says = () => keptSaid(plan, file, target, (flag) => `god import ${commandPath(from)} ${flag}`);
    [ruleLeft, ruleHere] = [file, target].map((w) => weatherRuleOf(w.nodes));
    if (ruleLeft?.name === ruleHere?.name && ruleLeft?.program === ruleHere?.program) ruleLeft = null;
    record.seen = highest(target.nodes.flatMap((n) => [n.id, ...(n.links ?? []).map((l) => l.id)]));
  } catch (e) { return { ok: false, code: e.code ?? 'import.format', detail: String(e.message ?? e).slice(0, 200) }; }
  if (plan.missing.length && !plan.said.left_out) {
    const { missing } = plan, many = missing.reduce((n, m) => n + m.things, 0), some = missing.slice(0, 5).map((m) => `${nameSaid(m.kind)} (${m.things})`).join(', ');
    return { ok: false, code: 'import.kind-missing', sent: false, ...(plan.said.no_look ? { no_look: plan.said.no_look.slice(0, KINDS_SAID).map((k) => cleanName(k, 64)) } : {}), kinds: missing.slice(0, KINDS_SAID).map((m) => ({ kind: cleanName(m.kind, 64), things: m.things })), ...(missing.length > KINDS_SAID ? { more_kinds: missing.length - KINDS_SAID } : {}),
      detail: `this world does not have ${missing.length === 1 ? 'a kind' : `${missing.length} kinds`} that ${many === 1 ? 'a thing' : `${many} things`} of the file ${many === 1 ? 'is' : 'are'} of: ${some}${missing.length > 5 ? ', and more in `kinds`' : ''}. Nothing changed` };
  }
  if (plan.loose.length && !plan.said.left_out) {
    const n = plan.loose.length, kinds = Object.groupBy(plan.loose, (x) => cleanName(String(x.kind).split('@')[0], 64));
    return { ok: false, code: 'import.unplaced', sent: false, kinds: kindsSaid(kinds), detail: `${n === 1 ? 'a thing of the file is' : `${n} things of the file are`} in or on something that is not in it. Nothing changed` };
  }
  if (plan.looks_bytes > LOOKS_MOST) return { ok: false, code: 'import.looks-too-large', sent: false, detail: `the looks the file's things are drawn by come to ${inMB(plan.looks_bytes)}, and one import brings at most ${inMB(LOOKS_MOST)}. Nothing changed` };
  const refused = kindsRefused(plan.placing().filter((n) => !n.asked));
  if (refused.length) return { ok: false, code: 'import.kind', sent: false, kinds: refused, detail: `this world does not take ${refused.length === 1 ? 'a kind' : `${refused.length} kinds`} the file defines: ${refusedSaid(refused)}. Nothing changed` };
  if (req.land === true && !plan.land_fits) return { ok: false, code: 'import.land-under-things', sent: false, detail: 'the file\'s land would change the height of the ground under what stands in this world. Nothing changed' };
  if (plan.nowhere.length) {
    const kinds = Object.groupBy(plan.nowhere, (n) => cleanName(String(n.kind).split('@')[0], 64)), some = Object.entries(kinds).slice(0, 5).map(([k, of]) => `${nameSaid(k)} (${of.length})`).join(', ');
    return { ok: false, code: 'import.no-ground', sent: false, kinds: kindsSaid(kinds), detail: `${plan.nowhere.length} of the file's things cannot stand here: this world has no land there, or the ground under a building is too uneven for it: ${some}${Object.keys(kinds).length > 5 ? ', and more in `kinds`' : ''}. Nothing changed` };
  }
  // only looked at: the same plan is run and counted, against a world that takes all of it, and nothing is sent or written down
  const dry = req.dry === true, models = dry ? { sent: [] } : await modelsSent(plan.placing().filter((n) => !n.asked), file.models, modelAllowed, answer);
  if (models.ok === false) return models;
  // all its edits are steps of one build, so one `undo --build` takes back the whole import (soulsimulation/soulsimulation#11065);
  // in a build of the creator's own they are steps of that one
  if (!dry) try { record.matches(plan.matched(), plan.withLand, req.build === undefined ? `import-${Date.now().toString(36)}` : null); } catch (e) { return { ok: false, code: e.code, sent: false, detail: e.message, ...await models.back() }; }
  const before = !dry && record.any(); // an earlier run brought something: a thing, or only what it set
  const build = dry ? null : record.build(), made = await (dry ? runPlan(plan, {}, null, taken()) : runPlan(plan, build ? { ...req, build, step: record.step } : req, record)), { now, of, stood } = plan.stands();
  const { left_out, loads_left, with_the_land, new_kinds, as_released, no_look, ...rest } = plan.said;
  const said = { ...(build && (made.edits || before) ? { undo_all: `god undo --build ${build}` } : {}), ...(stood ? { stood } : {}), ...rest, ...(ruleLeft ? { weather_rule: `The weather of the file's world comes from a rule of its creator, "${ruleLeft.name}", which did not come along: ${ruleLeft.name === ruleHere?.name ? 'this world has another program of that name, and its' : "this world's"} weather is as it was. ${ruleAdded(ruleLeft)}` } : {}), ...(loads_left ? { loads_left: kindsSaid(Object.groupBy(loads_left, (k) => k)) } : {}), ...Object.fromEntries([['new_kinds', new_kinds], ['as_released', as_released], ['left_out', left_out]].filter(([, by]) => by).map(([k, by]) => [k, kindsSaid(by)])), ...(no_look ? { no_look: no_look.slice(0, KINDS_SAID).map((k) => cleanName(k, 64)) } : {}), ...(with_the_land ? { with_the_land: kindsSaid(with_the_land) } : {}), ...(made.edits || made.ok ? says() : {}), ...(plan.looks_new ? { looks: plan.looks_new } : {}), ...(plan.withLand ? { land: true } : {}), ...(made.edits && !build && !dry ? { take_back: `god undo, ${made.edits === 1 ? 'once' : `${made.edits} times`}, before anything else is edited` } : {}) };
  if (dry) return { ok: made.ok, say: cameSaid(plan, true), dry: true, sent: false, ...made, ...said, ...(said.twins ? { twins: said.twins.map(({ new: _, ...t }) => t) } : {}) };
  const asOne = () => keepSet(made[FIRST] ?? [], `the import of ${things(plan.counts.placed + stood)}`, build ?? undefined);
  const oneUndo = !dry && made.edits > 0 && !refusedIt(made) && await asOne(); // refused, it is taken back below: nothing to redo as one
  if (oneUndo && said.take_back) said.take_back = 'god undo, before anything else is edited';
  if (made.ok) { record.end(); return { ok: true, say: cameSaid(plan), ...made, ...said, ...(models.sent.length ? { models: models.sent.length } : {}) }; }
  const unanswered = made.code === 'edit.unanswered', moved = 'the same command, once whoever is there has moved';
  if (made.in_the_way) {
    const { in_the_way: way, code, detail } = made, n = way.length;
    if (!before) record.end();
    return { ok: false, code, say: `${before ? 'Nothing more' : 'Nothing'} of the file came in: somebody is where ${n === 1 ? 'a thing' : `${n === WAY_SAID ? 'at least ' : ''}${n} things`} of it would go (\`in_the_way\`).`, in_the_way: way.map((w) => ({ ...thingSaid(file, w.node), says: wordsSaid(w.detail ?? w.code) })),
      ...(stood ? { stood } : {}), ...(before && build ? { undo_all: `god undo --build ${build}` } : {}), fix: moved, detail: `${detail}. Nothing changed`, ...(stood ? {} : await models.back()) };
  }
  // whole or not at all: refused part of the way, what went in goes again, in one go
  const back = refusedIt(made) && (made.edits || before) ? await takenBack(build, made[FIRST], before, record) : null;
  if (back) {
    const { whole, steps, why, ...left } = back, n = plan.counts.placed + stood, had = n ? `the ${things(n)} that had gone in before were` : 'what it had changed before was';
    if (whole) record.end();
    return { ok: false, code: made.code, say: whole ? `Nothing of the file came in: the world refused a thing of it, and ${had} taken back.` : `The import was refused part of the way, and not all it had brought could be taken back (\`detail\` says why).`,
      taken_back: steps, ...(whole ? {} : left), ...(!whole && build ? { undo_all: `god undo --build ${build}` } : {}), ...(SOMEBODY.has(made.code) ? { fix: moved } : {}),
      detail: `${made.detail}. ${whole ? 'All of that was taken back, and nothing changed' : why ? `Taking it back stopped: ${wordsSaid(why)}` : before && !build ? 'What an earlier run of this import brought stands' : 'What was changed since it came in stays'}`, ...(whole ? await models.back() : models.sent.length ? { models: models.sent.length } : {}) };
  }
  // refused before anything was built: the models go too; an edit nobody answered may have gone in, so its models stay
  const left = made.edits === 0 && !unanswered ? await models.back() : models.sent.length ? { models: models.sent.length } : {};
  if (made.edits === 0 && !before && !unanswered) { record.end(); return { ok: false, say: stoppedSaid(plan), ...made, ...said, detail: `Nothing was built. ${made.detail}`, ...left }; }
  const away = awaySaid(plan), goes = made.code === 'import.unplaced' ? '' : `, and ${again(unanswered && 'first asks the world whether the last edit was made')}`;
  return { ok: false, say: stoppedSaid(plan, !!said.undo_all), ...made, ...said, detail: `${now} of the file's ${of} things stand in this world now${goes}. ${away && `${away} `}${made.detail}`, ...left };
}

/** #3728: the open ground's id and its height under a point (µm), for a thing moved or copied on it; a refusal when
 *  the land verbs' model cannot load. */
async function liftOf() {
  try {
    const [{ heightsOn }, { heightAt }] = await Promise.all([import('../creator/terrain/land.mjs'), import('../creator/terrain/terrain.mjs')]);
    const g = heightsOn(copy);
    if (!g) return {};
    return { ground: g.id, lift: (x, z) => { const h = heightAt(g.tiles, g.tileMm, BigInt(Math.round(x)), BigInt(Math.round(z))); return h === null ? null : Number(h); } };
  } catch (e) {
    return { ok: false, code: 'land.unavailable', detail: `moving on the ground needs the land verbs' model: ${String(e.message ?? e).slice(0, 160)}` };
  }
}

/** souls#8059, soulsimulation/soulsimulation#9634: a thing given no height stands at the ground's height there, and a
 *  move given no turn keeps the thing's (`creator/things.mjs` groundedOps). */
async function grounded(given) {
  const { ops, stands } = parented(given, await liftFor(given)), g = await onGround(ops);
  return g.ok === false || !stands.length ? g : { ...g, stands };
}

const oneByOne = singles();

/** The kind as its creator wrote it (`batchOf` names it in full only later): one that this edit defines, by its place or its name, else one held here.
 *  `(kind, i)`: as operation `i` of `ops` writes it. */
function entriesFor(ops) {
  let kinds;
  const read = (entry) => { try { return typeof entry === 'string' ? JSON.parse(entry) : entry; } catch { return undefined; } };
  const made = ops.flatMap((o, i) => (o?.op === 'define' ? [{ at: i, name: o.name ?? 1, full: `${read(o.entry)?.kind}@${i}`, entry: o.entry }] : []));
  return (k, i) => { const full = definedInList(made, k, i), own = made.find((d) => (typeof k === 'string' ? d.full === full : d.name === k?.defined)); return own ? read(own.entry) : typeof k === 'string' ? kindNamed(kinds ??= kindsNewest(), k) ?? undefined : undefined; };
}

/** The nearest clear ground outside for the thing `row` of `stands_in`, one of the edit `ops`: `crosses.mjs` `clearOutside`; null
 *  where the copy cannot say, for words that cannot be made never turn an edit the world made into a refusal. `lift`: the
 *  ground's height, null past its edge, where nothing can stand. */
function outsideOf(row, ops, lift) {
  try {
    const at = ops.findIndex((x) => x?.op === 'place' && (x.name ?? 1) === row.name), o = ops[at], entryOf = entriesFor(ops), nodes = floorsRead().nodes();
    return clearOutside(entryOf(o.kind, at), row.in, o.at, { plan: copySpace(planRows([...rowsOf(copy).values()])), entryOf, scale: Number(o.fields?.[23] ?? 1e6), open: (x, z) => lift?.(x * 1000, z * 1000) !== null && !standsIn(nodes, row.not_in, [x, undefined, z]) });
  } catch { return null; }
}

/** What an answer says of the room or deck each thing went into (`stands_in`), by its new id once it has one (`names`; none for a
 *  check), and in a sentence where the open ground was named (`not_in`). `ops`: the edit's. */
async function standsSaid(stands, names, ops = []) {
  if (!stands?.length) return {};
  const { lift } = stands.some((s) => s.not_in !== undefined) ? await liftOf() : {};
  const warning = [sunkSaid(stands), notThereSaid(stands, { names, deck: floorsRead().laid, near: (row) => outsideOf(row, ops, lift) })].filter(Boolean).join('. ');
  return { stands_in: stands.map(({ name, ...s }) => ({ ...(names?.[name] === undefined ? {} : { id: names[name] }), ...s })), ...(warning ? { warning } : {}) };
}

/** The batch with a parent for each new thing given a point and none, or the open ground where a deck lies over it or a
 *  room does (`creator/stands-in.mjs`). */
function parented(ops, lift) {
  const at = (o) => o?.op === 'place' && Array.isArray(o.at);
  if (!Array.isArray(ops) || !ops.some(at)) return { ops, stands: [] };
  let low;
  return withParents(ops, { low: () => (low ??= lowAfter(ops, lift).low), ...floorsRead(), entryOf: entriesFor(ops) });
}

const plainOf = (kind) => String(kind).split('@')[0], isFloor = (r) => Boolean(r) && plainOf(r.kind).endsWith(':floor');
/** The open ground's row: the one with the tiles, or in a world with none the one of that kind. */
const groundRow = () => { const all = [...rowsOf(copy).values()]; return all.find(isGround) ?? all.find((r) => plainOf(r.kind).endsWith(':ground')); };

/** The copy as `stands-in.mjs`, `off-floor.mjs` and `low-floor.mjs` read it: its nodes, the open ground, names, and what takes what. */
function floorsRead() {
  const rows = rowsOf(copy), ground = groundRow()?.id;
  // the pinned kinds are read only where a floor lies under the point, and once
  let read;
  const pinned = () => { if (!read) { const p = pins(); read = { kinds: { ...p.boot, ...p.own }, entries: heldKinds() }; } return read; };
  const of = (k) => { const { kinds } = pinned(); return kinds[k] ?? Object.entries(kinds).find(([n]) => n.split('@')[0] === String(k).split('@')[0])?.[1]; };
  const list = (k) => of(k)?.admits, owner = (k) => of(k)?.owner ?? pinned().entries[k]?.owner;
  const fieldsOf = (r) => { const out = {}; for (const f of READ) { const v = r.fields?.get(f) ?? r.fields?.get(BigInt(f)); if (v !== undefined) out[f] = v; } return out; };
  return {
    ground, called: (id) => nameSaid(rows.get(id)?.name, 'a place with no name'),
    laid: (id) => { const f = rows.get(id)?.fields; return (f?.get(173) ?? f?.get(173n)) !== undefined; },
    nodes: () => [...rows.values()].map((r) => ({ id: r.id, kind: r.kind, parent: r.parent, fields: fieldsOf(r), pose: { at: r.pos ?? [0, 0, 0], orientation: r.rot ?? [2 ** 30, 0, 0, 0] } })),
    may: (id, kind) => { const a = list(rows.get(id)?.entry ?? rows.get(id)?.kind); return !a || a.some((x) => x === kind || x === String(kind).split('@')[0] || x === (owner(kind) ?? 'thing')); },
  };
}

let lowRead = {};
/** The floors walked as the open ground (`creator/low-floor.mjs`), read once for each state of the copy; `lift`: the ground's height. */
function lowHere(lift) {
  const rows = rowsOf(copy), flat = !lift;
  if (lowRead.rows !== rows || lowRead.flat !== flat) lowRead = { rows, flat, low: lowFloors(floorsRead().nodes(), groundRow()?.id, lift) };
  return lowRead.low;
}

/** The low floors as the edit `ops` leaves them, with what it does to what stands on them (`creator/low-floor-moves.mjs`): as they
 *  are, for an edit that moves and removes none. */
function lowAfter(ops, lift) {
  const low = lowHere(lift), ground = groundRow()?.id, rows = [...rowsOf(copy).values()];
  const fieldsOf = (r, list) => { const out = {}; for (const f of list) { const v = r.fields?.get(f) ?? r.fields?.get(BigInt(f)); if (v !== undefined) out[f] = v; } return out; };
  if (!Array.isArray(ops) || !ops.some((o) => o?.op === 'move' || o?.op === 'remove') || !movesFloor(ops, rows.map((r) => ({ id: r.id, parent: r.parent, fields: fieldsOf(r, [F_SURFACES]) })), ground)) return { low };
  const nodes = rows.map((r) => ({ id: r.id, kind: r.kind, entry: r.entry, parent: r.parent, soul: r.soul, unplaced: !r.pos, fields: fieldsOf(r, new Set([...READ, ...READ_ON])), pose: { at: r.pos ?? [0, 0, 0], orientation: r.rot ?? [2 ** 30, 0, 0, 0] } })), kinds = heldKinds();
  return floorEdits(ops, { nodes, ground, lift, low, entryOf: (k) => kinds[k] ?? kinds[String(k).split('@')[0]] }) ?? { low };
}

/** The edit `w` with what goes along with a low floor it moves, and what it sets down; said in its `says`. */
async function withStood(w) {
  const { lift, ok } = await liftOf();
  const found = ok === false ? {} : lowAfter(w.ops, lift), said = found.ops ? floorEditsSaid(found) : '';
  return said ? { ...w, ops: [...w.ops, ...found.ops], says: [w.says, said].filter(Boolean).join('; ') } : w;
}

/** `floorsRead`, without the floors walked as the open ground: a thing moved onto one belongs to the ground. */
async function floorsWalked() {
  const { nodes } = lowHere((await liftOf()).lift);
  return { ...floorsRead(), nodes: () => nodes };
}

/** The ground's height for a batch in which a low floor could be meant, by a thing given no parent; none for any other. */
async function liftFor(ops) {
  return Array.isArray(ops) && ops.some((o) => o?.op === 'place' && Array.isArray(o.at) && (o.in === undefined || o.in === null)) ? (await liftOf()).lift : undefined;
}

/** soulsimulation/soulsimulation#11699: the batch `w` of any verb with nothing new in a floor that is walked as the open
 *  ground (`creator/low-floor.mjs`). An import (`going`) brings its things as its file has them. */
async function offLow(req, w) {
  if (w.ok === false || !Array.isArray(w.ops) || !copy) return w;
  const parentOf = (id) => rowsOf(copy).get(id)?.parent, inFloor = (o) => isFloor(rowsOf(copy).get(String(o?.op === 'place' ? o.in : o?.op === 'move' ? parentOf(String(o.node)) : '')));
  if (req.going || !w.ops.some(inFloor)) return w.stands ? { ...w, stands: lowSaid(w.stands) } : w;
  const { lift } = await liftOf(), ground = groundRow()?.id, { low } = lowAfter(w.ops, lift);
  const { ops, stands } = low.size ? offLowFloors(w.ops, { ground, low, parentOf, ...floorsRead() }) : { ops: w.ops, stands: [] };
  const gone = new Set(stands.filter((s) => s.name !== undefined).map((s) => s.name)), said = lowSaid([...(w.stands ?? []).filter((s) => !gone.has(s.name)), ...stands]);
  return { ...w, ops, ...(said.length ? { stands: said } : {}) };
}

async function onGround(ops) {
  const flat = Array.isArray(ops) && ops.some((o) => o?.on_ground);
  if (!flat && !(Array.isArray(ops) && ops.some((o) => o?.op === 'move'))) return { ops };
  // the ground's heights are read only for an edit that asks for them
  const lifted = flat ? await liftOf() : {};
  // what stands on the ground stands on the low floors on it, which are walked as the ground
  const low = flat && lifted.ok !== false ? lowHere(lifted.lift) : null, after = low && lowAfter(ops, lifted.lift), raw = lifted.lift ?? (() => 0);
  if (low?.size || after?.low.size) Object.assign(lifted, { ground: groundRow().id, lift: walkedLift(raw, after.low), before: walkedLift(raw, low) });
  return lifted.ok === false ? lifted : groundedOps(ops.map((o) => after?.settled?.get(o) ?? o), lifted, (id) => rowsOf(copy).get(id));
}

/** A floor's walked surfaces (`v2/tools/import-eden`). */
const F_SURFACES = 14;
/** A water's level, mm. */
const F_LEVEL = 18;
/** soulsimulation/soulsimulation#9581: what the edit's `ops` (`batch`: as the library read them) put wholly under the
 *  open ground, as `{ under_ground }` (`creator/under-ground.mjs`), what hangs in the air over it, as `{ in_air }` (`creator/in-air.mjs`; `whole`:
 *  the edit is all there is, and no later one brings what holds it), what stands on the bed of a water, as `{ in_water }` (`creator/in-water.mjs`),
 *  a placed thing by its new id (`names`), and the houses nobody can walk into, as `{ no_way_in }` (`creator/way-in.mjs`, soulsimulation/soulsimulation#11591);
 *  `{}` for nothing. It asks the world nothing, and words that cannot be made never turn an edit the world made into a refusal. */
async function underGroundOf(ops, batch, names = {}, whole = true) {
  try {
    const read = JSON.parse(batch), list = Array.isArray(read) ? read : read.ops;
    const rows = rowsOf(copy), fieldsOf = (r) => new Map([...(r?.fields ?? [])].map(([n, v]) => [Number(n), v]));
    // the ground's heights are read only for an edit that puts something straight in the node that holds them
    const onIt = (o) => Array.isArray(o.at) && isGround(rows.get(String(o.op === 'place' ? o.in : o.op === 'move' ? rows.get(String(o.node))?.parent : '')));
    if (!list.some(onIt)) return {};
    const lifted = await liftOf();
    if (!lifted.lift) return {};
    const kinds = heldKinds(), defined = new Map(ops.filter((o) => o?.op === 'define').map((o) => [definedKind(o), typeof o.entry === 'string' ? JSON.parse(o.entry) : o.entry]));
    const about = {
      ...lifted,
      entryOf: (k) => defined.get(k) ?? kinds[k] ?? kinds[String(k).split('@')[0]],
      rowOf: (id) => { const r = rows.get(id); return r && { parent: r.parent, kind: r.entry ?? r.kind, slot: r.slot, pos: r.pos, rot: r.rot, fields: Object.fromEntries(fieldsOf(r)) }; },
      things: () => [...rows.values()].map((r) => ({ id: r.id, parent: r.parent, kind: r.entry ?? r.kind, soul: r.soul, fields: Object.fromEntries(fieldsOf(r)), pose: { at: r.pos ?? [0, 0, 0], orientation: r.rot ?? [2 ** 30, 0, 0, 0] } })),
      // from the rows the daemon holds already: an export of the copy would read every record again
      nodes: () => [...rows.values()].map((r) => ({ id: r.id, parent: r.parent, fields: { [F_SURFACES]: r.fields?.get(F_SURFACES) ?? r.fields?.get(BigInt(F_SURFACES)) }, pose: { at: r.pos ?? [0, 0, 0], orientation: r.rot ?? [2 ** 30, 0, 0, 0] } })),
      waters: () => [...rows.values()].filter((r) => r.parent === lifted.ground && r.fields && [F_LEVEL, BigInt(F_LEVEL)].some((f) => r.fields.has(f))).map((r) => Object.fromEntries(fieldsOf(r))),
    }, shut = noWayIn(list, about);
    const told = (key, { things, more }) => (things.length ? { [key]: things.map((f) => (names[f.name] === undefined ? f : { ...f, id: names[f.name] })), ...(more ? { [`${key}_more`]: more } : {}) } : {});
    return { ...(shut.length ? { no_way_in: shut.slice(0, SHUT_NAMED).map(({ name, ...h }) => (names[name] === undefined ? h : { ...h, id: names[name] })), ...(shut.length > SHUT_NAMED ? { no_way_in_more: shut.length - SHUT_NAMED } : {}) } : {}), ...told('under_ground', underGround(list, about)), ...(whole ? told('in_air', inAir(list, about)) : {}), ...told('in_water', inWater(list, about)) };
  } catch { return {}; }
}

/** soulsimulation/soulsimulation#11484: what the edit's large things stand across that the world does not refuse, a path, water, the
 *  ground at a door, read on the copy as it is before the edit (`creator/crosses.mjs`), or `refused`, where it could stand; `leads`: the paths that led to what it moves (`pathsOf`); null for words that cannot be made. */
function crossesOf(ops, batch, refused = false, leads = []) {
  try {
    const read = JSON.parse(batch), list = Array.isArray(read) ? read : read.ops;
    if (!list.some((o) => ['place', 'move'].includes(o.op) && Array.isArray(o.at))) return null;
    const rows = rowsOf(copy), kinds = heldKinds(), defined = new Map(ops.filter((o) => o?.op === 'define').map((o) => [definedKind(o), typeof o.entry === 'string' ? JSON.parse(o.entry) : o.entry]));
    return crosses(list, {
      ground: groundRow()?.id,
      entryOf: (k) => defined.get(k) ?? kinds[k] ?? kinds[String(k).split('@')[0]],
      rowOf: (id) => { const r = rows.get(id); return r && { parent: r.parent, kind: r.entry ?? r.kind, rot: r.rot?.map((c) => Number(c) / 2 ** 30), fields: Object.fromEntries([...(r.fields ?? [])].map(([n, v]) => [Number(n), v])) }; },
      space: () => copySpace(planRows([...rows.values()])), refused, leads,
    });
  } catch { return null; }
}
/** The same in an answer, a placed thing by its new id (`names`). */
const crossesSaid = (found, names = {}) => (found?.things.length ? { crosses: found.things.map((f) => (names[f.name] === undefined ? f : { ...f, id: names[f.name] })), ...(found.more ? { crosses_more: found.more } : {}) } : {});

/** soulsimulation/soulsimulation#11583: what `batch` puts into a wall of the house it is in, as `{ through_wall }`
 *  (`creator/through-wall.mjs`), a placed thing by its new id (`names`); `{}` for nothing, and for words that cannot be made. */
function throughWallOf(ops, batch, names = {}) {
  try {
    const read = JSON.parse(batch), list = Array.isArray(read) ? read : read.ops, rows = rowsOf(copy), kinds = heldKinds(), seen = new Map();
    const defined = new Map(ops.filter((o) => o?.op === 'define').map((o) => [definedKind(o), typeof o.entry === 'string' ? JSON.parse(o.entry) : o.entry]));
    const found = throughWall(list.filter((_, k) => !read.through?.includes(k)), { // one meant so is no slip
      entryOf: (k) => defined.get(k) ?? kinds[k] ?? kinds[String(k).split('@')[0]],
      rowOf: (id) => {
        const r = rows.get(id);
        if (r && !seen.has(id)) seen.set(id, { parent: r.parent, kind: r.entry ?? r.kind, slot: r.slot, pos: r.pos, rot: r.rot, fields: Object.fromEntries([...(r.fields ?? [])].map(([n, v]) => [Number(n), v])) });
        return seen.get(id);
      },
    });
    return found.things.length ? { through_wall: found.things.map((f) => (names[f.name] === undefined ? f : { ...f, id: names[f.name] })), ...(found.more ? { through_wall_more: found.more } : {}) } : {};
  } catch { return {}; }
}

/** What `offTop` and `offFloor` read of the copy as it is before the edit. */
function heldThings() {
  const rows = rowsOf(copy), kinds = heldKinds(), seen = new Map();
  const rowAt = (id) => {
    const r = rows.get(id);
    if (r && !seen.has(id)) seen.set(id, { parent: r.parent, kind: r.entry ?? r.kind, soul: r.soul, slot: r.slot, slots: r.slots, pos: r.pos, rot: r.rot, fields: { ...Object.fromEntries([...(r.fields ?? [])].map(([n, v]) => [Number(n), v])), ...(isGround(r) ? { [F_TILES]: true } : {}) } });
    return seen.get(id);
  };
  return {
    all: { get: rowAt, * [Symbol.iterator]() { for (const id of rows.keys()) yield [id, rowAt(id)]; } },
    entryOf: (k) => kinds[k] ?? kinds[String(k).split('@')[0]],
    lift: async () => (await liftOf()).lift,
  };
}

/** soulsimulation/soulsimulation#9634: what `batch`'s moves leave in the air beside what they stood on: `{ off_top, off_top_more }`;
 *  and soulsimulation/soulsimulation#11684: what they put where another building's or the ground's things stand (`off_floor`).
 *  `{}` for nothing, and for words that cannot be made. */
async function offTopOf(batch) {
  try {
    const read = JSON.parse(batch), list = Array.isArray(read) ? read : read.ops;
    if (!list.some((o) => o.op === 'move')) return {};
    const held = heldThings(), { things, more } = await offTop(list, held), copied = await floorsWalked(), beside = await offFloor(list, { ...held, ...copied });
    const lost = beside.things.filter((t) => !t.within);
    return { ...(things.length ? { off_top: things, ...(more ? { off_top_more: more } : {}) } : {}), ...(lost.length ? { off_floor: lost, ...(beside.more ? { off_floor_more: beside.more } : {}) } : {}) };
  } catch { return {}; }
}

/** soulsimulation/soulsimulation#11684: what the one thing that the request `of` moves would belong to where it goes, as the move
 *  into it (`{ node, in, spot, on_ground, yaw | orientation, where }`, mm; an answer's own `at` is the world's time); `{}` for
 *  one that stays with what it belongs to. */
async function belongsOf(of) {
  try {
    const w = await batchFor(of), [op] = w.ops ?? [];
    if (w.ok === false || w.ops?.length !== 1 || op.op !== 'move') return {};
    const [o] = JSON.parse(batchOf(w.ops)), copied = await floorsWalked(), nodes = copied.nodes(), { things: [t] } = await offFloor([o], { ...heldThings(), ...copied });
    if (!t) return {};
    // a turn is given in the frame it stood in; with none it goes on facing as it did
    const was = rowsOf(copy).get(t.id).rot ?? [2 ** 30, 0, 0, 0], turned = o.yaw !== undefined || o.orientation?.some((c, k) => Number(c) !== Number(was[k]));
    const at = t.at.map((v) => Math.round(v * 1000));
    return { node: t.id, in: t.in, spot: at.length === 3 ? at : [at[0], 0, at[1]], ...(t.in === copied.ground && at.length === 2 ? { on_ground: true } : {}), ...(turned ? turnInto(nodes, copied.ground, t.of, t.in, o) : {}), where: t.where };
  } catch { return {}; }
}

const metresPair = (v) => (v === undefined ? undefined : String(v).split(',').map(Number));

/** #3728: `move <id>... --by dx,dz [--yaw r]` on the copy (`creator/things.mjs`). */
async function moveBatch(w) {
  const by = metresPair(w.by);
  if (!by || ![2, 3].includes(by.length) || by.some((n) => !Number.isFinite(n))) return { ok: false, code: 'move.by', detail: `--by dx,dz (or dx,dy,dz) in metres, not ${w.by}` };
  const up = by.length === 3 ? by.splice(1, 1)[0] : 0;
  const [yaw, turned] = [w.yaw, w.turn].map((v) => (v === undefined ? undefined : Number(v))), wrong = [yaw, turned].findIndex((v) => v !== undefined && !Number.isFinite(v));
  if (wrong >= 0) return { ok: false, code: 'move.by', detail: `--${['yaw', 'turn'][wrong]} r in radians, or 90deg, not ${[w.yaw, w.turn][wrong]}` };
  if (yaw !== undefined && turned !== undefined) return { ok: false, code: 'move.by', detail: '--yaw turns it to that, --turn by that much: one of them' };
  const lifted = await liftOf();
  if (lifted.ok === false) return lifted;
  return moveByOps(viewOf(copy).nodes, w.refs ?? [], by, { yaw, turned, up, ...lifted });
}

const ROOMS = new Set(['place', 'building']);
/** The room or building a row is in by its tree, with or without a name of its own (a hall nobody named is no "outside"). */
const roomAbove = (rows, row) => { let r = rows.get(row.parent); for (let k = 0; r && k < 64 && !ROOMS.has(r.scale); k++) r = rows.get(r.parent); return r && ROOMS.has(r.scale) ? r : null; };
/** The most things one answer of `select` lists; how many there are is said beside them. */
const SELECT_LISTED = 1000;
/** #3728: `select` (the former `eden-god select`): what matches on the copy, as a list; with `--remove` or `--by` the
 *  batch that removes or moves all of it in one edit; souls#8147: with `--replace <kind> [--keep-title]`, `--set
 *  <field>=<v>` or `--recolor '#rrggbb' [--part p]`, the batch that replaces, sets or recolours each; whichever it
 *  does, at most 128 matches, one edit and one undo, refused whole if the world refuses any one. */
async function selectBatch(w) {
  const pair = (v, n, f) => { if (v === undefined) return undefined; const p = String(v).split(',').map(Number); return p.length === n && p.every(Number.isFinite) ? p : { bad: f }; };
  const area = pair(w.area, 4, 'area'), near = pair(w.near, 2, 'near'), radius = w.radius === undefined ? undefined : Number(w.radius);
  const bad = [area, near].find((x) => x?.bad);
  if (bad) return { ok: false, code: 'select.flag', detail: `--${bad.bad} in metres` };
  if (radius !== undefined && !(radius > 0)) return { ok: false, code: 'select.flag', detail: '--radius is more than 0 m' };
  const lost = selectRefusal(w);
  if (lost) return { ok: false, code: 'select.flag', detail: `${lost}; nothing changed` };
  const later = VARY_LATER.find((k) => w[k] !== undefined && w[k] !== false);
  if (later) return { ok: false, code: 'select.flag', detail: `select takes no --${later}; nothing changed` };
  const acts = SELECT_ACTS.filter((k) => w[k] !== undefined && w[k] !== false), arrange = acts.length > 0 && acts.every((k) => ARRANGE_ACTS.includes(k)), vary = acts.length > 0 && acts.every((k) => VARY_ACTS.includes(k));
  if (acts.length > 1 && !arrange && !vary) return { ok: false, code: 'select.flag', detail: `one of --remove, --by, --replace, --set, --recolor, or --line-up, --spread and --face together, or --turn, --shift, --colors and --shade together, not ${acts.map((a) => `--${ARRANGE_FLAG[a] ?? a}`).join(' and ')}` };
  const between = pair(w.between, 4, 'between'), { nodes, words } = viewOf(copy), byId = new Map(nodes.map((n) => [n.id, n]));
  if (between?.bad) return { ok: false, code: 'select.flag', detail: '--between x0,z0,x1,z1 in metres' };
  // soulsimulation/soulsimulation#8368: `--in` is a node's id (what is under it), else a named area's name (what
  // stands inside it), its bounds read from the copy's outline and its names from the copy's rows: no world call
  const inside = w.in === undefined ? {} : selectIn(nodes, new Map([...rowsOf(copy).values()].map((r) => [r.id, writtenOf(r)])), w.in);
  if (inside.ok === false) return inside;
  const { within } = inside;
  const listed = idsOf(nodes, w);
  if (listed.ok === false) return listed;
  // #11583: found by its title and its other names too, not only by the name it came with; its kind's name is no name of it
  const names = w.name === undefined ? undefined : new Map([...rowsOf(copy).values()].map((r) => [r.id, writtenOf({ ...r, name: r.titled ? r.name : undefined })]));
  let rows = selectOf(nodes, { kind: w.kind, name: w.name, area, near, radius, ...inside, ...listed, names }, Infinity);
  // two places of one name, apart: the answer says it is both
  const where = within ? ` in ${nameSaid(within.name)}${within.apart ? ` (${within.apart.length} areas of that name, apart: around ${within.apart.map((p) => p.join(', ')).join(' and ')})` : ''}${within.path ? ` (${within.path})` : ''}` : '';
  // of several kinds the ones nothing here is of are named: a misspelt one is not left out in silence
  const lacking = String(w.kind ?? '').includes(',') ? String(w.kind).split(',').map((k) => k.trim()).filter((k) => k && !selectOf(rows.map((r) => byId.get(r.id)), { kind: k }, Infinity).length) : [];
  if (!acts.length) return { list: rows.slice(0, SELECT_LISTED), count: rows.length, ...(within ? { area: within.name, ...(within.path ? { area_is: within.path } : {}) } : {}), ...(lacking.length ? { none_of: lacking } : {}) };
  if (!rows.length) return { ok: false, code: 'select.nothing', detail: `nothing matches${where}; nothing changed` };
  // what is of that very kind already stays: made again it would lose its state and its colour for nothing
  let already = 0;
  if (w.replace !== undefined) {
    let now = null;
    try { now = fullKind(pinned(), w.replace); } catch { /* no kind of that name: the check refuses it, with those to choose from */ }
    const before = rows.length;
    rows = rows.filter((r) => byId.get(r.id).kind !== now);
    already = before - rows.length;
    if (!rows.length) return { ok: false, code: 'select.nothing', detail: `all ${already}${where} are ${shortOf(now, Object.keys(pinned()))} already; nothing changed` };
  }
  const spots = spotsOf(nodes), told = rowsOf(copy), called = (id) => { const r = told.get(id); return byId.has(id) ? calledOf(byId.get(id), spots.get(id), r?.titled ? r.name : undefined) : String(id); };
  // A Soul's own things are changed only by words that say so: else they stay, and the answer names them.
  const theirs = w.owned ? new Map() : soulsOf(nodes, rows.map((r) => r.id), { inside: !!w.remove || w.replace !== undefined });
  const soulName = (id) => nameSaid([...told.values()].find((r) => r.soul === id)?.name, `the Soul ${id}`);
  const left = [...theirs].slice(0, 3).map(([id, who]) => `${called(id)}, ${soulName(who)}'s`).join('; ') + (theirs.size > 3 ? `; and ${theirs.size - 3} more` : '');
  rows = rows.filter((r) => !theirs.has(r.id));
  if (!rows.length) return { ok: false, code: 'select.owned', count: theirs.size, detail: `all ${theirs.size} are a Soul's own: ${left}. Nothing changed` };
  // a storm stays outdoors: what stands in a building, and its doors and windows, are left while anything outside is picked;
  // picked by its room or its id, a thing indoors leans too
  const roofed = (id) => { for (let p = byId.get(byId.get(id)?.parent); p; p = byId.get(p.parent)) if (ROOMS.has(told.get(p.id)?.scale)) return true; return false; };
  const open = vary && (w.lean !== undefined || w.fall !== undefined) && inside.in === undefined && w.ids === undefined ? rows.filter((r) => !roofed(r.id)) : rows, indoors = open.length ? rows.length - open.length : 0;
  if (indoors) rows = open;
  const ids = rows.map((r) => r.id);
  if (rows.length > SELECT_MOST) return { ok: false, code: 'select.too-many', count: rows.length, detail: `${rows.length} selected: one edit changes at most ${SELECT_MOST}; nothing changed` };
  const lived = w.remove && !w.waits ? soulsWithin(byId, told, ids, w, called) : null;
  if (lived) return lived;
  const inThem = changeOf(nodes, ids, w, seat.world);
  // a point and a radius pick through walls: the answer says in which rooms they stand
  const rooms = roomsWords(ids, told);
  // what is in them may have come since the question: said each time, though the change is the same
  const n = vary ? 0 : inThem.along, along = n ? `; ${n} thing${n === 1 ? '' : 's'} in ${rows.length === 1 ? 'it' : 'them'} ${inThem.moves ? `go${n === 1 ? 'es' : ''} along` : `stay${n === 1 ? 's' : ''} as ${n === 1 ? 'it is' : 'they are'}`}` : '', stand = `${rooms ? `; they stand${rooms}` : ''}${along}`;
  const large = countRefusal(rows.length, w.asked ? undefined : w.expect, { under: inThem.under, kinds: kindsCounted(rows), mark: inThem.mark, where: `${where}${stand}` });
  if (large && !w.asked) return large;
  let out;
  if (arrange) {
    // --face takes a point, or the thing or Soul to face
    let face;
    if (w.face !== undefined) {
      const p = String(w.face).split(',').map(Number), at = spots.get(String(w.face));
      face = p.length === 2 && p.every(Number.isFinite) ? p : at ? [at.x, at.z] : null;
      if (!face) return { ok: false, code: 'select.flag', detail: `--face x,z in metres, or a thing's id, not ${w.face}` };
    }
    const lifted = await liftOf();
    if (lifted.ok === false) return lifted;
    const num = (v) => (v === undefined ? undefined : Number(v));
    out = arrangeOps(nodes, ids, { lineUp: w.lineUp === true, spread: w.spread === true, between, face, gap: num(w.gap), yaw: num(w.yaw) }, { ...lifted, called });
  } else
  if (vary) {
    const lifted = await liftOf(), entries = kindsNewest(), records = new Map(), entryOf = (kind) => { if (!records.has(kind)) records.set(kind, kindFacts(kind, {}, entries).entry); return records.get(kind); };
    if (lifted.ok === false) return lifted;
    out = varyOps(nodes, ids, w, { ...lifted, entryOf, building: (id) => ROOMS.has(told.get(id)?.scale), rowsFor: (kind, rgb) => { const e = entryOf(kind); return e && wholeRows(e, partsOf(kind, e), rgb); }, calm: w.calm ?? {}, why: w.why ?? {}, indoors });
    const litter = out.varied?.fell && litterCommand(w, (kind) => !!entryOf(kind));
    if (litter) out.also = `; leaves and broken things lie about after a storm too: god ${litter}`;
    if (out.ok !== false) out.space = () => copySpace(planRows([...told.values()]));
  } else
  if (w.remove) out = { ops: removeOps(nodes, ids), says: `removed ${rows.length}${inThem.under ? `, and ${inThem.under} in ${rows.length === 1 ? 'it' : 'them'}` : ''}` };
  else if (w.by !== undefined) out = await moveBatch({ by: w.by, yaw: w.yaw, refs: ids });
  else if (w.replace !== undefined) out = replaceOps(nodes, ids, String(w.replace), { keepTitle: w.keepTitle === true, dropContents: w.dropContents === true, words: words ?? {}, entries: heldKinds() });
  else if (w.recolor !== undefined) out = recolorOps(nodes, ids, w.recolor, w.part);
  else {
    out = setOps(ids, w.set);
    if (out.ok !== false) {
      const kinds = new Map(nodes.map((n) => [n.id, n.kind]));
      try { out = { ...out, ops: stateOps(out.ops, heldKinds(), (id) => kinds.get(id)) }; } catch (e) { return { ok: false, code: e.code ?? 'select.flag', detail: String(e.message ?? e).slice(0, 400), ...(e.names ? { names: e.names } : {}) }; }
    }
  }
  if (out.ok === false) return out;
  // what moves out of each other's way goes at once, or not at all
  const whole = arrange || w.by !== undefined;
  if (whole && out.ops.length > OPS_MOST) return { ok: false, code: 'select.too-many', count: rows.length, detail: `${rows.length} selected, ${out.ops.length} operations: they move together, and one edit holds at most ${OPS_MOST}` };
  const { also = '', ...batch } = { ...out, ...(whole ? { whole } : {}), ...(w.remove ? { takes: out.ops } : { chose: ids }) };
  return { ...batch, called, ...(large ? { expect: large.expect } : {}), says: `${out.says}: ${rows.length} selected${where}${stand}${also}${already ? `; left as they are, of that kind already: ${already}` : ''}${lacking.length ? `; none of ${lacking.map((k) => nameSaid(k)).join(', ')}` : ''}${left ? `; left as they are, a Soul's own: ${left}` : ''}` };
}
/** The most ids a command that is offered leaves out by name. */
const SAID_NOT = 20;
/** soulsimulation/soulsimulation#11608: why `select --remove` does not take `ids` away yet, or null: a Soul is in some of them now
 *  (`rows`: the copy's), as `remove` says of one thing. With the same words that leave those out, and what takes them later. */
function soulsWithin(byId, rows, ids, w, called) {
  const chosen = new Set(ids), kept = new Set(), souls = [];
  for (const r of rows.values()) {
    if (!r.soul) continue;
    const by = [];
    for (let n = byId.get(String(r.parent)); n; n = byId.get(n.parent)) if (chosen.has(n.id)) by.push(n.id);
    if (by.length) { by.forEach((id) => kept.add(id)); souls.push([r, by.at(-1)]); }
  }
  if (!souls.length) return null;
  // nobody's home is emptied round them: what is chosen in one of those stays with it
  for (const id of ids) for (let n = byId.get(id); n; n = byId.get(n.parent)) if (kept.has(n.id)) { kept.add(id); break; }
  const word = (v) => (/^[\w:,.@/-]+$/.test(v) ? v : `'${String(v).replaceAll("'", "'\\''")}'`), owned = w.owned ? ' --owned' : '', tops = [...new Set(souls.map(([, id]) => id))];
  const again = ['kind', 'name', 'in', 'area', 'near', 'radius', 'ids'].filter((k) => w[k] !== undefined).map((k) => ` --${k} ${word(w[k])}`).join(''), not = [...(w.not === undefined ? [] : [w.not]), ...kept].join(',');
  const some = souls.slice(0, 6).map(([r, id]) => `${nameSaid(r.name, `the Soul ${r.soul}`)} in ${called(id)}`).join('; ') + (souls.length > 6 ? `; and ${souls.length - 6} more` : '');
  const rest = ids.length > kept.size && kept.size <= SAID_NOT ? `\`select${again} --not ${not}${owned} --remove\` takes the other ${ids.length - kept.size} away; ` : '';
  return { ok: false, code: 'remove.holds', count: ids.length, souls: souls.map(([r]) => r.soul), detail: `Somebody is in there now: ${some}. Nothing changed. ${rest}\`remove ${tops.slice(0, 20).join(' ')}${owned} --when-clear\` takes ${tops.length === 1 ? 'that one' : 'those'} away once nobody is in ${tops.length === 1 ? 'it' : 'them'}` };
}
/** In which rooms `ids` stand, in words (`rows`: the copy's, by id). */
function roomsWords(ids, rows) {
  const held = insideOf(rows);
  return roomsSaid(ids, (id) => { const r = rows.get(id); return (r && ((chainOf(rows, held, r) ?? upOf(r)).find((u) => u.id && ROOMS.has(u.scale)) ?? roomAbove(rows, r))) || null; });
}
/** The world's root field with the live claims (souls-god.mjs `claimsIn`): `[id, part, x0, z0, x1, z1]`, mm. */
const F_CLAIMS = 141;
/** The lists a creator's commands write back whole: plans, claims, zones, a thing's colours by part. A long one is a record of its own (`row.apart`). */
const LISTS = new Set([140, F_CLAIMS, 142, F_TINT]);
/** The live claims, `[{ id, area: [x0, z0, x1, z1] m }]`. */
const claimsOf = (nodes) => (nodes.find((n) => n.parent === null && Array.isArray(n.fields?.[F_CLAIMS]))?.fields[F_CLAIMS] ?? []).map(([id, , ...area]) => ({ id, area: area.slice(0, 4).map((v) => Number(v) / 1000) }));
/** many-places.mjs `guardOf` on this copy, for an area asked for (`within`: its ids). */
const guardsIn = ({ rows, nodes, space, entryOf, claim, lift, beside }) => (within = []) => guardOf({
  space, nodes, claim, within, beside, coverOf: (k) => !!entryOf(k)?.ground, souls: [...rows.values()].filter((r) => r.soul).map((r) => space.planOf(r.id)?.centre).filter(Boolean),
  claims: claimsOf(nodes),
  ...(lift ? { lift: (x, z) => { const h = lift(Math.round(x * 1e6), Math.round(z * 1e6)); return h === null ? null : h / 1e6; } } : {}),
});
/** `id` as an answer's words name it: its name in quotes, else its kind, and its id. */
const nodeSaid = (id) => { const r = rowsOf(copy).get(String(id)); return r ? `${r.name ? JSON.stringify(r.name) : `the ${plainOf(r.kind).split(':').pop()}`} (${id})` : String(id); };
/** The ground thing `t` takes at `at`, mm in `parent`, as a polygon in m. */
function planHere(space, t, parent, at) {
  const id = 'planned-here';
  space.add({ ...t, id, parent, pos: at.map((v) => v * 1000) });
  const { centre, half, yaw } = space.planOf(id);
  return planAt(centre, half, yaw);
}
/** soulsimulation/soulsimulation#12090: the refusal of an edit that moves a house where nobody could walk into it (`creator/shut-in.mjs`), as the
 *  world says of a check of it; null for any other, and where the world cannot be asked. Only for one house, asked for by a command that may
 *  step aside (`req.aside`): with `--exact`, with `--by` and among several houses the edit is made and the world's note says what it shuts off. */
async function doorShut(w, req) {
  if (typeof wire.wireEditCheck !== 'function' || w.ops.some((o) => o?.through)) return null;
  const moved = w.ops.flatMap((o, k) => (o?.op === 'move' && (Array.isArray(o.at) || Array.isArray(o.atUm)) && o.node !== undefined ? [{ id: String(o.node), op: k }] : []));
  if (!moved.length) return null;
  const rows = rowsOf(copy), under = new Map();
  for (const r of rows.values()) if (r.parent !== undefined && r.parent !== null) under.set(String(r.parent), [...(under.get(String(r.parent)) ?? []), String(r.id)]);
  const all = (id) => { const out = []; for (const todo = [id]; todo.length;) for (const c of under.get(todo.pop()) ?? []) { out.push(c); todo.push(c); } return out; };
  const houses = moved.map((m) => ({ ...m, under: all(m.id) })).filter((m) => m.under.some((id) => /:floor(@|$)/.test(String(rows.get(id)?.kind))));
  if (houses.length !== 1) return null;
  const { aside: _, ...plain } = req, c = await editOnce({ ...plain, check: true });
  const id = c.ok === true ? shutIn(c.note, houses) : null;
  if (id === null) return null;
  const { op } = houses.find((h) => h.id === id), o = w.ops[op], [x, , z] = Array.isArray(o.at) ? o.at.map((v) => Math.round(v / 10) / 100) : o.atUm.map((v) => Math.round(v / 1e4) / 100);
  return { ok: false, code: DOOR_SHUT, op, detail: `${nodeSaid(id)} would stand at ${x},${z} with a way in shut: a floor of it that can be walked to now could not be reached any more. It stands where it was. --exact puts it there all the same; more open ground: \`god free <W>x<D> --near ${x},${z}\`` };
}
/** What a check of the world's is answered with when the world has not judged it. */
const NOT_ASKED = new Set(['edit.unanswered', 'edit.no-connection', 'edit.no-copy', 'edit.check-unavailable', 'edit.check-has-words', 'edit.stale', 'edit.batch']);
/** soulsimulation/soulsimulation#12090: the refusal of an edit that sets a house on a way people walk through (`crosses`' `cut`), with the nearest clear
 *  ground; null for any other. Only for a command that may step aside (`req.aside`): `--exact` sets it there, and the answer says what it stands across. */
function onWay(w, across) {
  const ops = w.asked ?? w.ops, op = (c) => ops.findIndex((o) => (c.id === undefined ? o?.op === 'place' && (o.name ?? 1) === c.name : o?.op === 'move' && String(o.node) === c.id));
  const cut = (across?.cut ?? []).find((c) => op(c) >= 0 && !ops[op(c)].through);
  if (!cut) return null;
  const o = ops[op(cut)], [x, , z] = Array.isArray(o.at) ? o.at.map((v) => Math.round(v / 10) / 100) : o.atUm.map((v) => Math.round(v / 1e4) / 100), [way, ...more] = cut.ways;
  const what = cut.id === undefined ? `the ${plainOf(typeof o.kind === 'string' ? o.kind : 'house').split(':').pop()}` : nodeSaid(cut.id);
  return { ok: false, code: ON_WAY, op: op(cut), detail: `${what} would stand on the path ${nodeSaid(way.id)}${more.length ? ` and ${more.length} more` : ''} at ${x},${z}, and who walks there would come to its walls. ${cut.id === undefined ? 'Nothing is placed' : 'It stands where it was'}. ${cut.nearest ? `Clear ground for it is ${cut.nearest.distance} m away: --at ${cut.nearest.at.join(',')}; ` : cut.nearest === null ? 'No clear ground for it is near; ' : ''}--exact puts it on the path all the same` };
}
/** `{ left, leads }`: the paths the edit leaves behind, and the ids of those that led to what it moves (`creator/left-paths.mjs`), read on the copy as it
 *  is before it; `{}` for none, and for what cannot be read. */
function pathsOf(ops) {
  try {
    if (!ops.some((o) => ['move', 'remove'].includes(o?.op))) return {};
    const rows = rowsOf(copy), entries = heldKinds(), own = (r, k) => r.fields?.get(k) ?? r.fields?.get(BigInt(k));
    const plans = (r) => {
      const [w, , y] = (r.rot ?? [2 ** 30, 0, 0, 0]).map((c) => Number(c) / 2 ** 30), co = w * w - y * y, si = 2 * w * y;
      return plansOf(kindFacts(r.entry ?? r.kind, {}, entries).entry, own(r, 12), Number(own(r, 23) ?? 1e6) / 1e6, (x, z) => [Number(r.pos[0]) / 1e6 + (x * co + z * si) / 1000, Number(r.pos[2]) / 1e6 + (z * co - x * si) / 1000]);
    };
    const about = { rows, space: copySpace(planRows([...rows.values()])), ground: groundRow()?.id, plansOf: plans };
    return { left: pathsLeft(ops, about), leads: pathsTo(ops, about) };
  } catch { return {}; }
}
/** soulsimulation/soulsimulation#11484: where the thing `no` (a refusal) names goes instead of its taken spot, or why it stays refused, as
 *  `{ aside: { op, from, to, by_mm, no } }` in mm (`creator/free-place.mjs`), for an edit that asked (`req.aside`); `{}` for any other. */
async function asideOf(no, ops, req) {
  const asked = ops[no.op];
  if (!req.aside || !asked || !TAKEN.has(no.code) || (!freeIn(no) && !OWN.has(no.code))) return {};
  try {
    // `at` is over the ground for what stands on it (things.mjs groundedOps); the world's spot is in the ground's own frame
    const op = Array.isArray(asked.at) && Array.isArray(asked.atUm) ? { ...asked, at: asked.atUm.map((v) => Math.round(Number(v) / 1000)) } : asked;
    const rows = rowsOf(copy), space = copySpace(planRows([...rows.values()])), { nodes } = viewOf(copy), entries = kindsNewest(), row = op.op === 'move' ? rows.get(String(op.node)) : null;
    const up = rows.get(String(op.in ?? (row ? row.parent : [...rows.values()].find(isGround)?.id)));
    if (!up) return {};
    const parent = String(up.id), indoors = !isGround(up) && parent !== String(groundRow()?.id), entryOf = (k) => kindFacts(k, {}, entries).entry;
    const madeHere = (kind) => { const made = typeof kind === 'object' ? ops.find((o) => o?.op === 'define' && (o.name ?? 1) === kind.defined)?.entry : null; return made ? (typeof made === 'string' ? JSON.parse(made) : made) : entryOf(kind); };
    const record = madeHere(op.kind), rotOf = (o) => { const h = ((o.yaw ?? 0) / 1000) * (Math.PI / 360); return [Math.cos(h), 0, Math.sin(h), 0].map((v) => Math.round(v * 2 ** 30)); };
    const turned = op.yaw === undefined && row ? row.rot : rotOf(op);
    // a house that came without boxes of its own is as large as its kind
    const held = row ? space.find(String(row.id)) : null, asKind = held && !held.solids?.length ? { solids: solidsOf(entryOf(row.entry ?? row.kind), Number(held.scale ?? 1e6) / 1e6) } : {};
    const thing = { ...(row ? { ...held, ...asKind } : { kind: op.kind, solids: op.fields?.[12] ?? solidsOf(record, Number(op.fields?.[23] ?? 1e6) / 1e6), scale: Number(op.fields?.[23] ?? 1_000_000) }), rot: turned };
    const off = offSpot(space, guardsIn({ rows, nodes, space, entryOf, claim: req.claim, beside: no.code === ON_WAY })(), thing, { parent, indoors, from: op.at });
    // what may hold up a thing over the ground or its floor: the one it is in, and what stands beside it there
    const own = (r, k) => r.fields?.get(k) ?? r.fields?.get(BigInt(k)), level = [2 ** 30, 0, 0, 0], um = (at) => at.map((v) => v * 1000);
    const shape = (r, at, rot) => ({ at, q: rot.map((v) => Number(v) / 2 ** 30), boxes: boxesOf(entryOf(r.entry ?? r.kind), own(r, 12), Number(own(r, 23) ?? 1e6) / 1e6) });
    const beside = [...rows.values()].filter((r) => String(r.parent) === parent && r !== row && !r.soul && r.pos && (r.slot === undefined || r.slot === null));
    const things = [...beside.map((r) => shape(r, r.pos.map(Number), r.rot ?? level)), ...(indoors ? [shape(up, [0, 0, 0], level)] : [])];
    const high = indoors ? undefined : (await liftOf()).lift, heightAt = (x, z) => { const h = high(x * 1000, z * 1000); return h === null ? null : h / 1000; }, ground = high ? heightAt(op.at[0], op.at[2]) ?? 0 : 0;
    const over = indoors ? op.at[1] : op !== asked ? asked.at[1] : op.at[1] - ground, raised = over > RAISED_MM && heldUp(things, um(op.at));
    const guard = (to) => off(to) ?? (raised && !heldUp(things, um(to)) ? 'air' : null);
    const close = req.aside.close?.includes(no.op);
    // what the same edit puts down is not in the copy yet, and is in the way all the same
    for (const [k, o] of ops.entries()) if (k !== no.op && o?.op === 'place' && Array.isArray(o.at) && (o.slot ?? null) === null && ((o.in ?? null) === null || rows.has(String(o.in)))) space.add({ id: `placed-${k}`, name: 'a thing of this edit', kind: typeof o.kind === 'string' ? o.kind : 'its own', parent: String(o.in ?? [...rows.values()].find(isGround)?.id), scale: Number(o.fields?.[23] ?? 1_000_000), pos: um(o.at.map(Number)), rot: rotOf(o), solids: o.fields?.[12] ?? solidsOf(madeHere(o.kind), Number(o.fields?.[23] ?? 1e6) / 1e6) });
    // read before the spots tried below stand in the plan; what stands on something keeps to the world's own spot: the plan has no tops
    const round = raised ? null : spotsRound(space, thing, { parent, indoors, from: op.at, entryOf, record, ...(high ? { lift: (x, z) => { const h = heightAt(x, z); return h === null ? null : h - ground; } } : {}) });
    const step = stepAside(op, no, { parent, indoors, close, guard });
    if (!step) return {};
    // put half into a house, through its wall: beside it is another place, not the one meant
    if (!indoors && !OWN.has(no.code) && !waysIn(record ?? entryOf(thing.kind)).length) {
      const room = halfIn(planHere(space, thing, parent, op.at), space.gather(space.pointOf(parent, op.at).map((v) => v.toFixed(6)).join(','), GATHER_M).rooms.filter((r) => Math.abs(r.y ?? 0) < 4)), of = room && space.planOf(space.aboveOf(room.id, 'eden:floor'))?.parent;
      if (room) return { aside: { op: no.op, from: op.at, ...step, no: `it is put partly into ${of ? nodeSaid(of) : 'a house'}, through its wall, and beside that it would not be. ${saysIt() && no.fix === THROUGH_FIX ? 'If it is meant to stand there, say so (--through); if not, choose' : 'Choose'} a spot: move or place it --at x,z` } };
    }
    const wider = OWN.has(no.code) ? [{ from: 500, apart: 1000 }] : [], most = indoors || close ? INSIDE_MM : no.code === ON_WAY ? OFF_WAY_MM : OUTSIDE_MM;
    return { aside: { op: no.op, from: op.at, ...(round ? inTurn(step, round, () => round.near(most, guard, step.no ? [] : [step], ...wider)) : step) } };
  } catch { return {}; } // words that cannot be worked out leave the refusal as it is
}
/** `place --each` and `place --scatter` (creator/many-places.mjs): one of a kind beside each thing picked, or so many over
 *  open ground, each spot chosen on the copy; `w.avoid`: spots the world has refused. Metres. */
/** The last wood asked for: what `scatterSpots` keeps between its tries. */
let woodOf = null;
async function manyBatch(w, claim, checking) {
  const lifted = await liftOf();
  if (lifted.ok === false) return lifted;
  const { nodes } = viewOf(copy);
  // a ground without heights is flat: its edge is the world's to say, as for a scene
  const under = lifted.ground ?? nodes.find((n) => /:ground$/.test(String(n.kind).split('@')[0]))?.id;
  if (under === undefined) return { ok: false, code: 'place.no-area', detail: 'this world has no open ground' };
  const rows = rowsOf(copy), space = copySpace(planRows([...rows.values()])), entries = kindsNewest(), ground = String(under);
  const entryOf = (k) => kindFacts(k, {}, entries).entry, avoid = Array.isArray(w.avoid) ? w.avoid : [];
  const inside = (words) => selectIn(nodes, new Map([...rows.values()].map((r) => [r.id, writtenOf(r)])), words);
  const guardIn = guardsIn({ rows, nodes, space, entryOf, claim, lift: lifted.lift });
  const notOf = (more = []) => [...(w.not === undefined ? [] : [w.not]), ...(w.without ?? []), ...more].join(',') || undefined;
  try {
    let spots, says, expect, left_out;
    const fewer = w.exact === true ? undefined : (those) => { left_out = those; }; // what fits is placed, the rest is named (#11484)
    // as many as `select` asks for wait for a yes: it stands for these words and what stands there now, once
    const large = (n, what, mark) => {
      const no = countRefusal(n, checking ? undefined : w.expect, { mark });
      if (!no || checking) { expect = no?.expect; return null; }
      return { ...no, detail: no.code === 'select.how-many' ? `this would place ${what}. Nothing placed yet` : `--expect ${w.expect} does not stand for this: now it would place ${what}. Nothing placed` };
    };
    if (w.scatter !== undefined) {
      const at = regionOf(w, space, inside), kinds = String(w.kind).split(',').map((k) => k.trim()).filter(Boolean), { avoid: _a, scatter: _n, expect: _e, exact: _x, ...said } = w; // the count is no part of the seed: fewer are the first of as many
      // what was free is looked for once for a wish: asked again for a spot the world refused, it is used up
      const wish = JSON.stringify([w.scatter, said]);
      if (!avoid.length || woodOf?.wish !== wish) woodOf = { wish };
      spots = scatterSpots({ rings: at.rings, kinds, n: Number(w.scatter), avoid, fewer, seed: JSON.stringify(said), ...(w.gap === undefined ? {} : { gap: Number(w.gap) }) }, { space, entryOf, guard: guardIn(at.ids ?? []), memo: woodOf });
      const have = standingIn(at.rings, kinds, [...rows.values()], space), [a, b] = [0, 1].map((k) => at.rings.flat().map((p) => p[k])), [x0, z0, x1, z1] = [Math.min(...a), Math.min(...b), Math.max(...a), Math.max(...b)].map(Math.round);
      const what = `${left_out ? `${spots.length} of ${w.scatter}: ` : ''}${kindsCounted(spots).join(', ')}${kinds.length > 1 ? '' : ` x ${spots.length}`} in ${nameSaid(at.name, `x ${x0} to ${x1}, z ${z0} to ${z1}`)}${have ? `; ${have} already stand${have === 1 ? 's' : ''} there` : ''}${left_out ? `; no room for ${Number(w.scatter) - spots.length} more${left_out.length ? ` (in the way: ${left_out.join(', ')})` : ''}, a place about ${Math.ceil(Math.sqrt(Number(w.scatter) / spots.length) * 11) / 10} times as wide holds them all` : ''}`;
      left_out = undefined;
      const no = large(Number(w.scatter), what, markOf([], w, { world: seat.world, at: ['scatter', w.scatter, have, said] }));
      if (no) return no;
      says = `placed ${what}`;
    } else {
      const byIds = /^[0-9a-f]+-\d+(,\s*[0-9a-f]+-\d+)*$/.test(String(w.each)), listed = idsOf(nodes, { ...(byIds ? { ids: w.each } : {}), not: notOf() });
      if (listed.ok === false) return listed;
      const pair = (v, n) => { if (v === undefined) return undefined; const p = String(v).split(',').map(Number); if (p.length !== n || !p.every(Number.isFinite)) throw Object.assign(new Error(`${v} is not ${n} numbers in metres`), { code: 'place.flag' }); return p; };
      const where = w.in === undefined ? {} : inside(w.in);
      if (where.ok === false) return where;
      const all = selectOf(nodes, { ...(byIds ? {} : { kind: w.each }), ...listed, ...where, area: pair(w.area, 4), near: pair(w.near, 2), radius: w.radius === undefined ? undefined : Number(w.radius) });
      // what is in or on another thing has no ground beside it
      const onFloor = (r) => { const n = rows.get(r.id), up = rows.get(n?.parent); return n?.slot === undefined && (!up || /:(ground|room|floor|place|world)$/.test(String(up.kind).split('@')[0])); };
      const picked = all.filter(onFloor);
      const left = all.length - picked.length, ids = picked.map((r) => r.id), plainKindOf = String(w.kind).split('@')[0];
      if (!picked.length) return { ok: false, code: 'select.nothing', detail: all.length ? `all ${left} are in or on another thing: nothing is placed beside those` : `nothing matches --each ${w.each}; nothing placed` };
      if (picked.length > MANY_MOST) return { ok: false, code: 'select.too-many', count: picked.length, detail: `${picked.length} match: at most ${MANY_MOST} at once; narrow them with --in, --near or --area. Nothing placed` };
      const guard = guardIn([]), told = spotsOf(nodes), byId = new Map(nodes.map((n) => [n.id, n]));
      const called = (id) => calledOf(byId.get(id), told.get(id), rows.get(id)?.titled ? rows.get(id).name : undefined);
      const rooms = roomsWords(ids, rows), have = besideAlready(ids, plainKindOf, [...rows.values()], space, w.dist === undefined ? undefined : Number(w.dist)).length; // before the new ones are put on this copy
      spots = eachSpots(ids, String(w.kind), { space, entries, ground, dist: w.dist, called, fewer, kept: w.kept, guard: (p, ...on) => (avoid.some((a) => Math.hypot(a[0] - p[0], a[1] - p[1]) < 0.3) ? 'thing' : guard(p, ...on)) });
      const what = `${spots.length} ${plainKindOf}, one at each of ${left_out ? `${spots.length} of the ${picked.length} ` : ''}${kindsCounted(picked).join(', ')}${where.within ? ` in ${nameSaid(where.within.name)}` : ''}${rooms ? `, they stand${rooms}` : ''}${have ? `; ${have} of them ${have === 1 ? 'has' : 'have'} one there already` : ''}${left ? `; ${left} more in or on other things left out` : ''}${left_out ? `; no room beside ${left_out.length}: ${left_out.slice(0, 3).map((l) => l.name).join('; ')}${left_out.length > 3 ? `; and ${left_out.length - 3} more` : ''}` : ''}`;
      const no = large(picked.length, what, markOf(ids, w, { world: seat.world, at: ['each', plainKindOf, w.dist ?? null, have] }));
      if (no) return no;
      says = `placed ${what}`;
    }
    const g = await grounded(placesOf(spots, { space, ground, kind: String(w.kind), heightOf: (id, parent) => { const r = rows.get(String(id)), y = Math.round(Number(r?.pos?.[1] ?? 0) / 1000); return String(r?.parent) === parent && y > 0 && y <= 500 ? y : 0; } }));
    // for a refusal: the spots of the others, by the thing each is beside
    const rest = (at) => (w.each === undefined ? undefined : Object.fromEntries(spots.filter((s) => s.at !== at).map((s) => [s.of, { in: s.in, at: s.at, yaw: s.yaw }])));
    if (g.ok === false) { const at = spots[g.op]?.at; return { ...g, spot: at, ...(at ? { kept: rest(at) } : {}) }; }
    return { ...g, says, ...(left_out ? { left_out } : {}), ...(expect ? { expect } : {}), spots: spots.map((s) => s.at), rest, blocking: (detail) => spotBlocking(detail, spots, space) };
  } catch (e) {
    if (!e.code) throw e;
    return { ok: false, code: e.code, detail: String(e.message).slice(0, 400), ...(e.choices ? { choices: e.choices } : {}), ...(e.fits !== undefined ? { fits: e.fits } : {}), ...(e.without ? { not: notOf(e.without), without: e.without, named: e.named } : {}), ...(e.nearest ? { nearest: e.nearest } : {}) };
  }
}
/** The copy's rows as `copySpace` reads them (`space`'s nodes). */
const planRows = (rows, overOf = () => ({}), written = false) => { const shapes = shapesOf(copy); return rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, parent: r.parent, ...(r.pos ? { pos: r.pos } : {}), ...(r.rot ? { rot: r.rot } : {}), ...(r.soul ? { soul: r.soul } : {}), ...(r.aliases ? { aliases: r.aliases } : {}), ...(written && r.called ? { called: r.called } : {}), ...shapes.get(r.id), ...overOf(r) })); };
/** How many of each kind are among `rows`, by its plain name, most first, in words; four kinds at most. */
function kindsCounted(rows) {
  const by = new Map();
  for (const r of rows) { const k = String(r.kind).split('@')[0]; by.set(k, (by.get(k) ?? 0) + 1); }
  const all = [...by].sort((a, b) => b[1] - a[1]);
  return all.length < 2 ? all.map(([k]) => k) : [...all.slice(0, 4).map(([k, n]) => `${n} ${k}`), ...(all.length > 4 ? [`${all.length - 4} more kinds`] : [])];
}
/** A refusal of an edit of many things, with the thing it was refused for: the world gives only its operation's number. */
function namingThing(v, w) {
  if (v?.ok !== false) return v;
  if (w.spots) { // `place --each`, `--scatter`: the spot it was refused for, to be passed over
    const spot = v.op === undefined ? w.blocking(v.detail) : w.spots[Number(v.op)];
    return { ...v, ...(spot ? { spot, kept: w.rest(spot) } : {}) };
  }
  if (v.op === undefined && w.things) { // `select --lean` and its like: the one somebody uses, or that covers a seat's free place
    const id = movedOf(v, w.things, (detail) => spotBlocking(detail, w.things, w.space()));
    return id ? { ...v, thing: id } : v;
  }
  if (v.op === undefined) return v;
  if (!w.called) return v;
  const id = nodeOfOp(w.ops, Number(v.op));
  // some of the world's details name it already
  const said = v.detail ?? v.code;
  return id === null ? v : { ...v, thing: id, detail: `${(said.match(/[0-9a-f]+-\d+/g) ?? []).includes(id) ? '' : `${w.called(id)}: `}${said}. Nothing changed` };
}

/** #3728: `clone <id> [--at x,z] [--count n] [--step dx,dz] [--yaw r]` as an import plan of the copies. */
async function clonePlan(w) {
  const at = metresPair(w.at), step = metresPair(w.step), count = w.count === undefined ? 1 : Number(w.count);
  const yaw = w.yaw === undefined ? undefined : Number(w.yaw);
  for (const [v, f] of [[at, 'at'], [step, 'step']]) if (v && (v.length !== 2 || v.some((n) => !Number.isFinite(n)))) return { ok: false, code: 'clone.flag', detail: `--${f} x,z in metres` };
  if (yaw !== undefined && !Number.isFinite(yaw)) return { ok: false, code: 'clone.flag', detail: `--yaw r in radians, not ${w.yaw}` };
  if (!daemon.copyVersion) return { ok: false, code: 'edit.no-copy', detail: 'no copy of the world yet' };
  const target = viewOf(copy), src = target.nodes.find((n) => n.id === String(w.ref ?? ''));
  const width = src ? kindsIn(kindsDir(home, seat.world))[String(src.kind).split('@')[0]]?.geometry?.bounds_mm?.[0] : undefined;
  const lifted = await liftOf();
  if (lifted.ok === false) return lifted;
  const made = cloneFile(target.nodes, w.ref, { at, step, count, yaw, width, ...lifted });
  if (made.ok === false) return made;
  const entry = recordOfKind(target.nodes); // a copied hill has no boxes, as the one it is copied from (soulsimulation/soulsimulation#11240)
  let plan;
  // #5006 row 33: a copy keeps its titles and calendar words, as an import of an export does
  try { plan = importOf({ ...made.file, words: target.words }, target, { copy: true, unboxed: (kind) => standsUnboxed(entry(kind)) }); } catch (e) { return { ok: false, code: e.code ?? 'import.format', detail: String(e.message ?? e).slice(0, 200) }; }
  return { plan, says: made.says, copies: made.file.nodes.filter((n) => n.parent === src.parent && n.id.startsWith('clone-')).map((n) => n.id) };
}

/** `w`'s batch with the colour asked for with what it places (`--colour`), in the same edit. */
function coloured(w, all) {
  if (!Array.isArray(w?.ops) || (all === undefined && !w.ops.some((o) => o?.colour))) return w;
  const p = painting(w.ops, all, (kind) => { const kinds = heldKinds(); return kinds[String(kind).split('@')[0]] ?? [Object.values(kinds).filter((e) => e.kind.split(':').pop() === kind)].find((m) => m.length === 1)?.[0]; });
  return p.ok === false ? p : { ...w, ops: p.ops };
}
/** What `worldBatch` made, with a colour set on a part only where the page paints that part (`paintedOps`); or its refusal. */
async function batchFor(req) {
  // soulsimulation/soulsimulation#11583: a flag the verb never looked at is refused, not passed over
  const asked = req.world ? reading(req.world) : null, w = await offLow(req, coloured(await worldBatch(asked ? { ...req, world: asked.words } : req), req.world?.colour === undefined ? undefined : asked.words.colour));
  if (w.ok === false || !Array.isArray(w.ops)) return w;
  if (asked?.words.verb === 'move' && asked.words.through) w.ops = meantThrough(w.ops);
  const idle = asked?.unread();
  if (idle) return idle;
  const made = paintedBatch(w, req.release);
  // an import, and an export sent back, bring their land with them
  return made.ok === false || req.going || req.at !== undefined || req.land === 'kept' ? made : levelled(made, req.claim);
}

/** soulsimulation/soulsimulation#11568: a batch that sets a house on sloping land, with the ground under it levelled in the
 *  same edit (`creator/level.mjs`), and `land`, what to say of it. The house is never refused for its land: where that
 *  cannot be levelled the batch goes as it was, with why. */
async function levelled(w, claim) {
  const set = w.ops.filter((o) => ['place', 'move'].includes(o?.op) && (o.at || o.atUm));
  if (!set.length) return w;
  try {
    const rows = rowsOf(copy), kinds = heldKinds(), defined = new Map(w.ops.filter((o) => o?.op === 'define').map((o) => [definedKind(o), typeof o.entry === 'string' ? JSON.parse(o.entry) : o.entry]));
    const entryOf = (k) => defined.get(k) ?? kinds[k] ?? kinds[String(k).split('@')[0]];
    const rowOf = (id) => { const r = rows.get(id); return r && { parent: r.parent, kind: r.entry ?? r.kind, fields: Object.fromEntries([...(r.fields ?? [])].map(([n, v]) => [Number(n), v])) }; };
    const { footOf, housesOn, levelOps, othersOn } = await import('../creator/level.mjs');
    // the kinds' pins and the ground's heights are read only for an edit that sets a house
    if (!set.some((o) => footOf(entryOf(o.op === 'move' ? rowOf(String(o.node))?.kind : o.kind)))) return w;
    const read = JSON.parse(batchOf(w.ops, claim, new Map())), list = Array.isArray(read) ? read : read.ops;
    const { ground, lift } = await liftOf(), houses = housesOn(list, { ground, lift, entryOf, rowOf });
    if (!houses.length) return w;
    const { groundOf } = await import('../creator/terrain/land.mjs'), gone = new Set(list.filter((o) => ['move', 'remove'].includes(o.op)).map((o) => String(o.node)));
    const standing = [...rows.values()].flatMap((r) => {
      const foot = r.parent === ground && r.pos && !gone.has(r.id) ? footOf(entryOf(r.entry ?? r.kind)) : null;
      return foot ? [{ foot, at: r.pos.map(Number), q: (r.rot ?? [2 ** 30, 0, 0, 0]).map((c) => Number(c) / 2 ** 30), scale: Number(rowOf(r.id).fields[23] ?? 1e6) / 1e6 }] : [];
    });
    const { nodes } = viewOf(copy), there = [...rows.values()].filter((r) => !gone.has(r.id)), space = copySpace(planRows(there)), entries = kindsNewest();
    const guard = guardOf({ space, nodes: nodes.filter((n) => !gone.has(String(n.id))), claims: claimsOf(nodes), claim, coverOf: (k) => !!kindFacts(k, {}, entries).entry?.ground });
    const inputs = houses.map((h) => ({ ...space.gather(`${h.at[0] / 1e6},${h.at[2] / 1e6}`, 40), named: null }));
    const taken = (p, size) => { const g = guard(p, size), [c] = g === 'court' ? space.outlinedNear(p, size[0] / 2) : []; if (g) return c ? `${c.name ?? WHY[g]} (${c.id})` : WHY[g] ?? g; const t = inputs.flatMap((input) => blocking(input, p, size))[0]; return t ? `${t.name ?? 'a thing'} (${t.id})` : null; };
    const made = levelOps(houses, { g: groundOf(copy), gone, standing, taken, others: othersOn(list, { ground, lift, houses }) });
    const left = (why) => ({ ...w, land: `the ground under it is not level, and was left as it is: ${why}` });
    if (made.no) return left(made.no);
    if (!made.ops.length) return w;
    const to = new Map(made.heights), ops = [...w.ops.map((o, i) => { if (!to.has(i)) return o; const { at, ...rest } = o, [x, , z] = list[i].at; return { ...rest, atUm: [Number(x), to.get(i), Number(z)] }; }), ...made.ops];
    if (ops.length > 256 || tooMany({ ...w, ops })) return left('one edit has room for 256 operations, and this one is full');
    const v = checkOn(ops, claim);
    return !v.ok && checkOn(w.ops, claim).ok ? left(v.detail ?? v.code) : { ...w, ops, asked: w.ops, land: made.says };
  } catch { return w; } // the land verbs' model is not here: the house goes in as it was asked
}

/** The batch `w` with its colours as the fields that hold them (`creator/painted.mjs`); `release`: the world's, when the command asked it. */
function paintedBatch(w, release) {
  const rowOf = (id) => rowsOf(copy).get(String(id)), placed = (id) => (typeof id === 'number' ? w.ops.find((o) => o?.op === 'place' && o.name === id) : undefined);
  const p = paintedOps(w.ops, { resizes: !!w.varied?.resized, release,
    kindOf: (id) => (placed(id) ?? rowOf(id))?.kind, entryOf: (kind) => heldKinds()[kind],
    storeysOf: (id) => { let most = 0; if (!placed(id)) for (const r of rowsOf(copy).values()) if (r.parent === String(id) && Number.isInteger(r.level) && String(r.kind).split('@')[0] === 'eden:floor') most = Math.max(most, r.level + 1); return most; },
    heldOf: (id) => { const r = placed(id) ? null : rowOf(id); return r && ownFields({ fields: r.fields }).find(([n]) => Number(n) === F_TINT)?.[1]; },
  });
  return p.ok === false ? p : { ...w, ops: p.ops, ...(p.plainer ? { plainer: p.plainer } : {}), ...(p.tint ? { tint: p.tint } : {}) };
}
/** What the answer to the batch `w` says besides: the ground levelled for its houses, what an older page paints of its colours, and those a house is left with. */
const besides = (w) => ({ ...(w.land ? { land: w.land } : {}), ...(w.plainer ? { plainer: w.plainer } : {}), ...(w.tint ? { tint: w.tint } : {}) });

/** soulsimulation/soulsimulation#11583: what `ops` take away with the things they remove, in words, as `{ says, itself }`: a house
 *  goes with all that is in it, and a world before soulsimulation/soulsimulation#11587 counts nothing; `itself`, without that
 *  count. With `taking` (the verb `remove`) a thing that is a
 *  Soul's own, or holds one or a Soul, is refused first, with what it holds and the command that does it all the same. */
function takenAway(ops, taking) {
  const ids = Array.isArray(ops) ? ops.filter((o) => o?.op === 'remove' && o.node !== undefined).map((o) => String(o.node)) : [];
  if (!ids.length) return null;
  const { nodes } = viewOf(copy), byId = new Map(nodes.map((n) => [n.id, n])), held = underOf(nodes, ids), rows = rowsOf(copy);
  if (!ids.every((id) => byId.has(id)) || (!taking && !held.things)) return null;
  const spots = spotsOf(nodes), called = (id) => calledOf(byId.get(id), spots.get(id), rows.get(id)?.titled ? rows.get(id).name : undefined);
  const what = ids.length === 1 ? called(ids[0]) : `${ids.length} things`, it = ids.length === 1 ? 'it' : 'them';
  const things = held.ids.filter((id) => !NO_THING.test(String(byId.get(id).kind).split('@')[0])), many = (n) => `${n} thing${n === 1 ? '' : 's'}`;
  if (taking) {
    const nameOf = (soul) => nameSaid([...rows.values()].find((r) => r.soul === soul)?.name, `the Soul ${soul}`);
    const theirs = taking.owned ? [] : [...soulsOf(nodes, [...ids, ...things])], gone = new Set([...ids, ...held.ids]);
    const inside = taking.waits ? [] : [...rows.values()].filter((r) => r.soul && gone.has(String(r.parent)));
    if (theirs.length || inside.length) {
      const some = (list, say) => `${list.slice(0, 6).map(say).join('; ')}${list.length > 6 ? `; and ${list.length - 6} more` : ''}`;
      const said = [...(theirs.length ? [`A Soul's own: ${some(theirs, ([id, who]) => `${called(id)}, ${nameOf(who)}'s`)}`] : []), ...(inside.length ? [`In it now: ${some(inside, (r) => nameSaid(r.name, `the Soul ${r.soul}`))}`] : [])];
      const again = `remove ${ids.join(' ')}${theirs.length || taking.owned ? ' --owned' : ''}${inside.length ? ' --when-clear' : ''}`;
      return { ok: false, code: 'remove.holds', in_them: things.length, ...(theirs.length ? { owned: theirs.map(([id]) => id) } : {}), ...(inside.length ? { souls: inside.map((r) => r.soul) } : {}),
        detail: `${what}${things.length ? `, with ${many(things.length)} in it` : ''}. ${said.join('. ')}. Nothing changed. \`${again}\` takes it away${things.length ? ' with all of that' : ''}${inside.length ? ', once nobody is in it' : ''}` };
    }
  }
  const kinds = kindsCounted(things.map((id) => byId.get(id)));
  return { itself: `removed ${what}`, says: `removed ${what}${things.length ? ` and ${many(things.length)} in ${it} (${kinds.join(', ')})` : ''}` };
}

/** soulsimulation/soulsimulation#11537: what whoever gets the things `ops` mark can do with them that nobody else can (a house's doors are
 *  locked by its owner alone), as one sentence after `said`; `who` null for the god or a group. Of a few things only: it reads every row for each. */
const LOCKS_ASKED = 4;
function withLocks(said, ops, who) {
  const nodes = [...new Set(ops.map((o) => String(o.node)))];
  if (nodes.length > LOCKS_ASKED) return said;
  const rows = rowsOf(copy), kinds = heldKinds(), can = new Map(nodes.flatMap((n) => ownersActs(rows, kinds, n, (r) => marksOf(r).marks ?? {})).map((c) => [c.id, c]));
  return [said, givenSaid(who, [...can.values()])].filter(Boolean).join('; ') || null;
}
/** #11583: a mark for a Soul that is not in the world counts for nobody there: said, for an id is easily another's. */
function ownersSaid(ops) {
  const asked = Array.isArray(ops) ? [...new Set(ops.filter((o) => o?.op === 'set' && Number(o.field) === 143 && /^[0-9a-f]{32}-\d+$/.test(String(o.value))).map((o) => String(o.value)))] : [];
  const given = (is) => ops.filter((o) => o?.op === 'set' && Number(o.field) === 143 && is(String(o.value)));
  if (!asked.length) { const shared = Array.isArray(ops) ? given((v) => /^(owner:god$|group:)/.test(v)) : []; return shared.length ? withLocks(null, shared, null) : null; }
  const here = new Map([...rowsOf(copy).values()].filter((r) => r.soul).map((r) => [String(r.soul), r.name])), away = asked.filter((id) => !here.has(id));
  if (away.length) return `marked, but no Soul with the id ${away.join(', ')} is in the world now`;
  const called = (id) => nameSaid(here.get(id), `the Soul ${id}`), said = `now ${asked.map(called).join(' and ')}'s`;
  return asked.length === 1 ? withLocks(said, given((v) => v === asked[0]), called(asked[0])) : said;
}
/** #11831: an owner given by its body's id, the only one `describe` shows a creator of a Soul, is the Soul whose body it is. */
function ownersMeant(ops) {
  if (!Array.isArray(ops) || !ops.some((o) => o?.op === 'set' && Number(o.field) === 143)) return ops;
  const rows = rowsOf(copy);
  return ops.map((o) => { const soul = o?.op === 'set' && Number(o.field) === 143 ? rows.get(String(o.value))?.soul : undefined; return soul ? { ...o, value: String(soul) } : o; });
}

/** The batch an edit or a check carries: its own ops, or a world verb's (#3695) made from the copy now. The land
 *  verbs load today's ground model (`packages/ground`, zod) only when used. */
async function worldBatch(req) {
  // K14: a named place inside a building is not under it, so it moves and goes with the building in the same batch.
  // The places count toward the world's 256 operations an edit, so a batch they push past it is refused here, by name.
  const ridden = async (made) => {
    if (!Array.isArray(made?.ops) || !made.ops.some((o) => o?.op === 'move' || o?.op === 'remove')) return made;
    const w = req.going || req[STOOD] ? made : await withStood(made);
    const ops = withRiders(viewOf(copy).nodes, w.ops);
    // each edit takes along what rides with its own
    if (ops.length > OPS_MOST && !w.whole && splits(w.ops)) {
      const { nodes } = viewOf(copy), along = (some) => withRiders(nodes, some), its = withoutThoseAlong(w.ops, along, new Map(nodes.map((n) => [n.id, n.kind])));
      return { ...w, ops: its, most: mostOf(its, along) };
    }
    return ops.length > 256 && ops.length > w.ops.length ? { ok: false, code: 'edit.too-many-operations', detail: `${w.ops.length} operations and ${ops.length - w.ops.length} things and named places that go with them: at most 256` } : { ...w, ops };
  };
  if (!req.world) {
    // of several to remove, one in another of them goes with it
    req = { ...req, ops: ownersMeant(req.ops) };
    const kept = req.taking && req.ops?.length > 1 ? new Set(removeOps(viewOf(copy).nodes, req.ops.map((o) => String(o.node))).map((o) => o.node)) : null, known = kept ? new Set(viewOf(copy).nodes.map((n) => n.id)) : null;
    const g = await grounded(kept ? req.ops.filter((o) => kept.has(String(o.node)) || !known.has(String(o.node))) : req.ops), away = g.ok === false ? null : takenAway(g.ops, req.taking);
    if (g.ok === false || away?.ok === false) return g.ok === false ? g : away;
    const marks = ownersSaid(g.ops), [says, itself] = [away?.says, away?.itself].map((s) => [s, marks].filter(Boolean).join('; '));
    return ridden({ ...g, ...(says ? { says } : {}), ...(itself ? { itself } : {}) });
  }
  if (req.world.verb === 'land' || req.world.verb === 'expand') {
    let land;
    try { land = await import('../creator/terrain/land.mjs'); } catch (e) {
      return { ok: false, code: 'land.unavailable', detail: `the land verbs need Node 22.18 or later, and packages/ground and zod beside this client: ${String(e.message ?? e).slice(0, 160)}` };
    }
    return land.landOps(copy, req.world, () => ({ space: copySpace(planRows([...rowsOf(copy).values()])), entries: heldKinds(), walks: walksServed(home, seat.world) }));
  }
  if (req.world.verb === 'place' && (req.world.each !== undefined || req.world.scatter !== undefined)) return manyBatch(req.world, req.claim, req.op === 'check' || req.check === true);
  // #3728: a road or an area, laid on the open ground (`creator/shapes.mjs`).
  if (req.world.verb === 'place' || PLACE_VERBS.includes(req.world.verb) || PART_VERBS.includes(req.world.verb)) {
    // A plain kind is the world's pinned one, else the one its nodes already use (a served home holds no kinds text).
    const found = worldOf(copy), want = req.world.verb === 'place' ? String(req.world.kind ?? '') : req.world.verb === 'label' ? 'eden:part' : 'eden:place';
    let kind = want;
    if (!want.includes('@') && !Object.keys(pinned()).length) for (const m of found.nodes.values()) if (String(m.get(2)).split('@')[0] === want) { kind = String(m.get(2)); break; }
    // K15: a labelled part, where a Soul stands to use it (`creator/parts.mjs`)
    if (req.world.verb === 'label') {
      const held = () => kindsIn(kindsDir(home, seat.world));
      let entries = held();
      if (req.world.as !== undefined && !Object.keys(entries).length) { await kindsCome(); entries = held(); } // a home of its first seconds
      return partOps(kind, req.world, { nodes: viewOf(copy).nodes, rows: [...rowsOf(copy).values()], entries });
    }
    // K14: a named place, from things, a Soul or a shape (`creator/places.mjs`)
    if (req.world.verb !== 'place') return placeOps(kind, req.world, { nodes: viewOf(copy).nodes, rows: [...rowsOf(copy).values()], ground: found.ground?.id, entryOf: (k) => { const kinds = heldKinds(); return kinds[k] ?? kinds[String(k).split('@')[0]]; } });
    return shapeOps(kind, req.world, found.ground?.id);
  }
  if (req.world.verb === 'furnish') return furnishBatch(req.world, req.claim);
  if (req.world.verb === 'move') return ridden(await moveBatch(req.world));
  if (req.world.verb === 'select') return ridden(await selectBatch(req.world));
  // soulsimulation#8369: one area's own ground cover, as one edit; the whole ground's answer names the areas that
  // keep their own cover over it, so a seat that set the palette is told what still draws over it
  if (req.world.verb === 'ground' && (req.world.palette !== undefined || givesGround(req.world))) {
    const ground = worldOf(copy).ground?.id, nodes = viewOf(copy).nodes, names = new Map([...rowsOf(copy).values()].map((r) => [r.id, writtenOf(r)]));
    if (req.world.area !== undefined) return ridden((givesGround(req.world) ? areaColourOps : areaCoverOps)(nodes, ground, req.world, pinned(), names));
    const w = worldOps(copy, req.world, worldNowOrReal());
    return w.ok === false || !ground || req.world.palette === undefined ? w : { ...w, says: w.says + keptCovers(nodes, ground, String(req.world.palette).replace(/^souls:/, ''), names, pinned()) };
  }
  // a thing's spot in the world, in whatever room it stands: a bolt fell at its place within the room (#11583)
  const made = worldOps(copy, req.world, worldNowOrReal(), (id) => copySpace(planRows([...rowsOf(copy).values()])).planOf(id)?.centre), newer = made.ok === false || made.now ? null : newerOf(req.world);
  // soulsimulation/soulsimulation#11832, #11978: what only a later release knows is asked of the world first, by a dry check that changes nothing
  if (newer) return olderSaid(await editOnce({ op: 'edit', check: true, ops: [{ op: 'set', node: worldOf(copy).world.id, field: F_MOOD, value: newer.asks }], ...(req.claim !== undefined ? { claim: req.claim } : {}) }), newer) ?? made;
  return made;
}

/** What this creator has just made or changed, for a look at it (soulsimulation/soulsimulation#11473): its things by id with the edit each
 *  came from, where land was shaped (`around`: x, z and how wide, m), when, and whether where they stand says all of the
 *  last edit (`sure`; a colour, words or the weather do not show so). A wish takes many edits: those of one build, and
 *  those that follow one another within `MADE_MS`, are one thing made, as far as they hang together with the last one (`MADE_NEAR_M` from one to the next). */
let made = null;
const MADE_MS = 180_000, MADE_MOST = 2_000, MADE_NEAR_M = 20, SHOWS_BY_PLACE = ['place', 'move', 'remove', 'clone'];
/** Where the ground was shaped, `[x, z, metres wide]`, from a land verb's own words: a spot and its radius, or a path or an area. */
export function landSpot(w) {
  const read = (v) => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; } };
  const at = typeof w.at === 'string' ? w.at.split(',').map(Number) : w.at, [cx, cz, wide, deep] = String(w.rect ?? '').split(',').map(Number);
  const line = w.rect !== undefined ? [[cx - wide / 2, cz - deep / 2], [cx + wide / 2, cz + deep / 2]] : read(w.path) ?? read(w.area);
  const pts = (Array.isArray(line) ? line.map((p) => [Number(p[0]), Number(p.at?.(-1))]) : Array.isArray(at) ? [[Number(at[0]), Number(at.at(-1))]] : []).filter((p) => p.every(Number.isFinite));
  if (!pts.length) return null;
  const [x0, x1, z0, z1] = [0, 0, 1, 1].map((k, i) => Math[i % 2 ? 'max' : 'min'](...pts.map((p) => p[k])));
  return [(x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) + 2.5 * (Number(w.radius) || Number(w.width) || 12)];
}
function madeWith(req, ops, names) {
  const now = Date.now(), later = () => { if (made) made = { ...made, at: now, sure: false }; }, sky = /^(weather|sky|strike|time)/.test(req.world?.verb ?? '');
  if (req.op !== 'edit' || sky) return later();
  const around = req.world?.verb === 'land' ? landSpot(req.world) : null;
  const ids = around ? [] : [...Object.values(names ?? {}), ...(ops ?? []).map((o) => o?.node).filter((id) => typeof id === 'string')];
  if (!ids.length && !around) return later();
  const goes = made && (now - made.at < MADE_MS || (req.build !== undefined && made.build === req.build)), n = goes ? made.n + 1 : 1, all = goes ? made.ids : new Map();
  for (const id of ids) { all.delete(id); all.set(id, n); }
  for (const id of all.keys()) { if (all.size <= MADE_MOST) break; all.delete(id); }
  made = { at: now, n, build: req.build, around, ids: all, sure: !around && (ops ?? []).every((o) => SHOWS_BY_PLACE.includes(o?.op)) };
}
function madeNow(rows) {
  const here = (id) => { try { const p = placeOf(rows, id)?.pos; return p ? [Number(p[0]) / 1e6, Number(p[2]) / 1e6] : null; } catch { return null; } };
  const things = [...made.ids].filter(([id]) => { const r = rows.get(id); return !r || !(isGround(r) || r.parent === undefined || r.parent === null); });
  // one thing made is what hangs together with the last edit, from one thing to the next: a street does, a chair in another house does not
  const spots = new Map(things.map(([id]) => [id, here(id)])), last = new Set(things.filter(([, n]) => n === made.n).map(([id]) => id)), together = new Set(last);
  const by = [...last].map((id) => spots.get(id)).filter(Boolean); if (made.around) by.push([made.around[0], made.around[1], made.around[2] / 2]);
  for (let i = 0; i < by.length; i++) for (const [id, p] of spots) if (p && !together.has(id) && Math.hypot(p[0] - by[i][0], p[1] - by[i][1]) < MADE_NEAR_M + (by[i][2] ?? 0)) { together.add(id); by.push(p); }
  return { rows: things.filter(([id]) => together.has(id) && (rows.has(id) || last.has(id))).map(([id]) => { const r = rows.get(id), now = last.has(id) ? { last: true } : {}; return r ? { id, ...now, ...(r.pos ? { pos: [...r.pos].map(Number) } : {}) } : { id, ...now, gone: true }; }) };
}

/** A creator's commands, as `answer` gives them (#6098 moved them out of its switch as they were). */
export async function creatorOp(req) {
  switch (req.op) {
    case 'made': {
      if (!made) return { ok: false, code: 'made.nothing', detail: 'nothing was made here since this client\'s process started: name what to look at, or give x,z in metres' };
      return closing({ ok: true, made_at: made.at, sure: made.sure, ...(made.around ? { around: made.around } : {}) }, madeNow, { now: true });
    }
    case 'trace': {
      if (!creatorTrace) return { ok: false, code: 'trace.not-a-creator', detail: 'trace lists a creator\'s commands' };
      const n = Math.max(1, Math.min(TRACE_MOST, Number(req.n ?? 20) || 20));
      const rows = creatorTrace.last(n);
      return { ok: true, kept: creatorTrace.size, most: TRACE_MOST, refused: rows.filter((r) => !r.ok).length, rows };
    }
    // souls#7503: `now` (a `check`'s relation, resolved on the copy as it is) answers with no sync, so a check sends
    // nothing to the world (A4); without it the copy is brought current first
    case 'describe': return closing({ ok: true }, (rows) => {
      // Where each stands in its parent, mm, for placing by relation (#3694).
      const poses = posesOf(copy), clock = { courseAt: wire?.courseAt, now: worldNowOrReal() };
      // soulsimulation/soulsimulation#9461: a thing of the creator's own kind says which revision it is, short, as
      // `place` takes it back, and the newer one when there is one
      const p = pins(), facts = Object.keys(p.own).length ? revisionFacts(p) : null, said = new Map();
      // the order of the revisions as `place` reads it, for the commands that read their records themselves (`madeIn`)
      const lineage = facts?.lineage ? { lineage: facts.lineage } : {};
      const revision = (r) => { if (!facts || !isFull(r.entry) || !facts.own.has(r.entry)) return {}; if (!said.has(r.entry)) said.set(r.entry, revisionOf(r.entry, facts)); return said.get(r.entry); };
      return { ...lineage,
      // #5006 row 17: `name` only for a thing's own name (a title, a body's name), never its kind and counter
      nodes: [...rows.values()].map((r) => ({ id: r.id, kind: r.kind, ...revision(r), parent: r.parent, ...(r.titled ? { name: r.name, ...(req.written === true && r.called ? { called: r.called } : {}) } : {}), ...poses.get(r.id), ...courseSpot(r, poses.get(r.id)?.at, clock), ...(r.text ? { text: r.text } : {}), ...(r.hours ? { hours: r.hours } : {}), ...sizeSaid(r), ...marksOf(r) })),
      kinds: Object.fromEntries(Object.entries({ ...p.boot, ...p.own }).map(([n, k]) => [n, { admits: k.admits, ...(Object.keys(k.slots).length ? { slots: k.slots } : {}) }])),
      };
    }, { now: req.now === true });
    // souls#6454: the naming convention held against the copy's rows, a file's rows over them (`names check`); read
    // only, so nothing goes to the world; souls#6453: `names todo`, what lacks names
    case 'names': {
      await ageAfter({ now: true }); // this creator's own last edit is in the copy it reads
      const rows = rowsOf(copy), kinds = kindsIn(kindsDir(home, seat.world));
      return req.todo ? todoRows(rows, kinds, req.todo) : checkRows(rows, kinds, Array.isArray(req.rows) ? req.rows : null, { spot: (id) => placeOf(rows, id)?.pos });
    }
    // souls#6455: the Souls in the world, from the copy: where each is, what it is on and holds; nothing asks the world
    case 'who': return closing({ ok: true }, (rows) => {
      const from = req.near !== undefined ? metresFrom(rows, String(req.near)) : null;
      if (req.near !== undefined && !from) return { ok: false, code: 'who.near-unknown', detail: `--near ${req.near}: no such node in your copy, or it has no spot` };
      const within = req.within === undefined ? undefined : Number(req.within);
      return { souls: whoRows(rows, { kinds: kindsIn(kindsDir(home, seat.world)), metres: from, within }) };
    }, { now: true }); // a read: the copy as it is, its age said, never a wait on the world
    case 'space': {
      // soulsimulation/soulsimulation#9634: `over: true` adds how high each thing on the open ground stands over it, µm
      const { ground, lift } = req.over === true || req.heights ? await liftOf() : {};
      // `heights: [[x, z], ...]`, mm on the open ground: the ground's height at each instead of the nodes, mm (null off it)
      if (req.heights) return { ok: true, ...(lift ? { heights: req.heights.map(([x, z]) => { const h = lift(Number(x) * 1000, Number(z) * 1000); return h === null ? null : h / 1000; }) } : {}) };
      // `leaves: [ops]`, moves and removals not sent yet: where they leave what they don't name and what stands on a low floor of theirs, mm (`low-floor-moves.mjs`)
      if (Array.isArray(req.leaves)) {
        const land = await liftOf(), found = land.ok === false ? {} : lowAfter(req.leaves, land.lift);
        return closing({ ok: true, places: (found.ops ?? []).map((o) => ({ id: String(o.node), at: o.atUm.map((v) => Math.round(v / 1000)), rot: o.orientation })) }, null, { now: true });
      }
      const overOf = (r) => { const h = lift && r.pos && r.slot === undefined && r.parent === ground ? lift(Number(r.pos[0]), Number(r.pos[2])) : null; return h === null ? {} : { over: Number(r.pos[1]) - h }; };
      return closing({ ok: true }, (rows) => {
        // #5006 finding 5: the plan facts a creator's where, clear, free and words-look read, with no browser.
        const placed = [];
        for (const [id, p] of placedHere) {
          const kind = rows.has(id) ? String(rows.get(id).kind).split('@')[0] : null;
          if (kind !== null && (p.kind ??= kind) === kind) placed.push([id, p.ms]);
        }
        return { nodes: planRows([...rows.values()], overOf, req.written === true), origins: true, ...(placed.length ? { placed } : {}) };
      }, { now: req.now === true });
    }
    case 'export': {
      // #3728: every node of the copy, brought current first, to the file the creator named (absolute).
      if (seat.grant.actor !== 'creator') return { ok: false, code: 'edit.not-the-creator', detail: 'this home holds a Soul\'s token, not a creator\'s' };
      const file = String(req.file ?? '');
      if (!isAbsolute(file)) return { ok: false, code: 'export.file', detail: 'export <file>: the command passes its absolute path' };
      const age = await ageAfter();
      if (!daemon.copyVersion) return { ok: false, code: 'edit.no-copy', detail: 'no copy of the world yet' };
      const out = exportOf(copy, { names: toldNames(copy), world: seat.slug, at: sequenceOf(daemon.copyVersion) });
      const { models, without } = await modelsTaken(out.nodes, uploadBytes), rule = weatherRuleOf(out.nodes);
      writeFileSync(file, JSON.stringify(models.length ? { ...out, models } : out));
      exportedAt.delete(out.at); exportedAt.set(out.at, daemon.copyVersion);
      if (exportedAt.size > EXPORTS_MOST) exportedAt.delete(exportedAt.keys().next().value);
      return { ok: true, file, nodes: out.nodes.length, bodies: out.bodies, ...(models.length ? { models: models.length } : {}), at: out.at,
        ...(without.length ? { without_model: without.map((k) => nameSaid(cleanName(k))), say: 'the world did not give the models of these kinds, so the file is without them: export again to try once more' } : {}),
        ...(rule ? { weather_rule: `This world's weather comes from a rule of its creator, "${rule.name}", which is not in the file: a copy has the engine's own weather. ${ruleAdded(rule)}` } : {}), ...age };
    }
    case 'import-look': case 'import': {
      if (seat.grant.actor !== 'creator') return { ok: false, code: 'edit.not-the-creator', detail: 'this home holds a Soul\'s token, not a creator\'s' };
      if (importing) return { ok: false, code: 'import.running', sent: false, detail: `an import is under way, ${importing.edits ?? 0} edits so far` };
      try { importing = { edits: 0 }; return await importFile(req.op === 'import-look' ? { ...req, dry: true } : req); } finally { importing = null; }
    }
    case 'check': {
      await ageAfter({ now: true }); // waits only for this creator's own last edit, which is answered before the copy has it
      // On the copy as it is: no sync, no frame to the world (A4), but for `sure`, below. A world verb (#3695) is made into its sets first.
      // A clone (#3728) is checked by its first edit, the copies' tops.
      if (req.world?.verb === 'clone') {
        const c = await clonePlan(req.world);
        if (c.ok === false) return closing({ ...c, local: true }, null, { now: true });
        const ops = c.plan.next();
        const v = checkOn(ops, req.claim);
        return closing({ ...v, local: true, ...(v.ok && req.sure === true ? { unasked: 'a copy is made in several edits: only the first was checked, on the copy of the world, and the world judges each when it is sent' } : {}), would: c.says, ops }, null, { now: true });
      }
      // a check changes nothing, so it needs no count said first: its answer is the count
      const asks = req.world?.verb === 'select' ? { ...req, world: { ...req.world, asked: true } } : req, w = await batchFor(asks);
      if (w.ok === false) return closing({ ...w, local: true }, null, { now: true });
      if (w.now) return closing(asNow(w), null, { now: true });
      if (w.list) return closing({ ok: true, local: true, selected: w.count, ...(w.count > w.list.length ? { more: w.count - w.list.length, say: `the first ${w.list.length} of ${w.count}: a narrower filter lists the rest` } : {}), ...(w.area ? { area: w.area } : {}), things: w.list, ...(w.none_of ? { none_of: w.none_of } : {}) }, null, { now: true });
      if (tooMany(w)) return inParts(w, req, true);
      const kept = {}, v = checkOn(w.ops, req.claim, kept);
      // soulsimulation/soulsimulation#12090: `god check` (`sure`) is no yes to what the edit is then refused: what the copy allows is asked of the
      // world too, as that edit would be. Only its refusal counts here; a world that cannot be asked leaves the copy's answer.
      const c = v.ok && req.sure === true ? await editOnce({ ...asks, op: 'edit', check: true }) : null;
      if (c?.ok === false && /^(edit|kind)\./.test(c.code) && !NOT_ASKED.has(c.code)) return c;
      const under = !v.ok ? await asideOf(v, w.asked ?? w.ops, req) : { ...await underGroundOf(w.ops, kept.batch), ...await offTopOf(kept.batch), ...crossesSaid(crossesOf(w.ops, kept.batch)), ...throughWallOf(w.ops, kept.batch) };
      if (v.ok) saysNever(under, w.ops);
      return closing({ ...namingThing(v, w), ...under, ...(v.ok ? besides(w) : {}), ...(c?.ok ? { checked: true, ...(c.unasked ? { unasked: c.unasked } : {}), ...(c.note ? { note: c.note } : {}), ...(c.paths_left ? { paths_left: c.paths_left } : {}) } : { local: true, ...(c ? { unasked: `the copy of the world allows it; the world itself could not be asked (${c.code}), and judges the edit when it is sent` } : {}) }), ...(v.ok ? await standsSaid(w.stands, undefined, w.ops) : {}), ...(w.expect ? { expect: w.expect } : {}), ...(w.left_out ? { left_out: w.left_out } : {}), ...(w.says ? { would: w.says, ...(w.varied ? { varied: w.varied } : {}), ops: w.asked ?? w.ops } : {}) }, null, { now: true });
    }
    // soulsimulation/soulsimulation#11684: whether the one thing that `of`, an edit or a check, moves is to belong to another from there on
    case 'belongs': {
      await ageAfter({ now: true });
      // of a thing this client has just put there, once the copy has it: from an older one the move went as given, and the thing kept its old parent
      const said = JSON.stringify(req.of ?? null), unseen = () => { const rows = rowsOf(copy); return [...placedHere.keys()].some((id) => !rows.has(id) && said.includes(JSON.stringify(id))); };
      for (let k = 0; k < 4 && unseen(); k++) await ageAfter();
      return closing({ ok: true, ...await belongsOf(req.of) }, null, { now: true });
    }
    case 'fields': {
      // #3701: a node's fields from its record in the copy (`ownFields`).
      return closing({ ok: true }, (rows) => {
        const all = [...rows.values()], roots = all.filter((r) => r.parent === null);
        const row = req.node !== undefined ? rows.get(String(req.node)) : roots.length === 1 ? roots[0] : undefined;
        if (!row) return { ok: false, code: req.node !== undefined ? 'edit.node-missing' : 'which-root', detail: req.node !== undefined ? `${req.node} is not in the copy` : `${roots.length} roots: name one with node` };
        // `apart`: and those held in records of their own, as a large record of a creator's kind is (soulsimulation/soulsimulation#10890)
        // The root's lists and a thing's colours too, however long: who adds a row writes back the whole list it was told, so
        // one left out here for its length, or not in the copy, would be written over with that one row.
        const missing = [...row.apart?.keys() ?? []].find((n) => LISTS.has(Number(n)) && !row.fields.has(n));
        if (missing !== undefined) return { ok: false, code: 'fields.not-held', detail: `field ${missing} of ${row.id} is not whole in this client's copy yet: ask again in a moment` };
        const pairs = ownFields({ fields: row.fields, ...(req.apart === true || !row.apart ? {} : { apart: new Map([...row.apart].filter(([n]) => !LISTS.has(Number(n)))) }) });
        // #6449: and the public words its words fields hold, by field number (a field itself names only a reference)
        return { id: row.id, kind: row.kind, fields: Object.fromEntries(pairs.map(([k, v]) => [String(k), v])), ...(row.words ? { words: row.wordsWritten ?? row.words } : {}) };
      }, { now: req.fresh !== true });
    }
    // souls#6470: the held edits; one dropped; those sent or dropped, each with its answer
    case 'held': {
      const h = heldEdits();
      if (req.cancel !== undefined) return h.cancel(Number(req.cancel));
      if (req.done) return { ok: true, done: h.done.slice().reverse() };
      const list = h.list();
      return { ok: true, held: list, ...(list.length ? {} : { say: 'nothing is held: an edit with --when-clear is held while a Soul is in the way' }) };
    }
    case 'edit': {
      if (req.whenClear !== undefined) return holdEdit(req);
      if (req.world?.verb === 'clone') {
        // #3728: copies are placed as an import is, parents first, an edit a level.
        if (seat.grant.actor !== 'creator') return { ok: false, code: 'edit.not-the-creator', detail: 'this home holds a Soul\'s token, not a creator\'s' };
        const age = await ageAfter();
        const c = await clonePlan(req.world);
        if (c.ok === false) return closing({ ...c, sent: false, local: true }, null, { age });
        const out = await runPlan(c.plan, req);
        return clonedSaid(out, c, out[FIRST]?.length > 1 && await keepSet(out[FIRST], `the copying, ${things(c.plan.counts.placed)}`));
      }
      const a = await (req.furnish === true ? placeFurnished(req) : editOnce(req));
      // edits sent one by one that could go as one: said once there are three in a row (`creator/lines.mjs`)
      return a.ok === false || req.check === true ? a : { ...a, ...oneByOne(typeof req.line === 'string' ? req.line : null) };
    }
    case 'redo': return (req.of === undefined ? await turnSet('redo') : null) ?? editOnce(req);
    // soulsimulation/soulsimulation#10541: a page of the edits the world keeps for undo, as the world tells them: the
    // undone ones first, then the newest first; `before`: those after the edit of that `first` in this order
    case 'try': return tryActs(req);
    case 'kept': {
      if (seat.grant.actor !== 'creator') return { ok: false, code: 'edit.not-the-creator', detail: 'this home holds a Soul\'s token, not a creator\'s' };
      const before = req.before === undefined ? undefined : firstOf(req.before);
      if (before === null) return { ok: false, code: 'kept.before-form', detail: 'before is the number `first` of a kept edit' };
      const a = req.told === undefined ? await askKept(before) : await toldEdits(Number(req.told));
      if (a.kept) return closing({ ok: true, ...a.kept }, null, { now: true });
      return closing(a.never ? { ok: false, code: 'kept.cannot-say', detail: 'this world, or this client\'s kit, cannot say which edits are kept' }
        : { ok: false, code: 'kept.unread', detail: `the world did not say which edits are kept${a.why ? ` (${a.why})` : ''}: ask again` }, null, { now: true });
    }
    // soul#849: what became of an edit whose answer never came, asked by its number
    case 'outcome': return outcomeSaid(Number(req.sequence));
    // the edits of these sequences, just sent by one command, are one to undo (soulsimulation/soulsimulation#12198)
    case 'as-one': return { ok: await keepSet((req.sequences ?? []).flatMap((n) => firstBy.get(Number(n)) ?? [undefined]), typeof req.what === 'string' ? req.what.slice(0, 120) : undefined) };
    case 'undo': {
      if (req.build === undefined) return (req.of === undefined ? await turnSet('undo') : null) ?? editOnce(req);
      const a = await undoBuild(String(req.build), req.to === undefined ? null : String(req.to), !!req.dry);
      if (!req.dry) importUndone(home, String(req.build), (a[BACK] ?? []).filter((n) => n !== null));
      return a;
    }
  }
}
