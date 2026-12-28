// A picture shows what stands there now. The page says it is ready once the world it opened with is drawn; what its public
// stream says after that is built a moment later: a table set down since the world was made, a Soul's own look, the model a thing
// is drawn by. A picture taken at once showed people sitting on air, and a Soul in a stranger's clothes. So a shot asks
// what of the view is still being drawn, waits for that, and says what did not come in its time.

import { nameSaid } from '../soul/clean.mjs';

/** The longest a shot waits for the rest of its view, ms: with a graphics card, and without one. */
export const WHOLE_MS = 20_000, WHOLE_NO_CARD_MS = 60_000;
/** A Soul's own look is made from its parts within this; a page that draws it otherwise is not waited for longer, ms. */
export const LOOK_MS = 10_000;
/** What the page doesn't list among the things it builds (a pond, an area) is taken as nothing to wait for after this, ms. */
export const UNLISTED_MS = 1_500;

/**
 * Runs in the page (serialized: it uses nothing from this module): what of the view is not drawn yet, `asked` (a node's id)
 * and what it holds counted wherever they are. `{ things, looks, unlisted, blocks }`: things being built or whose model is on its
 * way; Souls not drawn in their own look; things the page has said nothing of; and what stands there as
 * a plain block, its file not loaded. Each by name. Null: a page that cannot say.
 */
export function unfinished([asked]) {
  const e = globalThis.__soulsEntity, world = globalThis.v2?.world, layer = e?.layer, built = layer?.drawn, model = layer?.model, c = e?.camera;
  if (!world?.nodes?.values || typeof built?.get !== 'function' || typeof model?.entities?.get !== 'function' || !c?.updateMatrixWorld) return null;
  const P = c.position.constructor, stages = globalThis.__assetStages ?? {}, now = performance.now(), FAR = 80;
  // the page's own name for a node: a template's thing by its `origin`, else made from its id (apps/web/src/v2-engine/entity-id.ts)
  const own = (n) => { if (/^[eh]_[a-z0-9]{4,12}$/.test(n)) return n; let h = 2166136261; for (let i = 0; i < n.length; i++) h = Math.imul(h ^ n.charCodeAt(i), 16777619); let g = h ^ 0x9e3779b9; for (let i = n.length - 1; i >= 0; i--) g = Math.imul(g ^ n.charCodeAt(i), 16777619); return `e_v${((h >>> 0).toString(36) + (g >>> 0).toString(36)).slice(0, 11)}`; };
  c.updateMatrixWorld();
  const at = (n) => { const m = world.frame(n.id).elements; return [m[12], m[13], m[14]]; };
  const seen = (n) => {
    if (n.id === asked || n.parent === asked) return true;
    const spot = at(n); if (!spot.every(Number.isFinite) || spot.every((v) => v === 0)) return false; // laid over the land: that spot says nothing
    const p = new P(spot[0], spot[1] + 0.5, spot[2]); if (Math.hypot(p.x - c.position.x, p.y - c.position.y, p.z - c.position.z) > FAR) return false;
    p.project(c); return Math.abs(p.x) <= 1.05 && Math.abs(p.y) <= 1.05 && p.z < 1;
  };
  const named = (n) => n.placeName ?? n.name ?? `${n.kind.replace(/@.*$/, '').replace(/^.*:/, '')} ${n.id.split('.').pop()}`;
  // The page's own marks on what it built (gen-mesh/mesh.mesh.ts): `fills` until its model has landed; with a lighter version
  // for far away, `lodAsset` once one of the two stands there. A model may wait seconds for its turn before it is even asked for.
  // In a shut cupboard, on a storey not shown, in a house too far off: the page asks for no model there, and nobody misses it.
  const hidden = (o) => { for (; o; o = o.parent) if (o.visible === false) return true; return false; };
  const blank = (obj) => (obj?.children ?? []).some((o) => o.visible !== false && (o.name === 'asset missing' || o.children?.some((c) => c.name === 'asset missing'))); // of two versions the page hides the one that failed
  const empty = ({ obj }, make) => {
    if (hidden(obj)) return false;
    if (obj?.userData?.fills) return true; if (make?.kind !== 'mesh') return false;
    const kids = obj?.children ?? [], waits = kids.some((o) => o.name === 'asset frame hook'), stage = stages[make.asset];
    if (kids.some((o) => /^lod[01]$/.test(o.name)) || (make.lod1 && waits)) return !obj.userData.lodAsset;
    return !blank(obj) && (stage ? stage !== 'done' : waits);
  };
  const things = [], looks = [], unlisted = [], blocks = [], people = e.scene?.getObjectByName?.('engine humans')?.children ?? null;
  // until a figure is made a plain capsule stands where the body is, in a group of its own
  const plain = people ? e.scene.children.flatMap((g) => (g.children ?? []).filter((o) => o.geometry?.type === 'CapsuleGeometry')) : [];
  // figure and capsule go by the body's name on the page (v2-engine/bridge.ts `entityOf`), with a letter for the look it has: two on a bench sit too near to be told by place
  const goBy = (n) => { const own = `v2_${n.id.replace(/[^0-9a-z]/gi, '_')}`; return (o) => o.name === own || (o.name?.startsWith(own) && /^_[abc]$/.test(o.name.slice(own.length))); };
  const byName = [...(people ?? []), ...plain].some((o) => /^v2_/.test(o.name ?? ''));
  if (layer.building || layer.filling) things.push('ground');
  for (const n of world.nodes.values()) {
    if (n.soul || /:(humanoid|body)(@.*)?$/.test(n.kind)) {
      // a Soul's look is its own, or made from its id; one whose body is a kind of its own (`body`) wears that
      if (!people || !n.soul || n.body || !seen(n)) continue;
      const [x, y, z] = at(n), here = byName ? goBy(n) : (f) => Math.hypot(f.position.x - x, f.position.z - z) < 1 && Math.abs(f.position.y - y) < 2.5, figure = people.find(here);
      if (plain.some(here) || (figure && !/^humanoid2-/.test(figure.userData?.bodyModel ?? ''))) looks.push(named(n));
      else if (!figure) unlisted.push(named(n)); // not come yet, or a body the page doesn't draw
      continue;
    }
    if (/^souls:/.test(n.kind)) continue; // the world's own records: a kind, a ground
    const key = built.has(n.origin) ? n.origin : own(n.id), d = built.get(key), thing = model.entities.get(key) ?? model.entities.get(n.origin), make = thing && model.resolvedDef?.(thing.def)?.make;
    if (d) {
      if ((empty(d, make) || now < d.t0 + d.dur * 1000) && seen(n)) things.push(named(n));
      else if (blank(d.obj) && !hidden(d.obj) && seen(n)) blocks.push(named(n));
    } else if (thing) {
      if (make && make.kind !== 'none' && !/^(landform|lake|cliff|terrace|channel|brush)\//.test(make.gen ?? '') && seen(n)) things.push(named(n));
    } else if (!n.origin && seen(n)) unlisted.push(named(n)); // one of the template's (`origin`) came with the world, or is never built
  }
  return { things, looks, unlisted, blocks };
}

const listed = (names) => { const some = names.slice(0, 4).map((n) => nameSaid(n, 'one without a name')); return some.length < names.length ? `${some.join(', ')} and ${names.length - some.length} more` : some.join(some.length === 2 ? ' and ' : ', '); };

/**
 * Waits until everything in the picture is drawn: `{ waited, note }`. `note` is what did not come in its time, in words for
 * who asked for the picture, or null. `asked`: the id the camera is on, when it is on one. A page that cannot say what it
 * still draws is not waited for.
 */
export async function untilWhole(page, asked = null, { noCard = false, upTo = noCard ? WHOLE_NO_CARD_MS : WHOLE_MS, look = LOOK_MS, unlisted = UNLISTED_MS, every = 150 } = {}) {
  const t0 = Date.now(), looksFor = Math.min(upTo, noCard ? 3 * look : look);
  for (let rounds = 0; ; rounds++) {
    const left = await page.evaluate(unfinished, [asked]), ms = Date.now() - t0;
    if (!left?.things) return { waited: rounds > 0, note: null };
    const holds = (left.things.length && ms < upTo) || (left.looks.length && ms < looksFor) || (left.unlisted.length && ms < Math.min(upTo, unlisted));
    if (!holds) {
      const late = [...(left.things.length ? [`still being drawn after ${Math.round(ms / 1000)} s: ${listed(left.things)}`] : []), ...(left.looks.length ? [`not shown in their own look yet: ${listed(left.looks)}`] : [])];
      const blocks = left.blocks?.length ? `a plain block stands where a model did not load: ${listed(left.blocks)}` : '';
      const says = [...(late.length ? [`the picture was taken before all of it was drawn (${late.join('; ')})`] : []), ...(blocks ? [blocks] : [])].join(', and ');
      return { waited: rounds > 0, note: says ? `${says}. Run the same command again for a new picture${blocks ? '; if a block is still there, its model file may be broken' : ''}` : null };
    }
    await new Promise((r) => setTimeout(r, every));
  }
}
