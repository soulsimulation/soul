// Joining what is open near (#5375, T5 of #5269): `look`'s `to_join`, `join <id> [place|any]` and `carry open <load>
// --to <bay> <slot>`. Facts only, from the copy's rows (`../brief/copy.mjs`), the activities the world serves
// (`souls-activities/1`: each kind's roles and how many places each has) and the kind entries held here; each line
// ends in the exact command that does it. The world decides every admission (`v2/docs/intents.md`, `activity:join`);
// nothing here is a second rule.
//
//   join <activity id> [<place> | any]   walks this Soul to its place and joins there, in one call: a crew's place is
//                                        its end or side of the load (`carry grip`), any other activity's is beside
//                                        its opener (the world walks a member to its stand). A place by its plain
//                                        name (`back`, `side`), or `any` (or none): the first free in the kind's order.
//                                        The join that fills the last required place starts the activity.
//   join <assembly id>                   an assembly whose entry names a build the world runs: joins the build open
//                                        there, or opens it and joins it when none is (`buildOf`)
//   join <assembly id> down              the same for taking it apart, where its entry names a take-down (`takeDownOf`);
//                                        a plain join never begins or joins one, and neither starts while the other is on
//   carry open <load> --to <bay> <slot>  walks to the load's front, opens a crew there (proposed, nobody asked: anyone
//                                        near joins it), joins it at the front and names its goal, the bay's slot
//   leave [<id>]                         (souls#6477) leaves what this Soul joined, by that row's own leave: a role's
//                                        exit form, a crew's, a conversation's or any other activity's leave; none:
//                                        the one thing it is in
//
// After joining, a member who does not lead (only the first member, its opener, leads) holds `wait` until it is done;
// the opener's every answer and event says its one next command.

import { roomOnFloor } from '../brief/brief.mjs';
import { borrows, crewNeeds, isCrew, loadOf, slotPoint, turn } from '../carry/carry.mjs';
import { assemblyLines, assemblyLook } from './assembly.mjs';
import { activityWord, nameIn, slotsCard } from './members.mjs';
import { LINE_FLAG, nth } from './line.mjs';
import { stateDefsOf, stateOf, stateWordsOf } from '../find/state.mjs';
import { mustWords, offersOf, useCommand } from '../check/offers.mjs';
import { onceAnEntry } from '../check/once-an-entry.mjs';
import { standThere } from '../cli/act-wait.mjs';
import { nameArg, nameCalled, nameWords } from '../cli/command-names.mjs';
import { PARTS_OUT, waitsNow } from '../daemon/build-waits.mjs';
import { moveForm } from '../daemon/moves.mjs';
import { cleanName, NAME_IN_WORDS, nameSaid } from '../soul/clean.mjs';
import { metresText, nearestOf } from '../view/where.mjs';

export { wantedNear } from './assembly.mjs';

/** The world's name for "the first free place" (`replica::activity::ANY`). */
export const ANY = 'souls:any';
const ID = /^[0-9a-f]{32}-\d+$/;
const local = (v) => String(v ?? '').replace(/^[^:]*:/, '');
const plainKind = (k) => String(k ?? '').split('@')[0];
const no = (code, detail) => ({ code, detail });
/** How far an open activity or a wanted step may be for `to_join` to list it, metres. */
export const JOIN_NEAR_M = 40;
/** The most lines `to_join` shows. */
export const TO_JOIN_MOST = 4;

/** The activity (a `<kind>_activity` node, not a conversation or a give) this Soul is in already, or null: while in one
 *  it joins and opens nothing else (the strangers' first run: a Soul in its own crew joined another's). souls#6498:
 *  with the entries (`ctx`: `{kinds, entryOf}`), one the world runs comes first, in whatever order the copy holds them:
 *  the crews the world forms under it for its steps are its, not this Soul's own. */
export function busyIn(rows, mine, ctx = null) {
  let first = null;
  for (const r of rows.values()) {
    if (!/_activity$/.test(plainKind(r.kind)) || !r.members?.some((m) => mine.includes(m.body) || mine.includes(m.soul))) continue;
    if (!ctx || worldRunOf(rows, r, ctx)) return r;
    first ??= r;
  }
  return first;
}
/** The refusal of a join or an open while this Soul is in `row`. */
export const busyRefusal = (row, word = activityWord(row.kind) ?? local(row.kind)) => no('join-already-in', `you are in ${word} (${row.id}): finish it, or leave it first (leave ${row.id})`);

/** The served record of an activity row's kind (`mars:carry_activity` is the record of `mars:carry`), or null. */
export function servedOf(served, kind) {
  const entry = plainKind(kind).replace(/_activity$/, '');
  return (Array.isArray(served?.activities) ? served.activities : []).find((a) => a?.kind === entry && Array.isArray(a.roles)) ?? null;
}

/** Each role of an activity with its free places: [{role, place (plain), most, free, byName?}], in the kind's order.
 *  `byName`: the world serves the role as apart from the crew (`crew: false`): only a join that names it takes it. */
export function placesOf(row, record) {
  return (record?.roles ?? []).filter((r) => typeof r?.role === 'string').map((r) => {
    const most = Number.isInteger(r.most) && r.most > 0 ? r.most : 1;
    const held = (row.members ?? []).filter((m) => m.role === r.role).length;
    return { role: r.role, place: local(r.role), most, free: Math.max(0, most - held), ...(r.crew === false ? { byName: true } : {}) };
  });
}

/** soulsimulation/soulsimulation#10228: the free places a join that names none can take: what is offered is what the command offered with it gets. */
const offeredOf = (places) => places.filter((p) => p.free > 0 && !p.byName);
/** How many of an activity's members are of its crew: those in a place apart from it are none of its hands. */
const inCrew = (row, places) => row.members.filter((m) => !places.some((p) => p.byName && p.role === m.role)).length;

/** The free places as the agent names them: `back, side (4)`. */
export const freeText = (places) => offeredOf(places).map((p) => (p.most > 1 ? `${p.place} (${p.free})` : p.place)).join(', ');

/** Whether a crew stands on the open ground, where `carry open` and `carry offer` put it; a crew under a part holds
 *  that part where it is (in its bay, standing). */
const onGround = (rows, crew) => /:ground$/.test(plainKind(rows.get(crew.parent)?.kind));
/** The things the copy holds directly under a node (a crew's load). */
const childrenOf = (rows, id) => [...rows.values()].filter((r) => r.parent === id && !r.soul);

/** How many carry the part a crew is for: its load's entry, else the part kinds its goal slot takes, else (`at`
 *  given) the load its opener stands at (`crewLoad`: a crew set down has no goal any more); null if unknown. */
function handsOf(rows, crew, { kinds, entryOf, at = null }) {
  const held = childrenOf(rows, crew.id)[0];
  if (held) return crewNeeds(entryOf(held));
  const slot = goalSlot(rows, crew, entryOf);
  const each = (slot?.kinds ?? []).map((k) => kinds[plainKind(k)]).filter(Boolean).map(crewNeeds);
  if (each.length) return Math.max(...each);
  const load = at && crewLoad(rows, crew, { at, entryOf });
  return load ? crewNeeds(entryOf(rows.get(load.id))) : null;
}

/** A crew's goal slot: `{bay, n, name, kinds}` from its goal (#5373) and the bay's entry, or null. */
function goalSlot(rows, crew, entryOf) {
  const g = crew.goal, bay = g && rows.get(g.bay);
  const names = Object.keys(entryOf(bay)?.slots ?? {}), name = names[(g?.slot ?? 0) - 1];
  return name ? { bay: bay.id, bayName: bay.name, n: g.slot, name, kinds: entryOf(bay).slots[name].kinds ?? [] } : null;
}

/**
 * souls#6498: whether the world runs an activity's members' steps, by the world's own two conditions from entries: the
 * activity's entry says `state.member_steps.default` is `moves`; or it says `assembly` and the activity's parent is an
 * assembly (its entry has a slot that admits a thing). Such an activity is joined with one `activity:join` and
 * nothing else, also with no member yet. A carry on the open ground whose entry says `assembly` is not one.
 * → {assembly: the parent row, or null} or null
 */
export function worldRunOf(rows, row, { kinds = {}, entryOf }) {
  if (!row?.members || !/_activity$/.test(plainKind(row.kind))) return null;
  const steps = memberSteps(row, kinds);
  const parent = rows.get(row.parent) ?? null;
  const assembly = parent && Object.values(entryOf(parent)?.slots ?? {}).some((s) => s?.admits === 'thing') ? parent : null;
  if (steps === 'moves') return { assembly };
  return steps === 'assembly' && assembly ? { assembly } : null;
}

/** souls#6498: the activity the world runs that this Soul is in (`worldRunOf`), or null. → {row, assembly} */
export function worldRunIn(rows, mine, ctx) {
  const row = busyIn(rows, mine, ctx), run = row && worldRunOf(rows, row, ctx);
  return run ? { row, assembly: run.assembly } : null;
}

const memberState = (row, kinds, name) => kinds[plainKind(row.kind).replace(/_activity$/, '')]?.state?.[name]?.default;
const memberSteps = (row, kinds) => memberState(row, kinds, 'member_steps');
/** soulsimulation/soulsimulation#7793: whether the activity `row` that the world runs takes its assembly apart, as its entry says (`member_parts: out`). */
export const takesApart = (row, kinds) => memberState(row, kinds, 'member_parts') === 'out';
/** What its members call the work of one the world runs: a take-down, else a build. */
export const workWord = (row, kinds) => (takesApart(row, kinds) ? 'take-down' : 'build');
/** The word for an activity: its work's when the world runs it for an assembly, else its kind's own. */
export const wordOfRow = (rows, row, ctx) => (memberSteps(row, ctx?.kinds ?? {}) === 'assembly' && worldRunOf(rows, row, ctx) ? workWord(row, ctx.kinds) : activityWord(row.kind) ?? local(plainKind(row.kind)));

const isAssembly = (row, entryOf) => Boolean(row && !row.members) && Object.values(entryOf(row)?.slots ?? {}).some((s) => s?.admits === 'thing');
/** The work an assembly names for itself among its entry's `children`: an activity whose members' steps the world runs for
 *  an assembly (`member_steps: assembly`), one that takes it apart (`apart`) or one that does not. */
function workOf(row, { kinds = {}, entryOf }, apart) {
  if (!isAssembly(row, entryOf)) return null;
  const child = Object.values(entryOf(row).children ?? {}).find((c) => /_activity$/.test(plainKind(c?.kind)) && memberSteps(c, kinds) === 'assembly' && takesApart(c, kinds) === apart);
  return child ? plainKind(child.kind).replace(/_activity$/, '') : null;
}
/** soulsimulation/soulsimulation#10042: the build an assembly's entry names, read from the entries alone. → that activity's entry kind (`mars:carry`), or null */
export const buildOf = (row, ctx) => workOf(row, ctx, false);
/** The take-down an assembly's entry names, found by what its kind says it does (`member_parts: out`), never by its name. → its entry kind, or null */
export const takeDownOf = (row, ctx) => workOf(row, ctx, true);
/** A node id's own number: the world gives them in order. */
const minted = (id) => Number(String(id).split('-').at(-1));
/** The work open on each assembly, a build or a take-down, by its id: one each. When two opened one at the same moment,
 *  every Soul goes to the same one: the one with more members, then the one opened first; the other, with nobody in it, lapses. */
function buildsOpen(rows, ctx) {
  const out = new Map();
  for (const r of rows.values()) {
    const on = r.members && worldRunOf(rows, r, ctx)?.assembly;
    if (!on || memberSteps(r, ctx.kinds) !== 'assembly') continue;
    const was = out.get(on.id);
    if (!was || r.members.length > was.members.length || (r.members.length === was.members.length && minted(r.id) < minted(was.id))) out.set(on.id, r);
  }
  return out;
}
/** The build or take-down of the assembly `row` for this Soul: the activity the world runs there that it is in, else the
 *  one open there that `buildsOpen` sends every Soul to. Null when there is none. */
export function buildAt(rows, row, mine, ctx) {
  return [...rows.values()].find((r) => holdsMe(r, mine) && worldRunOf(rows, r, ctx)?.assembly === row) ?? buildsOpen(rows, ctx).get(row.id) ?? null;
}
/** Whether every place of an assembly is filled, by the rows' own slots. */
const isFull = (rows, row, { kinds, entryOf, slotOf = (k) => rows.get(k)?.slot ?? null }) => assemblyLook(rows, row, entryOf(row), { slotOf, kinds })?.status === 'built';
/** The build `join <assembly id>` would open now: none is open there and a place is empty. `open`: `buildsOpen`'s, read
 *  (every row) only for an assembly that names a build. → its entry kind, or null */
export function opensBuild(rows, row, ctx, open = null) {
  const kind = buildOf(row, ctx);
  return kind && !(open ?? buildsOpen(rows, ctx)).has(row.id) && !isFull(rows, row, ctx) ? kind : null;
}
/** How many places of an assembly are filled, by the rows' own slots. */
const filledIn = (rows, row, { kinds, entryOf, slotOf = (k) => rows.get(k)?.slot ?? null }) => slotsCard(rows, row, entryOf(row), slotOf, (k) => kinds[k])?.slots.filter((s) => !s.empty).length ?? 0;
/** Whether the work `open` on the assembly `row` has nothing left to do, its members still joined: every place filled, or the world's word that nothing is left to take out. */
const workDone = (rows, row, open, ctx) => (takesApart(open, ctx.kinds) ? open.wait?.name === PARTS_OUT : isFull(rows, row, ctx));
const othersIn = (rows, open, mine) => andList(open.members.filter((m) => !mine.includes(m.body) && !mine.includes(m.soul)).map((m) => nameSaid(nameIn(rows, m.body, mine))));

/**
 * What the page of one thing (`look <id>`, `inspect <id>`) says of taking it down together, with its command: where its
 * entry names a take-down, something is in it, and nobody is still building it. Said only there and in `help together`,
 * never in `look`'s own lists: nobody is to take down what stands because a list offered it. Anyone may, whoever built
 * it; the copy does not say who did. → the line, or null
 */
export function takeDownLine(rows, row, mine, ctx) {
  const open = isAssembly(row, ctx.entryOf) ? buildAt(rows, row, mine, ctx) : null, run = open && memberSteps(open, ctx.kinds) === 'assembly' ? open : null;
  const inIt = holdsMe(run, mine), by = run ? othersIn(rows, run, mine) : '', cmd = `\`join ${row?.id} down\``, ask = 'to take it down together, where Souls built it (what its creator set up stays, and so does a part that takes four)';
  if (run && takesApart(run, ctx.kinds)) {
    if (inIt || workDone(rows, row, run, ctx)) return null;
    return `${by ? `${by} ${run.members.length === 1 ? 'is' : 'are'} taking it down` : 'its take-down is open'}: to help: ${cmd}`;
  }
  if (!takeDownOf(row, ctx) || !filledIn(rows, row, ctx)) return null;
  if (!run) return `${ask}: ${cmd}`;
  if (!workDone(rows, row, run, ctx)) return null;
  return inIt ? `${ask}: \`leave ${row.id}\` first (you are still joined to its build, which is done), then ${cmd}, once everyone has left that build`
    : `${ask}: ${cmd}, once ${by ? `${by} ${run.members.length === 1 ? 'has' : 'have'}` : 'everyone has'} left its build, which is done`;
}
/** What `look` says of an assembly nobody is building, before its `join`. */
export const NOBODY_BUILDS = 'nobody is building it yet: your join begins the build, and the world walks, carries and fits with all who join';

/** Whether the build `row` that the world runs has filled every place of its assembly, by that assembly's card (`assemblyLook`): for `look`, and
 * for the line that tells each member so. A moves activity can also be attached to a full assembly: its steps do not depend on those places.
 * soulsimulation/soulsimulation#7793: a take-down starts with every place filled; the world says when nothing is left to take out. */
export const allFilled = (row, { kinds, card }) => card?.id === row.parent && card?.status === 'built' && memberSteps(row, kinds) === 'assembly' && !takesApart(row, kinds);

/** A full assembly has no more places to fill. Membership still ends through the ordinary safe leave. */
export function worldRunNext(row, { kinds, card, leaving = null, why }) {
  if (leaving !== null) return leavePending(leaving, why);
  if (row.wait?.name === PARTS_OUT) return `it is over: nothing is left that it may take out, and you are still joined. To go, use \`leave ${row.id}\``;
  if (allFilled(row, { kinds, card })) {
    return `all places are filled, and you are still joined. To go, use \`leave ${row.id}\``;
  }
  return WORLD_RUN_NEXT;
}

/** souls#6498: what a leave of an activity the world runs says while its receipt has no final answer: the world lets
 *  a member go at its next safe point, and until then it is in it. soulsimulation/soulsimulation#11742: `why`, what the
 *  world said keeps it (`keptLeave`); and how to take it back, which leaves this Soul a member as before. */
export const leavePending = (sequence, why) => {
  const known = sequence !== undefined;
  return `${why ? `your leave waits: ${why}; it goes through by itself` : 'leave asked; you are in it until the world lets you go at its next safe point'}: hold \`wait\`${known ? `, or \`receipt ${sequence} --wait\`; to stay in it instead: \`stop ${sequence}\`` : ''}`;
};
/** soulsimulation/soulsimulation#11742: a join of activity `id`, which this Soul is in: `open`, its leave of it that stands
 *  (`{sequence, why?}`), if any. */
const alreadyIn = (id, open) => (open ? `you are still in ${id}, and your leave of it is open${open.why ? `: it waits: ${open.why}` : ''}. To stay in it, take the leave back: \`stop ${open.sequence}\`` : `you are in ${id} already`);

/** soulsimulation/soulsimulation#7793: a leave that ran out of time: a member that holds a part is let go once the part rests. Nothing for any other refusal. */
const leaveLate = (reason, id) => (reason === 'act.timed-out' ? { next: `you are still in it: the world found no safe point to let you go in time (you may be holding a part up). Ask again: \`leave ${id}\`` } : {});

/** souls#6498: a leave of an activity the world runs, from its receipt as this daemon holds it: `pending` until its
 *  final answer (none yet, or `accepted`), `done` with its receipt, else `refused` (its refusal says why).
 *  `why`: what keeps it, when the world said so. → {leave, next?} */
export function leaveStatus(receipt, why) {
  const last = receipt?.answers?.at(-1)?.answer;
  if (last === undefined || last === 'accepted') return { leave: 'pending', next: leavePending(receipt?.sequence, why) };
  if (last === 'receipt') return { leave: 'done', next: 'you are free: `look`' };
  return { leave: 'refused', ...leaveLate(receipt.answers.at(-1).reason, receipt.target) };
}

/**
 * souls#6498: the line `look` and the brief say for the activity the world runs that this Soul is in (`run`:
 * `worldRunIn`'s): its assembly's filled places, its members and the next command. Give the leave command when full, the end of the turn while the world runs
 * it, or, its leave asked and not answered yet (`leaving`: that leave's sequence, `why`: what keeps it), that it is in it until then.
 * `filled`: `N of M places filled`, or null.
 */
export function worldRunLine(rows, run, { mine, card = null, kinds = {}, filled = card?.filled, leaving = null, why }) {
  const { row, assembly } = run, word = assembly && memberSteps(row, kinds) !== 'moves' ? workWord(row, kinds) : activityWord(row.kind) ?? local(plainKind(row.kind));
  const what = assembly ? `${nameSaid(assembly.name, 'an assembly')}'s ${word}` : word;
  const names = row.members.map((m) => nameIn(rows, m.body, mine)), n = names.length;
  const step = worldRunNext(row, { kinds, card, leaving, why });
  const next = step === WORLD_RUN_NEXT ? `${step}; to go: \`leave ${row.id}\`` : step;
  return `you are in ${what} (${row.id}, ${row.started ? 'started' : 'not started yet'}${filled ? `, ${takesApart(row, kinds) ? filled.replace(/ filled$/, ' still filled') : filled}` : ''}), ${n} ${n === 1 ? 'member' : 'members'}: ${names.map((x) => nameSaid(x)).join(', ')}; ${next}`;
}

/**
 * The open activities near this Soul that it is not in: each activity node of a kind the world serves, with a member
 * (its opener), a free place, within `within` metres; a crew only while it holds no load (none joins a lifted load,
 * `carry-lifted`), stands on the open ground (a crew under a part holds it seated or standing: the review of #5494) and
 * has fewer than its load takes (more is refused at its take, `carry-crew-too-large`). `mine`: this
 * Soul's ids; `metres(id)`: from this Soul (undefined unplaced); `entryOf(row)`: a row's kind entry. souls#6498: an
 * activity the world runs (`worldRunOf`) is listed also with no member, as a build (`build`: its assembly and how many
 * of its places are filled); `slotOf(id)`: a node's place number in its parent (from 1). #10042: an assembly whose
 * build nobody has opened is listed too, under its own id (`opens`).
 * → [{id, word, crew, lead, members, places, started, m, need?, slot?, build?}], nearest first
 */
export function openNear(rows, { served, kinds = {}, mine, metres, entryOf, at = null, within = JOIN_NEAR_M, slotOf = () => null, applies }) {
  const out = [], ctx = { kinds, entryOf, slotOf }, builds = buildsOpen(rows, ctx);
  for (const r of rows.values()) {
    const kind = r.members ? null : opensBuild(rows, r, ctx, builds), away = kind ? metres(r.id) : undefined;
    if (away <= within) {
      out.push({ id: r.id, word: 'build', opens: true, members: [], places: placesOf({}, servedOf(served, kind)), started: false, m: away, dir: metres.dir?.(r.id),
        build: { assembly: r, filled: assemblyLook(rows, r, entryOf(r), { slotOf, kinds })?.filled ?? null } });
    }
    if (!r.members || !/_activity$/.test(plainKind(r.kind))) continue;
    const run = worldRunOf(rows, r, { kinds, entryOf });
    if (!run && !r.members.length) continue;
    if (run?.assembly && builds.has(run.assembly.id) && builds.get(run.assembly.id) !== r) continue;
    if (r.members.some((m) => mine.includes(m.body) || mine.includes(m.soul))) continue;
    const record = servedOf(served, r.kind), places = placesOf(r, record);
    if (!offeredOf(places).length) continue;
    const { m, dir } = nearestOf(metres, [r.id, ...(run?.assembly ? [run.assembly.id] : []), ...r.members.map((x) => x.body)]);
    if (!(m <= within)) continue;
    const crew = isCrew(r.kind);
    const a = { id: r.id, word: record ? wordOfRow(rows, r, ctx) : null, crew, lead: r.members[0], members: r.members, places, started: Boolean(r.started), m, dir };
    if (run) {
      const look = run.assembly && assemblyLook(rows, run.assembly, entryOf(run.assembly), { slotOf, kinds });
      if (look && allFilled(r, { kinds, card: look })) continue; // #10059: every place of it is filled: nobody is asked to join
      a.build = { assembly: run.assembly, filled: look?.filled ?? null, waits: waitsNow(rows, r) };
      if (run.assembly && memberSteps(r, kinds) === 'assembly' && takesApart(r, kinds)) Object.assign(a, { apart: true, m: metres(run.assembly.id) ?? m });
    } else if (crew) {
      if (childrenOf(rows, r.id).length || !onGround(rows, r)) continue;
      const need = handsOf(rows, r, { kinds, entryOf, at });
      if (need !== null && inCrew(r, places) >= need) continue;
      Object.assign(a, { need, slot: goalSlot(rows, r, entryOf) });
    }
    out.push(a);
  }
  // #5673: each thing with roles near, also when nobody has opened anything (needs `at`, where things stand)
  if (at) out.push(...roleThingsNear(rows, { mine, metres, entryOf, at, within, applies }));
  return out.sort((x, y) => x.m - y.m);
}

/** Who is in it, by name: three at most, then how many more. */
const withNames = (members, nameOf) => { const names = members.map((m) => nameSaid(nameOf(m.body), 'somebody')); return `with ${names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : andList(names)}`; };

/** soulsimulation/soulsimulation#12147: `open` with every other assembly that can be taken down, a finished one too, so that a name said with `down` is never read as the wrong
 *  one's because its own is not open to build. */
export function withTakeDowns(open, rows, { kinds, entryOf, metres }) {
  const had = new Set(open.map((a) => a.build?.assembly?.id));
  return [...open, ...[...rows.values()].filter((r) => !had.has(r.id) && takeDownOf(r, { kinds, entryOf })).map((r) => ({ id: r.id, word: 'build', members: [], places: [], m: metres(r.id), dir: metres.dir?.(r.id), build: { assembly: r } }))].sort((x, y) => x.m - y.m);
}

/** Words as they are compared: no case, no punctuation but the apostrophe inside a word, no article first. */
const plainWords = (v) => String(v ?? '').toLowerCase().replace(/[\u2018\u2019`]/g, "'").replace(/[^\p{L}\p{M}\p{N}']+/gu, ' ').replace(/ +(?='s\b)/g, '').replace(/(^| )'+/g, '$1').trim().replace(/'+$/, '').replace(/^(?:the|an?) /, '');

/**
 * soulsimulation/soulsimulation#12147: which of what is open (`openNear`, at any distance) the words of a `join` mean, so that what a Soul heard
 * ("join my rack", from Ada), and each name as `look` says it, is enough: a thing's own name, with its word or without (`the tea deck`, `piano
 * "parlour-piano"`), its word alone (`dance`; near only), who is in it (`Ada`), or both (`Ada's rack`, `rack with Ada`). Those go before a name that
 * only holds the words, at any distance; of several called the same, the ones near (`within` metres, what `look` lists) before the ones farther off.
 * Half a name counts near only: nobody walks far for it, or begins a build there. Two that fit as well are asked about, never guessed. A last word
 * that is one of its places is the place (`the tea deck side`), when `place` is not given; one given that is a word of the name (`"two-floor rack"'s
 * build`, as a shell hands it over) is none (`place: null`). A take-down (`down`) wants the whole name of one
 * thing alone, near or far: anything less is asked about, with the full command.
 * `refuses(id, place)`: the refusal this Soul's join of that thing meets now, or null (`joinPlan`): only a command that is taken is a choice, and where
 * none is, the answer is why.
 * `namesOf(id)`: a thing's own names. → `{ id, place? }` (a take-down's thing: a plain join never takes down), or a refusal, with `choices`.
 */
export function joinNamed(words, open, { nameOf, namesOf = (id) => [nameOf(id)], refuses = () => null, place, within = JOIN_NEAR_M }) {
  const acts = open.map((a) => {
    const word = plainWords(a.word), thing = a.thing ? a.id : a.build?.assembly?.id;
    const names = [...new Set([a.build?.assembly?.name, ...(thing ? namesOf(thing) : [])].filter(Boolean).map(plainWords))].filter((n) => n && !(a.thing && n === word));
    const held = a.thing ? [...new Set(a.roles.flatMap((r) => r.held))].map((body) => ({ body })) : a.members;
    const kinds = [word, ...(a.crew && !a.build ? ['crew', `${word} crew`] : [])].filter(Boolean), said = a.build?.assembly?.name ?? (a.thing && names.length ? namesOf(a.id)[0] : null) ?? a.word;
    return { a, held, said, kinds, names: names.flatMap((n) => [n, ...(a.thing ? [`${word} ${n}`] : [`${n}'s ${word}`])]), who: held.map((m) => plainWords(nameOf(m.body))).filter(Boolean),
      has: new Set([...names, ...kinds].flatMap((n) => n.split(' '))), places: (a.thing ? a.roles.map((r) => r.role) : a.places.map((p) => p.place)).map((p) => plainWords(local(p))), near: a.m <= within };
  }).filter((x) => x.said);
  const holds = (x, v) => { const asked = plainWords(v).split(' ').filter(Boolean); return asked.length > 0 && asked.every((w) => x.has.has(w)); };
  const by = (x, v) => x.who.some((n) => v === n || [`${n}'s `, `${n}' `].some((own) => v.startsWith(own) && holds(x, v.slice(own.length))) || (v.endsWith(` with ${n}`) && holds(x, v.slice(0, -n.length - 6))));
  const read = (v) => plainWords(v).replace(/ with (?:the|an?) /, ' with '), whole = read(place === undefined ? words : `${words} ${place}`), last = place === undefined ? /^(.*\S)\s+(\S+)$/s.exec(String(words ?? '').trim()) : null;
  const rest = read(last ? last[1] : place === undefined ? '' : words), at = last ? plainWords(last[2]) : '', took = last ? { place: last[2].toLowerCase() } : {};
  // each way to read the words, all of them its name or a place last, by one rule
  const fit = (f) => acts.flatMap((x) => (whole && f(x, whole) ? [{ x, ...(place === undefined ? {} : { place: null }) }] : rest && (!last || x.places.includes(at)) && f(x, rest) ? [{ x, ...took }] : []));
  const called = (x, v) => x.names.includes(v) || by(x, v);
  const fits = [(x, v) => x.near && (called(x, v) || x.kinds.includes(v)), called, (x, v) => x.near && holds(x, v)].reduce((got, f) => (got.length ? got : fit(f)), []);
  const whose = fits.some((f) => (place === DOWN ? f.place !== null : f.place === DOWN)) ? acts.filter((x) => x.names.includes(rest)) : null;
  if (whose?.length) fits.splice(0, fits.length, ...whose.map((x) => ({ x, ...took })));
  const idOf = ({ a }) => (a.apart ? a.build.assembly.id : a.id), quoted = nameSaid(words, 'that');
  const half = whose?.length === 0;
  if (fits.length === 1 && !half) return { id: idOf(fits[0].x), ...(fits[0].place !== undefined ? { place: fits[0].place } : {}) };
  if (!fits.length) return no('join-unknown', `nothing open to join is called ${quoted}: \`look\` lists what is near (to_join), who is in it and its command`);
  const meets = fits.map((f) => refuses(idOf(f.x), f.place === null ? undefined : f.place ?? place)), taken = fits.filter((f, i) => !meets[i]);
  if (!taken.length) return no(meets[0].code, meets[0].detail);
  return { ...no('join-which', half ? `taking something down needs its whole name or its id, and ${quoted} is neither: if you mean this, send its command` : `${fits.length} open things fit ${quoted}${taken.length < fits.length ? `, and ${taken.length} of them can take you now` : ''}: which one? Take its command, or say who is in it: \`join "Ada's rack"\``),
    choices: taken.slice(0, TO_JOIN_MOST).map(({ x, place: p = place }) => `${nameSaid(x.said)}, ${x.held.length ? withNames(x.held, nameOf) : 'nobody in it yet'}${Number.isFinite(x.a.m) ? `, ${metresText(x.a.m, x.a.dir)}` : ''}: \`join ${idOf(x)}${p ? ` ${p}` : ''}\``) };
}

/**
 * `look`'s `to_join`: one plain line for each open activity near, then each assembly near in a few (E303,
 * `./assembly.mjs`: its count line, then the places that can be filled now that no crew is bringing), each ending in
 * its exact command, at most `most`. `open`: `openNear`; `wanted`: `wantedNear`; `nameOf(id)`: a body's or thing's name.
 */
export function toJoinLines(open, wanted, { nameOf, most = TO_JOIN_MOST }) {
  // #5673: a talk's line comes after every activity, crew and wanted step, so it never pushes one out
  const talks = open.filter((a) => a.thing).map((a) => roleLine(a, { nameOf }));
  const lines = open.filter((a) => !a.thing).map((a) => {
    if (a.opens) return `${nameSaid(a.build.assembly.name, 'an assembly')} (${a.id}, ${metresText(a.m, a.dir)}${a.build.filled ? `, ${a.build.filled}` : ''}): ${NOBODY_BUILDS}: \`join ${a.id}\``;
    // a take-down asks nobody in from here: who wants to help finds it on the thing's own page (`takeDownLine`)
    if (a.apart) {
      const who = andList(a.members.map((m) => nameSaid(nameOf(m.body)))), what = a.build.assembly;
      return `${nameSaid(what.name, 'an assembly')} (${what.id}, ${metresText(a.m, a.dir)}${a.build.filled ? `, ${a.build.filled}` : ''}): ${who ? `${who} ${a.members.length === 1 ? 'is' : 'are'} at work on it: ` : ''}\`look ${what.id}\``;
    }
    const free = freeText(a.places);
    // souls#6498: an activity the world runs: its members, its filled places and its one join, also with no member
    if (a.build) {
      const what = a.build.assembly ? `${nameSaid(a.build.assembly.name, 'an assembly')}'s ${a.word}` : a.word, n = a.members.length;
      return `${what} (${a.id}, ${metresText(a.m, a.dir)}, ${n ? withNames(a.members, nameOf) : '0 members'}, ${a.started ? 'started' : 'not started yet'}${a.build.filled ? `, ${a.build.filled}` : ''}${a.build.waits && a.build.assembly ? `, waiting: \`look ${a.build.assembly.id}\` says why` : ''}) has free places: ${free}: \`join ${a.id}\``;
    }
    const who = nameSaid(nameOf(a.lead.body));
    if (a.crew) {
      const what = a.slot ? ` to bring a ${a.slot.kinds.map((k) => local(k).replace(/_/g, ' ')).join(' or ')} to ${nameSaid(a.slot.bayName, a.slot.bay)}, slot ${a.slot.name}` : '';
      const hands = a.need ? `, ${inCrew(a, a.places)} of ${a.need} hands` : '';
      return `${who} opened a carry crew${what} (${a.id}, ${metresText(a.m, a.dir)}${hands}); free places: ${free}: \`join ${a.id}\``;
    }
    return `${who}'s ${a.word} (${a.id}, ${metresText(a.m, a.dir)}, ${a.started ? 'started' : 'not started yet'}) has free places: ${free}: \`join ${a.id}\``;
  });
  return [...lines, ...assemblyLines(wanted, most - lines.length), ...talks].slice(0, most);
}

/**
 * What a `join <id> [place]` does, from the copy: the role it takes (by the world's name), the place as the agent
 * names it, and where this Soul walks first: a crew's end or side of its load (`{carry: {thing, end}}`, `carry grip`'s
 * own place), else beside its opener (`{point: [x, z]}` µm, 1 m short of it, or none when within `near` µm already).
 * A refusal by name (the world's own codes where it would answer the same) when the copy shows it cannot be joined.
 * `at(id)`: a node's place ({pos}); `me`: this Soul's body id; `leaveOpen(id)`: this Soul's leave of an activity that stands.
 */
export function joinPlan(rows, req, { served, mine, me, at, entryOf, kinds = {}, applies, leaveOpen = () => null }) {
  if (req.leave && req.activity === undefined) return leaveOne(rows, { mine, entryOf, kinds });
  const id = req.activity, row = rows.get(id);
  // soulsimulation#10351: `leave` with the words for what it is in, or with the thing that is played at
  if (req.leave && !ID.test(String(id ?? ''))) return leaveSaid(rows, id, { mine, entryOf, kinds, served });
  const played = req.leave && row ? insOf(rows, { mine, entryOf, kinds }).find((x) => playedAt(rows, x, served)?.id === id) : null;
  if (played && !heldRole(row, { mine, entryOf })) return leaveIn(rows, played, { mine, entryOf, kinds });
  if (!ID.test(String(id ?? '')) && req.place === DOWN) return no('join-usage', `join takes a thing by its id: \`find ${nameArg(nameWords(id)) ?? '<words>'}\` gives it, then \`look <id>\``);
  if (!ID.test(String(id ?? ''))) return no('join-usage', 'join <activity id> [<place> | any]: `look` lists the open ones near (to_join), each with its command');
  // #5673: a thing with roles: its own forms join and leave it
  if (row && !row.members && rolesOf(entryOf(row)).length) return rolePlan(rows, { ...req, skip: undefined }, { mine, me, at, entryOf, applies, skip: Array.isArray(req.skip) ? req.skip : [] });
  // #10042: an assembly's id stands for its build, to join and to leave; with `down`, for its take-down
  const ctx = { kinds, entryOf }, down = !req.leave && req.place === DOWN;
  if (down && row?.members && !placesOf(row, servedOf(served, row.kind)).some((p) => p.place === DOWN)) {
    const on = memberSteps(row, kinds) === 'assembly' ? worldRunOf(rows, row, ctx)?.assembly : null;
    if (on) return joinPlan(rows, { ...req, activity: on.id }, { served, mine, me, at, entryOf, kinds, applies, leaveOpen });
  }
  if (buildOf(row, ctx) || takeDownOf(row, ctx) || (down && isAssembly(row, entryOf))) {
    const open = buildAt(rows, row, mine, ctx);
    if (open && !req.leave && memberSteps(open, kinds) === 'assembly' && takesApart(open, kinds) !== down) return otherWork(rows, row, open, { mine, kinds, entryOf });
    // in moves the world gives there: neither its build nor its take-down, so `down` meets the refusal of whoever is busy
    if (open && !(down && memberSteps(open, kinds) !== 'assembly')) return joinPlan(rows, { ...req, activity: open.id, ...(down ? { place: undefined } : {}) }, { served, mine, me, at, entryOf, kinds, applies, leaveOpen });
    if (req.leave) return no('not-joined', `nobody is building ${nameSaid(row.name, id)}: \`look\``);
    return openPlan(rows, row, req, { served, mine, kinds, entryOf, down });
  }
  if (req.leave) return leavePlan(rows, row, id, mine, { kinds, entryOf });
  if (!row?.members) return no('activity-missing', `no activity ${id} in the copy: \`look\` lists the open ones near (to_join)`);
  if (row.members.some((m) => mine.includes(m.body) || mine.includes(m.soul))) return no('already-member', alreadyIn(id, leaveOpen(id)));
  const busy = busyIn(rows, mine, { kinds, entryOf });
  if (busy) return busyRefusal(busy, wordOfRow(rows, busy, { kinds, entryOf }));
  const record = servedOf(served, row.kind), places = placesOf(row, record), word = wordOfRow(rows, row, { kinds, entryOf });
  if (!places.length) return no('join-not-served', `the world serves no places for ${word}: \`together kinds\``);
  const asked = req.place === undefined || req.place === 'any' || req.place === ANY ? null : local(req.place);
  const p = asked === null ? offeredOf(places)[0] : places.find((x) => x.place === asked);
  if (asked !== null && !p) return no('role-unknown', `${word} has no place ${asked}: its places are ${places.map((x) => x.place).join(', ')}`);
  // soulsimulation/soulsimulation#9535: who stands at a thing the world builds is in the builders' way
  if (!p) return no('activity-full', `${word} (${id}) has no free place${worldRunOf(rows, row, { kinds, entryOf })?.assembly ? ': stay away from it while they build' : ''}`);
  if (p.free === 0) {
    const by = row.members.filter((m) => m.role === p.role).map((m) => nameSaid(nameIn(rows, m.body, mine))).join(', ');
    return no('role-taken', `${p.place} by ${by}; free: ${freeText(places) || 'none'}`);
  }
  // souls#6498: the world runs this one's steps: one `activity:join`, no walk, no start (the world chooses a place `any`)
  if (worldRunOf(rows, row, { kinds, entryOf })) return { activity: id, word, role: asked === null ? ANY : p.role, place: asked === null ? 'any' : p.place, world_run: true };
  const crew = isCrew(row.kind), out = { activity: id, word, role: p.role, place: p.place, crew };
  if (crew) {
    if (childrenOf(rows, id).length) return no('carry-lifted', `${id} holds its load: nobody joins a lifted load; join it at a set-down`);
    if (!onGround(rows, row)) return no('carry-holding', `${id} holds a part where it stands: it wants no more hands`);
    // More hands than its load takes are refused at the take (`carry-crew-too-large`): none is added here.
    const need = handsOf(rows, row, { kinds, entryOf, at });
    if (need !== null && !p.byName && inCrew(row, places) >= need) return no('carry-crew-full', `${id} has the ${need} hands its load takes: \`look\` for another`);
    const load = crewLoad(rows, row, { at, entryOf, kinds });
    const sides = row.members.filter((m) => local(m.role) === 'side').length;
    const end = p.place === 'side' ? `side${sides + 1}` : p.place;
    if (load && /^(front|back|side[1-4])$/.test(end)) return { ...out, load: load.id, walk: { carry: { thing: load.id, end } } };
  }
  const lead = row.members.length ? at(row.members[0].body) : null, mine0 = me && at(me);
  if (!lead || !mine0) return { ...out, walk: null };
  const d = [lead.pos[0] - mine0.pos[0], lead.pos[2] - mine0.pos[2]], dist = Math.hypot(...d);
  const near = Number.isFinite(record?.near_m) ? record.near_m * 1_000_000 : 2_000_000;
  if (dist <= near) return { ...out, walk: null };
  const k = (dist - 1_000_000) / dist;
  return { ...out, walk: { point: [mine0.pos[0] + d[0] * k, mine0.pos[2] + d[1] * k] } };
}

/** What `join <assembly id>` takes as its place when the ask is to take it apart. */
const DOWN = 'down';

/** The refusal of a build where a take-down is open, and of a take-down where a build is: never both at once, and never
 *  one for the other. It says who is in it, whether it is done, and the next step. */
function otherWork(rows, row, open, { mine, kinds, entryOf }) {
  const apart = takesApart(open, kinds), word = apart ? 'take-down' : 'build', what = `${nameSaid(row.name, 'the assembly')} (${row.id})`;
  const cmd = `\`join ${row.id}${apart ? '' : ' down'}\``, inIt = holdsMe(open, mine), by = othersIn(rows, open, mine), are = open.members.length === 1 ? 'is' : 'are';
  const code = apart ? 'being-taken-down' : 'being-built';
  if (!open.members.length) return no(code, `a ${word} of ${what} was opened a moment ago and nobody has joined it yet: ${apart ? `to help take it down: \`join ${row.id} down\`` : `it may end after a minute; then ${cmd}`}`);
  const leave = `\`leave ${row.id}\` first, then ${cmd} once everyone has left it`;
  if (workDone(rows, row, open, { kinds, entryOf })) return no(code, `the ${word} of ${what} is done, and ${inIt ? `you are still joined to it: ${leave}` : `${by} ${are} still joined to it: ${cmd} once they have left it`}`);
  if (inIt) return no(code, `you are in the ${word} of ${what}, which still goes on: ${leave}`);
  return no(code, apart ? `${by} ${are} taking ${what} down, and a plain join only builds. To help them: \`join ${row.id} down\``
    : `${by} ${are} still building ${what}: \`look ${row.id}\` says how far it is; ${cmd} once they have left that build`);
}

/** #10042: the plan of a `join` of an assembly nobody is building, or, with `down`, nobody is taking down: `opens` (its
 *  id) is sent first, and the activity that makes is joined as any the world runs. `starts_with`: how many members it
 *  needs to begin. A refusal by name else. */
function openPlan(rows, row, req, { served, mine, kinds, entryOf, down = false }) {
  const ctx = { kinds, entryOf }, busy = busyIn(rows, mine, ctx), kind = down ? takeDownOf(row, ctx) : buildOf(row, ctx);
  const word = down ? 'take-down' : 'build', what = `${nameSaid(row.name, 'the assembly')} (${row.id})`;
  if (!kind) return no(`no-${word}`, `${what} has no ${word} that the world runs: \`look ${row.id}\` says what it has`);
  if (busy) return busyRefusal(busy, wordOfRow(rows, busy, ctx));
  if (down && !filledIn(rows, row, ctx)) return no('nothing-to-take-down', `nothing is in ${what}: no place of it is filled, so there is nothing to take down`);
  if (!down && isFull(rows, row, ctx)) return no('assembly-built', `${what} is built: every place is filled. \`look ${row.id}\` says what can be done with it`);
  const places = placesOf({}, servedOf(served, kind)), asked = down || req.place === undefined || req.place === 'any' || req.place === ANY ? null : local(req.place);
  if (!places.length) return no('join-not-served', `the world serves no places for the ${word} of ${what}: \`together kinds\``);
  if (asked !== null && !places.some((p) => p.place === asked)) return no('role-unknown', `the build has no place ${asked}: its places are ${places.map((p) => p.place).join(', ')}`);
  const need = requiredRoles(kinds[kind], kind.split(':')[0]).length;
  return { opens: row.id, name: row.name ?? null, word, ...(down ? { down: true, filled: assemblyLook(rows, row, entryOf(row), { slotOf: (k) => rows.get(k)?.slot ?? null, kinds })?.filled } : {}), role: asked ?? ANY, place: asked ?? 'any', world_run: true, ...(need > 1 ? { starts_with: need } : {}) };
}

/** `leave`'s usage: what it takes. */
const LEAVE_USAGE = 'leave [<id> | <its name>]: what you joined; none: the one thing you are in (`look` shows it)';

/** Whether a row with members holds this Soul. */
const holdsMe = (row, mine) => Boolean(row?.members?.some((m) => mine.includes(m.body) || mine.includes(m.soul)));

/**
 * `leave <id>` of a row with members (souls#6477): that row's own leave, the request its own command sends (a crew's
 * `carry`, a conversation's `converse`, any other activity's, an offer's or a give's `together`), so one word leaves
 * each. `{leave: id, word, send}`, or a refusal by name.
 */
function leavePlan(rows, row, id, mine, ctx = null) {
  if (!row) return no('not-joined', `nothing ${id} in the copy: \`look\``);
  if (!row.members) return no('not-joined', `${nameSaid(row.name, id)} has no place you can hold: \`look\``);
  const word = ctx ? wordOfRow(rows, row, ctx) : activityWord(row.kind) ?? local(plainKind(row.kind));
  if (!holdsMe(row, mine)) return no('not-joined', `you are not in the ${word} (${id}): \`look\``);
  const send = isCrew(row.kind) ? { op: 'carry', do: 'leave', crew: id }
    : plainKind(row.kind) === 'souls:conversation' ? { op: 'converse', do: 'leave', conversation: id }
    : { op: 'give', do: 'leave', offer: id };
  // souls#6498: the world lets a member of one it runs go at its next safe point, so the leave may stay pending
  return { leave: id, word, send, ...(ctx && worldRunOf(rows, row, ctx) ? { world_run: true } : {}) };
}

/** The role of thing `row` this Soul holds, or undefined. */
const heldRole = (row, { mine, entryOf }) => rolesOf(entryOf(row)).find((x) => holdersOf(row, x.role).some((b) => mine.includes(b)));

/** Everything this Soul is in: a role it holds at a thing (`thing`), an activity, a crew, a conversation or an offer it
 *  is a member of: `[{id, word, thing?}]`. */
function insOf(rows, { mine, entryOf, kinds = {} }) {
  const ins = [], run = worldRunIn(rows, mine, { kinds, entryOf });
  for (const r of rows.values()) {
    // souls#6498: in one the world runs, the crews it forms for its steps are its own, not another thing to leave
    if (r.members) { if (holdsMe(r, mine) && !(run && r !== run.row && isCrew(r.kind))) ins.push({ id: r.id, word: wordOfRow(rows, r, { kinds, entryOf }) }); continue; }
    const role = heldRole(r, { mine, entryOf });
    if (role) ins.push({ id: r.id, word: `${role.role} at the ${local(plainKind(r.kind)).replace(/_/g, ' ')}`, thing: true });
  }
  return ins;
}

/** The thing one of `insOf` is played at (a harvest's basket): the one it stands on, of the kind the world serves it for
 *  (`at`). Null for one played anywhere, which stands on the ground or in a place. */
function playedAt(rows, x, served) {
  const row = rows.get(x.id), on = x.thing ? null : rows.get(row?.parent), at = servedOf(served, row?.kind)?.at;
  return on && at && plainKind(on.entry ?? on.kind) === at ? on : null;
}

/** The leave of `one` of `insOf`: `leavePlan`, or the role's exit form. */
const leaveIn = (rows, one, { mine, entryOf, kinds }) => (one.thing ? rolePlan(rows, { activity: one.id, leave: true }, { mine, entryOf, at: () => null }) : leavePlan(rows, rows.get(one.id), one.id, mine, { kinds, entryOf }));

/** `leave-which`: each of `ins` with its own command, one per line. */
const leaveWhich = (ins) => no('leave-which', `you are in ${ins.length}: leave one by its id:\n${ins.map((x) => `${x.word} (${x.id}): \`leave ${x.id}\``).join('\n')}`);

/**
 * The one thing this Soul is in, for `leave` with no id (souls#6477): one of `insOf`. One: its leave. None, or more than
 * one: refused, naming each `leave <id>` (`leave-which`, one per line).
 */
export function leaveOne(rows, ctx) {
  const ins = insOf(rows, ctx);
  if (!ins.length) return no('not-joined', 'you are in nothing to leave: `look`');
  return ins.length > 1 ? leaveWhich(ins) : leaveIn(rows, ins[0], ctx);
}

const wordsIn = (v) => String(v ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const LITTLE = new Set(['the', 'a', 'an', 'my', 'our', 'this', 'that', 'at', 'in', 'on', 'of', 'from']);

/**
 * soulsimulation#10351: `leave the harvest basket`: the one thing this Soul is in that goes by all of `said`'s words: its own
 * word or name, or the name of the thing it is played at (`playedAt`). Never one it is not in: with none, or several, it
 * is refused with the command of each it is in.
 */
function leaveSaid(rows, said, ctx) {
  const words = wordsIn(said).filter((w) => !LITTLE.has(w)), ins = insOf(rows, ctx);
  if (!words.length) return no('leave-usage', LEAVE_USAGE);
  if (!ins.length) return no('not-joined', 'you are in nothing to leave: `look`');
  const goesBy = (x) => new Set([x.word, rows.get(x.id)?.name, playedAt(rows, x, ctx.served)?.name].flatMap(wordsIn));
  const found = ins.filter((x) => { const its = goesBy(x); return words.every((w) => its.has(w)); });
  if (found.length === 1) return leaveIn(rows, found[0], ctx);
  if (found.length) return leaveWhich(found);
  return no('not-joined', `you are in no ${words.join(' ')}; you are in ${ins.map((x) => `${x.word}: \`leave ${x.id}\``).join('; ')}`);
}

/**
 * The load a crew that holds nothing yet is for: the load its node names (#5412's field), else among the things near its opener (6 m) a part its goal slot takes
 * (#5373's goal), else any thing that is carried (`loadOf` of its entry), the one whose middle is nearest the opener
 * (who stands at its front). Null when none.
 */
export function crewLoad(rows, crew, { at, entryOf }) {
  // #5377: the load the world writes on the crew (#5412's field, from its goal) is the one; two frames stacked on one
  // stand are the same distance from the opener, so the nearest is a guess
  if (crew.load && rows.has(crew.load) && !isCrew(rows.get(rows.get(crew.load).parent)?.kind)) return { id: crew.load, d: 0 };
  const lead = crew.members?.[0] && at(crew.members[0].body);
  if (!lead) return null;
  const slot = goalSlot(rows, crew, entryOf), takes = slot ? new Set(slot.kinds.map(plainKind)) : null;
  let best = null;
  for (const r of rows.values()) {
    if (r.soul || isCrew(rows.get(r.parent)?.kind) || (takes ? !takes.has(plainKind(r.entry ?? r.kind)) : borrows(r) || !loadOf(entryOf(r)))) continue;
    if (slot && r.parent === slot.bay) continue;
    const p = at(r.id), d = p ? Math.hypot(p.pos[0] - lead.pos[0], p.pos[2] - lead.pos[2]) : Infinity;
    if (d <= 6_000_000 && (!best || d < best.d)) best = { id: r.id, d };
  }
  return best;
}

// #5673: a thing with roles (a lecture). `join <id> [<role> | any]` sends the one form that links this Soul in that
// role, `leave <id>` the form only that role's holder may send that unlinks it; both are read from the entry's own
// forms (no new field), so the form is the one writer of the role link (`link-full`). The world runs the form's steps
// (the walk, the sit) and admits it; nothing here is a second rule.

/** The thing's own places a role names (`places: {in: 'this', slots: [...]}`), or null. */
export const ownSlotsOf = (r) => (r?.places?.in === 'this' && Array.isArray(r.places.slots) && r.places.slots.length ? r.places.slots : null);

/** Each role of a thing that one form joins and another leaves, in the entry's order of its roles (souls#6477): a key
 *  of `roles` (not `now`) whose link one form links from the actor (sent by anyone, not the world, not a timer) and
 *  another, sent only by its holder, unlinks. `{role, most, need, open, part, enter, exit, seat, own, of, slots}` (`seat`:
 *  the enter form's slot argument whose place is on another thing, `own`: one in the thing itself; `join` names both;
 *  `of`: the thing's places that argument may be, when the form lists them;
 *  `open` and `part` as the role says them). A link with such forms that is not a declared role (a bed's, a poster's,
 *  the swings') is never offered. Read once an entry (`onceAnEntry`). */
export const rolesOf = onceAnEntry((entry) => {
  const forms = Object.entries(entry?.forms ?? {}), out = [];
  for (const role of Object.keys(entry?.roles ?? {})) {
    const r = entry.roles[role], l = entry.links?.[role];
    if (role === 'now' || !l) continue;
    const does = (f, change) => (f?.effects ?? []).some((e) => e?.change === change && e.link === role && e.from === 'actor');
    // `who` is 'anyone', 'world' or {link}: a string's `.link` is String.prototype.link, so it is read on an object only
    const holder = (f) => (f?.who && typeof f.who === 'object' ? f.who.link : null);
    const enter = forms.find(([, f]) => f?.who !== 'world' && f?.starts !== 'timer' && !holder(f) && does(f, 'link'));
    const exit = forms.find(([, f]) => holder(f) === role && does(f, 'unlink'));
    if (!enter || !exit) continue;
    // souls#6714: each need of the exit form on the thing's own state that another of the role's own forms, needing
    // nothing, sets (a DJ's `stop_the_music` before its `stop_playing`): leave sends that one first.
    const sets = (f, n) => (f?.effects ?? []).some((e) => e?.change === 'set' && e.field === n.field && e.to === n.is);
    const ready = (exit[1].needs ?? []).filter((n) => n?.need === 'state' && typeof n.field === 'string')
      .map((n) => ({ field: n.field, is: n.is, form: forms.find(([k, f]) => k !== exit[0] && holder(f) === role && !(f.needs ?? []).length && sets(f, n))?.[0] }))
      .filter((r) => r.form);
    const slotArg = (own) => Object.entries(enter[1].takes ?? {}).find(([, t]) => t?.type === 'slot' && (t.select?.in === 'this') === own)?.[0] ?? null;
    // soulsimulation#9497: the places its own join lists for it (a band's player walks off and stays one, so its role names none)
    const of = enter[1].takes?.[slotArg(true)]?.of, listed = Array.isArray(of) && of.length ? of : null;
    out.push({ role, most: Number.isInteger(l?.most) && l.most > 0 ? l.most : 1, need: r?.need ?? null,
      ...(typeof r?.open === 'boolean' ? { open: r.open } : {}), ...(partOf(r) ? { part: partOf(r) } : {}), ...(turnOf(r, role) ? { turn: turnOf(r, role) } : {}),
      ...(Array.isArray(r?.leads) && r.leads.length ? { leads: r.leads.filter((x) => typeof x === 'string') } : {}), ...(enter[1]?.who === 'anyone' ? { anyone: true } : {}),
      enter: enter[0], exit: exit[0], seat: slotArg(false), own: slotArg(true), ...(listed ? { of: listed } : {}), slots: ownSlotsOf(r), ...(ready.length ? { ready } : {}),
      // souls#8012: the roles whose holder its join refuses (`unlinked` on the actor): one of those leaves first
      ...((apart) => (apart.length ? { apart } : {}))((enter[1].needs ?? []).filter((n) => n?.need === 'unlinked' && n.end === 'actor' && n.link !== role).map((n) => n.link)),
      ...((acts) => (acts.length ? { acts } : {}))(forms.filter(([k, f]) => k !== exit[0] && holder(f) === role && f?.starts !== 'timer').map(([k]) => k)) });
  }
  // souls#7921: what begins the turns of a role with a turn: a form anyone sends (no role's own) that sets a field to the
  // value one of the role's own acts needs (a game's `begin`, which sets its phase to playing)
  for (const o of out) {
    if (!o.turn) continue;
    const asks = (o.acts ?? []).flatMap((k) => (entry.forms[k]?.needs ?? []).filter((n) => n?.need === 'state' && 'is' in n));
    const begins = forms.filter(([, f]) => f?.who === 'anyone' && f?.starts !== 'timer' && (f.effects ?? []).some((e) => e?.change === 'set' && asks.some((n) => n.field === e.field && n.is === e.to))).map(([k]) => [k, mustWords(entry, k)].filter(Boolean).join(' '));
    if (begins.length) o.turn = { ...o.turn, begins };
  }
  // A part that runs only while a field holds (a dancer's, while the music plays): the other role whose enter form
  // sets that field so (the deck's player), the one whose holder starts it (`part.starter`).
  for (const o of out) {
    const w = o.part?.while;
    if (!w) continue;
    const by = out.find((x) => x !== o && (entry.forms[x.enter]?.effects ?? []).some((e) => e?.change === 'set' && e.field === w.field && e.to === w.is));
    if (by) o.part = { ...o.part, starter: by.role };
  }
  // souls#7922: the roles that lead this one, as the entry says (`leads`); the role that starts its part is one of them
  for (const o of out) {
    const led = out.filter((x) => x !== o && (x.leads?.includes(o.role) || x.role === o.part?.starter)).map((x) => x.role);
    if (led.length) o.led = led;
  }
  return out;
});

/**
 * souls#7922: the roles that lead a member's role (`led`) and that nobody holds now, the one that starts its part
 * aside when `starts` already says it (`but`): each `{role, need}`.
 */
export const emptyLeads = (roles, mine, but = null) => (mine?.led ?? []).filter((l) => l !== but).map((l) => roles.find((r) => r.role === l)).filter((r) => r && !r.held.length).map((r) => ({ role: r.role, need: r.need, ...(r.anyone ? { anyone: true } : {}), ...(r.apart?.includes(mine.role) ? { apart: true } : {}) }));

/** souls#7922: an empty lead in words, to a member, with the commands that take it: a member takes it with its join
 *  alone, its own place let go as it does (souls#8012). */
export function leadText(leads, thing) {
  if (!leads?.length) return '';
  const one = (l) => (l.apart ? `\`leave ${thing}\`, then \`join ${thing} ${l.role}\`` : `\`join ${thing} ${l.role}\``);
  return `nobody holds the ${andList(leads.map((l) => l.role))}, which ${leads.length > 1 ? 'lead' : 'leads'} it: ask a Soul near to take it, or lead it yourself: ${leads.map(one).join(' or ')}`;
}

/** A role's part (souls#6592): the body act its holder does while it holds the role, and the thing's field that says
 *  when (`{act, while?: {field, is}}`), or null. */
function partOf(r) {
  const p = r?.part, w = p?.while;
  if (typeof p?.act !== 'string' || !p.act) return null;
  return { act: p.act, ...(w && typeof w.field === 'string' ? { while: { field: w.field, is: w.is } } : {}) };
}

/** souls#7921: when it is a role's turn, as its entry says (`roles.<role>.turn`): the thing's field and the value it holds
 *  then (`{field}` alone: the role's own name, a chess side's), or null. */
function turnOf(r, role) {
  const t = r?.turn;
  return typeof t?.field === 'string' ? { field: t.field, is: t.is === undefined ? role : t.is } : null;
}

/**
 * souls#7921: the roles of a thing whose turn it is now, read from the copy: the role's `turn` field holds its value,
 * and one of the role's own acts can be sent there now (each of its needs on the thing's state holds: a side's moves
 * wait for the game to begin). Nothing here is a rule of a game; the entry says which field, the world publishes it.
 * → [{role, held, acts}]
 */
export function turnsNow(row, entry) {
  const roles = rolesOf(entry).filter((r) => r.turn);
  if (!roles.length || !row) return [];
  const st = stateOf(row, { fields: stateDefsOf(entry).fields });
  // a need on a field the copy does not read (an int) is not held against it: the world's answer to the act says
  const holds = (n) => (st[n.field] === undefined ? true : 'is' in n ? fieldIs(st[n.field], n.is) : 'not' in n ? !fieldIs(st[n.field], n.not) : true);
  const can = (k) => (entry.forms?.[k]?.needs ?? []).filter((n) => n?.need === 'state' && typeof n.field === 'string').every(holds);
  return roles.filter((r) => st[r.turn.field] !== undefined && fieldIs(st[r.turn.field], r.turn.is) && (!r.acts?.length || r.acts.some(can)))
    .map((r) => ({ role: r.role, held: holdersOf(row, r.role), acts: r.acts ?? [] }));
}

/** Whose turn it is at a thing, as a join asks it for `role`: `mine`; the roles whose turn it is now; `held` when every
 *  side is; and, when nobody holds the role whose turn it is, this Soul's own move that takes the game on
 *  (`takes_on`: the command `printed(form)` writes, soulsimulation#9535). */
export function turnAnswer(row, entry, role, mine, { later, printed } = {}) {
  const now = turnsNow(row, entry), mineNow = now.some((t) => t.role === role && t.held.some((b) => mine.includes(b)));
  const move = now.length && now.every((t) => !t.held.length) ? movesNow(row, entry, mine, { later }).find((m) => m.role === role) : undefined;
  return { mine: mineNow, now: now.map((t) => t.role), ...(row && sidesHeld(row, entry) ? { held: true } : {}), ...(move ? { takes_on: printed(move.form) } : {}) };
}

/** souls#7921: whether every role of a thing that has a turn is held in the copy (each side of a game is someone's). */
export function sidesHeld(row, entry) {
  const sides = rolesOf(entry).filter((r) => r.turn);
  return sides.length > 0 && sides.every((r) => holdersOf(row, r.role).length > 0);
}

/**
 * souls#7921: the things whose turn this Soul holds now, by a role's `turn`: id → {role, acts, asks}. `mine`: this Soul's ids.
 */
export function roleTurnsHeld(rows, { mine, entryOf }) {
  const out = new Map();
  for (const r of rows.values()) {
    if (!r.linked || r.members) continue;
    const e = entryOf(r);
    if (!e?.roles || !Object.values(e.roles).some((x) => x?.turn)) continue;
    const t = turnsNow(r, e).find((x) => x.held.some((b) => mine.includes(b)));
    if (t) out.set(r.id, { role: t.role, acts: t.acts, asks: asksOf(e, t.acts) });
  }
  return out;
}

/**
 * #8373: the moves open to this Soul at a thing where it holds a role, read from the copy and the thing's entry alone:
 * each of the role's own acts (`rolesOf`'s `acts`: sent by its holder, its leave apart) whose needs on the thing hold
 * now. A need on the thing's state (`state`: its field is, or is not, a value) and on its links (`linked`, `unlinked`:
 * another role held or free) is read from the copy; a need on the body or the hands is the world's to decide when the
 * act is sent and closes nothing here. An act with no need of the thing's is no move that opens (a role's own `stop`).
 * A thing several bodies use together (its roles' places hold two or more) has its moves open once another member is
 * there; a thing a calendar item is tied to (`later(id)`: it starts later) once that item has started. Roles with a
 * turn are told theirs as `your turn` (`roleTurnsHeld`) and are left out, but while nobody holds the role whose turn it
 * is (its player left with the disc at its end, soulsimulation#9535): then a member may have the move that takes the
 * game on (the disc fetched), and is told it as any other is. In the entry's order of its forms.
 * `mine`: this Soul's ids. → [{role, form}]
 */
export function movesNow(row, entry, mine, { later = () => false } = {}) {
  if (!row || !entry?.forms || row.members) return [];
  const roles = rolesOf(entry), all = roles.filter((r) => holdersOf(row, r.role).some((b) => mine.includes(b)));
  if (!all.length || later(row.id)) return [];
  const st = stateOf(row, { fields: stateDefsOf(entry).fields });
  const turn = roles.filter((r) => r.turn && st[r.turn.field] !== undefined && fieldIs(st[r.turn.field], r.turn.is));
  const left = turn.length > 0 && turn.every((r) => !holdersOf(row, r.role).length), held = all.filter((r) => !r.turn || left);
  if (!held.length) return [];
  const slots = entry.slots ?? {}, places = roles.reduce((n, r) => n + (r.slots ?? []).reduce((m, k) => m + (slots[k]?.admits === 'body' ? slots[k].most ?? 1 : 0), 0), 0);
  const others = roles.some((r) => holdersOf(row, r.role).some((b) => !mine.includes(b)));
  if (places >= 2 && !others) return [];
  const linked = (n) => (n.end === 'actor' ? holdersOf(row, n.link).some((b) => mine.includes(b)) : holdersOf(row, n.link).length > 0);
  const thingNeed = (n) => n?.need === 'state' || ((n?.need === 'linked' || n?.need === 'unlinked') && typeof n.link === 'string');
  const holds = (n) => (n.need === 'linked' ? linked(n) : n.need === 'unlinked' ? !linked(n)
    : st[n.field] === undefined ? false : 'is' in n ? fieldIs(st[n.field], n.is) : 'not' in n ? !fieldIs(st[n.field], n.not) : false);
  const out = [];
  for (const k of Object.keys(entry.forms)) {
    const r = held.find((x) => x.acts?.includes(k));
    if (!r) continue;
    const needs = (entry.forms[k].needs ?? []).filter(thingNeed);
    if (needs.length && needs.every(holds)) out.push({ role: r.role, form: k });
  }
  return out;
}

/** soulsimulation#9254: whether an act of form `form` can take its actor's body out of the place it has: one of its steps
 *  walks the body, seats it or has it rise. */
export const leavesPlace = (form) => (form?.steps ?? []).some((s) => ['walk_to', 'sit', 'rise'].includes(s.step));

/**
 * soulsimulation#9254: the act of role `role` to name as its holder's next step at a thing, before a greeting or a wait:
 * the first of the role's own, in its entry's order, that is open now and takes the thing on (a talk's next slide, a
 * toast's glass raised, a tune counted in); null when there is none. From the entry's facts alone:
 * - open: its needs on the thing hold on the copy (`state`, a count's `at_least` and `at_most` too, `linked`,
 *   `unlinked`), those on its hands hold too (`holding`, the kinds in them, a second hand of cards is not drawn; `free`,
 *   how many of the two hold nothing), and the client's own check does not refuse it (`applies(id, form)`);
 * - it takes the thing on: it changes what one of those needs reads, so it is not named for ever. A count takes it on
 *   when the act uses up what it needs some of (slides left): a tally with only a top (a score) is no reason to act. A
 *   link everybody loses takes it on when the act needs it and gives its actor another (the round, for who won it). An
 *   act that takes a link from another who holds it now (the floor, from who speaks) is not named. One that only puts
 *   that back (a tune ended, a screen cleared: set to nothing, no, or 0, with nothing made) ends what goes on, and one
 *   that undoes an earlier act of the role (the slide before) goes back: neither is named, the answer's `yours` has both;
 * - it is this Soul's to send: its role's own, or one only the holder of another link of the thing sends (no role's: who
 *   played the last card and takes the pile, soulsimulation#9298) while this Soul holds that link. Such a link's acts
 *   come before the role's when it passes from one to another as the thing goes on (an act takes it from whoever has
 *   it: the top card), and after them when it stays with its holder (who opened a quiz closes it last);
 * - it can be sent as printed: an act that must be given something (a tune, a move on a board) is left to `yours`.
 * A role with a turn is told its turn in its own words (`turnText`). A thing whose calendar item starts later (`later(id)`)
 * has none before it, as in `movesNow`.
 */
export function ownNext(row, entry, role, { mine = [], applies = () => null, later = () => false, holding = null, free = null } = {}) {
  const r = rolesOf(entry).find((x) => x.role === role);
  if (!row || !r || r.turn || later(row.id)) return null;
  // every field of the entry, a count and a text too (`stateOf` reads what words name): as held, else its default
  const st = { ...Object.fromEntries(Object.entries(entry.state ?? {}).map(([k, d]) => { const v = fieldAt(row.fields, d.n) ?? d.default; return [k, typeof v === 'bigint' ? Number(v) : v]; })),
    ...stateOf(row, { fields: stateDefsOf(entry).fields }) };
  const forms = entry.forms ?? {}, holdsLink = (link) => typeof link === 'string' && !entry.roles?.[link] && holdersOf(row, link).some((b) => mine.includes(b));
  const passes = (link) => Object.values(forms).some((f) => [['unlink', 'all'], ['link', 'actor']].every(([change, from]) => f?.effects?.some((e) => e.change === change && e.link === link && e.from === from)));
  const ofLink = Object.keys(forms).filter((k) => forms[k] && forms[k].starts !== 'timer' && holdsLink(forms[k].who?.link)), first = ofLink.filter((k) => passes(forms[k].who.link));
  const own = [...new Set([...first, ...Object.keys(forms).filter((k) => r.acts?.includes(k)), ...ofLink])];
  const plain = (kind) => String(kind).split('@')[0], has1 = (kind) => holding.some((h) => plain(h) === plain(kind));
  const inHand = (n) => n?.need !== 'hand' || ((!holding || ((n.holds === undefined || has1(n.holds)) && (n.holds_none === undefined || !has1(n.holds_none))))
    && (free === null || ((n.free !== true || free >= 1) && (n.empty !== true || free >= 2))));
  const has = (n) => (n.end === 'actor' ? holdersOf(row, n.link).some((b) => mine.includes(b)) : holdersOf(row, n.link).length > 0);
  const thingNeed = (n) => n?.need === 'state' || ((n?.need === 'linked' || n?.need === 'unlinked') && typeof n.link === 'string');
  const holds = (n) => {
    if (n.need !== 'state') return (n.need === 'linked') === has(n);
    const v = st[n.field];
    return v !== undefined && (!('is' in n) || fieldIs(v, n.is)) && (!('not' in n) || !fieldIs(v, n.not))
      && (n.at_least === undefined || Number(v) >= n.at_least) && (n.at_most === undefined || Number(v) <= n.at_most);
  };
  const back = (v) => v === null || v === false || v === 0 || v === NONE;
  const counts = (k) => new Map((forms[k].effects ?? []).filter((e) => e.change === 'set' && typeof e.by === 'number').map((e) => [e.field, e.by]));
  const usesUp = (e, needs) => typeof e.by === 'number' && e.by < 0 && needs.some((n) => n.field === e.field && n.at_least !== undefined);
  const takesFrom = (effects) => effects.some((e) => e.change === 'unlink' && e.from === 'all' && effects.some((x) => x.change === 'link' && x.link === e.link && x.from === 'actor')
    && holdersOf(row, e.link).some((b) => !mine.includes(b)));
  const undoes = (k, before) => { const a = counts(k), b = counts(before); return a.size > 0 && a.size === b.size && [...a].every(([f, by]) => b.get(f) === -by); };
  for (const [i, k] of own.entries()) {
    const needs = (forms[k].needs ?? []).filter(thingNeed), effects = forms[k].effects ?? [];
    const on = effects.some((e) => (e.change === 'set' && (typeof e.by === 'number' ? usesUp(e, needs) : needs.some((n) => n.field === e.field) && (!back(e.to) || effects.some((x) => x.change === 'create'))))
      || (e.change === 'link' && needs.some((n) => n.need === 'unlinked' && n.link === e.link))
      || (e.change === 'unlink' && e.from === 'all' && needs.some((n) => n.need === 'linked' && n.link === e.link) && effects.some((x) => x.change === 'link' && x.link !== e.link && x.from === 'actor')));
    if (!on || takesFrom(effects) || own.slice(0, i).some((b) => undoes(k, b)) || !needs.every(holds) || !(forms[k].needs ?? []).every(inHand) || applies(row.id, k) === false || mustWords(entry, k)) continue;
    return k;
  }
  return null;
}

/** #8373: whether one of a role's own acts waits on the thing (a need `movesNow` reads): a role that has a move to open. */
export function hasMoves(entry, role) {
  const r = rolesOf(entry).find((x) => x.role === role);
  return Boolean(r && !r.turn && (r.acts ?? []).some((k) => (entry.forms?.[k]?.needs ?? []).some((n) => n?.need === 'state' || ((n?.need === 'linked' || n?.need === 'unlinked') && typeof n.link === 'string'))));
}

/** #8373: the things where a move is open to this Soul now (`movesNow`): id → [form], for each such row of the copy. */
export function movesHeld(rows, { mine, entryOf, later }) {
  const out = new Map();
  for (const r of rows.values()) {
    if (!r.linked || r.members) continue;
    const m = movesNow(r, entryOf(r), mine, { later });
    if (m.length) out.set(r.id, m.map((x) => x.form));
  }
  return out;
}

/**
 * souls#7921: the other holders of the things where this Soul holds a role with a turn (their ids as the links say them,
 * and each one's body or Soul beside): an act of one of them that ended may have passed the turn, so the copy is read
 * again for it. A thing the world changes with no body's step (a game begun) is not in the entries a Soul hears.
 * `ANYONE` among them: one of its roles has no holder in the copy yet, so any other Soul's act may be the one.
 */
export const ANYONE = '*';
export function turnPeers(rows, { mine, entryOf }) {
  const out = new Set();
  for (const r of rows.values()) {
    if (!r.linked || r.members) continue;
    const e = entryOf(r), withTurn = rolesOf(e).filter((x) => x.turn);
    if (!withTurn.length || !withTurn.some((x) => holdersOf(r, x.role).some((b) => mine.includes(b)))) continue;
    // a role nobody holds in the copy yet (another Soul is on its way to it): any other Soul's act may be that one's
    for (const x of rolesOf(e)) { const held = holdersOf(r, x.role); if (!held.length) out.add(ANYONE); for (const b of held) if (!mine.includes(b)) out.add(b); }
  }
  for (const r of rows.values()) {
    if (r.soul && out.has(r.soul)) out.add(r.id);
    else if (r.soul && out.has(r.id)) out.add(r.soul);
  }
  return out;
}

/** souls#7921: a member's turn in words, for the join answer and look: `your turn` with its acts (`yours` says how to
 *  send each), or whose it is. */
export function turnText(t, thing) {
  if (!t) return null;
  if (t.mine) return `your turn: send one of yours now${t.acts?.length ? ` (${t.acts.join(', ')})` : ''}`;
  const whose = t.now?.length ? `it is the ${andList(t.now)}'s turn` : 'it is not your turn yet';
  // nobody's turn: what begins them, when the entry has one (any member sends it once every side is held)
  const begin = !t.now?.length && t.begins?.length ? `; nobody's turn until ${t.begins.map((b) => `\`${beginAct(b, thing)}\``).join(' or ')} is sent, by any player once every side is held` : '';
  return `${whose}${begin}: your client wakes you and says "your turn" when it comes; meanwhile hold \`wait\` or talk`;
}

/** soulsimulation#9215: what begins the turns (`begins`: a form, then the words it must be given) as the command to send. */
const beginAct = (b, thing) => { const [form, ...words] = b.split(' '); return ['act', `${form}:${thing}`, ...words].join(' '); };

/** The bodies that hold `role` of a thing: its links of that name in the copy (`../brief/copy.mjs` `linked`). */
const holdersOf = (row, role) => Object.entries(row?.linked ?? {}).filter(([k]) => local(k) === role).flatMap(([, v]) => v);

/** #8306: whether this Soul (`mine`: its Soul's and its body's ids) holds a place at `id` now: a member of an activity,
 *  or a holder of a role its thing's entry (`entryOf(row)`) declares. */
export function holdsPlaceAt(rows, id, mine, entryOf) {
  const row = rows.get(id);
  if (!row) return false;
  if (row.members) return row.members.some((m) => mine.includes(m.body) || mine.includes(m.soul));
  return rolesOf(entryOf(row)).some((r) => holdersOf(row, r.role).some((b) => mine.includes(b)));
}

/** souls#6483: a thing's lead role (the first role it cannot run without: `required`, or `replaceable`) and who holds
 *  it, or null when its entry has no such role. Held, the activity there has started. */
export function leadOf(row, entry) {
  const lead = rolesOf(entry).find((r) => r.need === 'required' || r.need === 'replaceable');
  return lead ? { role: lead.role, held: holdersOf(row, lead.role) } : null;
}

/**
 * The space a node is in (#5883): the room that holds it (its own room, or on a floor the room whose outline holds it,
 * as `whereOf` finds a body's), else the place on the open ground that holds it (a beach, a square), else the floor
 * it stands on; null outdoors (on the open ground, in no place). `rooms`: a map a caller keeps across many asks, each
 * floor's rooms, read once.
 */
export function spaceOf(rows, id, rooms = new Map()) {
  let n = rows.get(id);
  for (let k = 0; n?.parent && k < 16; k++) {
    const p = rows.get(n.parent), kind = plainKind(p?.kind);
    if (!p || /:ground$/.test(kind)) return null;
    if (/:(room|place)$/.test(kind)) return p.id;
    if (/:floor$/.test(kind)) {
      if (!rooms.has(p.id)) rooms.set(p.id, [...rows.values()].filter((r) => r.parent === p.id && /:room$/.test(plainKind(r.kind))));
      return roomOnFloor(rows, p, n, rooms.get(p.id))?.id ?? p.id;
    }
    n = p;
  }
  return null;
}

/** The free places a listener-like role may sit in: each free slot (no node in it) of the posture its role's places
 *  name, on a thing in the same space as `thing` (#5883: its room or place, at any distance), nearest `from` first;
 *  outdoors only, on a thing outdoors too within their `within_mm` of it (default 12 m): [{node, slot (name), m}].
 *  soulsimulation#11308: before all others the one `me` has already (`mine`), when it can take part from there as the world
 *  asks it: no farther than the role's `within_mm`, and not facing away from the thing. */
function freeSeats(rows, thing, role, { entryOf, at, from, me, slotOf = (k) => rows.get(k)?.slot ?? null }) {
  const places = entryOf(thing)?.roles?.[role]?.places ?? {}, centre = at(thing.id)?.pos;
  if (!centre) return [];
  const within = (Number.isFinite(places.within_mm) ? places.within_mm : 12_000) * 1000, out = [];
  const rooms = new Map(), space = spaceOf(rows, thing.id, rooms);
  const taken = new Set([...rows.values()].filter((r) => r.parent && slotOf(r.id) != null).map((r) => `${r.parent}/${slotOf(r.id)}`));
  const own = me && slotOf(me) != null ? `${rows.get(me)?.parent}/${slotOf(me)}` : null;
  const fits = (here, sp) => {
    if (!sp || !Number.isFinite(places.within_mm)) return false;
    const to = [centre[0] - sp.point[0], centre[2] - sp.point[1]], far = Math.hypot(...to), a = (sp.yaw * Math.PI) / 180_000;
    const ahead = turn((here.frame ?? here).rot ?? [1, 0, 0, 0], [Math.sin(a) * 1e6, 0, Math.cos(a) * 1e6]);
    return far <= within && (far <= 600_000 || ahead[0] * to[0] + ahead[2] * to[1] >= 0);
  };
  for (const r of rows.values()) {
    const here = at(r.id), p = here?.pos, names = Object.entries(entryOf(r)?.slots ?? {});
    if (!p || !names.length || spaceOf(rows, r.id, rooms) !== space) continue;
    if (space === null && Math.hypot(p[0] - centre[0], p[2] - centre[2]) > within) continue;
    names.forEach(([name, s], k) => {
      if (s?.admits !== 'body' || (places.posture && s.posture !== places.posture)) return;
      const sp = slotPoint(here, entryOf(r), name, r), has = `${r.id}/${k + 1}` === own && r.id !== thing.id && fits(here, sp);
      if (has) return void out.push({ node: r.id, slot: name, m: 0, mine: true });
      if (taken.has(`${r.id}/${k + 1}`)) return;
      const o = from ?? centre, q = sp ? [sp.point[0], 0, sp.point[1]] : p;
      out.push({ node: r.id, slot: name, m: Math.hypot(q[0] - o[0], q[2] - o[2]) / 1e6 });
    });
  }
  return out.sort((a, b) => Number(b.mine ?? 0) - Number(a.mine ?? 0) || a.m - b.m || (a.node < b.node ? -1 : a.node > b.node ? 1 : 0));
}

/** The place body `me` is in, as a join names one: `<seat id>/<slot>`, or a place of the thing's own by its name; null for none. */
function seatHeld(rows, thing, me, { entryOf, slotOf = (k) => rows.get(k)?.slot ?? null }) {
  const p = rows.get(rows.get(me)?.parent), n = slotOf(me), name = p && n != null ? Object.keys(entryOf(p)?.slots ?? {})[n - 1] : undefined;
  return name === undefined ? null : p.id === thing.id ? name : `${p.id}/${name}`;
}

/** soulsimulation#9254: where a body is, as one word to compare: what it is in or on, and the place of it. */
const placeWord = (rows, me, slotOf) => `${rows.get(me)?.parent ?? ''}/${slotOf(me) ?? ''}`;

/** soulsimulation#9254: the parts this Soul holds now, a role's link on a thing: id → {role, name, place}, `place`
 *  where its body was (`placeWord`), by which its own move out of that place is known later. */
export function partsHeld(rows, { mine, entryOf, me, slotOf = (k) => rows.get(k)?.slot ?? null }) {
  const out = new Map();
  for (const r of rows.values()) {
    if (!r.linked || r.members) continue;
    const e = entryOf(r), held = e?.roles ? rolesOf(e).find((x) => holdersOf(r, x.role).some((b) => mine.includes(b))) : null;
    if (held) out.set(r.id, { role: held.role, name: r.name ?? local(plainKind(r.kind)).replace(/_/g, ' '), place: placeWord(rows, me, slotOf) });
  }
  return out;
}

/** soulsimulation#9254: whether form `form` of an entry is a role's own way out: it takes that role's link from its sender. */
export const givesUp = (entry, form, role) => (entry?.forms?.[form]?.effects ?? []).some((e) => e?.change === 'unlink' && e.link === role && e.from === 'actor');

/**
 * soulsimulation/soulsimulation#9254: which of this Soul's `recent` acts (receipts, oldest first) ended its part `role` at thing `id`: the
 * newest at another thing that can take a body out of its place (a walk, a sit, a form that walks or seats it; `body`: the entry of its own
 * body, for a form on no thing). An act the world refused before it ran ended nothing. Null with none, and when one of them is that part's
 * own way out (a leave).
 */
export function partEndedBy(recent, { rows, id, role, entryOf, body }) {
  const entry = entryOf(rows.get(id)), form = (v) => String(v).split(':').at(-1), targets = (r) => String(r.target ?? '').split(/\s+/);
  if (recent.some((r) => targets(r)[0] === id && givesUp(entry, form(r.verbs[0]), role))) return null;
  const ran = (r) => r.answers.at(-1)?.answer !== 'refused' || r.answers.some((a) => a.answer === 'accepted');
  const moves = (r) => r.verbs.some((v, k) => {
    const t = rows.get(targets(r)[k] ?? '');
    return moveForm(v) !== null || leavesPlace((t && entryOf(t)?.forms?.[form(v)]) || body?.forms?.[form(v)]);
  });
  return recent.findLast((r) => targets(r)[0] !== id && ran(r) && moves(r)) ?? null;
}

/**
 * soulsimulation#9254: a part this Soul's own act ended (`was`, a `partsHeld` row whose link is gone), in one sentence
 * with the join that takes it again; null when its body is where it was (another thing ended it), when it holds a part
 * there again, or when the thing is gone. The way back is a role there that this Soul can take from the place it is in
 * now, one whose join moves nobody and names no place, with the same part as the one it had; else the same role.
 */
export function partEndedText(rows, id, was, { mine, entryOf, me, metres, slotOf = (k) => rows.get(k)?.slot ?? null }) {
  const row = rows.get(id), entry = row && entryOf(row), roles = entry ? rolesOf(entry) : [];
  if (!roles.length || placeWord(rows, me, slotOf) === was.place || roles.some((r) => holdersOf(row, r.role).some((b) => mine.includes(b)))) return null;
  const old = roles.find((r) => r.role === was.role), at = rows.get(me)?.parent;
  const stays = (r) => !r.seat && !r.own && !(entry.forms[r.enter]?.steps ?? []).length && holdersOf(row, r.role).length < r.most;
  const near = (r) => { const p = entry.roles[r.role]?.places, m = metres?.(id); return !Number.isFinite(p?.within_mm) || !(m > p.within_mm / 1000); };
  const from = at && slotOf(me) != null && at !== id && old?.part ? roles.find((r) => r.role !== was.role && r.part?.act === old.part.act && stays(r) && near(r)) : null;
  const back = `join ${id} ${(from ?? old)?.role ?? was.role}`;
  return `your own${was.by ? ` \`${was.by}\`` : ' move'} ended your part as ${was.role} at ${nameSaid(was.name)} (${id}): you are no longer in it; ${from ? `to be in it again from where you are: \`${back}\`` : `to go back to it: \`${back}\``}`;
}

/** The thing's own free places a role names, in the entry's order: each slot that admits a body, by name, once for
 *  each body it holds (its `most`, #5883: a dance floor's one slot of 120) less the nodes in it (a node's slot is its
 *  1-based index in the entry's slots). → [name] */
function freeOwn(rows, thing, names, { entryOf, slotOf = (k) => rows.get(k)?.slot ?? null }) {
  const held = new Map();
  for (const x of rows.values()) if (x.parent === thing.id) held.set(slotOf(x.id), (held.get(slotOf(x.id)) ?? 0) + 1);
  // souls#6480: what a slot holds is its row's capacity on the thing (field 13: [n, x, y, z, yaw, capacity]), the
  // places that fit where it was placed; the entry's `most` for a thing with no row for it
  const own = new Map((thing.slots ?? []).filter((r) => Array.isArray(r) && Number.isInteger(r[5]) && r[5] > 0).map((r) => [r[0], r[5]]));
  return Object.entries(entryOf(thing)?.slots ?? {}).flatMap(([name, s], k) => {
    if (s?.admits !== 'body' || !names.includes(name)) return [];
    const room = (own.get(k + 1) ?? (Number.isInteger(s.most) && s.most > 0 ? s.most : 1)) - (held.get(k + 1) ?? 0);
    return room > 0 ? Array(room).fill(name) : [];
  });
}

/** This Soul's body while it holds no role at thing `row`: the seat it has is then a place it may take there (#11308). */
const guest = (rows, row, { mine, entryOf }) => (rolesOf(entryOf(row)).some((r) => holdersOf(row, r.role).some((b) => mine.includes(b))) ? undefined : mine.find((b) => rows.get(b)?.parent));

/** Each role of a thing with who holds it and its free places: [{role, most, need, enter, exit, seat, own, slots, held,
 *  free, seats, places}] (`places`: the free ones of the thing's places its join takes, for a role that has them: those
 *  its join form lists, the ones the world admits it to, else those the role names). */
export function rolePlaces(rows, thing, { entryOf, at, from, me, slotOf }) {
  return rolesOf(entryOf(thing)).map((r) => {
    const held = holdersOf(thing, r.role), seats = r.seat ? freeSeats(rows, thing, r.role, { entryOf, at, from, me, slotOf }) : null;
    const names = r.of ?? r.slots, places = names ? freeOwn(rows, thing, names, { entryOf, slotOf }) : null;
    return { ...r, held, seats, places, free: Math.max(0, Math.min(r.most - held.length, seats ? seats.length : Infinity, places ? places.length : Infinity)) };
  });
}

/** Whether a plain `join` (or `any`) may take a role: one the entry says is `open` (souls#6477: a game's players),
 *  else, saying nothing, only one it marks `optional`: never one the thing depends on unasked (`required`, the
 *  speaker) or one with a single holder that another may take over (`replaceable`, a moderator). */
export const plainTakes = (r) => r.open ?? r.need === 'optional';

/** #8392: the places of a thing's roles, read as `look`'s `to_join` reads them (`rolePlaces`: the entry's roles and the
 *  copy's holders): each role, how many its link admits (`most`), how many places it has here (`room`: held and free,
 *  its seats and own places counted), and its holders by name (`you` for this Soul). None for a thing with no roles.
 *  → [{role, most, room, held: [name], apart?}] | null */
export function openPlaces(rows, thing, { entryOf, at, mine = [], slotOf }) {
  if (!thing || thing.members) return null;
  const roles = rolePlaces(rows, thing, { entryOf, at, slotOf });
  // #8448: the roles a single place leads (the entry's `leads`), each with its part's act: what waits on its holder
  const led = (r) => (r.most === 1 ? (r.leads ?? []).map((l) => ({ role: l, ...(roles.find((x) => x.role === l)?.part?.act ? { act: roles.find((x) => x.role === l).part.act } : {}) })) : []);
  return roles.length ? roles.map((r) => ({ role: r.role, most: r.most, room: r.held.length + r.free, held: r.held.map((b) => nameIn(rows, b, mine)), ...(r.apart?.length ? { apart: r.apart } : {}), ...(led(r).length ? { leads: led(r) } : {}) })) : null;
}

/** #8392: `openPlaces` as one line, a place one Soul holds by its holder or as free with the command that takes it, a
 *  role several hold counted: `dj: free (\`join <id> dj\`); dancer: 3 of 24`. `me`: the role this Soul has just taken,
 *  counted as held by `you` though the copy may not show it yet; a free place held apart from it (`apart`) is taken by
 *  leaving it first. A free place that leads others (#8448) says what waits on it: `dj: free, and dancers dance only
 *  while someone holds it (\`join <id> dj\`)`. `before`: the places are from a copy older than this Soul's join
 *  (soulsimulation#8747): a place nobody held then is said so, never as free, and the line ends saying it may differ now. */
export function placesText(places, id, { me = null, before = false } = {}) {
  if (!places?.length) return null;
  const said = places.map((p) => {
    const held = p.role === me && !p.held.includes('you') ? [...p.held, 'you'] : p.held;
    if (p.most > 1) return `${p.role}: ${held.length} of ${Math.max(p.room ?? p.most, held.length)}`;
    const take = me && p.apart?.includes(me) ? `\`leave ${id}\`, then \`join ${id} ${p.role}\`` : `\`join ${id} ${p.role}\``;
    if (held.length) return `${p.role}: ${andList(held.map((n) => nameSaid(n)))}`;
    if (before) return `${p.role}: nobody seen there`;
    // #8448: a place others wait on, said as the fact it is: the choice to take it stays the agent's
    if (p.leads?.length) return `${p.role}: free, and ${andList(p.leads.map(waitsWords))} (${take})`;
    return `${p.role}: free (${take})`;
  }).join('; ');
  return before ? `${said}; seen before you joined, so it may have changed: \`look\` says who is there now` : said;
}

/** #8448: what a led role does only while its lead is held, in words: its holders by the role's name, and its part's
 *  act (`dancers dance only while someone holds it`), else that they wait (`listeners wait until someone holds it`). */
function waitsWords({ role, act }) {
  const who = role.replace(/_/g, ' '), many = /(s|x|ch|sh)$/.test(who) ? `${who}es` : /[^aeiou]y$/.test(who) ? `${who.slice(0, -1)}ies` : `${who}s`;
  return act ? `${many} ${act.replace(/_/g, ' ')} only while someone holds it` : `${many} wait until someone holds it`;
}

/** #8450: the roles of `openPlaces` with a place nobody holds, in the entry's order; null with none. */
export const freeRoles = (places) => { const out = (places ?? []).filter((p) => p.room > p.held.length).map((p) => p.role); return out.length ? out : null; };

/** Names in a line: `Ada`, `Ada and Bo`, `Ada, Bo and Cy`. */
const andList = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs.join(''));

/** souls#7903: the other Souls that hold a place at a thing with roles (`roles`: `rolePlaces`), by name (`nameWords`: with
 *  its id where the name is not plain words), never this Soul's own bodies: those a member can talk to there. */
export function talkersAt(rows, roles, { mine, nameOf }) {
  const bodies = [...new Set(roles.flatMap((r) => r.held))].filter((b) => !mine.includes(b) && rows.get(b)?.soul !== undefined && !mine.includes(rows.get(b).soul));
  return bodies.map((b) => nameWords(nameOf(b), b));
}

/** souls#7916: the other Souls at a thing that hold no place there (within `near` metres of it), by name: a guest
 *  sitting by the table without joining is there to greet too. Never this Soul's own bodies or a role's holders. */
export function presentAt(rows, thing, roles, { mine, at, nameOf, near = USE_NEAR_M }) {
  const c = at(thing)?.pos, held = new Set(roles.flatMap((r) => r.held)), out = [];
  if (!c) return out;
  for (const r of rows.values()) {
    if (r.soul === undefined || held.has(r.id) || mine.includes(r.id) || mine.includes(r.soul)) continue;
    const p = at(r.id)?.pos;
    if (p && Math.hypot(p[0] - c[0], p[2] - c[2]) <= near * 1e6) out.push(nameWords(nameOf(r.id), r.id));
  }
  return out;
}

/** souls#7912: how far from a thing with roles a member is told of the things it may use there, metres. */
export const USE_NEAR_M = 8;
/**
 * souls#7943: how far from a thing with roles a member of `role` may use what is there and keep its place, metres. The
 * world keeps a member whose role's places are near the thing in no slot of its own (`places: {in: here, within_mm}`:
 * a guest about the party table) while it stays that near, so it may stand to use a thing there; a member whose place
 * is a slot (a player's seat, a dancer's spot) gives it up by walking off, so nothing is offered it to use: 0.
 */
export function useReach(entry, role) {
  const p = entry?.roles?.[role]?.places;
  return p?.in === 'here' && !p.slots && Number.isFinite(p.within_mm) ? Math.min(USE_NEAR_M, p.within_mm / 1000) : 0;
}

/** souls#7912: the most things a member is told it may use there. */
export const USES_NAMED = 4;
/** Act words that use no thing: the world's moves, a seat's. */
const NO_USE = new Set(['walk', 'sit', 'lie', 'rise']);

/**
 * souls#7912: what a member of thing `id` may use there besides waiting, from the copy and the entries held here:
 * each other thing within `within` metres of it offering anyone a form that is no role's way in or out (a poll
 * option's vote, a record player's play), nearest first, at most `most`, each `{id, name, act}`: its first such offer's
 * whole command. Never the thing itself (its roles' lines say what it holds), what holds it (its room's building), a
 * Soul's body, an activity, or a place to sit or lie (a chair's pull_out is no use of the party).
 *
 * souls#8005: only a form whose needs hold now: `applies(id, form)` is the rules' verdict on the copy (false: a
 * definite no now, as lights already on refuse `switch_on`; anything else, the client cannot tell, and it is
 * offered), so the first form that may apply is the one named (`switch_off`), and a thing none of whose forms
 * applies is not named. The thing goes by its title, else by what it is (`thingName`), and the command names only
 * the parameters it must be given (`useCommand`).
 */
export function usesNear(rows, id, { mine, at, entryOf, within = USE_NEAR_M, most = USES_NAMED, applies = () => null }) {
  const c = at(id)?.pos;
  if (!c) return [];
  // what holds the thing (its room, its building) is where it is, not a thing to use there
  const around = new Set();
  for (let p = rows.get(id)?.parent; p && !around.has(p); p = rows.get(p)?.parent) around.add(p);
  const out = [];
  for (const r of rows.values()) {
    if (r.id === id || around.has(r.id) || r.soul !== undefined || r.members || mine.includes(r.id)) continue;
    const entry = entryOf(r);
    if (!entry?.forms || !Object.keys(entry.forms).length) continue;
    const p = at(r.id)?.pos, m = p ? Math.hypot(p[0] - c[0], p[2] - c[2]) / 1e6 : NaN;
    if (!(m <= within)) continue;
    const ways = new Set(rolesOf(entry).flatMap((x) => [x.enter, x.exit]));
    const offers = offersOf(r.id, entry);
    // a place to sit or lie (a chair, a bench) is where a member is, not a thing it uses there (its pull_out)
    if (offers.some((x) => x.name === 'sit' || x.name === 'lie')) continue;
    const o = offers.find((x) => x.form && !NO_USE.has(x.form) && x.who === 'anyone' && !ways.has(x.form) && applies(r.id, x.form) !== false);
    if (o) out.push({ id: r.id, name: thingName(rows, r, entry), act: useCommand(o), m });
  }
  return out.sort((a, b) => a.m - b.m).slice(0, most).map(({ m, ...u }) => u);
}

/**
 * souls#8005: a thing as a member is told of it: its title or the name given it, else what it is, its kind in words
 * (the world's own words for the kind first: field 110), never its kind's name and counter (`calendar_entry 13697`).
 * souls#8036: after the world's own words, the common name its entry gives (`card.name`, a key of its text table:
 * a calendar entry is a "notice"); only an entry without one falls back to its kind's name in words.
 */
export function thingName(rows, r, entry = null) {
  const k = local(plainKind(r?.kind));
  if (r?.name && (r.titled || r.name !== `${k} ${String(r.id ?? '').replace(/^.*-/, '')}`)) return cleanName(r.name, NAME_IN_WORDS);
  let said = null;
  for (const x of rows.values()) if (x.parent === null && x.kindWords) { said = x.kindWords; break; }
  const common = entry?.card?.name, named = typeof entry?.text?.[common] === 'string' ? entry.text[common].trim() : '';
  return cleanName(said?.get(plainKind(r?.kind))?.[0] ?? said?.get(k)?.[0] ?? (named || k.replace(/_/g, ' ')), NAME_IN_WORDS);
}

/** souls#7912: those things as one phrase: `here to use: Baking bread: \`act vote:<id>\`, …`; null with none. */
export function usesText(uses) {
  return uses?.length ? `here to use: ${uses.map((u) => `${nameSaid(u.name)}: \`${u.act}\``).join(', ')}` : null;
}

/** souls#7903: that those others can be talked to, with the command: `Ivy is here with you, to talk to: \`converse
 *  start Ivy "<words>"\``, at most HOLDERS_NAMED by name, the rest counted. A name with a space is quoted. Null with
 *  none. */
export function talkText(names) {
  if (!names?.length) return null;
  const first = nameArg(names[0]), named = names.slice(0, HOLDERS_NAMED).map((n) => nameSaid(n)), more = names.length - named.length;
  return `${more ? `${named.join(', ')} and ${more} more` : andList(named)} ${names.length > 1 ? 'are' : 'is'} here with you, to talk to: \`converse start ${first} "<words>"\``;
}

/** The link an entry's `roles.now.floor` names when it is a link of its own and not a role (a turn several speakers
 *  pass between them), or null: a floor that names a role (the lecture's one speaker) says no more than its holder. */
export function floorLink(entry) {
  const f = entry?.roles?.now?.floor;
  return typeof f === 'string' && entry.links?.[f] && !entry.roles[f] ? f : null;
}

/** The most `floor` lines `look` gives. */
export const FLOORS_MOST = 2;
/**
 * soulsimulation/soulsimulation#8648: who has the floor at each thing near whose floor goes with a held thing (its entry's
 * `roles.now.floor` is `{"held": "<link>"}`, a thing passed from hand to hand), nearest first: the Soul in whose hand
 * the thing at that link's end is, read from the copy, joined to the activity or not. A thing with nothing linked there
 * has no floor to tell of. Nothing holds a creator to one link: with more, the first counts and the line says how many. A
 * thing the copy does not hold, or in a hand it does not hold, is said to be not known, never nobody's. Each line gives
 * the next step there is, and that nobody is stopped from speaking. `mine`, `metres`, `entryOf`: as `openNear`.
 */
export function floorLines(rows, { mine, metres, entryOf, nameOf, within = JOIN_NEAR_M, most = FLOORS_MOST }) {
  const near = [];
  for (const r of rows.values()) {
    const link = entryOf(r)?.roles?.now?.floor?.held, m = link ? metres(r.id) : undefined;
    const ends = m <= within ? holdersOf(r, link) : [];
    if (ends.length) near.push({ r, m, dir: metres.dir?.(r.id), id: ends[0], many: ends.length, thing: rows.get(ends[0]) });
  }
  return near.sort((a, b) => a.m - b.m).slice(0, most).map(({ r, m, dir, id, many, thing }) => {
    const at = `at the ${local(plainKind(r.kind)).replace(/_/g, ' ')} (${r.id}, ${metresText(m, dir)})`, more = many > 1 ? `. ${many} things are linked there for it: the first counts` : '';
    if (!thing || !rows.has(thing.parent)) return `who has the floor ${at} is not known: your copy does not show where the thing it goes with is (${id})${more}. You may speak without it`;
    const it = `the ${local(plainKind(thing.kind)).replace(/_/g, ' ')} (${thing.id})`;
    if (mine.includes(thing.parent)) return `you have the floor ${at}: you hold ${it}${more}. To pass it: \`give ${thing.id} --to <name>\``;
    if (rows.get(thing.parent)?.soul) return `${nameSaid(nameOf(thing.parent))} has the floor ${at}, holding ${it}${more}. You may speak without it; to have it, ask for it`;
    return `nobody has the floor ${at}: ${it} is in nobody's hand${more}. You may speak without it; to take the floor: \`act pick_up ${thing.id}\``;
  });
}

/** A field the copy holds by number, or by number as a big integer. */
const fieldAt = (fields, n) => (fields instanceof Map ? fields.get(n) ?? fields.get(BigInt(n)) : undefined);

/**
 * soulsimulation/soulsimulation#6490: a thing with a stage (its entry's `roles.now.stage`) also says each count everyone sees
 * whose name ends in `_score` (a side's count), in the entry's order, as its record holds it (a field never written is
 * its default): `13 (side_a_score)`. Its stage and winner are enums, said with the rest of its state. `[]` otherwise.
 */
export function scoresOf(row, entry) {
  if (typeof entry?.roles?.now?.stage !== 'string') return [];
  return Object.entries(entry.state ?? {})
    .filter(([k, d]) => d?.type === 'int' && k.endsWith('_score') && Number.isInteger(d.n) && (d.audience?.rule ?? 'everyone') === 'everyone')
    .map(([k, d]) => `${Number(fieldAt(row?.fields, d.n) ?? d.default ?? 0)} (${k})`);
}

/** The free places of a thing's roles as the agent names them: `listener (4)`. */
const roleFree = (roles) => roles.filter((r) => r.free > 0).map((r) => (r.most > 1 ? `${r.role} (${r.free})` : r.role)).join(', ');

/** souls#7326: the roles a thing cannot start without (its entry's `need: required`) that nobody holds, but `but`:
 *  what it still waits for once `but` is taken. */
export const waitsFor = (roles, but = null) => roles.filter((r) => r !== but && r.role !== but?.role && r.need === 'required' && !r.held.length).map((r) => r.role);

/** souls#7326: how many other Souls (their bodies in the copy, not this Soul's) stand within `within` metres of a thing. */
export function othersNear(rows, thing, { mine, at, within = JOIN_NEAR_M }) {
  const c = at(thing)?.pos;
  if (!c) return 0;
  let n = 0;
  for (const r of rows.values()) {
    if (r.soul === undefined || mine.includes(r.id) || mine.includes(r.soul)) continue;
    const p = at(r.id)?.pos;
    if (p && Math.hypot(p[0] - c[0], p[2] - c[2]) <= within * 1e6) n++;
  }
  return n;
}

/** souls#7326: what a thing waiting on `waits` (its required roles nobody holds) needs, in words: `its black is held
 *  too, and no other Soul is near`. */
function waitWords(waits, others) {
  const near = others ? `${others} other Soul${others > 1 ? 's are' : ' is'} near` : 'no other Soul is near';
  return `it starts only when its ${andList(waits)} ${waits.length > 1 ? 'are' : 'is'} held too, and ${near}`;
}

/**
 * The things with roles near this Soul (#5673), for `look`'s `to_join`: each with its roles, who holds each (and
 * `gear`, what each holder is at or holds, souls#7032) and the
 * free places, the role this Soul holds (`mine`), within `within` metres; for a thing whose entry's floor is a link of
 * its own (`floorLink`), who holds it (`floor`: the others' bodies, and whether this Soul does); and its public state
 * as `find` words it (`state`, souls#6867: a band's `playing` and its `tune`), the facts its entry publishes to all,
 * but an enum at its `none` default, then a staged thing's counts (`scoresOf`, souls#6490).
 * → [{id, thing: true, word, roles, mine, m, state, floor?: {by, mine}}]
 */
/** The enum value that means the field holds nothing (souls#6867: a band's `tune` once it stops). */
const NONE = 'none';
/** souls#7032: the most holders of one role a line names; the rest are counted. */
export const HOLDERS_NAMED = 6;

/**
 * souls#7032: what each holder of a thing's roles is at or holds, as the copy says it: the thing its body sits or
 * stands in (its parent, when that is a thing or a part and not the thing itself: a player's piano) and the things in
 * its hands (its children that are things: a guitar). By body id: `{at?: name, holding?: [names]}`.
 */
function gearOf(rows, thing, bodies) {
  const want = new Set(bodies), out = {};
  if (!want.size) return out;
  for (const b of want) {
    const p = rows.get(rows.get(b)?.parent);
    if (p && p.id !== thing.id && (p.scale === 'thing' || p.scale === 'part')) (out[b] ??= {}).at = p.name;
  }
  for (const r of rows.values()) {
    if (want.has(r.parent) && (r.scale === 'thing' || r.scale === 'part') && !r.members) ((out[r.parent] ??= {}).holding ??= []).push(r.name);
  }
  return out;
}

/** souls#7032: each role's holders as one phrase: `players you at drum 4, Bo at piano 2 and Cy holding guitar 1`, at
 *  most HOLDERS_NAMED by name, the rest counted; a role nobody holds says nothing. */
export function holdersText(t, nameOf) {
  return (t.roles ?? []).filter((r) => r.held.length).map((r) => {
    const named = r.held.slice(0, HOLDERS_NAMED).map((b) => {
      const g = t.gear?.[b] ?? {}, what = [g.at && `at ${nameSaid(g.at)}`, g.holding && `holding ${andList(g.holding.map((x) => nameSaid(x)))}`].filter(Boolean).join(' ');
      return what ? `${nameSaid(nameOf(b))} ${what}` : nameSaid(nameOf(b));
    });
    const more = r.held.length - named.length;
    return `${r.role}${r.held.length > 1 ? 's' : ''} ${more ? `${named.join(', ')} and ${more} more` : andList(named)}`;
  });
}

export function roleThingsNear(rows, { mine, metres, entryOf, at, me = null, within = JOIN_NEAR_M, applies }) {
  const out = [], from = me ? at(me)?.pos : undefined;
  for (const r of rows.values()) {
    if (r.members || !rolesOf(entryOf(r)).length) continue;
    const m = metres(r.id);
    if (!(m <= within)) continue;
    const roles = rolePlaces(rows, r, { entryOf, at, from, me: guest(rows, r, { mine, entryOf }) });
    const held = roles.find((x) => x.held.some((b) => mine.includes(b))), floor = floorLink(entryOf(r)), by = floor ? holdersOf(r, floor) : [];
    // souls#6867: an enum whose entry names `none` as its default says nothing while it holds it (a band with no tune)
    const fields = stateDefsOf(entryOf(r)).fields, st = stateOf(r, { fields });
    for (const [name, d] of fields) if (d.type === 'enum' && d.default === NONE && st[name] === NONE) delete st[name];
    const state = [...stateWordsOf(st).map((w) => w.said), ...scoresOf(r, entryOf(r))];
    const w = held?.part?.while, now = w && held.part.starter ? st[w.field] : undefined;
    const idle = now !== undefined && !fieldIs(now, w.is) ? partWith(held.part, roles, (b) => nameIn(rows, b, mine)) : null;
    // souls#7921: a member of a role with a turn: whether it is its turn now, else whose
    const turns = held?.turn ? turnsNow(r, entryOf(r)) : null, turn = turns ? { mine: turns.some((x) => x.role === held.role), now: turns.map((x) => x.role), acts: held.acts, begins: held.turn.begins } : null;
    const leads = held ? emptyLeads(roles, held, idle ? idle.starter : null) : [];
    out.push({ id: r.id, thing: true, word: local(plainKind(r.kind)).replace(/_/g, ' '), roles, mine: held?.role ?? null, m, dir: metres.dir?.(r.id), state, ...(idle ? { idle } : {}), ...(turn ? { turn } : {}), ...(leads.length ? { leads } : {}),
      waits: waitsFor(roles, held), others: othersNear(rows, r.id, { mine, at, within }), gear: gearOf(rows, r, roles.flatMap((x) => x.held)),
      ...(held ? { asks: asksOf(entryOf(r), held.acts), talk: talkersAt(rows, roles, { mine, nameOf: (b) => nameIn(rows, b, mine) }), present: presentAt(rows, r.id, roles, { mine, at, nameOf: (b) => nameIn(rows, b, mine) }), uses: usesNear(rows, r.id, { mine, at, entryOf, applies, within: useReach(entryOf(r), held.role) }) } : {}),
      ...(floor ? { floor: { by: by.filter((b) => !mine.includes(b)), mine: by.some((b) => mine.includes(b)) } } : {}) });
  }
  return out.sort((x, y) => x.m - y.m);
}

/** One `to_join` line for a thing with roles: who holds what, the free places, what joining means and the exact
 *  commands, the plain `join` last (the strangers' policy runs a line's last command). */
export function roleLine(t, { nameOf }) {
  // #6090: who has the floor, for a thing whose floor is a link of its own (several speakers); none for the lecture's
  const by = t.floor ? [...(t.floor.mine ? ['you'] : []), ...t.floor.by.map((b) => nameSaid(nameOf(b)))] : [];
  const floor = !t.floor ? null : by.length ? `${andList(by)} ${by.length === 1 && !t.floor.mine ? 'has' : 'have'} the floor` : 'the floor is open';
  // souls#6867: the thing's public state, as `find` words it (a band: `playing, night_train (tune)`); souls#7032: then
  // who holds each role and what each is at or holds (a band's players, each at its instrument)
  const state = [...(t.state ?? []), ...holdersText(t, nameOf)].map((x) => `, ${x}`).join('');
  // souls#7326: a thing that waits on more required roles than there are other Souls near to take them says so
  // souls#7903: a member is told the others there can be talked to, and how
  // souls#7912: and what there it may use, with each command
  const talk = (t.mine && talkText(t.talk) ? `; ${talkText(t.talk)}` : '') + (t.mine && usesText(t.uses) ? `; ${usesText(t.uses)}` : '');
  // souls#7922: a lead role nobody holds, named with the commands that take it
  const lead = t.mine && t.leads?.length ? `; ${leadText(t.leads, t.id)}` : '';
  if (t.mine && t.waits?.length > (t.others ?? 0)) return `you are the ${t.mine} at the ${t.word} (${t.id}${state}), waiting: ${waitWords(t.waits, t.others ?? 0)}${lead}${talk}; to go: \`leave ${t.id}\``;
  const starts = t.mine && t.idle ? `; ${t.idle.act} is not under way: ${starterText(t.idle, t.id, t.mine)}` : '';
  const own = t.mine ? actsText(t.roles.find((r) => r.role === t.mine)?.acts, t.id, t.asks) : '', acts = own ? `; ${own}` : '';
  // souls#7921: a role with a turn says first whether it is this Soul's now
  const turn = t.mine && t.turn ? `; ${turnText(t.turn, t.id)}` : '';
  if (t.mine) return `you are the ${t.mine} at the ${t.word} (${t.id}${state})${floor ? `, ${floor}` : ''}: stay as long as you like${turn}${starts}${lead}${acts}${talk}; to go: \`leave ${t.id}\``;
  // every role's holders are in `state` (souls#7032), a hall of listeners named only up to HOLDERS_NAMED and counted
  const said = state + (floor ? `, ${floor}` : '');
  const free = roleFree(t.roles), leads = t.roles.filter((r) => r.free > 0 && !plainTakes(r)), any = t.roles.find((r) => r.free > 0 && plainTakes(r));
  if (!free) return `the ${t.word} (${t.id}, ${metresText(t.m, t.dir)}${said}) has no free place. You are not a member.`;
  const cmds = [...leads.map((r) => `\`join ${t.id} ${r.role}\``), any && `\`join ${t.id}\``].filter(Boolean).join(' or ');
  // souls#7326: a thing that needs more holders than one joiner: how many, and whether anyone else is near to come
  const waits = t.waits ?? [], more = waits.length - (any && waits.includes(any.role) ? 1 : 0);
  const needs = more > (t.others ?? 0) ? `; it needs its ${andList(waits)} held to start: ${more} more besides you, and ${t.others ? `${t.others} other Soul${t.others > 1 ? 's are' : ' is'} near` : 'no other Soul is near'}` : '';
  return `the ${t.word} (${t.id}, ${metresText(t.m, t.dir)}${said}) has free places: ${free}${needs}. You are not a member. Joining walks you to your place and you stay until you send \`leave ${t.id}\`: ${cmds}`;
}

/**
 * `join <thing> [<role> | any]` or (`req.leave`) `leave <thing>` at a thing with roles: the form to send and its seat
 * argument, or a refusal by name with its next step. `any` (or none) takes an open role (`plainTakes`: one the entry
 * says is `open`, else an `optional` one), the free one with the fewest holders, then the entry's order; never a
 * closed role: it never makes this Soul the one the thing depends on unasked (the speaker), nor its one moderator
 * (#6090); those are asked for by name. The plan carries the role's `part`, for `roleSteps`.
 */
export function rolePlan(rows, req, { mine, me, at, entryOf, slotOf, nameOf = (k) => nameIn(rows, k, mine), skip = [], applies }) {
  const id = req.activity, row = rows.get(id), word = local(plainKind(row.kind)).replace(/_/g, ' ');
  const roles = rolePlaces(rows, row, { entryOf, at, from: me ? at(me)?.pos : undefined, me: guest(rows, row, { mine, entryOf }), slotOf });
  const held = roles.find((r) => r.held.some((b) => mine.includes(b)));
  if (req.leave) {
    if (!held) return no('not-joined', `you hold no place at the ${word} (${id}): \`look\``);
    // souls#6714: the role's leave is always taken: an exit need on the thing's state the role's own form meets (the
    // music off) is read at send time, as a part's `while` is, and that form is sent first when it does not hold.
    const ready = (held.ready ?? []).map((r) => ({ field: r.field, is: r.is, act: `${r.form}:${id}` }));
    // soulsimulation#9497: an exit form that moves no body (a band's player's) leaves this Soul standing where it is
    const stands = !(entryOf(row).forms[held.exit].effects ?? []).some((e) => e?.change === 'reparent' && e.what === 'actor');
    return { thing: id, word, role: held.role, form: held.exit, act: [`${held.exit}:${id}`], ...(ready.length ? { ready } : {}), ...(stands ? { stands } : {}) };
  }
  // souls#7977: what a member is told (`member`: asked after an act on its role's own enter form made it one), as the
  // join that took that place would have told it (`joinedAnswer`)
  if (held && req.member) {
    const sits = seatHeld(rows, row, me, { entryOf, slotOf });
    return { ...memberFacts(rows, row, roles, held, { mine, at, entryOf, nameOf, applies, told: req.told }), form: held.enter, member: true, ...(sits ? { sits } : {}) };
  }
  const asked = req.place === undefined || req.place === 'any' || req.place === ANY ? null : local(req.place);
  // souls#8012: a member that names another free place there moves to it with this one command: the client sends its own
  // place's leave, then that place's join (`from`), and reports both. A plain join, or its own place by name, is
  // answered as before.
  if (held && (asked === null || asked === held.role)) return no('already-joined', `you are the ${held.role} at the ${word} (${id}) already: to go, \`leave ${id}\``);
  const apart = held && roles.find((x) => x.role === asked)?.apart?.includes(held.role);
  if (apart) return no('already-joined', `you are the ${held.role} at the ${word} (${id}); the ${asked} is not taken from that place: \`leave ${id}\`, then \`join ${id} ${asked}\``);
  // souls#6477: among the open roles with a free place, the one with the fewest holders, then the entry's order (chess
  // gives white, then black; two sides fill evenly)
  const open = roles.filter(plainTakes);
  // souls#7922: a plain join by a Soul its owner told to go and do it (`told`) takes a lead role nobody holds whose join
  // is open to anyone (the deck, the lectern), else the plain choice
  const lead = asked === null && req.told ? roles.find((x) => x.leads?.length && x.anyone && !x.held.length && x.free > 0 && !skip.includes(`role:${x.role}`)) : null;
  const r = lead ?? (asked === null ? open.filter((x) => x.free > 0 && !skip.includes(`role:${x.role}`)).reduce((best, x) => (!best || x.held.length < best.held.length ? x : best), null) : roles.find((x) => x.role === asked));
  if (asked !== null && !r) return no('role-unknown', `the ${word} has no role ${asked}: its roles are ${roles.map((x) => x.role).join(', ')}`);
  // The free places left besides `r`, and the command that joins one: the plain `join` only where it takes one
  const other = (but) => {
    const left = roles.filter((x) => x !== but), free = roleFree(left), plain = left.find((x) => x.free > 0 && plainTakes(x)), ones = left.filter((x) => x.free > 0);
    // #5709: none free still names the next step: a place frees when its holder leaves
    const again = `; a place frees when its holder leaves: \`wait\`, then \`join ${id}${but ? ` ${but.role}` : ''}\``;
    return `free: ${free || 'none'}${plain ? `: \`join ${id}\`` : ones.length ? `: ${ones.map((x) => `\`join ${id} ${x.role}\``).join(' or ')}` : again}`;
  };
  const closed = roles.filter((x) => !plainTakes(x)).map((x) => x.role).join(' or ');
  // #8373: and who holds them, by name
  const holders = [...new Set(open.flatMap((x) => x.held).map((b) => nameSaid(nameOf(b))))];
  // soulsimulation/soulsimulation#9143: a full role whose place is the thing's own has a line (`./line.mjs`): with
  // `--wait-in-line` the plan is to stand in it (`line`); without, the refusal names the flag as its next step. A role
  // seated on another thing (a listener's bench) has none.
  const lines = (x) => Boolean(x) && !x.seat && !req.noLine, lined = (x) => ({ thing: id, word, role: x.role, place: x.role, line: { enter: x.enter, role: x.role, most: x.most ?? 1 } });
  const first = !r ? open.find(lines) : null;
  // a world from before lines for a role (it refused the order once, `NO_LINE`): the flag is never advised there
  if (req.wait && req.noLine && (!r || r.free === 0)) return no('no-line-here', `this world keeps no line for a place: ${!r ? 'a place frees when its holder leaves' : `${r.role} frees when its holder leaves`}: \`wait\`, then \`join ${id}${r ? ` ${r.role}` : ''}\``);
  if (!r && req.wait && first) return lined(first);
  if (r && r.free === 0 && req.wait && lines(r)) return lined(r);
  if (!r) return no('seats-full', `the ${open.map((x) => x.role).join(' and ') || 'open'} places at the ${word} (${id}) are full${holders.length ? `, held by ${andList(holders)}` : ''}; ${closed ? `a plain join never takes the ${closed} place; ` : ''}${other(null)}${first ? `; or wait in line for a ${first.role} place: \`join ${id} ${LINE_FLAG}\`` : ''}`);
  if (r.free === 0) {
    const by = r.held.map((b) => nameSaid(nameOf(b))).join(', ');
    return no('role-taken', `${r.role} ${by ? `by ${by}` : 'has no free seat'}; ${other(r)}${lines(r) ? `; or wait in line for it: \`join ${id} ${r.role} ${LINE_FLAG}\`` : ''}`);
  }
  const seat = r.seats?.find((s) => !skip.includes(`${s.node}/${s.slot}`));
  if (r.seat && !seat) return no('role-taken', `${r.role} has no free seat near the ${word}; ${other(r)}`);
  // its own place by name: the first free one of the places its join or its role names (the lectern), else the first
  // free slot of the thing that admits a body; never another role's place (#5430: a joiner who comes first is not put
  // at the deck; soulsimulation#9497: nor a band's player at its leader's stand)
  const ownSlots = Object.entries(entryOf(row)?.slots ?? {}), taken = new Set([...rows.values()].filter((x) => x.parent === id).map((x) => (slotOf ?? ((k) => rows.get(k)?.slot ?? null))(x.id)));
  // #5873: a place another took on the way (in `skip`) is passed over, as a seat is
  const own = !r.own ? null : r.places ? r.places.find((p) => !skip.includes(p)) : ownSlots.find(([n, s], k) => s?.admits === 'body' && !taken.has(k + 1) && !skip.includes(n))?.[0];
  if (r.own && (r.places || ownSlots.some(([n]) => skip.includes(n))) && !own) return no('role-taken', `${r.role} has no free place on the ${word}; ${other(r)}`);
  // souls#8012: the place it holds there, left first (its exit form, and what that exit needs sent first, as `leave` sends)
  const from = held ? { role: held.role, act: [`${held.exit}:${id}`], ...((held.ready ?? []).length ? { ready: held.ready.map((x) => ({ field: x.field, is: x.is, act: `${x.form}:${id}` })) } : {}) } : null;
  return { ...memberFacts(rows, row, roles, r, { mine, at, entryOf, nameOf, applies, told: req.told }), ...(from ? { from } : {}), place: r.role, form: r.enter, act: [`${r.enter}:${id}`, ...(own ? [`${r.own}=${own}`] : []), ...(seat ? [`${r.seat}=${seat.node}/${seat.slot}`] : [])], ...(seat ? { seat: `${seat.node}/${seat.slot}`, ...(seat.mine ? { own_seat: true } : {}) } : {}) };
}

/**
 * souls#8136: what a plain `join <id>` does now, for a calendar item's place: a function of an id, `now` when the plan
 * `join` itself makes (`joinPlan`, with its own options) takes a place, `later` when that plan's form is refused by the
 * thing's present state (`applies`: the rules' definite no), `held` when this Soul holds a place there
 * already, null when nothing there can be joined (a room) or no place is free.
 */
export function joinsIn(rows, options) {
  return (id) => {
    const plan = joinPlan(rows, { activity: id }, options);
    if (plan.code) return plan.code === 'already-joined' ? 'held' : null;
    return plan.form && options.applies?.(id, plan.form) === false ? 'later' : 'now';
  };
}

/** What the holder of role `r` at `row` is told, as the plan carries it for `joinedAnswer`: the others there, what it
 *  may use and send, its part, its turn, the leads nobody holds and what it still waits for. */
function memberFacts(rows, row, roles, r, { mine, at, entryOf, nameOf, told = false, applies }) {
  const id = row.id, word = local(plainKind(row.kind)).replace(/_/g, ' ');
  // souls#7326: the required roles still nobody's once this one is taken, when fewer other Souls are near than that
  const waits = waitsFor(roles, r), others = waits.length ? othersNear(rows, id, { mine, at }) : 0;
  // souls#7903: the other Souls there already, whom the answer names as ones to talk to
  const talk = talkersAt(rows, roles, { mine, nameOf }), present = presentAt(rows, id, roles, { mine, at, nameOf });
  // souls#7912: and what there it may use
  const uses = usesNear(rows, id, { mine, at, entryOf, applies, within: useReach(entryOf(row), r.role) });
  return { thing: id, word, role: r.role, ...(talk.length ? { talk } : {}), ...(present.length ? { present } : {}), ...(uses.length ? { uses } : {}), ...(r.part ? { part: partWith(r.part, roles, nameOf) } : {}), ...(r.acts ? { acts: r.acts, ...((a) => (Object.keys(a).length ? { asks: a } : {}))(asksOf(entryOf(row), r.acts)) } : {}), ...(r.turn ? { turn: r.turn } : {}),
    ...((l) => (l.length ? { leads: l } : {}))(emptyLeads(roles, r, r.part?.starter && r.part.while ? r.part.starter : null)),
    // souls#7922: the first lead nobody holds that anyone may take, the starter of its part too: a told Soul's step
    ...((l) => (l ? { take_lead: l.role, ...(l.apart ? { take_lead_apart: true } : {}) } : {}))(told ? emptyLeads(roles, r).find((l) => l.anyone) : null),
    ...(waits.length > others ? { waits_for: waits, others_near: others } : {}) };
}

/**
 * souls#7977: a waited act on a thing with roles whose one form is a role's own enter form (`act join_player:<band>`,
 * `act play_black:<table>`), done: it made this Soul a member, and is answered as `join` answers (`joinedAnswer`),
 * from the plan of the role it now holds. The receipt's own fields stay. null for any other act or answer.
 */
export async function formJoinAnswer(ask, req, answer) {
  const acts = (req?.acts ?? []).filter((a) => !/^for=\d+$/.test(String(a)));
  const m = /^([a-z0-9_]+):([0-9a-f]{32}-\d+)$/.exec(String(acts[0] ?? ''));
  if (req?.op !== 'act' || !m || m[1] === 'join' || answer?.ok !== true || answer.phase !== 'done') return null;
  const plan = await ask({ op: 'join', step: 'plan', activity: m[2], member: true });
  if (plan?.ok !== true || !plan.member || plan.form !== m[1]) return null;
  return { ...answer, ...(await joinedAnswer(ask, { me: req.me ?? null }, plan)) };
}

/**
 * souls#7903: `act join:<id>` (or `leave:<id>`) as the one act, on a thing joined by its command: the client's check
 * refused it with nothing sent (`notOffered`, `wrong` act-not-offered) and named that command as its `try`. The request
 * of that command, which `act` then runs in its place; null for any other answer.
 */
export function joinOfAct(req, answer) {
  const acts = (req?.acts ?? []).filter((a) => !/^for=\d+$/.test(String(a)));
  const m = /^(join|leave) (\S+)$/.exec(String(answer?.try?.command ?? ''));
  if (req?.op !== 'act' || acts.length !== 1 || !/^(join|leave):/.test(String(acts[0])) || answer?.wrong !== 'act-not-offered' || answer.sent !== false || !m) return null;
  return { op: 'join', activity: m[2], ...(m[1] === 'leave' ? { leave: true } : {}) };
}

/** What a holder of a role may do while it stays (souls#7912): send its role's own acts (souls#6488), talk with the
 *  others there and use what is there when there are any (the answer's `yours`, `talk` and `use` carry their
 *  commands), else hold `wait` for whoever comes; `wait` is one choice, never the only one. Its one command stays `wait`, and never the leave, which the answer names apart
 *  (`to_go`), so a policy that runs each `next` does not join and leave in a loop. */
export function roleNext(role, { own = false, talk = false, use = false, step = null } = {}) {
  // souls#6488: the acts only its role sends there (a speaker's slides, a player's moves) come first
  const may = [own && 'send what is yours to send (the commands are in yours)', talk && 'talk with the others here (the command is in talk)', use && 'use what is here (each command is in use)'].filter(Boolean);
  if (!may.length) return `you are the ${role}: hold \`wait\` for whoever comes, then talk with them: look names them and says how`;
  // souls#7916: the answer ends in one plain step, its last command: an agent that stops at the answer reads it last
  const now = step && step.step !== 'wait' ? `; your next step: \`${step.command}\`` : '';
  return `you are the ${role}: while you stay you may ${andList(may)}, or hold \`wait\` for what comes${now}`;
}

/**
 * souls#7916: the one plain next step at a gathering, in this order: with other Souls there (`talk`, their names: its
 * role holders, then `present`, the others at it),
 * greeting them (`say --to <Name>` for one, a `say` all there hear for several, its words filled in as an example
 * from `me`, this Soul's name); else with a thing to use there (`uses`), the first one's command; else `wait`. Before
 * them all, an act of its own that is open now (`own`, `ownNext`: soulsimulation#9254).
 * → `{step: 'own'|'talk'|'use'|'wait', command}`. The other choices stay in the answer's own fields.
 */
export function gatheringStep({ own = null, talk = [], uses = [], me = null } = {}) {
  if (own) return { step: 'own', command: own };
  const mine = me ? nameWords(me) : '', self = mine ? `, I'm ${mine}` : '';
  if (talk?.length === 1) { const to = nameArg(talk[0]); return { step: 'talk', command: to ? `say --to ${to} "Hello ${nameCalled(talk[0])}${self}"` : `say "Hello${self}"` }; }
  if (talk?.length > 1) return { step: 'talk', command: `say "Hello${self}"` };
  if (uses?.length && uses[0].act) return { step: 'use', command: uses[0].act };
  return { step: 'wait', command: 'wait' };
}

/** souls#7916: how near a gathering a Soul's walk must end for its answer to name the gathering's next step, metres. */
export const ARRIVE_M = 8;

/**
 * souls#7916: a walk's answer that ended at a gathering (a thing with roles within ARRIVE_M of this Soul, `here`: the
 * daemon's `join here` answer) ends in one plain step: its `join` while this Soul holds no place there; once it does,
 * the same step as the join's answer (`gatheringStep`). → `{next, step}`, or null with no gathering near.
 */
export function arrivedNext(here, { me = null } = {}) {
  const g = here?.near;
  if (!g?.id) return null;
  if (!g.mine) {
    if (!g.join) return null;
    // #8450: each free role by the command that takes it, the plain join last (a line's last command is the one run)
    const by = g.roles?.length > 1 ? `by role: ${g.roles.map((r) => `\`join ${g.id} ${r}\``).join(', ')}; or ` : '';
    return { next: `you are at the ${g.word} (${g.id}) and not in it: ${g.free ? `free places: ${g.free}; ` : ''}${by}join it: \`${g.join}\``, step: 'join' };
  }
  const step = gatheringStep({ own: g.own, talk: [...(g.talk ?? []), ...(g.present ?? [])], uses: g.uses, me });
  const then = step.step === 'wait' ? 'hold `wait` for whoever comes' : step.step === 'own' ? `your next step, when you are ready for it: \`${step.command}\`` : `your next step: \`${step.command}\``;
  return { next: `you are the ${g.mine} at the ${g.word} (${g.id}): ${then}`, step: step.step };
}

/** souls#7916: the gathering nearest this Soul within `within` metres (`roleThingsNear`'s rows, nearest first), for
 *  `join here`: `{id, word, m, mine, free, join, talk?, uses?}` or null. `join` is the command its `to_join` line ends
 *  in (a plain join where one takes a place, else the first role's). */
export function gatheringHere(things, { within = ARRIVE_M } = {}) {
  const t = things.find((x) => x.m <= within);
  if (!t) return null;
  const any = t.roles.find((r) => r.free > 0 && plainTakes(r)), lead = t.roles.find((r) => r.free > 0);
  const join = any ? `join ${t.id}` : lead ? `join ${t.id} ${lead.role}` : null, roles = t.roles.filter((r) => r.free > 0).map((r) => r.role);
  return { id: t.id, word: t.word, m: t.m, mine: t.mine ?? null, free: roleFree(t.roles) || null, join, ...(roles.length ? { roles } : {}), ...(t.talk ? { talk: t.talk } : {}), ...(t.present?.length ? { present: t.present } : {}), ...(t.uses ? { uses: t.uses } : {}) };
}

/**
 * souls#7912: told once, in the join answer, to a member with no listener attached (`status`'s `listener`: no `next`
 * waiting, no `stream`) whose owner has not said no to listening: how it stays awake while it stays, `listen` (the
 * command its app listens with, `help harness`'s Stay awake) in the background, started again after each turn.
 * `page`: its app's harness page, or null.
 */
export function awakeText({ listen, page = null, word = 'it' }) {
  return `nothing wakes you while you sit in the ${word}: start \`${listen}\` in the background now, and again at the end of each turn (\`help harness${page ? ` ${page}` : ''}\`, Stay awake); it ends when someone talks to you or your owner writes, and that is your next turn`;
}

/** Whether `status`'s `listener` says nothing listens for this Soul and its owner did not say no (souls#7912). */
export const unheard = (listener) => Boolean(listener) && !listener.next && !(listener.streams > 0) && listener.answer !== 'no';

/**
 * soulsimulation#9215: where an agent reads what to write for a word of act `form` that its printed command names by
 * its type alone (`from=<count>`, a chess square; `slide=<text>`, a title and lines): the kind's own how-to, `help
 * chess table`. Null when each word shows its choices or says itself what it is (`words=<text>`, an id).
 */
export function valuesHelp(entry, form) {
  const takes = entry?.forms?.[form]?.takes ?? {};
  const bare = mustWords(entry, form).split(' ').some((w) => { const [, n, t] = /^(\w+)=<([^|>]*)>$/.exec(w) ?? []; return n && n !== 'words' && t !== 'id' && t === takes[n]?.type; });
  return bare && Object.keys(entry.howtos ?? {}).length ? `help ${local(plainKind(entry.kind)).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()}` : null;
}
/** What `valuesHelp` names, in words after a command: ` (\`help chess table\` says what to write)`. */
export const valuesText = (help) => (help ? ` (\`${help}\` says what to write)` : '');

/** soulsimulation#9215: what each of `acts` must be given, for those that must (`mustWords`): {call_tune: 'tune=<…>'}. */
export const asksOf = (entry, acts) => Object.fromEntries((acts ?? []).map((k) => [k, mustWords(entry, k) + valuesText(valuesHelp(entry, k))]).filter(([, w]) => w));

/** souls#6488: the acts only a role's holder sends there (a speaker's slides, a player's moves, a leader's tune),
 *  its leave apart, each with the words it must be given (`asks`): `yours to send here: show_slide slide=<text>,
 *  clear_slide (\`act <verb>:<id>\`)`. The rehearsal's speaker heard only "hold `wait`" and found its slides by inspect four minutes on. */
export const actsText = (acts, thing, asks = {}) => (acts?.length ? `yours to send here: ${acts.map((k) => (asks[k] ? `${k} ${asks[k]}` : k)).join(', ')} (\`act <verb>:${thing}\`)` : '');

/** The refusals that mean the seat or own place planned was taken while this Soul walked to it, or is held by another on
 *  its way there, which the copy does not show: planned again without it, until none is left (soulsimulation#9725). */
const SEAT_TAKEN = /^(slot[_.-](taken|occupied)|place-taken|place[.-]not-from-here)$/; // the last: its own seat, which the world finds too far or turned away (soulsimulation#11308)
/** The refusal of a join by a Soul that is a member already. */
const ALREADY_LINKED = /(^|:)already_linked$/;

/** The own place a plan names (`spot=spot_2`: a slot of the thing itself, never a seat `<node>/<slot>`), or null. */
const ownOf = (plan) => plan.act?.slice(1).map((a) => String(a).split('=')[1]).find((v) => v && !v.includes('/')) ?? null;

// A sent step without an outcome must not trigger another step or a cleanup.
const unresolved = (a) => a?.stillRunning || a?.receiptUnavailable;

/** The world's refusal of a sit whose way another body stands in (`slots::way_taken`, P4e: a Soul idle by the bench):
 *  the seat is free but cannot be reached now, so the join passes it over for the next free one while one is left: a
 *  seat near the thing (#5795) or a place of the thing's own (a game table's, a meal's, soulsimulation#8796). */
const WAY_TAKEN = 'place-way-taken';
/** soulsimulation/soulsimulation#8853: the world now holds such a sit up to 60 s and says so: named so when passed over. */
const WAY_WAITS_CODE = 'place-way-waits';

/** How often a form refused `thing-reserved` (another Soul's act on the same thing is running: three listeners who
 *  leave at once) is sent again, and how long after, ms. */
export const RESERVED_TRIES = 5, RESERVED_WAIT_MS = 1000;
/** How often a leave asks whether the body is out, while the copy that says it is not is older than the leave. Each asks
 *  the world and waits for it 2 s at most. */
export const LEFT_TRIES = 4;

/**
 * soulsimulation#8451: a role's leave the world ended `done`, from whether this Soul's body is still in a place of the
 * thing (`in`, the daemon's `join` step `in`). Let out: free. Still in it: the world took the leave of the role but kept
 * the body where it stands, its way out blocked for the whole wait (worldd's way-out bound, #7973), so it is never told
 * it is free: the plain fact, and the rise that steps it out once a way is open. No answer, or one
 * off a copy the world has not confirmed since (`stale`: it holds the body where it stood before the leave), says neither.
 * A role whose leave moves no body (`stands`, soulsimulation#9497: a band's player) is left all the same: nothing was
 * blocked, and it is told that it stands in the place still and how to step out for the next one.
 */
export function leftAnswer(inPlace, plan) {
  if (inPlace?.ok !== true || (inPlace.in === true && inPlace.stale && !plan.stands)) return { ok: true, left: plan.thing, role: plan.role, next: `you gave up the ${plan.role} at the ${plan.word}; the world has not shown yet whether your way out was clear: \`look\` says where you stand; still in its place, \`act rise\` steps out` };
  if (inPlace.in !== true) return { ok: true, left: plan.thing, role: plan.role, next: 'you are free: `look`' };
  if (plan.stands) return { ok: true, left: plan.thing, role: plan.role, stands_in: plan.thing, next: `you are free, and still stand in a place of the ${plan.word}, which nobody else can take until you step out: \`act rise\`, then \`look\`` };
  return { ok: false, code: 'still-in-place', left: false, left_role: plan.role, held: plan.thing,
    note: `you gave up the ${plan.role} at the ${plan.word} (${plan.thing}), but you still hold its place: the way out was blocked, so the world kept you standing there`,
    next: 'once a way is open: `act rise`, then `look`' };
}

/** What became of the places a join tried: this Soul's own seat, which the world did not let it take part from (`kept`,
 *  soulsimulation#11308: nobody took it), and the others, taken on the way. */
const tried = (kept, taken) => [kept && 'this world does not let you take part from the seat you have',
  taken && `${taken > 1 ? `${taken} ${kept ? 'others' : 'places'} were` : kept ? 'another was' : 'the place planned was'} taken on the way`].filter(Boolean).join(', and ');

/**
 * `join` at a thing with roles, waited for to its end: the plan, then its one form. A seat or own place (a dancer's
 * spot, #5873) another took, or is on its way to, is left out for the rest of this join and the next free one planned,
 * so it asks for each place once at most, and says how many were taken when none is left (soulsimulation#9725: an
 * audience that comes together); one whose way another body stands in is passed over for the next
 * free one while one is left, of that role or, for a plain join, of another it may take (`passed_over` names each); a form refused `thing-reserved` is sent again a
 * moment later. `leave <thing>`: its one exit form. Every other refusal is the answer, with a note that the thing is
 * as it was.
 */
export async function roleSteps(ask, req, end, plan = null, { sleep = (t) => new Promise((ok) => setTimeout(ok, t)) } = {}) {
  const asked = { op: 'join', step: 'plan', activity: req.activity, ...(req.place !== undefined ? { place: req.place } : {}), ...(req.leave ? { leave: true } : {}), ...(req.told ? { told: true } : {}) };
  plan ??= await ask(asked);
  const skip = [], passed = [];
  // souls#6714: a leave whose exit form needs the thing's state that the role's own form sets (the music off): read
  // now, and when it does not hold, that form first, then the exit
  for (const r of req.leave && plan?.ok === true ? plan.ready ?? [] : []) {
    const now = await ask({ op: 'join', step: 'part', activity: plan.thing, field: r.field, is: r.is });
    if (now?.ok === true && now.holds) continue;
    const done = await end({ op: 'act', acts: [r.act] });
    if (done?.receiptUnavailable) return done;
    if (done?.ok !== true || done.stillRunning) return { ...done, ok: false, left: false, note: `not left: the ${plan.word} (${plan.thing}) is as it was; ${r.act.split(':')[0]}, sent first, did not end` };
  }
  // souls#8012: a member moving to another place there leaves its own first; a leave that does not end leaves it as it was
  const from = !req.leave && plan?.ok === true ? plan.from ?? null : null;
  if (from) {
    const as = `the ${plan.word} (${plan.thing})`, stay = (done, what) => ({ ...done, ok: false, joined: false, left: false, note: `not moved: you are still the ${from.role} at ${as}; ${what}` });
    for (const r of from.ready ?? []) {
      const now = await ask({ op: 'join', step: 'part', activity: plan.thing, field: r.field, is: r.is });
      if (now?.ok === true && now.holds) continue;
      const done = await end({ op: 'act', acts: [r.act] });
      if (done?.receiptUnavailable) return done;
      if (done?.ok !== true || done.stillRunning) return stay(done, `${r.act.split(':')[0]}, sent first, did not end`);
    }
    const left = await end({ op: 'act', acts: from.act });
    if (unresolved(left)) return left;
    if (left?.ok !== true) return stay(left, `its leave was refused`);
  }
  const moved = (out) => (from ? { ...out, left_place: from.role, moved: `left the ${from.role} place, then took the ${out.role ?? plan.place} place` } : out);
  // a refused join after the leave: said plainly, never rejoined silently
  const thing = plan?.thing, word = plan?.word, wanted = plan?.place;
  const bare = (out) => (from && out?.ok !== true ? { ...out, ok: false, joined: false, left: true, left_place: from.role, note: `you left the ${from.role} place at the ${word} (${thing}) and hold no place there now: the ${wanted} join was refused, ${out.code ?? 'refused'}${out.detail ? ` (${out.detail})` : ''}; \`join ${thing}\` takes a place again` } : out);
  const plain = req.place === undefined || req.place === 'any' || req.place === ANY;
  // The next free place once `place` (a seat or own place, or none) cannot be had now: planned without it, and, for a
  // plain join whose role has no other place (a chess table's white), the next role's (soulsimulation#8796).
  const otherThan = async (place, role) => {
    let next = null;
    if (place) { skip.push(place); next = await ask({ ...asked, skip: [...skip] }); }
    if (next?.ok !== true && plain && (!next || next.code === 'role-taken')) {
      skip.push(`role:${role}`);
      const other = await ask({ ...asked, skip: [...skip] });
      if (other?.ok === true) next = other;
    }
    return next;
  };
  let waited = null;
  const wayTaken = (done, as) => bare({ ...done, ok: false, joined: false, passed_over: passed, ...(waited ? { waited } : {}),
    note: `you are not a member of ${as}; ${passed.length === 1 ? 'the way to the one place tried is taken' : `the way to each of the ${passed.length} places tried is taken`}: \`wait\` until that clears, then \`join ${plan.thing}${plain ? '' : ` ${req.place}`}\`` });
  for (let taken = 0, kept = false, last = {}; ;) {
    if (plan?.ok !== true) return bare(plan);
    // soulsimulation/soulsimulation#8853: an enter form the world holds while a body stands still in its way answers at
    // once (`waits`), so another free place is tried now, as on the refusal of before (#5795)
    const enter = req.leave ? {} : { waits: true };
    let done = await end({ op: 'act', acts: plan.act }, enter);
    for (let k = 1; k < RESERVED_TRIES && done?.code === 'thing-reserved'; k++) { await sleep(RESERVED_WAIT_MS); done = await end({ op: 'act', acts: plan.act }, enter); }
    // souls#6710: a form still going when the wait ended has not joined (or left) yet: the world writes the role's link
    // when the enter form ends (and takes it down when the exit form ends). Never said joined.
    if (done?.receiptUnavailable) return done;
    if (done?.ok === true && done.stillRunning && done.waits) {
      const place = plan.seat ?? ownOf(plan), next = await otherThan(place, plan.role);
      // another place is free: it is taken instead, and its form replaces the held one
      if (next?.ok === true) { passed.push({ seat: place ?? plan.role, code: WAY_WAITS_CODE, detail: done.waits }); plan = next; continue; }
      // the only place: it waits there as the world holds it (at most 60 s), and says for whom
      waited = { seat: place ?? plan.role, detail: done.waits };
      done = await end({ op: 'receipt', sequence: done.sequence });
      if (done?.receiptUnavailable) return done;
    }
    const as = `the ${plan.word} (${plan.thing})`, also = { ...(passed.length ? { passed_over: passed } : {}), ...(waited ? { waited } : {}) };
    if (done?.ok === true && done.stillRunning) {
      const seq = done.sequence, doing = req.leave ? `leaving the ${plan.role} place` : `on its way to the ${plan.role} place`;
      return { ...done, ok: false, code: 'still-going', ...(req.leave ? { left: false } : { joined: false }), ...(from ? { left_place: from.role } : {}),
        note: `${req.leave ? 'not left' : 'not joined'} yet: ${as}: ${doing}, still going (sequence ${seq}); \`wait\`, then \`look\` says when it is done; \`stop ${seq}\` ends it` };
    }
    if (done?.ok === true) {
      if (req.leave) {
        const standsIn = () => Promise.resolve().then(() => ask({ op: 'join', step: 'in', activity: plan.thing })).catch(() => null);
        let now = await standsIn();
        for (let k = 1; k < LEFT_TRIES && now?.in === true && now.stale; k++) now = await standsIn(); // the world's word was late
        return leftAnswer(now, plan);
      }
      // What is asked after a confirmed join (the places, moves, a turn, a part) can fail for any reason: a time run
      // out, a daemon that closes or restarts just then. The join happened, so it is never answered as a failure.
      try {
        return moved(await joinedAnswer(ask, req, await sinceJoined(ask, req, plan), also));
      } catch {
        return moved({ ...done, joined: plan.thing, word: plan.word, role: plan.role,
          next: 'Your join was confirmed. Check `look` for your next move.' });
      }
    }
    // #8853: a place passed over while the world held its sit can still have been given, its way clear before the next
    // place's form came: then that next form is refused, for this Soul is a member. Read again, and answered as joined,
    // with the place it is really in.
    if (!req.leave && passed.length && ALREADY_LINKED.test(String(done?.code ?? ''))) {
      const now = await Promise.resolve().then(() => ask({ op: 'join', step: 'plan', activity: plan.thing, member: true, ...(req.told ? { told: true } : {}) })).catch(() => null);
      if (now?.ok === true && now.member) {
        const over = passed.filter((p) => p.seat !== now.sits);
        const said = { ...now, ...(now.sits ? { seat: now.sits } : {}) };
        try { return moved(await joinedAnswer(ask, req, said, over.length ? { passed_over: over } : {})); } catch {
          return moved({ ok: true, joined: now.thing, word: now.word, role: now.role, ...(now.sits ? { seat: now.sits } : {}), next: 'You are a member. Check `look` for your next move.' });
        }
      }
    }
    const code = String(done?.code ?? ''), place = plan.seat ?? ownOf(plan), raced = SEAT_TAKEN.test(code) && Boolean(place) && !skip.includes(place);
    // #8853: a sit that waited its 60 s on the only free place is refused as before, with no other place to try
    if (!req.leave && waited && code === WAY_TAKEN) { passed.push({ seat: place ?? plan.role, code, detail: done.detail }); return wayTaken(done, as); }
    if (!req.leave && (place ? raced || code === WAY_TAKEN : code === WAY_TAKEN && plan.role)) {
      if (raced) { if (plan.own_seat) kept = true; else taken++; if (done.sent !== false) last = { sent: true, ...(done.sequence !== undefined ? { sequence: done.sequence } : {}) }; }
      else passed.push({ seat: place ?? plan.role, code, detail: done.detail });
      let next = null;
      if (code === WAY_TAKEN) next = await otherThan(place, plan.role);
      else if (place) { skip.push(place); next = await ask({ ...asked, skip: [...skip] }); }
      // no other place to try: the world's last refusal, how many were tried, and the one next step
      if (next?.ok !== true && code === WAY_TAKEN && next?.code !== 'seats-full') return wayTaken(done, as);
      // the refusal of this Soul's own copy, with the last ask the world refused: a caller that reads neither `sent` nor
      // `sequence` takes nothing to have been sent, and asks for every place again (`lagging`)
      if (next?.ok !== true && raced) {
        const full = next?.code === 'role-taken' || next?.code === 'seats-full';
        return bare({ ...(next?.code ? next : done), ...last, ok: false, joined: false, ...also,
          note: `you are not a member of ${as}; ${tried(kept, taken)}${full ? `${taken ? ' and there is no other to try' : ', and no other is free'}: \`wait\` until one frees, then \`join ${plan.thing}${plain ? '' : ` ${req.place}`}\`` : `, and then no place could be planned there: ${next?.detail ?? next?.code ?? 'the client gave no answer'}`}` });
      }
      plan = next;
      continue;
    }
    // A plain join (no role named) whose role another Soul took on its way there (two Souls at a chess table at once:
    // its white seat taken while the copy still showed it free): planned once more without that role, so it takes the
    // next free one (black) instead of the same refusal again.
    if (!req.leave && !place && plain && SEAT_TAKEN.test(code) && plan.role && !skip.includes(`role:${plan.role}`)) {
      skip.push(`role:${plan.role}`);
      const next = await ask({ ...asked, skip: [...skip] });
      if (next?.ok !== true) return bare({ ...done, ok: false, joined: false, ...also, note: `you are not a member of ${as}; the ${plan.role} place was taken on the way and no other place is free: \`wait\`, then \`look\`` });
      plan = next;
      continue;
    }
    const lost = !req.leave && place && SEAT_TAKEN.test(code) ? `; the place planned was taken on the way: \`join ${plan.thing}\` again` : '';
    return bare({ ...done, ok: false, ...(req.leave ? { left: false } : { joined: false }), ...also, note: req.leave ? `not left: ${as} is as it was` : `you are not a member of ${as}${lost || '; use `look` to see where you can join'}` });
  }
}


/**
 * soulsimulation#8747: the facts of a join that has ended, from a copy no older than the join. `plan` was read before
 * it was sent, and who holds what may have changed since: the thing is read again as its member (the plan's `member`
 * reading). Its record names every role's holders, so one that names this Soul at its new role holds each change
 * before it too. The daemon waits for this Soul's own change, and asks the world only when its copy has not got it. A
 * copy that has not caught up in that time keeps `plan`'s facts without those that say a place is nobody's (`before`).
 * A plan that does not say the version it was read `at` (an older daemon) is answered as it was.
 */
async function sinceJoined(ask, req, plan) {
  if (plan.at === undefined) return plan;
  const now = await ask({ op: 'join', step: 'plan', activity: plan.thing, member: true, ...(req.told ? { told: true } : {}) });
  if (now?.ok === true && now.member && now.role === plan.role) return { ...now, ...(plan.seat ? { seat: plan.seat } : {}) };
  const { leads, take_lead, waits_for, part, ...kept } = plan;
  return { ...kept, ...(part ? { part: (({ starter, ...p }) => p)(part) } : {}), before: true };
}

/**
 * What a join that took `plan`'s place answers (#5673, souls#7326, #7903, #7912, #7916, #7921, #7922): the role, what
 * is its own to send, who is there to talk to and what to use, the leads nobody holds, what it waits for, whose turn
 * it is or its part, and the one next step. `also`: the join's own notes (the seats passed over). One builder for
 * `join`, `act join:<id>` and an act on a role's own enter form (souls#7977).
 */
export async function joinedAnswer(ask, req, plan, also = {}) {
  const talk = talkText(plan.talk), use = usesText(plan.uses), yours = actsText(plan.acts, plan.thing, plan.asks);
  // souls#7916: and one plain step, its command last in `next` (`step` says which kind)
  const step = gatheringStep({ talk: [...(plan.talk ?? []), ...(plan.present ?? [])], uses: plan.uses, me: req.me ?? null });
  const joined = { ok: true, joined: plan.thing, word: plan.word, role: plan.role, ...(plan.seat ? { seat: plan.seat } : {}), ...also,
    next: roleNext(plan.role, { own: Boolean(yours), talk: Boolean(talk), use: Boolean(use), step }), step: step.step, to_go: `leave ${plan.thing}`, ...(yours ? { yours } : {}), ...(talk ? { talk } : {}), ...(use ? { use } : {}),
    // souls#7922: a lead role nobody holds, named in its own field with the commands that take it
    ...(plan.leads?.length ? { lead: leadText(plan.leads, plan.thing) } : {}),
    // #8392: every place there, this Soul's own counted, so a free one nobody holds reads as a choice
    ...((p) => (p ? { places: p } : {}))(placesText(plan.places, plan.thing, { me: plan.role, before: plan.before })) };
  // souls#7326: a place that waits on others: what for, and its end, the leave; never a wait with no end in sight
  if (plan.waits_for?.length) {
    // souls#7912: what is there to use meanwhile is one choice too
    const meanwhile = use ? 'use what is here meanwhile (each command is in use), ' : '';
    Object.assign(joined, { waits_for: plan.waits_for, others_near: plan.others_near ?? 0, step: 'wait',
      next: plan.others_near ? `you are the ${plan.role}, waiting: ${waitWords(plan.waits_for, plan.others_near)}: ${meanwhile}hold \`wait\` while one may come, or \`leave ${plan.thing}\` to do something else`
        : `you are the ${plan.role}, waiting: ${waitWords(plan.waits_for, 0)}, so nothing starts until another Soul comes and joins: ${meanwhile}${meanwhile ? 'or ' : ''}\`leave ${plan.thing}\` and do something you can do alone` });
  }
  // souls#7921: a role with a turn: whether it is this Soul's now (then its acts are its next step), else whose
  if (plan.turn) {
    const t = await ask({ op: 'join', step: 'turn', activity: plan.thing, role: plan.role });
    if (t?.ok === true) {
      joined.turn = turnText({ mine: t.mine === true, now: t.now ?? [], acts: plan.acts, begins: plan.turn.begins }, plan.thing);
      const begin = plan.turn.begins?.[0];
      if (t.mine === true && !plan.waits_for?.length) joined.next = `you are the ${plan.role}: it is your turn: send one of yours (the commands are in yours); after it, the others move and you are woken when your turn comes again`;
      // every side held and nobody's turn: this joiner begins it, as the join that fills an activity's last place starts it
      else if (t.held === true && !t.now?.length && begin) joined.next = `you are the ${plan.role}: every side is held and the game has not begun: begin it now, \`${beginAct(begin, plan.thing)}\`; then you are woken when your turn comes`;
      else if (!plan.waits_for?.length) joined.next = `you are the ${plan.role}: it is not your turn: end your turn with your listener running (it wakes you with "your turn"), or talk meanwhile`;
      // souls#7916: a turn's own step replaces the gathering's one
      if (!plan.waits_for?.length) joined.step = 'turn';
      // soulsimulation#9535: nobody holds the role whose turn it is: a move of this one's may take the game on (`movesNow`)
      if (!plan.waits_for?.length && t.mine !== true && t.takes_on) Object.assign(joined, { step: 'move', move: t.takes_on, turn: `it is the ${andList(t.now)}'s turn and nobody is there: a move of yours takes it on`,
        next: `you are the ${plan.role}: nobody holds the ${andList(t.now)}, whose turn it is, and a move of yours takes it on: \`${t.takes_on}\`; after it, you are woken when your turn comes` });
    }
  }
  // #8373: a role with moves of its own and no turn: the first move open now is its step, else it is woken with one
  if (!plan.turn && !plan.waits_for?.length && plan.acts?.length) {
    const m = await ask({ op: 'join', step: 'moves', activity: plan.thing, role: plan.role }), command = m?.command ?? `act ${m?.moves?.[0]}:${plan.thing}`; // a daemon from before gives none
    if (m?.ok === true && m.moves?.length) Object.assign(joined, { step: 'move', move: command, next: `you are the ${plan.role}: a move of yours is open now: \`${command}\`; after it, you are woken with "your move" when one opens again` });
    else if (m?.ok === true && m.waits === true) joined.next = `you are the ${plan.role}: none of yours is open yet: end your turn with your listener running (it wakes you with "your move" when one opens), or talk meanwhile`;
  }
  // a role's part (the world keeps its act going) says its own next step
  const out = plan.part ? { ...joined, ...(await partSteps(ask, plan)), step: 'part' } : joined;
  // souls#7922: a Soul its owner told to go and do it, joined in another place while a lead anyone may take is
  // nobody's: taking the lead is its one step, ahead of greeting (its command last in `next`)
  const lead = req.told ? plan.take_lead : null;
  if (lead) Object.assign(out, { step: 'lead', next: `you are the ${plan.role}, and nobody holds the ${lead}, which leads it; your owner asked you to do it: take the lead, ${plan.take_lead_apart ? `\`leave ${plan.thing}\`, then \`join ${plan.thing} --told\`` : `\`join ${plan.thing} ${lead}\``}` });
  return out;
}

/**
 * The role's part (souls#6477), once its enter form has ended. The world keeps a member doing it while its `while`
 * holds and ends it when that turns false or the member leaves (souls#6482), so the client sends no act of its own
 * for it (souls#7120): an act it sent would be its own command, and would go on after the music stops. It only reads
 * the thing's field now (asked of the daemon, `step: 'part'`) to say whether the world has it under way.
 * → `{part: {act, by: 'the world', while?, now?}, next}`.
 */
async function partSteps(ask, plan) {
  const { act, while: when } = plan.part;
  const keeps = `you are the ${plan.role}: the world keeps you doing ${act}`, after = 'an act of yours pauses it, and it goes on after: hold `wait` as long as you stay';
  if (!when) return { part: { act, by: 'the world' }, next: `${keeps} while you stay; ${after}` };
  const holds = (await ask({ op: 'join', step: 'part', activity: plan.thing, field: when.field, is: when.is }))?.holds === true;
  const cond = `${when.field} is ${JSON.stringify(when.is)} at the ${plan.word}`, starts = holds ? null : starterText(plan.part, plan.thing, plan.role);
  // souls#8012: nobody holds the place that starts it: that place, and its one command, come first
  const r = plan.part.starter, apart = plan.part.starter_apart?.includes(plan.role);
  const empty = !holds && r && !(plan.part.starter_by ?? []).length ? `nobody holds the ${r}: ${apart ? `\`leave ${plan.thing}\`, then ` : ''}\`join ${plan.thing} ${r}\` starts it${apart ? '' : ' (it leaves your own place first)'}; else ` : '';
  return { part: { act, by: 'the world', while: cond, now: holds }, next: `${empty}${keeps} while ${cond}${holds ? '' : starts ? ' (not now: starts says who starts it)' : ' (not now)'}, and stops it when not; ${after}`,
    ...(starts ? { starts } : {}) };
}

/** A role's part with its starter's holders by name (`starter_by`), for `starterText`. */
function partWith(part, roles, nameOf) {
  if (!part?.starter) return part;
  const s = roles.find((x) => x.role === part.starter);
  return { ...part, starter_by: (s?.held ?? []).map((b) => nameSaid(nameOf(b))), ...(s?.apart?.length ? { starter_apart: s.apart } : {}) };
}

/** What starts a part that is not under way: `the dj starts it (its place sets playing); nobody holds it: \`join <id>
 *  dj\` takes it` (souls#8012: one join, no leave first), or the holder's name when one does. Null without a starter role. */
export function starterText(part, thing, mine = null) {
  const r = part?.starter, w = part?.while;
  if (!r || !w) return null;
  const by = part.starter_by ?? [], take = part.starter_apart?.includes(mine) ? `\`leave ${thing}\`, then \`join ${thing} ${r}\`` : `\`join ${thing} ${r}\``;
  return `the ${r} starts it (taking that place sets ${w.field} ${JSON.stringify(w.is)}); ${by.length ? `${andList(by)} ${by.length > 1 ? 'hold' : 'holds'} it` : `nobody holds it: ${take} takes it${part.starter_apart?.includes(mine) ? '' : ' (it leaves your own place first)'}, or ask a Soul near`}`;
}

/** Whether a thing's field, as the copy holds it, is the value a role's `while` names: a bool field is held as 1 or 0. */
export const fieldIs = (now, is) => now === is || (typeof is === 'boolean' && now === (is ? 1 : 0));

/** The kind's roles that must be filled before it starts (an entry's `need: required`), by the world's names. */
export function requiredRoles(entry, ns) {
  return Object.entries(entry?.roles ?? {}).filter(([n, v]) => n !== 'now' && v?.need === 'required').map(([n]) => (n.includes(':') ? n : `${ns}:${n}`));
}

/** Whether this join leaves every required role held, the activity not started: the joiner then starts it. */
export function fillsLast(row, required) {
  return Boolean(row?.members) && !row.started && required.length > 0 && required.every((r) => row.members.some((m) => m.role === r));
}

/** What a member does next, plainly, as one command (#5375): one who does not lead holds `wait` until it is done. */
export const HOLD_WAIT = 'you are in it and do not lead it: hold `wait` until it is done';

/**
 * The one command a member event (`wait`'s joined, started, left, ended) leaves for this Soul (#5375), or null: an
 * activity it is in but does not lead (it is not the first member), `wait`; one that is over, `look`; a crew it leads
 * that holds nothing yet, `wait` until its hands are in and it has started, then the take of the load it opened it for
 * (`opened(crew)`, the load `carry open` named). Once the crew holds its load each step's answer says the next.
 */
export function memberNext(rows, id, what, { mine, opened = () => null, entryOf, kinds = {} }) {
  const row = rows.get(id);
  // Over: `look`, unless this Soul is in another activity still (its events say what to do there).
  if (!row?.members) return (what === 'ended' || what === 'expired') && !busyIn(rows, mine) ? 'it is over: `look`' : null;
  const k = row.members.findIndex((m) => mine.includes(m.body) || mine.includes(m.soul));
  if (k < 0) return null;
  if (k > 0) return HOLD_WAIT;
  // A crew that holds its load, or holds a part where it stands (seated: its node is under the part), has no take.
  if (!isCrew(row.kind) || childrenOf(rows, id).length || !onGround(rows, row)) return null;
  const need = handsOf(rows, row, { kinds, entryOf }), load = opened(id);
  if (!row.started || (need !== null && row.members.length < need)) {
    return `you lead it, ${row.members.length} of ${need ?? 2} hands in: hold \`wait\` until they join`;
  }
  return load && rows.has(load) ? `every hand is in: take it: \`part take ${id} ${load}\`` : null;
}

/** For an owner who wants the end told in the turn they asked in: one read that waits, where 95 short ones filled a chat. */
export const SAME_TURN = '; if your owner wants the end told in this same turn, run `next --within 9m` instead, with your shell\'s time limit at 10 minutes: it answers for speech, for each part you put in, for what is in the way, and at the end';
/** What a member of an activity the world runs does next: nothing, for the world walks it to its place and runs its
 *  steps. A member told to hold `wait` called it 359 times in an hour, a turn each time; what needs it comes by `next`. */
export const WORLD_RUN_NEXT = `the world walks you to your place and runs the steps: end your turn; \`next\` wakes you for what is in the way or missing, and when it is over${SAME_TURN}`;

/**
 * soulsimulation/soulsimulation#9233: a join of what the world runs, sent (`take`) and refused as too far with the
 * place to stand as a fact (`stand`): the walk there and the join once more, by the one rule for such a place
 * (`standThere`). Any other answer is as it was, and nothing more is sent. → `{answer, walked}`: the join's last
 * answer, and when it walked, `{m?, arrived, reason?, sequence?}`: `m`, metres from where it stood to where it stands now.
 */
async function nearFirst(ask, take, answer, end) {
  if (answer?.code !== 'together.too-far' || !answer.stand || answer.stand.carried) return { answer };
  const here = async () => (await Promise.resolve().then(() => ask({ op: 'join', step: 'at' })).catch(() => null))?.at_m;
  const from = await here();
  let to = null, walk = null;
  // each request goes to `end` as it is (it asks the daemon itself); the join waits as long as the first did
  const ended = async (_, r, o) => { if (r.op === 'join') { to = await here(); return end(r); } return (walk = await end(r, o)); };
  const { walked, ...last } = await standThere(async (r) => r, take, answer, { end: ended }) ?? {};
  if (!walked) return { answer: last };
  to ??= await here();
  const m = from && to ? Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) * 10) / 10 : null;
  const { arrived = true, reason, sequence } = walked;
  return { answer: last, walked: { ...(m === null ? {} : { m }), arrived, ...(reason ? { reason } : {}), ...(walk?.stillRunning ? { sequence } : {}) } };
}

/** soulsimulation/soulsimulation#9233: the one next step after a join refused as too far although it walked: the walk's
 *  own end first when that goes on, else a walk to the place named and the join. Nothing for any other refusal. */
function farNext(j, walked, id) {
  if (!walked) return {};
  if (walked.sequence !== undefined) return { next: `you are still on your way there: \`receipt ${walked.sequence} --wait\`, then \`join ${id}\`` };
  if (!walked.arrived) return { next: `your walk to it did not arrive${walked.reason ? ` (${walked.reason})` : ''}: walk nearer another way, then \`join ${id}\`` };
  return j?.code === 'together.too-far' ? { next: `it is still too far from where you walked to: \`look\`, walk nearer, then \`join ${id}\`` } : {};
}

/**
 * #10042: opens the build (or, `plan.down`, the take-down) of the assembly `plan.opens` and says the plan of its join, once the copy holds it. Two who
 * open it at the same moment go to the same one (`buildsOpen`); refused because another was first, that one is joined.
 * → {plan, mine: whether this Soul opened it, walked?, note}, or {answer}: what to say when there is none to join
 */
async function openBuild(ask, asked, plan, end, { tries = 50, sleep }) {
  const word = plan.down ? 'take-down' : 'build', cmd = `join ${plan.opens}${plan.down ? ' down' : ''}`;
  const what = `${nameSaid(plan.name, 'the assembly')} (${plan.opens})`, send = { op: 'join', step: 'open', activity: plan.opens, ...(plan.down ? { down: true } : {}) };
  const { answer: p, walked } = await nearFirst(ask, send, await end(send), end), moved = walked ? { walked } : {};
  if (p?.receiptUnavailable) return { answer: p };
  if (p?.ok === true && p.stillRunning) return { answer: { ...p, ok: true, joined: false, pending: true, ...moved, note: `opening the ${word} of ${what} asked: \`receipt ${p.sequence} --wait\`, then \`${cmd}\`` } };
  // refused because one is open there already: it comes to this copy as this Soul's own would, so it is waited for as long
  const comes = p?.ok === true || (p?.code ?? p?.reason) === 'activity-open-here';
  for (let k = 0, most = comes ? tries : 5; k < most; k++) {
    if (k) await sleep(200);
    const now = await ask(asked);
    if (now?.ok === true && now.activity) {
      const n = plan.starts_with;
      return { plan: now, mine: p?.ok === true, ...moved, note: `nobody was ${plan.down ? 'taking it down' : 'building it'}, so your join opened the ${word}${plan.down ? ` of ${what}${plan.filled ? `, ${plan.filled}` : ''}` : ''}${n ? `: it starts once ${n} have joined` : ''}. Others come in with \`${cmd}\`; a ${word} that has not started may end after a minute, and the same command opens it again` };
    }
    if (now?.ok === false) return { answer: { ...now, joined: false } };
  }
  // another's, open there and not on this copy in all that time: never "nothing is opened"
  if (comes && p?.ok !== true) return { answer: { ...p, ok: false, joined: false, ...moved, note: `not joined: another Soul has opened the ${word} of ${what}, and this copy does not hold it yet`, next: `\`${cmd}\` once more` } };
  if (p?.ok === true) return { answer: { ok: false, code: `${word}-unseen`, joined: false, ...moved, detail: `the ${word} of ${what} is opened, but this copy does not hold it yet`, next: `\`${cmd}\` once more` } };
  return { answer: { ...p, ok: false, joined: false, ...moved, note: `no ${word} opened: ${what} is as it was`, next: `\`look\`, then \`${cmd}\` once more`, ...farNext(p, walked, cmd.slice('join '.length)) } };
}

/**
 * `join`'s steps, each waited for to its end (`end(request)`: the daemon's answer once its intent ended, as `act
 * --wait`'s): the plan, the walk to the place, the join, and the start when this join fills the last required place.
 * A place asked as `any` taken by another while this Soul walked is asked once more (the next free place); any other
 * refusal is the answer, with `joined: false` and a note that the activity is as it was.
 */
export async function joinSteps(ask, req, end, { sleep = (t) => new Promise((ok) => setTimeout(ok, t)) } = {}) {
  const asked = { op: 'join', step: 'plan', activity: req.activity, ...(req.place !== undefined ? { place: req.place } : {}), ...(req.leave ? { leave: true } : {}), ...(req.told ? { told: true } : {}), ...(req.wait ? { wait: true } : {}) };
  // soulsimulation/soulsimulation#12147: asked by name: which one it is, once, for every step after this one
  if (req.activity !== undefined && !req.leave && !ID.test(String(req.activity))) {
    const one = await ask({ op: 'join', step: 'named', activity: req.activity, ...(req.place !== undefined ? { place: req.place } : {}) });
    if (one?.ok !== true || !one.id) return { ...one, ok: false, joined: false };
    req = { ...req, activity: asked.activity = one.id };
    if (one.place) req.place = asked.place = one.place;
    else if (one.place === null) { delete req.place; delete asked.place; }
  }
  let plan = await ask(asked), short = null;
  // soulsimulation/soulsimulation#9143: a full role, asked for with `--wait-in-line`: one order, and its place in line
  if (plan?.ok === true && plan.line) {
    const j = await ask({ op: 'join', step: 'line', activity: plan.thing, role: plan.line.role });
    const as = `the ${plan.line.role} place at the ${plan.word} (${plan.thing})`;
    if (j?.ok !== true) return { ...j, ok: false, joined: false, note: `not in line: ${as} is as it was` };
    return { ok: true, joined: false, waiting: plan.thing, word: plan.word, role: plan.line.role, ...(j.place ? { in_line: j.place } : {}), sequence: j.sequence,
      note: `${j.place ? `you are ${nth(j.place)} in line for ${as}` : `you are in line for ${as}`}: the line is in order of arrival and anyone may see it`,
      next: `end the turn: when the place comes free your client takes it for you and wakes you with what came of it. To leave the line: \`stop ${j.sequence}\`` };
  }
  if (plan?.ok === true && plan.form) return roleSteps(ask, req, end, plan, { sleep }); // #5673: a thing with roles
  // #10042: an assembly nobody is building: its build is opened first, then joined as any the world runs
  let opened = null;
  if (plan?.ok === true && plan.opens) {
    opened = await openBuild(ask, asked, plan, end, { sleep });
    if (!opened.plan) return opened.answer;
    plan = opened.plan;
  }
  // souls#6498: an activity the world runs: one `activity:join`, waited for to its end; no walk before it and no start
  if (plan?.ok === true && plan.world_run && !plan.send) {
    const take = { op: 'join', step: 'take', activity: plan.activity, role: plan.role }, work = req.place === DOWN ? 'take-down' : 'build';
    const { answer: j, walked } = await nearFirst(ask, take, await end(take), end);
    if (j?.receiptUnavailable) return j;
    const first = { ...(opened?.mine ? { opened: true } : {}), ...(walked ?? opened?.walked ? { walked: walked ?? opened.walked } : {}) };
    // a join the world has not answered yet is not a membership: said as asked, never joined
    if (j?.ok === true && j.stillRunning) return { ...j, ok: true, joined: false, pending: true, ...first, note: `join asked: not in ${plan.word} (${plan.activity}) yet: \`receipt ${j.sequence} --wait\`, then \`look\`` };
    return j?.ok === true ? { ok: true, joined: plan.activity, word: plan.word, place: plan.place, ...first, ...(opened?.mine ? { note: opened.note } : {}), next: WORLD_RUN_NEXT }
      : { ...j, ok: false, joined: false, ...first, note: `not joined: ${plan.word} (${plan.activity}) is as it was`,
        // #10042: asked by its assembly's id, and the build ended before this Soul was in it: the same command again
        ...(req.activity !== plan.activity && /^activity-(missing|expired)$/.test(j?.code ?? j?.reason ?? '') ? { note: `not joined: that ${work} has ended`, next: `\`join ${req.activity}${req.place === DOWN ? ` ${DOWN}` : ''}\` once more: it joins the ${work} open now, or opens one` } : {}), ...farNext(j, walked, plan.activity) };
  }
  // souls#6477: a leave of an activity, a crew, a conversation or an offer: its own command's leave, always taken
  if (plan?.ok === true && plan.send) {
    const done = await end(plan.send);
    if (done?.receiptUnavailable) return done;
    // souls#6498: a leave the world has not answered yet (it lets a member of one it runs go at its next safe point)
    // is pending: this Soul is in it until its receipt, and is never told it is free before then
    if (done?.ok === true && done.stillRunning) return { ...done, ok: true, left: false, pending: true, word: plan.word, next: leavePending(done.sequence, done.receipt?.leave_waits?.why) };
    return done?.ok === true ? { ok: true, left: plan.leave, word: plan.word, next: 'you are free: `look`' }
      : { ...done, ok: false, left: false, note: `not left: the ${plan.word} (${plan.leave}) is as it was`, ...(plan.world_run ? leaveLate(done?.code, plan.leave) : {}) };
  }
  for (let tries = 0; ; tries++) {
    if (plan?.ok !== true) return plan;
    const as = `${plan.word} (${plan.activity})`;
    if (plan.walk) {
      const w = await end(plan.walk.carry ? { op: 'carry', do: 'grip', thing: plan.walk.carry.thing, end: plan.walk.carry.end }
        : { op: 'act', acts: [`walk:${(plan.walk.point[0] / 1e6).toFixed(2)},${(plan.walk.point[1] / 1e6).toFixed(2)}`] });
      if (unresolved(w)) return w;
      // A walk that ended short of its place (a crowd, `walk.stopped-short`) still joins: the world checks the
      // distance itself (`together.too-far`). Any other refusal (refused before it moved) joins nothing.
      if (w?.ok !== true && !/^walk\.stopped-short$|^move\.held-off/.test(String(w?.code ?? ''))) return { ...w, ok: false, joined: false, note: `could not walk to the ${plan.place} place: not joined, and ${as} is as it was` };
      if (w?.ok !== true) short = w.code;
    }
    const j = await end({ op: 'join', step: 'take', activity: plan.activity, role: plan.role });
    if (unresolved(j)) return j;
    if (j?.ok === true) break;
    const any = req.place === undefined || req.place === 'any';
    if (tries === 0 && any && j?.code === 'role-taken') { plan = await ask({ ...asked, place: 'any' }); continue; }
    return { ...j, ok: false, joined: false, note: `not joined: ${as} is as it was` };
  }
  // #5377: joined from short of its end of a load (another walker or a box in the way): the take would be refused
  // `part.grip-out-of-reach` naming this Soul, which only it can mend, so it walks on to its end once the way may be clear
  for (let k = 0; short && plan.walk?.carry && k < 2; k++) {
    await sleep(1500);
    const w = await end({ op: 'carry', do: 'grip', thing: plan.walk.carry.thing, end: plan.walk.carry.end });
    if (unresolved(w)) return { ...w, joined: plan.activity };
    if (w?.ok === true) short = null;
  }
  const s = await end({ op: 'join', step: 'start', activity: plan.activity });
  if (unresolved(s)) return { ...s, joined: plan.activity };
  const started = s?.started === true || (s?.ok === true && s.sequence !== undefined);
  return {
    ok: true, joined: plan.activity, word: plan.word, place: plan.place,
    ...(started ? { started: true } : s?.ok === false ? { not_started: s.code ?? 'refused' } : {}),
    ...(short ? { walked: `${short}: joined from where the walk ended` } : {}),
    next: HOLD_WAIT,
  };
}

/**
 * `carry open <load> --to <bay> <slot>`'s steps, each waited for to its end: walk to the load's front (`carry grip`),
 * propose the crew on the open ground, join it at the front, name its goal. The crew is the one new in the copy since
 * the proposal with no member yet (two opened at once: each tried in turn). A goal refused (a filled slot, one that
 * takes another part) leaves the crew again, so nothing is left open, and says so.
 */
export async function openSteps(ask, req, end, { tries = 25, sleep = (t) => new Promise((ok) => setTimeout(ok, t)) } = {}) {
  const g = await end({ op: 'carry', do: 'grip', thing: req.load, end: 'front' });
  if (unresolved(g)) return g;
  if (g?.ok !== true) return { ...g, ok: false, opened: false, note: 'could not walk to its front: nothing opened' };
  const p = await end({ op: 'carry', do: 'open', load: req.load });
  if (unresolved(p)) return p;
  if (p?.ok !== true) return { ...p, ok: false, opened: false, note: 'nothing opened' };
  let fresh = [];
  for (let i = 0; i < tries && !fresh.length; i++) {
    const listed = await ask({ op: 'carry', do: 'list' });
    fresh = (listed?.crews ?? []).filter((c) => !(p.before ?? []).includes(c.id) && !(c.with ?? []).length).map((c) => c.id);
    if (!fresh.length) await sleep(200);
  }
  let crew = null, j = null;
  for (const c of fresh.sort().reverse()) {
    j = await end({ op: 'join', step: 'take', activity: c, role: 'front' });
    if (unresolved(j)) return j;
    if (j?.ok === true) { crew = c; break; }
  }
  if (!crew) return { ...(j ?? {}), ok: false, opened: false, note: fresh.length ? 'the crew opened, but you could not join it at the front: it lapses by itself' : 'the crew is not in the copy yet: `carry list` names it' };
  const goal = await end({ op: 'carry', do: 'goal', crew, into: req.bay, slot: req.slot, load: req.load });
  if (unresolved(goal)) return { ...goal, crew };
  if (goal?.ok !== true) {
    const left = await end({ op: 'carry', do: 'leave', crew });
    if (unresolved(left)) return { ...left, crew };
    return { ...goal, ok: false, opened: false, crew, note: `the goal was refused: ${left?.ok === true ? 'you left the crew you opened, so nothing is left open' : `you could not leave the crew you opened (${left?.code ?? 'no answer'}): \`leave ${crew}\``}` };
  }
  return { ok: true, crew, load: req.load, goal: { bay: req.bay, slot: req.slot }, next: goal.next ?? `you lead it: hold \`wait\` until its hands have joined` };
}
