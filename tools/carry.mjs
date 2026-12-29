#!/usr/bin/env node
// Files this client carries from soulsimulation/soulsimulation byte for byte (souls#7307): the entry format, the placement
// words it reads, the ground's palettes (souls#8148), the sky's (soulsimulation/soulsimulation#11318) and the activity writer, which `god define-activity` runs to turn a short activity file into the
// record it defines. They are kept at the same paths here, so what they read (`../lib/is-main.mjs`, the placements)
// is found at the same place; the served client carries them too (served/build.mjs `payloadFiles`).
//
//   node tools/carry.mjs --from <souls checkout or kit/share>   copies each file and records its hash in carried.json
//   node tools/carry.mjs check                                    exits 1 when a copy is not its source's bytes
//
// The check reads the source from the world kit (`kit/share/<path>`, carried by kits from souls#7307 on); a kit that
// predates them leaves the hash recorded when they were carried, so a copy edited here is refused either way. A file
// carried from a souls checkout that is newer than the pinned kit is held to that hash too, for that one kit (`AHEAD`).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isMain } from './lib/is-main.mjs';
import { KIT, pin, ROOT } from './kit.mjs';

// souls#8148: the ground's palettes, the one list the world checks `ground --palette` by and the page draws.
// soulsimulation/soulsimulation#11548: what may begin a kind's reaction and what one may do, which format.mjs reads.
// souls#10933: a kind's own movements, their check and its numbers, which format.mjs reads.
// soulsimulation/soulsimulation#11032: what a page draws of a kind's shapes, which a creator's kind is checked by before it is defined.
// soulsimulation/soulsimulation#11487: the varied look a Soul has by itself, which the page draws and home/whole-look.mjs fills in.
export const CARRIED = ['tools/entry/format.mjs', 'tools/entry/own-moves.mjs', 'tools/entry/activity.mjs', 'content/own-moves.json', 'content/reactions.json', 'packages/form-rules/placements.json', 'content/ground/palettes.json', 'content/sky/palettes.json', 'packages/form-rules/shapes.json', 'packages/form-rules/look-seeded.mjs'];
/** The files carried newer than the pinned kit has them, each with the one kit version it is ahead of: held to the hash in
 *  carried.json. With any other kit pinned, the kit's bytes count again. */
export const AHEAD = {};
export const RECORD = join(ROOT, 'tools/entry/carried.json');
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** Copies each carried file from `from` (a souls checkout, or a kit's share/) and records its hash. */
export function carry(from, { root = ROOT } = {}) {
  const files = {};
  for (const f of CARRIED) {
    const bytes = readFileSync(join(from, f));
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), bytes);
    files[f] = sha256(bytes);
  }
  writeFileSync(join(root, 'tools/entry/carried.json'), `${JSON.stringify({ files }, null, 2)}\n`);
  return files;
}

/** What differs between each carried copy and its source: the kit's file when the kit (`version`) carries it and is not
 *  the one the copy is ahead of (`AHEAD`), else the recorded hash. Returns `{problems, against}`, against naming each file's source ('kit' or 'record'). */
export function check({ root = ROOT, share = join(KIT, 'share'), version = pin().version } = {}) {
  const { files } = JSON.parse(readFileSync(join(root, 'tools/entry/carried.json'), 'utf8'));
  const problems = [], against = {};
  for (const f of CARRIED) {
    const copy = join(root, f);
    if (!existsSync(copy)) { problems.push(`${f}: missing`); continue; }
    const mine = readFileSync(copy);
    if (existsSync(join(share, f)) && AHEAD[f] !== version) {
      against[f] = 'kit';
      if (!mine.equals(readFileSync(join(share, f)))) problems.push(`${f}: not the kit's bytes (node tools/carry.mjs --from kit/share)`);
    } else {
      against[f] = 'record';
      if (sha256(mine) !== files[f]) problems.push(`${f}: not the bytes carried.json records (carry it again from soulsimulation/soulsimulation)`);
    }
  }
  return { problems, against };
}

if (isMain(import.meta.url)) {
  const [verb, dir] = process.argv.slice(2);
  if (verb === '--from' && dir) {
    console.log(JSON.stringify(carry(resolve(dir))));
  } else if (verb === 'check') {
    const { problems, against } = check();
    console.log(JSON.stringify({ ok: !problems.length, problems, against }));
    process.exitCode = problems.length ? 1 : 0;
  } else {
    console.error('usage: node tools/carry.mjs --from <souls checkout or kit/share> | check');
    process.exitCode = 2;
  }
}
