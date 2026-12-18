// The strangers' rule for the command a seat runs next, as the engine's strangers policy reads what a client printed:
// a refusal's `try`, else the answer's `next`, when either is a command. A copy, so the client's carry test does not
// import the engine repository: soulsimulation/soulsimulation tools/playtest/arena/new-engine/strangers-policy.mjs at
// bf04707efbca2b7c179c03a036bf0eca4fb3ee0b (`commandIn` and `followUp`, unchanged there since bb5a5b1a5d). When the
// policy's rule changes there, change it here in the same words.

/** The client's own words for a command it printed: the `command` of a line object, else the last `quoted` span, else
 *  the words after the last ": ". A placeholder (`<id>`), a choice (`a | b`) or prose is not a command → null. */
export function commandIn(line) {
  if (line == null) return null;
  if (typeof line === 'object') {
    if (typeof line.command === 'string') return commandIn(`\`${line.command}\``);
    if (typeof line.act === 'string') return commandIn(`\`act ${line.act}\``);
    return commandIn(line.line ?? line.text ?? null);
  }
  const text = String(line).trim();
  const quoted = [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
  const cmd = quoted.length ? quoted.at(-1) : text.includes(': ') ? text.slice(text.lastIndexOf(': ') + 2).trim() : null;
  if (!cmd || /[<>|]/.test(cmd) || /[.;!?]$/.test(cmd) || /^\(/.test(cmd)) return null;
  // a command is a verb and its words, as the client prints them: a lowercase verb, no sentence
  if (!/^[a-z][a-z-]*( |$)/.test(cmd) || cmd.split(/\s+/).length > 12) return null;
  return cmd;
}

/** The refusal's `try` or the answer's `next`, as a command, or null. */
export function followUp(answer) {
  if (!answer || typeof answer !== 'object') return null;
  const refused = answer.ok === false || answer.phase === 'refused';
  const tried = answer.try ?? answer.receipt?.try;
  if (refused && tried) { const c = commandIn(typeof tried === 'object' ? tried : `\`${tried}\``); if (c) return { command: c, from: 'try' }; }
  const nexts = [answer.next, ...(Array.isArray(answer.events) ? answer.events.map((e) => e?.next) : [])].filter(Boolean);
  for (const n of nexts) { const c = commandIn(typeof n === 'object' ? n : n); if (c) return { command: c, from: 'next' }; }
  return null;
}
