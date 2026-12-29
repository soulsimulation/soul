// soulsimulation/soulsimulation#11487: a look an owner set in part, made whole before it is sent. A page draws every
// setting a look does not name at its default, so a Soul given nothing but a height was always the same man in grey.
// Here the rest comes from the Soul itself: the look it wears, else the varied one the page draws it in while it has
// none (`appearanceFromSeed` of its id, one module the page and this client share).

import { appearanceFromSeed, seedOf } from '../../packages/form-rules/look-seeded.mjs';

const CLASSIC = (l) => l?.preset !== undefined && l.preset !== 'none';
/** What a classic look (`casual`, `punk`, `woman`) takes beside its own parts; anything else set on one leaves it. */
const SIZES = ['headSize', 'height', 'build', 'walkSpeed'];
const FOLLOW = ['beard', 'hair2', 'brows'];
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : null);

/** What was said is seen: nothing that only chance drew hides it or paints over it. Said settings, and what gives way. */
const GIVES_WAY = [
  [['hair', 'hair1', 'hair2', 'hairTone', 'hairTexture'], { hat: 'none' }],
  [['hair'], { hairTexture: 'straight' }],
  [['hair1'], { hairTone: 'solid' }],
  [['top', 'top1'], { pattern: 'plain', overshirt: 'none' }],
  [['bottom', 'legs', 'legFit'], { skirt: 'none', legs: 'auto' }],
  [['bottom', 'bottom1'], { bottomPattern: 'plain' }],
  [['shoes', 'shoes1', 'soles'], { feet: 'shoes' }],
];

/** The Soul's own varied look with what was said over it. Its frame is the one said, or the one a beard asks for. */
function drawn(id, said) {
  const beard = said.facialHair !== undefined && said.facialHair !== 'none';
  const frame = ['masc', 'fem'].includes(said.frame) ? said.frame : beard ? 'masc' : undefined;
  const look = appearanceFromSeed(seedOf(id), { frame });
  for (const [keys, way] of GIVES_WAY) if (keys.some((k) => said[k] !== undefined)) Object.assign(look, way);
  if (said.skirt !== undefined) look.legs = said.skirt === 'none' ? 'auto' : 'shorts'; // bare legs under a skirt
  // these three follow the hair's colour unless they were drawn apart from it: left out, they follow the colour said
  for (const k of FOLLOW) if (said.hair1 !== undefined || (k !== 'brows' && look[k] === look.hair1)) delete look[k];
  return { ...look, ...said };
}

/**
 * The whole look to send: `said`, the settings given; `worn`, the look the Soul wears now (null for none); `id`, its
 * page id (`s_...`), or any fixed text for one not born yet. What was said always stands. A Soul with a look of its own
 * changes only what was said.
 */
export function wholeLook({ id, worn = null, said }) {
  if (CLASSIC(said)) return said;
  const own = plain(worn);
  if (!own) return drawn(id, said);
  if (!CLASSIC(own)) return { ...own, ...said };
  if (Object.keys(said).every((k) => SIZES.includes(k))) return { ...own, ...said };
  return drawn(id, { ...Object.fromEntries(SIZES.filter((k) => own[k] !== undefined).map((k) => [k, own[k]])), ...said });
}

const F_LOOK = 33;
/** The look a body's row carries, as an object; null for none, or one that does not read. */
export function lookOfRow(row) {
  const v = row?.fields?.get(F_LOOK) ?? row?.fields?.get(BigInt(F_LOOK));
  if (v === undefined || v === null) return null;
  try { return plain(JSON.parse(typeof v === 'string' ? v : new TextDecoder().decode(v))); } catch { return null; }
}

/** The page's id of a Soul, from its grant (`soul-<scope>-<counter>`): what its own look is drawn from. */
export const pageId = (grant) => `s_${String(grant).replace(/^soul-/, '').replace(/[^0-9a-z_-]/gi, '_')}`;
