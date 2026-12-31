// #6086 (K35): recordings in retrospect, the part that touches no browser. A recording is a picture of a moment the
// Soul remembers, made after the fact, on request, from the world's own public history (`recall.mjs`). At the moment
// itself nothing is kept beyond what memory keeps: when (the record's time) and where (its place).
//
// A Soul's recordings live in its folder, `souls/<id>/recordings/`: `index.json` (`souls-recordings/1`: whether the
// owner said yes, the size limit, one row per picture) and one JPEG per moment. Off until the owner says yes; over the
// limit, the oldest made go first. The pictures are the client's, made again on request; the index's `on` and `limitBytes`
// are the owner's. K57 (souls#6209): `clips`, one WebM per moment (`clip.mjs`), kept beside the stills under the same
// yes and the same limit; a still and a clip of one moment are two files, and so is a clip from each camera (souls#6306).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { moveHeld, readHeld } from '../home/held.mjs';
import { byItself } from '../home/lock.mjs';
import { join } from 'node:path';
import { slugOf } from '../home/world-key.mjs';

export const RECORDINGS = 'recordings', INDEX = 'index.json', VERSION = 'souls-recordings/1';
/** The limit on one Soul's recordings, bytes: by default, and the least and most an owner may set. */
export const LIMIT_BYTES = 20 * 1024 * 1024, LIMIT_LEAST = 1024 * 1024, LIMIT_MOST = 500 * 1024 * 1024;
/** At most this many moments are filmed for one request of the digest's notable moments. */
export const NOTABLE_MOST = 3;
const FILE = /^[0-9a-f]{16}\.jpg$/, CLIP_FILE = /^[0-9a-f]{16}(\.(follow|wide|broadcast))?\.webm$/;

const fail = (code, detail) => Object.assign(new Error(detail), { code });
export const recordingsDir = (soulDir) => join(soulDir, RECORDINGS);
const empty = () => ({ version: VERSION, on: false, limitBytes: LIMIT_BYTES, items: [], clips: [] });
const rowsOk = (rows, file) => (Array.isArray(rows) ? rows : []).filter((r) => typeof r?.record === 'string' && file.test(r.file ?? '') && Number.isSafeInteger(r.bytes));

/** The Soul's recordings index. None is off with no pictures; one that is not an index reads as `unreadable` and is never written over. */
export function readRecordings(soulDir) {
  const file = join(recordingsDir(soulDir), INDEX);
  if (!existsSync(file)) return empty();
  try {
    const i = JSON.parse(readHeld(file));
    if (i?.version !== VERSION || typeof i.on !== 'boolean' || !Array.isArray(i.items)) throw new Error('not an index');
    const limitBytes = Number.isSafeInteger(i.limitBytes) && i.limitBytes >= LIMIT_LEAST && i.limitBytes <= LIMIT_MOST ? i.limitBytes : LIMIT_BYTES;
    return { ...i, limitBytes, items: rowsOk(i.items, FILE), clips: rowsOk(i.clips, CLIP_FILE) };
  } catch { return { ...empty(), unreadable: true }; }
}

/** Written whole, then renamed over the index. */
export function writeRecordings(soulDir, index) {
  if (index.unreadable) throw fail('recordings-unreadable', `${RECORDINGS}/${INDEX} could not be read, so it is left as it is`);
  const dir = recordingsDir(soulDir), file = join(dir, INDEX);
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify({ version: VERSION, on: index.on, limitBytes: index.limitBytes, items: index.items, ...(index.clips?.length ? { clips: index.clips } : {}), ...(index.lastRefusal ? { lastRefusal: index.lastRefusal } : {}) }, null, 2)}\n`);
  moveHeld(`${file}.tmp`, file);
}

/** Why the last picture or clip was not made, noted in the index as it is now: filming takes a while, and others go on meanwhile. */
export const noteRefusal = (soulDir, lastRefusal) => byItself(soulDir, () => writeRecordings(soulDir, { ...readRecordings(soulDir), lastRefusal }));

/** The owner's yes or no, and the limit in MB. Turning off keeps the pictures made; nothing more is made. */
export const setRecordings = (soulDir, asked) => byItself(soulDir, () => setting(soulDir, asked));
function setting(soulDir, { on, limitMb } = {}) {
  const index = readRecordings(soulDir);
  if (typeof on === 'boolean') index.on = on;
  if (limitMb !== undefined) {
    const bytes = Math.round(Number(limitMb) * 1024 * 1024);
    if (!Number.isSafeInteger(bytes) || bytes < LIMIT_LEAST || bytes > LIMIT_MOST) throw fail('recordings-limit', `the limit is ${LIMIT_LEAST / 1024 / 1024} to ${LIMIT_MOST / 1024 / 1024} MB`);
    index.limitBytes = bytes;
  }
  const removed = prune(soulDir, index);
  writeRecordings(soulDir, index);
  return { ...summaryOf(index), removed };
}

/** The place a memory record happened at: its own place, a recipient's, or where it met someone. */
export const placeOfRecord = (v) => [v?.placeId, v?.recipientPlace, ...(Array.isArray(v?.met) ? v.met.map((m) => m?.where) : [])].find((p) => typeof p === 'string' && p) ?? null;

/**
 * The moment record `id` in the memory log `records` names: when (its time, real; world time is taken as the same
 * line until the Soul's client gives the world's own, `recall.mjs` `worldTimeOf`) and where.
 */
export function momentOf(records, id) {
  const r = records.find((x) => x.value?.id === id)?.value;
  if (!r) throw fail('no-such-record', `no record ${String(id).slice(0, 80)} in this Soul's memory`);
  const place = placeOfRecord(r), ms = Date.parse(r.at);
  if (!place) throw fail('no-place', `record ${id} names no place, so there is nowhere to film`);
  if (!Number.isFinite(ms)) throw fail('no-time', `record ${id} has no time`);
  const world = typeof r.world === 'string' ? r.world : null;
  // Memory keys a place by its world ("<world>:<id>"); the page knows it by its id.
  const bare = world && place.startsWith(`${world}:`) ? place.slice(world.length + 1) : place;
  return { record: id, at: r.at, worldUs: ms * 1000, place: bare, world, name: r.seen?.[place] ?? null };
}

/** The page's address for a moment: the place in `?place=`, the world time in `#t=` (and nothing else of the page's). */
export function momentAddress(page, moment) {
  let u;
  try { u = new URL(page); } catch { throw fail('page-not-a-url', 'the world page is not an address'); }
  u.searchParams.set('place', moment.place);
  u.hash = new URLSearchParams({ t: String(Math.round(moment.worldUs)) }).toString();
  return u.href;
}

/** A world's own page: its row's `page`; else its `url`, which pairing keeps as the site's address alone (`pair.mjs`), so
 *  the world's place on it, `/w/<world>/`, is added: the site's front page draws no world. */
export function worldPage(key, { page, url, slug } = {}) {
  if (page || !url) return page;
  let u;
  try { u = new URL(url); } catch { return url; }
  if (u.pathname === '/' && !u.search) u.pathname = `/w/${encodeURIComponent(slugOf(key, { slug }))}/`;
  else if (/^\/w\/[^/]+$/.test(u.pathname)) u.pathname += '/';
  return u.href;
}

/** The world page to film in: `--page`, else `SOULS_PAGE`, else the page of the record's world in config.json; a record that names no world: the home's only one. */
export function pageFor(home, world, { page = null, env = {} } = {}) {
  if (page) return page;
  if (env.SOULS_PAGE) return env.SOULS_PAGE;
  let worlds = {};
  try { worlds = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds ?? {}; } catch { /* no config */ }
  const own = world ? worldPage(world, worlds[world]) : null;
  if (own) return own;
  const all = Object.entries(worlds).map(([key, w]) => worldPage(key, w)).filter(Boolean);
  if (!world && all.length === 1) return all[0];
  throw fail('which-page', 'no page for this world in config.json: give it as --page <url>');
}

/** A moment's picture file: from the record id, so one moment has one file. */
export const fileOf = (record) => `${createHash('sha256').update(String(record)).digest('hex').slice(0, 16)}.jpg`;
/** A moment's clip file (K57): from the record id, so one moment has one clip, never the still's name. A clip from a
 *  camera asked by name (souls#6306) carries it, `<id>.<camera>.webm`, beside the fixed camera's `<id>.webm`. */
export const clipFileOf = (record, camera = null) => `${createHash('sha256').update(`clip ${record}`).digest('hex').slice(0, 16)}${camera ? `.${camera}` : ''}.webm`;

/**
 * Removes the oldest made pictures and clips until the rest fit the limit; `keep` (the record or the file just made) is
 * never removed. Deletes only this index's own files in the Soul's `recordings/` folder. Answers how many went.
 */
export function prune(soulDir, index, keep = null) {
  index.clips ??= [];
  let used = [...index.items, ...index.clips].reduce((n, r) => n + r.bytes, 0), removed = 0;
  for (const r of [...index.items, ...index.clips].sort((a, b) => String(a.made).localeCompare(String(b.made)))) {
    if (used <= index.limitBytes) break;
    if (r.record === keep || r.file === keep) continue;
    try { unlinkSync(join(recordingsDir(soulDir), r.file)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    index.items = index.items.filter((x) => x !== r);
    index.clips = index.clips.filter((x) => x !== r);
    used -= r.bytes; removed++;
  }
  return removed;
}

/** What the page and `recordings` show: on or off, the limit, what is kept. A picture or clip whose file is gone is not listed. */
export function summaryOf(index, soulDir = null) {
  const there = (rows) => (soulDir ? rows.filter((r) => existsSync(join(recordingsDir(soulDir), r.file))) : rows);
  const items = there(index.items), clips = there(index.clips ?? []);
  return {
    on: index.on, limitBytes: index.limitBytes, usedBytes: [...items, ...clips].reduce((n, r) => n + r.bytes, 0),
    items: items.map(({ record, at, place, name, made, bytes, drawnUs }) => ({ record, at, place, name: name ?? null, made, bytes, drawnUs: drawnUs ?? null })),
    ...(clips.length ? { clips: clips.map(({ record, at, place, name, made, bytes, drawnUs, seconds, fps, size, file, camera, asked }) => ({ record, at, place, name: name ?? null, made, bytes, drawnUs: drawnUs ?? null, seconds, fps, size, file, camera: camera ?? 'fixed', ...(asked ? { asked } : {}) })) } : {}),
    ...(index.lastRefusal ? { lastRefusal: index.lastRefusal } : {}), ...(index.unreadable ? { unreadable: true } : {}),
  };
}

/** A kept picture's bytes, or null. */
export function pictureOf(soulDir, record) {
  const r = readRecordings(soulDir).items.find((x) => x.record === record);
  if (!r) return null;
  try { return statSync(join(recordingsDir(soulDir), r.file)).isFile() ? readFileSync(join(recordingsDir(soulDir), r.file)) : null; } catch { return null; }
}
