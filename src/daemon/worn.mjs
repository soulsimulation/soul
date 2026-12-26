// soulsimulation/soulsimulation#11007: whether anybody ever dressed this Soul's body, for `cast up`'s second run
// (`status` with `worn: true`). The world keeps on the body's node the hash of a body it wears (skills' `wear::BODY`) or
// the params of its look (`wear::LOOK`), and no act takes either off again: with neither, the body still stands as it
// was born, and a look given now takes no one's choice away.

const F_BODY = 32, F_LOOK = 33;
const has = (row, field) => (row.fields?.get(field) ?? row.fields?.get(BigInt(field)) ?? null) !== null;

/** `body` or `look`, what the row's node wears; `none` for neither. `unread` without a row, or while the copy is not
 *  the world's own of the last seconds (`current`): a look chosen meanwhile may be missing in it. */
export const wornOf = (row, current) => (!row || !current ? 'unread' : has(row, F_BODY) ? 'body' : has(row, F_LOOK) ? 'look' : 'none');
