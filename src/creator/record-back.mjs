// soulsimulation/soulsimulation#8641: the record of a kind of one's own, back from the world.
//
//   god describe <kind | id> --record
//
// - A kind is changed by changing its record and defining it again. `adopt` and `make` keep that record in the home;
//   `define`, `define-kit` and `define-activity` read it from a file of the creator's, which may be gone by the next
//   day, or on another computer. The world holds the record itself, whole (a `souls:kind` node of the copy), so it is
//   written where the others are, `<home>/kinds-own/`. Nothing is asked of the world and nothing changes there.
// - Its plain name means the revision the plain name places, the newest; a `revision` as `describe` writes it means
//   that one; a thing's id means the one that thing is of.
// - A file that is there already is never written over: it may hold changes not defined yet. When it says something
//   else, the world's goes beside it, with the first letters of its hash in the name.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { cleanName } from '../soul/clean.mjs';
import { ownRecord } from './adopt.mjs';
import { ownKind } from './pack.mjs';
import { shortOf } from './revisions.mjs';
import { madeIn } from './scenes.mjs';

const refused = (code, detail, more = {}) => ({ ok: false, code, detail, ...more });
const read = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return undefined; } };

/** The answer to `describe <asked> --record`: which kind it is, and the file its record is in now. */
export async function recordBack(asked, { home, ask }) {
  const d = await ask({ op: 'describe' });
  if (d.ok === false) return d;
  const thing = (d.nodes ?? []).find((n) => String(n.id) === String(asked));
  const itself = thing && String(thing.kind).split('@')[0] === 'souls:kind'; // the definition, by its own id, as `remove` takes it
  if (thing && !thing.revision && !itself) return refused('kind.library', `${cleanName(thing.kind)} is not a kind you made, so it has no record of yours; one like it is made with \`god make --like\``);
  let made, full;
  try {
    made = await madeIn(ask, d);
    full = itself ? [...made].find(([, m]) => m.id === String(thing.id))?.[0] : ownKind(thing ? thing.revision : asked, made, d);
    if (!full) return refused('kind.unread', 'the world holds no record under that id');
  } catch (e) {
    if (e.code === 'pack.library-kind') return refused('kind.library', `${e.message}; one like it is made with \`god make --like\``);
    if (e.code === 'pack.kind-unknown') return refused('kind.unknown', e.message, e.choices ? { choices: e.choices } : {});
    return refused(e.code ?? 'kind.unread', String(e.message ?? e));
  }
  if (!/^[a-z0-9_-]+:[a-z0-9_-]+$/i.test(full.split('@')[0])) return refused('kind.unread', `${cleanName(full.split('@')[0])} makes no file name`); // the name is the world's words
  const bytes = made.get(full).record.toString('utf8'), record = JSON.parse(bytes), kind = full.split('@')[0], short = shortOf(full, [...made.keys()]);
  const usual = ownRecord(home, kind), there = existsSync(usual), same = (file) => isDeepStrictEqual(read(file), record);
  const file = !there || same(usual) ? usual : usual.replace(/\.json$/, `.${short.split('@')[1]}.json`);
  const kept = existsSync(file);
  if (kept && !same(file)) return refused('record.file-there', `kinds-own/${file.slice(join(home, 'kinds-own').length + 1)} is there and says something else: move it away first; nothing was written`);
  if (!kept) { mkdirSync(join(home, 'kinds-own'), { recursive: true }); writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`); }
  const saved = `kinds-own/${file.slice(join(home, 'kinds-own').length + 1)}`;
  return { ok: true, kind, revision: short, saved, ...(kept ? { already: 'that file holds this very record' } : {}),
    ...(file !== usual ? { beside: `kinds-own/${kind.replace(':', '.')}.json says something else and was left as it is` } : {}),
    edit: `edit ${saved}, then \`define\` it: a new revision` };
}
