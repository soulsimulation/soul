// soulsimulation/soulsimulation#11007: whether anybody ever dressed this Soul's body, for `cast up`'s second run
// (`status` with `worn: true`). The world keeps on the body's node the hash of a body it wears (skills' `wear::BODY`) or
// the params of its look (`wear::LOOK`). With neither, the body stands as it was born. That is no word on what its Soul
// wants: its owner may like it so, and one that left the world and joined again has a new body (`cast up` asks more).

const F_BODY = 32, F_LOOK = 33;
// A body taken off for a look leaves its field with no bytes (soulsimulation/soulsimulation#11615): none worn.
const has = (row, field) => { const v = row.fields?.get(field) ?? row.fields?.get(BigInt(field)) ?? null; return v !== null && v.length !== 0; };

/** `body` or `look`, what the row's node wears; `none` for neither. `unread` without a row, or while the copy is not
 *  the world's own of the last seconds (`current`): a look chosen meanwhile may be missing in it. */
export const wornOf = (row, current) => (!row || !current ? 'unread' : has(row, F_BODY) ? 'body' : has(row, F_LOOK) ? 'look' : 'none');

const AGAIN = 'Then send the same again';
/** What a refused `look set` or `wear` means and what to do, by the world's reason (soulsimulation/soulsimulation#11615): the
 *  world names these with no words of its own. `''` for any other. */
const REFUSED = {
  'look.wears-body': 'you wear one of this world\'s bodies, and this world does not take it off for a look yet: a newer one does, with this same command. Nothing changed. Another of its bodies goes on with `wear <name>`',
  'body-change-in-use': `your body is busy: you walk, sit, ride or are at an act. End that first (seated: \`act rise\`), or wait until it is over. ${AGAIN}`,
  'body-change-stale': `you moved while the world checked it. Stand still. ${AGAIN}`,
};
export const wornRefused = (reason) => (Object.hasOwn(REFUSED, reason) ? REFUSED[reason] : '');
