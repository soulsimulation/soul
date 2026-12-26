// soulsimulation/soulsimulation#6471: the world's uploads, as the command reads them. `uploads` asks for the list and the quota,
// `uploads remove <hash>` for one removal; anything else is refused here, nothing sent. Each refusal the gateway names
// carries a fix. The answers themselves are creator.test.mjs's, against a real gateway. And the models a file brings
// (soulsimulation/soulsimulation#10891): what is taken from a world, what is sent, and what is taken away again.

import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FIX, requestOf, withFix } from './souls-god.mjs';
import { bringModels, modelsSent, modelsTaken, uploadHash } from './uploads.mjs';

const HASH = `1220${'ab'.repeat(32)}`;

test('uploads and uploads remove <hash> are read here; a wrong form is usage', () => {
  assert.deepEqual(requestOf(['uploads']).req, { op: 'uploads' });
  assert.deepEqual(requestOf(['uploads', 'remove', HASH]).req, { op: 'uploads', remove: HASH });
  for (const bad of [['uploads', 'remove'], ['uploads', 'remove', 'abc'], ['uploads', 'remove', HASH.toUpperCase()],
    ['uploads', 'remove', HASH, 'extra'], ['uploads', 'drop', HASH], ['uploads', HASH]]) {
    assert.throws(() => requestOf(bad), (e) => e.code === 'usage', bad.join(' '));
  }
});

test('the gateway\'s upload refusals each carry a fix', () => {
  for (const code of ['upload.quota', 'upload.in-use', 'upload.unknown', 'upload.unchecked']) {
    assert.ok(FIX[code], code);
    assert.equal(withFix({ ok: false, code }).fix, FIX[code]);
  }
});

/** A world's uploads as the daemon answers for them: `holds` is there before, `refuses` maps an upload's place in the order it
 *  comes to its answer, `list` stands for the list's. `did` keeps every request that changes something. */
function uploadsOf({ holds = [], refuses = {}, list = null, keeps = [] } = {}) {
  const has = new Map(holds), did = [], paths = [];
  let n = 0;
  const ask = async (req) => {
    if (req.op === 'uploads' && req.remove) {
      did.push(`remove ${req.remove}`);
      if (keeps.includes(req.remove)) return { ok: false, code: 'upload.unchecked' };
      return has.delete(req.remove) ? { ok: true } : { ok: false, code: 'upload.unknown' };
    }
    if (req.op === 'uploads') return list ?? { ok: true, uploads: [...has].map(([hash, state]) => ({ hash, state })) };
    assert.equal(req.op, 'upload');
    const hash = uploadHash(readFileSync(req.path)), { kept, ...a } = refuses[++n] ?? {};
    paths.push(req.path);
    did.push(`send ${hash}`);
    if (a.ok !== false || kept) has.set(a.hash ?? hash, a.state ?? 'allowed');
    return a.ok === false ? a : { ok: true, hash, state: 'allowed', ...a };
  };
  return { ask, has, did, paths };
}
const model = (text) => { const bytes = Buffer.from(text); return { hash: uploadHash(bytes), kind: `garden:${text}`, base64: bytes.toString('base64') }; };
const [A, B, C] = ['one', 'two', 'three'].map(model);

test('a model is named by the hash the engine gives it: its label as one text item, then the bytes', () => {
  assert.equal(uploadHash(Buffer.from('one')), '122053ea3de7595f5b6403c25b9f12a2ab7cee4afa180d25a848fc8a4ad8ba303f76');
});

test('a file with one wrong hash sends nothing, wherever in the file it stands', async () => {
  const w = uploadsOf(), a = await bringModels([A, B, { ...C, hash: HASH }], w.ask);
  assert.deepEqual([a.ok, a.code, a.kind, w.did, w.has.size], [false, 'model.other', C.kind, [], 0]);
});

test('a refusal at the third leaves none of the first two', async () => {
  const w = uploadsOf({ refuses: { 3: { ok: false, code: 'upload.triangle-budget', detail: 'too many' } } });
  assert.deepEqual(await bringModels([A, B, C], w.ask), { ok: false, code: 'upload.triangle-budget', kind: C.kind, detail: 'too many' });
  assert.deepEqual(w.did, [`send ${A.hash}`, `send ${B.hash}`, `send ${C.hash}`, `remove ${A.hash}`, `remove ${B.hash}`]);
  assert.equal(w.has.size, 0);
  assert.ok(w.paths.every((p) => !existsSync(p)), 'and nothing is left on this computer');
  // one that cannot be taken away is named
  const k = uploadsOf({ refuses: { 3: { ok: false, code: 'upload.quota' } }, keeps: [A.hash] });
  assert.deepEqual([(await bringModels([A, B, C], k.ask)).uploads_left, [...k.has.keys()]], [[A.hash], [A.hash]]);
});

test('what was there before is neither sent nor taken away', async () => {
  const w = uploadsOf({ holds: [[A.hash, 'allowed']], refuses: { 2: { ok: false, code: 'upload.quota' } } });
  assert.equal((await bringModels([A, B, C], w.ask)).code, 'upload.quota');
  assert.deepEqual([...w.has.keys()], [A.hash]);
  assert.ok(!w.did.some((d) => d.endsWith(A.hash)));
  // the world keeps the bytes under the name of one it had: that one stays
  const v = uploadsOf({ holds: [[A.hash, 'allowed']], refuses: { 1: { hash: A.hash } } });
  assert.deepEqual([(await bringModels([B], v.ask)).code, [...v.has.keys()]], ['model.other', [A.hash]]);
});

test('one that nobody answered may have come in, so it is taken away too', async () => {
  for (const code of ['upload.unreachable', 'upload.http-502', 'upload.http-504']) {
    const w = uploadsOf({ refuses: { 2: { ok: false, code, kept: true } } });
    assert.deepEqual([(await bringModels([A, B, C], w.ask)).code, w.has.size], [code, 0]);
  }
  const k = uploadsOf({ refuses: { 1: { ok: false, code: 'upload.http-504', kept: true } }, keeps: [A.hash] }), a = await bringModels([A], k.ask);
  assert.deepEqual(a.uploads_left, [A.hash]);
  assert.match(a.then, /^uploads remove <hash> takes a model away/);
});

test('what waits for the host stays, the rest goes; the next time it is not sent again', async () => {
  const w = uploadsOf({ refuses: { 1: { state: 'held' } } });
  assert.deepEqual([(await bringModels([A, B], w.ask)).code, [...w.has]], ['upload.held', [[A.hash, 'held']]]);
  assert.equal((await bringModels([A, B], w.ask)).code, 'upload.held');
  assert.equal(w.did.filter((d) => d === `send ${A.hash}`).length, 1);
  w.has.set(A.hash, 'allowed');
  assert.deepEqual((await bringModels([A, B], w.ask)).sent, [B.hash]);
});

test('a refused edit takes back what was sent for it; a helper, who may not, names it', async () => {
  const w = uploadsOf({ holds: [[C.hash, 'allowed']] }), a = await bringModels([A, B, C], w.ask);
  assert.deepEqual([a.ok, a.sent], [true, [A.hash, B.hash]]);
  assert.deepEqual([await a.back(), [...w.has.keys()]], [{}, [C.hash]]);
  const h = uploadsOf({ list: { ok: false, code: 'token.refused' }, refuses: { 2: { ok: false, code: 'upload.quota' } } });
  assert.deepEqual((await bringModels([A, B], h.ask)).uploads_left, [A.hash]);
  // a world that does not say what it holds is sent nothing
  const off = uploadsOf({ list: { ok: false, code: 'upload.off' } });
  assert.deepEqual([(await bringModels([A], off.ask)).code, off.did], ['upload.off', []]);
});

/** A kind's definition as an export writes it, drawn by the upload `hash`. */
const drawn = ({ hash, kind }) => ({ kind: 'souls:kind', fields: { 1: `${kind}@${HASH}`, 2: { hex: Buffer.from(JSON.stringify({ kind, looks: { model: `upload:${hash}` } })).toString('hex') } } });

test('import: a model neither the file nor the world has, another under its name, and one that waits', async () => {
  const lacks = (w) => async (hash) => (w.has.get(hash) === 'allowed' ? null : { code: 'kind.model-unknown' });
  const nodes = [A, B].map(drawn), w = uploadsOf(), to = (models) => modelsSent(nodes, models, lacks(w), w.ask);
  const none = await to([A]);
  assert.deepEqual([none.ok, none.code, none.sent, w.did], [false, 'import.model', false, []]);
  assert.match(none.detail, /garden:two.*neither the file nor this world has it.*Nothing was built/);
  assert.equal((await to(undefined)).code, 'import.model', 'a file of a client that wrote no models');
  const other = await to([A, { ...B, base64: C.base64 }]);
  assert.deepEqual([other.code, w.did], ['import.model', []]);
  assert.match(other.detail, /garden:two.*holds another/);
  assert.deepEqual((await to([A, B])).sent, [A.hash, B.hash]);
  assert.deepEqual((await to([])).sent, [], 'a file without them goes in where the world has them');
  const h = uploadsOf({ refuses: { 1: { state: 'held' } } }), held = await modelsSent(nodes, [A, B], lacks(h), h.ask);
  assert.deepEqual([held.code, held.sent], ['upload.held', false]);
  assert.match(held.detail, /import again once it is let in/);
  const away = await modelsSent(nodes, [A, B], async () => ({ code: 'upload.unreachable', detail: 'no answer' }), w.ask);
  assert.equal(away.code, 'upload.unreachable');
});

test('export: a model the world does not give leaves the file without it and names its kinds', async () => {
  const got = await modelsTaken([A, B, { ...B, kind: 'garden:also' }].map(drawn), async (hash) => { if (hash === B.hash) throw new Error('404'); return Buffer.from('one'); });
  assert.deepEqual(got, { models: [{ hash: A.hash, base64: A.base64 }], without: [B.kind, 'garden:also'] });
});
