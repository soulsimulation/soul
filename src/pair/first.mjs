// souls#6417: the first walk. A Soul that has just arrived stands still until its owner knows a command, so its agent
// is handed up to three acts to send one at a time, each a complete command line with a few words on why: one place to
// see, one thing to use, and one Soul to greet or one open activity to join when there is one. They are computed here,
// on the owner's machine, from the Soul's own copy of the world, by reads its client already answers (`look`, `status`
// with its map, `find`, `inspect`, `can`): no read changes, no server is asked, and the world chooses nothing for the
// Soul. It is a template the owner can read (`first --why` prints the rule behind each choice), not a hidden goal, and
// it runs once: a small mark in the Soul's own folder, which `first --again` passes over.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { commandPrefix } from '../cli/help-text.mjs';

/** The most acts, the farthest anything may be (m), how near another Soul must be (m), the empty world's walk (m). */
export const FIRST_MOST = 3, FIRST_FAR_M = 150, FIRST_SOUL_M = 30, FIRST_WALK_M = 10;
/** How long the copy may take to answer without a gap before the list is made from what there is, ms; and how long
 *  the reads after it may take together, so a client that stops answering costs at most both. */
export const FIRST_SYNC_MS = 10_000, FIRST_READS_MS = 5_000;
/** At most this many bytes of acts in the pairing answer's `next` (souls#6416 A2: the answer has 1,024 in all). */
export const FIRST_NEXT_BYTES = 400;
/** The mark in the Soul's folder that the first walk was given. */
export const FIRST_MARK = 'first-walk.json';
/** How many things are inspected at most, nearest first: enough to pass over scenery and taken seats. */
const LOOKED_AT = 12;

/** The rule behind each kind of choice, as `first --why` prints it. */
export const FIRST_RULES = {
  place: `one place to see: the nearest named place the Soul does not stand in, within ${FIRST_FAR_M} m, that its copy does not say it cannot reach`,
  thing: `one thing to use: the nearest thing within ${FIRST_FAR_M} m whose own kind offers a sit or a use that anyone may take now, with a place on it free; never scenery, a body or a taken seat, a kind and a name not chosen before, nor, with no other Soul near, a place the thing waits on another Soul for`,
  soul: `one Soul to greet: the nearest other Soul within ${FIRST_SOUL_M} m; the act walks to beside it, and what to say is the agent's`,
  activity: 'one open activity to join: the nearest the Soul\'s look lists with free places',
  walk: `the world holds nothing to use near the Soul: one walk of ${FIRST_WALK_M} m onto open ground`,
};

const BODY = /(^|:)(body|soul)(@|$)/;
const ID = /^[\w:.-]+$/;
const round = (m) => (m < 10 ? Math.round(m * 10) / 10 : Math.round(m));
const short = (name) => { const s = String(name ?? '').replace(/\s+/g, ' ').trim(); return s.length > 32 ? `${s.slice(0, 31)}…` : s; };
const metres = (text) => { const m = /([\d.]+)\s*m\b/.exec(String(text ?? '')); return m ? Number(m[1]) : null; };
/** `[x, z]` inside the outline `[[x, z]...]` (the same frame). */
function inside(outline, [x, z]) {
  let into = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, zi] = outline[i], [xj, zj] = outline[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) into = !into;
  }
  return into;
}
/** A word as the shell reads it whole: as it is, or in double quotes. */
const word = (w) => (/^[\w@%+=:,./~-]+$/.test(w) ? w : JSON.stringify(w));

/**
 * The first walk: `[{act, why, rule}]`, at most FIRST_MOST, each `act` a whole command line. `ask(req, ms)` sends one
 * read to the Soul's client and resolves to its answer within `ms` (souls.mjs's `call`); a read that fails counts as an
 * empty one, and once `within` and FIRST_READS_MS have passed no more is asked.
 * `soul`, the Soul's name or id, is named on each line (`--soul`) when the home holds several Souls (`several`).
 */
export async function firstWalk({ ask, soul = null, several = false, prefix = commandPrefix(), within = FIRST_SYNC_MS,
  wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), clock = Date.now }) {
  const end = clock() + within + FIRST_READS_MS;
  const read = (req) => (end - clock() <= 0 ? Promise.resolve(null)
    : Promise.resolve().then(() => ask(req, end - clock())).then((a) => (a && a.ok !== false ? a : null), () => null));
  const line = (words) => `${prefix} ${words}${several && soul ? ` --soul ${word(String(soul))}` : ''}`;
  // The copy may still be syncing: looked at until it answers without a gap, at most `within`, then taken as it is.
  let look = null;
  for (const until = clock() + within; ;) {
    look = await read({ op: 'look', quiet: true }); // read here, not by the agent
    if ((look?.room && !look.gap) || clock() + 500 > until) break;
    await wait(500);
  }
  const map = (await read({ op: 'status', map: true }))?.map ?? null;
  const me = Array.isArray(map?.me?.at) ? map.me.at : null, self = map?.me?.id ?? null;
  // the copy's own check of an act: {can: yes|no|unknown, why}
  const can = async (act) => { const a = await read({ op: 'can', acts: [act] }); return { can: a?.can ?? 'unknown', why: a?.why ?? null }; };
  const picks = [], kinds = new Set(), names = new Set();

  // One place to see: of the named places the map holds, nearest first; never one whose outline holds the Soul.
  const standing = new Set([look?.place?.id, look?.place?.name, ...String(look?.place?.in ?? '').split(', ')].filter(Boolean));
  const places = (map?.places ?? []).filter((p) => ID.test(p.id ?? '') && !standing.has(p.id) && !standing.has(p.name)
    && !(me && Array.isArray(p.outline) && p.outline.length > 2 && inside(p.outline, me)))
    .map((p) => ({ ...p, m: me && Array.isArray(p.at) ? Math.hypot(p.at[0] - me[0], p.at[1] - me[1]) : null }))
    .filter((p) => p.m !== null && p.m <= FIRST_FAR_M).sort((a, b) => a.m - b.m);
  for (const p of places.slice(0, 4)) {
    if ((await can(p.id)).can === 'no') continue;
    picks.push({ act: line(`act ${p.id} --wait`), why: `see ${short(p.name)}, ${round(p.m)} m`, rule: FIRST_RULES.place });
    kinds.add(p.kind); names.add(p.name);
    break;
  }

  // Things to use: what offers a sit (find's own filter) and the things nearest in the room, nearest first, each read
  // by its kind's own entry (inspect's offers), never by its name.
  const things = new Map();
  const add = (id, m, name) => { if (ID.test(id ?? '') && id !== self && m !== null && m <= FIRST_FAR_M && !(things.get(id)?.m <= m)) things.set(id, { id, m, name }); };
  for (const f of (await read({ op: 'find', words: '', verb: 'sit', limit: 6 }))?.found ?? []) add(f.id, typeof f.metres === 'number' ? f.metres : metres(f.apart), f.name);
  for (const h of look?.here ?? []) {
    const m = /^(.*) \(([^,()\s]+), ([\d.]+) m(?: [NESW]{1,2})?\)$/.exec(String(h));
    if (m) add(m[2], Number(m[3]), m[1]);
  }
  // One other Soul near, or none: alone, nothing is chosen that waits for another to start (souls#7326).
  const other = (map?.souls ?? []).filter((s) => s.id !== self && ID.test(s.id ?? '') && typeof s.m === 'number' && s.m <= FIRST_SOUL_M).sort((a, b) => a.m - b.m)[0];
  const uses = [];
  for (const t of [...things.values()].sort((a, b) => a.m - b.m).slice(0, LOOKED_AT)) {
    const use = await useOf(t, { read, can, alone: !other });
    if (use) uses.push(use);
  }
  const takeUse = () => {
    const u = uses.find((x) => !kinds.has(x.kind) && !names.has(x.name));
    if (!u) return false;
    kinds.add(u.kind); names.add(u.name);
    picks.push({ act: line(`act ${u.act} --wait`), why: `${u.verb.replace(/_/g, ' ')}: ${short(u.name)}, ${round(u.m)} m`, rule: FIRST_RULES.thing });
    return true;
  };
  takeUse();

  // One Soul to greet, else one open activity to join; alone, another thing to use.
  // souls#7326: never one whose line says it waits on more Souls than are near
  const open = (look?.to_join ?? []).filter((l) => !/no other Soul is near/.test(String(l))).map((l) => /^(.*?) \(([^,()\s]+), ([\d.]+) m[^)]*\) has free places: .*`join (\S+)`$/.exec(String(l))).find((m) => m && Number(m[3]) <= FIRST_FAR_M);
  if (other) picks.push({ act: line(`act ${other.id} --wait`), why: `greet ${short(other.name)}, ${round(other.m)} m`, rule: FIRST_RULES.soul });
  else if (open) picks.push({ act: line(`join ${open[4]}`), why: `join ${short(open[1])}, ${round(Number(open[3]))} m`, rule: FIRST_RULES.activity });
  while (picks.length < FIRST_MOST && takeUse());

  // Nothing at all to use: one walk of FIRST_WALK_M onto ground the copy does not refuse.
  if (!picks.length && me) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to = `walk:${round(me[0] + dx * FIRST_WALK_M)},${round(me[1] + dz * FIRST_WALK_M)}`;
      if ((await can(to)).can === 'no') continue;
      picks.push({ act: line(`act ${to} --wait`), why: `the world is empty here: a ${FIRST_WALK_M} m walk`, rule: FIRST_RULES.walk });
      break;
    }
  }
  return picks.slice(0, FIRST_MOST);
}

/** The offer of thing `t` the first walk may send, `{act, verb, kind, name, m}`, or null: a sit first, else a use. */
async function useOf(t, { read, can, alone = false }) {
  const r = await read({ op: 'inspect', this: t.id });
  if (!r?.offers || BODY.test(String(r.kind ?? ''))) return null;
  // the bodies the copy holds on it (a seat's sitters are its parts)
  const on = (r.related?.parts?.rows ?? []).filter((x) => x.scale === 'soul' || BODY.test(String(x.kind ?? ''))).length;
  // souls#7326: alone, never a place the thing waits on another Soul for (`needs_others`: a chess table's white)
  const offers = r.offers.filter((o) => o.form && o.name !== 'walk' && o.who === 'anyone' && !String(o.act ?? '').startsWith('carrier:') && !(alone && o.needs_others?.length)
    && !Object.values(o.params ?? {}).some((p) => !p.optional && p.default === undefined))
    .sort((a, b) => (b.form === 'sit') - (a.form === 'sit'));
  for (const o of offers) {
    if (o.can === 'no' || o.can?.can === 'no') continue; // a body the seat does not take (#5848), when inspect says so
    const slot = Object.values(o.params ?? {}).find((p) => p.type === 'slot');
    if (slot && on >= (Array.isArray(slot.of) ? slot.of.length : 1)) continue;
    const c = await can(o.act);
    // Only when the copy says yes; or, for a place on it (judged free above), unknown because the copy cannot judge a
    // move's hold (`holds-not-in-copy`). Any other unknown (a rack's park needs a pushed bike) is left out.
    if (c.can !== 'yes' && !(slot && c.can === 'unknown' && c.why === 'holds-not-in-copy')) continue;
    return { act: o.act, verb: o.name, kind: r.kind ?? null, name: r.name ?? t.name ?? t.id, m: t.m };
  }
  return null;
}

/** The pairing answer's `next`: the acts, without their rules, within FIRST_NEXT_BYTES (the last dropped until so). */
export function firstNext(acts, most = FIRST_NEXT_BYTES) {
  const out = acts.map(({ act, why }) => ({ act, why }));
  while (out.length && Buffer.byteLength(JSON.stringify(out)) > most) out.pop();
  return out;
}

/** The mark that the first walk was given, `{at, acts}`, or null. `dir`: the Soul's folder. */
export function firstGiven(dir) {
  try { return JSON.parse(readFileSync(join(dir, FIRST_MARK), 'utf8')); } catch { return null; }
}
/** Marks the first walk given, with its acts. */
export function markFirst(dir, acts, at = Date.now()) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, FIRST_MARK), JSON.stringify({ at: new Date(at).toISOString(), acts: acts.map((a) => a.act) }) + '\n');
}

/** What the agent does with the list, in one line. */
export const FIRST_SAY = 'Send these one at a time, each to its end; after each, tell your user in one plain line what happened. Then read `help skill` and ask your user what they would like next. If your user said no walk, send none.';

/** souls#7324: what the agent does with `plan`, in one line. */
export const FIRST_PLAN_SAY = 'Send plan as it is, one call: the Soul does each act in turn, and its end closes your owner\'s message. Tell your owner what it will do, and end your turn; its end wakes you.';

/** `first --for` with no act to plan (nothing near, or only an activity to join): how the message is still served. */
export const firstNoPlanSay = (forId, any) => `${any ? 'Nothing here to plan: join what next lists, if it serves the ask, then' : 'Nothing near to do yet:'} answer with \`ack ${forId} "<reply>" --close done\`.`;

/**
 * souls#7324, souls#7327: the acts of a list as one `plan` for an owner's message (`--for <id>`): each `act` line a
 * step, in order; a line that is no act (`join`) stays in `next` only. → the plan's command line, or null.
 */
export function firstPlan(acts, forId, { prefix = commandPrefix(), soul = null, several = false } = {}) {
  // `<prefix> act <act> --wait [--soul <name>]` → `act <act>`: a plan's step waits for each act's end itself
  const step = (line) => (line.startsWith(`${prefix} act `) ? line.slice(prefix.length + 1).replace(/ --soul (?:"[^"]*"|\S+)$/, '').replace(/ --wait$/, '') : null);
  const steps = acts.map((a) => step(a.act)).filter(Boolean);
  if (!steps.length) return null;
  return `${prefix} plan ${steps.map((s) => `'${s}'`).join(' ')} --for ${word(String(forId))}${several && soul ? ` --soul ${word(String(soul))}` : ''}`;
}

/**
 * `first [--why] [--again] [--for <id>]`: the first walk once, its mark after; `--again` a new list whatever the mark
 * says; `--why` the rule behind each act; `--for`, an owner's ask with no one end (explore, settle in, something to
 * do): a new list, and its acts as one `plan` for that message. `dir`: the Soul's folder; the rest as `firstWalk`'s.
 */
export async function firstCommand({ dir, soul, name = null, several = false, why = false, again = false, forId = null, ask, prefix = commandPrefix(), ...opts }) {
  const given = firstGiven(dir);
  if (given && !again && !forId) {
    const asked = `${prefix} first --again${several ? ` --soul ${word(String(name ?? soul))}` : ''}`;
    return { ok: true, soul, done: true, doneAt: given.at ?? null, say: `The first walk is done${given.at ? ` (${String(given.at).slice(0, 10)})` : ''}: \`${asked}\` gives a new list.` };
  }
  const acts = await firstWalk({ ask, soul: name ?? soul, several, prefix, ...opts });
  if (acts.length) markFirst(dir, acts);
  const plan = forId ? firstPlan(acts, forId, { prefix, soul: name ?? soul, several }) : null;
  return { ok: true, soul, next: acts.map(({ act, why: w, rule }) => ({ act, why: w, ...(why ? { rule } : {}) })), ...(plan ? { plan } : {}),
    say: plan ? FIRST_PLAN_SAY : forId ? firstNoPlanSay(forId, acts.length > 0) : acts.length ? FIRST_SAY : 'The copy holds nothing yet to make a walk from: `look`, then `first` again.' };
}
