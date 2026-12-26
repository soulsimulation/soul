// soulsimulation/soulsimulation#11115: an import whose file defines a kind under a name that this world has defined otherwise. The world
// goes by plain names (what a slot takes, which act and card a thing has: its newest record's), so two makers' `bench` under one name would
// act by one record. The file's gets a name of its own before anything is planned, `bench_2`, and what is here stays as it is.

import { plainKind } from '../brief/copy.mjs';
import { byEngine, definesKind } from './genesis.mjs';
import { textOf } from './known-kinds.mjs';

/** The field by which a thing borrows a kind's entry (import `F_ENTRY`). */
const F_ENTRY = 27, ACTIVITY = '_activity';
const recordOf = (n) => { try { return JSON.parse(textOf(n.fields[2])); } catch { return null; } };
/** `v` with every text in it, a key too, that `other` has another for. */
const said = (v, other) => (typeof v === 'string' ? other(v) ?? v : Array.isArray(v) ? v.map((x) => said(x, other))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [other(k) ?? k, said(x, other)])) : v);
const names = (v, of) => { let some = false; said(v, (s) => { some ||= of(s); }); return some; };

/**
 * `file` as it goes into `target`: `{ file, renamed }`, `renamed` each plain name that became another, and `file` the same one when none did.
 * It is those kinds the file defines whose record is not here while the name is, and those whose record names one of them. A kind that is
 * here by its full name is that kind, so a world's own older file finds its things. All get the same number: the one an import of the
 * same file gave them, or the first that is free. `pinned`: the full names of the world's kinds; `nameOf(text)`: a record's full name.
 */
export function ownNames(file, target, { pinned = [], nameOf }) {
  const defined = (nodes) => nodes.filter((n) => definesKind(n) && typeof n.fields?.[1] === 'string');
  const has = new Set([...pinned, ...defined(target.nodes).map((n) => n.fields[1])]), taken = new Set([...has].map(plainKind));
  const own = new Map(defined(file.nodes).filter((n) => !byEngine(n) && !has.has(n.fields[1])).map((n) => [n.fields[1], recordOf(n)]).filter(([, record]) => record));
  const others = new Set([...own.keys()].map(plainKind).filter((k) => taken.has(k)));
  // a record names another kind by its full name, and a movement of it as `<full name>/<movement>` (the engine's `own_moves::parts`)
  const fullIn = (s) => [s, s.slice(0, Math.max(0, s.lastIndexOf('/')))].find((k) => own.has(k));
  const isOne = (s) => others.has(s) || others.has(plainKind(fullIn(s) ?? ''));
  for (let before = 0; before !== others.size;) { before = others.size; for (const [full, record] of own) if (names(record, isOne)) others.add(plainKind(full)); }
  if (!others.size) return { file, renamed: {} };

  const inFile = new Set(file.nodes.flatMap((n) => [n.kind, ...(definesKind(n) ? [String(n.fields?.[1])] : [])]).map(plainKind));
  const by = (n) => { // the file's names and records under the number `n`
    const plain = new Map([...others].map((k) => [k, `${k}_${n}`])), full = new Map();
    const other = (s) => { const k = fullIn(s); return plain.get(s) ?? (k && plain.has(plainKind(k)) ? made(k).kind + s.slice(k.length) : undefined); };
    const made = (s) => { // a record may name another by its full name, which that one's record gives
      if (full.has(s)) return full.get(s);
      full.set(s, { kind: s });
      const text = JSON.stringify(said(own.get(s), other)), name = nameOf(text);
      full.set(s, { kind: name ?? `${plain.get(plainKind(s))}${s.slice(plainKind(s).length)}`, text });
      return full.get(s);
    };
    for (const s of own.keys()) if (plain.has(plainKind(s))) made(s);
    return { plain, full, other, here: new Set([...full.values()].map((m) => m.kind).filter((k) => has.has(k)).map(plainKind)) };
  };
  // each name is free, or here by an import of this file
  const fits = (to) => [...to.plain.values()].every((k) => !inFile.has(k) && (!taken.has(k) || to.here.has(k)));
  const numbers = [...new Set([...taken].map((k) => /^(.+)_([2-9]|[1-9]\d{1,3})$/.exec(k)).filter((m) => m && others.has(m[1])).map((m) => Number(m[2])))].sort((a, b) => a - b);
  let to = numbers.map(by).find((x) => x.here.size && fits(x));
  for (let n = 2; !to; n++) if ([...others].every((k) => !taken.has(`${k}_${n}`) && !inFile.has(`${k}_${n}`))) to = by(n);

  const kindOf = (kind) => { // and what Souls did together by one of them
    const k = plainKind(kind), of = k.endsWith(ACTIVITY) ? to.plain.get(k.slice(0, -ACTIVITY.length)) : null;
    return to.full.get(kind)?.kind ?? (of && !to.plain.has(k) ? `${of}${ACTIVITY}${kind.slice(k.length)}` : kind);
  };
  const nodes = file.nodes.map((n) => {
    const made = definesKind(n) ? to.full.get(n.fields?.[1]) : null, kind = kindOf(n.kind), lent = typeof n.fields?.[F_ENTRY] === 'string' ? to.other(n.fields[F_ENTRY]) : undefined;
    if (made) return { ...n, fields: { ...n.fields, 1: made.kind, 2: { hex: Buffer.from(made.text, 'utf8').toString('hex') } } };
    return kind === n.kind && lent === undefined ? n : { ...n, kind, ...(lent === undefined ? {} : { fields: { ...n.fields, [F_ENTRY]: lent } }) };
  });
  return { file: { ...file, nodes }, renamed: Object.fromEntries(to.plain) };
}
