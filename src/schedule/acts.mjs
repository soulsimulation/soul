// What a plan's step or a rule's acts are refused for when they are set, before any copy is read (soulsimulation#9535):
// two things the client or the world would refuse for certain when the moment comes, with nobody there to mend it. The
// words are the ones `act` takes; a name is looked up only when the step runs, as before.
import { typedWord } from '../cli/command-names.mjs';
import { Refused } from '../match/match.mjs';

const MOVES = /^(walk|sit|lie|rise)$/;
/** An act's word, with neither its namespace nor its thing: `walk` of `walk:library` and of `eden:walk:library`. */
const wordOf = (act) => { const [a, b] = act.split(':'); return MOVES.test(b ?? '') && !MOVES.test(a) ? b : a; };

/**
 * The acts of one step (`words`: acts and arguments, best first), or a refusal by name:
 *  - souls#7920's rule, said when it is set: after a move, the other acts are its fallbacks, moves of the same form. A
 *    walk with a sit after it is meant as two steps; the world refused it, and the plan stopped there. A sit or a lie
 *    with an argument is its thing's own act, not a move (daemon/ranked.mjs).
 *  - `join` and `leave` are commands: they read the thing and walk there. No act has their name.
 *  - `set-down` is one too, by the first word alone: no form's name has a dash (further on it may be a place's name). What it names is not looked up here: an act
 *    before it may be what puts the thing in the hand.
 */
export function actsAsSet(words) {
  if (/^set-down(\s|$)/.test(words[0] ?? '')) {
    const own = words[0] === 'set-down' ? words.map((w) => typedWord(w)).join(' ') : words[0];
    throw new Refused('act-is-a-command', `set-down is a command for a turn, not an act: let the acts before it end, let a wake come after them, and in that turn send \`${own}${/ --wait\b/.test(own) ? '' : ' --wait'}\` alone`);
  }
  const acts = [];
  for (const w of words) if (/^[a-z_]+=/.test(w) && acts.length) acts.at(-1).args = true; else acts.push({ text: w, word: wordOf(w) });
  const command = acts.find((a) => a.word === 'join' || a.word === 'leave');
  if (command) throw new Refused('act-is-a-command', `${command.word} is a command for a turn, not an act; \`help <activity>\` names the act that takes a place there, for a rule or a step`);
  const [first, ...rest] = acts, form = MOVES.test(first?.word) && !(/^(sit|lie)$/.test(first.word) && first.args) ? first.word : null;
  const other = form && rest.find((a) => a.word !== form);
  if (other) {
    throw new Refused('act-fallback-not-alike', `after a ${form}, the other acts are its fallbacks (other ${form}s), not next steps: ${other.text} is not a ${form}. One step per act: 'act ${first.text}' 'act ${other.text}'`);
  }
  return words;
}
