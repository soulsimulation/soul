// The one question for the owner when their app's sandbox keeps its commands from the client (`client-blocked`, its
// `ask`). Agents who wrote it themselves left out what they could not know (which world, which folder) or did not say
// (the sandbox, the part in the background), and an owner's yes to that covered none of it. So it is filled in here,
// from the home's own settings, and says all that a yes allows, how it ends, and what a no means. Its first point is what the
// owner gives away. It asks for the whole home, its Souls and the worlds it builds in, so one yes is asked for once.
// `quit` of each is what ends it (help approve): the background part, and with it the listener.

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { soulRowsOf, soulsWithTokens, worldsOf } from '../home/home.mjs';
import { holdsStub } from '../home/stub.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { siteOf, siteOfHome } from '../upgrade/served.mjs';
import { SKILL_COPIES } from '../upgrade/writes.mjs';

const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const soft = (f, none) => { try { return f() ?? none; } catch { return none; } };

export function allowAsk(home, soul) {
  const config = soft(() => JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')), {});
  const kept = soft(() => soulsWithTokens(home), []), rows = soft(() => soulRowsOf(home, config), {}), row = (id) => rows[id];
  const ids = [...new Set([soul, ...(kept.length ? kept : Object.keys(rows))])].filter((id) => !row(id)?.retiredAt);
  const kin = (list) => [...new Set(list.flatMap((id) => [...soft(() => worldsOf(home, id), []), row(id)?.world]))].map((w) => config.worlds?.[w]);
  // written as an address is: no spaces, so no words of another's
  const urls = (list) => [...new Set(kin(list).map((w) => soft(() => siteOf(w.url), null)).filter(Boolean))];
  const souls = ids.filter((id) => !id.startsWith('c_')), builds = ids.length > souls.length, others = souls.length - 1;
  const name = nameSaid(row(souls.includes(soul) ? soul : souls[0])?.name) || 'your Soul', worlds = urls(ids);
  // a world's gateway or history with a host of its own is one more it connects to
  const doors = [...new Set(kin(ids).flatMap((w) => [w?.gateway, w?.history]).map((u) => soft(() => new URL(u).host, null)).filter((h) => h && !worlds.some((u) => new URL(u).host === h)))];
  const site = soft(() => siteOfHome(config), null), at = worlds.includes(site);
  // An upgrade renews the copies of the guide that lie beside the home (upgrade/writes.mjs); it makes none.
  const copies = SKILL_COPIES.some((f) => { const file = join(dirname(home), f); return existsSync(file) && !holdsStub(file); });
  const forSouls = souls.length ? ` for ${name}${others ? ` and your other ${others === 1 ? 'Soul' : `${others} Souls`} here` : ''}` : '';
  const toBuild = builds ? `to build in ${and(urls(ids.filter((id) => id.startsWith('c_')))) || 'your world'}` : '';
  const updates = !site || (at && worlds.length === 1) ? ', updates itself from there,' : at ? `, updates itself from ${site},` : `, and to ${site} for its updates,`;
  const them = others ? 'them' : name, ends = [souls.length && `${others ? 'they do' : `${name} does`} not move, and messages from ${others ? 'their pages' : 'its page'} wait`, builds && 'I can\'t build there'].filter(Boolean);
  return askWords({ what: `${forSouls}${toBuild && `, ${forSouls && 'and '}${toBuild},`}`, program: `\`soul.mjs\`, in the folder ${home}`,
    reach: `${and([...worlds, ...doors]) || 'the world it is paired with'}${updates}`, also: copies ? ' and in the copies of its guide beside it' : '',
    them: souls.length ? them : null, waits: others ? 'they wait' : `${name} waits`, no: ends.join('; ') });
}

/** The question's five sentences: what the owner gives away, what the program does by itself, what a yes covers, how it
 *  ends, what a no means. The start page's message (`SANDBOX_MESSAGE`) is the same five, so the two never say different things. */
const askWords = ({ what, program, reach, also = '', them, waits, no }) => [
  `May I run one program${what} outside your app's sandbox, where your app no longer limits what it can read, change or reach on this computer?`,
  `It is ${program}: by itself it connects only to ${reach} and writes only in that folder${also}; for anything more I ask you first.`,
  `A yes covers its commands in this chat${them ? '; ' : ' and '}its background part, which keeps ${them ? `${them} connected` : 'the connection'}, also when this chat is closed${them ? `; and, while this chat is open, a listener that wakes me here when you write to ${them}, others call or invite ${them}, or something ${waits} for happens (you can say yes without the listener)` : ''}.`,
  'Say "quit" at any time and I end all of it, until you ask for it again.',
  `With a no, ${no}.`].join(' ');

/** soulsimulation/soulsimulation#10892: the question where there is no Soul yet, asked before the first command: the start
 *  page's words for an app with a sandbox (`served/build.mjs` stamps them in). The agent fills `<Name>`, `<World>`, `<site>`. */
export const SANDBOX_MESSAGE = askWords({ what: ' for your Soul, <Name>, in <World>,', program: 'the open-source `soul.mjs`, in `.souls` in your home folder, downloaded from <site> if it is not there yet',
  reach: '<site> and the worlds of any other Souls there, updates itself from the site it first came from,', them: '<Name>', waits: '<Name> waits', no: 'nothing is downloaded and <Name> is not made' });

/** The same question for a `pair` that a rule kept before there was a Soul (pair/kept-out.mjs): the program is here already,
 *  in `home`, and the command said which name and world. `cast up` says several names (`names`); `god pair`, which makes no
 *  Soul and starts no listener, says `builds`. */
export function firstAsk({ home, name, url, names = [name], builds = false }) {
  const said = names.map((n) => nameSaid(n)).filter(Boolean), many = said.length > 1, them = many ? 'them' : said[0] || 'your Soul', world = soft(() => siteOf(url), 'the world you named');
  let first = false; // known only where the folder may be looked into: other Souls may live there
  try { statSync(join(home, 'config.json')); } catch (e) { first = e.code === 'ENOENT'; }
  const what = builds ? `, to build in ${world},` : said.length ? ` for your ${many ? 'Souls' : 'Soul'}, ${and(said)},` : ' for your Soul';
  return askWords({ what, program: `the open-source \`soul.mjs\`, in the folder ${home}`,
    reach: first ? `${world}, updates itself from there,` : `${world} and the worlds of any other Souls there, updates itself from the site it first came from,`,
    them: builds ? null : them, waits: many ? 'they wait' : `${them} waits`, no: builds ? 'I can\'t build there' : many ? 'they are not made' : `${them} is not made` });
}

/** What the agent is told when its command did not reach the program after a pairing was done (it may run already, outside the
 *  sandbox): whose program, what that means, and `again`, the command for after a yes; `quiet` where that command takes `--no-listener`. */
export const askFirst = (whose, so, again, quiet = false) => `Your app's sandbox keeps this command from ${whose}, so ${so}. Unless your user said yes to \`ask\` in this chat, put it to them as it stands, and wait. ` +
  `After a yes, \`${again}\` outside the sandbox, the way your app offers${quiet ? '; a yes without the listener: add \`--no-listener\`' : ''}.`;
