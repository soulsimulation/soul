// soulsimulation/soulsimulation#11663: a creator's look at the inside of a house, as the page finds it (`v2.capture.inside`: which storeys and
// rooms there are, what stands in each, and where the camera goes for each picture): a room cut open from above and from its door, a house
// from outside and storey by storey, cut open from above. All pictures come from one load of the page and are one sheet.

import { cleanName, nameSaid } from '../soul/clean.mjs';

const fail = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });
/** A sheet is this wide, px, unless `--size` says another width; its pictures are 4 to 3. */
export const SHEET_WIDE = 1920;
/** A picture waits this long at most for models still coming, ms. */
export const MODELS_WITHIN = 8000;
/** How many pictures lie beside each other. */
export const across = (n) => (n <= 1 ? 1 : n <= 4 ? 2 : 3);

/** Runs in the page: how many of the models it has asked for are still coming. */
const COMING = () => Object.keys(globalThis.__assetTimes ?? {}).filter((file) => !['done', 'failed'].includes(globalThis.__assetStages?.[file])).length;
/** Runs in the page: the pictures inside of `name`, null for what has none, `undefined` for a page from before them. */
const INSIDE = (name) => { const c = globalThis.v2?.capture; return typeof c?.inside === 'function' ? c.inside(name) : { old: true }; };

/** Until no model is still coming, twice in a row, or `within` is over; answers how many are. */
export async function arrived(page, within = MODELS_WITHIN, wait = (ms) => new Promise((r) => setTimeout(r, ms))) {
  const until = Date.now() + within;
  for (let still = false; ;) {
    const n = await page.evaluate(COMING);
    if (!n && still) return 0;
    if (Date.now() > until) return n;
    still = !n;
    await wait(120);
  }
}

/** What stands in a room, for the answer: `{ id, name, holds, souls }`, the names the world's, cleaned. */
const roomSaid = (r) => ({ id: String(r.id).replace(/\.(\d+)$/, '-$1'), name: cleanName(r.name, 64), holds: Object.fromEntries(Object.entries(r.holds).map(([k, n]) => [cleanName(k, 64), n])), ...(r.souls ? { souls: r.souls.map((s) => cleanName(s, 64)) } : {}) });

/** The pictures (PNG, each with what it `shows`) as one sheet, laid out by the browser at hand. */
async function sheet(page, shots, wide, tall, out) {
  const blank = await page.context().newPage(), n = across(shots.length), text = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  try {
    await blank.setViewportSize({ width: wide * n, height: (tall + 34) * Math.ceil(shots.length / n) });
    await blank.setContent(`<body style="margin:0;background:#fff;display:grid;grid-template-columns:repeat(${n},${wide}px);font:18px/34px sans-serif;color:#111">${shots
      .map((s) => `<div><div style="height:34px;padding:0 10px;white-space:nowrap;overflow:hidden">${text(s.shows)}</div><img style="display:block" width="${wide}" height="${tall}" src="data:image/png;base64,${s.png.toString('base64')}"></div>`).join('')}</body>`, { waitUntil: 'load' });
    const jpeg = /\.jpe?g$/i.test(out);
    await blank.screenshot({ path: out, type: jpeg ? 'jpeg' : 'png', ...(jpeg ? { quality: 88 } : {}) });
  } finally { await blank.close().catch(() => {}); }
}

/**
 * The look at `o.name` inside, on a page that has drawn the world: the sheet written to `out`, and the answer's own part. Null when it is
 * no room and no house, so that it is looked at as anything else is; `closed` alone, when it is one that cannot be cut open. `o.inside`: the room from its door alone. `settle(page)` lets a camera's
 * move draw; `outside(page)` puts the camera on the house as a look always did.
 */
export async function lookInside(page, o, { out, settle, outside, wait, noCard = false }) {
  let found = await page.evaluate(INSIDE, o.name);
  if (found?.old || !found) {
    if (!o.inside) return null;
    throw found ? fail('look-inside.old-page', 'this world\'s page is from before pictures of the inside of a house; look without --inside shows it from outside')
      : fail('look-inside.no-room', `${nameSaid(o.name)} is no room, or nothing here has that name: --inside takes a room`);
  }
  const rooms = found.storeys.flatMap((s) => s.rooms);
  // storeys read off what is drawn, with no room on record: a house that is one model, or a solid tower whose parts lie on each
  // other. It is looked at whole, as any thing is; `--inside` cuts it open
  const model = rooms.length > 0 && rooms.every((r) => String(r.id).includes('#'));
  if (model && !o.inside) return null;
  if (o.inside && !found.room && !model) throw fail('look-inside.no-room', found.closed ? `${nameSaid(o.name)} cannot be shown from the inside: ${found.closed}` : `${nameSaid(o.name)} is a house: --inside takes one of its rooms`, rooms.length ? { choices: rooms.slice(0, 24).map((r) => roomSaid(r).name) } : {});
  if (o.inside && !model && !found.views.some((v) => v.from)) throw fail('look-inside.no-stand', `there is no place at the door or in a corner of ${nameSaid(o.name)} where a camera sees the room; look without --inside shows it cut open from above`);
  // what cannot be cut open is looked at from all its sides, as anything else is, and the answer says so
  if (!found.views.length) return { closed: `it can't be cut open: ${cleanName(found.closed ?? 'no storey was found in it', 200)}` };
  // a room is itself; a house is its outside too
  const pick = found.views.map((v, k) => [v, k]).filter(([v]) => !o.inside || model || v.from).map(([, k]) => k), many = pick.length + (found.room ? 0 : 1);
  const wide = Math.floor((o.sheet ?? (noCard ? SHEET_WIDE * 2 / 3 : SHEET_WIDE)) / across(many)), tall = Math.round(wide * 0.75);
  const shots = [];
  let coming = 0, at = null;
  const take = async (shows) => { await settle(page); coming = Math.max(coming, await arrived(page, MODELS_WITHIN, wait)); shots.push({ shows, png: await page.screenshot({ type: 'png' }) }); };
  try {
    await page.setViewportSize({ width: wide, height: tall });
    await settle(page);
    if (!found.room) { await outside(page); await take('outside'); }
    // asked again: the pictures are now of another shape, and what moves may have moved
    found = await page.evaluate(INSIDE, o.name) ?? found;
    for (const k of pick) { if (!await page.evaluate((i) => globalThis.v2.capture.view(i), k)) continue; await take(found.views[k].shows); }
    at = await page.evaluate(() => globalThis.v2?.director?.t ?? null);
  } finally { // the page may be kept for the next look: its camera is let go, its size is as it was
    await page.evaluate((i) => globalThis.v2.capture.view(i), -1).catch(() => {});
    if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] }).catch(() => {});
  }
  await sheet(page, shots, wide, tall, out);
  const door = found.views.find((v) => v.from), unseen = (door?.unseen ?? []).map((s) => cleanName(s, 64));
  return { spot: found.spot, shows: shots.map((s) => s.shows),
    ...(found.room ? { room: roomSaid(found.storeys[0].rooms[0]), ...(unseen.length ? { [door.from === 'corner' ? 'not_seen_from_the_corner' : 'not_seen_from_the_door']: unseen } : {}) } : { storeys: found.storeys.map((s) => ({ storey: s.storey, rooms: s.rooms.map(roomSaid) })) }),
    ...(coming ? { note: `${coming} model${coming === 1 ? ' was' : 's were'} still coming: something may be missing in the picture` } : {}), at };
}
