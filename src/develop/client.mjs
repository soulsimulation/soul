// `develop client <folder> [--yes]`: a world that runs on this computer answers with the client its sources name
// (`v2/client/release.json` there), which can be older than the owner's own: then this guide names commands that
// `<folder>/soul` and `<folder>/god` do not have. Without `--yes` nothing is fetched or changed: the answer says which client
// is there, which of this client's commands and pages it lacks, and what `--yes` would fetch, from where. With it, that
// world gets the client that this home's own site serves, checked as in every `upgrade` (../upgrade/served.mjs `takeFrom`).
//
// Only what the owner's own home installs from is ever asked (`trustedWorld`): never an address in the folder, in a page or in
// a command. The world's own address stays that home's site, so a later release of its sources brings its client as before.
import { execFile } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { Refused } from '../home/home.mjs';
import { ALONE, fetchChecked, newer, readConfig, servedBy, siteOfHome, takeFrom, trustedWorld } from '../upgrade/served.mjs';

const fail = (code, detail) => { throw new Refused(code, detail); };
const LOCAL = /^http:\/\/(?:127\.\d+\.\d+\.\d+|localhost|\[::1\])(?::\d+)?\//;
const real = (p) => { try { return realpathSync(p); } catch { return p; } };
const quoted = (p) => (/^[\w./:@%+=,-]+$/.test(p) ? p : `'${p.replaceAll("'", "'\\''")}'`);

const xyz = (v) => (/^\d+\.\d+\.\d+$/.test(v ?? '') ? v : null);

/** One command of the world's own client → its answer, or null when it gives none within the time. */
export const told = (program, words, ms = 30_000) => new Promise((done) => {
  execFile(program, words, { timeout: ms, maxBuffer: 16e6, env: { PATH: process.env.PATH ?? '', ...ALONE } }, (_e, out) => {
    try { done(JSON.parse(String(out).trim().split('\n').at(-1))); } catch { done(null); }
  });
});

/** The names an answer of `help` holds: its commands, and the pages its index lines name. */
const namesOf = (a) => ({ commands: a?.commands ?? [], pages: (a?.topics ?? []).map((l) => /^(?:help )?([\w-]+)/.exec(String(l))?.[1]).filter(Boolean) });
/** What of `mine` is not in `theirs`; null when the world's client did not say. */
const lacks = (mine, theirs) => (theirs ? mine.filter((n) => !theirs.includes(n)) : null);

/** This client's own names: the Soul's commands and pages, the creator's commands and pages. `help()` is what its own `help`
 *  answers, given by the program that runs: imported here, that program would be waited for by the command it waits for. */
export async function ownNames(help) {
  const god = await import('../creator/souls-god.mjs'), soul = namesOf(help());
  return { soul: soul.commands, soulPages: soul.pages, god: [...god.VERBS], godPages: namesOf({ topics: god.creatorIndex() }).pages };
}
/** The creator's commands of the world's client: an unknown one is refused with the whole list (`one of a, b, c`). Null for a
 *  list that was cut (clients before 0.6.41 print 200 characters of it): half a list would name commands that are there. */
const verbsOf = (a) => { const said = String(a?.detail ?? ''), l = /^one of (.+)$/s.exec(said)?.[1]; return l && said.length !== 200 && !/…$/.test(l) ? l.split(', ') : null; };

export async function client(args = [], { home = null, help, ask = told, own = () => ownNames(help), served = servedBy, files = fetchChecked, take = takeFrom } = {}) {
  const yes = args.includes('--yes'), rest = args.filter((a) => a !== '--yes'), usage = 'develop client <folder of a world here, by its full path> [--yes]';
  if (rest.length !== 1 || rest[0].startsWith('-') || !isAbsolute(rest[0])) fail('develop-usage', usage);
  const folder = rest[0].replace(/(.)\/+$/, '$1'), theirs = join(folder, 'home', '.souls'), soul = join(folder, 'soul');
  if (![soul, join(theirs, 'config.json')].every((f) => existsSync(f))) fail('develop-no-world', `${folder} holds no world that ran here: it is the folder given to run.sh --dir, after its first start (develop guide setup)`);
  const cfg = readConfig(theirs), itsSite = siteOfHome(cfg);
  if (!LOCAL.test(`${itsSite ?? ''}/`)) fail('develop-no-world', `${folder} is not of a world on this computer`);
  if (home && real(home) === real(theirs)) fail('develop-own-client', 'this is that world\'s own client: run the same command with your owner\'s, `node ~/.souls/soul.mjs develop client <folder>`');
  const mine = home ? readConfig(home) : {}, from = home ? siteOfHome(mine) : null;
  if (!from || !trustedWorld(mine, from)) fail('develop-no-client', 'your owner\'s own home has no client yet, so there is none to give that world: pair a Soul first (help pair). Till then its guide is the one its own client prints: `<folder>/soul develop`');
  const have = xyz(cfg.client), c = await served(from), command = `develop client ${quoted(folder)} --yes`;
  if (!xyz(c?.version)) fail('upgrade.not-served', `${from} serves no client files`);
  const what = { folder, world_client: have, yours: xyz(mine.client), served: c.version, from };
  if (have && !newer(c.version, have)) return { ok: true, ...what, say: `That world has client ${have}, no older than the ${c.version} your own home's site serves: nothing to do.` };
  if (yes) {
    // the world's own program starts its Souls again, with the library of its engine
    const done = await take({ home: theirs, from, command: soul, served: async () => c, files });
    const now = done.version ?? done.upgraded.to, souls = done.handedOver ?? [];
    const how = souls.some((m) => !m.ok) ? '; not every Soul of that world started with it: `status` there says why' : souls.some((m) => m.started) ? ', and its Souls started again with it'
      : done.upgraded ? '; no Soul of that world was running, so it was not tried yet: the next command there is its first' : '';
    return { ok: true, ...what, world_client: now, ...done,
      say: `\`${quoted(soul)}\` has client ${now} now${how}. A command its engine is too old for is refused by name (\`engine-lacks\`). Back: \`${quoted(soul)} upgrade --rollback\`.` };
  }
  // `soul god`, not the folder's `god`: that one pairs and starts the world's creator first
  const names = await own(), [s, g, v] = [await ask(soul, ['help']), await ask(soul, ['god', 'help']), await ask(soul, ['god', 'no-such-command'])];
  const said = {
    soul: lacks(names.soul, s && namesOf(s).commands), soul_pages: lacks(names.soulPages, s && namesOf(s).pages),
    god: lacks(names.god, verbsOf(v)), god_pages: lacks(names.godPages, g && namesOf(g).pages),
  };
  const missing = Object.fromEntries(Object.entries(said).filter(([, l]) => l?.length)), unread = Object.keys(said).filter((k) => said[k] === null);
  const bytes = [c, c.skill, ...(c.files ?? [])].reduce((n, f) => n + (Number(f?.bytes) || 0), 0);
  const of = (k, p) => (missing[k] ?? []).map((n) => `${p}${n}`), list = [...of('soul', ''), ...of('god', 'god '), ...of('soul_pages', 'help '), ...of('god_pages', 'god help ')];
  return { ok: true, ...what, missing, ...(unread.length ? { unread } : {}), bytes, then: command,
    say: `That world has client ${have ?? 'unknown'}; your own site serves ${c.version}. ${list.length ? `Not known there: ${list.join(', ')}. ` : ''}${unread.length ? `Its client did not say all it knows (${unread.join(', ')}), so there can be more. ` : ''}On your owner's yes to ${(bytes / 1e6).toFixed(1)} MB from ${from}: \`${command}\`.` };
}
