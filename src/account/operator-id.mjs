// Whose edit an id tells. An operator of a site edits under an id of a creator's kind whose counter is in this range (the
// engine's `replica::operator`), which no creator and no helper reaches: a client that doesn't know that reads a creator.
const OPERATORS = 2n ** 45n, OPERATORS_END = OPERATORS + 2n ** 44n;
/** Whether `<scope hex>-<counter>` (an actor, a grant, a local id) is an operator's. */
export function isOperator(id) {
  const n = /^(?:creator-|c_)?[0-9a-f]{32}[-.](\d{1,19})$/.exec(String(id ?? ''))?.[1];
  return n !== undefined && BigInt(n) >= OPERATORS && BigInt(n) < OPERATORS_END;
}
