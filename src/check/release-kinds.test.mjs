// soulsimulation/souls#7848: a release-added pin has an empty souls:kind marker, not authored entry bytes.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { encode } from '../history/day.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { kindsHeld, servedPins, stateOf } from './state.mjs';
import { bind, inspect } from '../daemon/ops-inspect.mjs';
import { joinPlan } from '../together/join.mjs';
import { worldPins } from '../creator/taken.mjs';
import * as wire from '../../kit/lib/replica.js';

wire.initSync({ module: readFileSync(new URL('../../kit/lib/replica_bg.wasm', import.meta.url)) });

const scope = Buffer.from('ab'.repeat(16), 'hex'), id = (n) => `${scope.toString('hex')}-${n}`;
const pin = (kind, n) => `${kind}@1220${n.repeat(64)}`;
const party = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/celebration/party.json', import.meta.url)));
const head = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/workshop_setup/indexing_head.json', import.meta.url)));

function fixture(definitions, placed, entries) {
  const dir = mkdtempSync(join(tmpdir(), 'release-kind-'));
  for (const [n, e] of entries.entries()) writeFileSync(join(dir, `${n}.json`), JSON.stringify(e));
  const records = new Map(), children = [];
  const put = (n, kind, fields, parent = 1) => {
    const h = n.toString(16).padStart(2, '0');
    records.set(h, encode(new Map([[1, [scope, n]], [2, kind], [3, [scope, parent]], [6, new Map(fields)]])));
    children.push(Buffer.from(h, 'hex'));
  };
  definitions.forEach(([full, entry], i) => put(10 + i, 'souls:kind', [[1, full], [2, Buffer.from(entry === null ? '' : JSON.stringify(entry))]]));
  placed.forEach(([full, fields = []], i) => put(30 + i, full, fields));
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
    const { answer } = await seen(f, { [full]: {} });
    assert.equal(answer.note, undefined, 'the exact served pin has an entry');
    assert.ok(answer.offers.some((o) => o.name !== 'walk'), 'inspect publishes the entry actions');
    assert.equal(answer.card, e.text[e.card.text]);
    if (e === head) assert.ok(answer.offers.some((o) => o.name === 'withdraw_pin'));
  } finally { f.close(); }
});

test('party join plans the advertised host role from the resolved marker', async () => {
  const full = pin(party.kind, 'a'), f = fixture([[full, null]], [[full]], [party]);
  try {
    const { kinds, answer } = await seen(f, { [full]: {} }), rows = rowsOf(f.copy);
    assert.ok(answer.offers.some((o) => o.name === 'host_the_party'));
    const plan = joinPlan(rows, { activity: id(30), place: 'host' }, { mine: [id(2)], me: id(2),
      at: () => ({ pos: [0, 0, 0], rot: [1, 0, 0, 0] }), entryOf: (r) => kinds[r?.entry ?? r?.kind] });
    assert.equal(plan.form, 'host_the_party');
    assert.equal(plan.role, 'host');
  } finally { f.close(); }
});

test('missing, mismatched and ambiguous served pins never substitute the latest entry', async () => {
  const old = pin(party.kind, 'a'), latest = pin(party.kind, 'b'), f = fixture([[old, null]], [[old]], [party]);
  try {
    for (const pins of [{}, { [latest]: {} }, { [old]: {}, [latest]: {} }]) {
      const { answer } = await seen(f, pins);
      assert.match(answer.note, /entry is not on this machine/);
      assert.deepEqual(answer.offers.map((o) => o.name), ['walk']);
    }
    const adopted = worldPins({ [old]: {}, [latest]: {} }, `# souls-kind-taken ${old} ${latest}\n`);
    assert.equal((await seen(f, adopted)).answer.note, undefined, 'an explicit world adoption authorizes its historical pin');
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

test('the real library reads served pins and explicit adoption; missing or malformed maps leave ordinary entries usable', async () => {
  const text = '{1:"eden:party",2:"thing"}\n', built = Object.keys(JSON.parse(wire.editKinds(text)))[0];
  const old = pin(party.kind, 'c'), f = fixture([[old, null]], [[old], [built]], [party]);
  const file = join(f.dir, 'eden.kinds');
  try {
    assert.deepEqual(servedPins(f.dir, 'eden', wire.editKinds), {});
    const ordinary = await seen(f, {}, 31);
    assert.equal(ordinary.answer.note, undefined, 'an ordinary library node needs no marker alias');
    writeFileSync(file, text);
    assert.deepEqual(Object.keys(servedPins(f.dir, 'eden', wire.editKinds)), [built]);
    assert.match((await seen(f, servedPins(f.dir, 'eden', wire.editKinds))).answer.note, /entry is not on this machine/);
    writeFileSync(file, text + `# souls-kind-taken ${old} ${built}\n`);
    const pins = servedPins(f.dir, 'eden', wire.editKinds);
    assert.deepEqual(Object.keys(pins), [old], 'the historical world pin alone is served');
    assert.equal((await seen(f, pins)).answer.note, undefined);
    writeFileSync(file, 'not a kinds file');
    assert.deepEqual(servedPins(f.dir, 'eden', wire.editKinds), {});
    assert.match((await seen(f, servedPins(f.dir, 'eden', wire.editKinds))).answer.note, /entry is not on this machine/);
    assert.equal((await seen(f, {}, 31)).answer.note, undefined);
  } finally { f.close(); }
});
