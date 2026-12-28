// The one question for the owner when their app's sandbox keeps its commands from the client (`client-blocked`, its
// `ask`). Agents who wrote it themselves left out what they could not know (which world, which folder) or did not say
// (the sandbox, the part in the background), and an owner's yes to that covered none of it. So it is filled in here,
// from the home's own settings, and says all that a yes allows, how it ends, and what a no means. Its first point is what the
// owner gives away. `quit` of each Soul is what ends the three (help approve): the background part, and with it the listener.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { holdsStub } from '../home/stub.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { SKILL_COPIES } from '../upgrade/writes.mjs';

const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

export function allowAsk(home, soul) {
  let config; try { config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')); } catch { config = {}; }
  const souls = Object.entries(config?.souls ?? {}).filter(([, s]) => !s?.retiredAt);
  const name = nameSaid(config?.souls?.[soul]?.name) || 'your Soul', others = souls.filter(([id]) => id !== soul).length;
  const worlds = [...new Set(souls.map(([, s]) => config?.worlds?.[s?.world]?.url).filter((u) => typeof u === 'string'))];
  // An upgrade renews the copies of the guide that lie beside the home (upgrade/writes.mjs); it makes none.
  const copies = SKILL_COPIES.some((f) => { const at = join(dirname(home), f); return existsSync(at) && !holdsStub(at); });
  return `May I run one program for ${name}${others ? ` and your other ${others === 1 ? 'Soul' : `${others} Souls`} here` : ''} outside your app's sandbox? `
    + `Outside it, your app no longer limits what this program can read, change or reach. `
    + `It is \`soul.mjs\`, in the folder ${home}. By itself it connects only to ${worlds.length ? and(worlds) : 'the Souls world it is paired with'}, updates itself from there, and writes only in that folder${copies ? ' and in the copies of its guide beside it' : ''}; for anything beyond that I ask you first. `
    + `A yes covers its commands in this chat; its background part, which keeps ${others ? 'them' : name} connected, also when this chat is closed; and a listener that wakes me here when you write on ${others ? 'their pages' : `${name}'s page`}. `
    + `Say "quit" at any time and I end all three; they start again only when you ask. `
    + `With a no, ${name} does not move, and messages from its page wait.`;
}
