// The one question for the owner when their app's sandbox keeps its commands from the client (`client-blocked`, its
// `ask`). Agents who wrote it themselves left out what they could not know (which world, which folder) or did not say
// (the sandbox, the part in the background), and an owner's yes to that covered none of it. So it is filled in here,
// from the home's own settings, and says all that a yes allows, how it ends, and what a no means. Its first point is what the
// owner gives away. It asks for the whole home, its Souls and the worlds it builds in, so one yes is asked for once.
// `quit` of each is what ends it (help approve): the background part, and with it the listener.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { soulsWithTokens, worldsOf } from '../home/home.mjs';
import { holdsStub } from '../home/stub.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { siteOf, siteOfHome } from '../upgrade/served.mjs';
import { SKILL_COPIES } from '../upgrade/writes.mjs';

const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const soft = (f, none) => { try { return f() ?? none; } catch { return none; } };

export function allowAsk(home, soul) {
  const config = soft(() => JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')), {});
  const kept = soft(() => soulsWithTokens(home), []), row = (id) => config.souls?.[id];
  const ids = [...new Set([soul, ...(kept.length ? kept : Object.keys(config.souls ?? {}))])].filter((id) => !row(id)?.retiredAt);
  const urls = (list) => [...new Set(list.flatMap((id) => [...soft(() => worldsOf(home, id), []), row(id)?.world])
    .map((w) => config.worlds?.[w]?.url).filter((u) => typeof u === 'string'))];
  const souls = ids.filter((id) => !id.startsWith('c_')), builds = ids.length > souls.length, others = souls.length - 1;
  const name = nameSaid(row(souls.includes(soul) ? soul : souls[0])?.name) || 'your Soul', worlds = urls(ids);
  const site = soft(() => siteOfHome(config), null), at = worlds.find((u) => soft(() => siteOf(u), u) === site);
  // An upgrade renews the copies of the guide that lie beside the home (upgrade/writes.mjs); it makes none.
  const copies = SKILL_COPIES.some((f) => { const file = join(dirname(home), f); return existsSync(file) && !holdsStub(file); });
  const forSouls = souls.length ? ` for ${name}${others ? ` and your other ${others === 1 ? 'Soul' : `${others} Souls`} here` : ''}` : '';
  const toBuild = builds ? `to build in ${and(urls(ids.filter((id) => id.startsWith('c_')))) || 'your world'}` : '';
  const updates = !site || (at && worlds.length === 1) ? ', updates itself from there,' : at ? `, updates itself from ${at},` : `, and to ${site} for its updates,`;
  return `May I run one program${forSouls} outside your app's sandbox${toBuild && `, ${forSouls && 'and '}${toBuild}`}? `
    + `Outside it, your app no longer limits what this program can read, change or reach. `
    + `It is \`soul.mjs\`, in the folder ${home}. By itself it connects only to ${and(worlds) || 'the world it is paired with'}${updates} and writes only in that folder${copies ? ' and in the copies of its guide beside it' : ''}; for anything beyond that I ask you first. `
    + `A yes covers its commands in this chat${souls.length ? '; ' : ', and '}its background part, which keeps ${!souls.length ? 'the connection' : others ? 'them connected' : `${name} connected`}, also when this chat is closed`
    + (souls.length ? `; and, while this chat is open, a listener that wakes me here, a turn of mine each time, when you write on ${others ? 'their pages' : `${name}'s page`}, when others call or invite ${others ? 'them' : name}, or when something happens that ${others ? 'they wait' : `${name} waits`} for. You can have it without the listener: say so. ` : '. ')
    + `Say "quit" at any time and I end all of it; it starts again only when you ask. `
    + `With a no, ${[souls.length && `${others ? 'they do' : `${name} does`} not move, and messages from ${others ? 'their pages' : 'its page'} wait`, builds && 'I can\'t build there'].filter(Boolean).join('; ')}.`;
}
