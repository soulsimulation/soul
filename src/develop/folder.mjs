// `develop folder [--in <folder>]` (soulsimulation/soulsimulation#8641): the one folder a rehearsal lives in, and every
// line of it written out with that folder's real path. An app that runs an agent on a list of allowed commands cannot
// read a line with a computed part (`$R`, `export`, `$(...)`, `cd … && git …`) and refuses it: a fresh agent met that on
// the guide's own lines. It makes the folder with two in it, `home` and `tmp`, and in `home` the rehearsal's
// Souls home, kept to itself (../home/home.mjs makeTestHome), and nothing else; the lines are the owner's to allow.
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { proxySettings } from '../home/fetch.mjs';
import { Refused, makeTestHome } from '../home/home.mjs';

const REPO = 'https://github.com/soulsimulation/soul.git', WORLD = 'https://github.com/soulsimulation/soulsimulation.git';
const real = (p) => { try { return realpathSync.native(p); } catch { return resolve(p); } };
/**
 * The nearest Souls home in `dir` or a folder above it, or null: what a client run there would take for its own
 * (../home/home.mjs findHome). `person` is a folder whose own `.souls` does not count: on Windows the temporary folder
 * lies in the person's own folder, and the tests are kept from that home already (test/guard.mjs).
 */
export function homeAbove(dir, person = null) {
  for (let at = real(dir); ; at = dirname(at)) {
    if (at !== person && existsSync(join(at, '.souls'))) return join(at, '.souls');
    if (dirname(at) === at) return null;
  }
}
/** A word as a shell takes it whole: plain as it is, else in single quotes. */
const word = (w) => (/^[\w./:@=,+-]+$/.test(w) ? w : `'${w.replaceAll('\'', '\'\\\'\'')}'`);

/** Where a folder is made with no place named: short, as a world's socket path has a limit, and in no one's folder. */
export const SHORT = '/tmp';

export function folder(args, { env = process.env, platform = process.platform, node = process.execPath, short = SHORT, temp = tmpdir() } = {}) {
  const inside = args[0] === '--in' && args.length === 2 ? args[1] : null;
  if (args.length && !inside) throw new Refused('develop-usage', 'develop folder [--in <folder>]');
  // An app's sandbox may refuse the first and give its commands a temporary folder of their own (TMPDIR): that is the second.
  const usual = platform === 'win32' ? [temp] : [short, temp];
  const person = platform === 'win32' && !inside ? real(userInfo().homedir ?? homedir()) : null;
  const another = inside ? `without --in it is made in ${usual.join(' or ')}` : 'name another with --in <folder>, outside every folder that holds a .souls, or ask your owner to allow one of these';
  let R = null;
  const no = [];
  for (const place of inside ? [resolve(inside)] : usual) {
    const home = homeAbove(place, person);
    if (!existsSync(place) || !statSync(place).isDirectory()) no.push(`${place} is not a folder`);
    else if (home) no.push(`${place} lies under a folder that holds a Souls home (${home}), and a client started there would take it for its own`);
    else {
      let made = null;
      try { made = mkdtempSync(join(place, 'souls-rehearsal.')); for (const d of ['home', 'tmp']) mkdirSync(join(made, d)); makeTestHome(join(made, 'home', '.souls')); R = made; break; } catch (e) {
        no.push(`${place} cannot be written here (${e.code ?? e.message})`);
        if (made) try { rmSync(made, { recursive: true, force: true }); } catch { /* a sandbox that lets a folder be made and nothing in it */ }
      }
    }
  }
  if (!R) throw new Refused('develop-folder-place', `${no.join('; ')}: ${another}`);
  const at = (...p) => word(join(R, ...p)), soul = at('soul');
  // Only what a run needs: no token, no ssh agent of the shell it is typed in.
  const kept = ['env', '-i',`PATH=${[...new Set([dirname(node), '/usr/bin', '/bin'])].join(delimiter)}`, `HOME=${join(R, 'home')}`, `SOULS_HOME=${join(R, 'home', '.souls')}`, `TMPDIR=${join(R, 'tmp')}`, 'BRAIN_MODE=fake'].map(word).join(' '), clean = `${kept} node`;
  const proxy = Object.keys(env).some((k) => /^https?_proxy$/i.test(k) && env[k]) ? 'env NODE_USE_ENV_PROXY=1 ' : '';
  // The second Soul's client asks a real world, so its lines carry the owner's proxy and its certificate
  // (../home/fetch.mjs). The tests' lines do not: they ask only this computer, and a proxy would stand in their way.
  // An address that may hold a login is not printed: the line names its variable, for the shell to fill in.
  const settings = proxy ? { NODE_USE_ENV_PROXY: '1', ...proxySettings(env) } : proxySettings(env);
  // One written by mistake into the settings beside it is named too (an `@`); a certificate's path may hold one.
  const hidden = Object.keys(settings).filter((k) => (/^https?_proxy$/i.test(k) ? !/^https?:\/\/[\w.:[\]-]+\/?$/.test(settings[k]) : /^(?:no_proxy|NODE_USE_ENV_PROXY)$/i.test(k) && settings[k].includes('@')));
  const through = Object.entries(settings).map(([k, v]) => ` ${hidden.includes(k) ? `${k}="$${k}"` : word(`${k}=${v}`)}`).join('');
  const client = `${kept}${through} node ${at('soul', 'src', 'cli', 'souls.mjs')}`;
  return {
    ok: true, folder: R, made: 'this folder with two in it: tmp, empty, and home, with a Souls home kept to itself (its file this-home-only: daemons, reap and doctor there reach no other home\'s clients); nothing is fetched or run',
    first: 'the claim, for a change meant for everyone: posted, or your owner clearly said not to post it (develop guide claim). A change they keep here needs none',
    yes: 'each line below waits for your owner\'s compute yes (develop, rule 2): the clone (about 14 MB), the install and the kit (about 90 MB), files changed in this folder, the tests',
    lines: [
      ['clone main', `git clone --depth 1 --branch main ${REPO} ${soul}`],
      ['install', `npm --prefix ${soul} --cache ${at('npm')} install --ignore-scripts`],
      ['the world kit', `${proxy}node ${at('soul', 'tools', 'kit.mjs')} fetch`],
      ['a branch', `git -C ${soul} switch -c <short-name>`],
      ['a name for the commits', `git -C ${soul} config user.name nobody`],
      ['and an address', `git -C ${soul} config user.email nobody@example.invalid`],
      ['tests by name', `${clean} ${at('soul', 'tools', 'test.mjs')} <files>`],
      ['the whole check, only if you like: the pull request\'s jobs run it (3 to 5 min here)', `${clean} ${at('soul', 'tools', 'test.mjs')} --no-world`],
      ['a second Soul: ask for it', `${client} pair <world> --name <Name>`],
      ['start it, once approved', `${client} start`],
      ['anything else it does, `quit` last', `${client} <command>`],
      ['the world side too, for a change in the world, a thing in it or its engine (34 MB to download, 175 MB on disk; develop guide engine)', `git clone --depth 1 --branch main ${WORLD} ${at('world')}`],
      ['take it all down', `rm -rf ${word(R)}`],
    ].map(([what, run]) => ({ what, run })),
    say: 'Run each line you need as it is written, one at a time: the paths are written out so that an app that checks commands can read them.',
    ...(hidden.length ? { proxy: `The second Soul's lines name ${hidden.join(' and ')} and do not print it, since it may hold a login: run them in a shell that has it set. An app that refuses a line with a \`$\` in it needs your owner to allow these.` } : {}),
  };
}
