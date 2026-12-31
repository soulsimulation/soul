// An edit that waits (soulsimulation/soulsimulation#6470): `place`, `move`, `remove` or `batch` with `--when-clear` is held by
// the creator's client while a Soul stands in the edit's box, and sent through the ordinary edit path once the copy
// shows the Souls in the way have left it. Nothing about the world's rule changes: the world's BUILDSAFE check still
// judges the edit when it is sent, and its answer (or refusal) is the held edit's answer. A held edit lives in the
// client's process only: when that stops, it is dropped, and the next `status` says so.
//
// The box is the edit's spots and footprints on the copy (world µm, x and z): each placed thing at its spot, a moved
// thing where it is and where it goes, a removed or changed thing where it is, each as wide as its kind's bounds (or a
// metre without them), and a body's width more. A Soul is in the way when its body stands in a box, or is in a thing
// the edit touches (a seat it sits on, a bed it lies in).
//
// `land`, `expand`, `furnish`, `select` and `define` wait too (soulsimulation/soulsimulation#11633), but have no box: what
// they change is worked out from the world as it is when they are sent. Such an edit is sent, and held only when it is
// refused because of a Soul; the refusal names it, and it is worked out and sent again each time that Soul has moved.

import { placeOf } from '../daemon/reads.mjs';
import { nameSaid } from '../soul/clean.mjs';

/** Minutes an edit is held by default, and at most. */
export const WITHIN_MIN = 10, WITHIN_MOST = 60;
/** A body's half-width and a margin, and a thing's half-width with no bounds known, mm. */
export const PAD_MM = 500, HALF_MM = 500;
/**
 * The world's refusals that mean a Soul is still in the way (BUILDSAFE), or moved since the copy the edit was judged on
 * (`edit.body-stale`: the world's walk of a body that is still moving, which a copy a moment behind shows clear already;
 * soulsimulation/soulsimulation#6894): a held edit refused so stays held, sent again once a Soul has moved.
 */
export const IN_THE_WAY = new Set(['edit.would-bury', 'edit.in-use', 'edit.would-cut-off', 'edit.terrain-under-soul', 'edit.body-stale']);
/** What the world calls a Soul that its own record still has where the ground changes, though it has walked on: a thing that the edit
 *  must move with the ground. It is one in the way as well, when the refusal names a Soul (soulsimulation/soulsimulation#11633). */
const WALKED_ON = 'edit.terrain-unsettled';
/** The refusals of a Soul that was still walking: nothing has to be seen to move before the next try. */
const WALKING = new Set(['edit.body-stale', WALKED_ON]);
/** Whether `a` is the world's refusal because of a Soul in the way, on a copy with `rows`. Not when it went as several edits
 *  (many-edits.mjs) and the first of them (`edits`) are made: sent again whole, it would move those twice. */
export const forASoul = (rows, a) => a?.ok === false && !a.edits && (IN_THE_WAY.has(a.code) || (a.code === WALKED_ON && namedIn(rows, a.detail).length > 0));
/** How many finished held edits `held --done` keeps; how often the held edits are looked at, ms. */
export const DONE_KEPT = 50, TICK_MS = 500;
/** How long between two tries of an edit that is worked out anew each time, ms: a Soul walks a while where a lake is to be. */
export const ANEW_MS = 2_000;
/** And how long one waits at most though nobody has moved since: the copy may have been ahead of the refusal, ms. Each
 *  time nobody has, twice as long: a lake is megabytes, and a Soul may sleep where it is to be. */
const STILL_MS = 15_000;
const ANEW = new Set(['land', 'expand', 'furnish', 'select']);
/** Whether an edit is worked out anew each time it is sent, so that only its refusal says whether a Soul is in the way. */
export const isAnew = (req) => (req.world ? ANEW.has(req.world.verb) && !req.world.remove : Array.isArray(req.ops) && req.ops.length > 0 && req.ops.every((o) => o?.op === 'define'));

/** `--within <minutes>`: whole minutes, 1 to 60; undefined gives the default. */
export function withinOf(v) {
  if (v === undefined) return WITHIN_MIN;
  const n = Number(v);
  return /^\d+$/.test(String(v)) && n >= 1 && n <= WITHIN_MOST ? n : null;
}

/** A kind's half-width in mm on the ground, turned any way: half its bounds' diagonal; HALF_MM without bounds. */
function halfOf(entries, kind) {
  const b = entries?.[String(kind ?? '').split('@')[0]]?.geometry?.bounds_mm;
  return Array.isArray(b) && b.length === 3 ? Math.hypot(Number(b[0]), Number(b[2])) / 2 : HALF_MM;
}

/** Where a point `um` in node `parent`'s frame is in the zone's frame (µm), or null when the copy lacks the parent. */
function inZone(rows, parent, um) {
  if (!rows.get(parent)) return null;
  const probe = { id: '\0probe', parent, pos: um };
  return placeOf({ get: (k) => (k === probe.id ? probe : rows.get(k)) }, probe.id, new Map())?.pos ?? null;
}

/** An op's spot in its parent, µm: `atUm`, or `at` in mm. */
const umOf = (o) => (Array.isArray(o.atUm) ? o.atUm.map(Number) : Array.isArray(o.at) ? o.at.map((v) => Number(v) * 1000) : null);

/**
 * The edit's box on the copy: `{ boxes: [[x0, z0, x1, z1] µm, ...], touched: [ids], used: [ids] }`, from its
 * operations (as the client sends them: `at` in mm, kinds by name) and the kinds' entries by plain name. `touched`: the
 * things moved or removed, with all in them; `used`: the things set or filled, whose seats and beds a Soul may be in.
 */
export function boxesOf(rows, ops, entries = {}) {
  const boxes = [], touched = new Set(), used = new Set(), named = new Map();
  const add = (p, halfMm) => { if (p) { const h = (halfMm + PAD_MM) * 1000; boxes.push([p[0] - h, p[2] - h, p[0] + h, p[2] + h]); } };
  const at = (id) => placeOf(rows, String(id))?.pos ?? null;
  const rowHalf = (id) => { const r = rows.get(String(id)); return r ? halfOf(entries, r.entry ?? r.kind) : HALF_MM; };
  for (const o of Array.isArray(ops) ? ops : []) {
    if (!o || typeof o !== 'object') continue;
    if (o.op === 'place') {
      const um = umOf(o), parent = o.in, from = typeof parent === 'number' ? named.get(parent) : null;
      let p = null;
      if (from) p = um ? from.map((v, k) => v + um[k]) : from;
      else if (parent !== undefined) p = um ? inZone(rows, String(parent), um) : at(parent);
      // into a slot: the seat, bed or bay it goes in is used
      if (o.slot !== undefined && parent !== undefined && typeof parent !== 'number') used.add(String(parent));
      if (p && Number.isInteger(o.name)) named.set(o.name, p);
      add(p, halfOf(entries, o.kind));
    } else if (o.node !== undefined && typeof o.node !== 'number') {
      const id = String(o.node), half = rowHalf(id);
      (o.op === 'move' || o.op === 'remove' ? touched : used).add(id);
      add(at(id), half);
      if (o.op === 'move') {
        const um = umOf(o), parent = o.in ?? rows.get(id)?.parent;
        add(um && parent !== undefined ? inZone(rows, String(parent), um) : o.in !== undefined ? at(o.in) : null, half);
      }
    }
  }
  return { boxes, touched: [...touched], used: [...used] };
}

/** Whether row `id` is a Soul's body. */
const isBody = (r) => Boolean(r?.soul) || r?.scale === 'soul';

/** The Souls in the way of a box (`boxesOf`): `[{ soul, name, body, at: [x, z] metres }]`: each whose body stands in a
 *  box, is in a thing moved or removed, or sits or lies in a thing set or filled. */
export function inTheWay(rows, { boxes, touched = [], used = [] }) {
  const out = [], memo = new Map(), touch = new Set(touched), use = new Set(used);
  const under = (r) => { for (let p = r.parent; p; p = rows.get(p)?.parent) if (touch.has(p)) return true; return false; };
  for (const r of rows.values()) {
    if (!isBody(r)) continue;
    const p = placeOf(rows, r.id, memo)?.pos;
    const inBox = p && boxes.some(([x0, z0, x1, z1]) => p[0] >= x0 && p[0] <= x1 && p[2] >= z0 && p[2] <= z1);
    if (!inBox && !use.has(r.parent) && !under(r)) continue;
    out.push({ soul: r.soul ?? r.id, name: r.name, body: r.id, ...(p ? { at: [p[0], p[2]].map((v) => Math.round(v / 10_000) / 100) } : {}) });
  }
  return out;
}

/** The Souls a refusal names, by their bodies' ids or their own, as `inTheWay` gives them. */
export function namedIn(rows, text) {
  const ids = new Set(String(text ?? '').match(/[0-9a-f]{32}-\d+/g)), memo = new Map(), out = [];
  for (const r of ids.size ? rows.values() : []) {
    if (!isBody(r) || !(ids.has(r.id) || ids.has(String(r.soul ?? '').replace(/^s_/, '')))) continue;
    const p = placeOf(rows, r.id, memo)?.pos;
    out.push({ soul: r.soul ?? r.id, name: r.name, body: r.id, ...(p ? { at: [p[0], p[2]].map((v) => Math.round(v / 10_000) / 100) } : {}) });
  }
  return out;
}

/** Where every Soul's body is (or those of `only`), to the decimetre: a held edit refused by the world is sent again only once this moves. */
export function bodiesNow(rows, only = null) {
  const memo = new Map(), out = [];
  for (const r of rows.values()) if (isBody(r) && (!only || only.has(r.id))) out.push(`${r.id}@${r.parent}:${(placeOf(rows, r.id, memo)?.pos ?? []).map((v) => Math.round(v / 100_000)).join(',')}`);
  return out.sort().join(' ');
}

/** The Souls in the way in words: each by name, with where it stands. */
export const whoSaid = (souls) => souls.map((s) => `${nameSaid(s.name, 'a Soul')}${s.at ? ` (at ${s.at.join(', ')})` : ''}`).join(', ') || 'the Soul in the way';

/** What a held edit does, in a few words: its world verb, or its operations. */
export function whatOf(req) {
  if (req.world?.verb) return `${req.world.verb}${ANEW.has(req.world.verb) && (req.world.land ?? req.world.ref) ? ` ${req.world.land ?? req.world.ref}` : ''}${req.world.refs ? ` ${req.world.refs.join(' ')}` : ''}${req.world.by !== undefined ? ` --by ${req.world.by}` : ''}`;
  const ops = Array.isArray(req.ops) ? req.ops : [];
  const one = (o) => (o.op === 'define' ? 'define a kind' : `${o.op} ${o.kind ?? o.node ?? ''}`.trim());
  return ops.length <= 3 ? ops.map(one).join(', ') : `${ops.slice(0, 2).map(one).join(', ')} and ${ops.length - 2} more`;
}

/**
 * The client's held edits. Its powers are given: `rows()` the copy's rows now, `version()` the copy's version,
 * `ready()` whether the client is signed in with a copy, `check(req)` the client's own check on the copy (as `check`
 * runs it), `send(req)` the ordinary edit path (its answer), `note(event)` a line for `wait` and `listen --follow`,
 * `keep({ held, done })` the record kept in the client's state, `now()` the clock (ms).
 */
export class Held {
  constructor({ rows, version, ready, check, send, note, keep, entries = () => ({}), now = Date.now, kept = null }) {
    Object.assign(this, { rows, version, ready, check, send, note, keep, entries, now });
    this.held = [];
    this.done = Array.isArray(kept?.done) ? kept.done.slice(-DONE_KEPT) : [];
    this.next = Math.max(0, Number(kept?.next) || 0);
    // Held when the client last stopped: dropped then, said once by the next `status`, listed by `held --done`.
    this.stopped = (Array.isArray(kept?.held) ? kept.held : []).map((h) => ({ ...h, outcome: 'dropped', why: 'the client stopped', at: new Date(this.now()).toISOString() }));
    if (this.stopped.length) { this.done.push(...this.stopped); this.done = this.done.slice(-DONE_KEPT); this.save(); }
    this.busy = false;
    this.timer = null;
  }

  /** The record the client keeps: what is held (summaries: a stop drops them) and what finished. */
  save() {
    this.keep({ next: this.next, held: this.held.map((h) => this.shown(h)), done: this.done });
  }

  /** One held edit as `held` lists it. */
  shown(h) {
    return { n: h.n, what: h.what, since: new Date(h.since).toISOString(), until: new Date(h.until).toISOString(), left_s: Math.max(0, Math.round((h.until - this.now()) / 1000)),
      waited_s: this.waited(h), in_the_way: h.souls, ...(h.last ? { last_refused: h.last } : {}) };
  }

  /** The Souls in the way of an edit's operations on the copy now, and its box. */
  inTheWay(ops) {
    const rows = this.rows(), box = boxesOf(rows, ops, this.entries());
    return { box, souls: inTheWay(rows, box) };
  }

  /** Holds `req` (the edit, without its `whenClear`) for `within` minutes: the answer `held` gives. */
  hold(req, box, souls, within, last = null) {
    const n = ++this.next, since = this.now();
    const h = { n, req, box, souls, what: whatOf(req), since, until: since + within * 60_000, sentAt: since, tried: this.triedAt(last, souls, box), looked: null, ...(last ? { last } : {}) };
    this.held.push(h);
    this.save();
    this.start();
    return h;
  }

  /** Where the Souls stand whose moving lets an edit be tried again: those the refusal of one without a box named, else all. */
  where(souls, box) { return bodiesNow(this.rows(), !box && souls.length ? new Set(souls.map((s) => s.body)) : null); }

  /** What an edit refused with `code` waits to see change; null: nothing, the Soul was still walking. */
  triedAt(code, souls, box) { return !code || (!box && WALKING.has(code)) ? null : this.where(souls, box); }

  /** How long an edit has been held, whole seconds. */
  waited(h) { return Math.max(0, Math.round((this.now() - h.since) / 1000)); }

  list() { return this.held.map((h) => this.shown(h)); }

  /** Drops held edit `n`; nothing of it is sent. */
  cancel(n) {
    const h = this.held.find((x) => x.n === n);
    if (!h) return { ok: false, code: 'held.unknown', detail: `no held edit ${n}: held lists them` };
    if (h.sending) return { ok: false, code: 'held.sending', detail: `held edit ${n} is being sent now: held --done gives its answer` };
    this.finish(h, { outcome: 'cancelled', sent: false });
    return { ok: true, cancelled: n, sent: false };
  }

  /** `status`'s line, once, about the held edits a stop dropped; and how many are held now. */
  status() {
    const out = this.held.length ? { held: this.held.length } : {};
    if (this.stopped.length) {
      out.held_dropped = { edits: this.stopped.map((h) => ({ n: h.n, what: h.what })), say: `${this.stopped.length} held edit${this.stopped.length === 1 ? ' was' : 's were'} dropped when the client stopped; nothing of ${this.stopped.length === 1 ? 'it' : 'them'} was sent. held --done lists ${this.stopped.length === 1 ? 'it' : 'them'}.` };
      this.stopped = [];
    }
    return out;
  }

  finish(h, how) {
    this.held = this.held.filter((x) => x !== h);
    const row = { n: h.n, what: h.what, since: new Date(h.since).toISOString(), at: new Date(this.now()).toISOString(), waited_s: this.waited(h), ...how };
    this.done.push(row);
    this.done = this.done.slice(-DONE_KEPT);
    this.save();
    if (!this.held.length) this.stop();
    return row;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => { this.tick().catch(() => {}); }, TICK_MS);
    this.timer.unref?.();
  }

  stop() { clearInterval(this.timer); this.timer = null; }

  /**
   * One look at the held edits: one past its time is dropped; one whose box the copy shows clear is checked on the
   * copy and sent, at most once for each place the Souls stand in. A world refusal that a Soul is in the way (the copy
   * can be a moment behind the world) keeps it held, to be sent again once a Soul moves; any other answer ends it.
   */
  async tick() {
    if (this.busy || !this.held.length) return;
    this.busy = true;
    try {
      for (const h of [...this.held]) {
        if (!this.held.includes(h)) continue;
        if (this.now() >= h.until) {
          const row = this.finish(h, { outcome: 'dropped', why: `${whoSaid(h.souls)} did not move within ${Math.round((h.until - h.since) / 60_000)} min`, sent: false, in_the_way: h.souls, ...(h.last ? { last_refused: h.last } : {}) });
          this.note({ kind: 'held', ...row, say: `held edit ${h.n} (${h.what}) dropped: ${row.why}; nothing was changed` });
          continue;
        }
        if (!this.ready()) continue;
        const version = this.version();
        if (version === h.looked) continue; // the copy has not changed since it was last looked at
        if (h.box) h.looked = version;
        if (h.box) h.souls = inTheWay(this.rows(), h.box);
        if (h.box && h.souls.length) continue;
        const where = this.where(h.souls, h.box);
        const since = this.now() - h.sentAt, still = h.tried === where, begun = this.now();
        if (still && (h.box || since < (h.still ?? STILL_MS))) continue;
        // since its last answer, and longer after a slow one: a large edit is not sent back to back while a Soul walks
        if (!h.box && since < Math.max(ANEW_MS, 2 * (h.took ?? 0))) continue;
        h.still = still ? 2 * (h.still ?? STILL_MS) : STILL_MS;
        h.tried = where;
        const v = h.box ? await this.check(h.req) : null; // one without a box is checked as it is sent
        if (v?.ok === false) {
          const row = this.finish(h, { outcome: 'refused', sent: false, answer: v });
          this.note({ kind: 'held', ...row, say: `held edit ${h.n} (${h.what}) was not sent: the check on the copy refused it (${v.code})` });
          continue;
        }
        h.sending = true;
        let a;
        // one that broke off may have been done: it is never sent again by itself
        try { a = await this.send(h.req); } catch (e) { a = { ok: false, code: 'edit.unanswered', sent: true, detail: String(e?.message ?? e).slice(0, 200) }; } finally { h.sending = false; h.sentAt = this.now(); h.took = h.sentAt - begun; }
        if (forASoul(this.rows(), a) && this.now() < h.until) {
          h.last = a.code;
          if (!h.box) { h.souls = namedIn(this.rows(), a.detail); h.tried = this.triedAt(a.code, h.souls, null); }
          this.save();
          continue;
        }
        const row = this.finish(h, { outcome: 'sent', sent: true, answer: a });
        this.note({ kind: 'held', ...row, say: a?.ok === false ? `held edit ${h.n} (${h.what}) was sent and ${a.edits ? `stopped half way: ${a.detail}` : a.code === 'edit.unanswered' ? 'not answered: `undo --list` shows whether it was done' : `refused: ${a.code}`}` : `held edit ${h.n} (${h.what}) was sent and done after ${row.waited_s} s${a?.note ? `; ${a.note}` : ''}` });
      }
    } finally { this.busy = false; }
  }
}
