// soulsimulation/soulsimulation#11484: a part of a building, or a building's plan, defined again under its own name with
// another measure: `define <record.json> --instead <id>` where the world says "another physical revision".
//
// - The world never holds two measures of one part (engine/physical.rs), not even within an edit that takes the old one
//   away, for what is built would no longer fit. So it goes in two: the old things and their definition out, then the new
//   definition and the things where they lay. A plan that names the part counts on it while it is defined, so it goes out
//   and comes back the same way, as it was. Both edits are of one build, so one undo takes back both.
// - Nothing is sent while one of them is built in, or a crew carries it or is on its way to it: the answer names it. One a
//   Soul holds in its own hands the export does not show; there the world refuses the first edit, and nothing has changed.
// - The second edit refused: the first is taken back at once, and it is not tried again by itself: each try takes the old
//   ones out for a moment. Not answered, or the client's program silent: the copy is asked whether it came, and nothing
//   is taken back that may have been made.
import { cleanName } from '../soul/clean.mjs';
import { asOne } from './as-one.mjs';
import { buildNamed } from './many-edits.mjs';

/** The most operations of one edit; how often an unanswered edit is looked for, and ms between; how many an answer lists. */
const OPS_MOST = 256, LOOKS = 5, LOOK_MS = 2000, SAID_MOST = 12;
/** `sim::activity::carry::F_LOAD`: the part a crew is on its way to, before anybody holds it. */
const F_LOAD = 149;
const plainOf = (kind) => String(kind ?? '').split('@')[0], said = (kind) => cleanName(plainOf(kind)), isActivity = (n) => /_activity$/.test(plainOf(n?.kind));
const refused = (code, detail, more = {}) => Object.assign(new Error(detail), { code, more });
const rows = (v) => (v && typeof v === 'object' ? Object.values(v) : []);
/** The kinds a record's places take, plain. */
const admitted = (e) => new Set(rows(e?.slots).flatMap((s) => [...(Array.isArray(s?.kinds) ? s.kinds : []), s?.admits]).filter((k) => typeof k === 'string' && k.includes(':')).map(plainOf));

/** Whether the world's refusal is this one. */
export const anotherMeasure = (a) => a?.ok === false && a.code === 'kind.invalid' && /another physical revision/.test(a.detail ?? '');

/** `v` with its keys in order: the world keeps a record so, whichever way it was sent. */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const CREWS = ['hold_crew', 'carry_crew', 'raise_crew', 'brace_levels', 'symmetry', 'member_steps', 'member_raise_foot_mm'];
/**
 * Whether the world will say so of `now` in the place of `was` (both records). A check is answered by the client's own copy, which does not
 * know this rule, so it is read here as engine/physical.rs has it: what a part measures, where it joins and how it is carried.
 * `entryOf(kind)`: the record of another kind.
 */
export function measuresOther(was, now, entryOf = () => undefined) {
  if (!was || !now) return false;
  const joints = (e) => rows(e?.points).some((p) => p?.role === 'joint'), from = (e) => Object.entries(e?.links ?? {}).filter(([, l]) => typeof l?.from === 'string' && l.from.includes(':'));
  const physical = (e) => {
    const has = (f) => e.state?.[f] !== undefined, points = rows(e.points), held = [...admitted(e)].map(entryOf).filter(joints);
    return has('carry_crew') || has('raise_crew') || (has('hold_crew') && points.some((p) => p?.role === 'grip')) || points.some((p) => p?.hand_offsets_mm !== undefined) || joints(e) || e.geometry?.held_mm !== undefined
      || rows(e.slots).some((s) => s?.joins !== undefined) || (held.some((x) => from(x).length) && held.some((x) => !from(x).length));
  };
  const read = (e) => JSON.stringify(sorted([...['geometry', 'points', 'slots', 'children', 'motion'].map((k) => e[k] ?? null), Object.fromEntries(from(e)), CREWS.map((k) => e.state?.[k] ?? null)]));
  return (physical(was) || physical(now)) && read(was) !== read(now);
}
/** Whether it is sure that nothing of a refused edit was done; `sent: true` is said of one nobody answered. */
const surelyNot = (a) => a.code === 'edit.not-done' || (a.code !== 'edit.unanswered' && a.sent !== true);

/**
 * What goes out and what comes in on `world` (an export), to give `record` (its text `entry`) its name again: `{ out, back,
 * things, contents, plans, lost }`. `pass` is define-instead's reading of the same export (`under`, `fixed`, `again`,
 * `spotIn`). Refuses, with nothing sent, what is built in or in use.
 */
export function partAgain(record, entry, world, pass) {
  const nodes = world.nodes ?? [], byId = new Map(nodes.map((n) => [n.id, n])), { under, fixed, again, spotIn } = pass;
  const defs = nodes.filter((n) => plainOf(n.kind) === 'souls:kind' && n.fields?.[1] && n.fields[2]?.hex).flatMap((n) => {
    try { const text = Buffer.from(n.fields[2].hex, 'hex').toString('utf8'); return [{ id: n.id, full: n.fields[1], kind: plainOf(n.fields[1]), text, entry: JSON.parse(text) }]; } catch { return []; }
  });
  // what leans on the part, and on that: a roof on the rail on the frame
  const leaning = new Set([record.kind]);
  for (let was = 0; was !== leaning.size;) { was = leaning.size; for (const d of defs) if (rows(d.entry.links).some((l) => leaning.has(plainOf(l?.from)))) leaning.add(d.kind); }
  const isPlan = (e) => admitted(e).size > 1 || rows(e?.slots).some((s) => s?.joins);
  const plans = defs.filter((d) => d.kind !== record.kind && isPlan(d.entry) && [...admitted(d.entry)].some((k) => leaning.has(k))), planKinds = new Set(plans.map((d) => d.kind));
  const olds = defs.filter((d) => d.kind === record.kind), going = (n) => plainOf(n.kind) === record.kind || planKinds.has(plainOf(n.kind)), ownPlan = isPlan(record);
  const over = (n) => { const out = []; for (let p = byId.get(n.parent); p; p = byId.get(p.parent)) out.push(p); return out; };
  const all = nodes.filter((n) => n.parent !== null && going(n)), tops = all.filter((n) => !over(n).some(going));

  const linked = new Map(), wanted = new Set();
  for (const n of nodes) {
    for (const l of n.links ?? []) for (const [a, b] of [[l.ends?.[0], l.ends?.[1]], [l.ends?.[1], l.ends?.[0]]]) if (byId.has(a) && byId.has(b)) linked.set(a, b);
    for (const v of Array.isArray(n.fields?.[F_LOAD]) ? n.fields[F_LOAD] : []) wanted.add(String(v?.id ?? v));
  }
  const built = [], busy = [];
  for (const n of all) {
    const plan = plainOf(n.kind) !== record.kind || ownPlan, ups = over(n), its = under(n), in_ = ups.find((p) => planKinds.has(plainOf(p.kind)));
    if (ups.some(isActivity) || isActivity(byId.get(linked.get(n.id)))) busy.push({ id: n.id, why: 'Souls are carrying it' });
    else if (wanted.has(n.id)) busy.push({ id: n.id, why: 'a build is on its way to it' });
    else if (plan && its.some(isActivity)) busy.push({ id: n.id, why: 'Souls are building there' });
    else if (in_) built.push({ id: n.id, why: `built into ${in_.id} (${said(in_.kind)})` });
    else if (plan && its.length) built.push({ id: n.id, why: `${said(n.kind)} with ${its.length} part${its.length === 1 ? '' : 's'} built in` });
    else if (linked.has(n.id)) built.push({ id: n.id, why: `joined to ${linked.get(n.id)}` });
    else if (fixed(n).length) built.push({ id: n.id, why: `holds ${said(fixed(n)[0].kind)}, which cannot be placed again` });
  }
  const list = built.length ? built : busy, words = list.slice(0, 3).map((x) => `${x.id} is ${x.why.replace(/^(Souls|a build)/, 'in use: $1')}`).join('; ') + (list.length > 3 ? `; and ${list.length - 3} more` : '');
  const more = { in_the_way: list.slice(0, SAID_MOST), ...(list.length > SAID_MOST ? { in_the_way_more: list.length - SAID_MOST } : {}) };
  if (built.length) throw refused('part.built-in', `${record.kind} gets another measure only while none of it is built in: ${words}. Nothing changed`, more);
  if (busy.length) throw refused('part.in-use', `${words}. Nothing changed`, more);

  const gone = new Set(tops.flatMap((n) => [n.id, ...under(n).map((x) => x.id)]));
  const out = [...tops.map((n) => ({ op: 'remove', node: n.id })), ...[...plans, ...olds].map((d) => ({ op: 'remove', node: d.id }))];
  const back = [{ op: 'define', name: 1, entry }, ...plans.map((d, k) => ({ op: 'define', name: k + 2, entry: d.text }))], named = new Map(plans.map((d, k) => [d.full, k + 2]));
  const things = [], contents = [], lost = new Set();
  let name = back.length;
  const kindOf = (n) => (plainOf(n.kind) === record.kind ? { defined: 1 } : named.has(n.kind) ? { defined: named.get(n.kind) } : n.kind);
  for (const n of tops) {
    const part = plainOf(n.kind) === record.kind, names = new Map([[n.id, ++name]]), one = again(n, name, kindOf(n), null, !part, gone);
    back.push(one.op);
    things.push({ was: n.id, name, ...(part ? {} : { plan: true }) });
    one.lost.forEach((x) => lost.add(x));
    for (const x of under(n)) {
      names.set(x.id, ++name);
      const put = again(x, name, kindOf(x), names.get(x.parent), plainOf(x.kind) !== record.kind, gone);
      back.push(part && x.parent === n.id && put.op.atUm ? { ...put.op, atUm: spotIn(x, n) } : put.op);
      contents.push({ was: x.id, name });
      put.lost.forEach((v) => lost.add(v));
    }
  }
  for (const ops of [out, back]) if (ops.length > OPS_MOST) throw refused('edit.too-many-operations', `${record.kind} and the plans that name it are ${all.length} things here: at most ${OPS_MOST} operations go in one edit. Nothing changed`);
  // the definitions name nothing: what names a thing that went, from elsewhere, goes or is untied with it
  return { out, back, things, contents, plans: [...planKinds], lost: [...lost], ties: pass.ties(things) };
}

/** What a pass does, before it is done: every thing that goes out and comes back, and the plans with it. */
const wouldSay = (kind, p) => {
  const parts = p.things.filter((t) => !t.plan).length, sites = p.things.length - parts;
  return `${parts} of ${kind}${sites ? ` and ${sites} empty building site${sites === 1 ? '' : 's'}` : ''} would go out and come back where they are, in the new measure, under new ids${p.plans.length ? `; ${p.plans.map((k) => cleanName(k)).join(', ')} would be defined again as it is` : ''}`;
};

/**
 * The two edits. `ask` sends, `world()` exports the copy afresh, `pass()` reads an export; `under`: the claim and the build of
 * the command; `dry`: looked at only. → define-instead's answer, or a refusal that says what stands.
 */
export async function definedAgain(record, entry, { ask: send, world, passOf, under = {}, dry = false, known = {}, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), build: made = buildNamed() }) {
  const { build: its, step: _, ...rest } = under, build = its ?? made;
  let undo = its === undefined ? `undo --build ${build}` : 'undo, 2 times';
  const failed = (e) => ({ ok: false, code: e.code ?? 'define.failed', sent: false, detail: e.message, ...(e.more ?? {}) });
  // a step's name is at most 64 bytes
  const step = (n) => ({ build, step: `${record.kind.split(':').pop().slice(0, 40)}-${made}-${n}` }), one = step(1), two = step(2);
  // the client's own program did not answer in time, or ended: the edit may have gone, and what stands is still to be said
  const ask = async (r) => { try { return await send(r); } catch (e) { return { ok: false, code: 'edit.unanswered', sent: true, detail: e.message }; } };
  // in somebody's own build a plain `undo` is right only when it is known how many of the two were done
  const wayBack = its === undefined ? `\`${undo}\` brings the old ones back, whether the new ones came or not` : `\`undo --list\` shows which of its two edits stand (steps ${one.step} and ${two.step}), and \`undo --edit <n>\` takes each back, the newer first`;
  let p, a;
  for (let k = 0; k < 3; k++) {
    let file;
    try { file = await world(); p = partAgain(record, entry, file, passOf(file)); } catch (e) { return failed(e); }
    a = await ask({ op: dry ? 'check' : 'edit', ops: p.out, ...(file.at === undefined || file.at === null ? {} : { at: file.at }), ...rest, ...(dry ? {} : one) });
    if (a.ok !== false || !['edit.stale', 'edit.at-unknown'].includes(a.code)) break;
  }
  if (a.ok === false) {
    if (!surelyNot(a)) return { ...a, build, ...(its === undefined ? { undo } : {}), detail: `${a.detail ?? a.code}. The old ones may be out by now: god describe says whether they are; ${wayBack}` };
    return { ...a, detail: `${a.detail ?? a.code}. Nothing changed` };
  }
  if (dry) return { ok: true, checked: true, kind: record.kind, would: wouldSay(record.kind, p), edits: 2, note: 'two edits, one right after the other: if the command is cut off between them, `undo --list` shows the first with its build, and `undo --edit <n>` brings the old ones back', ...(p.lost.length ? { not_kept: p.lost } : {}) };

  let b;
  for (let k = 0; k < LOOKS; k++) {
    if (k) await sleep(LOOK_MS / 4);
    b = await ask({ op: 'edit', ops: p.back, ...rest, ...two });
    // the client's own copy has not caught up with the first edit: the plan, or an old one in its place, is in it still, and nothing was sent
    if (b.ok !== false || b.local !== true || b.sent !== false) break;
  }
  if (b.ok === false && surelyNot(b)) return takenBack(b);
  if (b.ok === false) {
    const outs = new Set(p.out.map((o) => o.node));
    for (let k = 0; k < LOOKS; k++) {
      if (k) await sleep(LOOK_MS);
      const now = await world().catch(() => null);
      // by its name: the world keeps a record with its keys sorted, not as it was sent
      if (now?.nodes?.some((n) => plainOf(n.kind) === 'souls:kind' && plainOf(n.fields?.[1]) === record.kind && !outs.has(n.id))) {
        return { ok: true, kind: record.kind, edits: 2, build, undo, says: `${record.kind} has its new measure and stands where the old ones were; one undo takes it all back`, note: 'the world gave no answer, the copy shows that it was done: `god describe` gives the new ids' };
      }
    }
    return { ...b, build, ...(its === undefined ? { undo } : {}), detail: `the old ones are out, and nobody knows whether the new ones came: ${b.detail ?? b.code}. Look with god describe; ${wayBack}` };
  }
  if (await asOne(ask, [a.sequence, b.sequence], `the new measure of ${record.kind}`)) undo = 'undo';
  const now = (list) => Object.fromEntries(list.map((x) => [x.was, b.names?.[x.name] ?? null])), { went, untied } = p.ties, parts = p.things.filter((t) => !t.plan), sites = p.things.filter((t) => t.plan);
  return {
    ...b, kind: record.kind, edits: 2, build, undo, replaced: now(parts), ...(sites.length ? { sites: now(sites) } : {}), ...(p.contents.length ? { contents: now(p.contents) } : {}),
    says: `${record.kind} has its new measure: ${parts.length} of it stand${parts.length === 1 ? 's' : ''} where the old one${parts.length === 1 ? '' : 's'} did, under ${parts.length === 1 ? 'a new id' : 'new ids'}; \`${undo}\` takes it all back`,
    ...(p.plans.length ? { defined_again: p.plans.map((k) => cleanName(k)) } : {}), ...(went.length ? { went_with_it: went.slice(0, SAID_MOST) } : {}), ...(untied.length ? { untied: untied.slice(0, SAID_MOST) } : {}), ...(p.lost.length ? { not_kept: p.lost } : {}),
  };

  /** The first edit undone by its own number, so that no other goes; what cannot be undone is said with the way to do it. */
  async function takenBack(no) {
    known.tried = true;
    const why = no.detail ?? no.code, kept = await ask({ op: 'kept' }), mine = kept?.kept?.edits?.find((e) => e.state !== 'undone' && e.build === build && e.step === one.step);
    const u = mine ? await ask({ op: 'undo', of: String(mine.first) }) : null;
    const { op: __, names: ___, ...left } = no;
    if (u && u.ok !== false && !u.stays?.length) return { ...left, ok: false, detail: `${why}. The old ones were out for a moment and stand again as they were` };
    // by its number in somebody's own build: another edit of theirs may be newer by now
    const way = its === undefined ? undo : mine ? `undo --edit ${mine.first}` : null;
    return { ...left, ok: false, build, ...(way ? { undo: way } : {}), ...(u?.stays?.length ? { stays: u.stays } : {}), detail: `${why}. The old ones are out${u?.stays?.length ? ', and not all of them came back' : ''}: ${way ? `\`${way}\` brings them back` : wayBack}${u && u.ok === false ? ` (tried: ${u.detail ?? u.code})` : ''}` };
  }
}
