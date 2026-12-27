// A record's `create` names the kind it makes by its full name (`eden:apple@<hash>`), and a creator writes `eden:apple`: `define` fills it in
// with what `place` would take for it (the daemon's `full-kinds`). Any other stays as written, and the world's refusal says what to write.

const makes = (record) => Object.values(record?.forms ?? {}).flatMap((f) => (Array.isArray(f?.effects) ? f.effects : []))
  .filter((e) => e?.change === 'create' && typeof e.kind === 'string' && e.kind.includes(':') && !e.kind.includes('@'));
const read = (entry) => { try { return typeof entry === 'string' ? JSON.parse(entry) : entry; } catch { return null; } }; // no JSON: the world refuses it by name

/** The kinds that definitions among `ops` make and name short, each once. */
export const madeShort = (ops) => [...new Set(ops.flatMap((o) => (o?.op === 'define' ? makes(read(o.entry)).map((e) => e.kind) : [])))];

/** `ops`, with those names written in full from `names` (`{ short: full }`), and `filled`, those it wrote. */
export function madeInFull(ops, names) {
  const filled = {};
  const out = ops.map((o) => {
    if (o?.op !== 'define') return o;
    const record = structuredClone(read(o.entry));
    let any = false;
    for (const e of makes(record)) {
      const full = Object.hasOwn(names, e.kind) ? names[e.kind] : null;
      if (full) { any = true; filled[e.kind] = full; e.kind = full; }
    }
    return any ? { ...o, entry: typeof o.entry === 'string' ? JSON.stringify(record) : record } : o;
  });
  return { ops: out, filled };
}
