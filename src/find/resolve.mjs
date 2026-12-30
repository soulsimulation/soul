// `resolve <words>` (soulsimulation/soulsimulation#7175): an owner's words to the things meant, from the local copy, in one
// call. It is `find` (the same search, the same ranking, `find.mjs`) with each answer made ready to act on: where it is
// (its path, outermost first, and the thing it is on or in), what it holds, its state in words, and its acts as the
// commands that send them. A Soul's body answers with what it is doing and the commands to go to it or talk with it;
// an activity with its members and its join command; a named part of a thing with its state and the act that uses it.
// Pure: the daemon gives the rows, the kind entries and the find answer; nothing is asked of the world.

import { offersOf } from '../check/offers.mjs';
import { unreachedForms } from '../check/no-reach.mjs';
import { nameArg } from '../cli/command-names.mjs';
import { counted } from './find.mjs';
import { topFloor } from '../view/in-place.mjs';
import { stateDefsOf, stateOf, stateWordsOf } from './state.mjs';

/** The answers `resolve` gives, by default and at most: each carries its place, contents, state and acts. */
export const RESOLVE_LIMIT = 3, RESOLVE_MOST = 8;
/** What a thing's contents name, at most; the rest are counted. */
export const HOLDS_SHOWN = 6;
/** Acts named per answer, at most; `inspect <id>` lists every offer with its parameters. */
export const ACTS_SHOWN = 6;
/** Kinds that are where a thing stands, not a thing it stands on or in. */
const GROUND = /:(room|floor|ground|world|extent|place|storey|level|terrain)$/;

const plain = (k) => String(k ?? '').replace(/@.*$/, '');
/** Whether row `r` is a thing (not a room, a floor, a building, a region or a Soul). */
const isThing = (r) => Boolean(r) && !r.soul && !r.members && (r.scale === 'thing' || (!r.scale && !GROUND.test(plain(r.kind))));
/** Whether row `r` names itself: not a kind and a number the copy gave a nameless node (`floor 844`). */
const named = (r) => Boolean(r?.name) && !counted(r);

/**
 * The find answer `answer` (its `found` given with `path`) made ready: each found row with `on` (the thing it is on or
 * in, when its parent is a thing), `holds` (its contents, by name and id, the rest counted), `state` (the words its
 * state reads, `state.mjs`) and `acts` (ready commands: `offersOf`'s usage lines, walking first). `rows` is the copy's
 * Map by id, `kinds` the kind entries, `kids(id)` a row's children, `self` the asking Soul, `unreached` the world's
 * no-reach fact (`check/no-reach.mjs` `unreachedOf`): a form it lists is not among the acts.
 */
export function resolved(answer, { rows, kinds = {}, kids, self = null, unreached = null }) {
  const found = (answer.found ?? []).map((f) => readied(f, { rows, kinds, kids, self, unreached }));
  const { found: _f, ...rest } = answer;
  return { found, ...rest };
}

function readied(f, { rows, kinds, kids, self, unreached }) {
  // a named part: its thing's place, its state and the act that uses it
  if (f.scale === 'part') {
    return { id: f.id, name: f.name, scale: 'part', of: f.of, ...(f.path ? { path: f.path } : {}), ...(f.in ? { in: f.in } : {}),
      ...(f.metres !== undefined ? { metres: f.metres, ...(f.dir ? { dir: f.dir } : {}) } : {}), ...(f.state ? { state: [f.by ? `${f.state} (${f.by})` : f.state] } : {}), acts: [`act ${f.act}`] };
  }
  const row = rows.get(f.id);
  const base = { id: f.id, name: f.name, kind: f.kind, ...(row?.scale ? { scale: row.scale } : {}), ...(f.path ? { path: f.path } : {}), ...(f.in ? { in: f.in } : {}),
    ...(f.metres !== undefined ? { metres: f.metres, ...(f.dir ? { dir: f.dir } : {}) } : {}), ...(f.apart ? { apart: f.apart } : {}) };
  // an activity: who is in it and how to join it
  if (f.members) {
    return { ...base, scale: 'activity', ...(f.activity ? { activity: f.activity } : {}), members: f.members, started: f.started,
      ...(f.free !== undefined ? { free: f.free } : {}), acts: f.join ? [f.join] : [] };
  }
  // a Soul: what it is doing, and how to go to it or talk with it
  if (f.soul) {
    const name = nameArg(f.name, f.id);
    return { ...base, scale: 'soul', ...(f.doing ? { doing: f.doing } : {}), acts: [`act walk:${f.id}`, `converse start ${name} "<words>"`, `say --to ${name} "<words>"`] };
  }
  if (!row) return { ...base, acts: [`act walk:${f.id}`] };
  const entry = kinds[row.entry ?? row.kind];
  const parent = row.parent != null ? rows.get(row.parent) : null;
  const on = isThing(parent) && named(parent) ? { id: parent.id, name: parent.name } : null;
  const inside = [...(kids?.(row.id) ?? [])].filter((r) => !r.soul && named(r) && !/(^|:)kind$/.test(plain(r.kind)));
  const holds = inside.length ? { things: inside.slice(0, HOLDS_SHOWN).map((r) => ({ id: r.id, name: r.name })), ...(inside.length > HOLDS_SHOWN ? { more: inside.length - HOLDS_SHOWN } : {}) } : null;
  const state = [...new Set(stateWordsOf(stateOf(row, stateDefsOf(entry), rows)).map((s) => s.said))];
  const offers = offersOf(row.id, entry, { moving: Boolean(row.moving), part: plain(row.kind) === 'eden:part', unreached: unreachedForms(unreached, row.id) }).filter((o) => !o.act.startsWith('carrier:'));
  // soulsimulation/soulsimulation#11820: to a deck or a lookout is up on it, by its floor; the walk that ends beneath it comes next
  const top = topFloor([...(kids?.(row.id) ?? [])].filter((r) => plain(r.kind).endsWith(':floor')), kids ?? (() => []));
  const acts = [...new Set([...(top ? [`act ${top.id}`] : []), ...offers.map((o) => o.usage ?? `act ${o.act}`)])];
  return { ...base, ...(on ? { on } : {}), ...(holds ? { holds } : {}), ...(state.length ? { state } : {}),
    acts: acts.slice(0, ACTS_SHOWN), ...(acts.length > ACTS_SHOWN ? { more_acts: `inspect ${row.id}` } : {}) };
}

/** The rows an owner's message carries as `meant`, at most. */
export const MEANT_MOST = 3;

/**
 * souls#7175: the ready answers `found` (from `resolved`) as an owner's message carries them (`meant`): at most
 * MEANT_MOST rows, each with its place and state and `act`, the one command to send for it: the act its words ask
 * for when one of the thing's acts goes by a word of theirs ("sit on the bench" is `sit:<id>`), else its first. A
 * value an act may leave out is left out; an act that must be given a value is not sent as it is, so not chosen. `forId` is the
 * message the act serves (`--for`); `--wait` asks for its end.
 */
export function meantOf(found, words, { forId = null, most = MEANT_MOST } = {}) {
  const said = new Set(String(words ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const verb = (a) => /^act ([a-z][a-z_-]*):/.exec(a)?.[1] ?? null;
  const asked = (a) => { const v = verb(a); return Boolean(v) && (said.has(v) || said.has(v.split(/[_-]/)[0])); };
  return (found ?? []).slice(0, most).map((f) => {
    // a value it may leave out (`[seat=<left|right>]`) is left out; one it must be given is a placeholder still
    const sendable = (f.acts ?? []).map((a) => a.replace(/\s+\[[^\]]*\]/g, '')).filter((a) => !a.includes('<'));
    const pick = sendable.find(asked) ?? sendable[0] ?? null;
    const act = pick && pick.startsWith('act ') ? `${pick}${forId ? ` --for ${forId}` : ''} --wait` : pick;
    return { id: f.id, name: f.name, ...(f.scale ? { scale: f.scale } : {}), ...(f.in ? { in: f.in } : {}), ...(f.metres !== undefined ? { metres: f.metres, ...(f.dir ? { dir: f.dir } : {}) } : {}),
      ...(f.on ? { on: f.on.name } : {}), ...(f.doing ? { doing: f.doing } : {}), ...(f.state?.length ? { state: f.state } : {}), ...(act ? { act } : {}) };
  });
}
