// A world somebody runs on their own computer reads its client's requests with the library of ITS engine
// (SOULS_REPLICA_PKG in `<folder>/soul`), and that engine can be older than the client (`develop client <folder> --yes`). What
// the library has not is refused here by name, before anything is sent, in place of a program's own error
// ("wire.wireTurnOf is not a function").

/** The edits this client itself sends, as the library of its own kit lists them (a test holds the two equal): another word is a
 *  slip of the hand, in any world, and never the engine's age. */
const OWN = ['place', 'move', 'set', 'remove', 'doorway', 'link', 'rows', 'rows-out'];

/** The refusal for `e`, thrown while `req` was answered, when the library does not have what it needs; else null. */
export function engineLacks(e, req = {}) {
  const message = String(e?.message ?? '');
  const end = 'The world has it once it runs on newer sources (`develop guide setup`, steps 3 and 4, with the same folder).';
  if (e instanceof TypeError && /\bwire\.\w+ is not a (?:function|constructor)$/.test(message)) {
    return { ok: false, code: 'engine-lacks', detail: `The engine this world runs on is older than this client and does not have what \`${String(req?.op ?? 'this').slice(0, 40)}\` needs. ${end}` };
  }
  // the library's own list of the edits it knows, when one of the batch is not on it (`editCheck` answers it, `wireEdit` throws it): never sent
  const knows = /^(?:edit-batch: )?op is ([\w, -]+)$/.exec(message)?.[1]?.split(/, | or /);
  const unknown = knows && [...new Set((Array.isArray(req?.ops) ? req.ops : []).map((o) => o?.op).filter((o) => OWN.includes(o) && !knows.includes(o)))];
  if (unknown?.length) {
    return { ok: false, code: 'engine-lacks', sent: false, detail: `This world's engine knows no edit ${unknown.map((o) => JSON.stringify(o)).join(', ')}; it knows ${knows.join(', ')}. Nothing of this edit was sent: the engine is older than this client. ${end}` };
  }
  return null;
}
