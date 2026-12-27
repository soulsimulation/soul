// What a record promises and nobody can ever do (soulsimulation/soulsimulation#11555): an act whose needs or effects the
// world refuses every Soul, each time, as the engine's own library finds them (`kindNever`), and a place or a point that
// nobody gets to (`notReached`). A definition is taken as it is, and its answer says so at once: a maker without a Soul
// at hand would hear of it only from whoever tried.

import { notReached } from './walked.mjs';

const MOST = 5;
const WHY = {
  'in-solid': 'nobody gets there: something solid fills it',
  'shut-in': 'nobody gets there: it is closed all round',
};
const INSTEAD = 'leave its front open in `solids_mm`, or move it to where one can stand';

/** The rows of one record: `{ act | place | point, at?, why, instead, until? }`, `until` what the creator does by hand to have it done after all. `wire`: the engine's library; one without `kindNever` finds no acts. */
export function neverOf(record, wire) {
  let acts = [], places = [];
  try { acts = typeof wire?.kindNever === 'function' ? JSON.parse(wire.kindNever(JSON.stringify(record))) : []; } catch { /* said by the refusal of the definition itself */ }
  try { places = notReached(record); } catch { /* as above */ }
  return [...acts, ...places.map(({ slot, point, why }) => ({ ...(slot === undefined ? { point } : { place: slot }), why: WHY[why] ?? why, instead: INSTEAD }))];
}

/** What the answer to an edit or a check says of the records among its operations; {} when there is nothing to say. */
export function neverNote(ops, wire) {
  const read = (o) => { try { return typeof o.entry === 'string' ? JSON.parse(o.entry) : o.entry; } catch { return null; } };
  const records = (ops ?? []).filter((o) => o?.op === 'define').map(read).filter((r) => r && typeof r === 'object');
  const rows = records.flatMap((r) => neverOf(r, wire).map((n) => ({ ...(records.length > 1 ? { kind: r.kind } : {}), ...n })));
  if (!rows.length) return {};
  const names = (key, of = rows) => [...new Set(of.map((r) => r[key]).filter(Boolean))].slice(0, MOST).join(', ');
  const acts = names('act', rows.filter((r) => !r.until)), waits = names('act', rows.filter((r) => r.until)), spots = [names('place'), names('point')].filter(Boolean).join(', ');
  const said = [acts && `no Soul can ever do ${acts}`, waits && `no Soul can do ${waits} until you do something by hand (\`until\`)`, spots && `nobody gets to ${spots}`].filter(Boolean).join(', and ');
  return { never: rows.slice(0, MOST), ...(rows.length > MOST ? { never_more: rows.length - MOST } : {}), warning: `${said}: \`never\` says why and what to write instead` };
}
