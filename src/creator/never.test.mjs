import assert from 'node:assert/strict';
import { test } from 'node:test';
import { neverNote, neverOf, waitsNote } from './never.mjs';

const define = (record) => ({ op: 'define', entry: JSON.stringify(record) });
/** The library as it answers, for the acts named `stuck_*`. */
const wire = { kindNever: (text) => JSON.stringify(Object.keys(JSON.parse(text).forms ?? {}).filter((a) => a.startsWith('stuck')).map((act) => ({ act, at: 'effects[0]', why: 'it moves a part nobody holds', instead: 'take it first' }))) };
test('#11555: an act nobody can do is named with why and what to write instead', () => {
  const a = neverNote([define({ kind: 'yard:bell', forms: { ring: {}, stuck_lift: {} } })], wire);
  assert.deepEqual(a.never, [{ act: 'stuck_lift', at: 'effects[0]', why: 'it moves a part nobody holds', instead: 'take it first' }]);
  assert.match(a.warning, /^no Soul can ever do stuck_lift: /);
});

test('#11555: an act that waits for the creator is said as that, not as one nobody can ever do', () => {
  const waits = { act: 'lock', at: 'who', why: 'only its owner may', instead: 'make an owner', until: 'you give the thing an owner yourself' };
  const a = neverNote([define({ kind: 'yard:door', forms: {} })], { kindNever: () => JSON.stringify([waits]) });
  assert.deepEqual(a.never, [waits]);
  assert.match(a.warning, /^no Soul can do lock until you do something by hand/);
  assert.doesNotMatch(a.warning, /ever do/);
});

test('#11555: at most five rows, the rest counted, each with its kind when several are defined', () => {
  const forms = Object.fromEntries(Array.from({ length: 7 }, (_, k) => [`stuck_${k}`, {}]));
  const a = neverNote([define({ kind: 'yard:a', forms }), define({ kind: 'yard:b', forms: { ring: {} } })], wire);
  assert.deepEqual([a.never.length, a.never_more, a.never[0].kind], [5, 2, 'yard:a']);
});

test('#11555: nothing is said with an older library, of other operations, and of a text that is no record', () => {
  assert.deepEqual(neverOf({ kind: 'yard:bell', forms: { stuck_lift: {} } }, {}), []);
  assert.deepEqual([neverNote([{ op: 'place' }], wire), neverNote(undefined, wire), neverNote([{ op: 'define', entry: '{' }], wire)], [{}, {}, {}]);
});

test('#11555: who puts down a bench nobody can repair yet reads the one command that makes it possible', () => {
  const bench = { kind: 'eden:repairable_bench', state: { condition: { n: 28 } }, forms: { repair: { needs: [{ need: 'state', field: 'condition', is: 'cracked' }] } } };
  const door = { kind: 'eden:door', forms: { lock: { needs: [] } } };
  const rows = { [bench.kind]: [{ act: 'repair', at: 'needs.0', until: 'you set it' }], [door.kind]: [{ act: 'lock', at: 'who', until: 'an edit of yours makes the link' }] };
  const library = { kindNever: (text) => JSON.stringify(rows[JSON.parse(text).kind]) }, entries = { [bench.kind]: bench, [door.kind]: door };
  const put = (kind, name, fields) => ({ op: 'place', kind, name, ...(fields ? { fields } : {}) });
  const line = (id) => ({ waits: [`nobody can repair the repairable bench until its condition is cracked: \`god set ${id} condition cracked\``] });
  assert.deepEqual(waitsNote([put('eden:repairable_bench@2', 1), put('eden:repairable_bench', 2), put('eden:door', 3)], { 1: 'b-7' }, entries, library), line('b-7'));
  assert.deepEqual(waitsNote([put('eden:repairable_bench', 1)], undefined, entries, library), line('<id>'));
  // Put down cracked, a door that is only locked by its owner, a kind not held, an older library: nothing to say.
  assert.deepEqual(waitsNote([put('eden:repairable_bench', 1, { 28: 'cracked' }), put('eden:door', 2), put('__proto__', 3), { op: 'remove' }], {}, entries, library), {});
  assert.deepEqual(waitsNote([put('eden:repairable_bench', 1)], {}, entries, {}), {});
});
