// The models a file brings into a world (soulsimulation/soulsimulation#10891): an export's, on `import`, and a pack's. Every
// model is measured against the hash its kind names before one byte is sent; when the world refuses one, those this call sent
// are taken away again, so a refused file leaves the world as it was.

import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanName, nameSaid } from '../soul/clean.mjs';
import { modelsNamed } from './genesis.mjs';

/** The hash a world names an upload by: the engine's label `souls/upload/1` as one text item, then the bytes. */
export const uploadHash = (bytes) => `1220${createHash('sha256').update('nsouls/upload/1').update(bytes).digest('hex')}`;

/** The models the kinds of an export are drawn by, as the world serves them (`read`: a hash's bytes), and the kinds whose model
 *  it did not give (one removed, or no answer): the file is written all the same, and the answer names them. */
export async function modelsTaken(nodes, read) {
  const models = [], without = [];
  for (const [hash, kinds] of modelsNamed(nodes)) {
    try { models.push({ hash, base64: Buffer.from(await read(hash)).toString('base64') }); } catch { without.push(...kinds); }
  }
  return { models, without };
}

/** Sends this world the models that `nodes`, the definitions an import is about to make, are drawn by and that it lacks, from
 *  the file's `models`. `refusal` says of a hash why the world does not serve it (null: it does), `ask` is the daemon's
 *  requests. → `{ sent, back }` as `bringModels` has them, or why not, and then nothing was built. */
export async function modelsSent(nodes, models, refusal, ask) {
  const bring = new Map((Array.isArray(models) ? models : []).map((m) => [m?.hash, m?.base64]));
  const no = (code, kind, detail) => ({ ok: false, code, sent: false, detail: `the model of ${nameSaid(cleanName(kind))}: ${detail}. Nothing was built` });
  const lacks = [];
  for (const [hash, [kind]] of modelsNamed(nodes)) {
    const why = await refusal(hash);
    if (why?.code === 'upload.unreachable') return no(why.code, kind, why.detail);
    if (why && typeof bring.get(hash) !== 'string') return no('import.model', kind, 'neither the file nor this world has it; export again, with this client, where the kind comes from');
    if (why) lacks.push({ hash, kind, base64: bring.get(hash) });
  }
  const a = await bringModels(lacks, ask);
  if (a.ok) return a;
  return { ...no(a.code === 'model.other' ? 'import.model' : a.code, a.kind, a.code === 'upload.held' ? `${a.detail}; import again once it is let in` : a.detail),
    ...(a.uploads_left ? { uploads_left: a.uploads_left, then: a.then } : {}) };
}

/** Sends `models`, each `{ hash, kind, base64 }`, that this world does not hold, by `ask`, the daemon's requests.
 *  → `{ ok: true, sent, back }`: the hashes this call put there, and what takes them away again when what was to use them is
 *  refused; or `{ ok: false, code, kind, detail }`, with `uploads_left` for what could not be taken away
 *  and `then` for how it can be. `code` is `model.other` for bytes that are not the hash's, `upload.held` when the world holds
 *  one for its host to look at (all that wait for the host stay, or they could never be let in; the others are taken away),
 *  else the world's own refusal.
 *  A model that was there before is neither sent nor taken away. */
export async function bringModels(models, ask) {
  const all = [];
  for (const m of models) {
    const bytes = Buffer.from(m.base64, 'base64');
    if (uploadHash(bytes) !== m.hash) return { ok: false, code: 'model.other', kind: m.kind, detail: 'the file holds another than its kind names' };
    all.push({ ...m, bytes });
  }
  const sent = [], waiting = [];
  if (!all.length) return { ok: true, sent, back: async () => ({}) };
  const said = async (req) => { try { return await ask(req); } catch (e) { return { ok: false, code: 'upload.unreachable', detail: String(e?.message ?? e).slice(0, 200) }; } };
  // What is there before the first is sent. A helper's login is not told, and cannot take one away either: what it sent is named.
  const list = await said({ op: 'uploads' }), told = list.ok !== false;
  if (!told && list.code !== 'token.refused') return { ok: false, code: list.code, kind: all[0].kind, detail: list.detail ?? 'this world did not say which models it holds' };
  const there = new Map((list.uploads ?? []).map((u) => [u.hash, u.state]));
  const back = async (these = sent) => {
    const left = [];
    for (const hash of these.splice(0)) {
      const a = told ? await said({ op: 'uploads', remove: hash }) : { ok: false };
      if (a.ok === false && a.code !== 'upload.unknown') left.push(hash);
    }
    return left.length ? { uploads_left: left, then: `uploads remove <hash>${told ? '' : ', with the creator\'s own login,'} takes a model away; one an edit named, an hour after it` } : {};
  };
  let held = null;
  const dir = mkdtempSync(join(tmpdir(), 'souls-models-'));
  try {
    for (const { hash, kind, bytes } of all) {
      if (there.get(hash) === 'allowed') continue;
      if (there.get(hash) === 'held') { held ??= kind; continue; }
      const path = join(dir, hash);
      writeFileSync(path, bytes);
      const a = await said({ op: 'upload', path }), as = a.hash ?? hash;
      // one that nobody answered, or that something between here and the world answered for it (a 502, a 504), may have come in
      if ((a.ok !== false || /^upload\.(?:unreachable|http-5\d\d)$/.test(a.code)) && !there.has(as)) (a.state === 'held' ? waiting : sent).push(as);
      const why = a.ok === false ? { code: a.code, detail: a.detail ?? 'this world does not take it' } : a.hash !== hash ? { code: 'model.other', detail: 'this world keeps it as another than its kind names' } : null;
      if (why) return { ok: false, code: why.code, kind, detail: why.detail, ...await back([...sent, ...waiting]) };
      if (a.state !== 'allowed') held ??= kind;
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  if (held !== null) return { ok: false, code: 'upload.held', kind: held, detail: 'this world holds it for its host to look at', ...await back() };
  return { ok: true, sent: [...sent], back: () => back() };
}
