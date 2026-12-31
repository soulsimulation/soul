// soulsimulation/soulsimulation#7848: a release-added pin has an empty souls:kind marker, not authored entry bytes.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { encode } from '../history/day.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { kindsHeld, stateOf } from './state.mjs';
import { bind, inspect } from '../daemon/ops-inspect.mjs';
import { joinPlan } from '../together/join.mjs';

const scope = Buffer.from('ab'.repeat(16), 'hex'), id = (n) => `${scope.toString('hex')}-${n}`;
const pin = (kind, n) => `${kind}@1220${n.repeat(64)}`;
const party = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/celebration/party.json', import.meta.url)));
const head = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/workshop_setup/indexing_head.json', import.meta.url)));

function fixture(definitions, placed, entries) {
  const dir = mkdtempSync(join(tmpdir(), 'release-kind-'));
  for (const [n, e] of entries.entries()) writeFileSync(join(dir, `${n}.json`), JSON.stringify(e));
  const records = new Map(), children = [];
  const put = (n, kind, fields, parent = 1, slot = undefined) => {
    const h = n.toString(16).padStart(2, '0');
    records.set(h, encode(new Map([[1, [scope, n]], [2, kind], [3, [scope, parent]], [6, new Map(fields)], ...(slot === undefined ? [] : [[4, slot]])])));
    children.push(Buffer.from(h, 'hex'));
  };
  definitions.forEach(([full, entry], i) => put(10 + i, 'souls:kind', [[1, full], [2, Buffer.from(entry === null ? '' : JSON.stringify(entry))]]));
  placed.forEach(([full, fields = [], slot], i) => put(30 + i, full, fields, 1, slot));
  put(2, 'souls:body', []);
  records.set('root', encode(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, children]])));
  const copy = { roots: () => JSON.stringify({ x: 'root' }), record: (h) => records.get(h) };
  return { dir, copy, close: () => rmSync(dir, { recursive: true, force: true }) };
}

async function seen(f, pins, n = 30) {
  const kinds = kindsHeld(f.dir, f.copy, undefined, pins);
  bind({ copy: f.copy, heldKinds: () => kinds, heldState: () => stateOf(f.copy, kinds, id(2)),
    readAge: async () => ({}), closing: (v) => v, mineIn: () => [id(2)], namedRows: (r) => r, ME: id(2) });
  return { kinds, answer: await inspect({ this: id(n) }) };
}

for (const e of [party, head]) test(`an empty release marker exposes the published ${e.kind} actions`, async () => {
  const full = pin(e.kind, 'a'), f = fixture([[full, null]], [[full]], [e]);
  try {
    const { answer } = await seen(f, { [full]: e });
    assert.equal(answer.note, undefined, 'the exact served pin has an entry');
    assert.ok(answer.offers.some((o) => o.name !== 'walk'), 'inspect publishes the entry actions');
    assert.equal(answer.card, e.text[e.card.text]);
    if (e === head) assert.ok(answer.offers.some((o) => o.name === 'withdraw_pin'));
  } finally { f.close(); }
});

test('party join plans the advertised host role from the resolved marker', async () => {
  const full = pin(party.kind, 'a'), f = fixture([[full, null]], [[full]], [party]);
  try {
    const { kinds, answer } = await seen(f, { [full]: party }), rows = rowsOf(f.copy);
    assert.ok(answer.offers.some((o) => o.name === 'host_the_party'));
    const plan = joinPlan(rows, { activity: id(30), place: 'host' }, { mine: [id(2)], me: id(2),
      at: () => ({ pos: [0, 0, 0], rot: [1, 0, 0, 0] }), entryOf: (r) => kinds[r?.entry ?? r?.kind] });
    assert.equal(plan.form, 'host_the_party');
    assert.equal(plan.role, 'host');
  } finally { f.close(); }
});

test('missing and mismatched bindings never substitute the latest entry', async () => {
  const old = pin(party.kind, 'a'), latest = pin(party.kind, 'b'), f = fixture([[old, null]], [[old]], [party]);
  try {
    for (const pins of [{}, { [latest]: party }, { [old]: {} }, { [old]: { ...party, kind: 'other:party' } }]) {
      const { answer } = await seen(f, pins);
      assert.match(answer.note, /entry is not on this machine/);
      assert.deepEqual(answer.offers.map((o) => o.name), ['walk']);
    }
    const adopted = { [old]: { ...party, forms: { new_only: { who: 'anyone', needs: [], steps: [], effects: [] } } } };
    const offered = (await seen(f, adopted)).answer.offers;
    assert.ok(offered.some((o) => o.name === 'new_only'), 'explicit binding serves changed rules at the historical pin');
    assert.ok(!offered.some((o) => o.name === 'host_the_party'));
  } finally { f.close(); }
});

test('authored revisions retain their own forms, including beside a release marker of the same name', async () => {
  const authored = (name, n) => ({ format: 'souls-entry/1', kind: 'garden:bell', owner: 'thing',
    state: { count: { n, type: 'int' } }, forms: { [name]: { who: 'anyone', needs: [], steps: [], effects: [] } } });
  const a = pin('garden:bell', 'a'), b = pin('garden:bell', 'b'), c = pin('garden:bell', 'c');
  const f = fixture([[a, authored('ring_old', 28)], [b, authored('ring_new', 29)], [c, null]],
    [[a, [[28, 3], [29, 9]]], [b, [[28, 3], [29, 9]]], [c]], [authored('ring_latest', 30)]);
  try {
    for (const [n, form, count] of [[30, 'ring_old', 3], [31, 'ring_new', 9]]) {
      const { answer, kinds } = await seen(f, { [c]: {} }, n);
      assert.ok(answer.offers.some((o) => o.name === form));
      assert.ok(!answer.offers.some((o) => o.name === 'ring_latest'));
      assert.equal(stateOf(f.copy, kinds, id(2)).nodes[id(n)].fields.count, count);
    }
    assert.match((await seen(f, {}, 32)).answer.note, /entry is not on this machine/);
  } finally { f.close(); }
});

test('ordinary file replacement cannot change an exact embedded binding', async () => {
  const full = pin(party.kind, 'a'), f = fixture([[full, null]], [[full], [party.kind]], [party]);
  const bindings = { [full]: party };
  try {
    writeFileSync(join(f.dir, '0.json'), JSON.stringify({ ...party, forms: { wrong_only: { who: 'anyone', needs: [], steps: [], effects: [] } } }));
    const offers = (await seen(f, bindings)).answer.offers;
    assert.ok(offers.some((o) => o.name === 'host_the_party'));
    assert.ok(!offers.some((o) => o.name === 'wrong_only'));
    assert.match((await seen(f, {})).answer.note, /entry is not on this machine/);
    assert.equal((await seen(f, {}, 31)).answer.note, undefined, 'ordinary discovery remains available without metadata');
  } finally { f.close(); }
});

test('soulsimulation/soulsimulation#12172: `inspect` says who moves a loose beam, and nothing of the kind of one seated in its bay', async () => {
  const beam = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/construction/rack_beam.json', import.meta.url))), full = pin(beam.kind, 'b'), f = fixture([[full, beam]], [[full], [full, [], 3]], [beam]);
  try {
    assert.equal((await seen(f, {})).answer.moved_by, `one carries it: \`act pick_up ${id(30)}\`; or two carry it together: \`help carry\``);
    assert.equal((await seen(f, {}, 31)).answer.moved_by, undefined);
  } finally { f.close(); }
});
