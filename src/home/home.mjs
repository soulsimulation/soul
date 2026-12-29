// The home on the owner's machine (Engine v2 R6, #2700), ported from tools/world-launcher/soul/home.mjs as far as
// the resident daemon needs it. The layout is unchanged:
//
//   .souls/config.json        worlds by key: `{ worlds: { <key>: { url, gateway, history } } }`; `gateway` is a v2 world's
//                             agents' socket (`ws://<host>/v2/ws`, I1), `history` where its public history is served
//                             (V9's `h/<world>/<lineage>/`, for R16's `history`)
//   .souls/credentials.json   mode 0600, the only file that holds a token: `{ souls: { <id>: { <key>: { token } } } }`
//   .souls/souls/<id>/runtime/ the daemon's lock, its log, its state (cursor, sequences) and its socket
//
// A token is read here and handed to the daemon in memory. It never goes into an argument, an environment variable,
// a log line, an error or any file but credentials.json.

import { existsSync, mkdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { heldNote, readHeld } from './held.mjs';
import { cleanName } from '../soul/clean.mjs';
import { slugOf } from './world-key.mjs';

export const HOME_NAME = '.souls';
export const CREDENTIALS = 'credentials.json';
// A Soul's local id is `s_<scope hex>-<n>`; a world creator's (G7, #2796) is `c_<scope hex>-<n>`.
const SOUL_ID = /^[sc]_[A-Za-z0-9_-]+$/;
// A Unix socket's path is at most 104 bytes on macOS and 108 on Linux, its terminator included.
const SOCKET_MOST = 100;
const SOCKET = 'daemon.sock';

/** A refusal, by name. Its message never holds a token. */
export class Refused extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail}`);
    this.code = code;
  }
}

const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };

/** What a new home's `.gitignore` holds (0.133 Q2): everything, so a home made inside a repository is never committed. */
export const HOME_GITIGNORE = '# A Souls home: its credentials and its Souls\' own files. Never committed.\n*\n';

/** Makes home `root` when there is none, mode 0700, with a `.gitignore` that keeps all of it out of git (0.133 Q2). */
export function makeHome(root) {
  if (existsSync(root)) return;
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, '.gitignore'), HOME_GITIGNORE);
}

/** The file that keeps `daemons`, `reap` and `doctor` to the home it is in (./daemons.mjs `reachOf`). */
export const THIS_HOME_ONLY = 'this-home-only';
/** The home `root` of a rehearsal or a test, made when there is none and kept to itself: `daemons`, `reap` and
 *  `doctor` run in it reach no client of another home, the owner's among them. */
export function makeTestHome(root) {
  makeHome(root);
  writeFileSync(join(root, THIS_HOME_ONLY), '');
}

/** The commands that add to a home (a Soul, an account, a world, a Soul brought in): they never land in a home found in
 *  a parent folder (0.133 Q2). Reading a parent's home for a Soul it already has still works. */
export const ADDS = new Set(['pair', 'login', 'adopt', 'import']);

/** `--home <path>` taken out of a command's words: the home its person named, and the words without it. */
export function namedHome(argv) {
  const k = argv.indexOf('--home');
  if (k < 0) return { named: null, argv };
  if (!argv[k + 1] || argv[k + 1].startsWith('--')) throw new Refused('home-usage', '--home <path to a .souls folder>');
  return { named: argv[k + 1], argv: [...argv.slice(0, k), ...argv.slice(k + 2)] };
}

/**
 * The home: one its person names (`--home <path>`, or `SOULS_HOME`), else the nearest `.souls` folder that exists from
 * `cwd` up to `homedir` (home.mjs `findHome`), a home or one still pairing: the lookup stops there, so a client whose
 * own `.souls` is not yet approved never reaches a parent folder's. A command that adds to a home (`adds`, [`ADDS`])
 * never takes a parent folder's: it uses `cwd`'s own `.souls`, a new one when there is none (0.133 Q2: a client in a
 * folder below someone's Souls home must not write into it).
 * A served client never reaches this rule: its loader (served/loader.mjs) finds the home, one order for every command
 * and ending at the home beside the client (souls#6415), and sets SOULS_HOME. This rule is a run from the repository's.
 */
export function findHome({ cwd, env = {}, homedir, adds = false, named = null }) {
  if (named) return resolve(cwd, named);
  if (env.SOULS_HOME) return resolve(cwd, env.SOULS_HOME);
  const start = real(cwd), stop = homedir ? real(homedir) : null;
  if (adds) return join(start, HOME_NAME);
  for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, HOME_NAME))) return join(dir, HOME_NAME);
    if (dir === stop || dirname(dir) === dir) return join(start, HOME_NAME);
  }
}

/** A home's file as JSON, `{}` when there is none; one that is there and does not read is refused, never taken as empty. */
export function readJson(file) {
  try {
    return JSON.parse(readHeld(file));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    // A parser quotes what it choked on, so credentials.json's bytes never reach a message.
    throw new Refused('home-unreadable', `${file.endsWith(CREDENTIALS) ? CREDENTIALS : file} cannot be read${heldNote(e)}`);
  }
}

/** A Soul's runtime folder, made with mode 0700, and where its files are. */
export function runtimeOf(root, soul) {
  if (!SOUL_ID.test(soul ?? '')) throw new Refused('not-a-soul-id', String(soul).slice(0, 40));
  const dir = resolve(root, 'souls', soul, 'runtime');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return {
    dir,
    lock: join(dir, 'daemon.lock'),
    log: join(dir, 'daemon.log'),
    state: join(dir, 'daemon.json'),
    // K07 (#6057): the daemon's copy of the world, saved (`daemon/saved-copy.mjs`): its records and its head.
    copy: join(dir, 'copy.records'),
    copyHead: join(dir, 'copy.json'),
    // Written only when the owner quits the daemon; its next start removes it. Away restarts a daemon without it.
    quit: join(dir, 'quit.json'),
    socket: join(dir, SOCKET),
  };
}

/** What this computer's rules (an agent app's sandbox) answer to a socket they keep from a program. */
export const KEPT_FROM = ['EPERM', 'EACCES'];
/** The daemon's exit code when they keep it from listening: no wait and no other try brings it up. */
export const EXIT_KEPT_FROM = 6;

/**
 * Runs `f(path)` with a path to the socket at `socket` that a Unix socket call accepts. A path beyond about 100
 * bytes fails, so a long one is reached from its folder by its bare name: `f` must use the path at once (`listen`
 * and `connect` take it synchronously). Nothing goes to a shared folder such as /tmp, which a sandbox may forbid.
 */
export function atSocket(socket, f) {
  // #5891: Windows listens only on a named pipe, never a file path (EACCES): each socket path has its own pipe.
  if (process.platform === 'win32') return f(`\\\\.\\pipe\\souls-${createHash('sha256').update(resolve(socket)).digest('hex').slice(0, 32)}`);
  if (Buffer.byteLength(socket) <= SOCKET_MOST) return f(socket);
  const was = process.cwd();
  process.chdir(dirname(socket));
  try {
    return f(`./${basename(socket)}`);
  } finally {
    process.chdir(was);
  }
}

/** The Souls with a token in this home. */
export function soulsWithTokens(root) {
  return Object.entries(readJson(join(root, CREDENTIALS)).souls ?? {})
    .filter(([, worlds]) => Object.values(worlds ?? {}).some((w) => typeof w?.token === 'string'))
    .map(([id]) => id);
}

/** The id a Soul has today: `id`, or what an earlier one became (`aliases`, the `ids` of aliases.json). */
export const idToday = (id, aliases) => (Object.hasOwn(aliases, id) ? aliases[id] : id);
/**
 * What the home keeps of each Soul (`config.souls`: name, world, account, retiredAt), by the id it has today. An upgrade
 * leaves the row of the earlier id where it is, and later changes go to the row of today's. So today's row wins, field by
 * field, and an earlier one only fills what is missing there, whatever their order in the file.
 */
export function soulRows(config, aliases = {}) {
  const kept = Object.entries(config?.souls ?? {}).filter(([, row]) => row && typeof row === 'object'), rows = {};
  const own = kept.filter(([id]) => idToday(id, aliases) === id), earlier = kept.filter(([id]) => idToday(id, aliases) !== id).sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [id, row] of [...own, ...earlier]) {
    const now = idToday(id, aliases), to = (rows[now] ??= {});
    for (const [field, value] of Object.entries(row)) if (field !== 'id') to[field] ??= value;
    to.id = now;
  }
  return rows;
}
/** The same, read from the home at `root`. With an alias file that cannot be read, each row stands for itself. */
export function soulRowsOf(root, config = readJson(join(root, 'config.json'))) {
  let aliases = {};
  try { aliases = readJson(join(root, 'aliases.json')).ids ?? {}; } catch { /* `list` and `doctor` say so */ }
  return soulRows(config, aliases);
}

/**
 * soulsimulation/soulsimulation#8102: a pairing that takes a home from one Soul to two makes the one already here the
 * home's default in `config` (the caller writes it), unless a default is set, so a chat that ran it with no `--soul`
 * keeps running it. Call it before the new Soul's token is kept. Returns that Soul's id, or null when nothing changed.
 */
export function firstStaysDefault(root, config, id) {
  if (config.default || !id.startsWith('s_')) return null;
  const others = soulsWithTokens(root).filter((s) => s.startsWith('s_') && s !== id);
  if (others.length !== 1) return null;
  config.default = others[0];
  return others[0];
}

/** The worlds (this home's keys) where Soul `soul` holds a token. The tokens themselves are not returned. */
export function worldsOf(root, soul) {
  const worlds = readJson(join(root, CREDENTIALS)).souls?.[soul] ?? {};
  return Object.keys(worlds).filter((k) => typeof worlds[k]?.token === 'string');
}

// A served client runs unpacked from `<home>/bin/client/<version>-<digest>/` (served/loader.mjs); a checkout runs from source.
const UNPACKED = /[\\/]bin[\\/]client[\\/](\d+\.\d+\.\d+)-([0-9a-f]{16})[\\/]/;

/** #5893: the client a file of it belongs to: `{version, digest}` unpacked from a served client, both null from source. */
export function clientOf(file) {
  const m = UNPACKED.exec(String(file));
  return { version: m?.[1] ?? null, digest: m?.[2] ?? null };
}

/**
 * #5893: whether a daemon runs a client older than `current` (x.y.z). A daemon that names no client is from before
 * daemons named theirs, so older; one run from source never is, nor is any when `current` is unknown.
 */
export function outdated(client, current) {
  if (!current) return false;
  if (!client) return true;
  if (!client.version) return false;
  const x = client.version.split('.').map(Number), y = current.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
}

/**
 * souls#8099: the person's one home is `~/.souls`, its client `~/.souls/soul.mjs` inside it: one folder, which is its
 * own. So is any `.souls` that holds the client file `soul.mjs`.
 */
export const isOneFolder = (root) => basename(root) === HOME_NAME && (real(dirname(root)) === real(homedir()) || existsSync(join(root, 'soul.mjs')));
/** The folder a person sees: the one holding `.souls/`, or a SOULS_HOME itself, or the one home `~/.souls` itself. */
export const folderOf = (root) => (basename(root) === HOME_NAME && !isOneFolder(root) ? dirname(root) : root);

/**
 * souls#6347: whether credentials.json is its owner's alone, `{ok, mode, checked}`. Off Windows its mode must be 600.
 * On Windows the mode bits say nothing (Node reports 666 for any writable file, whatever it was written with): the
 * answer is `ok` and `checked: false`, and the file is kept by the owner's own profile folder, which Windows keeps
 * from other users by default. The one copy of this test in the client.
 */
export function seatIsPrivate(file, platform = process.platform) {
  const mode = statSync(file).mode & 0o777;
  return platform === 'win32' ? { ok: true, mode, checked: false } : { ok: mode === 0o600, mode, checked: true };
}

/**
 * What the daemon connects with: the world's gateway, the Soul's grant (its actor, the token's part before the
 * secret: `soul-<scope hex>-<counter>`, or a world creator's, `creator-<scope hex>-<counter>`, G7 #2796) and the
 * token. credentials.json must be private (`seatIsPrivate`).
 */
export function readSeat(root, soul) {
  const file = join(root, CREDENTIALS);
  if (!existsSync(file)) throw new Refused('no-credentials', `no ${CREDENTIALS} in this home`);
  const seen = seatIsPrivate(file);
  if (!seen.ok) throw new Refused('credentials-too-open', `${CREDENTIALS} is ${seen.mode.toString(8)}, not 600`);
  const worlds = readJson(file).souls?.[soul] ?? {};
  const key = Object.keys(worlds).find((k) => typeof worlds[k]?.token === 'string');
  if (!key) throw new Refused('no-token', `no token for ${soul}`);
  const row = readJson(join(root, 'config.json')).worlds?.[key], { gateway, history, name } = row ?? {};
  if (typeof gateway !== 'string') throw new Refused('no-gateway', `world ${key} has no gateway`);
  const token = worlds[key].token;
  const m = /^(soul|creator)-([0-9a-f]{32})-(\d+)\.[0-9a-f]{64}$/.exec(token);
  if (!m) throw new Refused('token-not-a-soul-token', `the token for ${soul} is not a Soul's or a creator's v2 token`);
  return { world: key, slug: slugOf(key, row), gateway, grant: { actor: m[1], scope: m[2], counter: BigInt(m[3]) }, token, ...(typeof history === 'string' ? { history } : {}),
    ...(typeof name === 'string' && name ? { worldName: cleanName(name, 60) } : {}) };
}
