// soulsimulation/soulsimulation#11591: a house on ground that falls under it, by its own record and the ground's heights, with no world.
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { nearLevel, noWayIn, standsWell, waysIn, withNoWayIn } from './way-in.mjs';

const dir = new URL('../../kit/share/content/kinds/', import.meta.url);
const all = Object.fromEntries(readdirSync(dir).flatMap((d) => readdirSync(new URL(`${d}/`, dir)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(`${d}/${f}`, dir), 'utf8')))).map((e) => [e.kind, e]));
const G = 'g-1', entryOf = (k) => all[String(k).split('@')[0]];
/** The ground's height at x, z (µm): `fall` for each metre towards +z, where a house's front door is. */
const slope = (fall) => (x, z) => -z * fall;
const put = (kind, lift, more = {}) => { const at = [20e6, 0, 30e6]; at[1] = lift(at[0], at[2]); return noWayIn([{ op: 'place', name: 1, kind, in: G, at, ...more }], { ground: G, lift, entryOf, rowOf: () => undefined }); };

test('soulsimulation/soulsimulation#11591: on a slope of 5 % the houses named are those the world lets nobody into, and on level ground none', () => {
  const houses = Object.keys(all).filter((k) => waysIn(all[k]).length), shut = houses.filter((k) => put(k, slope(0.05)).length).map((k) => k.slice(5)).sort();
  assert.deepEqual(houses.filter((k) => put(k, slope(0)).length), []);
  // the engine's own nightly test (`library_use.rs`, NEEDS_LEVEL_GROUND) walks a Soul into each on that slope, its door downhill
  assert.deepEqual(shut, ['bar', 'barn', 'cabin', 'cafe', 'chapel', 'church', 'corner_shop', 'cottage', 'hall', 'house', 'lighthouse', 'mobile_home', 'roundhouse', 'shop', 'townhouse']);
  assert.deepEqual(houses.map((k) => k.slice(5)).filter((k) => !shut.includes(k)).sort(), ['greenhouse', 'pavilion', 'shed', 'tower']);
});

test('soulsimulation/soulsimulation#11591: it is judged as the house is turned, only where it stands on the ground, and for houses alone', () => {
  const lift = slope(0.05);
  assert.equal(put('eden:cottage@1', lift)[0].off_mm, 245);
  assert.deepEqual(put('eden:cottage@1', lift, { yaw: 90_000 }), [], 'its door along the slope');
  assert.deepEqual(put('eden:cottage@1', lift, { at: [0, 3e6, 0] }), [], 'on a terrace, which is not read');
  assert.deepEqual(put('eden:cottage@1', lift, { in: 'r-9' }), [], 'in a thing');
  assert.deepEqual(put('eden:bench@1', slope(0.5)), []);
  assert.deepEqual(put('eden:cottage@1', (x, z) => (z > 31e6 ? null : 0)), [], 'a door off the ground is for the world to say');
  const row = { op: 'place', name: 1, kind: 'eden:cottage@1', in: G, at: [0, 0, 0] }, about = { ground: G, lift, entryOf, rowOf: () => undefined };
  assert.equal(noWayIn([row], about).length, 1);
  assert.deepEqual(noWayIn([{ op: 'set', node: G, field: 25, value: [] }, row], about), [], 'the ground is shaped in the same edit: the heights read are the old ones');
  const moved = noWayIn([{ op: 'move', node: 'h-1', at: [0, 0, 0], orientation: [2 ** 30, 0, 0, 0] }], { ground: G, lift, entryOf, rowOf: () => ({ parent: G, kind: 'eden:cottage@1' }) });
  assert.deepEqual([moved.length, moved[0].id], [1, 'h-1']);
});

test('soulsimulation/soulsimulation#11591: the answer says it with the nearest level place and the command that moves the house there', async () => {
  // the slope ends at z 40: level ground beyond it
  const lift = (x, z) => -Math.min(z, 40e6) * 0.05, [h] = put('eden:cottage@1', lift);
  const nodes = [{ id: G, kind: 'eden:ground@1', parent: null, pos: [0, 0, 0], rot: [2 ** 30, 0, 0, 0] }];
  const ask = async (r) => (r.heights ? { ok: true, heights: r.heights.map(([x, z]) => lift(x * 1000, z * 1000) / 1000) } : { ok: true, nodes });
  const { name: _, ...stood } = h, near = (x) => nearLevel(x, entryOf(x.kind), ask), to = await near(stood);
  assert.ok(to && to.at[1] >= 38 && to.distance <= 12, JSON.stringify(to));
  const said = (await withNoWayIn({ ok: true, no_way_in: [{ ...stood, id: 'h-7' }] }, undefined, async () => to)).no_way_in[0];
  assert.match(said.say, /^nobody can walk into this cottage: the ground is not level under it, and at its door the floor is 0\.25 m off the ground, where a step is 0\.22 m at most; the nearest free place where one can is /);
  assert.match(said.fix, new RegExp(`god move h-7 --at ${to.at.join(',')}$`));
  assert.deepEqual(Object.keys(said), ['id', 'kind', 'say', 'fix']);
  // near a cliff: no place whose corner hangs far over the ground, though a door is level there
  assert.equal(standsWell(entryOf('eden:shed'), [2500, 2500, 2500, 2500, 2500, 2500]), true);
  assert.equal(standsWell(entryOf('eden:shed'), [2500, 2500, 0, 2500, 2500, 2500]), false);
  assert.equal(standsWell(entryOf('eden:shed'), [2500, 2500, 2050, 2500, 2500, 2500]), true);
  const check = (await withNoWayIn({ ok: true, no_way_in: [stood] }, undefined, near)).no_way_in[0];
  assert.deepEqual([check.fix, check.at], [undefined, [20, 30]], 'which one, by where it would stand'); assert.match(check.say, / m away$/);
  assert.match((await withNoWayIn({ no_way_in: [stood] }, undefined, async () => null)).no_way_in[0].say, /no free place near it is level enough$/);
  assert.match((await withNoWayIn({ no_way_in: [stood] }, undefined, null)).no_way_in[0].say, /at most$/);
  // looked and found none, or could not look: two things
  const off = (z) => Math.abs(z) * 1e3, steep = async (r) => (r.heights ? { ok: true, heights: r.heights.map(([, z]) => off(z)) } : { ok: true, nodes });
  assert.equal(await nearLevel(stood, entryOf(stood.kind), steep), null);
  for (const no of [async () => undefined, async () => ({ ok: false, code: 'daemon.gone' }), async (r) => (r.heights ? { ok: false } : { ok: true, nodes })]) assert.equal(await nearLevel(stood, entryOf(stood.kind), no), undefined);
  assert.equal(await nearLevel({ ...stood, id: 'h-404' }, entryOf(stood.kind), ask), undefined, 'not in the copy yet');
  for (const cannot of [async () => undefined, async () => { throw new Error('gone'); }]) assert.match((await withNoWayIn({ no_way_in: [stood] }, undefined, cannot)).no_way_in[0].say, /at most$/);
  assert.match((await withNoWayIn({ no_way_in: [{ ...stood, off_mm: 221 }] }, undefined, null)).no_way_in[0].say, /is 0\.23 m off the ground, where a step is 0\.22 m at most$/);
  assert.deepEqual(await withNoWayIn({ ok: true }, undefined, near), { ok: true });
});
