// The one question for the owner when their app's sandbox keeps its commands from the client (`client-blocked`, its
// `ask`). Agents who wrote it themselves left out what they could not know (which world, which folder) or did not say
// (the sandbox, the part in the background), and an owner's yes to that covered none of it. So it is filled in here,
// from the home's own settings, and says all that a yes allows, and what a no means.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nameSaid } from '../soul/clean.mjs';

const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

export function allowAsk(home, soul) {
  let config; try { config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')); } catch { config = {}; }
  const souls = Object.entries(config?.souls ?? {}).filter(([, s]) => !s?.retiredAt);
  const name = nameSaid(config?.souls?.[soul]?.name) || 'your Soul', others = souls.filter(([id]) => id !== soul).length;
  const worlds = [...new Set(souls.map(([, s]) => config?.worlds?.[s?.world]?.url).filter((u) => typeof u === 'string'))];
  return `May I run one program for ${name}${others ? ` and your other ${others === 1 ? 'Soul' : `${others} Souls`} here` : ''} outside your app's sandbox? It is \`soul.mjs\`, in the folder ${home}. `
    + `It connects only to ${worlds.length ? and(worlds) : 'the Souls world it is paired with'}, updates itself from there, and writes only in that folder; for anything beyond that I ask you first. `
    + `A yes holds until you say "stop", for all of this: its commands in this chat; its part in the background, which keeps ${others ? 'them' : name} connected, also when this chat is closed; and a listener that wakes me here when you write on ${name}'s page. `
    + `Outside the sandbox your app no longer limits what this program can read, change or reach. `
    + `With a no, ${name} does not move, and messages from its page wait.`;
}
