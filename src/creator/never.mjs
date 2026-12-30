// What a record promises and nobody can ever do (soulsimulation/soulsimulation#11555): an act whose needs or effects the
// world refuses every Soul, each time, as the engine's own library finds them (`kindNever`). A definition is taken as it
// is, and its answer says so at once: a maker without a Soul at hand would hear of it only from whoever tried.

const MOST = 5;

/** The rows of one record: `{ act, at, why, instead, until? }`, `until` what the creator does by hand to have it done after all. `wire`: the engine's library; one without `kindNever` finds nothing. */
export function neverOf(record, wire) {
  if (typeof wire?.kindNever !== 'function') return [];
  try { return JSON.parse(wire.kindNever(JSON.stringify(record))); } catch { return []; /* said by the refusal of the definition itself */ }
}

/** What the answer to an edit or a check says of the records among its operations; {} when there is nothing to say. */
export function neverNote(ops, wire) {
  const read = (o) => { try { return typeof o.entry === 'string' ? JSON.parse(o.entry) : o.entry; } catch { return null; } };
  const records = (ops ?? []).filter((o) => o?.op === 'define').map(read).filter((r) => r && typeof r === 'object');
  const rows = records.flatMap((r) => neverOf(r, wire).map((n) => ({ ...(records.length > 1 ? { kind: r.kind } : {}), ...n })));
  if (!rows.length) return {};
  const names = (of) => [...new Set(of.map((r) => r.act))].slice(0, MOST).join(', ');
  const acts = names(rows.filter((r) => !r.until)), waits = names(rows.filter((r) => r.until));
  const said = [acts && `no Soul can ever do ${acts}`, waits && `no Soul can do ${waits} until you do something by hand (\`until\`)`].filter(Boolean).join(', and ');
  return { never: rows.slice(0, MOST), ...(rows.length > MOST ? { never_more: rows.length - MOST } : {}), warning: `${said}: \`never\` says why and what to write instead` };
}

/** For things put down whose act waits for a state only the creator gives (a bench to repair must be cracked first): one line
 *  each, with the command that gives it; {} when there is none. `entries`: the held kinds by name; `names`: the ids laid. */
export function waitsNote(ops, names, entries, wire) {
  const told = new Map();
  for (const o of ops ?? []) {
    const kind = o?.op === 'place' ? String(o.kind ?? '').split('@')[0] : '', entry = Object.hasOwn(entries ?? {}, kind) ? entries[kind] : null;
    if (!entry || told.has(kind)) continue;
    for (const { act, at, until } of neverOf(entry, wire)) {
      const need = until ? entry.forms?.[act]?.needs?.[Number(/^needs\.(\d+)$/.exec(at)?.[1])] : null;
      const to = need?.is ?? need?.at_least ?? need?.at_most, n = entry.state?.[need?.field]?.n;
      if (need?.need !== 'state' || to === undefined || n === undefined || o.fields?.[n] !== undefined) continue;
      const called = kind.split(':').pop().replaceAll('_', ' ');
      told.set(kind, `nobody can ${act.replaceAll('_', ' ')} the ${called} until its ${need.field} is ${to}: \`god set ${names?.[o.name] ?? '<id>'} ${need.field} ${to}\``);
      break;
    }
  }
  return told.size ? { waits: [...told.values()].slice(0, MOST) } : {};
}
