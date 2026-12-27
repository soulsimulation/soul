// The kinds a world knows and does not have (soulsimulation/soulsimulation#11113): those a template of its release holds and no
// library offers. Its creator may have the world define one, by its name alone, as the release has it; an import asks for
// those its things are of, in the edit that brings the first of them.
import { createHash } from 'node:crypto';

const plainKind = (k) => String(k).split('@')[0];
/** The line of a world's kinds text that names one (engine `KIND_KNOWN`): what draws it, its full name, its slots, its versions. */
const LINE = /^# souls-kind-known (page|file) ([\w.-]+:[\w./-]+@1220[0-9a-f]{64}) (\d{1,2}) (\d+(?:=[0-9a-f]{64})?(?:,\d+(?:=[0-9a-f]{64})?)*)$/;
/** Those a kinds text names: by plain name, `{ full, by, slots, versions }`. `by`: whether the page draws it by its name (`page`) or
 *  only by a look that comes with what brings it (`file`). `versions`: those the release has, `2` or, by its look's hash, `1=<hash>`. */
export function knownKinds(text) {
  const out = new Map();
  for (const line of String(text).split('\n')) {
    const [, by, full, slots, versions] = LINE.exec(line.trim()) ?? [];
    if (full) out.set(plainKind(full), { full, by, slots: Number(slots), versions: new Set(versions.split(',')) });
  }
  return out;
}
/** Of `known`, those the world has by now (`fulls`: the full names it defines), by full name as the kit's `editKinds` tells a kind. */
export function knownHere(known, fulls) {
  const out = {};
  for (const full of fulls) {
    const k = known.get(plainKind(full));
    if (k) out[full] = { owner: 'thing', admits: ['thing', 'eden:floor'], slots: Object.fromEntries(Array.from({ length: k.slots }, (_, n) => [n + 1, ['thing']])) };
  }
  return out;
}
/** A node that asks the world whose root is `root` for the kind of the full name `full`; `definition`: the engine's kind of a definition. */
export const askFor = (full, definition, root) => ({ id: `kind ${full}`, asked: full, kind: definition, parent: root, fields: { 1: full, 2: { hex: Buffer.from(full).toString('hex') } }, pose: { frame: root, at: [0, 0, 0], orientation: [2 ** 30, 0, 0, 0], support: { which: 0 } } });

const stable = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(stable).join(',')}]` : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`);
/** The text of a value kept as bytes. */
export const textOf = (v) => (typeof v?.hex === 'string' ? Buffer.from(v.hex, 'hex').toString('utf8') : '');
/** The open ground's list of looks (`[name, look]` each, field 102) by name, `{ hash, on }`: `on`, the look it is made from, if any.
 *  One whose bytes are not those its own hash is of is no look. */
export function looksOf(rows) {
  const out = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    try {
      const { budget: _b, hash, ref, by: _y, born: _n, ...look } = JSON.parse(textOf(row?.[1]));
      if (ref === textOf(row[0]) && createHash('sha256').update(stable(look)).digest('hex') === hash) out.set(ref, { hash, on: look.extends ?? null });
    } catch { /* no look */ }
  }
  return out;
}
/** The name of the look a thing is drawn by (field 2), `<name>@<version>`, or ''. */
export const lookNamed = (n) => textOf(n.fields?.[2]);
/** The names of the looks `nodes` are drawn by, but `not`, with those these are made from. */
export function looksNamed(nodes, looks, not = new Set()) {
  const out = new Set();
  for (const n of nodes) for (let ref = lookNamed(n); ref && !not.has(ref) && !out.has(ref); ref = looks.get(ref)?.on) out.add(ref);
  return out;
}
/** Whether a look's name is one of `kind`'s own. */
const isOf = (ref, kind) => /^[^@]+@\d+$/.test(ref) && ref.split('@')[0].toLowerCase().replace(/^(core|eden)-/, '').replace(/[^a-z0-9_]/g, '_') === kind.split(':').pop();
/** The version a thing is of its kind, as the release counts them: `<version>`, with its look's hash where there is one; null for a look
 *  that is not whole. */
function versionOf(ref, look) {
  const version = ref.split('@')[1];
  const own = look(ref);
  for (let on = own?.on, k = 0; on; on = look(on).on) if (!look(on) || ++k > 9) return null;
  return own ? `${version}=${own.hash}` : version;
}
/** What an import of `nodes` asks this world for. Of the known kinds its things are of and the world lacks (`lacks(kind)`), each by its full
 *  name: `asked`, how many things; `other`, how many of these the file has otherwise than the release, whose own the page draws; `no_look`,
 *  the kinds that stay away, for a thing of them would have no look, or one the release does not know. `not`: the names of the
 *  looks that do not come. `looks`: the file's looks, `here`: the world's. `askedBefore(kind)`: a kind the world has by its name
 *  alone, as an import asked for it: the same looks stay away of it, so that the same command says and does the same again. */
export function kindsAsked(nodes, known, lacks, looks, here, askedBefore = () => false) {
  const asked = new Map(), other = new Map(), no_look = new Set(), not = new Set(), more = (m, k) => m.set(k, (m.get(k) ?? 0) + 1), look = (ref) => here.get(ref) ?? looks.get(ref);
  for (const n of nodes) {
    const k = known.get(plainKind(n.kind));
    const fresh = !!k && lacks(n.kind);
    if (!fresh && !(k?.by === 'page' && askedBefore(n.kind))) continue;
    if (fresh) more(asked, k.full);
    const ref = lookNamed(n);
    if (ref ? isOf(ref, plainKind(n.kind)) && k.versions.has(versionOf(ref, look)) : k.by === 'page') continue;
    if (!fresh && !isOf(ref, plainKind(n.kind))) continue;
    if (ref) not.add(ref);
    // the page takes a thing by the look it names, then by its kind: one that names another kind's would be drawn as that
    if (k.by === 'page' && isOf(ref, plainKind(n.kind))) more(other, k.full); else no_look.add(k.full);
  }
  for (const full of no_look) { asked.delete(full); other.delete(full); }
  return { asked, other, no_look, not };
}
