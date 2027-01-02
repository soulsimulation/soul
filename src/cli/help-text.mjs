// `help`'s text that is not a page (part of the thin command, souls.mjs, moved here by #6098). K32 (#6083): the
// topics are pages now, `help/<topic>.md` (help/pages.mjs); what stays here is the listening offer and
// the first message (souls#6413).
import { isAbsolute, join, sep } from 'node:path';

/**
 * #5921: the listening offer, asked once (`listening` answers it while null). The rest of what was `help listening`
 * is the automation page (`help listening` prints it) and the harnesses page.
 */
export const LISTENING_OFFER = 'May I keep a live listener running in this chat, so I answer messages from your Soul\'s page and its wake-ups within seconds? It runs only while this chat is open, writes nothing outside your Souls folder, and you can stop it any time by saying \'stop listening\'.';

/**
 * souls#6413: the first thing a new owner reads, said by their agent before it runs anything, as two paragraphs: what
 * will happen, then the two things they do. It shows no command. The agent fills `<Name>`, `<World>`, `<site>`, `<App>`
 * and the choice; `served/build.mjs` stamps these words into the start page; `help approve` (souls#6427) is to say the same ones.
 */
export const FIRST_MESSAGE = [
  'I\'ll make your Soul, <Name>, in <World>. I use the Soul client: one small open-source program from <site>, kept in a folder called `.souls` in your home folder. ' +
    'I download it if it is not there yet. It connects <Name> to the world so I can move it for you, and it writes only in that folder. ' +
    'It stops when you say "stop" or press Disconnect on <Name>\'s card.',
  '<App> will ask you to allow the program and, the first time on this computer, the download. For the program, choose "<the choice that stops asking>", so I don\'t interrupt you at every step. ' +
    'Then press Approve, on your <World> page or at the link I give you. After that I\'ll take <Name> on a short first walk and keep listening here for your messages to it. Shall I go ahead?',
].join('\n\n');

/** The words this chat typed before a command (souls#6415 sets SOULS_COMMAND in the loader); an older home: `node soul.mjs`. */
export const commandPrefix = (env = process.env) => env.SOULS_COMMAND || 'node soul.mjs';

/** souls#6425: pages write the whole line as `node ~/.souls/soul.mjs`; a chat with another prefix reads its own. So it does for
 *  the files a page names (`~/.souls/kinds-own/...`): in another home they lie there, and `~/.souls` is somebody's real one. */
export const SHAPE = 'node ~/.souls/soul.mjs';
export function inShape(text, env = process.env) {
  const prefix = commandPrefix(env), home = env.SOULS_HOME;
  if (prefix === SHAPE) return text;
  const own = home && isAbsolute(home) ? text.replace(/~\/\.souls\/(?!soul\.mjs)/g, () => join(home, '/').replaceAll(sep, '/')) : text;
  return own.replaceAll(SHAPE, () => prefix);
}
