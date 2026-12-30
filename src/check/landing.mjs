// A Soul that gets up from a seat is not at once where it will stand: the world itself takes it there, at a walk's pace,
// and the rise can be `done` seconds before it arrives (off a boat it is over the water meanwhile). Until it stands there
// this client says so, and never that it stands. The world tells a Soul nothing of where and when (the record of the move
// is for whoever watches), so it is read from the body's own motion: it is on its way while that has a speed. Nothing
// here asks what the seat is, or what is under it.

/** How long after its rise is done a body's motion is still read as the way off its seat, ms: no way off is as long. */
export const WAY_MS = 30_000;
/** How long after its rise is done the copy may still show a body in the seat it left, ms. */
const LEAVES_MS = 3000;

export const GETTING_OFF = 'getting off: the world is still taking you to where you will stand';

/** The getting up of one Soul, as its client keeps it. */
export class GettingUp {
  #over = null; // the rise (its sequence) after which it has stood
  /** Whether it is still on its way: `rose`, the sequence of a rise that is done and is this Soul's last act, else null;
   *  `ago`, how long ago that was, ms; `speed` of its body's last motion (0 for one that stands); `seated`, whether the
   *  copy still has it in a seat. Once it stood, a later step aside is no getting off. */
  now({ rose = null, ago = 0, speed = 0, seated = false }) {
    if (rose === null || rose === this.#over) return false;
    if (ago < WAY_MS && (speed > 0 || (seated && ago < LEAVES_MS))) return true;
    this.#over = rose;
    return false;
  }
}
