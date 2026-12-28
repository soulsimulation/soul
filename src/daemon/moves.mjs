// `can` on a move (Engine v2 C14, #3442): a walk, a sit, a lie or a rise is checked with replica's `move_check`, the
// function the world runs before it starts a move, on what this client knows: whether its copy holds the target, and
// whether its body is in a seat, as its own moves' receipts last said (unknown until one has). A seat's holds are not
// in the copy, so a sit on a free-looking seat stays `unknown`; unknown never blocks a send (R8).

/** The move form of a verb (`<ns>:walk|sit|lie|rise`, any namespace but the engine's own), or null. */
export function moveForm(verb) {
  const m = /^([^:\s]+):(walk|sit|lie|rise)$/.exec(String(verb ?? ''));
  return m && m[1] !== 'souls' ? m[2] : null;
}

/** An act read from words (`actsOf`), its point `[x, z]` as it is sent: on the ground (soulsimulation/soulsimulation#11396). */
export const onGround = (c) => (c?.point?.length === 2 ? { ...c, point: [c.point[0], 0, c.point[1]] } : c);

/** The verdict on move intent `{verb, this?, point?, gait?}` (a walk's gait also as its `gait=` argument, 0.135 G1):
 *  `check` is the WASM build's `move_check`. */
export function moveVerdict(check, intent, { nodes, seated }) {
  const has = intent.this != null && nodes?.[intent.this] != null;
  const input = { verb: intent.verb, has, ...(intent.this != null ? { this: String(intent.this) } : {}) };
  if (Array.isArray(intent.point)) input.point = intent.point;
  const gait = intent.gait ?? intent.args?.gait;
  if (gait != null) input.gait = String(gait);
  if (typeof seated === 'boolean') input.seated = seated;
  return JSON.parse(check(JSON.stringify(input)));
}

/** Whether the body is in a seat after its move `form` was answered with `answer` (1 a receipt): else as it was. */
export function seatedAfter(form, answer, seated) {
  if (answer !== 1 || !form) return seated;
  return form === 'sit' || form === 'lie';
}

/** Whether every candidate act waits for a rise from the thing the body is in (`onId`, or null when the copy shows none):
 *  a walk, a sit or a lie elsewhere that `verdict(c)` (the world's move check on the copy, seated) refuses as held; or,
 *  `refused` (soul#196: the world has refused them as held), any act but a rise and one on that thing itself.
 *  `alone`: an act waited for by itself. A sit or a lie of it that names its place (`seat=left`) is asked of the world
 *  first: the check knows only that this Soul holds a place, the world looks whether the place named is taken before it
 *  has anybody get up. Risen first, a Soul refused `place-taken` had given its own seat away. */
export function waitsForRise(candidates, { onId = null, refused = false, verdict, alone = false }) {
  return candidates.length > 0 && candidates.every((c) => {
    const form = moveForm(c.verb);
    if (form === 'rise' || (onId !== null && c.this === onId)) return false;
    if (refused) return true;
    if (alone && candidates.length === 1 && ['sit', 'lie'].includes(form) && Object.keys(c.args ?? {}).length) return false;
    return ['walk', 'sit', 'lie'].includes(form) && ['resource-held', 'place-already-held'].includes(verdict(c).reason);
  });
}
