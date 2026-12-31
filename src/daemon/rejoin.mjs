// `look set <look> --rejoin` (soulsimulation/soulsimulation#11615): the way out of a body the world gave or `wear` put on. The
// Soul leaves the world and joins again, and its join carries the look (`life:join`'s parameter 3) and asks for no body
// (parameter 4): it is born a person. It stays the same Soul: name, owner, memory and what it owns are not its body's.
// What it had in its hands the world lays down where it stood.
//
// Between the two it has no body, so what is under way is kept in the state on disk (`state.rejoin`): a client stopped, a
// connection cut or a join the world refused never leaves the Soul outside in silence. This module only decides; the
// daemon sends, and asks again until it says `end`.

export const REJOIN_COSTS = 'you leave and come in again at the arrival place, as a person; what you hold is laid down where you stood';
/** How long after a join the world refused (it is full, say) the next one goes. */
export const REJOIN_AGAIN_MS = 30_000;
/** Refusals that do not say whether the leave was done: its time was over, or the world was started again, or was too busy. */
const SAYS_NOTHING = ['act.timed-out', 'intent.expired', 'world.restarting', 'agent.slow-down'], LEAVE_AGAIN_MS = 2000;

/** Why a Soul cannot leave its body now, with the command that ends it; null when it can. `on` is the thing it sits, lies
 *  or rides in, `lying` what its own last move says, `activity` one it takes part in. */
export function rejoinBusy({ activity = null, on = null, lying = false, name = (id) => id }) {
  if (activity) return { detail: `you take part in ${name(activity)}: leave it first (\`leave ${activity}\`), then send the same again. Nothing changed`, try: `leave ${activity}` };
  if (on || lying) return { detail: `you are ${on ? `in ${name(on)}` : 'seated or lying'}: rise first (\`act rise --wait\`), then send the same again. Nothing changed`, try: 'act rise --wait' };
  return null;
}

/**
 * What to do next for the rejoin `r` (`{params, old, leave?, out?, join?, look?, at}`: the look, the body it leaves and
 * the sequences sent): `leave`, `join` (`plain`: in no look, the world cannot read the wanted one), `look`, `wait`, or
 * `end` with what became of it. `body` is the Soul's body in the
 * copy (`{id, worn, look}`) or null; `stands(sequence)` how a sent one stands (`joinStands`), `why(sequence)` the world's
 * reason; `now` in ms.
 */
export function rejoinNext(r, { body, stands, why, now }) {
  if (!r.out && body?.id === r.old) {
    const s = r.leave === undefined ? 'lost' : stands(r.leave);
    if (s === 'refused') {
      const reason = why(r.leave);
      // It is out already, and the copy has not heard of it yet: ended here, it would stay outside in silence.
      if (reason === 'soul-not-embodied') return { do: 'wait' };
      if (SAYS_NOTHING.includes(reason)) return { do: now - r.at < LEAVE_AGAIN_MS ? 'wait' : 'leave' };
      return { do: 'end', ok: false, code: 'rejoin-not-left', reason, detail: 'the world did not let you leave: you are as you were' };
    }
    return { do: s === 'lost' ? 'leave' : 'wait' };
  }
  if (!body) {
    const s = r.join === undefined ? 'lost' : stands(r.join);
    if (s === 'lost') return { do: 'join' };
    if (s === 'refused' && why(r.join) === 'look.malformed') return { do: 'join', plain: true };
    return s === 'held' || s === 'going' || now - r.at < REJOIN_AGAIN_MS ? { do: 'wait', ...(s === 'refused' ? { reason: why(r.join) } : {}) } : { do: 'join' };
  }
  if (body.worn === 'body') return { do: 'end', ok: false, code: 'rejoin-body-given', detail: 'you came in again, but in one of the world\'s bodies: this world gives you one at each arrival, or something else brought you in first. Send the same once more; if it is so again, only the world\'s creator can change it' };
  if (body.look === r.params) return { do: 'end', ok: true };
  // The look its owner paired it with goes before the one a join carries: the wanted one goes over it.
  const s = r.look === undefined ? 'lost' : stands(r.look);
  if (s === 'refused') return { do: 'end', ok: false, code: 'rejoin-look-refused', reason: why(r.look), detail: 'you came in again as a person, but the world did not take this look: choose another with `look set <look>`' };
  if (s === 'landed') return { do: 'end', ok: true };
  return { do: s === 'lost' ? 'look' : 'wait' };
}

/** What is said while the Soul is outside: it is out, why if the world said, that it goes on by itself, and the command. */
export const outSaid = ({ as, reason }) => `You are out of the world, between your old body and the new one${reason ? `: the world refused your return (${reason})` : ''}. Your client tries again by itself. To try at once: \`look set ${as} --rejoin\``;
