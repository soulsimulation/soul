// soulsimulation/soulsimulation#10256: the state the rules read follows a change of the copy. Whatever the change, it is the state built
// whole from every record; and it is followed, not quietly built whole, wherever that can be told.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { encode } from '../history/day.mjs';
import { stateOf } from './state.mjs';

const scope = Uint8Array.from(Buffer.from('cd'.repeat(16), 'hex')), idOf = (k) => `${'cd'.repeat(16)}-${k}`;
const KINDS = {
  'test:room': { links: { owner: {} } },
  'test:chair': { state: { worn: { n: 4, type: 'int', default: 0 } }, slots: { seat: { admits: 'body', posture: 'sit' } }, links: { sitter: { most: 1 }, owner: {} } },
  'test:bed': { slots: { left: { admits: 'body', posture: 'lie' }, right: { admits: 'body', posture: 'lie' } }, links: { sleeper: {} } },
  'test:door': { state: { open: { n: 5, type: 'enum', values: ['yes', 'no'], default: 'no' } }, links: { holds: {} } },
  'test:body': { state: { posture: { n: 28, type: 'enum', values: ['stand', 'sit', 'lie', 'kneel'], default: 'stand' } }, links: { holds: {}, owner: {} } },
};
const THINGS = ['test:room', 'test:chair', 'test:bed', 'test:door', 'test:body', 'test:unknown'], LINKS = ['test:sitter', 'test:sleeper', 'test:holds', 'souls:owns'];
/** The acting Soul: its body's record names it, and it has none of its own here. */
const ME = 99_999, BODY_OF = 'souls:body-of';
/** The same numbers in the same order for a seed. */
function dice(seed) {
  let s = seed >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { of: (n) => Math.floor(next() * n), one: (list) => list[Math.floor(next() * list.length)] };
}
const hashOf = (raw) => `1220${createHash('sha256').update(raw).digest('hex')}`;

/** A world of nodes whose copy names every record by its hash, a node's children by theirs, in chunks past 64 (souls#6675). */
function world() {
  const nodes = new Map([[1, { kind: 'test:room', parent: null, fields: new Map(), owned: [] }]]), held = new Map();
  let roots = null;
  const put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return Buffer.from(h, 'hex'); };
  const seal = () => {
    held.clear();
    const under = new Map();
    for (const [k, n] of nodes) if (n.parent !== null) (under.get(n.parent) ?? under.set(n.parent, []).get(n.parent)).push(k);
    const record = (k) => {
      const n = nodes.get(k);
      let list = (under.get(k) ?? []).sort((a, b) => a - b).map(record);
      while (list.length > 64) { const runs = []; for (let i = 0; i < list.length; i += 64) runs.push(put(new Map([[5, 'all'], [10, list.slice(i, i + 64)]]))); list = runs; }
      return put(new Map([[1, [scope, k]], [2, `${n.kind}@1220aa`], ...(n.parent === null ? [] : [[3, [scope, n.parent]]]), [6, n.fields],
        ...(n.owned.length ? [[9, n.owned.map((l, i) => [[scope, 100_000 + i], new Map([[1, l[0]], [2, l[1].map((e) => [scope, e])]])])]] : []), ...(list.length ? [[10, list]] : [])]));
    };
    roots = JSON.stringify({ all: record(1).toString('hex') });
  };
  seal();
  return { nodes, seal, held, copy: { roots: () => roots, record: (h) => held.get(h) ?? null } };
}
const inside = (nodes, k, over) => { for (let at = k; at !== null; at = nodes.get(at)?.parent ?? null) if (at === over) return true; return false; };

/** One random change; what it was. */
function change(w, d, next) {
  const { nodes } = w, ids = [...nodes.keys()], k = d.one(ids), n = nodes.get(k), what = d.one(['add', 'add', 'move', 'move', 'remove', 'field', 'posture', 'link', 'link', 'unlink', 'seat', 'rise', 'kind', ...(d.of(12) ? [] : ['mine'])]);
  const bodies = ids.filter((x) => nodes.get(x).kind === 'test:body' && ![...nodes.values()].some((y) => y.parent === x));
  if (what === 'add') nodes.set(next(), { kind: d.one(THINGS), parent: k, fields: new Map(), owned: [] });
  else if (what === 'move' && k !== 1) { const to = d.one(ids); if (!inside(nodes, to, k)) n.parent = to; }
  else if (what === 'remove' && k !== 1 && ids.length > 60) w.drop = ids.filter((x) => inside(nodes, x, k));
  else if (what === 'field') n.fields.set(4, d.of(5));
  else if (what === 'posture') { if (d.of(2)) n.fields.set(28, `souls:${d.one(['stand', 'kneel'])}`); else n.fields.delete(28); }
  else if (what === 'link') n.owned.push([d.one(LINKS), d.of(5) ? [k, d.of(4) ? d.one(ids) : ME] : [d.one(ids), d.one(ids)]]);
  else if (what === 'unlink') n.owned.splice(d.of(n.owned.length + 1), 1);
  else if (what === 'seat' && bodies.length) { const seats = ids.filter((x) => ['test:chair', 'test:bed'].includes(nodes.get(x).kind)); if (seats.length) nodes.get(d.one(bodies)).parent = d.one(seats); }
  else if (what === 'rise' && bodies.length) { const b = nodes.get(d.one(bodies)); b.parent = 1; b.fields.set(28, 'souls:stand'); }
  else if (what === 'kind' && k !== 1) n.kind = d.one(THINGS);
  else if (what === 'mine' && bodies.length) { for (const x of nodes.values()) x.owned = x.owned.filter(([ty]) => ty !== BODY_OF); const b = d.one(bodies); nodes.get(b).owned.push([BODY_OF, [b, ME]]); }
  for (const x of w.drop ?? []) nodes.delete(x);
  w.drop = null;
  return what;
}

test('thousands of random changes: the state followed is the one built whole, and the one before is left as it was', () => {
  let whole = 0, all = 0;
  for (const seed of [1, 2, 3, 4]) {
    const w = world(), d = dice(seed), memo = {};
    let k = 1;
    const next = () => ++k;
    while (w.nodes.size < 150) { w.nodes.set(next(), { kind: d.one(THINGS), parent: d.of(3) ? 1 : d.one([...w.nodes.keys()]), fields: new Map(), owned: [] }); }
    Object.assign(w.nodes.get(2), { kind: 'test:body', owned: [[BODY_OF, [2, ME]]] });
    w.seal();
    const me = idOf(ME);
    let was = stateOf(w.copy, KINDS, me, memo), said = JSON.stringify(was);
    for (let n = 0; n < 600; n++) {
      const did = [change(w, d, next)];
      while (!d.of(4)) did.push(change(w, d, next)); // now and then more than one between two looks
      w.seal();
      const now = stateOf(w.copy, KINDS, me, memo);
      assert.deepEqual(now, stateOf(w.copy, KINDS, me), `seed ${seed}, change ${n}: ${did.join(', ')}`);
      assert.equal(JSON.stringify(was), said, `seed ${seed}, change ${n}: the state before is as it was`);
      all++; if (memo.last === 'whole') whole++;
      was = now; said = JSON.stringify(now);
    }
  }
  if (process.env.SAID) console.log(whole, all);
  assert.ok(whole <= all * 0.1, `${whole} of ${all} built whole`);
});

test('a record not here yet, other kinds, or a new copy: the whole is built, and followed again after it', () => {
  const w = world(), memo = {}, me = idOf(ME), look = (copy = w.copy, kinds = KINDS) => { const s = stateOf(copy, kinds, me, memo); assert.deepEqual(s, stateOf(copy, kinds, me)); return memo.last; };
  for (let k = 2; k < 90; k++) w.nodes.set(k, { kind: THINGS[k % THINGS.length], parent: 1, fields: new Map(), owned: [] });
  w.seal();
  assert.equal(look(), 'whole', 'the first');
  w.nodes.get(7).fields.set(4, 1); w.seal();
  assert.equal(look(), 'followed');
  w.nodes.get(8).fields.set(4, 1); w.seal();
  const lately = [...w.held.keys()].find((h) => Buffer.from(w.held.get(h)).equals(Buffer.from(encode(new Map([[1, [scope, 8]], [2, `${w.nodes.get(8).kind}@1220aa`], [3, [scope, 1]], [6, w.nodes.get(8).fields]])))));
  const lacking = { roots: w.copy.roots, record: (h) => (h === lately ? null : w.copy.record(h)) };
  assert.ok(lately);
  assert.equal(look(lacking), 'whole', 'a record is missing');
  assert.equal(look(), 'whole', 'it has come: what was known lacked it');
  w.nodes.get(9).fields.set(4, 1); w.seal();
  assert.equal(look(), 'followed');
  assert.equal(look(w.copy, { ...KINDS }), 'whole', 'other kinds');
});
