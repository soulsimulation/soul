// The creator's `uploads` (souls#6471): the world's files and its quota, one removed by hash, or every one that neither
// a kind nor the world's recorded past uses cleared at once. Which those are the world's own server says, a file at a
// time (`use`: now, past, maybe, unused, unknown), and it checks again at each removal; this only asks. A file that only
// the past shows stays, so that a replay of weeks ago still has its models, and so does a picture (`maybe`), which a
// frame may show by its address: the answer says how many of each and how big.

const usage = (detail) => Object.assign(new Error(detail), { code: 'usage' });
const HOW = 'uploads | uploads clear | uploads remove <hash, 1220 and 64 hex digits, as uploads lists it> [--anyway]';

/** What the words after `uploads` ask: `{ req }` for the daemon, or `{ clear: true }`. */
export function uploadsOf(words) {
  if (words.length === 0) return { req: { op: 'uploads' } };
  if (words.length === 1 && words[0] === 'clear') return { clear: true };
  const anyway = words.length === 3 && words[2] === '--anyway';
  if (words[0] !== 'remove' || !/^1220[0-9a-f]{64}$/.test(words[1] ?? '') || words.length !== (anyway ? 3 : 2)) throw usage(HOW);
  return { req: { op: 'uploads', remove: words[1], ...(anyway ? { anyway: true } : {}) } };
}

/** How long one request may take, ms: the daemon itself gives the world's server 15 s. */
const WITHIN = 20_000;
const total = (rows) => ({ files: rows.length, megabytes: Math.round(rows.reduce((n, u) => n + u.bytes, 0) / 10_000) / 100 });

/** Removes every file the world's server calls unused, one by one, and says what it left and why. `ask` is one request
 *  to the daemon. A file found in use meanwhile is left; any other refusal ends the run, with what was removed till then. */
export async function runClear(ask) {
  const list = await ask({ op: 'uploads' }, WITHIN);
  if (list.ok === false) return list;
  const of = (use) => list.uploads.filter((u) => u.use === use);
  if (list.past_files === undefined) return { ok: false, code: 'uploads.use-unknown', detail: 'this world\'s server does not say which files are unused; nothing was removed' };
  const removed = [];
  let past = of('past'), pictures = of('maybe'), ended = null;
  for (const u of of('unused')) {
    const said = await ask({ op: 'uploads', remove: u.hash }, WITHIN);
    if (said.ok !== false) removed.push(u);
    else if (said.code === 'upload.in-past') past = [...past, u];
    else if (said.code === 'upload.maybe-used') pictures = [...pictures, u];
    else if (said.code !== 'upload.in-use' && said.code !== 'upload.unknown') { ended = said; break; }
  }
  const kept = { kept_for_the_past: total(past), ...(pictures.length ? { pictures_kept: total(pictures) } : {}), ...(of('unknown').length ? { not_known_yet: total(of('unknown')) } : {}) };
  return { ...(ended ?? { ok: true }), removed: total(removed), ...kept };
}
