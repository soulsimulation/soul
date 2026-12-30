// soulsimulation/soulsimulation#11484: a kind of one's own defined again, finer, and put where the rough one stands.
//
//   god define <record.json> --instead <id>      define-kit takes the same, as `make` does
//
// - One edit: the kind, the old things out, the new ones in at the same spots, turned as they were. So one `undo` takes
//   the whole pass back, and a refusal leaves the world as it was, without the kind too.
// - `<id>` is a thing of the very kind defined again: every other thing of its revision changes with it, for a maker who
//   refines a lantern means the row of them. `<id>` is of another kind: that one alone changes.
// - What cannot change with it stays, and the answer says which and why: one the world refuses (a Soul sits on it), one
//   that holds what a batch cannot place again (a room), one of another revision, what no longer fits in one edit.
// - What is in a thing goes into the new one at its spot, set on the new top where that is higher or lower. An edit cannot
//   give a thing another parent, so it is placed again and has a new id (`contents`: old to new). What stands on it beside
//   it stays as it is; what is then on no top of the new one, over it or sunk in it, the answer names (`off_top`).
// - A part of a building with another measure goes in two edits under one undo (part-again.mjs).
// - It is an edit of the world as the export says it: a cup somebody took off the table since is not placed there twice.
import { cleanName } from '../soul/clean.mjs';
import { IN_THE_WAY } from './held.mjs';
import { into, on } from './off-top.mjs';
import { paletteOf } from './kind.mjs';
import { F_TINT, WHOLE } from './recolor.mjs';
import { reparentOps } from './state.mjs';
import { F_WEATHERED } from './things.mjs';
import { anotherMeasure, definedAgain, measuresOther } from './part-again.mjs';
import { boxesOf, ON_UM } from './under-ground.mjs';

const F_IN = 107, F_SCALE = 23, F_STOPS = 114, SHAPED = [11, 16], STATE = [28, 79];
/** The most operations one pass sends (the world takes 256, the named places that go with a removed thing among them),
 *  how often it asks again without a thing the world refused, or on a newer export, and how many things an answer lists. */
const OPS_MOST = 240, ASKED_MOST = 9, READ_MOST = 3, SAID_MOST = 12;
/** What `--when-clear` waits for, and ms between two looks. */
const WAITS = new Set(['part.in-use', ...IN_THE_WAY]), CLEAR_MS = 5000;
/** What stands in a thing and cannot be placed again by a batch: it is made of links and points, not of a kind alone. */
const BUILT = /:(ground|floor|room|window|place|door|doorway|body|kind)$/;
const plainOf = (kind) => String(kind ?? '').split('@')[0];
const kindSaid = (kind) => cleanName(plainOf(kind)); // as an answer prints it: whoever made it chose its name
const refused = (code, detail) => Object.assign(new Error(detail), { code });
const some = (list) => `${list.slice(0, 3).join(', ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}`;

/** The tops a kind's thing has: its solids, or the box of its bounds where it names none. */
const topsOf = (entry, size = 1) => { const g = entry?.geometry ?? {}; return boxesOf(g.solids_mm?.length ? { geometry: { solids_mm: g.solids_mm } } : entry, undefined, size); };

/**
 * What the pass is on `world` (an export of the copy): `plan(leave, kind)` gives `{ ops, of, things, contents }` for the
 * new kind named `kind` (`{ defined: 1 }`, or its full name when the world has it already), without the things in
 * `leave`; `of[k]` is the old thing operation `k` is for. Refuses when `id` itself cannot be put again.
 */
export function passOf(id, record, world, entries = {}, entry = JSON.stringify(record)) {
  const nodes = world.nodes ?? [], byId = new Map(nodes.map((n) => [n.id, n])), first = byId.get(String(id));
  if (!first) throw refused('edit.node-missing', `${id} is not in the copy`);
  if (first.parent === null || !first.pose || BUILT.test(plainOf(first.kind)) || SHAPED.some((f) => first.fields?.[f]?.length)) throw refused('select.replace-shape', `${id} (${kindSaid(first.kind)}) is no thing placed at a spot: --instead takes the id of one`);
  const kids = new Map();
  for (const n of nodes) if (n.parent !== null) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
  const under = (n) => (kids.get(n.id) ?? []).flatMap((x) => [x, ...under(x)]);
  const fixed = (n) => under(n).filter((x) => !x.pose || x.links?.length || BUILT.test(plainOf(x.kind)) || SHAPED.some((f) => x.fields?.[f]?.length));
  const finer = plainOf(first.kind) === record.kind, old = first.kind;
  // a kind somebody defined is in the world, by its full name; the library's are in the home
  const made = new Map(nodes.filter((n) => plainOf(n.kind) === 'souls:kind' && n.fields?.[1] && n.fields[2]?.hex).map((n) => [n.fields[1], Buffer.from(n.fields[2].hex, 'hex').toString('utf8')]));
  const entryOf = (kind) => { try { return made.has(kind) ? JSON.parse(made.get(kind)) : entries[plainOf(kind)]; } catch { return undefined; } }, was = entryOf(old);
  const hard = fixed(first);
  if (hard.length) throw refused('move.has-contents', `${id} holds ${some(hard.map((x) => `${x.id} (${kindSaid(x.kind)})`))}, which cannot be put into the new one. Nothing changed`);
  // one in another of them goes with that one; one that holds the thing itself stays, or it would go twice
  const over = (n) => { const out = []; for (let p = byId.get(n.parent); p; p = byId.get(p.parent)) out.push(p); return out; }, holds = new Set(over(first));
  const others = finer ? nodes.filter((n) => n.kind === old && n !== first && n.pose && !over(n).some((p) => p.kind === old && !holds.has(p))) : [];
  const all = [first, ...others.filter((n) => !holds.has(n))];
  const stayed = [...others.filter((n) => holds.has(n)).map((n) => ({ id: n.id, why: `holds ${id}` })),
    ...(finer ? nodes.filter((n) => plainOf(n.kind) === record.kind && n.kind !== old).map((n) => ({ id: n.id, why: 'of another revision' })) : [])];
  const numbers = new Set(Object.values(record.state ?? {}).map((s) => s?.n)), parts = new Set(Object.keys(paletteOf(record)));

  const sizeOf = (n) => Number(n.fields?.[F_SCALE] ?? 1e6) / 1e6, before = (n) => topsOf(was, sizeOf(n)), now = topsOf(record);
  /** The height, µm, of the new one's top under `p`, the nearest to it of those nothing lies on; null where it has none. */
  const topUnder = (p) => {
    const there = now.filter((b) => on([b], [p[0], b[6] * 1000, p[2]]));
    const open = there.filter((b) => !there.some((c) => c[6] > b[6] && (c[5] - b[6]) * 1000 <= ON_UM)).map((b) => b[6] * 1000);
    return open.length ? open.reduce((a, y) => (Math.abs(y - p[1]) < Math.abs(a - p[1]) ? y : a)) : null;
  };
  /** Where `x`, in `n`, is in the new one: on its top, when it was on one of the old. */
  const spotIn = (x, n) => { const p = x.pose.at.map(Number), y = x.pose.slot === undefined && on(before(n), p) ? topUnder(p) : null; return y === null ? p : [p[0], Math.round(y), p[2]]; };

  let taken = new Set(); // what goes out in this edit
  /** The operation that puts `n` again, as `kind`, in `parent` (a name of the batch, or its own parent by id). */
  const again = (n, name, kind, parent, own, out = taken) => {
    const view = { ...world, nodes: nodes.filter((x) => x.parent !== n.id).map(({ links: _, ...x }) => x) }; // its links: `untied` names them
    const { ops: [, place], lost: left = [] } = reparentOps({ node: n.id, into: n.parent, as: kind }, view, { ...entries, ...(entryOf(n.kind) ? { [plainOf(n.kind)]: entryOf(n.kind) } : {}) });
    const fields = { ...place.fields }, lost = [...left];
    // the number alone would leave the boxes and seats of the new one at its kind's size (painted.mjs `NO_SIZE`)
    if (sizeOf(n) !== 1) lost.push('its size');
    if (n.fields?.[F_STOPS] !== undefined && n.fields[F_STOPS]?.length !== 0 && n.fields[F_STOPS] !== null) lost.push('its stops');
    // a finer one of its kind keeps its colours, one of another kind has its own
    if (n.fields?.[F_TINT]?.length && !own && !finer) lost.push('its colours');
    else if (n.fields?.[F_TINT]?.length) {
      const rows = n.fields[F_TINT].filter((r) => own || r[0] === WHOLE || parts.has(String(r[0]).slice(5)));
      if (rows.length) fields[F_TINT] = rows.map((r) => [r[0], Number(r[1]?.int ?? r[1])]);
      if (rows.length < n.fields[F_TINT].length) lost.push('a colour of a part the new one has not');
    }
    // how worn and overgrown it is belongs to the thing, not to its kind (soulsimulation/soulsimulation#11831)
    if (Array.isArray(n.fields?.[F_WEATHERED]) && n.fields[F_WEATHERED].length === 2) fields[F_WEATHERED] = n.fields[F_WEATHERED].map(Number);
    // a state the new record does not have is no state of the new thing
    if (!own) for (const f of Object.keys(fields).map(Number)) if (f >= STATE[0] && f <= STATE[1] && !numbers.has(f)) { delete fields[f]; lost.push(`state ${f}`); }
    const { support, fields: _, ...rest } = place, gone = support?.node !== undefined && out.has(support.node);
    return { op: { ...rest, name, in: parent ?? rest.in, ...(support && !gone ? { support: { ...support, which: Number(support.which), ...(support.height !== undefined ? { height: Number(support.height) } : {}) } } : {}), ...(Object.keys(fields).length ? { fields } : {}) }, lost };
  };

  const plan = (leave, kind) => {
    const defines = typeof kind === 'object', ops = defines ? [{ op: 'define', name: 1, entry }] : [], of = defines ? [first.id] : [];
    const things = [], contents = [], left = [...stayed], lost = new Set();
    let name = 1;
    taken = new Set(all.filter((n) => !leave.has(n.id) && (n === first || !fixed(n).length)).flatMap((n) => [n.id, ...under(n).map((x) => x.id)]));
    for (const n of all) {
      if (leave.has(n.id)) { left.push({ id: n.id, why: leave.get(n.id) }); continue; }
      const its = under(n), no = n === first ? [] : fixed(n);
      if (no.length) { left.push({ id: n.id, why: `holds ${some(no.map((x) => kindSaid(x.kind)))}, which cannot be put into the new one` }); continue; }
      if (ops.length + 2 + its.length > OPS_MOST) {
        if (n === first) throw refused('edit.too-many-operations', `${id} holds ${its.length} things: at most ${OPS_MOST - 3} go along in one edit. Nothing changed`);
        left.push({ id: n.id, why: 'past what one edit takes' });
        continue;
      }
      const names = new Map([[n.id, ++name]]), one = again(n, name, kind, null, false);
      ops.push({ op: 'remove', node: n.id }, one.op);
      things.push({ was: n.id, name });
      one.lost.forEach((x) => lost.add(x));
      if (n.links?.length) lost.add('its links to other things');
      // parents first, as `under` gives them
      for (const x of its) {
        names.set(x.id, ++name);
        const old2 = finer && x.kind === old, put = again(x, name, old2 ? kind : x.kind, names.get(x.parent), !old2);
        ops.push(x.parent === n.id && put.op.atUm ? { ...put.op, atUm: spotIn(x, n) } : put.op);
        contents.push({ was: x.id, name });
        put.lost.forEach((v) => lost.add(v));
      }
      while (of.length < ops.length) of.push(n.id);
    }
    return { ops, of, things, contents, left, lost: [...lost] };
  };

  /** Those that stood on a top of one of `gone` and are on none of the new one's: over it, beside it or sunk in it. */
  const offTop = (gone) => {
    const out = [];
    for (const { was: g } of gone) {
      const host = byId.get(g), f = { at: host.pose.at.map(Number), q: host.pose.orientation.map((v) => Number(v) / 2 ** 30) };
      for (const n of nodes) {
        if (!n.pose || (n.parent !== g && !(n.parent === host.parent && n.pose.support?.node === g)) || n.pose.slot !== undefined) continue;
        const p = n.parent === g ? n.pose.at.map(Number) : into(f, n.pose.at.map(Number));
        if (!on(before(host), p)) continue;
        const y = topUnder(p);
        if (y === null || (n.parent !== g && Math.abs(y - p[1]) > ON_UM)) out.push(n.id);
      }
    }
    return out;
  };
  /** What names one of `gone` from elsewhere and goes or is untied with it: a named place, a labelled part, a link. */
  const ties = (gone) => {
    const ids = new Set(gone.map((g) => g.was)), within = (n) => { for (let x = n; x; x = byId.get(x.parent)) if (ids.has(x.id)) return true; return false; };
    const others = nodes.filter((n) => !within(n));
    return {
      went: others.filter((n) => ids.has(n.fields?.[F_IN]?.[0]?.id)).map((n) => n.id),
      untied: others.filter((n) => (n.links ?? []).some((l) => l.ends.some((e) => ids.has(e)))).map((n) => n.id),
    };
  };
  /** The kinds whose own record names the old revision: what their forms make is still that one. */
  const makers = () => [...new Set([...made].filter(([full, text]) => full !== old && text.includes(old)).map(([full]) => plainOf(full)))].filter((k) => k !== record.kind).map((k) => cleanName(k));
  return { old, finer, first: first.id, others: all.slice(1).map((n) => n.id), plan, offTop, ties, makers, under, fixed, again, spotIn, was, entryOf };
}

/**
 * The verb: the record `entry` (its text) defined and put where `id` stands, in one edit under `under` (its claim, its build's step). `world()`
 * reads an export of the copy, `ask` sends. A thing beside `id` that the world refuses is left as it is, and said.
 */
export async function definedInstead(id, entry, { ask, world, entries = {}, under = {}, dry = false, clear = 0, building = () => undefined, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), now = Date.now }) {
  // once the world has said that this is another measure, it is not asked for one edit again
  const known = { another: false };
  for (const until = now() + clear; ;) {
    const a = await insteadOnce(id, entry, { ask, world, entries, under, dry, building, sleep, known });
    // nothing was done: with --when-clear it is asked again until the Souls are done with it. Not when the old ones were
    // out already: they would come and go before everybody's eyes, or are out still, which only this answer says
    if (a.ok !== false || dry || known.tried || !WAITS.has(a.code)) return a;
    if (now() + CLEAR_MS > until) return clear ? { ...a, detail: `${a.detail}; waited ${Math.round(clear / 60_000)} min` } : a;
    await sleep(CLEAR_MS);
  }
}
async function insteadOnce(id, entry, { ask, world, entries, under, dry, building, sleep, known }) {
  let pass, file, reads = 0;
  const record = typeof entry === 'string' ? JSON.parse(entry) : entry, leave = new Map(), text = record.kind;
  const read = async () => { reads++; file = await world(); pass = passOf(id, record, file, entries, entry); }, failed = (e) => ({ ok: false, code: e.code ?? 'define.failed', sent: false, detail: e.message });
  try { await read(); } catch (e) { return failed(e); }
  const again = () => definedAgain(record, entry, { ask, world, passOf: (f) => passOf(id, record, f, entries, entry), under: under.build === undefined && building() !== undefined ? { ...under, build: building() } : under, dry, sleep, known });
  if (known.another) return again();
  let kind = { defined: 1 }, answer, p;
  for (let k = 0; k < ASKED_MOST; k++) {
    try { p = pass.plan(leave, kind); } catch (e) { return failed(e); }
    // `at`: the world refuses it whole when one of these, or what is in it, is another since the export
    answer = await ask({ op: dry ? 'check' : 'edit', ops: p.ops, ...(file.at === undefined || file.at === null ? {} : { at: file.at }), ...(dry ? { ...(under.claim === undefined ? {} : { claim: under.claim }) } : under) });
    if (answer.ok !== false) break;
    if (pass.finer && anotherMeasure(answer)) { known.another = true; return again(); }
    if (['edit.stale', 'edit.at-unknown'].includes(answer.code) && reads < READ_MOST) { try { await read(); } catch (e) { return failed(e); } continue; }
    // the very same record is there already: its things go in by its full name
    const full = answer.code === 'kind.collision' && typeof kind === 'object' ? /^(\S+@\S+) is defined already/.exec(answer.detail ?? '')?.[1] : undefined;
    if (full === pass.old) return { ok: true, sent: false, kind: text, already: `${id} is of this very record: nothing changed` };
    if (full) { kind = full; continue; }
    const at = answer.op === undefined ? undefined : p.of[answer.op];
    if (at === undefined || at === pass.first) break;
    leave.set(at, `the world refused it: ${answer.detail ?? answer.code}`);
    // the last time for the thing itself alone
    if (k === ASKED_MOST - 2) { const n = leave.size; for (const x of pass.others) if (!leave.has(x)) leave.set(x, `not tried: the world had refused ${n} others`); }
  }
  // an edit nobody answered may have gone in: only a refusal says that nothing changed
  if (answer.ok === false && (answer.code === 'edit.unanswered' || (answer.sent !== false && answer.op === undefined))) return answer;
  if (answer.ok === false) return { ...answer, detail: `${answer.detail ?? answer.code}. Nothing changed: ${id} stands as it was${typeof kind === 'object' ? ', and the kind is not defined' : ''}` };
  // the copy's check knows nothing of measures: the edit would be two
  if (dry && pass.finer && measuresOther(pass.was, record, pass.entryOf)) return again();
  if (dry) return { ok: true, checked: true, kind: text, would: `${text} would stand where ${id} stands${p.things.length > 1 ? `, and ${p.things.length - 1} more of it would change too` : ''}, in one edit`, ...(p.left.length ? { stayed: p.left.slice(0, SAID_MOST) } : {}), ...(p.lost.length ? { not_kept: p.lost } : {}) };
  const now = (list) => Object.fromEntries(list.map((x) => [x.was, answer.names?.[x.name] ?? null])), things = now(p.things), more = p.things.length - 1;
  const off = pass.offTop(p.things).map((x) => now(p.contents)[x] ?? x), { went, untied } = pass.ties(p.things), makers = pass.finer ? pass.makers() : [];
  const list = (key, all) => (all.length ? { [key]: all.slice(0, SAID_MOST), ...(all.length > SAID_MOST ? { [`${key}_more`]: all.length - SAID_MOST } : {}) } : {});
  return {
    ...answer, kind: text, now: things[pass.first], replaced: things,
    says: `${text} stands where ${id} stood, as ${things[pass.first]}${more ? `, and ${more} more of it changed too` : ''}; one undo takes it all back`,
    ...(p.contents.length ? { contents: now(p.contents) } : {}),
    ...list('stayed', p.left), ...list('off_top', off), ...list('went_with_it', went), ...list('untied', untied), ...list('still_make_the_old', makers), ...(p.lost.length ? { not_kept: p.lost } : {}),
  };
}
