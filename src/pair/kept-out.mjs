// A first pairing that this computer's rules (a chat app's sandbox) keep from the world or from its home, met before the
// card (soulsimulation/soulsimulation#10892). An agent that did not know it was in a sandbox read "check your connection" or
// "a folder you can write to", and told its owner a wrong cause. It gets the one question instead (daemon/allow-ask.mjs).

import { existsSync, readFileSync, statSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname } from 'node:path';
import { firstAsk } from '../daemon/allow-ask.mjs';
import { blocked } from '../daemon/client.mjs';
import { KEPT_FROM } from '../home/home.mjs';

/** Whether this computer refuses its programs even a connection to itself: a sandbox does, a lost connection never. Nothing leaves it. */
const inward = () => new Promise((ok) => {
  const s = createConnection({ host: '127.0.0.1', port: 9 }), end = (code) => { s.destroy(); ok(code); };
  s.setTimeout(1000, () => end(null));
  s.on('connect', () => end(null)).on('error', (e) => end(KEPT_FROM.includes(e.code) ? e.code : null));
});

/** Linux: whether this program has a network of its own with nothing in it but itself, as an app's sandbox there gives a command
 *  (bubblewrap's `--unshare-net`). A computer that is only offline still lists its cards here. `NO_CARD`: what the system itself
 *  puts into every new one. */
const NO_CARD = /^(lo|tunl0|sit0|gre0|gretap0|erspan0|ip_vti0|ip6_vti0|ip6tnl0|ip6gre0)$/;
export function aloneIn(devices) {
  const names = devices.split('\n').filter((l) => l.includes(':')).map((l) => l.split(':')[0].trim());
  return names.length > 0 && names.every((n) => NO_CARD.test(n));
}
const alone = () => { try { return process.platform === 'linux' && aloneIn(readFileSync('/proc/net/dev', 'utf8')); } catch { return false; } };

/** Whether `path`, or the nearest folder above it that is there, is this user's own to write: then a refusal is a rule's. */
function ours(path) {
  const own = (p, bits) => { const s = statSync(p); return s.uid === process.getuid() && (s.mode & bits) === bits; };
  try {
    if (existsSync(path) && !own(path, statSync(path).isDirectory() ? 0o700 : 0o600)) return false;
    let folder = dirname(path);
    while (!existsSync(folder) && dirname(folder) !== folder) folder = dirname(folder);
    return own(folder, 0o300);
  } catch { return false; }
}

/** The code by which a rule of this computer refused what `e`, or a cause of it, tried; else null. `unsure`: a name that did not
 *  resolve or a network that is not there, which is a lost connection as often. Not on Windows, whose codes mean a file held as well. */
async function ruleOf(e) {
  if (process.platform === 'win32') return { rule: null };
  for (let at = e; at; at = at.cause) {
    const one = (at.errors ?? [at]).find((x) => x?.syscall === 'connect' && KEPT_FROM.includes(x.code));
    if (one) return { rule: one.code };
    const lost = at.syscall === 'getaddrinfo' ? at : (at.errors ?? [at]).find((x) => x?.syscall === 'connect' && x.code === 'ENETUNREACH');
    if (lost) { const rule = alone() ? lost.code : await inward(); return { rule, unsure: !rule }; }
    if (typeof at.path === 'string' && [...KEPT_FROM, 'EROFS'].includes(at.code)) return { rule: ours(at.path) ? at.code : null };
  }
  return { rule: null };
}

/** What a `pair` that failed with `e` before anything was asked throws: the question, where a rule kept it; else `e`. `ask` gives
 *  the question where it is not one Soul's or a builder's (`cast up`). */
export async function keptOut(e, { home, name, url, builds, ask = () => firstAsk({ home, name, url, builds }) }) {
  const { rule, unsure } = await ruleOf(e);
  if (rule) return blocked(rule, ask());
  // a builder's guide has no such question, so it comes with the answer
  if (unsure && builds) e.ask = ask();
  if (unsure) e.message += `. If this computer is online and the address is right, your app's sandbox is likely why: put ${builds ? '`ask`' : "the start page's question for that"} to your owner${builds ? ' as it stands' : ''}, and wait`;
  return e;
}
