import assert from 'node:assert/strict';
import { test } from 'node:test';
import { neverNote, neverOf } from './never.mjs';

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
