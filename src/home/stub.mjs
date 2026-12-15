// souls#7207: a chat in any folder, in any agent app, knows the owner's Souls. `skill install` writes one small file,
// `souls/SKILL.md`, into the two folders agent apps read skills from: Claude Code's (`$CLAUDE_CONFIG_DIR/skills/` when
// that is set, as Claude Code reads it, else `~/.claude/skills/`) and `~/.agents/skills/` (Codex and the apps that read
// the shared folder). The file is a stub: its name, when to use it, and
// the one command that prints the core (`help skill`). It never changes between releases (a test holds its bytes), so
// nothing in an app's folders is ever upgraded or merged (souls#7176: upgrades by layers). It is written only on the
// owner's yes, asked once (`pending`'s `skillOffer`); `skill remove` is their no, and takes the stub away.
// The client writes nothing else outside `~/.souls`.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import nodePath, { join, resolve } from 'node:path';
import { Refused } from './home.mjs';
import { readConfig, updateConfig } from '../upgrade/served.mjs';

/** The stub, byte for byte. It names no version, no page and no command but the one. Changed only with the owner's
 *  agent in mind (souls#7915: a line addressed to a Soul by name; soulsimulation/soulsimulation#8359: anything asked of
 *  a named Soul), keeping the ones before it in `EARLIER_STUBS`. */
export const STUB = `---
name: souls
description: Controls the user's Souls, characters they own in a Souls world such as soul.game, through one program on this computer. Use when the user speaks of their Soul or Souls, of soul.game or a Souls world, or asks to make, move, check on or speak as a Soul. Also use it for a message addressed to someone by name, such as a line that opens with a name and a colon, or for anything asked of someone named; that name is likely one of their Souls, and the message is for that Soul to act on in its world.
---

Run \`node ~/.souls/soul.mjs help skill\` and follow what it prints.
`;

/** The apps' skills folders, under the person's own folder; Claude Code's moves with `CLAUDE_CONFIG_DIR`. */
export const STUB_PLACES = [
  { apps: 'Claude Code', at: ['.claude', 'skills', 'souls', 'SKILL.md'], configDir: 'CLAUDE_CONFIG_DIR' },
  { apps: 'Codex, Cursor, Gemini CLI, OpenCode, Copilot', at: ['.agents', 'skills', 'souls', 'SKILL.md'] },
];
/** The question the owner is asked once, with the app's question form; `yes` and `no` are what the agent runs. */
export const SKILL_OFFER = {
  ask: 'May I add a small Souls skill to your agent apps, one short file in each app\'s skills folder, so a chat opened in any folder knows your Souls? It never changes with an upgrade, and you can have it removed any time.',
  yes: 'skill install', no: 'skill remove',
};

/**
 * Where a place's stub is for this person: `{ file, shown, folder, via }`. When the place's app reads its folder from a
 * variable that is set and non-empty (`CLAUDE_CONFIG_DIR`), the stub is in `<it>/skills/souls/SKILL.md` and `via` names
 * the variable; otherwise under the person's own folder. `shown` (the file) and `folder` (the app's skills folder) are
 * `~/…` with `/` inside the person's folder, the full path outside.
 * `path` is node:path's posix or win32 in tests, so each machine's path shapes are checked everywhere.
 */
export function stubFile(place, { homedir, env = {}, path = nodePath }) {
  const dir = place.configDir ? env[place.configDir] : undefined;
  const file = dir ? path.resolve(dir, ...place.at.slice(1)) : path.join(homedir, ...place.at);
  const short = (f) => {
    const rel = path.relative(homedir, f);
    return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? `~/${rel.split(path.sep).join('/')}` : f;
  };
  return { file, shown: short(file), folder: short(path.dirname(path.dirname(file))), ...(dir ? { via: place.configDir } : {}) };
}
/** The other folder of an app that reads a variable: its default one, where a stub stays when the variable changed. */
const otherFile = (place, where) => (place.configDir ? stubFile(place, where) : null);
const read = (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
/** The stubs as they were before (an upgrade leaves each, as it leaves the stub; `skill install` writes the stub over it):
 *  before soulsimulation/soulsimulation#8359 named anything asked of a named Soul, and before souls#7915 named a line
 *  addressed to a Soul by name. */
const NAMED = STUB.replace(' Also use it for a message addressed to someone by name, such as a line that opens with a name and a colon, or for anything asked of someone named; that name is likely one of their Souls, and the message is for that Soul to act on in its world.', ' Also use it for a message addressed to someone by name, such as a line that opens with a name and a colon; that name is likely one of their Souls, and the message is for that Soul to act on in its world.');
const EARLIER_STUBS = [NAMED, NAMED.replace(' Also use it for a message addressed to someone by name, such as a line that opens with a name and a colon; that name is likely one of their Souls, and the message is for that Soul to act on in its world.', '')];
/** Whether `file` holds the stub, or one before it: an upgrade never writes over it (it copies the core only over
 *  copies of the core). */
export const holdsStub = (file) => { const t = read(file); return t === STUB || EARLIER_STUBS.includes(t) || EARLIER_PLACE.includes(t); };
/** souls#8099: the stubs as written before the client moved to `~/.souls`: they run `node ~/souls/soul.mjs`, which an
 *  owner may delete once its home has moved. `doctor` names them; `skill install` writes the stub over them. */
const EARLIER_PLACE = [STUB, ...EARLIER_STUBS].map((t) => t.replace('`node ~/.souls/soul.mjs help skill`', '`node ~/souls/soul.mjs help skill`'));
/** The stubs that still name `~/souls/soul.mjs`, by their file as the person sees it (`~/…`). */
export const earlierStubs = (where) => STUB_PLACES.flatMap((p) => [stubFile(p, where), otherFile(p, { homedir: where.homedir, path: where.path })])
  .filter((f, k, all) => f && all.findIndex((g) => g?.file === f.file) === k && EARLIER_PLACE.includes(read(f.file)?.replaceAll('\r\n', '\n'))).map((f) => f.shown);
/** The owner's answer to the offer: 'yes', 'no', or null when not asked yet. */
export const stubAnswer = (home) => { try { return readConfig(home).skillStub?.answer ?? null; } catch { return null; } };
const answered = (home, answer) => updateConfig(home, (c) => { c.skillStub = { answer, at: Date.now() }; });

function status(home, where) {
  return { ok: true, answer: stubAnswer(home), files: STUB_PLACES.map((p) => {
    const { file, shown, folder, via } = stubFile(p, where), text = read(file);
    return { apps: p.apps, folder, ...(via ? { via } : {}), file: shown, there: text !== null, stub: text === STUB };
  }) };
}

/** The stub names `~/.souls/soul.mjs`: it is written only by the home that client runs, `~/.souls`. */
export const isTheHome = (home, homedir, platform = process.platform) => {
  const a = resolve(home), b = resolve(homedir, '.souls');
  return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b; // Windows' folders ignore case
};
/**
 * What `pending` adds while the owner has not answered: the offer, only in the home `skill install` writes from. A home
 * in another folder is never offered it, so its owner is not asked at every `pending` for what would be refused.
 */
export const skillOffer = (home, homedir) => (stubAnswer(home) === null && isTheHome(home, homedir) ? { skill: null, skillOffer: SKILL_OFFER } : {});
function mustBeTheHome(home, homedir) {
  if (!isTheHome(home, homedir)) {
    throw new Refused('skill-not-this-home', 'the skill names ~/.souls/soul.mjs and this home is in another folder: `doctor` says how to move its Souls into ~/.souls');
  }
}

/** `skill install`, on the owner's yes: the stub in each folder, written only where it is not already. */
function install(home, where) {
  mustBeTheHome(home, where.homedir);
  const wrote = [];
  for (const p of STUB_PLACES) {
    const { file, shown } = stubFile(p, where);
    if (read(file) === STUB) continue;
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(`${file}.tmp`, STUB);
    renameSync(`${file}.tmp`, file);
    wrote.push(shown);
  }
  if (stubAnswer(home) !== 'yes') answered(home, 'yes');
  return { ...status(home, where), wrote };
}

/**
 * `skill remove`, the owner's no: the file named `souls` in each folder goes, and its folder if that leaves it empty.
 * Claude Code's other folder is cleared too (`~/.claude/skills` while `CLAUDE_CONFIG_DIR` is set), so a stub written
 * before the variable changed is not left behind.
 */
function remove(home, where) {
  const removed = [];
  const files = STUB_PLACES.flatMap((p) => [stubFile(p, where), otherFile(p, { homedir: where.homedir, path: where.path })]);
  for (const { file, shown } of files.filter((f, k) => f && files.findIndex((g) => g?.file === f.file) === k)) {
    const text = read(file);
    if (text === null || !/^---\nname: souls\n/.test(text.replaceAll('\r\n', '\n'))) continue;
    rmSync(file, { force: true });
    removed.push(shown);
    const dir = join(file, '..');
    if (existsSync(dir) && readdirSync(dir).length === 0) rmdirSync(dir);
  }
  if (stubAnswer(home) !== 'no') answered(home, 'no');
  return { ...status(home, where), removed };
}

/** `skill install | status | remove`; `env` is the one the client runs in (`CLAUDE_CONFIG_DIR`). */
export function skillCommand(home, args, { homedir, env = {} }) {
  const [sub = 'status', ...rest] = args;
  if (rest.length || !['install', 'status', 'remove'].includes(sub)) throw new Refused('skill-usage', 'skill install | skill status | skill remove');
  const where = { homedir, env };
  if (sub === 'install') return install(home, where);
  if (sub === 'remove') return remove(home, where);
  return status(home, where);
}
