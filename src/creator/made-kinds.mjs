// A record's `create` names the kind it makes by its full name (`eden:apple@<hash>`), and a creator writes `eden:apple`: `define` fills it in
// from the world's own kinds where one alone has that name. Any other stays as written, and the world's refusal says what to write.
import { matching } from './kind-choices.mjs';

const makes = (record) => Object.values(record?.forms ?? {}).flatMap((f) => (Array.isArray(f?.effects) ? f.effects : []))
  .filter((e) => e?.change === 'create' && typeof e.kind === 'string' && e.kind.includes(':') && !e.kind.includes('@'));
const read = (entry) => { try { return typeof entry === 'string' ? JSON.parse(entry) : entry; } catch { return null; } }; // no JSON: the world refuses it by name

/** Whether a definition among `ops` makes a kind it names short. */
export const makesShort = (ops) => ops.some((o) => o?.op === 'define' && makes(read(o.entry)).length > 0);

/** `ops`, with those names written in full from `names` (the world's kinds by full name), and `filled`, each short name's full one. */
export function madeInFull(ops, names) {
  const filled = {};
  const out = ops.map((o) => {
    if (o?.op !== 'define') return o;
    const record = structuredClone(read(o.entry));
    let any = false;
    for (const e of makes(record)) {
      const hit = matching(names, e.kind);
      if (hit.length === 1) { any = true; filled[e.kind] = hit[0]; e.kind = hit[0]; }
    }
    return any ? { ...o, entry: typeof o.entry === 'string' ? JSON.stringify(record) : record } : o;
  });
  return { ops: out, filled };
}
